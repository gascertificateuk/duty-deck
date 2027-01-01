/* HS code knowledge on the server: the HS 2022 list (6 digits) joined with the
   loaded Bangladesh tariff (8 digits). */
import '../js/hs6.js';
import '../js/hs-search.js';
import { normHs } from './tariff.js';
import { GUIDE } from './hs-guide.js';
import { byFit } from './ai.js';

const HS = globalThis.DD_SEARCH;
const digits = v => String(v == null ? '' : v).replace(/[^0-9]/g, '');

/* Tariff rows whose code starts with one of the 6-digit codes: Map sub -> rows */
async function rowsBySub(db, versionId, subs) {
  const m = new Map();
  if (!versionId || !subs.length) return m;
  const rows = await db`select code, heading, desc_en, desc_bn, unit, cd, sd, rd, vat, ait, at, prev from tariff_lines
    where version_id = ${versionId} and left(code, 7) in ${db(subs)} order by code`;
  for (const r of rows) { const k = r.code.slice(0, 7); if (!m.has(k)) m.set(k, []); m.get(k).push(r); }
  return m;
}

/* The search index includes the national line descriptions. Kept per tariff version. */
let cache = { id: undefined, index: null };
async function indexFor(db, versionId) {
  if (cache.index && cache.id === versionId) return cache.index;
  const extra = new Map();
  if (versionId) {
    const rows = await db`select left(code, 7) as sub, string_agg(desc_en || ' ' || desc_bn, ' ') as d from tariff_lines where version_id = ${versionId} group by 1`;
    for (const r of rows) extra.set(r.sub, r.d);
  }
  cache = { id: versionId, index: HS.buildIndex(extra) };
  return cache.index;
}

/* The one 8-digit line that the words clearly point to, if any. */
function pickLine(rows, words) {
  if (rows.length === 1) return rows[0];
  const q = new Set(HS.tokens(words || ''));
  if (!q.size) return null;
  const s = rows.map(r => HS.tokens(r.desc_en + ' ' + r.desc_bn).filter(w => q.has(w)).length);
  const best = Math.max(...s);
  return best > 0 && s.filter(x => x === best).length === 1 ? rows[s.indexOf(best)] : null;
}

/* Joins a 6-digit code with the tariff: an 8-digit code when there is one clear
   line, otherwise the 6-digit code with the 8-digit lines to choose from. */
function join(sub, rows, words) {
  const title = HS.sub(sub) || HS.head(sub);
  if (!rows || !rows.length) return { code: sub, title: [title, title], inTariff: false, near: [] };
  const one = pickLine(rows, words);
  if (one) return { code: one.code, title: [one.desc_en, one.desc_bn || one.desc_en], inTariff: true, line: one, near: rows.filter(r => r !== one).slice(0, 12) };
  return { code: sub, title: [title, title], inTariff: false, near: rows.slice(0, 12) };
}

export async function keywordFind(db, versionId, desc, material = '') {
  const index = await indexFor(db, versionId);
  let hits = HS.search(desc, { index, max: 4 });
  // the material decides between equal hits ("shirt" + "cotton")
  if (material) { const more = HS.search(desc + ' ' + material, { index, max: 4 }); if (more.length && (!hits.length || more[0].fit !== 'weak')) hits = more; }
  const by = await rowsBySub(db, versionId, hits.map(h => h.code));
  if (hits.some(h => h.fit !== 'weak')) hits = hits.filter(h => h.fit !== 'weak'); // no loose guesses beside a real match
  return hits.map(h => ({ ...join(h.code, by.get(h.code), desc + ' ' + material), conf: null, fit: h.fit }));
}

/* ---------- checked lists of common products (lib/hs-guide.js) ---------- */
let guideList = null;
// "fan belt" is no fan, and "charger cable" is no charger
const OTHER_GOODS = new Set(('accessory adapter arm bag base battery belt blade board bolt bracket brush cable cap casing clip cloth component connector cover display fabric film fitting frame glass guard handle holder hose housing ' +
  'lid machine motor mould mold net opener paper part plug polish powder rack regulator repair ring rubber screw seal sheet spare spring stand sticker strap switch tie trolley tyre wheel wire').split(' '));
/* The checked codes for the product the text names, or []. */
export function guideFor(...texts) {
  guideList = guideList || GUIDE.flatMap(g => g.names.split('|').map(p => ({ w: HS.phrase(p), name: g.names.split('|')[0], codes: g.codes })));
  for (const text of texts) {
    if (!text) continue;
    const { hits, rank, words } = HS.phraseHits(text, guideList), hit = hits[0];
    if (!hit || rank(hit) < 1000) continue;
    const next = words[Math.max(...hit.w.map(w => words.indexOf(w))) + 1];
    if (next && OTHER_GOODS.has(next)) continue;
    return hit.codes.map(c => ({ ...c, name: hit.name }));
  }
  return [];
}
/* Adds the checked codes to what the AI chose, with the checked conditions. The AI
   has to agree on the product: at least one of its codes must be on the list. */
export function withGuide(out, guide) {
  const near = new Set(guide.map(g => g.code.slice(0, 7)));
  if (!guide.length || !out.candidates.some(c => near.has(c.code.slice(0, 7)))) return out;
  const by = new Map(guide.map(g => [g.code, g]));
  const cands = out.candidates.filter(c => by.has(c.code) || c.conf >= 25).map(c => (by.has(c.code) ? { ...c, cond: by.get(c.code).cond, checked: true, other: c.verdict === 'if' && by.get(c.code).other, info: c.info && { ...c.info, check: by.get(c.code).cond } } : c));
  const have = new Set(cands.concat((out.avoid || []).filter(a => !a.open)).map(c => c.code)); // what the AI ruled out for these goods stays out
  const more = guide.filter(g => !have.has(g.code)).map(g => ({ code: g.code, conf: null, verdict: 'if', cond: g.cond, checked: true, other: g.other }));
  const room = Math.max(0, 6 - cands.length);
  return { ...out, candidates: cands.concat(more.slice(0, room)).sort(byFit) };
}
/* Without the AI: the checked list when there is one, otherwise the word search. */
export async function offlineFind(db, versionId, desc, material = '', name = '') {
  const guide = guideFor(desc, name);
  if (guide.length) {
    const c = await resolveCandidates(db, versionId, guide.map(g => ({ code: g.code, conf: null, verdict: 'if', cond: g.cond, checked: true, other: g.other })));
    if (c.length) return c;
  }
  return keywordFind(db, versionId, [desc, name].filter(Boolean).join(' '), material);
}
/* The user typed a code, not a product: "8516.60" */
export async function codeFind(db, versionId, text) {
  const d = digits(text);
  if (!/^[\d.\s-]+$/.test(text.trim()) || d.length < 4 || d.length > 8) return null;
  const like = (d.length > 6 ? d.slice(0, 4) + '.' + d.slice(4, 6) + '.' + d.slice(6) : d.length > 4 ? d.slice(0, 4) + '.' + d.slice(4) : d) + '%';
  const rows = versionId ? await db`select code, heading, desc_en, desc_bn, unit, cd, sd, rd, vat, ait, at, prev from tariff_lines where version_id = ${versionId} and code like ${like} order by code limit 12` : [];
  if (rows.length) return rows.map(r => ({ code: r.code, title: [r.desc_en, r.desc_bn || r.desc_en], inTariff: true, line: r, near: [], conf: null }));
  return d.length === 6 && HS.sub(like.slice(0, 7)) ? [{ ...join(like.slice(0, 7), [], ''), conf: null }] : [];
}

/* The closest lines of the same heading, so there is always something to compare
   with. They are shown as "not for this product", with the official wording. */
export async function nearLines(db, versionId, code, skip, n) {
  if (n <= 0 || !versionId) return [];
  const rows = await db`select code, desc_en, desc_bn from tariff_lines where version_id = ${versionId} and code like ${code.slice(0, 4) + '.%'} order by code limit 200`;
  const num = c => Number(digits(c).padEnd(8, '0')), at = num(code);
  return rows.filter(r => !skip.has(r.code) && !skip.has(r.code.slice(0, 7))).sort((a, b) => Math.abs(num(a.code) - at) - Math.abs(num(b.code) - at)).slice(0, n)
    .map(r => ({ code: r.code, title: [r.desc_en, r.desc_bn || r.desc_en], why: ['', ''], near: true }));
}

/* Codes of the trade names in the text ("rice cooker"), for the AI to weigh. */
export function tradeNameCodes(text) {
  return HS.search(text, { max: 4 }).filter(h => h.fit !== 'weak' && h.score > 60).map(h => h.code);
}

export async function seedHeadings(db, versionId, text) {
  const index = await indexFor(db, versionId);
  return Array.from(new Set(HS.search(text, { index, max: 10 }).map(h => digits(h.code).slice(0, 4)))).slice(0, 5);
}

/* What the AI may choose from: the 8-digit lines of the loaded tariff, and the
   6-digit codes where the tariff has nothing. */
export async function headingText(db, versionId, headings) {
  const hs = Array.from(new Set((Array.isArray(headings) ? headings : []).map(h => digits(h).slice(0, 4)).filter(h => h.length === 4))).slice(0, 10);
  if (!hs.length) return 'Give 4-digit headings such as "8539".';
  const all = Array.from(HS.subs().keys());
  const out = [];
  for (const h of hs) {
    const rows = versionId ? await db`select code, desc_en from tariff_lines where version_id = ${versionId} and code like ${h + '.%'} order by code limit 150` : [];
    const have = new Set(rows.map(r => r.code.slice(0, 7)));
    const list = rows.map(r => [r.code, r.desc_en]).concat(all.filter(c => c.startsWith(h + '.') && !have.has(c)).map(c => [c, HS.sub(c)])).sort((a, b) => (a[0] < b[0] ? -1 : 1));
    const name = h.slice(0, 2) + '.' + h.slice(2);
    // the heading stands above its lines, so it is not repeated in each
    const own = d => d.split(' › ').slice(1).join(' › ') || d;
    out.push(list.length ? `Heading ${name} ${HS.head(h)}\n` + list.map(([c, d]) => `${c}  ${own(d)}`).join('\n') : `Heading ${name} does not exist.`);
  }
  return out.join('\n\n');
}

/* Keeps only codes that exist. An 8-digit code whose last two digits are not in
   the tariff is cut back to the 6 digits that can be verified. */
export async function resolveCandidates(db, versionId, cands) {
  const by = await rowsBySub(db, versionId, Array.from(new Set(cands.map(c => c.code.slice(0, 7)))));
  const out = [], seen = new Set();
  for (const c of cands) {
    const sub = c.code.slice(0, 7), rows = by.get(sub) || [];
    if (!rows.length && !HS.sub(sub)) continue; // not a real code
    const exact = rows.find(r => r.code === c.code);
    const j = exact ? { code: exact.code, inTariff: true, line: exact, near: rows.filter(r => r !== exact).slice(0, 12) } : join(sub, rows, '');
    if (seen.has(j.code)) continue;
    seen.add(j.code);
    const title = c.title && (c.title[0] || c.title[1]) ? c.title : j.title;
    out.push({ ...c, ...j, title: title || ['', ''] });
  }
  return out.slice(0, 6);
}

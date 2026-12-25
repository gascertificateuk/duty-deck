/* HS code knowledge on the server: the HS 2022 list (6 digits) joined with the
   loaded Bangladesh tariff (8 digits). */
import '../js/hs6.js';
import '../js/hs-search.js';
import { normHs } from './tariff.js';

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
  return hits.map(h => ({ ...join(h.code, by.get(h.code), desc + ' ' + material), conf: null, fit: h.fit }));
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
  const hs = Array.from(new Set((Array.isArray(headings) ? headings : []).map(h => digits(h).slice(0, 4)).filter(h => h.length === 4))).slice(0, 8);
  if (!hs.length) return 'Give 4-digit headings such as "8539".';
  const all = Array.from(HS.subs().keys());
  const out = [];
  for (const h of hs) {
    const rows = versionId ? await db`select code, desc_en from tariff_lines where version_id = ${versionId} and code like ${h + '.%'} order by code limit 150` : [];
    const have = new Set(rows.map(r => r.code.slice(0, 7)));
    const list = rows.map(r => [r.code, r.desc_en]).concat(all.filter(c => c.startsWith(h + '.') && !have.has(c)).map(c => [c, HS.sub(c)])).sort((a, b) => (a[0] < b[0] ? -1 : 1));
    const name = h.slice(0, 2) + '.' + h.slice(2);
    out.push(list.length ? `Heading ${name} ${HS.head(h)}\n` + list.map(([c, d]) => `${c}  ${d}`).join('\n') : `Heading ${name} does not exist.`);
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
  return out.slice(0, 4);
}

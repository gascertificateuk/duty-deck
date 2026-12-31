import { sql } from '../db.js';
import { bad, conflict, notFound, forbidden, HttpError, send, readJson, str, num, emailOk, uuidOk, imageOk } from '../http.js';
import { requireUser, requireOwner, requireAdmin } from '../auth.js';
import { companyOut, DEFAULT_SETTINGS } from './auth.js';
import { activeTariff, importTariff, mapTariffRows, parseCsv, normCode, normHs, rate, SAMPLE_SOURCE, RATE_KEYS } from '../tariff.js';
import { classify, aiEnabled } from '../ai.js';
import { nearLines, offlineFind, codeFind, guideFor, withGuide, headingText, seedHeadings, tradeNameCodes, resolveCandidates } from '../hs.js';

/* ---------------- company ---------------- */
export async function getCompany(req, res) {
  const u = await requireUser(req);
  const [c] = await sql()`select * from companies where id = ${u.company_id}`;
  send(res, 200, { company: companyOut(c) });
}

export async function putCompany(req, res) {
  const u = await requireOwner(req);
  const b = await readJson(req);
  const name = str(b.company, 120);
  if (name.length < 2) throw bad('need_company', 'Enter the company name.');
  const email = str(b.email, 254);
  if (email && !emailOk(email)) throw bad('bad_email', 'Enter a valid email address.');
  const settings = {};
  for (const k of Object.keys(DEFAULT_SETTINGS)) {
    const v = num(b[k]);
    if (!Number.isFinite(v) || v < 0 || (k === 'rate' && v <= 0) || v > 1e9) throw bad('bad_' + k, 'Check the number in ' + k + '.');
    settings[k] = v;
  }
  const logo = imageOk(b.logo, 400 * 1024);
  const [c] = await sql()`update companies set name = ${name}, address = ${str(b.address, 300)}, bin = ${str(b.bin, 40)}, irc = ${str(b.irc, 40)},
    phone = ${str(b.phone, 40)}, email = ${email}, logo = ${logo}, settings = ${sql().json(settings)} where id = ${u.company_id} returning *`;
  send(res, 200, { company: companyOut(c) });
}

/* ---------------- tariff ---------------- */
const lineOut = l => {
  const o = { c: l.code, h: l.heading, en: l.desc_en, bn: l.desc_bn, u: l.unit, r: RATE_KEYS.map(k => rate(l[k])) };
  if (l.prev) o.p = l.prev;
  return o;
};

export async function getTariff(req, res) {
  await requireUser(req);
  const db = sql();
  const tv = await activeTariff(db);
  if (!tv) return send(res, 200, { version: null, lines: [] });
  const etag = `"t-${tv.id}"`;
  if (req.headers['if-none-match'] === etag) { res.statusCode = 304; res.setHeader('ETag', etag); res.setHeader('Cache-Control', 'private, no-cache'); return res.end(); }
  const lines = await db`select code, heading, desc_en, desc_bn, unit, cd, sd, rd, vat, ait, at, prev from tariff_lines where version_id = ${tv.id} order by code`;
  send(res, 200, {
    version: { id: tv.id, label: tv.label, fiscalYear: tv.fiscal_year, official: tv.official, lines: tv.line_count, updated: tv.created_at },
    lines: lines.map(lineOut)
  }, { ETag: etag, 'Cache-Control': 'private, no-cache' });
}

export async function adminTariffList(req, res) {
  await requireAdmin(req);
  const rows = await sql()`select id, label, fiscal_year, official, active, source, line_count, imported_by, created_at from tariff_versions order by created_at desc`;
  send(res, 200, { versions: rows });
}

export async function adminTariffImport(req, res) {
  const admin = await requireAdmin(req);
  const b = await readJson(req);
  if (typeof b.csv !== 'string' || !b.csv.trim()) throw bad('no_file', 'Choose a CSV file.');
  const label = str(b.label, 120);
  if (label.length < 3) throw bad('need_label', 'Give the tariff a name, for example "NBR Customs Tariff 2026-27".');
  const defaults = {};
  for (const k of RATE_KEYS) { if (b.defaults && b.defaults[k] !== undefined && b.defaults[k] !== '' && b.defaults[k] !== null) { const v = num(b.defaults[k]); if (!Number.isFinite(v) || v < 0) throw bad('bad_default', 'Default rates must be numbers.'); defaults[k] = v; } }
  const mapped = mapTariffRows(parseCsv(b.csv), defaults);
  if (!mapped.lines.length) throw bad('bad_file', mapped.errors[0] || 'No tariff lines found.', { errors: mapped.errors });
  if (b.dryRun) return send(res, 200, { dryRun: true, count: mapped.lines.length, skipped: mapped.skipped, errors: mapped.errors, errorCount: mapped.errorCount, unknown: mapped.unknown, sample: mapped.lines.slice(0, 5) });
  const id = await importTariff(sql(), { label, fiscalYear: str(b.fiscalYear, 20), official: !!b.official, source: str(b.source, 300), lines: mapped.lines, activate: b.activate !== false, importedBy: admin.email });
  send(res, 201, { id, count: mapped.lines.length, skipped: mapped.skipped, errors: mapped.errors, errorCount: mapped.errorCount, unknown: mapped.unknown });
}

export async function adminTariffActivate(req, res, { params }) {
  await requireAdmin(req);
  if (!uuidOk(params.id)) throw notFound();
  await sql().begin(async tx => {
    const r = await tx`select id, source from tariff_versions where id = ${params.id}`;
    if (!r.length) throw notFound();
    if (r[0].source === SAMPLE_SOURCE) throw bad('sample_tariff', 'This is made-up sample data and cannot be used.');
    await tx`update tariff_versions set active = false where active`;
    await tx`update tariff_versions set active = true where id = ${params.id}`;
  });
  send(res, 200, { ok: true });
}

export async function adminTariffDelete(req, res, { params }) {
  await requireAdmin(req);
  if (!uuidOk(params.id)) throw notFound();
  const r = await sql()`delete from tariff_versions where id = ${params.id} and not active returning id`;
  if (!r.length) throw bad('cannot_delete', 'The active tariff cannot be deleted. Activate another one first.');
  send(res, 200, { ok: true });
}

/* ---------------- the company's own duty rates ---------------- */
export async function ratesList(req, res) {
  const u = await requireUser(req);
  const rows = await sql()`select code, rates from company_rates where company_id = ${u.company_id}`;
  send(res, 200, { rates: rows });
}
export async function ratesPut(req, res, { params }) {
  const u = await requireUser(req);
  const code = normHs(params.code);
  if (!code) throw bad('bad_code', 'Not a valid HS code.');
  const b = await readJson(req);
  const rates = (Array.isArray(b.rates) ? b.rates : []).map(num);
  if (rates.length !== RATE_KEYS.length || rates.some(v => !Number.isFinite(v) || v < 0 || v > 1000)) throw bad('bad_rates', 'Enter all six rates as numbers. Use 0 where a tax does not apply.');
  await sql()`insert into company_rates (company_id, code, rates, updated_by) values (${u.company_id}, ${code}, ${sql().json(rates)}, ${u.id})
    on conflict (company_id, code) do update set rates = excluded.rates, updated_by = excluded.updated_by, updated_at = now()`;
  send(res, 200, { code, rates });
}
export async function ratesDelete(req, res, { params }) {
  const u = await requireUser(req);
  const code = normHs(params.code);
  if (!code) throw notFound();
  await sql()`delete from company_rates where company_id = ${u.company_id} and code = ${code}`;
  send(res, 200, { ok: true });
}

/* ---------------- HS finder ---------------- */
/* The AI proposes, the lists decide: a code is only shown when it exists in the
   loaded tariff (8 digits) or in HS 2022 (6 digits). Without AI, or when it is
   down, the same lists are searched by keyword. */
export async function hsFind(req, res) {
  const u = await requireUser(req);
  const b = await readJson(req);
  const desc = str(b.desc, 1500), material = str(b.material, 200), use = str(b.use, 200), origin = str(b.origin, 60), facts = str(b.facts, 600);
  const images = (Array.isArray(b.images) ? b.images : [b.image]).filter(Boolean).slice(0, 3).map(v => imageOk(v, 1200 * 1024));
  if (images.some(v => v.startsWith('data:image/svg'))) throw bad('bad_image', 'Use a PNG, JPG or WebP photo.');
  if (!images.length && desc.length < 2) throw bad('need_input', 'Describe the product or add a photo.');
  const thumb = b.thumb ? imageOk(b.thumb, 60 * 1024) : '';
  const db = sql();
  const tv = await activeTariff(db);
  const versionId = tv ? tv.id : null;
  const offline = () => offlineFind(db, versionId, desc, material, seen ? seen.product[0] : '');

  let out = null, aiError = '', seen = null;
  const typed = desc && !images.length ? await codeFind(db, versionId, desc) : null;
  if (typed) out = { status: typed.length ? 'ok' : 'need_more_info', product: [desc, desc], questions: [], candidates: typed, mode: 'code' };
  // what is known at once, to show while the AI is still working
  else if (b.quick) out = { status: 'ok', product: [desc, desc], questions: [], candidates: desc ? await offline() : [], mode: 'quick' };
  else try {
    if (!aiEnabled()) throw new HttpError(503, 'ai_off', 'Photo search needs the AI finder, which is not set up yet. Describe the product in words.');
    const limit = Number(process.env.AI_DAILY_LIMIT || 100);
    const [{ n }] = await db`select count(*)::int as n from hs_searches where company_id = ${u.company_id} and created_at > now() - interval '1 day' and coalesce(result->>'mode', 'ai') = 'ai'`;
    if (n >= limit) throw new HttpError(429, 'ai_limit', `Your team has used today's ${limit} AI searches. Try again tomorrow.`);
    out = await classify({ desc, material, use, facts, origin, images }, {
      headingText: h => headingText(db, versionId, h),
      seed: text => seedHeadings(db, versionId, text),
      names: text => tradeNameCodes(text),
      guide: guideFor,
      seen: v => { seen = v; }
    });
    if (out.status !== 'not_a_product') out = withGuide(out, guideFor(desc, seen ? seen.product[0] : ''));
    out.candidates = await resolveCandidates(db, versionId, out.candidates);
    out.avoid = (await resolveCandidates(db, versionId, out.avoid || [])).map(a => ({ code: a.code, title: a.title, why: a.why })).filter(a => !out.candidates.some(c => c.code === a.code)).slice(0, 3);
    // the AI only asked questions: show the word matches beside them
    if (!out.candidates.length && desc && out.status !== 'not_a_product') out.candidates = await offline();
    if (!out.candidates.length && out.status !== 'not_a_product' && !out.questions.length) throw new HttpError(502, 'ai_error', 'The AI gave no code that exists. Please try again.');
    out.mode = 'ai';
  } catch (e) {
    if (!(e instanceof HttpError) || e.code === 'ai_refused') throw e;
    aiError = e.code;
    const cands = desc || seen ? await offline() : [];
    if (!cands.length && !(desc && e.code === 'ai_off')) throw e;
    out = { status: cands.length ? 'ok' : 'need_more_info', product: seen ? seen.product : [desc, desc], questions: [], candidates: cands, seen, mode: 'keyword', aiError };
  }
  if (out.mode !== 'code' && out.candidates.length) {
    const avoid = out.avoid || [];
    const skip = new Set(out.candidates.concat(avoid).map(c => c.code));
    out.avoid = avoid.concat(await nearLines(db, versionId, out.candidates[0].code, skip, 3 - out.candidates.length - avoid.length));
  }
  for (const c of out.candidates) { if (c.line) c.line = lineOut(c.line); if (c.near) c.near = c.near.map(lineOut); }

  const result = { ...out, tariff: tv ? { id: tv.id, label: tv.label, official: tv.official } : null };
  if (b.quick) return send(res, 200, { query: { desc, material, use, origin }, ...result });
  const top = out.candidates[0];
  const [row] = await db`insert into hs_searches (company_id, user_id, query, thumb, result, top_code, top_conf)
    values (${u.company_id}, ${u.id}, ${sql().json({ desc, material, use, origin, hadImage: images.length > 0 })}, ${thumb}, ${sql().json(result)}, ${top ? top.code : ''}, ${(top && top.conf) || 0})
    returning id, created_at`;
  send(res, 200, { id: row.id, createdAt: row.created_at, query: { desc, material, use, origin }, ...result });
}

export async function hsRecent(req, res) {
  const u = await requireUser(req);
  const rows = await sql()`select s.id, s.query, s.thumb, s.top_code, s.top_conf, s.result->'product' as product, s.created_at, us.name as by
    from hs_searches s left join users us on us.id = s.user_id where s.company_id = ${u.company_id} order by s.created_at desc limit 12`;
  send(res, 200, { searches: rows.map(r => ({ id: r.id, query: r.query, thumb: r.thumb, code: r.top_code, conf: r.top_conf, product: r.product, createdAt: r.created_at, by: r.by })) });
}

export async function hsGet(req, res, { params }) {
  const u = await requireUser(req);
  if (!uuidOk(params.id)) throw notFound();
  const [r] = await sql()`select id, query, thumb, result, created_at from hs_searches where id = ${params.id} and company_id = ${u.company_id}`;
  if (!r) throw notFound('Search not found.');
  send(res, 200, { id: r.id, createdAt: r.created_at, query: r.query, thumb: r.thumb, ...r.result });
}

/* ---------------- saved products ---------------- */
export async function savedList(req, res) {
  const u = await requireUser(req);
  const rows = await sql()`select code, name, img, created_at from saved_products where company_id = ${u.company_id} order by created_at desc`;
  send(res, 200, { saved: rows });
}
export async function savedAdd(req, res) {
  const u = await requireUser(req);
  const b = await readJson(req);
  const code = normHs(b.code);
  if (!code) throw bad('bad_code', 'Not a valid HS code.');
  const img = typeof b.img === 'string' && /^[a-z]{1,20}$/.test(b.img) ? b.img : imageOk(b.img, 60 * 1024);
  const db = sql();
  const [{ n }] = await db`select count(*)::int as n from saved_products where company_id = ${u.company_id}`;
  if (n >= 500) throw bad('too_many', 'You can save up to 500 products.');
  await db`insert into saved_products (company_id, code, name, img, created_by) values (${u.company_id}, ${code}, ${str(b.name, 200)}, ${img}, ${u.id})
    on conflict (company_id, code) do update set name = excluded.name, img = excluded.img`;
  send(res, 200, { ok: true, code });
}
export async function savedDelete(req, res, { params }) {
  const u = await requireUser(req);
  const code = normHs(params.code);
  if (!code) throw notFound();
  await sql()`delete from saved_products where company_id = ${u.company_id} and code = ${code}`;
  send(res, 200, { ok: true });
}

/* ---------------- costing sheets ---------------- */
const NUM_KEYS = ['qty', 'price', 'freight', 'ins', 'rate', 'lc', 'cnf', 'transport', 'other', 'aval', 'arate'];
export function cleanRows(rows) {
  if (!Array.isArray(rows)) throw bad('bad_rows', 'Rows must be a list.');
  if (rows.length > 300) throw bad('too_many_rows', 'A sheet can have up to 300 rows.');
  return rows.map((r, i) => {
    if (!r || typeof r !== 'object') throw bad('bad_rows', `Row ${i + 1} is not valid.`);
    const code = normHs(r.code);
    if (!code) throw bad('bad_code', `Row ${i + 1} has no valid HS code.`);
    const o = {
      id: str(r.id, 40) || 'r' + i,
      name: str(r.name, 200),
      img: typeof r.img === 'string' && /^[a-z]{1,20}$/.test(r.img) ? r.img : imageOk(r.img, 300 * 1024),
      code,
      cands: Array.from(new Set((Array.isArray(r.cands) ? r.cands : []).map(normHs).filter(Boolean))).slice(0, 6),
      unit: str(r.unit, 12) || 'pcs',
      term: ['FOB', 'CFR', 'CIF'].includes(r.term) ? r.term : 'CFR'
    };
    for (const k of NUM_KEYS) {
      const v = num(r[k]);
      o[k] = Number.isFinite(v) && Math.abs(v) < 1e12 ? v : null; // blank cells stay blank
    }
    return o;
  });
}
/* costs of the whole import: { lc, cnf, transport, other, items: [{ name, amt }] } */
export function cleanCosts(c) {
  if (c === undefined || c === null) return null;
  if (typeof c !== 'object' || Array.isArray(c)) throw bad('bad_costs', 'Import costs are not valid.');
  const amt = v => { const n = v === null || v === '' ? NaN : num(v); return Number.isFinite(n) && n >= 0 && n < 1e12 ? n : null; };
  const o = {};
  for (const k of ['lc', 'cnf', 'transport', 'other']) o[k] = amt(c[k]);
  o.items = (Array.isArray(c.items) ? c.items : []).slice(0, 20).map(x => ({ name: str(x && x.name, 80), amt: amt(x && x.amt) }));
  return o;
}
const money = v => { const n = num(v); return Number.isFinite(n) && n >= 0 && n < 1e15 ? Math.round(n * 100) / 100 : 0; };
const costingSummary = c => ({ id: c.id, name: c.name, items: c.item_count, total: Number(c.total_landed), duty: Number(c.total_duty), updatedAt: c.updated_at, createdAt: c.created_at, by: c.by || null });

export async function costingList(req, res) {
  const u = await requireUser(req);
  const rows = await sql()`select c.id, c.name, c.item_count, c.total_landed, c.total_duty, c.created_at, c.updated_at, us.name as by
    from costings c left join users us on us.id = c.updated_by where c.company_id = ${u.company_id} order by c.updated_at desc limit 200`;
  send(res, 200, { costings: rows.map(costingSummary) });
}
export async function costingGet(req, res, { params }) {
  const u = await requireUser(req);
  if (!uuidOk(params.id)) throw notFound('Sheet not found.');
  const [c] = await sql()`select * from costings where id = ${params.id} and company_id = ${u.company_id}`;
  if (!c) throw notFound('Sheet not found.');
  send(res, 200, { costing: { ...costingSummary(c), rows: c.rows, costs: c.costs } });
}
function costingInput(b) {
  const name = str(b.name, 120) || 'Untitled sheet';
  const rows = cleanRows(b.rows);
  return { name, rows, costs: cleanCosts(b.costs), count: rows.length, landed: money(b.totalLanded), duty: money(b.totalDuty) };
}
export async function costingCreate(req, res) {
  const u = await requireUser(req);
  const c = costingInput(await readJson(req));
  const db = sql();
  const [{ n }] = await db`select count(*)::int as n from costings where company_id = ${u.company_id}`;
  if (n >= 2000) throw bad('too_many', 'Your team has reached 2,000 sheets. Delete old sheets first.');
  const [row] = await db`insert into costings (company_id, name, rows, costs, item_count, total_landed, total_duty, created_by, updated_by)
    values (${u.company_id}, ${c.name}, ${sql().json(c.rows)}, ${c.costs && sql().json(c.costs)}, ${c.count}, ${c.landed}, ${c.duty}, ${u.id}, ${u.id}) returning *`;
  send(res, 201, { costing: { ...costingSummary({ ...row, by: u.name }), rows: row.rows, costs: row.costs } });
}
export async function costingUpdate(req, res, { params }) {
  const u = await requireUser(req);
  if (!uuidOk(params.id)) throw notFound('Sheet not found.');
  const c = costingInput(await readJson(req));
  const [row] = await sql()`update costings set name = ${c.name}, rows = ${sql().json(c.rows)}, costs = coalesce(${c.costs && sql().json(c.costs)}, costs), item_count = ${c.count}, total_landed = ${c.landed}, total_duty = ${c.duty},
    updated_by = ${u.id}, updated_at = now() where id = ${params.id} and company_id = ${u.company_id} returning *`;
  if (!row) throw notFound('Sheet not found. It may have been deleted.');
  send(res, 200, { costing: { ...costingSummary({ ...row, by: u.name }), rows: row.rows, costs: row.costs } });
}
export async function costingDelete(req, res, { params }) {
  const u = await requireUser(req);
  if (!uuidOk(params.id)) throw notFound('Sheet not found.');
  const db = sql();
  const [c] = await db`select created_by from costings where id = ${params.id} and company_id = ${u.company_id}`;
  if (!c) throw notFound('Sheet not found.');
  if (u.role !== 'owner' && c.created_by !== u.id) throw forbidden('Only the owner or the person who made this sheet can delete it.');
  await db`delete from costings where id = ${params.id} and company_id = ${u.company_id}`;
  send(res, 200, { ok: true });
}

/* ---------------- invoices ---------------- */
const INV_STR = { tpl: 20, no: 40, date: 10, valid: 10, sName: 120, sAddr: 300, sBin: 40, sPhone: 40, bName: 120, bAddr: 300, bBin: 40, basis: 10, incoterm: 60, payment: 120, pol: 80, pod: 80, shipment: 160, notes: 1000, bank: 120, acc: 60, swift: 20, signer: 80, signTitle: 80 };
function invoiceInput(b) {
  const d = b && typeof b.data === 'object' && b.data ? b.data : null;
  if (!d) throw bad('bad_invoice', 'Invoice data is missing.');
  const type = d.type === 'CI' ? 'CI' : d.type === 'PI' ? 'PI' : null;
  if (!type) throw bad('bad_type', 'Invoice type must be PI or CI.');
  const o = { type };
  for (const [k, max] of Object.entries(INV_STR)) o[k] = str(d[k], max);
  if (!o.no) throw bad('need_no', 'Enter an invoice number.');
  if (o.date && !/^\d{4}-\d{2}-\d{2}$/.test(o.date)) throw bad('bad_date', 'Check the date.');
  if (o.valid && !/^\d{4}-\d{2}-\d{2}$/.test(o.valid)) throw bad('bad_date', 'Check the date.');
  o.tpl = ['classic', 'modern', 'minimal'].includes(o.tpl) ? o.tpl : 'classic';
  o.basis = o.basis === 'usd' ? 'usd' : 'landed';
  const margin = num(d.margin);
  o.margin = Number.isFinite(margin) && margin >= -100 && margin <= 1000 ? margin : 0;
  o.logo = imageOk(d.logo, 400 * 1024);
  o.sig = imageOk(d.sig, 300 * 1024);
  o.rows = cleanRows(d.rows || []);
  if (!o.rows.length) throw bad('no_items', 'The invoice has no items. Add rows in the costing sheet first.');
  const costingId = uuidOk(b.costingId) ? b.costingId : null;
  return { data: o, costingId, total: money(b.total), currency: o.basis === 'usd' ? 'USD' : 'BDT' };
}
const invSummary = r => ({ id: r.id, type: r.type, no: r.no, buyer: r.buyer, total: Number(r.total), currency: r.currency, costingId: r.costing_id, updatedAt: r.updated_at, createdAt: r.created_at, by: r.by || null });

export async function invoiceList(req, res) {
  const u = await requireUser(req);
  const rows = await sql()`select i.id, i.type, i.no, i.buyer, i.total, i.currency, i.costing_id, i.created_at, i.updated_at, us.name as by
    from invoices i left join users us on us.id = i.updated_by where i.company_id = ${u.company_id} order by i.updated_at desc limit 300`;
  send(res, 200, { invoices: rows.map(invSummary) });
}
export async function invoiceGet(req, res, { params }) {
  const u = await requireUser(req);
  if (!uuidOk(params.id)) throw notFound('Invoice not found.');
  const [r] = await sql()`select * from invoices where id = ${params.id} and company_id = ${u.company_id}`;
  if (!r) throw notFound('Invoice not found.');
  send(res, 200, { invoice: { ...invSummary(r), data: r.data } });
}
async function costingOk(db, u, id) {
  if (!id) return null;
  const r = await db`select id from costings where id = ${id} and company_id = ${u.company_id}`;
  return r.length ? id : null;
}
export async function invoiceCreate(req, res) {
  const u = await requireUser(req);
  const v = invoiceInput(await readJson(req));
  const db = sql();
  const [{ n }] = await db`select count(*)::int as n from invoices where company_id = ${u.company_id}`;
  if (n >= 5000) throw bad('too_many', 'Your team has reached 5,000 invoices.');
  try {
    const [r] = await db`insert into invoices (company_id, costing_id, type, no, buyer, total, currency, data, created_by, updated_by)
      values (${u.company_id}, ${await costingOk(db, u, v.costingId)}, ${v.data.type}, ${v.data.no}, ${v.data.bName}, ${v.total}, ${v.currency}, ${sql().json(v.data)}, ${u.id}, ${u.id}) returning *`;
    send(res, 201, { invoice: { ...invSummary({ ...r, by: u.name }), data: r.data } });
  } catch (e) {
    if (e.code === '23505') throw conflict('dup_no', 'This invoice number is already used. Change the number.');
    throw e;
  }
}
export async function invoiceUpdate(req, res, { params }) {
  const u = await requireUser(req);
  if (!uuidOk(params.id)) throw notFound('Invoice not found.');
  const v = invoiceInput(await readJson(req));
  const db = sql();
  try {
    const [r] = await db`update invoices set costing_id = ${await costingOk(db, u, v.costingId)}, type = ${v.data.type}, no = ${v.data.no}, buyer = ${v.data.bName}, total = ${v.total}, currency = ${v.currency},
      data = ${sql().json(v.data)}, updated_by = ${u.id}, updated_at = now() where id = ${params.id} and company_id = ${u.company_id} returning *`;
    if (!r) throw notFound('Invoice not found. It may have been deleted.');
    send(res, 200, { invoice: { ...invSummary({ ...r, by: u.name }), data: r.data } });
  } catch (e) {
    if (e.code === '23505') throw conflict('dup_no', 'This invoice number is already used. Change the number.');
    throw e;
  }
}
export async function invoiceDelete(req, res, { params }) {
  const u = await requireUser(req);
  if (!uuidOk(params.id)) throw notFound('Invoice not found.');
  const db = sql();
  const [r] = await db`select created_by from invoices where id = ${params.id} and company_id = ${u.company_id}`;
  if (!r) throw notFound('Invoice not found.');
  if (u.role !== 'owner' && r.created_by !== u.id) throw forbidden('Only the owner or the person who made this invoice can delete it.');
  await db`delete from invoices where id = ${params.id} and company_id = ${u.company_id}`;
  send(res, 200, { ok: true });
}

/* ---------------- dashboard ---------------- */
export async function dashboard(req, res) {
  const u = await requireUser(req);
  const db = sql();
  const trend = await db`select to_char(date_trunc('month', updated_at), 'YYYY-MM') as month, sum(total_landed)::float8 as landed, sum(total_duty)::float8 as duty, count(*)::int as sheets
    from costings where company_id = ${u.company_id} and updated_at >= date_trunc('month', now()) - interval '5 months' group by 1 order by 1`;
  const counts = await db`select
    (select count(*)::int from costings where company_id = ${u.company_id}) as costings,
    (select count(*)::int from invoices where company_id = ${u.company_id}) as invoices,
    (select count(*)::int from hs_searches where company_id = ${u.company_id}) as searches,
    (select count(*)::int from hs_searches where company_id = ${u.company_id} and created_at > now() - interval '1 day') as searches_today`;
  const tv = await activeTariff(db);
  const updates = tv ? await db`select code, desc_en, desc_bn, prev, cd, sd, rd, vat, ait, at from tariff_lines where version_id = ${tv.id} and prev is not null order by code limit 6` : [];
  send(res, 200, {
    trend: trend.map(t => ({ month: t.month, landed: t.landed, duty: t.duty, sheets: t.sheets })),
    counts: counts[0],
    aiLimit: Number(process.env.AI_DAILY_LIMIT || 100),
    updates: updates.map(l => ({ code: l.code, d: [l.desc_en, l.desc_bn], r: RATE_KEYS.map(k => rate(l[k])), p: l.prev }))
  });
}

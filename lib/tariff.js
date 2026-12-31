/* Tariff import: CSV parsing, column mapping and storing a tariff version. */

export function parseCsv(text) {
  if (typeof text !== 'string') return [];
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  // pick the delimiter that appears most in the first line
  const first = text.split(/\r?\n/, 1)[0] || '';
  const counts = [',', ';', '\t'].map(d => [d, first.split(d).length - 1]).sort((a, b) => b[1] - a[1]);
  const delim = counts[0][1] > 0 ? counts[0][0] : ',';
  const rows = [];
  let row = [], field = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; } else q = false;
      } else field += c;
    } else if (c === '"' && field === '') q = true;
    else if (c === delim) { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field); field = '';
      if (row.some(f => f.trim() !== '')) rows.push(row);
      row = [];
    } else field += c;
  }
  row.push(field);
  if (row.some(f => f.trim() !== '')) rows.push(row);
  return rows;
}

const ALIASES = {
  code: ['hs code', 'hscode', 'h.s. code', 'h.s code', 'hs', 'code', 'tariff code', 'h.s.code', 'hs_code', 'heading', 'h.s. code (8 digit)'],
  desc_en: ['description', 'description of goods', 'desc_en', 'description_en', 'goods description', 'description (english)', 'english'],
  desc_bn: ['description_bn', 'desc_bn', 'bangla', 'description (bangla)', 'bn'],
  unit: ['unit', 'su', 'statistical unit', 'unit of quantity', 'uom'],
  cd: ['cd', 'customs duty', 'cd%', 'cd (%)', 'duty'],
  sd: ['sd', 'supplementary duty', 'sd%', 'sd (%)'],
  rd: ['rd', 'regulatory duty', 'rd%', 'rd (%)'],
  vat: ['vat', 'value added tax', 'vat%', 'vat (%)'],
  ait: ['ait', 'advance income tax', 'ait%', 'ait (%)'],
  at: ['at', 'advance tax', 'at%', 'at (%)', 'atv']
};
export const RATE_KEYS = ['cd', 'sd', 'rd', 'vat', 'ait', 'at'];

export const rate = v => (v === null || v === undefined ? null : Number(v));
/* the made-up rates that the first version of the app loaded */
export const SAMPLE_SOURCE = 'DutyDeck sample data';

const norm = s => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();

export function normCode(v) {
  const d = String(v == null ? '' : v).replace(/[^0-9]/g, '');
  if (d.length !== 8) return null;
  return d.slice(0, 4) + '.' + d.slice(4, 6) + '.' + d.slice(6, 8);
}

function rateVal(v) {
  if (v === null || v === undefined) return null;
  const s = String(v).replace('%', '').replace(/,/g, '').trim();
  if (s === '') return null; // not given: unknown, never treated as zero
  if (s === '-' || s === '—' || /^(free|nil)$/i.test(s)) return 0;
  const n = Number(s);
  return Number.isFinite(n) && n >= 0 && n <= 1000 ? n : NaN;
}

/* A 6-digit international code or an 8-digit Bangladesh code, else null. */
export function normHs(v) {
  const d = String(v == null ? '' : v).replace(/[^0-9]/g, '');
  return d.length === 6 ? d.slice(0, 4) + '.' + d.slice(4) : normCode(d);
}

/* The end of a description tells one national line from the next, so a very long
   one is shortened in the middle, never at the end. */
export const fitDesc = (v, max = 500) => { const d = String(v || '').trim(); return d.length <= max ? d : d.slice(0, max - 243) + ' … ' + d.slice(-240); };

/* rows: array of arrays (first row is the header).
   A rate the file does not give is stored as null and shown as "not loaded".
   defaults: { ait: 5, ... } fills missing columns and blank cells instead. */
export function mapTariffRows(rows, defaults = {}) {
  if (!rows.length) return { lines: [], skipped: 0, errors: ['The file is empty.'] };
  // find the header row within the first 15 rows
  let hi = -1, col = {};
  for (let i = 0; i < Math.min(rows.length, 15) && hi < 0; i++) {
    const h = rows[i].map(norm);
    const found = {};
    for (const [k, al] of Object.entries(ALIASES)) {
      const idx = h.findIndex(x => al.includes(x));
      if (idx >= 0) found[k] = idx;
    }
    if (found.code !== undefined && found.desc_en !== undefined) { hi = i; col = found; }
  }
  if (hi < 0) return { lines: [], skipped: 0, errors: ['Could not find the header row. It needs at least "HS Code" and "Description" columns.'] };
  const defOf = k => (defaults[k] === undefined || defaults[k] === null || defaults[k] === '' || !Number.isFinite(Number(defaults[k])) ? null : Number(defaults[k]));
  if (col.cd === undefined && defOf('cd') === null) return { lines: [], skipped: 0, errors: ['The file has no customs duty (CD) column.'] };

  const lines = [], errors = [], seen = new Set();
  let skipped = 0;
  for (let i = hi + 1; i < rows.length; i++) {
    const r = rows[i];
    const code = normCode(r[col.code]);
    if (!code) { skipped++; continue; } // chapter, heading or note rows
    if (seen.has(code)) { errors.push(`Row ${i + 1}: ${code} appears twice; the first one was kept.`); continue; }
    const line = {
      code,
      heading: code.slice(0, 2) + '.' + code.slice(2, 4),
      en: fitDesc(r[col.desc_en]),
      bn: col.desc_bn !== undefined ? String(r[col.desc_bn] || '').trim().slice(0, 500) : '',
      unit: col.unit !== undefined ? String(r[col.unit] || '').trim().slice(0, 20) : '',
      r: []
    };
    let ok = true;
    for (const k of RATE_KEYS) {
      let v = col[k] !== undefined ? rateVal(r[col[k]]) : null;
      if (v === null) v = defOf(k);
      if (v !== null && !Number.isFinite(v)) { errors.push(`Row ${i + 1}: ${code} has an invalid ${k.toUpperCase()} value "${r[col[k]]}".`); ok = false; break; }
      line.r.push(v);
    }
    if (!ok) continue;
    if (!line.en) line.en = code;
    seen.add(code);
    lines.push(line);
  }
  if (!lines.length && !errors.length) errors.push('No 8-digit HS codes were found in the file.');
  // rates the file leaves unknown, e.g. { RD: 7400 }
  const unknown = {};
  RATE_KEYS.forEach((k, i) => { const n = lines.filter(l => l.r[i] === null).length; if (n) unknown[k.toUpperCase()] = n; });
  return { lines, skipped, errors: errors.slice(0, 50), errorCount: errors.length, unknown };
}

/* Store a version. When activate is true it replaces the active version and
   every changed line remembers its previous rates. */
export async function importTariff(db, { label, fiscalYear = '', official = false, source = '', lines, activate = true, importedBy = '' }) {
  if (!lines || !lines.length) throw new Error('no lines');
  const run = typeof db.savepoint === 'function' ? f => db.savepoint(f) : f => db.begin(f);
  return run(async tx => {
    let prevMap = new Map();
    const act = await tx`select id from tariff_versions where active limit 1`;
    if (act.length) {
      const prev = await tx`select code, cd, sd, rd, vat, ait, at from tariff_lines where version_id = ${act[0].id}`;
      prevMap = new Map(prev.map(p => [p.code, RATE_KEYS.map(k => rate(p[k]))]));
    }
    const [v] = await tx`insert into tariff_versions (label, fiscal_year, official, active, source, line_count, imported_by)
      values (${label}, ${fiscalYear}, ${official}, false, ${source}, ${lines.length}, ${importedBy}) returning id`;
    const recs = lines.map(l => {
      const old = l.prev || prevMap.get(l.code) || null;
      const changed = old && old.some((x, i) => x !== null && l.r[i] !== null && Number(x) !== Number(l.r[i]));
      return {
        version_id: v.id, code: l.code, heading: l.heading || '', desc_en: l.en, desc_bn: l.bn || '', unit: l.unit || '',
        cd: l.r[0], sd: l.r[1], rd: l.r[2], vat: l.r[3], ait: l.r[4], at: l.r[5],
        prev: changed ? tx.json(old.map(rate)) : null
      };
    });
    for (let i = 0; i < recs.length; i += 500) {
      await tx`insert into tariff_lines ${tx(recs.slice(i, i + 500), 'version_id', 'code', 'heading', 'desc_en', 'desc_bn', 'unit', 'cd', 'sd', 'rd', 'vat', 'ait', 'at', 'prev')}`;
    }
    if (activate) {
      await tx`update tariff_versions set active = false where active`;
      await tx`update tariff_versions set active = true where id = ${v.id}`;
    }
    return v.id;
  });
}

export async function activeTariff(db) {
  const r = await db`select id, label, fiscal_year, official, line_count, created_at from tariff_versions where active limit 1`;
  return r[0] || null;
}

/* Builds js/assessed.js from the monthly "Import Statement" PDFs that NBR
   publishes at https://nbr.gov.bd/publications/customs/eng.
   Usage: node scripts/build-assessed.js <folder with the PDFs>   (needs pdftotext) */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const MIN_KG = 10; // below this the value per kg is mostly rounding
const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const nums = s => (s.match(/-?\d[\d,]*/g) || []).map(x => Number(x.replace(/,/g, '')));

/* One statement: { kind: 'c' | 'b', month: '2026-10', rows: [[code, kg, assessed, invoice | null]] } */
export function parseStatement(text, name = 'statement') {
  const kind = /IM-4/.test(text) ? 'c' : /IM-7/.test(text) ? 'b' : '';
  const p = /Period:\s*1st\s+([A-Za-z]+)[\s,]*(\d{4})/.exec(text);
  const mi = p ? MONTHS.findIndex(m => m.slice(0, 3) === p[1].slice(0, 3).toLowerCase()) : -1;
  if (!kind || mi < 0) throw new Error(`${name}: not an NBR import statement`);
  const cols = /Invoice Value/.test(text) ? 3 : 2;
  const tail = new RegExp('\\s' + Array(cols).fill('(-?\\d[\\d,]*)').join('\\s+') + '\\s*$');
  const rows = [];
  let total = null;
  for (const l of text.split(/[\n\f]/)) {
    if (/Grand Total/.test(l)) { total = nums(l); continue; }
    const m = /^\s*(\d{8})\b(.*)$/.exec(l);
    if (!m) continue;
    const n = tail.exec(m[2]);
    if (!n) throw new Error(`${name}: cannot read "${l.trim()}"`);
    const [kg, a, b] = n.slice(1).map(x => Number(x.replace(/,/g, '')));
    rows.push([m[1], kg, a, cols === 3 ? b : null]);
  }
  if (!rows.length) throw new Error(`${name}: no lines`);
  /* Some months carry the two value columns under each other's heading. Assessed
     value includes insurance and landing charge, so it is the larger one on
     practically every line; a file where neither column wins is refused. */
  if (cols === 3) {
    const more = rows.filter(r => r[2] > r[3]).length, less = rows.filter(r => r[2] < r[3]).length;
    if (Math.min(more, less) > 0.05 * (more + less)) throw new Error(`${name}: cannot tell the assessed column from the invoice column`);
    if (less > more) rows.forEach(r => { [r[2], r[3]] = [r[3], r[2]]; });
  }
  if (total) {
    const want = [total[0], ...total.slice(1).sort((x, y) => y - x)];
    want.forEach((t, i) => {
      const sum = rows.reduce((s, r) => s + r[i + 1], 0);
      if (Math.abs(sum - t) > rows.length) throw new Error(`${name}: lines add up to ${sum}, the statement says ${t}`);
    });
  }
  return { kind, month: `${p[2]}-${String(mi + 1).padStart(2, '0')}`, rows };
}

const sig = v => (v >= 100 ? Math.round(v) : Math.round(v * 100) / 100);

/* code -> { c: [...], b: [...] }: BDT per kg [average, lowest month, highest month,
   latest month's value, latest month, number of months, % assessed over invoice] */
export function summarise(statements) {
  const acc = new Map();
  for (const s of statements) for (const [code, kg, av, inv] of s.rows) {
    const k = code + s.kind;
    if (!acc.has(k)) acc.set(k, new Map());
    const m = acc.get(k), x = m.get(s.month) || { kg: 0, av: 0, inv: null };
    x.kg += kg; x.av += av; if (inv !== null) x.inv = (x.inv || 0) + inv;
    m.set(s.month, x);
  }
  const out = {};
  for (const k of [...acc.keys()].sort()) {
    const months = [...acc.get(k)].filter(([, x]) => x.kg >= MIN_KG && x.av > 0).sort((a, b) => (a[0] < b[0] ? -1 : 1));
    if (!months.length) continue;
    const sum = (list, f) => list.reduce((s, [, x]) => s + x[f], 0);
    const per = months.map(([, x]) => x.av / x.kg);
    const both = months.filter(([, x]) => x.inv > 0);
    const code = `${k.slice(0, 4)}.${k.slice(4, 6)}.${k.slice(6, 8)}`;
    out[code] = out[code] || {};
    out[code][k.slice(8)] = [sig(sum(months, 'av') / sum(months, 'kg')), sig(Math.min(...per)), sig(Math.max(...per)), sig(per[per.length - 1]), months[months.length - 1][0], months.length,
      both.length ? Math.round((sum(both, 'av') / sum(both, 'inv') - 1) * 100) : null];
  }
  return out;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const dir = process.argv[2];
  if (!dir) { console.error('Usage: node scripts/build-assessed.js <folder with the PDFs>'); process.exit(1); }
  const files = fs.readdirSync(dir).filter(f => /^Import_Statement.*\.pdf$/i.test(f)).sort();
  const seen = new Set();
  const st = files.map(f => {
    const s = parseStatement(execFileSync('pdftotext', ['-layout', path.join(dir, f), '-'], { encoding: 'utf8', maxBuffer: 1 << 26 }), f);
    if (seen.has(s.kind + s.month)) throw new Error(`${f}: ${s.month} is there twice`);
    seen.add(s.kind + s.month);
    return s;
  });
  const codes = summarise(st);
  const months = kind => st.filter(s => s.kind === kind).map(s => s.month).sort();
  const head = `/* Average customs assessed value per kg (BDT), from NBR's monthly import statements.
   Generated by scripts/build-assessed.js; do not edit by hand.
   c = commercial (IM-4), b = bond (IM-7): [average, lowest month, highest month,
   latest value, latest month, months with imports, % assessed over invoice] */\n`;
  const body = Object.entries(codes).map(([c, v]) => JSON.stringify(c) + ':' + JSON.stringify(v)).join(',\n');
  fs.writeFileSync(new URL('../js/assessed.js', import.meta.url), `${head}globalThis.DD_ASSESSED = {"months":${JSON.stringify({ c: months('c'), b: months('b') })},"codes":{\n${body}\n}};\n`);
  console.log(`${files.length} statements, ${Object.keys(codes).length} codes`);
}

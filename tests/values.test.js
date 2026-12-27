import test from 'node:test';
import assert from 'node:assert/strict';
import '../js/assessed.js';
import '../js/min-values.js';
import { parseStatement, summarise } from '../scripts/build-assessed.js';
import { bundledLines } from '../lib/official-tariff.js';
import { cleanRows } from '../lib/routes/data.js';

const codes = bundledLines().map(l => l.code.replace(/\./g, ''));

const page = (kind, period, head, lines, total) => `Import Statement(${kind})\nPeriod: 1st ${period}\n HSCODE  Tarrif Description  Net_WT (kg)  ${head}\n${lines.join('\n')}\nGrand Total   ${total}\n`;
const H3 = 'Assess Value (Tk)    Invoice Value (Tk)';

test('a statement is read, with two and three columns', () => {
  const a = parseStatement(page('IM-4-Commecial', 'December 2025 to 31st December,2025', 'Assess Value (Tk)', ['08081090   Apples, over 2.5 kg      1,000     90,000', '\f08081090   Apples    100     8,000'], '1,100   98,000'));
  assert.deepEqual([a.kind, a.month, a.rows.length], ['c', '2025-12', 2]);
  assert.deepEqual(a.rows[0], ['08081090', 1000, 90000, null]);
  const b = parseStatement(page('IM-7-Bond', 'Novemmber,2026 to 30th November,2026', H3, ['08081090   Apples   1,000   90,000   80,000'], '1,000  90,000  80,000'));
  assert.deepEqual([b.kind, b.month, b.rows[0]], ['b', '2026-11', ['08081090', 1000, 90000, 80000]]);
});

test('swapped value columns are put right, unclear or wrong files are refused', () => {
  const rows = ['08081090   Apples   1,000   80,000   90,000', '08051090   Oranges   10   800   900'];
  assert.deepEqual(parseStatement(page('IM-4', 'April,2026', H3, rows, '1,010  90,900  80,800')).rows[1], ['08051090', 10, 900, 800]);
  assert.throws(() => parseStatement(page('IM-4', 'April,2026', H3, [rows[0], '08051090   Oranges   10   900   800'], '1,010  90,900  80,800')), /cannot tell/);
  assert.throws(() => parseStatement(page('IM-4', 'April,2026', H3, rows, '1,010  95,900  80,800')), /add up/);
});

test('averages are weighted, and tiny months are left out', () => {
  const s = (month, rows) => ({ kind: 'c', month, rows });
  const r = summarise([s('2026-04', [['08081090', 100, 9000, 8000], ['08081090', 100, 11000, 8000]]), s('2026-05', [['08081090', 800, 64000, null]]), s('2026-10', [['08081090', 3, 9000, 1]])]);
  assert.deepEqual(r, { '0808.10.90': { c: [84, 80, 100, 80, '2026-05', 2, 25] } });
});

test('the shipped values are sane', () => {
  const a = globalThis.DD_ASSESSED, list = Object.entries(a.codes);
  assert.ok(list.length > 5000);
  assert.deepEqual(a.months.c, [...a.months.c].sort());
  for (const [c, v] of list) for (const x of Object.values(v)) {
    assert.match(c, /^\d{4}\.\d\d\.\d\d$/);
    assert.ok(x[1] <= x[0] && x[0] <= x[2] && x[5] >= 1, c);
  }
  // apples have one minimum value, 0.70 USD/kg: customs assesses them at that, plus insurance and landing
  const usd = a.codes['0808.10.90'].c[0] / 1.0201 / 0.7;
  assert.ok(usd > 118 && usd < 127, 'implied exchange rate ' + usd);
});

test('every minimum value points to codes in the tariff', () => {
  assert.ok(globalThis.DD_MIN_VALUES.length > 150);
  for (const [scope, unit, goods, usd] of globalThis.DD_MIN_VALUES) {
    assert.ok(unit && goods && (typeof usd === 'string' || usd > 0), scope);
    for (const s of scope.split(' ')) assert.ok(codes.some(c => c.startsWith(s.replace(/[-.]/g, ''))), s);
  }
});

test('the minimum values follow the gazette where it is easy to misread', () => {
  const all = globalThis.DD_MIN_VALUES.flatMap(r => r[0].split(' '));
  assert.ok(!all.includes('2710.19.69'), 'listed without a value');
  assert.ok(!all.some(c => c.startsWith('3403')), 'removed by SRO 242/2026');
});

test('a costing row keeps its assessed price, and may have none', () => {
  const [a, b] = cleanRows([{ code: '0808.10.90', aval: 0.7, arate: 121.5 }, { code: '0808.10.90' }]);
  assert.equal(a.aval, 0.7);
  assert.equal(a.arate, 121.5);
  assert.equal(b.aval, null);
});

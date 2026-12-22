import test from 'node:test';
import assert from 'node:assert/strict';
import { parseCsv, mapTariffRows, normCode } from '../lib/tariff.js';
import { cleanResult } from '../lib/ai.js';
import { routePath } from '../lib/router.js';

test('csv parser handles quotes, BOM, semicolons and blank lines', () => {
  assert.deepEqual(parseCsv('\ufeffa,b\r\n"x, y","he said ""hi"""\n\n1,2'), [['a', 'b'], ['x, y', 'he said "hi"'], ['1', '2']]);
  assert.deepEqual(parseCsv('a;b\n1;2'), [['a', 'b'], ['1', '2']]);
  assert.deepEqual(parseCsv('a\tb\n1\t2'), [['a', 'b'], ['1', '2']]);
});

test('codes are normalised to XXXX.XX.XX', () => {
  assert.equal(normCode('85395200'), '8539.52.00');
  assert.equal(normCode('8539.52.00'), '8539.52.00');
  assert.equal(normCode(' 8539 52 00 '), '8539.52.00');
  assert.equal(normCode('8539.52'), null);
  assert.equal(normCode(null), null);
});

test('mapTariffRows finds headers by common names', () => {
  const m = mapTariffRows([['H.S. Code', 'Description of Goods', 'Customs Duty', 'Supplementary Duty', 'Regulatory Duty', 'VAT', 'AIT', 'Advance Tax'], ['85044090', 'Chargers', '10', '0', '0', '15', '5', '5']]);
  assert.equal(m.lines.length, 1);
  assert.deepEqual(m.lines[0].r, [10, 0, 0, 15, 5, 5]);
  assert.equal(m.lines[0].heading, '85.04');
});

test('cleanResult drops bad codes, clamps confidence, keeps 4', () => {
  const r = cleanResult({ status: 'ok', product_en: 'X', product_bn: 'Y', questions: [{ en: 'Q', bn: 'প' }], candidates: [
    { code: '1234.56.78', confidence: 150 }, { code: '12345678', confidence: 10 }, { code: 'abc', confidence: 90 },
    { code: '1111.11.11', confidence: -5 }, { code: '2222.22.22', confidence: 40.6 }, { code: '3333.33.33', confidence: 20 }, { code: '4444.44.44', confidence: 30 }
  ] });
  assert.deepEqual(r.candidates.map(c => [c.code, c.conf]), [['1234.56.78', 100], ['2222.22.22', 41], ['4444.44.44', 30], ['3333.33.33', 20]]);
  assert.deepEqual(r.questions, [['Q', 'প']]);
  assert.equal(cleanResult({ status: 'ok', candidates: [] }).status, 'need_more_info');
  assert.equal(cleanResult({ status: 'not_a_product', candidates: [{ code: '12345678', confidence: 5 }] }).candidates.length, 0);
  assert.equal(cleanResult(null).status, 'need_more_info');
});

test('routePath reads the Vercel rewrite and direct paths', () => {
  assert.deepEqual(routePath({ url: '/api/main?route=team/abc/resend&x=1' }).path, '/team/abc/resend');
  assert.equal(routePath({ url: '/api/main?route=auth/invite&t=tok' }).query.get('t'), 'tok');
  assert.equal(routePath({ url: '/api/costings/1' }).path, '/costings/1');
});

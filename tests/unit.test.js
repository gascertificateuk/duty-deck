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

test('cleanResult drops bad codes, sorts by fit, sets wrong codes apart', () => {
  const r = cleanResult({ status: 'ok', product_en: 'X', product_bn: 'Y', questions: [{ en: 'Q', bn: 'প', options: [{ en: 'A', bn: '' }] }], candidates: [
    { code: '1234.56.78', verdict: 'if', confidence: 150 }, { code: '12345678', confidence: 10 }, { code: 'abc', confidence: 90 },
    { code: '1111.11.11', verdict: 'fits', confidence: -5 }, { code: '2222.22.22', verdict: 'fits', confidence: 40.6, cond_en: 'It is red' },
    { code: '3333.33.33', verdict: 'no', confidence: 20, why_en: 'Not a lamp' }
  ] });
  assert.deepEqual(r.candidates.map(c => [c.code, c.conf, c.verdict]), [['2222.22.22', 41, 'fits'], ['1111.11.11', 0, 'fits'], ['1234.56.78', 100, 'if']]);
  assert.deepEqual(r.candidates[0].cond, ['It is red', '']);
  assert.deepEqual(r.avoid.map(a => [a.code, a.why[0]]), [['3333.33.33', 'Not a lamp']]);
  assert.deepEqual(r.questions, [{ q: ['Q', 'প'], options: [['A', '']] }]);
  assert.equal(cleanResult({ status: 'ok', candidates: [] }).status, 'need_more_info');
  assert.equal(cleanResult({ status: 'not_a_product', candidates: [{ code: '12345678', confidence: 5 }] }).candidates.length, 0);
  assert.equal(cleanResult(null).status, 'need_more_info');
});

test('a code ruled out on a guess is shown with its condition, not as wrong', () => {
  const no = (code, basis, cond_en) => ({ code, verdict: 'no', basis, confidence: 20, cond_en, why_en: 'Usually for homes' });
  const r = cleanResult({ status: 'ok', candidates: [{ code: '9403.20.90', verdict: 'fits', basis: 'assumed', confidence: 90 },
    no('9403.10.00', 'assumed', 'It is used in offices'), no('7326.90.90', 'nature', 'x'), no('9403.99.00', 'assumed', '')] });
  assert.deepEqual(r.candidates.map(c => [c.code, c.verdict, c.cond[0]]), [['9403.20.90', 'fits', ''], ['9403.10.00', 'if', 'It is used in offices']]);
  assert.equal(r.candidates[1].info.why[0], '');
  assert.deepEqual(r.avoid.map(a => [a.code, !!a.open]), [['7326.90.90', false], ['9403.99.00', true]]);
});

test('routePath reads the Vercel rewrite and direct paths', () => {
  assert.deepEqual(routePath({ url: '/api/main?route=team/abc/resend&x=1' }).path, '/team/abc/resend');
  assert.equal(routePath({ url: '/api/main?route=auth/invite&t=tok' }).query.get('t'), 'tok');
  assert.equal(routePath({ url: '/api/costings/1' }).path, '/costings/1');
});

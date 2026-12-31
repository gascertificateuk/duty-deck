/* The finder: checked lists, photo search, answers to questions, slow models. */
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { GUIDE } from '../lib/hs-guide.js';
import { guideFor, withGuide } from '../lib/hs.js';
import { fitDesc, parseCsv } from '../lib/tariff.js';
import { freshDb, startServer, client, startFakeAi } from './helpers.js';

const tariff = parseCsv(fs.readFileSync(new URL('../data/bd-tariff-2026-27.csv', import.meta.url), 'utf8'));
const head = tariff.findIndex(r => r.some(c => /description/i.test(c)));
const col = re => tariff[head].findIndex(c => re.test(c));
const lines = tariff.slice(head + 1).map(r => ({ code: r[col(/code/i)], d: r[col(/description/i)] }));

test('every code in the checked list exists in the official tariff and says when it applies', () => {
  const have = new Set(lines.map(l => l.code));
  const all = GUIDE.flatMap(g => g.codes);
  assert.deepEqual(all.filter(c => !have.has(c.code)).map(c => c.code), []);
  assert.deepEqual(all.filter(c => !c.cond[0] || !c.cond[1]).map(c => c.code), []);
  assert.deepEqual(GUIDE.filter(g => new Set(g.codes.map(c => c.code)).size !== g.codes.length || g.codes[0].other).map(g => g.names), []);
});

test('tariff descriptions keep their last words, the ones that tell lines apart', () => {
  assert.match(lines.find(l => l.code === '8517.62.70').d, /smart watch/i);
  // two car lines are left as published: the customs site words them differently
  assert.deepEqual(lines.filter(l => l.d.length === 500).map(l => l.code), ['8703.50.25', '8703.60.26']);
  const long = 'x'.repeat(700) + ' Smart watch';
  assert.equal(fitDesc(long).length <= 500, true);
  assert.match(fitDesc(long), /Smart watch$/);
});

test('a product name finds its checked list, a part of it does not', () => {
  const first = q => (guideFor(q)[0] || {}).code;
  assert.match(first('LED bulb 9W E27'), /^8539\.52/);
  assert.match(first('এলইডি বাল্ব'), /^8539\.52/);
  assert.equal(first('smart watch with GPS'), '8517.62.70');
  assert.equal(first('car floor mat PVC'), first('গাড়ির ম্যাট'));
  assert.deepEqual(guideFor('fan belt'), []);
  assert.equal(first('charger cable'), '8544.42.00');
  assert.deepEqual(guideFor('asdf qwerty'), []);
});

test('checked codes join only when the AI agrees on the product, and stay out when it rules them out', () => {
  const g = guideFor('led bulb'), c = (code, conf, verdict = 'fits') => ({ code, conf, verdict, info: {} });
  const other = { candidates: [c('3926.90.99', 80)], avoid: [] };
  assert.equal(withGuide(other, g), other);
  const yes = withGuide({ candidates: [c(g[0].code, 90), c('3926.90.99', 5)], avoid: [{ code: g[1].code }] }, g);
  assert.equal(yes.candidates[0].code, g[0].code);
  assert.equal(yes.candidates[0].checked, true);
  assert.ok(!yes.candidates.some(x => x.code === '3926.90.99'), 'a weak guess beside checked codes goes');
  assert.ok(!yes.candidates.some(x => x.code === g[1].code));
  assert.ok(yes.candidates.slice(1).every(x => x.verdict === 'if' && x.cond[0] && x.conf === null));
});

let srv, ai, o;
const JPG = 'data:image/jpeg;base64,/9j/4AAQ';
before(async () => {
  ai = await startFakeAi();
  srv = await startServer({ DATABASE_URL: await freshDb('dd_finder_test'), GEMINI_API_KEY: 'fake', GEMINI_BASE_URL: ai.url, ANTHROPIC_API_KEY: '', BUNDLED_TARIFF: 'on' });
  o = client(srv.url);
  await o.post('/auth/signup', { name: 'Arif Hossain', company: 'Meghna', email: 'a@x.test', mobile: '01711555010', password: 'secret-pass-1' });
});
after(async () => { await srv.stop(); await ai.stop(); });

test('photos alone: all are sent, and the product seen in them brings its checked codes', async () => {
  const n = ai.calls.length;
  const r = await o.post('/hs/find', { desc: '', images: [JPG, JPG] });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(r.data.seen.product[0], 'rice cooker');
  assert.equal(r.data.candidates[0].code, '8516.60.00');
  assert.ok(r.data.candidates.length >= 2);
  const sent = ai.calls.slice(n).map(c => c.body.contents[0].parts);
  assert.deepEqual(sent.map(p => p.filter(x => x.inlineData).length), [2, 2]);
  assert.match(JSON.stringify(sent[1]), /First look at the goods: rice cooker\. 700W/);
});

test('there is always something to compare: close codes are set apart, never offered', async () => {
  const r = (await o.post('/hs/find', { desc: '', images: [JPG] })).data;
  assert.ok(r.candidates.length + r.avoid.length >= 3);
  const all = r.candidates.concat(r.avoid).map(c => c.code);
  assert.equal(new Set(all).size, all.length);
  assert.ok(all.every(c => c.startsWith('8516')));
  assert.equal(r.candidates[0].info.diff[0], 'Differs');
  const near = (await o.post('/hs/find', { desc: 'power bank', quick: true })).data;
  assert.ok(near.candidates.length + near.avoid.length >= 3);
  assert.ok(near.avoid.every(a => a.near && a.title[0]));
});

test('a guess of the AI does not take a checked code away', () => {
  const g = guideFor('steel almirah'), fit = { code: '9403.20.90', conf: 90, verdict: 'fits', info: {} };
  const codes = avoid => withGuide({ candidates: [fit], avoid }, g).candidates.map(c => c.code);
  assert.ok(codes([{ code: '9403.10.00', open: true }]).includes('9403.10.00'));
  assert.ok(!codes([{ code: '9403.10.00' }]).includes('9403.10.00'));
});

test('LLDPE lists both codes it can fall under', () => {
  assert.deepEqual(guideFor('LLDPE granules').filter(c => !c.other).map(c => c.code), ['3901.10.00', '3901.40.00']);
  assert.equal(guideFor('LDPE')[0].code, '3901.10.00');
  assert.equal(guideFor('hdpe')[0].code, '3901.20.00');
});

test('answers to the questions reach the AI', async () => {
  await o.post('/hs/find', { desc: 'led bulb', facts: 'For vehicles? No' });
  assert.match(JSON.stringify(ai.calls[ai.calls.length - 1].body), /More facts from the user: For vehicles\? No/);
});

test('quick answers come without the AI and are not kept', async () => {
  const n = ai.calls.length, kept = (await o.get('/hs/recent')).data.searches.length;
  const r = await o.post('/hs/find', { desc: 'smart watch', quick: true });
  assert.equal(r.data.candidates[0].code, '8517.62.70');
  assert.equal(ai.calls.length, n);
  assert.equal((await o.get('/hs/recent')).data.searches.length, kept);
});

test('a typed HS code shows its lines without the AI', async () => {
  const n = ai.calls.length;
  const r = await o.post('/hs/find', { desc: '8516.60' });
  assert.equal(r.data.mode, 'code');
  assert.ok(r.data.candidates.length && r.data.candidates.every(c => c.code.startsWith('8516.60')));
  assert.equal(ai.calls.length, n);
});

test('a slow model does not hold up the search', { timeout: 30000 }, async () => {
  const t0 = Date.now();
  const r = await o.post('/hs/find', { desc: 'slow-test led bulb' });
  assert.equal(r.data.mode, 'ai');
  assert.ok(Date.now() - t0 < 12000, `${Date.now() - t0} ms`);
});

import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import postgres from 'postgres';
import '../js/hs6.js';
import '../js/hs-search.js';
import { bundledLines } from '../lib/official-tariff.js';
import { freshDb, startServer, client } from './helpers.js';

const lines = bundledLines();
const by = new Map(lines.map(l => [l.code, l]));

test('the bundled tariff is complete and has sane rates', () => {
  assert.equal(lines.length, 7465);
  assert.equal(new Set(lines.map(l => l.code.slice(0, 2))).size, 97, 'every chapter except the reserved 77');
  for (const l of lines) {
    assert.ok(l.en.length >= 4, l.code);
    const [cd, sd, rd, vat, ait, at] = l.r;
    assert.ok(cd === null || [0, 1, 3, 5, 6, 10, 15, 25].includes(cd), l.code + ' CD ' + cd);
    assert.ok(sd === null || sd <= 500, l.code + ' SD ' + sd);
    assert.ok(rd === null || rd <= 25, l.code + ' RD ' + rd);
    assert.ok(vat === null || vat <= 15, l.code + ' VAT ' + vat);
    assert.ok(ait === null || ait <= 20, l.code + ' AIT ' + ait);
    assert.ok(at === null || at === 0 || at === 7.5, l.code + ' AT ' + at);
  }
});

test('rates match the published 2026-27 changes', () => {
  // NBR budget lists: [CD, SD, RD, VAT, AIT, AT], undefined = not in the list
  const want = {
    '8443.32.10': [, , , 0, 2], '8504.40.50': [, , , 0, 0, 0], '8470.50.10': [, , , , , 0], '8421.29.30': [, , , 0, 0],
    '0508.00.00': [, , , 15, , 7.5], '2601.11.00': [, , , 15], '9612.10.00': [, , , 15, 5],
    '6109.10.00': [25, 30, 0], '3304.99.90': [25, 45, 20], '8517.13.00': [25, 0, 5, 15, 5, 7.5]
  };
  for (const [code, r] of Object.entries(want)) r.forEach((v, i) => { if (v !== undefined) assert.equal(by.get(code).r[i], v, code + ' rate ' + i); });
  assert.equal(by.get('1701.99.00').r[0], null, 'a fixed amount per tonne is not a percentage');
  assert.match(by.get('1701.99.00').en, /BDT 4000 per MT/);
});

let srv, env;
before(async () => { env = { DATABASE_URL: await freshDb('dd_bundled_test'), BUNDLED_TARIFF: '', ADMIN_EMAILS: 'a@x.test', GEMINI_API_KEY: '', GOOGLE_API_KEY: '', ANTHROPIC_API_KEY: '' }; srv = await startServer(env); });
after(async () => { if (srv) await srv.stop(); });

test('a new database gets the tariff by itself, and an admin import is kept', async () => {
  const c = client(srv.url), other = client(srv.url);
  const [su] = await Promise.all([c.post('/auth/signup', { company: 'Test Co', name: 'Arif Khan', email: 'a@x.test', mobile: '01711000000', password: 'password123' }), other.get('/auth/me')]);
  assert.ok(su.status < 300, JSON.stringify(su.data));
  const t = await c.get('/tariff');
  assert.equal(t.data.version.official, true);
  assert.equal(t.data.lines.length, 7465);
  assert.ok(JSON.stringify(t.data).length < 4_000_000, 'fits in a Vercel response');
  assert.equal((await c.get('/admin/tariff')).data.versions.length, 1, 'loaded once');
  const f = await c.post('/hs/find', { desc: 'LED bulb 9W E27' });
  assert.equal(f.data.candidates[0].code, '8539.52.00');
  assert.deepEqual(f.data.candidates[0].line.r, [25, 0, 5, 15, 5, 7.5]);
  assert.equal((await c.post('/admin/tariff', { csv: 'HS Code,Description,CD\n85395200,LED lamps,20', label: 'Mine', official: true })).status, 201);
  await srv.stop(); srv = await startServer(env);
  const c2 = client(srv.url);
  await c2.post('/auth/login', { email: 'a@x.test', password: 'password123' });
  assert.equal((await c2.get('/tariff')).data.version.label, 'Mine');
});

test('a preview site on a shared database leaves the active tariff alone', async () => {
  const { loadBundledTariff, BUNDLED } = await import('../lib/official-tariff.js');
  const db = postgres(env.DATABASE_URL, { max: 1, onnotice: () => {} });
  try {
    await db`delete from tariff_versions where label = 'Mine'`;
    await db`update tariff_versions set active = true`;
    await db`update dd_meta set value = 'older' where key = ${BUNDLED.key}`;
    process.env.VERCEL_ENV = 'preview';
    assert.equal(await loadBundledTariff(db), false);
    assert.equal((await db`select value from dd_meta where key = ${BUNDLED.key}`)[0].value, 'older');
    delete process.env.VERCEL_ENV;
    assert.equal(await loadBundledTariff(db), true, 'the live site does load it');
  } finally { delete process.env.VERCEL_ENV; await db.end(); }
});

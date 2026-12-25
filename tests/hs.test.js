import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import postgres from 'postgres';
import '../js/hs6.js';
import '../js/hs-search.js';
import { freshDb, startServer, client } from './helpers.js';

const HS = globalThis.DD_SEARCH;
const top = q => (HS.search(q)[0] || {}).code;

test('the HS 2022 list is complete', () => {
  assert.equal(HS.subs().size, 5612);
  assert.match(HS.sub('8539.52'), /LED\) lamps/);
  assert.equal(HS.sub('8539.59'), '');
  assert.equal(HS.norm('85395200'), '8539.52.00');
  assert.equal(HS.norm('853952'), '8539.52');
  assert.equal(HS.norm('8539'), '');
});

test('every trade name points to codes that exist', () => {
  const bad = HS.aliases().flatMap(a => a.codes.filter(c => !HS.sub(c)).map(c => a.w.join(' ') + ' ' + c));
  assert.deepEqual(bad, []);
});

test('common products find the right subheading', () => {
  const cases = {
    'LED bulb 9W, E27 screw cap, 230V, retail box': '8539.52', 'USB-C wall charger 20W for mobile phones': '8504.40', 'laptop charger': '8504.40', 'laptop computer 14 inch': '8471.30',
    'Front disc brake pad set for Toyota Axio, mounted on steel plate': '8708.30', '100% cotton woven fabric, printed floral, plain weave, 130 GSM': '5208.52',
    'rice cooker 1.8 litre': '8516.60', 'থ্রি পিস কাপড়': '5208.52', 'power bank 10000mAh': '8507.60', 'T-shirt cotton': '6109.10', 'smartphone': '8517.13', 'এলইডি বাল্ব ৯ ওয়াট': '8539.52', 'মোবাইল ফোন': '8517.13', 'খেলনা গাড়ি': '9503.00',
    'mobile phone cover': '3926.90', 'sodium bicarbonate': '2836.30', 'frozen shrimp': '0306.17', 'milk powder': '0402.21', '1.5 ton AC': '8415.10'
  };
  for (const [q, code] of Object.entries(cases)) assert.equal(top(q), code, q);
  assert.equal(top('asdf qwerty'), undefined);
});

/* A database made by the first version of the app, with its made-up sample tariff. */
let srv, url;
before(async () => { url = await freshDb('dd_upgrade_test'); });
after(async () => { if (srv) await srv.stop(); });
test('upgrade switches the old sample tariff off and keeps it out', async () => {
  const db = postgres(url, { max: 1, onnotice: () => {} });
  await db.unsafe(`create extension if not exists pgcrypto;
    create table dd_meta (key text primary key, value text not null); insert into dd_meta values ('schema_version', '1');
    create table tariff_versions (id uuid primary key default gen_random_uuid(), label text not null, fiscal_year text not null default '', official boolean not null default false, active boolean not null default false,
      source text not null default '', line_count int not null default 0, imported_by text not null default '', created_at timestamptz not null default now());
    create table tariff_lines (version_id uuid not null references tariff_versions(id) on delete cascade, code text not null, heading text not null default '', desc_en text not null default '', desc_bn text not null default '', unit text not null default '',
      cd numeric not null default 0, sd numeric not null default 0, rd numeric not null default 0, vat numeric not null default 0, ait numeric not null default 0, at numeric not null default 0, prev jsonb, primary key (version_id, code));
    insert into tariff_versions (label, active, source, line_count) values ('Sample rates', true, 'DutyDeck sample data', 1);
    insert into tariff_lines (version_id, code, desc_en, cd) select id, '8539.52.00', 'LED lamps', 25 from tariff_versions;`);
  srv = await startServer({ DATABASE_URL: url, ADMIN_EMAILS: 'a@x.test', GEMINI_API_KEY: '', GOOGLE_API_KEY: '', ANTHROPIC_API_KEY: '' });
  const c = client(srv.url);
  assert.equal((await c.post('/auth/signup', { name: 'Arif Hossain', company: 'Meghna', email: 'a@x.test', mobile: '01711555010', password: 'secret-pass-1' })).status, 201);
  assert.equal((await c.get('/tariff')).data.version, null);
  const v = (await c.get('/admin/tariff')).data.versions;
  assert.equal(v.length, 1);
  assert.equal((await c.post('/admin/tariff/' + v[0].id + '/activate')).data.error, 'sample_tariff');
  // a rate can now be unknown
  assert.equal((await c.post('/admin/tariff', { csv: 'HS Code,Description,CD\n85395200,LED lamps,25', label: 'CD only' })).status, 201);
  const t = (await c.get('/tariff')).data;
  assert.deepEqual(t.lines[0].r, [25, null, null, null, null, null]);
  assert.equal(t.lines[0].p, undefined, 'sample rates do not count as earlier rates');
  assert.equal((await c.post('/hs/find', { desc: 'led bulb' })).data.candidates[0].code, '8539.52.00');
  await db.end();
});

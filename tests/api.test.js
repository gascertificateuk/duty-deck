import test, { before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { freshDb, startServer, client, startFakeAi, TARIFF_CSV } from './helpers.js';

let srv, ai, dbUrl;
const OWNER = { name: 'Arif Hossain', company: 'Meghna Traders', email: 'arif@meghna.test', mobile: '01711555010', password: 'secret-pass-1' };
const ROW = { id: 'r1', name: 'LED bulb 9W', img: 'led', code: '8539.52.00', cands: ['8539.52.00', '9405.42.00'], qty: 20000, unit: 'pcs', price: 0.42, term: 'CFR', freight: 0, ins: 84, rate: 122.5, lc: 4200, cnf: 18000, transport: 14000, other: 3500 };

before(async () => {
  ai = await startFakeAi();
  dbUrl = await freshDb('dd_api_test');
  srv = await startServer({ DATABASE_URL: dbUrl, ADMIN_EMAILS: 'arif@meghna.test', GEMINI_API_KEY: 'fake', GEMINI_BASE_URL: ai.url, AI_DAILY_LIMIT: '7', ANTHROPIC_API_KEY: '' });
});
after(async () => { await srv.stop(); await ai.stop(); });

describe('auth', () => {
  test('health and anonymous me', async () => {
    const c = client(srv.url);
    assert.equal((await c.get('/health')).data.ok, true);
    const me = await c.get('/auth/me');
    assert.equal(me.status, 200);
    assert.equal(me.data.user, null);
    assert.equal((await c.get('/dashboard')).status, 401);
    assert.equal((await c.get('/nope')).status, 404);
    assert.equal((await c.put('/health', {})).status, 405);
  });

  test('signup validates every field', async () => {
    const c = client(srv.url);
    const bads = [
      [{ ...OWNER, name: 'A' }, 'need_name'], [{ ...OWNER, company: '' }, 'need_company'], [{ ...OWNER, email: 'x@' }, 'bad_email'],
      [{ ...OWNER, mobile: '12345' }, 'bad_mobile'], [{ ...OWNER, password: 'short' }, 'bad_pw8']
    ];
    for (const [b, code] of bads) {
      const r = await c.post('/auth/signup', b);
      assert.equal(r.status, 400, code);
      assert.equal(r.data.error, code);
    }
    const r415 = await c.raw('POST', '/auth/signup', 'name=x', { headers: { 'content-type': 'application/x-www-form-urlencoded' } });
    assert.equal(r415.status, 415);
    const rj = await c.raw('POST', '/auth/signup', '{bad json', { headers: { 'content-type': 'application/json' } });
    assert.equal(rj.data.error, 'bad_json');
  });

  test('signup, me, logout, login', async () => {
    const c = client(srv.url);
    const r = await c.post('/auth/signup', OWNER);
    assert.equal(r.status, 201);
    assert.equal(r.data.user.role, 'owner');
    assert.equal(r.data.company.company, 'Meghna Traders');
    assert.equal(r.data.tariff, null);
    assert.equal(r.data.features.admin, true);
    assert.equal(r.data.features.ai, true);
    assert.match(r.headers.get('set-cookie'), /HttpOnly/);
    assert.match(r.headers.get('set-cookie'), /SameSite=Lax/);
    const me = await c.get('/auth/me');
    assert.equal(me.data.user.email, OWNER.email);
    const dup = await client(srv.url).post('/auth/signup', { ...OWNER, email: 'ARIF@meghna.test' });
    assert.equal(dup.status, 409);
    await c.post('/auth/logout');
    assert.equal((await c.get('/auth/me')).data.user, null);
    const bad = await c.post('/auth/login', { email: OWNER.email, password: 'wrong-password' });
    assert.equal(bad.status, 401);
    assert.equal(bad.data.error, 'bad_login');
    const nouser = await c.post('/auth/login', { email: 'nobody@x.test', password: 'whatever1' });
    assert.equal(nouser.data.error, 'bad_login');
    const ok = await c.post('/auth/login', { email: OWNER.email.toUpperCase(), password: OWNER.password });
    assert.equal(ok.status, 200);
    assert.equal(ok.data.user.name, OWNER.name);
  });

  test('tampered cookie is rejected', async () => {
    const c = client(srv.url);
    await c.post('/auth/login', { email: OWNER.email, password: OWNER.password });
    const [k, v] = c.cookie.split('=');
    c.cookie = k + '=' + v.slice(0, -2) + (v.endsWith('A') ? 'B' : 'A') + v.slice(-1);
    assert.equal((await c.get('/auth/me')).data.user, null);
  });

  test('login is rate limited per email', async () => {
    const c = client(srv.url);
    await c.post('/auth/signup', { ...OWNER, email: 'limit@x.test' });
    let last;
    for (let i = 0; i < 11; i++) last = await c.post('/auth/login', { email: 'limit@x.test', password: 'wrong-' + i });
    assert.equal(last.status, 429);
    const right = await c.post('/auth/login', { email: 'limit@x.test', password: OWNER.password });
    assert.equal(right.status, 429, 'still blocked inside the window');
  });

  test('forgot without email service, reset with bad token, change password', async () => {
    const c = client(srv.url);
    const f = await c.post('/auth/forgot', { email: OWNER.email });
    assert.equal(f.data.emailEnabled, false);
    const r = await c.post('/auth/reset', { token: 'x'.repeat(40), password: 'newpassword1' });
    assert.equal(r.data.error, 'bad_token');
    await c.post('/auth/signup', { ...OWNER, email: 'pw@x.test' });
    const old = c.cookie;
    assert.equal((await c.post('/auth/password', { current: 'nope-nope', next: 'another-pass-2' })).data.error, 'bad_current');
    const ch = await c.post('/auth/password', { current: OWNER.password, next: 'another-pass-2' });
    assert.equal(ch.status, 200);
    // the old session cookie stops working, the new one works
    const stale = client(srv.url); stale.cookie = old;
    assert.equal((await stale.get('/auth/me')).data.user, null);
    assert.equal((await c.get('/auth/me')).data.user.email, 'pw@x.test');
    assert.equal((await client(srv.url).post('/auth/login', { email: 'pw@x.test', password: 'another-pass-2' })).status, 200);
  });
});

describe('team and roles', () => {
  const owner = () => { const c = client(srv.url); return c.post('/auth/login', { email: OWNER.email, password: OWNER.password }).then(() => c); };

  test('invite, accept, staff limits, role change, remove', async () => {
    const o = await owner();
    const inv = await o.post('/team', { name: 'Nusrat Jahan', email: 'Nusrat@Meghna.test', role: 'staff' });
    assert.equal(inv.status, 201);
    assert.equal(inv.data.member.status, 'invited');
    assert.equal(inv.data.emailed, false);
    const tok = new URL(inv.data.inviteUrl.replace('#accept?', 'accept?')).searchParams.get('t');
    assert.ok(tok && tok.length > 30);
    assert.equal((await o.post('/team', { name: 'Again', email: 'nusrat@meghna.test' })).status, 409);
    // invited user cannot log in yet
    const s = client(srv.url);
    assert.equal((await s.post('/auth/login', { email: 'nusrat@meghna.test', password: 'whatever12' })).data.error, 'invite_pending');
    const info = await s.get('/auth/invite?t=' + encodeURIComponent(tok));
    assert.equal(info.data.company, 'Meghna Traders');
    assert.equal(info.data.email, 'nusrat@meghna.test');
    const acc = await s.post('/auth/accept', { token: tok, name: 'Nusrat Jahan', password: 'staffpass1' });
    assert.equal(acc.status, 200);
    assert.equal(acc.data.user.role, 'staff');
    assert.equal(acc.data.features.admin, false);
    assert.equal((await s.post('/auth/accept', { token: tok, name: 'X y', password: 'staffpass1' })).data.error, 'bad_token', 'invite works once');
    // staff can read the team but not change it, nor company settings
    assert.equal((await s.get('/team')).data.members.length, 2);
    assert.equal((await s.post('/team', { name: 'Hack Er', email: 'h@x.test' })).status, 403);
    assert.equal((await s.put('/company', { company: 'Hacked', rate: 1, cnf: 1, lcPct: 1, transport: 1, insPct: 1 })).status, 403);
    assert.equal((await s.get('/admin/tariff')).status, 403);
    // owner changes role, cannot change self, cannot remove self
    const me = (await o.get('/auth/me')).data.user;
    const sid = acc.data.user.id;
    assert.equal((await o.patch('/team/' + me.id, { role: 'staff' })).status, 403);
    assert.equal((await o.patch('/team/' + sid, { role: 'boss' })).status, 400);
    assert.equal((await o.patch('/team/' + sid, { role: 'owner' })).data.member.role, 'owner');
    assert.equal((await s.get('/auth/me')).data.user.role, 'owner');
    assert.equal((await o.patch('/team/' + sid, { role: 'staff' })).data.member.role, 'staff');
    assert.equal((await o.del('/team/' + me.id)).status, 403);
    assert.equal((await o.del('/team/not-a-uuid')).status, 404);
    // resend only for invited members
    assert.equal((await o.post('/team/' + sid + '/resend')).status, 400);
    const inv2 = await o.post('/team', { name: 'Tanvir Ahmed', email: 'tanvir@meghna.test', role: 'staff' });
    const re = await o.post('/team/' + inv2.data.member.id + '/resend');
    assert.equal(re.status, 200);
    assert.notEqual(re.data.inviteUrl, inv2.data.inviteUrl);
    // removing a member ends their session
    assert.equal((await o.del('/team/' + sid)).status, 200);
    assert.equal((await s.get('/auth/me')).data.user, null);
  });

  test('company settings save and validate', async () => {
    const o = await owner();
    const cur = (await o.get('/company')).data.company;
    assert.equal((await o.put('/company', { ...cur, rate: 0 })).status, 400);
    assert.equal((await o.put('/company', { ...cur, email: 'bad' })).status, 400);
    assert.equal((await o.put('/company', { ...cur, logo: 'data:image/svg+xml;base64,' + Buffer.from('<svg onload="alert(1)"/>').toString('base64') })).data.error, 'bad_image');
    const png = 'data:image/png;base64,iVBORw0KGgo=';
    const r = await o.put('/company', { ...cur, address: 'Agrabad, Chattogram', rate: '121.75', logo: png });
    assert.equal(r.status, 200);
    assert.equal(r.data.company.rate, 121.75);
    assert.equal(r.data.company.logo, png);
    assert.equal((await o.get('/auth/me')).data.company.address, 'Agrabad, Chattogram');
  });
});

describe('data', () => {
  let o, other;
  before(async () => {
    o = client(srv.url);
    await o.post('/auth/login', { email: OWNER.email, password: OWNER.password });
    other = client(srv.url);
    await other.post('/auth/signup', { ...OWNER, company: 'Other Co', email: 'other@x.test' });
  });

  test('no tariff at first: no made-up rates', async () => {
    const r = await o.get('/tariff');
    assert.equal(r.status, 200);
    assert.equal(r.data.version, null);
    assert.deepEqual(r.data.lines, []);
    assert.equal((await o.get('/auth/me')).data.tariff, null);
  });

  test('own duty rates per company', async () => {
    assert.equal((await o.put('/rates/123', { rates: [1, 2, 3, 4, 5, 6] })).data.error, 'bad_code');
    assert.equal((await o.put('/rates/8539.52', { rates: [25, 0, 3, 15, 5] })).data.error, 'bad_rates');
    assert.equal((await o.put('/rates/8539.52', { rates: [25, '', 3, 15, 5, 5] })).data.error, 'bad_rates');
    assert.equal((await o.put('/rates/8539.52', { rates: [25, 0, 3, 15, 5, 7.5] })).status, 200);
    assert.deepEqual((await o.get('/rates')).data.rates, [{ code: '8539.52', rates: [25, 0, 3, 15, 5, 7.5] }]);
    assert.deepEqual((await other.get('/rates')).data.rates, []);
    await o.del('/rates/8539.52');
    assert.deepEqual((await o.get('/rates')).data.rates, []);
  });

  test('costing sheets: create, list, update, isolation, delete rights', async () => {
    assert.equal((await o.post('/costings', { name: 'X', rows: [{ ...ROW, code: '123' }] })).data.error, 'bad_code');
    assert.equal((await o.post('/costings', { name: 'X', rows: 'nope' })).status, 400);
    const c = await o.post('/costings', { name: 'Shipment CN-2412', rows: [ROW, { ...ROW, id: 'r2', qty: '' }], totalLanded: 1622540.5, totalDuty: 400000 });
    assert.equal(c.status, 201);
    const id = c.data.costing.id;
    assert.equal(c.data.costing.items, 2);
    assert.equal(c.data.costing.rows[1].qty, null, 'blank cells stay blank');
    const list = await o.get('/costings');
    assert.equal(list.data.costings[0].name, 'Shipment CN-2412');
    assert.equal(list.data.costings[0].total, 1622540.5);
    const up = await o.put('/costings/' + id, { name: 'Renamed', rows: [ROW], totalLanded: 10, totalDuty: 2 });
    assert.equal(up.data.costing.name, 'Renamed');
    assert.equal((await o.get('/costings/' + id)).data.costing.rows.length, 1);
    // import costs belong to the sheet; a save without them keeps what is there
    assert.equal(up.data.costing.costs, null, 'an old sheet has its charges on the rows');
    const costs = { lc: 100, cnf: '18000', transport: -5, other: '', items: [{ name: 'Demurrage', amt: 250 }], x: 1 };
    const want = { lc: 100, cnf: 18000, transport: null, other: null, items: [{ name: 'Demurrage', amt: 250 }] };
    assert.deepEqual((await o.put('/costings/' + id, { name: 'Renamed', rows: [ROW], costs })).data.costing.costs, want);
    await o.put('/costings/' + id, { name: 'Renamed', rows: [ROW] });
    assert.deepEqual((await o.get('/costings/' + id)).data.costing.costs, want);
    assert.equal((await o.put('/costings/' + id, { name: 'X', rows: [ROW], costs: [] })).data.error, 'bad_costs');
    // another company cannot see or change it
    assert.equal((await other.get('/costings/' + id)).status, 404);
    assert.equal((await other.put('/costings/' + id, { name: 'x', rows: [] })).status, 404);
    assert.equal((await other.del('/costings/' + id)).status, 404);
    assert.equal((await other.get('/costings')).data.costings.length, 0);
    // staff cannot delete the owner's sheet
    const inv = await o.post('/team', { name: 'Staff One', email: 'staff1@meghna.test', role: 'staff' });
    const s = client(srv.url);
    await s.post('/auth/accept', { token: new URL(inv.data.inviteUrl.replace('#accept?', 'a?')).searchParams.get('t'), name: 'Staff One', password: 'staffpass1' });
    assert.equal((await s.del('/costings/' + id)).status, 403);
    const mine = await s.post('/costings', { name: 'Staff sheet', rows: [] });
    assert.equal((await s.del('/costings/' + mine.data.costing.id)).status, 200);
    assert.equal((await o.del('/costings/' + id)).status, 200);
    assert.equal((await o.get('/costings/' + id)).status, 404);
  });

  test('invoices: create, duplicate number, update, list, delete', async () => {
    const data = { type: 'PI', tpl: 'modern', no: 'PI-2026-0001', date: '2026-12-20', valid: '2027-01-04', sName: 'Meghna', bName: 'Rupsha Electric', basis: 'landed', margin: 12, rows: [ROW] };
    assert.equal((await o.post('/invoices', { data: { ...data, rows: [] } })).data.error, 'no_items');
    assert.equal((await o.post('/invoices', { data: { ...data, type: 'XX' } })).status, 400);
    assert.equal((await o.post('/invoices', { data: { ...data, date: '20/12/2026' } })).status, 400);
    const a = await o.post('/invoices', { data, total: 1234.5, costingId: '00000000-0000-0000-0000-000000000000' });
    assert.equal(a.status, 201);
    assert.equal(a.data.invoice.costingId, null, 'unknown costing is not linked');
    assert.equal(a.data.invoice.buyer, 'Rupsha Electric');
    const dup = await o.post('/invoices', { data: { ...data, no: 'pi-2026-0001' } });
    assert.equal(dup.status, 409);
    const b = await other.post('/invoices', { data });
    assert.equal(b.status, 201, 'numbers are unique per company only');
    const up = await o.put('/invoices/' + a.data.invoice.id, { data: { ...data, type: 'CI', no: 'INV-2026-0001', basis: 'usd' }, total: 99 });
    assert.equal(up.data.invoice.type, 'CI');
    assert.equal(up.data.invoice.currency, 'USD');
    assert.equal((await o.get('/invoices/' + a.data.invoice.id)).data.invoice.data.no, 'INV-2026-0001');
    assert.equal((await o.get('/invoices')).data.invoices.length, 1);
    assert.equal((await other.get('/invoices/' + a.data.invoice.id)).status, 404);
    assert.equal((await o.del('/invoices/' + a.data.invoice.id)).status, 200);
  });

  test('saved products', async () => {
    assert.equal((await o.post('/saved', { code: 'x' })).status, 400);
    assert.equal((await o.post('/saved', { code: '85395200', name: 'LED bulb', img: 'led' })).data.code, '8539.52.00');
    await o.post('/saved', { code: '8539.52.00', name: 'LED bulb 9W', img: 'led' });
    const l = await o.get('/saved');
    assert.equal(l.data.saved.length, 1);
    assert.equal(l.data.saved[0].name, 'LED bulb 9W');
    assert.equal((await other.get('/saved')).data.saved.length, 0);
    await o.del('/saved/8539.52.00');
    assert.equal((await o.get('/saved')).data.saved.length, 0);
  });

  test('dashboard trend sums sheets by month', async () => {
    await o.post('/costings', { name: 'A', rows: [ROW], totalLanded: 1000, totalDuty: 300 });
    await o.post('/costings', { name: 'B', rows: [ROW], totalLanded: 500, totalDuty: 100 });
    const d = await o.get('/dashboard');
    const last = d.data.trend[d.data.trend.length - 1];
    assert.equal(last.landed, 1500);
    assert.equal(last.duty, 400);
    assert.deepEqual(d.data.updates, []);
  });
});

describe('AI finder (Gemini)', () => {
  let o;
  before(async () => { o = client(srv.url); await o.post('/auth/login', { email: OWNER.email, password: OWNER.password }); });

  test('needs input', async () => {
    assert.equal((await o.post('/hs/find', { desc: 'x' })).data.error, 'need_input');
    assert.equal((await o.post('/hs/find', { desc: '', image: 'data:image/svg+xml;base64,PHN2Zy8+' })).data.error, 'bad_image');
  });

  test('without a tariff: real 6-digit codes only, no rates', async () => {
    const r = await o.post('/hs/find', { desc: 'LED bulb 9W E27', material: 'plastic', origin: 'China', image: 'data:image/jpeg;base64,/9j/4AAQ', thumb: 'data:image/jpeg;base64,/9j/4AAQ' });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.equal(r.data.mode, 'ai');
    // 8539.59 and 8539.77 do not exist in HS 2022, so they are dropped
    assert.deepEqual(r.data.candidates.map(c => c.code), ['8539.52', '9405.42', '8539.51']);
    assert.deepEqual(r.data.candidates.map(c => c.conf), [91, 55, 30]);
    assert.equal(r.data.candidates[0].inTariff, false);
    assert.equal(r.data.candidates[0].line, undefined);
    assert.deepEqual(r.data.candidates[0].info.why, ['Why', 'কেন']);
    assert.deepEqual(r.data.product, ['LED bulb 9W E27', 'এলইডি বাল্ব ৯ ওয়াট E27']);
    assert.equal(r.data.tariff, null);
    // two calls: headings, then a choice among codes that exist
    const calls = ai.calls.filter(c => c.url.includes(':generateContent'));
    assert.equal(calls.length, 2);
    assert.match(calls[1].url, /gemini-3\.8-flash/);
    const body = JSON.stringify(calls[1].body);
    assert.ok(body.includes('"inlineData"') || body.includes('"inline_data"'));
    assert.ok(body.includes('application/json'));
    assert.match(body, /8539\.52  Lamps/);
    assert.match(body, /9405\.42  /);
    assert.match(body, /Heading 99\.99 does not exist/);
    const recent = await o.get('/hs/recent');
    assert.equal(recent.data.searches[0].code, '8539.52');
    assert.equal(recent.data.searches[0].conf, 91);
    assert.equal((await o.get('/hs/' + r.data.id)).data.candidates.length, 3);
  });

  test('with a tariff: 8-digit codes and rates from it', async () => {
    assert.equal((await o.post('/admin/tariff', { csv: TARIFF_CSV, label: 'Test tariff' })).status, 201);
    const t = await o.get('/tariff');
    assert.equal(t.data.lines.length, 5);
    assert.deepEqual(t.data.lines.find(l => l.c === '0402.21.00').r, [10, null, 0, 15, 5, 5], 'a blank rate is unknown, not 0');
    assert.equal((await o.get('/tariff', { headers: { 'if-none-match': t.headers.get('etag') } })).status, 304);
    const r = await o.post('/hs/find', { desc: 'LED bulb 9W E27' });
    // 8539.52.00 is not in this tariff and has two lines: the user picks
    assert.deepEqual(r.data.candidates.map(c => c.code), ['8539.52', '9405.42.00', '8539.51.00']);
    assert.deepEqual(r.data.candidates[0].near.map(n => n.c), ['8539.52.10', '8539.52.90']);
    assert.equal(r.data.candidates[1].inTariff, true);
    assert.deepEqual(r.data.candidates[1].line.r, [25, 20, 3, 15, 5, 5]);
    const body = JSON.stringify(ai.calls[ai.calls.length - 1].body);
    assert.match(body, /8539\.52\.10  LED lamps, for vehicles/);
    assert.match(body, /8539\.31  /, 'subheadings the tariff lacks are listed with 6 digits');
  });

  test('uses the second model when the first is missing', async () => {
    const r = await o.post('/hs/find', { desc: 'notfound-test lamp' });
    assert.equal(r.status, 200);
    assert.equal(r.data.model, 'gemini-3.6-flash');
  });

  test('an overloaded model and a used-up limit hand over to the next model', async () => {
    const r = await o.post('/hs/find', { desc: 'busy-test lamp' });
    assert.equal(r.data.mode, 'ai');
    assert.equal(r.data.model, 'gemini-3.5-flash-lite');
  });

  test('trade names reach the AI, and codes are shown even when it only asks questions', async () => {
    const r = await o.post('/hs/find', { desc: 'question-test rice cooker' });
    assert.match(JSON.stringify(ai.calls[ai.calls.length - 1].body), /Checked list .*8516\.60\.00: /);
    assert.equal(r.data.mode, 'ai');
    assert.deepEqual(r.data.questions[0].options.map(o => o[0]), ['1 L', '5 L']);
    assert.equal(r.data.candidates[0].code.slice(0, 7), '8516.60');
    assert.ok(r.data.candidates.every(c => c.conf === null && c.verdict === 'if' && c.cond[0]), 'conditions, no made-up confidence');
  });

  test('reads JSON inside a code fence', async () => {
    assert.equal((await o.post('/hs/find', { desc: 'fence-test lamp' })).data.mode, 'ai');
  });

  test('AI trouble: keyword results when there are words, a clear error when not', async () => {
    const q = await o.post('/hs/find', { desc: 'quota-test led bulb' });
    assert.equal(q.status, 200);
    assert.equal(q.data.mode, 'keyword');
    assert.equal(q.data.aiError, 'ai_busy');
    assert.equal(q.data.candidates[0].code, '8539.52');
    assert.equal(q.data.candidates[0].conf, null, 'no made-up confidence');
    assert.ok(q.data.candidates[0].cond[0], 'says what must be true');
    assert.equal((await o.post('/hs/find', { desc: 'garbage-test led bulb' })).data.aiError, 'ai_error');
    assert.equal((await o.post('/hs/find', { desc: 'badkey-test led bulb' })).data.aiError, 'ai_key');
    assert.equal((await o.post('/hs/find', { desc: 'quota-testzzzz' })).data.error, 'ai_busy');
    assert.equal((await o.post('/hs/find', { desc: 'safety-test lamp' })).data.error, 'ai_refused');
  });

  test('daily limit per company', async () => {
    // 6 AI searches so far, limit is 7
    let last;
    for (let i = 0; i < 3; i++) last = await o.post('/hs/find', { desc: 'LED bulb ' + i });
    assert.equal(last.data.mode, 'keyword');
    assert.equal(last.data.aiError, 'ai_limit');
    assert.equal((await o.post('/hs/find', { desc: '', image: 'data:image/jpeg;base64,/9j/4AAQ' })).status, 429);
  });
});

describe('admin tariff import', () => {
  let o;
  before(async () => { o = client(srv.url); await o.post('/auth/login', { email: OWNER.email, password: OWNER.password }); });

  const CSV = [
    'National Board of Revenue,,,,,,,,',
    'HS Code,Description,Unit,CD,SD,RD,VAT,AIT,AT',
    'Chapter 85,Electrical machinery,,,,,,,',
    '8539.52.00,"LED lamps, bulbs",pcs,25,5,3,15,5,5',
    '85395100,LED modules,pcs,10%,0,0,15,5,5',
    '8539.52.00,Duplicate,pcs,1,1,1,1,1,1',
    '9405.42.00,LED luminaires,pcs,25,x,3,15,5,5',
    '0402.21.00,Milk powder,kg,10,-,0,15,5,5'
  ].join('\r\n');

  test('dry run reports problems, import replaces the active tariff', async () => {
    const dry = await o.post('/admin/tariff', { csv: CSV, label: 'NBR Customs Tariff 2026-27', dryRun: true });
    assert.equal(dry.status, 200, JSON.stringify(dry.data));
    assert.equal(dry.data.count, 3);
    assert.equal(dry.data.skipped, 1);
    assert.ok(dry.data.errors.some(e => e.includes('twice')));
    assert.ok(dry.data.errors.some(e => e.includes('SD')));
    assert.equal((await o.post('/admin/tariff', { csv: 'a,b\n1,2', label: 'x x x' })).status, 400);
    assert.equal((await o.post('/admin/tariff', { csv: 'HS Code,Description,VAT\n85395200,x,1', label: 'No CD' })).data.error, 'bad_file');
    const cdOnly = await o.post('/admin/tariff', { csv: 'HS Code,Description,CD\n85395200,x,1', label: 'CD only', dryRun: true });
    assert.deepEqual(cdOnly.data.sample[0].r, [1, null, null, null, null, null]);
    assert.deepEqual(cdOnly.data.unknown, { SD: 1, RD: 1, VAT: 1, AIT: 1, AT: 1 });
    const withDefaults = await o.post('/admin/tariff', { csv: 'HS Code,Description,CD,SD,RD,VAT\n85395200,x,1,0,0,15', label: 'Defaults', defaults: { ait: 5, at: 5 }, dryRun: true });
    assert.equal(withDefaults.data.count, 1);
    const imp = await o.post('/admin/tariff', { csv: CSV, label: 'NBR Customs Tariff 2026-27', fiscalYear: '2026-27', official: true });
    assert.equal(imp.status, 201);
    const t = await o.get('/tariff');
    assert.equal(t.data.version.official, true);
    assert.equal(t.data.lines.length, 3);
    assert.deepEqual(t.data.lines.find(l => l.c === '8539.52.00').r, [25, 5, 3, 15, 5, 5]);
    assert.equal(t.data.lines.find(l => l.c === '0402.21.00').p, undefined, 'a rate that was unknown before has not changed');
    const me = await o.get('/auth/me');
    assert.equal(me.data.tariff.label, 'NBR Customs Tariff 2026-27');
    const vers = (await o.get('/admin/tariff')).data.versions;
    assert.equal(vers.length, 2);
    const active = vers.find(v => v.active), old = vers.find(v => !v.active);
    assert.equal((await o.del('/admin/tariff/' + active.id)).status, 400);
    assert.equal((await o.post('/admin/tariff/' + old.id + '/activate')).status, 200);
    assert.equal((await o.get('/tariff')).data.version.official, false);
    await o.post('/admin/tariff/' + active.id + '/activate');
    const next = await o.post('/admin/tariff', { csv: CSV.replace('pcs,25,5,3', 'pcs,20,5,3'), label: 'Next budget' });
    assert.equal(next.status, 201);
    assert.deepEqual((await o.get('/tariff')).data.lines.find(l => l.c === '8539.52.00').p, [25, 5, 3, 15, 5, 5], 'remembers the rates it replaced');
    assert.equal((await o.get('/dashboard')).data.updates[0].code, '8539.52.00');
    assert.equal((await o.del('/admin/tariff/' + old.id)).status, 200);
  });
});

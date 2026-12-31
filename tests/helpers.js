/* Test helpers: a fresh Postgres database, the dev server in a child process,
   a cookie-keeping API client and a fake AI server (Gemini + Anthropic shapes). */
import { spawn } from 'node:child_process';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import postgres from 'postgres';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const BASE_DB = process.env.TEST_DATABASE_URL || 'postgres://postgres@localhost:5433/postgres';

export async function freshDb(name) {
  const admin = postgres(BASE_DB, { max: 1, onnotice: () => {} });
  await admin.unsafe(`drop database if exists ${name} with (force)`);
  await admin.unsafe(`create database ${name}`);
  await admin.end();
  return BASE_DB.replace(/\/[^/]*$/, '/' + name);
}

export function freePort() {
  return new Promise(res => { const s = http.createServer(); s.listen(0, () => { const p = s.address().port; s.close(() => res(p)); }); });
}

export async function startServer(env) {
  const port = await freePort();
  const child = spawn(process.execPath, ['dev/server.js'], { cwd: ROOT, env: { ...process.env, PORT: String(port), BUNDLED_TARIFF: 'off', AUTH_SECRET: 'test-secret-0123456789abcdef0123456789abcdef', ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
  let log = '';
  child.stdout.on('data', d => { log += d; });
  child.stderr.on('data', d => { log += d; });
  await new Promise((res, rej) => {
    const t = setTimeout(() => rej(new Error('server did not start: ' + log)), 10000);
    const iv = setInterval(() => { if (log.includes('dev server on')) { clearTimeout(t); clearInterval(iv); res(); } }, 50);
  });
  return { url: `http://localhost:${port}`, port, stop: () => new Promise(r => { child.on('exit', r); child.kill(); }), log: () => log };
}

export function client(base) {
  let cookie = '';
  async function call(method, p, body, opts = {}) {
    const headers = { ...(opts.headers || {}) };
    if (cookie) headers.cookie = cookie;
    if (body !== undefined) headers['content-type'] = headers['content-type'] || 'application/json';
    const r = await fetch(base + '/api' + p, { method, headers, body: body === undefined ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)) });
    const sc = r.headers.get('set-cookie');
    if (sc) { const v = sc.split(';')[0]; cookie = v.endsWith('=') ? '' : v; }
    const txt = await r.text();
    let data = null;
    try { data = txt ? JSON.parse(txt) : null; } catch (e) { data = txt; }
    return { status: r.status, data, headers: r.headers };
  }
  return {
    get: (p, o) => call('GET', p, undefined, o),
    post: (p, b, o) => call('POST', p, b === undefined ? {} : b, o),
    put: (p, b, o) => call('PUT', p, b, o),
    patch: (p, b, o) => call('PATCH', p, b, o),
    del: (p, o) => call('DELETE', p, {}, o),
    raw: call,
    get cookie() { return cookie; },
    set cookie(v) { cookie = v; }
  };
}

export const AI_RESULT = {
  status: 'ok',
  product_en: 'LED bulb 9W E27', product_bn: 'এলইডি বাল্ব ৯ ওয়াট E27',
  questions: [],
  candidates: [
    { code: '8539.52.00', confidence: 91 },
    { code: '9405.42.00', confidence: 55 },
    { code: '85395100', confidence: 30 },
    { code: '8539.59.00', confidence: 12 },
    { code: '8539.77.00', confidence: 9 },
    { code: 'bad-code', confidence: 5 }
  ].map((c, i) => ({ ...c, verdict: i ? 'if' : 'fits', cond_en: 'Cond', cond_bn: 'শর্ত', title_en: 'T', title_bn: 'টি', why_en: 'Why', why_bn: 'কেন', differs_en: 'Differs', differs_bn: 'পার্থক্য', steps: [{ en: 'Step', bn: 'ধাপ' }], docs: [{ en: 'BSTI', bn: 'বিএসটিআই' }], mistake_en: 'M', mistake_bn: 'ভুল', legal_note_en: 'Ch 85 Note 12', legal_note_bn: 'নোট'}))
};

/* A fake AI server. behaviour(desc) can return 'quota', 'notfound', 'refuse', 'garbage'. */
export async function startFakeAi() {
  const calls = [];
  const server = http.createServer(async (req, res) => {
    let body = '';
    for await (const c of req) body += c;
    const j = body ? JSON.parse(body) : {};
    calls.push({ url: req.url, body: j, headers: req.headers });
    const json = (st, d) => { res.statusCode = st; res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(d)); };
    const text = JSON.stringify(j).toLowerCase();
    if (req.url.includes(':generateContent')) {
      if (text.includes('quota-test')) return json(429, { error: { code: 429, message: 'Resource exhausted', status: 'RESOURCE_EXHAUSTED' } });
      if (text.includes('notfound-test') && req.url.includes('gemini-3.8-flash')) return json(404, { error: { code: 404, message: 'model not found', status: 'NOT_FOUND' } });
      if (text.includes('busy-test') && req.url.includes('gemini-3.8-flash')) return json(503, { error: { code: 503, message: 'This model is currently experiencing high demand.', status: 'UNAVAILABLE' } });
      if (text.includes('busy-test') && req.url.includes('gemini-3.6-flash')) return json(429, { error: { code: 429, message: 'Resource exhausted', status: 'RESOURCE_EXHAUSTED' } });
      if (text.includes('badkey-test')) return json(400, { error: { code: 400, message: 'API key not valid. Please pass a valid API key.', status: 'INVALID_ARGUMENT' } });
      if (text.includes('garbage-test')) return json(200, { candidates: [{ content: { role: 'model', parts: [{ text: 'not json at all' }] }, finishReason: 'STOP' }] });
      if (text.includes('safety-test')) return json(200, { candidates: [{ content: { role: 'model', parts: [] }, finishReason: 'SAFETY' }] });
      if (text.includes('slow-test') && req.url.includes('gemini-3.8-flash')) await new Promise(r => setTimeout(r, 20000).unref());
      // the first, short call only asks what the goods are; a photo without words shows a rice cooker
      const photoOnly = text.includes('(none, use the photos)');
      if (!text.includes('confidence')) {
        const id = photoOnly ? { product: 'rice cooker', product_bn: 'রাইস কুকার', details: '700W on the label', details_bn: 'লেবেলে ৭০০ ওয়াট', sure: 'high', headings: ['8516'] }
          : { product: 'LED bulb', product_bn: 'এলইডি বাল্ব', details: 'E27', details_bn: 'E27', sure: 'high', headings: ['8539', '94.05', '9999'] };
        return json(200, { candidates: [{ content: { role: 'model', parts: [{ text: JSON.stringify(id) }] }, finishReason: 'STOP' }] });
      }
      if (photoOnly) return json(200, { candidates: [{ content: { role: 'model', parts: [{ text: JSON.stringify({ ...AI_RESULT, product_en: 'Rice cooker', candidates: [{ ...AI_RESULT.candidates[0], code: '8516.60.00' }] }) }] }, finishReason: 'STOP' }] });
      if (text.includes('question-test')) return json(200, { candidates: [{ content: { role: 'model', parts: [{ text: JSON.stringify({ status: 'need_more_info', product_en: 'Cooker', product_bn: '', questions: [{ en: 'Capacity?', bn: '', options: [{ en: '1 L', bn: '' }, { en: '5 L', bn: '' }] }], candidates: [] }) }] }, finishReason: 'STOP' }] });
      const fenced = text.includes('fence-test');
      const out = JSON.stringify(AI_RESULT);
      return json(200, { candidates: [{ content: { role: 'model', parts: [{ text: fenced ? '```json\n' + out + '\n```' : out }] }, finishReason: 'STOP' }], usageMetadata: {} });
    }
    if (req.url.startsWith('/v1/messages')) {
      const msgs = j.messages || [];
      const base = { id: 'msg_' + calls.length, type: 'message', role: 'assistant', model: j.model, usage: { input_tokens: 10, output_tokens: 10 } };
      if (text.includes('refuse-test')) return json(200, { ...base, content: [], stop_reason: 'refusal', stop_sequence: null });
      if (msgs.length === 1) return json(200, { ...base, content: [{ type: 'tool_use', id: 'tu_1', name: 'lookup_tariff', input: { headings: ['8539', '9405'] } }], stop_reason: 'tool_use', stop_sequence: null });
      return json(200, { ...base, content: [{ type: 'text', text: JSON.stringify(AI_RESULT) }], stop_reason: 'end_turn', stop_sequence: null });
    }
    json(404, { error: 'unknown' });
  });
  await new Promise(r => server.listen(0, r));
  return { url: `http://localhost:${server.address().port}`, calls, stop: () => new Promise(r => server.close(r)) };
}

/* A small made-up tariff for the tests, imported through the admin page. */
export const TARIFF_CSV = [
  'HS Code,Description,Unit,CD,SD,RD,VAT,AIT,AT',
  '8539.51.00,LED modules,pcs,10,0,0,15,5,5',
  '8539.52.10,"LED lamps, for vehicles",pcs,25,0,3,15,5,5',
  '8539.52.90,"LED lamps, other",pcs,25,10,3,15,5,5',
  '9405.42.00,LED luminaires,pcs,25,20,3,15,5,5',
  '0402.21.00,Milk powder,kg,10,,0,15,5,5'
].join('\n');

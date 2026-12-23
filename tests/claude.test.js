import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { freshDb, startServer, client, startFakeAi } from './helpers.js';

let srv, ai;
before(async () => {
  ai = await startFakeAi();
  srv = await startServer({ DATABASE_URL: await freshDb('dd_claude_test'), AI_PROVIDER: 'anthropic', ANTHROPIC_API_KEY: 'fake', ANTHROPIC_BASE_URL: ai.url, GEMINI_API_KEY: 'also-set' });
});
after(async () => { await srv.stop(); await ai.stop(); });

test('Claude provider looks up the tariff through the tool, then answers', async () => {
  const c = client(srv.url);
  await c.post('/auth/signup', { name: 'Arif Hossain', company: 'Meghna', email: 'a@x.test', mobile: '01711555010', password: 'secret-pass-1' });
  assert.equal((await c.get('/auth/me')).data.features.aiProvider, 'anthropic');
  const r = await c.post('/hs/find', { desc: 'LED bulb 9W', image: 'data:image/png;base64,iVBORw0KGgo=' });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(r.data.candidates[0].code, '8539.52');
  const calls = ai.calls.filter(x => x.url.startsWith('/v1/messages'));
  assert.equal(calls.length, 2);
  const first = calls[0].body;
  assert.equal(first.model, 'claude-opus-5-5');
  assert.equal(first.fallbacks, 'default');
  assert.equal(first.output_config.effort, 'medium');
  assert.equal(first.output_config.format.type, 'json_schema');
  assert.equal(first.messages[0].content[0].type, 'image');
  assert.match(calls[0].headers['anthropic-beta'], /server-side-fallback-2026-07-01/);
  const toolResult = calls[1].body.messages[2].content[0];
  assert.equal(toolResult.type, 'tool_result');
  assert.match(toolResult.content, /8539\.52\s+Lamps/);
  assert.match(toolResult.content, /9405\.42\s/);
  assert.equal(ai.calls.filter(x => x.url.includes('generateContent')).length, 0, 'Gemini was not used');
});

test('refusal is reported clearly', async () => {
  const c = client(srv.url);
  await c.post('/auth/login', { email: 'a@x.test', password: 'secret-pass-1' });
  const r = await c.post('/hs/find', { desc: 'refuse-test item' });
  assert.equal(r.status, 422);
  assert.equal(r.data.error, 'ai_refused');
});

test('no AI key: the finder still works by product name', async () => {
  const s2 = await startServer({ DATABASE_URL: await freshDb('dd_noai_test'), ANTHROPIC_API_KEY: '', GEMINI_API_KEY: '', GOOGLE_API_KEY: '' });
  try {
    const c = client(s2.url);
    await c.post('/auth/signup', { name: 'Arif Hossain', company: 'Meghna', email: 'a@x.test', mobile: '01711555010', password: 'secret-pass-1' });
    assert.equal((await c.get('/auth/me')).data.features.ai, false);
    const r = await c.post('/hs/find', { desc: 'LED bulb' });
    assert.equal(r.status, 200);
    assert.equal(r.data.mode, 'keyword');
    assert.equal(r.data.aiError, 'ai_off');
    assert.equal(r.data.candidates[0].code, '8539.52');
    assert.equal((await c.post('/hs/find', { desc: 'মোবাইল চার্জার' })).data.candidates[0].code, '8504.40');
    assert.deepEqual((await c.post('/hs/find', { desc: 'asdf qwerty' })).data.candidates, []);
    assert.equal((await c.post('/hs/find', { desc: '', image: 'data:image/jpeg;base64,/9j/4AAQ' })).data.error, 'ai_off');
  } finally { await s2.stop(); }
});

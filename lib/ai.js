/* AI HS code finder. Two providers sit behind one function, classify(). Both must
   choose from code lists that DutyDeck gives them, so they cannot make codes up:
   - Google Gemini (GEMINI_API_KEY, has a free tier): a short call names the
     likely headings, a second call chooses among the codes under them
   - Anthropic Claude (ANTHROPIC_API_KEY): looks the headings up through a tool
   AI_PROVIDER=gemini|anthropic picks one when both keys are set. */
import Anthropic from '@anthropic-ai/sdk';
import { GoogleGenAI, ApiError as GeminiApiError } from '@google/genai';
import { HttpError } from './http.js';
import { normHs } from './tariff.js';

export const CLAUDE_MODEL = process.env.ANTHROPIC_MODEL || 'claude-opus-5-5';
export const GEMINI_MODELS = [process.env.GEMINI_MODEL || 'gemini-3.8-flash', 'gemini-3.6-flash', 'gemini-3.5-flash-lite'].filter((m, i, a) => a.indexOf(m) === i);

export function aiProvider() {
  const want = String(process.env.AI_PROVIDER || '').toLowerCase();
  const hasG = !!(process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY);
  const hasA = !!(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN);
  if (want === 'gemini' && hasG) return 'gemini';
  if ((want === 'anthropic' || want === 'claude') && hasA) return 'anthropic';
  if (hasG) return 'gemini';
  if (hasA) return 'anthropic';
  return null;
}
export const aiEnabled = () => !!aiProvider();

let client = null;
function anthropic() {
  if (!client) client = new Anthropic({ timeout: 55_000, maxRetries: 1 });
  return client;
}

const SYSTEM_BASE = `You are a senior Bangladesh customs classification specialist working inside DutyDeck, an app for Bangladeshi importers and C&F agents.

Your job: classify one imported product into the Bangladesh Customs Tariff (the Harmonized System 2022 as applied by the National Board of Revenue). A wrong code costs the importer a penalty, so being right matters more than giving many codes.

Codes: DutyDeck gives you lists of codes that exist. Answer only with codes copied exactly from those lists. Some are full 8-digit Bangladesh codes (XXXX.XX.XX). Others are 6-digit international codes (XXXX.XX), because the Bangladesh lines for them are not loaded. For those answer with the 6 digits and never guess the last two.

How to work:
- First settle what the product is: its name, main material, function, and whether it is complete, a part or a set. If there are photos, use all of them together with the text. Read labels, ratings, plugs, caps and packaging in the photos. The user's words win over what a photo seems to show.
- Apply the General Interpretive Rules (GIR 1 to 6) in order, with the Section and Chapter Notes. A line that names the goods beats a general line, and a specific line beats "Other". Never choose a line whose words contradict the goods.
{{LOOKUP}}- Then ask which facts are still open (material, power rating, size, pack size, complete or part, sewn or not, with or without battery) and which other lines the same kind of product lawfully falls under when such a fact is different. Importers lawfully use several codes for one kind of product for this reason, and need to see them all.
- Read every line under the chosen heading one by one before you leave it. A trade name often covers several lines that are told apart by one figure. LLDPE, for example, is 3901.10 when ethylene is 95% or more of the weight and 3901.40 when it is less.
- Give 3 to 6 candidates in all, best first, so the user can always compare. Give each a verdict:
  "fits": the goods as described fall here.
  "if": they fall here only when one more fact is true. That fact goes in cond.
  "no": importers sometimes use this code for these goods, or it is the closest neighbour in the tariff, but it is wrong for these goods. Say in why what goods it is for and what rules these out. At most 3 of these.
- The user often leaves out the use, material, size, grade or power. What is not said and not seen is open. Words like "usually", "typically" or "can be" mean you are assuming. Never answer "no" from an assumption: that code is "if", with the open fact in cond. "Steel almirah" with no use given is an "if" for metal office furniture (cond: "It is of a kind used in offices"), not a "no".
- basis says what the verdict rests on: "stated" (the user's words or a photo show it), "nature" (true of every product of this name, such as a rice cooker being no spare part), or "assumed" (not known, you took the usual case).
- Honesty comes before number. When only one code is lawful, only that one is "fits" and the nearest wrong codes are "no". Never call a code "if" just to have more. Never add a code because its duty is lower, and never mention duty as a reason.
- confidence (0 to 100) is how likely customs would accept this code for the goods as described. Be honest.
- If a fact that decides between the codes is missing, set status to "need_more_info", still give the candidates, and ask up to 3 short questions, each with 2 to 4 short answers to pick from.
- If the input is not an importable product at all, set status to "not_a_product" and return no candidates.

For every candidate write, in plain English and in natural Bangla (Bengali script, as Bangladeshi traders write it):
- title: what the line covers, in a few plain words, true to the wording of the line
- cond: the one fact about the goods that must be true for this code, short and checkable, such as "It is made of tempered glass"
- why: 2 to 3 sentences. What the goods are, which words of the line cover them, and the fact or rule that decides it. For "no": what the line is for, and which fact about these goods rules it out
- differs: 1 or 2 sentences. How this code differs from the other codes in your list, naming those codes and the fact that separates them
- steps: 2 practical steps so the shipment is clearly classified under this code (invoice wording, specifications)
- docs: documents usually needed (e.g. BSTI certificate, test report, catalogue)
- mistake: the common mistake that leads to reassessment
- legal_note: the Section or Chapter Note, heading text or GIR that decides it. Leave it empty unless you are sure of it.

Never invent duty rates or prices. DutyDeck adds the official ones. Keep every field other than why and differs to one short sentence.`;

const LOOKUP_TOOL = `- Before answering, call lookup_tariff with the 4-digit headings you are considering. Choose only from the codes it returns.
`;
const LOOKUP_LIST = `- The user message ends with the codes under the likely headings. Choose only from them.
`;
const SYSTEM_CLAUDE = SYSTEM_BASE.replace('{{LOOKUP}}', LOOKUP_TOOL);
const SYSTEM_GEMINI = SYSTEM_BASE.replace('{{LOOKUP}}', LOOKUP_LIST) + `

The user is waiting: at most 3 docs per candidate, and for a "no" candidate leave differs, steps, docs and mistake empty.

Reply with one JSON object only, matching the given schema. Field names: status, product_en, product_bn, questions [{en, bn, options [{en, bn}]}], candidates [{code, verdict, basis, confidence, title_en, title_bn, cond_en, cond_bn, why_en, why_bn, differs_en, differs_bn, steps [{en, bn}], docs [{en, bn}], mistake_en, mistake_bn, legal_note_en, legal_note_bn}].`;
const SYSTEM_IDENTIFY = `You identify imported goods for customs classification. The input is a description (English, Bangla or Banglish), photos, or both. Look at every photo closely: shape, material, connectors, plugs, moving parts, and any printed text such as a rating label, model number or packaging. Use the words over the photo when they disagree.

Reply with JSON only:
- product: the plain English trade name of the goods, 1 to 5 words, without brand or model ("rice cooker", "mobile phone cover"). Empty if there is no product.
- product_bn: the same in Bangla script
- details: what you can see or read that matters for classification: material, function, power rating, size, complete or part. One line of English. Say only what is there, never guess.
- details_bn: the same in Bangla
- sure: "high", "medium" or "low", how sure you are what the product is
- headings: the 4 to 8 four-digit HS 2022 headings it could fall under, most likely first. Think of the heading that names the goods, headings by material, by function, as a part, and those that importers often confuse with it.

Example: {"product": "LED bulb", "product_bn": "এলইডি বাল্ব", "details": "E27 screw cap, 9W, 220V printed on the base, plastic body", "details_bn": "E27 স্ক্রু ক্যাপ, ৯ ওয়াট, প্লাস্টিক বডি", "sure": "high", "headings": ["8539", "9405", "8541"]}`;
const STR = { type: 'string' };
const IDENTIFY_SCHEMA = {
  type: 'object',
  properties: { product: STR, product_bn: STR, details: STR, details_bn: STR, sure: { type: 'string', enum: ['high', 'medium', 'low'] }, headings: { type: 'array', items: STR } },
  required: ['product', 'product_bn', 'details', 'details_bn', 'sure', 'headings'], additionalProperties: false
};

const BI = { type: 'object', properties: { en: { type: 'string' }, bn: { type: 'string' } }, required: ['en', 'bn'], additionalProperties: false };
export const OUTPUT_SCHEMA = {
  type: 'object',
  properties: {
    status: { type: 'string', enum: ['ok', 'need_more_info', 'not_a_product'] },
    product_en: { type: 'string' },
    product_bn: { type: 'string' },
    questions: { type: 'array', items: { type: 'object', properties: { en: { type: 'string' }, bn: { type: 'string' }, options: { type: 'array', items: BI } }, required: ['en', 'bn', 'options'], additionalProperties: false } },
    candidates: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          code: { type: 'string' },
          verdict: { type: 'string', enum: ['fits', 'if', 'no'] },
          basis: { type: 'string', enum: ['stated', 'nature', 'assumed'] },
          confidence: { type: 'integer' },
          title_en: { type: 'string' }, title_bn: { type: 'string' },
          cond_en: { type: 'string' }, cond_bn: { type: 'string' },
          why_en: { type: 'string' }, why_bn: { type: 'string' },
          differs_en: { type: 'string' }, differs_bn: { type: 'string' },
          steps: { type: 'array', items: BI },
          docs: { type: 'array', items: BI },
          mistake_en: { type: 'string' }, mistake_bn: { type: 'string' },
          legal_note_en: { type: 'string' }, legal_note_bn: { type: 'string' }
        },
        required: ['code', 'verdict', 'basis', 'confidence', 'title_en', 'title_bn', 'cond_en', 'cond_bn', 'why_en', 'why_bn', 'differs_en', 'differs_bn', 'steps', 'docs', 'mistake_en', 'mistake_bn', 'legal_note_en', 'legal_note_bn'],
        additionalProperties: false
      }
    }
  },
  required: ['status', 'product_en', 'product_bn', 'questions', 'candidates'],
  additionalProperties: false
};

const TOOLS = [{
  name: 'lookup_tariff',
  description: 'List the codes that exist under up to 8 four-digit HS headings (e.g. "8539", "9405"): 8-digit Bangladesh codes where they are loaded, 6-digit international codes otherwise.',
  strict: true,
  input_schema: {
    type: 'object',
    properties: { headings: { type: 'array', items: { type: 'string' }, description: 'Four-digit headings such as "8539"' } },
    required: ['headings'],
    additionalProperties: false
  }
}];

const s = (v, max = 600) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const bi = (a, b) => [s(a), s(b)];
const biList = (arr, max = 5) => (Array.isArray(arr) ? arr : []).slice(0, max).map(x => bi(x && x.en, x && x.bn)).filter(x => x[0] || x[1]);

/* Make whatever the model returned safe and predictable. */
export function cleanResult(raw) {
  const st = ['ok', 'need_more_info', 'not_a_product'].includes(raw && raw.status) ? raw.status : 'ok';
  const seen = new Set();
  const cands = [], avoid = [];
  for (const c of (raw && Array.isArray(raw.candidates) ? raw.candidates : [])) {
    const code = normHs(c && c.code);
    if (!code || seen.has(code)) continue;
    seen.add(code);
    const conf = Math.max(0, Math.min(100, Math.round(Number(c.confidence) || 0)));
    const title = bi(c.title_en, c.title_bn), why = bi(c.why_en, c.why_bn), cond = bi(c.cond_en, c.cond_bn);
    // ruled out on a guess: the code may well apply, so it is shown with its condition
    const open = c.verdict === 'no' && c.basis === 'assumed';
    if (c.verdict === 'no' && !(open && (cond[0] || cond[1]))) { avoid.push({ code, title, why, ...(open ? { open } : {}) }); continue; }
    cands.push({
      code, conf, verdict: c.verdict === 'if' || open ? 'if' : 'fits', title, cond,
      info: { why: open ? ['', ''] : why, // the reason argued against the code
        diff: bi(c.differs_en, c.differs_bn), steps: biList(c.steps), docs: biList(c.docs), mistake: bi(c.mistake_en, c.mistake_bn), note: bi(c.legal_note_en, c.legal_note_bn), check: cond }
    });
  }
  cands.sort(byFit);
  const questions = (raw && Array.isArray(raw.questions) ? raw.questions : []).slice(0, 3)
    .map(q => ({ q: bi(q && q.en, q && q.bn), options: biList(q && q.options, 4) })).filter(q => q.q[0] || q.q[1]);
  return {
    status: st === 'ok' && !cands.length ? 'need_more_info' : st,
    product: bi(raw && raw.product_en, raw && raw.product_bn),
    questions,
    candidates: st === 'not_a_product' ? [] : cands.slice(0, 5),
    avoid: st === 'not_a_product' ? [] : avoid.slice(0, 6)
  };
}
export const byFit = (a, b) => (a.verdict === 'if') - (b.verdict === 'if') || !!a.other - !!b.other || (b.conf || 0) - (a.conf || 0);

function userContent({ desc, material, use, facts, origin, images = [] }) {
  const parts = [];
  for (const image of images) {
    const m = /^data:(image\/(?:png|jpeg|webp|gif));base64,(.+)$/.exec(image);
    if (m) parts.push({ type: 'image', source: { type: 'base64', media_type: m[1], data: m[2] } });
  }
  const n = parts.length;
  const lines = [
    `Product description: ${desc || '(none, use the photos)'}`,
    material ? `Material: ${material}` : '',
    use ? `Use: ${use}` : '',
    facts ? `More facts from the user: ${facts}` : '',
    origin ? `Country of origin: ${origin}` : '',
    n ? `${n === 1 ? 'One photo' : n + ' photos'} of the same product attached.` : 'No photo.'
  ].filter(Boolean);
  parts.push({ type: 'text', text: lines.join('\n') + '\n\nClassify this product for import into Bangladesh.' });
  return parts;
}
const hintText = hints => (!hints.length ? '' : `\n\nChecked list for this kind of product (${hints[0].name}). If the goods are this product, give each of these codes with a verdict. Use "no" when the description or a photo rules its condition out. Add other codes only when they fit better:\n` + hints.map(h => `${h.code}: ${h.cond[0]}`).join('\n'));

/* ctx.headingText(headings) lists the codes that exist under the headings,
   ctx.seed(text) gives headings found by keyword, ctx.names(text) codes for trade
   names, ctx.guide(text) the checked codes of a common product. ctx.seen(id) is
   told what the product is as soon as that is known. */
export async function classify(input, ctx) {
  const p = aiProvider();
  if (p === 'gemini') return classifyGemini(input, ctx);
  if (p === 'anthropic') return classifyClaude(input, ctx);
  throw new HttpError(503, 'ai_off', 'The AI finder is not set up yet. Add GEMINI_API_KEY (free) or ANTHROPIC_API_KEY in Vercel.');
}

function parseJsonText(text) {
  let t = String(text || '').trim();
  const fence = /^```(?:json)?\s*([\s\S]*?)\s*```$/.exec(t);
  if (fence) t = fence[1];
  try { return JSON.parse(t); } catch (e) {
    const a = t.indexOf('{'), b = t.lastIndexOf('}');
    if (a >= 0 && b > a) { try { return JSON.parse(t.slice(a, b + 1)); } catch (e2) { /* fall through */ } }
    throw new HttpError(502, 'ai_error', 'The AI answer could not be read. Please try again.');
  }
}

let gclient = null;
function gemini() {
  if (!gclient) gclient = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY, httpOptions: { timeout: 55_000, ...(process.env.GEMINI_BASE_URL ? { baseUrl: process.env.GEMINI_BASE_URL } : {}) } });
  return gclient;
}

const GUIDED_MS = 25_000; // with a checked list to fall back on, nobody waits longer than this
const TOTAL_MS = 40_000; // then the checked lists and the word search take over
async function classifyGemini(input, ctx) {
  const end = Date.now() + TOTAL_MS;
  const parts = [];
  for (const c of userContent(input)) {
    if (c.type === 'image') parts.push({ inlineData: { mimeType: c.source.media_type, data: c.source.data } });
    else parts.push({ text: c.text });
  }
  const state = new Map(); // models that failed ('dead') or were too slow ('slow') just now
  // 1. what is it, and which headings? If this fails for a passing reason, the keyword search still gives some.
  let id = null, headings = [];
  try {
    const { raw } = await askGemini(parts, SYSTEM_IDENTIFY, IDENTIFY_SCHEMA, Date.now() + 15_000, state, 4000);
    id = { product: bi(raw.product, raw.product_bn), details: bi(raw.details, raw.details_bn), sure: ['high', 'medium', 'low'].includes(raw.sure) ? raw.sure : 'medium' };
    headings = Array.isArray(raw.headings) ? raw.headings.map(h => String(h).replace(/[^0-9]/g, '').slice(0, 4)).filter(h => h.length === 4).slice(0, 8) : [];
    if (ctx.seen) ctx.seen(id);
  } catch (e) {
    if (['ai_key', 'ai_busy', 'ai_refused'].includes(e.code)) throw e;
  }
  // 2. choose among the codes that exist, with what is known about this product
  const name = id ? id.product[0] : '';
  const guide = ctx.guide(input.desc, name);
  const words = [input.desc, name, input.material].filter(Boolean).join(' ');
  headings = Array.from(new Set(guide.map(g => g.code.slice(0, 4)).concat(headings, await ctx.seed(words)))).slice(0, 10);
  const names = guide.length ? [] : ctx.names(input.desc || name);
  const saw = name ? `\n\nFirst look at the goods: ${name}. ${id.details[0]} (sure: ${id.sure})` : '';
  const hint = names.length ? `\n\nTraders' names in this description usually point to: ${names.join(', ')}. This comes from a word list, so judge it yourself, but include these codes as candidates unless they clearly cannot apply.` : hintText(guide);
  const list = headings.length ? '\n\nCodes that exist under the likely headings:\n\n' + await ctx.headingText(headings) : '\n\nNo heading was found for this text.';
  const { raw, model } = await askGemini(parts.concat([{ text: saw + list + hint }]), SYSTEM_GEMINI, OUTPUT_SCHEMA, guide.length ? Math.min(end, Date.now() + GUIDED_MS) : end, state, 9000);
  return { ...cleanResult(raw), seen: id, model };
}

const TIMEOUT = () => new HttpError(504, 'ai_timeout', 'The AI took too long. Please try again.');
/* One JSON answer from Gemini. The free tier is often overloaded, and each model
   has its own limit. So a busy or missing model hands over to the next one, and
   when a model has not answered after `patience` ms the next one starts beside it.
   The first good answer wins. */
async function askGemini(parts, system, schema, end, state, patience) {
  const fresh = GEMINI_MODELS.filter(m => !state.has(m)), slow = GEMINI_MODELS.filter(m => state.get(m) === 'slow');
  const queue = fresh.concat(slow);
  if (!queue.length) queue.push(GEMINI_MODELS[GEMINI_MODELS.length - 1]);
  return new Promise((resolve, reject) => {
    let failed = null, running = 0, done = false, timer = null;
    const stops = new Map();
    const finish = (fn, v) => { if (done) return; done = true; clearTimeout(timer); clearTimeout(limit); stops.forEach((c, m) => { if (!state.has(m)) state.set(m, 'slow'); c.abort(); }); fn(v); };
    const limit = setTimeout(() => finish(reject, failed || TIMEOUT()), Math.max(0, end - Date.now()));
    const next = () => {
      clearTimeout(timer);
      if (done) return;
      const model = queue.shift();
      if (!model) { if (!running) finish(reject, failed || TIMEOUT()); return; }
      running++;
      const stop = new AbortController(); stops.set(model, stop);
      timer = setTimeout(next, patience);
      askModel(model, parts, system, schema, Math.max(1000, end - Date.now()), stop.signal).then(raw => { stops.delete(model); finish(resolve, { raw, model }); }, e => {
        running--; stops.delete(model);
        if (done) return;
        if (e.fatal) return finish(reject, e);
        console.error('gemini', model, e.code, e.detail || e.message);
        state.set(model, e.dead ? 'dead' : 'slow');
        // "limit used up" says more to the user than "not available"
        if (!failed || e.code === 'ai_busy') failed = e;
        next();
      });
    };
    next();
  });
}
const err = (status, code, message, extra) => Object.assign(new HttpError(status, code, message), extra);
async function askModel(model, parts, system, schema, timeout, signal) {
  let resp;
  try {
    resp = await gemini().models.generateContent({
      model,
      contents: [{ role: 'user', parts }],
      config: {
        systemInstruction: system,
        responseMimeType: 'application/json',
        responseJsonSchema: schema,
        maxOutputTokens: 16000,
        abortSignal: signal,
        httpOptions: { timeout },
        ...(/^gemini-[3-9]/.test(model) ? { thinkingConfig: { thinkingLevel: 'LOW' } } : {})
      }
    });
  } catch (e) {
    const st = e instanceof GeminiApiError ? e.status : (e && e.status), detail = e && e.message;
    if (st === 429) throw err(503, 'ai_busy', 'The free AI limit is used up for now. Please try again in a minute, or tomorrow if the daily limit is reached.', { dead: true, detail });
    if (st === 401 || st === 403 || (st === 400 && /api key|API_KEY/i.test(detail || ''))) throw err(503, 'ai_key', 'The AI key is not valid. Ask the owner to check the Gemini API key.', { fatal: true });
    if (st === 400) { console.error('gemini bad request', detail); throw err(502, 'ai_error', 'The AI could not read this request. Try a different photo or description.', { fatal: true }); }
    if (e && (e.name === 'AbortError' || /timed? ?out|aborted/i.test(detail || ''))) throw Object.assign(TIMEOUT(), { detail });
    throw err(503, 'ai_unreachable', 'The AI service is not available right now. Please try again.', { dead: st === 404, detail });
  }
  const cand = resp.candidates && resp.candidates[0];
  const reason = cand && cand.finishReason;
  if ((resp.promptFeedback && resp.promptFeedback.blockReason) || ['SAFETY', 'PROHIBITED_CONTENT', 'BLOCKLIST'].includes(reason)) throw err(422, 'ai_refused', 'The AI could not classify this request. Try describing the product differently.', { fatal: true });
  if (reason === 'MAX_TOKENS') throw new HttpError(502, 'ai_error', 'The AI answer was cut off. Please try again with a shorter description.');
  return parseJsonText(resp.text);
}

async function classifyClaude(input, ctx) {
  const lookup = ctx.headingText;
  const content = userContent(input), hint = hintText(ctx.guide(input.desc, ''));
  if (hint) content.push({ type: 'text', text: hint });
  const messages = [{ role: 'user', content }];
  for (let turn = 0; turn < 5; turn++) {
    let resp;
    try {
      resp = await anthropic().beta.messages.create({
        model: CLAUDE_MODEL,
        max_tokens: 16000,
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
        system: SYSTEM_CLAUDE,
        tools: turn < 4 ? TOOLS : undefined,
        tool_choice: turn < 4 ? { type: 'auto' } : undefined,
        output_config: { effort: 'medium', format: { type: 'json_schema', schema: OUTPUT_SCHEMA } },
        messages
      });
    } catch (e) {
      if (e instanceof Anthropic.RateLimitError) throw new HttpError(503, 'ai_busy', 'The AI service is busy. Please try again in a minute.');
      if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) throw new HttpError(503, 'ai_key', 'The AI key is not valid. Ask the owner to check the Anthropic API key.');
      if (e instanceof Anthropic.APIConnectionTimeoutError) throw new HttpError(504, 'ai_timeout', 'The AI took too long. Please try again.');
      if (e instanceof Anthropic.APIConnectionError) throw new HttpError(503, 'ai_unreachable', 'Could not reach the AI service. Please try again.');
      if (e instanceof Anthropic.BadRequestError) { console.error('ai bad request', e.message); throw new HttpError(502, 'ai_error', 'The AI could not read this request. Try a different photo or description.'); }
      if (e instanceof Anthropic.APIError) { console.error('ai api error', e.status, e.message); throw new HttpError(502, 'ai_error', 'The AI service returned an error. Please try again.'); }
      throw e;
    }
    if (resp.stop_reason === 'refusal') throw new HttpError(422, 'ai_refused', 'The AI could not classify this request. Try describing the product differently.');
    if (resp.stop_reason === 'tool_use') {
      messages.push({ role: 'assistant', content: resp.content });
      const results = [];
      for (const b of resp.content) {
        if (b.type !== 'tool_use') continue;
        let text, isErr = false;
        try { text = b.name === 'lookup_tariff' ? await lookup(b.input && b.input.headings) : 'Unknown tool.'; } catch (e) { text = 'Lookup failed.'; isErr = true; }
        results.push({ type: 'tool_result', tool_use_id: b.id, content: text, is_error: isErr || undefined });
      }
      messages.push({ role: 'user', content: results });
      continue;
    }
    if (resp.stop_reason === 'max_tokens') throw new HttpError(502, 'ai_error', 'The AI answer was cut off. Please try again with a shorter description.');
    const text = resp.content.filter(b => b.type === 'text').map(b => b.text).join('');
    const raw = parseJsonText(text);
    return { ...cleanResult(raw), model: resp.model };
  }
  throw new HttpError(502, 'ai_error', 'The AI did not finish. Please try again.');
}

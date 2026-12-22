/* AI HS code finder. Two providers sit behind one function, classify():
   - Google Gemini (GEMINI_API_KEY, has a free tier): one call that returns JSON
   - Anthropic Claude (ANTHROPIC_API_KEY): looks up headings in the loaded tariff
     through a tool, then returns the same JSON
   AI_PROVIDER=gemini|anthropic picks one when both keys are set. */
import Anthropic from '@anthropic-ai/sdk';
import { GoogleGenAI, ApiError as GeminiApiError } from '@google/genai';
import { HttpError } from './http.js';
import { normCode } from './tariff.js';

export const CLAUDE_MODEL = process.env.ANTHROPIC_MODEL || 'claude-opus-5-5';
export const GEMINI_MODELS = [process.env.GEMINI_MODEL || 'gemini-3.8-flash', 'gemini-2.5-flash'].filter((m, i, a) => a.indexOf(m) === i);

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

Your job: classify one imported product into the Bangladesh Customs Tariff (the Harmonized System as applied by the National Board of Revenue, 8-digit codes written as XXXX.XX.XX).

How to work:
- Apply the General Interpretive Rules (GIR 1 to 6) in order, together with the Section and Chapter Notes and the WCO Explanatory Notes.
- Use the photo (if any) and the text together. Note anything in the photo that changes the classification (caps, plugs, material, packaging, markings).
{{LOOKUP}}- Give 3 or 4 candidates, best first. The confidence (0 to 100) must be honest: how likely customs would accept this code for the goods as described. Low-probability alternatives are useful when an importer could mistakenly use them.
- If the description is too vague to classify reliably, still give your best candidates with low confidence, set status to "need_more_info" and ask up to 3 short questions (material, function, how it is presented, etc.).
- If the input is not an importable product at all, set status to "not_a_product" and return no candidates.

For every candidate write, in plain English and in natural Bangla (Bengali script, as Bangladeshi traders write it):
- title: the tariff line description, short
- why: why this code fits or where it could fit, referring to the heading text and notes
- steps: 2 to 4 practical steps so the shipment is clearly classified under this code (invoice wording, packing, specifications)
- docs: documents usually needed (e.g. BSTI certificate, certificate of origin, test report, catalogue)
- mistake: the common mistake that leads to reassessment
- legal_note: the Section/Chapter Note, heading text or GIR that decides it
- wco: a one-sentence paraphrase of the relevant WCO Explanatory Note (paraphrase, never claim an exact quote)
- check: the one fact the user must confirm

Never invent duty rates. DutyDeck adds the rates from its tariff data. Be concise: one or two sentences per field.`;

const LOOKUP_TOOL = `- Before answering, call lookup_tariff with the 4-digit headings you are considering, to see the 8-digit lines that exist in the tariff loaded in DutyDeck. Prefer codes that exist there. If the loaded tariff has no lines for a heading (it may be a small sample), you may still give the correct 8-digit code from your own knowledge of the Bangladesh tariff.
`;
const LOOKUP_NONE = `- Give real 8-digit codes from the Bangladesh Customs Tariff. DutyDeck checks every code against its loaded tariff afterwards.
`;
const SYSTEM_CLAUDE = SYSTEM_BASE.replace('{{LOOKUP}}', LOOKUP_TOOL);
const SYSTEM_GEMINI = SYSTEM_BASE.replace('{{LOOKUP}}', LOOKUP_NONE) + `

Reply with one JSON object only, matching the given schema. Field names: status, product_en, product_bn, questions [{en, bn}], candidates [{code, confidence, title_en, title_bn, why_en, why_bn, steps [{en, bn}], docs [{en, bn}], mistake_en, mistake_bn, legal_note_en, legal_note_bn, wco_en, wco_bn, check_en, check_bn}].`;

const BI = { type: 'object', properties: { en: { type: 'string' }, bn: { type: 'string' } }, required: ['en', 'bn'], additionalProperties: false };
export const OUTPUT_SCHEMA = {
  type: 'object',
  properties: {
    status: { type: 'string', enum: ['ok', 'need_more_info', 'not_a_product'] },
    product_en: { type: 'string' },
    product_bn: { type: 'string' },
    questions: { type: 'array', items: BI },
    candidates: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          code: { type: 'string' },
          confidence: { type: 'integer' },
          title_en: { type: 'string' }, title_bn: { type: 'string' },
          why_en: { type: 'string' }, why_bn: { type: 'string' },
          steps: { type: 'array', items: BI },
          docs: { type: 'array', items: BI },
          mistake_en: { type: 'string' }, mistake_bn: { type: 'string' },
          legal_note_en: { type: 'string' }, legal_note_bn: { type: 'string' },
          wco_en: { type: 'string' }, wco_bn: { type: 'string' },
          check_en: { type: 'string' }, check_bn: { type: 'string' }
        },
        required: ['code', 'confidence', 'title_en', 'title_bn', 'why_en', 'why_bn', 'steps', 'docs', 'mistake_en', 'mistake_bn', 'legal_note_en', 'legal_note_bn', 'wco_en', 'wco_bn', 'check_en', 'check_bn'],
        additionalProperties: false
      }
    }
  },
  required: ['status', 'product_en', 'product_bn', 'questions', 'candidates'],
  additionalProperties: false
};

const TOOLS = [{
  name: 'lookup_tariff',
  description: 'Look up the 8-digit lines of the Bangladesh tariff loaded in DutyDeck for up to 6 four-digit HS headings (e.g. "8539", "9405"). Returns each line\'s code and description, or says the heading has no lines in the loaded tariff.',
  strict: true,
  input_schema: {
    type: 'object',
    properties: { headings: { type: 'array', items: { type: 'string' }, description: 'Four-digit headings such as "8539"' } },
    required: ['headings'],
    additionalProperties: false
  }
}];

export async function lookupHeadings(db, versionId, headings) {
  const hs = Array.from(new Set((Array.isArray(headings) ? headings : []).map(h => String(h).replace(/[^0-9]/g, '').slice(0, 4)).filter(h => h.length === 4))).slice(0, 6);
  if (!hs.length) return 'Give 4-digit headings such as "8539".';
  const out = [];
  for (const h of hs) {
    const rows = await db`select code, desc_en from tariff_lines where version_id = ${versionId} and code like ${h + '.%'} order by code limit 60`;
    const pretty = h.slice(0, 2) + '.' + h.slice(2);
    out.push(rows.length ? `Heading ${pretty}:\n` + rows.map(r => `${r.code}  ${r.desc_en}`).join('\n') : `Heading ${pretty}: no lines in the loaded tariff.`);
  }
  return out.join('\n\n');
}

const s = (v, max = 600) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const bi = (a, b) => [s(a), s(b)];
const biList = (arr, max = 5) => (Array.isArray(arr) ? arr : []).slice(0, max).map(x => bi(x && x.en, x && x.bn)).filter(x => x[0] || x[1]);

/* Make whatever the model returned safe and predictable. */
export function cleanResult(raw) {
  const st = ['ok', 'need_more_info', 'not_a_product'].includes(raw && raw.status) ? raw.status : 'ok';
  const seen = new Set();
  const cands = [];
  for (const c of (raw && Array.isArray(raw.candidates) ? raw.candidates : [])) {
    const code = normCode(c && c.code);
    if (!code || seen.has(code)) continue;
    seen.add(code);
    const conf = Math.max(0, Math.min(100, Math.round(Number(c.confidence) || 0)));
    cands.push({
      code, conf,
      title: bi(c.title_en, c.title_bn),
      info: {
        why: bi(c.why_en, c.why_bn),
        steps: biList(c.steps),
        docs: biList(c.docs),
        mistake: bi(c.mistake_en, c.mistake_bn),
        note: bi(c.legal_note_en, c.legal_note_bn),
        wco: bi(c.wco_en, c.wco_bn),
        check: bi(c.check_en, c.check_bn)
      }
    });
  }
  cands.sort((a, b) => b.conf - a.conf);
  return {
    status: st === 'ok' && !cands.length ? 'need_more_info' : st,
    product: bi(raw && raw.product_en, raw && raw.product_bn),
    questions: biList(raw && raw.questions, 3),
    candidates: st === 'not_a_product' ? [] : cands.slice(0, 4)
  };
}

function userContent({ desc, material, use, origin, image }) {
  const parts = [];
  if (image) {
    const m = /^data:(image\/(?:png|jpeg|webp|gif));base64,(.+)$/.exec(image);
    if (m) parts.push({ type: 'image', source: { type: 'base64', media_type: m[1], data: m[2] } });
  }
  const lines = [
    `Product description: ${desc || '(none, use the photo)'}`,
    material ? `Material: ${material}` : '',
    use ? `Use: ${use}` : '',
    origin ? `Country of origin: ${origin}` : '',
    image ? 'A product photo is attached.' : 'No photo.'
  ].filter(Boolean);
  parts.push({ type: 'text', text: lines.join('\n') + '\n\nClassify this product for import into Bangladesh.' });
  return parts;
}

/* Runs the classification. lookup(headings) returns the tool result text
   (used by the Claude provider only). */
export async function classify(input, lookup) {
  const p = aiProvider();
  if (p === 'gemini') return classifyGemini(input);
  if (p === 'anthropic') return classifyClaude(input, lookup);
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

async function classifyGemini(input) {
  const parts = [];
  for (const c of userContent(input)) {
    if (c.type === 'image') parts.push({ inlineData: { mimeType: c.source.media_type, data: c.source.data } });
    else parts.push({ text: c.text });
  }
  let lastErr = null;
  for (const model of GEMINI_MODELS) {
    try {
      const resp = await gemini().models.generateContent({
        model,
        contents: [{ role: 'user', parts }],
        config: {
          systemInstruction: SYSTEM_GEMINI,
          responseMimeType: 'application/json',
          responseJsonSchema: OUTPUT_SCHEMA,
          maxOutputTokens: 16000
        }
      });
      const cand = resp.candidates && resp.candidates[0];
      const reason = cand && cand.finishReason;
      if (resp.promptFeedback && resp.promptFeedback.blockReason) throw new HttpError(422, 'ai_refused', 'The AI could not classify this request. Try describing the product differently.');
      if (reason === 'SAFETY' || reason === 'PROHIBITED_CONTENT' || reason === 'BLOCKLIST') throw new HttpError(422, 'ai_refused', 'The AI could not classify this request. Try describing the product differently.');
      if (reason === 'MAX_TOKENS') throw new HttpError(502, 'ai_error', 'The AI answer was cut off. Please try again with a shorter description.');
      const raw = parseJsonText(resp.text);
      return { ...cleanResult(raw), model };
    } catch (e) {
      if (e instanceof HttpError) throw e;
      const st = e instanceof GeminiApiError ? e.status : (e && e.status);
      lastErr = e;
      if (st === 404 || (st >= 500 && st < 600)) { console.error('gemini', model, st, e.message); continue; } // try the next model
      if (st === 429) throw new HttpError(503, 'ai_busy', 'The free AI limit is used up for now. Please try again in a minute, or tomorrow if the daily limit is reached.');
      if (st === 400 && /api key|API_KEY/i.test(e.message || '')) throw new HttpError(503, 'ai_key', 'The AI key is not valid. Ask the owner to check the Gemini API key.');
      if (st === 401 || st === 403) throw new HttpError(503, 'ai_key', 'The AI key is not valid. Ask the owner to check the Gemini API key.');
      if (st === 400) { console.error('gemini bad request', e.message); throw new HttpError(502, 'ai_error', 'The AI could not read this request. Try a different photo or description.'); }
      if (e && (e.name === 'AbortError' || /timed? ?out/i.test(e.message || ''))) throw new HttpError(504, 'ai_timeout', 'The AI took too long. Please try again.');
      console.error('gemini error', e);
      throw new HttpError(503, 'ai_unreachable', 'Could not reach the AI service. Please try again.');
    }
  }
  console.error('gemini all models failed', lastErr && lastErr.message);
  throw new HttpError(503, 'ai_unreachable', 'The AI service is not available right now. Please try again.');
}

async function classifyClaude(input, lookup) {
  const messages = [{ role: 'user', content: userContent(input) }];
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

/* Small HTTP helpers shared by every API route. Works with the Node request and
   response objects that Vercel functions and the local dev server both pass in. */

export class HttpError extends Error {
  constructor(status, code, message, extra) {
    super(message || code);
    this.status = status;
    this.code = code;
    this.extra = extra;
  }
}

export const bad = (code, message, extra) => new HttpError(400, code, message, extra);
export const unauthorized = () => new HttpError(401, 'unauthorized', 'Please log in again.');
export const forbidden = (message = 'Only the owner can do this.') => new HttpError(403, 'forbidden', message);
export const notFound = (message = 'Not found.') => new HttpError(404, 'not_found', message);
export const conflict = (code, message) => new HttpError(409, code, message);

export const MAX_BODY = 4 * 1024 * 1024; // Vercel caps request bodies at 4.5 MB

export async function readJson(req) {
  if (req.body !== undefined && req.body !== null && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) return req.body;
  let raw = '';
  if (typeof req.body === 'string') raw = req.body;
  else if (Buffer.isBuffer(req.body)) raw = req.body.toString('utf8');
  else {
    const chunks = []; let size = 0;
    for await (const c of req) {
      size += c.length;
      if (size > MAX_BODY) throw new HttpError(413, 'too_large', 'The request is too large.');
      chunks.push(c);
    }
    raw = Buffer.concat(chunks).toString('utf8');
  }
  if (raw.length > MAX_BODY) throw new HttpError(413, 'too_large', 'The request is too large.');
  if (!raw.trim()) return {};
  try {
    const v = JSON.parse(raw);
    if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Error('not object');
    return v;
  } catch (e) {
    throw bad('bad_json', 'The request body is not valid JSON.');
  }
}

export function send(res, status, data, headers = {}) {
  const body = data === undefined ? '' : JSON.stringify(data);
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  for (const [k, v] of Object.entries(headers)) res.setHeader(k, v);
  res.end(body);
}

export function parseCookies(req) {
  const out = {};
  const h = req.headers.cookie || '';
  h.split(';').forEach(p => {
    const i = p.indexOf('=');
    if (i < 0) return;
    const k = p.slice(0, i).trim();
    if (!k) return;
    try { out[k] = decodeURIComponent(p.slice(i + 1).trim()); } catch (e) { out[k] = p.slice(i + 1).trim(); }
  });
  return out;
}

export function isHttps(req) {
  const proto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim();
  return proto === 'https' || (req.socket && req.socket.encrypted) || process.env.NODE_ENV === 'production';
}

export function appUrl(req) {
  if (process.env.APP_URL) return process.env.APP_URL.replace(/\/+$/, '');
  const host = req.headers['x-forwarded-host'] || req.headers.host || 'localhost:3000';
  return (isHttps(req) ? 'https://' : 'http://') + host;
}

/* ---- value validation ---- */
export const str = (v, max = 200) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
export const num = v => (typeof v === 'number' && Number.isFinite(v) ? v : (typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v)) ? Number(v) : NaN));
export const emailOk = v => typeof v === 'string' && v.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v);
export const mobileOk = v => /^(\+?880|0)1[3-9]\d{8}$/.test(String(v || '').replace(/[\s-]/g, ''));
export const uuidOk = v => typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);

/* data URL images (logos, product photos, signatures). Keeps the database small. */
export function imageOk(v, maxBytes = 600 * 1024) {
  if (v === '' || v === null || v === undefined) return '';
  if (typeof v !== 'string' || !/^data:image\/(png|jpe?g|webp|svg\+xml);base64,[A-Za-z0-9+/=]+$/.test(v)) throw bad('bad_image', 'The image is not a supported type.');
  if (v.length > maxBytes * 1.37) throw bad('image_too_big', 'The image is too large.');
  if (v.startsWith('data:image/svg+xml')) {
    const txt = Buffer.from(v.split(',')[1], 'base64').toString('utf8').toLowerCase();
    if (/<script|on\w+\s*=|javascript:|<foreignobject|<iframe|<embed|<object/.test(txt)) throw bad('bad_image', 'This SVG file is not allowed.');
  }
  return v;
}

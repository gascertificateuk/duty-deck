/* Passwords (scrypt), signed session cookies and one-time tokens. */
import crypto from 'node:crypto';
import { promisify } from 'node:util';
import { sql } from './db.js';
import { parseCookies, isHttps, unauthorized, forbidden, HttpError } from './http.js';

const scrypt = promisify(crypto.scrypt);
const COOKIE = 'dd_session';
const SESSION_DAYS = 30;

export function secret() {
  const s = process.env.AUTH_SECRET || '';
  if (s.length < 32) {
    const e = new Error('AUTH_SECRET must be set to a random string of at least 32 characters');
    e.code = 'no_secret';
    throw e;
  }
  return s;
}

export async function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  const key = await scrypt(pw.normalize('NFKC'), salt, 64, { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
  return `scrypt$16384$8$1$${salt.toString('base64')}$${key.toString('base64')}`;
}

export async function verifyPassword(pw, stored) {
  if (!stored || typeof stored !== 'string') return false;
  const p = stored.split('$');
  if (p.length !== 6 || p[0] !== 'scrypt') return false;
  const [N, r, pp] = [Number(p[1]), Number(p[2]), Number(p[3])];
  const salt = Buffer.from(p[4], 'base64'), want = Buffer.from(p[5], 'base64');
  const got = await scrypt(String(pw).normalize('NFKC'), salt, want.length, { N, r, p: pp, maxmem: 64 * 1024 * 1024 });
  return got.length === want.length && crypto.timingSafeEqual(got, want);
}

/* A fixed hash used when the email does not exist, so login time does not reveal it. */
let dummyHash = null;
export async function dummyVerify(pw) {
  if (!dummyHash) dummyHash = await hashPassword('dummy-password-for-timing');
  await verifyPassword(pw, dummyHash);
  return false;
}

const b64u = b => Buffer.from(b).toString('base64url');
const sign = data => crypto.createHmac('sha256', secret()).update(data).digest('base64url');

export function makeSessionToken(user) {
  const payload = b64u(JSON.stringify({ u: user.id, v: user.token_version, e: Math.floor(Date.now() / 1000) + SESSION_DAYS * 86400 }));
  return payload + '.' + sign(payload);
}

export function readSessionToken(tok) {
  if (typeof tok !== 'string' || tok.length > 600) return null;
  const i = tok.indexOf('.');
  if (i < 1) return null;
  const payload = tok.slice(0, i), sig = tok.slice(i + 1);
  const want = sign(payload);
  const a = Buffer.from(sig), b = Buffer.from(want);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const d = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!d || typeof d.u !== 'string' || typeof d.v !== 'number' || d.e < Date.now() / 1000) return null;
    return d;
  } catch (e) { return null; }
}

export function sessionCookie(req, user) {
  const parts = [`${COOKIE}=${makeSessionToken(user)}`, 'Path=/', 'HttpOnly', 'SameSite=Lax', `Max-Age=${SESSION_DAYS * 86400}`];
  if (isHttps(req)) parts.push('Secure');
  return parts.join('; ');
}
export function clearCookie(req) {
  const parts = [`${COOKIE}=`, 'Path=/', 'HttpOnly', 'SameSite=Lax', 'Max-Age=0'];
  if (isHttps(req)) parts.push('Secure');
  return parts.join('; ');
}

/* one-time tokens for invites and password resets: the raw value goes in the
   link, only its hash is stored */
export function newToken() {
  const raw = crypto.randomBytes(32).toString('base64url');
  return { raw, hash: hashToken(raw) };
}
export const hashToken = raw => crypto.createHash('sha256').update(String(raw)).digest('hex');

/* Load the signed-in user. Returns null when there is no valid session. */
export async function currentUser(req) {
  const tok = parseCookies(req)[COOKIE];
  if (!tok) return null;
  const d = readSessionToken(tok);
  if (!d) return null;
  const db = sql();
  const r = await db`select u.id, u.company_id, u.name, u.email, u.mobile, u.role, u.status, u.token_version, u.last_active
    from users u where u.id = ${d.u}`;
  const u = r[0];
  if (!u || u.status !== 'active' || u.token_version !== d.v) return null;
  // last seen, at most once every 5 minutes
  if (!u.last_active || Date.now() - new Date(u.last_active).getTime() > 5 * 60 * 1000) {
    await db`update users set last_active = now() where id = ${u.id}`;
  }
  return u;
}

export async function requireUser(req) {
  const u = await currentUser(req);
  if (!u) throw unauthorized();
  return u;
}
export async function requireOwner(req) {
  const u = await requireUser(req);
  if (u.role !== 'owner') throw forbidden();
  return u;
}

export function isAdmin(user) {
  const list = String(process.env.ADMIN_EMAILS || '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
  return !!user && list.includes(String(user.email).toLowerCase());
}
export async function requireAdmin(req) {
  const u = await requireUser(req);
  if (!isAdmin(u)) throw forbidden('Only a DutyDeck admin can do this.');
  return u;
}

/* Simple fixed-window limiter stored in Postgres (works across serverless instances). */
export async function rateLimit(key, max, windowSec) {
  const db = sql();
  const r = await db`insert into login_attempts (key, count, window_start) values (${key}, 1, now())
    on conflict (key) do update set
      count = case when login_attempts.window_start < now() - make_interval(secs => ${windowSec}) then 1 else login_attempts.count + 1 end,
      window_start = case when login_attempts.window_start < now() - make_interval(secs => ${windowSec}) then now() else login_attempts.window_start end
    returning count`;
  if (r[0].count > max) throw new HttpError(429, 'rate_limited', 'Too many attempts. Please wait a few minutes and try again.');
}
export async function clearLimit(key) {
  await sql()`delete from login_attempts where key = ${key}`;
}

export function clientIp(req) {
  return String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || (req.socket && req.socket.remoteAddress) || 'unknown';
}

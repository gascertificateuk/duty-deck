import { sql } from '../db.js';
import { bad, conflict, HttpError, send, readJson, str, emailOk, mobileOk, appUrl } from '../http.js';
import {
  hashPassword, verifyPassword, dummyVerify, sessionCookie, clearCookie, newToken, hashToken,
  currentUser, requireUser, rateLimit, clearLimit, clientIp, isAdmin
} from '../auth.js';
import { activeTariff } from '../tariff.js';
import { mailEnabled, sendMail } from '../mail.js';
import { aiEnabled, aiProvider } from '../ai.js';

export const DEFAULT_SETTINGS = { rate: 122.5, cnf: 18000, lcPct: 0.4, transport: 14000, insPct: 1 };

export function companyOut(c) {
  const st = Object.assign({}, DEFAULT_SETTINGS, c.settings || {});
  return { company: c.name, address: c.address, bin: c.bin, irc: c.irc, phone: c.phone, email: c.email, logo: c.logo, rate: st.rate, cnf: st.cnf, lcPct: st.lcPct, transport: st.transport, insPct: st.insPct };
}
export const userOut = u => ({ id: u.id, name: u.name, email: u.email, mobile: u.mobile || '', role: u.role });

const pwOk = p => typeof p === 'string' && p.length >= 8 && p.length <= 200;

async function sessionPayload(u) {
  const db = sql();
  const [c] = await db`select * from companies where id = ${u.company_id}`;
  const tv = await activeTariff(db);
  return {
    user: userOut(u),
    company: companyOut(c),
    tariff: tv ? { id: tv.id, label: tv.label, fiscalYear: tv.fiscal_year, official: tv.official, lines: tv.line_count, updated: tv.created_at } : null,
    features: { ai: aiEnabled(), aiProvider: aiProvider(), email: mailEnabled(), admin: isAdmin(u) }
  };
}

export async function me(req, res) {
  const u = await currentUser(req);
  if (!u) return send(res, 200, { user: null, features: { ai: aiEnabled(), email: mailEnabled() } });
  send(res, 200, await sessionPayload(u));
}

export async function signup(req, res) {
  const b = await readJson(req);
  const name = str(b.name, 80), company = str(b.company, 120), email = str(b.email, 254).toLowerCase(), mobile = str(b.mobile, 20).replace(/[\s-]/g, '');
  if (name.length < 2) throw bad('need_name', 'Enter your full name.');
  if (company.length < 2) throw bad('need_company', 'Enter your company name.');
  if (!emailOk(email)) throw bad('bad_email', 'Enter a valid email address.');
  if (!mobileOk(mobile)) throw bad('bad_mobile', 'Enter a valid Bangladeshi mobile number.');
  if (!pwOk(b.password)) throw bad('bad_pw8', 'Password must be at least 8 characters.');
  await rateLimit('signup:' + clientIp(req), 10, 3600);
  const db = sql();
  const hash = await hashPassword(b.password);
  let user;
  try {
    user = await db.begin(async tx => {
      const [c] = await tx`insert into companies (name, email, phone, settings) values (${company}, ${email}, ${mobile}, ${tx.json(DEFAULT_SETTINGS)}) returning id`;
      const [u] = await tx`insert into users (company_id, name, email, mobile, role, status, password_hash, last_active)
        values (${c.id}, ${name}, ${email}, ${mobile}, 'owner', 'active', ${hash}, now()) returning *`;
      return u;
    });
  } catch (e) {
    if (e.code === '23505') throw conflict('email_taken', 'An account with this email already exists. Log in instead.');
    throw e;
  }
  send(res, 201, await sessionPayload(user), { 'Set-Cookie': sessionCookie(req, user) });
}

export async function login(req, res) {
  const b = await readJson(req);
  const email = str(b.email, 254).toLowerCase();
  const pw = typeof b.password === 'string' ? b.password : '';
  if (!emailOk(email)) throw bad('bad_email', 'Enter a valid email address.');
  if (!pw) throw bad('bad_pw', 'Enter your password.');
  await rateLimit('ip:' + clientIp(req), 40, 900);
  await rateLimit('login:' + email, 10, 900);
  const db = sql();
  const [u] = await db`select * from users where lower(email) = ${email}`;
  if (!u || !u.password_hash) {
    await dummyVerify(pw);
    if (u && u.status === 'invited') throw new HttpError(401, 'invite_pending', 'This account has not been set up yet. Open the invite link you received.');
    throw new HttpError(401, 'bad_login', 'Wrong email or password.');
  }
  if (!(await verifyPassword(pw, u.password_hash))) throw new HttpError(401, 'bad_login', 'Wrong email or password.');
  await clearLimit('login:' + email);
  await db`update users set last_active = now() where id = ${u.id}`;
  send(res, 200, await sessionPayload(u), { 'Set-Cookie': sessionCookie(req, u) });
}

export async function logout(req, res) {
  send(res, 200, { ok: true }, { 'Set-Cookie': clearCookie(req) });
}

export async function forgot(req, res) {
  const b = await readJson(req);
  const email = str(b.email, 254).toLowerCase();
  if (!emailOk(email)) throw bad('bad_email', 'Enter a valid email address.');
  await rateLimit('forgot:' + clientIp(req), 10, 3600);
  if (!mailEnabled()) return send(res, 200, { ok: true, emailEnabled: false });
  const db = sql();
  const [u] = await db`select id, name, email, status from users where lower(email) = ${email}`;
  if (u && u.status === 'active') {
    await rateLimit('forgot:' + email, 3, 3600);
    const t = newToken();
    await db`update users set reset_hash = ${t.hash}, reset_expires = now() + interval '1 hour' where id = ${u.id}`;
    const link = `${appUrl(req)}/#reset?t=${t.raw}`;
    await sendMail({ to: u.email, subject: 'Reset your DutyDeck password', text: `Hello ${u.name},\nSomeone asked to reset your DutyDeck password. If it was you, open the link below within one hour. If not, you can ignore this email.`, buttonText: 'Choose a new password', buttonUrl: link });
  }
  send(res, 200, { ok: true, emailEnabled: true });
}

export async function reset(req, res) {
  const b = await readJson(req);
  if (typeof b.token !== 'string' || b.token.length < 20) throw bad('bad_token', 'This link is not valid. Ask for a new one.');
  if (!pwOk(b.password)) throw bad('bad_pw8', 'Password must be at least 8 characters.');
  await rateLimit('reset:' + clientIp(req), 20, 3600);
  const db = sql();
  const hash = await hashPassword(b.password);
  const [u] = await db`update users set password_hash = ${hash}, reset_hash = null, reset_expires = null, token_version = token_version + 1, last_active = now()
    where reset_hash = ${hashToken(b.token)} and reset_expires > now() and status = 'active' returning *`;
  if (!u) throw bad('bad_token', 'This link has expired or was already used. Ask for a new one.');
  send(res, 200, await sessionPayload(u), { 'Set-Cookie': sessionCookie(req, u) });
}

export async function inviteInfo(req, res, { query }) {
  const tok = String(query.get('t') || '');
  if (tok.length < 20) throw bad('bad_token', 'This invite link is not valid.');
  await rateLimit('invite:' + clientIp(req), 60, 3600);
  const db = sql();
  const [r] = await db`select u.name, u.email, u.role, c.name as company from users u join companies c on c.id = u.company_id
    where u.invite_hash = ${hashToken(tok)} and u.invite_expires > now() and u.status = 'invited'`;
  if (!r) throw bad('bad_token', 'This invite has expired or was already used. Ask your owner to send a new one.');
  send(res, 200, r);
}

export async function acceptInvite(req, res) {
  const b = await readJson(req);
  if (typeof b.token !== 'string' || b.token.length < 20) throw bad('bad_token', 'This invite link is not valid.');
  const name = str(b.name, 80);
  if (name.length < 2) throw bad('need_name', 'Enter your full name.');
  if (!pwOk(b.password)) throw bad('bad_pw8', 'Password must be at least 8 characters.');
  await rateLimit('invite:' + clientIp(req), 60, 3600);
  const db = sql();
  const hash = await hashPassword(b.password);
  const [u] = await db`update users set name = ${name}, password_hash = ${hash}, status = 'active', invite_hash = null, invite_expires = null, last_active = now()
    where invite_hash = ${hashToken(b.token)} and invite_expires > now() and status = 'invited' returning *`;
  if (!u) throw bad('bad_token', 'This invite has expired or was already used. Ask your owner to send a new one.');
  send(res, 200, await sessionPayload(u), { 'Set-Cookie': sessionCookie(req, u) });
}

export async function changePassword(req, res) {
  const u = await requireUser(req);
  const b = await readJson(req);
  if (!pwOk(b.next)) throw bad('bad_pw8', 'Password must be at least 8 characters.');
  await rateLimit('pw:' + u.id, 10, 900);
  const db = sql();
  const [row] = await db`select password_hash from users where id = ${u.id}`;
  if (!(await verifyPassword(String(b.current || ''), row.password_hash))) throw bad('bad_current', 'Your current password is wrong.');
  const [nu] = await db`update users set password_hash = ${await hashPassword(b.next)}, token_version = token_version + 1 where id = ${u.id} returning *`;
  send(res, 200, { ok: true }, { 'Set-Cookie': sessionCookie(req, nu) });
}

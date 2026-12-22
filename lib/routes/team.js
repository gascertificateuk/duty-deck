import { sql } from '../db.js';
import { bad, conflict, notFound, forbidden, send, readJson, str, emailOk, uuidOk, appUrl } from '../http.js';
import { requireUser, requireOwner, newToken, rateLimit } from '../auth.js';
import { mailEnabled, sendMail } from '../mail.js';

const memberOut = m => ({ id: m.id, name: m.name, email: m.email, role: m.role, status: m.status, lastActive: m.last_active, createdAt: m.created_at });

export async function list(req, res) {
  const u = await requireUser(req);
  const rows = await sql()`select id, name, email, role, status, last_active, created_at from users where company_id = ${u.company_id}
    order by (role = 'owner') desc, created_at`;
  send(res, 200, { members: rows.map(memberOut) });
}

async function issueInvite(req, owner, member) {
  const db = sql();
  const t = newToken();
  await db`update users set invite_hash = ${t.hash}, invite_expires = now() + interval '7 days' where id = ${member.id}`;
  const url = `${appUrl(req)}/#accept?t=${t.raw}`;
  const [c] = await db`select name from companies where id = ${owner.company_id}`;
  const emailed = mailEnabled() ? await sendMail({
    to: member.email,
    subject: `${owner.name} invited you to ${c.name} on DutyDeck`,
    text: `Hello ${member.name},\n${owner.name} added you to ${c.name} on DutyDeck as ${member.role === 'owner' ? 'an owner' : 'staff'}. Open the link to set your password. The link works for 7 days.`,
    buttonText: 'Join the team', buttonUrl: url
  }) : false;
  return { inviteUrl: url, emailed };
}

export async function invite(req, res) {
  const owner = await requireOwner(req);
  const b = await readJson(req);
  const name = str(b.name, 80), email = str(b.email, 254).toLowerCase(), role = b.role === 'owner' ? 'owner' : 'staff';
  if (name.length < 2) throw bad('need_name', 'Enter a name.');
  if (!emailOk(email)) throw bad('bad_email', 'Enter a valid email address.');
  await rateLimit('invite-send:' + owner.company_id, 30, 3600);
  const db = sql();
  const [{ n }] = await db`select count(*)::int as n from users where company_id = ${owner.company_id}`;
  if (n >= 50) throw bad('team_full', 'A team can have up to 50 members.');
  let m;
  try {
    [m] = await db`insert into users (company_id, name, email, role, status) values (${owner.company_id}, ${name}, ${email}, ${role}, 'invited') returning *`;
  } catch (e) {
    if (e.code === '23505') throw conflict('dup_member', 'This email already has a DutyDeck account.');
    throw e;
  }
  const out = await issueInvite(req, owner, m);
  send(res, 201, { member: memberOut(m), ...out });
}

async function member(owner, id) {
  if (!uuidOk(id)) throw notFound('Member not found.');
  const [m] = await sql()`select * from users where id = ${id} and company_id = ${owner.company_id}`;
  if (!m) throw notFound('Member not found.');
  return m;
}

export async function resend(req, res, { params }) {
  const owner = await requireOwner(req);
  const m = await member(owner, params.id);
  if (m.status !== 'invited') throw bad('not_invited', 'This member has already joined.');
  await rateLimit('invite-send:' + owner.company_id, 30, 3600);
  send(res, 200, { member: memberOut(m), ...(await issueInvite(req, owner, m)) });
}

export async function update(req, res, { params }) {
  const owner = await requireOwner(req);
  const m = await member(owner, params.id);
  const b = await readJson(req);
  if (m.id === owner.id) throw forbidden('You cannot change your own role.');
  if (!['owner', 'staff'].includes(b.role)) throw bad('bad_role', 'Role must be owner or staff.');
  const [n] = await sql()`update users set role = ${b.role} where id = ${m.id} returning *`;
  send(res, 200, { member: memberOut(n) });
}

export async function remove(req, res, { params }) {
  const owner = await requireOwner(req);
  const m = await member(owner, params.id);
  if (m.id === owner.id) throw forbidden('You cannot remove yourself.');
  await sql()`delete from users where id = ${m.id} and company_id = ${owner.company_id}`;
  send(res, 200, { ok: true });
}

/* One serverless function serves every /api route (Vercel Hobby allows only 12). */
import { ensureDb } from './db.js';
import { HttpError, send } from './http.js';
import * as auth from './routes/auth.js';
import * as team from './routes/team.js';
import * as d from './routes/data.js';

const R = [
  ['GET', '/health', async (req, res) => send(res, 200, { ok: true })],
  ['GET', '/auth/me', auth.me],
  ['POST', '/auth/signup', auth.signup],
  ['POST', '/auth/login', auth.login],
  ['POST', '/auth/logout', auth.logout],
  ['POST', '/auth/forgot', auth.forgot],
  ['POST', '/auth/reset', auth.reset],
  ['GET', '/auth/invite', auth.inviteInfo],
  ['POST', '/auth/accept', auth.acceptInvite],
  ['POST', '/auth/password', auth.changePassword],
  ['GET', '/team', team.list],
  ['POST', '/team', team.invite],
  ['POST', '/team/:id/resend', team.resend],
  ['PATCH', '/team/:id', team.update],
  ['DELETE', '/team/:id', team.remove],
  ['GET', '/company', d.getCompany],
  ['PUT', '/company', d.putCompany],
  ['GET', '/tariff', d.getTariff],
  ['GET', '/rates', d.ratesList],
  ['PUT', '/rates/:code', d.ratesPut],
  ['DELETE', '/rates/:code', d.ratesDelete],
  ['GET', '/admin/tariff', d.adminTariffList],
  ['POST', '/admin/tariff', d.adminTariffImport],
  ['POST', '/admin/tariff/:id/activate', d.adminTariffActivate],
  ['DELETE', '/admin/tariff/:id', d.adminTariffDelete],
  ['POST', '/hs/find', d.hsFind],
  ['GET', '/hs/recent', d.hsRecent],
  ['GET', '/hs/:id', d.hsGet],
  ['GET', '/saved', d.savedList],
  ['POST', '/saved', d.savedAdd],
  ['DELETE', '/saved/:code', d.savedDelete],
  ['GET', '/costings', d.costingList],
  ['POST', '/costings', d.costingCreate],
  ['GET', '/costings/:id', d.costingGet],
  ['PUT', '/costings/:id', d.costingUpdate],
  ['DELETE', '/costings/:id', d.costingDelete],
  ['GET', '/invoices', d.invoiceList],
  ['POST', '/invoices', d.invoiceCreate],
  ['GET', '/invoices/:id', d.invoiceGet],
  ['PUT', '/invoices/:id', d.invoiceUpdate],
  ['DELETE', '/invoices/:id', d.invoiceDelete],
  ['GET', '/dashboard', d.dashboard]
].map(([m, p, h]) => {
  const keys = [];
  const re = new RegExp('^' + p.replace(/:(\w+)/g, (_, k) => { keys.push(k); return '([^/]+)'; }) + '/?$');
  return { m, re, keys, h };
});

export function routePath(req) {
  const u = new URL(req.url, 'http://x');
  // vercel.json rewrites /api/<path> to /api/main?route=<path>
  let p = u.searchParams.get('route');
  if (p === null) p = u.pathname.replace(/^\/api/, '');
  p = '/' + String(p).replace(/^\/+/, '');
  u.searchParams.delete('route');
  return { path: p, query: u.searchParams };
}

export async function handle(req, res) {
  res.setHeader('X-Build', (process.env.VERCEL_GIT_COMMIT_SHA || 'dev').slice(0, 12));
  try {
    const { path, query } = routePath(req);
    const method = req.method === 'HEAD' ? 'GET' : req.method;
    let allowed = false;
    for (const r of R) {
      const mm = r.re.exec(path);
      if (!mm) continue;
      allowed = true;
      if (r.m !== method) continue;
      if (method !== 'GET') {
        // JSON-only writes: a cross-site form cannot send this content type without a CORS preflight
        const ct = String(req.headers['content-type'] || '');
        if (!ct.startsWith('application/json')) throw new HttpError(415, 'bad_content_type', 'Send JSON.');
      }
      const params = {};
      r.keys.forEach((k, i) => { try { params[k] = decodeURIComponent(mm[i + 1]); } catch (e) { params[k] = ''; } });
      if (path !== '/health') await ensureDb();
      return await r.h(req, res, { params, query });
    }
    throw new HttpError(allowed ? 405 : 404, allowed ? 'method' : 'not_found', allowed ? 'Method not allowed.' : 'Not found.');
  } catch (e) {
    if (e instanceof HttpError) return send(res, e.status, { error: e.code, message: e.message, ...(e.extra || {}) });
    if (e && e.code === 'no_database') return send(res, 503, { error: 'no_database', message: 'The database is not connected yet. Add DATABASE_URL in Vercel (Storage → Neon).' });
    if (e && e.code === 'no_secret') return send(res, 503, { error: 'no_secret', message: 'AUTH_SECRET is not set in Vercel.' });
    console.error('api error', e);
    return send(res, 500, { error: 'server', message: 'Something went wrong on the server. Please try again.' });
  }
}

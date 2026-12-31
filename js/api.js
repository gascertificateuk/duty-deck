/* DutyDeck API client. Every call goes to /api on the same site; the session is an
   httpOnly cookie, so nothing secret is kept in the browser. */
window.DD_API = (function () {
  let onExpired = null, build = '';
  class ApiError extends Error {
    constructor(status, code, message, data) { super(message); this.status = status; this.code = code; this.data = data; }
  }
  async function call(method, path, body, opts = {}) {
    let r;
    try {
      r = await fetch('/api' + path, {
        method,
        credentials: 'same-origin',
        headers: Object.assign(body !== undefined ? { 'Content-Type': 'application/json' } : {}, opts.headers || {}),
        body: body !== undefined ? JSON.stringify(body) : undefined
      });
    } catch (e) {
      throw new ApiError(0, 'offline', 'offline');
    }
    const v = r.headers.get('x-build');
    if (v) { if (!build) build = v; else if (v !== build) api.stale = true; }
    if (r.status === 304) return { notModified: true };
    let data = null;
    const txt = await r.text();
    try { data = txt ? JSON.parse(txt) : null; } catch (e) { data = null; }
    if (!r.ok) {
      const code = (data && data.error) || (r.status === 404 ? 'not_found' : 'server');
      if (r.status === 401 && code === 'unauthorized' && onExpired && !opts.quiet) onExpired();
      throw new ApiError(r.status, code, (data && data.message) || 'Request failed', data);
    }
    return data;
  }
  const api = {
    stale: false, // the site was updated after this page was opened
    ApiError,
    onExpired(fn) { onExpired = fn; },
    get: (p, o) => call('GET', p, undefined, o),
    post: (p, b, o) => call('POST', p, b === undefined ? {} : b, o),
    put: (p, b, o) => call('PUT', p, b, o),
    patch: (p, b, o) => call('PATCH', p, b, o),
    del: (p, o) => call('DELETE', p, {}, o)
  };
  return api;
})();

{
'use strict';
const D = window.DD_DATA;
const T = window.DD_T;
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const LS = {
  get(k, d) { try { const v = localStorage.getItem('dd_' + k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem('dd_' + k, JSON.stringify(v)); } catch (e) { /* storage unavailable */ } }
};
const clone = o => JSON.parse(JSON.stringify(o));

/* ---------- state ---------- */
const defaultSettings = {
  company: 'Meghna Traders Ltd.', address: 'Hossain Chamber (4th floor), 105 Agrabad C/A, Chattogram 4100', bin: '000123456-0101', irc: 'BA-0198723', phone: '+880 1711-555010', email: 'accounts@meghnatraders.com.bd',
  rate: 122.5, cnf: 18000, lcPct: 0.4, transport: 14000, insPct: 1, logo: ''
};
let S = {
  lang: LS.get('lang', 'en'),
  auth: LS.get('auth', null),
  settings: Object.assign({}, defaultSettings, LS.get('settings', {})),
  rows: LS.get('rows', clone(D.costRows)),
  team: LS.get('team', clone(D.team)),
  saved: LS.get('saved', D.savedProducts.map(p => p.code)),
  inv: LS.get('inv', null),
  sel: null,
  finder: { desc: '', mat: '', use: '', origin: 'China', img: '', imgName: '', status: 'idle', step: 0, set: null, err: '' },
  compare: { codes: ['8539.52.00', '9405.42.00', '8539.51.00'], value: 8400, qty: 20000 },
  db: { q: '', sec: null, chap: null, changed: false },
  openSec: 'XVI'
};
const persist = () => { LS.set('lang', S.lang); LS.set('auth', S.auth); LS.set('settings', S.settings); LS.set('rows', S.rows); LS.set('team', S.team); LS.set('saved', S.saved); LS.set('inv', S.inv); };

/* ---------- helpers ---------- */
const bn = () => S.lang === 'bn';
const t = k => (T[k] ? T[k][bn() ? 1 : 0] : k);
const L = p => (Array.isArray(p) ? p[bn() ? 1 : 0] : p);
const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const r2 = n => Math.round((n + Number.EPSILON) * 100) / 100;
const nfB = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const nfU = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const nf0 = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 });
const bdt = n => nfB.format(n);
const tk = n => '৳' + nfB.format(n);
const usd = n => '$' + nfU.format(n);
const pct = n => (Math.round(n * 100) / 100).toString() + '%';
const line = code => D.lines.find(l => l.code === code);
const todayStr = (add = 0) => { const d = new Date(); d.setDate(d.getDate() + add); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
const niceDate = s => { if (!s) return ''; const [y, m, d] = s.split('-').map(Number); const dt = new Date(y, m - 1, d); return dt.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }); };
const emailOk = v => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v);
const isOwner = () => S.auth && S.auth.role === 'owner';

/* ---------- duty maths (BD customs method) ---------- */
function duty(av, r) {
  const [cd, sd, rd, vat, ait, at] = r;
  const CD = r2(av * cd / 100), RD = r2(av * rd / 100);
  const SD = r2((av + CD + RD) * sd / 100);
  const vb = av + CD + RD + SD;
  const VAT = r2(vb * vat / 100), AIT = r2(av * ait / 100), AT = r2(vb * at / 100);
  const tot = r2(CD + SD + RD + VAT + AIT + AT);
  return { CD, SD, RD, VAT, AIT, AT, tot, tti: av ? tot / av * 100 : 0 };
}
const tti = r => duty(10000, r).tti;
function rowErrors(row) {
  const e = [];
  if (!(row.name || '').trim()) e.push('name');
  if (!(row.qty > 0)) e.push('qty');
  if (!(row.price > 0)) e.push('price');
  if (!(row.rate > 0)) e.push('rate');
  ['freight', 'ins', 'lc', 'cnf', 'transport', 'other'].forEach(k => { if (!(row[k] >= 0)) e.push(k); });
  return e;
}
function calcRow(row, code) {
  const ln = line(code || row.code);
  if (!ln || rowErrors(row).length) return null;
  const v = row.qty * row.price;
  const cif = row.term === 'FOB' ? v + row.freight + row.ins : row.term === 'CFR' ? v + row.ins : v;
  const cifB = r2(cif * row.rate);
  const av = r2(cifB * 1.01);
  const d = duty(av, ln.r);
  const charges = r2(row.lc + row.cnf + row.transport + row.other);
  const landed = r2(cifB + d.tot + charges);
  return Object.assign({ cif: r2(cif), cifB, av, charges, landed, pp: r2(landed / row.qty) }, d);
}
function totals() {
  const o = { cifB: 0, tot: 0, charges: 0, landed: 0, bad: 0 };
  S.rows.forEach(r => { const c = calcRow(r); if (!c) { o.bad++; return; } o.cifB += c.cifB; o.tot += c.tot; o.charges += c.charges; o.landed += c.landed; });
  Object.keys(o).forEach(k => { if (k !== 'bad') o[k] = r2(o[k]); });
  return o;
}

/* number to words (Indian system) for invoices */
function words(n) {
  const a = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
  const b = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
  const two = x => x < 20 ? a[x] : b[Math.floor(x / 10)] + (x % 10 ? '-' + a[x % 10] : '');
  const three = x => (x >= 100 ? a[Math.floor(x / 100)] + ' Hundred' + (x % 100 ? ' ' : '') : '') + (x % 100 ? two(x % 100) : '');
  n = Math.floor(n);
  if (n === 0) return 'Zero';
  let out = [];
  const cr = Math.floor(n / 10000000); n %= 10000000;
  const lk = Math.floor(n / 100000); n %= 100000;
  const th = Math.floor(n / 1000); n %= 1000;
  if (cr) out.push(words(cr) + ' Crore');
  if (lk) out.push(two(lk) + ' Lakh');
  if (th) out.push(two(th) + ' Thousand');
  if (n) out.push(three(n));
  return out.join(' ');
}

/* ---------- icons ---------- */
const P = {
  home: '<path d="M3 10.5 12 3l9 7.5V21h-6v-6H9v6H3z"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  calc: '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 7h8M8 12h2M14 12h2M8 16h2M14 16h2"/>',
  file: '<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6M8 13h8M8 17h5"/>',
  db: '<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v14c0 1.7 3.6 3 8 3s8-1.3 8-3V5M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3"/>',
  users: '<circle cx="9" cy="8" r="4"/><path d="M2 21c0-3.9 3.1-7 7-7s7 3.1 7 7M16 4a4 4 0 0 1 0 8M22 21c0-3-1.8-5.5-4.5-6.5"/>',
  cog: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  upload: '<path d="M12 16V4M7 9l5-5 5 5M4 16v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3"/>',
  check: '<path d="m5 12 5 5 9-10"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  copy: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/>',
  trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13a2 2 0 0 0 2 1h6a2 2 0 0 0 2-1l1-13M9 7V4h6v3"/>',
  up: '<path d="m6 15 6-6 6 6"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  lock: '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
  alert: '<path d="M12 3 2 20h20z"/><path d="M12 10v4M12 17.5v.5"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.5"/>',
  book: '<path d="M4 4h6a3 3 0 0 1 3 3v14a2 2 0 0 0-2-2H4zM20 4h-6a3 3 0 0 0-3 3v14a2 2 0 0 1 2-2h7z"/>',
  chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  save: '<path d="M6 3h12v18l-6-4-6 4z"/>',
  saved: '<path d="M6 3h12v18l-6-4-6 4z" fill="currentColor"/>',
  arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  download: '<path d="M12 4v12M7 11l5 5 5-5M4 20h16"/>',
  out: '<path d="M15 4h4a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-4M10 17l5-5-5-5M15 12H3"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.5 2.5 3.8 5.5 3.8 9s-1.3 6.5-3.8 9c-2.5-2.5-3.8-5.5-3.8-9S9.5 5.5 12 3"/>',
  scale: '<path d="M12 3v18M5 21h14M6 7h12M6 7l-3 7a3 3 0 0 0 6 0zM18 7l-3 7a3 3 0 0 0 6 0z"/>',
  anchor: '<circle cx="12" cy="5" r="2"/><path d="M12 7v14M5 12H2a10 10 0 0 0 20 0h-3M8 11h8"/>',
  shield: '<path d="M12 3 4 6v6c0 5 3.4 8.4 8 9 4.6-.6 8-4 8-9V6z"/><path d="m9 12 2 2 4-4"/>',
  image: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="m21 17-5-5-9 8"/>',
  ship: '<path d="M3 17h18l-2 4H5zM5 17V11h14v6M8 11V7h8v4M11 7V4h2v3"/>',
  undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h11a5 5 0 0 1 0 10h-3"/>',
  ext: '<path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>'
};
const I = n => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[n] || ''}</svg>`;
const LOGO = `<svg viewBox="0 0 36 36" aria-hidden="true"><rect width="36" height="36" rx="10" fill="#0F4A5E"/><rect x="9" y="10" width="10" height="4.6" rx="1.4" fill="#fff"/><rect x="9" y="16" width="14" height="4.6" rx="1.4" fill="#fff" opacity=".85"/><rect x="9" y="22" width="18" height="4.6" rx="1.4" fill="#E8B24A"/></svg>`;

/* product thumbnails */
const ART = {
  led: '<svg viewBox="0 0 40 40"><path d="M20 5a10 10 0 0 0-6 18c1.3 1 2 2.3 2 3.7V28h8v-1.3c0-1.4.7-2.7 2-3.7A10 10 0 0 0 20 5z" fill="#FFE2A8" stroke="#C98A2B" stroke-width="1.2"/><rect x="15.5" y="28" width="9" height="6" rx="1" fill="#8C9AA8"/><path d="M15.5 30h9M15.5 32h9" stroke="#5B6876" stroke-width=".8"/><path d="M17 18l3 3 3-3" stroke="#C98A2B" stroke-width="1.2" fill="none"/></svg>',
  fabric: '<svg viewBox="0 0 40 40"><rect x="6" y="9" width="22" height="22" rx="2" fill="#0E5A8A"/><circle cx="12" cy="15" r="2" fill="#F3B57D"/><circle cx="20" cy="22" r="2.4" fill="#F3B57D"/><circle cx="13" cy="26" r="1.6" fill="#fff" opacity=".7"/><circle cx="23" cy="13" r="1.6" fill="#fff" opacity=".7"/><ellipse cx="30" cy="20" rx="5" ry="11" fill="#0A3550"/><ellipse cx="30" cy="20" rx="2" ry="4.5" fill="#00A3C4"/></svg>',
  charger: '<svg viewBox="0 0 40 40"><rect x="11" y="10" width="18" height="20" rx="4" fill="#F4F4F2" stroke="#9AA6B2" stroke-width="1.2"/><rect x="15" y="4" width="2.4" height="7" rx="1" fill="#8C9AA8"/><rect x="22.6" y="4" width="2.4" height="7" rx="1" fill="#8C9AA8"/><rect x="17" y="24" width="6" height="2.6" rx="1.3" fill="#2B3A4A"/><path d="M20 14l-2.5 4h3l-2 4" stroke="#00A3C4" stroke-width="1.4" fill="none" stroke-linecap="round"/></svg>',
  brake: '<svg viewBox="0 0 40 40"><circle cx="20" cy="20" r="14" fill="#A9B4BF" stroke="#6E7B88" stroke-width="1.2"/><circle cx="20" cy="20" r="5" fill="#6E7B88"/><circle cx="20" cy="20" r="2" fill="#DDE3E8"/><path d="M30 9a14 14 0 0 1 3 13l-6-1a8 8 0 0 0-2-7z" fill="#00A3C4"/></svg>',
  box: '<svg viewBox="0 0 40 40"><path d="M8 13l12-6 12 6v14l-12 6-12-6z" fill="#D9B98C" stroke="#9C7C4E" stroke-width="1.2"/><path d="M8 13l12 6 12-6M20 19v14" stroke="#9C7C4E" stroke-width="1.2" fill="none"/></svg>'
};
const thumb = img => `<span class="thumb">${img && img.startsWith('data:image') ? `<img src="${esc(img)}" alt="">` : (ART[img] || ART.box)}</span>`;

/* ---------- hero illustration: container port at dusk ---------- */
/* hero illustration replaced by the 3D scene (js/scene.js) */

/* ---------- toasts ---------- */
function toast(msg, opt = {}) {
  const box = $('#toasts');
  const el = document.createElement('div');
  el.className = 'toast' + (opt.bad ? ' bad' : '');
  el.setAttribute('role', 'status');
  el.innerHTML = I(opt.bad ? 'alert' : 'check') + `<span style="flex:1"></span>`;
  el.querySelector('span').textContent = msg;
  if (opt.undo) {
    const b = document.createElement('button');
    b.className = 'btn sm light'; b.textContent = t('undo');
    b.addEventListener('click', () => { opt.undo(); el.remove(); });
    el.appendChild(b);
  }
  box.appendChild(el);
  setTimeout(() => el.remove(), opt.undo ? 7000 : 3600);
}

/* ---------- modal ---------- */
function modal(html) {
  closeModal();
  const m = document.createElement('div');
  m.className = 'modal'; m.id = 'modal';
  m.innerHTML = `<div class="box card" role="dialog" aria-modal="true">${html}</div>`;
  m.addEventListener('click', e => { if (e.target === m) closeModal(); });
  document.body.appendChild(m);
  const f = m.querySelector('input,select,button');
  if (f) f.focus();
}
function closeModal() { const m = $('#modal'); if (m) m.remove(); }

/* ---------- drawer (sources) ---------- */
function openSources(code) {
  const ln = line(code); const inf = D.info[code];
  const d = $('#drawer');
  d.innerHTML = `<div class="dh"><div><div class="small muted">${t('sources')}</div><h3 class="code">${esc(code)}</h3></div><button class="btn ghost icon" data-a="closeDrawer" aria-label="${t('close')}">${I('x')}</button></div>
  <div class="db">
    <p class="small muted">${esc(L(ln.d))}</p>
    <div class="src"><div class="k">${t('srcTariff')}</div><div><b class="code">${esc(code)}</b> · ${esc(L(ln.d))}</div>
      <div class="rates">${rateChips(ln.r)}</div>
      <div class="chk2">${t('whatCheck')}: ${t('srcTariffChk')}</div>
      <a href="${D.SRC.nbr}" target="_blank" rel="noopener">${t('openNbr')} ${I('ext').replace('<svg', '<svg width="14" height="14"')}</a></div>
    ${inf ? `<div class="src"><div class="k">${t('srcNotes')}</div><div>${esc(L(inf.note))}</div>
      <div class="chk2">${t('whatCheck')}: ${esc(L(inf.check))}</div>
      <a href="${D.SRC.customs}" target="_blank" rel="noopener">${t('openCustoms')}</a></div>
    <div class="src"><div class="k">${t('srcWco')}</div><blockquote>${esc(L(inf.wco))}</blockquote>
      <div class="small muted">${t('wcoParaphrase')}</div>
      <a href="${D.SRC.wco}" target="_blank" rel="noopener">${t('openWco')}</a></div>` : `<div class="src"><div class="k">${t('srcNotes')}</div><div class="muted">${t('noNotes')}</div></div>`}
    <div class="disc">${I('info')}<span>${t('sampleRates')}</span></div>
  </div>`;
  d.classList.add('on'); $('#dscrim').classList.add('on');
  d.querySelector('button').focus();
}
function closeDrawer() { $('#drawer').classList.remove('on'); $('#dscrim').classList.remove('on'); }
const rateChips = (r, old) => ['CD', 'SD', 'RD', 'VAT', 'AIT', 'AT'].map((k, i) => `<span class="rate">${k} ${old && old[i] !== r[i] ? `<s>${old[i]}%</s> ` : ''}<b>${r[i]}%</b></span>`).join('');

/* ---------- routing ---------- */
const PUBLIC = ['home', 'login', 'signup', 'forgot'];
const APP = ['dashboard', 'finder', 'compare', 'costing', 'invoice', 'database', 'company', 'team'];
const route = () => { const h = location.hash.replace('#', ''); return PUBLIC.concat(APP).includes(h) ? h : 'home'; };
const go = r => { if (location.hash === '#' + r) render(); else location.hash = r; };

function render() {
  let r = route();
  if (APP.includes(r) && !S.auth) { r = 'login'; history.replaceState(null, '', '#login'); }
  document.documentElement.lang = S.lang;
  document.title = 'DutyDeck · ' + t('title_' + r);
  document.body.classList.remove('nav-open');
  const app = $('#app');
  if (PUBLIC.includes(r)) app.innerHTML = V[r]();
  else app.innerHTML = shell(r, V[r]());
  closeDrawer();
  after(r);
  persist();
}
function after(r) {
  if (r === 'invoice') fitA4();
  if (r === 'costing') updateSide();
}

/* ---------- shared UI ---------- */
function langSeg(dark) {
  return `<div class="seg ${dark ? 'dk' : ''}" role="group" aria-label="${t('language')}">
    <button class="${!bn() ? 'on' : ''}" data-a="lang" data-v="en" aria-pressed="${!bn()}">EN</button>
    <button class="${bn() ? 'on' : ''}" data-a="lang" data-v="bn" aria-pressed="${bn()}" style="font-family:var(--bn)">বাংলা</button></div>`;
}
function shell(r, body) {
  const nav = [['dashboard', 'home'], ['finder', 'search'], ['compare', 'scale'], ['costing', 'calc'], ['invoice', 'file'], ['database', 'db']];
  const nav2 = [['company', 'cog'], ['team', 'users']];
  const ni = ([k, ic]) => `<a class="ni ${r === k ? 'on' : ''}" href="#${k}" ${r === k ? 'aria-current="page"' : ''}>${I(ic)}<span>${t('nav_' + k)}</span></a>`;
  const u = S.auth;
  const initials = u.name.split(' ').map(x => x[0]).join('').slice(0, 2).toUpperCase();
  return `<div class="shell">
  <aside class="side-nav" aria-label="${t('mainNav')}">
    <a class="logo" href="#dashboard">${LOGO}<span>DutyDeck</span></a>
    ${nav.map(ni).join('')}
    <div class="grp">${t('workspace')}</div>
    ${nav2.map(ni).join('')}
    <div class="foot">${t('tariffVer')}<br>${t('sampleShort')}</div>
  </aside>
  <div class="scrim" data-a="navClose"></div>
  <div class="main">
    <header class="top">
      <button class="btn ghost icon menu" data-a="navOpen" aria-label="${t('openMenu')}">${I('menu')}</button>
      <form data-form="gsearch" class="row" style="flex:1;max-width:420px" role="search">
        <label class="sr" for="gq">${t('searchCodes')}</label>
        <input id="gq" placeholder="${t('searchCodes')}" autocomplete="off" style="min-height:40px">
      </form>
      <div class="sp"></div>
      ${langSeg()}
      <span class="badge ${isOwner() ? 'navy' : ''}">${t(u.role)}</span>
      <div class="umenu">
        <button class="btn ghost" data-a="umenu" aria-haspopup="true" aria-expanded="false" style="padding:0 6px"><span class="avatar">${esc(initials)}</span></button>
        <div class="pop card" hidden id="upop">
          <div style="padding:10px 12px"><b>${esc(u.name)}</b><div class="small muted">${esc(u.email)}</div></div>
          <hr class="sep" style="margin:6px 0">
          <div class="small muted" style="padding:4px 12px">${t('viewAs')}</div>
          <button data-a="role" data-v="owner">${I(isOwner() ? 'check' : 'users')} ${t('owner')}</button>
          <button data-a="role" data-v="staff">${I(!isOwner() ? 'check' : 'users')} ${t('staff')}</button>
          <hr class="sep" style="margin:6px 0">
          <a href="#company">${I('cog')} ${t('nav_company')}</a>
          <button data-a="logout">${I('out')} ${t('signOut')}</button>
        </div>
      </div>
    </header>
    <main class="content chart-bg" id="main">${body}</main>
  </div></div>`;
}
const pageHead = (title, sub, actions = '') => `<div class="ph"><div><h1>${title}</h1>${sub ? `<p>${sub}</p>` : ''}</div><div class="row">${actions}</div></div>`;

function dutyTable(r) {
  const d = duty(10000, r);
  return `<table class="dtab"><tbody>
  ${['CD', 'SD', 'RD', 'VAT', 'AIT', 'AT'].map((k, i) => `<tr><td>${t('d_' + k)}</td><td class="n">${r[i]}%</td></tr>`).join('')}
  <tr class="tot"><td>${t('totalIncidence')}</td><td class="n">${pct(d.tti.toFixed(2) * 1)}</td></tr></tbody></table>`;
}

function resultCard(code, conf, i, opts = {}) {
  const ln = line(code), inf = D.info[code];
  const cls = conf >= 75 ? 'hi' : conf < 30 ? 'lo' : '';
  const sv = S.saved.includes(code);
  return `<article class="card rc ${i === 0 ? 'top1' : ''}">
    <div class="row" style="justify-content:space-between">
      <span class="badge ${i === 0 ? 'or' : ''}">${i === 0 ? t('bestMatch') : t('option') + ' ' + (i + 1)}</span>
      ${ln.ch ? `<span class="badge ok">${t('budgetChanged')}</span>` : ''}
    </div>
    <div><div class="code">${esc(code)}</div><div class="small muted" style="margin-top:2px">${esc(L(ln.d))}</div></div>
    <div><div class="row small" style="justify-content:space-between;margin-bottom:6px"><span>${t('confidence')}</span><b class="num">${conf}%</b></div>
      <div class="meter ${cls}" role="meter" aria-valuenow="${conf}" aria-valuemin="0" aria-valuemax="100" aria-label="${t('confidence')}"><i style="width:${conf}%"></i></div></div>
    ${(() => { const sp = shipmentParts(100, code, 100, 0); const dp = sp.parts.filter(p => p.k !== 'goods'); const tot = dp.reduce((a, b) => a + b.v, 0) || 1; return `<div><div class="row small" style="justify-content:space-between;margin-bottom:6px"><span>${t('dutyMix')}</span><span class="muted">${t('per100')}</span></div>${stackBar(dp, tot)}</div>`; })()}
    ${dutyTable(ln.r)}
    ${inf ? `<div class="why"><b>${t('whyFits')}</b><br>${esc(L(inf.why))}</div>` : ''}
    ${opts.static ? '' : `<div class="acts">
      <button class="btn pri sm" data-a="useCode" data-code="${code}">${I('calc')} ${t('useInCosting')}</button>
      <button class="btn sec sm" data-a="save" data-code="${code}" aria-pressed="${sv}">${I(sv ? 'saved' : 'save')} ${sv ? t('saved') : t('save')}</button>
      <button class="btn ghost sm" data-a="sources" data-code="${code}">${I('book')} ${t('sources')}</button>
    </div>`}
  </article>`;
}

/* ---------- views ---------- */
const V = {};

/* ---------- charts and motion helpers ---------- */
const PART_COL = { goods: '#CFDCE0', CD: '#0F4A5E', RD: '#2F7E95', SD: '#7FB2C2', VAT: '#E8B24A', AIT: '#B98A2E', AT: '#F1D79A', charges: '#E2DDCE' };
const PART_KEYS = ['goods', 'CD', 'RD', 'SD', 'VAT', 'AIT', 'AT', 'charges'];
function shipmentParts(cifUsd, code, rate, charges) {
  const cifB = r2(cifUsd * rate), av = r2(cifB * 1.01), d = duty(av, line(code).r);
  const v = { goods: cifB, CD: d.CD, RD: d.RD, SD: d.SD, VAT: d.VAT, AIT: d.AIT, AT: d.AT, charges: charges || 0 };
  return { parts: PART_KEYS.map(k => ({ k, c: PART_COL[k], v: v[k] })), total: r2(cifB + d.tot + (charges || 0)), tti: d.tti };
}
const partName = k => k === 'goods' ? t('goodsValue') : k === 'charges' ? t('charges') : k;
function stackBar(parts, total) {
  return `<div class="sbar" role="img" aria-label="${esc(parts.filter(p => p.v > 0).map(p => partName(p.k) + ' ' + (p.v / total * 100).toFixed(1) + '%').join(', '))}">${parts.filter(p => p.v > 0).map(p => `<i style="width:${(p.v / total * 100).toFixed(3)}%;background:${p.c}" title="${esc(partName(p.k))}: ${tk(p.v)}"></i>`).join('')}</div>`;
}
function partList(parts, total) {
  return `<div class="plist">${parts.filter(p => p.v > 0).map(p => `<div><span class="sw" style="background:${p.c}"></span><span class="nm">${esc(partName(p.k))}</span><b class="num">${tk(p.v)}</b><span class="muted small num">${(p.v / total * 100).toFixed(1)}%</span></div>`).join('')}</div>`;
}
function areaChart(labels, series, unit) {
  const W = 640, H = 230, pl = 44, pr = 12, pt = 16, pb = 28;
  const max = Math.ceil(Math.max(...series.flatMap(s => s.vals)) / 20) * 20;
  const x = i => pl + i * (W - pl - pr) / (labels.length - 1), y = v => pt + (1 - v / max) * (H - pt - pb);
  const grid = [0, .25, .5, .75, 1].map(f => `<line x1="${pl}" x2="${W - pr}" y1="${y(max * f)}" y2="${y(max * f)}" stroke="var(--line)"/><text x="${pl - 8}" y="${y(max * f) + 4}" text-anchor="end" class="ax">${Math.round(max * f)}</text>`).join('');
  const xl = labels.map((l, i) => `<text x="${x(i)}" y="${H - 8}" text-anchor="middle" class="ax">${esc(l)}</text>`).join('');
  const paths = series.map((s, si) => {
    const pts = s.vals.map((v, i) => [x(i), y(v)]);
    const d = pts.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join(' ');
    const area = d + ` L${x(s.vals.length - 1)} ${y(0)} L${x(0)} ${y(0)} Z`;
    return `${si === 0 ? `<path d="${area}" fill="${s.c}" fill-opacity=".05"/>` : ''}<path d="${d}" fill="none" stroke="${s.c}" stroke-width="1.75" stroke-linejoin="round"/>
      ${pts.map((p, i) => `<circle cx="${p[0]}" cy="${p[1]}" r="3" fill="var(--surface)" stroke="${s.c}" stroke-width="1.5"><title>${esc(s.name)} ${esc(labels[i])}: ${s.vals[i]} ${unit}</title></circle>`).join('')}`;
  }).join('');
  return `<svg class="area" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(series.map(s => s.name).join(', '))}">${grid}${xl}${paths}</svg>
    <div class="row small" style="gap:16px;margin-top:6px">${series.map(s => `<span class="row" style="gap:6px"><span class="sw" style="background:${s.c}"></span>${esc(s.name)}</span>`).join('')}</div>`;
}
V.home = () => {
  const rate = S.settings.rate;
  const ex = shipmentParts(8400, '8539.52.00', rate, 35000);
  const cmp = ['8708.30.00', '6813.81.00'].map(code => ({ code, sp: shipmentParts(8169, code, rate, 0) }));
  const cmax = Math.max(...cmp.map(x => x.sp.total)), cmin = Math.min(...cmp.map(x => x.sp.total));
  const plans = [['p1', '1,500', ['p1a', 'p1b', 'p1c']], ['p2', '4,900', ['p2a', 'p2b', 'p2c', 'p2d']], ['p3', '9,900', ['p3a', 'p3b', 'p3c', 'p3d']]];
  const cats = [['charger', 'Electronics', 'ইলেকট্রনিক্স', '85'], ['led', 'Lighting', 'লাইটিং', '85 · 94'], ['fabric', 'Textiles', 'বস্ত্র', '52–63'], ['brake', 'Auto parts', 'গাড়ির যন্ত্রাংশ', '87'], ['', 'Machinery', 'যন্ত্রপাতি', '84'], ['', 'Food items', 'খাদ্যপণ্য', '01–24']];
  const other = (en, b) => bn() ? en : b;
  const arrow = I('arrow');
  return `
  <header class="lnav"><div class="wrap">
    <a class="logo" href="#home">${LOGO}<span class="lt"><b>DutyDeck</b><small>${t('brandSub')}</small></span></a>
    <nav aria-label="${t('mainNav')}">
      <a href="#home" data-a="scroll" data-t="roles">${t('l_features')}</a><a href="#home" data-a="scroll" data-t="how">${t('l_how')}</a><a href="#home" data-a="scroll" data-t="example">${t('e4')}</a><a href="#home" data-a="scroll" data-t="pricing">${t('l_pricing')}</a>
    </nav>
    <div class="sp"></div>
    ${langSeg()}
    <a class="tlink hide-s" href="#login">${t('logIn')}</a>
    <a class="btn pri" href="#signup">${t('joinFree')}</a>
  </div></header>

  <section class="hero"><div class="wrap">
    <div class="hcopy">
      <span class="eyechip">${I('shield')}${t('eyeHero')}</span>
      <h1><span>${t('hA')}</span> <span class="lt2">${t('hB')}</span></h1>
      <p class="alt-tag ${bn() ? 'en' : 'bnf'}">${t('tagAlt')}</p>
      <p class="lead">${t('heroS')}</p>
      <div class="row"><a class="btn pri lg" href="#home" data-a="scroll" data-t="lookup">${t('btnFind')} ${arrow}</a><a class="btn amb lg" href="#signup">${t('btnCost')} ${arrow}</a></div>
      <a class="ulink" href="#home" data-a="demo">${t('ctaDemo')} ${arrow}</a>
      <div class="trust">${[['book', 'tr1'], ['globe', 'tr2'], ['file', 'tr3']].map(([ic, k]) => `<span>${I(ic)}${t(k)}</span>`).join('')}</div>
    </div>
    <div class="hvis">
      <div class="hphoto"><img src="img/cranes.jpg" alt="${t('photoAlt')}" width="1500" height="1000"><span class="loc">${I('anchor')}${t('portChip')}</span></div>
      <div class="fcard fc1"><span class="pill g">${t('bestMatch')}</span><b>LED bulb 9W · <span class="code">8539.52.00</span></b><span class="meter hi"><i style="width:92%"></i></span><div class="row sb small"><b class="num">${tk(r2(ex.total - 35000) / 20000)} ${t('perPieceShort')}</b><span class="muted num">92%</span></div></div>
      <div class="fcard fc2"><span class="av">MT</span><div><b>Meghna Traders ${I('check')}</b><span class="small muted">${t('impDhaka')}</span></div></div>
      <div class="thumbs"><img src="img/yard.jpg" alt="" width="1300" height="867"><img src="img/warehouse.jpg" alt="" width="1300" height="867"></div>
    </div>
  </div></section>

  <section class="qwrap" id="lookup"><div class="wrap"><form class="qcard" data-form="quick" novalidate>
    <div class="qhead"><h2>${t('qlH')}</h2><div class="seg2"><button type="button" class="on">${t('nav_finder')}</button><a href="#signup">${t('nav_costing')}</a></div></div>
    <div class="qrow">
      <label class="f grow2">${t('product')}<input id="qlq" placeholder="${t('qlPh')}" autocomplete="off"></label>
      <label class="f">${t('origin')}<select id="qlo">${D.origins.map(o => `<option>${o}</option>`).join('')}</select></label>
      <label class="f">${t('qlPort')}<select><option>Chattogram</option><option>Mongla</option><option>Benapole</option><option>Dhaka ICD</option></select></label>
      <button class="btn pri lg" type="submit">${I('search')} ${t('findCodes')}</button>
    </div>
    <p class="small muted qnote">${I('lock')}${t('qlNote')}</p>
  </form></div></section>

  <section class="lsec" id="roles"><div class="wrap">
    <p class="eyebrow">${t('e1')}</p><h2 class="dh">${t('sH')}</h2>
    <div class="split">
      <article class="scard"><img src="img/ship.jpg" alt="" width="1500" height="1000"><div class="sb2"><span class="pill g">${t('forImp')}</span><h3>${t('impH')}</h3><ul class="ticks"><li>${t('imp1')}</li><li>${t('imp2')}</li></ul><a class="btn pri lg" href="#signup">${t('btnCost')} ${arrow}</a></div></article>
      <article class="scard dark"><img src="img/aerial.jpg" alt="" width="1300" height="867"><div class="sb2"><span class="pill y">${t('forCnf')}</span><h3>${t('cnfH')}</h3><ul class="ticks"><li>${t('cnf1')}</li><li>${t('cnf2')}</li></ul><a class="btn amb lg" href="#signup">${t('btnFind')} ${arrow}</a></div></article>
    </div>
  </div></section>

  <section class="lsec tight"><div class="wrap">
    <p class="eyebrow">${t('e2')}</p><h2 class="dh">${t('catH')}</h2>
    <div class="cats">${cats.map(([art, en, b, ch], i) => `<a class="cat" href="#signup"><div class="ctop t${i % 2}">${art ? `<span class="cart">${ART[art]}</span>` : `<span class="cword">${b}</span>`}<span class="chap">Ch. ${ch}</span></div><div class="cb"><b>${bn() ? b : en}</b><span class="${bn() ? '' : 'bnf'}">${other(en, b)}</span></div></a>`).join('')}</div>
  </div></section>

  <section class="lsec" id="how"><div class="wrap">
    <p class="eyebrow">${t('e3')}</p><h2 class="dh">${t('stH')}</h2>
    <div class="steps">${[1, 2, 3, 4].map(n => `<div class="stp"><span class="sn ${n === 4 ? 'y' : ''}">${n}</span><h3>${t('st' + n)}</h3><p>${t('st' + n + 'p')}</p></div>`).join('')}</div>
  </div></section>

  <section class="lsec" id="example"><div class="wrap">
    <p class="eyebrow">${t('e4')}</p><h2 class="dh">${t('moneyH')}</h2>
    <div class="exgrid">
      <div class="ecard money">
        <p class="small muted">${t('moneyS')}</p>
        <div class="mtop"><div><span class="small muted">${t('totalLanded')}</span><b class="num">${tk(ex.total)}</b></div><div><span class="small muted">${t('tti')}</span><b class="num">${ex.tti.toFixed(1)}%</b></div><div><span class="small muted">${t('perPiece')}</span><b class="num">${tk(ex.total / 20000)}</b></div></div>
        <div class="sbar xl">${ex.parts.filter(p => p.v > 0).map(p => `<i style="width:${(p.v / ex.total * 100).toFixed(3)}%;background:${p.c}" title="${esc(partName(p.k))}: ${tk(p.v)}"></i>`).join('')}</div>
        <div class="legend">${ex.parts.filter(p => p.v > 0).map(p => `<span><span class="sw" style="background:${p.c}"></span>${esc(partName(p.k))} <b class="num">${(p.v / ex.total * 100).toFixed(1)}%</b></span>`).join('')}</div>
      </div>
      <div class="ecard">
        <p class="small muted">${t('d2H')}</p>
        <div class="cmp">${cmp.map(x => `<div class="cmprow"><span class="code">${x.code}</span><span class="track"><i style="width:${(x.sp.total / cmax * 100).toFixed(1)}%" class="${x.sp.total === cmin ? 'lo' : ''}"></i></span><b class="num">${tk(x.sp.total)}</b></div>`).join('')}</div>
        <div class="diff"><span class="small muted">${t('rightCodeDiff')}</span><b class="num">${tk(cmax - cmin)}</b></div>
        <p class="small muted">${t('d2Note')}</p>
      </div>
    </div>
    <p class="small muted" style="margin-top:14px">${t('prevNote')}</p>
  </div></section>

  <section class="lsec" id="pricing"><div class="wrap">
    <p class="eyebrow">${t('e5')}</p><h2 class="dh">${t('priceH')}</h2>
    <div class="pgrid">${plans.map(([k, a, li], i) => `<div class="pc ${i === 1 ? 'hl' : ''}"><div class="row sb"><h3>${t(k)}</h3>${i === 1 ? `<span class="pill y">${t('popular')}</span>` : ''}</div><div><span class="amt num">৳${a}</span> <span class="muted">${t('perMonth')}</span></div><ul class="ticks">${li.map(x => `<li>${t(x)}</li>`).join('')}</ul><a class="btn ${i === 1 ? 'amb' : 'pri'} lg" href="#signup">${t('startTrial')} ${arrow}</a></div>`).join('')}</div>
    <p class="small muted" style="margin-top:14px">${t('priceNote')}</p>
  </div></section>

  <section class="lsec last"><div class="wrap"><div class="ctabox">
    <div class="ctxt"><h2>${t('ctaH')}</h2><p>${t('ctaSub')}</p><div class="row"><a class="btn amb lg" href="#signup">${t('joinFree')} ${arrow}</a><button class="btn ghostw lg" data-a="demo">${t('ctaDemo')}</button></div></div>
    <img src="img/truck.jpg" alt="" width="800" height="530">
  </div></div></section>

  <footer class="lf"><div class="wrap">
    <div class="cols">
      <div><a class="logo" href="#home">${LOGO}<span class="lt"><b>DutyDeck</b><small>${t('brandSub')}</small></span></a><p class="small muted" style="margin-top:12px;max-width:30ch">${t('footAbout')}</p></div>
      <div><h4>${t('product')}</h4><a href="#login">${t('nav_finder')}</a><a href="#login">${t('nav_costing')}</a><a href="#login">${t('nav_invoice')}</a></div>
      <div><h4>${t('references')}</h4><a href="${D.SRC.nbr}" target="_blank" rel="noopener">NBR</a><a href="${D.SRC.customs}" target="_blank" rel="noopener">Bangladesh Customs</a><a href="${D.SRC.wco}" target="_blank" rel="noopener">WCO</a></div>
      <div><h4>${t('company')}</h4><a href="#login">${t('logIn')}</a><a href="#signup">${t('createAcc')}</a></div>
    </div>
    <p class="small muted legal">${t('footLegal')}</p>
  </div></footer>`;
};

const authWrap = form => {
  const ex = shipmentParts(8400, '8539.52.00', S.settings.rate, 0);
  return `<div class="auth">
  <div class="side">
    <img class="sbg" src="img/ship.jpg" alt="" width="1500" height="1000">
    <a class="logo light" href="#home">${LOGO}<span class="lt"><b>DutyDeck</b><small>${t('brandSub')}</small></span></a>
    <div class="aside-in">
      <h2>${t('authH')}</h2>
      <div class="fcard wide"><div class="row sb"><span class="pill g">${t('bestMatch')}</span><span class="small muted">LED bulb 9W E27</span></div>
        <div class="mixtop"><b class="num">${tk(ex.total)}</b><span class="small muted"><span class="code">8539.52.00</span> · ${t('tti')} ${ex.tti.toFixed(1)}%</span></div>${stackBar(ex.parts, ex.total)}
        <div class="legend">${ex.parts.filter(p => p.v > 0).map(p => `<span><span class="sw" style="background:${p.c}"></span>${esc(partName(p.k))}</span>`).join('')}</div></div>
    </div>
    <p class="small cap">${t('sampleShort')}</p>
  </div>
  <div class="form">
    <div class="row sb"><a class="logo" href="#home">${LOGO}<span class="lt"><b>DutyDeck</b><small>${t('brandSub')}</small></span></a>${langSeg()}</div>
    ${form}
  </div></div>`;
};

V.login = () => authWrap(`
  <div><h1 style="font-size:32px">${t('welcomeBack')}</h1><p class="muted" style="margin-top:6px">${t('loginSub')}</p></div>
  <form data-form="login" novalidate class="grid" style="display:grid;gap:16px">
    <label class="f">${t('email')}<input id="le" type="email" autocomplete="email" value="arif@meghnatraders.com.bd"></label>
    <label class="f"><span class="row" style="justify-content:space-between">${t('password')}<a href="#forgot" style="font-weight:600">${t('forgot')}</a></span><input id="lp" type="password" autocomplete="current-password" value="demo1234"></label>
    <div><div class="small muted" style="margin-bottom:6px">${t('signInAs')}</div>
      <div class="seg" role="radiogroup"><button type="button" class="on" data-a="pickRole" data-v="owner" role="radio" aria-checked="true">${t('owner')}</button><button type="button" data-a="pickRole" data-v="staff" role="radio" aria-checked="false">${t('staff')}</button></div></div>
    <div class="ferr" id="lerr" role="alert"></div>
    <button class="btn pri" type="submit" id="lbtn">${t('logIn')}</button>
  </form>
  <p class="muted">${t('noAcc')} <a href="#signup">${t('createAcc')}</a></p>
  <p class="small muted">${t('demoNote')}</p>`);

V.signup = () => authWrap(`
  <div><h1 style="font-size:32px">${t('createAcc')}</h1><p class="muted" style="margin-top:6px">${t('signupSub')}</p></div>
  <form data-form="signup" novalidate style="display:grid;gap:14px">
    <div class="grid2"><label class="f">${t('fullName')}<input id="sn" autocomplete="name"></label><label class="f">${t('companyName')}<input id="sc" autocomplete="organization"></label></div>
    <label class="f">${t('email')}<input id="se" type="email" autocomplete="email"></label>
    <label class="f">${t('mobile')}<input id="sm" type="tel" autocomplete="tel" placeholder="01XXXXXXXXX"></label>
    <label class="f">${t('password')}<span class="hint">${t('pwHint')}</span><input id="sp" type="password" autocomplete="new-password"></label>
    <label class="chk"><input id="sa" type="checkbox"> ${t('agree')}</label>
    <div class="ferr" id="serr" role="alert"></div>
    <button class="btn pri" type="submit">${t('createAcc')}</button>
  </form>
  <p class="muted">${t('haveAcc')} <a href="#login">${t('logIn')}</a></p>`);

V.forgot = () => authWrap(`
  <div id="fwrap" style="display:grid;gap:18px">
  <div><h1 style="font-size:32px">${t('resetH')}</h1><p class="muted" style="margin-top:6px">${t('resetSub')}</p></div>
  <form data-form="forgot" novalidate style="display:grid;gap:14px">
    <label class="f">${t('email')}<input id="fe" type="email" autocomplete="email"></label>
    <div class="ferr" id="ferr" role="alert"></div>
    <button class="btn pri" type="submit">${t('sendLink')}</button>
  </form></div>
  <p><a href="#login">← ${t('backLogin')}</a></p>`);

V.dashboard = () => {
  const u = S.auth;
  const hr = new Date().getHours();
  const greet = hr < 12 ? t('gm') : hr < 17 ? t('ga') : t('ge');
  return pageHead(`${greet}, ${esc(u.name.split(' ')[0])}`, t('dashSub')) + `
  <div class="actions3">
    <a class="act" href="#finder"><span class="ic">${I('search')}</span><h3>${t('nav_finder')}</h3><p>${t('dashA1')}</p></a>
    <a class="act" href="#costing" data-a="newCosting"><span class="ic">${I('calc')}</span><h3>${t('newCosting')}</h3><p>${t('dashA2')}</p></a>
    <a class="act" href="#invoice" data-a="genInv" data-v="PI"><span class="ic">${I('file')}</span><h3>${t('createPI')}</h3><p>${t('dashA3')}</p></a>
  </div>
  ${dashCharts()}
  <div class="dash">
    <div style="display:grid;gap:20px;align-content:start">
      <section class="card"><div class="card-h"><h3>${t('recentSearches')}</h3><a href="#finder" class="small">${t('newSearch')}</a></div>
        <div class="list">${D.recentSearches.map(s => `<button class="li" data-a="rerun" data-code="${s.code}">${thumb(D.savedProducts.find(p => p.code === s.code)?.img)}<div class="grow"><div class="t">${esc(L(s.q))}</div><div class="small muted">${esc(L(s.when))}</div></div><span class="code">${s.code}</span><span class="badge ${s.conf >= 75 ? 'ok' : ''}">${s.conf}%</span></button>`).join('')}</div></section>
      <section class="card"><div class="card-h"><h3>${t('recentCostings')}</h3><a href="#costing" class="small">${t('openSheet')}</a></div>
        <div class="list">${D.recentCostings.map(c => `<a class="li" href="#costing"><span class="thumb">${I('calc')}</span><div class="grow"><div class="t">${esc(L(c.name))}</div><div class="small muted">${c.items} ${t('items')} · ${esc(L(c.when))}</div></div><b class="num">${tk(c.total)}</b></a>`).join('')}</div></section>
    </div>
    <div style="display:grid;gap:20px;align-content:start">
      <section class="card"><div class="card-h"><h3>${t('savedProducts')}</h3><span class="badge">${S.saved.length}</span></div>
        <div class="list">${S.saved.length ? S.saved.map(code => { const p = D.savedProducts.find(x => x.code === code); const ln = line(code); return `<button class="li" data-a="sources" data-code="${code}">${thumb(p ? p.img : 'box')}<div class="grow"><div class="t">${esc(p ? L(p.name) : L(ln.d))}</div><div class="small muted code">${code}</div></div><span class="small muted">${t('tti')} ${pct(tti(ln.r).toFixed(1) * 1)}</span></button>`; }).join('') : `<div class="empty" style="padding:28px"><p class="small">${t('noSaved')}</p></div>`}</div></section>
      <section class="card"><div class="card-h"><h3>${t('tariffUpdates')}</h3><span class="badge or">${t('budget')}</span></div>
        <div class="list">${D.tariffUpdates.map(u2 => `<a class="li" href="#database" data-a="dbChanged"><div class="grow"><div class="t" style="white-space:normal">${esc(L(u2.t))}</div><div class="small muted code">${u2.code}</div></div>${I('arrow').replace('<svg', '<svg width="18" height="18"')}</a>`).join('')}</div></section>
    </div>
  </div>`;
};

function dashCharts() {
  const tt = totals();
  const comp = { goods: 0, CD: 0, RD: 0, SD: 0, VAT: 0, AIT: 0, AT: 0, charges: 0 };
  S.rows.forEach(r => { const c = calcRow(r); if (!c) return; comp.goods += c.cifB; ['CD', 'RD', 'SD', 'VAT', 'AIT', 'AT'].forEach(k => { comp[k] += c[k]; }); comp.charges += c.charges; });
  const parts = PART_KEYS.map(k => ({ k, c: PART_COL[k], v: r2(comp[k]) }));
  const avgTti = tt.cifB ? tt.tot / (tt.cifB * 1.01) * 100 : 0;
  const months = bn() ? ['জুল', 'আগ', 'সেপ', 'অক্টো', 'নভে', 'ডিসে'] : ['Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `<div class="kpis">
    <div class="card kpi"><span class="small muted">${t('kLanded')}</span><b class="num" data-count="${tt.landed}" data-fmt="tk">${tk(tt.landed)}</b><span class="small muted">${t('kLandedSub')}</span></div>
    <div class="card kpi"><span class="small muted">${t('dutiesTaxes')}</span><b class="num" data-count="${tt.tot}" data-fmt="tk">${tk(tt.tot)}</b><span class="small muted">${t('kDutySub')}</span></div>
    <div class="card kpi"><span class="small muted">${t('kTti')}</span><b class="num" data-count="${avgTti.toFixed(2)}" data-fmt="pct">${avgTti.toFixed(1)}%</b><span class="small muted">${t('kTtiSub')}</span></div>
    <div class="card kpi"><span class="small muted">${t('kRows')}</span><b class="num" data-count="${S.rows.length}" data-fmt="int">${S.rows.length}</b><span class="small muted">${t('kRowsSub')}</span></div>
  </div>
  <div class="charts2">
    <section class="card pad"><div class="row" style="justify-content:space-between;margin-bottom:10px"><h3>${t('trendH')}</h3><span class="badge">${t('sampleData')}</span></div>
      ${areaChart(months, [{ name: t('landedCost'), c: '#0F4A5E', vals: [64, 79, 71, 92, 104, 118] }, { name: t('dutiesTaxes'), c: '#E8B24A', vals: [18, 23, 20, 27, 31, 36] }], t('lakh'))}
      <p class="small muted" style="margin-top:4px">${t('lakhNote')}</p></section>
    <section class="card pad"><h3 style="margin-bottom:14px">${t('whereH')}</h3>
      ${tt.landed ? `<div class="mix"><div class="mixtop"><b class="num">${(tt.tot / tt.landed * 100).toFixed(1)}%</b><span class="small muted">${t('taxShare')}</span></div>${stackBar(parts, tt.landed)}${partList(parts, tt.landed)}</div>` : `<p class="muted">${t('noRowsP')}</p>`}</section>
  </div>`;
}

V.finder = () => {
  const f = S.finder;
  return pageHead(t('nav_finder'), t('finderSub')) + `
  <div class="finder">
    <section class="card pad" style="display:grid;gap:16px;align-content:start">
      <div id="drop" class="drop" data-a="pick" tabindex="0" role="button" aria-label="${t('uploadImg')}">
        ${f.img ? `<div class="prev"><img src="${esc(f.img)}" alt="${t('uploaded')}"></div><div class="small muted">${esc(f.imgName)}</div><button type="button" class="btn ghost sm" data-a="clearImg">${I('x')} ${t('removeImg')}</button>` : `${I('image')}<b>${t('dropHere')}</b><span class="small muted">${t('dropHint')}</span>`}
      </div>
      <input type="file" id="fimg" accept="image/png,image/jpeg,image/webp" hidden>
      <label class="f">${t('describe')}<span class="hint">${t('describeHint')}</span><textarea id="fdesc" data-in="fdesc" placeholder="${t('describePh')}">${esc(f.desc)}</textarea></label>
      <div class="grid3">
        <label class="f">${t('material')}<input id="fmat" data-in="fmat" value="${esc(f.mat)}" placeholder="${t('optional')}"></label>
        <label class="f">${t('use')}<input id="fuse" data-in="fuse" value="${esc(f.use)}" placeholder="${t('optional')}"></label>
        <label class="f">${t('origin')}<select id="forg" data-ch="forg">${D.origins.map(o => `<option ${o === f.origin ? 'selected' : ''}>${o}</option>`).join('')}</select></label>
      </div>
      <div class="ferr" id="ferr2" role="alert">${esc(f.err)}</div>
      <div class="row"><button class="btn pri" data-a="find" ${f.status === 'loading' ? 'disabled' : ''}>${I('search')} ${t('findCodes')}</button><button class="btn ghost" data-a="clearFinder">${t('clear')}</button></div>
      <div><div class="small muted" style="margin-bottom:8px">${t('trySample')}</div><div class="chips">${D.samples.map(s => `<button class="chip" data-a="sample" data-v="${s.key}">${esc(L(s.label))}</button>`).join('')}</div></div>
    </section>
    <section class="card pad" style="display:grid;gap:14px;align-content:start">
      <h3>${t('tipsH')}</h3>
      ${[1, 2, 3, 4].map(n => `<div class="gstep"><span class="k">${n}</span><div><b>${t('tip' + n)}</b><div class="small muted">${t('tip' + n + 'p')}</div></div></div>`).join('')}
      <div class="disc">${I('alert')}<span>${t('disclaimer')}</span></div>
    </section>
  </div>
  <div id="fres" style="margin-top:24px">${finderResults()}</div>`;
};
function finderResults() {
  const f = S.finder;
  if (f.status === 'idle') return '';
  if (f.status === 'loading') return `<section class="card loadbox" aria-live="polite">
    <div style="display:grid;gap:10px;justify-items:start">
      <div class="lstep ${f.step > 1 ? 'done' : 'on'}"><span class="dot">${f.step > 1 ? I('check').replace('<svg', '<svg width="12" height="12"') : ''}</span>${t('load1')}</div>
      <div class="lstep ${f.step > 2 ? 'done' : f.step === 2 ? 'on' : ''}"><span class="dot"></span>${t('load2')}</div>
      <div class="lstep ${f.step === 3 ? 'on' : ''}"><span class="dot"></span>${t('load3')}</div>
    </div>
    <div class="skgrid">${'<div class="sk skcard"></div>'.repeat(3)}</div></section>`;
  if (f.status === 'empty') return `<section class="card empty">${I('search')}<h3>${t('noMatchH')}</h3><p>${t(f.imgOnly ? 'imgOnlyP' : 'noMatchP')}</p><div class="chips" style="justify-content:center">${D.samples.map(s => `<button class="chip" data-a="sample" data-v="${s.key}">${esc(L(s.label))}</button>`).join('')}</div></section>`;
  if (f.status === 'error') return `<section class="card empty">${I('alert')}<h3>${t('errH')}</h3><p>${esc(f.err)}</p><button class="btn sec" data-a="find">${t('retry')}</button></section>`;
  const set = D.finderSets[f.set];
  return `<div class="ph" style="margin-bottom:16px"><div><h2>${t('resultsFor')} “${esc(L(set.product))}”</h2><p>${set.c.length} ${t('possibleCodes')} · ${t('origin')}: ${esc(f.origin)}</p></div>
    <div class="row"><button class="btn sec" data-a="compareSet">${I('scale')} ${t('compareThese')}</button></div></div>
    <div class="disc" style="margin-bottom:16px">${I('alert')}<span>${t('disclaimer')}</span></div>
    <div class="results">${set.c.map(([code, conf], i) => resultCard(code, conf, i)).join('')}</div>`;
}

V.compare = () => {
  const c = S.compare;
  const rate = S.settings.rate;
  const rows = c.codes.map(code => {
    const ln = line(code);
    const av = r2(c.value * rate * 1.01);
    const d = duty(av, ln.r);
    const landed = r2(c.value * rate + d.tot);
    return { code, ln, av, d, landed, pp: c.qty > 0 ? landed / c.qty : 0 };
  });
  const valid = c.value > 0 && c.qty > 0;
  const max = Math.max(...rows.map(r => r.landed));
  const best = Math.min(...rows.map(r => r.landed));
  return pageHead(t('nav_compare'), t('compareSub'), `<button class="btn sec" data-a="go" data-v="finder">${I('search')} ${t('newSearch')}</button>`) + `
  <section class="card pad" style="margin-bottom:20px">
    <div class="grid3" style="align-items:end">
      <label class="f">${t('shipValue')}<input id="cv" type="number" min="0" step="0.01" data-in="cv" value="${c.value}" class="${c.value > 0 ? '' : 'err'}"></label>
      <label class="f">${t('qty')}<input id="cq" type="number" min="0" step="1" data-in="cq" value="${c.qty}" class="${c.qty > 0 ? '' : 'err'}"></label>
      <div class="small muted">${t('rateUsed')}: <b class="num">${bdt(rate)}</b> BDT/USD · ${t('landing1')}</div>
    </div>
  </section>
  ${!valid ? `<section class="card empty">${I('alert')}<h3>${t('fixInputs')}</h3><p>${t('fixInputsP')}</p></section>` : `
  <div class="grid2" style="grid-template-columns:repeat(auto-fit,minmax(min(100%,420px),1fr));margin-bottom:20px">
    <section class="card pad"><h3 style="margin-bottom:6px">${t('landedByCode')}</h3><p class="small muted" style="margin-bottom:18px">${t('sameShipment')}</p>
      <div class="bars">${rows.map(r => `<div class="bar ${r.landed === best ? 'best' : ''}"><span class="code small">${r.code}</span><div class="tr"><i style="width:${(r.landed / max * 100).toFixed(1)}%"></i></div><span class="v num small" style="text-align:right"><b>${tk(r.landed)}</b></span></div>`).join('')}</div>
      <div style="display:grid;gap:10px;margin-top:20px"><div class="small muted">${t('mixByCode')}</div>${rows.map(r => { const sp = shipmentParts(c.value, r.code, rate, 0); return `<div class="bar" style="grid-template-columns:110px minmax(0,1fr)"><span class="code small">${r.code}</span>${stackBar(sp.parts, sp.total)}</div>`; }).join('')}
        <div class="legend">${PART_KEYS.filter(k => k !== 'charges').map(k => `<span><span class="sw" style="background:${PART_COL[k]}"></span>${esc(partName(k))}</span>`).join('')}</div></div>
      <p class="small muted" style="margin-top:14px">${I('info').replace('<svg', '<svg width="14" height="14" style="vertical-align:-2px"')} ${t('aitNote')}</p></section>
    <section class="card pad"><h3 style="margin-bottom:12px">${t('whatDiff')}</h3>
      ${rows.map(r => `<div class="row" style="justify-content:space-between;padding:10px 0;border-top:1px solid var(--line)"><div><b class="code">${r.code}</b><div class="small muted">${esc(L(r.ln.d))}</div></div><div style="text-align:right"><b class="num">${tk(r.pp)}</b><div class="small muted">${t('perPiece')}</div>${r.landed === best ? `<span class="badge ok">${t('lowest')}</span>` : `<span class="small" style="color:var(--bad)">+${tk(r.landed - best)}</span>`}</div></div>`).join('')}
    </section>
  </div>
  <div class="tw" style="margin-bottom:28px"><table class="stack">
    <thead><tr><th>${t('hsCode')}</th><th class="n">${t('av')}</th><th class="n">CD</th><th class="n">SD</th><th class="n">RD</th><th class="n">VAT</th><th class="n">AIT</th><th class="n">AT</th><th class="n">${t('totalTax')}</th><th class="n">${t('landedCost')}</th></tr></thead>
    <tbody>${rows.map(r => `<tr><td><b class="code">${r.code}</b></td><td class="n">${bdt(r.av)}</td><td class="n">${bdt(r.d.CD)}</td><td class="n">${bdt(r.d.SD)}</td><td class="n">${bdt(r.d.RD)}</td><td class="n">${bdt(r.d.VAT)}</td><td class="n">${bdt(r.d.AIT)}</td><td class="n">${bdt(r.d.AT)}</td><td class="n"><b>${bdt(r.d.tot)}</b></td><td class="n"><b>${bdt(r.landed)}</b></td></tr>`).join('')}</tbody>
  </table></div>`}
  <div class="ph"><div><h2>${t('guideH')}</h2><p>${t('guideSub')}</p></div></div>
  <div class="guide">${rows.map(r => { const inf = D.info[r.code]; if (!inf) return ''; return `<section class="card pad" style="display:grid;gap:16px">
    <div class="row" style="justify-content:space-between"><div><h3 class="code">${r.code}</h3><div class="small muted">${esc(L(r.ln.d))}</div></div><button class="btn ghost sm" data-a="sources" data-code="${r.code}">${I('book')} ${t('sources')}</button></div>
    <div class="grid2" style="grid-template-columns:repeat(auto-fit,minmax(min(100%,300px),1fr));gap:24px">
      <div style="display:grid;gap:12px;align-content:start"><h4>${t('toFallUnder')}</h4>${inf.steps.map((s, i) => `<div class="gstep"><span class="k">${i + 1}</span><div>${esc(L(s))}</div></div>`).join('')}</div>
      <div style="display:grid;gap:14px;align-content:start"><div><h4 style="margin-bottom:6px">${t('docsNeeded')}</h4><ul class="docs">${inf.docs.map(d => `<li>${esc(L(d))}</li>`).join('')}</ul></div>
        <div class="disc">${I('alert')}<span><b>${t('commonMistake')}:</b> ${esc(L(inf.mistake))}</span></div></div>
    </div></section>`; }).join('')}</div>
  <div class="disc" style="margin-top:20px">${I('shield')}<span>${t('legalFrame')}</span></div>`;
};

V.costing = () => {
  const tt = totals();
  return pageHead(t('nav_costing'), t('costSub'), `
    <button class="btn sec" data-a="addRow">${I('plus')} ${t('addRow')}</button>
    <button class="btn sec" data-a="genInv" data-v="CI" ${S.rows.length ? '' : 'disabled'}>${I('file')} ${t('genInvoice')}</button>
    <button class="btn pri" data-a="genInv" data-v="PI" ${S.rows.length ? '' : 'disabled'}>${I('file')} ${t('genPI')}</button>`) + `
  ${S.rows.length ? `
  <div class="totals" id="tots">${totCards(tt)}</div>
  <div class="row small muted" style="margin-bottom:12px;gap:16px">
    <span>${t('applyRate')}</span>
    <input id="allrate" type="number" step="0.01" min="0" value="${S.settings.rate}" style="width:120px;min-height:38px">
    <button class="btn sec sm" data-a="applyRate">${t('apply')}</button>
    <span>${t('landing1')}</span>
  </div>
  <div class="cost">
    <div class="sheet" id="sheet"><table>
      <thead><tr><th class="stick">${t('product')}</th><th>${t('hsCode')}</th><th>${t('qty')}</th><th>${t('unit')}</th><th>${t('unitPrice')}</th><th>${t('term')}</th><th>${t('freight')}</th><th>${t('insurance')}</th><th>${t('exRate')}</th>
      <th class="n">${t('av')}</th><th class="n">CD</th><th class="n">SD</th><th class="n">RD</th><th class="n">VAT</th><th class="n">AIT</th><th class="n">AT</th><th class="n">${t('totalTax')}</th>
      <th>${t('lcCharge')}</th><th>${t('cnfCharge')}</th><th>${t('transport')}</th><th>${t('otherCost')}</th><th class="n">${t('landedCost')}</th><th class="n">${t('perPiece')}</th><th>${t('actions')}</th></tr></thead>
      <tbody>${S.rows.map((r, i) => costRow(r, i)).join('')}</tbody>
    </table></div>
    <aside class="side-p" id="sidep"></aside>
  </div>` : `<section class="card empty">${I('calc')}<h3>${t('noRowsH')}</h3><p>${t('noRowsP')}</p><div class="row" style="justify-content:center"><button class="btn pri" data-a="addRow">${I('plus')} ${t('addRow')}</button><a class="btn sec" href="#finder">${t('nav_finder')}</a></div></section>`}`;
};
const totCards = tt => `
  <div class="card tot"><div class="small muted">${t('goodsValue')}</div><div class="v" data-t="cifB">${tk(tt.cifB)}</div></div>
  <div class="card tot"><div class="small muted">${t('dutiesTaxes')}</div><div class="v" data-t="tot">${tk(tt.tot)}</div></div>
  <div class="card tot"><div class="small muted">${t('charges')}</div><div class="v" data-t="charges">${tk(tt.charges)}</div></div>
  <div class="card tot hl"><div class="small muted">${t('totalLanded')}</div><div class="v" data-t="landed">${tk(tt.landed)}</div>${tt.bad ? `<div class="small" style="color:#ffb4a8">${tt.bad} ${t('rowsNeedFix')}</div>` : ''}</div>`;
function costRow(r, i) {
  const err = rowErrors(r);
  const e = k => err.includes(k) ? 'err' : '';
  const num = (k, cls, step = '0.01', dis = false) => `<input type="number" class="${cls} ${e(k)}" data-r="${r.id}" data-k="${k}" value="${r[k]}" step="${step}" min="0" ${dis ? 'disabled' : ''} aria-label="${t(k === 'ins' ? 'insurance' : k === 'rate' ? 'exRate' : k === 'lc' ? 'lcCharge' : k === 'cnf' ? 'cnfCharge' : k === 'other' ? 'otherCost' : k === 'price' ? 'unitPrice' : k)}">`;
  const codes = Array.from(new Set(r.cands.concat([r.code])));
  const others = D.lines.filter(l => !codes.includes(l.code));
  const c = calcRow(r);
  const cell = (k, cls = '') => `<td class="c ${cls}" data-c="${k}">${c ? bdt(c[k]) : '—'}</td>`;
  return `<tr data-row="${r.id}" class="${S.sel === r.id ? 'sel' : ''}">
    <td class="stick"><div class="row" style="flex-wrap:nowrap;gap:8px"><button class="thumbbtn" data-a="rowImg" data-r="${r.id}" aria-label="${t('rowImage')}">${thumb(r.img)}</button>
      <div><input class="w3 ${e('name')}" data-r="${r.id}" data-k="name" value="${esc(r.name)}" aria-label="${t('product')}"><div class="rowerr" data-err="${r.id}">${err.length ? t('fixRow') : ''}</div></div></div></td>
    <td><select class="w3" data-r="${r.id}" data-k="code" aria-label="${t('hsCode')}"><optgroup label="${t('candidates')}">${codes.map(cd => `<option ${cd === r.code ? 'selected' : ''}>${cd}</option>`).join('')}</optgroup><optgroup label="${t('allCodes')}">${others.map(l => `<option>${l.code}</option>`).join('')}</optgroup></select></td>
    <td>${num('qty', 'w2', '1')}</td>
    <td><select class="w2" data-r="${r.id}" data-k="unit" aria-label="${t('unit')}">${['pcs', 'm', 'kg', 'set', 'pair', 'carton'].map(u => `<option ${u === r.unit ? 'selected' : ''}>${u}</option>`).join('')}</select></td>
    <td>${num('price', 'w2')}</td>
    <td><select class="w2" data-r="${r.id}" data-k="term" aria-label="${t('term')}">${['FOB', 'CFR', 'CIF'].map(u => `<option ${u === r.term ? 'selected' : ''}>${u}</option>`).join('')}</select></td>
    <td>${num('freight', 'w2', '0.01', r.term !== 'FOB')}</td>
    <td>${num('ins', 'w2', '0.01', r.term === 'CIF')}</td>
    <td>${num('rate', 'w2')}</td>
    ${cell('av')}${cell('CD')}${cell('SD')}${cell('RD')}${cell('VAT')}${cell('AIT')}${cell('AT')}${cell('tot', 'k')}
    <td>${num('lc', 'w2')}</td><td>${num('cnf', 'w2')}</td><td>${num('transport', 'w2')}</td><td>${num('other', 'w2')}</td>
    ${cell('landed', 'k')}${cell('pp', 'k')}
    <td><div class="rowacts">
      <button class="btn ghost" data-a="rowUp" data-r="${r.id}" aria-label="${t('moveUp')}" ${i === 0 ? 'disabled' : ''}>${I('up')}</button>
      <button class="btn ghost" data-a="rowDown" data-r="${r.id}" aria-label="${t('moveDown')}" ${i === S.rows.length - 1 ? 'disabled' : ''}>${I('down')}</button>
      <button class="btn ghost" data-a="rowDup" data-r="${r.id}" aria-label="${t('duplicate')}">${I('copy')}</button>
      <button class="btn ghost danger" data-a="rowDel" data-r="${r.id}" aria-label="${t('delete')}">${I('trash')}</button></div></td>
  </tr>`;
}
function updateRowDom(id, flash = true) {
  const r = S.rows.find(x => x.id === id); const tr = $(`tr[data-row="${id}"]`);
  if (!r || !tr) return;
  const err = rowErrors(r);
  $$('input[data-k]', tr).forEach(inp => inp.classList.toggle('err', err.includes(inp.dataset.k)));
  const fr = $('input[data-k="freight"]', tr), ins = $('input[data-k="ins"]', tr);
  if (fr) fr.disabled = r.term !== 'FOB';
  if (ins) ins.disabled = r.term === 'CIF';
  $(`[data-err="${id}"]`).textContent = err.length ? t('fixRow') : '';
  const c = calcRow(r);
  $$('td[data-c]', tr).forEach(td => {
    const v = c ? bdt(c[td.dataset.c]) : '—';
    if (td.textContent !== v) { td.textContent = v; if (flash) { td.classList.remove('flash'); void td.offsetWidth; td.classList.add('flash'); } }
  });
  const tt = totals();
  const tots = $('#tots');
  if (tots) tots.innerHTML = totCards(tt);
  updateSide();
}
function updateSide() {
  const box = $('#sidep'); if (!box) return;
  const r = S.rows.find(x => x.id === S.sel) || S.rows[0];
  if (!r) { box.innerHTML = ''; return; }
  const codes = Array.from(new Set(r.cands.concat([r.code])));
  const opts = codes.map(code => ({ code, c: calcRow(r, code) }));
  const cur = opts.find(o => o.code === r.code);
  const ok = opts.every(o => o.c);
  box.innerHTML = `<section class="card pad" style="display:grid;gap:14px">
    <div><div class="small muted">${t('selectedRow')}</div><h3 style="margin-top:2px">${esc(r.name || '—')}</h3></div>
    ${cur && cur.c ? (() => { const c = cur.c; const parts = PART_KEYS.map(k => ({ k, c: PART_COL[k], v: k === 'goods' ? c.cifB : k === 'charges' ? c.charges : c[k] })); return `<div class="mix"><div class="mixtop"><b class="num">${tk(c.pp)}</b><span class="small muted">${t('perPiece')}</span></div>${stackBar(parts, c.landed)}${partList(parts, c.landed)}</div>`; })() : ''}
    ${ok ? `<div class="vs">${opts.map(o => { const diff = o.c.landed - cur.c.landed; return `<div class="opt ${o.code === r.code ? 'cur' : ''}">
      <div class="row"><b class="code">${o.code}</b>${o.code === r.code ? `<span class="badge or">${t('current')}</span>` : `<span class="small" style="font-weight:700;color:${diff < 0 ? 'var(--ok)' : 'var(--bad)'}">${diff < 0 ? t('saves') + ' ' + tk(-diff) : '+' + tk(diff)}</span>`}</div>
      <div class="small muted">${esc(L(line(o.code).d))}</div>
      <div class="row small"><span>${t('landedCost')}</span><b class="num">${tk(o.c.landed)}</b></div>
      <div class="row small"><span>${t('perPiece')}</span><b class="num">${tk(o.c.pp)}</b></div>
      ${o.code !== r.code ? `<button class="btn sec sm" data-a="switchCode" data-r="${r.id}" data-code="${o.code}">${t('useThisCode')}</button>` : ''}</div>`; }).join('')}</div>
    <p class="small muted">${t('switchNote')}</p>` : `<div class="disc">${I('alert')}<span>${t('fixRowSide')}</span></div>`}
  </section>
  <section class="card pad small" style="display:grid;gap:8px"><b>${t('howCalc')}</b><span class="muted">${t('calcRule')}</span></section>`;
}

V.invoice = () => {
  if (!S.inv) {
    if (!S.rows.length) return pageHead(t('nav_invoice'), t('invSub')) + `<section class="card empty">${I('file')}<h3>${t('noInvH')}</h3><p>${t('noInvP')}</p><a class="btn pri" href="#costing">${t('nav_costing')}</a></section>`;
    S.inv = buildInv('PI');
  }
  const v = S.inv;
  const fld = (id, label, val, type = 'text') => `<label class="f">${label}<input id="${id}" data-inv="${id}" type="${type}" value="${esc(val)}"></label>`;
  return pageHead(t('nav_invoice'), t('invSub'), `
    <button class="btn sec" data-a="refreshInv">${I('undo')} ${t('refill')}</button>
    <button class="btn sec" data-a="copyInv">${I('copy')} ${t('copyText')}</button>
    <button class="btn pri" data-a="pdf" id="pdfbtn">${I('download')} ${t('downloadPdf')}</button>`) + `
  <div class="inv">
    <div class="ed">
      <details class="blk" open><summary>${t('document')}</summary><div class="b">
        <div class="seg" role="group"><button class="${v.type === 'PI' ? 'on' : ''}" data-a="invType" data-v="PI">${t('proforma')}</button><button class="${v.type === 'CI' ? 'on' : ''}" data-a="invType" data-v="CI">${t('commercial')}</button></div>
        <div class="grid2">${fld('no', t('invNo'), v.no)}${fld('date', t('date'), v.date, 'date')}</div>
        ${fld('valid', v.type === 'PI' ? t('validUntil') : t('dueDate'), v.valid, 'date')}
        <div><div class="small muted" style="margin-bottom:8px">${t('template')}</div><div class="tpls">${['classic', 'modern', 'minimal'].map(k => `<button class="tpl ${v.tpl === k ? 'on' : ''}" data-a="tpl" data-v="${k}"><span class="mini">${miniTpl(k)}</span>${t('tpl_' + k)}</button>`).join('')}</div></div>
      </div></details>
      <details class="blk" open><summary>${t('seller')}</summary><div class="b">
        <div class="row"><span class="thumb" style="width:56px;height:56px">${v.logo ? `<img src="${esc(v.logo)}" alt="">` : LOGO}</span><button class="btn sec sm" data-a="logo">${I('upload')} ${t('uploadLogo')}</button>${v.logo ? `<button class="btn ghost sm" data-a="rmLogo">${t('remove')}</button>` : ''}</div>
        <input type="file" id="logoIn" accept="image/png,image/jpeg,image/webp,image/svg+xml" hidden>
        ${fld('sName', t('companyName'), v.sName)}${fld('sAddr', t('address'), v.sAddr)}
        <div class="grid2">${fld('sBin', 'BIN', v.sBin)}${fld('sPhone', t('phone'), v.sPhone)}</div>
      </div></details>
      <details class="blk"><summary>${t('buyer')}</summary><div class="b">${fld('bName', t('companyName'), v.bName)}${fld('bAddr', t('address'), v.bAddr)}${fld('bBin', 'BIN', v.bBin)}</div></details>
      <details class="blk" open><summary>${t('pricing')}</summary><div class="b">
        <label class="f">${t('priceBasis')}<select id="basis" data-inv="basis"><option value="landed" ${v.basis === 'landed' ? 'selected' : ''}>${t('basisLanded')}</option><option value="usd" ${v.basis === 'usd' ? 'selected' : ''}>${t('basisUsd')}</option></select></label>
        ${v.basis === 'landed' ? fld('margin', t('margin'), v.margin, 'number') : ''}
        <p class="small muted">${t('itemsFrom')} (${S.rows.length})</p>
      </div></details>
      <details class="blk"><summary>${t('terms')}</summary><div class="b">
        <div class="grid2">${fld('incoterm', 'Incoterm', v.incoterm)}${fld('payment', t('payment'), v.payment)}</div>
        <div class="grid2">${fld('pol', t('pol'), v.pol)}${fld('pod', t('pod'), v.pod)}</div>
        ${fld('shipment', t('shipment'), v.shipment)}
        <label class="f">${t('notes')}<textarea id="notes" data-inv="notes">${esc(v.notes)}</textarea></label>
      </div></details>
      <details class="blk"><summary>${t('bank')}</summary><div class="b">${fld('bank', t('bankName'), v.bank)}<div class="grid2">${fld('acc', t('accNo'), v.acc)}${fld('swift', 'SWIFT', v.swift)}</div></div></details>
      <details class="blk"><summary>${t('signature')}</summary><div class="b">${fld('signer', t('signedBy'), v.signer)}${fld('signTitle', t('designation'), v.signTitle)}
        <div class="row"><button class="btn sec sm" data-a="sigImg">${I('upload')} ${t('uploadSig')}</button>${v.sig ? `<button class="btn ghost sm" data-a="rmSig">${t('remove')}</button>` : ''}</div><input type="file" id="sigIn" accept="image/png,image/jpeg,image/webp" hidden>
        <p class="small muted">${t('sigHint')}</p></div></details>
      <p class="small muted">${t('invEnglish')}</p>
    </div>
    <div class="pv" id="pv"><div class="a4wrap" id="a4wrap">${a4()}</div></div>
  </div>`;
};
function miniTpl(k) {
  if (k === 'modern') return '<i style="position:absolute;inset:0 0 auto 0;height:18px;background:#0A1628"></i><i style="position:absolute;left:8px;right:8px;top:28px;height:4px;background:#ddd"></i><i style="position:absolute;left:8px;right:8px;top:38px;height:8px;background:#0A1628;opacity:.8"></i>';
  if (k === 'minimal') return '<i style="position:absolute;left:8px;top:8px;width:30px;height:5px;background:#999"></i><i style="position:absolute;left:8px;right:8px;top:30px;height:1px;background:#111"></i><i style="position:absolute;left:8px;right:8px;top:40px;height:3px;background:#ddd"></i>';
  return '<i style="position:absolute;left:8px;top:8px;width:20px;height:8px;background:#00A3C4"></i><i style="position:absolute;left:8px;right:8px;top:22px;height:2px;background:#0A1628"></i><i style="position:absolute;left:8px;right:8px;top:32px;height:6px;background:#eee"></i><i style="position:absolute;left:8px;right:8px;top:42px;height:3px;background:#ddd"></i>';
}
function buildInv(type) {
  const s = S.settings;
  return {
    type, tpl: 'classic', no: (type === 'PI' ? 'PI' : 'INV') + '-2026-' + String(140 + Math.floor(Math.random() * 50)).padStart(4, '0'),
    date: todayStr(), valid: todayStr(type === 'PI' ? 15 : 30),
    sName: s.company, sAddr: s.address, sBin: s.bin, sPhone: s.phone, logo: s.logo || '',
    bName: 'Rupsha Electric House', bAddr: '142 Nawabpur Road, Dhaka 1100', bBin: '000987654-0202',
    basis: 'landed', margin: 12, incoterm: 'Delivered, Dhaka', payment: '50% advance, balance on delivery', pol: 'Chattogram Port', pod: 'Dhaka warehouse', shipment: 'Within 10 days of order confirmation',
    notes: 'Prices include customs duty and VAT paid at import. Quote valid for the period stated above.',
    bank: 'Eastern Bank PLC, Agrabad Branch', acc: '1041-060-123456', swift: 'EBLDBDDH', signer: S.auth ? S.auth.name : 'Arif Hossain', signTitle: 'Managing Director', sig: ''
  };
}
function invItems() {
  const v = S.inv;
  return S.rows.map(r => {
    const c = calcRow(r);
    const unitPrice = v.basis === 'usd' ? r.price : (c ? r2(c.pp * (1 + (Number(v.margin) || 0) / 100)) : 0);
    return { name: r.name, code: r.code, qty: r.qty, unit: r.unit, price: unitPrice, amt: r2(unitPrice * r.qty) };
  });
}
function a4() {
  const v = S.inv; const items = invItems();
  const cur = v.basis === 'usd' ? 'USD' : 'BDT';
  const m = n => cur === 'USD' ? usd(n) : 'Tk ' + bdt(n);
  const sub = r2(items.reduce((a, b) => a + b.amt, 0));
  const ttl = v.type === 'PI' ? 'PROFORMA INVOICE' : 'COMMERCIAL INVOICE';
  const logo = v.logo ? `<img class="lg" src="${esc(v.logo)}" alt="">` : `<div style="display:flex;align-items:center;gap:8px;font-weight:800;font-size:16px">${LOGO.replace('<svg', '<svg width="30" height="30"')}<span>${esc(v.sName)}</span></div>`;
  const party = `<div class="pp">
    <div><div class="lbl">FROM</div><b>${esc(v.sName)}</b><div>${esc(v.sAddr)}</div><div>BIN: ${esc(v.sBin)} · ${esc(v.sPhone)}</div></div>
    <div><div class="lbl">${v.type === 'PI' ? 'TO' : 'BILL TO'}</div><b>${esc(v.bName)}</b><div>${esc(v.bAddr)}</div><div>BIN: ${esc(v.bBin)}</div></div></div>`;
  const meta = `<div style="text-align:right"><div class="ttl ${v.tpl === 'modern' ? '' : ''}">${ttl}</div><div style="margin-top:6px">No. <b>${esc(v.no)}</b></div><div>Date: ${esc(niceDate(v.date))}</div><div>${v.type === 'PI' ? 'Valid until' : 'Due date'}: ${esc(niceDate(v.valid))}</div></div>`;
  const table = `<table><thead><tr><th>#</th><th>Description of goods</th><th>HS code</th><th class="n">Qty</th><th class="n">Unit price (${cur})</th><th class="n">Amount (${cur})</th></tr></thead>
    <tbody>${items.map((it, i) => `<tr><td>${i + 1}</td><td>${esc(it.name)}</td><td style="white-space:nowrap">${esc(it.code)}</td><td class="n">${nf0.format(it.qty)} ${esc(it.unit)}</td><td class="n">${cur === 'USD' ? nfU.format(it.price) : bdt(it.price)}</td><td class="n">${cur === 'USD' ? nfU.format(it.amt) : bdt(it.amt)}</td></tr>`).join('')}</tbody></table>`;
  const tots = `<div class="tots"><div><span>Subtotal</span><span>${m(sub)}</span></div><div class="g"><span>Total</span><span>${m(sub)}</span></div></div>
    <div style="font-size:12px"><b>In words:</b> ${cur === 'USD' ? 'US Dollars' : 'Taka'} ${words(sub)}${(Math.round(sub * 100) % 100) ? ' and ' + words(Math.round(sub * 100) % 100) + (cur === 'USD' ? ' Cents' : ' Paisa') : ''} only.</div>`;
  const terms = `<div class="pp" style="font-size:12px"><div><div class="lbl">TERMS</div><div>Incoterm: ${esc(v.incoterm)}</div><div>Payment: ${esc(v.payment)}</div><div>From: ${esc(v.pol)} · To: ${esc(v.pod)}</div><div>Shipment: ${esc(v.shipment)}</div></div>
    <div><div class="lbl">BANK DETAILS</div><div>${esc(v.bank)}</div><div>A/C: ${esc(v.acc)}</div><div>SWIFT: ${esc(v.swift)}</div></div></div>
    ${v.notes ? `<div style="font-size:12px;color:#4b5563">${esc(v.notes)}</div>` : ''}`;
  const sig = `<div class="sig"><div style="font-size:11px;color:#6b7280">Generated with DutyDeck</div><div>${v.sig ? `<img src="${esc(v.sig)}" alt="" style="max-height:60px;max-width:200px">` : `<div class="sigtxt">${esc(v.signer)}</div>`}<div class="sigline"><b>${esc(v.signer)}</b><br>${esc(v.signTitle)}, ${esc(v.sName)}</div></div></div>`;
  if (v.tpl === 'modern') return `<div class="a4 t-modern" id="a4"><div class="hd"><div>${v.logo ? `<span style="background:#fff;border-radius:8px;padding:6px 10px;display:inline-block">${logo}</span>` : logo}</div><div style="text-align:right"><div class="ttl acc">${ttl}</div><div>No. ${esc(v.no)} · ${esc(niceDate(v.date))}</div></div></div><div class="bd">${party}<div style="font-size:12px">${v.type === 'PI' ? 'Valid until' : 'Due date'}: <b>${esc(niceDate(v.valid))}</b></div>${table}${tots}${terms}${sig}</div></div>`;
  return `<div class="a4 t-${v.tpl}" id="a4"><div class="hd">${logo}${meta}</div>${party}${table}${tots}${terms}${sig}</div>`;
}
function fitA4() {
  const pv = $('#pv'), w = $('#a4wrap'); if (!pv || !w) return;
  const avail = pv.clientWidth - 48;
  const s = Math.min(1, avail / 794);
  w.style.transform = `scale(${s})`;
  w.style.height = (($('#a4') || w).offsetHeight * s) + 'px';
}
function refreshA4() { const w = $('#a4wrap'); if (w) { w.innerHTML = a4(); fitA4(); } }

V.database = () => {
  const q = S.db.q.trim().toLowerCase();
  let list = D.lines.filter(l => {
    if (S.db.changed && !l.ch) return false;
    if (S.db.chap && l.code.slice(0, 2) !== S.db.chap) return false;
    if (S.db.sec && !S.db.chap) { const sc = D.sections.find(s => s.id === S.db.sec); if (!sc.chapters.includes(l.code.slice(0, 2))) return false; }
    if (!q) return true;
    return l.code.replace(/\./g, '').includes(q.replace(/\./g, '')) || l.d[0].toLowerCase().includes(q) || l.d[1].includes(q);
  });
  const crumb = S.db.chap ? `${t('chapter')} ${S.db.chap} · ${L(D.chapters[S.db.chap])}` : S.db.sec ? `${t('section')} ${S.db.sec} · ${L(D.sections.find(s => s.id === S.db.sec).name)}` : t('allSections');
  return pageHead(t('nav_database'), t('dbSub'), `<span class="badge or">${t('tariffVer')}</span>`) + `
  <div class="dbl">
    <nav class="card tree" aria-label="${t('browse')}">
      <button class="${!S.db.sec ? 'on' : ''}" data-a="dbAll"><span class="sid">—</span>${t('allSections')}</button>
      ${D.sections.map(s => `<button class="${S.db.sec === s.id && !S.db.chap ? 'on' : ''}" data-a="dbSec" data-v="${s.id}" aria-expanded="${S.openSec === s.id}"><span class="sid">${s.id}</span><span>${esc(L(s.name))}</span></button>
        ${S.openSec === s.id ? s.chapters.map(c => `<button class="ch ${S.db.chap === c ? 'on' : ''}" data-a="dbChap" data-v="${c}"><span class="sid">${c}</span><span>${esc(L(D.chapters[c]))}</span></button>`).join('') : ''}`).join('')}
    </nav>
    <div style="display:grid;gap:16px;align-content:start">
      <div class="row">
        <label class="sr" for="dbq">${t('searchCodes')}</label>
        <input id="dbq" data-in="dbq" value="${esc(S.db.q)}" placeholder="${t('dbSearchPh')}" style="flex:1;min-width:220px">
        <label class="chk"><input type="checkbox" id="dbch" data-ch="dbch" ${S.db.changed ? 'checked' : ''}> ${t('changedOnly')}</label>
      </div>
      <div class="small muted">${esc(crumb)} · <span id="dbcount">${list.length}</span> ${t('lines')}</div>
      <div id="dblist">${dbTable(list)}</div>
      <div class="disc">${I('info')}<span>${t('sampleRates')}</span></div>
    </div>
  </div>`;
};
function dbTable(list) {
  if (!list.length) return `<section class="card empty">${I('db')}<h3>${t('noLinesH')}</h3><p>${t('noLinesP')}</p><button class="btn sec" data-a="dbReset">${t('clearFilters')}</button></section>`;
  return `<div class="tw"><table class="stack"><thead><tr><th>${t('hsCode')}</th><th>${t('description')}</th><th>${t('rates')}</th><th class="n">${t('tti')}</th><th></th></tr></thead><tbody>
    ${list.map(l => `<tr><td><b class="code">${l.code}</b><div class="small muted">${t('unit')}: ${l.u}</div></td><td style="min-width:220px">${esc(L(l.d))}${l.ch ? `<div style="margin-top:4px"><span class="badge ok">${t('budgetChanged')}</span></div>` : ''}</td><td><div class="rates">${rateChips(l.r, l.ch && l.ch.old)}</div></td><td class="n"><b class="num">${pct(tti(l.r).toFixed(2) * 1)}</b>${l.ch ? `<div class="small muted"><s>${pct(tti(l.ch.old).toFixed(2) * 1)}</s></div>` : ''}</td>
      <td><div class="row" style="flex-wrap:nowrap;gap:4px;justify-content:flex-end"><button class="btn ghost sm" data-a="sources" data-code="${l.code}">${t('sources')}</button><button class="btn sec sm" data-a="useCode" data-code="${l.code}">${t('useInCosting')}</button></div></td></tr>`).join('')}
  </tbody></table></div>`;
}

V.company = () => {
  const s = S.settings; const own = isOwner(); const dis = own ? '' : 'disabled';
  const fld = (k, label, type = 'text', hint = '') => `<label class="f">${label}${hint ? `<span class="hint">${hint}</span>` : ''}<input id="set_${k}" data-set="${k}" type="${type}" value="${esc(s[k])}" ${dis} ${type === 'number' ? 'step="0.01" min="0"' : ''}></label>`;
  return pageHead(t('nav_company'), t('companySub'), own ? `<button class="btn pri" data-a="saveSettings">${I('check')} ${t('saveChanges')}</button>` : '') + `
  ${own ? '' : `<div class="lock" style="margin-bottom:20px">${I('lock')}<div><b>${t('staffLockH')}</b><div class="small muted">${t('staffLockP')}</div></div></div>`}
  <div style="display:grid;gap:20px;max-width:960px">
    <section class="card pad" style="display:grid;gap:16px"><h3>${t('companyProfile')}</h3>
      <div class="row"><span class="thumb" style="width:64px;height:64px">${s.logo ? `<img src="${esc(s.logo)}" alt="">` : LOGO}</span>${own ? `<button class="btn sec sm" data-a="setLogo">${I('upload')} ${t('uploadLogo')}</button><input type="file" id="setLogoIn" accept="image/png,image/jpeg,image/webp,image/svg+xml" hidden>` : ''}</div>
      <div class="grid2">${fld('company', t('companyName'))}${fld('bin', 'BIN')}</div>
      ${fld('address', t('address'))}
      <div class="grid3">${fld('irc', 'IRC')}${fld('phone', t('phone'))}${fld('email', t('email'), 'email')}</div>
    </section>
    <section class="card pad" style="display:grid;gap:16px"><h3>${t('costDefaults')}</h3><p class="small muted">${t('costDefaultsP')}</p>
      <div class="grid3">${fld('rate', t('exRate'), 'number', 'BDT / USD')}${fld('cnf', t('cnfCharge'), 'number', 'BDT')}${fld('transport', t('transport'), 'number', 'BDT')}${fld('lcPct', t('lcCharge'), 'number', t('lcHint'))}${fld('insPct', t('insurance'), 'number', t('insHint'))}</div>
    </section>
    <section class="card pad" style="display:grid;gap:12px"><h3>${t('language')}</h3><p class="small muted">${t('langP')}</p>${langSeg()}</section>
    <section class="card pad" style="display:grid;gap:12px"><h3>${t('billing')}</h3>
      ${own ? `<div class="row" style="justify-content:space-between"><div><b>${t('p2')}</b> · <span class="num">৳4,900</span> ${t('perMonth')}<div class="small muted">${t('nextBill')}</div></div><button class="btn sec sm" data-a="billing">${t('manageBilling')}</button></div>` : `<div class="lock">${I('lock')}<div><b>${t('ownerOnly')}</b><div class="small muted">${t('billingLock')}</div></div></div>`}
    </section>
  </div>`;
};

V.team = () => {
  const own = isOwner();
  const perms = [['permFind', 1, 1], ['permCost', 1, 1], ['permPI', 1, 1], ['permDB', 1, 1], ['permDefaults', 1, 0], ['permTeam', 1, 0], ['permBilling', 1, 0]];
  return pageHead(t('nav_team'), t('teamSub'), own ? `<button class="btn pri" data-a="invite">${I('plus')} ${t('inviteMember')}</button>` : '') + `
  ${own ? '' : `<div class="lock" style="margin-bottom:20px">${I('lock')}<div><b>${t('teamLockH')}</b><div class="small muted">${t('teamLockP')}</div></div></div>`}
  <div class="tw" style="margin-bottom:24px"><table class="stack"><thead><tr><th>${t('member')}</th><th>${t('role')}</th><th>${t('status')}</th><th>${t('lastActive')}</th><th></th></tr></thead><tbody>
    ${S.team.map((m, i) => `<tr><td><div class="row" style="flex-wrap:nowrap"><span class="avatar" style="background:${m.role === 'owner' ? 'var(--navy)' : 'var(--steel)'}">${esc(m.name.split(' ').map(x => x[0]).join('').slice(0, 2))}</span><div><b>${esc(m.name)}</b><div class="small muted">${esc(m.email)}</div></div></div></td>
      <td>${own && m.role !== 'owner' ? `<select data-ch="mrole" data-i="${i}" aria-label="${t('role')}" style="width:auto;min-height:38px"><option value="staff" selected>${t('staff')}</option><option value="owner">${t('owner')}</option></select>` : `<span class="badge ${m.role === 'owner' ? 'navy' : ''}">${t(m.role)}</span>`}</td>
      <td><span class="badge ${m.status === 'active' ? 'ok' : 'or'}">${t(m.status)}</span></td><td class="small muted">${esc(L(m.last))}</td>
      <td style="text-align:right">${own && m.role !== 'owner' ? `${m.status === 'invited' ? `<button class="btn ghost sm" data-a="resend" data-i="${i}">${t('resend')}</button>` : ''}<button class="btn ghost sm danger" data-a="rmMember" data-i="${i}">${t('remove')}</button>` : ''}</td></tr>`).join('')}
  </tbody></table></div>
  <section class="card pad"><h3 style="margin-bottom:14px">${t('permsH')}</h3>
    <div class="tw"><table><thead><tr><th>${t('feature')}</th><th class="n">${t('owner')}</th><th class="n">${t('staff')}</th></tr></thead><tbody>
    ${perms.map(([k, o, s]) => `<tr><td>${t(k)}</td><td class="n">${o ? `<span style="color:var(--ok)">${I('check').replace('<svg', '<svg width="18" height="18"')}</span>` : '—'}</td><td class="n">${s ? `<span style="color:var(--ok)">${I('check').replace('<svg', '<svg width="18" height="18"')}</span>` : `<span class="muted">${I('lock').replace('<svg', '<svg width="16" height="16"')}</span>`}</td></tr>`).join('')}
    </tbody></table></div></section>`;
};

/* ---------- finder logic ---------- */
function runFind() {
  const f = S.finder;
  f.desc = ($('#fdesc') || {}).value ?? f.desc;
  const text = [f.desc, f.mat, f.use, f.imgName].join(' ').toLowerCase();
  if (!f.img && f.desc.trim().length < 3) { f.err = t('needInput'); $('#ferr2').textContent = f.err; $('#fdesc').classList.add('err'); $('#fdesc').focus(); return; }
  f.err = '';
  let best = -1, bestScore = 0;
  D.finderSets.forEach((s, i) => { const sc = s.k.reduce((a, k) => a + (text.includes(k) ? 1 : 0), 0); if (sc > bestScore) { bestScore = sc; best = i; } });
  f.status = 'loading'; f.step = 1;
  const paint = () => { const box = $('#fres'); if (box && route() === 'finder') box.innerHTML = finderResults(); const b = $('[data-a="find"]'); if (b) b.disabled = f.status === 'loading'; };
  paint();
  const fb = $('#fres'); if (fb) fb.scrollIntoView({ behavior: 'smooth', block: 'start' });
  setTimeout(() => { f.step = 2; paint(); }, 800);
  setTimeout(() => { f.step = 3; paint(); }, 1600);
  setTimeout(() => {
    if (best < 0) { f.status = 'empty'; f.imgOnly = !!f.img && f.desc.trim().length < 3; }
    else { f.status = 'done'; f.set = best; S.compare.codes = D.finderSets[best].c.map(c => c[0]); }
    paint();
  }, 2300);
}
function handleImage(file, cb) {
  if (!file) return;
  if (!/^image\/(png|jpe?g|webp|svg\+xml)$/.test(file.type)) { toast(t('badImgType'), { bad: true }); return; }
  if (file.size > 8 * 1024 * 1024) { toast(t('imgTooBig'), { bad: true }); return; }
  const rd = new FileReader();
  rd.onload = () => {
    if (file.type === 'image/svg+xml') { cb(rd.result, file.name); return; }
    const im = new Image();
    im.onload = () => { const sc = Math.min(1, 900 / Math.max(im.width, im.height)); const cv = document.createElement('canvas'); cv.width = Math.round(im.width * sc); cv.height = Math.round(im.height * sc); cv.getContext('2d').drawImage(im, 0, 0, cv.width, cv.height); cb(cv.toDataURL('image/jpeg', .85), file.name); };
    im.onerror = () => toast(t('badImgType'), { bad: true });
    im.src = rd.result;
  };
  rd.readAsDataURL(file);
}
function newRow(code, extra = {}) {
  const ln = line(code); const s = S.settings;
  const set = D.finderSets.find(fs => fs.c.some(c => c[0] === code));
  return Object.assign({ id: 'r' + Date.now().toString(36) + Math.floor(Math.random() * 1e3), name: set ? set.product[0] : ln.d[0], img: set ? D.samples[D.finderSets.indexOf(set)].key : 'box', code, cands: set ? set.c.map(c => c[0]).slice(0, 3) : [code], qty: 1000, unit: set ? ({ 0: 'pcs', 1: 'm', 2: 'pcs', 3: 'set' })[D.finderSets.indexOf(set)] : ln.u, price: 1, term: 'CFR', freight: 0, ins: r2(1000 * 1 * s.insPct / 100), rate: s.rate, lc: r2(1000 * s.rate * s.lcPct / 100), cnf: s.cnf, transport: s.transport, other: 0 }, extra);
}

/* ---------- actions ---------- */
const A = {
  lang(el) { S.lang = el.dataset.v; const y = window.scrollY; render(); window.scrollTo(0, y); },
  scroll(el, e) { e.preventDefault(); const tg = document.getElementById(el.dataset.t); if (tg) tg.scrollIntoView({ behavior: 'smooth' }); },
  go(el) { go(el.dataset.v); },
  navOpen() { document.body.classList.add('nav-open'); },
  navClose() { document.body.classList.remove('nav-open'); },
  umenu(el) { const p = $('#upop'); p.hidden = !p.hidden; el.setAttribute('aria-expanded', String(!p.hidden)); },
  role(el) { S.auth.role = el.dataset.v; render(); toast(t('nowViewing') + ' ' + t(el.dataset.v)); },
  logout() { S.auth = null; persist(); go('home'); toast(t('signedOut')); },
  pickRole(el) { $$('[data-a="pickRole"]').forEach(b => { b.classList.toggle('on', b === el); b.setAttribute('aria-checked', String(b === el)); }); },
  quickLook() {
    const q = (($('#qlq') || {}).value || '').trim() || 'LED bulb 9W, E27 screw cap';
    if (!S.auth) S.auth = { name: 'Arif Hossain', email: 'arif@meghnatraders.com.bd', role: 'owner' };
    Object.assign(S.finder, { desc: q, mat: '', use: '', err: '' });
    if (location.hash === '#finder') render(); else location.hash = 'finder';
    setTimeout(runFind, 80);
  },
  demo() {
    modal(`<div class="row" style="justify-content:space-between"><h3>${t('ctaDemo')}</h3><button class="btn ghost icon" data-a="closeModal" aria-label="${t('close')}">${I('x')}</button></div>
    <p class="muted">${t('demoP')}</p>
    <form data-form="demo" novalidate style="display:grid;gap:14px">
      <label class="f">${t('fullName')}<input id="dn" autocomplete="name"></label>
      <label class="f">${t('companyName')}<input id="dc" autocomplete="organization"></label>
      <label class="f">${t('mobile')}<input id="dp" type="tel" placeholder="01XXXXXXXXX" autocomplete="tel"></label>
      <div class="ferr" id="derr" role="alert"></div>
      <button class="btn pri" type="submit">${t('requestDemo')}</button></form>`);
  },
  closeModal() { closeModal(); },
  closeDrawer() { closeDrawer(); },
  sources(el) { openSources(el.dataset.code); },
  pick(el, e) { if (e.target.closest('[data-a="clearImg"]')) return; $('#fimg').click(); },
  clearImg(el, e) { e.stopPropagation(); S.finder.img = ''; S.finder.imgName = ''; render(); },
  sample(el) { const s = D.samples.find(x => x.key === el.dataset.v); Object.assign(S.finder, { desc: L(s.desc), mat: L(s.mat), use: L(s.use), err: '' }); render(); runFind(); },
  clearFinder() { S.finder = { desc: '', mat: '', use: '', origin: 'China', img: '', imgName: '', status: 'idle', step: 0, set: null, err: '' }; render(); },
  find() { runFind(); },
  compareSet() { go('compare'); },
  rerun(el) { const i = D.finderSets.findIndex(s => s.c[0][0] === el.dataset.code); const s = D.samples[i]; Object.assign(S.finder, { desc: L(s.desc), mat: L(s.mat), use: L(s.use) }); go('finder'); setTimeout(runFind, 50); },
  save(el) {
    const c = el.dataset.code; const i = S.saved.indexOf(c);
    if (i >= 0) { S.saved.splice(i, 1); toast(t('removedSaved')); } else { S.saved.push(c); toast(t('addedSaved')); }
    persist(); el.outerHTML = `<button class="btn sec sm" data-a="save" data-code="${c}" aria-pressed="${i < 0}">${I(i < 0 ? 'saved' : 'save')} ${i < 0 ? t('saved') : t('save')}</button>`;
  },
  useCode(el) {
    const code = el.dataset.code;
    const extra = {};
    if (route() === 'finder' && S.finder.status === 'done') { const set = D.finderSets[S.finder.set]; extra.cands = set.c.map(c => c[0]); if (S.finder.img) extra.img = S.finder.img; }
    const row = newRow(code, extra);
    S.rows.push(row); S.sel = row.id; persist(); go('costing');
    toast(t('addedRow') + ' ' + code);
    setTimeout(() => { const tr = $(`tr[data-row="${row.id}"]`); if (tr) { tr.scrollIntoView({ block: 'center', behavior: 'smooth' }); const n = $('input[data-k="qty"]', tr); if (n) n.focus({ preventScroll: true }); } }, 80);
  },
  newCosting(el, e) { if (!S.rows.length) return; },
  addRow() { const row = newRow('8539.52.00', { name: '', img: 'box', cands: ['8539.52.00', '9405.42.00'] }); S.rows.push(row); S.sel = row.id; render(); const tr = $(`tr[data-row="${row.id}"]`); if (tr) { tr.scrollIntoView({ block: 'center' }); $('input[data-k="name"]', tr).focus(); } },
  rowDup(el) { const i = S.rows.findIndex(r => r.id === el.dataset.r); const c = clone(S.rows[i]); c.id = 'r' + Date.now().toString(36); c.name = c.name + ' (copy)'; S.rows.splice(i + 1, 0, c); S.sel = c.id; render(); toast(t('rowDuplicated')); },
  rowDel(el) {
    const i = S.rows.findIndex(r => r.id === el.dataset.r); const removed = S.rows.splice(i, 1)[0];
    if (S.sel === removed.id) S.sel = null; render();
    toast(t('rowDeleted'), { undo: () => { S.rows.splice(i, 0, removed); render(); } });
  },
  rowUp(el) { const i = S.rows.findIndex(r => r.id === el.dataset.r); if (i > 0) { [S.rows[i - 1], S.rows[i]] = [S.rows[i], S.rows[i - 1]]; render(); } },
  rowDown(el) { const i = S.rows.findIndex(r => r.id === el.dataset.r); if (i < S.rows.length - 1) { [S.rows[i + 1], S.rows[i]] = [S.rows[i], S.rows[i + 1]]; render(); } },
  rowImg(el) { const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'image/png,image/jpeg,image/webp'; inp.addEventListener('change', () => handleImage(inp.files[0], url => { const r = S.rows.find(x => x.id === el.dataset.r); r.img = url; persist(); el.innerHTML = thumb(url); })); inp.click(); },
  applyRate() { const v = parseFloat($('#allrate').value); if (!(v > 0)) { toast(t('rateInvalid'), { bad: true }); return; } S.rows.forEach(r => { r.rate = v; }); render(); toast(t('rateApplied')); },
  switchCode(el) { const r = S.rows.find(x => x.id === el.dataset.r); r.code = el.dataset.code; persist(); const sel = $(`select[data-r="${r.id}"][data-k="code"]`); if (sel) sel.value = r.code; updateRowDom(r.id); toast(t('codeSwitched') + ' ' + r.code); },
  genInv(el, e) { if (!S.rows.length) { e.preventDefault(); toast(t('noRowsP'), { bad: true }); go('costing'); return; } e.preventDefault(); S.inv = buildInv(el.dataset.v); persist(); go('invoice'); toast(el.dataset.v === 'PI' ? t('piReady') : t('ciReady')); },
  refreshInv() { const keep = S.inv; S.inv = Object.assign(buildInv(keep.type), { tpl: keep.tpl, logo: keep.logo, sig: keep.sig }); render(); toast(t('refilled')); },
  invType(el) { S.inv.type = el.dataset.v; S.inv.no = (el.dataset.v === 'PI' ? 'PI' : 'INV') + S.inv.no.replace(/^[A-Z]+/, ''); render(); },
  tpl(el) { S.inv.tpl = el.dataset.v; $$('.tpl').forEach(b => b.classList.toggle('on', b === el)); refreshA4(); persist(); },
  logo() { $('#logoIn').click(); },
  rmLogo() { S.inv.logo = ''; render(); },
  sigImg() { $('#sigIn').click(); },
  rmSig() { S.inv.sig = ''; render(); },
  async copyInv() {
    const v = S.inv; const items = invItems(); const cur = v.basis === 'usd' ? 'USD' : 'BDT';
    const txt = [`${v.type === 'PI' ? 'PROFORMA INVOICE' : 'COMMERCIAL INVOICE'} ${v.no}`, `Date: ${niceDate(v.date)}`, `From: ${v.sName}, ${v.sAddr}`, `To: ${v.bName}, ${v.bAddr}`, '', ...items.map((it, i) => `${i + 1}. ${it.name} | HS ${it.code} | ${it.qty} ${it.unit} x ${it.price} ${cur} = ${it.amt.toFixed(2)} ${cur}`), '', `Total: ${items.reduce((a, b) => a + b.amt, 0).toFixed(2)} ${cur}`].join('\n');
    try { await navigator.clipboard.writeText(txt); toast(t('copied')); } catch (e) { toast(t('copyFail'), { bad: true }); }
  },
  async pdf(el) {
    el.disabled = true; const old = el.innerHTML; el.innerHTML = t('preparing');
    try {
      await loadLibs();
      const node = $('#a4');
      const canvas = await window.html2canvas(node, { scale: 2, backgroundColor: '#ffffff', useCORS: true, onclone: doc => { const w = doc.getElementById('a4wrap'); if (w) w.style.transform = 'none'; } });
      const { jsPDF } = window.jspdf;
      const pdf = new jsPDF({ unit: 'mm', format: 'a4' });
      const h = canvas.height * 210 / canvas.width;
      pdf.addImage(canvas.toDataURL('image/jpeg', .92), 'JPEG', 0, 0, 210, Math.min(h, 297));
      const blob = pdf.output('blob');
      const dl = window.claude && window.claude.use ? await Promise.race([window.claude.use('downloads'), new Promise(r => setTimeout(() => r(null), 4000))]) : null;
      if (!dl) {
        if (window.claude) { toast(t('pdfUnavailable'), { bad: true }); return; }
        const u = URL.createObjectURL(blob), a = document.createElement('a');
        a.href = u; a.download = S.inv.no + '.pdf'; document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(u), 4000);
        toast(t('pdfSaved')); return;
      }
      await dl.save({ filename: S.inv.no + '.pdf', data: blob });
      toast(t('pdfSaved'));
    } catch (err) {
      const code = err && err.code;
      toast(code === 'declined' ? t('pdfDeclined') : t('pdfFail'), { bad: true });
    } finally { el.disabled = false; el.innerHTML = old; }
  },
  dbAll() { S.db.sec = null; S.db.chap = null; render(); },
  dbSec(el) { const v = el.dataset.v; S.openSec = S.openSec === v && S.db.sec === v ? null : v; S.db.sec = v; S.db.chap = null; render(); },
  dbChap(el) { S.db.chap = el.dataset.v; render(); },
  dbReset() { S.db = { q: '', sec: null, chap: null, changed: false }; render(); },
  dbChanged() { S.db = { q: '', sec: null, chap: null, changed: true }; },
  saveSettings() {
    const s = S.settings; let bad = false;
    $$('[data-set]').forEach(inp => { const k = inp.dataset.set; if (inp.type === 'number') { const v = parseFloat(inp.value); const ok = v >= 0 && (k !== 'rate' || v > 0); inp.classList.toggle('err', !ok); if (!ok) bad = true; else s[k] = v; } else { const ok = k !== 'company' || inp.value.trim(); inp.classList.toggle('err', !ok); if (!ok) bad = true; else s[k] = inp.value.trim(); } });
    if (bad) { toast(t('fixFields'), { bad: true }); return; }
    if (s.email && !emailOk(s.email)) { $('#set_email').classList.add('err'); toast(t('badEmail'), { bad: true }); return; }
    persist(); toast(t('settingsSaved'));
  },
  setLogo() { $('#setLogoIn').click(); },
  billing() { modal(`<div class="row" style="justify-content:space-between"><h3>${t('billing')}</h3><button class="btn ghost icon" data-a="closeModal" aria-label="${t('close')}">${I('x')}</button></div><p class="muted">${t('billingP')}</p><button class="btn sec" data-a="closeModal">${t('close')}</button>`); },
  invite() {
    modal(`<div class="row" style="justify-content:space-between"><h3>${t('inviteMember')}</h3><button class="btn ghost icon" data-a="closeModal" aria-label="${t('close')}">${I('x')}</button></div>
    <form data-form="invite" novalidate style="display:grid;gap:14px">
      <label class="f">${t('fullName')}<input id="inn"></label>
      <label class="f">${t('email')}<input id="ine" type="email"></label>
      <label class="f">${t('role')}<select id="inr"><option value="staff">${t('staff')} · ${t('staffDesc')}</option><option value="owner">${t('owner')} · ${t('ownerDesc')}</option></select></label>
      <div class="ferr" id="inerr" role="alert"></div>
      <button class="btn pri" type="submit">${t('sendInvite')}</button></form>`);
  },
  resend(el) { toast(t('inviteResent') + ' ' + S.team[+el.dataset.i].email); },
  rmMember(el) {
    const i = +el.dataset.i; const m = S.team[i];
    modal(`<h3>${t('removeQ')}</h3><p class="muted">${esc(m.name)} (${esc(m.email)}) ${t('removeP')}</p><div class="row" style="justify-content:flex-end"><button class="btn sec" data-a="closeModal">${t('cancel')}</button><button class="btn pri" data-a="rmConfirm" data-i="${i}" style="background:var(--bad)">${t('remove')}</button></div>`);
  },
  rmConfirm(el) { const m = S.team.splice(+el.dataset.i, 1)[0]; closeModal(); render(); toast(m.name + ' ' + t('removedMember')); }
};

/* forms */
const F = {
  quick() { A.quickLook(); },
  login(form) {
    const e = $('#le').value.trim(), p = $('#lp').value, err = $('#lerr');
    $('#le').classList.toggle('err', !emailOk(e)); $('#lp').classList.toggle('err', p.length < 6);
    if (!emailOk(e)) { err.textContent = t('badEmail'); return; }
    if (p.length < 6) { err.textContent = t('badPw'); return; }
    err.textContent = '';
    const role = ($('[data-a="pickRole"].on') || {}).dataset?.v || 'owner';
    const b = $('#lbtn'); b.disabled = true; b.textContent = t('signingIn');
    setTimeout(() => {
      const m = S.team.find(x => x.email === e);
      S.auth = { name: m ? m.name : (role === 'staff' ? 'Nusrat Jahan' : 'Arif Hossain'), email: e, role };
      go('dashboard'); toast(t('signedIn'));
    }, 700);
  },
  signup() {
    const v = id => $('#' + id).value.trim(); const err = $('#serr');
    const checks = [['sn', v('sn').length > 1, 'needName'], ['sc', v('sc').length > 1, 'needCompany'], ['se', emailOk(v('se')), 'badEmail'], ['sm', /^(\+?880|0)1[3-9]\d{8}$/.test(v('sm').replace(/[\s-]/g, '')), 'badMobile'], ['sp', $('#sp').value.length >= 8, 'badPw8']];
    let first = null;
    checks.forEach(([id, ok, msg]) => { $('#' + id).classList.toggle('err', !ok); if (!ok && !first) first = msg; });
    if (!first && !$('#sa').checked) first = 'needAgree';
    if (first) { err.textContent = t(first); return; }
    S.auth = { name: v('sn'), email: v('se'), role: 'owner' };
    S.settings.company = v('sc');
    S.team = [{ name: v('sn'), email: v('se'), role: 'owner', status: 'active', last: ['Online now', 'এখন অনলাইনে'] }].concat(S.team.filter(m => m.role !== 'owner'));
    go('dashboard'); toast(t('accCreated'));
  },
  forgot() {
    const e = $('#fe').value.trim();
    if (!emailOk(e)) { $('#fe').classList.add('err'); $('#ferr').textContent = t('badEmail'); return; }
    $('#fwrap').innerHTML = `<div class="card pad" style="display:grid;gap:10px"><span style="color:var(--ok)">${I('check').replace('<svg', '<svg width="32" height="32"')}</span><h2>${t('checkInbox')}</h2><p class="muted">${t('checkInboxP')}</p></div>`;
  },
  demo() {
    const n = $('#dn').value.trim(), c = $('#dc').value.trim(), p = $('#dp').value.replace(/[\s-]/g, '');
    const okP = /^(\+?880|0)1[3-9]\d{8}$/.test(p);
    $('#dn').classList.toggle('err', n.length < 2); $('#dc').classList.toggle('err', c.length < 2); $('#dp').classList.toggle('err', !okP);
    if (n.length < 2 || c.length < 2 || !okP) { $('#derr').textContent = t(!okP && n.length >= 2 && c.length >= 2 ? 'badMobile' : 'fixFields'); return; }
    $('#modal .box').innerHTML = `<span style="color:var(--ok)">${I('check').replace('<svg', '<svg width="36" height="36"')}</span><h3>${t('demoThanks')}</h3><p class="muted">${t('demoThanksP')}</p><button class="btn sec" data-a="closeModal">${t('close')}</button>`;
  },
  invite() {
    const n = $('#inn').value.trim(), e = $('#ine').value.trim().toLowerCase(), r = $('#inr').value, err = $('#inerr');
    $('#inn').classList.toggle('err', n.length < 2); $('#ine').classList.toggle('err', !emailOk(e));
    if (n.length < 2) { err.textContent = t('needName'); return; }
    if (!emailOk(e)) { err.textContent = t('badEmail'); return; }
    if (S.team.some(m => m.email.toLowerCase() === e)) { $('#ine').classList.add('err'); err.textContent = t('dupMember'); return; }
    S.team.push({ name: n, email: e, role: r, status: 'invited', last: ['Invite sent today', 'আজ আমন্ত্রণ পাঠানো'] });
    closeModal(); render(); toast(t('inviteSent') + ' ' + e);
  },
  gsearch() { S.db.q = $('#gq').value.trim(); S.db.sec = null; S.db.chap = null; S.db.changed = false; go('database'); }
};

/* ---------- events ---------- */
document.addEventListener('click', e => {
  const el = e.target.closest('[data-a]');
  const pop = $('#upop');
  if (pop && !pop.hidden && !e.target.closest('.umenu')) pop.hidden = true;
  if (!el || el.disabled) return;
  const fn = A[el.dataset.a];
  if (!fn) return;
  if (el.tagName === 'BUTTON' && el.closest('form') && el.type !== 'submit') e.preventDefault();
  fn(el, e);
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') { closeModal(); closeDrawer(); document.body.classList.remove('nav-open'); const p = $('#upop'); if (p) p.hidden = true; }
  if ((e.key === 'Enter' || e.key === ' ') && e.target.id === 'drop') { e.preventDefault(); $('#fimg').click(); }
});
document.addEventListener('submit', e => { const f = e.target.closest('[data-form]'); if (!f) return; e.preventDefault(); F[f.dataset.form](f); });
document.addEventListener('focusin', e => {
  const tr = e.target.closest('tr[data-row]');
  if (tr && S.sel !== tr.dataset.row) { S.sel = tr.dataset.row; $$('tr[data-row]').forEach(x => x.classList.toggle('sel', x === tr)); updateSide(); }
});
let dbT;
document.addEventListener('input', e => {
  const el = e.target;
  if (el.dataset.k && el.dataset.r) {
    const r = S.rows.find(x => x.id === el.dataset.r); if (!r) return;
    const k = el.dataset.k;
    if (k === 'name') r.name = el.value; else if (el.type === 'number') r[k] = el.value === '' ? NaN : parseFloat(el.value);
    updateRowDom(r.id); persist(); return;
  }
  if (el.dataset.inv) {
    const k = el.dataset.inv; S.inv[k] = el.type === 'number' ? (parseFloat(el.value) || 0) : el.value;
    refreshA4(); persist(); return;
  }
  const k = el.dataset.in;
  if (k === 'fdesc') { S.finder.desc = el.value; el.classList.remove('err'); }
  if (k === 'fmat') S.finder.mat = el.value;
  if (k === 'fuse') S.finder.use = el.value;
  if (k === 'cv' || k === 'cq') {
    const v = parseFloat(el.value); if (k === 'cv') S.compare.value = v; else S.compare.qty = v;
    clearTimeout(dbT); dbT = setTimeout(() => { const id = el.id, pos = el.selectionStart; render(); const n = document.getElementById(id); if (n) { n.focus(); try { n.setSelectionRange(pos, pos); } catch (x) { /* number inputs */ } } }, 350);
  }
  if (k === 'dbq') { S.db.q = el.value; clearTimeout(dbT); dbT = setTimeout(() => { render(); const n = $('#dbq'); n.focus(); n.setSelectionRange(n.value.length, n.value.length); }, 250); }
});
document.addEventListener('change', e => {
  const el = e.target;
  if (el.dataset.k && el.dataset.r && el.tagName === 'SELECT') {
    const r = S.rows.find(x => x.id === el.dataset.r); r[el.dataset.k] = el.value;
    if (el.dataset.k === 'code' && !r.cands.includes(el.value)) r.cands = r.cands.concat([el.value]).slice(-4);
    updateRowDom(r.id); persist(); return;
  }
  if (el.dataset.inv === 'basis') { S.inv.basis = el.value; render(); return; }
  if (el.dataset.ch === 'forg') S.finder.origin = el.value;
  if (el.dataset.ch === 'dbch') { S.db.changed = el.checked; render(); }
  if (el.dataset.ch === 'mrole') { const m = S.team[+el.dataset.i]; m.role = el.value; persist(); render(); toast(m.name + ' → ' + t(m.role)); }
  if (el.id === 'fimg') handleImage(el.files[0], (url, name) => { S.finder.img = url; S.finder.imgName = name; S.finder.err = ''; render(); });
  if (el.id === 'logoIn') handleImage(el.files[0], url => { S.inv.logo = url; render(); });
  if (el.id === 'sigIn') handleImage(el.files[0], url => { S.inv.sig = url; render(); });
  if (el.id === 'setLogoIn') handleImage(el.files[0], url => { S.settings.logo = url; persist(); render(); toast(t('logoUpdated')); });
});
['dragover', 'dragleave', 'drop'].forEach(ev => document.addEventListener(ev, e => {
  const d = e.target.closest && e.target.closest('#drop'); if (!d) return;
  e.preventDefault();
  d.classList.toggle('over', ev === 'dragover');
  if (ev === 'drop') handleImage(e.dataTransfer.files[0], (url, name) => { S.finder.img = url; S.finder.imgName = name; render(); });
}));
window.addEventListener('hashchange', () => { render(); window.scrollTo(0, 0); });
window.addEventListener('resize', () => fitA4());

/* lazy libs for PDF */
let libP;
function loadLibs() {
  if (window.html2canvas && window.jspdf) return Promise.resolve();
  const add = src => new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error('load')); document.head.appendChild(s); });
  libP = libP || Promise.all([add('https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js'), add('https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js')]);
  return libP;
}

/* ---------- boot ---------- */
function start(data) {
  if (data && data.S) { try { Object.assign(S, data.S); } catch (e) { /* ignore */ } }
  render();
  const h = window.claude && window.claude.hot;
  if (h && h.snapshot) h.snapshot(() => ({ S: { finder: Object.assign({}, S.finder, { status: S.finder.status === 'loading' ? 'idle' : S.finder.status }), compare: S.compare, db: S.db, sel: S.sel, inv: S.inv, rows: S.rows } }));
}
const hot = window.claude && window.claude.hot;
if (hot && hot.ready) hot.ready(start); else start((hot && hot.data) || {});
}

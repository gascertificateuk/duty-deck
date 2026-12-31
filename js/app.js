{
'use strict';
const D = window.DD_DATA; // sample data: landing page visuals and finder example chips only
const T = window.DD_T;
const HS = window.DD_HS;
const API = window.DD_API;
const SX = window.DD_SEARCH;
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const LS = {
  get(k, d) { try { const v = localStorage.getItem('dd_' + k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem('dd_' + k, JSON.stringify(v)); } catch (e) { /* storage unavailable */ } }
};
const clone = o => JSON.parse(JSON.stringify(o));

/* ---------- state ----------
   Everything except the language and a small per-code guidance cache comes from
   the server (/api). */
const defaultSettings = { company: '', address: '', bin: '', irc: '', phone: '', email: '', rate: 122.5, cnf: 18000, lcPct: 0.4, transport: 14000, insPct: 1, logo: '' };
const blankFinder = () => ({ desc: '', mat: '', use: '', origin: 'China', imgs: [], thumb: '', facts: '', ans: {}, more: false, sort: 'fit', status: 'idle', step: 0, quick: null, result: null, err: '' });
let S = {
  lang: LS.get('lang', 'en'),
  booted: false,
  auth: null,            // signed-in user {id, name, email, role}
  features: {},          // {ai, aiProvider, email, admin}
  tariffInfo: null,      // active tariff version summary
  settings: Object.assign({}, defaultSettings),
  rows: [],
  sheet: { id: null, name: '', savedJson: '[]', status: 'saved', updatedAt: null },
  ship: { freight: 0, ins: 0 }, // dollars for the whole sheet, split over the rows
  sheets: null,          // list of saved costing sheets
  team: [],
  saved: [],             // [{code, name, img}]
  inv: null, invId: null, invSavedJson: '', invList: null,
  sel: null,
  finder: blankFinder(),
  recent: null, dash: null,
  info: LS.get('info', {}), // AI guidance per code, for the sources drawer and the comparison guide
  compare: { codes: [], value: 8400, qty: 20000 },
  db: { q: '', sec: null, chap: null, changed: false, limit: 150 },
  openSec: null,
  admin: { versions: null, preview: null, file: '', fileName: '', busy: false }
};
const persist = () => {
  LS.set('lang', S.lang);
  const keys = Object.keys(S.info);
  if (keys.length > 120) keys.slice(0, keys.length - 120).forEach(k => { delete S.info[k]; });
  LS.set('info', S.info);
  if (S.auth) queueSheetSave();
};

/* ---------- tariff ----------
   A line is an 8-digit code of the loaded Bangladesh tariff, or a 6-digit HS 2022
   code where the tariff has nothing. A rate that is not known is null, never 0.
   Rates the company typed in itself (OWN) win over both. */
let TAR = { version: null, lines: [], map: new Map(), bySub: new Map() };
const OWN = new Map();
const NO_RATES = [null, null, null, null, null, null];
const subOf = code => code.slice(0, 7);
const toLine = l => ({ code: l.c, h: l.h, d: [l.en, l.bn || l.en], u: l.u || 'pcs', r: l.r.map(v => (v === null ? null : Number(v))), ch: l.p ? { old: l.p } : undefined, src: 'tariff' });
function setTariff(data) {
  const lines = (data.lines || []).map(toLine);
  const bySub = new Map();
  lines.forEach(l => { const k = subOf(l.code); if (!bySub.has(k)) bySub.set(k, []); bySub.get(k).push(l); });
  TAR = { version: data.version, lines, map: new Map(lines.map(l => [l.code, l])), bySub };
}
async function loadTariff(force) {
  if (!force && TAR.version && S.tariffInfo && TAR.version.id === S.tariffInfo.id) return;
  const data = await API.get('/tariff');
  if (!data.notModified) setTariff(data);
}
let hsP = null;
function loadHs() {
  hsP = hsP || new Promise((res, rej) => { const el = document.createElement('script'); el.src = 'js/hs6.js'; el.onload = res; el.onerror = () => { hsP = null; rej(new Error('load')); }; document.head.appendChild(el); });
  return hsP;
}
/* customs values: NBR's monthly assessed averages and the SRO minimum values. The
   app works without them, so a failed load only hides these figures. */
let valP = null;
function loadValues() {
  const get = src => new Promise((res, rej) => { const el = document.createElement('script'); el.src = src; el.onload = res; el.onerror = () => rej(new Error('load')); document.head.appendChild(el); });
  valP = valP || Promise.all([get('js/assessed.js'), get('js/min-values.js')]).catch(e => { valP = null; throw e; });
  return valP;
}
const assessedOf = code => (window.DD_ASSESSED && window.DD_ASSESSED.codes[code]) || null;
/* SRO lines for a code; "-code" in a line is an exception to its heading */
function minValues(code) {
  const d = String(code || '').replace(/\./g, '');
  if (d.length < 8) return [];
  const hit = x => d.startsWith(x.replace(/[-.]/g, ''));
  return (window.DD_MIN_VALUES || []).filter(([scope]) => {
    const c = scope.split(' ');
    return c.some(x => x[0] !== '-' && hit(x)) && !c.some(x => x[0] === '-' && hit(x));
  }).map(([, unit, goods, usd]) => ({ unit, goods, usd }));
}
const unitKey = u => { const k = String(u || '').toLowerCase().replace('²', '2').trim(); return { u: 'pc', pcs: 'pc', nos: 'pc', l: 'litre', ltr: 'litre', ton: 'mt' }[k] || k; };
function baseLine(code) {
  const l = TAR.map.get(code);
  if (l) return l;
  // a full code whose last two digits we cannot check is fine only while the tariff has nothing for it
  const d = code.length > 7 && TAR.bySub.has(subOf(code)) ? '' : SX.sub(code);
  return d ? { code, h: code.slice(0, 2) + '.' + code.slice(2, 4), d: [d, d], u: 'pcs', r: NO_RATES, src: 'hs6' } : null;
}
const line = code => {
  const l = baseLine(code || ''); if (!l) return null;
  const own = OWN.get(code);
  return own ? Object.assign({}, l, { r: own, ch: undefined, own: true }) : l;
};
const hasRates = r => r.every(v => v !== null);
const rated = code => { const l = line(code); return l && hasRates(l.r) ? l : null; };
/* every line there is: the tariff, and HS 2022 for what the tariff lacks */
function allLines() {
  if (allLines.v === TAR && allLines.list) return allLines.list;
  const list = [];
  SX.subs().forEach((d, c) => { if (!TAR.bySub.has(c)) list.push(c); });
  TAR.lines.forEach(l => list.push(l.code));
  allLines.v = TAR; allLines.list = list.sort();
  return allLines.list;
}
const SAMPLE_MAP = new Map(D.lines.map(l => [l.code, l]));
const lineS = code => SAMPLE_MAP.get(code); // sample lines for the landing page visuals only
const hasTariff = () => TAR.lines.length > 0;
const officialTariff = () => !!(S.tariffInfo && S.tariffInfo.official);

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
  if (!line(row.code)) e.push('code'); else if (!rated(row.code)) e.push('rates');
  ['freight', 'ins', 'lc', 'cnf', 'transport', 'other'].forEach(k => { if (!(row[k] >= 0)) e.push(k); });
  if (row.aval < 0) e.push('aval');
  if (row.aval > 0 && !(row.arate > 0)) e.push('arate');
  return e;
}
/* Assessment value: quantity x assessed price x assessment rate, or the CIF value
   when no assessed price is given. Duty is counted on it, with nothing added.
   A sheet row carries no charges of its own: pass its share of the import costs.
   An invoice keeps the share it was made with, on its rows. Invoices made before
   the assessment rate existed have none, and keep the sums they were made with. */
function calcRow(row, code, share) {
  const ln = rated(code || row.code), old = share === undefined && !(row.arate > 0);
  if (!ln || rowErrors(row).some(x => x !== 'rates' && x !== 'code' && !(old && x === 'arate'))) return null;
  const v = row.qty * row.price;
  const cif = row.term === 'FOB' ? v + row.freight + row.ins : row.term === 'CFR' ? v + row.ins : v;
  const cifB = r2(cif * row.rate), assessed = row.aval > 0;
  const av = old ? r2(Math.max(cifB, assessed ? r2(row.qty * row.aval * 1.01 * row.rate) : 0) * 1.01)
    : assessed ? r2(row.qty * row.aval * row.arate) : cifB;
  const d = duty(av, ln.r);
  const charges = share === undefined ? r2(row.lc + row.cnf + row.transport + row.other) : share;
  const landed = r2(cifB + d.tot + charges);
  return Object.assign({ cif: r2(cif), cifB, assessed, av, charges, landed, pp: r2(landed / row.qty) }, d);
}
/* ---------- costs of the whole import ----------
   LC, C&F, transport and other costs are paid once per import, so they sit on the
   sheet. For the cost per piece each product takes a share by its goods value. */
const COST_KEYS = ['lc', 'cnf', 'transport', 'other'];
const defaultCosts = () => ({ lc: 0, cnf: S.settings.cnf || 0, transport: S.settings.transport || 0, other: 0, items: [] });
const sheetCosts = () => S.sheet.costs || defaultCosts();
const costSum = c => r2(COST_KEYS.map(k => c[k]).concat(c.items.map(x => x.amt)).reduce((a, v) => a + (v > 0 ? v : 0), 0));
function costShares() {
  const total = costSum(sheetCosts()), m = new Map();
  const ok = S.rows.map(r => ({ id: r.id, c: calcRow(r, undefined, 0) })).filter(x => x.c);
  const goods = ok.reduce((a, x) => a + x.c.cifB, 0);
  let left = total;
  ok.forEach((x, i) => { const v = i === ok.length - 1 ? r2(left) : r2(total * x.c.cifB / goods); left -= v; m.set(x.id, v); });
  return m;
}
const calcSheetRow = (r, code, shares = costShares()) => calcRow(r, code, shares.get(r.id) || 0);
/* sheet rows for an invoice, each with its share */
const rowsWithShares = () => { const sh = costShares(); return normRows(clone(S.rows)).map(r => Object.assign(r, { lc: 0, cnf: 0, transport: 0, other: sh.get(r.id) || 0, arate: r.arate > 0 ? r.arate : r.rate })); };
function totals() {
  const o = { cifB: 0, av: 0, tot: 0, charges: costSum(sheetCosts()), landed: 0, bad: 0 };
  if (!S.rows.length) o.charges = 0;
  S.rows.forEach(r => { const c = calcRow(r, undefined, 0); if (!c) { o.bad++; return; } o.cifB += c.cifB; o.av += c.av; o.tot += c.tot; });
  o.landed = o.cifB + o.tot + o.charges;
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
  const ln = line(code); const inf = S.info[code];
  const d = $('#drawer');
  d.innerHTML = `<div class="dh"><div><div class="small muted">${t('sources')}</div><h3 class="code">${esc(code)}</h3></div><button class="btn ghost icon" data-a="closeDrawer" aria-label="${t('close')}">${I('x')}</button></div>
  <div class="db">
    ${ln ? `<p class="small muted">${esc(L(ln.d))}</p>` : ''}
    <div class="src"><div class="k">${t('srcTariff')}</div>${ln ? `<div class="small">${statusBadge(ln)}</div>
      <div class="rates">${rateChips(ln.r)}</div>` : `<div class="muted">${t('codeNotFound')}</div>`}
      ${ln && ln.src === 'tariff' ? `<div class="small muted">${esc(tariffLabel())}</div>` : ''}
      ${ln ? `<div class="row" style="margin-top:4px"><button class="btn pri sm" data-a="useCode" data-code="${esc(code)}">${I('calc')} ${t('useInCosting')}</button><button class="btn sec sm" data-a="setRates" data-code="${esc(code)}">${t(hasRates(ln.r) ? 'editRates' : 'setRates')}</button></div>` : ''}
      <div class="chk2">${t('whatCheck')}: ${t('srcTariffChk')}</div>
      <a href="${D.SRC.tariff}" target="_blank" rel="noopener">${t('openNbr')} ${I('ext').replace('<svg', '<svg width="14" height="14"')}</a></div>
    ${valueBox(code)}
    ${(TAR.bySub.get(code) || []).length ? `<div class="src"><div class="k">${t('pickLine')}</div>${nearChips(TAR.bySub.get(code).map(l => l.code))}</div>` : ''}
    ${inf ? `<div class="src"><div class="k">${t('srcNotes')}</div><div>${esc(L(inf.note || ['', '']) || t('noNotes'))}</div>
      ${inf.check && L(inf.check) ? `<div class="chk2">${t('whatCheck')}: ${esc(L(inf.check))}</div>` : ''}
      <a href="${D.SRC.customs}" target="_blank" rel="noopener">${t('openCustoms')}</a></div>
    <div class="src"><div class="k">${t('srcWco')}</div>${inf.wco && L(inf.wco) ? `<blockquote>${esc(L(inf.wco))}</blockquote>
      <div class="small muted">${t('wcoParaphrase')}</div>` : ''}
      <a href="${D.SRC.wco}" target="_blank" rel="noopener">${t('openWco')}</a></div>` : `<div class="src"><div class="k">${t('srcNotes')}</div><div class="muted">${t('noNotes')}</div></div>`}
    ${inf ? `<div class="small muted">${t('aiNotesNote')}</div>` : ''}
    <div class="disc">${I('info')}<span>${rateNote()}</span></div>
  </div>`;
  d.classList.add('on'); $('#dscrim').classList.add('on');
  d.querySelector('button').focus();
}
function tariffLabel() { return S.tariffInfo ? S.tariffInfo.label + (S.tariffInfo.fiscalYear ? ' · ' + S.tariffInfo.fiscalYear : '') : ''; }
function rateNote() { return officialTariff() ? t('officialRatesNote') + ' ' + tariffLabel() + '.' : hasTariff() ? t('unofficialRates') + ' ' + tariffLabel() + '.' : t('noOfficial'); }
/* says how far a code is verified */
function statusBadge(ln) {
  const a = ln.src === 'tariff' ? `<span class="badge ok">${t('inTariff')}</span>` : `<span class="badge">${t('sixVerified')}</span>`;
  return a + (ln.own ? ` <span class="badge or">${t('yourRates')}</span>` : '');
}
const nearChips = codes => `<div class="chips">${codes.map(c => { const l = line(c); return `<button class="chip code" data-a="sources" data-code="${esc(c)}" title="${esc(l ? L(l.d) : '')}">${esc(c)}</button>`; }).join('')}</div>`;
/* ---------- customs values ---------- */
const perKg = v => `৳${v >= 100 ? nf0.format(v) : bdt(v)}`;
const monthName = m => { const [y, mo] = m.split('-').map(Number); return new Date(y, mo - 1, 1).toLocaleDateString(bn() ? 'bn-BD' : 'en-GB', { month: 'short', year: 'numeric' }); };
const minText = m => (typeof m.usd === 'number' ? `$${m.usd.toFixed(2)}/${m.unit}` : m.usd);
function minRange(code) {
  const mv = minValues(code); if (!mv.length) return '';
  const n = mv.filter(m => typeof m.usd === 'number'), units = new Set(n.map(m => m.unit));
  if (units.size !== 1) return `${mv.length} ${t('minLines')}`;
  const v = n.map(m => m.usd), lo = Math.min(...v), hi = Math.max(...v);
  return `$${lo.toFixed(2)}${hi > lo ? '–' + hi.toFixed(2) : ''}/${n[0].unit}`;
}
/* one or two short rows for cards and lists */
function valueRows(code) {
  const a = assessedOf(code), x = a && (a.c || a.b), min = minRange(code);
  if (!x && !min) return '';
  return `<div class="cval small">${x ? `<div><span>${t(a.c ? 'assessedAvg' : 'assessedAvgBond')}</span><b class="num">${perKg(x[0])}/kg</b></div>` : ''}${min ? `<div><span>${t('minValue')}</span><b class="num">${esc(min)}</b></div>` : ''}</div>`;
}
function valueBox(code) {
  if (!window.DD_ASSESSED || code.length < 10) return '';
  const a = assessedOf(code), mv = minValues(code);
  const one = (x, label) => (x ? `<div class="cvb"><div class="small muted">${t(label)}</div>
      <div><b class="num cvn">${perKg(x[0])}</b> <span class="small muted">/kg · ≈ ${usd(x[0] / S.settings.rate)}</span></div>
      <div class="small">${t('monthRange')}: <span class="num">${perKg(x[1])} – ${perKg(x[2])}</span> · ${t('latest')} (${monthName(x[4])}): <span class="num">${perKg(x[3])}</span></div>
      ${x[6] > 2 ? `<div class="small">${t('overInvoice').replace('{n}', x[6])}</div>` : ''}</div>` : '');
  const m = window.DD_ASSESSED.months.c;
  return `<div class="src"><div class="k">${t('customsValue')}</div>
    ${a ? one(a.c, 'assessedCom') + one(a.b, 'assessedBond') : `<div class="muted">${t('noAssessed')}</div>`}
    <div class="cvb"><div class="small muted">${t('minValueSro')}</div>${mv.length ? `<table class="dtab"><tbody>${mv.map(v => `<tr><td>${esc(v.goods)}</td><td class="n${typeof v.usd === 'number' ? '' : ' rule'}">${esc(minText(v))}</td></tr>`).join('')}</tbody></table>` : `<div class="small">${t('noMin')}</div>`}</div>
    <div class="chk2">${t('whatCheck')}: ${t('valueChk')}</div>
    <div class="small muted">${t('valueSrc')} ${monthName(m[0])} – ${monthName(m[m.length - 1])} (${m.length} ${t('monthsN')})</div>
    <div class="row small" style="gap:14px"><a href="${D.SRC.statements}" target="_blank" rel="noopener">${t('openStatements')}</a><a href="${D.SRC.minValue}" target="_blank" rel="noopener">${t('openMinSro')}</a></div></div>`;
}
function closeDrawer() { $('#drawer').classList.remove('on'); $('#dscrim').classList.remove('on'); }
const rateChips = (r, old) => ['CD', 'SD', 'RD', 'VAT', 'AIT', 'AT'].map((k, i) => `<span class="rate">${k} ${old && old[i] !== null && r[i] !== null && old[i] !== r[i] ? `<s>${old[i]}%</s> ` : ''}<b>${r[i] === null ? '—' : r[i] + '%'}</b></span>`).join('');

/* ---------- routing ---------- */
const PUBLIC = ['home', 'login', 'signup', 'forgot', 'reset', 'accept'];
const APP = ['dashboard', 'finder', 'compare', 'costing', 'invoice', 'database', 'company', 'team', 'tariff'];
const hashParts = () => { const h = location.hash.replace(/^#/, ''); const i = h.indexOf('?'); return { r: i < 0 ? h : h.slice(0, i), q: new URLSearchParams(i < 0 ? '' : h.slice(i + 1)) }; };
const route = () => { const { r } = hashParts(); return PUBLIC.concat(APP).includes(r) ? r : 'home'; };
const hashParam = k => hashParts().q.get(k) || '';
const go = r => { if (location.hash === '#' + r) render(); else location.hash = r; };

/* load data a view needs once, then paint again */
const LOADING = new Set();
function ensure(key, loader) {
  if (LOADING.has(key)) return;
  LOADING.add(key);
  const r0 = route();
  loader().then(() => { LOADING.delete(key); if (route() === r0) render(); })
    .catch(e => { LOADING.delete(key); if (!(e instanceof API.ApiError && e.status === 401)) toast(errMsg(e), { bad: true }); });
}
function errMsg(e) {
  if (!e) return t('errGeneric');
  if (e.code === 'offline') return t('errOffline');
  if (T['err_' + e.code]) return t('err_' + e.code);
  return e.message || t('errGeneric');
}

function render() {
  if (!S.booted) return;
  let r = route();
  if (APP.includes(r) && !S.auth) { sessionStorage.setItem('dd_next', location.hash); r = 'login'; history.replaceState(null, '', '#login'); }
  if (S.auth && ['login', 'signup', 'forgot'].includes(r)) { r = 'dashboard'; history.replaceState(null, '', '#dashboard'); }
  if (r === 'tariff' && !S.features.admin) { r = 'dashboard'; history.replaceState(null, '', '#dashboard'); }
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
    ${S.features.admin ? `<div class="grp">${t('adminGrp')}</div>${ni(['tariff', 'db'])}` : ''}
    <div class="foot">${esc(S.tariffInfo ? S.tariffInfo.label : '')}${S.tariffInfo && S.tariffInfo.fiscalYear && !S.tariffInfo.label.includes(S.tariffInfo.fiscalYear) ? '<br>' + esc(S.tariffInfo.fiscalYear) : ''}</div>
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
  const all = hasRates(r), d = all ? duty(10000, r) : null;
  return `<table class="dtab"><tbody>
  ${['CD', 'SD', 'RD', 'VAT', 'AIT', 'AT'].map((k, i) => `<tr><td>${t('d_' + k)}</td><td class="n">${r[i] === null ? '—' : r[i] + '%'}</td></tr>`).join('')}
  <tr class="tot"><td>${t('totalIncidence')}</td><td class="n">${d ? pct(d.tti.toFixed(2) * 1) : '—'}</td></tr></tbody></table>`;
}

const isSaved = code => S.saved.some(p => p.code === code);
/* ---------- finder results ----------
   Every figure here is worked out from the tariff and the customs value lists. The
   AI only says which codes the goods can fall under and why. */
const TAXES = ['CD', 'SD', 'RD', 'VAT', 'AIT', 'AT'];
/* total tax in %. AT is not published for some codes: then the total without it, and
   `sure` is false. Codes are ranked with the usual 7.5% in that place. */
function taxOf(code) {
  const ln = line(code); if (!ln || ln.r.slice(0, 5).some(v => v === null)) return null;
  const at = ln.r[5], r = v => ln.r.slice(0, 5).concat(v);
  return { r: ln.r, sure: at !== null, tti: tti(r(at === null ? 0 : at)), rank: tti(r(at === null ? 7.5 : at)) };
}
const avgOf = code => { const a = assessedOf(code); return a && a.c ? a.c[0] : null; };
/* the lower-tax choice: only among codes for the same goods */
function lowestTax(cands) {
  const l = cands.filter(c => !c.other && taxOf(c.code)).map(c => ({ c, t: taxOf(c.code).rank, v: avgOf(c.code) === null ? Infinity : avgOf(c.code) }));
  l.sort((a, b) => (Math.abs(a.t - b.t) > 0.05 ? a.t - b.t : a.v - b.v));
  return l.length > 1 && (l[0].t < l[l.length - 1].t - 0.05) ? l[0].c.code : null;
}
/* all codes taxed alike: the one with the clearly lowest average assessed value */
function lowestValue(cands) {
  const l = cands.filter(c => !c.other && taxOf(c.code) && avgOf(c.code)).map(c => ({ c, t: taxOf(c.code).rank, v: avgOf(c.code) })).sort((a, b) => a.v - b.v);
  return l.length > 1 && l.every(x => Math.abs(x.t - l[0].t) <= 0.05) && l[0].v < l[l.length - 1].v * 0.95 ? l[0].c.code : null;
}
const taxText = x => (x ? pct(Number(x.tti.toFixed(1))) + (x.sure ? '' : ' + AT') : '—');
const LE = v => (v ? L(v) || v[0] || '' : ''); // English when the Bangla is missing
const condText = c => LE(c.cond);
/* why this code costs less or more than the first one, in numbers */
function costNote(code, first) {
  const a = taxOf(code), b = taxOf(first); if (!a || !b || code === first) return '';
  const diff = TAXES.map((k, i) => (a.r[i] !== null && b.r[i] !== null && a.r[i] !== b.r[i] ? `${k} ${a.r[i]}% (${b.r[i]}%)` : '')).filter(Boolean);
  const d = Number((a.rank - b.rank).toFixed(1)), va = avgOf(code), vb = avgOf(first);
  const out = [];
  if (d) out.push(`<span class="${d < 0 ? 'dn' : 'up'}">${t(d < 0 ? 'fx_less' : 'fx_more').replace('{n}', String(Math.abs(d)))}</span>${diff.length ? ' ' + esc(diff.join(', ')) : ''}`);
  else out.push(t('fx_sameTax'));
  if (va && vb && Math.abs(va - vb) / vb > 0.05) out.push(`<span class="${va < vb ? 'dn' : 'up'}">${t(va < vb ? 'fx_valLess' : 'fx_valMore')}</span> ${perKg(va)} (${perKg(vb)})`);
  const ma = minValues(code).length, mb = minValues(first).length;
  if (mb && !ma) out.push(t('fx_noMinHere')); else if (ma && !mb) out.push(t('fx_minHere'));
  return `<span class="hc-vs">${t('fx_vs')} <span class="code">${esc(first)}</span>: ${out.join(' · ')}</span>`;
}
/* One code: a line to compare at a glance, and its full note when opened. */
function resultRow(c, x) {
  const code = c.code, ln = line(code), inf = c.info || {}, tax = taxOf(code), sv = isSaved(code), cond = condText(c), no = x.kind === 'no';
  const own = ln && ln.src === 'tariff' ? shortDesc(code) : '', given = L(c.title || ['', '']);
  const title = !no && given && !(ln && ln.d.includes(given)) ? given : own || (ln ? L(ln.d) : given);
  const a = assessedOf(code), av = a && (a.c || a.b), min = minRange(code), why = LE(inf.why || c.why), diff = LE(inf.diff);
  const sub = no ? why || t('fx_nearP') : x.kind === 'fit' ? cond : cond ? `${t('fx_onlyIf')} ${cond}` : '';
  const open = x.open.has(code), id = 'hd' + code.replace(/\./g, '');
  const part = (k, html) => (html ? `<div class="nt"><dt>${t(k)}</dt><dd>${html}</dd></div>` : '');
  const list = l => (l && l.length ? `<ul>${l.map(q => `<li>${esc(LE(q))}</li>`).join('')}</ul>` : '');
  const near = code.length === 7 ? (TAR.bySub.get(subOf(code)) || []).map(l => l.code).slice(0, 12) : [];
  const official = ln ? L(ln.d) : '';
  return `<article class="rr k-${x.kind} ${x.best ? 'best' : ''} ${x.low ? 'low' : ''}" data-hc="${esc(code)}">
    <button type="button" class="rr-h" data-a="fopen" data-code="${esc(code)}" aria-expanded="${open}" aria-controls="${id}">
      <span class="rr-c"><b class="code">${esc(code)}</b>${x.best ? `<span class="badge navy">${t('bestMatch')}</span>` : ''}${x.low ? `<span class="badge ok">${t('fx_lowest')}</span>` : ''}${x.lowVal ? `<span class="badge ok">${t('fx_lowVal')}</span>` : ''}</span>
      <span class="rr-t"><b>${esc(title)}</b>${sub ? `<span>${esc(sub)}</span>` : ''}</span>
      <span class="rr-x"><b class="num">${taxText(tax)}</b>${tax ? `<i class="rr-bar"><i style="width:${Math.max(3, tax.tti / x.max * 100).toFixed(1)}%"></i></i>` : ''}</span>
      <span class="rr-v num"><small>${t('fx_avg')}</small>${av ? perKg(av[0]) + '/kg' : '—'}</span>
      <span class="rr-i">${I('down')}</span></button>
    <div class="rr-d" id="${id}" ${open ? '' : 'hidden'}>
      <dl class="rr-n">
        ${part(no ? 'fx_whyNot' : 'fx_why', esc(why || (no ? t('fx_nearP') : '')))}
        ${no ? '' : part('fx_mustBe', esc(cond))}
        ${part('fx_diff', esc(diff))}
        ${part('fx_line', official ? `<span class="muted">${esc(official)}</span>` : '')}
        ${!no && x.ref && x.ref !== code ? part('fx_cost', costNote(code, x.ref)) : ''}
        ${no ? '' : part('fx_confirm', list(inf.steps) || (cond ? esc(t('fx_confirmP')) : ''))}
        ${part('docsNeeded', inf.docs && inf.docs.length ? esc(inf.docs.map(LE).join(', ')) : '')}
        ${part('commonMistake', esc(LE(inf.mistake)))}
        ${part('fx_rule', esc(LE(inf.note)))}
      </dl>
      <div class="rr-s">
        ${ln ? `<div class="tx">${TAXES.map((k, i) => `<div title="${esc(t('d_' + k))}"><span>${k}</span><b class="num">${ln.r[i] === null ? '—' : ln.r[i] + '%'}</b></div>`).join('')}<div class="tt"><span>${t('fx_totalTax')}</span><b class="num">${taxText(tax)}</b></div></div>` : ''}
        ${ln && !hasRates(ln.r) ? `<div class="small muted">${t('ratesMissing')} <button class="linkb" data-a="setRates" data-code="${esc(code)}">${t('setRates')}</button></div>` : ''}
        <dl class="vals">${av && !a.c ? `<div><dt>${t('assessedAvgBond')}</dt><dd class="num">${perKg(av[0])}/kg</dd></div>` : ''}${min ? `<div><dt>${t('minValue')}</dt><dd class="num">${esc(min)}</dd></div>` : ''}${typeof c.conf === 'number' ? `<div><dt>${t('confidence')}</dt><dd class="num">${c.conf}%</dd></div>` : ''}${ln && ln.own ? `<div><dt>${t('yourRates')}</dt><dd>${I('check')}</dd></div>` : ''}</dl>
        ${code.length === 7 ? `<div class="small">${near.length ? `${t('pickLine')}<div style="margin-top:8px">${nearChips(near)}</div>` : t('lastTwo') + ` <a href="${D.SRC.tariff}" target="_blank" rel="noopener">${t('openNbr')}</a>`}</div>` : ''}
        <div class="rr-a">${ln && !no ? `<button class="btn ${x.kind === 'fit' ? 'pri' : 'sec'} sm" data-a="useCode" data-code="${esc(code)}">${I('calc')} ${t('useInCosting')}</button>` : ''}
          ${no ? '' : `<button class="btn ghost sm" data-a="save" data-code="${esc(code)}" aria-pressed="${sv}">${I(sv ? 'saved' : 'save')} ${sv ? t('saved') : t('save')}</button>`}
          <button class="btn ghost sm" data-a="sources" data-code="${esc(code)}">${I('book')} ${t('sources')}</button></div>
        ${c.checked ? `<span class="small muted hc-c" title="${esc(t('fx_checkedP'))}">${I('shield')} ${t('fx_checked')}</span>` : ''}
      </div></div>
  </article>`;
}
/* All codes in one table: what fits, what fits on a condition, and the close codes
   that do not apply, which can be compared but not used. */
function resultList(cands, sort, avoid = []) {
  const f = S.finder, low = lowestTax(cands), lowV = low ? null : lowestValue(cands);
  const max = Math.max(1, ...cands.concat(avoid).map(c => { const x = taxOf(c.code); return x ? x.tti : 0; }));
  const fit = cands.filter(c => c.verdict === 'fits'), rest = cands.filter(c => c.verdict !== 'fits'), first = cands[0].code;
  // the first code is set against the next one, all others against the first
  const next = (cands[1] || avoid[0] || {}).code, open = f.open || new Set([first]);
  const row = kind => c => resultRow(c, { kind, best: fit.length > 0 && c === fit[0], low: c.code === low, lowVal: c.code === lowV, max, open, ref: c.code === first ? next : first });
  const kindOf = c => (c.verdict === 'fits' ? 'fit' : 'if');
  const band = (k, p, cls) => `<div class="rb ${cls}"><b>${t(k)}</b><span>${t(p)}</span></div>`;
  const plain = !rest.some(c => condText(c)); // a typed code, or word matches: nothing to sort into groups
  const rank = c => (taxOf(c.code) || { rank: 1e9 }).rank;
  const main = sort === 'tax' ? cands.slice().sort((a, b) => !!a.other - !!b.other || rank(a) - rank(b)).map(c => row(kindOf(c))(c)).join('')
    : `${fit.length ? band('fx_fitH', 'fx_fitP', 'b-fit') + fit.map(row('fit')).join('') : ''}${rest.length ? (plain ? '' : band(fit.length ? 'fx_ifH' : 'fx_pickH', fit.length ? 'fx_ifP' : 'fx_pickP', 'b-if')) + rest.map(row('if')).join('') : ''}`;
  return `<section class="card rt"><div class="rh" aria-hidden="true"><span>${t('fx_colCode')}</span><span>${t('fx_colWhat')}</span><span>${t('fx_totalTax')}</span><span>${t('fx_avg')}</span><span></span></div>
    ${main}${avoid.length ? band('fx_nearH', 'fx_nearHP', 'b-no') + avoid.map(row('no')).join('') : ''}</section>`;
}

/* ---------- views ---------- */
const V = {};

/* ---------- charts and motion helpers ---------- */
const PART_COL = { goods: '#CFDCE0', CD: '#0F4A5E', RD: '#2F7E95', SD: '#7FB2C2', VAT: '#E8B24A', AIT: '#B98A2E', AT: '#F1D79A', charges: '#E2DDCE' };
const PART_KEYS = ['goods', 'CD', 'RD', 'SD', 'VAT', 'AIT', 'AT', 'charges'];
function shipmentParts(cifUsd, code, rate, charges, lk = line) {
  const cifB = r2(cifUsd * rate), d = duty(cifB, lk(code).r);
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
  const top = Math.max(...series.flatMap(s => s.vals));
  const max = top <= 0 ? 1 : top < 5 ? Math.ceil(top) : Math.ceil(top / 20) * 20;
  const x = i => pl + i * (W - pl - pr) / (labels.length - 1), y = v => pt + (1 - v / max) * (H - pt - pb);
  const grid = [0, .25, .5, .75, 1].map(f => `<line x1="${pl}" x2="${W - pr}" y1="${y(max * f)}" y2="${y(max * f)}" stroke="var(--line)"/><text x="${pl - 8}" y="${y(max * f) + 4}" text-anchor="end" class="ax">${max < 20 ? String(+(max * f).toFixed(2)) : Math.round(max * f)}</text>`).join('');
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
  const ex = shipmentParts(8400, '8539.52.00', rate, 35000, lineS);
  const cmp = ['8708.30.00', '6813.81.00'].map(code => ({ code, sp: shipmentParts(8169, code, rate, 0, lineS) }));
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
      <div><h4>${t('references')}</h4><a href="${D.SRC.tariff}" target="_blank" rel="noopener">NBR</a><a href="${D.SRC.customs}" target="_blank" rel="noopener">Bangladesh Customs</a><a href="${D.SRC.wco}" target="_blank" rel="noopener">WCO</a></div>
      <div><h4>${t('company')}</h4><a href="#login">${t('logIn')}</a><a href="#signup">${t('createAcc')}</a></div>
    </div>
    <p class="small muted legal">${t('footLegal')}</p>
  </div></footer>`;
};

const authWrap = form => {
  const ex = shipmentParts(8400, '8539.52.00', S.settings.rate, 0, lineS);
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
    <label class="f">${t('email')}<input id="le" type="email" autocomplete="email"></label>
    <label class="f"><span class="row" style="justify-content:space-between">${t('password')}<a href="#forgot" style="font-weight:600">${t('forgot')}</a></span><input id="lp" type="password" autocomplete="current-password"></label>
    <div class="ferr" id="lerr" role="alert"></div>
    <button class="btn pri" type="submit" id="lbtn">${t('logIn')}</button>
  </form>
  <p class="muted">${t('noAcc')} <a href="#signup">${t('createAcc')}</a></p>
  <p class="small muted">${t('staffJoinNote')}</p>`);

V.signup = () => authWrap(`
  <div><h1 style="font-size:32px">${t('createAcc')}</h1><p class="muted" style="margin-top:6px">${t('signupSub')}</p></div>
  <form data-form="signup" novalidate style="display:grid;gap:14px">
    <div class="grid2"><label class="f">${t('fullName')}<input id="sn" autocomplete="name"></label><label class="f">${t('companyName')}<input id="sc" autocomplete="organization"></label></div>
    <label class="f">${t('email')}<input id="se" type="email" autocomplete="email"></label>
    <label class="f">${t('mobile')}<input id="sm" type="tel" autocomplete="tel" placeholder="01XXXXXXXXX"></label>
    <label class="f">${t('password')}<span class="hint">${t('pwHint')}</span><input id="sp" type="password" autocomplete="new-password"></label>
    <label class="chk"><input id="sa" type="checkbox"> ${t('agree')}</label>
    <div class="ferr" id="serr" role="alert"></div>
    <button class="btn pri" type="submit" id="sbtn">${t('createAcc')}</button>
  </form>
  <p class="muted">${t('haveAcc')} <a href="#login">${t('logIn')}</a></p>`);

V.forgot = () => authWrap(`
  <div id="fwrap" style="display:grid;gap:18px">
  <div><h1 style="font-size:32px">${t('resetH')}</h1><p class="muted" style="margin-top:6px">${t('resetSub')}</p></div>
  <form data-form="forgot" novalidate style="display:grid;gap:14px">
    <label class="f">${t('email')}<input id="fe" type="email" autocomplete="email"></label>
    <div class="ferr" id="ferr" role="alert"></div>
    <button class="btn pri" type="submit" id="fbtn">${t('sendLink')}</button>
  </form></div>
  <p><a href="#login">← ${t('backLogin')}</a></p>`);

V.reset = () => authWrap(`
  <div><h1 style="font-size:32px">${t('newPwH')}</h1><p class="muted" style="margin-top:6px">${t('newPwSub')}</p></div>
  <form data-form="reset" novalidate style="display:grid;gap:14px">
    <label class="f">${t('newPassword')}<span class="hint">${t('pwHint')}</span><input id="rp" type="password" autocomplete="new-password"></label>
    <div class="ferr" id="rerr" role="alert"></div>
    <button class="btn pri" type="submit" id="rbtn">${t('savePw')}</button>
  </form>
  <p><a href="#login">← ${t('backLogin')}</a></p>`);

let INVITE = { token: '', info: null, err: '' };
V.accept = () => {
  const tok = hashParam('t');
  if (INVITE.token !== tok) { INVITE = { token: tok, info: null, err: '' }; API.get('/auth/invite?t=' + encodeURIComponent(tok)).then(d => { INVITE.info = d; render(); }).catch(e => { INVITE.err = errMsg(e); render(); }); }
  const i = INVITE.info;
  return authWrap(INVITE.err ? `<div class="card pad" style="display:grid;gap:10px"><span style="color:var(--bad)">${I('alert').replace('<svg', '<svg width="32" height="32"')}</span><h2>${t('inviteBadH')}</h2><p class="muted">${esc(INVITE.err)}</p><a class="btn sec" href="#login">${t('logIn')}</a></div>`
    : !i ? `<div class="sk" style="height:220px;border-radius:20px"></div>` : `
  <div><h1 style="font-size:32px">${t('joinH')} ${esc(i.company)}</h1><p class="muted" style="margin-top:6px">${t('joinSub')} <b>${esc(i.email)}</b> · ${t(i.role)}</p></div>
  <form data-form="accept" novalidate style="display:grid;gap:14px">
    <label class="f">${t('fullName')}<input id="an" autocomplete="name" value="${esc(i.name)}"></label>
    <label class="f">${t('password')}<span class="hint">${t('pwHint')}</span><input id="ap" type="password" autocomplete="new-password"></label>
    <div class="ferr" id="aerr" role="alert"></div>
    <button class="btn pri" type="submit" id="abtn">${t('joinBtn')}</button>
  </form>`);
};

const skList = () => '<div style="display:grid;gap:8px;padding:12px">' + '<div class="sk" style="height:44px;border-radius:12px"></div>'.repeat(3) + '</div>';
const emptyRow = msg => `<div class="empty" style="padding:24px"><p class="small">${esc(msg)}</p></div>`;
function whenStr(iso) {
  if (!iso) return '';
  const d = new Date(iso), now = new Date();
  const day = x => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((day(now) - day(d)) / 86400000);
  const hm = d.toLocaleTimeString(bn() ? 'bn-BD' : 'en-GB', { hour: '2-digit', minute: '2-digit' });
  if (diff === 0) return t('today') + ', ' + hm;
  if (diff === 1) return t('yesterday');
  return d.toLocaleDateString(bn() ? 'bn-BD' : 'en-GB', { day: 'numeric', month: 'short', year: d.getFullYear() === now.getFullYear() ? undefined : 'numeric' });
}
function changeText(old, cur) {
  const k = ['CD', 'SD', 'RD', 'VAT', 'AIT', 'AT'];
  return k.map((n, i) => (old && old[i] !== null && cur[i] !== null && Number(old[i]) !== Number(cur[i]) ? `${n} ${old[i]}% → ${cur[i]}%` : '')).filter(Boolean).join(', ');
}
function loadDash() {
  if (!S.dash) ensure('dash', () => API.get('/dashboard').then(d => { S.dash = d; }));
  if (!S.recent) ensure('recent', () => API.get('/hs/recent').then(d => { S.recent = d.searches; }));
  if (!S.sheets) ensure('sheets', () => API.get('/costings').then(d => { S.sheets = d.costings; }));
}
V.dashboard = () => {
  loadDash();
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
        <div class="list">${!S.recent ? skList() : S.recent.length ? S.recent.slice(0, 5).map(s => `<button class="li" data-a="openSearch" data-id="${s.id}">${thumb(s.thumb || 'box')}<div class="grow"><div class="t">${esc(s.product ? L(s.product) || s.query.desc : s.query.desc)}</div><div class="small muted">${esc(whenStr(s.createdAt))}${s.by ? ' · ' + esc(s.by) : ''}</div></div>${s.code ? `<span class="code">${esc(s.code)}</span>${s.conf ? `<span class="badge ${s.conf >= 75 ? 'ok' : ''}">${s.conf}%</span>` : ''}` : ''}</button>`).join('') : emptyRow(t('noSearches'))}</div></section>
      <section class="card"><div class="card-h"><h3>${t('recentCostings')}</h3><a href="#costing" class="small">${t('openSheet')}</a></div>
        <div class="list">${!S.sheets ? skList() : S.sheets.length ? S.sheets.slice(0, 5).map(c => `<button class="li" data-a="openSheet" data-id="${c.id}"><span class="thumb">${I('calc')}</span><div class="grow"><div class="t">${esc(c.name)}</div><div class="small muted">${c.items} ${t('items')} · ${esc(whenStr(c.updatedAt))}${c.by ? ' · ' + esc(c.by) : ''}</div></div><b class="num">${tk(c.total)}</b></button>`).join('') : emptyRow(t('noSheets'))}</div></section>
    </div>
    <div style="display:grid;gap:20px;align-content:start">
      <section class="card"><div class="card-h"><h3>${t('savedProducts')}</h3><span class="badge">${S.saved.length}</span></div>
        <div class="list">${S.saved.length ? S.saved.map(p => { const ln = line(p.code); return `<button class="li" data-a="sources" data-code="${esc(p.code)}">${thumb(p.img || 'box')}<div class="grow"><div class="t">${esc(p.name || (ln ? L(ln.d) : p.code))}</div><div class="small muted code">${esc(p.code)}</div></div>${ln && hasRates(ln.r) ? `<span class="small muted">${t('tti')} ${pct(tti(ln.r).toFixed(1) * 1)}</span>` : ''}</button>`; }).join('') : `<div class="empty" style="padding:28px"><p class="small">${t('noSaved')}</p></div>`}</div></section>
      <section class="card"><div class="card-h"><h3>${t('tariffUpdates')}</h3>${officialTariff() ? `<span class="badge or">${t('budget')}</span>` : ''}</div>
        <div class="list">${!S.dash ? skList() : S.dash.updates.length ? S.dash.updates.map(u2 => `<a class="li" href="#database" data-a="dbChanged"><div class="grow"><div class="t" style="white-space:normal">${esc(L(u2.d))}</div><div class="small muted"><span class="code">${esc(u2.code)}</span> · ${esc(changeText(u2.p, u2.r))}</div></div>${I('arrow').replace('<svg', '<svg width="18" height="18"')}</a>`).join('') : emptyRow(t(hasTariff() ? 'noUpdates' : 'noOfficialShort'))}</div></section>
    </div>
  </div>`;
};

function dashCharts() {
  const tt = totals();
  const comp = { goods: 0, CD: 0, RD: 0, SD: 0, VAT: 0, AIT: 0, AT: 0, charges: 0 };
  comp.charges = tt.charges;
  S.rows.forEach(r => { const c = calcRow(r, undefined, 0); if (!c) return; comp.goods += c.cifB; ['CD', 'RD', 'SD', 'VAT', 'AIT', 'AT'].forEach(k => { comp[k] += c[k]; }); });
  const parts = PART_KEYS.map(k => ({ k, c: PART_COL[k], v: r2(comp[k]) }));
  const avgTti = tt.av ? tt.tot / tt.av * 100 : 0;
  const now = new Date();
  const mk = Array.from({ length: 6 }, (_, i) => new Date(now.getFullYear(), now.getMonth() - 5 + i, 1));
  const months = mk.map(d => d.toLocaleDateString(bn() ? 'bn-BD' : 'en-GB', { month: 'short' }));
  const tr = S.dash ? S.dash.trend : [];
  const val = (d, k) => { const key = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'); const x = tr.find(y => y.month === key); return x ? Math.round(x[k] / 1000) / 100 : 0; };
  const hasTrend = tr.some(x => x.landed > 0);
  return `<div class="kpis">
    <div class="card kpi"><span class="small muted">${t('kLanded')}</span><b class="num" data-count="${tt.landed}" data-fmt="tk">${tk(tt.landed)}</b><span class="small muted">${t('kLandedSub')}</span></div>
    <div class="card kpi"><span class="small muted">${t('dutiesTaxes')}</span><b class="num" data-count="${tt.tot}" data-fmt="tk">${tk(tt.tot)}</b><span class="small muted">${t('kDutySub')}</span></div>
    <div class="card kpi"><span class="small muted">${t('kTti')}</span><b class="num" data-count="${avgTti.toFixed(2)}" data-fmt="pct">${avgTti.toFixed(1)}%</b><span class="small muted">${t('kTtiSub')}</span></div>
    <div class="card kpi"><span class="small muted">${t('kRows')}</span><b class="num" data-count="${S.rows.length}" data-fmt="int">${S.rows.length}</b><span class="small muted">${t('kRowsSub')}</span></div>
  </div>
  <div class="charts2">
    <section class="card pad"><div class="row" style="justify-content:space-between;margin-bottom:10px"><h3>${t('trendH')}</h3><span class="badge">${t('fromSheets')}</span></div>
      ${!S.dash ? '<div class="sk" style="height:230px;border-radius:14px"></div>' : hasTrend ? areaChart(months, [{ name: t('landedCost'), c: '#0F4A5E', vals: mk.map(d => val(d, 'landed')) }, { name: t('dutiesTaxes'), c: '#E8B24A', vals: mk.map(d => val(d, 'duty')) }], t('lakh')) : `<div class="empty" style="padding:40px 12px"><p class="small">${t('noTrend')}</p></div>`}
      <p class="small muted" style="margin-top:4px">${t('lakhNote')}</p></section>
    <section class="card pad"><h3 style="margin-bottom:14px">${t('whereH')}</h3>
      ${tt.landed ? `<div class="mix"><div class="mixtop"><b class="num">${(tt.tot / tt.landed * 100).toFixed(1)}%</b><span class="small muted">${t('taxShare')}</span></div>${stackBar(parts, tt.landed)}${partList(parts, tt.landed)}</div>` : `<p class="muted">${t('noRowsP')}</p>`}</section>
  </div>`;
}

const ORIGINS = ['China', 'India', 'Vietnam', 'Thailand', 'Turkey', 'Japan', 'South Korea', 'Malaysia', 'Indonesia', 'Singapore', 'Pakistan', 'UAE', 'USA', 'United Kingdom', 'Germany', 'Italy', 'Other'];
const MAX_PHOTOS = 3;
V.finder = () => {
  const f = S.finder;
  if (!S.recent) ensure('recent', async () => { S.recent = (await API.get('/hs/recent')).searches; });
  const rec = (S.recent || []).filter((r, i, all) => L(r.product || ['', '']) && all.findIndex(q => L(q.product || ['', '']) === L(r.product)) === i).slice(0, 5);
  return pageHead(t('nav_finder'), t('finderSub')) + `
  <section class="card fs ${f.status === 'done' ? 'slim' : ''}" id="drop">
    <label class="sr" for="fdesc">${t('describe')}</label>
    <textarea id="fdesc" data-in="fdesc" rows="2" placeholder="${t('fx_ph')}">${esc(f.desc)}</textarea>
    <div class="fs-p">${f.imgs.map((m, i) => `<div class="fs-i"><img src="${esc(m.url)}" alt="${t('uploaded')} ${i + 1}"><button type="button" data-a="clearImg" data-i="${i}" aria-label="${t('removeImg')}">${I('x')}</button></div>`).join('')}
      ${f.imgs.length < MAX_PHOTOS ? `<button type="button" class="fs-add ${f.imgs.length ? 'mini' : ''}" data-a="pick">${I('image')}<span><b>${t(f.imgs.length ? 'fx_addMore' : 'fx_addPhoto')}</b><small>${t(f.imgs.length ? 'fx_addMoreP' : 'fx_addPhotoP')}</small></span></button>` : ''}</div>
    <input type="file" id="fimg" accept="image/png,image/jpeg,image/webp" multiple hidden>
    <details class="fs-m" ${f.more || f.mat || f.use ? 'open' : ''}><summary>${t('fx_more_')}</summary><div class="grid3">
      <label class="f">${t('material')}<input id="fmat" data-in="fmat" value="${esc(f.mat)}" placeholder="${t('fx_matPh')}"></label>
      <label class="f">${t('use')}<input id="fuse" data-in="fuse" value="${esc(f.use)}" placeholder="${t('fx_usePh')}"></label>
      <label class="f">${t('origin')}<select id="forg" data-ch="forg">${ORIGINS.map(o => `<option ${o === f.origin ? 'selected' : ''}>${o}</option>`).join('')}</select></label></div></details>
    <div class="ferr" id="ferr2" role="alert">${f.status === 'error' ? '' : esc(f.err)}</div>
    <div class="row"><button class="btn pri big" data-a="find" ${f.status === 'loading' ? 'disabled' : ''}>${I('search')} ${t('findCodes')}</button>${f.desc || f.imgs.length || f.result ? `<button class="btn ghost" data-a="clearFinder">${t('clear')}</button>` : ''}</div>
  </section>
  <div id="fres" class="fres">${finderResults()}</div>
  ${f.status === 'idle' ? `<div class="ftry"><div><div class="small muted">${t('trySample')}</div><div class="chips">${D.samples.map(s => `<button class="chip" data-a="sample" data-v="${s.key}">${esc(L(s.label))}</button>`).join('')}</div></div>
    ${rec.length ? `<div><div class="small muted">${t('recentSearches')}</div><div class="chips">${rec.map(r => `<button class="chip" data-a="openSearch" data-id="${esc(r.id)}">${esc(L(r.product))} <span class="code muted">${esc(r.code)}</span></button>`).join('')}</div></div>` : ''}</div>` : ''}`;
};
/* what the AI saw in the photos: the user can put it right in one step */
function seenBox(res) {
  const n = res.seen, f = S.finder; if (!n || !(L(n.product) || n.product[0]) || !(f.imgs.length || f.thumb || (res.query && res.query.hadImage))) return '';
  const src = f.imgs.length ? f.imgs[0].url : f.thumb;
  return `<form class="card seen" data-form="fixSeen" novalidate>${src ? `<img src="${esc(src)}" alt="">` : ''}
    <div class="grow"><div class="small muted">${t('fx_seen')}</div><b>${esc(L(n.product) || n.product[0])}</b>${L(n.details) ? `<div class="small">${esc(L(n.details))}</div>` : ''}${n.sure !== 'high' ? `<div class="small warn">${t('fx_unsure')}</div>` : ''}</div>
    <div class="seen-f"><label class="sr" for="seenFix">${t('fx_wrong')}</label><input id="seenFix" placeholder="${t('fx_wrong')}" autocomplete="off"><button class="btn sec sm" type="submit">${t('fx_again')}</button></div></form>`;
}
/* questions with ready answers: a tap or a word makes the next search exact */
function askBox(res) {
  const f = S.finder, qs = (res.questions || []).map(q => (Array.isArray(q) ? { q, options: [] } : q)); // searches saved earlier have plain questions
  if (!qs.length) return '';
  return `<form class="card ask" data-form="answers" novalidate><h3>${t('fx_askH')}</h3>
    ${qs.map((q, i) => `<fieldset><legend>${esc(LE(q.q))}</legend>${q.options.length ? `<div class="chips">${q.options.map((o, k) => `<button type="button" class="chip ${f.ans[i] === k ? 'on' : ''}" data-a="answer" data-q="${i}" data-k="${k}" aria-pressed="${f.ans[i] === k}">${esc(LE(o))}</button>`).join('')}</div>` : `<input data-q="${i}" aria-label="${esc(LE(q.q))}">`}</fieldset>`).join('')}
    <div><button class="btn sec sm" type="submit">${I('search')} ${t('fx_again')}</button></div></form>`;
}
function finderResults() {
  const f = S.finder;
  if (f.status === 'idle') return '';
  if (f.status === 'loading') return `<section class="card fload" aria-live="polite"><span class="spin" aria-hidden="true"></span><div><b>${t(f.step > 1 ? 'load2' : f.imgs.length ? 'fx_loadPhoto' : 'load1')}</b><div class="small muted">${t(f.quick ? 'fx_quickP' : 'fx_wait')}</div></div></section>
    ${f.quick ? `<div class="isquick">${resultList(f.quick, 'fit', f.quickNear)}</div>` : '<div class="hcs"><div class="sk" style="height:150px"></div><div class="sk" style="height:150px"></div></div>'}`;
  if (f.status === 'error') return `<section class="card empty">${I('alert')}<h3>${t('errH')}</h3><p>${esc(f.err)}</p><button class="btn sec" data-a="find">${t('retry')}</button></section>`;
  const res = f.result;
  if (!res) return '';
  if (res.status === 'not_a_product' || !res.candidates.length) return `${seenBox(res)}<section class="card empty">${I('search')}<h3>${t('noMatchH')}</h3><p>${t(res.status === 'not_a_product' ? 'notProductP' : 'noMatchP')}</p></section>${askBox(res)}`;
  const cs = res.candidates, comparable = cs.filter(c => line(c.code)).length;
  const how = res.mode === 'keyword' ? `<div class="disc">${I('info')}<span>${t(res.aiError === 'ai_off' ? (isOwner() ? 'kwOffOwner' : 'kwOff') : 'kwBusy')}</span></div>` : '';
  const low = cs.find(c => c.code === lowestTax(cs)), top = cs[0], known = low && top.verdict === 'fits';
  const save = !known ? '' : low === top ? `<div class="lowb">${I('check')}<span><b>${t('fx_bestIsLow')}</b> <span class="code">${esc(low.code)}</span>, ${taxText(taxOf(low.code))}</span></div>`
    : taxOf(top.code) && taxOf(low.code).rank < taxOf(top.code).rank - 0.05 ? `<div class="lowb">${I('scale')}<span><b>${t('fx_lowerH')}</b> <button class="linkb code" data-a="toCode" data-code="${esc(low.code)}">${esc(low.code)}</button>, ${taxText(taxOf(low.code))} (<span class="code">${esc(top.code)}</span>: ${taxText(taxOf(top.code))}). ${condText(low) ? `${t('fx_onlyIf')} ${esc(condText(low))}` : ''}</span></div>` : '';
  return `${seenBox(res)}
    <div class="fr-h"><div><h2>${esc(L(res.product) || f.desc)}</h2><p class="small muted">${cs.length} ${t('possibleCodes')}${f.facts ? ' · ' + esc(f.facts) : ''}</p></div>
      ${cs.length > 1 ? `<div class="row"><div class="seg" role="group" aria-label="${t('fx_sort')}">${[['fit', 'fx_byFit'], ['tax', 'fx_byTax']].map(([k, l]) => `<button type="button" data-a="fsort" data-v="${k}" class="${f.sort === k ? 'on' : ''}" aria-pressed="${f.sort === k}">${t(l)}</button>`).join('')}</div>${comparable > 1 ? `<button class="btn ghost sm" data-a="compareSet">${I('scale')} ${t('compareThese')}</button>` : ''}</div>` : ''}</div>
    ${how}${save}
    ${resultList(cs, f.sort, res.avoid || [])}
    ${res.mode === 'ai' ? askBox(res) : ''}
    <p class="small muted fnote">${t('fx_note')} ${rateNote()}</p>`;
}

V.compare = () => {
  const c = S.compare;
  const rate = S.settings.rate;
  const need = c.codes.filter(code => line(code) && !rated(code));
  const rows = c.codes.filter(code => rated(code)).map(code => {
    const ln = rated(code);
    const av = r2(c.value * rate);
    const d = duty(av, ln.r);
    const landed = r2(c.value * rate + d.tot);
    return { code, ln, av, d, landed, pp: c.qty > 0 ? landed / c.qty : 0 };
  });
  const valid = c.value > 0 && c.qty > 0 && rows.length > 0;
  const max = Math.max(...rows.map(r => r.landed));
  const best = Math.min(...rows.map(r => r.landed));
  return pageHead(t('nav_compare'), t('compareSub'), `<button class="btn sec" data-a="go" data-v="finder">${I('search')} ${t('newSearch')}</button>`) + `
  <section class="card pad" style="margin-bottom:20px">
    <div class="grid3" style="align-items:end">
      <label class="f">${t('shipValue')}<input id="cv" type="number" min="0" step="0.01" data-in="cv" value="${c.value}" class="${c.value > 0 ? '' : 'err'}"></label>
      <label class="f">${t('qty')}<input id="cq" type="number" min="0" step="1" data-in="cq" value="${c.qty}" class="${c.qty > 0 ? '' : 'err'}"></label>
      <div class="small muted">${t('rateUsed')}: <b class="num">${bdt(rate)}</b> BDT/USD</div>
    </div>
    <form data-form="addCmp" class="row" style="margin-top:14px;gap:8px" novalidate>
      ${rows.map(r => r.code).concat(need).map(code => `<span class="chip code" style="display:inline-flex;align-items:center;gap:6px">${esc(code)}<button type="button" class="btn ghost" style="min-height:0;padding:0 2px" data-a="rmCmp" data-code="${esc(code)}" aria-label="${t('remove')} ${esc(code)}">${I('x').replace('<svg', '<svg width="14" height="14"')}</button></span>`).join('')}
      <label class="sr" for="cmpAdd">${t('addCode')}</label><input id="cmpAdd" placeholder="${t('addCodePh')}" style="width:180px;min-height:38px" autocomplete="off">
      <button class="btn sec sm" type="submit">${I('plus')} ${t('addCode')}</button>
    </form>
  </section>
  ${need.length ? `<section class="card pad" style="margin-bottom:20px;display:grid;gap:10px"><h3>${t('needRatesH')}</h3><p class="small muted">${t('needRatesP')}</p>${need.map(code => `<div class="needr"><div><b class="code">${esc(code)}</b><div class="small muted">${esc(L(line(code).d))}</div></div><button class="btn sec sm" data-a="setRates" data-code="${esc(code)}">${t('setRates')}</button></div>`).join('')}</section>` : ''}
  ${!rows.length && need.length ? '' : !rows.length ? `<section class="card empty">${I('scale')}<h3>${t('cmpEmptyH')}</h3><p>${t('cmpEmptyP')}</p><a class="btn pri" href="#finder">${t('nav_finder')}</a></section>` : !valid ? `<section class="card empty">${I('alert')}<h3>${t('fixInputs')}</h3><p>${t('fixInputsP')}</p></section>` : `
  <div class="grid2" style="grid-template-columns:repeat(auto-fit,minmax(min(100%,420px),1fr));margin-bottom:20px">
    <section class="card pad"><h3 style="margin-bottom:6px">${t('landedByCode')}</h3><p class="small muted" style="margin-bottom:18px">${t('sameShipment')}</p>
      <div class="bars">${rows.map(r => `<div class="bar ${r.landed === best ? 'best' : ''}"><span class="code small">${r.code}</span><div class="tr"><i style="width:${(r.landed / max * 100).toFixed(1)}%"></i></div><span class="v num small" style="text-align:right"><b>${tk(r.landed)}</b></span></div>`).join('')}</div>
      <div style="display:grid;gap:10px;margin-top:20px"><div class="small muted">${t('mixByCode')}</div>${rows.map(r => { const sp = shipmentParts(c.value, r.code, rate, 0); return `<div class="bar" style="grid-template-columns:110px minmax(0,1fr)"><span class="code small">${r.code}</span>${stackBar(sp.parts, sp.total)}</div>`; }).join('')}
        <div class="legend">${PART_KEYS.filter(k => k !== 'charges').map(k => `<span><span class="sw" style="background:${PART_COL[k]}"></span>${esc(partName(k))}</span>`).join('')}</div></div>
      <p class="small muted" style="margin-top:14px">${I('info').replace('<svg', '<svg width="14" height="14" style="vertical-align:-2px"')} ${t('aitNote')}</p></section>
    <section class="card pad"><h3 style="margin-bottom:12px">${t('whatDiff')}</h3>
      ${rows.map(r => `<div class="row" style="justify-content:space-between;flex-wrap:nowrap;gap:16px;padding:10px 0;border-top:1px solid var(--line)"><div><b class="code">${r.code}</b><div class="small muted">${esc(L(r.ln.d))}</div></div><div style="text-align:right"><b class="num">${tk(r.pp)}</b><div class="small muted">${t('perPiece')}</div>${r.landed === best ? `<span class="badge ok">${t('lowest')}</span>` : `<span class="small" style="color:var(--bad)">+${tk(r.landed - best)}</span>`}</div></div>`).join('')}
    </section>
  </div>
  <div class="tw" style="margin-bottom:28px"><table class="stack">
    <thead><tr><th>${t('hsCode')}</th><th class="n">${t('av')}</th><th class="n">CD</th><th class="n">SD</th><th class="n">RD</th><th class="n">VAT</th><th class="n">AIT</th><th class="n">AT</th><th class="n">${t('totalTax')}</th><th class="n">${t('landedCost')}</th></tr></thead>
    <tbody>${rows.map(r => `<tr><td><b class="code">${r.code}</b></td><td class="n">${bdt(r.av)}</td><td class="n">${bdt(r.d.CD)}</td><td class="n">${bdt(r.d.SD)}</td><td class="n">${bdt(r.d.RD)}</td><td class="n">${bdt(r.d.VAT)}</td><td class="n">${bdt(r.d.AIT)}</td><td class="n">${bdt(r.d.AT)}</td><td class="n"><b>${bdt(r.d.tot)}</b></td><td class="n"><b>${bdt(r.landed)}</b></td></tr>`).join('')}</tbody>
  </table></div>`}
  ${rows.some(r => S.info[r.code] && S.info[r.code].steps) ? `<div class="ph"><div><h2>${t('guideH')}</h2><p>${t('guideSub')}</p></div></div>` : ''}
  <div class="guide">${rows.map(r => { const inf = S.info[r.code]; if (!inf || !inf.steps) return ''; return `<section class="card pad" style="display:grid;gap:16px">
    <div class="row" style="justify-content:space-between"><div><h3 class="code">${r.code}</h3><div class="small muted">${esc(L(r.ln.d))}</div></div><button class="btn ghost sm" data-a="sources" data-code="${r.code}">${I('book')} ${t('sources')}</button></div>
    <div class="grid2" style="grid-template-columns:repeat(auto-fit,minmax(min(100%,300px),1fr));gap:24px">
      <div style="display:grid;gap:12px;align-content:start"><h4>${t('toFallUnder')}</h4>${inf.steps.map((s, i) => `<div class="gstep"><span class="k">${i + 1}</span><div>${esc(L(s))}</div></div>`).join('')}</div>
      <div style="display:grid;gap:14px;align-content:start"><div><h4 style="margin-bottom:6px">${t('docsNeeded')}</h4><ul class="docs">${inf.docs.map(d => `<li>${esc(L(d))}</li>`).join('')}</ul></div>
        <div class="disc">${I('alert')}<span><b>${t('commonMistake')}:</b> ${esc(L(inf.mistake))}</span></div></div>
    </div></section>`; }).join('')}</div>
  <div class="disc" style="margin-top:20px">${I('shield')}<span>${t('legalFrame')}</span></div>`;
};

V.costing = () => `<div class="cs">
  <div class="cs-top"><h1>${t('nav_costing')}</h1>
    <label class="sr" for="sheetName">${t('sheetName')}</label>
    <input id="sheetName" data-in="sheetName" value="${esc(S.sheet.name)}" placeholder="${t('sheetNamePh')}">
    <span class="small muted" id="sstat" aria-live="polite">${sheetStatus()}</span><span class="sp"></span>
    <button class="btn ghost sm" data-a="sheetList">${I('db')} ${t('allSheets')}</button>
    <button class="btn ghost sm" data-a="newSheet">${I('plus')} ${t('newSheet')}</button>
    <button class="btn sec sm" data-a="genInv" data-v="CI" ${S.rows.length ? '' : 'disabled'}>${I('file')} ${t('genInvoice')}</button>
    <button class="btn pri sm" data-a="genInv" data-v="PI" ${S.rows.length ? '' : 'disabled'}>${I('file')} ${t('genPI')}</button></div>
  ${S.rows.length ? `
  <section class="card ctot" id="tots">${totCells()}</section>
  <div id="cost">
    <section class="card clist"><div class="clist-h"><h3>${t('products')}</h3><span class="sp"></span>${rateBox('rate')}${rateBox('arate')}</div>
      <div class="chead" aria-hidden="true"><span></span><span>${t('productName')}</span><span>${t('hsCode')}</span><span>${t('qty')}</span><span>${t('s_price')}</span><span>${t('term')}</span><span>${t('s_aval')}</span><span class="n">${t('perPiece')}</span><span></span></div>
      <div id="plist">${S.rows.map((r, i) => prodRow(r, i)).join('')}</div>
      <button class="paddbtn" data-a="addRow">${I('plus')} ${t('addRow')}</button></section>
    <aside class="card cside" id="sidep">${sideBox()}</aside>
    <section class="card impc" id="impc">${importCosts()}</section>
    <details class="small chow"><summary>${t('howCalc')}</summary><p class="muted">${t('calcRule')}</p></details>
  </div>` : `<section class="card empty">${I('calc')}<h3>${t('noRowsH')}</h3><p>${t('noRowsP')}</p><div class="row" style="justify-content:center"><button class="btn pri" data-a="addRow">${I('plus')} ${t('addRow')}</button><a class="btn sec" href="#finder">${t('nav_finder')}</a></div></section>`}</div>`;
/* ---------- products on the sheet ----------
   Every product is one line that is always ready to type in. The HS code or the
   arrow opens the panel under it, with the code comparison. */
const isOpen = r => S.sel === r.id;
/* the rate all products share, or NaN when they differ */
const sheetRate = k => (S.rows.length && S.rows.every(r => r[k] === S.rows[0][k]) ? S.rows[0][k] : NaN);
const numVal = v => (Number.isNaN(v) || v === null || v === undefined ? '' : v);
const rateBox = k => `<label class="crate"><span>${t(k === 'rate' ? 'applyRate' : 'applyArate')}</span><input type="number" inputmode="decimal" step="0.01" min="0" data-allrate="${k}" value="${numVal(sheetRate(k))}" placeholder="${t('rateMixed')}"></label>`;
/* keep the two shared rates and the open product's own rates showing the same numbers */
function syncRates(from) {
  ['rate', 'arate'].forEach(k => { const i = $(`[data-allrate="${k}"]`); if (i && i !== from) { i.value = numVal(sheetRate(k)); i.classList.remove('err'); } });
  const r = S.rows.find(isOpen); if (!r) return;
  ['rate', 'arate'].forEach(k => { const i = $(`#plist [data-k="${k}"]`); if (i && i !== from) i.value = numVal(r[k]); });
}
function setAllRates(k, v, from) {
  const old = Number.isNaN(sheetRate(k)) ? S.rows.map(r => [r, r[k]]) : null;
  S.rows.forEach(r => { r[k] = v; });
  if (old) toast(t('rateApplied'), { undo: () => { old.forEach(([r, x]) => { r[k] = x; }); render(); } });
  syncRates(from);
  S.rows.forEach(r => paintRow(r)); paintTotals(); persist();
}
/* one place for what is paid once per import */
function importCosts() {
  const c = sheetCosts();
  const inp = (attr, v, label) => `<input type="number" min="0" step="0.01" ${attr} value="${v === null || v === undefined || Number.isNaN(v) ? '' : v}" class="${v < 0 ? 'err' : ''}" placeholder="0" aria-label="${esc(label)}">`;
  const f = (k, label) => `<label class="f">${t(label)}${inp(`data-cost="${k}"`, c[k], t(label))}</label>`;
  return `<div class="impc-h"><h3>${t('importCosts')}</h3><span class="small muted">${t('importCostsP')}</span><b class="num" id="impcSum">${tk(costSum(c))}</b></div>
    <div class="impc-g">${SHIP.map(k => { const on = shipRows(k).length > 0; return `<label class="f ship" title="${t('shipTip')}">${t(k === 'freight' ? 'freight' : 'insurance')}<input type="number" inputmode="decimal" min="0" step="0.01" data-ship="${k}" value="${on ? numVal(S.ship[k]) : ''}" placeholder="${on ? '0' : t('inPrice')}" ${on ? '' : 'disabled'}></label>`; }).join('')}${f('lc', 'lcCharge')}${f('cnf', 'cnfCharge')}${f('transport', 'transport')}${f('other', 'otherCost')}</div>
    ${c.items.map((x, i) => `<div class="impc-x"><input data-costname="${i}" value="${esc(x.name)}" maxlength="80" placeholder="${t('costNamePh')}" aria-label="${t('costName')}">${inp(`data-costamt="${i}"`, x.amt, x.name || t('costName'))}<button class="btn ghost icon" data-a="costDel" data-i="${i}" aria-label="${t('delete')} ${esc(x.name)}">${I('trash')}</button></div>`).join('')}
    <div class="row">${c.items.length < 20 ? `<button class="btn sec sm" data-a="costAdd">${I('plus')} ${t('addCost')}</button>` : ''}${S.settings.lcPct > 0 ? `<button class="btn ghost sm" data-a="lcAuto">${t('lcAuto').replace('{p}', S.settings.lcPct)}</button>` : ''}${S.settings.insPct > 0 && shipRows('ins').length ? `<button class="btn ghost sm" data-a="insAuto">${t('insAuto').replace('{p}', S.settings.insPct)}</button>` : ''}<span class="small muted">${t('shipTip')}</span></div>`;
}
function paintShip() { const b = $('#impc'); if (b) b.innerHTML = importCosts(); }
function setCosts(fn) { const c = clone(sheetCosts()); fn(c); S.sheet.costs = c; }
/* a number runs to its new value, so a change is seen where it happens */
const calm = matchMedia('(prefers-reduced-motion:reduce)');
function runTo(el, v) {
  const from = el._v === undefined ? v : el._v; el._v = v; cancelAnimationFrame(el._f);
  if (from === v || calm.matches) { el.textContent = tk(v); return; }
  const t0 = performance.now();
  const step = now => { const p = Math.min(1, (now - t0) / 320); el.textContent = tk(p < 1 ? r2(from + (v - from) * (1 - Math.pow(1 - p, 3))) : v); if (p < 1) el._f = requestAnimationFrame(step); };
  el._f = requestAnimationFrame(step);
}
function paintTotals() {
  const sh = costShares();
  S.rows.forEach(r => {
    const c = calcSheetRow(r, undefined, sh);
    $$(`[data-row="${r.id}"] [data-c]`).forEach(td => { if (c) runTo(td, c[td.dataset.c]); else { cancelAnimationFrame(td._f); td._v = undefined; td.textContent = '—'; } });
    const m = $(`[data-row="${r.id}"] .mixbar`); if (m) MIX.forEach((k, i) => { m.children[i].style.flexGrow = c ? c[k] : 0; });
  });
  const tt = totals();
  $$('#tots [data-t]').forEach(e => runTo(e, tt[e.dataset.t]));
  const bad = $('#totbad'); if (bad) bad.textContent = tt.bad ? tt.bad + ' ' + t('rowsNeedFix') : '';
  const mb = $('#tots .mixbar'); if (mb) MIX.forEach((k, i) => { mb.children[i].style.flexGrow = tt[k]; });
  const sum = $('#impcSum'); if (sum) sum.textContent = tk(costSum(sheetCosts()));
  const o = S.rows.find(isOpen), box = $('#cmp'); if (o && box) box.innerHTML = codeCompare(o, sh);
  paintSide(sh);
}
/* goods, duty and import costs, in one bar */
const MIX = ['cifB', 'tot', 'charges'];
const mixBar = c => `<span class="mixbar" aria-hidden="true">${MIX.map(k => `<i class="m-${k}" style="flex-grow:${c ? c[k] : 0}"></i>`).join('')}</span>`;
function totCells() {
  const tt = totals(), cell = (k, l, hint = '') => `<div class="tc t-${k}" ${hint ? `title="${t(hint)}"` : ''}><span>${MIX.includes(k) ? `<i class="m-${k}"></i>` : ''}${t(l)}</span><b class="num" data-t="${k}">${tk(tt[k])}</b></div>`;
  return `${cell('cifB', 'goodsValue', 'goodsHint')}${cell('av', 'assessTotal', 'assessHint')}${cell('tot', 'dutiesTaxes')}${cell('charges', 'charges')}${cell('landed', 'totalLanded')}${mixBar(tt)}<div class="rowerr" id="totbad">${tt.bad ? tt.bad + ' ' + t('rowsNeedFix') : ''}</div>`;
}
const rowErrText = (r, err) => (!err.length ? '' : err.length === 1 && err[0] === 'rates' ? `<button class="linkb" data-a="setRates" data-code="${esc(r.code)}">${t('setRates')}</button>` : t('fixRow'));
const UNITS = ['pcs', 'm', 'kg', 'set', 'pair', 'carton'];
const TERMS = ['FOB', 'CFR', 'CIF'];
/* ---------- freight and insurance ----------
   Typed once for the import, in dollars, next to LC and C&F. They stay part of the goods
   value (CIF): each product carries its part, split by quantity x price, among the products
   whose term leaves it out of the price. Freight: FOB. Insurance: FOB and CFR. */
const SHIP = ['freight', 'ins'];
const shipUses = (r, k) => (k === 'freight' ? r.term === 'FOB' : r.term !== 'CIF');
const shipRows = k => S.rows.filter(r => shipUses(r, k));
function readShip() {
  S.rows.forEach(r => SHIP.forEach(k => { if (!(r[k] >= 0)) r[k] = 0; }));
  S.ship = {};
  SHIP.forEach(k => { const on = shipRows(k); S.ship[k] = r2((on.length ? on : S.rows).reduce((a, r) => a + r[k], 0)); });
}
function splitShip() {
  SHIP.forEach(k => {
    const on = shipRows(k), total = S.ship[k] > 0 ? S.ship[k] : 0; if (!on.length) return; // kept as it is until a product needs it
    S.rows.forEach(r => { if (!shipUses(r, k)) r[k] = 0; });
    const w = on.map(r => (r.qty > 0 && r.price > 0 ? r.qty * r.price : 0)), sum = w.reduce((a, v) => a + v, 0);
    const part = on.map((r, i) => r2(sum ? total * w[i] / sum : total / on.length));
    const big = w.indexOf(Math.max(...w)); // the largest takes the rounding cents
    part[big] = r2(part[big] + total - part.reduce((a, v) => a + v, 0));
    on.forEach((r, i) => { r[k] = Math.max(0, part[i]); });
  });
}
/* the part of a tariff description that tells the line apart from its neighbours */
function shortDesc(code) {
  const l = line(code); if (!l) return '';
  const p = L(l.d).split(' › '), last = p.pop();
  if (!p.length || !/^[\s:-]*(others?|অন্যান্য)[\s:.-]*$/i.test(last)) return last;
  const up = p.pop(); return last.replace(/[\s:.-]+$/, '') + ' · ' + (up.length > 70 ? up.slice(0, 68).trim() + '…' : up);
}
const minLow = r => { const m = minValues(r.code).filter(x => minFits(x, r)), c = calcRow(r, undefined, 0); return c && m.length && m.every(x => (c.assessed ? r.aval : c.cif / r.qty) < x.usd * 0.995) ? m : []; };
function rowNote(r) {
  const err = rowErrors(r); if (err.length) return `<span class="rowerr">${rowErrText(r, err)}</span>`;
  const low = minLow(r);
  if (low.length) return `<span class="pwarn">${t('underMin')} ${low.length === 1 ? `<button class="linkb" data-a="useMin" data-r="${r.id}" data-v="${low[0].usd}">${t('useVal')} ${esc(minText(low[0]))}</button>` : `<button class="linkb" data-a="rowOpen" data-r="${r.id}">${t('seeMin')}</button>`}</span>`;
  return `<span class="muted">${esc(shortDesc(r.code))}</span>`;
}
function prodRow(r, i) {
  const c = calcSheetRow(r), open = isOpen(r), err = rowErrors(r);
  const num = (k, label, step = '0.01', more = '') => { return `<label class="pc-${k}"><span class="l">${t(label)}</span><input type="number" inputmode="decimal" class="${err.includes(k) ? 'err' : ''}" data-r="${r.id}" data-k="${k}" value="${numVal(r[k])}" step="${step}" min="0" ${more}></label>`; };
  const val = k => `<b class="num" data-c="${k}">${c ? tk(c[k]) : '—'}</b>`;
  return `<div class="prow ${open ? 'open' : ''} ${r === sideRow() ? 'at' : ''}" data-row="${r.id}"><div class="pgridr">
    <button class="thumbbtn ${err.length ? 'bad' : 'ok'}" data-a="rowImg" data-r="${r.id}" aria-label="${t('rowImage')}" title="${t('rowImage')}">${thumb(r.img)}</button>
    <label class="pc-name"><span class="l">${t('productName')}</span><input class="${err.includes('name') ? 'err' : ''}" data-r="${r.id}" data-k="name" value="${esc(r.name)}" placeholder="${t('productName')}" autocomplete="off"></label>
    <div class="pc-code"><span class="l">${t('hsCode')}</span><button class="codebtn" data-a="rowOpen" data-r="${r.id}" aria-expanded="${open}" title="${t('compareHint')}"><span class="code">${esc(r.code)}</span>${I('scale')}</button></div>
    <div class="pc-qty" data-w="qty"><label class="l" for="q_${r.id}">${t('qty')}</label><span class="joined"><input type="number" inputmode="decimal" id="q_${r.id}" class="${err.includes('qty') ? 'err' : ''}" data-r="${r.id}" data-k="qty" value="${numVal(r.qty)}" step="1" min="0"><select data-r="${r.id}" data-k="unit" aria-label="${t('unit')}">${Array.from(new Set(UNITS.concat([r.unit]).filter(Boolean))).map(u => `<option ${u === r.unit ? 'selected' : ''}>${esc(u)}</option>`).join('')}</select></span></div>
    <div class="pnums">${num('price', 's_price')}
      <label class="pc-term"><span class="l">${t('term')}</span><select data-r="${r.id}" data-k="term">${TERMS.map(u => `<option ${u === r.term ? 'selected' : ''}>${u}</option>`).join('')}</select></label>
      ${num('aval', 's_aval', '0.01', `placeholder="${t('avalPh')}" title="${t('avalTip')}"`)}</div>
    <div class="pres"><span class="r-tot"><small>${t('dutiesTaxes')}</small>${val('tot')}</span><span class="r-landed"><small>${t('landedCost')}</small>${val('landed')}</span><span class="r-pp"><small>${t('perPiece')}</small>${val('pp')}</span></div>
    <button class="prow-x" data-a="rowOpen" data-r="${r.id}" aria-expanded="${open}" aria-label="${t('details')}">${I('down')}</button>
    <div class="pnote small" data-m="note">${rowNote(r)}</div></div>
    ${mixBar(c)}
    ${open ? prodPanel(r, i) : ''}</div>`;
}
/* beside the list: where the money goes for the product being worked on */
const sideRow = () => S.rows.find(r => r.id === S.at) || S.rows.find(isOpen) || S.rows[0];
function sideBox(sh = costShares()) {
  const r = sideRow(); if (!r) return '';
  const c = calcSheetRow(r, undefined, sh);
  const parts = c ? PART_KEYS.map(k => ({ k, c: PART_COL[k], v: k === 'goods' ? c.cifB : c[k] })) : [];
  return `<div><span class="small muted">${t('costOf')}</span><h3>${esc(r.name || '—')}</h3></div>
    ${c ? `<div class="mixtop"><b class="num">${tk(c.pp)}</b><span class="small muted">${t('perPiece')}</span></div>${stackBar(parts, c.landed)}${partList(parts, c.landed)}${rowValue(r, c)}` : `<div class="disc">${I('alert')}<span>${t(rowErrors(r).join() === 'rates' ? 'ratesMissing' : 'fixRow')}</span></div>`}`;
}
function paintSide(sh) {
  const box = $('#sidep'), r = sideRow(); if (box) box.innerHTML = sideBox(sh);
  $$('#plist [data-row]').forEach(x => x.classList.toggle('at', !!r && x.dataset.row === r.id));
}
/* the panel under a product */
function prodPanel(r, i) {
  const err = rowErrors(r);
  const rate = (k, l) => `<label><span class="l">${t(l)}</span><input type="number" inputmode="decimal" step="0.01" min="0" class="${err.includes(k) ? 'err' : ''}" data-r="${r.id}" data-k="${k}" value="${numVal(r[k])}"></label>`;
  return `<div class="ppanel"><div id="cmp">${codeCompare(r)}</div>
    <div class="pfoot"><div class="prates" title="${t('ownRates')}">${rate('rate', 'applyRate')}${rate('arate', 'applyArate')}</div></div>
    <div class="pact">
      <button class="btn ghost sm" data-a="rowDup" data-r="${r.id}">${I('copy')} ${t('duplicate')}</button>
      <button class="btn ghost sm" data-a="rowUp" data-r="${r.id}" ${i === 0 ? 'disabled' : ''} aria-label="${t('moveUp')}" title="${t('moveUp')}">${I('up')}</button>
      <button class="btn ghost sm" data-a="rowDown" data-r="${r.id}" ${i === S.rows.length - 1 ? 'disabled' : ''} aria-label="${t('moveDown')}" title="${t('moveDown')}">${I('down')}</button>
      <span class="sp"></span><button class="btn ghost sm danger" data-a="rowDel" data-r="${r.id}">${I('trash')} ${t('delete')}</button></div></div>`;
}

/* ---------- which HS code: the same product on related lines of the tariff ----------
   Related lines are the codes already tried, what the product name finds, and the same
   heading. The advice goes by what the goods are. A lower cost is shown, never advised. */
const FIT = { strong: 3, good: 2, weak: 1 };
let fitMemo = { q: null, m: null };
function nameFits(name) {
  const q = name.trim().toLowerCase();
  if (fitMemo.q !== q) { const m = new Map(); if (q.length > 1) SX.search(q, { max: 30 }).forEach((h, i) => m.set(h.code, { fit: FIT[h.fit] || 1, score: h.score, i })); fitMemo = { q, m }; }
  return fitMemo.m;
}
const aiKey = r => r.name.trim().toLowerCase();
const AIFIT = new Map(); // product name -> 'busy' | {error} | candidates
const aiOf = r => { const a = AIFIT.get(aiKey(r)); return Array.isArray(a) ? a : []; };
function relatedCodes(r) {
  const fits = nameFits(r.name), ai = aiOf(r), want = new Set(SX.tokens(r.name));
  const words = c => SX.tokens(shortDesc(c)).filter(w => want.has(w)).length;
  const score = c => { const a = ai.find(x => x.code === c), f = fits.get(subOf(c)); return (a ? 1000 + a.conf : 0) + (f ? f.score : 0) + words(c) * 5 + (c.slice(0, 7) === r.code.slice(0, 7) ? 4 : 0); };
  const pool = new Set(ai.map(a => a.code).concat(r.cands));
  fits.forEach((f, sub) => { if (f.fit > 1) (TAR.bySub.get(sub) || []).forEach(l => pool.add(l.code)); });
  allLines().forEach(c => { if (c.slice(0, 4) === r.code.slice(0, 4)) pool.add(c); });
  pool.delete(r.code);
  const list = Array.from(pool).filter(c => rated(c)).map(c => ({ c, s: score(c) })).sort((a, b) => b.s - a.s || (a.c < b.c ? -1 : 1));
  return [r.code].concat(list.slice(0, 5).map(x => x.c));
}
function codeAdvice(r, codes) {
  codes = codes.filter(line);
  const q = c => `<b class="code">${esc(c)}</b> (${esc(shortDesc(c))})`, ai = aiOf(r).filter(a => codes.includes(a.code));
  const say = (k, a, b) => t(k).replace('{a}', () => q(a)).replace('{b}', () => (b ? q(b) : '')).replace('{n}', () => esc(r.name.trim()));
  if (ai.length) {
    const top = ai[0], sure = top.conf >= 60;
    return { by: 'ai', best: sure ? top.code : null, html: `${say(!sure ? 'adUnsure' : top.code === r.code ? 'adKeep' : 'adChange', top.code)} ${esc(L(top.why))}` };
  }
  if (r.name.trim().length < 2) return { by: 'name', best: null, html: t('adName') };
  const fits = nameFits(r.name), f = c => { const x = fits.get(subOf(c)); return x ? x.fit : 0; };
  const top = Math.max(...codes.map(f)), firsts = codes.filter(c => f(c) === top);
  const lead = firsts.map(c => ({ c, s: fits.get(subOf(c)) ? fits.get(subOf(c)).score : 0 })).sort((a, b) => b.s - a.s);
  // the name has to point at one subheading only
  if (top < 2 || (lead[1] && subOf(lead[1].c) !== subOf(lead[0].c) && lead[1].s > lead[0].s * 0.9)) return { by: 'name', best: null, html: codes.length ? say(codes.length > 1 ? 'adUnsure2' : 'adOnly', codes[0], codes[1]) : t('codeNotFound') };
  const same = codes.filter(c => subOf(c) === subOf(lead[0].c));
  if (same.length > 1) return { by: 'name', best: null, html: say('adLines', same[0], same[1]) };
  return { by: 'name', best: lead[0].c, html: say(lead[0].c === r.code ? 'adMatch' : 'adOther', lead[0].c) };
}
/* two codes side by side: the one on the sheet and the one clicked, with everything
   else on the line (quantity, price, rates, share of costs) the same */
const WITH = new Map(); // product id -> the code it is compared with
function codeCompare(r, sh = costShares()) {
  const codes = relatedCodes(r), pick = WITH.get(r.id);
  if (pick && pick !== r.code && !codes.includes(pick) && rated(pick)) codes.push(pick);
  // a product whose own code has no rates gets no share yet: work it out with one that has
  const keep = r.code, any = rated(keep) ? null : codes.find(rated);
  if (any) { r.code = any; sh = costShares(); r.code = keep; }
  const other = pick && pick !== r.code && codes.includes(pick) ? pick : codes[1], ai = AIFIT.get(aiKey(r));
  const ad = codeAdvice(r, codes), A = calcSheetRow(r, undefined, sh), B = other ? calcSheetRow(r, other, sh) : null;
  const fit = c => (ad.best === c ? `<span class="badge ok">${t('bestFit')}</span>` : '');
  const rates = c => (rated(c) ? line(c).r : null), KEY = ['CD', 'SD', 'RD', 'VAT', 'AIT', 'AT'];
  const pc = (c, k) => { const q = rates(c); return q ? `<small>${k === 'tot' ? tti(q).toFixed(1) : q[KEY.indexOf(k)]}%</small>` : ''; };
  const show = KEY.filter(k => [r.code, other].some(c => rates(c) && rates(c)[KEY.indexOf(k)] > 0));
  const diff = k => { if (!A || !B) return ''; const d = r2(B[k] - A[k]); return d ? `<span class="${d > 0 ? 'up' : 'dn'}">${d > 0 ? '+' : '−'}${tk(Math.abs(d))}</span>` : '<span class="muted">=</span>'; };
  const tr = (k, label, cls = '') => `<tr class="${cls}"><th scope="row">${label}</th>${[[r.code, A], [other, B]].map(([c, v]) => `<td class="n">${KEY.includes(k) || k === 'tot' ? pc(c, k) + ' ' : ''}${v ? tk(v[k]) : '—'}</td>`).join('')}<td class="n df">${diff(k)}</td></tr>`;
  const d = A && B ? r2(B.pp - A.pp) : null;
  return `<div class="cmp-h"><h4>${t('cmpH')}</h4><span class="sp"></span>${S.features.ai && r.name.trim().length > 2 && !Array.isArray(ai) ? `<button class="btn sec sm" data-a="askFit" data-r="${r.id}" ${ai === 'busy' ? 'disabled' : ''}>${ai === 'busy' ? t('aiBusy') : t('askAi')}</button>` : ''}<button class="btn ghost sm" data-a="otherCode" data-r="${r.id}">${I('search')} ${t('otherCode')}</button></div>
    <div class="cmp-2"><div class="simil"><span class="l">${t('similar')}</span>${codes.slice(1).map(c => `<button class="simi ${c === other ? 'on' : ''}" data-a="cmpWith" data-r="${r.id}" data-code="${esc(c)}" aria-pressed="${c === other}" title="${esc(L(line(c).d))}"><span><b class="code">${esc(c)}</b>${fit(c)}</span><span class="small">${esc(shortDesc(c))}</span></button>`).join('') || `<p class="small muted">${t('noSimilar')}</p>`}</div>
    ${other ? `<div class="vs2"><table><thead><tr><td></td><th scope="col"><small>${t('current')}</small><b class="code">${esc(r.code)}</b>${fit(r.code)}</th><th scope="col"><small>${t('comparedWith')}</small><b class="code">${esc(other)}</b>${fit(other)}</th><th scope="col" class="df"><small>${t('difference')}</small></th></tr></thead>
      <tbody>${tr('av', t('av'))}${show.map(k => tr(k, k)).join('')}${tr('tot', t('dutiesTaxes'), 'k')}${tr('landed', t('landedCost'), 'k')}${tr('pp', t('perPiece'), 'k big')}</tbody></table>
      <div class="vs2-f"><b>${d === null ? '' : `<span class="code">${esc(other)}</span> ${!d ? t('sameCost') : `<span class="${d > 0 ? 'up' : 'dn'}">${tk(Math.abs(d))} ${t(d > 0 ? 'moreEach' : 'lessEach')}</span>`}`}</b><button class="btn sec sm" data-a="switchCode" data-r="${r.id}" data-code="${esc(other)}">${t('useThisCode')}</button></div></div>` : ''}
    <div class="advice"><span class="badge">${t(ad.by === 'ai' ? 'byAi' : 'byName')}</span><p>${ad.html} ${ad.best && other && ad.best !== other ? t('adOnlyIf').replace('{a}', () => `<b class="code">${esc(other)}</b>`).replace('{d}', () => esc(shortDesc(other))) + ' ' : ''}<span class="muted">${t('adConfirm')}</span></p></div></div>
    ${ai && ai.error ? `<div class="rowerr">${esc(ai.error)}</div>` : ''}`;
}
async function askFit(r) {
  const k = aiKey(r); AIFIT.set(k, 'busy'); paintTotals();
  try {
    const res = await API.post('/hs/find', { desc: r.name.trim(), material: '', use: '', origin: S.finder.origin });
    const got = res.mode === 'keyword' ? [] : res.candidates.filter(c => rated(c.code) && c.info && typeof c.conf === 'number');
    got.forEach(c => { S.info[c.code] = c.info; });
    AIFIT.set(k, got.length ? got.map(c => ({ code: c.code, conf: c.conf, why: c.info.why || ['', ''] })).sort((a, b) => b.conf - a.conf) : { error: t('aiNoFit') });
    persist();
  } catch (e) { AIFIT.set(k, { error: errMsg(e) }); }
  if (route() === 'costing') paintTotals();
}
function paintList() { const l = $('#plist'); if (l) l.innerHTML = S.rows.map((r, i) => prodRow(r, i)).join(''); }
/* everything on a product that is not one of the calculated amounts */
function paintRow(r) {
  const box = $(`[data-row="${r.id}"]`); if (!box) return;
  const err = rowErrors(r), put = (k, h) => { const e = $(`[data-m="${k}"]`, box); if (e && e.innerHTML !== h) e.innerHTML = h; };
  put('note', rowNote(r));
  $('.codebtn .code', box).textContent = r.code;
  $$('input[data-k]', box).forEach(inp => inp.classList.toggle('err', err.includes(inp.dataset.k)));
  const th = $('.thumbbtn', box); th.classList.toggle('ok', !err.length); th.classList.toggle('bad', !!err.length);
}
function updateRowDom(id) {
  const r = S.rows.find(x => x.id === id); if (!r) return;
  paintRow(r); paintTotals();
}
const minFits = (m, r) => typeof m.usd === 'number' && unitKey(m.unit) === unitKey(r.unit) && !/per litre of capacity/.test(m.goods);
/* customs value of the selected row, with the SRO minimums that fit its unit */
function rowValue(r, c) {
  const mv = minValues(r.code), a = assessedOf(r.code), x = a && (a.c || a.b);
  if (!mv.length && !x && !c.assessed) return '';
  const usable = mv.filter(m => minFits(m, r)), used = c.assessed ? r.aval : c.cif / r.qty;
  const low = usable.length && usable.every(m => used < m.usd * 0.995);
  return `<div class="rval"><b>${t('customsValue')}</b>
    ${c.assessed ? `<span class="badge or" style="justify-self:start">${t('dutyOnAssessed')}</span>` : ''}
    ${x ? `<div class="row small"><span>${t(a.c ? 'assessedAvg' : 'assessedAvgBond')}</span><b class="num">${perKg(x[0])}/kg</b></div>` : ''}
    ${mv.slice(0, 8).map(m => `<div class="row small"><span>${esc(m.goods)}</span>${minFits(m, r) ? `<button class="btn sec sm num" data-a="useMin" data-r="${r.id}" data-v="${m.usd}">${t('useVal')} ${esc(minText(m))}</button>` : `<b class="num${typeof m.usd === 'number' ? '' : ' rule'}">${esc(minText(m))}</b>`}</div>`).join('')}
    ${mv.length > 8 ? `<button class="linkb" data-a="sources" data-code="${esc(r.code)}">+${mv.length - 8} ${t('minLines')}</button>` : ''}
    ${low ? `<div class="disc">${I('alert')}<span>${t('belowMin')}</span></div>` : ''}
  </div>`;
}
function nextInvNo(type) {
  const pre = (type === 'PI' ? 'PI' : 'INV') + '-' + new Date().getFullYear() + '-';
  let n = 0;
  (S.invList || []).forEach(i => { if (i.no.toUpperCase().startsWith(pre)) { const k = parseInt(i.no.slice(pre.length), 10); if (k > n) n = k; } });
  return pre + String(n + 1).padStart(4, '0');
}
const invJson = () => JSON.stringify(S.inv);
const invDirty = () => !!S.inv && invJson() !== S.invSavedJson;
V.invoice = () => {
  if (!S.invList) ensure('invList', () => API.get('/invoices').then(d => { S.invList = d.invoices; if (S.inv && !S.invId && !S.invTouched) { S.inv.no = nextInvNo(S.inv.type); } }));
  if (!S.inv) {
    if (!S.rows.length) return pageHead(t('nav_invoice'), t('invSub')) + `<section class="card empty">${I('file')}<h3>${t('noInvH')}</h3><p>${t('noInvP')}</p><a class="btn pri" href="#costing">${t('nav_costing')}</a></section>`;
    S.inv = buildInv('PI');
  }
  const v = S.inv;
  const fld = (id, label, val, type = 'text') => `<label class="f">${label}<input id="${id}" data-inv="${id}" type="${type}" value="${esc(val)}"></label>`;
  return pageHead(t('nav_invoice'), t('invSub'), `
    <button class="btn ghost" data-a="invList">${I('db')} ${t('savedInvoices')}</button>
    <button class="btn sec" data-a="refreshInv">${I('undo')} ${t('refill')}</button>
    <button class="btn sec" data-a="copyInv">${I('copy')} ${t('copyText')}</button>
    <button class="btn sec" data-a="saveInv" id="saveInvBtn">${I('save')} ${S.invId ? t('saveChanges') : t('saveInvoice')}</button>
    <button class="btn pri" data-a="pdf" id="pdfbtn">${I('download')} ${t('downloadPdf')}</button>`) + `
  <div id="invwarn">${invWarn()}</div>
  <p class="small muted" id="invstat" style="margin:-8px 0 14px">${invStatus()}</p>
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
        <p class="small muted">${t('itemsFrom')} (${(v.rows || []).length})</p>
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
    type, tpl: 'classic', no: nextInvNo(type), rows: rowsWithShares(), costingId: S.sheet.id,
    date: todayStr(), valid: todayStr(type === 'PI' ? 15 : 30),
    sName: s.company, sAddr: s.address, sBin: s.bin, sPhone: s.phone, logo: s.logo || '',
    bName: '', bAddr: '', bBin: '',
    basis: 'landed', margin: 12, incoterm: 'Delivered, Dhaka', payment: '50% advance, balance on delivery', pol: 'Chattogram Port', pod: 'Dhaka warehouse', shipment: 'Within 10 days of order confirmation',
    notes: 'Prices include customs duty and VAT paid at import. Quote valid for the period stated above.',
    bank: '', acc: '', swift: '', signer: S.auth ? S.auth.name : '', signTitle: isOwner() ? 'Proprietor' : '', sig: ''
  };
}
function invItems() {
  const v = S.inv;
  return (v.rows || []).map(r => {
    const c = calcRow(r);
    const unitPrice = v.basis === 'usd' ? r.price : (c ? r2(c.pp * (1 + (Number(v.margin) || 0) / 100)) : 0);
    return { name: r.name, code: r.code, qty: r.qty, unit: r.unit, price: unitPrice, amt: r2(unitPrice * r.qty) };
  });
}
const invBad = () => invItems().filter(i => !(i.price > 0));
function invWarn() {
  const b = invBad(); if (!b.length) return '';
  return `<div class="disc" style="margin-bottom:14px">${I('alert')}<div><b>${b.length} ${t('invNoPrice')}</b><br>${b.slice(0, 5).map(i => esc(i.name || i.code) + ' (' + esc(i.code) + ')').join(', ')}. ${t('invNoPriceP')} <a href="#costing">${t('openSheet')}</a></div></div>`;
}
function a4() {
  const v = S.inv; const items = invItems();
  const cur = v.basis === 'usd' ? 'USD' : 'BDT';
  const m = n => cur === 'USD' ? usd(n) : 'Tk ' + bdt(n);
  const sub = r2(items.reduce((a, b) => a + b.amt, 0));
  const ttl = v.type === 'PI' ? 'PROFORMA INVOICE' : 'COMMERCIAL INVOICE';
  const logo = v.logo ? `<img class="lg" src="${esc(v.logo)}" alt="">` : `<div style="display:flex;align-items:center;gap:8px;font-weight:800;font-size:16px">${LOGO.replace('<svg', '<svg width="30" height="30"')}<span>${esc(v.sName)}</span></div>`;
  const party = `<div class="pp">
    <div><div class="lbl">FROM</div><b>${esc(v.sName)}</b><div>${esc(v.sAddr)}</div><div>${[v.sBin ? 'BIN: ' + esc(v.sBin) : '', esc(v.sPhone)].filter(Boolean).join(' · ')}</div></div>
    <div><div class="lbl">${v.type === 'PI' ? 'TO' : 'BILL TO'}</div><b>${esc(v.bName)}</b><div>${esc(v.bAddr)}</div>${v.bBin ? `<div>BIN: ${esc(v.bBin)}</div>` : ''}</div></div>`;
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
function refreshA4() { const w = $('#a4wrap'); if (w) { w.innerHTML = a4(); fitA4(); } const n = $('#invwarn'); if (n) n.innerHTML = invWarn(); }

function dbFind() {
  const q = S.db.q.trim(), dig = q.replace(/[.\s-]/g, '');
  let list = allLines();
  if (q && /^\d+$/.test(dig)) list = list.filter(c => c.replace(/\./g, '').startsWith(dig) || (dig.length === 8 && c === SX.dot(dig).slice(0, 7)));
  else if (q) {
    // best matches first, then every line that contains the text as typed
    const low = q.toLowerCase(), hits = SX.search(q, { max: 60 }).map(h => h.code), top = [];
    hits.forEach(c => { const own = TAR.bySub.get(c); if (own) own.forEach(l => top.push(l.code)); else top.push(c); });
    const seen = new Set(top);
    list = top.concat(low.length < 3 ? [] : list.filter(c => { if (seen.has(c)) return false; const l = baseLine(c); return l.d[0].toLowerCase().includes(low) || l.d[1].includes(q); }));
  }
  const sec = S.db.sec && HS.sections.find(x => x.id === S.db.sec);
  if (S.db.chap) list = list.filter(c => c.startsWith(S.db.chap)); else if (sec) list = list.filter(c => sec.chapters.includes(c.slice(0, 2)));
  if (S.db.changed) list = list.filter(c => { const l = line(c); return l.ch || l.own; });
  return list;
}
V.database = () => {
  const secs = HS.sections;
  const chName = c => HS.chapters[c] || [t('chapter') + ' ' + c, t('chapter') + ' ' + c];
  const list = dbFind();
  const secObj = secs.find(s => s.id === S.db.sec);
  const crumb = S.db.chap ? `${t('chapter')} ${S.db.chap} · ${L(chName(S.db.chap))}` : secObj ? `${t('section')} ${secObj.id} · ${L(secObj.name)}` : t('allSections');
  return pageHead(t('nav_database'), t('dbSub'), `<span class="badge or">${esc(S.tariffInfo ? S.tariffInfo.label : 'WCO HS 2022')}</span>`) + `
  <div class="dbl">
    <nav class="card tree" aria-label="${t('browse')}">
      <button class="${!S.db.sec ? 'on' : ''}" data-a="dbAll"><span class="sid">—</span>${t('allSections')}</button>
      ${secs.map(s => `<button class="${S.db.sec === s.id && !S.db.chap ? 'on' : ''}" data-a="dbSec" data-v="${s.id}" aria-expanded="${S.openSec === s.id}"><span class="sid">${s.id}</span><span>${esc(L(s.name))}</span></button>
        ${S.openSec === s.id ? s.chapters.map(c => `<button class="ch ${S.db.chap === c ? 'on' : ''}" data-a="dbChap" data-v="${c}"><span class="sid">${c}</span><span>${esc(L(chName(c)))}</span></button>`).join('') : ''}`).join('')}
    </nav>
    <div style="display:grid;gap:16px;align-content:start">
      <div class="row">
        <label class="sr" for="dbq">${t('searchCodes')}</label>
        <input id="dbq" data-in="dbq" value="${esc(S.db.q)}" placeholder="${t('dbSearchPh')}" style="flex:1;min-width:220px">
        <label class="chk"><input type="checkbox" id="dbch" data-ch="dbch" ${S.db.changed ? 'checked' : ''}> ${t('changedOnly')}</label>
      </div>
      <div class="small muted">${esc(crumb)} · <span id="dbcount">${list.length}</span> ${t('lines')}</div>
      <div id="dblist">${dbTable(list.slice(0, S.db.limit).map(line))}${list.length > S.db.limit ? `<div class="row" style="justify-content:center;margin-top:12px"><button class="btn sec" data-a="dbMore">${t('showMore')} (${list.length - S.db.limit})</button></div>` : ''}</div>
      <div class="disc">${I('info')}<span>${rateNote()}</span></div>
    </div>
  </div>`;
};
function dbTable(list) {
  if (!list.length) return `<section class="card empty">${I('db')}<h3>${t('noLinesH')}</h3><p>${t('noLinesP')}</p><button class="btn sec" data-a="dbReset">${t('clearFilters')}</button></section>`;
  return `<div class="tw"><table class="stack"><thead><tr><th>${t('hsCode')}</th><th>${t('description')}</th><th>${t('rates')}</th><th class="n">${t('tti')}</th><th></th></tr></thead><tbody>
    ${list.map(l => `<tr><td><b class="code">${l.code}</b><div class="small muted">${l.src === 'tariff' ? `${t('unit')}: ${esc(l.u)}` : t('sixDigit')}</div></td><td style="min-width:220px">${esc(L(l.d))}${l.ch ? `<div style="margin-top:4px"><span class="badge ok">${t('budgetChanged')}</span></div>` : ''}${valueRows(l.code)}</td><td>${l.r.some(v => v !== null) ? `<div class="rates">${rateChips(l.r, l.ch && l.ch.old)}</div>${l.own ? `<span class="badge or" style="margin-top:4px">${t('yourRates')}</span>` : ''}` : `<button class="btn ghost sm" data-a="setRates" data-code="${l.code}">${t('setRates')}</button>`}</td><td class="n"><b class="num">${hasRates(l.r) ? pct(tti(l.r).toFixed(2) * 1) : '—'}</b>${l.ch && hasRates(l.ch.old) ? `<div class="small muted"><s>${pct(tti(l.ch.old).toFixed(2) * 1)}</s></div>` : ''}</td>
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
      <p class="small muted">${t('betaFree')}</p>
    </section>
    <section class="card pad" style="display:grid;gap:14px"><h3>${t('changePw')}</h3>
      <form data-form="password" novalidate style="display:grid;gap:14px;max-width:520px">
        <label class="f">${t('currentPw')}<input id="pwc" type="password" autocomplete="current-password"></label>
        <label class="f">${t('newPassword')}<span class="hint">${t('pwHint')}</span><input id="pwn" type="password" autocomplete="new-password"></label>
        <div class="ferr" id="pwerr" role="alert"></div>
        <div><button class="btn sec" type="submit" id="pwbtn">${t('savePw')}</button></div>
      </form>
    </section>
  </div>`;
};

V.team = () => {
  if (!S.teamLoaded) ensure('team', () => API.get('/team').then(d => { S.team = d.members; S.teamLoaded = true; }));
  const own = isOwner();
  const perms = [['permFind', 1, 1], ['permCost', 1, 1], ['permPI', 1, 1], ['permDB', 1, 1], ['permDefaults', 1, 0], ['permTeam', 1, 0], ['permBilling', 1, 0]];
  return pageHead(t('nav_team'), t('teamSub'), own ? `<button class="btn pri" data-a="invite">${I('plus')} ${t('inviteMember')}</button>` : '') + `
  ${own ? '' : `<div class="lock" style="margin-bottom:20px">${I('lock')}<div><b>${t('teamLockH')}</b><div class="small muted">${t('teamLockP')}</div></div></div>`}
  ${!S.teamLoaded ? skList() : ''}<div class="tw" style="margin-bottom:24px;${S.teamLoaded ? '' : 'display:none'}"><table class="stack"><thead><tr><th>${t('member')}</th><th>${t('role')}</th><th>${t('status')}</th><th>${t('lastActive')}</th><th></th></tr></thead><tbody>
    ${S.team.map((m, i) => `<tr><td><div class="row" style="flex-wrap:nowrap"><span class="avatar" style="background:${m.role === 'owner' ? 'var(--navy)' : 'var(--steel)'}">${esc(m.name.split(' ').map(x => x[0]).join('').slice(0, 2))}</span><div><b>${esc(m.name)}</b><div class="small muted">${esc(m.email)}</div></div></div></td>
      <td>${own && m.id !== S.auth.id ? `<select data-ch="mrole" data-i="${i}" aria-label="${t('role')}" style="width:auto;min-height:38px"><option value="staff" ${m.role === 'staff' ? 'selected' : ''}>${t('staff')}</option><option value="owner" ${m.role === 'owner' ? 'selected' : ''}>${t('owner')}</option></select>` : `<span class="badge ${m.role === 'owner' ? 'navy' : ''}">${t(m.role)}</span>${m.id === S.auth.id ? ` <span class="small muted">(${t('you')})</span>` : ''}`}</td>
      <td><span class="badge ${m.status === 'active' ? 'ok' : 'or'}">${t(m.status)}</span></td><td class="small muted">${m.status === 'invited' ? t('inviteSentOn') + ' ' + esc(whenStr(m.createdAt)) : m.lastActive ? esc(whenStr(m.lastActive)) : '—'}</td>
      <td style="text-align:right">${own && m.id !== S.auth.id ? `${m.status === 'invited' ? `<button class="btn ghost sm" data-a="resend" data-i="${i}">${t('resend')}</button>` : ''}<button class="btn ghost sm danger" data-a="rmMember" data-i="${i}">${t('remove')}</button>` : ''}</td></tr>`).join('')}
  </tbody></table></div>
  <section class="card pad"><h3 style="margin-bottom:14px">${t('permsH')}</h3>
    <div class="tw"><table><thead><tr><th>${t('feature')}</th><th class="n">${t('owner')}</th><th class="n">${t('staff')}</th></tr></thead><tbody>
    ${perms.map(([k, o, s]) => `<tr><td>${t(k)}</td><td class="n">${o ? `<span style="color:var(--ok)">${I('check').replace('<svg', '<svg width="18" height="18"')}</span>` : '—'}</td><td class="n">${s ? `<span style="color:var(--ok)">${I('check').replace('<svg', '<svg width="18" height="18"')}</span>` : `<span class="muted">${I('lock').replace('<svg', '<svg width="16" height="16"')}</span>`}</td></tr>`).join('')}
    </tbody></table></div></section>`;
};

/* ---------- finder logic ---------- */
let findSeq = 0;
async function runFind() {
  const f = S.finder;
  const box0 = $('#fdesc');
  if (box0) f.desc = box0.value;
  const stop = k => { f.err = t(k); const e = $('#ferr2'); if (e) e.textContent = f.err; if (box0) { box0.classList.add('err'); box0.focus(); } };
  if (!f.imgs.length && f.desc.trim().length < 2) return stop('needInput');
  if (!S.features.ai && f.desc.trim().length < 2) return stop('photoNeedsAi');
  f.err = ''; f.status = 'loading'; f.step = 1; f.result = null; f.quick = null; f.ans = {}; f.sort = 'fit'; f.open = null;
  const seq = ++findSeq;
  const paint = () => { const box = $('#fres'); if (box && route() === 'finder') box.innerHTML = finderResults(); const b = $('[data-a="find"]'); if (b) b.disabled = f.status === 'loading'; };
  paint();
  const fb = $('#fres'); if (fb) fb.scrollIntoView({ behavior: 'smooth', block: 'start' });
  const t2 = setTimeout(() => { if (seq === findSeq && f.status === 'loading') { f.step = 2; paint(); } }, 4000);
  const what = { desc: f.desc.trim(), material: f.mat.trim(), use: f.use.trim(), facts: f.facts || undefined, origin: f.origin };
  // the checked list and the word search answer at once, while the AI is still reading
  if (S.features.ai && what.desc.length > 1) API.post('/hs/find', { ...what, quick: true }).then(q => { if (seq === findSeq && f.status === 'loading' && q.candidates.length) { f.quick = q.candidates; f.quickNear = q.avoid || []; paint(); } }).catch(() => { /* the full search reports any trouble */ });
  try {
    const res = await API.post('/hs/find', { ...what, images: f.imgs.length ? f.imgs.map(m => m.url) : undefined, thumb: f.thumb || undefined });
    if (seq !== findSeq) return;
    applyFindResult(res);
    S.recent = null; S.dash = null;
  } catch (e) {
    if (seq !== findSeq) return;
    f.status = 'error'; f.err = errMsg(e);
  } finally { clearTimeout(t2); }
  if (route() === 'finder') render();
}
function applyFindResult(res) {
  const f = S.finder;
  f.status = 'done'; f.result = res;
  res.candidates.forEach(c => { if (c.info) S.info[c.code] = c.info; });
  const codes = res.candidates.filter(c => line(c.code)).map(c => c.code);
  if (codes.length) S.compare.codes = codes.slice(0, 4);
  persist();
}
function makeThumb(src, size = 160) {
  return new Promise(res => {
    const im = new Image();
    im.onload = () => { const sc = Math.min(1, size / Math.max(im.width, im.height)); const cv = document.createElement('canvas'); cv.width = Math.max(1, Math.round(im.width * sc)); cv.height = Math.max(1, Math.round(im.height * sc)); const cx = cv.getContext('2d'); cx.fillStyle = '#fff'; cx.fillRect(0, 0, cv.width, cv.height); cx.drawImage(im, 0, 0, cv.width, cv.height); res(cv.toDataURL('image/jpeg', .8)); };
    im.onerror = () => res('');
    im.src = src;
  });
}
/* photos go to the AI large enough to read a rating label */
function finderImages(files) {
  const f = S.finder, list = Array.from(files || []), room = MAX_PHOTOS - f.imgs.length;
  if (list.length > room) toast(t('fx_max3'), { bad: true });
  list.slice(0, Math.max(0, room)).forEach(file => handleImage(file, async (url, name) => {
    if (S.finder !== f || f.imgs.length >= MAX_PHOTOS) return;
    f.imgs.push({ url, name }); f.err = ''; f.facts = '';
    if (f.imgs.length === 1) f.thumb = await makeThumb(url);
    if (S.finder === f && route() === 'finder' && f.status !== 'loading') render();
  }, { noSvg: true, jpeg: true, maxSide: 1500, maxMB: 25 }));
}
function handleImage(file, cb, opts = {}) {
  if (!file) return;
  const okType = opts.noSvg ? /^image\/(png|jpe?g|webp)$/ : /^image\/(png|jpe?g|webp|svg\+xml)$/;
  if (!okType.test(file.type)) { toast(t('badImgType'), { bad: true }); return; }
  if (file.size > (opts.maxMB || 8) * 1024 * 1024) { toast(t(opts.maxMB ? 'fx_imgBig' : 'imgTooBig'), { bad: true }); return; }
  const rd = new FileReader();
  rd.onload = () => {
    if (file.type === 'image/svg+xml') { cb(rd.result, file.name); return; }
    const im = new Image();
    im.onload = () => { const sc = Math.min(1, (opts.maxSide || 900) / Math.max(im.width, im.height)); const cv = document.createElement('canvas'); cv.width = Math.max(1, Math.round(im.width * sc)); cv.height = Math.max(1, Math.round(im.height * sc)); const cx = cv.getContext('2d'); const png = file.type === 'image/png' && !opts.jpeg; if (!png) { cx.fillStyle = '#fff'; cx.fillRect(0, 0, cv.width, cv.height); } cx.drawImage(im, 0, 0, cv.width, cv.height); cb(png ? cv.toDataURL('image/png') : cv.toDataURL('image/jpeg', .85), file.name); };
    im.onerror = () => toast(t('badImgType'), { bad: true });
    im.src = rd.result;
  };
  rd.readAsDataURL(file);
}
function newRow(code, extra = {}) {
  const ln = line(code); const s = S.settings;
  return Object.assign({ id: 'r' + Date.now().toString(36) + Math.floor(Math.random() * 1e3), name: ln && ln.src === 'tariff' ? ln.d[0] : '', img: 'box', code, cands: [code], qty: 1000, unit: (ln && ln.u) || 'pcs', price: 1, term: 'CFR', freight: 0, ins: 0, rate: sheetRate('rate') || s.rate, lc: 0, cnf: 0, transport: 0, other: 0, aval: NaN, arate: sheetRate('arate') || sheetRate('rate') || s.rate }, extra);
}

/* ---------- sheets (costing) ---------- */
const NUMK = ['qty', 'price', 'freight', 'ins', 'rate', 'lc', 'cnf', 'transport', 'other', 'aval', 'arate'];
const normRows = rows => (rows || []).map(r => { const o = Object.assign({}, r); NUMK.forEach(k => { o[k] = o[k] === null || o[k] === undefined || o[k] === '' ? NaN : Number(o[k]); }); o.cands = Array.isArray(o.cands) ? o.cands : [o.code]; return o; });
const sheetKey = () => JSON.stringify(S.rows) + '|' + S.sheet.name + '|' + JSON.stringify(sheetCosts());
/* sheets saved before the costs moved off the rows: add the rows' charges up, so the total stays the same */
function liftCosts(rows) {
  const c = { lc: 0, cnf: 0, transport: 0, other: 0, items: [] };
  rows.forEach(r => COST_KEYS.forEach(k => { if (r[k] > 0) c[k] = r2(c[k] + r[k]); r[k] = 0; }));
  return c;
}
const defaultSheetName = () => t('sheetWord') + ' ' + new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
let sheetT = null, sheetBusy = false, sheetAgain = false;
function sheetStatus() {
  const st = S.sheet.status;
  if (st === 'saving') return t('saving');
  if (st === 'error') return `${t('saveFailed')} <button class="btn ghost sm" data-a="retrySave">${t('retry')}</button>`;
  if (st === 'dirty') return t('unsaved');
  return S.sheet.id ? `${I('check').replace('<svg', '<svg width="14" height="14" style="vertical-align:-2px"')} ${t('allSaved')}` : '';
}
function paintSheetStatus() { const e = $('#sstat'); if (e) e.innerHTML = sheetStatus(); }
function setSheet(c) {
  S.rows = normRows(c ? c.rows : []);
  S.rows.forEach(r => { if (!(r.arate > 0)) r.arate = r.rate; }); // sheets saved before the assessment rate existed
  readShip();
  const costs = !c ? null : c.costs ? Object.assign({ items: [] }, c.costs) : liftCosts(S.rows);
  S.sheet = { costs, id: c ? c.id : null, name: c ? c.name : '', savedJson: '', status: 'saved', updatedAt: c ? c.updatedAt : null };
  S.sheet.savedJson = sheetKey();
  S.sel = S.at = null;
  LS.set('sheet', S.sheet.id);
}
function queueSheetSave() {
  if (sheetKey() === S.sheet.savedJson) return;
  if (!S.sheet.id && !S.rows.length) return;
  if (S.sheet.status !== 'saving') { S.sheet.status = 'dirty'; paintSheetStatus(); }
  clearTimeout(sheetT); sheetT = setTimeout(saveSheet, 1200);
}
async function saveSheet() {
  clearTimeout(sheetT);
  if (!S.auth) return;
  if (sheetBusy) { sheetAgain = true; return; }
  if (sheetKey() === S.sheet.savedJson) { S.sheet.status = 'saved'; paintSheetStatus(); return; }
  if (!S.sheet.id && !S.rows.length) return;
  sheetBusy = true; S.sheet.status = 'saving'; paintSheetStatus();
  if (!S.sheet.name.trim()) { S.sheet.name = defaultSheetName(); const n = $('#sheetName'); if (n && document.activeElement !== n) n.value = S.sheet.name; }
  if (!S.sheet.costs) S.sheet.costs = sheetCosts();
  const key = sheetKey();
  const tt = totals();
  const body = { name: S.sheet.name.trim(), rows: S.rows, costs: sheetCosts(), totalLanded: tt.landed, totalDuty: tt.tot };
  try {
    const r = S.sheet.id ? await API.put('/costings/' + S.sheet.id, body) : await API.post('/costings', body);
    S.sheet.id = r.costing.id; S.sheet.updatedAt = r.costing.updatedAt; S.sheet.savedJson = key;
    S.sheet.status = sheetKey() === key ? 'saved' : 'dirty';
    LS.set('sheet', S.sheet.id);
    S.sheets = null; S.dash = null;
  } catch (e) {
    if (e.status === 404) { S.sheet.id = null; }
    S.sheet.status = 'error';
    if (e.status !== 401) toast(t('saveFailed') + ': ' + errMsg(e), { bad: true });
  } finally {
    sheetBusy = false;
    paintSheetStatus();
    if (sheetAgain || S.sheet.status === 'dirty') { sheetAgain = false; queueSheetSave(); }
  }
}
async function flushSheet() { if (sheetKey() !== S.sheet.savedJson && (S.sheet.id || S.rows.length)) await saveSheet(); }
async function openSheet(id) {
  await flushSheet();
  const d = await API.get('/costings/' + id);
  setSheet(d.costing);
}
window.addEventListener('beforeunload', e => { if (S.auth && (S.sheet.status === 'dirty' || S.sheet.status === 'saving' || invDirty())) { e.preventDefault(); e.returnValue = ''; } });

/* ---------- invoices ---------- */
function invStatus() {
  if (!S.inv) return '';
  if (!S.invId) return t('invNotSaved');
  return invDirty() ? t('unsaved') : t('invSaved');
}
function paintInvStatus() { const e = $('#invstat'); if (e) e.textContent = invStatus(); }
function setInv(inv, id) { S.inv = inv; S.invId = id || null; S.invSavedJson = id ? invJson() : ''; S.invTouched = false; }

/* ---------- session ---------- */
async function loadOwn() { const d = await API.get('/rates'); OWN.clear(); d.rates.forEach(x => OWN.set(x.code, x.rates)); }
async function setSession(d) {
  S.auth = d.user;
  S.settings = Object.assign({}, defaultSettings, d.company || {});
  S.features = d.features || {};
  S.tariffInfo = d.tariff;
  S.team = []; S.teamLoaded = false; S.sheets = null; S.recent = null; S.dash = null; S.invList = null;
  await Promise.all([loadTariff(true), loadHs().catch(() => toast(t('hsLoadFail'), { bad: true })), loadOwn(), loadValues().catch(() => {})]);
  API.get('/saved').then(x => { S.saved = x.saved; if (S.booted) render(); }).catch(() => {});
  let last = LS.get('sheet', null);
  if (!last) { try { const l = await API.get('/costings', { quiet: true }); last = l.costings.length ? l.costings[0].id : null; } catch (e) { last = null; } }
  if (last) { try { const c = await API.get('/costings/' + last, { quiet: true }); setSheet(c.costing); } catch (e) { setSheet(null); } } else setSheet(null);
}
function clearSession() {
  S.auth = null; S.features = Object.assign({}, S.features, { admin: false }); S.saved = []; S.team = []; S.teamLoaded = false; S.sheets = null; S.recent = null; S.dash = null;
  S.invList = null; setInv(null); S.finder = blankFinder(); S.compare.codes = []; setSheet(null); LS.set('sheet', null);
  setTariff({ version: null, lines: [] }); OWN.clear();
}
function afterAuth(msg) {
  const pending = sessionStorage.getItem('dd_pending');
  const next = sessionStorage.getItem('dd_next');
  sessionStorage.removeItem('dd_pending'); sessionStorage.removeItem('dd_next');
  toast(msg);
  if (pending) { S.finder = Object.assign(blankFinder(), { desc: pending }); go('finder'); setTimeout(runFind, 80); return; }
  if (next && APP.includes(next.replace('#', '').split('?')[0])) { location.hash = next; render(); return; }
  go('dashboard');
}
function busy(btn, on, label) {
  if (!btn) return;
  if (on) { btn.dataset.old = btn.innerHTML; btn.disabled = true; btn.textContent = label || t('pleaseWait'); }
  else { btn.disabled = false; if (btn.dataset.old !== undefined) btn.innerHTML = btn.dataset.old; }
}
const fail = (id, e) => { const el = $('#' + id); if (el) el.textContent = typeof e === 'string' ? e : errMsg(e); };

let PENDING = null;
function confirmModal(title, body, okLabel, fn, danger = true) {
  PENDING = fn;
  modal(`<h3>${esc(title)}</h3><p class="muted">${esc(body)}</p><div class="row" style="justify-content:flex-end"><button class="btn sec" data-a="closeModal">${t('cancel')}</button><button class="btn pri" data-a="confirmOk" ${danger ? 'style="background:var(--bad)"' : ''}>${esc(okLabel)}</button></div>`);
}
function linkModal(title, msg, url) {
  const wa = 'https://wa.me/?text=' + encodeURIComponent(msg + ' ' + url);
  modal(`<div class="row" style="justify-content:space-between"><h3>${esc(title)}</h3><button class="btn ghost icon" data-a="closeModal" aria-label="${t('close')}">${I('x')}</button></div>
    <p class="muted">${t('shareLinkP')}</p>
    <label class="f">${t('inviteLink')}<input id="invLink" readonly value="${esc(url)}"></label>
    <div class="row"><button class="btn pri" data-a="copyLink">${I('copy')} ${t('copyLink')}</button><a class="btn sec" href="${esc(wa)}" target="_blank" rel="noopener">${t('shareWa')}</a></div>
    <p class="small muted">${t('linkExpires')}</p>`);
}

/* ---------- actions ---------- */
const A = {
  lang(el) { S.lang = el.dataset.v; LS.set('lang', S.lang); const y = window.scrollY; render(); window.scrollTo(0, y); },
  scroll(el, e) { e.preventDefault(); const tg = document.getElementById(el.dataset.t); if (tg) tg.scrollIntoView({ behavior: 'smooth' }); },
  go(el) { go(el.dataset.v); },
  navOpen() { document.body.classList.add('nav-open'); },
  navClose() { document.body.classList.remove('nav-open'); },
  umenu(el) { const p = $('#upop'); p.hidden = !p.hidden; el.setAttribute('aria-expanded', String(!p.hidden)); },
  async logout() {
    await flushSheet().catch(() => {});
    try { await API.post('/auth/logout'); } catch (e) { /* cookie is cleared server side when reachable */ }
    clearSession(); go('home'); toast(t('signedOut'));
  },
  quickLook() {
    const q = (($('#qlq') || {}).value || '').trim();
    if (!q) { const i = $('#qlq'); if (i) { i.classList.add('err'); i.focus(); } return; }
    if (!S.auth) { sessionStorage.setItem('dd_pending', q); go('signup'); toast(t('signupToSearch')); return; }
    S.finder = Object.assign(blankFinder(), { desc: q, origin: ($('#qlo') || {}).value || 'China' });
    go('finder');
    setTimeout(runFind, 80);
  },
  demo() { go('signup'); },
  closeModal() { closeModal(); PENDING = null; },
  confirmOk() { const fn = PENDING; PENDING = null; closeModal(); if (fn) fn(); },
  async copyLink() { const i = $('#invLink'); try { await navigator.clipboard.writeText(i.value); toast(t('copied')); } catch (e) { i.select(); toast(t('copyFail'), { bad: true }); } },
  closeDrawer() { closeDrawer(); },
  sources(el) { openSources(el.dataset.code); },
  useMin(el) { const r = S.rows.find(x => x.id === el.dataset.r); if (!r) return; r.aval = Number(el.dataset.v); const inp = $(`[data-row="${r.id}"] input[data-k="aval"]`); if (inp) inp.value = r.aval; updateRowDom(r.id); persist(); },
  pick() { $('#fimg').click(); },
  async clearImg(el) { const f = S.finder; f.imgs.splice(Number(el.dataset.i), 1); f.facts = ''; f.thumb = f.imgs.length ? await makeThumb(f.imgs[0].url) : ''; render(); },
  fsort(el) { S.finder.sort = el.dataset.v; const b = $('#fres'); b.innerHTML = finderResults(); const n = $(`[data-a="fsort"][data-v="${el.dataset.v}"]`); if (n) n.focus({ preventScroll: true }); },
  fopen(el) {
    const f = S.finder, code = el.dataset.code, d = el.nextElementSibling, on = d.hidden;
    if (!f.open) f.open = new Set($$('.rr-h[aria-expanded="true"]').map(b => b.dataset.code));
    f.open[on ? 'add' : 'delete'](code); d.hidden = !on; el.setAttribute('aria-expanded', on);
  },
  toCode(el) { const h = $(`.rr-h[data-code="${el.dataset.code}"]`); if (h && h.getAttribute('aria-expanded') === 'false') A.fopen(h); const c = $(`[data-hc="${el.dataset.code}"]`); if (c) { c.scrollIntoView({ behavior: 'smooth', block: 'center' }); c.classList.add('flash'); setTimeout(() => c.classList.remove('flash'), 1600); } },
  answer(el) { const f = S.finder, q = Number(el.dataset.q), k = Number(el.dataset.k); f.ans[q] = f.ans[q] === k ? undefined : k; $$(`[data-a="answer"][data-q="${q}"]`).forEach(b => { const on = Number(b.dataset.k) === f.ans[q]; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); }); },
  sample(el) { const s = D.samples.find(x => x.key === el.dataset.v); S.finder = Object.assign(blankFinder(), { desc: L(s.desc), mat: L(s.mat), use: L(s.use) }); render(); runFind(); },
  clearFinder() { findSeq++; S.finder = blankFinder(); render(); },
  find() { runFind(); },
  compareSet() { go('compare'); },
  rmCmp(el) { S.compare.codes = S.compare.codes.filter(c => c !== el.dataset.code); render(); },
  async openSearch(el) {
    try {
      const d = await API.get('/hs/' + el.dataset.id);
      S.finder = Object.assign(blankFinder(), { desc: d.query.desc || '', mat: d.query.material || '', use: d.query.use || '', origin: d.query.origin || 'China', thumb: d.thumb || '' });
      applyFindResult(d);
      go('finder');
    } catch (e) { toast(errMsg(e), { bad: true }); }
  },
  async save(el) {
    const c = el.dataset.code; const was = isSaved(c);
    el.disabled = true;
    try {
      if (was) { await API.del('/saved/' + encodeURIComponent(c)); S.saved = S.saved.filter(p => p.code !== c); toast(t('removedSaved')); }
      else {
        const res = S.finder.result; const ln = line(c);
        const name = res && res.candidates.some(x => x.code === c) ? L(res.product) : ln ? ln.d[0] : c;
        const img = res && S.finder.thumb ? S.finder.thumb : 'box';
        await API.post('/saved', { code: c, name, img });
        S.saved = [{ code: c, name, img }].concat(S.saved.filter(p => p.code !== c));
        toast(t('addedSaved'));
      }
      const now = isSaved(c);
      el.outerHTML = `<button class="btn sec sm" data-a="save" data-code="${esc(c)}" aria-pressed="${now}">${I(now ? 'saved' : 'save')} ${now ? t('saved') : t('save')}</button>`;
    } catch (e) { el.disabled = false; toast(errMsg(e), { bad: true }); }
  },
  useCode(el) {
    const code = el.dataset.code;
    if (!line(code)) { toast(t('codeNotFound'), { bad: true }); return; }
    closeDrawer();
    const extra = {};
    const res = S.finder.result;
    if (route() === 'finder' && res) {
      extra.cands = res.candidates.map(c => c.code).filter(c => line(c)).slice(0, 4);
      extra.name = res.product[0] || res.product[1] || '';
      if (S.finder.thumb) extra.img = S.finder.thumb;
    }
    const row = newRow(code, extra);
    S.rows.push(row); splitShip(); S.sel = S.at = row.id; go('costing'); persist();
    toast(t('addedRow') + ' ' + code);
    setTimeout(() => { const tr = $(`[data-row="${row.id}"]`); if (tr) { tr.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); const n = $('input[data-k="qty"]', tr); if (n) n.focus({ preventScroll: true }); } }, 80);
  },
  newCosting() { /* the link opens the sheet */ },
  addRow() {
    pickCode(t('addRow'), code => {
      const row = newRow(code, { name: '', img: 'box', cands: [code] });
      S.rows.push(row); splitShip(); S.sel = S.at = row.id; render();
      const el2 = $(`[data-row="${row.id}"]`); if (el2) { el2.scrollIntoView({ block: 'nearest' }); $('input[data-k="name"]', el2).focus({ preventScroll: true }); }
    });
  },
  rowOpen(el) {
    const id = el.dataset.r, again = el.className.split(' ')[0];
    S.sel = S.sel === id ? null : id; S.at = id; paintList(); paintSide();
    const box = $(`[data-row="${id}"]`); box.scrollIntoView({ block: 'nearest' });
    const b = $('.' + again, box); if (b) b.focus({ preventScroll: true });
  },
  otherCode(el) { const id = el.dataset.r; pickCode(t('otherCodeH'), code => { const r = S.rows.find(x => x.id === id); if (!r) return; if (rated(code) && rated(r.code)) { WITH.set(id, code); paintTotals(); } else setRowCode(r, code); }); },
  cmpWith(el) { const { r, code } = el.dataset; WITH.set(r, code); paintTotals(); const b = $(`#cmp .simi[data-code="${code}"]`); if (b) b.focus({ preventScroll: true }); },
  askFit(el) { askFit(S.rows.find(x => x.id === el.dataset.r)); },
  setRates(el) { ratesModal(el.dataset.code); },
  async clearRates(el) {
    const code = el.dataset.code;
    try { await API.del('/rates/' + encodeURIComponent(code)); OWN.delete(code); closeModal(); render(); toast(t('ratesCleared')); } catch (e) { toast(errMsg(e), { bad: true }); }
  },
  codePick(el) { const fn = PICK; PICK = null; closeModal(); if (fn) fn(el.dataset.code); },
  rowDup(el) { const i = S.rows.findIndex(r => r.id === el.dataset.r); const c = clone(S.rows[i]); NUMK.forEach(k => { if (c[k] === null) c[k] = NaN; }); c.id = 'r' + Date.now().toString(36) + Math.floor(Math.random() * 1e3); c.name = c.name + ' (copy)'; S.rows.splice(i + 1, 0, c); splitShip(); S.sel = null; render(); const d = $(`[data-row="${c.id}"]`); if (d) d.scrollIntoView({ block: 'nearest' }); toast(t('rowDuplicated')); },
  costAdd() { setCosts(c => c.items.push({ name: '', amt: null })); $('#impc').innerHTML = importCosts(); $$('[data-costname]').pop().focus(); persist(); },
  costDel(el) { setCosts(c => c.items.splice(+el.dataset.i, 1)); $('#impc').innerHTML = importCosts(); paintTotals(); persist(); },
  insAuto() { const v = shipRows('ins').reduce((a, r) => a + (r.qty > 0 && r.price > 0 ? r.qty * r.price : 0), 0); S.ship.ins = r2(v * S.settings.insPct / 100); splitShip(); paintShip(); paintTotals(); persist(); },
  lcAuto() { const v = r2(totals().cifB * S.settings.lcPct / 100); setCosts(c => { c.lc = v; }); $('#impc').innerHTML = importCosts(); paintTotals(); persist(); },
  rowDel(el) {
    const i = S.rows.findIndex(r => r.id === el.dataset.r); const removed = S.rows.splice(i, 1)[0]; splitShip();
    if (S.sel === removed.id) S.sel = null; render();
    toast(t('rowDeleted'), { undo: () => { S.rows.splice(i, 0, removed); splitShip(); render(); } });
  },
  rowUp(el) { const i = S.rows.findIndex(r => r.id === el.dataset.r); if (i > 0) { [S.rows[i - 1], S.rows[i]] = [S.rows[i], S.rows[i - 1]]; render(); } },
  rowDown(el) { const i = S.rows.findIndex(r => r.id === el.dataset.r); if (i < S.rows.length - 1) { [S.rows[i + 1], S.rows[i]] = [S.rows[i], S.rows[i + 1]]; render(); } },
  rowImg(el) { const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'image/png,image/jpeg,image/webp'; inp.addEventListener('change', () => handleImage(inp.files[0], async url => { const r = S.rows.find(x => x.id === el.dataset.r); if (!r) return; r.img = await makeThumb(url, 160); el.innerHTML = thumb(r.img); persist(); }, { noSvg: true })); inp.click(); },
  switchCode(el) { setRowCode(S.rows.find(x => x.id === el.dataset.r), el.dataset.code); },
  retrySave() { saveSheet(); },
  async newSheet() {
    await flushSheet().catch(() => {});
    setSheet(null); render(); toast(t('newSheetReady'));
    const n = $('#sheetName'); if (n) n.focus();
  },
  async sheetList() {
    try { const d = await API.get('/costings'); S.sheets = d.costings; } catch (e) { toast(errMsg(e), { bad: true }); return; }
    modal(`<div class="row" style="justify-content:space-between"><h3>${t('allSheets')}</h3><button class="btn ghost icon" data-a="closeModal" aria-label="${t('close')}">${I('x')}</button></div>
      <div class="list" style="max-height:60vh;overflow:auto">${S.sheets.length ? S.sheets.map(c => `<div class="li" style="cursor:default"><span class="thumb">${I('calc')}</span><div class="grow"><div class="t">${esc(c.name)}${c.id === S.sheet.id ? ` <span class="badge or">${t('current')}</span>` : ''}</div><div class="small muted">${c.items} ${t('items')} · ${tk(c.total)} · ${esc(whenStr(c.updatedAt))}${c.by ? ' · ' + esc(c.by) : ''}</div></div>
        <button class="btn sec sm" data-a="openSheet" data-id="${c.id}">${t('open')}</button><button class="btn ghost sm danger" data-a="delSheet" data-id="${c.id}" aria-label="${t('delete')}">${I('trash')}</button></div>`).join('') : emptyRow(t('noSheets'))}</div>`);
  },
  async openSheet(el) {
    closeModal();
    try { await openSheet(el.dataset.id); go('costing'); render(); } catch (e) { toast(errMsg(e), { bad: true }); }
  },
  delSheet(el) {
    const id = el.dataset.id; const c = (S.sheets || []).find(x => x.id === id);
    confirmModal(t('delSheetQ'), (c ? c.name + '. ' : '') + t('cannotUndo'), t('delete'), async () => {
      try { await API.del('/costings/' + id); S.sheets = (S.sheets || []).filter(x => x.id !== id); S.dash = null; if (S.sheet.id === id) { setSheet(null); render(); } toast(t('sheetDeleted')); }
      catch (e) { toast(errMsg(e), { bad: true }); }
    });
  },
  genInv(el, e) {
    e.preventDefault();
    if (!S.rows.length) { toast(t('noRowsP'), { bad: true }); go('costing'); return; }
    const make = () => { setInv(buildInv(el.dataset.v)); go('invoice'); toast(el.dataset.v === 'PI' ? t('piReady') : t('ciReady')); };
    if (invDirty()) confirmModal(t('discardInvQ'), t('discardInvP'), t('continue'), make, false); else make();
  },
  refreshInv() { const keep = S.inv; S.inv = Object.assign({}, keep, { rows: rowsWithShares(), costingId: S.sheet.id }); render(); toast(t('refilled')); },
  invType(el) { S.inv.type = el.dataset.v; if (!S.invId) S.inv.no = nextInvNo(el.dataset.v); else S.inv.no = (el.dataset.v === 'PI' ? 'PI' : 'INV') + S.inv.no.replace(/^[A-Za-z]+/, ''); render(); },
  tpl(el) { S.inv.tpl = el.dataset.v; $$('.tpl').forEach(b => b.classList.toggle('on', b === el)); refreshA4(); paintInvStatus(); },
  logo() { $('#logoIn').click(); },
  rmLogo() { S.inv.logo = ''; render(); },
  sigImg() { $('#sigIn').click(); },
  rmSig() { S.inv.sig = ''; render(); },
  async saveInv(el) {
    const v = S.inv; if (!v) return;
    if (!String(v.no || '').trim()) { toast(t('needInvNo'), { bad: true }); const n = $('#no'); if (n) n.focus(); return; }
    const total = r2(invItems().reduce((a, b) => a + b.amt, 0));
    busy(el, true, t('saving'));
    try {
      const body = { data: v, total, costingId: v.costingId || null };
      const r = S.invId ? await API.put('/invoices/' + S.invId, body) : await API.post('/invoices', body);
      S.invId = r.invoice.id; S.invSavedJson = invJson();
      S.invList = [r.invoice].concat((S.invList || []).filter(x => x.id !== r.invoice.id));
      busy(el, false); render(); toast(t('invSavedToast'));
    } catch (e) { busy(el, false); toast(errMsg(e), { bad: true }); }
  },
  async invList() {
    try { const d = await API.get('/invoices'); S.invList = d.invoices; } catch (e) { toast(errMsg(e), { bad: true }); return; }
    modal(`<div class="row" style="justify-content:space-between"><h3>${t('savedInvoices')}</h3><button class="btn ghost icon" data-a="closeModal" aria-label="${t('close')}">${I('x')}</button></div>
      <div class="list" style="max-height:60vh;overflow:auto">${S.invList.length ? S.invList.map(i => `<div class="li" style="cursor:default"><span class="thumb">${I('file')}</span><div class="grow"><div class="t">${esc(i.no)} · ${esc(i.buyer || '—')}</div><div class="small muted">${i.type === 'PI' ? t('proforma') : t('commercial')} · ${i.currency === 'USD' ? usd(i.total) : tk(i.total)} · ${esc(whenStr(i.updatedAt))}${i.by ? ' · ' + esc(i.by) : ''}</div></div>
        <button class="btn sec sm" data-a="openInv" data-id="${i.id}">${t('open')}</button><button class="btn ghost sm danger" data-a="delInv" data-id="${i.id}" aria-label="${t('delete')}">${I('trash')}</button></div>`).join('') : emptyRow(t('noInvoices'))}</div>`);
  },
  async openInv(el) {
    const id = el.dataset.id;
    const open = async () => {
      closeModal();
      try { const d = await API.get('/invoices/' + id); const inv = d.invoice.data; inv.rows = normRows(inv.rows); inv.costingId = d.invoice.costingId; setInv(inv, d.invoice.id); go('invoice'); render(); }
      catch (e) { toast(errMsg(e), { bad: true }); }
    };
    if (invDirty() && S.invId !== id) confirmModal(t('discardInvQ'), t('discardInvP'), t('continue'), open, false); else open();
  },
  delInv(el) {
    const id = el.dataset.id; const i = (S.invList || []).find(x => x.id === id);
    confirmModal(t('delInvQ'), (i ? i.no + '. ' : '') + t('cannotUndo'), t('delete'), async () => {
      try { await API.del('/invoices/' + id); S.invList = (S.invList || []).filter(x => x.id !== id); if (S.invId === id) { S.invId = null; S.invSavedJson = ''; render(); } toast(t('invDeleted')); }
      catch (e) { toast(errMsg(e), { bad: true }); }
    });
  },
  async copyInv() {
    const v = S.inv; const items = invItems(); const cur = v.basis === 'usd' ? 'USD' : 'BDT';
    const txt = [`${v.type === 'PI' ? 'PROFORMA INVOICE' : 'COMMERCIAL INVOICE'} ${v.no}`, `Date: ${niceDate(v.date)}`, `From: ${v.sName}, ${v.sAddr}`, `To: ${v.bName}, ${v.bAddr}`, '', ...items.map((it, i) => `${i + 1}. ${it.name} | HS ${it.code} | ${it.qty} ${it.unit} x ${it.price} ${cur} = ${it.amt.toFixed(2)} ${cur}`), '', `Total: ${items.reduce((a, b) => a + b.amt, 0).toFixed(2)} ${cur}`].join('\n');
    try { await navigator.clipboard.writeText(txt); toast(t('copied')); } catch (e) { toast(t('copyFail'), { bad: true }); }
  },
  async pdf(el) {
    if (invBad().length) { toast(invBad().length + ' ' + t('invNoPrice'), { bad: true }); return; }
    el.disabled = true; const old = el.innerHTML; el.innerHTML = t('preparing');
    try {
      await loadLibs();
      const node = $('#a4');
      const canvas = await window.html2canvas(node, { scale: 2, backgroundColor: '#ffffff', useCORS: true, onclone: doc => { const w = doc.getElementById('a4wrap'); if (w) w.style.transform = 'none'; } });
      const { jsPDF } = window.jspdf;
      const pdf = new jsPDF({ unit: 'mm', format: 'a4' });
      addPages(pdf, canvas, node);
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
  dbAll() { S.db.sec = null; S.db.chap = null; S.db.limit = 150; render(); },
  dbSec(el) { const v = el.dataset.v; S.openSec = S.openSec === v && S.db.sec === v ? null : v; S.db.sec = v; S.db.chap = null; S.db.limit = 150; render(); },
  dbChap(el) { S.db.chap = el.dataset.v; S.db.limit = 150; render(); },
  dbReset() { S.db = { q: '', sec: null, chap: null, changed: false, limit: 150 }; render(); },
  dbChanged() { S.db = { q: '', sec: null, chap: null, changed: true, limit: 150 }; },
  dbMore() { S.db.limit += 300; render(); },
  saveSettings(el) { return saveCompany(el); },
  setLogo() { $('#setLogoIn').click(); },
  invite() {
    modal(`<div class="row" style="justify-content:space-between"><h3>${t('inviteMember')}</h3><button class="btn ghost icon" data-a="closeModal" aria-label="${t('close')}">${I('x')}</button></div>
    <form data-form="invite" novalidate style="display:grid;gap:14px">
      <label class="f">${t('fullName')}<input id="inn" autocomplete="off"></label>
      <label class="f">${t('email')}<input id="ine" type="email" autocomplete="off"></label>
      <label class="f">${t('role')}<select id="inr"><option value="staff">${t('staff')} · ${t('staffDesc')}</option><option value="owner">${t('owner')} · ${t('ownerDesc')}</option></select></label>
      <div class="ferr" id="inerr" role="alert"></div>
      <button class="btn pri" type="submit" id="inbtn">${t('sendInvite')}</button></form>`);
  },
  async resend(el) {
    const m = S.team[+el.dataset.i];
    busy(el, true);
    try {
      const r = await API.post('/team/' + m.id + '/resend');
      busy(el, false);
      if (r.emailed) toast(t('inviteResent') + ' ' + m.email);
      else linkModal(t('inviteLinkH') + ' · ' + m.name, t('inviteMsg'), r.inviteUrl);
    } catch (e) { busy(el, false); toast(errMsg(e), { bad: true }); }
  },
  rmMember(el) {
    const m = S.team[+el.dataset.i];
    confirmModal(t('removeQ'), `${m.name} (${m.email}) ${t('removeP')}`, t('remove'), async () => {
      try { await API.del('/team/' + m.id); S.team = S.team.filter(x => x.id !== m.id); render(); toast(m.name + ' ' + t('removedMember')); }
      catch (e) { toast(errMsg(e), { bad: true }); }
    });
  },
  /* admin: tariff import */
  pickCsv() { $('#csvIn').click(); },
  async tariffPreview(el) { await tariffSend(el, true); },
  async tariffImport(el) { await tariffSend(el, false); },
  tariffActivate(el) {
    confirmModal(t('activateQ'), t('activateP'), t('activate'), async () => {
      try { await API.post('/admin/tariff/' + el.dataset.id + '/activate'); await refreshTariff(); toast(t('tariffActivated')); }
      catch (e) { toast(errMsg(e), { bad: true }); }
    }, false);
  },
  tariffDelete(el) {
    confirmModal(t('delTariffQ'), t('cannotUndo'), t('delete'), async () => {
      try { await API.del('/admin/tariff/' + el.dataset.id); S.admin.versions = null; render(); toast(t('tariffDeleted')); }
      catch (e) { toast(errMsg(e), { bad: true }); }
    });
  }
};

async function refreshTariff() {
  const me = await API.get('/auth/me');
  S.tariffInfo = me.tariff;
  await loadTariff(true);
  S.admin.versions = null; S.dash = null;
  render();
}
function tariffFormNow() {
  const v = id => ($(id) || {}).value;
  const ait = v('#tdef_ait'), at = v('#tdef_at');
  return { label: v('#tlabel') || '', fiscalYear: v('#tfy') || '', official: !!($('#toff') || {}).checked, source: v('#tsrc') || '', ait: ait === '' || ait === undefined ? undefined : Number(ait), at: at === '' || at === undefined ? undefined : Number(at) };
}
function csvPicked(file) {
  if (!file) return;
  if (file.size > 3.5 * 1024 * 1024) { toast(t('csvTooBig'), { bad: true }); return; }
  const rd = new FileReader();
  rd.onload = () => { const a = S.admin; a.form = Object.assign({}, a.form, tariffFormNow()); a.file = String(rd.result || ''); a.fileName = file.name; a.preview = null; render(); };
  rd.onerror = () => toast(t('errGeneric'), { bad: true });
  rd.readAsText(file, 'utf-8');
}
async function tariffSend(el, dry) {
  const a = S.admin;
  const label = ($('#tlabel') || {}).value || '';
  if (!a.file) { toast(t('chooseCsv'), { bad: true }); return; }
  if (label.trim().length < 3) { $('#tlabel').classList.add('err'); toast(t('needLabel'), { bad: true }); return; }
  const defaults = {};
  ['ait', 'at'].forEach(k => { const v = ($('#tdef_' + k) || {}).value; if (v !== undefined && v !== '') defaults[k] = Number(v); });
  const body = { csv: a.file, label: label.trim(), fiscalYear: ($('#tfy') || {}).value || '', official: !!($('#toff') || {}).checked, source: ($('#tsrc') || {}).value || '', defaults, dryRun: dry };
  a.form = { label: body.label, fiscalYear: body.fiscalYear, official: body.official, source: body.source, ait: defaults.ait, at: defaults.at };
  busy(el, true, dry ? t('checking') : t('importing'));
  try {
    const r = await API.post('/admin/tariff', body);
    busy(el, false);
    if (dry) { a.preview = r; render(); }
    else { a.preview = null; a.file = ''; a.fileName = ''; toast(t('tariffImported') + ' ' + r.count + ' ' + t('lines')); await refreshTariff(); }
  } catch (e) {
    busy(el, false);
    a.preview = e.data && e.data.errors ? { count: 0, skipped: 0, errors: e.data.errors, errorCount: e.data.errors.length } : null;
    toast(errMsg(e), { bad: true }); render();
  }
}

V.tariff = () => {
  const a = S.admin;
  if (!a.versions) ensure('tversions', () => API.get('/admin/tariff').then(d => { a.versions = d.versions; }));
  const f = a.form || {};
  return pageHead(t('nav_tariff'), t('tariffAdminSub')) + `
  <div style="display:grid;gap:20px;max-width:1000px">
    <section class="card pad" style="display:grid;gap:16px"><h3>${t('importH')}</h3>
      <p class="small muted">${t('importP')}</p>
      <div class="row"><button class="btn sec" data-a="pickCsv">${I('upload')} ${t('pickCsvBtn')}</button><span class="small">${esc(a.fileName || t('noFile'))}</span>
        <input type="file" id="csvIn" accept=".csv,text/csv,text/plain" hidden></div>
      <div class="grid2"><label class="f">${t('tariffName')}<input id="tlabel" value="${esc(f.label || 'NBR Customs Tariff 2026-27')}"></label><label class="f">${t('fiscalYear')}<input id="tfy" value="${esc(f.fiscalYear || '2026-27')}"></label></div>
      <label class="f">${t('sourceNote')}<input id="tsrc" value="${esc(f.source || '')}" placeholder="${t('sourcePh')}"></label>
      <div class="grid3"><label class="f">${t('defAit')}<span class="hint">${t('defHint')}</span><input id="tdef_ait" type="number" step="0.01" min="0" value="${f.ait ?? ''}"></label><label class="f">${t('defAt')}<span class="hint">${t('defHint')}</span><input id="tdef_at" type="number" step="0.01" min="0" value="${f.at ?? ''}"></label></div>
      <label class="chk"><input id="toff" type="checkbox" ${f.official ? 'checked' : ''}> ${t('markOfficial')}</label>
      <div class="row"><button class="btn sec" data-a="tariffPreview">${t('checkFile')}</button><button class="btn pri" data-a="tariffImport">${I('upload')} ${t('importActivate')}</button></div>
      ${a.preview ? `<div class="card pad" style="display:grid;gap:8px;background:var(--bg)"><b>${a.preview.count} ${t('linesFound')} · ${a.preview.skipped} ${t('rowsSkipped')}</b>
        ${a.preview.errors && a.preview.errors.length ? `<div class="small" style="color:var(--bad)">${a.preview.errorCount} ${t('problems')}:<br>${a.preview.errors.slice(0, 12).map(esc).join('<br>')}</div>` : `<div class="small" style="color:var(--ok)">${t('noProblems')}</div>`}
        ${a.preview.unknown && Object.keys(a.preview.unknown).length ? `<div class="small" style="color:var(--warn)">${t('unknownRates')} ${Object.entries(a.preview.unknown).map(([k, n]) => `${k} (${n})`).join(', ')}</div>` : ''}
        ${a.preview.sample ? `<div class="tw"><table><thead><tr><th>${t('hsCode')}</th><th>${t('description')}</th><th>${t('rates')}</th></tr></thead><tbody>${a.preview.sample.map(l => `<tr><td class="code">${esc(l.code)}</td><td>${esc(l.en)}</td><td><div class="rates">${rateChips(l.r)}</div></td></tr>`).join('')}</tbody></table></div>` : ''}</div>` : ''}
    </section>
    <section class="card pad" style="display:grid;gap:12px"><h3>${t('versionsH')}</h3>
      ${!a.versions ? skList() : `<div class="tw"><table class="stack"><thead><tr><th>${t('tariffName')}</th><th>${t('lines')}</th><th>${t('status')}</th><th></th></tr></thead><tbody>
      ${a.versions.map(v => `<tr><td><b>${esc(v.label)}</b><div class="small muted">${esc(v.fiscal_year)} · ${esc(whenStr(v.created_at))} · ${esc(v.imported_by)}</div></td><td class="num">${v.line_count}</td>
        <td>${v.active ? `<span class="badge ok">${t('activeNow')}</span>` : ''} ${v.official ? `<span class="badge navy">${t('official')}</span>` : v.source === 'DutyDeck sample data' ? `<span class="badge">${t('sampleWord')}</span>` : ''}</td>
        <td style="text-align:right">${v.active ? '' : `${v.source === 'DutyDeck sample data' ? '' : `<button class="btn sec sm" data-a="tariffActivate" data-id="${v.id}">${t('activate')}</button>`}<button class="btn ghost sm danger" data-a="tariffDelete" data-id="${v.id}">${t('delete')}</button>`}</td></tr>`).join('')}
      </tbody></table></div>`}
    </section>
  </div>`;
};

/* forms */
const F = {
  /* the photo was read wrongly: the typed name leads, the photos go along */
  fixSeen() {
    const i = $('#seenFix'), v = i.value.trim(); if (!v) { i.focus(); return; }
    S.finder.desc = v; S.finder.facts = ''; const b = $('#fdesc'); if (b) b.value = v; runFind();
  },
  answers(form) {
    const f = S.finder, got = [];
    (f.result.questions || []).forEach((q, i) => {
      const plain = Array.isArray(q), inp = $(`input[data-q="${i}"]`, form), o = plain ? null : q.options[f.ans[i]];
      const a = inp ? inp.value.trim() : LE(o);
      if (a) got.push(`${LE(plain ? q : q.q)} ${a}`);
    });
    if (!got.length) { const x = $('input, .chip', form); if (x) x.focus(); return; }
    f.facts = [f.facts, ...got].filter(Boolean).join('; ').slice(0, 600);
    if (f.desc.trim().length < 2 && !f.imgs.length && f.result.product) { f.desc = f.result.product[0]; const b = $('#fdesc'); if (b) b.value = f.desc; }
    runFind();
  },
  quick() { A.quickLook(); },
  async login() {
    const e = $('#le').value.trim(), p = $('#lp').value;
    $('#le').classList.toggle('err', !emailOk(e)); $('#lp').classList.toggle('err', !p);
    if (!emailOk(e)) { fail('lerr', t('badEmail')); return; }
    if (!p) { fail('lerr', t('badPw')); return; }
    fail('lerr', '');
    const b = $('#lbtn'); busy(b, true, t('signingIn'));
    try { const d = await API.post('/auth/login', { email: e, password: p }); await setSession(d); afterAuth(t('signedIn')); }
    catch (err) { busy(b, false); fail('lerr', err); }
  },
  async signup() {
    const v = id => $('#' + id).value.trim();
    const checks = [['sn', v('sn').length > 1, 'needName'], ['sc', v('sc').length > 1, 'needCompany'], ['se', emailOk(v('se')), 'badEmail'], ['sm', /^(\+?880|0)1[3-9]\d{8}$/.test(v('sm').replace(/[\s-]/g, '')), 'badMobile'], ['sp', $('#sp').value.length >= 8, 'badPw8']];
    let first = null;
    checks.forEach(([id, ok, msg]) => { $('#' + id).classList.toggle('err', !ok); if (!ok && !first) first = msg; });
    if (!first && !$('#sa').checked) first = 'needAgree';
    if (first) { fail('serr', t(first)); return; }
    fail('serr', '');
    const b = $('#sbtn'); busy(b, true, t('creating'));
    try { const d = await API.post('/auth/signup', { name: v('sn'), company: v('sc'), email: v('se'), mobile: v('sm'), password: $('#sp').value }); await setSession(d); afterAuth(t('accCreated')); }
    catch (err) { busy(b, false); fail('serr', err); }
  },
  async forgot() {
    const e = $('#fe').value.trim();
    if (!emailOk(e)) { $('#fe').classList.add('err'); fail('ferr', t('badEmail')); return; }
    const b = $('#fbtn'); busy(b, true);
    try {
      const d = await API.post('/auth/forgot', { email: e });
      $('#fwrap').innerHTML = d.emailEnabled
        ? `<div class="card pad" style="display:grid;gap:10px"><span style="color:var(--ok)">${I('check').replace('<svg', '<svg width="32" height="32"')}</span><h2>${t('checkInbox')}</h2><p class="muted">${t('checkInboxP')}</p></div>`
        : `<div class="card pad" style="display:grid;gap:10px"><span style="color:var(--amber, #B98A2E)">${I('info').replace('<svg', '<svg width="32" height="32"')}</span><h2>${t('noEmailH')}</h2><p class="muted">${t('noEmailP')}</p></div>`;
    } catch (err) { busy(b, false); fail('ferr', err); }
  },
  async reset() {
    const p = $('#rp').value;
    if (p.length < 8) { $('#rp').classList.add('err'); fail('rerr', t('badPw8')); return; }
    const b = $('#rbtn'); busy(b, true);
    try { const d = await API.post('/auth/reset', { token: hashParam('t'), password: p }); await setSession(d); afterAuth(t('pwChanged')); }
    catch (err) { busy(b, false); fail('rerr', err); }
  },
  async accept() {
    const n = $('#an').value.trim(), p = $('#ap').value;
    $('#an').classList.toggle('err', n.length < 2); $('#ap').classList.toggle('err', p.length < 8);
    if (n.length < 2) { fail('aerr', t('needName')); return; }
    if (p.length < 8) { fail('aerr', t('badPw8')); return; }
    const b = $('#abtn'); busy(b, true);
    try { const d = await API.post('/auth/accept', { token: hashParam('t'), name: n, password: p }); await setSession(d); afterAuth(t('welcomeTeam')); }
    catch (err) { busy(b, false); fail('aerr', err); }
  },
  async password() {
    const c = $('#pwc').value, n = $('#pwn').value;
    if (!c) { fail('pwerr', t('badPw')); return; }
    if (n.length < 8) { $('#pwn').classList.add('err'); fail('pwerr', t('badPw8')); return; }
    const b = $('#pwbtn'); busy(b, true, t('saving'));
    try { await API.post('/auth/password', { current: c, next: n }); busy(b, false); $('#pwc').value = ''; $('#pwn').value = ''; fail('pwerr', ''); toast(t('pwChanged')); }
    catch (err) { busy(b, false); fail('pwerr', err); }
  },
  async invite() {
    const n = $('#inn').value.trim(), e = $('#ine').value.trim().toLowerCase(), r = $('#inr').value;
    $('#inn').classList.toggle('err', n.length < 2); $('#ine').classList.toggle('err', !emailOk(e));
    if (n.length < 2) { fail('inerr', t('needName')); return; }
    if (!emailOk(e)) { fail('inerr', t('badEmail')); return; }
    if (S.team.some(m => m.email.toLowerCase() === e)) { $('#ine').classList.add('err'); fail('inerr', t('dupMember')); return; }
    const b = $('#inbtn'); busy(b, true);
    try {
      const d = await API.post('/team', { name: n, email: e, role: r });
      S.team.push(d.member);
      closeModal(); render();
      if (d.emailed) toast(t('inviteSent') + ' ' + e);
      else linkModal(t('inviteLinkH') + ' · ' + n, t('inviteMsg'), d.inviteUrl);
    } catch (err) { busy(b, false); fail('inerr', err); }
  },
  addCmp() {
    const inp = $('#cmpAdd'), v = inp.value.trim(), code = SX.norm(v);
    const add = c => { if (!S.compare.codes.includes(c)) S.compare.codes = S.compare.codes.concat([c]).slice(-6); render(); };
    if (code && line(code)) return add(code);
    if (v && !/^[\d.\s]+$/.test(v)) return pickCode(t('addCode'), add, v);
    inp.classList.add('err'); toast(t('codeNotFound'), { bad: true });
  },
  codeSearch() {
    const code = SX.norm($('#ocode').value), first = $('#ocres [data-code]');
    if (code && line(code)) A.codePick({ dataset: { code } }); else if (first) A.codePick(first); else { $('#ocode').classList.add('err'); fail('ocerr', t('codeNotFound')); }
  },
  async rates() {
    const code = $('#rtcode').value, ins = $$('[data-rate]');
    const v = ins.map(i => (i.value.trim() === '' ? NaN : Number(i.value)));
    ins.forEach((i, k) => i.classList.toggle('err', !(v[k] >= 0 && v[k] <= 1000)));
    if (v.some(x => !(x >= 0 && x <= 1000))) { fail('rterr', t('ratesAll')); return; }
    const b = $('#rtbtn'); busy(b, true, t('saving'));
    try { const d = await API.put('/rates/' + encodeURIComponent(code), { rates: v }); OWN.set(d.code, d.rates); closeModal(); const y = window.scrollY; render(); window.scrollTo(0, y); toast(t('ratesSaved') + ' ' + d.code); }
    catch (err) { busy(b, false); fail('rterr', err); }
  },
  gsearch() { S.db.q = $('#gq').value.trim(); S.db.sec = null; S.db.chap = null; S.db.changed = false; S.db.limit = 150; go('database'); }
};
async function saveCompany(el, okMsg) {
  const s = Object.assign({}, S.settings); let bad = false;
  $$('[data-set]').forEach(inp => { const k = inp.dataset.set; if (inp.type === 'number') { const v = parseFloat(inp.value); const ok = v >= 0 && (k !== 'rate' || v > 0); inp.classList.toggle('err', !ok); if (!ok) bad = true; else s[k] = v; } else { const ok = k !== 'company' || inp.value.trim().length > 1; inp.classList.toggle('err', !ok); if (!ok) bad = true; else s[k] = inp.value.trim(); } });
  if (bad) { toast(t('fixFields'), { bad: true }); return; }
  if (s.email && !emailOk(s.email)) { $('#set_email').classList.add('err'); toast(t('badEmail'), { bad: true }); return; }
  const btn = el && el.tagName === 'BUTTON' ? el : $('[data-a="saveSettings"]');
  busy(btn, true, t('saving'));
  try { const r = await API.put('/company', s); S.settings = Object.assign({}, defaultSettings, r.company); busy(btn, false); render(); toast(okMsg || t('settingsSaved')); }
  catch (e) { busy(btn, false); render(); toast(errMsg(e), { bad: true }); }
}
/* choose a code by number or by product name */
let PICK = null;
function pickCode(title, fn, q = '') {
  modal(`<div class="row" style="justify-content:space-between"><h3>${esc(title)}</h3><button class="btn ghost icon" data-a="closeModal" aria-label="${t('close')}">${I('x')}</button></div>
    <form data-form="codeSearch" novalidate style="display:grid;gap:12px">
      <label class="f">${t('codeOrName')}<input id="ocode" data-in="ocode" value="${esc(q)}" placeholder="${t('codeOrNamePh')}" autocomplete="off"></label>
      <div class="ferr" id="ocerr" role="alert"></div>
      <div id="ocres" class="list" style="max-height:50vh;overflow:auto">${codeHits(q)}</div></form>`);
  PICK = fn;
  const i = $('#ocode'); if (i) i.focus();
}
function codeHits(q) {
  q = q.trim(); if (q.length < 2) return '';
  const old = S.db; S.db = { q, sec: null, chap: null, changed: false };
  let list = dbFind().slice(0, 12); S.db = old;
  const typed = SX.norm(q); if (typed && line(typed) && !list.includes(typed)) list = [typed].concat(list);
  return list.map(c => { const l = line(c); return `<button type="button" class="li" data-a="codePick" data-code="${c}"><div class="grow"><b class="code">${c}</b><div class="small muted">${esc(L(l.d))}</div></div></button>`; }).join('') || emptyRow(t('noLinesH'));
}
/* put another code on a product; the old one stays as the one to compare with */
function setRowCode(r, code) {
  if (code === r.code) return;
  WITH.set(r.id, r.code);
  r.cands = Array.from(new Set(r.cands.concat([r.code, code]))).slice(-4); r.code = code;
  updateRowDom(r.id); persist(); toast(t('codeSwitched') + ' ' + code);
}
/* the company's own rates for a code */
function ratesModal(code) {
  const ln = line(code); if (!ln) { toast(t('codeNotFound'), { bad: true }); return; }
  modal(`<div class="row" style="justify-content:space-between"><h3>${t('ratesH')} <span class="code">${esc(code)}</span></h3><button class="btn ghost icon" data-a="closeModal" aria-label="${t('close')}">${I('x')}</button></div>
    <p class="small muted">${esc(L(ln.d))}</p>
    <p class="small">${t('ratesP')} <a href="${D.SRC.tariff}" target="_blank" rel="noopener">${t('openNbr')}</a></p>
    <form data-form="rates" novalidate style="display:grid;gap:14px"><input type="hidden" id="rtcode" value="${esc(code)}">
      <div class="grid3">${['CD', 'SD', 'RD', 'VAT', 'AIT', 'AT'].map((k, i) => `<label class="f">${k} %<input data-rate="${i}" type="number" min="0" max="1000" step="0.01" inputmode="decimal" value="${ln.r[i] === null ? '' : ln.r[i]}" title="${esc(t('d_' + k))}"></label>`).join('')}</div>
      <div class="ferr" id="rterr" role="alert"></div>
      <div class="row"><button class="btn pri" type="submit" id="rtbtn">${t('saveRates')}</button>${ln.own ? `<button type="button" class="btn ghost" data-a="clearRates" data-code="${esc(code)}">${t('clearRates')}</button>` : ''}</div></form>`);
}

/* Enter moves to the next box, then to the next product, and at the end to "Add product" */
function nextField(el) {
  const list = el.closest('#plist'), all = $$(list ? '#plist .pgridr input' : '#cost input').filter(x => !x.disabled), n = all[all.indexOf(el) + 1];
  if (n) n.focus(); else if (list) $('.paddbtn').focus(); else el.blur();
}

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
  if (e.key === 'Enter' && !e.isComposing && e.target.tagName === 'INPUT' && e.target.closest('#cost')) { e.preventDefault(); nextField(e.target); }
  if ((e.key === 'Enter' || e.key === ' ') && e.target.id === 'drop') { e.preventDefault(); $('#fimg').click(); }
});
document.addEventListener('submit', e => { const f = e.target.closest('[data-form]'); if (!f) return; e.preventDefault(); F[f.dataset.form](f); });
document.addEventListener('focusin', e => {
  const pr = e.target.closest('#plist [data-row]');
  if (pr && S.at !== pr.dataset.row) { S.at = pr.dataset.row; paintSide(); }
  // typing replaces the number that is there
  if (e.target.type === 'number' && e.target.closest('#cost')) e.target.select();
});
let dbT;
document.addEventListener('input', e => {
  const el = e.target;
  if (el.dataset.k && el.dataset.r) {
    const r = S.rows.find(x => x.id === el.dataset.r); if (!r) return;
    const k = el.dataset.k;
    if (k === 'name') r.name = el.value; else if (el.type === 'number') r[k] = el.value === '' ? NaN : parseFloat(el.value);
    if (k === 'rate' || k === 'arate') syncRates(el);
    if (k === 'qty' || k === 'price') splitShip();
    updateRowDom(r.id); persist(); return;
  }
  if (el.dataset.ship) {
    const v = parseFloat(el.value); el.classList.toggle('err', v < 0);
    S.ship[el.dataset.ship] = v > 0 ? v : 0; splitShip(); paintTotals(); persist(); return;
  }
  if (el.dataset.allrate) {
    const v = parseFloat(el.value); el.classList.toggle('err', !(v > 0));
    if (v > 0) setAllRates(el.dataset.allrate, v, el);
    return;
  }
  if (el.dataset.cost || el.dataset.costamt || el.dataset.costname) {
    const n = el.value === '' ? null : parseFloat(el.value);
    if (el.dataset.costname) setCosts(c => { c.items[+el.dataset.costname].name = el.value; });
    else {
      setCosts(c => { if (el.dataset.cost) c[el.dataset.cost] = n; else c.items[+el.dataset.costamt].amt = n; });
      el.classList.toggle('err', n < 0); paintTotals();
    }
    persist(); return;
  }
  if (el.dataset.inv) {
    const k = el.dataset.inv; S.inv[k] = el.type === 'number' ? (parseFloat(el.value) || 0) : el.value;
    if (k === 'no') S.invTouched = true;
    refreshA4(); paintInvStatus(); return;
  }
  const k = el.dataset.in;
  if (k === 'sheetName') { S.sheet.name = el.value.slice(0, 120); persist(); return; }
  if (k === 'ocode') { el.classList.remove('err'); fail('ocerr', ''); clearTimeout(dbT); dbT = setTimeout(() => { const box = $('#ocres'); if (box) box.innerHTML = codeHits(el.value); }, 150); return; }
  if (k === 'fdesc') { S.finder.desc = el.value; S.finder.facts = ''; el.classList.remove('err'); }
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
    if (el.dataset.k === 'term') { splitShip(); paintShip(); }
    updateRowDom(r.id); persist(); return;
  }
  if (el.dataset.inv === 'basis') { S.inv.basis = el.value; render(); return; }
  if (el.dataset.inv && el.tagName === 'SELECT') { S.inv[el.dataset.inv] = el.value; refreshA4(); paintInvStatus(); return; }
  if (el.dataset.ch === 'forg') S.finder.origin = el.value;
  if (el.dataset.ch === 'dbch') { S.db.changed = el.checked; render(); }
  if (el.dataset.ch === 'mrole') {
    const m = S.team[+el.dataset.i]; if (!m) return; const old = m.role, role = el.value; el.disabled = true;
    API.patch('/team/' + m.id, { role }).then(() => { m.role = role; render(); toast(m.name + ' → ' + t(role)); })
      .catch(err => { m.role = old; render(); toast(errMsg(err), { bad: true }); });
  }
  if (el.id === 'fimg') { finderImages(el.files); el.value = ''; }
  if (el.id === 'logoIn') handleImage(el.files[0], url => { S.inv.logo = url; render(); });
  if (el.id === 'sigIn') handleImage(el.files[0], url => { S.inv.sig = url; render(); });
  if (el.id === 'setLogoIn') { handleImage(el.files[0], url => { S.settings.logo = url; saveCompany(null, t('logoUpdated')); }, { maxSide: 400 }); el.value = ''; }
  if (el.id === 'csvIn') { csvPicked(el.files[0]); el.value = ''; }
});
['dragover', 'dragleave', 'drop'].forEach(ev => document.addEventListener(ev, e => {
  const d = e.target.closest && e.target.closest('#drop'); if (!d) return;
  e.preventDefault();
  d.classList.toggle('over', ev === 'dragover');
  if (ev === 'drop') finderImages(e.dataTransfer.files);
}));
document.addEventListener('paste', e => {
  const fs = Array.from((e.clipboardData && e.clipboardData.files) || []).filter(f => /^image\//.test(f.type));
  if (fs.length && route() === 'finder') { e.preventDefault(); finderImages(fs); }
});
window.addEventListener('hashchange', () => {
  // a new version went live while this page was open; never at the cost of unsaved work
  if (API.stale && ['saved', undefined].includes(S.sheet.status) && !invDirty()) { location.reload(); return; }
  render(); window.scrollTo(0, 0); });
window.addEventListener('resize', () => fitA4());

/* A long invoice runs over several A4 pages, cut between rows and blocks. */
function addPages(pdf, canvas, node) {
  const sc = canvas.width / node.offsetWidth, page = Math.floor(canvas.width * 297 / 210);
  const top0 = node.getBoundingClientRect(), k = node.offsetWidth / top0.width;
  const cuts = $$('tr, .pp, .tots, .sig, .hd', node).map(e => Math.floor((e.getBoundingClientRect().top - top0.top) * k * sc)).sort((a, b) => a - b);
  let y = 0, n = 0;
  while (y < canvas.height - 2) {
    let end = Math.min(canvas.height, y + page);
    if (end < canvas.height) { const c = cuts.filter(v => v > y + page * 0.3 && v <= end).pop(); if (c) end = c; }
    const part = document.createElement('canvas'); part.width = canvas.width; part.height = end - y;
    const cx = part.getContext('2d'); cx.fillStyle = '#fff'; cx.fillRect(0, 0, part.width, part.height);
    cx.drawImage(canvas, 0, y, canvas.width, end - y, 0, 0, canvas.width, end - y);
    if (n++) pdf.addPage();
    pdf.addImage(part.toDataURL('image/jpeg', .92), 'JPEG', 0, 0, 210, part.height * 210 / part.width);
    y = end;
  }
}

/* lazy libs for PDF */
let libP;
function loadLibs() {
  if (window.html2canvas && window.jspdf) return Promise.resolve();
  const add = src => new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error('load')); document.head.appendChild(s); });
  libP = libP || Promise.all([add('js/vendor/html2canvas.min.js'), add('js/vendor/jspdf.umd.min.js')]).catch(e => { libP = null; throw e; });
  return libP;
}

/* ---------- boot ---------- */
function setupScreen(code) {
  const msg = code === 'no_secret' ? t('setupSecret') : t('setupDb');
  $('#app').innerHTML = `<main class="wrap" style="max-width:560px;padding:80px 20px"><h1 style="font-size:28px;margin-bottom:12px">${t('setupH')}</h1><p class="muted">${esc(msg)}</p><p style="margin-top:20px"><button class="btn pri" onclick="location.reload()">${t('tryAgain')}</button></p></main>`;
}
async function boot() {
  API.onExpired(() => { if (!S.auth) return; clearSession(); sessionStorage.setItem('dd_next', location.hash); go('login'); toast(t('sessionExpired'), { bad: true }); });
  try {
    const d = await API.get('/auth/me', { quiet: true });
    if (d.user) await setSession(d);
    else { S.features = d.features || S.features; S.tariffInfo = d.tariff || null; }
  } catch (e) {
    if (e && (e.code === 'no_database' || e.code === 'no_secret')) { setupScreen(e.code); return; }
    if (!(e && e.status === 401)) toast(errMsg(e), { bad: true });
  }
  S.booted = true;
  render();
}
boot();
}

'use strict';
/* Core: helpers, permissions, navigation, modals, printing, data loading. */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ymd = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const today = () => ymd(new Date());
const monthOf = s => String(s).slice(0, 7) + '-01';
const addMonths = (s, n) => { const d = new Date(monthOf(s) + 'T00:00:00'); d.setMonth(d.getMonth() + n); return ymd(d); };
const r2 = x => Math.round((+x || 0) * 100) / 100;
const num = v => (v === '' || v == null || isNaN(+v)) ? 0 : +v;
const nf = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const nq = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 3 });
const fmtDate = s => { if (!s) return '—'; const d = new Date(String(s).length > 10 ? s : s + 'T00:00:00'); return isNaN(d) ? '—' : d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }); };
const fmtDT = x => { if (!x) return '—'; const d = new Date(x); return isNaN(d) ? '—' : fmtDate(ymd(d)) + ', ' + d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }); };
const monthName = s => new Date(monthOf(s) + 'T00:00:00').toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
const slug = s => String(s).toLowerCase().replace(/[^a-z]+/g, '-').replace(/^-|-$/g, '');
const lsGet = k => { try { return localStorage.getItem(k); } catch { return null; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch { /* ignore */ } };

const PRESETS = { emerald: '#059669', blue: '#2563eb', crimson: '#dc2626', purple: '#7c3aed', orange: '#ea580c', teal: '#0d9488', pink: '#db2777', slate: '#334155' };
const ROLES = [['admin', 'Administrator'], ['manager', 'Manager'], ['accounts', 'Accounts'], ['store', 'Store / Dispatch'], ['agent', 'Sales agent']];
const roleName = r => r === 'pending' ? 'Waiting for approval' : (ROLES.find(x => x[0] === r) || [0, r || '—'])[1];
const AREAS = [['sales', 'Sales & invoices'], ['collections', 'Payments & day closing'], ['customers', 'Customers'], ['orders', 'Orders'], ['stock', 'Stock'], ['expenses', 'Expenses'],
  ['products', 'Products & prices'], ['costs', 'Product costs'], ['agents', 'Agents & areas'], ['commissions', 'Commissions'], ['reports', 'Profit & reports'], ['settings', 'Settings']];
const ENGAGE = { full_time: 'Full-time', part_time: 'Part-time', commission: 'Commission only' };
const PAY_METHODS = ['Cash', 'Bank transfer', 'Cheque', 'Card', 'Mobile wallet', 'Other'];
const COLLECTORS = { agent: 'Agent', driver: 'Driver', office: 'Office' };
const MOVES = ['Production receipt', 'Purchase receipt', 'Return in', 'Damage', 'Adjustment'];
const ORDER_STATUS = ['New', 'Confirmed', 'Preparing', 'Dispatched', 'Delivered', 'Cancelled', 'Returned'];
const DEFAULTS = { shopName: 'Thalawaththage Products', tagline: '', address: '', phone: '', email: '', website: '', logo: '', signature: '', currency: 'Rs.', taxLabel: 'VAT', taxRate: 0, theme: 'emerald', accent: '',
  expenseCats: 'Other', invoiceNote: '', paymentInfo: '', capital: 0, allocation: [], forecast: {} };

const S = { settings: { ...DEFAULTS }, areas: [], agents: [], products: [], costs: {}, customers: [], invoices: [], orders: [], moves: [], expenses: [], closings: [], rules: [], targets: [], users: [], perms: [], stock: {} };
const ME = { profile: null, perms: null, mode: 'auto' };
let current = 'dashboard', UI = {};
const VIEWS = {}, ACT = {}, CHG = {};

/* ---- permissions: area levels none < view < edit < full (administrator always full) ---- */
const LV = { none: 0, view: 1, edit: 2, full: 3 };
const lvl = a => ME.profile?.role === 'admin' ? 3 : LV[ME.perms?.[a] || 'none'];
const can = (a, act = 'r') => lvl(a) >= ({ r: 1, w: 2, d: 3 }[act]);
const isAdmin = () => ME.profile?.role === 'admin';
const isAgent = () => ME.profile?.role === 'agent';
const myAgent = () => ME.profile?.agent_id || null;
const NAV = [['dashboard', 'Dashboard', null], ['sales', 'Daily Sales', 'sales'], ['orders', 'Orders', 'orders'], ['customers', 'Customers', 'customers'], ['products', 'Products', 'products'],
  ['agents', 'Agents & Areas', 'agents'], ['stock', 'Stock', 'stock'], ['expenses', 'Expenses', 'expenses'], ['commissions', 'Commissions', 'commissions'],
  ['profit', 'Company Profit', 'reports'], ['forecast', 'Forecast', 'reports'], ['reports', 'Reports', 'reports'], ['users', 'Staff & Roles', '#admin'], ['settings', 'Settings', null]];
const BOTTOM = [['dashboard', 'Home'], ['sales', 'Sales'], ['commissions', 'Pay'], ['profit', 'Profit']];
const viewAllowed = k => { const n = NAV.find(x => x[0] === k); if (!n) return false; if (n[2] === '#admin') return isAdmin(); return !n[2] || can(n[2], 'r'); };

/* ---- money and invoice maths ---- */
const money = n => `${esc(S.settings.currency)} ${nf.format(n || 0)}`;
const lineNet = l => r2(num(l.qty) * num(l.unit_price) - num(l.discount));
const invSub = i => r2((i.invoice_lines || []).reduce((a, l) => a + lineNet(l), 0));
const invTotal = i => r2(invSub(i) * (1 + num(i.tax_rate) / 100));
const invPaid = i => r2((i.payments || []).reduce((a, p) => a + num(p.amount), 0));
const invBal = i => r2(invTotal(i) - invPaid(i));
const invStatus = i => { const b = invBal(i); if (b <= 0.005) return 'Paid'; return invPaid(i) > 0 ? 'Part-paid' : 'Unpaid'; };
const byId = (list, id) => list.find(x => x.id === id);
const agentName = id => byId(S.agents, id)?.name || '—';
const custName = id => byId(S.customers, id)?.name || '—';
const prodName = id => { const p = byId(S.products, id); return p ? `${p.name}${p.pack ? ' (' + p.pack + ')' : ''}` : '—'; };
const areaName = id => byId(S.areas, id)?.name || '—';
const customerOwing = cid => r2(S.invoices.filter(i => i.customer_id === cid).reduce((a, i) => a + invBal(i), 0));
const priceFor = (p, qty) => { let best = num(p?.wholesale_price); let bq = 0; (p?.price_breaks || []).forEach(b => { if (qty >= num(b.qty) && num(b.qty) >= bq && num(b.price) > 0) { best = num(b.price); bq = num(b.qty); } }); return best; };

/* ---- html helpers ---- */
const badge = s => `<span class="badge b-${slug(s)}">${esc(s)}</span>`;
const empty = (t, p = '', a = '') => `<div class="empty"><h4>${esc(t)}</h4><div>${esc(p)}</div>${a ? `<div style="margin-top:12px">${a}</div>` : ''}</div>`;
const opts = (list, sel) => list.map(o => { const [v, l] = Array.isArray(o) ? o : [o, o]; return `<option value="${esc(v)}"${String(v) === String(sel ?? '') ? ' selected' : ''}>${esc(l)}</option>`; }).join('');
const field = (label, input, cls = '') => `<label class="field ${cls}"><span>${label}</span>${input}</label>`;
const val = id => { const e = document.getElementById(id); return e ? e.value : ''; };
const ICONS = {
  dashboard: '<rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/>',
  sales: '<path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><line x1="3" y1="6" x2="21" y2="6"/><path d="M16 10a4 4 0 0 1-8 0"/>',
  orders: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/>',
  customers: '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
  products: '<path d="M20.59 13.41 13.42 20.58a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z"/><line x1="7" y1="7" x2="7.01" y2="7"/>',
  agents: '<path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/>',
  stock: '<path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><polyline points="3.27 6.96 12 12.01 20.73 6.96"/><line x1="12" y1="22.08" x2="12" y2="12"/>',
  expenses: '<path d="M20 12V8H6a2 2 0 0 1 0-4h12v4"/><path d="M4 6v12a2 2 0 0 0 2 2h14v-4"/><path d="M18 12a2 2 0 0 0 0 4h4v-4z"/>',
  commissions: '<line x1="19" y1="5" x2="5" y2="19"/><circle cx="6.5" cy="6.5" r="2.5"/><circle cx="17.5" cy="17.5" r="2.5"/>',
  profit: '<polyline points="23 6 13.5 15.5 8.5 10.5 1 18"/><polyline points="17 6 23 6 23 12"/>',
  forecast: '<rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/>',
  reports: '<line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/>',
  users: '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><polyline points="16 11 18 13 22 9"/>',
  settings: '<line x1="4" y1="21" x2="4" y2="14"/><line x1="4" y1="10" x2="4" y2="3"/><line x1="12" y1="21" x2="12" y2="12"/><line x1="12" y1="8" x2="12" y2="3"/><line x1="20" y1="21" x2="20" y2="16"/><line x1="20" y1="12" x2="20" y2="3"/><line x1="1" y1="14" x2="7" y2="14"/><line x1="9" y1="8" x2="15" y2="8"/><line x1="17" y1="16" x2="23" y2="16"/>',
  leaf: '<path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10z"/><path d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12"/>',
  plus: '<line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>', menu: '<line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="18" x2="21" y2="18"/>',
  download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>', upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/>',
  x: '<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>', moon: '<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>',
  sun: '<circle cx="12" cy="12" r="5"/><line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/><line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/>',
  printer: '<polyline points="6 9 6 2 18 2 18 9"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/>'
};
const ic = (n, s = 20) => `<svg class="ic" viewBox="0 0 24 24" width="${s}" height="${s}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[n] || ''}</svg>`;

/* ---- screen plumbing ---- */
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('show'), 3200); }
function showErr(err) { console.error(err); toast(err?.offline ? err.message : (err?.message || String(err))); }
function openModal(title, body, footer = '', cls = '') {
  $('#modal-root').innerHTML = `<div class="overlay"><div class="modal ${cls}" role="dialog" aria-modal="true" aria-label="${esc(title)}"><div class="modal-head"><h3>${esc(title)}</h3><button class="icon-btn" data-close aria-label="Close">${ic('x')}</button></div><div class="modal-body">${body}</div>${footer ? `<div class="modal-foot">${footer}</div>` : ''}</div></div>`;
  document.body.classList.add('modal-open'); const f = $('.modal-body input:not([type=hidden]):not([type=file]), .modal-body select'); if (f && window.innerWidth > 700) f.focus();
}
function closeModal() { $('#modal-root').innerHTML = ''; document.body.classList.remove('modal-open'); if (pendingReload && ME.profile) setTimeout(softReload, 0); }
const refresh = () => { $('#view').innerHTML = (VIEWS[current] || VIEWS.dashboard)(); updateChrome(); if (VIEWS[current]?.after) VIEWS[current].after(); };
function route() {
  const h = (location.hash || '#/dashboard').replace(/^#\/?/, '').split('?')[0];
  current = VIEWS[h] && viewAllowed(h) ? h : 'dashboard';
  UI = { q: '', f: '', tab: '', day: today(), month: monthOf(today()), from: monthOf(today()), to: today() };
  closeDrawer(); closeModal(); refresh(); window.scrollTo(0, 0);
}
function buildNav() {
  const s = S.settings;
  $('#sidebar').innerHTML = `<div class="brand">${s.logo ? `<img src="${esc(s.logo)}" alt="">` : `<div class="logo-fallback">${ic('leaf', 22)}</div>`}<span>${esc(s.shopName)}</span></div>` +
    NAV.filter(([k]) => viewAllowed(k)).map(([k, l]) => `<a class="nav-link" href="#/${k}" data-nav="${k}">${ic(k)}<span>${l}</span></a>`).join('') +
    `<div class="whoami"><b>${esc(ME.profile?.name || ME.profile?.email || '')}</b><small>${esc(roleName(ME.profile?.role))}</small><button class="btn btn-sm" data-act="signOut">Sign out</button><div style="margin-top:14px;padding-top:10px;border-top:1px solid rgba(255,255,255,.2);font-size:11px;line-height:1.5;opacity:.85">Powered by Titan Digital Solutions<br><a href="tel:+94771119930" style="color:inherit;text-decoration:none">+94771119930</a></div></div>`;
  $('#bottomnav').innerHTML = BOTTOM.filter(([k]) => viewAllowed(k)).map(([k, l]) => `<a href="#/${k}" data-nav="${k}">${ic(k, 22)}<span>${l}</span></a>`).join('') + `<button data-act="openDrawer">${ic('menu', 22)}<span>More</span></button>`;
  $('#menuBtn').innerHTML = ic('menu'); updateChrome();
}
function updateChrome() {
  $$('[data-nav]').forEach(a => a.classList.toggle('active', a.dataset.nav === current));
  const t = (NAV.find(n => n[0] === current) || [])[1] || 'Dashboard'; $('#pageTitle').textContent = t;
  document.title = `${S.settings.shopName} - ${t}`; document.body.dataset.sec = current;
  $('#modeBtn').innerHTML = ic(document.documentElement.dataset.mode === 'dark' ? 'sun' : 'moon');
}
const openDrawer = () => document.body.classList.add('drawer'), closeDrawer = () => document.body.classList.remove('drawer');
function applyTheme() {
  const s = S.settings, r = document.documentElement, color = s.accent || PRESETS[s.theme] || PRESETS.emerald;
  r.style.setProperty('--primary', color);
  r.dataset.mode = ME.mode === 'auto' ? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light') : ME.mode;
  const m = $('meta[name=theme-color]'); if (m) m.content = color;
}

/* ---- data ---- */
/* The settings row always exists. If the database answers "no rows" (for example a login token that
   was not recognised for a moment), do not show empty defaults: renew the token and ask again. */
async function loadAll() {
  for (let i = 0; ; i++) {
    try { return await loadAllOnce(); }
    catch (e) { if (!e.emptyAnswer || i >= 3) throw e.emptyAnswer ? Object.assign(new Error('The database returned no data. Please refresh the page.'), { status: 0 }) : e; await new Promise(r => setTimeout(r, 400 * (i + 1))); try { await Cloud.renew(); } catch { /* retry anyway */ } }
  }
}
async function loadAllOnce() {
  const A = Cloud.all, P = ME.profile.role === 'agent';
  const tryAll = async (area, path) => can(area, 'r') ? A(path) : [];
  const [settings, areas, agents, products, customers, invoices, orders, rules, targets] = await Promise.all([
    Cloud.rest('/settings?id=eq.1&select=data').then(r => { if (!r?.[0]) throw Object.assign(new Error('empty'), { emptyAnswer: true }); return r[0].data || {}; }),
    A('/areas?select=*&order=name'), A('/agents?select=*&order=code'),
    tryAll('products', '/products?select=*&order=code'), tryAll('customers', '/customers?select=*&order=name'),
    tryAll('sales', '/invoices?select=*,invoice_lines(*),payments(*)&order=date.desc,no.desc'),
    tryAll('orders', '/orders?select=*&order=date.desc,no.desc'),
    can('commissions', 'r') && !P ? A('/commission_rules?select=*&order=effective_from.desc') : [],
    can('agents', 'r') ? A('/agent_targets?select=*') : []
  ]);
  S.settings = { ...DEFAULTS, ...settings, prefixes: settings.prefixes || {} };
  Object.assign(S, { areas, agents, products, customers, invoices, orders, rules, targets });
  S.costs = {}; if (can('costs', 'r')) (await A('/product_costs?select=*')).forEach(c => { S.costs[c.product_id] = num(c.unit_cost); });
  S.moves = can('stock', 'r') ? await A('/stock_moves?select=*&order=date.desc,id') : [];
  S.expenses = can('expenses', 'r') ? await A('/expenses?select=*&order=date.desc,no.desc') : [];
  S.closings = can('collections', 'r') ? await A('/day_closings?select=*') : [];
  S.stock = {}; try { (await Cloud.rpc('stock_levels')).forEach(r => { S.stock[r.product_id] = num(r.qty); }); } catch { /* no stock access */ }
  S.perms = []; S.users = [];
  if (isAdmin()) { S.perms = await A('/role_perms?select=*'); S.users = await A('/profiles?select=*&order=created_at'); }
}
let pendingReload = false;
async function softReload() {
  pendingReload = false; try { await loadAll(); } catch { return; }
  applyTheme(); buildNav();
  if (current === 'settings' || current === 'users') return;
  const ae = document.activeElement; if (ae && /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName) && $('#view').contains(ae)) return;
  refresh();
}
function onRemoteChange() { if ($('.overlay')) { pendingReload = true; return; } softReload(); }
async function reload() { await loadAll(); applyTheme(); refresh(); }

/* ---- files and printing ---- */
function download(name, content, type) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([content], { type })); a.download = name;
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 3000);
}
const csv = rows => '﻿' + rows.map(r => r.map(v => {
  if (v == null) return ''; if (typeof v === 'number') return String(v); v = String(v); if (/^[=+\-@\t\r]/.test(v)) v = "'" + v;
  return /[",\n\r]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
}).join(',')).join('\r\n');
function doPrint(html, name) {
  const pa = $('#print-area'), old = document.title; pa.innerHTML = html; document.title = name;
  const done = () => { document.title = old; pa.innerHTML = ''; window.removeEventListener('afterprint', done); };
  window.addEventListener('afterprint', done); setTimeout(() => window.print(), 80);
}
function letterhead(title, meta) {
  const s = S.settings;
  return `<div class="pd-top"><div class="pd-head">${s.logo ? `<img class="pd-logo" src="${esc(s.logo)}" alt="">` : ''}<div><div class="pd-shop">${esc(s.shopName)}</div>${s.tagline ? `<div class="pd-sub">${esc(s.tagline)}</div>` : ''}<div class="pd-sub">${esc([s.address, s.phone, s.email, s.website].filter(Boolean).join(' · '))}</div></div></div><div class="pd-title">${esc(title)}<br><small>${meta || ''}</small></div></div>`;
}
const signBlock = (left = 'Received by') => `<div class="pd-sign"><span>${esc(left)}</span><span>${S.settings.signature ? `<img class="pd-sigimg" src="${esc(S.settings.signature)}" alt="">` : ''}Authorized signature</span></div>`;
const tableHtml = (head, rows, rightCols = []) => `<table class="pd-table"><thead><tr>${head.map((h, i) => `<th class="${rightCols.includes(i) ? 'r' : ''}">${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${r.map((c, i) => `<td class="${rightCols.includes(i) ? 'r' : ''}">${c}</td>`).join('')}</tr>`).join('')}</tbody></table>`;

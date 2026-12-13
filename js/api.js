'use strict';
/* Connection to Neon (Neon Auth + Data API) using plain fetch(): login, data tables, database functions. No library needed. */
class CloudError extends Error { constructor(m, o = {}) { super(m); Object.assign(this, o); } }
const Cloud = (() => {
  let resetToken = null, cfg = null, session = null, refreshing = null, timer = null, last = null, onChange = null, busy = false;
  const mem = {};
  const LS = { get(k) { try { return localStorage.getItem(k); } catch { return mem[k] ?? null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch { mem[k] = v; } }, del(k) { try { localStorage.removeItem(k); } catch { delete mem[k]; } } };
  const net = ok => window.dispatchEvent(new Event(ok ? 'tp-online' : 'tp-offline'));
  const JSONH = { 'Content-Type': 'application/json' };

  function loadConfig() {
    const c = window.TP_CONFIG || {}; let auth = String(c.authUrl || '').trim(), api = String(c.apiUrl || '').trim();
    if (!auth || !api) { try { const l = JSON.parse(LS.get('tp-config') || '{}'); auth = auth || l.auth || ''; api = api || l.api || ''; } catch { /* ignore */ } }
    auth = auth.replace(/\/+$/, ''); api = api.replace(/\/+$/, ''); cfg = auth && api ? { auth, api } : null; return cfg;
  }
  function validateConfig(auth, api) {
    auth = String(auth || '').trim().replace(/\/+$/, ''); api = String(api || '').trim().replace(/\/+$/, '');
    const local = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\//i;
    if (!/^https:\/\/[a-z0-9.-]+\.neon\.tech\/[\w-]+\/auth$/i.test(auth) && !local.test(auth + '/')) return 'The Auth URL should look like https://ep-xxxx.neonauth.region.aws.neon.tech/neondb/auth';
    if (!/^https:\/\/[a-z0-9.-]+\.neon\.tech\/[\w-]+\/rest\/v1$/i.test(api) && !local.test(api + '/')) return 'The Data API URL should look like https://ep-xxxx.apirest.region.aws.neon.tech/neondb/rest/v1';
    return '';
  }
  const saveConfig = (auth, api) => { LS.set('tp-config', JSON.stringify({ auth: String(auth).trim().replace(/\/+$/, ''), api: String(api).trim().replace(/\/+$/, '') })); return loadConfig(); };
  const jwt = t => { try { return JSON.parse(atob(t.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))); } catch { return {}; } };
  let bearer = null;
  function setSession(r) {
    if (!r) { session = null; bearer = null; LS.del('tp-session'); LS.del('tp-bearer'); return; }
    const p = jwt(r.access_token);
    session = { access_token: r.access_token, expires_at: p.exp || Math.floor(Date.now() / 1000) + 840, user: { id: p.sub || p.id, email: p.email || session?.user?.email || '', name: p.name || '' } };
    LS.set('tp-session', JSON.stringify(session));
  }
  function restoreSession() { try { const s = JSON.parse(LS.get('tp-session') || 'null'); if (s?.access_token && s?.user?.id) session = s; bearer = LS.get('tp-bearer'); } catch { /* ignore */ } return session; }
  /* Neon Auth keeps the login in a cookie; the short-lived (15 min) database token is read from get-session */
  async function authFetch(path, { method = 'GET', body } = {}) {
    const h = { ...JSONH }; if (bearer) h.Authorization = 'Bearer ' + bearer;
    try { return await fetch(cfg.auth + path, { method, headers: h, body: body ? JSON.stringify(body) : undefined, credentials: 'include' }); }
    catch { net(false); throw new CloudError('No internet connection. Please check your connection and try again.', { offline: true }); }
  }
  async function fetchToken() {
    const res = await authFetch('/get-session'); net(true);
    const tok = res.headers.get('set-auth-jwt');
    let j = null; try { j = await res.json(); } catch { /* empty */ }
    if (!res.ok || !j || !j.user) { setSession(null); throw new CloudError('Your session expired. Please sign in again.', { authExpired: true }); }
    if (!tok) throw new CloudError('Signed in, but the browser did not receive the database token. Allow cross-site cookies for this site, or use Chrome/Edge/Firefox.', { noToken: true });
    setSession({ access_token: tok });
    if (!session.user.email) session.user.email = j.user.email || '';
    if (!session.user.name) session.user.name = j.user.name || '';
  }
  async function refresh() {
    if (!refreshing) refreshing = fetchToken().finally(() => { refreshing = null; });
    return refreshing;
  }
  async function toError(res) {
    let j = {}; try { j = await res.json(); } catch { /* not json */ }
    const raw = j.message || j.msg || j.error_description || (typeof j.error === 'string' ? j.error : '') || res.statusText || 'Request failed';
    const code = String(j.code ?? j.error_code ?? '');
    const perm = res.status === 403 || code === '42501' || /row-level security|permission denied/i.test(raw);
    return new CloudError(perm ? 'You do not have permission to do that.' : raw, { status: res.status, code, perm, raw, hint: j.hint });
  }
  async function http(path, { method = 'GET', headers = {}, body, retry = true, raw = false } = {}) {
    if (!cfg) throw new CloudError('The app is not connected to Neon yet.');
    if (!session) throw new CloudError('Please sign in again.', { authExpired: true });
    if (session.expires_at - 60 < Date.now() / 1000) await refresh();
    const h = { ...headers, Authorization: 'Bearer ' + session.access_token };
    let res; try { res = await fetch(cfg.api + path, { method, headers: h, body }); } catch { net(false); throw new CloudError('No internet connection. Please check your connection and try again.', { offline: true }); }
    net(true);
    if (res.status === 401 && retry) { session.expires_at = 0; await refresh(); return http(path, { method, headers, body, retry: false, raw }); }
    if (!res.ok) throw await toError(res);
    if (raw) return res; if (res.status === 204) return null;
    const t = await res.text(); if (!t) return null; try { return JSON.parse(t); } catch { return t; }
  }
  const send = (path, method, obj, extra = {}) => http(path, { method, headers: { ...JSONH, ...extra }, body: JSON.stringify(obj) });
  const rest = (p, o) => http(p, o);
  const rpc = (fn, args) => send('/rpc/' + fn, 'POST', args || {});
  /* read every row (the server returns at most 1000 at a time) */
  async function all(path) {
    const out = []; const sep = path.includes('?') ? '&' : '?';
    for (let from = 0; ; from += 1000) {
      const r = await http(path, { headers: { Range: `${from}-${from + 999}`, 'Range-Unit': 'items' } });
      out.push(...(r || [])); if (!r || r.length < 1000) break;
    }
    return out;
  }
  const insert = (t, row) => send(`/${t}`, 'POST', row, { Prefer: 'return=representation' }).then(r => (Array.isArray(r) ? r[0] : r));
  const upsert = (t, row, on) => send(`/${t}${on ? '?on_conflict=' + on : ''}`, 'POST', row, { Prefer: 'resolution=merge-duplicates,return=representation' });
  async function patch(t, filter, obj) {
    const r = await send(`/${t}?${filter}`, 'PATCH', obj, { Prefer: 'return=representation' });
    if (!r?.length) throw new CloudError('You do not have permission to do that.', { perm: true }); return r[0];
  }
  const del = async (t, filter) => { const r = await http(`/${t}?${filter}`, { method: 'DELETE', headers: { Prefer: 'return=representation' } }); if (!r?.length) throw new CloudError('Nothing was deleted (you may not have permission).', { perm: true }); return r; };

  const authMsg = e => {
    const m = (e.raw || e.message || '') + ' ' + (e.code || '');
    if (/invalid (email or )?password|invalid credentials|INVALID_EMAIL_OR_PASSWORD/i.test(m)) return 'Wrong email or password.';
    if (/not verified|EMAIL_NOT_VERIFIED/i.test(m)) return 'Please verify your email first: open the message Neon Auth sent you and click the link, then sign in.';
    if (/already exists|USER_ALREADY_EXISTS/i.test(m)) return 'That email already has an account. Use Sign in (or "Forgot password").';
    if (/too short|PASSWORD_TOO_SHORT|too long/i.test(m)) return 'Choose a longer password (at least 8 characters).';
    if (/rate limit|too many/i.test(m)) return 'Too many attempts. Please wait a few minutes and try again.';
    if (/INVALID_TOKEN|expired/i.test(m)) return 'That link has expired. Request a new one.';
    if (/origin/i.test(m)) return 'This web address is not allowed by Neon Auth. Ask the administrator to add it under Trusted origins.';
    return e.raw || e.message || 'Something went wrong. Please try again.';
  };
  async function authCall(path, method, body) {
    const res = await authFetch(path, { method, body }); net(true);
    let j = null; try { j = await res.json(); } catch { /* empty */ }
    if (!res.ok) { const e = new CloudError(authMsg({ raw: j?.message, code: j?.code }), { status: res.status, code: j?.code, raw: j?.message }); throw e; }
    const t = res.headers.get('set-auth-token'); if (t) { bearer = t; LS.set('tp-bearer', t); }
    return j;
  }
  let verifyEmail = '';
  const sendOtp = email => authCall('/email-otp/send-verification-otp', 'POST', { email: (email || verifyEmail).trim(), type: 'email-verification' });
  async function verifyOtp(otp) { await authCall('/email-otp/verify-email', 'POST', { email: verifyEmail, otp: String(otp).trim() }); try { await fetchToken(); return true; } catch { return false; } }
  const here = () => location.origin + location.pathname;
  async function signIn(email, password) { verifyEmail = email.trim(); try { await authCall('/sign-in/email', 'POST', { email: verifyEmail, password }); } catch (e) { if (/EMAIL_NOT_VERIFIED/.test(e.code || '') || /verify your email/i.test(e.message)) e.needsVerify = true; throw e; } await fetchToken(); return session; }
  async function signUp(email, password, name) {
    verifyEmail = email.trim(); await authCall('/sign-up/email', 'POST', { email: email.trim(), password, name: (name || '').trim() || email.trim(), callbackURL: here() });
    try { await fetchToken(); return { signedIn: true }; } catch { return { needsConfirm: true }; }
  }
  const recover = email => authCall('/request-password-reset', 'POST', { email: email.trim(), redirectTo: here() + '?reset=1' });
  const resetPassword = (token, password) => authCall('/reset-password', 'POST', { newPassword: password, token });
  const changePassword = (current, password) => authCall('/change-password', 'POST', { currentPassword: current, newPassword: password, revokeOtherSessions: false });
  async function signOut() { stopSync(); try { await authFetch('/sign-out', { method: 'POST', body: {} }); } catch { /* ignore */ } setSession(null); }
  /* the password-reset email opens this page with ?token=... */
  function consumeHash() {
    const q = new URLSearchParams(location.search); if (!q.has('token') && !q.has('error')) return null;
    history.replaceState(null, '', location.pathname + '#/dashboard');
    if (q.get('error')) return { error: /expired|invalid/i.test(q.get('error')) ? 'That link has expired. Request a new one.' : 'That link is not valid.' };
    resetToken = q.get('token'); return { type: 'recovery' };
  }
  const loadProfile = async () => { await rpc('ensure_profile'); return (await rest(`/profiles?id=eq.${session.user.id}&select=*`))?.[0] || null; };
  async function loadPerms(role) {
    const m = {}; if (role === 'admin') return null;
    (await rest(`/role_perms?role=eq.${encodeURIComponent(role)}&select=area,level`) || []).forEach(r => { m[r.area] = r.level; }); return m;
  }
  async function tick() {
    if (busy || document.hidden || !navigator.onLine || !session) return; busy = true;
    try {
      const st = await rpc('sync_state');
      if (last) { const ch = [...new Set([...Object.keys(last), ...Object.keys(st || {})])].filter(k => last[k] !== (st || {})[k]); if (ch.length && onChange) onChange(ch); }
      last = st || {};
    } catch (e) { if (e.authExpired) window.dispatchEvent(new Event('tp-auth-expired')); } finally { busy = false; }
  }
  function startSync(cb) { stopSync(); onChange = cb; timer = setInterval(tick, 5000); tick(); }
  function stopSync() { if (timer) clearInterval(timer); timer = null; last = null; }
  document.addEventListener('visibilitychange', () => { if (!document.hidden && timer) tick(); });

  async function check() {
    const out = []; const add = (ok, name, hint = '') => out.push({ ok, name, hint });
    if (!cfg) { add(false, 'Auth URL and Data API URL', 'Enter them first.'); return out; }
    try { const r = await fetch(cfg.auth + '/ok'); add(r.ok || r.status === 404 || r.status === 401, 'Neon Auth reachable', r.ok || r.status === 404 || r.status === 401 ? '' : 'Neon Auth answered with error ' + r.status + '. Check the Auth URL.'); }
    catch { add(false, 'Neon Auth reachable', 'Could not connect. Check your internet, the Auth URL, and that this web address is in Neon Auth trusted origins.'); return out; }
    try {
      const r = await fetch(cfg.api + '/products?select=id&limit=1', { headers: { Authorization: 'Bearer none' } });
      add(r.status !== 0 && r.status < 500, 'Data API reachable', r.status < 500 ? '' : 'The Data API answered with error ' + r.status + '.');
    } catch { add(false, 'Data API reachable', 'Could not connect. Check the Data API URL and that this web address is in the Data API CORS list.'); return out; }
    if (session) {
      try { const p = await loadProfile(); add(!!p, 'Your login has a profile', p ? '' : 'Run neon/schema.sql, then sign out and in again.'); if (p) { await rpc('sync_state'); add(true, 'Database functions work', ''); } }
      catch (e) { add(false, 'Database functions work', e.message); }
      /* try each table the app opens, so a failure names the exact one */
      const T = ['settings', 'areas', 'agents', 'products', 'customers', 'invoices?select=*,invoice_lines(*),payments(*)', 'orders', 'commission_rules', 'agent_targets', 'product_costs', 'stock_moves', 'expenses', 'day_closings', 'role_perms', 'profiles'];
      for (const t of T) { try { await rest('/' + t + (t.includes('?') ? '&' : '?') + 'limit=1'); } catch (e) { add(false, 'Open ' + t.split('?')[0], (e.raw || e.message) + (e.code ? ' [' + e.code + ']' : '') + (e.status ? ' (HTTP ' + e.status + ')' : '')); } }
      try { await rpc('stock_levels'); } catch (e) { add(false, 'Function stock_levels', (e.raw || e.message) + (e.code ? ' [' + e.code + ']' : '')); }
    }
    return out;
  }
  const renew = async () => { if (session) session.expires_at = 0; await refresh(); };
  return { renew, loadConfig, validateConfig, saveConfig, restoreSession, setSession, consumeHash, signIn, signUp, sendOtp, verifyOtp, recover, resetPassword: (p) => resetPassword(resetToken, p), changePassword, signOut, loadProfile, loadPerms, rest, rpc, all, insert, upsert, patch, del, send, startSync, stopSync, check, user: () => session?.user, hasSession: () => !!session, hasConfig: () => !!cfg };
})();

'use strict';
/* Start-up, sign-in screens, event wiring. */
const netbar = on => { const n = $('#netbar'); if (n) n.hidden = on; };
['tp-offline', 'offline'].forEach(ev => window.addEventListener(ev, () => netbar(false)));
['tp-online', 'online'].forEach(ev => window.addEventListener(ev, () => netbar(true)));
window.addEventListener('tp-auth-expired', () => { leaveApp(); showAuth('login', 'Your session expired. Please sign in again.'); });

const configFromFile = () => !!(window.TP_CONFIG && window.TP_CONFIG.authUrl);
const af = (label, name, type = 'text', extra = '') => `<label class="field"><span>${label}</span><input name="${name}" type="${type}" required ${extra}></label>`;
const AUTH = {
  setup: () => `<h2>Connect to your database</h2>${window.TP_CONFIG_ERR ? `<div class="auth-msg err">The file <code>config.js</code> has a typing mistake (${esc(window.TP_CONFIG_ERR)}). Check that both values are inside straight quotes, separated by a comma.</div>` : window.TP_CONFIG === undefined ? '<div class="auth-msg err">The file <code>config.js</code> was not found. Upload it next to <code>index.html</code>.</div>' : (!configFromFile() ? '<div class="auth-msg err"><code>config.js</code> is empty. Fill in <code>authUrl</code> and <code>apiUrl</code>, upload it, and reload (or enter them below on this device only).</div>' : '')}
    <p class="muted">Paste the two web addresses from your Neon project (Auth URL and Data API URL).</p><form data-form="setup" class="stack" autocomplete="off">${af('Auth URL', 'url', 'url', 'placeholder="https://ep-xxxx.neonauth.region.aws.neon.tech/neondb/auth"')}${af('Data API URL', 'key', 'url', 'placeholder="https://ep-xxxx.apirest.region.aws.neon.tech/neondb/rest/v1"')}<button class="btn btn-primary" type="submit">Save and test</button></form><div id="authCheck"></div>`,
  login: () => `<h2>Sign in</h2><form data-form="login" class="stack">${af('Email', 'email', 'email', 'autocomplete="username"')}${af('Password', 'password', 'password', 'autocomplete="current-password"')}<button class="btn btn-primary" type="submit">Sign in</button></form><div class="auth-links"><a href="#" data-auth="forgot">Forgot password?</a><a href="#" data-auth="signup">New staff member? Create account</a>${configFromFile() ? '' : '<a href="#" data-auth="setup">Connection settings</a>'}</div>`,
  signup: () => `<h2>Create your account</h2><p class="muted">After you sign up, the administrator gives you a role and you can start working.</p><form data-form="signup" class="stack">${af('Your name', 'name', 'text', 'autocomplete="name"')}${af('Email', 'email', 'email', 'autocomplete="username"')}${af('Password (at least 8 characters)', 'password', 'password', 'autocomplete="new-password" minlength="8"')}<button class="btn btn-primary" type="submit">Create account</button></form><div class="auth-links"><a href="#" data-auth="login">I already have an account</a></div>`,
  verify: () => `<h2>Verify your email</h2><p class="muted">We sent a 6-digit code to your email. Type it below.</p><form data-form="verify" class="stack">${af('Code', 'otp', 'text', 'inputmode="numeric" autocomplete="one-time-code" maxlength="8"')}<button class="btn btn-primary" type="submit">Verify</button></form><div class="row"><button class="btn" data-act="resendOtp">Send a new code</button><button class="btn" data-auth="login">Back</button></div>`,
  forgot: () => `<h2>Reset password</h2><p class="muted">We will email you a link to choose a new password.</p><form data-form="forgot" class="stack">${af('Email', 'email', 'email', 'autocomplete="username"')}<button class="btn btn-primary" type="submit">Send reset link</button></form><div class="auth-links"><a href="#" data-auth="login">Back to sign in</a></div>`,
  recovery: () => `<h2>Choose a new password</h2><form data-form="recovery" class="stack">${af('New password (at least 8 characters)', 'password', 'password', 'autocomplete="new-password" minlength="8"')}<button class="btn btn-primary" type="submit">Save password</button></form>`,
  pending: () => `<h2>Waiting for approval</h2><p>Your account <b>${esc(Cloud.user()?.email || '')}</b> is created. The administrator must give you a role before you can open the app.</p><p class="muted">Ask them to open <b>Staff &amp; Roles</b>, then press the button below.</p><div class="row"><button class="btn btn-primary" data-act="authRetry">Check again</button><button class="btn" data-act="signOut">Sign out</button></div>`,
  inactive: () => `<h2>Account switched off</h2><p>The administrator has deactivated your account. Please speak to them if this is a mistake.</p><div class="row"><button class="btn btn-primary" data-act="authRetry">Check again</button><button class="btn" data-act="signOut">Sign out</button></div>`,
  noprofile: () => `<h2>Account not set up</h2><p>You are signed in, but your staff profile was not created. This usually means <code>schema.sql</code> was run after this account was made, or it failed part-way. Re-run it, then sign out and in again.</p><div id="authCheck"><p class="muted">Checking…</p></div><div class="row"><button class="btn" data-act="authRetry">Check again</button><button class="btn" data-act="signOut">Sign out</button></div>`,
  fatal: () => `<h2>Cannot open the database</h2><p id="fatalMsg" class="muted"></p><div id="authCheck"><p class="muted">Checking…</p></div><div class="row"><button class="btn btn-primary" data-act="authRetry">Try again</button><button class="btn" data-act="signOut">Sign out</button></div>`
};
function showAuth(screen, msg = '', kind = 'err') {
  Cloud.stopSync(); stopProfileWatch(); $('#app').hidden = true; const a = $('#auth'); a.hidden = false; document.title = 'Thalawaththage Products';
  a.innerHTML = `<div class="auth-card"><div class="auth-brand">${ic('leaf', 26)}<b>Thalawaththage Products</b></div><div id="authMsgBox">${msg ? `<div class="auth-msg ${kind}" role="alert">${esc(msg)}</div>` : ''}</div>${AUTH[screen]()}</div>`;
  const f = $('input', a); if (f && window.innerWidth > 700) f.focus();
  if (screen === 'noprofile' || screen === 'fatal') Cloud.check().then(r => { const b = $('#authCheck'); if (b) b.innerHTML = checkHtml(r); });
  if (screen === 'fatal') { $('#fatalMsg').textContent = msg; $('#authMsgBox').innerHTML = ''; }
}
const setAuthMsg = (m, k = 'err') => { const b = $('#authMsgBox'); if (b) b.innerHTML = m ? `<div class="auth-msg ${k}" role="alert">${esc(m)}</div>` : ''; };
const FORMS = {
  async setup(f) { const bad = Cloud.validateConfig(f.get('url'), f.get('key')); if (bad) return setAuthMsg(bad); Cloud.saveConfig(f.get('url'), f.get('key')); setAuthMsg(''); $('#authCheck').innerHTML = '<p class="muted">Testing…</p>'; const r = await Cloud.check(); $('#authCheck').innerHTML = checkHtml(r) + `<div class="row" style="margin-top:12px"><button class="btn btn-primary" data-auth="login">${r.every(c => c.ok) ? 'Continue to sign in' : 'Continue anyway'}</button></div>`; },
  async login(f) { setAuthMsg(''); try { await Cloud.signIn(f.get('email'), f.get('password')); } catch (e) { if (e.needsVerify) { try { await Cloud.sendOtp(); } catch { /* ignore */ } return showAuth('verify', 'Please verify your email first. A new code was sent.', 'ok'); } throw e; } await enter(); },
  async verify(f) { setAuthMsg(''); if (await Cloud.verifyOtp(f.get('otp'))) return enter(); showAuth('login', 'Email verified. Please sign in.', 'ok'); },
  async signup(f) { setAuthMsg(''); const r = await Cloud.signUp(f.get('email'), f.get('password'), f.get('name')); if (r.signedIn) return enter(); showAuth('verify', 'Account created. We emailed you a code.', 'ok'); },
  async forgot(f) { await Cloud.recover(f.get('email')); showAuth('login', 'If that email has an account, a reset link is on its way. Open it on this device.', 'ok'); },
  async recovery(f) { await Cloud.resetPassword(f.get('password')); showAuth('login', 'Password changed. Please sign in.', 'ok'); }
};
function leaveApp() { Cloud.stopSync(); stopProfileWatch(); ME.profile = null; ME.perms = null; Object.assign(S, { invoices: [], customers: [], orders: [], moves: [], expenses: [], users: [], perms: [], rules: [] }); closeModal(); }
async function enter() {
  try {
    const p = await Cloud.loadProfile(); if (!p) return showAuth('noprofile');
    ME.profile = p; if (!p.active) return showAuth('inactive'); if (p.role === 'pending') return showAuth('pending');
    ME.perms = await Cloud.loadPerms(p.role); ME.mode = lsGet('tp-mode') || 'auto';
    await loadAll(); applyTheme(); buildNav();
    $('#auth').hidden = true; $('#auth').innerHTML = ''; $('#app').hidden = false;
    if (!location.hash || /access_token|^#?$/.test(location.hash)) location.hash = '#/dashboard';
    route(); Cloud.startSync(onRemoteChange); startProfileWatch();
    if (p.role === 'agent' && !p.agent_id) toast('Your login is not linked to an agent record yet. Ask the administrator (Staff & Roles).');
  } catch (e) { if (e.authExpired) return showAuth('login', 'Please sign in again.'); showAuth('fatal', e.offline ? e.message : (e.message || 'Unexpected error') + (e.status ? ` (error ${e.status})` : '')); }
}
ACT.authRetry = () => enter();
ACT.resendOtp = async () => { try { await Cloud.sendOtp(); setAuthMsg('A new code was sent.', 'ok'); } catch (e) { setAuthMsg(e.message); } };
ACT.signOut = async () => { await Cloud.signOut(); leaveApp(); showAuth('login'); };
ACT.openDrawer = openDrawer; ACT.closeDrawer = closeDrawer;
let profTimer = null;
function startProfileWatch() {
  stopProfileWatch();
  profTimer = setInterval(async () => {
    if (document.hidden || !navigator.onLine || !ME.profile) return;
    try {
      const p = await Cloud.loadProfile(); let changed = !p || p.role !== ME.profile.role || p.active !== ME.profile.active || p.agent_id !== ME.profile.agent_id;
      if (!changed && p.role !== 'admin') { const np = await Cloud.loadPerms(p.role); changed = JSON.stringify(np) !== JSON.stringify(ME.perms); }
      if (changed) { toast('Your access was changed. Reloading…'); setTimeout(() => location.reload(), 1200); }
    } catch { /* offline: next time */ }
  }, 60000);
}
const stopProfileWatch = () => { if (profTimer) clearInterval(profTimer); profTimer = null; };

/* ---- one set of listeners for the whole app ---- */
document.addEventListener('click', e => {
  const au = e.target.closest('[data-auth]'); if (au) { e.preventDefault(); return showAuth(au.dataset.auth); }
  if (e.target.closest('[data-close]')) return closeModal();
  if (e.target.classList.contains('overlay') && e.target === e.target.closest('.overlay')) return;   // clicking outside never discards a form
  const a = e.target.closest('[data-act]'); if (!a || a.disabled) return;
  const fn = ACT[a.dataset.act]; if (!fn) return;
  if (a.tagName === 'A') e.preventDefault();
  if (a.closest('tr[data-act]') && a !== a.closest('tr[data-act]') && e.target.closest('button, a, input, select')) { /* inner control wins */ }
  Promise.resolve(fn(a.dataset, a)).catch(showErr);
});
document.addEventListener('change', e => { const el = e.target.closest('[data-change]'); if (el && CHG[el.dataset.change]) Promise.resolve(CHG[el.dataset.change](el)).catch(showErr); });
document.addEventListener('submit', async e => {
  const f = e.target.closest('form[data-form]'); if (!f) return; e.preventDefault();
  const b = $('button[type=submit]', f); if (b) b.disabled = true;
  try { await FORMS[f.dataset.form](new FormData(f)); } catch (err) { setAuthMsg(err.message || 'Something went wrong.'); } finally { if (b && b.isConnected) b.disabled = false; }
});
document.addEventListener('keydown', e => { if (e.key === 'Escape' && $('.overlay')) closeModal(); });
window.addEventListener('hashchange', () => { if (ME.profile) route(); });

/* ---- boot ---- */
(async function boot() {
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
  Cloud.loadConfig(); const h = Cloud.consumeHash(); Cloud.restoreSession();
  if (!Cloud.hasConfig()) return showAuth('setup');
  if (h?.error) return showAuth('login', h.error);
  if (h?.type === 'recovery') return showAuth('recovery');
  if (!Cloud.hasSession()) return showAuth('login');
  await enter();
})();

'use strict';
/* Staff & Roles, Settings (shop, commission rules, capital, theme, signature, backup). */

/* ================= STAFF & ROLES ================= */
VIEWS.users = () => {
  const rows = [...S.users].sort((a, b) => (a.role === 'pending' ? 0 : 1) - (b.role === 'pending' ? 0 : 1) || String(a.created_at).localeCompare(b.created_at));
  const me = ME.profile.id, lv = ['none', 'view', 'edit', 'full'], lbl = { none: 'No access', view: 'View', edit: 'Edit', full: 'Full' };
  const pm = (r, a) => S.perms.find(p => p.role === r && p.area === a)?.level || 'none';
  return `${pageHead('Staff & Roles')}
  <div class="alert info"><span>New staff create their own account from the sign-in screen, then appear here as <b>Waiting for approval</b>. Choose their role. For a <b>Sales agent</b> login, also choose which agent record they are, so they only see their own sales.</span></div>
  ${rtable(['Name', 'Email', 'Role', 'Agent record', 'Active'], rows.map(u => ({ cells: [`<b>${esc(u.name || '—')}</b>${u.id === me ? ' <small>(you)</small>' : ''}`, esc(u.email),
    `<select data-change="userRole" data-id="${u.id}" ${u.id === me ? 'disabled' : ''}>${u.role === 'pending' ? '<option value="pending" selected>Choose a role…</option>' : ''}${opts(ROLES, u.role)}</select>`,
    u.role === 'agent' ? `<select data-change="userAgent" data-id="${u.id}"><option value="">Not linked</option>${opts(S.agents.map(a => [a.id, a.name]), u.agent_id)}</select>` : '—',
    `<label class="sw-toggle"><input type="checkbox" data-change="userActive" data-id="${u.id}" ${u.active ? 'checked' : ''} ${u.id === me ? 'disabled' : ''}><span></span></label>`] })))}
  <h3 class="sec-h">What each role can do <small>changes save immediately and reach people within a minute</small></h3>
  <div class="card scroll-x"><table class="matrix"><thead><tr><th>Area</th>${ROLES.filter(r => r[0] !== 'admin').map(r => `<th>${r[1]}</th>`).join('')}</tr></thead><tbody>${AREAS.map(([k, l]) => `<tr><td>${l}</td>${ROLES.filter(r => r[0] !== 'admin').map(([r]) => `<td><select data-change="perm" data-role="${r}" data-area="${k}">${lv.map(x => `<option value="${x}"${pm(r, k) === x ? ' selected' : ''}>${lbl[x]}</option>`).join('')}</select></td>`).join('')}</tr>`).join('')}</tbody></table>
  <p class="muted" style="margin-bottom:0"><small><b>View</b> = see only · <b>Edit</b> = add and change · <b>Full</b> = also delete (and close months). Sales agents only ever see their own customers, sales and pay, whatever the level. <b>Product costs</b> and <b>Profit & reports</b> are hidden from agents unless you grant them.</small></p></div>`;
};
const patchUser = async (id, obj, msg) => { try { await Cloud.patch('profiles', 'id=eq.' + id, obj); await reload(); toast(msg || 'Saved'); } catch (e) { showErr(e); await reload(); } };
CHG.userRole = el => patchUser(el.dataset.id, { role: el.value }, 'Role saved');
CHG.userAgent = el => patchUser(el.dataset.id, { agent_id: el.value || null });
CHG.userActive = el => patchUser(el.dataset.id, { active: el.checked });
CHG.perm = async el => { try { await Cloud.rpc('set_role_perm', { p_role: el.dataset.role, p_area: el.dataset.area, p_level: el.value }); toast('Permission saved'); S.perms = await Cloud.all('/role_perms?select=*'); } catch (e) { showErr(e); } };

/* ================= SETTINGS ================= */
const ruleSummary = d => `${d.agent_basis === 'qty' ? 'Rs ' + d.agent_rate + ' per unit' : d.agent_rate + '% of ' + (d.agent_basis === 'sales' ? 'sales' : 'profit')} · bonus ${(d.bonus_tiers || []).map(t => t.rate + '% at ' + t.at + '%').join(', ') || 'none'} · manager ${d.manager_rate}%`;
VIEWS.settings = () => {
  const s = S.settings, ro = !can('settings', 'w'), alloc = s.allocation || [], allocTot = alloc.reduce((a, x) => a + num(x.amount), 0);
  return `${pageHead('Settings', ro ? '' : '<button class="btn btn-primary" data-act="saveSettings">Save settings</button>')}<div class="stack">
  <div class="card"><h3>My account</h3><dl class="kv"><dt>Name</dt><dd>${esc(ME.profile.name || '—')}</dd><dt>Email</dt><dd>${esc(ME.profile.email)}</dd><dt>Role</dt><dd>${esc(roleName(ME.profile.role))}</dd></dl>
    <div class="row" style="margin-top:10px"><button class="btn" data-act="myName">Change my name</button><button class="btn" data-act="myPassword">Change password</button><button class="btn" data-act="signOut">Sign out</button></div></div>
  ${ro ? '<div class="alert info"><span>Business details, commission rules and the colour theme can only be changed by the administrator. You can still choose light or dark mode for this device.</span></div>' : ''}
  <fieldset id="shopSet" ${ro ? 'disabled' : ''} style="border:0;padding:0;margin:0" class="stack">
  <div class="card"><h3>Business details</h3><div class="grid2">${field('Business name', `<input id="s-name" value="${esc(s.shopName)}">`)}${field('Tagline', `<input id="s-tag" value="${esc(s.tagline)}">`)}${field('Phone', `<input id="s-phone" value="${esc(s.phone)}">`)}${field('Email', `<input id="s-email" value="${esc(s.email)}">`)}${field('Address', `<input id="s-addr" value="${esc(s.address)}">`)}${field('Website', `<input id="s-web" value="${esc(s.website)}">`)}
    <div class="field"><span>Logo</span><div class="row">${s.logo ? `<img class="logo-prev" src="${esc(s.logo)}" alt=""><button class="btn btn-sm" data-act="rmImg" data-k="logo">Remove</button>` : ''}<button class="btn btn-sm" data-act="pickImg" data-k="logo">${ic('upload', 14)} Upload</button></div></div>
    <div class="field"><span>Authorized signature <small>(printed on documents)</small></span><div class="row">${s.signature ? `<img class="sig-prev" src="${esc(s.signature)}" alt=""><button class="btn btn-sm" data-act="rmImg" data-k="signature">Remove</button>` : ''}<button class="btn btn-sm" data-act="pickImg" data-k="signature">${ic('upload', 14)} Upload</button></div></div></div><input type="file" id="imgFile" accept="image/*" hidden data-change="imgFile"></div>
  <div class="card"><h3>Billing & numbering</h3><div class="grid3">${field('Currency', `<input id="s-cur" value="${esc(s.currency)}">`)}${field('Tax label', `<input id="s-taxl" value="${esc(s.taxLabel)}">`)}${field('Default tax % (0 = none)', `<input id="s-rate" type="number" min="0" step="any" value="${num(s.taxRate)}">`)}
    ${[['inv', 'Invoice prefix', 'INV-'], ['ord', 'Order prefix', 'ORD-'], ['exp', 'Expense prefix', 'EXP-'], ['ag', 'Agent code prefix', 'AG-'], ['cust', 'Customer code prefix', 'CUST-']].map(([k, l, d]) => field(l, `<input id="s-p-${k}" value="${esc((s.prefixes || {})[k] ?? d)}">`)).join('')}</div>
    <div class="stack" style="margin-top:12px">${field('Invoice footer note', `<input id="s-note" value="${esc(s.invoiceNote)}">`)}${field('Payment details (bank, wallet…) printed on invoices', `<textarea id="s-pay">${esc(s.paymentInfo)}</textarea>`)}${field('Expense categories (comma separated)', `<input id="s-cats" value="${esc(s.expenseCats)}">`)}</div></div>
  <div class="card"><h3>Capital & allocation</h3><div class="field" style="max-width:260px">${field('Starting capital', `<input id="s-cap" type="number" min="0" step="any" value="${num(s.capital)}">`)}</div><div id="allocRows" style="margin-top:10px">${alloc.map(allocRow).join('')}</div>
    <div class="row"><button class="btn btn-sm" data-act="addAlloc">${ic('plus', 14)} Add line</button><span class="muted">Allocated ${money(allocTot)} of ${money(s.capital)}${num(s.capital) && Math.abs(allocTot - num(s.capital)) > 0.005 ? ' · <b class="neg">does not match capital</b>' : ''}</span></div></div>
  </fieldset>
  ${can('commissions', 'r') && !isAgent() ? `<div class="card"><h3>Commission & pay rules</h3><p class="muted" style="margin-top:0">Every rate here is yours to set. A new version applies from the date you choose; earlier months keep the rules that applied then, and closed months never change.</p>
    ${S.rules.length ? `<div class="reflist">${S.rules.map((r, i) => `<div class="ref"><div><b>From ${fmtDate(r.effective_from)}</b>${i === S.rules.findIndex(x => x.effective_from <= today()) ? ' <span class="chip">in use</span>' : ''}<small>${esc(ruleSummary(r.data))}${r.note ? ' · ' + esc(r.note) : ''}</small></div>${isAdmin() ? `<button class="btn btn-sm" data-act="ruleForm" data-d="${r.effective_from}">Edit</button>` : ''}</div>`).join('')}</div>` : ''}
    ${isAdmin() ? `<div class="row" style="margin-top:10px"><button class="btn btn-primary" data-act="ruleForm" data-d="">${ic('plus', 16)} New rules from a date</button></div>` : ''}</div>` : ''}
  <div class="card"><h3>Colour theme (everyone)</h3><fieldset ${ro ? 'disabled' : ''} style="border:0;padding:0;margin:0"><div class="swatches">${Object.entries(PRESETS).map(([k, c]) => `<button class="sw${!s.accent && s.theme === k ? ' on' : ''}" style="background:${c}" data-act="theme" data-v="${k}" aria-label="${k}" title="${k}"></button>`).join('')}</div>
    <div class="field" style="margin-top:14px"><span>Custom accent colour</span><div class="row"><input type="color" id="s-accent" value="${esc(s.accent || PRESETS[s.theme] || '#059669')}" data-change="accent">${s.accent ? `<button class="btn btn-sm" data-act="theme" data-v="${esc(s.theme)}">Reset</button>` : ''}</div></div></fieldset></div>
  <div class="card"><h3>This device</h3><div class="grid2">${field('Mode (only this phone / computer)', `<select data-change="mode">${opts([['auto', 'Automatic (follow device)'], ['light', 'Light'], ['dark', 'Dark']], ME.mode)}</select>`)}</div></div>
  ${isAdmin() ? `<div class="card"><h3>Data, backup & restore</h3><p class="muted" style="margin-top:0">All staff use one shared online database. Download a backup file regularly, in addition to Neon's own history restore.</p>
    <div class="row"><button class="btn btn-primary" data-act="backup">${ic('download', 16)} Download backup</button><button class="btn" data-act="pickRestore">${ic('upload', 16)} Restore from file</button><input type="file" id="restoreFile" accept=".json,application/json" hidden data-change="restore"></div>
    <hr><p class="muted">Before going live, remove the practice sales, payments, expenses and stock movements. Products, agents, customers, prices and settings are kept.</p><button class="btn btn-danger" data-act="clearTx">Remove all practice transactions</button></div>` : ''}
  <div class="card"><h3>Connection</h3><p class="muted" style="margin-top:0">Checks that the online database and your login are working.</p><button class="btn" data-act="runCheck">Run connection check</button><div id="checkOut"></div></div></div>`;
};
const allocRow = a => `<div class="rule-row"><input class="al-n" placeholder="What the money is for" value="${esc(a.name || '')}" style="flex:1"><input class="al-a mini" type="number" min="0" step="any" placeholder="Amount" value="${a.amount ?? ''}" style="width:140px"><button class="icon-btn" data-act="rmRule" aria-label="Remove">${ic('x', 16)}</button></div>`;
ACT.addAlloc = () => $('#allocRows').insertAdjacentHTML('beforeend', allocRow({}));
ACT.saveSettings = async () => {
  const prefixes = {}; ['inv', 'ord', 'exp', 'ag', 'cust'].forEach(k => { prefixes[k] = val('s-p-' + k); });
  const data = { ...S.settings, shopName: val('s-name') || 'My Business', tagline: val('s-tag'), phone: val('s-phone'), email: val('s-email'), address: val('s-addr'), website: val('s-web'), currency: val('s-cur') || 'Rs.', taxLabel: val('s-taxl') || 'VAT', taxRate: num(val('s-rate')), prefixes, invoiceNote: val('s-note'), paymentInfo: val('s-pay'), expenseCats: val('s-cats') || 'Other', capital: num(val('s-cap')),
    allocation: $$('#allocRows .rule-row').map(r => ({ name: $('.al-n', r).value.trim(), amount: num($('.al-a', r).value) })).filter(a => a.name || a.amount) };
  try { await saveSettingsData(data); toast('Settings saved'); await reload(); } catch (e) { showErr(e); }
};
const saveSettingsData = data => Cloud.upsert('settings', { id: 1, data }, 'id');
ACT.theme = async d => { try { await saveSettingsData({ ...S.settings, theme: d.v, accent: '' }); await reload(); } catch (e) { showErr(e); } };
CHG.accent = async el => { try { await saveSettingsData({ ...S.settings, accent: el.value }); await reload(); } catch (e) { showErr(e); } };
CHG.mode = el => { ME.mode = el.value; lsSet('tp-mode', el.value); applyTheme(); updateChrome(); };
ACT.toggleMode = () => { ME.mode = document.documentElement.dataset.mode === 'dark' ? 'light' : 'dark'; lsSet('tp-mode', ME.mode); applyTheme(); updateChrome(); };
let imgKey = '';
ACT.pickImg = d => { imgKey = d.k; $('#imgFile').click(); };
ACT.rmImg = async d => { try { await saveSettingsData({ ...S.settings, [d.k]: '' }); await reload(); } catch (e) { showErr(e); } };
CHG.imgFile = el => {
  const f = el.files[0]; if (!f) return; const img = new Image(), url = URL.createObjectURL(f);
  img.onload = async () => {
    const max = 400, k = Math.min(1, max / Math.max(img.width, img.height)), c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
    try { await saveSettingsData({ ...S.settings, [imgKey]: c.toDataURL('image/png') }); await reload(); toast('Saved'); } catch (e) { showErr(e); }
  };
  img.onerror = () => toast('That file is not a picture'); img.src = url;
};
ACT.myName = async () => { const name = (prompt('Your name', ME.profile.name || '') || '').trim(); if (!name) return; try { ME.profile = await Cloud.patch('profiles', 'id=eq.' + ME.profile.id, { name }); buildNav(); refresh(); toast('Name updated'); } catch (e) { showErr(e); } };
ACT.myPassword = () => openModal('Change password', `<div class="stack">${field('Current password', '<input id="pw0" type="password" autocomplete="current-password">')}${field('New password (at least 8 characters)', '<input id="pw1" type="password" autocomplete="new-password" minlength="8">')}${field('Type it again', '<input id="pw2" type="password" autocomplete="new-password">')}</div>`, `<button class="btn" data-close>Cancel</button><button class="btn btn-primary" data-act="doPassword">Change password</button>`, 'sm');
ACT.doPassword = async () => { const a = val('pw1'); if (a.length < 8) return toast('Use at least 8 characters'); if (a !== val('pw2')) return toast('The two passwords are different'); try { await Cloud.changePassword(val('pw0'), a); closeModal(); toast('Password changed'); } catch (e) { showErr(e); } };
ACT.backup = async () => { try { const j = await Cloud.rpc('backup_all'); download(`thalawaththage-backup-${today()}.json`, JSON.stringify(j), 'application/json'); toast('Backup downloaded'); } catch (e) { showErr(e); } };
ACT.pickRestore = () => $('#restoreFile').click();
CHG.restore = async el => {
  const f = el.files[0]; if (!f) return; el.value = '';
  if (!confirm('Restore from this file?\n\nThis REPLACES everything in the database with the contents of the backup.')) return;
  try { await Cloud.rpc('restore_all', { p: JSON.parse(await f.text()) }); toast('Restored'); await reload(); } catch (e) { showErr(e); }
};
ACT.clearTx = async () => { if (prompt('This permanently deletes all sales, payments, expenses, orders, stock movements and closed months.\n\nType DELETE to confirm:') !== 'DELETE') return; try { await Cloud.rpc('clear_transactions'); toast('Practice data removed'); await reload(); } catch (e) { showErr(e); } };
const checkHtml = list => `<ul class="checks">${list.map(c => `<li class="${c.ok ? 'ok' : 'bad'}"><span>${c.ok ? '✓' : '✗'}</span><div><b>${esc(c.name)}</b>${c.hint ? `<small>${esc(c.hint)}</small>` : ''}</div></li>`).join('')}</ul>`;
ACT.runCheck = async () => { const o = $('#checkOut'); o.innerHTML = '<p class="muted">Checking…</p>'; o.innerHTML = checkHtml(await Cloud.check()); };

/* ---- commission rules editor ---- */
const tierRow = (cls, a, b, la, lb) => `<div class="rule-row ${cls}"><input class="t-a" type="number" min="0" step="any" placeholder="${la}" value="${a ?? ''}"><input class="t-b" type="number" min="0" step="any" placeholder="${lb}" value="${b ?? ''}"><button class="icon-btn" data-act="rmRule" aria-label="Remove">${ic('x', 16)}</button></div>`;
const overRow = (cls, list, id, rate) => `<div class="rule-row ${cls}"><select class="o-id" style="flex:1"><option value="">Choose…</option>${opts(list, id)}</select><input class="o-rate mini" type="number" min="0" step="any" placeholder="Rate" value="${rate ?? ''}"><button class="icon-btn" data-act="rmRule" aria-label="Remove">${ic('x', 16)}</button></div>`;
ACT.ruleForm = d => {
  const cur = d.d ? S.rules.find(r => r.effective_from === d.d) : (S.rules.find(r => r.effective_from <= today()) || S.rules[0]); const r = cur?.data || {};
  const agentOpts = S.agents.map(a => [a.id, a.name]), prodOpts = S.products.map(p => [p.id, `${p.name} ${p.pack}`]);
  window.__ruleRows = { bonus: () => tierRow('bt', '', '', 'Target reached %', 'Bonus %'), mtier: () => tierRow('mt', '', '', 'Sales from', 'Rate %'), ag: () => overRow('ao', agentOpts, '', ''), pr: () => overRow('po', prodOpts, '', '') };
  openModal(d.d ? 'Edit rules from ' + fmtDate(d.d) : 'New commission rules', `<div class="stack">
    <div class="grid2">${field('Applies from (first day)', `<input id="r-from" type="date" value="${d.d || monthOf(today())}" ${d.d ? 'disabled' : ''}>`)}${field('Note', `<input id="r-note" value="${esc(cur?.note || '')}" placeholder="e.g. New agent rates">`)}</div>
    <div class="card"><h3>Agent commission</h3><div class="grid3">${field('Calculated on', `<select id="r-basis">${opts([['profit', '% of contribution profit'], ['sales', '% of net sales'], ['qty', 'Amount per unit sold']], r.agent_basis || 'profit')}</select>`)}${field('Standard rate (% or amount per unit)', `<input id="r-rate" type="number" min="0" step="any" value="${r.agent_rate ?? 10}">`)}${field('Delivery & selling cost (% of sales)', `<input id="r-del" type="number" min="0" step="any" value="${r.delivery_rate ?? 5}">`)}</div>
      <div class="grid2" style="margin-top:10px">${field('Commission is earned when', `<select id="r-elig">${opts([['paid', 'the invoice is fully paid'], ['collected', 'each payment is collected (pro rata)']], r.eligibility || 'paid')}</select>`)}${field('Counted in the month of', `<select id="r-by">${opts([['paid', 'payment (when collected)'], ['invoice', 'the invoice date']], r.month_by || 'paid')}</select>`)}</div>
      <div class="sec-h">Different rate for a particular agent</div><div id="rAg">${Object.entries(r.agent_rates || {}).map(([k, v]) => overRow('ao', agentOpts, k, v)).join('')}</div><button class="btn btn-sm" data-act="addRule" data-k="ag">${ic('plus', 14)} Agent rate</button>
      <div class="sec-h">Different rate for a particular product <small>(wins over the agent rate)</small></div><div id="rPr">${Object.entries(r.product_rates || {}).map(([k, v]) => overRow('po', prodOpts, k, v)).join('')}</div><button class="btn btn-sm" data-act="addRule" data-k="pr">${ic('plus', 14)} Product rate</button></div>
    <div class="card"><h3>Target bonus</h3><p class="muted" style="margin-top:0">Bonus % applied to the agent's profit (or sales) when their sales reach the given % of target. Highest level reached applies.</p><div id="rBonus">${(r.bonus_tiers || []).map(t => tierRow('bt', t.at, t.rate, 'Target reached %', 'Bonus %')).join('')}</div><button class="btn btn-sm" data-act="addRule" data-k="bonus">${ic('plus', 14)} Bonus level</button></div>
    <div class="card"><h3>Base salaries</h3><div class="grid2">${field('Full-time agent / month', `<input id="r-full" type="number" min="0" step="any" value="${r.full_salary ?? 0}">`)}${field('Part-time agent / month', `<input id="r-part" type="number" min="0" step="any" value="${r.part_salary ?? 0}">`)}</div><p class="muted" style="margin-bottom:0"><small>A salary typed on an agent's own record wins over these.</small></p></div>
    <div class="card"><h3>Sales manager</h3><div class="grid3">${field('Fixed salary / month', `<input id="r-msal" type="number" min="0" step="any" value="${r.manager_salary ?? 0}">`)}${field('Performance share %', `<input id="r-mrate" type="number" min="0" step="any" value="${r.manager_rate ?? 10}">`)}${field('Share is calculated on', `<select id="r-mbasis">${opts([['after_agent', 'profit after agent commission & bonus'], ['after_all', 'profit after ALL costs (salaries, expenses)'], ['sales', 'collected sales']], r.manager_basis || 'after_agent')}</select>`)}</div>
      <div class="sec-h">Share rate by sales tier <small>(optional; replaces the % above)</small></div><div id="rMt">${(r.manager_tiers || []).map(t => tierRow('mt', t.from, t.rate, 'Sales from', 'Rate %')).join('')}</div><button class="btn btn-sm" data-act="addRule" data-k="mtier">${ic('plus', 14)} Sales tier</button></div></div>`,
    `${d.d && S.rules.length > 1 ? `<button class="btn btn-danger grow" data-act="delRule" data-d="${d.d}">Delete</button>` : ''}<button class="btn" data-close>Cancel</button><button class="btn btn-primary" data-act="saveRule" data-d="${d.d || ''}">Save rules</button>`, 'lg');
};
ACT.addRule = d => { const box = { ag: '#rAg', pr: '#rPr', bonus: '#rBonus', mtier: '#rMt' }[d.k]; $(box).insertAdjacentHTML('beforeend', window.__ruleRows[d.k]()); };
ACT.saveRule = async d => {
  const map = sel => Object.fromEntries($$(sel).map(r => [$('.o-id', r).value, num($('.o-rate', r).value)]).filter(([k]) => k));
  const data = { agent_basis: val('r-basis'), agent_rate: num(val('r-rate')), agent_rates: map('#rAg .rule-row'), product_rates: map('#rPr .rule-row'),
    bonus_tiers: $$('#rBonus .rule-row').map(r => ({ at: num($('.t-a', r).value), rate: num($('.t-b', r).value) })).filter(t => t.at > 0 && t.rate > 0).sort((a, b) => a.at - b.at),
    eligibility: val('r-elig'), month_by: val('r-by'), manager_salary: num(val('r-msal')), manager_rate: num(val('r-mrate')), manager_basis: val('r-mbasis'),
    manager_tiers: $$('#rMt .rule-row').map(r => ({ from: num($('.t-a', r).value), rate: num($('.t-b', r).value) })).filter(t => t.rate > 0).sort((a, b) => a.from - b.from),
    full_salary: num(val('r-full')), part_salary: num(val('r-part')), delivery_rate: num(val('r-del')) };
  const from = d.d || val('r-from'); if (!from) return toast('Choose the start date');
  if (!d.d && S.rules.some(r => r.effective_from === from) && !confirm('Rules already exist from that date. Replace them?')) return;
  try { await Cloud.upsert('commission_rules', { effective_from: from, data, note: val('r-note') }, 'effective_from'); closeModal(); await reload(); toast('Rules saved. Open months use them straight away.'); } catch (e) { showErr(e); }
};
ACT.delRule = async d => { if (!confirm('Delete these rules?')) return; try { await Cloud.del('commission_rules', 'effective_from=eq.' + d.d); closeModal(); await reload(); } catch (e) { showErr(e); } };

'use strict';
/* Money screens: commissions (monthly statements), company profit, 12-month forecast, reports. */
let STMT = null;
const loadStmt = async m => { STMT = null; STMT = await Cloud.rpc('month_statement', { p_month: m }); return STMT; };
const ruleText = r => {
  if (!r) return '';
  const basis = { profit: 'contribution profit', sales: 'net sales', qty: 'units sold' }[r.agent_basis] || r.agent_basis;
  const el = r.eligibility === 'collected' ? 'each payment as it is collected' : 'invoices once fully paid';
  return `Agents earn ${r.agent_basis === 'qty' ? 'per unit' : r.agent_rate + '%'} of ${basis} on ${el}, counted in the month the ${r.month_by === 'invoice' ? 'invoice was dated' : 'money was collected'}.`;
};

/* ================= COMMISSIONS ================= */
VIEWS.commissions = () => `${pageHead('Commissions & Pay', `<div id="commActs"></div>`)}<div class="toolbar">${monthPicker()}</div><div id="list"><p class="muted">Loading…</p></div>`;
VIEWS.commissions.after = async () => {
  const month = UI.month; try { await loadStmt(month); } catch (e) { $('#list').innerHTML = `<div class="alert"><span>${esc(e.message)}</span></div>`; return; }
  if (UI.month !== month) return; $('#list').innerHTML = renderStmt(STMT);
  const st = STMT, past = monthOf(today()) > month, acts = [];
  if (!isAgent() && st.agents) acts.push(`<button class="btn" data-act="printStmt">${ic('printer', 16)} Print</button>`);
  if (can('commissions', 'd') && st.status === 'open') acts.push(`<button class="btn btn-primary" data-act="closeMonth" ${past ? '' : 'disabled title="A month can be closed after it ends"'}>Close month</button>`);
  if (can('commissions', 'd') && st.status === 'closed') acts.push(`<button class="btn btn-primary" data-act="payMonth">Mark as paid</button>`);
  if (isAdmin() && st.status !== 'open') acts.push(`<button class="btn btn-danger" data-act="reopenMonth">Reopen</button>`);
  $('#commActs').innerHTML = `<div class="actions">${acts.join('')}</div>`;
};
function renderStmt(st) {
  const ag = st.agents || [], tot = k => r2(ag.reduce((a, x) => a + num(x[k]), 0)), hasProfit = ag.some(x => x.profit != null), m = st.manager;
  const status = st.status === 'open' ? `<span class="badge b-open">Open (still changing)</span>` : st.status === 'closed' ? `<span class="badge b-closed">Closed ${st.closed_at ? fmtDate(st.closed_at) : ''}</span>` : `<span class="badge b-paid">Paid ${fmtDate(st.paid_on)}</span>`;
  const canTarget = can('agents', 'w') && st.status === 'open';
  return `<div class="row" style="margin-bottom:10px"><b style="font-size:18px">${esc(monthName(st.month))}</b> ${status}</div>
  ${st.rules ? `<div class="alert info"><span>${esc(ruleText(st.rules))}</span></div>` : ''}
  ${ag.length ? rtable(['Agent', 'Type', 'Sales counted', ...(hasProfit ? ['Profit'] : []), 'Commission', 'Target', 'Reached', 'Bonus', 'Base pay', 'Total pay'], ag.map(x => ({ cells: [`<b>${esc(x.name)}</b>`, ENGAGE[x.engagement] || '', money(x.sales), ...(hasProfit ? [money(x.profit)] : []), money(x.commission),
    canTarget ? `<a href="#" data-act="setTarget" data-id="${x.agent_id}" data-t="${x.target}">${money(x.target)}</a>` : money(x.target), x.achievement == null ? '—' : x.achievement + '%', x.bonus ? `${money(x.bonus)} <small>(${x.bonus_rate}%)</small>` : '—', money(x.salary), `<b>${money(x.total)}</b>`] })),
    { r: hasProfit ? [2, 3, 4, 5, 6, 7, 8, 9] : [2, 3, 4, 5, 6, 7, 8], foot: ['Total', '', money(tot('sales')), ...(hasProfit ? [money(tot('profit'))] : []), money(tot('commission')), '', '', money(tot('bonus')), money(tot('salary')), money(tot('total'))] }) : empty('No agent pay this month', 'Add agents, or record sales and payments.')}
  ${m ? `<div class="card section"><h3>Sales manager</h3><div class="grid4"><div><small>Fixed salary</small><b>${money(m.salary)}</b></div><div><small>Share rate</small><b>${m.rate}%</b></div><div><small>Share is calculated on <i>${{ after_agent: 'profit after agent pay', after_all: 'profit after all costs', sales: 'collected sales' }[m.basis] || m.basis}</i></small><b>${money(m.base)}</b></div><div><small>Share earned · total pay</small><b>${money(m.share)} · ${money(m.total)}</b></div></div>${num(m.base) < 0 ? '<p class="muted">The base is negative, so no share is paid this month.</p>' : ''}</div>` : ''}
  ${(st.items || []).length ? `<h3 class="sec-h">Invoices counted this month <small>${st.items.length}</small></h3>${rtable(['Invoice', 'Date', 'Agent', 'Part counted', 'Sales counted'], st.items.map(i => ({ cells: [esc(i.no), fmtDate(i.date), esc(agentName(i.agent_id)), i.frac < 0.9999 ? Math.round(i.frac * 100) + '%' : 'Full', money(i.net)] })), { r: [3, 4] })}` : ''}`;
}
ACT.setTarget = (d, el) => {
  const v = prompt(`Sales target for ${monthName(UI.month)} (${agentName(d.id)}):`, d.t); if (v == null || isNaN(+v) || +v < 0) return;
  Cloud.upsert('agent_targets', { agent_id: d.id, month: UI.month, target: +v }, 'agent_id,month').then(() => reload()).catch(showErr);
};
ACT.closeMonth = async () => { if (!confirm(`Close ${monthName(UI.month)}?\n\nThe figures are frozen and sales, payments and expenses in this month can no longer be changed (you can reopen it later). Payments that arrive later count in the month they are received.`)) return; try { await Cloud.rpc('close_month', { p_month: UI.month }); toast('Month closed'); refresh(); } catch (e) { showErr(e); } };
ACT.payMonth = () => openModal('Mark as paid', `<p>Mark ${esc(monthName(UI.month))} commissions and salaries as paid.</p>${field('Date paid', `<input id="pm-date" type="date" value="${today()}">`)}`, `<button class="btn" data-close>Cancel</button><button class="btn btn-primary" data-act="doPayMonth">Mark as paid</button>`, 'sm');
ACT.doPayMonth = async () => { try { await Cloud.rpc('mark_month_paid', { p_month: UI.month, p_date: val('pm-date') }); closeModal(); refresh(); toast('Marked as paid'); } catch (e) { showErr(e); } };
ACT.reopenMonth = async () => { if (!confirm('Reopen this month? Its frozen figures are discarded and recalculated from the current data.')) return; try { await Cloud.rpc('reopen_month', { p_month: UI.month }); toast('Month reopened'); refresh(); } catch (e) { showErr(e); } };
ACT.printStmt = d => {
  const st = STMT; if (!st) return; const list = d.id ? (st.agents || []).filter(a => a.agent_id === d.id) : (st.agents || []);
  const head = (title, who) => letterhead(title, `${esc(who)}<br>Month: <b>${esc(monthName(st.month))}</b><br>${st.status === 'paid' ? 'Paid ' + fmtDate(st.paid_on) : st.status === 'closed' ? 'Closed' : 'Draft - month still open'}`);
  doPrint(list.map((a, n) => `<div class="pd ${n ? 'pd-break' : ''}">${head('PAY STATEMENT', a.name)}${tableHtml(['Item', 'Detail', 'Amount'], [['Sales counted', '', nf.format(a.sales)], ['Commission', '', nf.format(a.commission)], ['Target bonus', a.target > 0 ? `Target ${nf.format(a.target)}, reached ${a.achievement ?? 0}%` : '', nf.format(a.bonus)], ['Base pay', ENGAGE[a.engagement] || '', nf.format(a.salary)]], [2])}
    <div class="pd-tot"><div class="g"><span>Total pay (${esc(S.settings.currency)})</span><span>${nf.format(a.total)}</span></div></div>
    ${(st.items || []).filter(i => i.agent_id === a.agent_id).length ? `<h5 style="margin-top:14px">Invoices counted</h5>${tableHtml(['Invoice', 'Date', 'Sales counted'], st.items.filter(i => i.agent_id === a.agent_id).map(i => [esc(i.no), fmtDate(i.date), nf.format(i.net)]), [2])}` : ''}${signBlock('Agent signature')}</div>`).join('') +
    (!d.id && st.manager ? `<div class="pd pd-break">${head('MANAGER STATEMENT', 'Sales manager')}${tableHtml(['Item', 'Amount'], [['Fixed salary', nf.format(st.manager.salary)], [`Performance share ${st.manager.rate}% of ${nf.format(st.manager.base)}`, nf.format(st.manager.share)]], [1])}<div class="pd-tot"><div class="g"><span>Total</span><span>${nf.format(st.manager.total)}</span></div></div>${signBlock('Manager signature')}</div>` : ''), 'Pay statement ' + st.month.slice(0, 7));
};

/* ================= COMPANY PROFIT ================= */
VIEWS.profit = () => `${pageHead('Company Profit', '<div id="profActs"></div>')}<div class="toolbar">${monthPicker()}</div><div id="list"><p class="muted">Loading…</p></div>`;
VIEWS.profit.after = async () => {
  const month = UI.month, [a, b] = monthRange(month);
  try {
    const [st, days] = await Promise.all([loadStmt(month), Cloud.rpc('daily_summary', { p_from: a, p_to: b })]); if (UI.month !== month) return;
    const c = st.company; if (!c) { $('#list').innerHTML = empty('No access', 'You cannot see company figures.'); return; }
    const exp = {}; S.expenses.filter(e => inRange(e.date, a, b)).forEach(e => { exp[e.category] = r2((exp[e.category] || 0) + num(e.amount)); });
    const line = (l, v, o = {}) => `<tr><td${o.b ? ' style="font-weight:700"' : ''}>${o.minus ? '− ' : ''}${l}</td><td class="r ${o.cls || ''}"${o.b ? ' style="font-weight:700"' : ''}>${money(v)}</td></tr>`;
    $('#profActs').innerHTML = `<button class="btn" data-act="printProfit">${ic('printer', 16)} Print</button>`;
    $('#list').innerHTML = `<div class="grid3" style="margin-bottom:14px"><div class="stat s-green"><span>Sales</span><b>${money(c.sales)}</b><small>collected ${money(c.collections)}</small></div><div class="stat ${c.profit < 0 ? 's-red' : 's-blue'}"><span>Company profit</span><b>${money(c.profit)}</b><small>${c.sales ? Math.round(c.profit / c.sales * 100) : 0}% of sales</small></div><div class="stat s-orange"><span>Pay to agents & manager</span><b>${money(c.commission + c.bonus + c.salaries + c.manager_salary + c.manager_share)}</b></div></div>
    ${c.lines_without_cost ? `<div class="alert"><span><b>${c.lines_without_cost}</b> sale line(s) in this month have no product cost, so profit is too high. Enter the cost in Products${can('costs', 'w') ? ', then' : '; then ask someone with cost access to'} use <i>Fix missing costs</i> below.</span>${can('costs', 'w') && st.status === 'open' ? '<button class="btn btn-sm" data-act="fixCosts">Fix missing costs</button>' : ''}</div>` : ''}
    <div class="grid2"><div class="card"><h3>Profit and loss · ${esc(monthName(month))}</h3><table><tbody>${line('Net sales', c.sales, { b: 1 })}${line('Product cost', c.cogs, { minus: 1 })}${line('Delivery & selling cost', c.delivery, { minus: 1 })}${line('Contribution profit', c.contribution, { b: 1 })}${line('Agent commission', c.commission, { minus: 1 })}${line('Target bonus', c.bonus, { minus: 1 })}${line('Agent base salaries', c.salaries, { minus: 1 })}${line('Manager salary', c.manager_salary, { minus: 1 })}${line('Manager share', c.manager_share, { minus: 1 })}${line('Operating expenses', c.expenses, { minus: 1 })}${line('Company profit', c.profit, { b: 1, cls: c.profit < 0 ? 'neg' : 'pos' })}</tbody></table>
      <p class="muted" style="margin-bottom:0"><small>Sales and costs follow the invoice date. Commission and bonus follow the commission rules (${st.rules?.eligibility === 'collected' ? 'payments collected' : 'invoices fully paid'} this month), so they can include sales from earlier months.</small></p></div>
    <div class="card"><h3>Expenses by category</h3>${Object.keys(exp).length ? `<table><tbody>${Object.entries(exp).sort((x, y) => y[1] - x[1]).map(([k, v]) => `<tr><td>${esc(k)}</td><td class="r">${money(v)}</td></tr>`).join('')}</tbody></table>` : '<p class="muted">No expenses this month.</p>'}</div></div>
    <h3 class="sec-h">Day by day</h3>${rtable(['Date', 'Invoices', 'Sales', 'Product cost', 'Delivery', 'Contribution', 'Collected'], (days || []).map(x => ({ cells: [fmtDate(x.day), x.invoices, money(x.sales), money(x.cogs), money(r2(x.delivery)), money(r2(x.sales - x.cogs - x.delivery)), money(x.collections)] })), { r: [1, 2, 3, 4, 5, 6], foot: ['Total', (days || []).reduce((s, x) => s + x.invoices, 0), money(c.sales), money(c.cogs), money(c.delivery), money(c.contribution), money(c.collections)] }) || '<p class="muted">No activity.</p>'}`;
    window.__profit = { st, days, exp };
  } catch (e) { $('#list').innerHTML = `<div class="alert"><span>${esc(e.message)}</span></div>`; }
};
ACT.fixCosts = async () => { try { const n = await Cloud.rpc('apply_missing_costs'); toast(n + ' sale line(s) updated'); refresh(); } catch (e) { showErr(e); } };
ACT.printProfit = () => {
  const { st } = window.__profit || {}; if (!st) return; const c = st.company, r = (l, v, b) => [b ? `<b>${l}</b>` : l, b ? `<b>${nf.format(v)}</b>` : nf.format(v)];
  doPrint(`<div class="pd">${letterhead('PROFIT STATEMENT', `Month: <b>${esc(monthName(st.month))}</b><br>Printed: ${fmtDT(Date.now())}`)}${tableHtml(['Item', esc(S.settings.currency)], [r('Net sales', c.sales, 1), r('− Product cost', c.cogs), r('− Delivery & selling cost', c.delivery), r('Contribution profit', c.contribution, 1), r('− Agent commission', c.commission), r('− Target bonus', c.bonus), r('− Agent base salaries', c.salaries), r('− Manager salary', c.manager_salary), r('− Manager share', c.manager_share), r('− Operating expenses', c.expenses), r('Company profit', c.profit, 1)], [1])}${signBlock('Prepared by')}</div>`, 'Profit ' + st.month.slice(0, 7));
};

/* ================= FORECAST ================= */
const forecastDefaults = () => ({ start: monthOf(today()), targets: [600000, 800000, 1000000], growth: 8, productCost: 60, overhead: 30000, bonusReach: 60, payroll: null, ...(S.settings.forecast || {}) });
const activeRule = () => (S.rules.find(r => r.effective_from <= today()) || S.rules[S.rules.length - 1] || { data: {} }).data;
const defaultPayroll = () => { const r = activeRule(); return r2(S.agents.filter(a => a.active).reduce((s, a) => s + (a.base_salary ?? (a.engagement === 'full_time' ? num(r.full_salary) : a.engagement === 'part_time' ? num(r.part_salary) : 0)), 0)); };
function forecastRows(f) {
  const r = activeRule(), rows = []; let sales = 0, cum = 0;
  const payroll = f.payroll == null || f.payroll === '' ? defaultPayroll() : num(f.payroll), bonusRate = num((r.bonus_tiers || [])[0]?.rate);
  for (let i = 0; i < 12; i++) {
    sales = i < 3 ? num(f.targets[i]) : sales * (1 + num(f.growth) / 100);
    const cogs = sales * num(f.productCost) / 100, del = sales * num(r.delivery_rate) / 100, contrib = sales - cogs - del;
    const base = r.agent_basis === 'sales' ? sales : contrib, comm = r.agent_basis === 'qty' ? 0 : base * num(r.agent_rate) / 100, bonus = base * bonusRate / 100 * num(f.bonusReach) / 100;
    const mb = r.manager_basis === 'after_all' ? contrib - comm - bonus - payroll - num(r.manager_salary) - num(f.overhead) : r.manager_basis === 'sales' ? sales : contrib - comm - bonus;
    const mrate = ((r.manager_tiers || []).filter(t => sales >= num(t.from)).sort((a, b) => b.from - a.from)[0]?.rate) ?? num(r.manager_rate), mgr = Math.max(mb, 0) * mrate / 100;
    const res = contrib - comm - bonus - mgr - payroll - num(r.manager_salary) - num(f.overhead); cum += res;
    rows.push({ month: addMonths(f.start, i), sales, cogs, del, contrib, comm, bonus, mgr, payroll, fixed: num(r.manager_salary), overhead: num(f.overhead), res, cum });
  }
  return rows;
}
VIEWS.forecast = () => {
  const f = forecastDefaults(), ro = !can('settings', 'w');
  return `${pageHead('12-Month Forecast', `${ro ? '' : '<button class="btn btn-primary" data-act="saveForecast">Save assumptions</button>'}`)}
  <div class="card"><h3>Assumptions <small>uses the current commission rules; change those in Settings</small></h3><div class="grid4" id="fcIn">${field('Start month', `<input id="f-start" type="month" value="${f.start.slice(0, 7)}" data-change="fc">`)}${[0, 1, 2].map(i => field(`Month ${i + 1} sales target`, `<input id="f-t${i}" type="number" min="0" step="any" value="${f.targets[i] ?? ''}" data-change="fc">`)).join('')}
    ${field('Monthly growth after month 3 (%)', `<input id="f-g" type="number" step="any" value="${f.growth}" data-change="fc">`)}${field('Product cost (% of sales)', `<input id="f-pc" type="number" min="0" step="any" value="${f.productCost}" data-change="fc">`)}${field('Fixed overhead / month', `<input id="f-oh" type="number" min="0" step="any" value="${f.overhead}" data-change="fc">`)}${field('Bonus reached on average (%)', `<input id="f-br" type="number" min="0" max="100" step="any" value="${f.bonusReach}" data-change="fc">`)}
    ${field(`Agent payroll / month <small>(blank = current agents: ${money(defaultPayroll())})</small>`, `<input id="f-pay" type="number" min="0" step="any" value="${f.payroll ?? ''}" data-change="fc">`)}</div></div>
  <div class="section" id="fcOut">${forecastTable(f)}</div>`;
};
const readForecast = () => ({ start: val('f-start') ? val('f-start') + '-01' : monthOf(today()), targets: [0, 1, 2].map(i => num(val('f-t' + i))), growth: num(val('f-g')), productCost: num(val('f-pc')), overhead: num(val('f-oh')), bonusReach: num(val('f-br')), payroll: val('f-pay') === '' ? null : num(val('f-pay')) });
CHG.fc = () => { $('#fcOut').innerHTML = forecastTable(readForecast()); VIEWS.forecast.after(); };
ACT.saveForecast = async () => { try { await Cloud.upsert('settings', { id: 1, data: { ...S.settings, forecast: readForecast() } }, 'id'); await reload(); toast('Assumptions saved'); } catch (e) { showErr(e); } };
function forecastTable(f) {
  const rows = forecastRows(f), cap = num(S.settings.capital), tot = k => rows.reduce((a, r) => a + r[k], 0);
  return `<div class="grid3" style="margin-bottom:14px"><div class="stat s-blue"><span>12-month sales</span><b>${money(tot('sales'))}</b></div><div class="stat ${tot('res') < 0 ? 's-red' : 's-green'}"><span>12-month result</span><b>${money(tot('res'))}</b></div><div class="stat s-orange"><span>Starting capital + result</span><b>${money(cap + tot('res'))}</b><small>capital ${money(cap)}</small></div></div>
  ${rtable(['Month', 'Net sales', 'Product cost', 'Delivery', 'Commission', 'Bonus', 'Manager share', 'Salaries', 'Overhead', 'Forecast result', 'Cumulative', 'Actual result'], rows.map((r, i) => ({ cells: [monthName(r.month), money(r.sales), money(r.cogs), money(r.del), money(r.comm), money(r.bonus), money(r.mgr), money(r.payroll + r.fixed), money(r.overhead), `<b class="${r.res < 0 ? 'neg' : ''}">${money(r.res)}</b>`, money(r.cum), `<span class="fc-act" data-m="${r.month}">${r.month <= monthOf(today()) ? '…' : ''}</span>`] })), { r: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] })}
  <p class="muted"><small>"Actual result" is the real company profit from the Company Profit screen. Targets for the first three months, growth and cost percentages are your own estimates.</small></p>`;
}
VIEWS.forecast.after = () => $$('.fc-act').forEach(async el => { if (!el.textContent) return; try { const st = await Cloud.rpc('month_statement', { p_month: el.dataset.m }); const p = st.company?.profit; el.innerHTML = p == null ? '—' : `<b class="${p < 0 ? 'neg' : 'pos'}">${money(p)}</b>`; } catch { el.textContent = '—'; } });

/* ================= REPORTS ================= */
VIEWS.reports = () => `${pageHead('Reports & Exports')}<div class="card"><h3>Period</h3><div class="row"><input type="date" id="rp-from" value="${monthOf(today())}" style="width:auto"><span>to</span><input type="date" id="rp-to" value="${today()}" style="width:auto"></div></div>
  <div class="grid3 section">${[['sales', 'Sales lines', 'every product line sold'], ['payments', 'Payments', 'money received'], ['daily', 'Daily summary', 'sales, cost, delivery, collections per day'], ['agents', 'Agent sales', 'per agent totals'], ['customers', 'Customers', 'with balances owed'], ['stock', 'Stock levels', 'current quantities'], ['expenses', 'Expenses', 'for the period'], ['months', 'Closed months', 'commission statements']].map(([k, t, s]) => `<div class="card"><h3>${t}</h3><p class="muted">${s}</p><button class="btn btn-sm" data-act="exportRep" data-kind="${k}">${ic('download', 14)} Download CSV</button></div>`).join('')}</div>`;
ACT.exportRep = async d => {
  const a = val('rp-from'), b = val('rp-to'), inv = S.invoices.filter(i => inRange(i.date, a, b)); let rows, name = d.kind + `-${a}-to-${b}`;
  try {
    if (d.kind === 'sales') rows = [['Date', 'Invoice', 'Agent', 'Customer', 'Product', 'Qty', 'Unit price', 'Discount', 'Net'], ...inv.flatMap(i => (i.invoice_lines || []).map(l => [i.date, i.no, agentName(i.agent_id), custName(i.customer_id), prodName(l.product_id), num(l.qty), num(l.unit_price), num(l.discount), lineNet(l)]))];
    else if (d.kind === 'payments') rows = [['Date', 'Invoice', 'Customer', 'Agent', 'Amount', 'Method', 'Collected by'], ...paymentsIn(a, b).map(p => [p.date, p.inv.no, custName(p.inv.customer_id), agentName(p.inv.agent_id), num(p.amount), p.method, COLLECTORS[p.collected_by]])];
    else if (d.kind === 'daily') { const x = await Cloud.rpc('daily_summary', { p_from: a, p_to: b }); rows = [['Date', 'Invoices', 'Sales', 'Product cost', 'Delivery', 'Contribution', 'Collected'], ...x.map(r => [r.day, r.invoices, num(r.sales), num(r.cogs), r2(r.delivery), r2(r.sales - r.cogs - r.delivery), num(r.collections)])]; }
    else if (d.kind === 'agents') rows = [['Agent', 'Invoices', 'Net sales', 'Collected'], ...S.agents.map(g => { const l = inv.filter(i => i.agent_id === g.id); return [g.name, l.length, sumNet(l), r2(l.reduce((s, i) => s + invPaid(i), 0))]; })];
    else if (d.kind === 'customers') rows = [['Code', 'Name', 'Area', 'Agent', 'Phone', 'Credit limit', 'Owes'], ...S.customers.map(c => [c.code, c.name, areaName(c.area_id), agentName(c.agent_id), c.phone, num(c.credit_limit), customerOwing(c.id)])];
    else if (d.kind === 'stock') rows = [['Code', 'Product', 'Pack', 'In stock', 'Reorder level'], ...S.products.map(p => [p.code, p.name, p.pack, S.stock[p.id] || 0, num(p.reorder_level)])];
    else if (d.kind === 'expenses') rows = [['Date', 'No', 'Category', 'Description', 'Paid to', 'Amount'], ...S.expenses.filter(e => inRange(e.date, a, b)).map(e => [e.date, e.no, e.category, e.description, e.paid_to, num(e.amount)])];
    else { const ms = await Cloud.rest('/months?select=*&order=month'); rows = [['Month', 'Status', 'Agent', 'Sales', 'Commission', 'Bonus', 'Base pay', 'Total', 'Paid on'], ...ms.flatMap(m => (m.statement.agents || []).map(g => [m.month, m.status, g.name, g.sales, g.commission, g.bonus, g.salary, g.total, m.paid_on || '']))]; }
    download(name + '.csv', csv(rows), 'text/csv');
  } catch (e) { showErr(e); }
};

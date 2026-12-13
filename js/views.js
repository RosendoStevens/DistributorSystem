'use strict';
/* Screens: dashboard, daily sales, orders, customers, products, agents & areas, stock, expenses. */
const pageHead = (title, actions = '') => `<div class="page-head"><h2>${title}</h2><div class="actions">${actions}</div></div>`;
const rtable = (head, rows, opt = {}) => rows.length ? `<div class="card scroll-x"><table class="rtable"><thead><tr>${head.map((h, i) => `<th class="${(opt.r || []).includes(i) ? 'r' : ''}">${h}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr${r.act ? ` data-act="${r.act}" data-id="${r.id}"` : ''}>${r.cells.map((c, i) => `<td data-label="${esc(head[i] || '')}" class="${(opt.r || []).includes(i) ? 'r' : ''}">${c}</td>`).join('')}</tr>`).join('')}</tbody>${opt.foot ? `<tfoot><tr>${opt.foot.map((c, i) => `<td class="${(opt.r || []).includes(i) ? 'r' : ''}"><b>${c}</b></td>`).join('')}</tr></tfoot>` : ''}</table></div>` : '';
const searchBar = (ph, extra = '') => `<div class="toolbar"><input type="search" id="q" placeholder="${ph}" value="${esc(UI.q)}" data-change="search">${extra}</div>`;
CHG.search = el => { UI.q = el.value; const l = $('#list'); if (l) { l.innerHTML = VIEWS[current].list(); } };
document.addEventListener('input', e => { if (e.target.id === 'q') CHG.search(e.target); });
const inRange = (d, a, b) => d >= a && d <= b;
const monthRange = m => [monthOf(m), ymd(new Date(new Date(monthOf(m) + 'T00:00:00').getFullYear(), new Date(monthOf(m) + 'T00:00:00').getMonth() + 1, 0))];
const sumNet = list => r2(list.reduce((a, i) => a + invTotal(i), 0));
const paymentsIn = (a, b, agent) => S.invoices.flatMap(i => (agent && i.agent_id !== agent) ? [] : (i.payments || []).filter(p => inRange(p.date, a, b)).map(p => ({ ...p, inv: i })));
const monthPicker = (id = 'monthSel') => `<div class="row"><button class="btn btn-sm" data-act="monthStep" data-n="-1" aria-label="Previous month">‹</button><input type="month" id="${id}" value="${UI.month.slice(0, 7)}" data-change="month" style="width:auto"><button class="btn btn-sm" data-act="monthStep" data-n="1" aria-label="Next month">›</button></div>`;
CHG.month = el => { if (el.value) { UI.month = el.value + '-01'; refresh(); } };
ACT.monthStep = d => { UI.month = addMonths(UI.month, +d.n); refresh(); };

/* ================= DASHBOARD ================= */
VIEWS.dashboard = () => {
  const t = today(), [m1, m2] = monthRange(t);
  const todayInv = S.invoices.filter(i => i.date === t), monthInv = S.invoices.filter(i => inRange(i.date, m1, m2));
  const coll = paymentsIn(m1, m2).reduce((a, p) => a + num(p.amount), 0), collToday = paymentsIn(t, t).reduce((a, p) => a + num(p.amount), 0);
  const owing = r2(S.invoices.reduce((a, i) => a + Math.max(invBal(i), 0), 0));
  const low = S.products.filter(p => p.active && num(p.reorder_level) > 0 && (S.stock[p.id] || 0) <= num(p.reorder_level));
  const over = S.customers.filter(c => num(c.credit_limit) > 0 && customerOwing(c.id) > num(c.credit_limit));
  const board = S.agents.map(a => ({ a, sales: sumNet(monthInv.filter(i => i.agent_id === a.id)) })).filter(x => x.sales > 0).sort((x, y) => y.sales - x.sales);
  const mx = Math.max(1, ...board.map(b => b.sales));
  return `${pageHead('Dashboard', can('sales', 'w') ? `<button class="btn btn-primary" data-act="newSale">${ic('plus', 16)} New sale</button>` : '')}
  <div class="grid4 tiles"><a class="tile t-sales" href="#/sales"><span>Today's sales</span><b>${money(sumNet(todayInv))}</b><small>${todayInv.length} invoice(s) · collected ${money(collToday)}</small></a>
  <a class="tile t-orders" href="#/sales"><span>This month's sales</span><b>${money(sumNet(monthInv))}</b><small>${monthInv.length} invoice(s)</small></a>
  <a class="tile t-billing" href="#/sales"><span>Collected this month</span><b>${money(coll)}</b><small>payments received</small></a>
  <a class="tile t-expenses" href="#/sales"><span>Outstanding (all time)</span><b>${money(owing)}</b><small>owed by customers</small></a></div>
  ${can('reports', 'r') ? `<div class="card" id="dashProfit"><h3>Company profit this month</h3><p class="muted">Loading…</p></div>` : ''}
  <div class="grid2 section"><div class="card"><h3>Agent sales this month</h3>${board.length ? board.map(b => `<div class="hbar"><span>${esc(b.a.name)}</span><div><i style="width:${Math.round(b.sales / mx * 100)}%"></i></div><b class="r">${money(b.sales)}</b></div>`).join('') : '<p class="muted">No sales yet this month.</p>'}</div>
  <div class="card"><h3>Needs attention</h3>${low.length || over.length ? '' : '<p class="muted">Nothing needs attention.</p>'}
    ${low.map(p => `<div class="alert"><span><b>${esc(p.name)} ${esc(p.pack)}</b> is low: ${nq.format(S.stock[p.id] || 0)} left (reorder at ${nq.format(p.reorder_level)})</span></div>`).join('')}
    ${over.map(c => `<div class="alert"><span><b>${esc(c.name)}</b> owes ${money(customerOwing(c.id))}, over the credit limit of ${money(c.credit_limit)}</span></div>`).join('')}</div></div>
  <div class="section"><h3 class="sec-h">Latest sales</h3>${invoiceTable(S.invoices.slice(0, 8)) || empty('No sales yet', 'Record the first sale with "New sale".')}</div>`;
};
VIEWS.dashboard.after = async () => {
  const box = $('#dashProfit'); if (!box) return;
  try {
    const st = await Cloud.rpc('month_statement', { p_month: monthOf(today()) }), c = st.company; if (!c) return;
    const tile = (l, v, cls = '') => `<div><small>${l}</small><b class="${cls}" style="font-size:18px">${money(v)}</b></div>`;
    box.innerHTML = `<h3>Company profit this month <span class="chip">${esc(monthName(today()))}</span></h3><div class="grid4">${tile('Sales', c.sales)}${tile('Product cost + delivery', c.cogs + c.delivery)}${tile('Commissions, bonus, salaries', c.commission + c.bonus + c.salaries + c.manager_salary + c.manager_share)}${tile('Expenses', c.expenses)}</div><hr><div class="row"><b>Profit so far:</b> <b class="${c.profit < 0 ? 'neg' : 'pos'}" style="font-size:22px">${money(c.profit)}</b><a href="#/profit" style="margin-left:auto">See details →</a></div>${c.lines_without_cost ? `<div class="alert" style="margin:10px 0 0"><span>${c.lines_without_cost} sale line(s) have no product cost, so profit is overstated. Enter costs in Products.</span></div>` : ''}`;
  } catch (e) { box.innerHTML = `<h3>Company profit this month</h3><p class="muted">${esc(e.message)}</p>`; }
};

/* ================= SALES ================= */
function invoiceTable(list, opts2 = {}) {
  if (!list.length) return '';
  return rtable(['Date', 'Invoice', 'Customer', 'Agent', 'Total', 'Paid', 'Balance', 'Status'],
    list.map(i => ({ act: 'viewInv', id: i.id, cells: [fmtDate(i.date), `<b>${esc(i.no)}</b>`, esc(custName(i.customer_id)), esc(agentName(i.agent_id)), money(invTotal(i)), money(invPaid(i)), money(invBal(i)), badge(invStatus(i))] })), { r: [4, 5, 6], foot: opts2.foot });
}
VIEWS.sales = () => {
  UI.tab = UI.tab || 'daily';
  const tabs = [['daily', 'Daily sales'], ['register', 'All sales'], ['owing', 'Money owed']];
  return `${pageHead('Daily Sales', `${can('sales', 'w') ? `<button class="btn btn-primary" data-act="newSale">${ic('plus', 16)} New sale</button>` : ''}`)}
  <div class="tabs">${tabs.map(([k, l]) => `<button class="tab${UI.tab === k ? ' on' : ''}" data-act="salesTab" data-tab="${k}">${l}</button>`).join('')}</div><div id="list">${VIEWS.sales.list()}</div>`;
};
ACT.salesTab = d => { UI.tab = d.tab; UI.q = ''; refresh(); };
CHG.day = el => { if (el.value) { UI.day = el.value; refresh(); } };
ACT.dayStep = d => { const x = new Date(UI.day + 'T00:00:00'); x.setDate(x.getDate() + +d.n); UI.day = ymd(x); refresh(); };
CHG.agentF = el => { UI.f = el.value; refresh(); };
CHG.statF = el => { UI.st = el.value; refresh(); };
CHG.rangeFrom = el => { UI.from = el.value || UI.from; refresh(); };
CHG.rangeTo = el => { UI.to = el.value || UI.to; refresh(); };
VIEWS.sales.list = () => {
  if (UI.tab === 'register') return salesRegister();
  if (UI.tab === 'owing') return salesOwing();
  return salesDaily();
};
function salesDaily() {
  const day = UI.day, inv = S.invoices.filter(i => i.date === day), pays = paymentsIn(day, day);
  const collected = r2(pays.reduce((a, p) => a + num(p.amount), 0));
  const agentIds = [...new Set([...inv.map(i => i.agent_id), ...pays.map(p => p.inv.agent_id)])];
  const rows = agentIds.map(id => {
    const mine = inv.filter(i => i.agent_id === id), got = r2(pays.filter(p => p.inv.agent_id === id).reduce((a, p) => a + num(p.amount), 0));
    const cash = r2(pays.filter(p => p.inv.agent_id === id && p.collected_by === 'agent' && p.method === 'Cash').reduce((a, p) => a + num(p.amount), 0));
    const cl = S.closings.find(c => c.date === day && c.agent_id === id);
    return { id, cells: [esc(id ? agentName(id) : '(no agent)'), mine.length, money(sumNet(mine)), money(got), money(cash), cl ? money(cl.cash_handed) : '—',
      cl ? (r2(num(cl.cash_handed) - cash) === 0 ? '<span class="pos">Balanced</span>' : `<span class="neg">${money(r2(num(cl.cash_handed) - cash))}</span>`) : (can('collections', 'w') && id ? `<button class="btn btn-sm" data-act="closeDay" data-agent="${id}" data-cash="${cash}">Record</button>` : '')] };
  });
  return `<div class="toolbar"><button class="btn btn-sm" data-act="dayStep" data-n="-1">‹</button><input type="date" id="daySel" value="${day}" data-change="day" style="width:auto"><button class="btn btn-sm" data-act="dayStep" data-n="1">›</button><button class="btn btn-sm" data-act="dayToday">Today</button><span class="spacer"></span>
    <button class="btn btn-sm" data-act="printDay">${ic('printer', 14)} Print day sheet</button></div>
  <div class="grid3" style="margin-bottom:14px"><div class="stat s-green"><span>Sales on ${fmtDate(day)}</span><b>${money(sumNet(inv))}</b><small>${inv.length} invoice(s)</small></div><div class="stat s-blue"><span>Money collected that day</span><b>${money(collected)}</b></div><div class="stat s-orange"><span>Unpaid from this day's sales</span><b>${money(r2(inv.reduce((a, i) => a + Math.max(invBal(i), 0), 0)))}</b></div></div>
  <h3 class="sec-h">By agent <small>cash handed in is compared with cash the agent collected</small></h3>
  ${rows.length ? rtable(['Agent', 'Invoices', 'Sales', 'Collected', 'Agent cash', 'Handed in', 'Difference'], rows, { r: [1, 2, 3, 4, 5] }) : empty('Nothing on this day', 'No sales or payments were recorded for this date.')}
  <h3 class="sec-h">Invoices</h3>${invoiceTable(inv) || '<p class="muted">No invoices.</p>'}`;
}
ACT.dayToday = () => { UI.day = today(); refresh(); };
ACT.closeDay = d => openModal('Cash handed in', `<p class="muted">${esc(agentName(d.agent))} · ${fmtDate(UI.day)}<br>Cash the agent collected: <b>${money(d.cash)}</b></p><div class="stack">${field('Cash handed in', `<input id="cl-cash" type="number" step="any" min="0" value="${d.cash}">`)}${field('Note', '<input id="cl-note">')}</div>`,
  `<button class="btn" data-close>Cancel</button><button class="btn btn-primary" data-act="saveClose" data-agent="${d.agent}">Save</button>`, 'sm');
ACT.saveClose = async d => { try { await Cloud.upsert('day_closings', { date: UI.day, agent_id: d.agent, cash_handed: num(val('cl-cash')), note: val('cl-note') }, 'date,agent_id'); closeModal(); await reload(); toast('Saved'); } catch (e) { showErr(e); } };
function salesRegister() {
  const q = UI.q.toLowerCase(), list = S.invoices.filter(i => inRange(i.date, UI.from, UI.to) && (!UI.f || i.agent_id === UI.f) && (!UI.st || invStatus(i) === UI.st) && (!q || (i.no + custName(i.customer_id)).toLowerCase().includes(q)));
  return `<div class="toolbar"><input type="search" id="q" placeholder="Search invoice or customer" value="${esc(UI.q)}" data-change="search" style="flex:2"><input type="date" value="${UI.from}" data-change="rangeFrom" style="width:auto"><input type="date" value="${UI.to}" data-change="rangeTo" style="width:auto">
    ${isAgent() ? '' : `<select data-change="agentF"><option value="">All agents</option>${opts(S.agents.map(a => [a.id, a.name]), UI.f)}</select>`}<select data-change="statF"><option value="">All status</option>${opts(['Paid', 'Part-paid', 'Unpaid'], UI.st)}</select>
    <button class="btn btn-sm" data-act="exportSales">${ic('download', 14)} CSV</button></div>
  ${invoiceTable(list, { foot: ['', '', '', 'Total', money(r2(list.reduce((a, i) => a + invTotal(i), 0))), money(r2(list.reduce((a, i) => a + invPaid(i), 0))), money(r2(list.reduce((a, i) => a + invBal(i), 0))), ''] }) || empty('No sales found', 'Change the dates or filters.')}`;
}
ACT.exportSales = () => {
  const list = S.invoices.filter(i => inRange(i.date, UI.from, UI.to) && (!UI.f || i.agent_id === UI.f) && (!UI.st || invStatus(i) === UI.st));
  download(`sales-${UI.from}-to-${UI.to}.csv`, csv([['Date', 'Invoice', 'Agent', 'Customer', 'Product', 'Qty', 'Unit price', 'Discount', 'Line net', 'Invoice total', 'Paid', 'Balance', 'Status'],
    ...list.flatMap(i => (i.invoice_lines || []).map(l => [i.date, i.no, agentName(i.agent_id), custName(i.customer_id), prodName(l.product_id), num(l.qty), num(l.unit_price), num(l.discount), lineNet(l), invTotal(i), invPaid(i), invBal(i), invStatus(i)]))]), 'text/csv');
};
function salesOwing() {
  const rows = S.customers.map(c => ({ c, owe: customerOwing(c.id), oldest: S.invoices.filter(i => i.customer_id === c.id && invBal(i) > 0.005).map(i => i.date).sort()[0] })).filter(x => x.owe > 0.005).sort((a, b) => b.owe - a.owe);
  return rows.length ? rtable(['Customer', 'Agent', 'Oldest unpaid', 'Credit limit', 'Owes'], rows.map(x => ({ act: 'custOwing', id: x.c.id, cells: [esc(x.c.name), esc(agentName(x.c.agent_id)), fmtDate(x.oldest) + ` <small>${Math.floor((Date.now() - new Date(x.oldest)) / 864e5)} days</small>`, x.c.credit_limit ? money(x.c.credit_limit) : '—', `<b class="${num(x.c.credit_limit) > 0 && x.owe > num(x.c.credit_limit) ? 'neg' : ''}">${money(x.owe)}</b>`] })), { r: [3, 4], foot: ['Total', '', '', '', money(r2(rows.reduce((a, x) => a + x.owe, 0)))] }) : empty('Nobody owes money', 'All invoices are paid.');
}
ACT.custOwing = d => { UI.tab = 'register'; UI.q = custName(d.id); UI.from = '2000-01-01'; UI.to = '2999-12-31'; refresh(); };

/* ---- sale form ---- */
const lineRow = (l = {}) => `<div class="line-row" data-line="${esc(l.id || '')}"><div class="l-p"><select class="ln-p" data-change="linePick"><option value="">Choose product…</option>${opts(S.products.filter(p => p.active || p.id === l.product_id).map(p => [p.id, `${p.name}${p.pack ? ' · ' + p.pack : ''}`]), l.product_id)}</select></div>
  <input class="ln-q l-q" type="number" min="0" step="any" placeholder="Qty" value="${l.qty ?? ''}" aria-label="Quantity"><input class="ln-r l-r" type="number" min="0" step="any" placeholder="Price" value="${l.unit_price ?? ''}" aria-label="Unit price">
  <input class="ln-d l-d" type="number" min="0" step="any" placeholder="Discount" value="${l.discount || ''}" aria-label="Discount"><div class="i-amt l-a">0.00</div><button class="icon-btn" data-act="rmLine" aria-label="Remove">${ic('x', 16)}</button></div>`;
function readLines(root = document) { return $$('.line-row', root).map(r => ({ id: r.dataset.line || null, product_id: $('.ln-p', r).value, qty: num($('.ln-q', r).value), unit_price: num($('.ln-r', r).value), discount: num($('.ln-d', r).value) })).filter(l => l.product_id && l.qty > 0); }
function recalcSale() {
  let sub = 0; $$('.line-row').forEach(r => { const a = r2(num($('.ln-q', r).value) * num($('.ln-r', r).value) - num($('.ln-d', r).value)); sub += a; $('.i-amt', r).textContent = nf.format(a); });
  const rate = num(val('sf-tax')), tot = r2(sub * (1 + rate / 100)), paid = num(val('sf-paid')), el = $('#sf-tot'); if (!el) return;
  el.innerHTML = `<div><span>Subtotal</span><span>${nf.format(sub)}</span></div>${rate ? `<div><span>${esc(S.settings.taxLabel)} (${rate}%)</span><span>${nf.format(r2(tot - sub))}</span></div>` : ''}<div class="grand"><span>Total</span><span>${money(tot)}</span></div>${$('#sf-paid') ? `<div><span>Paid now</span><span>${nf.format(paid)}</span></div><div><span>Balance</span><span>${money(r2(tot - paid))}</span></div>` : ''}`;
}
document.addEventListener('input', e => { if (e.target.closest('#saleForm')) recalcSale(); });
ACT.addLine = () => { $('#lines').insertAdjacentHTML('beforeend', lineRow()); };
ACT.rmLine = (d, el) => { const r = el.closest('.line-row'); if ($$('.line-row').length > 1) { r.remove(); recalcSale(); } else toast('A sale needs at least one product'); };
CHG.linePick = el => { const r = el.closest('.line-row'), p = byId(S.products, el.value); if (!p) return; const q = num($('.ln-q', r).value) || 1; if (!$('.ln-q', r).value) $('.ln-q', r).value = 1; $('.ln-r', r).value = priceFor(p, q) || ''; recalcSale(); };
document.addEventListener('change', e => { if (e.target.classList?.contains('ln-q')) { const r = e.target.closest('.line-row'), p = byId(S.products, $('.ln-p', r).value); if (p && (p.price_breaks || []).length) { $('.ln-r', r).value = priceFor(p, num(e.target.value)) || $('.ln-r', r).value; recalcSale(); } } });
CHG.saleAgent = el => { const sel = $('#sf-cust'); const keep = sel.value; sel.innerHTML = '<option value="">Choose customer…</option>' + opts(S.customers.filter(c => c.status !== 'Inactive' && (!el.value || c.agent_id === el.value || c.agent_id == null)).map(c => [c.id, c.name + (c.area_id ? ' · ' + areaName(c.area_id) : '')]), keep); };
ACT.newSale = (d, el, pre = {}) => saleForm(null, pre);
ACT.editSale = d => saleForm(byId(S.invoices, d.id));
function saleForm(inv, pre = {}) {
  const lines = inv ? inv.invoice_lines : (pre.lines && pre.lines.length ? pre.lines : [{}]), agentId = inv ? inv.agent_id : (isAgent() ? myAgent() : (pre.agent_id || ''));
  const custs = S.customers.filter(c => c.status !== 'Inactive' || (inv && c.id === inv.customer_id)).filter(c => !agentId || c.agent_id === agentId || c.agent_id == null || (inv && c.id === inv.customer_id));
  openModal(inv ? `Edit ${inv.no}` : 'New sale', `<form id="saleForm" class="stack" onsubmit="return false"><input type="hidden" id="sf-id" value="${esc(inv?.id || '')}"><input type="hidden" id="sf-order" value="${esc(pre.order_id || '')}">
    <div class="grid3">${field('Date', `<input id="sf-date" type="date" value="${inv?.date || pre.date || today()}">`)}
    ${field('Agent', `<select id="sf-agent" data-change="saleAgent" ${isAgent() ? 'disabled' : ''}><option value="">No agent (office sale)</option>${opts(S.agents.filter(a => a.active || a.id === agentId).map(a => [a.id, a.name]), agentId)}</select>`)}
    ${field('Customer', `<select id="sf-cust"><option value="">Choose customer…</option>${opts(custs.map(c => [c.id, c.name + (c.area_id ? ' · ' + areaName(c.area_id) : '')]), inv?.customer_id || pre.customer_id)}</select>`)}</div>
    <div><div class="sec-h" style="margin-top:0">Products</div><div id="lines">${lines.map(lineRow).join('')}</div><button class="btn btn-sm" data-act="addLine" type="button">${ic('plus', 14)} Add product</button></div>
    <div class="grid3">${field(`${esc(S.settings.taxLabel)} % <small>(leave 0 if not charged)</small>`, `<input id="sf-tax" type="number" min="0" step="any" value="${inv ? num(inv.tax_rate) : num(S.settings.taxRate)}">`)}
    ${can('costs', 'r') || can('sales', 'w') ? field('Delivery cost <small>(blank = standard rate)</small>', `<input id="sf-del" type="number" min="0" step="any" value="${inv?.delivery_cost ?? ''}">`) : ''}${field('Notes', `<input id="sf-notes" value="${esc(inv?.notes || '')}">`)}</div>
    ${inv ? '<p class="muted">Payments are added or removed from the invoice screen.</p>' : `<div class="grid3">${field('Paid now', '<input id="sf-paid" type="number" min="0" step="any" value="">')}${field('Method', `<select id="sf-method">${opts(PAY_METHODS)}</select>`)}${field('Collected by', `<select id="sf-by">${opts(Object.entries(COLLECTORS), 'agent')}</select>`)}</div>`}
    <div class="totals" id="sf-tot"></div></form>`,
    `<button class="btn" data-close>Cancel</button><button class="btn btn-primary" data-act="saveSale">${inv ? 'Save changes' : 'Save sale'}</button>`, 'lg');
  recalcSale();
}
ACT.saveSale = async () => {
  const lines = readLines(); if (!lines.length) return toast('Add at least one product with a quantity');
  if (!val('sf-cust')) return toast('Choose the customer'); if (!val('sf-date')) return toast('Choose the date');
  const bad = lines.find(l => num(l.discount) > l.qty * l.unit_price + 1e-9); if (bad) return toast('A discount is larger than the line amount');
  const agent = isAgent() ? myAgent() : val('sf-agent');
  const payload = { id: val('sf-id') || null, date: val('sf-date'), agent_id: agent || null, customer_id: val('sf-cust'), tax_rate: num(val('sf-tax')), delivery_cost: val('sf-del'), notes: val('sf-notes'), lines,
    paid: $('#sf-paid') ? num(val('sf-paid')) : 0, method: val('sf-method') || 'Cash', collected_by: val('sf-by') || 'agent' };
  try {
    const id = await Cloud.rpc('save_invoice', { p: payload }); const ord = val('sf-order');
    if (ord) { try { await Cloud.patch('orders', 'id=eq.' + ord, { invoice_id: id, status: 'Delivered', delivery_date: payload.date }); } catch { /* order update optional */ } }
    closeModal(); await reload(); toast('Sale saved'); viewInvoice(id);
  } catch (e) { showErr(e); }
};
ACT.viewInv = d => viewInvoice(d.id);
function viewInvoice(id) {
  const i = byId(S.invoices, id); if (!i) return;
  const pays = [...(i.payments || [])].sort((a, b) => a.date.localeCompare(b.date) || String(a.created_at).localeCompare(String(b.created_at)));
  openModal(i.no, `<div class="row" style="justify-content:space-between"><div><b>${esc(custName(i.customer_id))}</b><br><small>${esc(agentName(i.agent_id))} · ${fmtDate(i.date)}</small></div><div class="r">${badge(invStatus(i))}<br><b style="font-size:20px">${money(invTotal(i))}</b></div></div><hr>
    ${rtable(['Product', 'Qty', 'Price', 'Discount', 'Amount'], (i.invoice_lines || []).map(l => ({ cells: [esc(prodName(l.product_id)), nq.format(l.qty), nf.format(l.unit_price), l.discount ? nf.format(l.discount) : '—', nf.format(lineNet(l))] })), { r: [1, 2, 3, 4] })}
    <div class="totals"><div><span>Subtotal</span><span>${nf.format(invSub(i))}</span></div>${num(i.tax_rate) ? `<div><span>${esc(S.settings.taxLabel)} (${i.tax_rate}%)</span><span>${nf.format(r2(invTotal(i) - invSub(i)))}</span></div>` : ''}<div class="grand"><span>Total</span><span>${money(invTotal(i))}</span></div><div><span>Paid</span><span>${nf.format(invPaid(i))}</span></div><div><b>Balance</b><b>${money(invBal(i))}</b></div></div>
    <h3 class="sec-h">Payments</h3>${pays.length ? `<div class="reflist">${pays.map(p => `<div class="ref"><div><b>${money(p.amount)}</b> · ${esc(p.method)}<small>${fmtDate(p.date)} · collected by ${esc(COLLECTORS[p.collected_by] || p.collected_by)}${p.note ? ' · ' + esc(p.note) : ''}</small></div>${can('collections', 'd') ? `<button class="btn btn-sm btn-danger" data-act="delPay" data-id="${p.id}" data-inv="${i.id}">Delete</button>` : ''}</div>`).join('')}</div>` : '<p class="muted">No payments yet.</p>'}
    ${can('collections', 'w') ? `<div class="card" style="margin-top:12px"><div class="grid4">${field('Date', `<input id="pp-date" type="date" value="${today()}">`)}${field('Amount', `<input id="pp-amt" type="number" step="any" value="${Math.max(invBal(i), 0) || ''}">`)}${field('Method', `<select id="pp-method">${opts(PAY_METHODS)}</select>`)}${field('Collected by', `<select id="pp-by">${opts(Object.entries(COLLECTORS), isAgent() ? 'agent' : 'office')}</select>`)}</div><div class="row" style="margin-top:10px"><input id="pp-note" placeholder="Note (optional)" style="flex:1"><button class="btn btn-primary" data-act="addPay" data-id="${i.id}">Add payment</button></div></div>` : ''}
    ${i.notes ? `<p class="muted">Notes: ${esc(i.notes)}</p>` : ''}`,
    `${can('sales', 'd') ? `<button class="btn btn-danger grow" data-act="delInv" data-id="${i.id}">Delete</button>` : ''}${can('sales', 'w') ? `<button class="btn" data-act="editSale" data-id="${i.id}">Edit</button>` : ''}<button class="btn" data-act="printInv" data-id="${i.id}">${ic('printer', 16)} Print</button><button class="btn btn-primary" data-close>Close</button>`, 'lg');
}
ACT.addPay = async d => { const a = num(val('pp-amt')); if (!a) return toast('Enter the amount'); try { await Cloud.insert('payments', { invoice_id: d.id, date: val('pp-date'), amount: a, method: val('pp-method'), collected_by: val('pp-by'), note: val('pp-note') }); await reload(); viewInvoice(d.id); toast('Payment added'); } catch (e) { showErr(e); } };
ACT.delPay = async d => { if (!confirm('Delete this payment?')) return; try { await Cloud.del('payments', 'id=eq.' + d.id); await reload(); viewInvoice(d.inv); } catch (e) { showErr(e); } };
ACT.delInv = async d => { if (!confirm('Delete this invoice and its payments? Stock is put back.')) return; try { await Cloud.del('invoices', 'id=eq.' + d.id); closeModal(); await reload(); toast('Deleted'); } catch (e) { showErr(e); } };
ACT.printInv = d => {
  const i = byId(S.invoices, d.id), c = byId(S.customers, i.customer_id) || {}, s = S.settings;
  doPrint(`<div class="pd">${letterhead('INVOICE', `No: <b>${esc(i.no)}</b><br>Date: ${fmtDate(i.date)}`)}<div class="pd-cols"><div><h5>Bill to</h5><b>${esc(c.name || '—')}</b><br>${esc(c.contact || '')}${c.contact ? '<br>' : ''}${esc(c.address || '')}${c.address ? '<br>' : ''}${esc(c.phone || '')}</div><div><h5>Status</h5><b>${invStatus(i)}</b>${i.agent_id ? `<br><small>Agent: ${esc(agentName(i.agent_id))}</small>` : ''}</div></div>
    ${tableHtml(['#', 'Description', 'Qty', 'Rate', 'Discount', 'Amount'], (i.invoice_lines || []).map((l, n) => [n + 1, esc(prodName(l.product_id)), nq.format(l.qty), nf.format(l.unit_price), l.discount ? nf.format(l.discount) : '', nf.format(lineNet(l))]), [2, 3, 4, 5])}
    <div class="pd-tot"><div><span>Subtotal</span><span>${nf.format(invSub(i))}</span></div>${num(i.tax_rate) ? `<div><span>${esc(s.taxLabel)} (${i.tax_rate}%)</span><span>${nf.format(r2(invTotal(i) - invSub(i)))}</span></div>` : ''}<div class="g"><span>Total (${esc(s.currency)})</span><span>${nf.format(invTotal(i))}</span></div><div><span>Paid</span><span>${nf.format(invPaid(i))}</span></div><div class="g"><span>Balance due</span><span>${nf.format(invBal(i))}</span></div></div>
    ${s.paymentInfo ? `<div class="pd-note"><b>Payment details:</b>\n${esc(s.paymentInfo)}</div>` : ''}${i.notes ? `<div class="pd-note"><b>Notes:</b> ${esc(i.notes)}</div>` : ''}${signBlock('Received by')}${s.invoiceNote ? `<div class="pd-foot">${esc(s.invoiceNote)}</div>` : ''}</div>`, i.no);
};
ACT.printDay = () => {
  const day = UI.day, inv = S.invoices.filter(i => i.date === day), pays = paymentsIn(day, day);
  doPrint(`<div class="pd">${letterhead('DAILY SALES', `Date: <b>${fmtDate(day)}</b><br>Printed: ${fmtDT(Date.now())}`)}${tableHtml(['Invoice', 'Customer', 'Agent', 'Total', 'Paid', 'Balance'], inv.map(i => [esc(i.no), esc(custName(i.customer_id)), esc(agentName(i.agent_id)), nf.format(invTotal(i)), nf.format(invPaid(i)), nf.format(invBal(i))]), [3, 4, 5])}
    <div class="pd-tot"><div><span>Sales</span><span>${nf.format(sumNet(inv))}</span></div><div class="g"><span>Collected today</span><span>${nf.format(pays.reduce((a, p) => a + num(p.amount), 0))}</span></div></div>${signBlock('Prepared by')}</div>`, 'Daily sales ' + day);
};

/* ================= ORDERS ================= */
VIEWS.orders = () => `${pageHead('Orders', can('orders', 'w') ? `<button class="btn btn-primary" data-act="orderForm">${ic('plus', 16)} New order</button>` : '')}
  ${searchBar('Search order or customer', `<select data-change="statF"><option value="">All status</option>${opts(ORDER_STATUS, UI.st)}</select>`)}<div id="list">${VIEWS.orders.list()}</div>`;
VIEWS.orders.list = () => {
  const q = UI.q.toLowerCase(), list = S.orders.filter(o => (!UI.st || o.status === UI.st) && (!q || (o.no + custName(o.customer_id)).toLowerCase().includes(q)));
  return rtable(['Date', 'Order', 'Customer', 'Agent', 'Items', 'Required', 'Status'], list.map(o => ({ act: 'orderForm', id: o.id, cells: [fmtDate(o.date), `<b>${esc(o.no)}</b>`, esc(custName(o.customer_id)), esc(agentName(o.agent_id)), (o.items || []).length, fmtDate(o.required_date), badge(o.status)] }))) || empty('No orders', 'Orders from shops are recorded here, then turned into a sale on delivery.');
};
ACT.orderForm = d => {
  const o = d.id ? byId(S.orders, d.id) : null, items = o ? (o.items || []) : [{}], agentId = o?.agent_id || (isAgent() ? myAgent() : '');
  const row = it => `<div class="mat-row" style="grid-template-columns:1fr 110px 40px"><select class="oi-p"><option value="">Product…</option>${opts(S.products.filter(p => p.active || p.id === it.product_id).map(p => [p.id, `${p.name} ${p.pack}`]), it.product_id)}</select><input class="oi-q" type="number" min="0" step="any" placeholder="Qty" value="${it.qty ?? ''}"><button class="icon-btn" data-act="rmOrdLine" aria-label="Remove">${ic('x', 16)}</button></div>`;
  window.__ordRow = row;
  openModal(o ? 'Order ' + o.no : 'New order', `<div class="stack"><div class="grid3">${field('Date', `<input id="of-date" type="date" value="${o?.date || today()}">`)}
    ${field('Customer', `<select id="of-cust"><option value="">Choose…</option>${opts(S.customers.map(c => [c.id, c.name]), o?.customer_id)}</select>`)}${field('Agent', `<select id="of-agent" ${isAgent() ? 'disabled' : ''}><option value="">—</option>${opts(S.agents.map(a => [a.id, a.name]), agentId)}</select>`)}</div>
    <div><div class="sec-h" style="margin-top:0">Items</div><div id="ordLines">${items.map(row).join('')}</div><button class="btn btn-sm" data-act="addOrdLine">${ic('plus', 14)} Add item</button></div>
    <div class="grid3">${field('Required date', `<input id="of-req" type="date" value="${o?.required_date || ''}">`)}${field('Status', `<select id="of-status">${opts(ORDER_STATUS, o?.status || 'New')}</select>`)}${field('Delivery method', `<input id="of-method" value="${esc(o?.method || '')}" placeholder="Own driver, courier…">`)}</div>
    <div class="grid3">${field('Delivery date', `<input id="of-ddate" type="date" value="${o?.delivery_date || ''}">`)}${field('Tracking / note', `<input id="of-track" value="${esc(o?.tracking || '')}">`)}${field('Notes', `<input id="of-notes" value="${esc(o?.notes || '')}">`)}</div></div>`,
    `${o && can('orders', 'd') ? `<button class="btn btn-danger grow" data-act="delOrder" data-id="${o.id}">Delete</button>` : ''}${o && !o.invoice_id && can('sales', 'w') && o.status !== 'Cancelled' ? `<button class="btn" data-act="orderToSale" data-id="${o.id}">Make invoice</button>` : ''}<button class="btn" data-close>Cancel</button>${can('orders', 'w') ? `<button class="btn btn-primary" data-act="saveOrder" data-id="${o?.id || ''}">Save</button>` : ''}`, 'lg');
};
ACT.addOrdLine = () => $('#ordLines').insertAdjacentHTML('beforeend', window.__ordRow({}));
ACT.rmOrdLine = (d, el) => { if ($$('#ordLines .mat-row').length > 1) el.closest('.mat-row').remove(); };
const readOrdLines = () => $$('#ordLines .mat-row').map(r => ({ product_id: $('.oi-p', r).value, qty: num($('.oi-q', r).value) })).filter(x => x.product_id && x.qty > 0);
ACT.saveOrder = async d => {
  if (!val('of-cust')) return toast('Choose the customer'); const items = readOrdLines(); if (!items.length) return toast('Add at least one item');
  const row = { date: val('of-date'), customer_id: val('of-cust'), agent_id: (isAgent() ? myAgent() : val('of-agent')) || null, items, required_date: val('of-req') || null, status: val('of-status'), method: val('of-method'), delivery_date: val('of-ddate') || null, tracking: val('of-track'), notes: val('of-notes') };
  try { if (d.id) await Cloud.patch('orders', 'id=eq.' + d.id, row); else await Cloud.insert('orders', row); closeModal(); await reload(); toast('Order saved'); } catch (e) { showErr(e); }
};
ACT.delOrder = async d => { if (!confirm('Delete this order?')) return; try { await Cloud.del('orders', 'id=eq.' + d.id); closeModal(); await reload(); } catch (e) { showErr(e); } };
ACT.orderToSale = d => { const o = byId(S.orders, d.id); closeModal(); saleForm(null, { order_id: o.id, customer_id: o.customer_id, agent_id: o.agent_id, lines: (o.items || []).map(it => ({ product_id: it.product_id, qty: it.qty, unit_price: priceFor(byId(S.products, it.product_id), it.qty) })) }); };

/* ================= CUSTOMERS ================= */
VIEWS.customers = () => `${pageHead('Customers', can('customers', 'w') ? `<button class="btn btn-primary" data-act="custForm">${ic('plus', 16)} Add customer</button>` : '')}
  ${searchBar('Search name, phone or address', isAgent() ? '' : `<select data-change="agentF"><option value="">All agents</option>${opts(S.agents.map(a => [a.id, a.name]), UI.f)}</select>`)}<div id="list">${VIEWS.customers.list()}</div>`;
VIEWS.customers.list = () => {
  const q = UI.q.toLowerCase(), list = S.customers.filter(c => (!UI.f || c.agent_id === UI.f) && (!q || (c.name + c.phone + c.address + c.code + c.contact).toLowerCase().includes(q)));
  return rtable(['Code', 'Shop', 'Contact', 'Area', 'Agent', 'Credit limit', 'Owes', 'Status'], list.map(c => ({ act: 'custForm', id: c.id, cells: [esc(c.code), `<b>${esc(c.name)}</b>`, esc([c.contact, c.phone].filter(Boolean).join(' · ')), esc(areaName(c.area_id)), esc(agentName(c.agent_id)), c.credit_limit ? money(c.credit_limit) : '—', money(customerOwing(c.id)), badge(c.status)] })), { r: [5, 6] }) || empty('No customers', 'Add each shop or supermarket once, with its agent.');
};
ACT.custForm = d => {
  const c = d.id ? byId(S.customers, d.id) : {}, ro = !can('customers', 'w');
  openModal(c.id ? c.name : 'New customer', `<div class="stack"><div class="grid2">${field('Shop / business name', `<input id="c-name" value="${esc(c.name || '')}">`)}${field('Owner / contact', `<input id="c-contact" value="${esc(c.contact || '')}">`)}${field('Phone', `<input id="c-phone" type="tel" value="${esc(c.phone || '')}">`)}${field('Address', `<input id="c-addr" value="${esc(c.address || '')}">`)}
    ${field('Area', `<select id="c-area"><option value="">—</option>${opts(S.areas.map(a => [a.id, a.name]), c.area_id)}</select>`)}${field('Assigned agent', `<select id="c-agent" ${isAgent() ? 'disabled' : ''}><option value="">—</option>${opts(S.agents.map(a => [a.id, a.name]), c.agent_id || (isAgent() ? myAgent() : ''))}</select>`)}
    ${field('Customer type', `<input id="c-type" value="${esc(c.ctype || 'Grocery')}" list="ctypes"><datalist id="ctypes"><option>Grocery</option><option>Supermarket</option><option>Wholesaler</option><option>Hotel / restaurant</option></datalist>`)}${field('Status', `<select id="c-status">${opts(['Active', 'Inactive'], c.status || 'Active')}</select>`)}
    ${field('Credit limit', `<input id="c-limit" type="number" min="0" step="any" value="${c.credit_limit || ''}">`)}${field('Payment terms (days)', `<input id="c-terms" type="number" min="0" value="${c.terms_days || ''}">`)}</div>${field('Notes', `<textarea id="c-notes">${esc(c.notes || '')}</textarea>`)}
    ${c.id ? `<p class="muted">Owes now: <b>${money(customerOwing(c.id))}</b></p>` : ''}</div>`,
    `${c.id && can('customers', 'd') ? `<button class="btn btn-danger grow" data-act="delCust" data-id="${c.id}">Delete</button>` : ''}<button class="btn" data-close>Close</button>${ro ? '' : `<button class="btn btn-primary" data-act="saveCust" data-id="${c.id || ''}">Save</button>`}`);
};
ACT.saveCust = async d => {
  if (!val('c-name').trim()) return toast('Enter the shop name');
  const row = { name: val('c-name').trim(), contact: val('c-contact'), phone: val('c-phone'), address: val('c-addr'), area_id: val('c-area') || null, agent_id: (isAgent() ? myAgent() : val('c-agent')) || null, ctype: val('c-type'), status: val('c-status'), credit_limit: num(val('c-limit')), terms_days: Math.round(num(val('c-terms'))), notes: val('c-notes') };
  try { if (d.id) await Cloud.patch('customers', 'id=eq.' + d.id, row); else await Cloud.insert('customers', row); closeModal(); await reload(); toast('Customer saved'); } catch (e) { showErr(e); }
};
ACT.delCust = async d => { if (!confirm('Delete this customer?')) return; try { await Cloud.del('customers', 'id=eq.' + d.id); closeModal(); await reload(); } catch (e) { showErr(e.message.includes('violates foreign key') ? { message: 'This customer has sales, so it cannot be deleted. Set the status to Inactive instead.' } : e); } };

/* ================= PRODUCTS ================= */
VIEWS.products = () => `${pageHead('Products', can('products', 'w') ? `<button class="btn btn-primary" data-act="prodForm">${ic('plus', 16)} Add product</button>` : '')}<div id="list">${VIEWS.products.list()}</div>`;
VIEWS.products.list = () => {
  const showCost = can('costs', 'r');
  return rtable(['Code', 'Product', 'Pack', 'Wholesale', 'Retail', ...(showCost ? ['Unit cost', 'Margin'] : []), 'In stock', 'Status'], S.products.map(p => {
    const c = S.costs[p.id] || 0, mg = p.wholesale_price > 0 ? Math.round((p.wholesale_price - c) / p.wholesale_price * 100) : 0;
    return { act: 'prodForm', id: p.id, cells: [esc(p.code), `<b>${esc(p.name)}</b>`, esc(p.pack), money(p.wholesale_price), money(p.retail_price), ...(showCost ? [c ? money(c) : '<span class="neg">not set</span>', c ? mg + '%' : '—'] : []), nq.format(S.stock[p.id] || 0), badge(p.active ? 'Active' : 'Inactive')] };
  }), { r: showCost ? [3, 4, 5, 6, 7] : [3, 4, 5] }) || empty('No products');
};
ACT.prodForm = d => {
  const p = d.id ? byId(S.products, d.id) : {}, ro = !can('products', 'w'), br = (p.price_breaks || []);
  const brow = b => `<div class="rule-row"><input class="pb-q" type="number" min="1" step="any" placeholder="From qty" value="${b.qty ?? ''}"><input class="pb-p" type="number" min="0" step="any" placeholder="Price each" value="${b.price ?? ''}"><button class="icon-btn" data-act="rmRule" aria-label="Remove">${ic('x', 16)}</button></div>`;
  window.__brow = brow;
  openModal(p.id ? p.name : 'New product', `<div class="stack"><div class="grid2">${field('Product code', `<input id="p-code" value="${esc(p.code || '')}" ${p.id ? 'disabled' : ''}>`)}${field('Name', `<input id="p-name" value="${esc(p.name || '')}">`)}${field('Pack / unit', `<input id="p-pack" value="${esc(p.pack || '')}">`)}
    ${field('Reorder level (stock alert)', `<input id="p-reorder" type="number" min="0" step="any" value="${p.reorder_level || ''}">`)}${field('Wholesale price', `<input id="p-ws" type="number" min="0" step="any" value="${p.wholesale_price || ''}">`)}${field('Suggested retail price', `<input id="p-rt" type="number" min="0" step="any" value="${p.retail_price || ''}">`)}
    ${can('costs', 'r') ? field('Unit cost / transfer price', `<input id="p-cost" type="number" min="0" step="any" value="${S.costs[p.id] || ''}" ${can('costs', 'w') ? '' : 'disabled'}>`) : ''}${field('Status', `<select id="p-active">${opts([['1', 'Active'], ['0', 'Inactive']], p.active === false ? '0' : '1')}</select>`)}</div>
    <div><div class="sec-h" style="margin-top:0">Quantity price breaks <small>cheaper price for bigger orders</small></div><div id="breaks">${br.map(brow).join('')}</div><button class="btn btn-sm" data-act="addBreak">${ic('plus', 14)} Add price break</button></div>${field('Notes', `<textarea id="p-notes">${esc(p.notes || '')}</textarea>`)}</div>`,
    `${p.id && can('products', 'd') ? `<button class="btn btn-danger grow" data-act="delProd" data-id="${p.id}">Delete</button>` : ''}<button class="btn" data-close>Close</button>${ro ? '' : `<button class="btn btn-primary" data-act="saveProd" data-id="${p.id || ''}">Save</button>`}`);
};
ACT.addBreak = () => $('#breaks').insertAdjacentHTML('beforeend', window.__brow({}));
ACT.rmRule = (d, el) => el.closest('.rule-row').remove();
ACT.saveProd = async d => {
  if (!val('p-name').trim()) return toast('Enter the product name'); if (!d.id && !val('p-code').trim()) return toast('Enter a product code');
  const breaks = $$('#breaks .rule-row').map(r => ({ qty: num($('.pb-q', r).value), price: num($('.pb-p', r).value) })).filter(b => b.qty > 0 && b.price > 0).sort((a, b) => a.qty - b.qty);
  const row = { name: val('p-name').trim(), pack: val('p-pack'), reorder_level: num(val('p-reorder')), wholesale_price: num(val('p-ws')), retail_price: num(val('p-rt')), price_breaks: breaks, active: val('p-active') === '1', notes: val('p-notes') };
  try {
    let id = d.id; if (id) await Cloud.patch('products', 'id=eq.' + id, row); else id = (await Cloud.insert('products', { ...row, code: val('p-code').trim() })).id;
    if ($('#p-cost') && !$('#p-cost').disabled) await Cloud.upsert('product_costs', { product_id: id, unit_cost: num(val('p-cost')) }, 'product_id');
    closeModal(); await reload(); toast('Product saved');
  } catch (e) { showErr(e.code === '23505' ? { message: 'That product code is already used.' } : e); }
};
ACT.delProd = async d => { if (!confirm('Delete this product?')) return; try { await Cloud.del('products', 'id=eq.' + d.id); closeModal(); await reload(); } catch (e) { showErr(e.message.includes('foreign key') ? { message: 'This product has sales or stock records, so it cannot be deleted. Set it to Inactive instead.' } : e); } };

/* ================= AGENTS & AREAS ================= */
VIEWS.agents = () => `${pageHead('Agents & Areas', can('agents', 'w') ? `<button class="btn" data-act="areaForm">${ic('plus', 16)} Add area</button><button class="btn btn-primary" data-act="agentForm">${ic('plus', 16)} Add agent</button>` : '')}
  <h3 class="sec-h">Agents</h3>${rtable(['Code', 'Name', 'Area', 'Type', 'Base pay / month', 'Monthly target', 'Customers', 'Status'], S.agents.map(a => ({ act: 'agentForm', id: a.id, cells: [esc(a.code), `<b>${esc(a.name)}</b><small>${esc(a.phone)}</small>`, esc(areaName(a.area_id)), ENGAGE[a.engagement], a.base_salary != null ? money(a.base_salary) : '<small>from rules</small>', money(a.monthly_target), S.customers.filter(c => c.agent_id === a.id).length, badge(a.active ? 'Active' : 'Inactive')] })), { r: [4, 5, 6] }) || empty('No agents yet', 'Add agents as you recruit them. Their pay type, salary and targets are all editable.')}
  <h3 class="sec-h">Sales areas</h3>${rtable(['Area', 'Agents', 'Customers', 'Status'], S.areas.map(a => ({ act: 'areaForm', id: a.id, cells: [`<b>${esc(a.name)}</b>`, S.agents.filter(x => x.area_id === a.id && x.active).map(x => esc(x.name)).join(', ') || '—', S.customers.filter(c => c.area_id === a.id).length, badge(a.active ? 'Active' : 'Inactive')] })), { r: [2] }) || empty('No areas yet', 'Areas are your sales territories. Add and rename them freely.')}`;
ACT.areaForm = d => { const a = d.id ? byId(S.areas, d.id) : {}; openModal(a.id ? 'Edit area' : 'New area', `<div class="stack">${field('Area name', `<input id="ar-name" value="${esc(a.name || '')}">`)}${field('Status', `<select id="ar-active">${opts([['1', 'Active'], ['0', 'Inactive']], a.active === false ? '0' : '1')}</select>`)}</div>`,
  `${a.id ? `<button class="btn btn-danger grow" data-act="delArea" data-id="${a.id}">Delete</button>` : ''}<button class="btn" data-close>Cancel</button><button class="btn btn-primary" data-act="saveArea" data-id="${a.id || ''}">Save</button>`, 'sm'); };
ACT.saveArea = async d => { if (!val('ar-name').trim()) return toast('Enter a name'); const row = { name: val('ar-name').trim(), active: val('ar-active') === '1' }; try { if (d.id) await Cloud.patch('areas', 'id=eq.' + d.id, row); else await Cloud.insert('areas', row); closeModal(); await reload(); } catch (e) { showErr(e.code === '23505' ? { message: 'That area already exists.' } : e); } };
ACT.delArea = async d => { if (!confirm('Delete this area? Agents and customers in it keep their records but lose the area.')) return; try { await Cloud.del('areas', 'id=eq.' + d.id); closeModal(); await reload(); } catch (e) { showErr(e); } };
ACT.agentForm = d => {
  const a = d.id ? byId(S.agents, d.id) : { engagement: 'commission', active: true }, ro = !can('agents', 'w'), r = S.rules[0]?.data || {};
  openModal(a.id ? a.name : 'New agent', `<div class="stack"><div class="grid2">${field('Name', `<input id="a-name" value="${esc(a.name || '')}">`)}${field('Phone', `<input id="a-phone" type="tel" value="${esc(a.phone || '')}">`)}
    ${field('Area', `<select id="a-area"><option value="">—</option>${opts(S.areas.filter(x => x.active || x.id === a.area_id).map(x => [x.id, x.name]), a.area_id)}</select>`)}${field('Engagement type', `<select id="a-eng">${opts(Object.entries(ENGAGE), a.engagement)}</select>`)}
    ${field(`Monthly base pay <small>(blank = standard: full-time ${money(r.full_salary || 0)}, part-time ${money(r.part_salary || 0)})</small>`, `<input id="a-sal" type="number" min="0" step="any" value="${a.base_salary ?? ''}">`)}${field('Monthly sales target', `<input id="a-target" type="number" min="0" step="any" value="${a.monthly_target || ''}">`)}
    ${field('Start date', `<input id="a-start" type="date" value="${a.start_date || ''}">`)}${field('End date <small>(when they leave)</small>', `<input id="a-end" type="date" value="${a.end_date || ''}">`)}</div>
    ${field('Status', `<select id="a-active">${opts([['1', 'Active'], ['0', 'Inactive']], a.active === false ? '0' : '1')}</select>`)}${field('Notes', `<textarea id="a-notes">${esc(a.notes || '')}</textarea>`)}</div>`,
    `${a.id && can('agents', 'd') ? `<button class="btn btn-danger grow" data-act="delAgent" data-id="${a.id}">Delete</button>` : ''}<button class="btn" data-close>Close</button>${ro ? '' : `<button class="btn btn-primary" data-act="saveAgent" data-id="${a.id || ''}">Save</button>`}`);
};
ACT.saveAgent = async d => {
  if (!val('a-name').trim()) return toast('Enter the agent name');
  const row = { name: val('a-name').trim(), phone: val('a-phone'), area_id: val('a-area') || null, engagement: val('a-eng'), base_salary: val('a-sal') === '' ? null : num(val('a-sal')), monthly_target: num(val('a-target')), start_date: val('a-start') || null, end_date: val('a-end') || null, active: val('a-active') === '1', notes: val('a-notes') };
  try { if (d.id) await Cloud.patch('agents', 'id=eq.' + d.id, row); else await Cloud.insert('agents', row); closeModal(); await reload(); toast('Agent saved'); } catch (e) { showErr(e); }
};
ACT.delAgent = async d => { if (!confirm('Delete this agent?')) return; try { await Cloud.del('agents', 'id=eq.' + d.id); closeModal(); await reload(); } catch (e) { showErr(e.message.includes('foreign key') ? { message: 'This agent has sales or customers. Set the agent to Inactive (and add an end date) instead.' } : e); } };

/* ================= STOCK ================= */
VIEWS.stock = () => `${pageHead('Stock', can('stock', 'w') ? `<button class="btn btn-primary" data-act="moveForm">${ic('plus', 16)} Stock in / out</button>` : '')}
  ${rtable(['Product', 'In stock', 'Reorder at', 'Status'], S.products.filter(p => p.active).map(p => { const n = S.stock[p.id] || 0, low = num(p.reorder_level) > 0 && n <= num(p.reorder_level); return { cells: [`<b>${esc(p.name)}</b> <small>${esc(p.pack)}</small>`, nq.format(n), p.reorder_level ? nq.format(p.reorder_level) : '—', n < 0 ? badge('Overdrawn') : low ? badge('Low') : badge('OK')] }; }), { r: [1, 2] }) || empty('No products')}
  <h3 class="sec-h">Movements <small>sales take stock out automatically</small></h3><div class="toolbar"><select data-change="agentF"><option value="">All products</option>${opts(S.products.map(p => [p.id, p.name + ' ' + p.pack]), UI.f)}</select><select data-change="statF"><option value="">All types</option>${opts([...MOVES, 'Sale issue'], UI.st)}</select></div><div id="list">${VIEWS.stock.list()}</div>`;
VIEWS.stock.list = () => {
  const soon = ymd(new Date(Date.now() + 60 * 864e5)), list = S.moves.filter(m => (!UI.f || m.product_id === UI.f) && (!UI.st || m.mtype === UI.st)).slice(0, 300);
  return rtable(['Date', 'Product', 'Type', 'Batch', 'In', 'Out', 'Expiry', 'Notes'], list.map(m => ({ act: m.mtype === 'Sale issue' ? '' : 'moveForm', id: m.id, cells: [fmtDate(m.date), esc(prodName(m.product_id)), esc(m.mtype), esc(m.batch), m.qty_in ? nq.format(m.qty_in) : '', m.qty_out ? nq.format(m.qty_out) : '', m.expiry ? `<span class="${m.expiry <= soon ? 'neg' : ''}">${fmtDate(m.expiry)}</span>` : '', esc(m.notes)] })), { r: [4, 5] }) || empty('No movements yet', 'Record production or purchases with "Stock in / out".');
};
ACT.moveForm = d => {
  const m = d.id ? byId(S.moves, d.id) : null;
  openModal(m ? 'Stock movement' : 'Stock in / out', `<div class="stack"><div class="grid2">${field('Date', `<input id="m-date" type="date" value="${m?.date || today()}">`)}${field('Product', `<select id="m-prod">${opts(S.products.map(p => [p.id, `${p.name} ${p.pack}`]), m?.product_id)}</select>`)}
    ${field('Type', `<select id="m-type">${opts(MOVES, m?.mtype || 'Production receipt')}</select>`)}${field('Quantity <small>(Adjustment: use − to remove)</small>', `<input id="m-qty" type="number" step="any" value="${m ? (m.mtype === 'Damage' ? m.qty_out : m.qty_in - m.qty_out) : ''}">`)}
    ${field('Batch no.', `<input id="m-batch" value="${esc(m?.batch || '')}">`)}${field('Expiry date', `<input id="m-exp" type="date" value="${m?.expiry || ''}">`)}${can('costs', 'r') ? field('Unit cost', `<input id="m-cost" type="number" min="0" step="any" value="${m?.unit_cost || ''}">`) : ''}${field('Storage location', `<input id="m-loc" value="${esc(m?.location || '')}">`)}</div>${field('Notes', `<input id="m-notes" value="${esc(m?.notes || '')}">`)}</div>`,
    `${m ? `<button class="btn btn-danger grow" data-act="delMove" data-id="${m.id}">Delete</button>` : ''}<button class="btn" data-close>Cancel</button><button class="btn btn-primary" data-act="saveMove" data-id="${m?.id || ''}">Save</button>`);
};
ACT.saveMove = async d => {
  const t = val('m-type'), q = num(val('m-qty')); if (!q) return toast('Enter the quantity');
  const inn = t === 'Damage' ? 0 : Math.max(q, 0), out = t === 'Damage' ? Math.abs(q) : (t === 'Adjustment' && q < 0 ? Math.abs(q) : 0);
  if (t !== 'Adjustment' && q < 0) return toast('Quantity must be positive');
  const row = { date: val('m-date'), product_id: val('m-prod'), mtype: t, qty_in: inn, qty_out: out, batch: val('m-batch'), expiry: val('m-exp') || null, location: val('m-loc'), notes: val('m-notes'), ...($('#m-cost') ? { unit_cost: num(val('m-cost')) } : {}) };
  try { if (d.id) await Cloud.patch('stock_moves', 'id=eq.' + d.id, row); else await Cloud.insert('stock_moves', row); closeModal(); await reload(); toast('Saved'); } catch (e) { showErr(e); }
};
ACT.delMove = async d => { if (!confirm('Delete this movement?')) return; try { await Cloud.del('stock_moves', 'id=eq.' + d.id); closeModal(); await reload(); } catch (e) { showErr(e); } };

/* ================= EXPENSES ================= */
const expCats = () => S.settings.expenseCats.split(',').map(x => x.trim()).filter(Boolean);
VIEWS.expenses = () => `${pageHead('Expenses', can('expenses', 'w') ? `<button class="btn btn-primary" data-act="expForm">${ic('plus', 16)} Add expense</button>` : '')}
  <div class="toolbar">${monthPicker()}<select data-change="agentF"><option value="">All categories</option>${opts(expCats(), UI.f)}</select><input type="search" id="q" placeholder="Search" value="${esc(UI.q)}" data-change="search"><button class="btn btn-sm" data-act="exportExp">${ic('download', 14)} CSV</button></div><div id="list">${VIEWS.expenses.list()}</div>`;
const expList = () => { const [a, b] = monthRange(UI.month), q = UI.q.toLowerCase(); return S.expenses.filter(e => inRange(e.date, a, b) && (!UI.f || e.category === UI.f) && (!q || (e.description + e.paid_to + e.no).toLowerCase().includes(q))); };
VIEWS.expenses.list = () => { const l = expList(); return rtable(['Date', 'No.', 'Category', 'Description', 'Area', 'Paid to', 'Amount'], l.map(e => ({ act: 'expForm', id: e.id, cells: [fmtDate(e.date), esc(e.no), esc(e.category), esc(e.description), e.area_id ? esc(areaName(e.area_id)) : '—', esc(e.paid_to), money(e.amount)] })), { r: [6], foot: ['', '', '', '', '', 'Total', money(r2(l.reduce((a, e) => a + num(e.amount), 0)))] }) || empty('No expenses this month'); };
ACT.exportExp = () => download(`expenses-${UI.month.slice(0, 7)}.csv`, csv([['Date', 'No', 'Category', 'Description', 'Area', 'Paid to', 'Amount', 'Method', 'Reference'], ...expList().map(e => [e.date, e.no, e.category, e.description, e.area_id ? areaName(e.area_id) : '', e.paid_to, num(e.amount), e.method, e.reference])]), 'text/csv');
ACT.expForm = d => {
  const e = d.id ? byId(S.expenses, d.id) : {};
  openModal(e.id ? 'Expense ' + e.no : 'New expense', `<div class="stack"><div class="grid2">${field('Date', `<input id="e-date" type="date" value="${e.date || today()}">`)}${field('Category', `<select id="e-cat">${opts(expCats(), e.category)}</select>`)}${field('Amount', `<input id="e-amt" type="number" min="0" step="any" value="${e.amount || ''}">`)}${field('Payment method', `<select id="e-method">${opts(PAY_METHODS, e.method)}</select>`)}
    ${field('Area / department', `<select id="e-area"><option value="">Head office</option>${opts(S.areas.map(a => [a.id, a.name]), e.area_id)}</select>`)}${field('Paid to', `<input id="e-to" value="${esc(e.paid_to || '')}">`)}</div>${field('Description', `<input id="e-desc" value="${esc(e.description || '')}">`)}${field('Receipt / reference', `<input id="e-ref" value="${esc(e.reference || '')}">`)}</div>`,
    `${e.id && can('expenses', 'd') ? `<button class="btn btn-danger grow" data-act="delExp" data-id="${e.id}">Delete</button>` : ''}<button class="btn" data-close>Cancel</button>${can('expenses', 'w') ? `<button class="btn btn-primary" data-act="saveExp" data-id="${e.id || ''}">Save</button>` : ''}`);
};
ACT.saveExp = async d => {
  const a = num(val('e-amt')); if (a <= 0) return toast('Enter the amount');
  const row = { date: val('e-date'), category: val('e-cat'), amount: a, method: val('e-method'), area_id: val('e-area') || null, paid_to: val('e-to'), description: val('e-desc'), reference: val('e-ref') };
  try { if (d.id) await Cloud.patch('expenses', 'id=eq.' + d.id, row); else await Cloud.insert('expenses', row); closeModal(); await reload(); toast('Expense saved'); } catch (e) { showErr(e); }
};
ACT.delExp = async d => { if (!confirm('Delete this expense?')) return; try { await Cloud.del('expenses', 'id=eq.' + d.id); closeModal(); await reload(); } catch (e) { showErr(e); } };

'use strict';
// 门店预算与盈利预测。实际数来自 finance_overhead_breakdown()（门店开销按小类）和 renovation_finance_overview()（收款、成本、已签未收）。
(() => {
 const sb = window.supabase.createClient('https://csabbxiijzghooppayae.supabase.co', 'sb_publishable__9KY2RRSxb1excfVxBTH_Q_5HtFWxmH');
 const $ = id => document.getElementById(id);
 const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
 const fm = v => (Number(v) || 0).toLocaleString('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
 const r2 = n => Math.round(n * 100) / 100;
 const ITEMS = [['rent', '房租'], ['utility', '水电网络'], ['salary', '员工工资'], ['statutory', '社保（EPF / SOCSO / EIS）'], ['ads', '广告推广'], ['other', '其他日常开销']];
 let stores = [], overhead = [], ov = { months: [], projects: [], orders: [] }, budget = {};
 const say = (t, err) => { $('msg').textContent = t || ''; $('msg').className = 'msg' + (err ? ' err' : ''); };
 const thisMonth = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kuala_Lumpur' }).slice(0, 7);
 const shift = (m, n) => { const [y, mo] = m.split('-').map(Number), d = new Date(Date.UTC(y, mo - 1 + n, 1)); return d.toISOString().slice(0, 7); };
 const S = () => $('store').value, M = () => $('month').value, C = () => $('cur').value;

 // ---------- 预算 vs 实际 ----------
 function actualOf(store, month, cur) {
  const a = {}; ITEMS.forEach(([k]) => { a[k] = 0; });
  overhead.filter(r => r.store_id === store && r.month === month && r.currency === cur).forEach(r => { const k = a[r.type] !== undefined ? r.type : 'other'; a[k] += Number(r.amount) || 0; });
  return a;
 }
 async function loadBudget() {
  const { data, error } = await sb.from('store_budgets').select('item,amount,currency').eq('store_id', S()).eq('month', M());
  if (error) throw new Error(/store_budgets|schema cache|relation/i.test(error.message) ? '预算功能还没开通：需要先在数据库运行 store_budget_migration.sql' : error.message);
  budget = {}; (data || []).forEach(r => { budget[r.item] = Number(r.amount); if (r.currency) $('cur').value = r.currency; });
 }
 function drawBudget() {
  const act = actualOf(S(), M(), C()); let tb = 0, ta = 0;
  const rows = ITEMS.map(([k, n]) => { const b = budget[k], a = act[k]; tb += b || 0; ta += a; const diff = (b || 0) - a, over = b !== undefined && a > b;
   return `<tr data-item="${k}"><td>${n}</td><td><input type="number" min="0" step="0.01" data-b="${k}" value="${b ?? ''}" placeholder="未定"></td><td>${fm(a)}</td><td class="${over ? 'over' : b !== undefined ? 'under' : ''}">${b === undefined ? '—' : (over ? '超 ' : '剩 ') + fm(Math.abs(diff))}</td><td>${b ? Math.round(a / b * 100) + '%' : '—'}</td></tr>`; }).join('');
  $('budget').innerHTML = `<thead><tr><th>项目</th><th>预算 ${C()}</th><th>实际</th><th>差额</th><th>用了</th></tr></thead><tbody>${rows}</tbody><tfoot>${footRow(tb, ta)}</tfoot>`;
 }
 function footRow(tb, ta) {
  const overAll = tb > 0 && ta > tb;
  return `<tr><td>合计</td><td>${fm(tb)}</td><td>${fm(ta)}</td><td class="${overAll ? 'over' : tb ? 'under' : ''}">${tb ? (overAll ? '超 ' : '剩 ') + fm(Math.abs(tb - ta)) : '—'}</td><td>${tb ? Math.round(ta / tb * 100) + '%' : '—'}</td></tr>`;
 }
 // 改预算时只更新这一行的差额和合计，不重画表格（不然正在填的格子会丢）
 function setB(k, v) {
  const inp = document.querySelector(`[data-b="${k}"]`); if (!inp) return;
  if (v !== undefined) inp.value = v;
  const raw = inp.value.trim(); if (raw === '') delete budget[k]; else budget[k] = Number(raw);
  const act = actualOf(S(), M(), C()), b = budget[k], a = act[k], over = b !== undefined && a > b, tds = inp.closest('tr').children;
  tds[3].className = over ? 'over' : b !== undefined ? 'under' : ''; tds[3].textContent = b === undefined ? '—' : (over ? '超 ' : '剩 ') + fm(Math.abs((b || 0) - a));
  tds[4].textContent = b ? Math.round(a / b * 100) + '%' : '—';
  const tb = ITEMS.reduce((s, [x]) => s + (budget[x] || 0), 0), ta = ITEMS.reduce((s, [x]) => s + act[x], 0);
  $('budget').querySelector('tfoot').innerHTML = footRow(tb, ta);
 }
 async function saveBudget() {
  const rows = [], del = [];
  document.querySelectorAll('[data-b]').forEach(i => { const v = i.value.trim(); if (v === '') del.push(i.dataset.b); else rows.push({ store_id: S(), month: M(), item: i.dataset.b, amount: Number(v), currency: C() }); });
  if (rows.some(r => !(r.amount >= 0))) return say('预算不能是负数', true);
  if (rows.length) { const { error } = await sb.from('store_budgets').upsert(rows, { onConflict: 'store_id,month,item' }); if (error) return say('保存失败：' + error.message, true); }
  if (del.length) { const { error } = await sb.from('store_budgets').delete().eq('store_id', S()).eq('month', M()).in('item', del); if (error) return say('保存失败：' + error.message, true); }
  await loadBudget(); drawBudget(); drawForecast(true); say('预算已保存');
 }
 async function copyLast() {
  const { data, error } = await sb.from('store_budgets').select('item,amount,currency').eq('store_id', S()).eq('month', shift(M(), -1));
  if (error) return say(error.message, true);
  if (!data?.length) return say('上个月没有预算可以复制', true);
  data.forEach(r => setB(r.item, r.amount));
  say('已填上上个月的预算，确认后点「保存预算」');
 }
 // 工资表：这家门店最近一个月的应发合计 → 员工工资；公司付的 EPF / SOCSO / EIS → 社保
 async function fromPayroll() {
  const { data: runs, error } = await sb.from('payroll_runs').select('id,month').lte('month', M()).order('month', { ascending: false }).limit(1);
  if (error) return say(/payroll_runs|schema cache|relation/i.test(error.message) ? '工资功能还没开通' : error.message, true);
  if (!runs?.length) return say('还没有工资表，请先在「工资」里生成', true);
  const { data: ls, error: e2 } = await sb.from('payroll_lines').select('gross,epf_er,socso_er,eis_er,store_id').eq('run_id', runs[0].id).eq('store_id', S());
  if (e2) return say(e2.message, true);
  if (!ls?.length) return say(`${runs[0].month} 工资表里没有这家门店的人`, true);
  const g = ls.reduce((s, l) => s + Number(l.gross), 0), st = ls.reduce((s, l) => s + Number(l.epf_er) + Number(l.socso_er) + Number(l.eis_er), 0);
  setB('salary', r2(g)); setB('statutory', r2(st));
  say(`已按 ${runs[0].month} 工资表带出（${ls.length} 人）：工资 ${fm(g)}，公司付社保 ${fm(st)}。确认后点「保存预算」`);
 }

 // ---------- 历史 ----------
 function monthRow(store, month, cur) {
  const r = { income: 0, cost: 0, overhead: 0 };
  ov.months.filter(m => m.store_id === store && m.month === month && m.currency === cur).forEach(m => { r.income += +m.income || 0; r.cost += (+m.project_cost || 0) + (+m.order_cost || 0); r.overhead += +m.overhead || 0; });
  r.profit = r.income - r.cost - r.overhead; return r;
 }
 function drawHistory() {
  const ms = [...Array(6)].map((_, i) => shift(M(), i - 5)), rows = ms.map(m => [m, monthRow(S(), m, C())]);
  const t = rows.reduce((a, [, r]) => ({ income: a.income + r.income, cost: a.cost + r.cost, overhead: a.overhead + r.overhead, profit: a.profit + r.profit }), { income: 0, cost: 0, overhead: 0, profit: 0 });
  $('history').innerHTML = `<thead><tr><th>月份</th><th>收款</th><th>项目 / 订单成本</th><th>门店开销</th><th>利润</th></tr></thead><tbody>${rows.map(([m, r]) => `<tr><td>${m}${m === thisMonth() ? '（本月，未完）' : ''}</td><td>${fm(r.income)}</td><td>${fm(r.cost)}</td><td>${fm(r.overhead)}</td><td class="${r.profit < 0 ? 'neg' : ''}">${fm(r.profit)}</td></tr>`).join('')}</tbody>
   <tfoot><tr><td>6 个月合计</td><td>${fm(t.income)}</td><td>${fm(t.cost)}</td><td>${fm(t.overhead)}</td><td class="${t.profit < 0 ? 'neg' : ''}">${fm(t.profit)}</td></tr></tfoot>`;
 }

 // ---------- 预测 ----------
 // 默认假设：收款 = 前 3 个完整月平均；成本率 = 前 6 个完整月 成本 ÷ 收款；开销 = 本月预算合计（没有就用前 3 个月实际开销平均）
 function defaults() {
  const done = shift(M() === thisMonth() ? M() : shift(M(), 1), -1), last = n => [...Array(n)].map((_, i) => monthRow(S(), shift(done, -i), C()));
  const l3 = last(3), l6 = last(6), inc6 = l6.reduce((s, r) => s + r.income, 0), cost6 = l6.reduce((s, r) => s + r.cost, 0);
  const bt = Object.values(budget).reduce((s, v) => s + (Number(v) || 0), 0);
  return { income: r2(l3.reduce((s, r) => s + r.income, 0) / 3), ratio: inc6 > 0 ? Math.min(100, r2(cost6 / inc6 * 100)) : 0, overhead: r2(bt || l3.reduce((s, r) => s + r.overhead, 0) / 3), budgeted: !!bt };
 }
 function backlog() {
  const owe = x => Math.max(0, (+x.contract || 0) - (+x.received || 0));
  const p = ov.projects.filter(x => x.store_id === S() && (x.currency || 'MYR') === C() && x.state !== 'draft').reduce((s, x) => s + owe(x), 0);
  const o = ov.orders.filter(x => x.store_id === S() && (x.currency || 'MYR') === C() && !['cancelled', 'draft'].includes(x.status)).reduce((s, x) => s + owe(x), 0);
  return { p, o, all: p + o };
 }
 function drawForecast(reset) {
  if (reset) { const d = defaults(); $('a-income').value = d.income; $('a-ratio').value = d.ratio; $('a-overhead').value = d.overhead; $('a-overhead').title = d.budgeted ? '按本月预算合计' : '没有预算，按前 3 个月实际开销平均'; }
  const inc = +$('a-income').value || 0, ratio = (+$('a-ratio').value || 0) / 100, oh = +$('a-overhead').value || 0, n = +$('a-months').value;
  const cost = r2(inc * ratio), profit = r2(inc - cost - oh), be = ratio < 1 ? r2(oh / (1 - ratio)) : null, bk = backlog();
  $('kpi').innerHTML = `<div><small>每月预计利润</small><b class="${profit < 0 ? 'neg' : ''}">${C()} ${fm(profit)}</b></div>
   <div><small>保本收款（每月至少要收）</small><b>${be === null ? '成本率 ≥ 100%，收多少都亏' : C() + ' ' + fm(be)}</b></div>
   <div><small>已签还没收的钱</small><b>${C()} ${fm(bk.all)}</b><small>整装 ${fm(bk.p)} · 订单 ${fm(bk.o)}${inc > 0 ? ` · 约 ${(bk.all / inc).toFixed(1)} 个月收款` : ''}</small></div>`;
  let run = 0;
  const rows = [...Array(n)].map((_, i) => { run += profit; return `<tr><td>${shift(thisMonth(), i + 1)}</td><td>${fm(inc)}</td><td>${fm(cost)}</td><td>${fm(oh)}</td><td class="${profit < 0 ? 'neg' : ''}">${fm(profit)}</td><td class="${run < 0 ? 'neg' : ''}">${fm(run)}</td></tr>`; }).join('');
  $('forecast').innerHTML = `<thead><tr><th>月份</th><th>预计收款</th><th>预计成本</th><th>门店开销</th><th>利润</th><th>累计利润</th></tr></thead><tbody>${rows}</tbody>`;
 }

 async function refresh(resetForecast = true) {
  if (!S()) return;
  await loadBudget(); drawBudget(); drawHistory(); drawForecast(resetForecast);
 }
 async function start() {
  const { data: { session } } = await sb.auth.getSession();
  if (!session) { location.replace('login.html?next=' + encodeURIComponent('/portal/budget.html')); return; }
  $('month').value = thisMonth();
  const from = shift(thisMonth(), -12) + '-01';
  const [st, oh, o] = await Promise.all([sb.from('stores').select('id,name').order('name'), sb.rpc('finance_overhead_breakdown'), sb.rpc('renovation_finance_overview', { p_from: from, p_to: null })]);
  for (const r of [st, oh, o]) if (r.error) throw r.error;
  stores = st.data || []; overhead = oh.data || []; ov = { months: [], projects: [], orders: [], ...(o.data || {}) };
  if (!stores.length) throw new Error('没有可以看的门店');
  $('store').innerHTML = stores.map(s => `<option value="${esc(s.id)}">${esc(s.name)}</option>`).join('');
  pickCurrency(); await refresh();
 }
 // 门店默认币种：这家门店流水里最多的币种
 function pickCurrency() {
  const c = {}; ov.months.filter(m => m.store_id === S()).forEach(m => { c[m.currency] = (c[m.currency] || 0) + 1; });
  const best = Object.entries(c).sort((a, b) => b[1] - a[1])[0]?.[0] || 'MYR';
  if (![...$('cur').options].some(o => o.value === best)) $('cur').append(new Option(best, best));
  $('cur').value = best;
 }

 $('store').onchange = () => { pickCurrency(); refresh().catch(e => say(e.message, true)); };
 $('month').onchange = () => refresh().catch(e => say(e.message, true));
 $('cur').onchange = () => { drawBudget(); drawHistory(); drawForecast(true); };
 $('budget').addEventListener('input', e => { if (e.target.dataset.b) setB(e.target.dataset.b); });
 ['a-income', 'a-ratio', 'a-overhead', 'a-months'].forEach(id => $(id).addEventListener('input', () => drawForecast(false)));
 $('a-months').addEventListener('change', () => drawForecast(false));
 $('save').onclick = () => saveBudget().catch(e => say(e.message, true));
 $('copy').onclick = () => copyLast().catch(e => say(e.message, true));
 $('from-pay').onclick = () => fromPayroll().catch(e => say(e.message, true));
 start().catch(e => say(/42501|权限/.test(e.message) ? '只有财务和管理层能看' : e.message, true));
})();

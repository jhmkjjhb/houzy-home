'use strict';
// 工资：员工工资资料 + 每月工资表（财务 / 管理层）。法定扣款用 payroll-calc.js 算默认值，可手改。
(() => {
 const sb = window.supabase.createClient('https://csabbxiijzghooppayae.supabase.co', 'sb_publishable__9KY2RRSxb1excfVxBTH_Q_5HtFWxmH');
 const $ = id => document.getElementById(id), P = window.PayrollCalc;
 const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
 const rm = v => (Number(v) || 0).toLocaleString('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
 const CAT = { local: '本地', local60: '本地60岁以上', foreign: '外籍' };
 const ROLE = { staff: '店员', store_manager: '店长', regional_manager: '区域经理', general_manager: '总经理', admin: '管理员', superadmin: '管理员', supervisor: '监理', finance: '财务', warehouse: '仓库' };
 const EARN = ['base', 'allowance', 'commission', 'ot', 'bonus', 'other_add'], STAT = ['epf_ee', 'socso_ee', 'eis_ee', 'epf_er', 'socso_er', 'eis_er'];
 const EDIT = [...EARN, ...STAT, 'pcb', 'deduction', 'deduction_note', 'category', 'note'];
 let staff = [], run = null, lines = [], sales = {}, dirty = false, flow = null, sigs = {}; // flow：数据库没开通批准签收时是 null，只能做表，不能提交和付款
 const STATE = { draft: ['草稿', 'draft'], review: ['等批准', 'draft'], sign: ['等员工签收', 'draft'], disputed: ['员工说不对', 'bad'], signed: ['已签，可付款', ''], paid: ['已付', ''] };
 const stateOf = l => locked() || l.paid_on ? 'paid' : l.signed_at ? 'signed' : l.disputed_at ? 'disputed' : l.approved_at ? 'sign' : l.submitted_at ? 'review' : 'draft';
 const inState = k => lines.filter(l => stateOf(l) === k), names = ls => ls.map(l => l.staff_name).join('、');
 const when = t => t ? new Date(t).toLocaleString('zh-CN', { timeZone: 'Asia/Kuala_Lumpur', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }) : '';
 const say = (t, err) => { $('msg').textContent = t || ''; $('msg').className = 'msg' + (err ? ' err' : ''); };
 const thisMonth = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kuala_Lumpur' }).slice(0, 7);
 const locked = () => run?.status === 'paid';
 const over = pid => { const p = staff.find(s => s.profile_id === pid)?.pay || {}; return { ee: p.epf_ee_rate ?? undefined, er: p.epf_er_rate ?? undefined }; };

 // ---------- 员工工资资料 ----------
 const SF = [['base_salary', '底薪', 'n'], ['allowance', '固定津贴', 'n'], ['epf_ee_rate', 'EPF员工%', 'n'], ['epf_er_rate', 'EPF雇主%', 'n'], ['ic_no', '身份证/护照', 't'], ['epf_no', 'EPF号', 't'], ['socso_no', 'SOCSO号', 't'], ['tax_no', '税号', 't'], ['bank_name', '银行', 't'], ['bank_account', '户口号', 't'], ['note', '备注', 't']];
 // 有没有公积金：不扣 = EPF 员工、雇主两个比例都是 0；有 = 留空按规则（或填特别约定的比例）
 const noEpf = p => p.epf_ee_rate != null && p.epf_er_rate != null && Number(p.epf_ee_rate) === 0 && Number(p.epf_er_rate) === 0;
 function drawStaff() {
  $('staff-table').innerHTML = `<thead><tr><th>员工</th><th>发工资</th><th>类别</th><th>公积金</th>${SF.map(f => `<th>${f[1]}</th>`).join('')}</tr></thead><tbody>${staff.map(s => { const p = s.pay || {}; return `<tr data-pid="${esc(s.profile_id)}"><td>${esc(s.name)}<small class="ref">${esc(ROLE[s.role] || s.role)}${s.store_name ? ' · ' + esc(s.store_name) : ''}</small></td>
   <td style="text-align:center"><input type="checkbox" data-s="on_payroll" ${p.on_payroll === false ? '' : 'checked'} style="width:auto"></td>
   <td><select data-s="category">${Object.entries(CAT).map(([k, v]) => `<option value="${k}" ${(p.category || 'local') === k ? 'selected' : ''}>${v}</option>`).join('')}</select></td>
   <td><select data-epf style="width:auto"><option value="1">有</option><option value="0" ${noEpf(p) ? 'selected' : ''}>没有</option></select></td>
   ${SF.map(([k, , t]) => `<td><input ${t === 'n' ? 'type="number" min="0" step="0.01"' : 'type="text"'} data-s="${k}" value="${esc(p[k] ?? '')}" ${k.startsWith('epf_') ? 'placeholder="按规则" style="width:70px"' : ''}></td>`).join('')}</tr>`; }).join('')}</tbody>`;
 }
 async function saveStaff() {
  const rows = [...document.querySelectorAll('#staff-table tr[data-dirty]')].map(tr => {
   const g = k => tr.querySelector(`[data-s="${k}"]`), num = k => g(k).value === '' ? null : Number(g(k).value);
   const r = { profile_id: tr.dataset.pid, on_payroll: g('on_payroll').checked, category: g('category').value };
   SF.forEach(([k, , t]) => { r[k] = t === 'n' ? num(k) : g(k).value.trim(); });
   r.base_salary = r.base_salary ?? 0; r.allowance = r.allowance ?? 0; return r;
  });
  if (!rows.length) return say('没有改动');
  if (rows.some(r => r.base_salary < 0 || r.allowance < 0)) return say('底薪、津贴不能是负数', true);
  const { error } = await sb.from('payroll_staff').upsert(rows, { onConflict: 'profile_id' });
  if (error) return say('保存失败：' + error.message, true);
  await loadStaff(); say(`已保存 ${rows.length} 人的工资资料${run && !locked() ? '。这个月的工资表已经做好了，要按新资料算，请到「每月工资表」点「按规则重算」再保存' : ''}`);
 }
 async function loadStaff() {
  const { data, error } = await sb.rpc('payroll_staff_list');
  if (error) throw new Error(/payroll_staff_list|schema cache|Could not find/i.test(error.message) ? '工资功能还没开通：需要先在数据库运行 payroll_migration.sql' : error.message);
  staff = data || []; drawStaff();
 }

 // ---------- 每月工资表 ----------
 function fillStat(l) { Object.assign(l, P.compute(l, over(l.profile_id))); }
 function drawRun() {
  const m = $('month').value;
  $('run-status').innerHTML = run ? (locked() ? `<span class="tag">已发 ${esc(run.paid_on || '')}</span>` : '<span class="tag draft">进行中</span>') : '<span class="hint">这个月还没有工资表</span>';
  $('gen').hidden = locked(); $('gen').textContent = run ? '补上还没在表里的员工' : `生成 ${m} 工资表`;
  ['save', 'recalc'].forEach(k => { $(k).hidden = !run || locked(); });
  const todo = inState('draft'); $('submit-run').hidden = !run || locked() || !flow || !todo.length; $('submit-run').textContent = `提交批准（${todo.length} 人）`;
  drawFlow();
  $('export').hidden = !run || !lines.length; $('reopen').hidden = !locked();
  if (!run) { $('run-table').innerHTML = ''; return; }
  const inp = (l, k, w) => `<input type="${k === 'deduction_note' || k === 'note' ? 'text' : 'number'}" ${k === 'deduction_note' || k === 'note' ? '' : 'min="0" step="0.01"'} data-l="${k}" value="${esc(l[k] ?? '')}" ${stateOf(l) === 'paid' ? 'disabled' : ''} ${STAT.includes(k) ? 'class="auto"' : ''} ${w ? `style="width:${w}px"` : ''}>`;
  $('run-table').innerHTML = `<thead><tr><th>员工</th><th style="text-align:left">进度</th><th>类别</th><th>底薪</th><th>津贴</th><th>提成</th><th>加班</th><th>奖金</th><th>其他加项</th><th>应发</th><th>EPF员工</th><th>SOCSO员工</th><th>EIS员工</th><th>PCB扣税</th><th>其他扣款</th><th>扣款说明</th><th>实发</th><th>EPF雇主</th><th>SOCSO雇主</th><th>EIS雇主</th><th>公司总成本</th><th></th></tr></thead>
  <tbody>${lines.map((l, i) => { const t = P.totals(l), ref = sales[l.profile_id]; return `<tr data-i="${i}"><td>${esc(l.staff_name)}<small class="ref">${esc(l.store_name || '')}${ref ? ' · 本月签单 ' + esc(ref) : ''}</small></td>
   <td class="st">${stateCell(l)}</td>
   <td><select data-l="category" ${stateOf(l) === 'paid' ? 'disabled' : ''}>${Object.entries(CAT).map(([k, v]) => `<option value="${k}" ${l.category === k ? 'selected' : ''}>${v}</option>`).join('')}</select></td>
   ${EARN.map(k => `<td>${inp(l, k)}</td>`).join('')}<td data-out="gross">${rm(t.gross)}</td>
   ${['epf_ee', 'socso_ee', 'eis_ee', 'pcb', 'deduction'].map(k => `<td>${inp(l, k, 74)}</td>`).join('')}<td>${inp(l, 'deduction_note')}</td>
   <td data-out="net" class="net ${t.net < 0 ? 'neg' : ''}">${rm(t.net)}</td>${['epf_er', 'socso_er', 'eis_er'].map(k => `<td>${inp(l, k, 74)}</td>`).join('')}<td data-out="cost">${rm(t.cost)}</td>
   <td><button type="button" class="btn sec" data-slip="${i}" style="padding:4px 8px;font-size:12px">工资单</button>${rowActs(l, i)}</td></tr>`; }).join('')}</tbody>
  <tfoot>${footRow()}</tfoot>`;
 }
 // 每个人走到哪一步、在等谁
 function stateCell(l) {
  if (!flow) return locked() ? '<span class="tag">已付</span>' : '<span class="tag draft">草稿</span>';
  const s = stateOf(l), f = flow[l.id] || {}, [t, c] = STATE[s], sm = (x, bad) => x ? `<small class="${bad ? 'bad' : ''}">${x}</small>` : '';
  const ask = (f.approvers || []).length ? '可以批的人：' + esc(f.approvers.slice(0, 3).join('、')) + (f.approvers.length > 3 ? ' 等' : '') : '没有人能批，需要另一位总经理或管理员';
  return `<span class="tag ${c}">${t}</span>` + (s === 'draft' ? sm(l.return_note && '被退回：' + esc(l.return_note), true) : s === 'review' ? sm(ask, !(f.approvers || []).length)
   : s === 'sign' ? sm(`${esc(f.approved_name)} 批准 ${when(l.approved_at)}`) + sm(l.dispute_reply && '已回复：' + esc(l.dispute_reply)) : s === 'disputed' ? sm('「' + esc(l.dispute_note) + '」', true)
   : s === 'signed' ? sm(`${when(l.signed_at)} 签`) : sm(`${esc(l.paid_on || run.paid_on || '')}${f.paid_name ? ' · ' + esc(f.paid_name) : ''}`));
 }
 function rowActs(l, i) {
  const s = stateOf(l), b = (k, t, c = 'sec') => ` <button type="button" class="btn ${c}" data-${k}="${i}" style="padding:4px 8px;font-size:12px">${t}</button>`;
  return (flow ? b('log', '记录') : '') + (flow && s === 'disputed' ? b('reply', '数字没错，回复他') : '') + (flow && s === 'signed' ? b('pay1', '标记已付', '') : '') + (flow && s === 'paid' ? b('fix', '改错重发') : '')
   + (s === 'paid' ? '' : ` <button type="button" class="btn sec" data-del="${i}" style="padding:4px 8px;font-size:12px" aria-label="移出">×</button>`);
 }
 // 上面一排：四步各有几个人；没签的点名；签好的先付
 function drawFlow() {
  const box = $('flow'); box.hidden = !run || !lines.length; if (box.hidden) return;
  if (!flow) { box.innerHTML = locked() ? '' : '<p class="warn">批准、签收和付款还没开通：需要先在数据库运行 payslip_sign_migration.sql。现在可以先做表、保存。</p>'; return; }
  const n = k => inState(k).length, cell = (v, t, hot) => `<div class="${v && hot ? 'hot' : ''}"><b>${v}</b><span>${t}</span></div>`, sg = inState('signed'), no = inState('sign'), dp = inState('disputed'), sum = ls => rm(ls.reduce((s, l) => s + P.totals(l).net, 0));
  const max = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kuala_Lumpur' });
  box.innerHTML = (locked() ? '' : `<div class="steps">${cell(n('draft'), '草稿，还没提交', 1)}${cell(n('review'), '等店长或以上批准', 1)}${cell(no.length + dp.length, '等员工签收', 1)}${cell(sg.length, `已签，等付款${n('paid') ? ` · 已付 ${n('paid')} 人` : ''}`)}</div>`)
   + (dp.length ? `<p class="who" style="color:var(--red)"><b>说数字不对：</b>${esc(names(dp))}</p>` : '')
   + (no.length ? `<div class="paybar"><p class="who" style="margin:0"><b>还没签：</b>${esc(names(no))}</p><button type="button" class="btn sec" id="remind" style="padding:5px 10px;font-size:13px">提醒他们签</button></div>` : '')
   + (sg.length ? `<div class="paybar"><label>付款日期 <input type="date" id="pay-on" value="${max}" max="${max}"></label><button type="button" class="btn" id="pay">已签的 ${sg.length} 人标记已付（RM ${sum(sg)}）</button><span class="hint" style="margin:0">先在银行转好再点。没签的人不受影响，签了再付。</span></div>` : '')
   + (!locked() && n('paid') === lines.length ? '<div class="paybar"><button type="button" class="btn" id="close-run">全部付完，锁上这个月</button></div>' : '');
 }
 function footRow() {
  const sum = k => lines.reduce((s, l) => s + (Number(l[k]) || 0), 0), tsum = k => lines.reduce((s, l) => s + P.totals(l)[k], 0);
  return `<tr><td>合计 ${lines.length} 人</td><td></td><td></td>${EARN.map(k => `<td>${rm(sum(k))}</td>`).join('')}<td>${rm(tsum('gross'))}</td>${['epf_ee', 'socso_ee', 'eis_ee', 'pcb', 'deduction'].map(k => `<td>${rm(sum(k))}</td>`).join('')}<td></td><td>${rm(tsum('net'))}</td>${['epf_er', 'socso_er', 'eis_er'].map(k => `<td>${rm(sum(k))}</td>`).join('')}<td>${rm(tsum('cost'))}</td><td></td></tr>`;
 }
 async function loadRun() {
  const m = $('month').value; dirty = false; lines = []; sales = {}; flow = null; sigs = {};
  const { data, error } = await sb.from('payroll_runs').select('*').eq('month', m).maybeSingle();
  if (error) throw error; run = data;
  if (run) {
   const { data: ls, error: e2 } = await sb.from('payroll_lines').select('*').eq('run_id', run.id).order('staff_name');
   if (e2) throw e2; lines = (ls || []).map(l => ({ ...l, store_name: staff.find(s => s.profile_id === l.profile_id)?.store_name || '' }));
   { const { data: f, error: e3 } = await sb.rpc('payroll_flow', { p_run: run.id }); if (e3 && !/payroll_flow|schema cache|Could not find/i.test(e3.message)) throw e3; flow = e3 ? null : f || {}; }
   const { data: ref } = await sb.rpc('payroll_sales_reference', { p_month: m });
   (ref || []).forEach(r => { sales[r.profile_id] = (sales[r.profile_id] ? sales[r.profile_id] + '，' : '') + `${r.orders} 单 ${r.currency} ${rm(r.amount)}`; });
  }
  drawRun();
 }
 function newLine(s) {
  const p = s.pay || {};
  const l = { profile_id: s.profile_id, staff_name: s.name || '', store_id: s.store_id, store_name: s.store_name, category: p.category || 'local', base: Number(p.base_salary) || 0, allowance: Number(p.allowance) || 0, commission: 0, ot: 0, bonus: 0, other_add: 0, deduction: 0, deduction_note: '', pcb: 0, note: '' };
  fillStat(l); return l;
 }
 async function generate() {
  const m = $('month').value; if (!m) return say('请先选月份', true);
  const pick = staff.filter(s => s.pay && s.pay.on_payroll !== false && !lines.some(l => l.profile_id === s.profile_id));
  if (!pick.length) return say(run ? '在职要发工资的员工都已经在表里了' : '还没有人填工资资料：请先到「员工工资资料」填底薪', true);
  if (!run) { const { data, error } = await sb.from('payroll_runs').insert({ month: m }).select().single(); if (error) return say('生成失败：' + error.message, true); run = data; }
  const rows = pick.map(s => { const l = newLine(s); delete l.store_name; return { ...l, run_id: run.id }; });
  const { error } = await sb.from('payroll_lines').insert(rows); if (error) return say('生成失败：' + error.message, true);
  await loadRun(); say(`已加入 ${rows.length} 人。提成、加班、奖金、PCB 请逐个填，填完点「保存」。`);
 }
 async function saveRun() {
  if (!run || locked()) return true;
  const ch = lines.filter(l => l.changed && stateOf(l) !== 'paid'); if (!ch.length) { dirty = false; say('没有改动'); return true; }
  const redo = ch.filter(l => l.approved_at); // 批准过、签过的，改了要重新走
  if (redo.length && !confirm(`${names(redo)} 的工资条已经批准${redo.some(l => l.signed_at) ? '或签收' : ''}。\n保存改动后，批准和签名都作废，要重新提交、重新批、重新签。确定保存？`)) return false;
  for (const l of ch) for (const k of EDIT) if (!['deduction_note', 'category', 'note'].includes(k) && (Number(l[k]) < 0 || Number.isNaN(Number(l[k])))) { say(`${l.staff_name}：${k} 不能是负数`, true); return false; }
  const rows = ch.map(l => Object.fromEntries([['id', l.id], ['run_id', run.id], ['profile_id', l.profile_id], ['staff_name', l.staff_name], ['store_id', l.store_id], ...EDIT.map(k => [k, ['deduction_note', 'category', 'note'].includes(k) ? (l[k] || (k === 'category' ? 'local' : '')) : Number(l[k]) || 0])]));
  const { error } = await sb.from('payroll_lines').upsert(rows, { onConflict: 'id' }); if (error) { say('保存失败：' + error.message, true); return false; }
  ch.forEach(l => { delete l.changed; }); dirty = false; say('已保存'); return true;
 }
 async function slip(i) {
  const l = lines[i], p = staff.find(s => s.profile_id === l.profile_id)?.pay || {};
  const w = window.open('', '_blank'); if (!w) return say('浏览器拦住了新窗口，请允许弹出窗口', true);
  if (l.signature_id && !sigs[l.signature_id]) { const { data } = await sb.from('payroll_signatures').select('signature').eq('id', l.signature_id).maybeSingle(); sigs[l.signature_id] = data?.signature || ''; }
  w.document.write(P.slipHtml({ ...p, ...l, month: run.month, paid_on: l.paid_on || run.paid_on || '', approved_name: flow?.[l.id]?.approved_name, signature: sigs[l.signature_id] })); w.document.close();
 }
 // 一个人的每一步记录
 const ACT = { submitted: '提交批准', approved: '批准', returned: '退回', signed: '员工签收', disputed: '员工说不对', replied: '财务回复', changed: '改了数字', paid: '标记已付', reopened: '改错重发', removed: '移出工资表' };
 async function showLog(l) {
  const { data, error } = await sb.from('payroll_events').select('action,actor_name,note,net,created_at').eq('line_id', l.id).order('id'); if (error) return say(error.message, true);
  $('log-title').textContent = `${l.staff_name} · ${run.month} 工资条记录`;
  $('log-body').innerHTML = (data || []).map(x => `<p><b>${ACT[x.action] || esc(x.action)}</b> · ${esc(x.actor_name || '系统')} · RM ${rm(x.net)}<br><small>${when(x.created_at)}${x.note ? ' · ' + esc(x.note) : ''}</small></p>`).join('') || '<p>还没有记录。提交批准以后，每一步都会记在这里。</p>';
  $('log').showModal();
 }
 async function act(fn, args, done) { const { data, error } = await sb.rpc(fn, args); if (error) return say(error.message, true); await loadRun(); say(typeof done === 'function' ? done(data) : done); }
 async function pay(ls) {
  if (dirty) return say('还有改动没保存，请先保存再付款', true);
  const on = $('pay-on')?.value || null;
  if (!confirm(`确认已经在银行转好 ${ls.length} 人的工资，合计 RM ${rm(ls.reduce((s, l) => s + P.totals(l).net, 0))}？\n${names(ls)}\n\n系统只记录「已付」，不会转钱。标记后这几个人的数字锁住。`)) return;
  await act('payroll_pay', { p_lines: ls.map(l => l.id), p_paid_on: on }, n => `已标记 ${n} 人已付，他们会收到通知`);
 }
 function exportXlsx() {
  if (!window.XLSX) return say('Excel 组件没加载出来，请刷新', true);
  const head = ['员工', '门店', '进度', '类别', '底薪', '津贴', '提成', '加班', '奖金', '其他加项', '应发', 'EPF员工', 'SOCSO员工', 'EIS员工', 'PCB', '其他扣款', '扣款说明', '实发', 'EPF雇主', 'SOCSO雇主', 'EIS雇主', '公司总成本'];
  const body = lines.map(l => { const t = P.totals(l); return [l.staff_name, l.store_name, STATE[stateOf(l)][0], CAT[l.category], ...EARN.map(k => +l[k] || 0), t.gross, +l.epf_ee || 0, +l.socso_ee || 0, +l.eis_ee || 0, +l.pcb || 0, +l.deduction || 0, l.deduction_note || '', t.net, +l.epf_er || 0, +l.socso_er || 0, +l.eis_er || 0, t.cost]; });
  // 银行转账表只放签好还没付的人，免得没批没签的也转了；整月付完就列全部
  const bank = (locked() ? lines : inState('signed')).map(l => { const p = staff.find(s => s.profile_id === l.profile_id)?.pay || {}; return [l.staff_name, p.bank_name || '', p.bank_account || '', P.totals(l).net]; });
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([head, ...body]), '工资表');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['员工', '银行', '户口号', '实发 RM'], ...bank]), '银行转账');
  XLSX.writeFile(wb, `HOUZY-工资表-${run.month}.xlsx`);
 }

 // ---------- 事件 ----------
 document.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { document.querySelectorAll('[data-tab]').forEach(x => x.classList.toggle('on', x === b)); $('tab-run').hidden = b.dataset.tab !== 'run'; $('tab-staff').hidden = b.dataset.tab !== 'staff'; say(''); });
 $('staff-table').addEventListener('input', e => e.target.closest('tr')?.setAttribute('data-dirty', '1'));
 $('staff-table').addEventListener('change', e => { const tr = e.target.closest('tr'); tr?.setAttribute('data-dirty', '1'); const k = ['epf_ee_rate', 'epf_er_rate'].map(x => tr?.querySelector(`[data-s="${x}"]`));
  if (e.target.matches('[data-epf]')) k.forEach(i => { i.value = e.target.value === '0' ? '0' : ''; }); else if (k.includes(e.target)) tr.querySelector('[data-epf]').value = k.every(i => i.value !== '' && Number(i.value) === 0) ? '0' : '1'; });
 $('save-staff').onclick = () => saveStaff().catch(e => say(e.message, true));
 $('run-table').addEventListener('input', e => {
  const tr = e.target.closest('tr[data-i]'), k = e.target.dataset.l; if (!tr || !k) return;
  const l = lines[+tr.dataset.i]; l[k] = e.target.value; l.changed = dirty = true;
  if (EARN.includes(k) || k === 'category') { fillStat(l); STAT.forEach(s => { const f = tr.querySelector(`[data-l="${s}"]`); if (f) f.value = l[s]; }); }
  const t = P.totals(l); tr.querySelector('[data-out="gross"]').textContent = rm(t.gross); const n = tr.querySelector('[data-out="net"]'); n.textContent = rm(t.net); n.classList.toggle('neg', t.net < 0); tr.querySelector('[data-out="cost"]').textContent = rm(t.cost);
  const f = $('run-table').querySelector('tfoot'); if (f) f.innerHTML = footRow();
 });
 $('run-table').addEventListener('click', async e => {
  const s = e.target.closest('[data-slip]'); if (s) return slip(+s.dataset.slip);
  const a = e.target.closest('[data-log],[data-reply],[data-pay1],[data-fix]');
  if (a) { const q = a.dataset, l = lines[+(q.log ?? q.reply ?? q.pay1 ?? q.fix)];
   if (q.log) return showLog(l); if (q.pay1) return pay([l]); if (dirty) return say('还有改动没保存，请先保存', true);
   if (q.reply) { const t = (prompt(`${l.staff_name} 说：${l.dispute_note}\n\n如果数字要改，按「取消」直接在表里改。\n数字没错就写解释，他看了再签：`) || '').trim(); if (t) await act('payroll_dispute_reply', { p_line: l.id, p_note: t }, '已回复，等他签收'); return; }
   const t = (prompt(`${l.staff_name} 的工资已经付了。为什么要改？\n改好后要重新批准、重新签收、重新标记已付；其他人不受影响。`) || '').trim(); if (t) await act('payroll_reopen_line', { p_line: l.id, p_note: t }, `${l.staff_name} 可以改了。改完保存，再提交批准`); return; }
  const d = e.target.closest('[data-del]'); if (!d) return;
  const l = lines[+d.dataset.del]; if (!confirm(`把 ${l.staff_name} 移出这个月的工资表？${l.approved_at ? '\n他的批准和签名会作废。' : ''}`)) return;
  const { error } = await sb.from('payroll_lines').delete().eq('id', l.id); if (error) return say(error.message, true);
  lines.splice(+d.dataset.del, 1); drawRun(); say('已移出');
 });
 $('month').onchange = async () => { if (dirty && !confirm('这个月的改动还没保存，确定换月份？')) return; await loadRun().catch(e => say(e.message, true)); };
 $('gen').onclick = async () => { if (dirty && !(await saveRun())) return; await generate().catch(e => say(e.message, true)); };
 $('save').onclick = async () => { if (await saveRun()) await loadRun(); }; // 改过数字的话批准会取消，重新读一次状态
 $('recalc').onclick = () => { lines.filter(l => stateOf(l) !== 'paid').forEach(l => { const was = STAT.map(k => Number(l[k]) || 0).join(); fillStat(l); if (STAT.map(k => Number(l[k]) || 0).join() !== was) l.changed = dirty = true; }); drawRun(); say('已按规则重算，记得保存'); };
 $('export').onclick = exportXlsx;
 $('flow').addEventListener('click', async e => {
  const id = e.target.id; if (id === 'pay') return pay(inState('signed'));
  if (id === 'remind') return act('payroll_remind', { p_run: run.id }, n => `已提醒 ${n} 人签收`);
  if (id === 'close-run') return act('payroll_set_paid', { p_run: run.id, p_paid: true, p_paid_on: null }, '这个月已锁上');
 });
 $('log-close').onclick = () => $('log').close();
 $('submit-run').onclick = async () => {
  { const neg = lines.filter(l => stateOf(l) !== 'paid' && P.totals(l).net < 0); if (neg.length) return say(`${names(neg)} 实发是负数，请先核对扣款`, true); }
  if (!(await saveRun())) return;
  const { error } = await sb.rpc('payroll_submit', { p_run: run.id }); if (error) return say(error.message, true);
  await loadRun(); say('已提交，能批的店长或上级收到通知了。批准后员工就能在「我的资料」签收。');
 };
 $('reopen').onclick = async () => {
  if (!confirm('重新打开后可以补人。已经付的人还是已付，要改谁再点他那一行的「改错重发」。确定？')) return;
  const { error } = await sb.rpc('payroll_set_paid', { p_run: run.id, p_paid: false, p_paid_on: null }); if (error) return say(error.message, true);
  await loadRun(); say('已重新打开');
 };
 window.addEventListener('beforeunload', e => { if (dirty) { e.preventDefault(); e.returnValue = ''; } });

 (async () => {
  const { data: { session } } = await sb.auth.getSession();
  if (!session) { location.replace('login.html?next=' + encodeURIComponent('/portal/payroll.html')); return; }
  { const q = new URLSearchParams(location.search).get('month'); $('month').value = /^\d{4}-\d{2}$/.test(q || '') ? q : thisMonth(); }
  await loadStaff(); await loadRun();
 })().catch(e => say(/只有财务|42501/.test(e.message) ? '只有财务和管理层能看工资' : e.message, true));
})();

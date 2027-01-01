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
 let staff = [], run = null, lines = [], sales = {}, dirty = false, confirmStatus = null;
 const say = (t, err) => { $('msg').textContent = t || ''; $('msg').className = 'msg' + (err ? ' err' : ''); };
 const thisMonth = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kuala_Lumpur' }).slice(0, 7);
 const locked = () => run?.status === 'paid';
 const over = pid => { const p = staff.find(s => s.profile_id === pid)?.pay || {}; return { ee: p.epf_ee_rate ?? undefined, er: p.epf_er_rate ?? undefined }; };

 // ---------- 员工工资资料 ----------
 const SF = [['base_salary', '底薪', 'n'], ['allowance', '固定津贴', 'n'], ['epf_ee_rate', 'EPF员工%', 'n'], ['epf_er_rate', 'EPF雇主%', 'n'], ['ic_no', '身份证/护照', 't'], ['epf_no', 'EPF号', 't'], ['socso_no', 'SOCSO号', 't'], ['tax_no', '税号', 't'], ['bank_name', '银行', 't'], ['bank_account', '户口号', 't'], ['note', '备注', 't']];
 function drawStaff() {
  $('staff-table').innerHTML = `<thead><tr><th>员工</th><th>发工资</th><th>类别</th>${SF.map(f => `<th>${f[1]}</th>`).join('')}</tr></thead><tbody>${staff.map(s => { const p = s.pay || {}; return `<tr data-pid="${esc(s.profile_id)}"><td>${esc(s.name)}<small class="ref">${esc(ROLE[s.role] || s.role)}${s.store_name ? ' · ' + esc(s.store_name) : ''}</small></td>
   <td style="text-align:center"><input type="checkbox" data-s="on_payroll" ${p.on_payroll === false ? '' : 'checked'} style="width:auto"></td>
   <td><select data-s="category">${Object.entries(CAT).map(([k, v]) => `<option value="${k}" ${(p.category || 'local') === k ? 'selected' : ''}>${v}</option>`).join('')}</select></td>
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
  await loadStaff(); say(`已保存 ${rows.length} 人的工资资料`);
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
  $('run-status').innerHTML = run ? (locked() ? `<span class="tag">已发 ${esc(run.paid_on || '')}</span>` : `<span class="tag draft">${run.approved_at ? '已批准，可以发' : run.submitted_at ? (confirmStatus?.all_confirmed ? '员工已确认，等总经理 / 管理员批准' : `员工确认中 ${confirmStatus?.confirmed || 0}/${confirmStatus?.people ?? lines.length}`) : '草稿'}</span>`) : '<span class="hint">这个月还没有工资表</span>';
  $('gen').hidden = locked(); $('gen').textContent = run ? '补上还没在表里的员工' : `生成 ${m} 工资表`;
  ['save', 'recalc', 'pay'].forEach(k => { $(k).hidden = !run || locked(); });
  // 没批准不能标记已发；数据库还没开通审批时（没有这一栏）照旧
  const gate = run && 'approved_at' in run && !run.approved_at && !locked();
  if (gate) $('pay').hidden = true;
  $('submit-run').hidden = !gate || !!run.submitted_at || !lines.length;
  $('export').hidden = !run || !lines.length; $('reopen').hidden = !locked();
  if (!run) { $('run-table').innerHTML = ''; return; }
  const dis = locked() ? 'disabled' : '', inp = (l, k, w) => `<input type="${k === 'deduction_note' || k === 'note' ? 'text' : 'number'}" ${k === 'deduction_note' || k === 'note' ? '' : 'min="0" step="0.01"'} data-l="${k}" value="${esc(l[k] ?? '')}" ${dis} ${STAT.includes(k) ? 'class="auto"' : ''} ${w ? `style="width:${w}px"` : ''}>`;
  $('run-table').innerHTML = `<thead><tr><th>员工</th><th>类别</th><th>底薪</th><th>津贴</th><th>提成</th><th>加班</th><th>奖金</th><th>其他加项</th><th>应发</th><th>EPF员工</th><th>SOCSO员工</th><th>EIS员工</th><th>PCB扣税</th><th>其他扣款</th><th>扣款说明</th><th>实发</th><th>EPF雇主</th><th>SOCSO雇主</th><th>EIS雇主</th><th>公司总成本</th><th></th></tr></thead>
  <tbody>${lines.map((l, i) => { const t = P.totals(l), ref = sales[l.profile_id]; return `<tr data-i="${i}"><td>${esc(l.staff_name)}<small class="ref">${esc(l.store_name || '')}${ref ? ' · 本月签单 ' + esc(ref) : ''}</small></td>
   <td><select data-l="category" ${dis}>${Object.entries(CAT).map(([k, v]) => `<option value="${k}" ${l.category === k ? 'selected' : ''}>${v}</option>`).join('')}</select></td>
   ${EARN.map(k => `<td>${inp(l, k)}</td>`).join('')}<td data-out="gross">${rm(t.gross)}</td>
   ${['epf_ee', 'socso_ee', 'eis_ee', 'pcb', 'deduction'].map(k => `<td>${inp(l, k, 74)}</td>`).join('')}<td>${inp(l, 'deduction_note')}</td>
   <td data-out="net" class="net ${t.net < 0 ? 'neg' : ''}">${rm(t.net)}</td>${['epf_er', 'socso_er', 'eis_er'].map(k => `<td>${inp(l, k, 74)}</td>`).join('')}<td data-out="cost">${rm(t.cost)}</td>
   <td><button type="button" class="btn sec" data-slip="${i}" style="padding:4px 8px;font-size:12px">工资单</button>${locked() ? '' : ` <button type="button" class="btn sec" data-del="${i}" style="padding:4px 8px;font-size:12px" aria-label="移出">×</button>`}</td></tr>`; }).join('')}</tbody>
  <tfoot>${footRow()}</tfoot>`;
 }
 function footRow() {
  const sum = k => lines.reduce((s, l) => s + (Number(l[k]) || 0), 0), tsum = k => lines.reduce((s, l) => s + P.totals(l)[k], 0);
  return `<tr><td>合计 ${lines.length} 人</td><td></td>${EARN.map(k => `<td>${rm(sum(k))}</td>`).join('')}<td>${rm(tsum('gross'))}</td>${['epf_ee', 'socso_ee', 'eis_ee', 'pcb', 'deduction'].map(k => `<td>${rm(sum(k))}</td>`).join('')}<td></td><td>${rm(tsum('net'))}</td>${['epf_er', 'socso_er', 'eis_er'].map(k => `<td>${rm(sum(k))}</td>`).join('')}<td>${rm(tsum('cost'))}</td><td></td></tr>`;
 }
 async function loadRun() {
  const m = $('month').value; dirty = false; lines = []; sales = {}; confirmStatus = null;
  const { data, error } = await sb.from('payroll_runs').select('*').eq('month', m).maybeSingle();
  if (error) throw error; run = data;
  if (run) {
   const { data: ls, error: e2 } = await sb.from('payroll_lines').select('*').eq('run_id', run.id).order('staff_name');
   if (e2) throw e2; lines = (ls || []).map(l => ({ ...l, store_name: staff.find(s => s.profile_id === l.profile_id)?.store_name || '' }));
   const { data: ref } = await sb.rpc('payroll_sales_reference', { p_month: m });
   (ref || []).forEach(r => { sales[r.profile_id] = (sales[r.profile_id] ? sales[r.profile_id] + '，' : '') + `${r.orders} 单 ${r.currency} ${rm(r.amount)}`; });
   if (run.submitted_at && !locked()) { const { data: cs } = await sb.rpc('payroll_confirmation_status', { p_run: run.id }); confirmStatus = cs || null; }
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
  for (const l of lines) for (const k of EDIT) if (!['deduction_note', 'category', 'note'].includes(k) && (Number(l[k]) < 0 || Number.isNaN(Number(l[k])))) { say(`${l.staff_name}：${k} 不能是负数`, true); return false; }
  const rows = lines.map(l => Object.fromEntries([['id', l.id], ['run_id', run.id], ['profile_id', l.profile_id], ['staff_name', l.staff_name], ['store_id', l.store_id], ...EDIT.map(k => [k, ['deduction_note', 'category', 'note'].includes(k) ? (l[k] || (k === 'category' ? 'local' : '')) : Number(l[k]) || 0])]));
  const { error } = await sb.from('payroll_lines').upsert(rows, { onConflict: 'id' }); if (error) { say('保存失败：' + error.message, true); return false; }
  dirty = false; say('已保存'); return true;
 }
 function slip(i) {
  const l = lines[i], p = staff.find(s => s.profile_id === l.profile_id)?.pay || {};
  const w = window.open('', '_blank'); if (!w) return say('浏览器拦住了新窗口，请允许弹出窗口', true);
  w.document.write(P.slipHtml({ ...p, ...l, month: run.month, paid_on: run.paid_on || '未发（草稿）' })); w.document.close();
 }
 function exportXlsx() {
  if (!window.XLSX) return say('Excel 组件没加载出来，请刷新', true);
  const head = ['员工', '门店', '类别', '底薪', '津贴', '提成', '加班', '奖金', '其他加项', '应发', 'EPF员工', 'SOCSO员工', 'EIS员工', 'PCB', '其他扣款', '扣款说明', '实发', 'EPF雇主', 'SOCSO雇主', 'EIS雇主', '公司总成本'];
  const body = lines.map(l => { const t = P.totals(l); return [l.staff_name, l.store_name, CAT[l.category], ...EARN.map(k => +l[k] || 0), t.gross, +l.epf_ee || 0, +l.socso_ee || 0, +l.eis_ee || 0, +l.pcb || 0, +l.deduction || 0, l.deduction_note || '', t.net, +l.epf_er || 0, +l.socso_er || 0, +l.eis_er || 0, t.cost]; });
  const bank = lines.map(l => { const p = staff.find(s => s.profile_id === l.profile_id)?.pay || {}; return [l.staff_name, p.bank_name || '', p.bank_account || '', P.totals(l).net]; });
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([head, ...body]), '工资表');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['员工', '银行', '户口号', '实发 RM'], ...bank]), '银行转账');
  XLSX.writeFile(wb, `HOUZY-工资表-${run.month}.xlsx`);
 }

 // ---------- 事件 ----------
 document.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { document.querySelectorAll('[data-tab]').forEach(x => x.classList.toggle('on', x === b)); $('tab-run').hidden = b.dataset.tab !== 'run'; $('tab-staff').hidden = b.dataset.tab !== 'staff'; say(''); });
 $('staff-table').addEventListener('input', e => e.target.closest('tr')?.setAttribute('data-dirty', '1'));
 $('staff-table').addEventListener('change', e => e.target.closest('tr')?.setAttribute('data-dirty', '1'));
 $('save-staff').onclick = () => saveStaff().catch(e => say(e.message, true));
 $('run-table').addEventListener('input', e => {
  const tr = e.target.closest('tr[data-i]'), k = e.target.dataset.l; if (!tr || !k) return;
  const l = lines[+tr.dataset.i]; l[k] = e.target.value; dirty = true;
  if (EARN.includes(k) || k === 'category') { fillStat(l); STAT.forEach(s => { const f = tr.querySelector(`[data-l="${s}"]`); if (f) f.value = l[s]; }); }
  const t = P.totals(l); tr.querySelector('[data-out="gross"]').textContent = rm(t.gross); const n = tr.querySelector('[data-out="net"]'); n.textContent = rm(t.net); n.classList.toggle('neg', t.net < 0); tr.querySelector('[data-out="cost"]').textContent = rm(t.cost);
  const f = $('run-table').querySelector('tfoot'); if (f) f.innerHTML = footRow();
 });
 $('run-table').addEventListener('click', async e => {
  const s = e.target.closest('[data-slip]'); if (s) return slip(+s.dataset.slip);
  const d = e.target.closest('[data-del]'); if (!d) return;
  const l = lines[+d.dataset.del]; if (!confirm(`把 ${l.staff_name} 移出这个月的工资表？`)) return;
  const { error } = await sb.from('payroll_lines').delete().eq('id', l.id); if (error) return say(error.message, true);
  lines.splice(+d.dataset.del, 1); drawRun(); say('已移出');
 });
 $('month').onchange = async () => { if (dirty && !confirm('这个月的改动还没保存，确定换月份？')) return; await loadRun().catch(e => say(e.message, true)); };
 $('gen').onclick = async () => { if (dirty && !(await saveRun())) return; await generate().catch(e => say(e.message, true)); };
 $('save').onclick = async () => { if (await saveRun()) await loadRun(); }; // 改过数字的话批准会取消，重新读一次状态
 $('recalc').onclick = () => { lines.forEach(fillStat); dirty = true; drawRun(); say('已按规则重算，记得保存'); };
 $('export').onclick = exportXlsx;
 $('pay').onclick = async () => {
  if (lines.some(l => P.totals(l).net < 0)) return say('有人实发是负数，请先核对', true);
  const total = lines.reduce((s, l) => s + P.totals(l).net, 0);
  if (!confirm(`确认 ${run.month} 工资已发？共 ${lines.length} 人，实发合计 RM ${rm(total)}。\n标记后表格锁住，员工可以在「我的资料」看到工资单。`)) return;
  if (!(await saveRun())) return;
  const { error } = await sb.rpc('payroll_set_paid', { p_run: run.id, p_paid: true, p_paid_on: null }); if (error) return say(error.message, true);
  await loadRun(); say('已标记发放，员工可以看到工资单了');
 };
 $('submit-run').onclick = async () => {
  if (lines.some(l => P.totals(l).net < 0)) return say('有人实发是负数，请先核对', true);
  if (!(await saveRun())) return;
  const { error } = await sb.rpc('payroll_submit', { p_run: run.id }); if (error) return say(error.message, true);
  await loadRun(); say('已提交。总经理或管理员批准后，才能标记已发；批准后再改数字要重新批。');
 };
 $('reopen').onclick = async () => {
  if (!confirm('重新打开后可以改，员工那边暂时看不到这个月的工资单，改完要再点「标记已发」。确定？')) return;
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

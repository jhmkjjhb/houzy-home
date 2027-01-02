'use strict';
// 马来西亚法定扣款估算（2026-12）。算出来的是默认值，财务可以在工资表里直接改。
// EPF（公积金，第三附表）：
//   本地 60 岁以下：员工 11%；雇主 工资 ≤ RM5,000 为 13%，以上 12%
//   本地 60 岁以上：员工 0%；雇主 4%
//   外籍：员工 2%，雇主 2%（2025-10 起强制）
//   按工资档算：RM5,000 以下每 RM20 一档，RM5,000–20,000 每 RM100 一档，按档上限乘比例，进位到整令吉；RM20,000 以上直接按工资算、进位
//   计 EPF 的工资 = 底薪 + 津贴 + 提成 + 奖金 + 其他加项（加班费不计）
// SOCSO（社险）/ EIS（就业保险）：工资封顶 RM6,000，每 RM100 一档，按档中间值乘比例，取到 5 仙
//   本地 60 岁以下：SOCSO 雇主 1.75%、员工 0.5%；EIS 各 0.2%
//   本地 60 岁以上：SOCSO 只有雇主 1.25%；没有 EIS
//   外籍：SOCSO 只有雇主 1.25%；没有 EIS
//   这两项是按比例估的，和 PERKESO 官方表可能差几仙，财务以官方表为准
// PCB（预扣所得税）不自动算，财务按 LHDN 计算器填。
(function (root) {
 const up = n => Math.ceil(Math.round(n * 100) / 100);
 const r05 = n => Math.round(n * 20) / 20;
 const r2 = n => Math.round(n * 100) / 100;
 function epfBand(w) { if (w <= 10) return 0; if (w <= 5000) return Math.ceil(w / 20) * 20; if (w <= 20000) return Math.ceil(w / 100) * 100; return w; }
 function epf(w, cat, over = {}) {
  const ee = over.ee ?? (cat === 'foreign' ? 2 : cat === 'local60' ? 0 : 11);
  const er = over.er ?? (cat === 'foreign' ? 2 : cat === 'local60' ? 4 : w <= 5000 ? 13 : 12);
  const b = epfBand(w);
  return { ee: b ? up(b * ee / 100) : 0, er: b ? up(b * er / 100) : 0 };
 }
 function insured(w) { if (w <= 0) return 0; const top = Math.min(Math.ceil(w / 100) * 100, 6000); return top - 50; }
 function socso(w, cat) {
  const b = insured(w); if (!b) return { ee: 0, er: 0 };
  return cat === 'local' ? { ee: r05(b * 0.005), er: r05(b * 0.0175) } : { ee: 0, er: r05(b * 0.0125) };
 }
 function eis(w, cat) { const b = insured(w); return cat === 'local' && b ? { ee: r05(b * 0.002), er: r05(b * 0.002) } : { ee: 0, er: 0 }; }
 // line: {base, allowance, commission, ot, bonus, other_add, category}；over: 员工资料里手填的 EPF 比例
 function compute(line, over = {}) {
  const n = k => Number(line[k]) || 0, cat = line.category || 'local';
  const epfWage = n('base') + n('allowance') + n('commission') + n('bonus') + n('other_add');
  const socsoWage = epfWage + n('ot');
  const e = epf(epfWage, cat, over), s = socso(socsoWage, cat), i = eis(socsoWage, cat);
  return { epf_ee: e.ee, epf_er: e.er, socso_ee: s.ee, socso_er: s.er, eis_ee: i.ee, eis_er: i.er };
 }
 function totals(line) {
  const n = k => Number(line[k]) || 0;
  const gross = r2(n('base') + n('allowance') + n('commission') + n('ot') + n('bonus') + n('other_add'));
  const ded = r2(n('epf_ee') + n('socso_ee') + n('eis_ee') + n('pcb') + n('deduction'));
  const er = r2(n('epf_er') + n('socso_er') + n('eis_er'));
  return { gross, deductions: ded, net: r2(gross - ded), employer: er, cost: r2(gross + er) };
 }
 // 工资单（中英对照），打印 / 存 PDF 用。d：工资行 + month、store_name、ic_no、epf_no、socso_no、tax_no、bank_name、bank_account、paid_on
 const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
 const rm = v => (Number(v) || 0).toLocaleString('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
 // 签了的显示批准人和手写签名；签名制度之前的旧月份照旧写「无需签名」
 const when = t => t ? new Date(t).toLocaleString('zh-CN', { timeZone: 'Asia/Kuala_Lumpur', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }) : '';
 function signHtml(d) {
  if (!d.approved_at) return `<div class="ft">${d.paid_on ? '本工资单由系统生成，无需签名。This payslip is computer-generated and requires no signature.' : '草稿，还没批准。Draft, not approved yet.'}</div>`;
  return `<div class="sg"><div><span>批准 Approved by</span><b>${esc(d.approved_name || '—')}</b><small>${esc(when(d.approved_at))}</small></div><div><span>员工签收 Received by</span>${d.signature ? `<img src="${esc(d.signature)}" alt="员工签名">` : '<b>还没签</b>'}<small>${esc(d.signed_at ? d.staff_name + ' · ' + when(d.signed_at) : '')}</small></div></div>`;
 }
 function slipHtml(d) {
  const t = totals(d), row = (zh, en, v) => Number(v) ? `<tr><td>${zh}<small>${en}</small></td><td>${rm(v)}</td></tr>` : '';
  const acct = String(d.bank_account || ''), acctMask = acct.length > 4 ? '•••• ' + acct.slice(-4) : acct;
  const cat = { local: '本地 Local', local60: '本地 60 岁以上 Local 60+', foreign: '外籍 Foreign' }[d.category] || '';
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>工资单 Payslip ${esc(d.month)} · ${esc(d.staff_name)}</title>
<style>body{font:13px/1.5 -apple-system,"PingFang SC",sans-serif;color:#1f2d26;margin:0;background:#f4f1ea}.pg{max-width:720px;margin:16px auto;background:#fff;padding:28px 32px;border-top:6px solid #153927}
h1{margin:0;font:600 22px Georgia,"Songti SC",serif;color:#153927;letter-spacing:.08em}.co{color:#6b756f;font-size:12px}.hd{display:flex;justify-content:space-between;align-items:flex-end;border-bottom:1px solid #c8a96e;padding-bottom:10px;margin-bottom:14px}
.ttl{text-align:right}.ttl b{font-size:16px;color:#9a7a3f}.info{display:grid;grid-template-columns:1fr 1fr;gap:2px 20px;margin-bottom:14px}.info span{color:#6b756f}
.cols{display:grid;grid-template-columns:1fr 1fr;gap:20px}table{width:100%;border-collapse:collapse}td{padding:5px 0;border-bottom:1px solid #eee8db}td:last-child{text-align:right;font-variant-numeric:tabular-nums}td small{display:block;color:#8a8f88;font-size:11px}
th{text-align:left;color:#153927;border-bottom:2px solid #153927;padding:4px 0}.sum td{font-weight:700;border-bottom:0}.net{margin-top:16px;background:#153927;color:#fff;padding:12px 16px;display:flex;justify-content:space-between;align-items:center;border-radius:6px}.net b{font-size:22px;color:#e4cf9b}
.er{margin-top:14px;color:#6b756f;font-size:12px}.ft{margin-top:20px;color:#8a8f88;font-size:11px}.sg{display:grid;grid-template-columns:1fr 1fr;gap:20px;margin-top:22px}.sg>div{border-top:1px solid #c8a96e;padding-top:8px;min-height:92px}.sg span,.sg small{display:block;color:#6b756f;font-size:11px}.sg b{display:block;font-size:15px;margin:10px 0 4px}.sg img{display:block;height:56px;max-width:100%;object-fit:contain;object-position:left}.pr{text-align:center;margin:12px}.pr button{font:inherit;padding:8px 18px;border:0;border-radius:8px;background:#153927;color:#fff}
@media print{body{background:#fff}.pg{margin:0;box-shadow:none}.pr{display:none}}</style></head><body>
<div class="pg">
<div class="hd"><div><h1>HOUZY HOME</h1><div class="co">HOUZY HOME SDN. BHD. · 合屋整装</div></div><div class="ttl"><b>工资单 Payslip</b><br>${esc(d.month)}</div></div>
<div class="info"><div><span>姓名 Name：</span>${esc(d.staff_name)}</div><div><span>门店 Branch：</span>${esc(d.store_name || '—')}</div>
<div><span>身份证 / 护照 IC：</span>${esc(d.ic_no || '—')}</div><div><span>类别 Category：</span>${cat}</div>
<div><span>EPF No：</span>${esc(d.epf_no || '—')}</div><div><span>SOCSO No：</span>${esc(d.socso_no || '—')}</div>
<div><span>税号 Tax No：</span>${esc(d.tax_no || '—')}</div><div><span>发放 Paid：</span>${esc(d.paid_on || '还没付')}${d.bank_name ? ' · ' + esc(d.bank_name) + ' ' + esc(acctMask) : ''}</div></div>
<div class="cols"><table><tr><th colspan="2">收入 Earnings (RM)</th></tr>${row('底薪', 'Basic salary', d.base)}${row('津贴', 'Allowance', d.allowance)}${row('提成', 'Commission', d.commission)}${row('加班', 'Overtime', d.ot)}${row('奖金', 'Bonus', d.bonus)}${row('其他', 'Other', d.other_add)}<tr class="sum"><td>应发合计 Gross</td><td>${rm(t.gross)}</td></tr></table>
<table><tr><th colspan="2">扣款 Deductions (RM)</th></tr>${row('公积金', 'EPF', d.epf_ee)}${row('社险', 'SOCSO', d.socso_ee)}${row('就业保险', 'EIS', d.eis_ee)}${row('预扣税', 'PCB', d.pcb)}${row(esc(d.deduction_note || '其他扣款'), 'Other deduction', d.deduction)}<tr class="sum"><td>扣款合计 Total</td><td>${rm(t.deductions)}</td></tr></table></div>
<div class="net"><span>实发工资 Net pay</span><b>RM ${rm(t.net)}</b></div>
<div class="er">公司另付 Employer contributions：EPF RM ${rm(d.epf_er)} · SOCSO RM ${rm(d.socso_er)} · EIS RM ${rm(d.eis_er)}</div>
${signHtml(d)}</div></body></html>`;
 }
 // 工资单盖在原页面上看，顶上有「← 返回」，手机返回键 / Esc 也能回。不开新窗口：从桌面图标打开时新窗口没有返回键，会卡在工资单里
 function showSlip(d) {
  document.getElementById('slip-view')?.remove();
  const doc = new DOMParser().parseFromString(slipHtml(d), 'text/html'), box = document.createElement('div'), title = document.title, flow = document.documentElement.style.overflow;
  box.id = 'slip-view'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-label', '工资单'); box.style.cssText = 'position:fixed;inset:0;z-index:9000;overflow:auto;background:#f4f1ea;-webkit-overflow-scrolling:touch';
  const css = [...doc.querySelectorAll('style')].map(s => s.textContent).join('').replace(/(^|[{}])body\{/g, '$1:host{');
  box.attachShadow({ mode: 'open' }).innerHTML = `<style>${css}.bar{position:sticky;top:0;z-index:1;display:flex;justify-content:space-between;gap:10px;padding:calc(env(safe-area-inset-top,0px) + 10px) 14px 10px;background:#153927}.bar button{font:inherit;font-size:16px;min-height:44px;padding:8px 16px;border:1px solid #e4cf9b;border-radius:999px;background:none;color:#fff;cursor:pointer}@media(max-width:560px){.pg{padding:20px 16px;margin:0}.cols,.info{grid-template-columns:1fr}}@media print{.bar{display:none}.cols,.info{grid-template-columns:1fr 1fr}}</style><div class="bar"><button type="button" data-back>← 返回</button><button type="button" data-print>打印 / 存成 PDF</button></div>${doc.querySelector('.pg').outerHTML}`;
  const pr = document.createElement('style'); pr.textContent = '@media print{html,body{background:#fff!important}body>*:not(#slip-view){display:none!important}#slip-view{position:static!important;overflow:visible!important;background:#fff!important}}'; box.append(pr);
  const esc = e => { if (e.key === 'Escape') history.back(); };
  const close = () => { box.remove(); document.title = title; document.documentElement.style.overflow = flow; removeEventListener('popstate', close); document.removeEventListener('keydown', esc); };
  history.pushState({ slip: 1 }, ''); addEventListener('popstate', close); document.addEventListener('keydown', esc);
  box.shadowRoot.querySelector('[data-back]').onclick = () => history.back(); box.shadowRoot.querySelector('[data-print]').onclick = () => print();
  document.title = doc.title; document.documentElement.style.overflow = 'hidden'; document.body.append(box); box.shadowRoot.querySelector('[data-back]').focus();
 }
 const api = { compute, totals, epf, socso, eis, slipHtml, showSlip };
 if (typeof module !== 'undefined') module.exports = api; else root.PayrollCalc = api;
})(typeof window !== 'undefined' ? window : globalThis);

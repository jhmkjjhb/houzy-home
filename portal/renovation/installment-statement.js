'use strict';
window.RenoInstallmentStatement=(()=>{
 const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const money=value=>{const n=Number(value);if(!Number.isFinite(n))throw new Error('Invalid payment amount / 付款金额无效');return 'RM '+n.toLocaleString('en-MY',{minimumFractionDigits:2,maximumFractionDigits:2});};
 const date=value=>value&&!Number.isNaN(Date.parse(value))?new Date(value).toLocaleString('en-MY',{timeZone:'Asia/Kuala_Lumpur',day:'2-digit',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit',hour12:false})+' MYT':'—';
 const day=value=>value&&!Number.isNaN(Date.parse(value))?new Date(value).toLocaleDateString('en-MY',{timeZone:'Asia/Kuala_Lumpur',day:'2-digit',month:'short',year:'numeric'}):'—';
 const labels={paid:['PAID IN FULL','已付清'],partial:['PARTIALLY PAID','部分付款'],review:['PAYMENT UNDER REVIEW','付款待核对'],unpaid:['PAYMENT DUE','待付款']};
 const methods={bank_transfer:'Bank transfer / 银行转账',ewallet:'E-wallet / 电子钱包',card:'Card / 银行卡',cash:'Cash / 现金'};
 const field=(en,zh,value)=>`<div class="field"><span>${en}<small>${zh}</small></span><strong>${value}</strong></div>`;
 // Whole-project position. Contract milestones (原合同期数) and variations (增项) are counted apart;
 // signed deductions are already taken off unpaid contract milestones, so they are shown as a note.
 // Cancelled and unsigned variations are left out; a partly paid item is open with its remaining balance.
 function overview(view){
  const all=view?.installments||[],sum=(list,k)=>list.reduce((n,s)=>n+Number(s[k]||0),0);
  const group=list=>{const live=list.filter(s=>!s.cancelled&&!s.pending_signature&&Number(s.amount)>0),settled=live.filter(s=>Number(s.balance)<=0),open=live.filter(s=>Number(s.balance)>0);
   return {count:live.length,settled_count:settled.length,settled_amount:sum(settled,'amount'),open_count:open.length,open_balance:sum(open,'balance')};};
  const contract=group(all.filter(s=>!s.is_addition)),variations=group(all.filter(s=>s.is_addition));
  return {project_total:Number(view.summary.total),original_total:Number(view.summary.original_total||0),additions_total:Number(view.summary.additions_total||0),paid_total:Number(view.summary.paid),deductions_total:Number(view.summary.deductions_total||0),
   contract_stages:all.filter(s=>!s.is_addition).length,contract,variations,open_balance:contract.open_balance+variations.open_balance};
 }
 function render(data,company){
  if(!data||!labels[data.status]||!Number.isInteger(Number(data.installment))||Number(data.amount)<=0||!company?.legalName||!company?.registrationNumber||!company?.taxStatus||!company?.bankName||!company?.accountName||!company?.accountNumber)throw new Error('Payment statement details are incomplete / 付款单资料不完整');
  const state=labels[data.status],paid=data.status==='paid',history=Array.isArray(data.entries)?data.entries:[];
  const o=data.overview,variation=Boolean(data.is_addition),variationNo=o?Number(data.installment)-o.contract_stages:null;
  const additionNo=Number(data.addition_number)||variationNo;
  const itemLabel=variation?`Variation / 增项: <strong>No. ${esc(additionNo)} / 第 ${esc(additionNo)} 个增项</strong>`:`Milestone / 期数: <strong>${o?`${esc(data.installment)} of ${esc(o.contract_stages)} / 原合同第 ${esc(data.installment)} 期（共 ${esc(o.contract_stages)} 期）`:esc(data.installment)}</strong>`;
  const headline=paid?'PAYMENT CONFIRMATION':variation?'VARIATION PAYMENT STATEMENT':'PROGRESS PAYMENT STATEMENT';
  const headlineZh=paid?'付款确认单':variation?'增项付款单':'分期付款单';
  return `<article class="reno-statement" lang="en"><style>
.reno-statement{font:11px/1.45 'Noto Sans SC','PingFang SC','Microsoft YaHei',Arial,sans-serif;color:#183b2d;background:#fff;width:750px;padding:18px 22px;box-sizing:border-box}.reno-statement *{box-sizing:border-box}.reno-statement small{display:block;color:#65746a;font-size:9px;font-weight:400}.reno-statement h1,.reno-statement h2,.reno-statement p{margin-top:0}.reno-statement h1,.reno-statement h2{font-family:inherit!important;font-weight:700!important;line-height:1.25;color:#183b2d}.reno-statement h1{font-size:20px;letter-spacing:.04em;margin-bottom:2px}.reno-statement h2{font-size:12.5px;margin-bottom:5px}.reno-statement header{display:flex;flex-wrap:nowrap;align-items:flex-start;justify-content:space-between;gap:20px;background:#fff;color:#183b2d;font-size:12px;margin:0;padding:0 0 8px;border-bottom:3px solid #214737;break-inside:avoid;page-break-inside:avoid}.reno-statement .brand{font-size:18px;font-weight:700;letter-spacing:.08em}.reno-statement .meta{text-align:right}.reno-statement .meta strong{font-size:15px}.reno-statement .eyebrow{font-size:10px;letter-spacing:.08em;color:#65746a;text-transform:uppercase}.reno-statement .status{background:${paid?'#e9f3ed':data.status==='review'?'#fff5e5':'#f6f3e9'};border-left:4px solid ${paid?'#214737':data.status==='review'?'#a76c21':'#b7985f'};padding:6px 12px;margin:8px 0;break-inside:avoid;page-break-inside:avoid}.reno-statement .status strong{font-size:15px}.reno-statement .cols{display:flex;gap:12px;margin:8px 0}.reno-statement .panel{flex:1;min-width:0;border:1px solid #dfe6df;border-radius:7px;padding:7px 10px}.reno-statement .panel p{margin:2px 0;overflow-wrap:anywhere}.reno-statement .field{display:flex;justify-content:space-between;gap:18px;padding:3px 0;border-bottom:1px solid #e6ebe6}.reno-statement .field:last-child{border-bottom:0}.reno-statement .field strong{text-align:right;white-space:nowrap}.reno-statement .total{background:#214737;color:#fff;padding:6px 12px;border-radius:7px;margin-top:6px;break-inside:avoid;page-break-inside:avoid}.reno-statement .total .field{border-color:#577467}.reno-statement .total small{color:#dce9df}.reno-statement table{width:100%;border-collapse:collapse;margin-top:4px;font-size:10px}.reno-statement th{text-transform:none;letter-spacing:0;font-size:inherit;text-align:left;background:#e9efea;padding:5px 6px}.reno-statement td{padding:4px 6px;border-bottom:1px solid #e4e8e3}.reno-statement tr{break-inside:avoid;page-break-inside:avoid}.reno-statement .history-table{font-size:9px;line-height:1.2}.reno-statement .history-table th,.reno-statement .history-table td{padding:2px 4px}.reno-statement .right{text-align:right;white-space:nowrap}.reno-statement .note{border-left:3px solid #b7985f;background:#faf7ed;padding:6px 10px;margin:8px 0;break-inside:avoid;page-break-inside:avoid}.reno-statement footer{font-size:9px;color:#69776e;border-top:1px solid #dfe6df;margin-top:8px;padding-top:5px;break-inside:avoid;page-break-inside:avoid}.reno-statement .block{break-inside:avoid;page-break-inside:avoid}.reno-statement .sec{margin-top:9px}.reno-statement .ov td,.reno-statement .ov th{padding:4px 6px}.reno-statement .ov .sum td{background:#214737;color:#fff;font-weight:700}.reno-statement .ov .sum small{color:#dce9df}.reno-statement .ov .ded td{background:#faf7ed}
  </style><header><div><div class="brand">HOUZY HOME</div><strong>${esc(company.legalName)}</strong><small>Registration No. / 公司注册号: ${esc(company.registrationNumber)}</small><small>TIN / 税号: ${esc(company.taxStatus)}</small><small>${esc(company.businessAddress||'')}</small><small>${esc(data.contact_phone||company.contactPhone||'')}</small></div><div class="meta"><h1>${headline}</h1><small>${headlineZh}</small><p><strong>${esc(data.reference)}</strong><small>Generated / 生成时间: ${esc(date(data.generated_at))}</small></p></div></header>
  <div class="status"><strong>${state[0]}</strong><small>${state[1]} · ${paid?'This item is settled / 本项已结清':data.status==='review'?'Some payments require allocation or verification / 部分付款待归期或核对':'Based on confirmed payment records / 以已确认收款为准'}</small></div>
  <div class="cols"><section class="panel block"><h2>Customer / 客户</h2><p><strong>${esc(data.customer_name)}</strong></p><p>${esc(data.address)}</p></section><section class="panel block"><h2>Project / 项目</h2><p>Contract No. / 合同编号: <strong>${esc(data.contract_no)}</strong></p><p>${itemLabel}</p><p>Scope / 节点: ${esc(data.stage_name)}</p><p>Current project total / 项目当前总额: ${money(data.project_total)}</p></section></div>
  ${o?`<section class="block sec"><h2>Project payment overview / 项目付款总览</h2><table class="ov"><thead><tr><th>Item / 类别</th><th>Total / 共</th><th class="right">Settled / 已付清</th><th class="right">Open / 未付清 · 尚欠</th></tr></thead><tbody>
   <tr><td>Contract milestones<small>原合同分期</small></td><td>${money(Math.max(0,o.original_total-o.deductions_total))}<small>${o.contract.count} 期</small></td><td class="right">${o.contract.settled_count} 期 · ${money(o.contract.settled_amount)}</td><td class="right">${o.contract.open_count} 期 · ${money(o.contract.open_balance)}</td></tr>
   ${o.variations.count?`<tr><td>Variations (additions)<small>增项（另行计算）</small></td><td>${money(o.additions_total)}<small>${o.variations.count} 项</small></td><td class="right">${o.variations.settled_count} 项 · ${money(o.variations.settled_amount)}</td><td class="right">${o.variations.open_count} 项 · ${money(o.variations.open_balance)}</td></tr>`:''}
   ${o.deductions_total>0?`<tr class="ded"><td>Signed deductions<small>已签减项</small></td><td style="white-space:nowrap">− ${money(o.deductions_total)}</td><td colspan="2">taken off the latest unpaid contract milestones / 已从原合同最后几期未付款中扣除</td></tr>`:''}
   <tr class="sum"><td>Project total ${money(o.project_total)}<small>项目总额</small></td><td colspan="2">Paid ${money(o.paid_total)}<small>累计已确认收款</small></td><td class="right">${money(o.open_balance)}<small>尚欠合计 Outstanding</small></td></tr>
  </tbody></table></section>`:''}
  <section class="block sec"><h2>${variation?'Variation payment / 本项增项付款':'Milestone payment / 本期付款'}</h2>${field(variation?'Variation amount':'Milestone amount',variation?'本项应付':'本期应付',money(data.amount))}${!variation&&data.contract_amount!=null&&Number(data.contract_amount)!==Number(data.amount)?field('Contract amount','原合同本期',money(data.contract_amount)+' · 已按已签增减项比例调整'):''}${field('Confirmed receipts','已确认收款',money(data.received))}${Number(data.refunded)>0?field('Confirmed refunds','已确认退款',money(data.refunded)):''}${Number(data.pending)>0?field('Pending verification','待核对付款',money(data.pending)):''}<div class="total">${field(paid?'Balance settled':'Outstanding balance',paid?'已结清':variation?'本项还差':'本期还差',money(data.balance))}</div></section>
  ${paid?'':`<section class="panel block sec"><h2>Payment account / 收款账户</h2>${field('Bank','银行',esc(company.bankName))}${field('Account name','账户名称',esc(company.accountName))}${field('Account number','账号',esc(company.accountNumber))}${field('Currency','币种',esc(company.accountCurrency||'MYR'))}${field('Transfer reference','转账备注',esc(data.reference))}</section>`}
  ${history.length?`<section class="sec"><h2>Payment history / ${variation?'本项':'本期'}收退款记录</h2><table class="history-table"><thead><tr><th>Date / 日期</th><th>Type / 类别</th><th>Method / 方式</th><th>Status / 状态</th><th class="right">Amount / 金额</th></tr></thead><tbody>${history.map(e=>`<tr><td>${esc(day(e.paid_on))}</td><td>${e.kind==='refund'?'Refund / 退款':'Receipt / 收款'}</td><td>${esc(methods[e.method]||e.method)}</td><td>${e.verified?'Confirmed / 已确认':'Pending / 待核对'}</td><td class="right">${money(e.amount)}</td></tr>`).join('')}</tbody></table></section>`:''}
  ${Number(data.unassigned_paid)>0?`<p class="note">Unallocated confirmed payments of ${money(data.unassigned_paid)} exist in this project. Please ask HOUZY to allocate them before making another payment.<br>项目另有 ${money(data.unassigned_paid)} 已确认但未归期的款项，请先联系门店核对，避免重复付款。</p>`:''}
  ${data.status==='review'&&Number(data.pending)>0?`<p class="note">A payment for this ${variation?'addition':'milestone'} is pending verification. Please confirm with HOUZY before paying again.<br>${variation?'本增项':'本期'}有待核对付款，请先与门店确认，避免重复付款。</p>`:''}
  <footer>This document reflects the latest confirmed payment allocation when generated. It is a progress payment statement, not a tax invoice or a MyInvois-validated e-Invoice. A tax e-Invoice, where applicable, is issued separately.<br>本单按生成时已确认归期的收款记录显示；并非税务发票或经 MyInvois 验证的电子发票。适用时税务电子发票另行开具。<br>HOUZY HOME · ${esc(date(data.generated_at))}</footer></article>`;
 }
 // 手机上生成 PDF 不能再卡死：以前 html2pdf 会把整个整装订单页复制一份再截图（几千个元素，手机内存扛不住）。
 // 现在把付款单单独放进一个看不见的小页面（iframe），只截这一张单，再做成一页 A4。
 const isPhone=()=>/iPhone|iPad|iPod|Android/i.test(navigator.userAgent)||Math.min(screen.width,screen.height)<700;
 async function saveFile(blob,name){
  // 手机（尤其 iPhone 主屏幕打开的 App）不一定支持直接下载：先试系统分享面板（可存到文件 / 发 WhatsApp），不行再下载
  const file=typeof File==='function'?new File([blob],name,{type:'application/pdf'}):null;
  if(isPhone()&&file&&navigator.canShare&&navigator.canShare({files:[file]})){try{await navigator.share({files:[file],title:name});return;}catch(e){if(e&&e.name==='AbortError')return;}}
  const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;a.rel='noopener';document.body.appendChild(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),60000);
 }
 // 苹果手机：点按钮时先开一个新网页（必须在点击那一刻开，不然会被拦），资料准备好后让新网页自己生成 PDF 并用 Safari 自带的 PDF 查看器打开
 const isIOS=()=>/iPhone|iPad|iPod/i.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
 function openTab(){
  if(!isIOS())return null;
  const w=window.open('','_blank');
  try{if(w)w.document.write('<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>HOUZY HOME</title><body style="margin:0;font:16px -apple-system,sans-serif;color:#183b2d;display:flex;align-items:center;justify-content:center;height:100vh;text-align:center">正在准备付款单…<br>Preparing payment statement…</body>');}catch(e){}
  return w;
 }
 async function download(data,company,win){
  if(win&&!win.closed){
   render(data,company);
   const key='stmt-'+Date.now().toString(36)+Math.random().toString(36).slice(2,8);
   try{localStorage.setItem(key,JSON.stringify(data));}catch(e){win.close();throw new Error('手机存储空间不足，请稍后再试');}
   win.location.replace(new URL('statement-pdf.html?k='+key,location.href).href);
   return;
  }
  const blob=await makeBlob(data,company);
  await saveFile(blob,fileName(data));
 }
 const fileName=data=>`${String(data.reference).replace(/[^a-zA-Z0-9_-]/g,'_')}-${data.status}-${new Date().toISOString().slice(0,10)}.pdf`;
 async function makeBlob(data,company){
  const html=render(data,company);
  const fr=document.createElement('iframe');fr.setAttribute('aria-hidden','true');fr.tabIndex=-1;
  fr.style.cssText='position:fixed;left:-10000px;top:0;width:800px;height:1400px;border:0;opacity:0;pointer-events:none';
  document.body.appendChild(fr);
  try{
   const d=fr.contentDocument,w=fr.contentWindow;
   d.open();d.write(`<!doctype html><html><head><meta charset="utf-8"><link href="https://fonts.googleapis.com/css2?family=Noto+Sans+SC:wght@400;500;700&display=swap" rel="stylesheet"></head><body style="margin:0;background:#fff">${html}</body></html>`);d.close();
   const load=src=>new Promise((ok,no)=>{const sc=d.createElement('script');sc.src=src;sc.onload=ok;sc.onerror=()=>no(new Error('PDF component is unavailable / PDF 组件未加载，请检查网络后重试'));d.head.appendChild(sc);});
   await load('https://cdn.jsdelivr.net/npm/html2canvas@1.4.1/dist/html2canvas.min.js');
   await load('https://cdn.jsdelivr.net/npm/jspdf@2.5.1/dist/jspdf.umd.min.js');
   if(typeof w.html2canvas!=='function'||!w.jspdf)throw new Error('PDF component is unavailable / PDF 组件未加载，请刷新重试');
   try{await Promise.race([d.fonts.ready,new Promise(r=>setTimeout(r,4000))]);}catch(e){}
   const content=d.querySelector('.reno-statement');
   if(!content||content.textContent.trim().length<100)throw new Error('Payment statement content is empty / 付款单内容为空');
   // 清晰度：电脑 2 倍，手机 1.5 倍（够打印，又不会把手机内存撑爆）
   const hgt=Math.max(content.scrollHeight,content.offsetHeight),scale=Math.min(isPhone()?1.5:2,9000/Math.max(750,hgt));
   const canvas=await w.html2canvas(content,{scale,useCORS:true,logging:false,backgroundColor:'#fff',windowWidth:800,scrollX:0,scrollY:0});
   const pdf=new w.jspdf.jsPDF({unit:'mm',format:'a4',orientation:'portrait'});
   const margin=8,maxW=210-margin*2,maxH=297-margin*2,ratio=Math.min(maxW/canvas.width,maxH/canvas.height),pw=canvas.width*ratio,ph=canvas.height*ratio;
   pdf.addImage(canvas.toDataURL('image/jpeg',0.92),'JPEG',(210-pw)/2,margin,pw,ph,undefined,'FAST');
   canvas.width=canvas.height=0;
   return pdf.output('blob');
  }finally{fr.remove();}
 }
 return Object.freeze({render,download,overview,openTab,makeBlob,fileName});
})();

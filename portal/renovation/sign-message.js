'use strict';
// 签署链接：复制出去的是一段说明 + 短链接。链接可能被转到群里，所以不写金额、业主姓名电话和验证码。
window.RenoSignMessage=(()=>{
 const MAX=5,clean=s=>String(s??'').replace(/\s+/g,' ').trim();
 const PAGES={addition:['renovation-sign.html','addition'],deduction:['renovation-deduction-sign.html','deduction'],contract:['renovation-contract-sign.html','contract'],custom:['renovation-custom-sign.html','confirmation'],party:['renovation-party-sign.html','signoff']};
 const PURPOSES={order:'下单内容确认 / Order Confirmation',arrival:'到货验收 / Delivery Check',install:'安装完工确认 / Installation Completed',issue:'问题处理确认 / Issue Follow-up',schedule:'施工排期确认 / Work Schedule'};
 const PHONE='（打开时请输入登记手机号后 4 位 / Enter the last 4 digits of your registered phone number）';
 const REVIEW='请点开核对明细和金额，并签名确认：\nPlease review the details and sign here:',DONE='此单已签署，可点开查看：\nAlready signed. View it here:';
 const line=i=>`${clean(i.name)} × ${Number(i.qty)} ${clean(i.unit)}`;
 const group=t=>clean(t?.group_name).replace(/^增项-[0-9a-fA-F-]{36} · ?/,'增项 ').replace(/^【[^】]*】\s*/,'').trim();
 const list=items=>{const out=items.slice(0,MAX).map((s,i)=>`${i+1}. ${s}`);if(items.length>MAX)out.push(`…等共 ${items.length} 项 / ${items.length} items in total`);return out;};
 const url=(kind,e)=>{
  if(e.sign_code)return new URL('/s/?'+e.sign_code,location.href).href;
  const u=new URL(PAGES[kind][0],location.href);u.searchParams.set(PAGES[kind][1],e.id);u.searchParams.set('sign',e.signing_token);return u.href; // 短码 SQL 未跑时仍可用
 };
 const parts={
  addition:e=>({title:'新增项目确认 / Additional Work Confirmation',body:['新增内容 / Items added：',...list((Array.isArray(e.line_items)&&e.line_items.length?e.line_items:[e]).map(line))],ask:e.signature_status==='signed'?DONE:REVIEW,gate:PHONE}),
  deduction:e=>({title:'减项确认 / Work Reduction Confirmation',body:['减少内容 / Items reduced：',...list([clean(e.line_name)+(e.partial?'（部分减少，其余照做 / partly reduced）':'（取消 / cancelled）')])],ask:e.status==='signed'?DONE:REVIEW,gate:PHONE}),
  contract:()=>({title:'装修合同签署 / Renovation Contract Signing',body:[],ask:'请业主本人点开阅读合同全文，并签名确认：\nOwner, please read the full contract and sign here:',gate:PHONE}),
  custom:e=>({title:'定制下单确认 / Custom Order Confirmation',body:e.terms?.lines?.length?['定制内容 / Custom items：',...list(e.terms.lines.map(line))]:[],ask:'请点开核对清单和图纸，并签名确认（签名后门店才会下单）：\nPlease check the items and drawings, then sign here (we order only after you sign):',gate:PHONE}),
  // 给工厂 / 师傅：清单在链接页面里看，这里只写用途、子单和项数
  party:e=>{const n=(e.terms?.lines||e.line_ids||[]).length,g=group(e.terms);return {title:PURPOSES[e.purpose]||'核对签字 / Sign-off',body:g||n?[`内容 / Work：${[g,n?`共 ${n} 项 / ${n} item${n>1?'s':''}`:''].filter(Boolean).join(' · ')}`]:[],ask:'请点开核对清单并签字：\nPlease check the list and sign here:',gate:'（打开时请输入门店另外发给您的 4 位验证码 / Enter the 4-digit code we send you separately）'};},
 };
 const text=({kind,entry,project})=>{
  const p=parts[kind](entry);
  return [`*HOUZY HOME 合屋整装 · ${p.title}*`,`项目 / Project：${[project.contract_no,project.address].map(clean).filter(Boolean).join(' · ')}`,...p.body,'',p.ask,url(kind,entry),p.gate].join('\n');
 };
 return {text};
})();

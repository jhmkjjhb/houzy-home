'use strict';
// 增减项签署链接：复制出去的是一段说明 + 短链接。链接可能被转到群里，所以不写金额。
window.RenoSignMessage=(()=>{
 const MAX=5,clean=s=>String(s??'').replace(/\s+/g,' ').trim();
 const text=({kind,entry,project})=>{
  const add=kind==='addition',signed=(add?entry.signature_status:entry.status)==='signed';
  const bundle=add&&Array.isArray(entry.line_items)&&entry.line_items.length?entry.line_items:null;
  const items=add?(bundle||[entry]).map(i=>`${clean(i.name)} × ${Number(i.qty)} ${clean(i.unit)}`):[clean(entry.line_name)+(entry.partial?'（部分减少，其余照做 / partly reduced）':'（取消 / cancelled）')];
  const list=items.slice(0,MAX).map((s,i)=>`${i+1}. ${s}`);if(items.length>MAX)list.push(`…等共 ${items.length} 项 / ${items.length} items in total`);
  let url;
  if(entry.sign_code)url=new URL('/s/?'+entry.sign_code,location.href);
  else{url=new URL(add?'renovation-sign.html':'renovation-deduction-sign.html',location.href);url.searchParams.set(kind,entry.id);url.searchParams.set('sign',entry.signing_token);} // 短码 SQL 未跑时仍可用
  return [
   `*HOUZY HOME 合屋整装 · ${add?'新增项目确认 / Additional Work Confirmation':'减项确认 / Work Reduction Confirmation'}*`,
   `项目 / Project：${[project.contract_no,project.address].map(clean).filter(Boolean).join(' · ')}`,
   add?'新增内容 / Items added：':'减少内容 / Items reduced：',...list,'',
   signed?'此单已签署，可点开查看：\nAlready signed. View it here:':'请点开核对明细和金额，并签名确认：\nPlease review the details and sign here:',
   url.href,
   '（打开时请输入登记手机号后 4 位 / Enter the last 4 digits of your registered phone number）',
  ].join('\n');
 };
 return {text};
})();

'use strict';
window.RenoOrderList=(()=>{
 let projects=[],error='',sb=null;
 const escape=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const labels={draft:'合同草稿',confirmed:'合同已确认',executing:'履约中',accepted:'已竣工验收'};
 // 转给我跟的整装单：放在最上面，没有价钱，点了进工地页。读不到就跟以前一样只列自己的
 async function followed(client,mine){
  try{const {data}=await client.rpc('renovation_site_my');return (data||[]).filter(p=>p.duty==='follow'&&!mine.some(m=>m.id===p.project_id)).map(p=>({id:p.project_id,contract_no:p.contract_no,customer_name:'',address:p.address||'',state:p.state,handover_on:p.handover_on,created_at:'9999-12-31',follow:true}));}
  catch(e){return [];}
 }
 async function load(client){
  sb=client;
  try{const r=await client.from('renovation_projects').select('id,contract_no,customer_name,address,state,store_id,net:snapshot->net,additions_total,current_total,created_at').order('created_at',{ascending:false}).limit(200);if(r.error)throw r.error;projects=[...await followed(client,r.data||[]),...(r.data||[])];error='';}
  catch(e){error='整装订单暂时无法读取，请刷新重试。';}
 }
 function filtered(filters){return projects.filter(p=>{
  const date=filters.dateOf(p.created_at).slice(0,10);
  return (!filters.query||(p.contract_no+' '+p.customer_name+' '+p.address).toLowerCase().includes(filters.query))&&(!filters.store||filters.store===p.store_id)&&(!filters.date||filters.date===date)&&(!filters.month||filters.month===date.slice(0,7))&&(!filters.status||filters.status==='reno:'+p.state);
 }).map(p=>({...p,__renovation:true,status:'reno:'+p.state}));}
 function href(p){return p.follow?'renovation-site.html?project='+encodeURIComponent(p.id):'renovation.html#'+encodeURIComponent(p.id);}
 function content(p,mobile,formatMoney,formatDate,stores){
  const link=href(p),store=stores.find(s=>s.id===p.store_id)?.name||'—';
  const stateTone=p.state==='draft'?'background:#f5efe1;color:#816438':p.state==='confirmed'?'background:#edf2f6;color:#49677f':p.state==='executing'?'background:#eaf1eb;color:#42654a':'background:#edf3e9;color:#4b7047';
  const title=`<a href="${link}" style="color:#26382f;font-weight:700">${escape(p.contract_no)}</a><div style="color:#78837b;font-size:12px;margin-top:4px">整装订单</div>`;
  const status=`<span class="order-list-status" style="background:#f3f4ef;color:#68705f;${stateTone}">${escape(labels[p.state]||p.state)}</span>`;
  const del=p.state==='draft'?`<button type="button" data-reno-del="${escape(p.id)}" data-reno-name="${escape(p.contract_no+' · '+(p.customer_name||''))}" style="margin-top:6px;font-size:12px;color:#b42318;background:#fff;border:1px solid #f0c3b4;border-radius:6px;padding:4px 10px;min-height:32px;cursor:pointer">删除草稿</button>`:'';
  if(p.follow){
   const due=p.handover_on?`交房 ${escape(p.handover_on)}`:'',tag='<div style="color:#8a6d3b;font-size:12px;font-weight:600;margin-top:4px">整装订单 · 转给我跟</div>';
   if(mobile)return `<a href="${link}" class="block p-4" style="border-left:3px solid #c5a46d;background:#fff"><div class="flex justify-between gap-2"><div><b style="color:#26382f">${escape(p.contract_no)}</b>${tag}</div>${status}</div><div class="flex justify-between mt-2 text-xs text-gray-500"><div>${escape(p.address)}</div><div class="text-right">${due}</div></div></a>`;
   return `<tr style="background:#fff;border-left:3px solid #c5a46d" class="border-t border-gray-100"><td class="px-4 py-3"><a href="${link}" style="color:#26382f;font-weight:700">${escape(p.contract_no)}</a>${tag}</td><td class="px-4 py-3 text-xs">${escape(p.address)}</td><td class="px-4 py-3 text-xs">—</td><td class="px-4 py-3">—</td><td class="px-4 py-3">${status}</td><td class="px-4 py-3 text-xs text-gray-400">${due}</td></tr>`;
  }
  if(mobile)return `<a href="${link}" class="block p-4" style="border-left:3px solid #d6ddd6;background:#fff"><div class="flex justify-between gap-2"><div><b style="color:#26382f">${escape(p.contract_no)}</b><div class="text-xs" style="color:#78837b">整装订单</div></div>${status}</div><div class="flex justify-between mt-2"><div>${escape(p.customer_name)}<div class="text-xs text-gray-500">${escape(store)}</div></div><div class="text-right">${formatMoney(p.current_total??(p.net??p.snapshot?.net)??0)}<div class="text-xs text-gray-400">${formatDate(p.created_at)}</div></div></div></a>${del?`<div class="px-4 pb-3" style="background:#fff;border-left:3px solid #d6ddd6">${del}</div>`:''}`;
  return `<tr style="background:#fff;border-left:3px solid #d6ddd6" class="border-t border-gray-100"><td class="px-4 py-3">${title}</td><td class="px-4 py-3">${escape(p.customer_name)}</td><td class="px-4 py-3 text-xs">${escape(store)}</td><td class="px-4 py-3 font-semibold">${formatMoney(p.current_total??(p.net??p.snapshot?.net)??0)}</td><td class="px-4 py-3">${status}</td><td class="px-4 py-3 text-xs text-gray-400">${formatDate(p.created_at)}${del?`<div>${del}</div>`:''}</td></tr>`;
 }
 // 订单列表里直接删整装合同草稿（数据库再检查：只有草稿、业主没签名、本人或店长以上才能删；删前留备份）
 document.addEventListener('click',async e=>{
  const b=e.target.closest?.('[data-reno-del]');if(!b||!sb)return;e.preventDefault();e.stopPropagation();
  if(!confirm(`确定删除合同草稿「${b.dataset.renoName}」？\n删除后在订单列表里看不到；已发出的签署链接也会失效。`))return;
  b.disabled=true;b.textContent='正在删除…';
  const {error:err}=await sb.rpc('renovation_delete_draft',{p_id:b.dataset.renoDel});
  if(err){b.disabled=false;b.textContent='删除草稿';alert(err.message);return;}
  projects=projects.filter(p=>p.id!==b.dataset.renoDel);window.filterOrders?.();
 },true);
 return {load,filtered,content,get error(){return error;},get projects(){return projects;},seed(list){if(Array.isArray(list)){projects=list;error='';}}};
})();

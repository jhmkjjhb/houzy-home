'use strict';
const $=id=>document.getElementById(id),C=RenoCore;
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const FMT=new Intl.NumberFormat('en-MY',{minimumFractionDigits:2,maximumFractionDigits:2});const fmt=n=>FMT.format(Number(n||0));
const states={draft:'合同草稿',confirmed:'合同已确认',executing:'履约中',accepted:'已竣工验收'};
const kinds={custom:'定制供货',stock:'现货材料',work:'施工服务',gift:'赠送项目'};
let scheduleTracking=null;
let sb,actor,stores=[],project=null,snapshot=blank(),busy=false,dirty=false,upload=null,work=[],additionData=null,deductionData=null,draftPaymentWeights=[];
function blank(){return {lines:[],payments:[],net:0,discount:0,signed_on:'',warnings:[],source_text:'',contract_path:''};}
let feedbackTarget=null;
// 进度表要用的数据：子单、履约跟踪、项目；只有确认 / 执行中的项目能改计划
const scheduleData=()=>({sb,actorName:actor?.name||'',work,tracking:scheduleTracking,project,lines:project?effectiveSnapshot().lines:[],payments:snapshot.payments||[],manager:['store_manager','regional_manager','general_manager','admin','superadmin'].includes(actor?.role),locked:!project||!['confirmed','executing'].includes(project.state)});
function message(text,error=false){
 for(const id of new Set(['message',feedbackTarget||'save-message'])){const el=$(id);if(el){el.textContent=text;el.classList.toggle('error',error);}}
}
async function guarded(fn,target=null){
 if(busy){if(target){$(target).textContent='正在处理上一项操作，请稍候';}return;}
 busy=true;feedbackTarget=target;
 if(target){$(target).textContent='正在处理…';$(target).classList.remove('error');$('manual-copy').hidden=true;}
 try{await fn();}catch(e){message(e.message||String(e),true);}finally{busy=false;feedbackTarget=null;}
}
async function copyCustomerText(text,success){
 try{if(!navigator.clipboard?.writeText)throw new Error('clipboard unavailable');await navigator.clipboard.writeText(text);message(success);}
 catch(e){$('manual-copy-text').value=text;$('manual-copy').hidden=false;$('manual-copy-text').focus();$('manual-copy-text').select();message('浏览器未允许自动复制。内容已显示在下方，请长按或按 Ctrl/Cmd+C 复制。');}
}
async function rpc(action,data){const {data:row,error}=await sb.rpc('renovation_command',{p_id:project.id,p_revision:project.revision,p_action:action,p_data:data});if(error)throw error;project=row;return row;}
function input(value,attrs=''){return `<input value="${esc(value)}" ${attrs}>`;}
function options(map,val){return Object.entries(map).map(([v,n])=>`<option value="${esc(v)}" ${v===val?'selected':''}>${esc(n)}</option>`).join('');}
function effectiveSnapshot(){return project&&project.state!=='draft'&&additionData?{...snapshot,lines:additionData.lines,net:additionData.total,payments:additionData.plan.filter(p=>!p.cancelled&&!p.pending_signature),has_additions:additionData.additions_total>0,has_deductions:Number(deductionData?.deductions_total)>0,original_net:snapshot.net,additions_total:additionData.additions_total,deductions_total:deductionData?.deductions_total||0,deductions:(deductionData?.entries||[]).filter(d=>d.status==='signed'),warnings:[...(snapshot.warnings||[]),...(additionData.additions_total>0?['本清单包含单独登记的新增工项／材料，原合同PDF未改写。']:[]),...(Number(deductionData?.deductions_total)>0?['本清单已扣除客户签署的减项，原合同PDF及减项确认凭据保留。']:[])]}:snapshot;}
function updateTotals(recalculate=false){const result=C.validate(snapshot);
 if(recalculate&&project?.state==='draft'&&Number.isFinite(result.total)&&result.total>=Number(snapshot.discount)){
  const next=Math.round((result.total-Number(snapshot.discount))*100);
  if(next!==Math.round(Number(snapshot.net)*100)){
   snapshot.net=next/100;$('net').value=snapshot.net;
   if(draftPaymentWeights.length!==snapshot.payments.length)draftPaymentWeights=snapshot.payments.map(p=>Number(p.amount)||0);
   const weight=draftPaymentWeights.reduce((a,b)=>a+b,0);
   if(weight>0){const allocations=draftPaymentWeights.map(w=>Math.floor(next*w/weight));const order=draftPaymentWeights.map((w,i)=>({i,fraction:next*w/weight-allocations[i]})).sort((a,b)=>b.fraction-a.fraction);let remaining=next-allocations.reduce((a,b)=>a+b,0);for(let i=0;i<remaining;i++)allocations[order[i].i]++;snapshot.payments.forEach((p,i)=>p.amount=allocations[i]/100);renderPayments();}
  }
 }
$('gross').textContent=fmt(result.total);
 // 合同确认后：清单合计、合同总价只算客户已签的增减项（待签、已作废的不算）；草稿照旧只看原合同
 let note=$('gross-note');const add=Number(additionData?.additions_total)||0,ded=Number(deductionData?.deductions_total)||0;
 if(project&&project.state!=='draft'&&additionData&&(add||ded)){
  $('gross').textContent=fmt(result.total+add-ded);$('net').value=Math.round((Number(snapshot.net)+add-ded)*100)/100;
  if(!note){note=document.createElement('p');note.id='gross-note';note.className='muted';$('net').closest('label')?.after(note);}
  note.hidden=false;note.textContent=`已含客户签署确认的增减项：原合同清单 RM ${fmt(result.total)}（合同价 RM ${fmt(snapshot.net)}）${add?` ＋ 已签增项 RM ${fmt(add)}`:''}${ded?` － 已签减项 RM ${fmt(ded)}`:''}；待签、已作废的不算。`;
 }else if(note)note.hidden=true;
 return result;}
// 合同已锁定（不是草稿）时，每一行的明细点开才画，打开订单不用一次画几千个输入框
const lineBody=(l,i,locked)=>`<div class="line-head"><h3>原文与执行安排</h3><button class="secondary" data-delete="${i}" ${locked?'disabled':''}>移除</button></div><div class="grid">
 <label>原清单编号${input(l.id,'data-key="id"')}</label><label>执行方式<select data-key="kind">${options(kinds,l.kind)}</select></label><label class="wide">子订单执行分组${input(l.group,'data-key="group" list="groups"')}</label>
 <label class="full">名称${input(l.name,'data-key="name"')}</label><label class="full">规格／范围${input(l.spec,'data-key="spec"')}</label>
 <label>数量${input(l.qty,'data-key="qty" type="number" min="0.001" step="any"')}</label><label>单位${input(l.unit,'data-key="unit"')}</label><label>合同单价 RM${input(l.rate,'data-key="rate" type="number" min="0" step="0.01"')}</label><label>来源页码${input(l.page||'','data-key="page" type="number" min="1"')}</label></div>
 <div class="warranty"><b>部件质保 · 未知期限留空</b>${(l.warranties||[]).map((w,j)=>`<div class="warranty-row" data-warranty="${j}"><label>部件／保障范围${input(w.component,'data-wkey="component"')}</label><label>年限${input(w.years??'','data-wkey="years" type="number" min="1" max="100" step="1"')}</label><label>合同来源／厂家凭证${input(w.source,'data-wkey="source"')}</label><button class="secondary" data-delete-warranty="${j}" ${locked?'disabled':''}>移除</button></div>`).join('')}<button class="secondary" data-add-warranty="${i}" ${locked?'disabled':''}>＋ 部件质保</button></div><span class="muted">行金额 RM <span data-amount>${fmt(l.qty*l.rate)}</span>${l.page?' · 原合同第'+esc(l.page)+'页':''}</span>`;
// 清单备注 / 做法：单独存（renovation_line_notes），合同锁定后也能改；只给员工和监理看
let notes={},notesFor=null;
const noteBox=l=>project?`<div class="line-note" style="margin:10px 0;padding:10px;border:1px dashed #c9b27a;border-radius:8px;background:#fffaf0"><label style="display:block">📝 备注 / 做法 <span class="muted">（员工和施工监理能看到，客户看不到；随时可改）</span><textarea data-note="${esc(l.id)}" rows="2" maxlength="1000" style="width:100%;margin-top:4px">${esc(notes[l.id]||'')}</textarea></label><button type="button" class="secondary" data-note-save="${esc(l.id)}">保存备注</button> <span data-note-msg class="muted"></span></div>`:'';
async function loadNotes(id){notesFor=id;notes={};const {data,error}=await sb.from('renovation_line_notes').select('line_id,note').eq('project_id',id);if(error||project?.id!==id)return;notes=Object.fromEntries((data||[]).map(r=>[r.line_id,r.note]));if(data?.length)renderLines();}
function renderLines(){
 const locked=project&&project.state!=='draft';
 $('lines').innerHTML=snapshot.lines.map((l,i)=>`<details class="line" data-line="${i}"><summary><b>#${esc(l.id)} · <ai-tr>${esc(l.name)}</ai-tr>${(d=>d?d.partial?' · 已签部分减项':' · 已签减项，不再执行':'')(deductionData?.entries?.find(d=>d.status==='signed'&&d.line_id===String(l.id)))}</b><span class="muted"> · ${l.included&&!Number(l.rate)?'已含在套餐价':l.free&&!Number(l.rate)?'赠送':'RM '+fmt(l.qty*l.rate)}</span>${notes[l.id]?`<span data-note-preview style="display:block;color:#8a5a00;font-size:.9em;white-space:pre-wrap">📝 <ai-tr>${esc(notes[l.id])}</ai-tr></span>`:''}</summary>${locked?'<div data-lazy></div>':noteBox(l)+lineBody(l,i,locked)}</details>`).join('')+'<datalist id="groups">'+C.GROUPS.map(g=>`<option value="${g}">`).join('')+'</datalist>';
 if(locked)$('lines').querySelectorAll('input,select').forEach(e=>e.disabled=true);
}
$('lines').addEventListener('toggle',e=>{const d=e.target;if(!d.open||!d.matches?.('details.line'))return;const lz=d.querySelector(':scope > [data-lazy]');if(!lz)return;const i=+d.dataset.line,l=snapshot.lines[i];if(!l)return;lz.outerHTML=lineBody(l,i,true);d.querySelectorAll('input,select,button').forEach(x=>x.disabled=true);d.querySelector('summary').insertAdjacentHTML('afterend',noteBox(l));},true);
function renderPayments(){
 $('payments').innerHTML=snapshot.payments.map((p,i)=>`<div class="payment" data-payment="${i}"><label>付款节点${input(p.name,'data-pkey="name"')}</label><label>约定应收 RM${input(p.amount,'data-pkey="amount" type="number" min="0.01" step="0.01"')}</label><button class="secondary" data-delete-payment="${i}">移除</button></div>`).join('');
 if(project&&project.state!=='draft')$('payments').querySelectorAll('input,button').forEach(e=>e.disabled=true);
}
function renderWarranty(){
 $('warranty-preview').innerHTML=effectiveSnapshot().lines.map(l=>`<div class="customer-line"><b>${esc(l.id)} · <ai-tr>${esc(l.name)}</ai-tr></b>${(l.warranties||[]).map(w=>`<div class="term"><span><ai-tr>${esc(w.component)}</ai-tr></span><span>${w.years?esc(w.years)+'年':'期限待确认'} · ${project?.accepted_on?'到期 '+esc(C.expires(project.accepted_on,w.years)||'待补充'):'竣工验收后起算'}</span></div><div class="muted"><ai-tr>${esc(w.source)}</ai-tr></div>`).join('')}</div>`).join('');
}
function render(){
 window.RenoWorkspace?.setEditor(true);
 $('editor').hidden=false;$('list').hidden=true;$('back-list').hidden=false;$('new-project').hidden=$('new-package').hidden=true;const locked=project&&project.state!=='draft';
 if(project){$('contract-no').value=project.contract_no;$('customer-name').value=project.customer_name;$('customer-phone').value=project.customer_phone;$('address').value=project.address;$('store').value=project.store_id;}
 for(const id of ['store','contract-no','customer-name','customer-phone','address'])$(id).disabled=!!project;
 $('create').hidden=!!project;$('delete-draft').hidden=!project||project.state!=='draft';$('state').textContent=project?states[project.state]:'未保存';{const x=$('expense-link');if(x){x.hidden=!project||project.state==='draft';if(project)x.href='finance.html?project='+encodeURIComponent(project.id);}}$('revision').textContent=project?'云端版本 '+project.revision:'';
 $('title').textContent=project?project.contract_no:'新建整装订单';
 $('discount').value=snapshot.discount;$('net').value=snapshot.net;$('signed-on').value=snapshot.signed_on||'';
 $('raw').textContent=snapshot.source_text||'暂无提取原文';
 {const wasOpen=$('warnings').querySelector('details')?.open;$('warnings').innerHTML=(snapshot.warnings||[]).length?`<details class="warning" ${wasOpen?'open':''}><summary style="cursor:pointer"><b>导入核对提醒（${snapshot.warnings.length} 条）</b> <span style="font-weight:normal;opacity:.75">点开查看 / 收起</span></summary><ul>`+snapshot.warnings.map(w=>`<li><ai-tr>${esc(w)}</ai-tr></li>`).join('')+'</ul></details>':'';}
 for(const id of ['discount','net','signed-on','add-line','add-material','add-payment','save'])$(id).disabled=!project||locked;
 $('contract-file').disabled=!!locked;$('gen-contract').disabled=!!locked;$('contract-lang').disabled=!!locked;
 $('view-contract').textContent=upload?'预览所选合同PDF':'查看归档合同';
 $('view-contract').disabled=!upload&&!snapshot.contract_path;
 renderConfirmReq();$('split').disabled=!project||!['confirmed','executing'].includes(project.state);
 {const missing=project&&['confirmed','executing'].includes(project.state)?[...new Set((snapshot.lines||[]).map(l=>l.group).filter(Boolean))].filter(g=>!(work||[]).some(w=>w.group_name===g)):[];
  $('split').hidden=!!project&&(work||[]).length>0&&!missing.length;
  $('split').textContent=(work||[]).length&&missing.length?`补生成缺少的子订单（${missing.length} 组：${missing.join('、')}）`:'按确认清单生成子订单';}
 $('accept').disabled=!project||project.state!=='executing'||!['store_manager','regional_manager','general_manager','admin','superadmin'].includes(actor?.role);$('accepted-on').value=project?.accepted_on||'';$('customer-link').disabled=!project||project.state==='draft';$('rotate-link').disabled=!project||!['store_manager','regional_manager','general_manager','admin','superadmin'].includes(actor?.role);
 const canManage=['store_manager','regional_manager','general_manager','admin','superadmin'].includes(actor?.role);
 $('customer-action-help').textContent=!project||project.state==='draft'?'合同确认后，才能发给业主。':project.state==='accepted'?'已竣工验收。点「复制发给业主」，业主可以随时查看清单和质保。':canManage?'竣工验收：全部子单完成后，填验收日期、上传双方签字的验收单，再点「确认竣工验收」。':'竣工验收由店长或上级确认。';
 if(!project||project.state==='draft')RenoFinance.load({sb,project,actor});
 RenoAdditions.render({data:additionData,deductionsTotal:deductionData?.deductions_total,contractDiscount:{discount:Number(snapshot.discount)||0,net:Number(snapshot.net)||0},project,actor,sb,onChange:async()=>{await openProject(project.id);loadList().catch(()=>{});},canSave:()=>!dirty&&!busy&&!RenoDeductions.isDirty()});
 RenoDeductions.render({data:deductionData,project,sb,onChange:async()=>{await openProject(project.id);loadList().catch(()=>{});},canSave:()=>!dirty&&!busy&&!RenoAdditions.isDirty()});
 RenoContractEsign.render({project,sb,isDirty:()=>dirty||!!upload,onChange:async()=>{await openProject(project.id);loadList().catch(()=>{});}}).catch(e=>message(e.message,true));
 renderLines();renderPayments();updateTotals();renderWarranty();renderPackages();
}
// 「确认合同」提交审批（2026-12-23）：店员提交，店长或上级批准（=确认合同）或退回。confirmReq：undefined 还没读到 / false 功能未开通 / null 没提交过
let confirmReq;
const canConfirm=()=>['store_manager','regional_manager','general_manager','admin','superadmin'].includes(actor?.role);
async function loadConfirmReq(id){
 confirmReq=undefined;renderConfirmReq();if(project?.state!=='draft')return;
 let r;try{const {data,error}=await sb.rpc('renovation_confirm_request_view',{p_id:id});if(error)throw error;r=data||null;}catch(e){r=false;}
 if(project?.id===id){confirmReq=r;renderConfirmReq();}
}
function renderConfirmReq(){
 const box=$('confirm-request'),r=confirmReq,mgr=canConfirm(),btn=$('confirm'),draft=project?.state==='draft',wait=draft&&r?.status==='pending';
 btn.textContent=mgr?(wait?'批准：确认合同并锁定版本':'确认合同并锁定版本'):wait?'已提交，等待审批':'提交店长审批';
 btn.disabled=!draft||(wait&&!mgr);
 if(!draft||!r||r.status==='withdrawn'||r.status==='approved'){box.innerHTML='';return;}
 const at=t=>new Date(t).toLocaleString('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'}),note=r.note?`<br>备注：<ai-tr>${esc(r.note)}</ai-tr>`:'';
 box.innerHTML=`<div class="warning" data-status="${esc(r.status)}">`+(wait?`<b>⏳ ${mgr?`${esc(r.requested_name)} 提交了合同，等你审批`:'已提交，等店长或上级审批'}</b><br>${esc(r.requested_name)} · ${at(r.requested_at)}${note}<div class="actions">${mgr?'<button type="button" class="secondary" data-creq="reject">退回修改</button>':'<button type="button" class="secondary" data-creq="withdraw">撤回</button>'}</div>${mgr?'核对清单和合同原件后，勾选上面两项，再点「批准」。':'等待期间如果改了内容，要重新提交。'}`
  :r.status==='rejected'?`<b>↩️ 合同被退回，改好后重新提交</b><br>${esc(r.decided_name||'店长')} · ${at(r.decided_at)}<br>原因：<ai-tr>${esc(r.reason)}</ai-tr>`
  :'<b>提交审批后又改过内容，上次提交已失效，请重新提交</b>')+'</div>';
}
async function confirmRequest(action,data){
 const {data:r,error}=await sb.rpc('renovation_confirm_request',{p_id:project.id,p_revision:project.revision,p_action:action,p_data:data});
 if(error)throw new Error(/function|schema cache/i.test(error.message)&&!/[\u3400-\u9fff]/.test(error.message)?'提交审批功能还没开通，请先联系店长打开本项目核对并确认':error.message);
 confirmReq=r;renderConfirmReq();loadList().catch(()=>{});
}
const confirmTodos=async()=>{try{const {data}=await sb.rpc('renovation_confirm_todos');return data||{};}catch(e){return {};}};
async function loadList(){
 // 列表只要合同总额：只取 snapshot 里的 net，不下载整份合同清单（项目多时省很多流量）
 const [{data,error},todo]=await Promise.all([sb.from('renovation_projects').select('id,contract_no,customer_name,address,state,revision,net:snapshot->net,additions_total,current_total,created_at').order('created_at',{ascending:false}).limit(200),confirmTodos()]);
 if(error)throw new Error('整装档案暂不可用，请联系管理员完成整装功能部署。原商品订单仍可使用。');
 (data||[]).forEach(p=>{if(!p.snapshot)p.snapshot={net:p.net};});
 const wait=new Set(todo.wait||[]),back=new Set(todo.back||[]),label=p=>p.state!=='draft'?'':wait.has(p.id)?'⏳ 合同待审批':back.has(p.id)?'↩️ 合同被退回':'';
 if(data)data.sort((a,b)=>!!label(b)-!!label(a)); // 等审批、被退回的排最前
 $('list').innerHTML=(data||[]).map(p=>`<article class="project" data-project-state="${esc(p.state)}" data-search="${esc([p.contract_no,p.customer_name,p.address].join(' ').toLocaleLowerCase())}"><div class="project-identity"><div class="project-topline"><span class="type renovation">整装主单</span><span class="project-status" data-state="${esc(p.state)}">${esc(label(p)||states[p.state]||p.state)}</span><small>合同 · 履约 · 质保</small></div><h2>${esc(p.contract_no)} · ${esc(p.customer_name)}</h2><p class="project-address">${esc(p.address)}</p></div><div class="project-side"><b class="project-amount"><small>RM</small>${fmt(p.current_total??p.snapshot?.net)}</b><button class="secondary" data-open="${esc(p.id)}">查看项目档案 →</button></div></article>`).join('')||'<div class="empty-state"><span class="empty-symbol" aria-hidden="true">⌂</span><h3>建立第一份整装项目档案</h3><p>点击“新建整装订单”，填写客户资料并归档合同。</p></div>';
 window.RenoWorkspace?.update(data||[]);
}
// 打开项目要读的东西一次全部同时发出；从链接直接打开项目时，和读员工身份同时进行
const fetchProject=id=>Promise.all([sb.from('renovation_projects').select('*').eq('id',id).single(),sb.from('renovation_work_orders').select('*').eq('project_id',id).order('group_name'),sb.from('renovation_audit').select('action,created_at,actor').eq('project_id',id).order('created_at',{ascending:false}).limit(30),sb.rpc('renovation_addition_view',{p_id:id}),sb.rpc('renovation_deduction_view',{p_id:id}),RenoFulfillment.load(sb,id).then(v=>({data:v}),e=>({error:e}))]);
let prefetched=null;
function prefetchProject(id){prefetched={id,main:fetchProject(id),pay:sb.rpc('renovation_payment_view',{p_id:id}),esign:sb.rpc('renovation_contract_esign_view',{p_id:id})};window.__renoPrefetch=prefetched;}
function takePrefetch(id){const p=prefetched;prefetched=null;return p&&p.id===id?p:null;}
async function openProject(id){
 if((dirty||RenoAdditions.isDirty()||RenoDeductions.isDirty())&&!confirm('当前核对内容尚未保存，确定切换项目？'))return;
 const resetScroll=$('editor').hidden||project?.id!==id;
 const pre=takePrefetch(id);
 const [pr,...results]=await (pre?pre.main:fetchProject(id));
 const {data,error}=pr;if(error)throw error;
 project=data;snapshot=Object.assign(blank(),data.snapshot);if(notesFor!==data.id)loadNotes(data.id).catch(()=>{});draftPaymentWeights=snapshot.payments.map(p=>Number(p.amount)||0);dirty=false;upload=null;$('signed').checked=false;$('reviewed').checked=false;
 for(const r of results)if(r.error)throw r.error;
 work=results[0].data;additionData=results[2].data;deductionData=results[3].data;render();loadConfirmReq(id);
 const tracking=results[4].data;scheduleTracking=tracking;
 if(window.RenoSchedule)RenoSchedule.render($('schedule'),scheduleData());
 $('work-orders').innerHTML=RenoWorkView.render(work,effectiveSnapshot(),project.state==='accepted',tracking,{lazy:true,open:openCards(),manager:['store_manager','regional_manager','general_manager','admin','superadmin'].includes(actor?.role)});
 if(project.state==='accepted')$('work-orders').querySelectorAll('input,select').forEach(e=>e.disabled=true);
 const actionNames={confirm_submit:'提交合同审批',confirm_withdraw:'撤回合同审批',confirm_reject:'退回合同审批',fulfillment_request_signature:'发起业主签名',fulfillment_customer_signed:'业主签名确认',fulfillment_void_signature:'撤销确认单',fulfillment_submit_paper:'提交纸质确认单',fulfillment_review_paper:'审核纸质确认单',fulfillment_place_order:'下单',fulfillment_legacy_order:'登记上线前已下单',fulfillment_correct_batch:'更正下单记录',fulfillment_arrive:'登记到货',fulfillment_schedule:'施工排期',fulfillment_start_work:'开工',fulfillment_finish:'登记完成',fulfillment_flag_issue:'标记问题',fulfillment_resolve_issue:'解决问题',handover:'项目交接',follower_set:'转给跟单员',follower_end:'收回跟单',save:'保存合同核对版本',confirm:'确认并锁定合同',split:'生成子订单',work:'更新履约进度',accept:'确认竣工验收',rotate_link:'撤销旧客户链接',payment_add:'登记实际收退款',payment_verify:'核对现金到账',payment_void:'作废收退款记录',payment_set_date:'财务更正收款日期',payment_assign:'调整收退款所属期数',addition_add:'新增工项／材料',addition_void:'撤销增项',addition_customer_signed:'客户电子签署新增单',deduction_add:'登记原合同减项',deduction_void:'撤销待签减项',deduction_customer_signed:'客户电子签署减项',line_note:'修改清单备注',installments_final_ratio_corrected:'更正各期金额（尾款按总额比例）'};
 $('audit').innerHTML=results[1].data.map(a=>`<p>${esc(new Date(a.created_at).toLocaleString())} · ${esc(actionNames[a.action]||a.action)}</p>`).join('')||'<p>尚无操作记录</p>';
 await RenoFinance.load({sb,project,actor,onChange:async()=>{await openProject(id);loadList().catch(()=>{});},canSave:()=>!dirty&&!busy&&!RenoAdditions.isDirty()&&!RenoDeductions.isDirty()});
 window.RenoSiteStaff?.load({sb,project,actor}).catch(()=>{});
 window.RenoFollow?.load({sb,project}).catch(()=>{});
 window.RenoDesign?.load({sb,project,actor}).catch(()=>{});
 history.replaceState(null,'','#'+id);message('已读取云端项目，版本 '+project.revision);
 if(resetScroll)window.scrollTo(0,0);
}
// 子单 / 施工计划里的操作只影响项目版本、子单和跟踪表：只重读这三样再重画这两块，不重读整个项目（快很多）
// 重画子单时，刚才打开的子单保持打开、内容照常画出
const openCards=()=>new Set([...document.querySelectorAll('#work-orders details.work[open][data-wid]')].map(d=>d.dataset.wid));
async function refreshWork(id){
 const [pr,wo,tr]=await Promise.all([sb.from('renovation_projects').select('*').eq('id',id).single(),sb.from('renovation_work_orders').select('*').eq('project_id',id).order('group_name'),RenoFulfillment.load(sb,id).then(v=>({data:v}),e=>({error:e}))]);
 for(const r of [pr,wo,tr])if(r.error)throw r.error;
 if(project?.id!==id)return;
 project=pr.data;work=wo.data;scheduleTracking=tr.data;
 if(window.RenoSchedule)RenoSchedule.render($('schedule'),scheduleData());
 $('work-orders').innerHTML=RenoWorkView.render(work,effectiveSnapshot(),project.state==='accepted',tr.data,{lazy:true,open:openCards(),manager:['store_manager','regional_manager','general_manager','admin','superadmin'].includes(actor?.role)});
 if(project.state==='accepted')$('work-orders').querySelectorAll('input,select').forEach(e=>e.disabled=true);
}
async function archive(file,kind='contract'){
 if(!project)throw new Error('请先补齐客户资料并保存项目草稿，再归档文件');
 if(!file||file.size>20*1024*1024||file.type!=='application/pdf')throw new Error('请选择20MB以内的PDF文件');
 const path=`${project.id}/${kind}-${crypto.randomUUID()}.pdf`;
 const {error}=await sb.storage.from('renovation-contracts').upload(path,file,{contentType:'application/pdf',upsert:false});if(error)throw error;return path;
}
async function parsePDF(file){
 const pdfjs=await import('https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/legacy/build/pdf.min.mjs');
 pdfjs.GlobalWorkerOptions.workerSrc='https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/legacy/build/pdf.worker.min.mjs';
 const buffer=await file.arrayBuffer();
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',buffer))).map(n=>n.toString(16).padStart(2,'0')).join('');
 // Read the reviewed copy before pdf.js takes ownership of the buffer.
 const verified=window.RenoVerifiedContracts?.[hash];
 const reviewed=verified?(verified.sealed?await unseal(verified.sealed,buffer):structuredClone(verified)):null;
 const doc=await pdfjs.getDocument({data:buffer,isEvalSupported:false}).promise;
 try{if(doc.numPages>100)throw new Error('合同超过100页，请拆分后核对');const pages=[];
 for(let i=1;i<=doc.numPages;i++){const p=await doc.getPage(i),v=p.getViewport({scale:1}),content=await p.getTextContent();pages.push(content.items.filter(t=>t.str?.trim()).map(t=>({text:t.str,x:t.transform[4]*595.276/v.width,y:v.height-t.transform[5],page:i})));}
 if(reviewed)return {...reviewed,source_text:pages.flat().map(t=>t.text).join(' ')};
 return C.extract(pages,{trustedTemplate:hash==='29268b3341f26213a1ad5bd7f7e4f3f083ee97b2c96f7eedf67ec3394ee87dca'});
 }finally{await doc.destroy();}
}
// Reviewed copies holding owner details are published sealed: the key derives from the PDF bytes, so only someone holding the original contract can read them.
async function unseal(sealed,buffer){
 const prefix=new TextEncoder().encode('houzy-verified-contract-key\n'),both=new Uint8Array(prefix.length+buffer.byteLength);
 both.set(prefix);both.set(new Uint8Array(buffer),prefix.length);
 const key=await crypto.subtle.importKey('raw',await crypto.subtle.digest('SHA-256',both),'AES-GCM',false,['decrypt']);
 const bytes=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
 return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes(sealed.iv)},key,bytes(sealed.data))));
}
// 报价器「转整装订单」：报价页把方案清单存在本机，这里预填客户资料和合同清单（还没存进系统，员工补合同编号后保存）
let autoContract=false;
function fromQuote(){
 let x=null;try{x=JSON.parse(localStorage.getItem('houzy-quote-to-reno')||'null');}catch(e){}
 if(!x?.snapshot?.lines?.length||Date.now()-x.at>864e5){message('没有找到刚转过来的报价，请回报价器重新点「转整装订单」。',true);return;}
 const i=x.info||{};$('customer-name').value=i.name||'';$('address').value=i.address||'';
 const ph=String(i.phone||'').trim();$('customer-phone').value=ph.startsWith('+')?ph:(C.normalizePhone(ph,'60')?'+'+C.normalizePhone(ph,'60'):ph);
 autoContract=!!x.contract;if(x.lang==='en')$('contract-lang').value='en';if(!$('contract-no').value.trim()){const d=new Date(),p2=n=>String(n).padStart(2,'0');$('contract-no').value=`HZ-RC-${d.getFullYear()}${p2(d.getMonth()+1)}${p2(d.getDate())}-${String(i.phone||'').replace(/\D/g,'').slice(-4)||'0000'}`;}snapshot=Object.assign(blank(),x.snapshot);draftPaymentWeights=snapshot.payments.map(p=>Number(p.amount)||0);dirty=true;render();
 try{localStorage.removeItem('houzy-quote-to-reno');}catch(e){}
 message((x.contract?'【生成电子合同】':'')+`已从报价「${x.snapshot.from_quote?.plan||''}」带入 ${snapshot.lines.length} 项，合同价 RM ${fmt(snapshot.net)}。请选门店、填合同编号，点「保存项目草稿」；再点「按清单生成电子合同」，发给业主在线签名（纸质已签的合同也可以直接上传）。`);
}
// 按套餐开单：选公寓或排屋的套餐，清单、价钱、付款计划一次带入；之后和报价器转来的一样，存草稿就自动出电子合同
RenoPackages.bind($('package-order'));
const renderPackages=()=>RenoPackages.render({el:$('package-order'),sb,visible:!project&&(!snapshot.lines.length||!!snapshot.from_quote?.package&&!snapshot.from_quote.quoter),picked:snapshot.from_quote?.package?snapshot.from_quote:null,net:snapshot.net,onPick:s=>{
 if(snapshot.lines.length&&!confirm('会换掉现在带入的清单和付款计划，继续？'))return false;
 snapshot=Object.assign(blank(),s);draftPaymentWeights=snapshot.payments.map(p=>Number(p.amount)||0);dirty=true;autoContract=true;
 render();autoNo();
 message(`已带入「${s.from_quote.plan}」${s.lines.length} 项，合同价 RM ${fmt(s.net)}。填好客户资料，点「保存项目草稿」，电子合同会自动出来。`);$('project-information').scrollIntoView({behavior:'smooth',block:'start'});
}});
// 套餐开单时合同编号照报价器的写法自动填；自己改过就不动
function autoNo(){const x=$('contract-no');if(project||!snapshot.from_quote?.package||(x.value.trim()&&x.value!==x.dataset.auto))return;const n=$('customer-phone').value.replace(/\D/g,'').slice(-4);if(n.length<4)return;const d=new Date(),p2=v=>String(v).padStart(2,'0');x.value=x.dataset.auto=`HZ-RC-${d.getFullYear()}${p2(d.getMonth()+1)}${p2(d.getDate())}-${n}`;}
$('customer-phone').addEventListener('change',autoNo);
$('new-package').onclick=()=>{$('new-project').click();if(!$('editor').hidden)$('package-order').scrollIntoView({behavior:'smooth',block:'start'});};
function reset(){RenoPackages.clear();confirmReq=undefined;RenoAdditions.clear();RenoDeductions.clear();additionData=null;deductionData=null;draftPaymentWeights=[];project=null;snapshot=blank();dirty=false;upload=null;work=[];for(const id of ['contract-no','customer-name','customer-phone','address','signed-on','contract-file'])$(id).value='';$('signed').checked=$('reviewed').checked=false;$('work-orders').innerHTML='';$('audit').innerHTML='';history.replaceState(null,'',location.pathname);render();}
window.addEventListener('beforeunload',e=>{if(dirty||RenoAdditions.isDirty()||RenoDeductions.isDirty()){e.preventDefault();e.returnValue='';}});
$('back-list').onclick=()=>guarded(async()=>{
 if((dirty||RenoAdditions.isDirty()||RenoDeductions.isDirty())&&!confirm('当前核对内容尚未保存，确定返回主订单列表？'))return;
 await loadList();dirty=false;$('editor').hidden=true;$('list').hidden=false;
 $('back-list').hidden=true;$('new-project').hidden=$('new-package').hidden=false;$('title').textContent='整装主订单';window.RenoWorkspace?.setEditor(false);
 history.replaceState(null,'',location.pathname);message('每个项目只显示一张整装主单；点开后查看合同、清单与履约子单。');window.scrollTo(0,0);
});
$('list').onclick=e=>{const b=e.target.closest('[data-open]');if(b)guarded(()=>openProject(b.dataset.open));};
$('new-project').onclick=()=>{if((dirty||RenoAdditions.isDirty()||RenoDeductions.isDirty())&&!confirm('当前核对内容尚未保存，确定离开？'))return;reset();};
// 删除草稿：只有合同草稿能删（数据库再检查一次：业主签过名、有收款支出等记录的不删）
$('delete-draft').onclick=()=>guarded(async()=>{
 if(!project||project.state!=='draft')throw new Error('只有合同草稿可以删除');
 if(!confirm(`确定删除草稿「${project.contract_no} · ${project.customer_name}」？\n删除后在订单列表里看不到；已发出的签署链接也会失效。`))return;
 const {error}=await sb.rpc('renovation_delete_draft',{p_id:project.id});
 if(error)throw new Error(/renovation_delete_draft|function/i.test(error.message)&&!/[\u3400-\u9fff]/.test(error.message)?'删除功能还没开通：需要先在数据库运行 renovation_delete_draft_migration.sql':error.message);
 dirty=false;RenoAdditions.clear?.();RenoDeductions.clear?.();
 await loadList();reset();$('editor').hidden=true;$('list').hidden=false;$('back-list').hidden=true;$('new-project').hidden=$('new-package').hidden=false;$('title').textContent='整装主订单';window.RenoWorkspace?.setEditor(false);
 message('草稿已删除。');window.scrollTo(0,0);
});
$('create').onclick=()=>guarded(async()=>{
 if(project)return;const p={store_id:$('store').value,contract_no:$('contract-no').value.trim(),customer_name:$('customer-name').value.trim(),customer_phone:$('customer-phone').value.trim(),address:$('address').value.trim()};
 if(Object.values(p).some(x=>!x))throw new Error('请补齐门店、合同编号、姓名、电话和施工地址');
 const phone=C.normalizePhone(p.customer_phone)||(/^\s*0/.test(p.customer_phone)?C.normalizePhone(p.customer_phone,'60'):null);if(!phone)throw new Error('请填写含国家区号的完整客户手机号，例如+60101234567');p.customer_phone=phone;
 // Retain UUID for safe retry if the response is lost.
 const key=JSON.stringify(p);let id=sessionStorage.getItem('reno-create-'+key);if(!id){id=crypto.randomUUID();sessionStorage.setItem('reno-create-'+key,id);}
 const {data,error}=await sb.rpc('renovation_command',{p_id:id,p_revision:0,p_action:'create',p_data:p});if(error)throw error;
 project=data;render();history.replaceState(null,'','#'+project.id);await loadList();
 if(autoContract&&snapshot.from_quote){autoContract=false;setTimeout(()=>$('gen-contract').click(),0);return;}
 message(upload?'项目草稿已保存，已选择的合同与清单已保留；请核对后点击“保存核对版本”归档。':'项目草稿已保存，可以选择合同PDF。');
},'create-message');
$('contract-file').onchange=()=>guarded(async()=>{
 const file=$('contract-file').files[0];if(!file)return;
 if(file.size>20*1024*1024||!(/\.pdf$/i.test(file.name)))throw new Error('请选择20MB以内的PDF合同');
 // 报价转入的清单已经核对过金额：上传的签署合同只归档，不再读 PDF 覆盖清单
 if(snapshot.from_quote){upload=file;dirty=true;render();message('签署合同已选好。核对清单和付款计划后，点「保存核对版本」归档。');return;}
 message('正在读取PDF文字与表格…');const {customer_name,customer_phone,...parsed}=await parsePDF(file);
 if(project&&parsed.contract_no&&parsed.contract_no!==project.contract_no)throw new Error('合同编号与当前项目不一致，请先核对，不会导入到其他项目');
 if(snapshot.lines.length&&!confirm('导入将替换尚未锁定的清单，是否继续？'))return;
 if(!project){if(parsed.contract_no)$('contract-no').value=parsed.contract_no;if(parsed.address&&!$('address').value.trim())$('address').value=parsed.address;
  // Owner details only prefill the project fields; they are not copied into the contract snapshot.
  if(customer_name&&!$('customer-name').value.trim())$('customer-name').value=customer_name;if(customer_phone&&!$('customer-phone').value.trim())$('customer-phone').value=customer_phone;}
 upload=file;snapshot={...parsed,contract_path:''};draftPaymentWeights=snapshot.payments.map(p=>Number(p.amount)||0);dirty=true;render();message(`已提取${snapshot.lines.length}项。请核对原文、付款计划及质保，尚未归档或派工。`);
});
// 按清单一键生成未签名电子合同 PDF：生成后直接保存核对版本，员工再点「发起业主电子签署」
$('gen-contract').onclick=()=>{const b=$('gen-contract'),label=b.textContent;b.disabled=true;b.textContent='正在生成合同，请稍候（约 10 秒）…';$('gen-status').scrollIntoView({behavior:'smooth',block:'center'});guarded(async()=>{
 if(!project)throw new Error('请先填门店、合同编号、客户资料，点「保存项目草稿」');
 if(project.state!=='draft')throw new Error('合同已确认锁定，不能再生成');
 if(snapshot.contract_path&&!confirm('这个项目已经有合同PDF，用清单重新生成并替换？（已发起的签署链接会作废）'))return;
 if(!snapshot.lines?.length)throw new Error('这个项目还没有工程清单，生成不了合同。请回报价器 ⑤ 报价单，点「📝 生成电子合同」重新转过来（报价总额不能是 RM 0）。');
 const result=updateTotals();if(result.errors.length)throw new Error(result.errors.join('；'));
 if($('contract-lang').value==='en'){
  const miss=await RenoContractGen.missing(snapshot),box=$('contract-en-names');
  if(miss.length){
   box.hidden=false;box.innerHTML=`<p><b>纯英文合同：下面 ${miss.length} 个项目没有现成英文，请填英文名称</b>（已填建议，可改；填过的以后自动带出）</p>${miss.map((m,i)=>`<label>${esc(m.zh)}<input data-en-name="${i}" value="${esc(m.guess)}" maxlength="160"></label>`).join('')}<button type="button" data-en-save>保存英文名并生成合同</button>`;
   box.querySelector('[data-en-save]').onclick=()=>{const map={};let empty=false;box.querySelectorAll('[data-en-name]').forEach(x=>{const v=x.value.trim();if(!v)empty=true;map[miss[+x.dataset.enName].zh]=v;});if(empty){message('每个项目都要填英文名称',true);return;}RenoContractGen.remember(map);box.hidden=true;box.innerHTML='';$('gen-contract').click();};
   box.scrollIntoView({behavior:'smooth',block:'center'});
   message(`还有 ${miss.length} 个项目要填英文名称，填好后点「保存英文名并生成合同」。`,true);return;
  }
 }
 message('正在生成电子合同…');
 upload=await RenoContractGen.build({contract_no:project.contract_no,customer_name:project.customer_name,customer_phone:project.customer_phone,address:project.address},snapshot,$('contract-lang').value);
 snapshot.contract_path=await archive(upload);upload=null;
 await rpc('save',snapshot);dirty=false;await openProject(project.id);await loadList();
 message('电子合同已生成并保存。可点「查看归档合同」核对，再点下方「发起业主电子签署」，把链接发给业主签名。');
 document.getElementById('contract-esign')?.scrollIntoView({behavior:'smooth',block:'center'});
},'gen-status').finally(()=>{b.textContent=label;b.disabled=!!project&&project.state!=='draft';});};
$('lines').oninput=e=>{if(e.target.matches?.('[data-note]'))return;const a=e.target.closest('[data-line]');if(!a||project?.state!=='draft')return;const l=snapshot.lines[+a.dataset.line],w=e.target.closest('[data-warranty]');if(w&&e.target.dataset.wkey){const k=e.target.dataset.wkey;l.warranties[+w.dataset.warranty][k]=k==='years'?(e.target.value===''?null:Number(e.target.value)):e.target.value;if(k==='component')delete l.warranties[+w.dataset.warranty].en;}else if(e.target.dataset.key){const k=e.target.dataset.key;l[k]=['qty','rate','page'].includes(k)?Number(e.target.value):e.target.value;if(k==='name')delete l.en;if(k==='spec')delete l.spec_en;if(k==='group')delete l.group_en;a.querySelector('[data-amount]').textContent=fmt(l.qty*l.rate);}dirty=true;updateTotals(true);};
$('lines').addEventListener('click',async e=>{const b=e.target.closest('[data-note-save]');if(!b||!project)return;e.preventDefault();
 const box=b.closest('.line-note'),ta=box.querySelector('[data-note]'),msg=box.querySelector('[data-note-msg]'),id=b.dataset.noteSave,v=ta.value.trim();
 b.disabled=true;msg.textContent='正在保存…';
 try{const {error}=await sb.rpc('renovation_line_note_set',{p_project:project.id,p_line:id,p_note:v});if(error)throw new Error(/function|schema cache/i.test(error.message)?'备注功能还没开通：需要先在数据库运行 renovation_line_notes_migration.sql':error.message);
  if(v)notes[id]=v;else delete notes[id];msg.textContent=v?'已保存 ✓':'已删除备注';
  const sum=b.closest('details')?.querySelector('summary');if(sum){sum.querySelector('[data-note-preview]')?.remove();if(v)sum.insertAdjacentHTML('beforeend',`<span data-note-preview style="display:block;color:#8a5a00;font-size:.9em;white-space:pre-wrap">📝 ${esc(v)}</span>`);}
 }catch(err){msg.textContent=err.message||'保存失败';}finally{b.disabled=false;}
});
$('lines').onclick=e=>{if(project?.state!=='draft')return;const b=e.target.closest('button');if(!b)return;const line=b.closest('[data-line]'),i=Number(line?.dataset.line);if(b.dataset.delete!==undefined)snapshot.lines.splice(i,1);else if(b.dataset.addWarranty!==undefined)snapshot.lines[i].warranties.push({component:'',years:null,source:''});else if(b.dataset.deleteWarranty!==undefined)snapshot.lines[i].warranties.splice(+b.dataset.deleteWarranty,1);else return;dirty=true;renderLines();updateTotals(true);};
function addDraftLine(kind='work'){snapshot.lines.push({id:'M-'+crypto.randomUUID().slice(0,8),name:'',spec:'',qty:1,unit:'lot',rate:0,kind,group:kind==='stock'?'新增材料':'新增工项',warranties:[{component:'质保待核对',years:null,source:'待补充合同条款'}]});dirty=true;renderLines();updateTotals(true);}
$('add-line').onclick=()=>addDraftLine('work');$('add-material').onclick=()=>addDraftLine('stock');
for(const [id,key] of [['discount','discount'],['net','net'],['signed-on','signed_on']])$(id).oninput=()=>{snapshot[key]=id==='signed-on'?$(id).value:Number($(id).value);dirty=true;updateTotals(id==='discount');};
$('payments').oninput=e=>{const r=e.target.closest('[data-payment]');if(!r)return;const k=e.target.dataset.pkey;if(k){const p=snapshot.payments[+r.dataset.payment];p[k]=k==='amount'?Number(e.target.value):e.target.value;if(k==='name')delete p.en;dirty=true;draftPaymentWeights=snapshot.payments.map(p=>Number(p.amount)||0);}};
$('payments').onclick=e=>{const i=e.target.dataset.deletePayment;if(i!==undefined){snapshot.payments.splice(+i,1);dirty=true;draftPaymentWeights=snapshot.payments.map(p=>Number(p.amount)||0);renderPayments();}};
$('add-payment').onclick=()=>{snapshot.payments.push({name:'',amount:0});dirty=true;draftPaymentWeights=snapshot.payments.map(p=>Number(p.amount)||0);renderPayments();};
$('save').onclick=()=>guarded(async()=>{
 if(!project)throw new Error('请先保存项目草稿');const result=updateTotals();if(result.errors.length)throw new Error(result.errors.join('；'));
 if(upload){snapshot.contract_path=await archive(upload);upload=null;}
 if(!snapshot.contract_path)throw new Error('请上传对应合同PDF原件');
 await rpc('save',snapshot);dirty=false;await openProject(project.id);await loadList();message('合同原件和核对版本已保存；确认签署前仍是草稿。');
});
$('confirm').onclick=()=>guarded(async()=>{
 if(dirty||!project?.snapshot?.lines?.length)throw new Error('合同尚未保存归档，请先点击上方“保存核对版本”，成功后再确认合同');
 const esign=RenoContractEsign.active();
 if(!esign&&!snapshot.signed_on)throw new Error('请先填写签约日期并保存核对版本，再确认合同');
 if(!$('signed').checked||!$('reviewed').checked)throw new Error('请完成签署及清单核对确认');
 if(!canConfirm()){
  const note=prompt('提交后由店长或上级审批，批准后合同锁定。\n要给店长的备注（可以不填）：','');if(note===null)return;
  await confirmRequest('submit',{signed:true,reviewed:true,note:note.trim()});message('已提交审批。店长批准或退回后，这里会显示结果。');return;
 }
 if(!confirm(esign?'将把业主签名和您的会签附到合同PDF末尾归档，并锁定合同清单与质保；后续不得直接覆盖，确定？':'确认后锁定合同清单与质保；后续不得直接覆盖，确定？'))return;
 // Countersigning bumps the project revision; reload it before the existing confirm command.
 if(await RenoContractEsign.beforeConfirm({project,sb})){const {data,error}=await sb.from('renovation_projects').select('revision').eq('id',project.id).single();if(error)throw error;project.revision=data.revision;}
 await rpc('confirm',{signed:true,reviewed:true});await openProject(project.id);await loadList();
});
$('confirm-request').onclick=e=>{const a=e.target.closest('[data-creq]')?.dataset.creq;if(!a||!project)return;guarded(async()=>{
 if(a==='withdraw'){if(!confirm('撤回这次提交？撤回后可以修改，再重新提交。'))return;await confirmRequest('withdraw',{});message('已撤回。');return;}
 const reason=prompt('退回原因（提交的人会看到）：','');if(reason===null)return;if(!reason.trim())throw new Error('请写退回原因');
 await confirmRequest('reject',{reason:reason.trim()});message('已退回，提交的人会看到原因。');
});};
$('split').onclick=()=>guarded(async()=>{await rpc('split',{});await openProject(project.id);await loadList();message('子订单已生成，未增加客户应收。');});
$('work-orders').onclick=e=>guarded(async()=>{const b=e.target.closest('[data-work]');if(!b)return;const i=+b.dataset.work;await rpc('work',{id:work[i].id,assignee:$('assignee-'+i).value,status:$('assignee-'+i).value.trim()?'assigned':'draft'});await refreshWork(project.id);const c=$('assignee-'+i)?.closest('details.work');if(c)c.open=true;});
$('view-contract').onclick=()=>guarded(async()=>{
 if(!upload&&!snapshot.contract_path)throw new Error('请先选择合同PDF，或打开已有归档合同的项目');
 // Open during the click gesture, before requesting a private storage URL.
 const tab=window.open('about:blank','_blank');
 if(!tab)throw new Error('浏览器拦截了合同窗口，请允许此网站弹出窗口后重试');
 tab.opener=null;
 try{
  if(upload){const url=URL.createObjectURL(upload);tab.location.replace(url);setTimeout(()=>URL.revokeObjectURL(url),300000);message('正在预览所选合同PDF；请点击“保存核对版本”完成归档。');return;}
  const {data,error}=await sb.storage.from('renovation-contracts').createSignedUrl(snapshot.contract_path,120);
  if(error)throw error;
  if(!data?.signedUrl)throw new Error('未能获取合同链接，请重试');
  tab.location.replace(data.signedUrl);message('已打开归档合同PDF。');
 }catch(e){tab.close();throw e;}
});
$('accept').onclick=()=>guarded(async()=>{const date=$('accepted-on').value;if(!date)throw new Error('请填写竣工验收日期');if(!work.length||work.some(w=>w.status!=='done'))throw new Error('先完成全部子订单，再确认竣工验收');const file=$('acceptance-file').files[0];if(!file)throw new Error('请上传双方竣工验收凭证');if(!confirm('确认验收凭证和日期无误，并按合同启动质保？')){message('已取消竣工验收，项目状态未改变。');return;}const path=await archive(file,'acceptance');await rpc('accept',{accepted_on:date,acceptance_path:path});await openProject(project.id);await loadList();message('竣工验收已保存，质保已按验收日期起算。');},'customer-action-message');
// 发给业主只要一段话：直接点的链接 + 链接打不开时用手机号查询的方法
$('customer-link').onclick=()=>guarded(async()=>{if(!project||project.state==='draft')throw new Error('先确认合同');const url=new URL('renovation-customer.html',location.href);url.hash=project.customer_token;
 const text='HOUZY HOME 整装项目（合同 '+project.contract_no+'）\n点开查看清单、施工进度和质保：\n'+url.href+'\n\n链接打不开时：打开 https://houzyhome.com/portal/customer.html ，输入登记手机号 +'+project.customer_phone+' 查询。';
 await copyCustomerText(text,'已复制，直接粘贴发给业主（微信 / WhatsApp）。');},'customer-action-message');
$('rotate-link').onclick=()=>guarded(async()=>{if(!project)throw new Error('请先打开项目');if(!confirm('作废后，旧链接马上打不开；业主用登记手机号查询可以拿到新链接。确定作废？')){message('已取消，旧链接仍然有效。');return;}const {error}=await sb.rpc('renovation_rotate_link',{p_id:project.id,p_revision:project.revision});if(error)throw error;await openProject(project.id);message('旧链接已作废。请点「复制发给业主」，把新链接重新发给业主。');},'customer-action-message');
$('export').onclick=()=>guarded(async()=>{if(!snapshot.lines.length)throw new Error('请先上传合同或填写工程清单');RenoExport.download(project,effectiveSnapshot());message('已导出Excel核对清单，包含当前页面的核对内容；导出不会保存或归档项目。');});
$('print-checklist').onclick=()=>guarded(async()=>{if(!snapshot.lines.length)throw new Error('请先上传合同或填写工程清单');RenoExport.print(project,effectiveSnapshot());});
(async()=>{try{
 if(!window.supabase)throw new Error('登录组件加载失败，请刷新或检查网络');
 sb=supabase.createClient('https://csabbxiijzghooppayae.supabase.co','sb_publishable__9KY2RRSxb1excfVxBTH_Q_5HtFWxmH');
 const {data:{session},error}=await sb.auth.getSession();if(error)throw error;if(!session){location.replace('login.html?next=renovation.html');return;}
 {const h=location.hash.slice(1);if(/^[0-9a-f-]{36}$/i.test(h))prefetchProject(h);}
 const [result,sr]=await Promise.all([sb.rpc('get_my_profile'),sb.from('stores').select('id,name').eq('active',true)]);
 if(result.error||!result.data)throw new Error('无法读取员工身份');actor=result.data;
 if(!['staff','store_manager','regional_manager','general_manager','admin','superadmin'].includes(actor.role)&&!(actor.extra_roles||[]).includes('staff'))throw new Error('此入口仅供门店员工及管理人员使用');
 if(sr.error)throw sr.error;stores=sr.data;
 $('store').innerHTML=stores.map(s=>`<option value="${s.id}">${esc(s.name)}</option>`).join('');if(actor.store_id)$('store').value=actor.store_id;
 if(window.RenoSchedule)RenoSchedule.crewAdmin($('crew-admin'),{sb,manager:()=>['store_manager','regional_manager','general_manager','admin','superadmin'].includes(actor?.role)});
 if(window.RenoSchedule)RenoSchedule.bind($('schedule'),{sb,data:scheduleData,onChange:async()=>{await refreshWork(project.id);},message:(m,err)=>message(m,err)});
 window.RenoSiteStaff?.bind($('site-staff'));
 window.RenoDesign?.bind($('design-files'));
 // 履约子单上方的一行「施工计划」摘要：点了跳到施工计划栏目（不改网址里的项目编号）
 $('plan-summary')?.addEventListener('click',()=>$('project-plan')?.scrollIntoView({behavior:'smooth',block:'start'}));
 RenoFulfillment.bind($('work-orders'),{sb,project:()=>project,onChange:async()=>{await refreshWork(project.id);setTimeout(()=>loadList().catch(()=>{}),1500);},message});
 const refreshHome=async()=>{await RenoFulfillmentHome.load({sb,openProject,refresh:async()=>{await loadList();await refreshHome();}});};
 // 有项目编号时先开项目，列表和待办在后台同时读，不用等
 const id=location.hash.slice(1),qs=new URLSearchParams(location.search),pkg=qs.get('package'),isNew=qs.get('new')==='1'||pkg!==null;
 const listJob=Promise.all([loadList(),refreshHome().catch(e=>message(e.message,true))]);
 // 报价器转过来的清单还没取（例如中途跳过登录页，网址参数丢了）：也自动带入
 const pendingQuote=(()=>{try{const x=JSON.parse(localStorage.getItem('houzy-quote-to-reno')||'null');return !!x?.snapshot?.lines?.length&&Date.now()-x.at<864e5;}catch(e){return false;}})();
 if(isNew||(pendingQuote&&!/^[0-9a-f-]{36}$/i.test(id))){await listJob;reset();message('公寓和排屋可以直接选套餐；其他的请先填客户资料，或选合同PDF。');if(pkg&&!pendingQuote){RenoPackages.preset(...pkg.split('-'));renderPackages();}if(pendingQuote||new URLSearchParams(location.search).get('from')==='quote')fromQuote();return;}
 if(/^[0-9a-f-]{36}$/i.test(id)){await openProject(id);listJob.catch(e=>message(e.message,true));}
 else{await listJob;message('每个项目只显示一张整装主单；点开后查看合同、清单与履约子单。');}
 }catch(e){message(e.message,true);$('new-project').disabled=$('new-package').disabled=true;}
})();
// 客户在自己手机上签了新增单：切回这个页面时自动重新读项目（待签合计、应收总额跟着更新）。
// 有没保存的改动、正在保存或 1 分钟内刚刷新过就不动，免得打断正在填的内容。
let lastAutoRefresh=Date.now();
document.addEventListener('visibilitychange',()=>{
 if(document.visibilityState!=='visible'||!project||project.state==='draft'||busy||dirty||upload)return;
 if(RenoAdditions.isDirty()||RenoDeductions.isDirty()||Date.now()-lastAutoRefresh<60000)return;
 lastAutoRefresh=Date.now();openProject(project.id).catch(()=>{});
});

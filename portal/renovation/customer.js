'use strict';
(async()=>{
 const $=id=>document.getElementById(id),V=RenoFinanceView,E=V.esc,M=V.money;
 const labels=['查看合同','付款进度','增项确认','工程进度','验收质保'];
 const tips=['打开归档合同，核对工程清单、材料规格与双方约定。','付款计划与实际付款分别记录，待核对现金尚未计入已付。','新增单须经客户在专属链接电子签署后才生效。','执行分组状态由门店登记，不代表仓库实时库存或自动派工。','质保在竣工验收确认后起算，期限未知的部件请联系门店核对。'];
 const states={confirmed:'合同已确认',executing:'工程进行中',accepted:'已竣工验收'};
 const params=new URLSearchParams(location.search),uuid=s=>/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s||'');
 const token=location.hash.slice(1);let sb,project,step=uuid(params.get('addition'))&&uuid(params.get('sign'))?2:Math.max(0,labels.indexOf(params.get('section'))),tourTimer=null,tourCountdown=null,tourNextAt=0,refreshTimer=null,refreshBusy=false;
 function stopTour(){clearInterval(tourTimer);clearInterval(tourCountdown);tourTimer=tourCountdown=null;$('customer-tour').textContent='▷ 自动导览';$('customer-tour').setAttribute('aria-pressed','false');if($('customer-tour-status'))$('customer-tour-status').hidden=true;}
 function scrollTourScene(){
  const scene=document.querySelector(`[data-customer-step="${step}"]`),nav=document.querySelector('.journey');
  scene.style.scrollMarginTop=(innerWidth<761?(nav?.getBoundingClientRect().height||0)+16:24)+'px';
  scene.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth',block:'start'});
 }
 function updateTourFeedback(){
  const seconds=Math.max(1,Math.ceil((tourNextAt-Date.now())/1000));
  if($('customer-tour-status'))$('customer-tour-status').hidden=false;
  const label=`正在导览 · ${step+1}/5 ${labels[step]}`;if($('customer-tour-label')&&$('customer-tour-label').textContent!==label)$('customer-tour-label').textContent=label;
  if($('customer-tour-countdown'))$('customer-tour-countdown').textContent=step===4?`${seconds}秒后结束导览`:`${seconds}秒后进入${labels[step+1]}`;
  if($('customer-tour-pause'))$('customer-tour-pause').textContent='暂停';
 }
 function advanceTour(){
  if(document.hidden||RenoAdditionSigning.isDirty()||RenoAdditionSigning.isBusy()){stopTour();return;}
  if(step===4){stopTour();if($('customer-tour-status'))$('customer-tour-status').hidden=false;if($('customer-tour-label'))$('customer-tour-label').textContent='五个章节已导览完成';if($('customer-tour-countdown'))$('customer-tour-countdown').textContent='可自由切换章节继续查看';if($('customer-tour-pause'))$('customer-tour-pause').textContent='关闭';return;}
  selectStep(step+1);tourNextAt=Date.now()+6000;updateTourFeedback();scrollTourScene();
 }
 function selectStep(index,manual=false){
  if(manual)stopTour();step=index;
  document.querySelectorAll('[data-customer-step]').forEach(el=>el.hidden=Number(el.dataset.customerStep)!==step);
  document.querySelectorAll('#customer-journey [data-step]').forEach(el=>{if(Number(el.dataset.step)===step)el.setAttribute('aria-current','step');else el.removeAttribute('aria-current');});
  $('customer-step-counter').textContent=String(step+1).padStart(2,'0')+' / 05';$('customer-scene-progress').textContent=`第 ${step+1} 项 · ${labels[step]}`;$('customer-guide-text').textContent=tips[step];$('customer-next').textContent=step===4?'返回合同 →':'查看下一项 →';
  const url=new URL(location.href);url.searchParams.set('section',labels[step]);history.replaceState(null,'',url);
  const scene=document.querySelector(`[data-customer-step="${step}"]`);scene.classList.remove('enter');void scene.offsetWidth;scene.classList.add('enter');
  window.dispatchEvent(new Event('reno:customer-step'));
  if(manual&&innerWidth<761)$('customer-workspace').scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth',block:'start'});
 }
 function renderProject(p){
  const detailsOpen=$('customer-checklist')?.open;
  $('project-status').textContent=states[p.state]||'待门店确认';$('contract-number').textContent=p.contract_no;
  $('project').innerHTML=`<div><span class="project-type">整装项目</span><h2>${E(p.contract_no)}</h2><p>${E(p.address)}</p></div><div class="project-total"><span>${Number(p.additions_total)>0||Number(p.deductions_total)>0?'项目当前应收总额':'合同金额'}</span><strong>${M(p.net)}</strong>${Number(p.additions_total)>0||Number(p.deductions_total)>0?`<small>原合同 ${M(p.original_net)} ＋ 增项 ${M(p.additions_total)} － 减项 ${M(p.deductions_total)}</small>`:''}</div>`;
  const lines=Array.isArray(p.lines)?p.lines:[];
  $('lines').innerHTML=`<details id="customer-checklist" ${detailsOpen?'open':''}><summary>我的工程与产品清单 <span class="muted">（${lines.length}项，点击展开）</span></summary>${lines.map(l=>`<article class="customer-line"><h3>${E(l.id)} · ${E(l.name)} ${l.gift?'<span class="type renovation">赠送</span>':''}</h3><p>${E(l.spec||'')} · ${E(l.qty)} ${E(l.unit)}</p></article>`).join('')||'<p>暂无可显示清单，请联系门店核对。</p>'}</details>${(p.deductions||[]).length?`<details><summary>已签原合同减项（${p.deductions.length}项）</summary>${p.deductions.map(d=>`<article class="customer-line"><h3>#${E(d.line_id)} · ${E(d.line_name)}</h3><p>${d.partial?`部分减项：原项 ${M(d.line_amount)}，减少 ${M(d.original_amount)}`:`原清单 ${M(d.original_amount)}`} · 折后减少 ${M(d.discount_credit)}</p><p>原因：${E(d.reason)}</p><p>签署人：${E(d.signer_name)} · ${E(new Date(d.signed_at).toLocaleString('zh-CN'))}</p><p class="mini-note">签署凭据：${E(d.signature_hash)}</p></article>`).join('')}</details>`:''}`;
  $('lines').hidden=false;
  const today=new Date().toLocaleDateString('en-CA',{timeZone:'Asia/Kuala_Lumpur'});
  $('acceptance-status').innerHTML=p.accepted_on?`<div class="callout positive">✓ 竣工验收日期：${E(p.accepted_on)}。以下按部件及合同条款查看质保。</div>`:'<div class="callout">尚未确认竣工验收，以下合同约定质保尚未起算。</div>';
  const opened=new Set([...$('warranty-lines').querySelectorAll('details[open]')].map(el=>el.dataset.line));
  $('warranty-lines').innerHTML=lines.map((l,i)=>`<details class="warranty-card" data-line="${E(l.id??i)}" ${opened.has(String(l.id??i))?'open':''}><summary>${E(l.id)} · ${E(l.name)}</summary>${(l.warranties||[]).map(w=>{
   const end=RenoCore.expires(p.accepted_on,w.years);
   return `<div class="warranty-row"><b>${E(w.component)}</b><span>${w.years?E(w.years)+'年':'期限待确认'} · ${!w.years?'联系HOUZY补充凭证':!p.accepted_on?'竣工验收后起算':`${end<today?'已届满':'质保期内'}，到期日 ${E(end)}`}</span></div><p class="mini-note">依据：${E(w.source||'待补充合同凭证')}</p>`;
  }).join('')||'<p class="mini-note">此项质保范围待确认，请联系HOUZY。</p>'}</details>`).join('')||'<p class="mini-note">暂无部件质保明细，请联系门店核对合同。</p>';
 }
 // 进度表（简版）：门店排好的各分组计划日期和完成进度；还没排期时不显示
 async function loadSchedule(el){
  let rows=[];try{const r=await sb.rpc('renovation_customer_schedule',{p_token:token});if(r.error||!Array.isArray(r.data))return;rows=r.data.filter(x=>x.planned_start&&x.planned_end);}catch(e){return;}
  if(!rows.length||!el.isConnected)return;
  const d=s=>new Date(String(s).slice(0,10)+'T00:00:00Z').getTime(),md=s=>String(s).slice(5,10).replace('-','/');
  const now=d(new Date().toLocaleDateString('en-CA',{timeZone:'Asia/Kuala_Lumpur'}));
  const from=Math.min(...rows.map(x=>d(x.planned_start))),to=Math.max(...rows.map(x=>d(x.planned_end)))+86400000,span=to-from;
  const pct=v=>Math.max(0,Math.min(100,(v-from)/span*100));
  const box=document.createElement('div');box.className='cs-schedule';
  box.innerHTML=`<h3>施工进度计划</h3><p class="mini-note">门店确认的预计计划；每道工序做完会打 ✓。预计完工 <b>${E(md(rows.reduce((m,x)=>x.planned_end>m?x.planned_end:m,'')))}</b>。</p><div class="cs-rows">${rows.map(x=>{const fin=x.total>0&&x.done===x.total,st=fin?'已完成':x.started||x.done?`进行中 ${x.done}/${x.total}`:'未开始';
   return `<div class="cs-row"><div class="cs-name"><strong>${E(x.name)}</strong><small>${E(md(x.planned_start))} – ${E(md(x.planned_end))} · ${E(st)}</small></div><div class="cs-track">${now>=from&&now<=to?`<i class="cs-now" style="left:${pct(now)}%"></i>`:''}<span class="cs-bar ${fin?'done':x.started||x.done?'active':''}" style="left:${pct(d(x.planned_start))}%;width:${Math.max(2,pct(d(x.planned_end)+86400000)-pct(d(x.planned_start)))}%"><span style="width:${x.total?Math.round(100*x.done/x.total):0}%"></span></span></div></div>`;}).join('')}</div>`;
  el.querySelector('.cs-schedule')?.remove();el.prepend(box);
 }
 function renderProgress(data,error){
  const el=$('customer-progress');
  if(error||!data){el.innerHTML='<div class="callout">工程明细暂时无法同步，请刷新档案或联系门店核对；其他已读取资料仍可查看。</div>';return;}
  const work=Array.isArray(data.work_orders)?data.work_orders:[],done=work.filter(w=>w.status==='done').length;
  if(!work.length){el.innerHTML='<div class="callout">门店尚未生成可显示的执行分组，请联系门店了解安排。</div>';return;}
  const status={draft:'待安排',assigned:'已安排',working:'进行中',done:'已完成'};
  el.innerHTML=`<div class="progress-summary"><span>执行分组完成</span><strong>${done} <small>/ ${work.length}</small></strong></div><div class="progress-track" role="progressbar" aria-label="已完成执行分组数量" aria-valuemin="0" aria-valuemax="${work.length}" aria-valuenow="${done}"><span style="width:${done/work.length*100}%"></span></div><p class="mini-note">按已完成分组数量展示，不代表工程量或施工时间占比。</p><div class="execution-list">${work.map(w=>`<article class="execution-item ${w.status==='done'?'done':''}"><span class="execution-icon" aria-hidden="true">${w.status==='done'?'✓':'◷'}</span><div class="execution-copy"><strong>${E(String(w.group_name||'').replace(/^增项-[0-9a-f-]{36} · ?/i,'增项 · '))}</strong><small>${w.updated_at?'最近更新 '+E(new Date(w.updated_at).toLocaleDateString('zh-CN',{timeZone:'Asia/Kuala_Lumpur'})):'等待门店更新'}</small></div><span class="status-badge">${E(status[w.status]||'待门店核对')}</span></article>`).join('')}</div><div class="callout">完成全部执行分组后，仍须单独完成竣工验收，质保才开始起算。</div>`;
  loadSchedule(el);
 }
 // 设计效果图：门店上传的最新版；还没有就不显示
 async function loadDesign(){
  const linkOf=f=>{if(f?.mime!=='text/uri-list')return '';const u=String(f.path||'').slice(42);return /^https?:\/\//i.test(u)?u:'';};
  const box=$('customer-design');let list=[];
  try{const r=await sb.rpc('renovation_customer_design',{p_token:token});if(r.error||!Array.isArray(r.data))return;list=r.data;}catch(e){return;}
  if(!list.length){box.hidden=true;return;}
  const urls={};try{const r=await sb.storage.from('renovation-fulfillment').createSignedUrls(list.filter(f=>f.mime!=='text/uri-list').map(f=>f.path),3600);for(const x of r.data||[])if(x.signedUrl)urls[x.path]=x.signedUrl;}catch(e){}
  box.innerHTML=`<h3>我的设计效果图（${list.length}）</h3><p class="mini-note">门店上传的最新版，改图后会自动更新。点图片看大图。</p><div class="cs-design-grid">${list.map(f=>{const l=linkOf(f),u=l||urls[f.path],img=/^image\//.test(f.mime||'');
   return `<a class="cs-design-item" ${u?`href="${E(u)}" target="_blank" rel="noopener"`:''}>${img&&u?`<img src="${E(u)}" alt="${E(f.title)}" loading="lazy">`:`<span class="cs-design-ico">${l?'🔗':img?'🖼':'PDF'}</span>`}<span>${E(f.title)}</span></a>`;}).join('')}</div>`;
  box.hidden=false;
 }
 function lockUnavailable(text){stopTour();clearInterval(refreshTimer);$('customer-workspace').hidden=true;$('customer-controls').hidden=true;$('customer-guide').hidden=true;$('message').textContent=text;$('message').classList.add('error');}
 try{
  if(!uuid(token))throw new Error('请使用HOUZY发送的完整项目链接，或返回手机号查询。');
  if(!window.supabase)throw new Error('网络组件未加载，请刷新重试。');
  sb=supabase.createClient('https://csabbxiijzghooppayae.supabase.co','sb_publishable__9KY2RRSxb1excfVxBTH_Q_5HtFWxmH',{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
  const initial=await sb.rpc('renovation_customer_view',{p_token:token});
  if(initial.error)throw new Error('暂时无法读取项目，请联系HOUZY核对链接。');
  if(!initial.data)throw new Error('项目尚未确认或链接已失效，请联系HOUZY。');
  project=initial.data;renderProject(project);$('customer-workspace').hidden=false;$('customer-guide').hidden=false;selectStep(step);
  $('message').textContent='项目档案已读取。请按章节查看合同、款项、工程与质保。';
  loadDesign();
  const viewButton=$('view-signed-contract');viewButton.hidden=false;
  viewButton.onclick=async()=>{
   stopTour();if(viewButton.disabled)return;viewButton.disabled=true;$('contract-message').textContent='正在准备临时合同链接…';
   try{
    const {data,error}=await sb.functions.invoke('renovation-contract',{body:{token}});
    if(error||!data?.url)throw new Error(data?.error||'暂时无法打开合同，请稍后重试或联系HOUZY。');
    const target=new URL(data.url);
    if(target.protocol!=='https:'||target.hostname!=='csabbxiijzghooppayae.supabase.co'||!target.pathname.startsWith('/storage/v1/object/sign/renovation-contracts/'))throw new Error('合同链接无效，请联系HOUZY。');
    $('contract-message').textContent='合同链接已准备，有效期2分钟。';location.assign(target.href);
   }catch(e){$('contract-message').textContent=e.message;}finally{viewButton.disabled=false;}
  };
  await RenoAdditionSigning.mount(sb,token);$('customer-finance-panel').hidden=false;
  let statementBusy=false;
  $('customer-payments').addEventListener('click',async e=>{
   const button=e.target.closest('[data-stage-statement]');if(!button||statementBusy)return;
   const stage=Number(button.dataset.stageStatement);if(!Number.isInteger(stage)||stage<1)return;
   stopTour();statementBusy=true;button.disabled=true;
   const oldText=button.textContent;button.textContent='Preparing latest PDF / 正在生成最新付款单…';
   const win=window.RenoInstallmentStatement?.openTab?.();
   try{
    const {data,error}=await sb.rpc('renovation_customer_installment_statement',{p_token:token,p_installment:stage});
    if(error||!data)throw new Error(error?.message||'Unable to read the latest milestone payment / 暂时无法读取本期付款');
    // Fresh project-wide figures for the overview block, read at the same moment as the milestone.
    const view=await sb.rpc('renovation_customer_payment_view',{p_token:token});
    if(view.error||!view.data)throw new Error(view.error?.message||'Unable to read the payment plan / 暂时无法读取付款计划');
    if(data.is_addition){data.addition_number=(view.data.installments||[]).filter(p=>p.is_addition&&Number(p.number)<=stage).length;data.reference=`${data.reference.replace(/-P\d+$/,'')}-A${String(data.addition_number).padStart(2,'0')}`;}
    data.overview=RenoInstallmentStatement.overview(view.data);
    await RenoInstallmentStatement.download(data,window.HOUZY_PDF_COMPANY,win);
    $('payment-sync').textContent=`${data.is_addition?`第 ${data.addition_number} 个增项`:`原合同第 ${stage} 期`}付款单已按最新已确认收款生成。若刚完成付款，请重新下载查看最新状态。`;
   }catch(error){try{win?.close();}catch(e){}$('payment-sync').textContent=error.message||'PDF 下载失败，请刷新后重试。';}
   finally{statementBusy=false;button.disabled=false;button.textContent=oldText;}
  });
  async function refresh(){
   if(refreshBusy)return;refreshBusy=true;$('refresh-payments').disabled=$('refresh-project').disabled=true;
   try{
    const results=await Promise.allSettled([sb.rpc('renovation_customer_view',{p_token:token}),sb.rpc('renovation_customer_payment_view',{p_token:token}),sb.rpc('renovation_customer_progress_view',{p_token:token})]);
    const values=results.map(r=>r.status==='fulfilled'?r.value:{error:r.reason});
    if(!values[0].error&&!values[0].data){lockUnavailable('项目链接已失效或尚未确认，请返回手机号查询或联系门店。');return;}
    const next=values[0].data,finance=values[1].data;
    const changed=next&&(Number(next.scope_revision||0)!==Number(project.scope_revision||0)||next.state!==project.state||Number(next.net)!==Number(project.net));
    if(changed&&(RenoAdditionSigning.isDirty()||RenoAdditionSigning.isBusy())){stopTour();$('payment-sync').textContent='项目资料有更新，请先完成或重新核对当前签署，再刷新档案。';$('message').textContent=$('payment-sync').textContent;return;}
    if(values[0].error||values[1].error||!finance){renderProgress(values[2].data,values[2].error);throw new Error('部分档案暂时无法同步，请刷新重试；下方保留上次读取内容。');}
    if(next&&finance&&(Number(next.scope_revision||0)!==Number(finance.scope_revision||0)||Number(next.net)!==Number(finance.summary.total))){$('payment-sync').textContent='项目资料正在更新，请稍后刷新，暂保留上次读取的内容。';$('message').textContent=$('payment-sync').textContent;return;}
    if(next&&!values[0].error){project=next;renderProject(project);}
    renderProgress(values[2].data,values[2].error);
    await RenoAdditionSigning.refresh();
    if(!RenoAdditionSigning.isDirty()&&!RenoAdditionSigning.isBusy())await RenoAdditionSigning.refreshSigning();
    const opened=[...$('customer-payments').querySelectorAll('details')].map(e=>e.open);
    $('customer-payments').innerHTML=V.customer(finance);$('customer-payments').querySelectorAll('details').forEach((e,i)=>e.open=Boolean(opened[i]));
    $('payment-sync').textContent='已与门店同步 · '+new Date().toLocaleTimeString('zh-CN')+' · 每30分钟自动更新';$('message').textContent='项目档案已更新，付款与工程状态以门店记录为准。';
   }catch(e){$('payment-sync').textContent=e.message;$('message').textContent=e.message;}
   finally{refreshBusy=false;$('refresh-payments').disabled=$('refresh-project').disabled=false;}
  }
  $('customer-journey').onclick=e=>{const b=e.target.closest('[data-step]');if(b)selectStep(Number(b.dataset.step),true);};
  $('customer-next').onclick=()=>selectStep((step+1)%5,true);
  $('customer-tour').onclick=()=>{
   if(tourTimer){stopTour();return;}
   if(RenoAdditionSigning.isDirty()||RenoAdditionSigning.isBusy()){$('message').textContent='请先完成当前签署或重新核对签署内容，再开始导览。';return;}
   $('customer-tour').textContent='Ⅱ 暂停导览';$('customer-tour').setAttribute('aria-pressed','true');
   selectStep(step===4?0:step);tourNextAt=Date.now()+6000;updateTourFeedback();scrollTourScene();
   tourTimer=setInterval(advanceTour,6000);tourCountdown=setInterval(updateTourFeedback,250);
  };
  if($('customer-tour-pause'))$('customer-tour-pause').onclick=stopTour;
  $('customer-controls').hidden=false;
  $('customer-scenes').addEventListener('pointerdown',stopTour);$('customer-scenes').addEventListener('focusin',stopTour);
  $('refresh-payments').onclick=$('refresh-project').onclick=()=>{stopTour();return refresh();};
  await refresh();if($('customer-workspace').hidden)return;refreshTimer=setInterval(()=>{if(!document.hidden)refresh();},30*60*1000);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)stopTour();else refresh();});
  window.addEventListener('pagehide',()=>{stopTour();clearInterval(refreshTimer);});
  window.addEventListener('pageshow',e=>{if(e.persisted){refresh();clearInterval(refreshTimer);refreshTimer=setInterval(()=>{if(!document.hidden)refresh();},30*60*1000);}});
 }catch(e){lockUnavailable(e.message);}
})();

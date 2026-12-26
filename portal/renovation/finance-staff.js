'use strict';
window.RenoFinance=(()=>{
 let version=0;
 async function load({sb,project,actor,onChange,canSave}){
  const current=++version,el=document.getElementById('actual-payments');
  if(!project||project.state==='draft'){el.innerHTML='<p>确认合同后可登记实际收款，付款计划不会自动算作已收款。</p>';return;}
  el.innerHTML='<p>正在读取收款记录…</p>';
  const pre=window.__renoPrefetch;const usePre=pre&&pre.id===project.id&&pre.pay;if(usePre)pre.pay=null;
  const {data,error}=await (usePre||sb.rpc('renovation_payment_view',{p_id:project.id}));
  if(current!==version)return;
  if(error||!data){el.textContent='收款记录暂时无法读取，请刷新或联系管理员。';return;}
  const V=RenoFinanceView,E=V.esc,manager=['store_manager','regional_manager','general_manager','admin','superadmin'].includes(actor.role);
  const stages=(data.installments||[]).filter(p=>!p.pending_signature);
  const allStages=data.installments||[];
  const stageLabel=n=>{const target=allStages.find(p=>Number(p.number)===Number(n));if(!target)return '未指定付款节点';if(!target.is_addition)return `原合同第${target.number}期`;return `第${allStages.filter(p=>p.is_addition&&Number(p.number)<=Number(target.number)).length}个增项`;};
  const allocatableStages=stages.filter(p=>!p.cancelled);
  const stageOptions=(selected)=>'<option value="">未指定付款节点</option>'+stages.filter(p=>!p.cancelled).map(p=>`<option value="${p.number}" ${Number(selected)===p.number?'selected':''}>${E(stageLabel(p.number))} · ${p.is_addition?'增项应收':V.percent(p.amount,data.summary.original_total||data.summary.total)} · ${E(p.name)}</option>`).join('');
  el.innerHTML=V.summary(data.summary)+V.plan(data,true)+`<div class="actions"><button type="button" data-refresh class="secondary">刷新收款记录</button></div><div class="pay-ai" style="margin:12px 0;padding:12px;border:1px dashed #9db4a5;border-radius:10px;background:#f4f8f5"><b>📷 AI 识别进款单</b> <span class="muted">上传客户的转账截图 / 银行回单 / 支票照片（图片或 PDF），自动填金额、日期、方式、参考号。截图不存档；识别结果请核对后再登记。</span><div class="actions" style="margin-top:8px"><label class="file secondary" style="cursor:pointer">📎 上传图片或 PDF<input type="file" data-pay-ai="file" accept="image/*,application/pdf,.pdf" multiple hidden></label><label class="file secondary" style="cursor:pointer">📸 拍照<input type="file" data-pay-ai="camera" accept="image/*" capture="environment" hidden></label></div><p data-pay-ai-msg role="status" aria-live="polite" class="muted"></p></div><div class="grid"><label>登记类别<select data-field="kind"><option value="receipt">实际收款</option></select></label><label class="wide">对应付款节点<select data-field="installment">${stageOptions()}</select></label><label class="wide"><input type="checkbox" data-split> 一笔转账同时支付多个原合同期数／增项</label><div class="wide" data-allocation-panel hidden><p class="muted">一条真实进款，只填一次银行参考号；下面分别填写本次归到各节点的金额。</p>${allocatableStages.map(p=>`<label>${E(stageLabel(p.number))} · <ai-tr>${E(p.name)}</ai-tr>（还差 ${V.money(p.balance)}）<input type="number" min="0" step="0.01" value="0" data-allocation-stage="${p.number}"></label>`).join('')}<p data-allocation-balance role="status"></p></div><p class="wide muted" data-stage-help>每次实际转账单独登记，可在同一付款节点内分多次收款。</p><label>本次实际收退款金额 RM<input data-field="amount" type="number" min="0.01" step="0.01"></label><label>到账／退款日期<input data-field="paid_on" type="date" value="${new Date().toLocaleDateString('en-CA',{timeZone:'Asia/Kuala_Lumpur'})}"></label><label>收付款方式<select data-field="method">${Object.entries(V.methods).map(([v,n])=>`<option value="${v}">${n}</option>`).join('')}</select></label><label class="wide">银行参考号／收据编号<input data-field="reference" maxlength="200"></label><label class="wide">内部备注（不向客户显示）<input data-field="note" maxlength="1000"></label></div><p class="muted">请核实真实到账后登记。电子方式计入已付款；员工登记现金须店长核对。作废须店长或上级操作；退款请用下面的「申请退款」。日期不得早于签约日前180天；补登上月或更早的款项须店长登记，并在内部备注写明原因。</p><button type="button" data-add>登记实际收款</button><p data-feedback role="status" aria-live="polite"></p><div data-refund-status></div>${Number(data.summary.paid)>0?`<details data-refund-box style="margin-top:14px"><summary>申请退款</summary><p class="muted">店长或上级批准后，财务才会付款；财务付了，这里自动多一笔退款记录。</p><div class="grid"><label>退款金额（最多 ${V.money(data.summary.paid)}）<input type="number" min="0.01" step="0.01" data-rf="amount"></label><label class="wide">从哪一期退<select data-rf="installment">${stageOptions()}</select></label><label class="wide">退到哪里（银行 · 户名 · 账号）<input maxlength="300" data-rf="payee"></label><label class="wide">退款原因<input maxlength="300" data-rf="reason"></label></div><button type="button" class="secondary" data-refund-ask>提交退款申请</button></details>`:''}<details style="margin-top:20px"><summary>收退款记录（${data.entries.length}笔）</summary>${data.entries.map(e=>`<article class="customer-line" data-entry="${E(e.id)}"><b>${e.kind==='refund'?'退款':'收款'} ${V.money(e.amount)}</b><p>${e.allocations?.length?'分配到 '+e.allocations.length+' 个付款节点':stageLabel(e.installment)} · ${E(e.paid_on)} · ${E(V.methods[e.method])} · ${e.voided_at?'已作废':e.verified_at?'已确认':'现金待核对'}</p><p>参考号／收据：${E(e.reference)}</p>${e.allocations?.length?`<p>归款：${e.allocations.map(a=>`${E(stageLabel(a.installment))} ${V.money(a.amount)}`).join('；')}</p>`:''}${!e.allocations?.length&&!e.voided_at&&(manager||e.created_by===actor.id)?`<label>按进款单调整所属期数<select data-assign-stage="${E(e.id)}">${stageOptions(e.installment)}</select></label><button type="button" class="secondary" data-assign="${E(e.id)}">保存付款节点</button>`:''}${e.note?`<p>内部备注：<ai-tr>${E(e.note)}</ai-tr></p>`:''}${e.voided_at?`<p>作废原因：<ai-tr>${E(e.void_reason)}</ai-tr></p>`:manager?`<div class="actions">${!e.verified_at?`<button type="button" data-verify="${E(e.id)}">核对现金到账</button>`:''}<button type="button" class="secondary" data-void="${E(e.id)}">作废错误记录</button></div>`:''}</article>`).join('')||'<p>暂无实际收款记录。</p>'}</details>`;
  let statementBusy=false;
  el.onclick=async event=>{
   const button=event.target.closest('[data-stage-statement]');if(!button||statementBusy)return;
   const installment=Number(button.dataset.stageStatement),stage=stages.find(p=>Number(p.number)===installment);
   if(!stage||stage.cancelled)return;
   statementBusy=true;button.disabled=true;const oldText=button.textContent;button.textContent='Preparing latest PDF / 正在生成最新付款单…';
   const win=window.RenoInstallmentStatement?.openTab?.();
   try{
    if(!window.RenoInstallmentStatement||!window.HOUZY_PDF_COMPANY)throw new Error('PDF组件未加载，请刷新页面重试。');
    const history=(data.entries||[]).filter(e=>!e.voided_at).flatMap(e=>{
     const allocated=e.allocations?.length?e.allocations.filter(a=>Number(a.installment)===installment):Number(e.installment)===installment?[{amount:e.amount}]:[];
     return allocated.map(a=>({kind:e.kind,amount:Number(a.amount),method:e.method,paid_on:e.paid_on,verified:Boolean(e.verified_at)}));
    });
    const unassignedPaid=(data.entries||[]).filter(e=>!e.voided_at&&!e.allocations?.length&&!e.installment&&e.verified_at).reduce((sum,e)=>sum+(e.kind==='refund'?-Number(e.amount):Number(e.amount)),0);
    const paid=Number(stage.paid||0),pending=Number(stage.pending||0),amount=Number(stage.amount||0);
    const additionNumber=stage.is_addition?(data.installments||[]).filter(p=>p.is_addition&&Number(p.number)<=installment).length:null;
    const statement={reference:`${project.contract_no}-${stage.is_addition?'A'+String(additionNumber).padStart(2,'0'):'P'+String(installment).padStart(2,'0')}`,contract_no:project.contract_no,customer_name:project.customer_name,address:project.address,installment,addition_number:additionNumber,stage_name:stage.name,is_addition:Boolean(stage.is_addition),amount,received:Number(stage.received||0),refunded:Number(stage.refunded||0),paid,pending,balance:Number(stage.balance??Math.max(0,amount-paid)),project_total:Number(data.summary.total),original_total:Number(data.summary.original_total??data.summary.total),additions_total:Number(data.summary.additions_total||0),deductions_total:Number(data.summary.deductions_total||0),unassigned_paid:Math.max(0,unassignedPaid),status:paid>=amount&&amount>0?'paid':pending>0||unassignedPaid>0?'review':paid>0?'partial':'unpaid',entries:history,generated_at:new Date().toISOString()};
    // The order owner's phone goes on the PDF; without one the store number is used.
    const contact=await sb.rpc('renovation_statement_contact',{p_id:project.id});if(contact.error)throw contact.error;statement.contact_phone=contact.data?.contact_phone||'';statement.overview=RenoInstallmentStatement.overview(data);
    await RenoInstallmentStatement.download(statement,window.HOUZY_PDF_COMPANY,win);
    el.querySelector('[data-feedback]').textContent=win?`${stageLabel(installment)}付款单已在新网页打开，可以在那里保存或分享。`:`${stageLabel(installment)}付款单已按最新收款记录生成。`;
   }catch(error){try{win?.close();}catch(e){}el.querySelector('[data-feedback]').textContent=error.message||'付款单PDF生成失败，请刷新后重试。';}
   finally{statementBusy=false;button.disabled=false;button.textContent=oldText;}
  };
  let busy=false,entryId=crypto.randomUUID();const feedback=el.querySelector('[data-feedback]');
  const field=name=>el.querySelector(`[data-field="${name}"]`).value;
  const splitToggle=el.querySelector('[data-split]'),allocationPanel=el.querySelector('[data-allocation-panel]');
  function splitAmounts(){return [...el.querySelectorAll('[data-allocation-stage]')].map(input=>({installment:Number(input.dataset.allocationStage),amount:Number(input.value)})).filter(a=>a.amount>0);}
  function updateSplit(){
   const split=splitToggle.checked;
   allocationPanel.hidden=!split;el.querySelector('[data-field="installment"]').disabled=split;
   const allocated=splitAmounts().reduce((sum,a)=>sum+Math.round(a.amount*100),0);
   const difference=Math.round(Number(field('amount')||0)*100)-allocated;
   allocationPanel.querySelector('[data-allocation-balance]').textContent=split?`已分配 ${V.money(allocated/100)}；尚待分配 ${V.money(difference/100)}`:'';
  }
  splitToggle.onchange=updateSplit;
  el.querySelector('[data-field="amount"]').oninput=updateSplit;
  el.querySelectorAll('[data-allocation-stage]').forEach(input=>input.oninput=updateSplit);
  el.querySelector('[data-field="installment"]').onchange=()=>{const p=stages.find(p=>p.number===Number(field('installment')));el.querySelector('[data-stage-help]').textContent=p?`${stageLabel(p.number)}：${p.is_addition?'增项应付':'合同应付'} ${V.money(p.amount)}，${p.is_addition?'本增项已付':'本期已付'} ${V.money(p.paid)}，${p.is_addition?'本增项还差':'本期还差'} ${V.money(p.balance)}。请只填写本次进款单的实际金额。`:'每次实际转账单独登记；未指定付款节点的记录会提示稍后归期。';};
  el.querySelector('[data-refresh]').onclick=async()=>{if(busy)return;await onChange();};
  async function send(action,id,payload,before=null,after=null){
   if(busy)return;
   if(!canSave()){feedback.textContent='请先保存当前编辑内容，再登记收退款。';return;}
   busy=true;el.querySelectorAll('button').forEach(b=>b.disabled=true);feedback.textContent='正在保存…';
   try{
    if(before)await before();
    const {error}=await sb.rpc('renovation_payment_command',{p_id:project.id,p_revision:project.revision,p_action:action,p_entry:id,p_data:payload});
    if(error)throw error;
    if(after)await after();
    await onChange();
   }catch(e){feedback.textContent=e.message||'保存失败，请先刷新核对记录，避免重复登记。';}
   finally{busy=false;el.querySelectorAll('button').forEach(b=>b.disabled=false);}
  }
  // AI 识别进款单：图片缩到 1600px 内；PDF 只取第一页转成图片；最多 3 张
  const aiMsg=el.querySelector('[data-pay-ai-msg]');
  const toImage=async file=>{
   let src;
   if(/pdf$/i.test(file.type)||/\.pdf$/i.test(file.name)){
    const pdfjs=await import('https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/legacy/build/pdf.min.mjs');pdfjs.GlobalWorkerOptions.workerSrc='https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/legacy/build/pdf.worker.min.mjs';
    const doc=await pdfjs.getDocument({data:await file.arrayBuffer(),isEvalSupported:false}).promise,page=await doc.getPage(1),vp0=page.getViewport({scale:1}),vp=page.getViewport({scale:Math.min(2,1600/Math.max(vp0.width,vp0.height))});
    src=document.createElement('canvas');src.width=vp.width;src.height=vp.height;await page.render({canvasContext:src.getContext('2d'),viewport:vp}).promise;
   }else src=await createImageBitmap(file);
   const k=Math.min(1,1600/Math.max(src.width,src.height)),c=document.createElement('canvas');c.width=Math.round(src.width*k);c.height=Math.round(src.height*k);
   const g=c.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,c.width,c.height);g.drawImage(src,0,0,c.width,c.height);return c.toDataURL('image/jpeg',.85);
  };
  el.querySelectorAll('[data-pay-ai]').forEach(input=>input.onchange=async()=>{
   const files=[...input.files].slice(0,3);input.value='';if(!files.length)return;
   aiMsg.style.color='';aiMsg.textContent='正在识别进款单，约 10–30 秒…';
   try{
    const images=[];for(const f of files)images.push(await toImage(f));
    const {data:r,error}=await sb.functions.invoke('expense-receipt-ai',{body:{kind:'payment',images}});
    if(error){let m=error.message;try{m=(await error.context.json()).error||m;}catch(e){}throw new Error(m);}
    if(r?.error)throw new Error(r.error);
    // 云端函数还没更新时，返回的是请款单格式：用 total / doc_no 顶上
    if(r.amount===undefined){r.amount=r.total??null;r.reference=r.doc_no||'';r.payer='';r.method='';}
    const set=(k,v)=>{const x=el.querySelector(`[data-field="${k}"]`);if(x&&v!=null&&v!==''){x.value=v;x.dispatchEvent(new Event('input',{bubbles:true}));}};
    if(r.amount!=null)set('amount',r.amount);if(r.date)set('paid_on',r.date);if(r.method)set('method',r.method);if(r.reference)set('reference',r.reference);
    const extra=[r.payer&&('付款人 '+r.payer),r.bank&&('银行 '+r.bank)].filter(Boolean).join('；');
    if(extra){const n=el.querySelector('[data-field="note"]');if(n&&!n.value.includes(extra))n.value=(n.value?n.value+'；':'')+'AI读单：'+extra;}
    const got=[r.amount!=null&&'金额 '+V.money(r.amount),r.date&&'日期 '+r.date,r.method&&'方式 '+(V.methods[r.method]||r.method),r.reference&&'参考号 '+r.reference].filter(Boolean);
    aiMsg.style.color=r.currency&&r.currency!=='MYR'?'#b42318':'#15803d';
    aiMsg.textContent=(got.length?'已填好：'+got.join('，')+'。':'没读出金额或日期，请手工填写。')+(r.currency&&r.currency!=='MYR'?' ⚠ 币种不是马币，请核对。':'')+(r.notes?' 注意：'+r.notes:'')+' 请核对后再点「登记实际收款」。';
   }catch(err){aiMsg.style.color='#b42318';aiMsg.textContent='识别失败：'+(err.message||err)+'。可以手工填写。';}
  });
  const askBtn=el.querySelector('[data-refund-ask]');if(askBtn)askBtn.onclick=async()=>{
   const v=k=>el.querySelector(`[data-rf="${k}"]`).value.trim(),amount=Number(v('amount'));
   if(busy)return;
   if(!canSave()){feedback.textContent='请先保存当前编辑内容，再申请退款。';return;}
   if(!(amount>0)||amount>Number(data.summary.paid)||!v('reason')){feedback.textContent=!v('reason')?'请写退款原因。':'退款金额不能超过已确认收到的钱。';return;}
   if(stages.length&&!v('installment')){feedback.textContent='请选择从哪一期退。';return;}
   if(!confirm(`申请退款 ${V.money(amount)}？店长批准后财务才会付款。`))return;
   busy=true;askBtn.disabled=true;
   try{const {error}=await sb.rpc('renovation_refund_request',{p_project:project.id,p_amount:amount,p_installment:v('installment')?Number(v('installment')):null,p_payee:v('payee'),p_reason:v('reason')});if(error)throw error;await onChange();}
   catch(e){feedback.textContent=e.message||'提交失败，请刷新后再看。';}
   finally{busy=false;askBtn.disabled=false;}
  };
  (async()=>{
   const {data:rs,error}=await sb.rpc('renovation_refund_status',{p_project:project.id});
   if(current!==version||error||!rs?.length)return;
   const box=el.querySelector('[data-refund-status]');if(!box)return;
   box.innerHTML=rs.map(r=>`<p class="${r.status==='open'?'warning':'muted'}">${r.status==='open'?(r.approved!=null?`退款 ${V.money(r.approved)} 已批准，等财务付款`:`退款申请 ${V.money(r.due)} 等店长或上级批准${r.returned_note?`（${E(r.returned_note)}）`:''}${r.can?' · <a href="finance.html?tab=approve">去批准</a>':''}`):r.status==='done'?`退款 ${V.money(r.refunded)} 财务已付`:`退款申请 ${V.money(r.due)} 没有批准：<ai-tr>${E(r.kept_reason)}</ai-tr>`}</p>`).join('');
   if(rs.some(r=>r.status==='open'))el.querySelector('[data-refund-box]')?.remove();
  })().catch(()=>{});
  // 每笔收款下面：财务对账状态（数据库还没加对账字段时静默跳过）
  (async()=>{
   if(!data.entries.length)return;
   const rc=await sb.from('renovation_payments').select('id,reconcile_status,reconcile_note').eq('project_id',project.id);
   if(current!==version||rc.error)return;
   const rec=Object.fromEntries((rc.data||[]).map(r=>[r.id,r]));
   el.querySelectorAll('[data-entry]').forEach(a=>{const r=rec[a.dataset.entry];
    a.insertAdjacentHTML('beforeend',`<p>${!r||!r.reconcile_status?'<span style="color:#8a5a00">⏳ 等财务对账</span>':r.reconcile_status==='ok'?'<span style="color:#15803d">✓ 财务已对账</span>':`<span style="color:#b42318">⚠ 财务标记有问题：<ai-tr>${E(r.reconcile_note)}</ai-tr></span>`}</p>`);});
  })().catch(()=>{});
  el.querySelector('[data-add]').onclick=()=>{
   const amount=Number(field('amount')),reference=field('reference').trim();
   const split=splitToggle.checked,allocations=split?splitAmounts():null;
   if(stages.length&&!split&&!field('installment')){feedback.textContent='请选择本次进款单对应的付款节点。';return;}
   if(!Number.isFinite(amount)||amount<=0||Math.abs(Math.round(amount*100)-amount*100)>0.00001||!field('paid_on')||!reference){feedback.textContent='请填写两位小数金额、日期及银行参考号／收据编号。';return;}
   if(split&&(allocations.length<2||allocations.some(a=>!Number.isFinite(a.amount)||Math.abs(Math.round(a.amount*100)-a.amount*100)>0.00001)||allocations.reduce((sum,a)=>sum+Math.round(a.amount*100),0)!==Math.round(amount*100))){feedback.textContent='请至少分配到两个节点，且归款合计须等于这笔实际收退款。';return;}
   if(!confirm(`确认已实际${field('kind')==='refund'?'退款':'收款'} ${V.money(amount)}，${split?'并按所填节点拆分归款，':''}且参考号无误？`))return;
   send('add',entryId,{kind:field('kind'),amount,method:field('method'),paid_on:field('paid_on'),reference,note:field('note'),...(split?{allocations}:{installment:field('installment')?Number(field('installment')):null})});
  };
  el.querySelectorAll('[data-assign]').forEach(b=>b.onclick=()=>{const select=el.querySelector(`[data-assign-stage="${b.dataset.assign}"]`);const reason=prompt('请填写调整所属期数的原因。金额与原始进款记录不变。');if(reason?.trim())send('assign',b.dataset.assign,{installment:select.value?Number(select.value):null,reason:reason.trim()});});
  el.querySelectorAll('[data-verify]').forEach(b=>b.onclick=()=>{if(confirm('确认此笔现金已实际到账？'))send('verify',b.dataset.verify,{});});
  el.querySelectorAll('[data-void]').forEach(b=>b.onclick=()=>{const reason=prompt('请填写作废原因。作废只纠正记录，不代表已向客户退款。');if(reason?.trim())send('void',b.dataset.void,{reason:reason.trim()});});
 }
 return {load};
})();

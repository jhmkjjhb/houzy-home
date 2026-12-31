'use strict';
(() => {
 const sb=window.supabase.createClient('https://csabbxiijzghooppayae.supabase.co','sb_publishable__9KY2RRSxb1excfVxBTH_Q_5HtFWxmH');
 const $=id=>document.getElementById(id), esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const LABEL={income:'营业收入',operating_expense:'经营费用',capital:'股东投入',shareholder_loan:'股东借款',owner_advance:'个人垫付',owner_repayment:'归还股东',intercompany:'公司间往来',transfer:'账户转账',fx_exchange:'币种兑换',opening_balance:'期初余额',unclassified:'待分类'};
 const KIND_VALUE={income:'income',expense:'operating_expense',capital:'capital',fx:'fx_exchange',company:'intercompany',advance:'owner_advance',loan:'shareholder_loan',repay:'owner_repayment',transfer:'transfer'};
 const MONEY=(n,c)=>`${c==='MYR'?'RM':'¥'} ${Number(n||0).toLocaleString(c==='MYR'?'en-MY':'zh-CN',{minimumFractionDigits:2,maximumFractionDigits:2})}`;
 const setMsg=(s,err=false)=>{$('message').textContent=s||'';$('message').className='msg'+(err?' err':'');};
 const kinds=Object.entries(LABEL).map(([v,l])=>`<option value="${v}">${l}</option>`).join('');
 // 「银行利息」单独列在账务性质里方便找；存的时候就是营业收入 + 来由「银行利息」
 const kindsIn=kinds.replace('</option>','</option><option value="bank_interest">银行利息</option>'),INTEREST={d:{note:'银行利息'}};
 let entries=[],dialogEntry=null,currentUserId='guest';
 function setTheme(){let hour=12;try{hour=Number(new Intl.DateTimeFormat('en-MY',{timeZone:'Asia/Kuala_Lumpur',hour:'2-digit',hourCycle:'h23'}).format(new Date()))}catch{};let pref='auto';try{pref=localStorage.getItem(`houzy-finance-theme:${currentUserId}`)||'auto'}catch{};document.body.dataset.theme=pref==='rose'||(pref==='auto'&& (hour<7||hour>=19))?'rose':'forest';}
 // 分两边看：人民币 = 国内账户，其余（马币等）都算马来西亚账户
 let side=(()=>{try{return localStorage.getItem('houzy-ledger-side')==='CNY'?'CNY':'MYR'}catch{return 'MYR'}})();
 const onSide=c=>side==='CNY'?c==='CNY':c!=='CNY';
 function setSide(v){side=v;try{localStorage.setItem('houzy-ledger-side',v)}catch{}document.querySelectorAll('[data-side]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.side===v)));$('f-currency').value=v;fillAccounts();picked.clear();drawSide();batchBar();}
 let lastSum=[],lastBal=null;
 function drawSide(){totals(lastSum);if(lastBal)drawBalances(lastBal);const mine=entries.filter(x=>onSide(x.currency));$('review-count').textContent=`待复核 ${mine.filter(x=>x.status==='review').length}`;const miss=mine.filter(missing).length;$('miss-count').textContent=miss?`还没归 ${miss}`:'全部已归 ✓';$('miss-count').className='pill '+(miss?'void':'ok');
  ['MYR','CNY'].forEach(c=>{const r=entries.filter(x=>(c==='CNY'?x.currency==='CNY':x.currency!=='CNY')&&x.status==='review').length;const el=$('side-'+c);if(el)el.textContent=(c==='CNY'?'国内银行、支付宝、微信':'UOB 等马币户口')+(r?` · ${r} 笔待复核`:'');});draw();}
 function totals(data){const map=new Map(data.map(x=>[x.currency,x])),cs=[...new Set([side,...data.map(x=>x.currency)])].filter(onSide);$('totals').innerHTML=cs.map((c,i)=>{const x=map.get(c)||{income:0,expense:0,net:0};return `<article class="tile ${i===0?'feature':''}"><small>${c==='CNY'?'人民币收支概览':c==='MYR'?'马币收支概览':c+' 收支概览'} · ${c}</small><strong>${MONEY(x.net,c)}</strong><em>已确认净流入 · 资金流入 ${MONEY(x.income,c)} · 流出 ${MONEY(x.expense,c)}</em></article>`}).join('')+`<article class="tile"><small>待财务复核</small><strong>${entries.filter(x=>onSide(x.currency)&&x.status==='review').length.toLocaleString()}</strong><em>暂不参与收支汇总</em></article><article class="tile"><small>账目口径</small><strong style="font-size:16px">按币种独立核算</strong><em>这是现金流概览，不等于营业收入或利润</em></article>`;}
 function visible(){const q=$('search').value.trim().toLowerCase(),s=$('status-filter').value;return entries.filter(x=>(s==='todo-doc'||onSide(x.currency))&&(!s||(s==='todo-attr'?missing(x):s==='todo-doc'?x.doc_due:x.status===s))&&(!q||[x.description,x.counterparty,x.voucher_ref,x.source_file,x.source_sheet,x.review_note].join(' ').toLowerCase().includes(q)));}
 // 换汇 / 转账：两边各有一笔，在这边注明对面那笔
 function pairNote(x){const y=entries.find(o=>o.pair_key===x.pair_key&&o.id!==x.id);if(!y)return ` · 关联 ${esc(x.pair_key)}`;const other=y.currency==='CNY'?'国内账户':'马来西亚账户';return y.currency!==x.currency?` · <span class="fxpair">换汇 ↔ ${other} ${y.direction==='in'?'收':'付'} ${MONEY(y.amount,y.currency)}</span>`:` · 关联 ${esc(x.pair_key)}`;}
 function draw(){const filtered=visible();$('rows').innerHTML=filtered.map(x=>{const source=x.source_file?`${x.source_file} · ${x.source_sheet||''} ${x.source_row?`第${x.source_row}行`:''}`:'手工新增';const state=x.status==='review'?'<span class="pill review">待复核</span>':x.status==='confirmed'?'<span class="pill ok">已确认</span>':'<span class="pill void">已作废</span>';return `<tr><td>${x.status!=='void'?`<input type="checkbox" data-pick="${x.id}" ${picked.has(x.id)?'checked':''} style="width:18px;height:18px">`:''}</td><td>${esc(x.entry_date||'日期待补')}<div class="sub">${esc(x.currency)} · ${esc(x.account_name||'账户待指定')}</div></td><td>${esc(LABEL[x.entry_kind]||x.entry_kind)}<div style="margin-top:4px">${state}</div></td><td>${esc(x.description||'（摘要待补）')}<div class="sub">${esc(source)}${x.pair_key?pairNote(x):''}${x.review_note?` · ${esc(x.review_note)}`:''}${(x.docs||[]).length?`<div class="docs-l">${x.docs.map((d,i)=>`<a href="#" data-ldoc="${esc(d)}">凭证 ${i+1}</a>`).join('')}</div>`:''}</div></td><td>${esc(x.counterparty||'—')}<div class="sub">${esc(x.voucher_ref||'无凭证号')}</div></td><td class="num">${x.direction==='in'?MONEY(x.amount,x.currency):'—'}</td><td class="num">${x.direction==='out'?MONEY(x.amount,x.currency):'—'}</td><td><div class="row-actions">${x.status==='review'?`<button class="btn" data-review="${x.id}">核对并确认</button><button class="btn secondary" data-void="${x.id}">作废</button>`:''}${x.direction==='out'&&x.status!=='void'?(x.expense_id||x.asset_id?`<span class="sub" style="color:var(--green)">→ 已归到 ${esc(x.expense_where)}${fxNote(x)}</span>`:x.status==='confirmed'?`<button class="btn secondary" data-toexp="${x.id}">归到订单</button>`:''):''}${x.direction==='in'&&(x.income_project_id||x.income_order_id||x.income_note)?`<span class="sub" style="color:var(--green)">← 来自 ${esc(x.income_note||x.project_ref||'')}</span>`:''}${missing(x)&&x.status==='confirmed'?'<span class="pill void">还没归</span>':''}${x.doc_due?`<span class="pill review">待补发票</span><label class="btn secondary">补发票<input type="file" accept="image/*,application/pdf" multiple data-adddoc="${x.id}" hidden></label>`:''}</div></td></tr>`}).join('');$('empty').classList.toggle('hidden',filtered.length>0);$('count-note').textContent=`显示 ${filtered.length} 条 / 已载入 ${entries.length} 条；仅“已确认”记录计入上方汇总。`}
 // 公司余额：每个账户 收入 − 支出（作废不算），银行户口和流水上的银行余额对照
 async function loadBalances(){const box=$('balances');if(!box)return;const {data,error}=await sb.rpc('finance_balances');if(error){box.innerHTML=`<p class="sub">公司余额读不到：${/function|schema cache/i.test(error.message)?'需要先在数据库运行 finance_balances_migration.sql':esc(error.message)}</p>`;return;}
  lastBal=data||[];drawBalances(lastBal);}
 function drawBalances(data){const box=$('balances');
  const list=(data||[]).filter(a=>onSide(a.currency)),own=list.filter(a=>a.kind!=='advance'),adv=list.filter(a=>a.kind==='advance'),tot={};own.forEach(a=>{tot[a.currency]=(tot[a.currency]||0)+Number(a.balance);});
  const md=d=>d?String(d).slice(5).replace('-','月')+'日':'';
  const row=a=>{const diff=a.bank_balance!=null&&Math.abs(Number(a.bank_balance)-Number(a.balance))>0.005;return `<div class="bal-row${Number(a.balance)<0?' neg':''}"><span class="bal-ic">${window.HZLI?HZLI(a.kind==='bank'?'bankout':a.kind==='advance'?'advance':'finance'):''}</span><span class="bal-name"><b>${esc(a.account)}</b><small>截至 ${md(a.last_date)} · ${a.count} 笔${a.review?` · ${a.review} 笔待归类`:''}${diff?` · <em>流水银行余额 ${MONEY(a.bank_balance,a.currency)}，对不上：可能漏导或重复导</em>`:a.bank_balance!=null?' · 和银行流水对得上 ✓':''}</small></span><strong>${MONEY(a.balance,a.currency)}</strong></div>`;};
  box.innerHTML=`<div class="bal-head"><div><h3 style="margin:0">公司余额</h3><span class="sub">每个账户 = 收入 − 支出（作废的不算，待归类的也算，因为钱已经进出了）</span></div><div class="bal-tot">${Object.entries(tot).sort().reverse().map(([c,v])=>`<span><small>${c==='MYR'?'马币合计':c==='CNY'?'人民币合计':c+' 合计'}</small><b class="${v<0?'neg':''}">${MONEY(v,c)}</b></span>`).join('')}</div></div><div>${own.map(row).join('')||`<p class="sub">${side==='CNY'?'国内账户':'马来西亚账户'}还没有流水。</p>`}</div>${adv.length?`<div class="bal-sub">个人垫付（公司欠垫付人，不算公司的钱）</div><div>${adv.map(row).join('')}</div>`:''}`;}
 async function load(){setMsg('正在读取公司总账…');loadBalances().catch(()=>{});const [sumRes,listRes]=await Promise.all([sb.rpc('company_ledger_summary'),sb.from('company_ledger_entries').select('*').order('entry_date',{ascending:false,nullsFirst:false}).order('created_at',{ascending:false}).limit(1000)]);if(sumRes.error)throw sumRes.error;if(listRes.error)throw listRes.error;entries=listRes.data||[];const sum=sumRes.data||{};lastSum=sum.currencies||[];drawSide();loadExpAmounts().then(draw).catch(()=>{});fillAccounts();setMsg(entries.length===1000?'已达到单次载入上限，请缩小时间范围或筛选后再看。':'');}
 function kindFrom(v,personal=false){const s=String(v||'').toLowerCase();if(personal)return'owner_advance';if(s.includes('兑换')||s.includes('兑币')||s.includes('换汇'))return'fx_exchange';if(s.includes('公司间')||s.includes('转账'))return'intercompany';if(s.includes('股东出资')||s.includes('资本'))return'capital';if(s.includes('借款')||s.includes('备用金'))return'shareholder_loan';if(s.includes('垫付'))return'owner_advance';if(s.includes('归还股东'))return'owner_repayment';if(s.includes('收入'))return'income';if(s.includes('支出'))return'operating_expense';return'unclassified';}
 function sourceKey(row,personal){return [row['来源文件'],row['来源工作表'],row['原始行号'],row['币种'],personal?'personal':'company'].join('|');}
 function importRow(row,personal){const incoming=Number(row['收入金额']||0),outgoing=Number(row['支出金额']||0),amount=incoming||outgoing;const kindText=row['建议账务性质（初判）']||'',rawFlags=row['复核标记']||'';return {source_key:sourceKey(row,personal),entry_date:String(row['建议日期']||'').slice(0,10),raw_date:String(row['原表日期']||''),currency:String(row['币种']||'CNY').toUpperCase()==='MYR'?'MYR':'CNY',account_name:'',direction:incoming>0?'in':'out',entry_kind:kindFrom(kindText,personal),amount:Number.isFinite(amount)?amount:0,category:String(row['建议沿用类别']||row['原类别']||''),description:String(row['明细']||''),counterparty:'',voucher_ref:String(row['凭证/备注']||''),source_file:String(row['来源文件']||''),source_sheet:String(row['来源工作表']||''),source_row:String(row['原始行号']||''),raw_category:String(row['原类别']||''),review_note:[kindText,rawFlags].filter(Boolean).join('；')||'历史账目导入，待核对'};}
 async function doImport(file){if(!window.XLSX)throw new Error('Excel 读取组件加载失败，请刷新后重试。');const buffer=await file.arrayBuffer(),book=XLSX.read(buffer,{type:'array',cellDates:true});const required=['导入候选-公司账','个人垫付-待匹配'];let rows=[];for(const name of required){const ws=book.Sheets[name];if(!ws)continue;const data=XLSX.utils.sheet_to_json(ws,{defval:'',raw:false});const personal=name.includes('个人');rows.push(...data.map(r=>importRow(r,personal)).filter(r=>r.description||r.amount>0||r.voucher_ref));}if(!rows.length)throw new Error('没有找到可导入的公司流水或个人垫付行。');let inserted=0,skipped=0;for(let i=0;i<rows.length;i+=200){const {data,error}=await sb.rpc('company_ledger_import',{p_rows:rows.slice(i,i+200)});if(error)throw error;inserted+=Number(data?.inserted||0);skipped+=Number(data?.skipped||0);}setMsg(`导入完成：新增 ${inserted} 条待复核记录，${skipped} 条来源编号已存在而跳过。它们不会计入余额。`);await load();}
 async function openReview(id){const x=entries.find(r=>r.id===id);if(!x)return;dialogEntry=x;const dlg=document.createElement('dialog');dlg.id='review-dialog';dlg.style.cssText='border:1px solid var(--line);border-radius:16px;padding:20px;width:min(620px,calc(100vw - 28px));color:var(--ink);background:var(--surface);box-shadow:0 24px 80px #0003';dlg.innerHTML=`<form method="dialog" id="review-form"><h3 style="margin:0 0 5px">复核后确认入账</h3><p class="sub" style="margin:0 0 14px">请核对原始流水、凭证和资金性质；确认后才计入该币种收支。</p><div class="formgrid" style="grid-template-columns:1fr 1fr"><label><span>正式日期</span><input id="r-date" type="date" value="${esc(x.entry_date||'')}" required></label><label><span>确认金额</span><input id="r-amount" inputmode="decimal" value="${Number(x.amount||0)}" required></label><label style="grid-column:1/-1"><span>摘要</span><input id="r-description" maxlength="800" value="${esc(x.description||'')}" required></label><label><span>账务性质</span><select id="r-kind">${x.direction==='in'&&!x.income_project_id&&!x.income_order_id&&!String(x.income_note||'').trim()?kindsIn:kinds}</select></label><label><span>账户名称</span><input id="r-account" value="${esc(x.account_name||'')}" placeholder="人民币银行 / 马币现金"></label><label><span>对方</span><input id="r-counterparty" value="${esc(x.counterparty||'')}"></label><label><span>科目 / 类别</span><input id="r-category" value="${esc(x.category||'')}"></label><label><span>凭证编号</span><input id="r-voucher" value="${esc(x.voucher_ref||'')}"></label><label><span>换汇 / 转账关联编号</span><input id="r-pair" value="${esc(x.pair_key||'')}"></label><label style="grid-column:1/-1"><span>复核备注</span><input id="r-note" maxlength="1000" value="${esc(x.review_note||'')}"></label></div>${x.direction==='out'&&!x.expense_id&&!x.asset_id&&x.status!=='void'?'<div id="r-attach" style="margin-top:12px"></div>':''}${x.direction==='in'&&!x.income_project_id&&!x.income_order_id&&!String(x.income_note||'').trim()&&x.status!=='void'?'<div id="r-source" style="margin-top:12px"></div>':''}<p class="sub" id="r-kind-hint" style="margin:10px 0 0;color:var(--green)"></p><div id="r-pair-box"></div><p class="msg err" id="r-err" style="margin:10px 0 0"></p><div class="actions" style="margin-top:16px"><button class="btn" id="confirm-review" type="button">确认入账</button><button class="btn secondary" value="cancel">取消</button></div></form>`;document.body.append(dlg);let at=null,so=null;if(dlg.querySelector('#r-attach')){await loadTargets();at=makeAttach(x,dlg.querySelector('#r-attach'),true);}if(dlg.querySelector('#r-source'))so=makeSource(x,dlg.querySelector('#r-source'));const srcBox=dlg.querySelector('#r-source'),atBox=dlg.querySelector('#r-attach'),toggleBoxes=()=>{const k=dlg.querySelector('#r-kind').value;if(srcBox)srcBox.style.display=k==='income'?'':'none';if(atBox)atBox.style.display=k==='operating_expense'||k==='unclassified'?'':'none';const hint=dlg.querySelector('#r-kind-hint');if(hint)hint.textContent=k==='bank_interest'?'记成营业收入，来由写「银行利息」，直接确认就可以。':PERSON.includes(k)?'这类要在「对方」写是谁。':PAIR.includes(k)?'这类不算收入也不算成本。最简单：在「对方」写换给谁 / 转到哪（例：Emily）就能确认。想把一进一出配成一对，就在下面点对应的那一笔，编号系统自动生成。':'';drawPair(k);};
   const drawPair=k=>{const box=dlg.querySelector('#r-pair-box');if(!box)return;if(!PAIR.includes(k)||dlg.querySelector('#r-pair').value.trim()){box.innerHTML='';return;}
    const d0=new Date(x.entry_date||Date.now()),c=entries.filter(y=>y.id!==x.id&&y.status!=='void'&&y.direction!==x.direction&&!String(y.pair_key||'').trim()&&Math.abs((new Date(y.entry_date||0)-d0)/864e5)<=7&&(['fx_exchange','transfer','intercompany','unclassified'].includes(y.entry_kind)||/兑换|换币|换汇|转账|transfer/i.test((y.category||'')+(y.description||'')))).slice(0,6);
    box.innerHTML=c.length?`<p class="sub" style="margin:8px 0 4px">可能对应的那一笔（7 天内、方向相反、还没配对）：</p>${c.map(y=>`<button type="button" class="btn secondary" data-pair-with="${y.id}" style="display:block;width:100%;text-align:left;margin:0 0 6px">${esc(y.entry_date||'')} · ${y.direction==='in'?'进':'出'} ${MONEY(y.amount,y.currency)} · ${esc(y.description||'')}${y.counterparty?' · '+esc(y.counterparty):''}</button>`).join('')}`:'<p class="sub" style="margin:8px 0 0">7 天内没找到对应的那一笔，只填「对方」就可以确认。</p>';};
   dlg.addEventListener('click',async e=>{const b=e.target.closest('[data-pair-with]');if(!b)return;const y=entries.find(r=>r.id===b.dataset.pairWith);if(!y)return;
    const key=`${dlg.querySelector('#r-kind').value==='fx_exchange'?'FX':'TR'}-${String(x.entry_date||'').replace(/-/g,'').slice(2)}-${Math.random().toString(36).slice(2,6).toUpperCase()}`;
    b.disabled=true;const {error}=await sb.rpc('company_ledger_set_status',{p_id:y.id,p_status:y.status,p_kind:dlg.querySelector('#r-kind').value,p_pair:key});
    if(error){b.disabled=false;rErr(error.message);return;}
    y.pair_key=key;dlg.querySelector('#r-pair').value=key;const box=dlg.querySelector('#r-pair-box');box.innerHTML=`<p class="sub" style="color:var(--green);margin:8px 0 0">✓ 已和 ${esc(y.entry_date||'')} ${MONEY(y.amount,y.currency)} 配成一对，关联编号 ${esc(key)}（两边都填好了）。</p>`;});setTimeout(()=>{dlg.querySelector('#r-kind').addEventListener('change',toggleBoxes);toggleBoxes();});const rErr=m=>{dlg.querySelector('#r-err').textContent=m||'';};dlg.querySelector('#r-kind').value=x.entry_kind;if(x.entry_kind==='unclassified'&&looksInterest(x)&&dlg.querySelector('#r-source'))dlg.querySelector('#r-kind').value='bank_interest';dlg.showModal();dlg.addEventListener('close',()=>dlg.remove());dlg.querySelector('#confirm-review').onclick=async()=>{const amount=Number(dlg.querySelector('#r-amount').value),date=dlg.querySelector('#r-date').value,interest=dlg.querySelector('#r-kind').value==='bank_interest',kind=interest?'income':dlg.querySelector('#r-kind').value,description=dlg.querySelector('#r-description').value.trim();if(!date||!amount||amount<0||!description||kind==='unclassified'){rErr('请补齐日期、摘要、金额，并选择账务性质。');return;}
  const cp=dlg.querySelector('#r-counterparty').value.trim(),pair=dlg.querySelector('#r-pair').value.trim();
  if(PERSON.includes(kind)&&!cp){rErr('请在「对方」写是谁（谁投的 / 谁垫的 / 还给谁）。');return;}
  if(PAIR.includes(kind)&&!cp&&!pair){rErr('换汇 / 转账 / 公司间往来：在「对方」写换给谁 / 转到哪（例：Emily）就可以；或在下面点对应的那一笔配对。');return;}
  const ap=at?at.payload():{skip:true};if(ap.err){at.fail(ap.err);return;}
  if(x.direction==='out'&&kind==='operating_expense'&&!x.expense_id&&!x.asset_id&&!ap.d){at?.fail('经营费用必须选归处：整装单 / 订单 / 门店或公司日常开销 / 门店资产。');rErr('这笔支出还没归处。');return;}
  const sp=interest?INTEREST:so&&kind==='income'?so.payload():{skip:true};if(sp.err){so.fail(sp.err);return;}rErr('');const b=dlg.querySelector('#confirm-review');b.disabled=true;let extra='';
  // 先把归处 / 来由记好，再确认（确认时系统会检查）
  if(ap.d){try{x.amount=amount;x.entry_date=date;const r=await attachSave(x,ap.d);x.expense_id=ap.d.asset?null:'x';x.asset_id=ap.d.asset?'x':null;extra=ap.d.asset?`；已记成 ${r.where}，每月摊 ${MONEY(r.monthly,r.currency)}`:`；已归到 ${r.where}（${MONEY(r.amount,r.currency)}），算进这一单的成本`;at.fail('');dlg.querySelector('#r-attach').innerHTML=`<p class="sub" style="color:var(--green)">✓ 已归：${esc(r.where)}</p>`;at=null;}catch(err){b.disabled=false;at.fail(err.message||String(err));return;}}
  if(sp.d){const {error}=await sb.rpc('company_ledger_set_source',{p_entry:x.id,p_data:sp.d});if(error){b.disabled=false;rErr(error.message);return;}}
  try{const {error}=await sb.rpc('company_ledger_set_status',{p_id:x.id,p_status:'confirmed',p_kind:kind,p_note:dlg.querySelector('#r-note').value,p_date:date,p_amount:amount,p_account:dlg.querySelector('#r-account').value,p_description:description,p_counterparty:dlg.querySelector('#r-counterparty').value,p_category:interest?'利息':dlg.querySelector('#r-category').value,p_voucher:dlg.querySelector('#r-voucher').value,p_pair:dlg.querySelector('#r-pair').value});if(error)throw error;dlg.close();await load();setMsg('已确认入账；该币种的收支汇总已更新'+extra+'。');}catch(e){b.disabled=false;rErr(e.message||String(e));}};}
 async function setVoid(id){if(!confirm('确认将这条记录作废？记录会保留，且不计入余额。'))return;const {error}=await sb.rpc('company_ledger_set_status',{p_id:id,p_status:'void'});if(error)throw error;setMsg('记录已作废。');await load();}
 async function addEntry(now){const amount=Number($('f-amount').value);if(!amount||amount<0||!$('f-description').value.trim()){setMsg('请填写有效金额和摘要。',true);return;}const row={source_key:'manual:'+crypto.randomUUID(),entry_date:$('f-date').value||'',currency:$('f-currency').value,direction:$('f-direction').value,entry_kind:$('f-kind').value,amount,account_name:$('f-account').value.trim(),description:$('f-description').value.trim(),counterparty:$('f-counterparty').value.trim(),voucher_ref:$('f-voucher').value.trim(),pair_key:$('f-pair').value.trim(),review_note:$('f-note').value.trim()||'手工新增，待复核',source_file:'',source_sheet:'',source_row:''};const files=[...($('f-docs').files||[])];if(files.length>6){setMsg('凭证最多 6 张。',true);return;}
  if(now)row.review_note=$('f-note').value.trim();const docs=[];for(const f of files)docs.push(await uploadDoc(f));
  const {error}=await sameAsk(k=>sb.rpc('company_ledger_import',{p_rows:[{...row,...k}]}));if(error)throw error;
  await load();const x=entries.find(e=>e.source_key===row.source_key);
  if(x&&docs.length){const {error:e2}=await sb.rpc('company_ledger_set_docs',{p_id:x.id,p_docs:docs});if(e2)throw e2;x.docs=docs;}
  $('new-entry').classList.add('hidden');['f-amount','f-description','f-counterparty','f-voucher','f-pair','f-note','f-docs'].forEach(i=>$(i).value='');
  if(now&&x){setMsg('已记下，请在弹出的窗口里核对并确认（要归到订单的在那里一起选）。');await openReview(x.id);}else setMsg('已保存为待复核；核对后确认才会计入余额。');}
 async function start(){const {data:{session}}=await sb.auth.getSession();if(!session){location.replace('login.html?next='+encodeURIComponent('/portal/company-ledger.html'));return;}currentUserId=session.user.id;const {data:profile,error}=await sb.from('profiles').select('role,active,extra_roles').eq('id',session.user.id).maybeSingle();if(error)throw error;const p=profile||{},allowed=p.active!==false&&(['finance','general_manager','admin','superadmin'].includes(p.role)||(p.extra_roles||[]).includes('finance'));if(!allowed){document.querySelector('main').innerHTML='<section class="panel"><h2>无权查看</h2><p>公司总账仅向公司财务、总经理和管理员开放。</p><a href="finance.html">返回财务</a></section>';return;}
  $('f-kind').innerHTML=kinds;$('toggle-new').onclick=()=>{if(!$('f-date').value)$('f-date').value=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kuala_Lumpur'}).format(new Date());$('new-entry').classList.toggle('hidden');};$('close-new').onclick=()=>$('new-entry').classList.add('hidden');$('f-currency').onchange=fillAccounts;$('save-new').onclick=()=>run(()=>addEntry(true));$('save-new-later').onclick=()=>run(()=>addEntry(false));$('open-transfer').onclick=()=>run(openTransfer);$('open-report').onclick=()=>run(openReport);document.addEventListener('click',e=>{const a=e.target.closest('[data-ldoc]');if(a){e.preventDefault();run(()=>openLDoc(a.dataset.ldoc));}});$('ledger-file').onchange=async e=>{const f=e.target.files?.[0];if(f)await run(()=>doImport(f));e.target.value='';};$('search').oninput=draw;document.querySelectorAll('[data-side]').forEach(b=>b.onclick=()=>setSide(b.dataset.side));document.querySelectorAll('[data-side]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.side===side)));$('f-currency').value=side;$('status-filter').onchange=draw;if(new URLSearchParams(location.search).get('todo')==='doc')$('status-filter').value='todo-doc';$('rows').onchange=e=>{const i=e.target.closest('[data-adddoc]');if(i)run(()=>addDocs(i.dataset.adddoc,[...i.files]));};$('rows').onclick=e=>{const r=e.target.closest('[data-review]'),v=e.target.closest('[data-void]'),te=e.target.closest('[data-toexp]');if(r)run(()=>openReview(r.dataset.review));if(v)run(()=>setVoid(v.dataset.void));if(te)run(()=>openToExpense(te.dataset.toexp));};setTheme();await load();}

 // 总账一笔支出归到整装单 / 普通订单 / 门店：选单、子订单、类别，币种不同时填付款当天汇率。
 // 「核对并确认」窗口里也能直接选（可选），一步做完；列表里的「归到订单」用同一套。
 const CATS={material:'材料',labour:'工人',subcontract:'外包 / 厂家',transport:'运输',misc:'杂费',commission:'佣金'};
 const FX_WEAK=['CNY','HKD'],FX_ZH={CNY:'人民币',HKD:'港币',USD:'美元',SGD:'新币',EUR:'欧元',MYR:'马币'};
 const fxAsk=(c,t)=>FX_WEAK.includes(c)?`1 ${FX_ZH[t]||t} = 几${FX_ZH[c]||c}？`:`1 ${FX_ZH[c]||c} = 几${FX_ZH[t]||t}？`;
 const fxToRate=(c,v)=>{const n=Number(String(v??'').replace(/,/g,''));return n>0?(FX_WEAK.includes(c)?Math.round(1e6/n)/1e6:n):0;};
 let targets=null;
 async function loadTargets(){if(!targets){const [{data,error}]=await Promise.all([sb.rpc('renovation_expense_targets'),ExpenseTypes.load(sb)]);if(error)throw error;targets=data||{};}return targets;}
 const OTYPE=ExpenseTypes.all;
 function makeAttach(x,host,optional){
  // 马币的租金、水电这类默认就归到门店开销
  // 目前只在用 001 Austin（新山店），其他门店不用：默认选它
  const one=((targets.all_stores||[]).find(s=>/austin/i.test(s.name||''))||{}).id||'';
  const overhead=x.currency==='MYR'&&/租金|水电|电费|手续费|秘书|执照|垃圾|话费|维修/.test(x.category||'');
  const st={kind:optional?(overhead&&one?'store':''):'project',q:'',hits:[],sel:null,wo:'',store:one,cat:'material',payee:x.counterparty||'',rate:'',note:'',err:'',aname:x.description||'',months:'36',otype:/工资|薪|salary|gaji|payroll/i.test((x.description||'')+(x.category||''))?'salary':/社保|epf|kwsp|socso|perkeso/i.test((x.description||'')+(x.category||''))?'statutory':/租金|rent|sewa/i.test((x.description||'')+(x.category||''))?'rent':/水电|电费|水费|网络|话费|tnb|tenaga|indah|unifi/i.test((x.description||'')+(x.category||''))?'utility':'',ostaff:'',omonth:(x.entry_date||'').slice(0,7)};
  const tCur=()=>st.kind==='store'||st.kind==='asset'?(/国内|合屋整装/.test((targets.all_stores||[]).find(s=>s.id===st.store)?.name||'')?'CNY':'MYR'):st.kind==='order'?(st.sel?.currency||'MYR'):'MYR';
  const conv=()=>{const r=fxToRate(x.currency,st.rate);return st.kind&&x.currency!==tCur()&&r>0?`${MONEY(x.amount,x.currency)} 折合 ${MONEY(Math.round(x.amount*r*100)/100,tCur())}，算进那张单的成本`:'填当天换汇或扣款时的汇率，下面会算出折合多少马币'};
  const draw=()=>{const C=tCur(),need=st.kind&&x.currency!==C;
   host.innerHTML=`<div style="border:1px solid var(--line);border-radius:12px;padding:12px;background:var(--soft)"><b style="font-size:14px">归到订单，算进成本${optional?'（可选）':''}</b>
    <div class="row-actions" style="margin:8px 0 10px">${[...(optional?[['','不归']]:[]),['project','整装单'],['order','普通订单'],['store','门店 / 公司日常开销'],['asset','门店资产（分摊）']].map(([k,n])=>`<button type="button" class="btn ${st.kind===k?'':'secondary'}" data-ak="${k}">${n}</button>`).join('')}</div>
    ${!st.kind?'<p class="sub" style="margin:0">只有换汇、户口转账、还垫付、转给其他公司这类不算成本的钱才选「不归」。经营费用必须选归处。</p>':`
    ${st.kind==='asset'?`<p class="sub" style="margin:0 0 8px">门店装修、展厅样品、空调、车、电脑这类用好几年的投入：记总额，按月分摊进门店开销，不会让某一个月看起来巨亏。</p>
     <label style="display:block;margin-bottom:10px"><span>资产名称</span><input data-a="aname" value="${esc(st.aname)}" maxlength="200" style="width:100%"></label>
     <label style="display:block;margin-bottom:10px"><span>分几个月摊（默认 36 个月 = 3 年）</span><input data-a="months" inputmode="numeric" value="${esc(st.months)}" style="width:100%"></label>`:''}
    ${st.kind==='store'||st.kind==='asset'?`<label style="display:block;margin-bottom:10px"><span>哪家门店 / 公司</span><select data-a="store" style="width:100%"><option value="">请选</option>${(targets.all_stores||[]).filter(s=>s.active!==false||s.is_entity).map(s=>`<option value="${s.id}"${st.store===s.id?' selected':''}>${esc(s.name)}</option>`).join('')}</select></label>${st.kind==='store'?`<div style="margin-bottom:10px"><span class="sub">开销小类</span><div class="row-actions" style="margin:4px 0 0">${Object.entries(OTYPE).map(([k,n])=>`<button type="button" class="btn ${st.otype===k?'':'secondary'}" data-aot="${k}" style="padding:4px 10px;min-height:32px">${n}</button>`).join('')}${ExpenseTypes.addBtn('btn secondary')}</div>${ExpenseTypes.delBtn(st.otype)}${st.otype==='salary'||st.otype==='statutory'?`<div style="display:flex;gap:8px;margin-top:8px;flex-wrap:wrap"><label style="flex:1 1 160px"><span>${st.otype==='salary'?'哪个员工':'哪个员工（全员写「全员」）'}</span><input data-a="ostaff" value="${esc(st.ostaff)}" maxlength="80" style="width:100%"></label><label style="flex:1 1 140px"><span>哪个月</span><input type="month" data-a="omonth" value="${esc(st.omonth)}" style="width:100%"></label></div>`:''}</div>`:''}`
     :st.sel?`<div style="padding:9px 11px;border:2px solid var(--green);border-radius:10px;margin-bottom:10px;background:var(--surface)"><b>${esc(st.sel.no)}</b> · ${esc(st.sel.customer_name||'')} <button type="button" class="btn secondary" data-aclear style="float:right;padding:2px 10px;min-height:0">换一张</button></div>
      ${st.kind==='project'?`<label style="display:block;margin-bottom:10px"><span>哪个子订单</span><select data-a="wo" style="width:100%"><option value="">整单公共（清运、运费等）</option>${(st.sel.work_orders||[]).map(w=>`<option value="${w.id}"${st.wo===w.id?' selected':''}>${esc(w.name)}</option>`).join('')}</select></label>`:''}`
     :`<label style="display:block;margin-bottom:6px"><span>搜${st.kind==='project'?'合同号 / 业主 / 地址':'订单号 / 客户'}</span><input data-a="q" value="${esc(st.q)}" placeholder="至少 2 个字" autocomplete="off" style="width:100%"></label>
      <div>${st.hits.filter(h=>h.kind===st.kind).map((h,i)=>`<button type="button" class="btn secondary" data-ahit="${i}" style="display:block;width:100%;text-align:left;margin:0 0 6px"><b>${esc(h.no)}</b> · ${esc(h.customer_name||'')} <span class="sub">${esc(h.address||h.description||'')}</span></button>`).join('')||(st.q.trim().length>=2?'<p class="sub">没找到。</p>':'')}</div>`}
    ${st.kind!=='store'&&st.kind!=='asset'?`<label style="display:block;margin-bottom:10px"><span>费用类别</span><select data-a="cat" style="width:100%">${Object.entries(CATS).map(([k,n])=>`<option value="${k}"${st.cat===k?' selected':''}>${n}</option>`).join('')}</select></label>`:''}
    ${st.kind==='asset'?'':`<label style="display:block;margin-bottom:10px"><span>付给谁</span><input data-a="payee" value="${esc(st.payee)}" maxlength="120" style="width:100%"></label>`}
    ${need?`<label style="display:block;margin-bottom:4px"><span>付款当天的汇率：${fxAsk(x.currency,C)}</span><input data-a="rate" inputmode="decimal" value="${esc(st.rate)}" placeholder="${FX_WEAK.includes(x.currency)?'例：1.57（1 马币换 1.57 人民币）':'例：3.45'}" style="width:100%"></label><p class="sub" data-aconv style="margin:0 0 10px">${conv()}</p>`:''}
    ${optional?'':`<label style="display:block;margin-bottom:10px"><span>备注（可不填）</span><input data-a="note" value="${esc(st.note)}" style="width:100%"></label>`}`}
    <p class="msg err" style="margin:4px 0 0">${esc(st.err)}</p></div>`;
  };
  // 人民币支出：带出那天之前最近一次实际换汇的汇率，可以改
  if(x.currency==='CNY')sb.rpc('finance_fx_latest',{p_on:x.entry_date||null}).then(({data})=>{if(!data||st.rate)return;st.rate=String(data.rate);const i=host.querySelector('[data-a="rate"]');if(i){i.value=st.rate;const c=host.querySelector('[data-aconv]');if(c)c.textContent=conv()+`（${data.date} 实际换汇的汇率）`;}},()=>{});
  let timer=null;
  host.addEventListener('input',e=>{const a=e.target.dataset.a;if(!a)return;
   if(a==='payee')st.payee=e.target.value;if(a==='ostaff')st.ostaff=e.target.value;if(a==='omonth')st.omonth=e.target.value;if(a==='note')st.note=e.target.value;if(a==='aname')st.aname=e.target.value;if(a==='months')st.months=e.target.value;
   if(a==='rate'){st.rate=e.target.value;const c=host.querySelector('[data-aconv]');if(c)c.textContent=conv();}
   if(a==='q'){st.q=e.target.value;clearTimeout(timer);timer=setTimeout(async()=>{if(st.q.trim().length<2)return;const {data,error}=await sb.rpc('renovation_expense_search',{p_q:st.q.trim(),p_all:true});st.hits=error?[]:(data||[]);st.err=error?error.message:'';draw();const i=host.querySelector('[data-a="q"]');if(i){i.focus();i.setSelectionRange(i.value.length,i.value.length);}},300);}});
  host.addEventListener('change',e=>{const a=e.target.dataset.a;if(a==='store'){st.store=e.target.value;draw();}if(a==='wo')st.wo=e.target.value;if(a==='cat')st.cat=e.target.value;});
  host.addEventListener('click',e=>{const t=e.target;
   const k=t.closest('[data-ak]');if(k){st.kind=k.dataset.ak;st.sel=null;st.hits=[];st.q='';st.err='';return draw();}
   const h=t.closest('[data-ahit]');if(h){st.sel=st.hits.filter(y=>y.kind===st.kind)[Number(h.dataset.ahit)];st.wo='';st.err='';return draw();}
   if(t.closest('[data-aclear]')){st.sel=null;return draw();}
   const ot=t.closest('[data-aot]');if(ot){st.otype=ot.dataset.aot;st.err='';return draw();}});
  host.addEventListener('et-added',e=>{st.otype=e.detail;st.err='';draw();});host.addEventListener('et-removed',()=>{st.otype='';draw();});
  draw();
  return {
   // {skip:true} 不归；{d} 要归；{err} 还没填好
   payload(){if(!st.kind)return {skip:true};const d={category:st.cat,payee:st.payee.trim(),note:st.note.trim()};
    if(st.kind==='asset'){if(!st.store)return {err:'门店资产：请选门店'};const m=Number(st.months);if(!(m>=1&&m<=120))return {err:'门店资产：分摊月数要在 1 到 120 之间'};d.asset=true;d.store_id=st.store;d.name=st.aname.trim();d.months=m;}
    else if(st.kind==='store'){if(!st.store)return {err:'归到订单：请选门店'};if(!st.otype)return {err:'门店开销：请选小类（没有合适的就点「＋ 自己加」）'};if(st.otype==='salary'&&!st.ostaff.trim())return {err:'员工工资：请写是哪个员工'};d.store_id=st.store;d.otype={type:st.otype,staff:st.ostaff.trim(),month:st.omonth};}
    else{if(!st.sel)return {err:'归到订单：请先搜出并点选单子'};d[st.kind==='project'?'project_id':'order_id']=st.sel.id;if(st.wo)d.work_order_id=st.wo;}
    if(x.currency!==tCur()){const r=fxToRate(x.currency,st.rate);if(!(r>0))return {err:`归到订单：请填汇率（${fxAsk(x.currency,tCur())}）`};d.fx_rate=r;}
    return {d};},
   fail(msg){st.err=msg;draw();}
  };
 }
 // 流水里可能已经有这一笔：问清楚是同一笔还是另一笔
 async function sameAsk(run){const r=await run({});if(r.error?.code!=='HZSAM')return r;const hit=JSON.parse(r.error.details||'[]').find((c,i,a)=>confirm(`总账里已经有银行流水 ${c.text}。\n\n是不是就是这一笔？${a.length>1?`（第 ${i+1} 笔，共 ${a.length} 笔）`:''}\n「确定」= 是同一笔，直接用那一行，不多记\n「取消」= 不是${i+1<a.length?'，看下一笔':'，另外记一笔'}`));return run({same:hit?hit.id:'no'});}
 // 系统里已有同金额的请款：先问清楚，确定是另一笔才再记一次
 async function dupAsk(run){let r=await run({});if(r.error?.code==='HZDUP'){if(!confirm(r.error.message+'。\n\n如果就是同一笔：点「取消」，到「银行核对 → 付款对账」导入流水，把它们配上。\n确定是两笔不同的钱，才点「确定」再记一次。'))throw new Error('没有记：'+r.error.message);r=await run({not_dup:'true'});}return r;}
 async function attachSave(x,d){if(d.asset){const {data,error}=await dupAsk(k=>sb.rpc('finance_asset_create',{p_data:{...k,ledger_id:x.id,store_id:d.store_id,name:d.name,months:d.months,fx_rate:d.fx_rate,note:d.note}}));if(error)throw error;return data;}const ot=d.otype;delete d.otype;const {data,error}=await dupAsk(k=>sb.rpc('company_ledger_to_expense',{p_entry:x.id,p_data:{...d,...k}}));if(error)throw error;if(ot&&data?.expense_id){const r=await sb.rpc('expense_set_overhead_type',{p_id:data.expense_id,p_type:ot.type,p_staff:ot.staff,p_month:ot.type==='salary'||ot.type==='statutory'?ot.month:''});if(r.error)throw r.error;}return data;}
 // 进账的来由：哪张整装单 / 订单，或写明
 const looksInterest=x=>x.direction==='in'&&/interest|利息/i.test(`${x.description||''} ${x.category||''}`);
 function makeSource(x,host){
  const st={kind:looksInterest(x)?'interest':'project',q:'',hits:[],sel:null,note:'',err:''};
  const draw=()=>{host.innerHTML=`<div style="border:1px solid var(--line);border-radius:12px;padding:12px;background:var(--soft)"><b style="font-size:14px">这笔钱从哪来（营业收入必须写）</b>
   <div class="row-actions" style="margin:8px 0 10px">${[['project','整装单的客户付款'],['order','普通订单的客户付款'],['interest','银行利息'],['other','其他（写明）']].map(([k,n])=>`<button type="button" class="btn ${st.kind===k?'':'secondary'}" data-sk="${k}">${n}</button>`).join('')}</div>
   ${st.kind==='interest'?'<p class="sub" style="margin:0">记成「银行利息」，不用选单子。</p>':st.kind==='other'?`<label style="display:block"><span>来由</span><input data-s="note" value="${esc(st.note)}" placeholder="例：卖废料 / 平台返现" style="width:100%"></label>`
    :st.sel?`<div style="padding:9px 11px;border:2px solid var(--green);border-radius:10px;background:var(--surface)"><b>${esc(st.sel.no)}</b> · ${esc(st.sel.customer_name||'')} <button type="button" class="btn secondary" data-sclear style="float:right;padding:2px 10px;min-height:0">换一张</button></div><p class="sub" style="margin:6px 0 0">客户付款也要让门店在整装单 / 订单里登记收款，每期收款进度才对得上。</p>`
    :`<label style="display:block;margin-bottom:6px"><span>搜${st.kind==='project'?'合同号 / 业主 / 地址':'订单号 / 客户'}</span><input data-s="q" value="${esc(st.q)}" placeholder="至少 2 个字" autocomplete="off" style="width:100%"></label>
     <div>${st.hits.filter(h=>h.kind===st.kind).map((h,i)=>`<button type="button" class="btn secondary" data-shit="${i}" style="display:block;width:100%;text-align:left;margin:0 0 6px"><b>${esc(h.no)}</b> · ${esc(h.customer_name||'')}</button>`).join('')||(st.q.trim().length>=2?'<p class="sub">没找到。</p>':'')}</div>`}
   <p class="msg err" style="margin:4px 0 0">${esc(st.err)}</p></div>`;};
  let timer=null;
  host.addEventListener('input',e=>{const a=e.target.dataset.s;if(a==='note')st.note=e.target.value;
   if(a==='q'){st.q=e.target.value;clearTimeout(timer);timer=setTimeout(async()=>{if(st.q.trim().length<2)return;const {data,error}=await sb.rpc('renovation_expense_search',{p_q:st.q.trim(),p_all:true});st.hits=error?[]:(data||[]);st.err=error?error.message:'';draw();const i=host.querySelector('[data-s="q"]');if(i){i.focus();i.setSelectionRange(i.value.length,i.value.length);}},300);}});
  host.addEventListener('click',e=>{const t=e.target;const k=t.closest('[data-sk]');if(k){st.kind=k.dataset.sk;st.sel=null;st.hits=[];st.q='';st.err='';return draw();}
   const h=t.closest('[data-shit]');if(h){st.sel=st.hits.filter(y=>y.kind===st.kind)[Number(h.dataset.shit)];return draw();}if(t.closest('[data-sclear]')){st.sel=null;return draw();}});
  draw();
  return {payload(){if(st.kind==='interest')return {d:{note:'银行利息'}};if(st.kind==='other')return st.note.trim()?{d:{note:st.note.trim()}}:{err:'来由：请写明这笔钱从哪来'};if(!st.sel)return {err:'来由：请搜出并点选是哪张单'};return {d:{[st.kind==='project'?'project_id':'order_id']:st.sel.id}};},fail(m){st.err=m;draw();}};
 }
 // 还没归的：支出没归处、进账没来由、人和配对没写
 const PERSON=['capital','owner_advance','owner_repayment','shareholder_loan'],PAIR=['fx_exchange','transfer','intercompany'];
 const missing=x=>x.status!=='void'&&(x.entry_kind==='unclassified'||(x.direction==='out'&&x.entry_kind==='operating_expense'&&!x.expense_id&&!x.asset_id)||(x.direction==='in'&&x.entry_kind==='income'&&!x.income_project_id&&!x.income_order_id&&!String(x.income_note||'').trim())||(PERSON.includes(x.entry_kind)&&!String(x.counterparty||'').trim())||(PAIR.includes(x.entry_kind)&&!String(x.pair_key||'').trim()&&!String(x.counterparty||'').trim()));
 async function openToExpense(id){
  const x=entries.find(r=>r.id===id);if(!x)return;await loadTargets();
  const dlg=document.createElement('dialog');
  dlg.style.cssText='border:1px solid var(--line);border-radius:16px;padding:18px;width:min(560px,calc(100vw - 24px));color:var(--ink);background:var(--surface);box-shadow:0 24px 80px #0003';
  dlg.innerHTML=`<h3 style="margin:0 0 4px">归到订单</h3><p class="sub" style="margin:0 0 12px">${esc(x.entry_date||'')} · <b>${MONEY(x.amount,x.currency)}</b> · ${esc(x.description||'')}${x.counterparty?' · '+esc(x.counterparty):''}<br>确认后在那张单记一笔「已付款」的支出；这笔总账会标出归到了哪里，只能归一次。</p><div id="a-host"></div>
   <div class="row-actions" style="justify-content:flex-end;margin-top:12px"><button type="button" class="btn secondary" data-cancel>取消</button><button type="button" class="btn" data-ok>确认归过去</button></div>`;
  document.body.append(dlg);
  const at=makeAttach(x,dlg.querySelector('#a-host'),false);
  dlg.addEventListener('click',async e=>{if(e.target.closest('[data-cancel]'))return dlg.close();const ok=e.target.closest('[data-ok]');if(!ok)return;
   const p=at.payload();if(p.err)return at.fail(p.err);ok.disabled=true;
   try{const r=await attachSave(x,p.d);dlg.close();await load();setMsg(p.d.asset?`已记成 ${r.where}：总额 ${MONEY(r.amount,r.currency)}，每月摊 ${MONEY(r.monthly,r.currency)} 进门店开销。`:`已归到 ${r.where}：记了一笔已付款支出 ${MONEY(r.amount,r.currency)}，算进这一单的成本。`);}catch(err){ok.disabled=false;at.fail(err.message||String(err));}});
  dlg.showModal();dlg.addEventListener('close',()=>dlg.remove());
 }

 // 自动归类：①系统按规则能确定的直接归好并确认；②剩下的交给 AI 出建议，财务勾选后才确认；对不上的留给人工审核
 let aiSug=null,aiRate='',aiNote={};
 async function autoClassify(){
  setMsg('正在按以前的归法自动归…');
  const {data:auto,error}=await sb.rpc('finance_ledger_auto_classify');if(error)throw error;
  await load();
  const todo=entries.filter(x=>x.status!=='void'&&missing(x)).slice(0,40);
  const head=`系统自动归了 ${Number(auto?.interest||0)+Number(auto?.history||0)+Number(auto?.store||0)} 笔（银行利息 ${auto?.interest||0}、门店租金 / 水电等 ${auto?.store||0}、按以前归法 ${auto?.history||0}）。`;
  if(!todo.length){aiSug=null;drawAi();setMsg(head+'没有要 AI 判断的了。');return;}
  setMsg(head+`正在让 AI 判断剩下的 ${todo.length} 笔…（约 30–60 秒）`);
  const {data,error:e2}=await sb.functions.invoke('ledger-classify-ai',{body:{items:todo.map(x=>({id:x.id,date:x.entry_date,direction:x.direction,amount:x.amount,currency:x.currency,description:x.description,counterparty:x.counterparty,category:x.category}))}});
  if(e2||data?.error){let m=data?.error||'';try{m=m||(await e2.context.json()).error}catch{};throw new Error(m||'AI 归类没成功，可能还没部署 ledger-classify-ai');}
  aiSug=(data.items||[]).map(s=>({...s,x:entries.find(r=>r.id===s.id),pick:s.confidence>=0.8&&s.kind!=='unclassified'&&(s.dest!=='none'||!['operating_expense','income'].includes(s.kind))}));
  drawAi();setMsg(head+`AI 给了 ${aiSug.length} 笔建议（${data.engine||'AI'}）。绿色是有把握的，已默认勾选；黄色的请人工看。`);
 }
 const DESTL=s=>s.dest==='project'?`整装 ${s.contract_no} · ${s.work_order||'整单公共'} · ${({material:'材料',labour:'工人',subcontract:'外包 / 厂家',transport:'运输',misc:'杂费',commission:'佣金'})[s.category]||s.category}`:s.dest==='store'?`${s.store} · 门店 / 公司日常开销`:s.dest==='asset'?`${s.store} · 门店资产（分摊 36 个月）`:s.dest==='income_project'?`来自整装 ${s.contract_no} 的客户付款`:s.dest==='income_other'?`来由：${s.source_note}`:'—';
 function drawAi(){
  let box=$('ai-box');if(!box){box=document.createElement('section');box.id='ai-box';box.className='panel';document.querySelector('#totals').after(box);}
  if(!aiSug){box.remove();return;}
  const needRate=aiSug.some(s=>s.pick&&s.x?.currency==='CNY'&&['project','store','asset'].includes(s.dest)&&!/国内|合屋整装/.test(s.store||''));
  box.innerHTML=`<div class="panelhead"><h3>AI 建议归类（${aiSug.length} 笔）</h3><div class="row-actions"><button class="btn secondary" type="button" data-ai-bulk="all">全选</button><button class="btn secondary" type="button" data-ai-bulk="sure">只选有把握的</button><button class="btn secondary" type="button" data-ai-bulk="none">全不选</button><button class="btn secondary" type="button" data-ai-close>收起</button></div></div>
   <p class="sub" style="margin:0 0 8px">勾选的会按建议确认入账；不对的取消勾选，留在「还没归的」里人工审核。绿色把握大，黄色要人看。</p>

   <div class="scroll"><table><thead><tr><th></th><th>流水</th><th class="num">金额</th><th>AI 建议</th><th>理由</th></tr></thead><tbody>
   ${aiSug.map((s,i)=>{const x=s.x||{},ok=s.confidence>=0.8;return `<tr style="background:${ok?'#eef7f0':'#fff8e6'}"><td><input type="checkbox" data-ai-pick="${i}" ${s.pick?'checked':''} style="width:18px;height:18px"></td>
    <td>${esc(x.entry_date||'')}<div class="sub">${esc(x.description||'')}${x.counterparty?' · '+esc(x.counterparty):''}</div></td><td class="num">${x.direction==='in'?'+':'−'} ${MONEY(x.amount,x.currency)}</td>
    <td><b>${esc(LABEL[s.kind]||s.kind)}</b><div class="sub">${esc(DESTL(s))}${s.person?' · '+esc(s.person):''}</div></td><td><span class="pill ${ok?'ok':'review'}">把握 ${Math.round(s.confidence*100)}%</span><div class="sub">${esc(s.reason)}</div></td></tr>`;}).join('')}
   </tbody></table></div>
   <div class="actions" style="margin-top:10px;align-items:flex-end">${needRate?`<label style="display:block;max-width:300px;font-size:12px;color:var(--muted)">勾选里有人民币要算进马来西亚的单，这批的汇率：1 马币 = 几人民币？<input id="ai-rate" inputmode="decimal" value="${esc(aiRate)}" placeholder="例：1.57" style="width:100%;border:1px solid var(--line);border-radius:8px;padding:8px;font-size:15px"></label>`:''}<button class="btn" type="button" data-ai-apply>按建议确认勾选的（${aiSug.filter(s=>s.pick).length} 笔）</button></div>
   <p class="msg ${aiNote.err?'err':''}" id="ai-note" style="margin:8px 0 0">${esc(aiNote.text||'')}</p>`;
 }
 async function applyAi(btn){
  const picks=aiSug.filter(s=>s.pick&&s.x);const note=(text,err)=>{aiNote={text,err};const n=$('ai-note');if(n){n.textContent=text;n.className='msg'+(err?' err':'');}};
  if(!picks.length){note('没有勾选。',true);return;}
  const r162=Number(String(aiRate).replace(/,/g,''));
  if(picks.some(s=>s.x.currency==='CNY'&&['project','store','asset'].includes(s.dest)&&!/国内|合屋整装/.test(s.store||''))&&!(r162>0)){note('请先在左边填汇率（1 马币 = 几人民币），再点确认。',true);$('ai-rate')?.focus();return;}
  btn.disabled=true;let ok=0,fail=[];note('正在确认…');
  for(const s of picks){const x=s.x;
   try{
    const cnyToMy=x.currency==='CNY'&&['project','store','asset'].includes(s.dest)&&!/国内|合屋整装/.test(s.store||'');
    if(cnyToMy&&!(r162>0))throw new Error('要填汇率');
    const fx=cnyToMy?Math.round(1e6/r162)/1e6:undefined;
    if(s.dest==='project')await attachSave(x,{project_id:s.project_id,work_order_id:s.work_order_id||undefined,category:s.category||'material',payee:x.counterparty||'',note:'AI 建议，财务勾选确认',fx_rate:fx});
    else if(s.dest==='store')await attachSave(x,{store_id:s.store_id,payee:x.counterparty||'',note:'AI 建议，财务勾选确认',fx_rate:fx});
    else if(s.dest==='asset')await attachSave(x,{asset:true,store_id:s.store_id,name:x.description||'门店资产',months:36,fx_rate:fx,note:'AI 建议'});
    else if(s.dest==='income_project'){const {error}=await sb.rpc('company_ledger_set_source',{p_entry:x.id,p_data:{project_id:s.project_id}});if(error)throw error;}
    else if(s.dest==='income_other'){const {error}=await sb.rpc('company_ledger_set_source',{p_entry:x.id,p_data:{note:s.source_note||'AI 判断'}});if(error)throw error;}
    if(x.status==='review'||s.kind!==x.entry_kind||s.person){const {error}=await sb.rpc('company_ledger_set_status',{p_id:x.id,p_status:x.status==='void'?'void':'confirmed',p_kind:s.kind,p_counterparty:s.person||x.counterparty||null});if(error)throw error;}
    ok++;btn.textContent=`正在确认… ${ok}/${picks.length}`;
   }catch(e){fail.push(`${x.entry_date} ${x.description}：${e.message||e}`);}
  }
  aiSug=aiSug.filter(s=>!s.pick||fail.some(f=>f.startsWith(`${s.x?.entry_date} ${s.x?.description}`)));
  const t=`已按建议确认 ${ok} 笔。`+(fail.length?` ${fail.length} 笔没成功，留给人工：${fail.slice(0,3).join('；')}${fail.length>3?'…':''}`:'');
  aiNote={text:t,err:fail.length>0};await load();drawAi();setMsg(t,fail.length>0);
 }
 document.addEventListener('click',e=>{
  if(e.target.closest('#auto-classify'))return run(autoClassify);
  if(e.target.closest('[data-ai-close]')){aiSug=null;return drawAi();}
  const p=e.target.closest('[data-ai-pick]');if(p){aiSug[Number(p.dataset.aiPick)].pick=p.checked;aiNote={};return drawAi();}
  const a=e.target.closest('[data-ai-apply]');if(a)return run(()=>applyAi(a));
 });
 document.addEventListener('input',e=>{if(e.target.id==='ai-rate')aiRate=e.target.value;});

 // 批量归类：列表里勾选多笔，一次选性质和归处，全部归好并确认
 const picked=new Set();
 function batchBar(){let bar=$('batch-bar');if(!bar){bar=document.createElement('div');bar.id='batch-bar';bar.style.cssText='position:sticky;top:0;z-index:5;display:flex;gap:8px;align-items:center;flex-wrap:wrap;background:var(--surface);border:2px solid var(--green);border-radius:12px;padding:8px 12px;margin:8px 0';document.querySelector('.filters').after(bar);}
  if(!picked.size){bar.remove();return;}
  const sel=entries.filter(x=>picked.has(x.id)),sum={};sel.forEach(x=>{const k=x.currency+(x.direction==='in'?' 进':' 出');sum[k]=(sum[k]||0)+Number(x.amount);});
  bar.innerHTML=`<b>已勾选 ${picked.size} 笔</b><span class="sub">${Object.entries(sum).map(([k,v])=>`${k} ${MONEY(v,k.slice(0,3))}`).join(' · ')}</span><button class="btn" type="button" data-batch-go>批量归类</button><button class="btn secondary" type="button" data-batch-clear>取消勾选</button>`;}
 async function openBatch(){
  const sel=entries.filter(x=>picked.has(x.id)&&x.status!=='void');if(!sel.length)return;await loadTargets();
  const outs=sel.filter(x=>x.direction==='out'),ins=sel.filter(x=>x.direction==='in');
  const rep=outs.find(x=>x.currency==='CNY')||outs[0]||sel[0];
  const dlg=document.createElement('dialog');
  dlg.style.cssText='border:1px solid var(--line);border-radius:16px;padding:18px;width:min(620px,calc(100vw - 24px));color:var(--ink);background:var(--surface);box-shadow:0 24px 80px #0003';
  dlg.innerHTML=`<h3 style="margin:0 0 4px">批量归类 ${sel.length} 笔</h3><p class="sub" style="margin:0 0 12px">支出 ${outs.length} 笔、进账 ${ins.length} 笔。选好后这几笔全部按同样的归法归好并确认入账；哪笔不行会列出来，留给人工。</p>
   <label style="display:block;margin-bottom:10px;font-size:12px;color:var(--muted)">账务性质<select id="b-kind" style="width:100%;border:1px solid var(--line);border-radius:8px;padding:8px">${ins.length&&!outs.length?kindsIn:kinds}</select></label>
   <div id="b-host"></div><label id="b-person-l" style="display:none;margin:10px 0;font-size:12px;color:var(--muted)">对方（是谁 / 哪个户口 / 哪家公司）<input id="b-person" style="width:100%;border:1px solid var(--line);border-radius:8px;padding:8px"></label>
   <p class="msg err" id="b-err" style="margin:8px 0 0"></p>
   <div class="row-actions" style="justify-content:flex-end;margin-top:12px"><button type="button" class="btn secondary" data-cancel>取消</button><button type="button" class="btn" data-ok>全部归好并确认</button></div>`;
  document.body.append(dlg);
  const kindSel=dlg.querySelector('#b-kind');kindSel.value=outs.length&&!ins.length?'operating_expense':ins.length&&!outs.length?'income':'unclassified';
  let at=null,so=null;
  const setup=()=>{const k=kindSel.value,host=dlg.querySelector('#b-host');host.innerHTML='';at=null;so=null;
   if(k==='operating_expense'&&outs.length){at=makeAttach(rep,host,false);}
   else if(k==='income'&&ins.length){so=makeSource(ins.every(looksInterest)?ins[0]:{},host);}
   dlg.querySelector('#b-person-l').style.display=PERSON.includes(k)||PAIR.includes(k)?'block':'none';};
  kindSel.onchange=setup;setup();
  dlg.addEventListener('click',async e=>{if(e.target.closest('[data-cancel]'))return dlg.close();const ok=e.target.closest('[data-ok]');if(!ok)return;
   const err=m=>{dlg.querySelector('#b-err').textContent=m;},interest=kindSel.value==='bank_interest',k=interest?'income':kindSel.value,person=dlg.querySelector('#b-person').value.trim();
   if(k==='unclassified')return err('请选账务性质');
   if((PERSON.includes(k)||PAIR.includes(k))&&!person)return err('请在「对方」写是谁 / 哪个户口 / 哪家公司');
   if(k==='operating_expense'&&ins.length)return err('勾选里有进账，不能当经营费用；请只勾支出');
   if(k==='income'&&outs.length)return err('勾选里有支出，不能当营业收入；请只勾进账');
   const ap=at?at.payload():null;if(ap?.err)return at.fail(ap.err);
   const sp=interest?INTEREST:so?so.payload():null;if(sp?.err)return so.fail(sp.err);
   ok.disabled=true;let n=0;const fail=[];
   for(const x of sel){try{
     if(k==='operating_expense'&&!x.expense_id&&!x.asset_id)await attachSave(x,{...ap.d,payee:ap.d.payee||x.counterparty||'',name:ap.d.asset?(x.description||ap.d.name):undefined});
     if(k==='income'&&sp?.d){const {error}=await sb.rpc('company_ledger_set_source',{p_entry:x.id,p_data:sp.d});if(error)throw error;}
     const {error}=await sb.rpc('company_ledger_set_status',{p_id:x.id,p_status:'confirmed',p_kind:k,p_counterparty:person||null,...(interest?{p_category:'利息'}:{})});if(error)throw error;
     n++;ok.textContent=`正在归… ${n}/${sel.length}`;picked.delete(x.id);
    }catch(e2){fail.push(`${x.entry_date||''} ${x.description||''}：${e2.message||e2}`);}}
   dlg.close();await load();batchBar();setMsg(`已批量归好并确认 ${n} 笔。`+(fail.length?` ${fail.length} 笔没成功，仍保持勾选，留给人工：${fail.slice(0,3).join('；')}${fail.length>3?'…':''}`:''),fail.length>0);
  });
  dlg.showModal();dlg.addEventListener('close',()=>dlg.remove());
 }
 document.addEventListener('change',e=>{
  const c=e.target.closest('[data-pick]');if(c){c.checked?picked.add(c.dataset.pick):picked.delete(c.dataset.pick);batchBar();return;}
  if(e.target.id==='pick-all'){visible().filter(x=>x.status!=='void').forEach(x=>e.target.checked?picked.add(x.id):picked.delete(x.id));draw();batchBar();}
 });
 document.addEventListener('click',e=>{
  if(e.target.closest('[data-batch-go]'))return run(openBatch);
  if(e.target.closest('[data-batch-clear]')){picked.clear();draw();batchBar();return;}
  const ab=e.target.closest('[data-ai-bulk]');if(ab&&aiSug){aiSug.forEach(s=>{s.pick=ab.dataset.aiBulk==='all'?true:ab.dataset.aiBulk==='sure'?(s.confidence>=0.8&&s.kind!=='unclassified'):false;});drawAi();}
 });

 // ---------- 记账功能：凭证照片、户口下拉、换汇/转账一步记、月度报表、折合金额 ----------
 const COMMON_ACCTS={MYR:['UOB 马币','马币现金'],CNY:['国内银行','支付宝','微信','人民币现金']};
 function accountsFor(c){const seen=new Set();(lastBal||[]).filter(a=>a.currency===c&&a.kind!=='advance').forEach(a=>seen.add(a.account));entries.filter(x=>x.currency===c&&x.account_name&&!/垫付/.test(x.account_name)).forEach(x=>seen.add(x.account_name));COMMON_ACCTS[c].forEach(a=>seen.add(a));return [...seen];}
 function fillAccounts(){const dl=$('acct-list');if(dl)dl.innerHTML=accountsFor($('f-currency').value||side).map(a=>`<option value="${esc(a)}">`).join('');}
 async function shrinkImg(file){if(!/^image\//.test(file.type)||file.type==='image/gif')return file;const img=await createImageBitmap(file).catch(()=>null);if(!img)return file;const k=Math.min(1,1600/Math.max(img.width,img.height)),c=document.createElement('canvas');c.width=Math.round(img.width*k);c.height=Math.round(img.height*k);c.getContext('2d').drawImage(img,0,0,c.width,c.height);return await new Promise(r=>c.toBlob(b=>r(b||file),'image/jpeg',.82));}
 async function uploadDoc(file){const pdf=file.type==='application/pdf',blob=await shrinkImg(file);if(blob.size>8*1024*1024)throw new Error('凭证文件太大（最多 8MB）');const d=new Date(),day=`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;const path=`${currentUserId}/ledger-${day}-${crypto.randomUUID()}.${pdf?'pdf':'jpg'}`;const {error}=await sb.storage.from('renovation-expenses').upload(path,blob,{contentType:pdf?'application/pdf':'image/jpeg',upsert:false});if(error)throw new Error('凭证上传失败：'+error.message);return path;}
 // 换汇后补发票：传上去就不再提醒
 async function addDocs(id,files){const x=entries.find(r=>r.id===id);if(!x||!files.length)return;const old=x.docs||[];if(old.length+files.length>6)throw new Error('凭证最多 6 张');setMsg('正在上传…');const docs=[...old];for(const f of files)docs.push(await uploadDoc(f));const {error}=await sb.rpc('company_ledger_set_docs',{p_id:id,p_docs:docs});if(error)throw error;await load();setMsg('发票已补上，不再提醒。');}
 async function openLDoc(path){const w=window.open('','_blank');const {data,error}=await sb.storage.from('renovation-expenses').createSignedUrl(path,600);if(error||!data?.signedUrl){w?.close();throw new Error('凭证打不开：'+(error?.message||'没有权限'));}if(w)w.location=data.signedUrl;else location.href=data.signedUrl;}
 // 归到订单的那笔：单子那边按什么币种、多少钱、什么汇率记的
 const EXP={};
 async function loadExpAmounts(){const ids=[...new Set(entries.filter(x=>x.expense_id&&x.expense_id!=='x'&&!EXP[x.expense_id]).map(x=>x.expense_id))];for(let i=0;i<ids.length;i+=150){const {data,error}=await sb.from('renovation_expenses').select('id,amount,currency,fx_rate').in('id',ids.slice(i,i+150));if(error)throw error;(data||[]).forEach(e=>{EXP[e.id]=e;});}}
 const rateText=(from,to,r)=>{r=Number(r);if(!(r>0))return '';const myrToCny=from==='CNY'&&to==='MYR'?1/r:from==='MYR'&&to==='CNY'?r:0;return myrToCny?`1 马币 = ${Math.round(myrToCny*10000)/10000} 人民币`:`汇率 ${r}`;};
 function fxNote(x){const e=EXP[x.expense_id];if(!e||e.currency===x.currency)return '';return ` · 折合 ${MONEY(e.amount,e.currency)}${e.fx_rate?`（${rateText(x.currency,e.currency,e.fx_rate)}）`:''}`;}
 // 换汇 / 转账：一个窗口记两边
 function dlgBox(id,html){let d=$(id);if(d)d.remove();d=document.createElement('dialog');d.id=id;d.style.cssText='border:1px solid var(--line);border-radius:16px;padding:18px;width:min(640px,calc(100vw - 24px));background:var(--surface);color:var(--ink)';d.innerHTML=html;document.body.append(d);d.showModal();d.addEventListener('close',()=>d.remove());return d;}
 async function openTransfer(){
  const today=new Date().toISOString().slice(0,10),other=side==='CNY'?'MYR':'CNY';
  const side3=(k,c,label)=>`<fieldset style="border:1px solid var(--line);border-radius:12px;padding:10px 12px;margin:0 0 10px"><legend style="font-weight:600">${label}</legend><div class="formgrid" style="grid-template-columns:110px 1fr 1fr"><label><span>币种</span><select data-t="${k}c"><option value="MYR"${c==='MYR'?' selected':''}>马币</option><option value="CNY"${c==='CNY'?' selected':''}>人民币</option></select></label><label><span>户口</span><input data-t="${k}a" list="t-${k}-list" placeholder="点一下选"><datalist id="t-${k}-list"></datalist></label><label><span>金额</span><input data-t="${k}m" inputmode="decimal" placeholder="0.00"></label></div></fieldset>`;
  const d=dlgBox('transfer-dlg',`<h3 style="margin:0 0 4px">换汇 / 转账</h3><p class="sub" style="margin:0 0 12px">一次记两边：从哪个户口付出去，哪个户口收到。币种不同就是换汇，系统自动算汇率、两边配对，直接算已确认。</p>
   ${side3('f',side,'从哪个户口付出')}${side3('t',other,'哪个户口收到')}
   <p id="t-rate" class="sub" style="margin:0 0 10px;color:var(--amber)"></p>
   <div class="formgrid"><label><span>日期</span><input data-t="date" type="date" value="${today}"></label><label><span>备注（可选）</span><input data-t="note" maxlength="300" placeholder="例：换汇给佛山厂家付货款"></label><label class="wide"><span>发票 / 凭证（换汇可以先不传，之后再补）</span><input data-t="docs" type="file" accept="image/*,application/pdf" multiple></label></div>
   <p class="msg err" id="t-err"></p><div class="actions" style="justify-content:flex-end;margin-top:10px"><button type="button" class="btn secondary" data-t-cancel>取消</button><button type="button" class="btn" data-t-ok>记下两边</button></div>`);
  const g=k=>d.querySelector(`[data-t="${k}"]`),num=k=>Number(String(g(k).value).replace(/,/g,''))||0;
  const lists=()=>{['f','t'].forEach(k=>{d.querySelector(`#t-${k}-list`).innerHTML=accountsFor(g(k+'c').value).map(a=>`<option value="${esc(a)}">`).join('');});};
  const rate=()=>{const fc=g('fc').value,tc=g('tc').value,fm=num('fm'),tm=num('tm');d.querySelector('#t-rate').textContent=fc!==tc&&fm>0&&tm>0?`汇率：${rateText(fc,tc,tm/fm)}`:fc===tc&&fm>0&&tm>0&&fm!==tm?'同币种转账两边金额要一样（手续费请另记一笔）':'';};
  lists();d.addEventListener('input',rate);d.addEventListener('change',e=>{if(/c$/.test(e.target.dataset.t||''))lists();rate();});
  g('fm').addEventListener('change',()=>{if(g('fc').value===g('tc').value&&!g('tm').value)g('tm').value=g('fm').value;rate();});
  d.querySelector('[data-t-cancel]').onclick=()=>d.close();
  d.querySelector('[data-t-ok]').onclick=async e=>{const err=d.querySelector('#t-err');err.textContent='';const b=e.target;try{
   if(!g('fa').value.trim()||!g('ta').value.trim())throw new Error('请选转出和转入的户口');if(!(num('fm')>0)||!(num('tm')>0))throw new Error('请填付出和收到的金额');
   const files=[...g('docs').files];if(files.length>6)throw new Error('凭证最多 6 张');b.disabled=true;const docs=[];for(const f of files)docs.push(await uploadDoc(f));
   const {data,error}=await sameAsk(k=>sb.rpc('company_ledger_transfer',{p_data:{...k,date:g('date').value,from_account:g('fa').value.trim(),from_currency:g('fc').value,from_amount:num('fm'),to_account:g('ta').value.trim(),to_currency:g('tc').value,to_amount:num('tm'),note:g('note').value.trim(),docs}}));if(error)throw error;
   d.close();await load();setMsg(`已记两边（编号 ${data?.pair_key||''}）${data?.rate?'，'+data.rate:''}。${data?.rate&&!docs.length?'发票还没传，已留「待补发票」提醒。':''}`);}catch(x){err.textContent=x?.message||String(x);b.disabled=false;}};
 }
 // 月度报表：这一边已确认的流水，按月 × 账务性质汇总，可导出 Excel 给会计
 async function allConfirmed(){const out=[];for(let from=0;;from+=1000){let q=sb.from('company_ledger_entries').select('entry_date,currency,direction,entry_kind,amount,account_name,description,counterparty,voucher_ref,expense_where,income_note,pair_key,review_note').eq('status','confirmed');q=side==='CNY'?q.eq('currency','CNY'):q.neq('currency','CNY');const {data,error}=await q.order('entry_date',{ascending:true}).range(from,from+999);if(error)throw error;out.push(...(data||[]));if(!data||data.length<1000)break;}return out;}
 async function openReport(){
  setMsg('正在汇总…');const rows=await allConfirmed();setMsg('');const cur=side==='CNY'?'CNY':'MYR',sideName=side==='CNY'?'国内账户 · 人民币':'马来西亚账户 · 马币';
  const months=[...new Set(rows.map(r=>(r.entry_date||'日期待补').slice(0,7)))].sort().reverse(),ks=Object.keys(LABEL).filter(k=>rows.some(r=>r.entry_kind===k));
  const cell={},tot={};rows.forEach(r=>{const m=(r.entry_date||'日期待补').slice(0,7),v=(r.direction==='in'?1:-1)*Number(r.amount);cell[m+'|'+r.entry_kind]=(cell[m+'|'+r.entry_kind]||0)+v;tot[r.entry_kind]=(tot[r.entry_kind]||0)+v;});
  const inOut=m=>rows.filter(r=>(r.entry_date||'日期待补').slice(0,7)===m).reduce((a,r)=>{a[r.direction]+=Number(r.amount);return a;},{in:0,out:0});
  const n=v=>v?`<span class="${v<0?'neg':''}">${MONEY(v,cur).replace(/^(RM|¥) /,'')}</span>`:'—';
  const d=dlgBox('report-dlg',`<h3 style="margin:0 0 4px">月度报表 · ${sideName}</h3><p class="sub" style="margin:0 0 10px">只算已确认的流水；正数 = 流入，负数 = 流出。换汇、转账、股东投入也列出来，方便对账；这是现金流，不等于利润。</p>
   <div style="overflow:auto;max-height:60vh"><table class="rep"><thead><tr><th>月份</th><th>流入</th><th>流出</th><th>净额</th>${ks.map(k=>`<th>${esc(LABEL[k])}</th>`).join('')}</tr></thead>
   <tbody>${months.map(m=>{const t=inOut(m);return `<tr><td>${esc(m)}</td><td>${n(t.in)}</td><td>${n(-t.out)}</td><td><b>${n(t.in-t.out)}</b></td>${ks.map(k=>`<td>${n(cell[m+'|'+k]||0)}</td>`).join('')}</tr>`;}).join('')||`<tr><td colspan="4">这一边还没有已确认的流水。</td></tr>`}</tbody>
   ${months.length?`<tfoot><tr><td>合计</td><td>${n(rows.filter(r=>r.direction==='in').reduce((a,r)=>a+Number(r.amount),0))}</td><td>${n(-rows.filter(r=>r.direction==='out').reduce((a,r)=>a+Number(r.amount),0))}</td><td>${n(rows.reduce((a,r)=>a+(r.direction==='in'?1:-1)*Number(r.amount),0))}</td>${ks.map(k=>`<td>${n(tot[k])}</td>`).join('')}</tr></tfoot>`:''}</table></div>
   <div class="actions" style="justify-content:flex-end;margin-top:12px"><button type="button" class="btn secondary" data-r-close>关闭</button><button type="button" class="btn" data-r-xlsx ${rows.length?'':'disabled'}>导出 Excel</button></div>`);
  d.querySelector('[data-r-close]').onclick=()=>d.close();
  d.querySelector('[data-r-xlsx]').onclick=()=>{if(!window.XLSX){setMsg('Excel 组件没加载好，请刷新再试。',true);return;}
   const r2=v=>Math.round(v*100)/100,sum=[['月份','流入','流出','净额',...ks.map(k=>LABEL[k])],...months.map(m=>{const t=inOut(m);return [m,r2(t.in),r2(-t.out),r2(t.in-t.out),...ks.map(k=>r2(cell[m+'|'+k]||0))];})];
   const det=[['日期','币种','户口','收/支','账务性质','金额','摘要','对方','凭证号','归到 / 来由','关联编号','备注'],...rows.map(r=>[r.entry_date||'',r.currency,r.account_name,r.direction==='in'?'收':'支',LABEL[r.entry_kind]||r.entry_kind,Number(r.amount),r.description,r.counterparty,r.voucher_ref,r.expense_where||r.income_note||'',r.pair_key,r.review_note])];
   const wb=XLSX.utils.book_new();XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet(sum),'月度汇总');XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet(det),'流水明细');
   XLSX.writeFile(wb,`公司总账-${side==='CNY'?'国内人民币':'马来西亚马币'}-${new Date().toISOString().slice(0,10)}.xlsx`);};
 }
 async function run(fn){try{await fn()}catch(e){setMsg(e?.message||String(e),true)}}
 start().catch(e=>{setMsg(/company_ledger|schema cache|function/i.test(e?.message||'')?'公司总账数据结构尚未启用，请先应用 company_ledger_migration.sql。':e.message||String(e),true);});
})();

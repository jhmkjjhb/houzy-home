'use strict';
// 按整装订单的清单、金额和付款计划生成未签名的电子合同 PDF（中英双语）。
// 条款取自 HOUZY 整装工程合同（HZ-RC-20261022 版），去掉了单个项目专用的内容（排除项、开业赠送、截止日期）。
// 生成的 PDF 走原来的流程：保存核对版本 → 发起业主电子签署（签名页由 contract-pdf.js 附在末尾）。
window.RenoContractGen=(()=>{
 const LIB='html2pdf.bundle.min.js?v=0.14.0';
 let loading=null;
 function lib(){
  if(window.html2pdf)return Promise.resolve(window.html2pdf);
  loading=loading||new Promise((resolve,reject)=>{const s=document.createElement('script');s.src=LIB;s.onload=()=>resolve(window.html2pdf);s.onerror=()=>{loading=null;reject(new Error('PDF组件加载失败，请检查网络后重试'));};document.head.append(s);});
  return loading;
 }
 const E=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const money=n=>Number(n||0).toLocaleString('en-MY',{minimumFractionDigits:2,maximumFractionDigits:2});
 const cents=n=>Math.round(Number(n||0)*100);
 const CO={name:'HOUZY HOME SDN. BHD.',ssm:'202601013740 (1675838-A)',tin:'C 60637755070',addr:'141, Jalan Mutiara Emas 10/19, Taman Mount Austin, 81100 Johor Bahru, Johor',tel:'+60 10-589 8786',bank:'226-308-905-9（MYR，BIZCA+）',bankName:'United Overseas Bank (Malaysia) Bhd（大华银行）'};
 const CLAUSES=[
  ['第一条　工程范围','Clause 1　Scope of Works',[
   ['1.1 乙方按本合同及附件《工程与材料清单》为甲方物业提供装修工程及材料、定制产品的供应与安装。','1.1 The Contractor shall carry out the works and supply and install the materials and custom products listed in the Annex.'],
   ['1.2 附件为本合同不可分割的组成部分，与正文具有同等法律效力；工程量、规格及单价以附件为准。','1.2 The Annex forms an integral part of this Agreement with equal effect; quantities, specifications and rates are as stated therein.'],
   ['1.3 附件未列明之项目（包括电器、灯具、窗帘、软装、特殊功能五金等）不属本合同范围，如需施工须另签变更单计价。','1.3 Items not listed in the Annex (including appliances, light fittings, curtains, furnishings and special hardware) are excluded unless added by Variation Order.'],
   ['1.4 附件数量依平面图或现场初量估算，开工前由乙方现场复尺，甲方签认后按实际施工。','1.4 Annex quantities are estimates and shall be re-measured on site before works, subject to the Owner’s sign-off.']]],
  ['第三条　付款方式','Clause 3　Payment Terms',null],
  ['第四条　工期','Clause 4　Project Period',[
   ['4.1 开工日及现场施工工期以双方书面确认的施工计划为准。','4.1 The commencement date and on-site works period are as set out in the programme confirmed in writing by both parties.'],
   ['4.2 定制产品（橱柜、定制柜、移门等）须现场复尺后下单，约四十五（45）日到货；甲方延迟确认选型或复尺，工期相应顺延。','4.2 Custom products are ordered after on-site re-measurement, lead time approx. forty-five (45) days; delays in the Owner’s confirmation extend the programme.'],
   ['4.3 因甲方原因、付款延迟、设计或选型变更、管理处或政府审批、恶劣天气、不可抗力等非乙方原因导致的延误，工期相应顺延，乙方不承担违约责任。','4.3 Extension of time is granted for delays not attributable to the Contractor, including the Owner’s acts, late payment, variations, approvals, adverse weather and force majeure.']]],
  ['第五条　甲方义务','Clause 5　Owner’s Obligations',[
   ['5.1 按时提供施工现场、水电及出入条件；负责取得管理处及地方政府（如 MBJB）就装修所需之批准（如适用）。5.2 按乙方要求的时间完成设计确认、选型及复尺签认，并按第三条付款。','5.1 Provide site possession, water, electricity and access; obtain management/authority (e.g. MBJB) approvals where applicable. 5.2 Confirm design, selections and re-measurement on time and pay per Clause 3.']]],
  ['第六条　乙方义务','Clause 6　Contractor’s Obligations',[
   ['6.1 按图施工，符合行业标准及《1984 年统一建筑附则》（UBBL 1984）及适用地方规范，保证材料与工艺质量。6.2 做好成品保护及每日清洁，完工后清运建筑垃圾并完成开荒清洁。6.3 对其工人之工地安全负责，并按需投保相关保险。','6.1 Execute the works to drawings, industry standards, UBBL 1984 and local requirements. 6.2 Protect finished works, keep the site clean, remove debris and carry out final cleaning. 6.3 Be responsible for workers’ site safety and maintain insurance where applicable.']]],
  ['第七条　质保','Clause 7　Warranty',[
   ['7.1 乙方所供产品自竣工验收之日起按厂家质保或双方书面确认之质保期限提供质保；质保期内因产品本身质量问题导致之非人为损坏，乙方免费维修或更换。','7.1 Supplied products are warranted from the completion date per the manufacturer’s warranty or the period confirmed in writing; inherent defects are repaired or replaced free of charge.'],
   ['7.2 施工工艺：防水工程质保五（5）年；泥水、瓷砖铺贴、天花、油漆、电气等施工工艺缺陷责任期为竣工验收之日起十二（12）个月。7.3 人为损坏、不当使用或保养、擅自改装、不可抗力、正常磨损及易耗件、非乙方供应或安装之产品不在质保范围。','7.2 Workmanship: waterproofing five (5) years; masonry, tiling, ceiling, painting and electrical defects liability period twelve (12) months from completion. 7.3 Excluded: human damage, improper use, unauthorised alteration, force majeure, normal wear and consumables, and products not supplied/installed by the Contractor.']]],
  ['第八条　变更','Clause 8　Variation Orders',[
   ['8.1 任何增减项目、规格或材料变更，须经双方书面签署《变更单》，写明内容、价格及工期影响后方可执行；口头变更无效。','8.1 Any addition, omission or change requires a written Variation Order signed by both parties stating scope, price and time impact; oral variations are invalid.']]],
  ['第九条　验收','Clause 9　Inspection & Acceptance',[
   ['9.1 按付款计划所列节点分阶段验收。甲方应于乙方通知后三（3）日内到场验收，逾期视为合格。9.2 竣工验收合格后双方签署《竣工验收单》，质保期自该日起算。','9.1 Staged inspections at the payment milestones. The Owner shall inspect within three (3) days of notice, failing which works are deemed accepted. 9.2 A Completion Certificate is signed upon final acceptance; warranties start from that date.']]],
  ['第十条　违约责任','Clause 10　Default & Termination',[
   ['10.1 甲方逾期付款超过十四（14）日，乙方可暂停或终止施工，并要求支付已完成工程款及合理损失。乙方无正当理由严重迟延或不按约施工，甲方可书面催告后解除合同并要求赔偿合理损失。10.2 任何一方之赔偿以对方实际直接损失为限，不含间接损失或预期利润。','10.1 If the Owner delays payment beyond fourteen (14) days, the Contractor may suspend or terminate and claim for completed works and reasonable losses. If the Contractor materially defaults, the Owner may terminate after written notice and claim reasonable losses. 10.2 Liability is limited to actual and direct losses, excluding indirect losses and anticipated profit.']]],
  ['第十一条　不可抗力','Clause 11　Force Majeure',[
   ['11.1 因天灾、水灾、火灾、疫情、政府行为、罢工、材料断供等不可抗力致使无法或迟延履行的，受影响方不承担违约责任，工期相应顺延，并应及时通知对方。','11.1 Neither party is liable for failure or delay caused by force majeure; the programme is extended with prompt notice.']]],
  ['第十二条　法律适用与争议解决','Clause 12　Governing Law & Disputes',[
   ['12.1 本合同适用马来西亚法律。12.2 争议先友好协商；协商不成的，提交亚洲国际仲裁中心（AIAC）仲裁，或由柔佛新山有管辖权之法院审理。','12.1 Governed by the laws of Malaysia. 12.2 Disputes shall first be resolved amicably, failing which by arbitration at the Asian International Arbitration Centre (AIAC) or the competent courts of Johor Bahru.']]],
  ['第十三条　其他','Clause 13　General',[
   ['13.1 本合同（含附件）构成双方完整约定，取代此前一切口头或书面磋商（含报价单）；修改须经双方书面签署。13.2 本合同以中英文书就，具同等效力；如有歧义，以中文为准。13.3 本合同以电子方式签署，自甲方电子签名及乙方会签之日起生效，签名页附于本合同末尾，与手写签署具同等效力。','13.1 This Agreement with its Annex is the entire agreement and supersedes prior negotiations (including quotations); amendments must be in writing. 13.2 Chinese and English texts have equal effect; the Chinese text prevails in case of discrepancy. 13.3 This Agreement is executed electronically and takes effect upon the Owner’s e-signature and the Contractor’s countersignature; the signature page is appended and has the same effect as handwritten signatures.']]]
 ];
 // 清单项目名翻成英文：借用报价器的词表（quote-v2-i18n.js），翻不全的保留原文
 let i18n=null;
 function loadI18n(){
  if(window.HOUZY_QUOTE_I18N)return Promise.resolve(window.HOUZY_QUOTE_I18N);
  i18n=i18n||new Promise(resolve=>{const s=document.createElement('script');s.src='quote-v2-i18n.js?v=20261201en';s.onload=()=>resolve(window.HOUZY_QUOTE_I18N||null);s.onerror=()=>{i18n=null;resolve(null);};document.head.append(s);});
  return i18n;
 }
 const hasCJK=v=>/[㐀-鿿]/.test(String(v||''));
 // 员工填过的英文项目名，存在本机，下次同名项目自动用
 const MEMO='houzy-contract-en-names';
 const memo=()=>{try{return JSON.parse(localStorage.getItem(MEMO)||'{}');}catch(e){return {};}};
 function remember(map){const m=memo();for(const [k,v] of Object.entries(map))if(v&&v.trim())m[k]=v.trim();try{localStorage.setItem(MEMO,JSON.stringify(m));}catch(e){}}
 // 纯英文合同里翻译不全的项目名：返回 [{zh, guess}]，guess 是建议英文
 async function missing(snapshot){
  const dict=await loadI18n(),tr=dict?.translate,m=memo(),out=[],seen=new Set();
  for(const v of (snapshot?.lines||[]).concat(snapshot?.payments||[]).filter(x=>!x.en).map(x=>x.name)){
   if(!hasCJK(v)||m[v]||seen.has(v))continue;seen.add(v);
   const x=tr?tr(String(v)):String(v);if(!hasCJK(x))continue;const y=dict?.translateLoose?.(String(v));if(y&&!hasCJK(y))continue;
   const paren=String(v).match(/[（(]([^（）()]*[A-Za-z][^（）()]*)[）)]/);
   out.push({zh:v,guess:(paren?paren[1]:x).replace(/[㐀-鿿]+/g,' ').replace(/\s+/g,' ').trim()});
  }
  return out;
 }
 // lang：'bi' 中英双语（默认）/ 'en' 纯英文
 function html({contract_no,customer_name,customer_phone,address},s,lang='bi',tr=null){
  const EXTRA=[['设计及管理','Design & management'],['其他工程','Other works'],['其他','Others'],['金额取整差额','Rounding adjustment'],['报价单价取整','unit-price rounding'],['（产品赠送，收安装人工）',' (product free, installation charged)'],['赠送：','Free: '],['新增工项','Additional works'],['新增材料','Additional materials'],['平方尺','sq ft'],['平方米','m²'],['间','room'],['樘','set'],['套','set'],['个','pc'],['件','pc'],['片','pc'],['项','item'],['点','point'],['尺','ft'],['米','m']];
  const fix=v=>{let t=String(v??'');for(const [c,e] of EXTRA)if(t.includes(c))t=t.split(c).join(e);return t;};
  const names=memo(),en=lang==='en',T=v=>{if(!hasCJK(v))return String(v??'');if(names[v])return names[v];const y=window.HOUZY_QUOTE_I18N?.translateLoose?.(String(v));if(y&&!hasCJK(y))return y;const x=tr?tr(String(v)):String(v);return hasCJK(x)?fix(x):x;};
  const L=(cn,e)=>en?e:`${cn} ${e}`;
  // 套餐带来的项目自带英文（en / spec_en）；标明 included 的项目已含在套餐价里，不写 0.00
  const inc=l=>l.included&&!Number(l.rate);
  const item=(v,own)=>{const t=own||T(v);return en?E(t):E(v)+(t&&t!==v&&!hasCJK(t)?`<div class="sm">${E(t)}</div>`:'');};
  const lines=s.lines||[],gross=lines.reduce((t,l)=>t+cents(l.qty*l.rate),0)/100,discount=Number(s.discount)||0,net=Number(s.net)||0;
  const groups=[];for(const l of lines){let g=groups.find(x=>x.name===(l.group||'其他'));if(!g)groups.push(g={name:l.group||'其他',rows:[]});g.rows.push(l);}
  let n=0;const annex=groups.map(g=>`<tr class="grp"><td colspan="6">${(t=>en?E(t):E(g.name)+(hasCJK(g.name)&&tr?' · '+E(t):''))(g.rows[0].group_en||T(g.name))}</td></tr>`+g.rows.map(l=>`<tr><td>${++n}</td><td>${item(l.name,l.en)}${l.spec?`<div class="sm">${E(en?l.spec_en||T(l.spec):l.spec)}</div>`:''}</td><td class="r">${E(+Number(l.qty).toFixed(3))}</td><td>${E(en?T(l.unit):l.unit)}</td>${inc(l)?`<td class="r" colspan="2">${L('已含','Included')}</td>`:l.free&&!Number(l.rate)?`<td class="r" colspan="2">${L('赠送','Free')}</td>`:`<td class="r">${money(l.rate)}</td><td class="r">${money(Math.round(l.qty*l.rate*100)/100)}</td>`}</tr>`).join('')).join('');
  const pays=(s.payments||[]).map((p,i)=>`<tr><td>${en?'':`第 ${i+1} 期 `}Stage ${i+1}</td><td>${item(p.name,p.en)}</td><td class="r">${net?Math.round(p.amount/net*1000)/10:0}%</td><td class="r">${money(p.amount)}</td></tr>`).join('');
  const para=(c,e)=>en?`<p>${E(e)}</p>`:`<p>${E(c)}</p><p class="en">${E(e)}</p>`;
  const head=(cn,e)=>en?`<h3>${e}</h3>`:`<h3>${cn}<span>${e}</span></h3>`;
  const clause=([cn,e,items])=>`<div class="clause">${head(cn,e)}${items.map(([c,x])=>para(c,x)).join('')}</div>`;
  // 套餐开的单：把清单里写明年限的部件质保列成附件，就是第 7.1 条说的「双方书面确认之质保期限」；其他订单照旧不列
  const cover=[];if(s.from_quote?.package)for(const l of lines)for(const w of l.warranties||[])if(Number(w.years)>0&&w.component&&!cover.some(c=>c.component===w.component&&Number(c.years)===Number(w.years)))cover.push(w);
  const terms=cover.length?`<div class="clause">${head('附件　部件质保年限','Annex　Component Warranty Periods')}<table class="list"><thead><tr><th>${L('部件','Component')}</th><th class="r">${L('年限','Period')}</th></tr></thead><tbody>${cover.map(w=>`<tr><td>${item(w.component,w.en)}</td><td class="r">${en?'':`${E(w.years)} 年 `}${E(w.years)} ${Number(w.years)>1?'years':'year'}</td></tr>`).join('')}</tbody></table>${para('以上年限自竣工验收之日起算，按第七条执行；未列出之项目按第七条约定。','The periods above run from the completion date under Clause 7; items not listed follow Clause 7.')}</div>`:'';
  const sum=`<div class="clause">${head('第二条　合同价款','Clause 2　Contract Sum')}<table class="tot"><tr><td>${L('附件清单合计','Annex Total')}</td><td class="r">RM ${money(gross)}</td></tr>${discount>0?`<tr><td>${L('优惠','Discount')}</td><td class="r">− RM ${money(discount)}</td></tr>`:''}<tr class="b"><td>${L('合同总价','Contract Sum')}</td><td class="r">RM ${money(net)}</td></tr></table>
   ${para(`2.1 本合同总价为 RM ${money(net)}。2.2 除经双方书面签认之变更单外，合同总价固定不变；电气等按点位计价之项目，按最终确认之数量多退少补。2.3 销售与服务税（SST）如适用，已包含于合同总价内。`,`2.1 The Contract Sum is RM ${money(net)}. 2.2 Save for signed Variation Orders, the Contract Sum is fixed; items priced per point (e.g. electrical) are adjusted to the final confirmed quantities. 2.3 SST, where applicable, is included.`)}</div>`;
  const pay=`<div class="clause">${head('第三条　付款方式','Clause 3　Payment Terms')}<table class="list"><thead><tr><th>${L('期数','Stage')}</th><th>${L('付款节点','Milestone')}</th><th class="r">%</th><th class="r">${L('金额','Amount')} RM</th></tr></thead><tbody>${pays}<tr class="b"><td colspan="2">${L('合计','Total')}</td><td class="r">100%</td><td class="r">${money(net)}</td></tr></tbody></table>
   ${para(`3.1 各期款项甲方应于对应节点验收通过、乙方书面通知后七（7）日内支付。逾期付款，乙方有权暂停施工，工期相应顺延。3.2 收款账户：户名 ${CO.name}；账号 ${CO.bank}；开户行 ${CO.bankName}。甲方不得以现金交予个人。`,`3.1 Each instalment is payable within seven (7) days of the milestone inspection and the Contractor’s written notice; late payment entitles the Contractor to suspend works with the programme extended accordingly. 3.2 Beneficiary: ${CO.name}; Account No. 226-308-905-9 (MYR, BIZCA+); Bank: United Overseas Bank (Malaysia) Bhd. Payments shall not be made in cash to individuals.`)}</div>`;
  const last=CLAUSES.slice(2).map(c=>{if(!en||!c[0].startsWith('第十三条'))return clause(c);const items=c[2].map(([cn,e])=>[cn,e.replace('Chinese and English texts have equal effect; the Chinese text prevails in case of discrepancy.','This Agreement is made in English; any Chinese translation is for reference only and the English text prevails.')]);return clause([c[0],c[1],items]);}).join('');
  return `<div class="hz-contract"><style>
.hz-contract{width:186mm;font:10.5px/1.55 "PingFang SC","Hiragino Sans GB","Microsoft YaHei","Noto Sans SC",sans-serif;color:#26392e;background:#fff}
.hz-contract .mast{display:flex;justify-content:space-between;align-items:flex-end;border-bottom:2px solid #153927;padding-bottom:8px;margin-bottom:12px}
.hz-contract .brand{font:700 20px/1 Georgia,serif;letter-spacing:.08em;color:#153927}.hz-contract .brand small{display:block;font:500 9px/1.6 sans-serif;letter-spacing:.2em;color:#b18b4a;margin-top:4px}
.hz-contract .no{text-align:right;font-size:9.5px;color:#65716a}
.hz-contract h1{text-align:center;font-size:19px;color:#153927;margin:10px 0 0}.hz-contract h1+div{text-align:center;font-size:10px;letter-spacing:.12em;color:#65716a;margin-bottom:12px}
.hz-contract h3{font-size:11.5px;color:#153927;margin:12px 0 4px;border-left:3px solid #b18b4a;padding-left:6px}.hz-contract h3 span{font-weight:500;color:#65716a;margin-left:8px;font-size:10px}
.hz-contract p{margin:3px 0}.hz-contract p.en{color:#65716a;font-size:9.5px;margin-bottom:6px}
.hz-contract table{border-collapse:collapse;width:100%;margin:4px 0 6px;font-size:9.5px}.hz-contract th{background:#153927;color:#fff;text-align:left;padding:5px}.hz-contract td{padding:4px 5px;border-bottom:1px solid #dcd7ce;vertical-align:top}
.hz-contract .r{text-align:right;white-space:nowrap}.hz-contract tr.b td{font-weight:700;border-top:1.5px solid #153927}.hz-contract tr.grp td{background:#eef0ea;font-weight:700;color:#153927}
.hz-contract .sm{font-size:8.5px;color:#65716a}.hz-contract .party{border:1px solid #dcd7ce;border-radius:6px;padding:7px 9px;margin:5px 0}.hz-contract .party b{color:#153927}
.hz-contract tr,.hz-contract .party,.hz-contract h3{break-inside:avoid;page-break-inside:avoid}.hz-contract .annex{page-break-before:always}
.hz-contract .foot{margin-top:14px;padding-top:8px;border-top:1px solid #dcd7ce;font-size:9px;color:#65716a}
</style>
<div class="mast"><div class="brand">HOUZY HOME<small>${en?'INTEGRATED HOME SOLUTIONS':'合屋整装 · INTEGRATED HOME SOLUTIONS'}</small></div><div class="no">${L('合同编号','Contract No.')}: ${E(contract_no)}<br>${s.from_quote?.plan?`${L('依据报价','Ref. Quotation')}: ${E(en?s.from_quote.plan_en||T(s.from_quote.plan):s.from_quote.plan)}`:''}</div></div>
${en?'<h1>RENOVATION &amp; FIT-OUT WORKS AGREEMENT</h1><div></div>':'<h1>整装工程合同</h1><div>RENOVATION &amp; FIT-OUT WORKS AGREEMENT</div>'}
<p>${L('项目','Project')}: ${E(address)}</p>
<div class="party"><b>${en?'Party A (the “Owner”)':'甲方（业主 / 发包方） Party A (the “Owner”)'}</b><br>${L('姓名','Name')}: ${E(customer_name)}　${L('电话','Tel')}: ${E(customer_phone)}<br>${L('地址','Address')}: ${E(address)}</div>
<div class="party"><b>${en?'Party B (the “Contractor”)':'乙方（承包方） Party B (the “Contractor”)'}</b><br>${CO.name} (SSM: ${CO.ssm}; TIN: ${CO.tin})<br>${L('营业地址','Business Address')}: ${CO.addr}　${L('电话','Tel')}: ${CO.tel}</div>
${para('甲乙双方本着平等、自愿、诚实信用原则，就上述项目的整装装修工程达成如下协议：','On the basis of equality, free will and good faith, both parties agree on the renovation and fit-out works of the above project as follows:')}
${clause(CLAUSES[0])}${sum}${pay}${last}
<div class="foot">${en?'Execution: signed electronically by the Owner and countersigned by the Contractor; the signature page is appended at the end.':'签署：本合同由甲方在线电子签名、乙方会签，签名页附于本合同末尾。Execution: signed electronically by the Owner and countersigned by the Contractor; the signature page is appended at the end.'}</div>
<div class="annex">${head('附件　工程与材料清单','Annex　Schedule of Works &amp; Materials')}
<table class="list"><thead><tr><th>#</th><th>${L('项目 / 规格','Item / Spec')}</th><th class="r">${L('数量','Qty')}</th><th>${L('单位','Unit')}</th><th class="r">${L('单价','Rate')} RM</th><th class="r">${L('金额','Amount')} RM</th></tr></thead><tbody>${annex}
<tr class="b"><td colspan="5">${L('清单合计','Annex Total')}</td><td class="r">${money(gross)}</td></tr>${discount>0?`<tr><td colspan="5">${L('优惠','Discount')}</td><td class="r">− ${money(discount)}</td></tr>`:''}<tr class="b"><td colspan="5">${L('合同总价','Contract Sum')}</td><td class="r">${money(net)}</td></tr></tbody></table>${terms}</div>
</div>`;
 }
 // 返回 PDF File。info：contract_no / customer_name / customer_phone / address；snapshot：整装订单清单；lang：'bi' / 'en'
 async function build(info,snapshot,lang='bi'){
  if(!snapshot?.lines?.length)throw new Error('清单是空的，先从报价器转入或添加项目');
  if(!snapshot.payments?.length)throw new Error('请先填付款计划');
  const [h2p,dict]=await Promise.all([lib(),loadI18n()]),box=document.createElement('div');
  box.style.cssText='position:fixed;left:-10000px;top:0;background:#fff';box.innerHTML=html(info,snapshot,lang,dict?.translate||null);document.body.append(box);
  try{
   const blob=await h2p().set({margin:[12,12,14,12],image:{type:'jpeg',quality:.92},html2canvas:{scale:2,useCORS:true,backgroundColor:'#fff'},jsPDF:{unit:'mm',format:'a4',orientation:'portrait'},pagebreak:{mode:['css','legacy'],avoid:['tr','.party','h3']}}).from(box.firstElementChild).toPdf().get('pdf').then(pdf=>{const n=pdf.internal.getNumberOfPages();for(let i=1;i<=n;i++){pdf.setPage(i);pdf.setFontSize(8);pdf.setTextColor(120);pdf.text(`${info.contract_no}  ·  ${i} / ${n}`,198,290,{align:'right'});}return pdf.output('blob');});
   return new File([blob],`HOUZY-Contract-${String(info.contract_no).replace(/[^\w.-]+/g,'_')}${lang==='en'?'-EN':''}.pdf`,{type:'application/pdf'});
  }finally{box.remove();}
 }
 return {build,html,missing,remember};
})();

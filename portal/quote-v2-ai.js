// 整装报价器「AI 开单」：截图 / 照片 / 粘贴文字 → 云端函数 order-draft-ai 读成明细 → 员工核对 → 填进「人工增加项」。
// 只填表，不提交；和新建订单（staff.html）的 AI 开单用同一个云端函数。
(function (root, factory) { const api = factory(); if (typeof module === 'object') module.exports = api; else root.QV2_AI = api; })(typeof globalThis !== 'undefined' ? globalThis : this, function () {
'use strict';
const MAX=4,cents=n=>Math.round(Number(n||0)*100),fin=v=>v!==''&&v!==null&&v!==undefined&&Number.isFinite(Number(v));
const line=r=>cents(Number(r.qty||0)*Number(r.price||0));
const missing=r=>!String(r.name||'').trim()||!(Number(r.qty)>0)||!fin(r.price)||Number(r.price)===0;
// 报价器自己会算的收费：图上也有时会重复收
const AUTO=/设计费|管理费|不可预见|\bSST\b|design fee|management fee/i;
// 按名称猜归属阶段（工序），猜不到放「设备安装与收尾」，员工可以改
const RULES=[
 [/清洁|保洁|cleaning/i,'equip'],
 [/拆除|拆墙|敲墙|打拆|清运|垃圾|成品保护|hacking|demoli|debris/i,'prep'],
 [/防水|waterproof/i,'wp'],
 [/台面|橱柜|地柜|吊柜|厨柜|kitchen cabinet|countertop/i,'kcab'],
 [/衣柜|鞋柜|电视柜|书柜|储物柜|浴室柜|玄关柜|定制柜|酒柜|wardrobe|cabinet/i,'custom'],
 [/瓷砖|地砖|墙砖|铺砖|贴砖|铺贴|泥水|批荡|找平|砌墙|地板|tiling|\btiles?\b|flooring|screed|plastering/i,'tile'],
 [/油漆|乳胶漆|刷漆|涂料|painting|\bpaint\b/i,'paint'],
 [/天花|吊顶|石膏|ceiling/i,'ceil'],
 [/围墙|雨棚|屋顶|车棚|扩建|加建|花园|awning|roof|fence|extension/i,'outdoor'],
 [/推拉门|折叠门|平开门|房门|木门|大门|门窗|窗户|铝窗|玻璃门|sliding door|window(?!.*curtain)/i,'custom'],
 [/水电|电线|布线|插座|开关位|灯位|水管|排水|电箱|wiring|plumbing|socket|power point|piping/i,'mep'],
 [/沙发|餐桌|餐椅|茶几|床垫|床架|窗帘|家具|地毯|sofa|mattress|curtain/i,'soft']];
const stageOf=name=>(RULES.find(([re])=>re.test(name))||[0,'equip'])[1];
// 名称或规格里写了房间名就归那一间（名字长的先比，「主卧卫生间」不会错归「主卧」）
const roomOf=(text,rooms)=>([...rooms].filter(r=>r.name).sort((a,b)=>b.name.length-a.name.length).find(r=>text.includes(r.name))||{}).id;
// 报价器的「延尺」就是图上的 尺；扇、樘 AI 会记成「个」，按原文改回「樘」
const unitOf=x=>/^[扇樘]$/.test(x.unit_text||'')?'樘':x.unit==='尺'?'延尺':x.unit||'项';
// 只有金额没有单价：除得尽就算单价，除不尽按 1 项 × 金额，原数量写进规格
function toRow(x,rooms,at){
 const r={name:x.name||'',spec:x.spec||'',qty:x.quantity??'',unit:unitOf(x),price:x.unit_price??'',amount:x.amount??null,stage:stageOf(x.name||''),roomId:roomOf(`${x.name} ${x.spec}`,rooms)||at||''};
 if(r.price===''&&r.amount!=null){const q=Number(r.qty)>0?Number(r.qty):1,p=Math.round(r.amount/q*100)/100;
  if(cents(p*q)===cents(r.amount)){r.qty=q;r.price=p;}else{r.spec=[r.spec,`${q} ${r.unit}`].filter(Boolean).join(' · ');r.qty=1;r.unit='项';r.price=r.amount;}}
 return r;
}
const fromAi=(d,rooms=[],at='')=>({rows:(d.items||[]).map(x=>toRow(x,rooms,at)),total:d.total??null,tax:d.tax||0,currency:d.currency||'MYR',customer:d.customer||{},notes:d.notes||'',full:(d.items||[]).length>=80});
// 正数行 → 人工增加项（各有自己的编号，报价单上改名、改价、打折互不影响）；负数行 → 自定义优惠
function toQuote(rows,newId){
 const items=rows.filter(r=>Number(r.price)>0).map(r=>({id:newId(),...(r.roomId?{roomId:r.roomId}:{}),name:r.name.trim(),spec:String(r.spec||'').trim(),unit:r.unit,stage:r.stage,qty:Math.round(Number(r.qty)*100)/100,price:Math.round(Number(r.price)*100)/100}));
 return {items,discounts:rows.filter(r=>Number(r.price)<0).map(r=>({name:r.name.trim().slice(0,30),amt:Math.round(-line(r)/100)}))};
}
function problem(rows){
 if(!rows.length)return '没有可以填的项目';
 const i=rows.findIndex(missing);if(i>=0)return Number(rows[i].price)===0&&fin(rows[i].price)?`第 ${i+1} 项单价是 0：报价器的增加项要有单价，赠品请按 × 删掉`:`第 ${i+1} 项还缺名称、数量或单价`;
 return rows.some(r=>Number(r.price)>0)?'':'只有折扣，没有项目';
}
// —— 以下是页面 ——
const E=s=>String(s??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt()+';'),M=c=>(c/100).toLocaleString('en-MY',{minimumFractionDigits:2,maximumFractionDigits:2});
let S=null,dlg=null;
const CSS=`#qv-ai{border:1px solid var(--line);border-radius:16px;padding:18px;width:min(780px,calc(100vw - 24px));max-height:92vh;overflow:auto;background:var(--surface);color:var(--ink)}#qv-ai::backdrop{background:#0009}#qv-ai h2{margin:0;font-size:19px}#qv-ai .top2{display:flex;justify-content:space-between;align-items:center;gap:10px}#qv-ai input:not([type=file]),#qv-ai select,#qv-ai textarea{width:100%;min-width:0;min-height:42px;border:1px solid var(--line);border-radius:8px;padding:7px 9px;font:inherit;font-size:16px;background:var(--surface);color:var(--ink)}#qv-ai .btn{min-height:42px}#qv-ai .btn:disabled{opacity:.5}#qv-ai .rw{position:relative;background:var(--bg);border-radius:10px;padding:10px 46px 10px 10px;margin:8px 0;display:grid;gap:6px;grid-template-columns:repeat(6,minmax(0,1fr))}#qv-ai .rw>.a{grid-column:span 3}#qv-ai .rw>.b{grid-column:span 2}#qv-ai .rw>.o{grid-column:1/-1;text-align:right;font-size:13px}#qv-ai .xx{position:absolute;right:4px;top:6px;width:38px;height:42px;padding:0;background:none;border:0;color:var(--ink-dim);font-size:22px;cursor:pointer}#qv-ai .warn2{background:var(--yellow-soft);color:var(--yellow);border-radius:8px;padding:8px 12px;margin:8px 0;font-size:14px}#qv-ai .bad{color:var(--red)}#qv-ai .good{color:var(--ok)}#qv-ai .imgs{display:flex;gap:12px;flex-wrap:wrap;margin:10px 0}#qv-ai .imgs span{position:relative}#qv-ai .imgs img{width:64px;height:84px;object-fit:cover;border:1px solid var(--line);border-radius:6px;display:block}#qv-ai .imgs button{position:absolute;top:-10px;right:-10px;width:30px;height:30px;padding:0;border-radius:50%;background:var(--surface);color:var(--ink);border:1px solid var(--line)}#qv-ai .pick{width:100%;border:2px dashed var(--accent);background:var(--surface);color:var(--ink);min-height:52px;font-weight:600;border-radius:10px;cursor:pointer}#qv-ai .foot{position:sticky;bottom:-18px;background:var(--surface);border-top:1px solid var(--line);margin:12px -18px -18px;padding:12px 18px 18px}#qv-ai .foot .go{display:flex;gap:8px;margin-top:8px}#qv-ai .foot .go button:last-child{flex:1}`;
function open(o){
 S={rooms:[],stages:[],units:[],at:'',autoFee:'',...o,imgs:[],text:'',busy:false,err:'',res:null};
 if(!dlg){const st=document.createElement('style');st.textContent=CSS;document.head.append(st);dlg=document.createElement('dialog');dlg.id='qv-ai';dlg.setAttribute('aria-label','AI 开单');document.body.append(dlg);dlg.addEventListener('close',()=>{S=null;dlg.innerHTML='';});dlg.addEventListener('click',click);dlg.addEventListener('input',input);dlg.addEventListener('change',input);dlg.addEventListener('paste',paste);}
 draw();dlg.showModal();
}
async function shrink(file){
 const url=URL.createObjectURL(file);
 try{const im=await new Promise((ok,no)=>{const i=new Image();i.onload=()=>ok(i);i.onerror=()=>no(new Error('图片读不出来，请换一张。'));i.src=url;});
  if(im.naturalHeight/im.naturalWidth>3.2)throw new Error('这张图太长，字会看不清，请分开截图或改用粘贴文字。');
  const k=Math.min(1,2400/Math.max(im.naturalWidth,im.naturalHeight)),c=document.createElement('canvas');c.width=Math.round(im.naturalWidth*k);c.height=Math.round(im.naturalHeight*k);
  const g=c.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,c.width,c.height);g.drawImage(im,0,0,c.width,c.height);return c.toDataURL('image/jpeg',.85);
 }finally{URL.revokeObjectURL(url);}
}
async function addFiles(files){const s=S;if(!s||s.busy)return;s.err='';for(const f of [...files].filter(f=>/^image\//.test(f.type))){if(s.imgs.length>=MAX)break;try{s.imgs.push(await shrink(f));}catch(e){s.err=e.message;}}if(S===s)draw();}
function paste(e){if(S?.res)return;const f=[...(e.clipboardData?.files||[])].filter(f=>/^image\//.test(f.type));if(f.length){e.preventDefault();addFiles(f);}}
async function read(){
 const s=S;if(!s||s.busy||(!s.imgs.length&&!s.text.trim()))return;s.busy=true;s.err='';draw();
 try{const sb=await s.client(),{data:{session}}=await sb.auth.getSession();if(!session)throw new Error('AI 开单要先登录员工账号。登录后回到这页再点一次。');
  const {data,error}=await sb.functions.invoke('order-draft-ai',{body:{images:s.imgs,text:s.text.trim()}});
  if(error){let m='AI 识别失败，请再试一次，或手动填写。';if(error.context?.status===404)m='AI 开单还没开通，请先手动填写。';else if(error.name==='FunctionsFetchError')m='连不上 AI 服务，请检查网络后再试。';else try{m=(await error.context.json())?.error||m;}catch(e){}throw new Error(m);}
  if(!data?.items?.length)throw new Error('没读到项目，请换一张更清楚的图，或粘贴文字。');
  s.res=fromAi(data,s.rooms,s.at);
 }catch(e){s.err=e.message;}
 s.busy=false;if(S===s)draw();
}
const opts=(list,v)=>list.map(([k,n])=>`<option value="${E(k)}" ${k===v?'selected':''}>${E(n)}</option>`).join('');
function draw(){
 const s=S;if(!s)return;
 const top=`<div class="top2"><h2>🤖 AI 开单</h2><button type="button" class="btn" data-ai="close" ${s.busy?'disabled':''}>关闭</button></div>`;
 if(!s.res){dlg.innerHTML=top+`<p>上传报价截图、照片，或粘贴文字，AI 读出每一项，你核对后再填进报价。</p><input type="file" data-file accept="image/*" multiple hidden><button type="button" class="pick" data-ai="pick" ${s.busy||s.imgs.length>=MAX?'disabled':''}>📷 选图片（最多 ${MAX} 张）</button>${s.imgs.length?`<div class="imgs">${s.imgs.map((d,i)=>`<span><img src="${d}" alt="第 ${i+1} 张图">${s.busy?'':`<button type="button" data-ai="unpick" data-i="${i}" aria-label="移除第 ${i+1} 张图">×</button>`}</span>`).join('')}</div>`:''}<textarea data-text rows="7" maxlength="8000" style="margin-top:10px" aria-label="报价文字" placeholder="或者把报价文字粘贴到这里（电脑上也可以直接粘贴截图）" ${s.busy?'disabled':''}>${E(s.text)}</textarea><p class="bad" role="alert">${E(s.err)}</p><button type="button" class="btn pri" data-ai="read" style="width:100%" ${s.busy||(!s.imgs.length&&!s.text.trim())?'disabled':''}>${s.busy?'AI 正在识别…（约 10–30 秒）':'开始识别'}</button>`;return;}
 const a=s.res,c=a.customer,who=[c.name,c.phone,c.address].filter(Boolean),f=(i,k,l,cls,attr='')=>`<input class="${cls}" data-i="${i}" data-k="${k}" aria-label="${l}" placeholder="${l}" value="${E(a.rows[i][k])}" ${attr}>`,w=t=>`<p class="warn2">⚠ ${t}</p>`;
 const rooms=[['','全屋项目'],...s.rooms.map(r=>[r.id,r.label])],stages=s.stages.map(x=>[x.id,x.name]);
 dlg.innerHTML=top+`<p>请逐项核对，AI 可能读错。有错直接改，不要的按 × 删掉。</p>${a.rows.map((r,i)=>`<div class="rw"><button type="button" class="xx" data-ai="drop" data-i="${i}" aria-label="删除第 ${i+1} 项">×</button>${f(i,'name','名称','a')}${f(i,'spec','材料／规格','a')}${f(i,'qty','数量','b','type="number" step="any"')}<select class="b" data-i="${i}" data-k="unit" aria-label="单位">${opts([...new Set([...s.units,r.unit])].map(u=>[u,u]),r.unit)}</select>${f(i,'price','单价 RM','b','type="number" step="0.01"')}<select class="a" data-i="${i}" data-k="roomId" aria-label="放在哪一间">${opts(rooms,r.roomId)}</select><select class="a" data-i="${i}" data-k="stage" aria-label="归属阶段">${opts(stages,r.stage)}</select><div class="o" data-o="${i}"></div></div>`).join('')}
 ${a.currency!=='MYR'?w(`图上的币种是 ${E(a.currency)}，报价器只用 RM。请先换算，或确认数字就是 RM。`):''}${a.tax?w(`图上另列税额 RM ${M(cents(a.tax))}，没有放进项目，要收税请在「③ 全屋 → 收费」里设 SST。`):''}${s.autoFee?w(E(s.autoFee)):''}${a.notes?w(E(a.notes)):''}${a.full?w('一次最多读 80 项，后面的可能没读到，请分几次识别。'):''}${who.length?`<p>客户资料（只填还空着的格子）：<b>${E(who.join(' · '))}</b></p>`:''}
 <div class="foot"><div data-sum></div><div class="go"><button type="button" class="btn" data-ai="again">重新识别</button><button type="button" class="btn pri" data-ai="fill"></button></div></div>`;
 totals();
}
const matches=()=>{const a=S.res;return a.total==null||a.rows.reduce((s,r)=>s+line(r),0)===cents(a.total);};
function totals(){
 const a=S.res,sum=a.rows.reduce((t,r)=>t+line(r),0),off=a.rows.filter(r=>Number(r.price)<0).reduce((t,r)=>t-line(r),0),bad=problem(a.rows);
 a.rows.forEach((r,i)=>{dlg.querySelector(`[data-o="${i}"]`).innerHTML=(AUTO.test(r.name)?'<span class="bad">⚠ 报价器会自动算这类收费，留着可能重复收，建议删掉</span><br>':'')+(missing(r)?'<b class="bad">⚠ 还缺名称、数量或单价</b>':`<b>= RM ${M(line(r))}</b>`+(r.amount!=null&&cents(r.amount)!==line(r)?` <span class="bad">⚠ 图上写的是 ${M(cents(r.amount))}</span>`:''));});
 dlg.querySelector('[data-sum]').innerHTML=`明细合计 <b>RM ${M(sum)}</b>${off?`（已减折扣 ${M(off)}，会填到「自定义优惠」）`:''}${a.total==null?'':matches()?` · <b class="good">✓ 和图上总计对得上</b>`:` · <b class="bad">⚠ 图上总计 ${M(cents(a.total))}，相差 ${M(Math.abs(sum-cents(a.total)))}</b>`}${bad?`<br><span class="bad">${E(bad)}</span>`:''}`;
 const b=dlg.querySelector('[data-ai=fill]');b.disabled=!!bad;b.textContent=`填进报价（${a.rows.length} 项）`;
}
function input(e){
 const s=S,t=e.target;if(!s)return;
 if(t.matches('[data-file]')){if(e.type==='change')addFiles(t.files);return;}
 if(t.matches('[data-text]')){s.text=t.value;dlg.querySelector('[data-ai=read]').disabled=!s.imgs.length&&!s.text.trim();return;}
 if(t.dataset.k){s.res.rows[+t.dataset.i][t.dataset.k]=t.value;totals();}
}
function click(e){
 const b=e.target.closest('[data-ai]'),s=S;if(!b||!s)return;const a=b.dataset.ai;
 if(a==='close')dlg.close();else if(a==='pick')dlg.querySelector('[data-file]').click();else if(a==='unpick'){s.imgs.splice(+b.dataset.i,1);draw();}else if(a==='read')read();
 else if(a==='drop'){s.res.rows.splice(+b.dataset.i,1);draw();}else if(a==='again'){s.res=null;draw();}
 else if(a==='fill'){
  if(problem(s.res.rows))return;
  const ask=[s.res.currency!=='MYR'?`报价币种是 ${s.res.currency}，填进去会当成 RM。`:'',matches()?'':'明细合计和图上总计对不上。'].filter(Boolean);
  if(ask.length&&!confirm(ask.join('\n')+'\n确定数字没错，要填进去吗？'))return;
  const {onFill,res}=s;dlg.close();onFill({rows:res.rows,customer:res.customer});
 }
}
return {open,add:async f=>{await addFiles(f);await read();},fromAi,toQuote,problem};
});

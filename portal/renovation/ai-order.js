// 整装单「AI 开单」：截图 / 照片 / 粘贴文字 → 云端函数 order-draft-ai 读成清单 → 员工核对 → 填进工程清单或新增单。
// 只填表，不保存、不提交；和新建订单（staff.html）的 AI 开单用同一个云端函数。
(function(root,factory){const api=factory();if(typeof module==='object')module.exports=api;else root.RenoAiOrder=api;})(typeof globalThis!=='undefined'?globalThis:this,function(){
'use strict';
const MAX=4,cents=n=>Math.round(Number(n||0)*100),fin=v=>v!==''&&v!==null&&v!==undefined&&Number.isFinite(Number(v));
const line=r=>cents(Number(r.qty||0)*Number(r.rate||0));
const missing=r=>!String(r.name||'').trim()||!(Number(r.qty)>0)||!fin(r.rate)||!String(r.unit||'').trim();
const KINDS={work:'施工服务',custom:'定制供货',stock:'现货材料',gift:'赠送项目'};
// 按名称猜执行分组和类型，分组名和报价器转整装单一致；猜不到放「其他工程」，员工可以改
const RULES=[
 [/设计费|管理费|运费|交通费|SST|design fee|transport/i,'设计及管理','work'],
 [/清洁|保洁|cleaning/i,'清洁','work'],
 [/拆除|拆墙|敲墙|打拆|清运|垃圾|成品保护|hacking|demoli|debris/i,'拆改与现场保护','work'],
 [/防水|waterproof/i,'防水','work'],
 [/台面|橱柜|地柜|吊柜|厨柜|kitchen cabinet|countertop/i,'橱柜','custom'],
 [/衣柜|鞋柜|电视柜|书柜|储物柜|浴室柜|玄关柜|定制柜|酒柜|wardrobe|cabinet/i,'定制柜','custom'],
 [/瓷砖|地砖|墙砖|铺砖|铺贴|泥水|批荡|找平|砌墙|地板|tiling|\btiles?\b|flooring|screed|plastering/i,'泥水瓷砖 / 地面','work'],
 [/天花|吊顶|石膏|ceiling/i,'天花','work'],
 [/油漆|乳胶漆|刷漆|涂料|painting|\bpaint\b/i,'油漆','work'],
 [/马桶|花洒|洗手盆|脸盆|龙头|镜柜|浴缸|热水器|toilet|basin|shower set|water heater/i,'卫浴','stock'],
 [/淋浴房|淋浴隔断|推拉门|折叠门|平开门|房门|木门|大门|门窗|窗户|铝窗|玻璃门|sliding door|window|shower screen/i,'门窗','custom'],
 [/水电|电线|布线|插座|开关位|灯位|水管|排水|电箱|wiring|plumbing|socket|power point|piping/i,'水电隐蔽','work'],
 [/吊灯|筒灯|射灯|灯带|灯具|风扇|downlight|\bfans?\b/i,'灯具开关','stock'],
 [/沙发|餐桌|餐椅|茶几|床垫|床架|窗帘|家具|地毯|sofa|mattress|curtain/i,'软装','stock']];
function classify(name){const r=RULES.find(([re])=>re.test(name));return r?{group:r[1],kind:r[2]}:{group:'其他工程',kind:'work'};}
// AI 返回的一行 → 核对表的一行。单位照原文；只有金额没有单价：除得尽就算单价，除不尽按 1 项 × 金额，原数量写进规格
function toRow(x){
 const r={name:x.name||'',spec:x.spec||'',qty:x.quantity??'',unit:x.unit_text||x.unit||'项',rate:x.unit_price??'',amount:x.amount??null,...classify(x.name||'')};
 if(r.rate===''&&r.amount!=null){const q=Number(r.qty)>0?Number(r.qty):1,p=Math.round(r.amount/q*100)/100;
  if(cents(p*q)===cents(r.amount)){r.qty=q;r.rate=p;}else{r.spec=[r.spec,`${q} ${r.unit}`].filter(Boolean).join(' · ');r.qty=1;r.unit='项';r.rate=r.amount;}}
 if(r.rate===''&&/赠送|免费|\bfree\b|\bfoc\b/i.test(r.name+' '+r.spec)){r.rate=0;if(r.qty==='')r.qty=1;}
 if(r.rate===0)r.kind='gift';
 return r;
}
function fromAi(d){
 const rows=(d.items||[]).map(toRow),sum=()=>rows.reduce((s,r)=>s+line(r),0),tax=cents(d.tax);
 // 税单独列、加上去刚好等于总计 → 补一行 SST，合同价才和报价一样
 const taxAdded=tax>0&&d.total!=null&&sum()+tax===cents(d.total);
 if(taxAdded)rows.push({name:'SST',spec:'',qty:1,unit:'项',rate:tax/100,amount:tax/100,group:'设计及管理',kind:'work'});
 return {rows,total:d.total??null,tax:d.tax||0,taxAdded,currency:d.currency||'MYR',customer:d.customer||{},notes:d.notes||'',full:(d.items||[]).length>=80};
}
// 核对好的行 → 合同清单。负数行（折扣）合成整单优惠；编号不和现有的重复
function toContract(rows,existing=[]){
 const used=new Set(existing.map(l=>String(l.id)));let n=0;const next=()=>{do n++;while(used.has('A'+n));return 'A'+n;};
 const discount=rows.filter(r=>Number(r.rate)<0).reduce((s,r)=>s-line(r),0)/100;
 const lines=rows.filter(r=>Number(r.rate)>=0).map(r=>{const rate=Number(r.rate);return {id:next(),name:r.name.trim(),spec:String(r.spec||'').trim(),qty:Number(r.qty),unit:String(r.unit).trim(),rate,kind:rate===0?'gift':r.kind==='gift'?'work':r.kind,group:String(r.group||'').trim()||'其他工程',warranties:[{component:'质保待核对',years:null,source:'由 AI 开单带入，按签署合同核对'}]};});
 return {lines,discount};
}
// 工项增项：一项直接填；几项合成一张，逐项写进范围，客户签一次
function toWork(rows){
 const total=rows.reduce((s,r)=>s+line(r),0)/100;
 if(rows.length===1&&Number(rows[0].rate)>0)return {name:rows[0].name.trim(),spec:String(rows[0].spec||'').trim(),qty:Number(rows[0].qty),unit:String(rows[0].unit).trim(),rate:Number(rows[0].rate)};
 return {name:`施工项目（${rows.length}项）`,spec:rows.map((r,i)=>`${i+1}. ${[r.name.trim(),String(r.spec||'').trim()].filter(Boolean).join(' · ')}：${r.qty} ${r.unit} × RM ${Number(r.rate).toFixed(2)} = RM ${(line(r)/100).toFixed(2)}`).join('\n'),qty:1,unit:'项',rate:total};
}
function problem(rows,mode,cat,room=30){
 if(!rows.length)return '没有可以填的项目';
 const i=rows.findIndex(missing);if(i>=0)return `第 ${i+1} 项还缺名称、数量、单位或单价`;
 const total=rows.reduce((s,r)=>s+line(r),0);if(total<=0)return '合计要大于 0';
 if(mode==='contract')return '';
 if(cat==='material'){if(rows.length>room)return `每张新增单最多 30 项材料，还能加 ${room} 项`;if(rows.some(r=>!(Number(r.rate)>0)))return '材料单价要大于 0：折扣请直接算进单价，赠品请删掉；或改选「工项」';}
 else if(toWork(rows).spec.length>2000)return '工项太多，写不进一张新增单，请分两次';
 return '';
}
// —— 以下是页面 ——
const E=s=>String(s??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt()+';'),M=c=>(c/100).toLocaleString('en-MY',{minimumFractionDigits:2,maximumFractionDigits:2});
let S=null,dlg=null;
const CSS=`#reno-ai{border:0;border-radius:16px;padding:18px;width:min(760px,calc(100vw - 24px));max-height:92vh;overflow:auto;color:#22362e}#reno-ai::backdrop{background:#0009}#reno-ai h2{margin:0}#reno-ai .top{display:flex;justify-content:space-between;align-items:center;gap:10px}#reno-ai input,#reno-ai select,#reno-ai textarea{width:100%;min-width:0;min-height:42px;border:1px solid #ccd5d0;border-radius:8px;padding:7px 9px;font:inherit;font-size:16px;background:#fff}#reno-ai .row{position:relative;background:#f6f8f7;border-radius:10px;padding:10px 46px 10px 10px;margin:8px 0;display:grid;gap:6px;grid-template-columns:repeat(6,minmax(0,1fr))}#reno-ai .row>.a{grid-column:span 3}#reno-ai .row>.b{grid-column:span 2}#reno-ai .row>.o{grid-column:1/-1;text-align:right;font-size:13px}#reno-ai .x{position:absolute;right:4px;top:6px;width:38px;height:42px;padding:0;background:none;border:0;color:#68766e;font-size:22px;cursor:pointer}#reno-ai .warn{background:#fff7ed;color:#8a4f00;border-radius:8px;padding:8px 12px;margin:8px 0;font-size:14px}#reno-ai .bad{color:#b42318}#reno-ai .good{color:#1d6b43}#reno-ai .imgs{display:flex;gap:12px;flex-wrap:wrap;margin:10px 0}#reno-ai .imgs span{position:relative}#reno-ai .imgs img{width:64px;height:84px;object-fit:cover;border:1px solid #ccd5d0;border-radius:6px;display:block}#reno-ai .imgs button{position:absolute;top:-10px;right:-10px;width:30px;height:30px;min-height:0;padding:0;border-radius:50%;background:#fff;color:#22362e;border:1px solid #ccd5d0}#reno-ai .pick{width:100%;border:2px dashed #b99a5b;background:#fff;color:#153927;min-height:52px;font-weight:600;border-radius:10px;cursor:pointer}#reno-ai .foot{position:sticky;bottom:-18px;background:#fff;border-top:1px solid #dce2df;margin:12px -18px -18px;padding:12px 18px 18px}#reno-ai .foot .go{display:flex;gap:8px;margin-top:8px}#reno-ai .go button:last-child{flex:1}#reno-ai .opt{display:flex;gap:16px;flex-wrap:wrap;margin-bottom:6px}#reno-ai .opt label{display:flex;flex-direction:row;align-items:center;gap:6px;min-height:36px;cursor:pointer}#reno-ai .opt input{width:auto;min-height:0}`;
function open(o){
 S={mode:'contract',cat:'material',how:'add',room:30,has:0,...o,imgs:[],text:'',busy:false,err:'',res:null};
 if(!dlg){const st=document.createElement('style');st.textContent=CSS;document.head.append(st);dlg=document.createElement('dialog');dlg.id='reno-ai';dlg.setAttribute('aria-label','AI 开单');document.body.append(dlg);dlg.addEventListener('close',()=>{S=null;dlg.innerHTML='';});dlg.addEventListener('click',click);dlg.addEventListener('input',input);dlg.addEventListener('change',input);dlg.addEventListener('paste',paste);}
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
 try{const {data,error}=await s.sb.functions.invoke('order-draft-ai',{body:{images:s.imgs,text:s.text.trim()}});
  if(error){let m='AI 识别失败，请再试一次，或手动填写。';if(error.context?.status===404)m='AI 开单还没开通，请先手动填写。';else if(error.name==='FunctionsFetchError')m='连不上 AI 服务，请检查网络后再试。';else try{m=(await error.context.json())?.error||m;}catch(e){}throw new Error(m);}
  if(!data?.items?.length)throw new Error('没读到项目，请换一张更清楚的图，或粘贴文字。');
  s.res=fromAi(data);
 }catch(e){s.err=e.message;}
 s.busy=false;if(S===s)draw();
}
function draw(){
 const s=S;if(!s)return;const contract=s.mode==='contract';
 const top=`<div class="top"><h2>🤖 AI 开单 · ${contract?'工程清单':'增项'}</h2><button type="button" class="secondary" data-ai="close" ${s.busy?'disabled':''}>关闭</button></div>`;
 if(!s.res){dlg.innerHTML=top+`<p>上传报价截图、照片，或粘贴文字，AI 读出每一项，你核对后再填进${contract?'工程清单':'新增单'}。</p><input type="file" data-file accept="image/*" multiple hidden><button type="button" class="pick" data-ai="pick" ${s.busy||s.imgs.length>=MAX?'disabled':''}>📷 选图片（最多 ${MAX} 张）</button>${s.imgs.length?`<div class="imgs">${s.imgs.map((d,i)=>`<span><img src="${d}" alt="第 ${i+1} 张图">${s.busy?'':`<button type="button" data-ai="unpick" data-i="${i}" aria-label="移除第 ${i+1} 张图">×</button>`}</span>`).join('')}</div>`:''}<textarea data-text rows="7" maxlength="8000" style="margin-top:10px" aria-label="报价文字" placeholder="或者把报价文字粘贴到这里（电脑上也可以直接粘贴截图）" ${s.busy?'disabled':''}>${E(s.text)}</textarea><p class="bad" role="alert">${E(s.err)}</p><button type="button" data-ai="read" style="width:100%" ${s.busy||(!s.imgs.length&&!s.text.trim())?'disabled':''}>${s.busy?'AI 正在识别…（约 10–30 秒）':'开始识别'}</button>`;return;}
 const a=s.res,c=a.customer,who=[c.name,c.phone,c.address].filter(Boolean),f=(i,k,l,cls,attr='')=>`<input class="${cls}" data-i="${i}" data-k="${k}" aria-label="${l}" placeholder="${l}" value="${E(a.rows[i][k])}" ${attr}>`,w=t=>`<p class="warn">⚠ ${t}</p>`;
 dlg.innerHTML=top+`<p>请逐项核对，AI 可能读错。有错直接改，不要的按 × 删掉。</p>${a.rows.map((r,i)=>`<div class="row"><button type="button" class="x" data-ai="drop" data-i="${i}" aria-label="删除第 ${i+1} 项">×</button>${f(i,'name','名称','a')}${f(i,'spec','规格／范围','a')}${f(i,'qty','数量','b','type="number" step="any"')}${f(i,'unit','单位','b','maxlength="50"')}${f(i,'rate','单价 RM','b','type="number" step="0.01"')}${contract?`<select class="a" data-i="${i}" data-k="kind" aria-label="执行方式">${Object.entries(KINDS).map(([k,n])=>`<option value="${k}" ${k===r.kind?'selected':''}>${n}</option>`).join('')}</select>${f(i,'group','执行分组','a','maxlength="80"')}`:''}<div class="o" data-o="${i}"></div></div>`).join('')}
 ${a.currency!=='MYR'?w(`报价币种是 ${E(a.currency)}，整装单只用 RM。请先换算，或确认数字就是 RM。`):''}${a.tax?w(a.taxAdded?`单列的税额 RM ${M(cents(a.tax))} 已补成最后一行「SST」。`:`报价另列税额 RM ${M(cents(a.tax))}，没有放进清单，要收请自己加一行。`):''}${a.notes?w(E(a.notes)):''}${a.full?w('一次最多读 80 项，后面的可能没读到。请分几次识别，每次选「接在现有清单后面」。'):''}${contract&&who.length?`<p>客户资料（只填还空着的格子）：<b>${E(who.join(' · '))}</b></p>`:''}
 <div class="foot">${contract?(s.has?`<div class="opt"><label><input type="radio" name="ai-how" value="add" ${s.how==='add'?'checked':''}>接在现有 ${s.has} 项后面</label><label><input type="radio" name="ai-how" value="replace" ${s.how==='replace'?'checked':''}>替换现有清单</label></div>`:''):`<div class="opt"><label><input type="radio" name="ai-cat" value="material" ${s.cat==='material'?'checked':''}>材料（逐项列出）</label><label><input type="radio" name="ai-cat" value="work" ${s.cat==='work'?'checked':''}>工项（合成一张，明细写在范围里）</label></div>`}<div data-sum></div><div class="go"><button type="button" class="secondary" data-ai="again">重新识别</button><button type="button" data-ai="fill"></button></div></div>`;
 totals();
}
const matches=()=>{const a=S.res;return a.total==null||a.rows.reduce((s,r)=>s+line(r),0)===cents(a.total);};
function totals(){
 const s=S,a=s.res,sum=a.rows.reduce((t,r)=>t+line(r),0),off=a.rows.filter(r=>Number(r.rate)<0).reduce((t,r)=>t-line(r),0),bad=problem(a.rows,s.mode,s.cat,s.room);
 a.rows.forEach((r,i)=>{dlg.querySelector(`[data-o="${i}"]`).innerHTML=missing(r)?'<b class="bad">⚠ 还缺名称、数量、单位或单价</b>':`<b>= RM ${M(line(r))}</b>`+(r.amount!=null&&cents(r.amount)!==line(r)?` <span class="bad">⚠ 图上写的是 ${M(cents(r.amount))}</span>`:'');});
 dlg.querySelector('[data-sum]').innerHTML=`${s.mode==='contract'?'合同价':'合计'} <b>RM ${M(sum)}</b>${off&&s.mode==='contract'?`（已减优惠 ${M(off)}，会填到「整单优惠」）`:''}${a.total==null?'':matches()?` · <b class="good">✓ 和图上总计对得上</b>`:` · <b class="bad">⚠ 图上总计 ${M(cents(a.total))}，相差 ${M(Math.abs(sum-cents(a.total)))}</b>`}${bad?`<br><span class="bad">${E(bad)}</span>`:''}`;
 const b=dlg.querySelector('[data-ai=fill]');b.disabled=!!bad;b.textContent=s.mode==='contract'?`填进工程清单（${a.rows.length} 项）`:`填进新增单（${a.rows.length} 项）`;
}
function input(e){
 const s=S,t=e.target;if(!s)return;
 if(t.matches('[data-file]')){if(e.type==='change')addFiles(t.files);return;}
 if(t.matches('[data-text]')){s.text=t.value;dlg.querySelector('[data-ai=read]').disabled=!s.imgs.length&&!s.text.trim();return;}
 if(t.name==='ai-how'){s.how=t.value;return;}
 if(t.name==='ai-cat'){s.cat=t.value;totals();return;}
 if(t.dataset.k){s.res.rows[+t.dataset.i][t.dataset.k]=t.value;totals();}
}
function click(e){
 const b=e.target.closest('[data-ai]'),s=S;if(!b||!s)return;const a=b.dataset.ai;
 if(a==='close')dlg.close();else if(a==='pick')dlg.querySelector('[data-file]').click();else if(a==='unpick'){s.imgs.splice(+b.dataset.i,1);draw();}else if(a==='read')read();
 else if(a==='drop'){s.res.rows.splice(+b.dataset.i,1);draw();}else if(a==='again'){s.res=null;draw();}
 else if(a==='fill'){
  if(problem(s.res.rows,s.mode,s.cat,s.room))return;
  const ask=[s.res.currency!=='MYR'?`报价币种是 ${s.res.currency}，填进去会当成 RM。`:'',matches()?'':'明细合计和图上总计对不上。'].filter(Boolean);
  if(ask.length&&!confirm(ask.join('\n')+'\n确定数字没错，要填进去吗？'))return;
  const {onFill,res,how,cat}=s;dlg.close();onFill({rows:res.rows,customer:res.customer,how,cat});
 }
}
return {open,classify,toRow,fromAi,toContract,toWork,problem};
});

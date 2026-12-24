// 整装报价器「量尺照片」：一次选几十张标好尺寸的现场照片 → 云端函数 measure-photos-ai 读数字、按房间归类 →
// 员工核对（可以直接改，也可以在对话框里用大白话说）→ 填进报价的房间。AI 不算面积、不碰价钱；对话只给「修改清单」，确认后才改。
// 尺寸在这里一律是毫米，填进报价时才换成尺。草稿（含照片）只存在这台设备的浏览器里。
(function (root, factory) { const api = factory(); if (typeof module === 'object') module.exports = api; else root.QV2_MEASURE = api; })(typeof globalThis !== 'undefined' ? globalThis : this, function () {
'use strict';
const MAX=60,FT=304.8,LIM={L:[500,60000],W:[500,60000],H:[1800,7000]};
const E=s=>String(s??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt()+';'),mm=v=>{const n=Math.round(Number(v));return Number.isFinite(n)&&n>0&&n<100000?n:0;},ft=v=>Math.round(v/FT*100)/100,sqft=v=>(v/FT/FT).toLocaleString('en',{maximumFractionDigits:1});
const clone=x=>JSON.parse(JSON.stringify(x)),uid=()=>'r'+Math.random().toString(36).slice(2,8);
const FN={L:'长',W:'宽',H:'高',w:'宽',h:'高',d:'深'},OK={door:'门',window:'窗'};

// —— 读数核对：原图读一次，标签剪下来放大再读一次。对不上的用放大那次的，并要人看一眼 ——
const digits=s=>{const m=String(s||'').replace(/[,\s]/g,'').match(/\d+(\.\d+)?/);return m?+m[0]:null;};
function reconcile(dims,labels){
 if(!labels)return dims.map(d=>({...d,value:mm(d.value)||null,check:d.value==null?'':'只读了一次，请核对'}));
 const left=labels.map(l=>/[?？]/.test(l)?'?':digits(l)).filter(v=>v!=null),out=dims.map(d=>({...d,value:mm(d.value)||null}));
 const rest=out.filter(d=>{const k=left.indexOf(d.value==null?'?':d.value);if(k>=0){left.splice(k,1);d.check='';return false;}return true;});
 const score=(a,b)=>{const x=String(a??''),y=String(b);let n=x.length===y.length?1:0;for(let i=0;i<Math.min(x.length,y.length);i++)if(x[i]===y[i])n++;return n;};
 for(const d of rest){
  if(/[\u4e00-\u9fff]/.test(d.raw||'')){d.check='';continue;} // 文字里写的尺寸（高度2100），本来就没有标签
  const best=left.map((v,i)=>[score(d.value,v),i]).sort((a,b)=>b[0]-a[0])[0];
  if(!best){d.check=d.value==null?'':'放大后没找到这个数字，请看原图';continue;}
  const v=left.splice(best[1],1)[0],was=d.value;d.value=v==='?'?null:v;if(was&&v!=='?')d.alt=was;d.check=v==='?'?'':`放大看是 ${v}${was?`，第一次看成 ${was}`:''}`;
 }
 left.forEach(v=>out.push({value:v==='?'?null:v,raw:String(v),axis:'across',what:'不确定',doubt:'',check:v==='?'?'':'第一次漏看了，请核对'}));
 return out;
}
// AI 归类结果只带尺寸编号，在这里换成数字；编号不存在就当没有
function build(photos,g){
 const D={};photos.forEach(p=>p.dims.forEach(d=>D[d.id]=d));const v=id=>mm(D[id]?.value),has=new Set(photos.map(p=>p.id)),used=new Set();
 const rooms=(g.rooms||[]).map(r=>({id:uid(),name:String(r.name||'').trim().slice(0,40)||'未命名',type:r.type,level:Math.min(4,Math.max(1,r.level||1)),levelSure:!!r.level_sure,nameSure:!!r.name_written,L:v(r.L),W:v(r.W),H:v(r.H),
  photos:(r.photos||[]).filter(p=>has.has(p)&&!used.has(p)&&used.add(p)),openings:(r.openings||[]).map(o=>({kind:o.kind==='window'?'window':'door',w:v(o.w),h:v(o.h)})),
  items:(r.items||[]).map(i=>({kind:i.kind,name:String(i.name||i.kind).trim().slice(0,30),w:v(i.w),h:v(i.h),d:v(i.d)})),note:String(r.note||'').replace(/p\d+(\.\d+)?/g,id=>D[id]?.value||'').trim(),ask:String(r.ask||'').replace(/p(\d+)(\.\d+)?/g,(m,n)=>D[m]?.value||`第 ${n} 张`).trim(),on:true}));
 const lost=photos.map(p=>p.id).filter(id=>!used.has(id));
 if(lost.length)rooms.push({id:uid(),name:'还没分房间',type:'living',level:1,levelSure:false,nameSure:false,L:0,W:0,H:0,photos:lost,openings:[],items:[],note:'',ask:'这些照片是哪一间？',on:false});
 return rooms;
}
const outdoor=r=>['yard','porch'].includes(r.type);
function area(r){
 if(!r.L||!r.W)return {};const floor=r.L*r.W,open=r.openings.some(o=>!o.w||!o.h),cut=r.openings.reduce((t,o)=>t+o.w*o.h,0);
 return {floor,wall:r.H&&!open&&!outdoor(r)?Math.max(0,2*(r.L+r.W)*r.H-cut):null};
}
// 这间还有什么要人处理：bad 红色（缺、可疑），tip 灰色（图上有、但没用到的数字）
function review(r,photos){
 const bad=[],tip=[],miss=[],P=photos.filter(p=>r.photos.includes(p.id)),dims=P.flatMap(p=>p.dims.map(d=>({...d,p}))),n=p=>photos.indexOf(p)+1;
 ['L','W',...(outdoor(r)?[]:['H'])].forEach(k=>{if(!r[k])miss.push(FN[k]);else if(r[k]<LIM[k][0]||r[k]>LIM[k][1])bad.push({t:`${FN[k]} ${r[k]} 毫米看起来不对`});});
 const big=Math.max(r.L,r.W);
 r.items.forEach(i=>{if(!i.w)tip.push({t:`「${i.name}」没有宽`});else if(r.L&&r.W&&i.w>big)bad.push({t:`「${i.name}」宽 ${i.w}，比最长的墙 ${big} 还宽`});if(r.H&&i.h>r.H)bad.push({t:`「${i.name}」高 ${i.h}，比房间高 ${r.H} 还高`});});
 dims.filter(d=>!d.seen).forEach(d=>{if(d.value==null)bad.push({t:`第 ${n(d.p)} 张有一条线写「?」，没量（${d.what}）`,seen:d.id});else if(d.check)bad.push({t:`第 ${n(d.p)} 张的 ${d.value}：${d.check}`,seen:d.id,alt:d.alt});else if(d.doubt)bad.push({t:`第 ${n(d.p)} 张的 ${d.value} 可疑：${d.doubt}`,seen:d.id});});
 const used=new Set([r.L,r.W,r.H,...r.openings.flatMap(o=>[o.w,o.h]),...r.items.flatMap(i=>[i.w,i.h,i.d])]),seen=new Set;
 dims.forEach(d=>{if(d.value&&!used.has(d.value)&&!seen.has(d.value)){seen.add(d.value);tip.push({t:`${d.value}（${d.what}）没用到`});}});
 return {bad,tip,miss};
}
// —— 对话里的修改清单 ——
const TYPE_OK=(t,types)=>Object.prototype.hasOwnProperty.call(types,t);
// 逐条执行；说不通的（房间不存在、序号不对、数字离谱）不执行，列在 fail 里
function applyOps(rooms,ops,photos,types){
 rooms=clone(rooms);const map={},lines=[],fail=[],find=id=>rooms.find(r=>r.id===(map[id]||id)),val=v=>v==null?0:mm(v),show=v=>v||'空';
 for(const o of ops||[]){
  const no=t=>fail.push(t);
  if(o.op==='add_room'){const t=TYPE_OK(o.kind,types)?o.kind:'living',r={id:uid(),name:String(o.text||types[t]).trim().slice(0,40),type:t,level:Math.min(4,Math.max(1,Math.round(o.value||1))),levelSure:true,nameSure:true,L:0,W:0,H:0,photos:[],openings:[],items:[],note:'',ask:'',on:true};map[o.room]=r.id;rooms.push(r);lines.push(`新加房间「${r.name}」（${r.level} 楼）`);continue;}
  const r=find(o.room);if(!r){no('找不到要改的房间');continue;}const N=`「${r.name}」`,text=String(o.text||'').trim();
  if(o.op==='set'&&['L','W','H'].includes(o.field)){if(o.value!=null&&!mm(o.value)){no(`${N}的${FN[o.field]} ${o.value} 不合理`);continue;}lines.push(`${N}${FN[o.field]}：${show(r[o.field])} → ${show(val(o.value))}`);r[o.field]=val(o.value);}
  else if(o.op==='rename'&&text){lines.push(`${N}改名为「${text.slice(0,40)}」`);r.name=text.slice(0,40);r.nameSure=true;}
  else if(o.op==='type'&&TYPE_OK(text,types)){lines.push(`${N}类型：${types[r.type]||r.type} → ${types[text]}`);r.type=text;}
  else if(o.op==='level'&&o.value>=1&&o.value<=4){lines.push(`${N}楼层：${r.level} 楼 → ${Math.round(o.value)} 楼`);r.level=Math.round(o.value);r.levelSure=true;}
  else if(o.op==='remove_room'){if(r.photos.length)lines.push(`删除${N}（里面 ${r.photos.length} 张照片放到「还没分房间」）`);else lines.push(`删除${N}`);const ph=r.photos;rooms.splice(rooms.indexOf(r),1);if(ph.length){let u=rooms.find(x=>x.name==='还没分房间');if(!u)rooms.push(u={id:uid(),name:'还没分房间',type:'living',level:1,levelSure:false,nameSure:false,L:0,W:0,H:0,photos:[],openings:[],items:[],note:'',ask:'',on:false});u.photos.push(...ph);}}
  else if(o.op==='merge'){const b=find(text);if(!b||b===r){no(`${N}要合并的房间找不到`);continue;}lines.push(`「${b.name}」并进${N}`);['L','W','H'].forEach(k=>{if(!r[k])r[k]=b[k];else if(b[k]&&b[k]!==r[k])lines.push(`　${FN[k]}保留 ${r[k]}，不用 ${b[k]}`);});r.photos.push(...b.photos);r.openings.push(...b.openings);r.items.push(...b.items);worksOf(b).forEach(w=>{if(!worksOf(r).includes(w)&&fits(r,w))setWork(r,w,true);});r.note=[r.note,b.note].filter(Boolean).join('；');rooms.splice(rooms.indexOf(b),1);}
  else if(o.op==='move_photo'){const k=photos.findIndex(p=>p.id===o.photo),a=rooms.find(x=>x.photos.includes(o.photo));if(k<0){no('找不到那张照片');continue;}if(a===r)continue;if(a)a.photos=a.photos.filter(x=>x!==o.photo);r.photos.push(o.photo);lines.push(`第 ${k+1} 张照片：${a?`「${a.name}」`:'未分类'} → ${N}`);}
  else if(o.op==='item_add'){const i={kind:o.kind||'其他',name:(text||o.kind||'其他').slice(0,30),w:val(o.w),h:val(o.h),d:val(o.d)};r.items.push(i);lines.push(`${N}加「${i.name}」：宽 ${show(i.w)} × 高 ${show(i.h)}${i.d?` × 深 ${i.d}`:''}`);}
  else if(o.op==='item_set'||o.op==='item_remove'){const i=r.items[o.index];if(!i){no(`${N}里找不到那个项目`);continue;}if(o.op==='item_remove'){r.items.splice(o.index,1);lines.push(`${N}删掉「${i.name}」`);}else if(['w','h','d'].includes(o.field)){lines.push(`${N}「${i.name}」${FN[o.field]}：${show(i[o.field])} → ${show(val(o.value))}`);i[o.field]=val(o.value);}else if(text){lines.push(`${N}「${i.name}」改名为「${text.slice(0,30)}」`);i.name=text.slice(0,30);}else no(`${N}「${i.name}」不知道要改什么`);}
  else if(o.op==='opening_add'){const x={kind:o.kind==='window'?'window':'door',w:val(o.w),h:val(o.h)};r.openings.push(x);lines.push(`${N}加一樘${OK[x.kind]}：宽 ${show(x.w)} × 高 ${show(x.h)}`);}
  else if(o.op==='opening_set'||o.op==='opening_remove'){const x=r.openings[o.index];if(!x){no(`${N}里找不到那樘门窗`);continue;}if(o.op==='opening_remove'){r.openings.splice(o.index,1);lines.push(`${N}删掉一樘${OK[x.kind]}`);}else if(['w','h'].includes(o.field)){lines.push(`${N}${OK[x.kind]}${FN[o.field]}：${show(x[o.field])} → ${show(val(o.value))}`);x[o.field]=val(o.value);}else no(`${N}门窗不知道要改什么`);}
  else if(o.op==='work_add'||o.op==='work_remove'){const on=o.op==='work_add',w=WORKS[text];if(!w||!fits(r,text)){no(`${N}不适合「${w?w.n:text}」`);continue;}if(worksOf(r).includes(text)===on)continue;setWork(r,text,on);lines.push(`${N}${on?'要做':'不做'}「${w.n}」`);}
  else if(o.op==='note'&&text){r.note=[r.note,text].filter(Boolean).join('；');lines.push(`${N}备注：${text}`);}
  else no(`${N}有一条改动看不懂，没有执行`);
 }
 return {rooms,lines,fail};
}
// 这单要做的工程：一次勾好，套到所有适合的房间。p = 报价器的工程卡片，t = 适合的房间类型（和 quote-v2-rules.js 的 ROOMS 对应，测试会核对）
const DRY=['living','dining','master','bedroom','study','family','corridor'];
const WORKS={
 paint:{n:'墙面刷漆',p:['wall_finish'],t:[...DRY,'kitchen','laundry','store','stairs','extension']},ceil:{n:'天花刷漆',p:['ceil_paint'],t:[...DRY,'kitchen','store','extension']},
 ceiling:{n:'天花吊顶',p:['ceiling','bath_ceil'],t:[...DRY,'kitchen','bath','extension']},floor:{n:'地面翻新',p:['floor'],t:[...DRY,'store','extension']},
 bath:{n:'卫生间整套',p:['bath_demo','bath_tile','bath_water','sanitary'],t:['bath']},kitchen:{n:'厨房砖和水路',p:['kitchen_tile','kitchen_water'],t:['kitchen']},
 wet:{n:'阳台/洗衣区地砖',p:['wet_tile'],t:['balcony','laundry']},out:{n:'户外地砖',p:['porch_tile'],t:['yard','porch']},
 demo:{n:'拆旧地砖',p:['demo_floor'],t:[...DRY,'kitchen','laundry','balcony','store']},elec:{n:'插座灯位',p:['electric'],t:[...DRY,'kitchen','bath','laundry','balcony','store','extension']}};
const fits=(r,w)=>!!WORKS[w]&&WORKS[w].t.includes(r.type),worksOf=r=>(r.works||[]).filter(w=>fits(r,w));
// 吊顶已含天花油漆，两个不能同时要
function setWork(r,w,on){r.works=worksOf(r).filter(x=>x!==w&&!(on&&(w==='ceil'&&x==='ceiling'||w==='ceiling'&&x==='ceil')));if(on&&fits(r,w))r.works.push(w);}
// —— 填进报价 ——
const PACK={'橱柜':'cabinets','衣柜':'wardrobe','鞋柜':'shoe_cab','电视柜':'tv_cab','餐边柜':'sideboard','神台':'altar','浴室柜':'vanity','淋浴房':'shower_area','玻璃房':'sunroom','书柜':'bookcase','酒柜':'wine_cab','洗衣柜':'laundry_cab','书桌':'desk'};
// 默认填到哪一间：同类型、同楼层、还没量过也没选工程的房间依次用；没有就新加
function targets(rooms,quote){const free=quote.filter(q=>!q.measured&&!(q.packs||[]).length);return Object.fromEntries(rooms.map(r=>{const i=free.findIndex(q=>q.name===r.name&&(q.level||1)===r.level),k=i>=0?i:free.findIndex(q=>q.type===r.type&&(q.level||1)===r.level);return [r.id,k>=0?free.splice(k,1)[0].id:''];}));}
// 填一间。没量的先用默认值，不拦人：assume = 按默认值算的，skip = 没算进报价的。cabPrice = 价目表没有的柜子暂用的每平方尺单价
// 同一批照片再填一次时，先拿掉上次填的（q.ms），不会重复加柜子
function fillRoom(r,q,ROOMS,cabPrice){
 const skip=[],assume=[];q.packs=q.packs||[];q.vals=q.vals||{};
 (q.ms||[]).forEach(c=>{q.packs=q.packs.filter(x=>x!==c);delete q.vals[c];if(q.packNames)delete q.packNames[c];});q.ms=[];
 const add=c=>{if(!q.packs.includes(c)){q.packs.push(c);q.ms.push(c);}},free=(c,max)=>{if(!q.packs.includes(c))return c;for(let n=2;n<=max;n++)if(!q.packs.includes(c+n))return c+n;return '';};
 q.name=r.name;q.level=r.level;if(r.L)q.L=ft(r.L);if(r.W)q.W=ft(r.W);if(r.H)q.H=ft(r.H);if(r.L&&r.W)q.measured=true;
 const op=k=>r.openings.filter(o=>o.kind===k&&o.w&&o.h).map(o=>({w:ft(o.w),h:ft(o.h)})),D=op('door'),W=op('window');if(D.length){q.doorList=D;q.doors=D.length;}if(W.length)q.windows=W;
 r.openings.filter(o=>!o.w||!o.h).forEach(o=>assume.push(`${OK[o.kind]}没量全，墙面没有扣掉这一樘`));
 worksOf(r).forEach(w=>WORKS[w].p.forEach(c=>{if(!((ROOMS[q.type]||{}).packs||[]).includes(c))return;if(c==='ceil_paint'&&q.packs.includes('ceiling')||c==='ceiling'&&q.packs.includes('ceil_paint'))return;add(c);}));
 if(worksOf(r).length&&!q.measured)assume.push(`${[!r.L&&'长',!r.W&&'宽'].filter(Boolean).join('、')}没量，工程先按 ${q.L} × ${q.W} 尺算`);
 if(!r.H&&!q.H&&worksOf(r).some(w=>['paint','bath'].includes(w)))assume.push('高没量，墙面先按默认层高算');
 r.items.forEach(i=>{
  const size=[i.w&&`宽 ${i.w}`,i.h&&`高 ${i.h}`].filter(Boolean).join(' '),tail=size?`（${size}）`:'';let c=PACK[i.kind],v;
  if(!i.w&&c!=='desk'){skip.push(`${i.name}${tail}：没量宽`);return;}
  if(c==='cabinets'){c=free(c,10);v={low:ft(i.w)};if(c)assume.push('橱柜：吊柜长度、水槽、烟机先按默认值');}
  else if(c==='vanity'||c==='shower_area'){c=q.packs.includes(c)?'':c;v={w:i.w/10};if(i.d)v.d=i.d/10;if(i.h)v.h=i.h/10;if(!i.h)assume.push(`${i.name}：高先按默认值`);if(!i.d)assume.push(`${i.name}：深先按默认值`);}
  else if(c==='desk'){c=q.packs.includes(c)?'':c;v={n:1};}
  else if(c==='sunroom'){c=q.packs.includes(c)?'':c;v=i.h?{h:ft(i.h)}:{};assume.push('玻璃房：顶面面积、围合长度先按默认值，上面已有顶请改成 0');}
  else if(c||/柜/.test(i.name)){const own=c&&!q.packs.includes(c);if(!own)c=cabPrice>0?free('custom_cab',30):'';v={w:ft(i.w)};if(i.h)v.h=ft(i.h);else assume.push(`${i.name}：高没量，先按默认高度`);
   if(!own&&c){v.price=cabPrice;(q.packNames=q.packNames||{})[c]=i.name;assume.push(`${i.name}：单价暂按衣柜 RM${cabPrice}/平方尺`);}}
  if(!c){skip.push(`${i.name}${tail}：价目表没有对应项目`);return;}
  add(c);q.vals[c]={...(q.vals[c]||{}),...v};});
 if(r.note)skip.push('备注：'+r.note);return {skip,assume};
}

// —— 以下是页面 ——
// 找出照片上橙色的尺寸标签，逐个剪下、放大、转正，拼成一张图。标注线两边有蓝边，标签没有，靠这个分开
function labelSheet(src){
 const W=src.width,H=src.height,d=src.getContext('2d',{willReadFrequently:true}).getImageData(0,0,W,H).data,u=Math.max(W,H)/1440,n=W*H,I=new Uint32Array((W+1)*(H+1)),J=new Uint32Array((W+1)*(H+1));
 for(let y=0,k=0;y<H;y++){let s=0,t=0;for(let x=0;x<W;x++,k+=4){const r=d[k],g=d[k+1],b=d[k+2];if(r>215&&g>125&&g<215&&b<150&&r-g>35&&g-b>35)s++;if(b>r+25&&b>150)t++;const e=(y+1)*(W+1)+x+1;I[e]=I[e-W-1]+s;J[e]=J[e-W-1]+t;}}
 const q=Math.max(4,Math.round(6*u)),M=new Uint8Array(n),A=(2*q+1)**2,out=[];
 for(let y=q;y<H-q;y++)for(let x=q;x<W-q;x++){const a=(y-q)*(W+1)+x-q,b=(y+q+1)*(W+1)+x-q,m=2*q+1;if(I[b+m]-I[a+m]-I[b]+I[a]>.42*A&&J[b+m]-J[a+m]-J[b]+J[a]<.06*A)M[y*W+x]=1;}
 for(let i=0;i<n;i++)if(M[i]===1){const st=[i],pts=[];M[i]=2;let sx=0,sy=0,xx=0,yy=0,xy=0;while(st.length){const j=st.pop(),x=j%W,y=(j-x)/W;sx+=x;sy+=y;xx+=x*x;yy+=y*y;xy+=x*y;pts.push(j);for(const k of [j-1,j+1,j-W,j+W])if(M[k]===1){M[k]=2;st.push(k);}}
  const c=pts.length;if(c<30*u*u)continue;const mx=sx/c,my=sy/c,t=.5*Math.atan2(2*(xy/c-mx*my),xx/c-mx*mx-(yy/c-my*my)),C=Math.cos(t),S=Math.sin(t);let a0=1e9,a1=-1e9,b0=1e9,b1=-1e9;for(const j of pts){const x=j%W-mx,y=(j-j%W)/W-my,a=x*C+y*S,b=y*C-x*S;a0=Math.min(a0,a);a1=Math.max(a1,a);b0=Math.min(b0,b);b1=Math.max(b1,b);}
  out.push({c,x:mx+(a0+a1)/2*C-(b0+b1)/2*S,y:my+(a0+a1)/2*S+(b0+b1)/2*C,t,w:a1-a0+3*q,h:b1-b0+3*q});}
 const L=out.sort((a,b)=>b.c-a.c).slice(0,18).sort((a,b)=>a.y-b.y);if(!L.length)return null;
 const rh=90,cw=330,c=document.createElement('canvas');c.width=cw*2+60;c.height=rh*L.length;const p=c.getContext('2d');p.fillStyle='#222';p.fillRect(0,0,c.width,c.height);p.font='28px sans-serif';p.imageSmoothingQuality='high';
 L.forEach((l,i)=>{const k=Math.min((cw-20)/l.w,(rh-14)/l.h);p.fillStyle='#fff';p.fillText(i+1,14,rh*i+55);for(const f of [0,1]){p.save();p.beginPath();const X=60+cw*f+cw/2,Y=rh*i+rh/2;p.rect(X-l.w*k/2,Y-l.h*k/2,l.w*k,l.h*k);p.clip();p.translate(X,Y);p.rotate(-l.t+f*Math.PI);p.scale(k,k);p.translate(-l.x,-l.y);p.drawImage(src,0,0);p.restore();}});
 return c.toDataURL('image/jpeg',.9);
}
async function load(src){const i=new Image();i.src=src;await i.decode();return i;}
function canvas(im,max){const w=im.naturalWidth||im.width,h=im.naturalHeight||im.height,k=Math.min(1,max/Math.max(w,h)),c=document.createElement('canvas');c.width=Math.round(w*k);c.height=Math.round(h*k);const g=c.getContext('2d',{willReadFrequently:true});g.fillStyle='#fff';g.fillRect(0,0,c.width,c.height);g.drawImage(im,0,0,c.width,c.height);return c;}

// 草稿存浏览器（IndexedDB，照片多也装得下）
let db=null;
const dbOpen=()=>db?Promise.resolve(db):new Promise(ok=>{try{const q=indexedDB.open('houzy-measure',1);q.onupgradeneeded=()=>q.result.createObjectStore('kv');q.onsuccess=()=>ok(db=q.result);q.onerror=()=>ok(null);}catch(e){ok(null);}});
const kv=async(mode,f)=>{const d=await dbOpen();if(!d)return;return new Promise(ok=>{try{const t=d.transaction('kv',mode),q=f(t.objectStore('kv'));t.oncomplete=()=>ok(q.result??true);t.onerror=t.onabort=()=>ok();}catch(e){ok();}});};

let S=null,O=null,dlg=null,view=null,sendT=0;
const CSS=`#qv-ms{border:0;padding:0;width:min(1180px,100vw);max-width:100vw;height:min(94vh,1000px);max-height:100dvh;border-radius:16px;background:var(--bg);color:var(--ink);overflow:hidden}#qv-ms::backdrop{background:#0009}#qv-ms .fr{display:flex;flex-direction:column;height:100%}#qv-ms .hd{display:flex;justify-content:space-between;align-items:center;gap:10px;padding:12px 16px;background:var(--surface);border-bottom:1px solid var(--line)}#qv-ms h2{margin:0;font-size:19px}#qv-ms .btn{min-height:44px}#qv-ms .btn:disabled{opacity:.5}#qv-ms input:not([type=file]):not([type=checkbox]),#qv-ms select,#qv-ms textarea{min-width:0;min-height:42px;border:1px solid var(--line);border-radius:8px;padding:6px 9px;font:inherit;font-size:16px;background:var(--surface);color:var(--ink)}#qv-ms .bd{flex:1;min-height:0;display:grid;grid-template-columns:minmax(0,1fr) 370px}#qv-ms .ls{overflow:auto;padding:14px 16px}#qv-ms .st{padding:20px 16px;overflow:auto}#qv-ms .ct{display:flex;flex-direction:column;min-height:0;background:var(--surface);border-left:1px solid var(--line)}#qv-ms .ms{flex:1;overflow:auto;padding:12px;min-height:0}#qv-ms .ms p{margin:0 0 10px;padding:9px 12px;border-radius:12px;background:var(--bg);white-space:pre-wrap;overflow-wrap:anywhere}#qv-ms .ms .me{margin-left:36px;background:var(--accent);color:#fff}#qv-ms .cg{border:1px solid var(--accent);border-radius:12px;padding:10px 12px;margin:0 0 10px}#qv-ms .cg ul{margin:6px 0;padding-left:20px}#qv-ms .cg div{display:flex;gap:8px;flex-wrap:wrap}#qv-ms .sd{display:flex;gap:8px;padding:10px;border-top:1px solid var(--line)}#qv-ms .sd textarea{flex:1;resize:none}#qv-ms .rm2{background:var(--surface);border:1px solid var(--line);border-radius:14px;padding:12px;margin-bottom:12px}#qv-ms .rm2.off{opacity:.6}#qv-ms .ln{display:flex;gap:8px;align-items:center;flex-wrap:wrap}#qv-ms .ln .nm{flex:1 1 140px;font-weight:700}#qv-ms .nums{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin:10px 0}#qv-ms .nums label,#qv-ms .sm label{font-size:13px;color:var(--ink-dim)}#qv-ms .nums input{width:100%;font-size:20px!important;font-weight:700}#qv-ms .nums .no{border:2px dashed var(--red)}#qv-ms .sm{display:grid;grid-template-columns:minmax(0,1.3fr) repeat(3,minmax(0,1fr)) 40px;gap:6px;align-items:end;margin:6px 0}#qv-ms .sm input{width:100%}#qv-ms .x{border:0;background:none;color:var(--ink-dim);font-size:22px;min-height:42px;cursor:pointer}#qv-ms .ph{display:flex;gap:8px;overflow-x:auto;padding:2px 0 6px}#qv-ms .ph button{position:relative;flex:none;padding:0;border:1px solid var(--line);border-radius:8px;overflow:hidden;width:84px;height:84px;cursor:zoom-in;background:none}#qv-ms .ph img{width:100%;height:100%;object-fit:cover;display:block}#qv-ms .ph b{position:absolute;left:4px;top:4px;background:#000b;color:#fff;border-radius:6px;padding:0 6px;font-size:13px}#qv-ms .fl{background:var(--red-soft,#fdebe5);color:var(--red);border-radius:8px;padding:6px 10px;margin:5px 0;font-size:14px;display:flex;justify-content:space-between;gap:8px;align-items:center}#qv-ms .fl button{flex:none;border:1px solid currentColor;border-radius:8px;background:none;color:inherit;min-height:36px;cursor:pointer}#qv-ms .tp{font-size:14px;color:var(--ink-dim);margin:6px 0}#qv-ms .ft{display:flex;gap:8px;align-items:center;flex-wrap:wrap;padding:10px 16px;background:var(--surface);border-top:1px solid var(--line)}#qv-ms .ft .pri{margin-left:auto}#qv-ms .pick2{display:grid;place-content:center;text-align:center;gap:4px;min-height:170px;border:2px dashed var(--accent);border-radius:14px;background:var(--surface);width:100%;color:var(--ink);font:inherit;font-weight:700;cursor:pointer}#qv-ms progress{width:100%;height:14px;accent-color:var(--accent)}#qv-ms .vw{position:absolute;inset:0;background:#0b0f0d;color:#fff;display:flex;flex-direction:column;z-index:2}#qv-ms .vw .im{flex:1;min-height:0;overflow:auto;text-align:center}#qv-ms .vw img{max-width:100%;max-height:100%;cursor:zoom-in}#qv-ms .vw img.z{max-width:none;max-height:none;cursor:zoom-out}#qv-ms .vw .ln{padding:10px 14px}#qv-ms .tabs2{display:none}#qv-ms .wk{display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin:8px 0;font-size:14px;color:var(--ink-dim)}#qv-ms .wk .chip{min-height:40px}#qv-ms .wk [aria-pressed=true]{background:var(--accent);border-color:var(--accent);border-style:solid;color:#fff}#qv-ms .wk [aria-pressed=mixed]{border-color:var(--accent);border-style:solid;color:var(--accent)}#qv-ms .inf{display:grid;gap:8px;margin:0 0 12px}#qv-ms .inf input{width:100%}
@media(max-width:820px){#qv-ms{height:100dvh;border-radius:0;margin:0}#qv-ms .bd{grid-template-columns:minmax(0,1fr)}#qv-ms .bd>.hide{display:none}#qv-ms .ct{border:0}#qv-ms .tabs2{display:flex;gap:8px;padding:8px 16px;background:var(--surface)}#qv-ms .tabs2 button{flex:1}#qv-ms .tabs2 .on{background:var(--accent);color:#fff}#qv-ms .ls{padding:12px}}`;
const fresh=()=>({photos:[],rooms:[],chat:[],undo:[],to:{},stage:'pick'});
const persist=()=>S&&kv('readwrite',s=>s.put({...S,undo:S.undo.slice(-10)},'draft'));

async function open(o){
 O=o;
 if(!dlg){const st=document.createElement('style');st.textContent=CSS;document.head.append(st);dlg=document.createElement('dialog');dlg.id='qv-ms';dlg.setAttribute('aria-label','量尺照片');document.body.append(dlg);
  dlg.addEventListener('click',click);dlg.addEventListener('change',change);dlg.addEventListener('close',()=>{view=null;});dlg.addEventListener('cancel',e=>{if(view){e.preventDefault();view=null;draw();}});
  dlg.addEventListener('dragover',e=>e.preventDefault());dlg.addEventListener('drop',e=>{e.preventDefault();if(S?.stage==='pick')addFiles(e.dataTransfer.files);});
  dlg.addEventListener('keydown',e=>{if(e.target.id==='ms-say'&&e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();send();}});}
 if(!S){const d=await kv('readonly',s=>s.get('draft'));S=d&&Array.isArray(d.photos)?{...fresh(),...d}:fresh();if(S.stage==='read')S.stage='pick';S.thinking=S.adding=S.grouping=false;S.confirm=null;}
 S.tab='rooms';S.to={...targets(S.rooms,O.quote()),...Object.fromEntries(Object.entries(S.to).filter(([,v])=>!v||O.quote().some(q=>q.id===v)))};
 draw();if(!dlg.open)dlg.showModal();
}
async function addFiles(files){
 if(S.adding)return;S.err='';S.adding=true;draw();
 for(const f of [...files].sort((a,b)=>a.name.localeCompare(b.name,'en',{numeric:true}))){
  if(S.photos.length>=MAX){S.err=`一次最多 ${MAX} 张，后面的没有加入。`;break;}
  if(S.photos.some(p=>p.name===f.name&&p.size===f.size))continue;
  const u=URL.createObjectURL(f);try{const im=await load(u);if(Math.max(im.naturalWidth,im.naturalHeight)<500){S.small=(S.small||0)+1;continue;}
   S.photos.push({id:'p'+(Math.max(0,...S.photos.map(p=>+p.id.slice(1)))+1),name:f.name,size:f.size,img:canvas(im,1800).toDataURL('image/jpeg',.85),thumb:canvas(im,512).toDataURL('image/jpeg',.7),dims:null});
  }catch(e){S.err=`「${f.name}」打不开。苹果 HEIC 照片请先存成 JPG。`;}finally{URL.revokeObjectURL(u);}
 }
 S.adding=false;persist();draw();
}
async function call(body){
 const sb=await O.client(),{data:{session}}=await sb.auth.getSession();if(!session)throw new Error('要先登录员工账号。登录后回到这页再点一次，照片还在。');
 const {data,error}=await sb.functions.invoke('measure-photos-ai',{body});
 if(error){let m='AI 读图失败，请再试一次。';if(error.name==='FunctionsFetchError')m='连不上 AI 服务，请检查网络后再试。';else try{m=(await error.context.json())?.error||m;}catch(e){}throw new Error(m);}
 return data;
}
async function read(){
 if(S.stage==='read'||!S.photos.length)return;S.stage='read';S.err='';
 const todo=S.photos.filter(p=>!p.dims),jobs=[];S.done=S.photos.length-todo.length;draw();let err=null;
 for(let i=0;i<todo.length;i+=3)jobs.push(todo.slice(i,i+3));
 const work=async()=>{for(let j;!err&&(j=jobs.shift());){try{
  const sheets=[];for(const p of j)sheets.push(labelSheet(canvas(await load(p.img),1800)));
  const at=j.map((p,i)=>i).filter(i=>sheets[i]),[r,l]=await Promise.all([call({action:'read',images:j.map(p=>p.img)}),at.length?call({action:'labels',sheets:at.map(i=>sheets[i])}):null]);
  if(j.some((p,i)=>!r.photos?.some(x=>x.index===i)))throw new Error('AI 漏读了几张，请点「继续读」。');
  j.forEach((p,i)=>{const x=r.photos.find(x=>x.index===i),k=at.indexOf(i),s=k<0?null:l?.sheets?.find(x=>x.index===k);
   p.dims=reconcile(x.dims||[],s?s.rows.flatMap(q=>q.values):null).map((d,n)=>({...d,id:`${p.id}.${n+1}`}));p.texts=x.texts||[];p.place=x.place||'';p.place_written=!!x.place_written;p.scene=x.scene||'';});
  S.done+=j.length;persist();draw();
 }catch(e){err=err||e;}}};
 await Promise.all([1,2,3,4].map(work));
 if(!err)try{S.grouping=true;draw();
  const facts=S.photos.map(p=>({id:p.id,texts:p.texts,place:p.place,place_written:p.place_written,scene:p.scene,dims:p.dims.map(d=>({id:d.id,value:d.value??'?',axis:d.axis,what:d.what}))}));
  S.rooms=build(S.photos,await call({action:'group',photos:facts,thumbs:S.photos.map(p=>p.thumb)}));S.to=targets(S.rooms,O.quote());S.undo=[];
  S.chat=[{who:'ai',text:`读完了：${S.photos.length} 张照片，分成 ${S.rooms.length} 间。请先看红色的提示。\n要改什么直接告诉我，例如「第 19 张是二楼主卫」「围墙那个 600 是写错的，是 2600」「主卧这面墙做衣柜，到顶」。`}];S.stage='review';
 }catch(e){err=e;}
 S.grouping=false;if(err){S.err=err.message;S.stage='pick';}persist();draw();
}
const compact=()=>({rooms:S.rooms.map(r=>({id:r.id,name:r.name,type:r.type,level:r.level,L:r.L||null,W:r.W||null,H:r.H||null,photos:r.photos,items:r.items,openings:r.openings,works:worksOf(r),note:r.note})),photos:S.photos.map((p,i)=>({id:p.id,no:i+1,texts:p.texts,scene:p.scene,dims:p.dims.map(d=>({value:d.value??'?',what:d.what}))}))});
async function send(){
 const el=dlg.querySelector('#ms-say'),t=el.value.trim();if(!t||S.thinking)return;
 S.say='';const history=S.chat.filter(c=>c.text).map(c=>({who:c.who,text:c.text+(c.lines?.length?`\n（修改清单：${c.lines.join('；')}；${c.done==='yes'?'员工已确认':c.done==='no'?'员工不要':'还没确认'}）`:'')}));
 S.chat.forEach(c=>{if(c.ops?.length&&!c.done)c.done='no';}); // 又说了新的，旧清单作废，免得对着改过的房间执行
 S.chat.push({who:'me',text:t});S.thinking=true;const mine=++sendT;draw();
 let a;try{const d=await call({action:'chat',state:compact(),history,message:t}),x=applyOps(S.rooms,d.ops,S.photos,O.types);a={who:'ai',text:d.reply||'',ops:x.lines.length?d.ops:[],lines:x.lines,fail:x.fail,base:JSON.stringify(S.rooms)};}catch(e){a={who:'ai',text:e.message,err:true};S.say=t;}
 if(mine!==sendT||!S)return;S.thinking=false;S.chat.push(a);persist();draw();
}
const undoPush=()=>{S.undo.push(JSON.stringify(S.rooms));if(S.undo.length>30)S.undo.shift();};
const roomOpts=(v,all)=>S.rooms.map(r=>`<option value="${r.id}" ${r.id===v?'selected':''}>${E(r.name)}（${r.level} 楼）</option>`).join('')+(all||'');
function roomCard(r){
 const {bad,tip,miss}=review(r,S.photos),a=area(r),num=(k,l)=>`<label>${l}<input id="ms-${r.id}-${k}" class="${!r[k]&&!(k==='H'&&outdoor(r))?'no':''}" inputmode="numeric" data-r="${r.id}" data-k="${k}" value="${r[k]||''}" placeholder="毫米"></label>`;
 const line=(x,i,g,head)=>`<div class="sm">${head}${['w','h','d'].map(k=>g==='openings'&&k==='d'?'<span></span>':`<label>${FN[k]}<input id="ms-${r.id}-${g}${i}${k}" inputmode="numeric" data-r="${r.id}" data-g="${g}" data-i="${i}" data-k="${k}" value="${x[k]||''}"></label>`).join('')}<button type="button" class="x" data-ms="rmline" data-r="${r.id}" data-g="${g}" data-i="${i}" aria-label="删除">×</button></div>`;
 return `<section class="rm2 ${r.on?'':'off'}"><div class="ln"><input type="checkbox" id="ms-${r.id}-on" data-r="${r.id}" data-k="on" ${r.on?'checked':''} aria-label="填进报价" style="width:22px;height:22px"><input class="nm" id="ms-${r.id}-name" data-r="${r.id}" data-k="name" value="${E(r.name)}" aria-label="房间名" maxlength="40"><select id="ms-${r.id}-type" data-r="${r.id}" data-k="type" aria-label="类型">${Object.entries(O.types).map(([k,n])=>`<option value="${k}" ${k===r.type?'selected':''}>${E(n)}</option>`).join('')}</select><select id="ms-${r.id}-level" data-r="${r.id}" data-k="level" aria-label="楼层">${[1,2,3,4].map(l=>`<option value="${l}" ${l===r.level?'selected':''}>${l} 楼${l===r.level&&!r.levelSure?'（猜的）':''}</option>`).join('')}</select></div>
 <div class="ph">${r.photos.map(id=>{const i=S.photos.findIndex(p=>p.id===id);return i<0?'':`<button type="button" data-ms="view" data-p="${id}" aria-label="看第 ${i+1} 张"><img src="${S.photos[i].thumb}" alt="" loading="lazy"><b>${i+1}</b></button>`;}).join('')||'<span class="tp">没有照片</span>'}</div>
 <div class="nums">${num('L','长')}${num('W','宽')}${num('H','高')}</div>
 <div class="tp"><b>地面</b> ${a.floor?`${sqft(a.floor)} 平方尺`:'等长和宽'}${outdoor(r)?'':`　<b>墙面</b> ${a.wall!=null?`${sqft(a.wall)} 平方尺${r.openings.length?'（已扣门窗）':'（没扣门窗）'}`:'等尺寸'}`}</div>
 ${bad.map(b=>`<div class="fl"><span>${E(b.t)}</span>${b.seen?`<span style="flex:none">${b.alt?`<button type="button" data-ms="alt" data-r="${r.id}" data-d="${b.seen}">改成 ${b.alt}</button> `:''}<button type="button" data-ms="seen" data-d="${b.seen}">${b.alt?'没错':'看过了'}</button></span>`:''}</div>`).join('')}${miss.length?`<p class="tp">没量：${miss.join('、')}。只做柜子的话可以不填。</p>`:''}${r.ask?`<div class="fl"><span>${E(r.ask)}</span><button type="button" data-ms="asked" data-r="${r.id}">知道了</button></div>`:''}
 ${r.items.map((x,i)=>line(x,i,'items',`<label>项目<input id="ms-${r.id}-items${i}n" data-r="${r.id}" data-g="items" data-i="${i}" data-k="name" value="${E(x.name)}"></label>`)).join('')}${r.openings.map((x,i)=>line(x,i,'openings',`<span>${OK[x.kind]} ${i+1}</span>`)).join('')}
 <div class="ln"><button type="button" class="chip" data-ms="add" data-r="${r.id}" data-g="items">＋ 柜子/项目</button><button type="button" class="chip" data-ms="add" data-r="${r.id}" data-g="door">＋ 门</button><button type="button" class="chip" data-ms="add" data-r="${r.id}" data-g="window">＋ 窗</button><button type="button" class="chip" data-ms="rmroom" data-r="${r.id}">删除这间</button></div>
 <div class="wk"><span>工程</span>${Object.keys(WORKS).filter(w=>fits(r,w)).map(w=>`<button type="button" class="chip" data-ms="work" data-r="${r.id}" data-w="${w}" aria-pressed="${worksOf(r).includes(w)}">${WORKS[w].n}</button>`).join('')}</div>
 ${r.note?`<p class="tp">备注：${E(r.note)}</p>`:''}${tip.length?`<details class="tp"><summary>还有 ${tip.length} 条说明</summary>${tip.map(t=>E(t.t)).join('<br>')}</details>`:''}
 <label class="tp">填到 <select id="ms-${r.id}-to" data-to="${r.id}"><option value="">新加一间</option>${O.quote().map(q=>`<option value="${q.id}" ${S.to[r.id]===q.id?'selected':''}>${E(q.label)}${(q.packs||[]).length?'（已选工程）':''}</option>`).join('')}</select></label></section>`;
}
// 全屋一次选：全部有 = 选中，部分有 = 半选，再点一次就补齐
function worksBar(){
 const on=S.rooms.filter(r=>r.on);return `<section class="rm2"><b>这单要做哪些工程？</b><div class="tp" style="margin:2px 0 0">点一下，适合的房间都加上。只做柜子就不用选。</div><div class="wk">${Object.keys(WORKS).map(w=>{const fit=on.filter(r=>fits(r,w)),n=fit.filter(r=>worksOf(r).includes(w)).length;return fit.length?`<button type="button" class="chip" data-ms="workall" data-w="${w}" aria-pressed="${n===fit.length?'true':n?'mixed':'false'}">${WORKS[w].n} ${n?`${n}/`:''}${fit.length} 间</button>`:'';}).join('')}</div></section>`;
}
function chatHtml(){
 return S.chat.map((c,i)=>`<p class="${c.who==='me'?'me':''}">${E(c.text)}</p>${c.fail?.length?`<div class="fl"><span>${c.fail.map(E).join('<br>')}</span></div>`:''}${c.lines?.length?`<div class="cg"><b>${c.done==='yes'?'✓ 已经改了':c.done==='no'?'没有执行':'要改这些：'}</b><ul>${c.lines.map(l=>`<li>${E(l)}</li>`).join('')}</ul>${c.done?'':`<div><button type="button" class="btn pri" data-ms="yes" data-i="${i}">确认修改</button><button type="button" class="btn" data-ms="no" data-i="${i}">不要</button></div>`}</div>`:''}`).join('')+(S.thinking?'<p>正在想…</p>':'');
}
function draw(){
 if(!S||!dlg)return;const ls=dlg.querySelector('.ls')?.scrollTop||0,foc=document.activeElement?.id,say=dlg.querySelector('#ms-say');if(say)S.say=say.value&&!S.thinking?say.value:S.say||'';
 const head=`<div class="hd"><h2>量尺照片</h2><button type="button" class="btn" data-ms="close">关闭</button></div>`;let h;
 if(S.stage!=='review'){
  const busy=S.stage==='read',n=S.photos.length;
  h=head+`<div class="st"><p>选现场标好尺寸的照片，AI 读出数字，按房间分好。你核对后，再填进报价。</p><input type="file" id="ms-file" accept="image/*" multiple hidden>
  ${busy?`<p role="status"><b>${S.grouping?'数字读完了，正在按房间归类…':`正在读第 ${Math.min(S.done+1,n)}–${n} 张，每个数字看两次…`}</b></p><progress max="${n+2}" value="${S.done+(S.grouping?1:0)}"></progress><p class="tp">25 张大约 1 分钟，请不要关掉网页。</p>`:`<button type="button" class="pick2" data-ms="pick" ${S.adding?'disabled':''}>${S.adding?'正在处理照片…':n?`已选 ${n} 张，再加照片`:'选照片（可以一次选几十张）'}</button>`}
  ${S.err?`<div class="fl" role="alert"><span>${E(S.err)}</span></div>`:''}${S.small?`<p class="tp">有 ${S.small} 张是缩略图，太小看不清，没有加入。</p>`:''}
  <div class="ph" style="flex-wrap:wrap;margin-top:12px">${S.photos.map((p,i)=>`<button type="button" data-ms="${busy?'':'drop'}" data-p="${p.id}" aria-label="移除第 ${i+1} 张"><img src="${p.thumb}" alt="" loading="lazy"><b>${i+1}${busy?p.dims?' ✓':'':' ×'}</b></button>`).join('')}</div>
  <p class="tp">照片会发给 AI 服务（OpenAI）读取。照片上先写房间名，例如「二楼主卧 衣柜」，会分得更准。</p></div><div class="ft">${n&&!busy?'<button type="button" class="btn" data-ms="reset">清空</button>':''}<button type="button" class="btn pri" data-ms="read" ${n&&!busy&&!S.adding?'':'disabled'}>${S.photos.some(p=>p.dims)&&!busy?'继续读':`开始识别${n?` ${n} 张`:''}`}</button></div>`;
 }else{
  const on=S.rooms.filter(r=>r.on),bad=S.rooms.reduce((t,r)=>t+review(r,S.photos).bad.length+(r.ask?1:0),0),part=S.rooms.filter(r=>review(r,S.photos).miss.length).length,chat=S.tab==='chat';
  h=head+`<div class="tabs2"><button type="button" class="btn ${chat?'':'on'}" data-ms="tab" data-t="rooms">房间 ${S.rooms.length}</button><button type="button" class="btn ${chat?'on':''}" data-ms="tab" data-t="chat">告诉 AI</button></div>
  <div class="bd"><div class="ls ${chat?'hide':''}"><p class="tp" role="status">${S.photos.length} 张照片，${S.rooms.length} 间。${bad?`<b style="color:var(--red)">还有 ${bad} 处红色要看</b>`:'<b style="color:var(--ok)">红色的都看过了</b>'}。${part?`${part} 间没量全长宽高。`:''}单位是毫米。</p>${worksBar()}${S.rooms.slice().sort((a,b)=>a.level-b.level).map(roomCard).join('')}</div>
  <div class="ct ${chat?'':'hide'}"><div class="ms" aria-live="polite">${chatHtml()}</div><div class="sd"><textarea id="ms-say" rows="2" maxlength="1500" aria-label="告诉 AI 要改什么" placeholder="说你的想法，例如：主卧这面墙做衣柜，到顶" ${S.thinking?'disabled':''}>${E(S.say||'')}</textarea><button type="button" class="btn pri" data-ms="send" ${S.thinking?'disabled':''}>发送</button></div></div></div>
  <div class="ft"><button type="button" class="btn" data-ms="undo" ${S.undo.length?'':'disabled'}>撤销</button><button type="button" class="btn" data-ms="reset">重新开始</button><button type="button" class="btn pri" data-ms="fill" ${on.length?'':'disabled'}>出报价表（${on.length} 间）</button></div>`;
 }
 if(S.confirm)h+=`<div class="vw" style="background:#000a;justify-content:center;align-items:center"><div class="rm2" role="alertdialog" aria-label="请确认" style="color:var(--ink);max-width:440px;margin:16px;max-height:80%;overflow:auto"><p style="white-space:pre-wrap;margin-top:0">${E(S.confirm.text)}</p>${S.confirm.info?`<div class="inf">${[['name','客户姓名'],['phone','联系电话'],['address','住宅地址']].map(([k,n])=>`<label class="tp">${n}<input id="ms-i-${k}" ${k==='phone'?'type="tel"':''} value="${E(S.confirm.info[k])}"></label>`).join('')}</div>`:''}<div class="ln"><button type="button" class="btn" data-ms="cno">${S.confirm.yes?'取消':'好的'}</button>${S.confirm.yes?`<button type="button" class="btn pri" data-ms="cyes">${E(S.confirm.label)}</button>`:''}</div></div></div>`;
 if(view){const i=S.photos.findIndex(p=>p.id===view),p=S.photos[i],r=S.rooms.find(r=>r.photos.includes(view));
  if(p)h+=`<div class="vw"><div class="ln"><b style="flex:1">第 ${i+1} 张　${p.dims.map(d=>d.value??'?').join('、')}</b><button type="button" class="btn" data-ms="unview">关闭</button></div><div class="im"><img src="${p.img}" alt="第 ${i+1} 张量尺照片" data-ms="zoom"></div><div class="ln"><label>这张属于 <select id="ms-move" data-move="${p.id}">${roomOpts(r?.id)}</select></label></div></div>`;}
 dlg.innerHTML=`<div class="fr">${h}</div>`;
 const l=dlg.querySelector('.ls');if(l)l.scrollTop=ls;const m=dlg.querySelector('.ms');if(m)m.scrollTop=m.scrollHeight;if(foc?.startsWith('ms-'))document.getElementById(foc)?.focus({preventScroll:true});
}
const ask2=(text,label,yes,info)=>{S.confirm={text,label,yes,info};draw();};
function change(e){
 const t=e.target,d=t.dataset;if(!S)return;
 if(t.id==='ms-file'){addFiles(t.files);return;}
 if(d.to!==undefined){S.to[d.to]=t.value;if(t.value)for(const k in S.to)if(k!==d.to&&S.to[k]===t.value)S.to[k]='';persist();draw();return;}
 if(d.move){const r=S.rooms.find(r=>r.id===t.value);undoPush();S.rooms.forEach(x=>x.photos=x.photos.filter(p=>p!==d.move));r.photos.push(d.move);persist();draw();return;}
 const r=S.rooms.find(r=>r.id===d.r);if(!r||!d.k)return;undoPush();const o=d.g?r[d.g][+d.i]:r;
 if(d.k==='on')r.on=t.checked;else if(d.k==='name'){o.name=t.value.trim()||o.name;if(!d.g)r.nameSure=true;}else if(d.k==='type')r.type=t.value;else if(d.k==='level'){r.level=+t.value;r.levelSure=true;}else o[d.k]=mm(t.value.replace(/[,\s]/g,''));
 persist();setTimeout(draw); // 等焦点落到下一格再重画
}
function click(e){
 const b=e.target.closest('[data-ms]'),a=b?.dataset.ms;if(!a||!S)return;const d=b.dataset,r=S.rooms.find(r=>r.id===d.r),step=f=>{undoPush();f();persist();draw();};
 if(a==='close'){persist();dlg.close();}else if(a==='pick')dlg.querySelector('#ms-file').click();else if(a==='read')read();else if(a==='send')send();
 else if(a==='drop'){S.photos=S.photos.filter(p=>p.id!==d.p);persist();draw();}
 else if(a==='view'){view=d.p;draw();}else if(a==='unview'){view=null;draw();}else if(a==='zoom')b.classList.toggle('z');
 else if(a==='tab'){S.tab=d.t;draw();}
 else if(a==='seen'){S.photos.forEach(p=>p.dims.forEach(x=>{if(x.id===d.d)x.seen=true;}));persist();draw();}
 else if(a==='alt'){let x;S.photos.forEach(p=>p.dims.forEach(q=>{if(q.id===d.d)x=q;}));const was=x.value;step(()=>{['L','W','H'].forEach(k=>{if(r[k]===was)r[k]=x.alt;});[...r.items,...r.openings].forEach(o=>['w','h','d'].forEach(k=>{if(o[k]===was)o[k]=x.alt;}));});x.value=x.alt;x.seen=true;persist();draw();}
 else if(a==='asked'){r.ask='';persist();draw();}
 else if(a==='add')step(()=>d.g==='items'?r.items.push({kind:'其他',name:'定制柜',w:0,h:0,d:0}):r.openings.push({kind:d.g,w:0,h:0}));
 else if(a==='rmline')step(()=>r[d.g].splice(+d.i,1));
 else if(a==='rmroom')step(()=>{S.rooms=applyOps(S.rooms,[{op:'remove_room',room:r.id}],S.photos,O.types).rooms;});
 else if(a==='undo'){const u=S.undo.pop();if(u){S.rooms=JSON.parse(u);persist();draw();}}
 else if(a==='no'){S.chat[+d.i].done='no';persist();draw();}
 else if(a==='yes'){const c=S.chat[+d.i];
  if(c.base!==JSON.stringify(S.rooms)){const x=applyOps(S.rooms,c.ops,S.photos,O.types);c.base=JSON.stringify(S.rooms);if(x.lines.join()!==c.lines.join()||x.fail.join()!==(c.fail||[]).join()){c.lines=x.lines;c.fail=[...x.fail,'房间刚刚改过，清单已更新，请再看一次。'];if(!x.lines.length)c.done='no';draw();return;}}
  step(()=>{const x=applyOps(S.rooms,c.ops,S.photos,O.types);S.rooms=x.rooms;c.done='yes';S.to={...targets(S.rooms.filter(r=>!(r.id in S.to)),O.quote().filter(q=>!Object.values(S.to).includes(q.id))),...S.to};});}
 else if(a==='reset')ask2('清空这批照片和核对结果？已经填进报价的不受影响。清空后不能恢复。','清空',()=>{S=fresh();persist();});
 else if(a==='cno'){S.confirm=null;draw();}else if(a==='cyes'){const f=S.confirm.yes,inf=S.confirm.info&&Object.fromEntries(['name','phone','address'].map(k=>[k,dlg.querySelector('#ms-i-'+k).value.trim()]));S.confirm=null;draw();Promise.resolve(f(inf)).then(()=>draw(),e=>{S.confirm={text:'没有填成功，报价没有保存完整，请再点一次。'+(e?.message?`\n${e.message}`:'')};draw();});}
 else if(a==='work')step(()=>setWork(r,d.w,!worksOf(r).includes(d.w)));
 else if(a==='workall')step(()=>{const fit=S.rooms.filter(x=>x.on&&fits(x,d.w)),all=fit.every(x=>worksOf(x).includes(d.w));fit.forEach(x=>setWork(x,d.w,!all));});
 else if(a==='fill'){
  const on=S.rooms.filter(r=>r.on),bad=on.reduce((t,r)=>t+review(r,S.photos).bad.length,0),part=on.filter(r=>!r.L||!r.W).length,over=on.map(r=>O.quote().find(q=>q.id===S.to[r.id])).filter(q=>q&&(q.measured||(q.packs||[]).length));
  const none=!on.some(r=>worksOf(r).length);
  ask2([`${on.length} 间填进报价，直接出预估报价表。${bad||part?`没处理的 ${bad} 处红色提示、没量全的 ${part} 间，先按现有数字和默认值算，报价表上会列出来。`:''}`,none?'注意：还没选工程，报价表里只有柜子和单项。':'',over.length?`这几间已经量过或选过工程，尺寸会被换掉：${over.map(q=>q.label).join('、')}`:''].filter(Boolean).join('\n\n'),'出报价表',async info=>{
   const res=await O.onFill(on.map(r=>({room:clone(r),to:S.to[r.id]||'',photos:r.photos.map(id=>S.photos.find(p=>p.id===id)).filter(Boolean).map(p=>({name:p.name,img:p.img}))})),info);
   S.to={...S.to,...res.to};persist();dlg.close();},O.info());}
}
// 照片缩小后附到房间（报价里每间最多 2 张）
const small=async img=>canvas(await load(img),1100).toDataURL('image/jpeg',.72);
return {open,small,reconcile,build,area,review,applyOps,targets,fillRoom,labelSheet,WORKS,setWork};
});

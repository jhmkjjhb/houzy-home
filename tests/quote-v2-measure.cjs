// 量尺照片：读数核对、归房间、对话修改清单、填进报价。都是业务上不能错的地方。
const M=require('../portal/quote-v2-measure.js'),Q=require('../portal/quote-v2-rules.js'),A=require('node:assert/strict');let n=0;const ok=(c,m)=>{A(c,m);n++;},eq=(a,b,m)=>{A.deepEqual(a,b,m);n++;};
const d=(value,raw=String(value??'?'),o={})=>({value,raw,axis:'across',what:'墙',doubt:'',...o});
// 小而斜的数字：第一次读错，用放大那次的，并且要提示人看（真实照片里 1005 读成 1000）
let r=M.reconcile([d(1130),d(1000),d(2100,'高度2100')],['1130','1005']);
eq(r.map(x=>x.value),[1130,1005,2100]);ok(!r[0].check&&/1005/.test(r[1].check)&&/1000/.test(r[1].check)&&!r[2].check&&r[1].alt===1000,'只提示对不上的');
r=M.reconcile([d(1000),d(1140)],['1010','1140']);eq(r.map(x=>x.value),[1010,1140]);
r=M.reconcile([d(4160),d(1065)],['?','4160','1065']);ok(r.length===3&&r[2].value===null,'第一次漏掉的「?」补回来');
r=M.reconcile([d(4160)],['4160','900']);ok(r[1].value===900&&/漏/.test(r[1].check),'漏看的数字补上并提示');
r=M.reconcile([d(600,'600 mm')],['600 mm']);ok(r[0].value===600&&!r[0].check);
r=M.reconcile([d(3510),d(3510)],['3510','3510']);ok(r.length===2&&r.every(x=>!x.check),'两条一样的数字不混掉');
r=M.reconcile([d(3000),d(2222)],['3000']);ok(r[1].check,'放大后找不到的要提示');ok(M.reconcile([d(3000)],null)[0].check,'没有第二次读数时要提示');
r=M.reconcile([d(null)],['2400']);ok(r[0].value===2400&&r[0].check);
// 归类只认尺寸编号；编造的编号不会变成数字；漏掉的照片不会消失
const ph=(id,...ds)=>({id,dims:ds.map((x,i)=>({...x,id:`${id}.${i+1}`,check:x.check||''}))}),photos=[ph('p1',d(3510),d(3000),d(2600)),ph('p2',d(2400)),ph('p3',d(null))];
const g={name:'厨房',name_written:true,type:'kitchen',level:1,level_sure:true,photos:['p1','p9'],L:'p1.1',W:'p1.2',H:'p1.3',openings:[],items:[{kind:'橱柜',name:'橱柜',w:'p7.7',h:'',d:''}],note:'',ask:'p1.2 对吗'};
let rooms=M.build(photos,{rooms:[g,{...g,photos:['p1','p2'],L:'3510'}]});
eq([rooms[0].L,rooms[0].W,rooms[0].H],[3510,3000,2600]);ok(rooms[0].items[0].w===0&&rooms[1].L===0,'不是编号就当没有');eq(rooms[0].photos,['p1']);eq(rooms[1].photos,['p2'],'一张照片只在一间');
ok(rooms[2].name==='还没分房间'&&rooms[2].photos[0]==='p3'&&!rooms[2].on,'漏分的照片单独列出');ok(rooms[0].ask==='3000 对吗');
ok(M.review(rooms[2],photos).bad.some(b=>/「\?」/.test(b.t)||/「？」/.test(b.t)||/没量/.test(b.t)),'问号要提示');
ok(M.review({...rooms[0],items:[{name:'衣柜',w:5000,h:3000}]},photos).bad.length===2,'柜子比墙宽、比房高');ok(M.review({...rooms[0],W:0},photos).tip.some(t=>/3000/.test(t.t)),'没用到的数字列出来');
// 面积：3.51×3.0；墙 = 周长 × 高 − 门窗
const a=M.area({...rooms[0],openings:[{w:900,h:2100}]});ok(a.floor===10530000&&a.wall===13020*2600-900*2100);ok(M.area({...rooms[0],openings:[{w:900,h:0}]}).wall===null,'门窗没量完不算墙面');
// 对话
const T=Object.fromEntries(Object.entries(Q.ROOMS).map(([k,t])=>[k,t.label])),k=rooms[0].id,b=rooms[1].id,op=(op,o)=>({op,room:k,photo:'',index:null,field:'',value:null,text:'',kind:'',w:null,h:null,d:null,...o}),before=JSON.stringify(rooms);
let x=M.applyOps(rooms,[op('set',{field:'W',value:3100}),op('add_room',{room:'new1',text:'二楼主卫',kind:'bath',value:2}),op('move_photo',{room:'new1',photo:'p2'}),op('item_add',{room:'new1',kind:'淋浴房',text:'淋浴房',w:1140,d:1010})],photos,T);
ok(JSON.stringify(rooms)===before,'没确认前不改原来的');ok(x.rooms[0].W===3100&&/3000 → 3100/.test(x.lines[0]),'清单写清楚改前改后');const nr=x.rooms.at(-1);ok(nr.name==='二楼主卫'&&nr.level===2&&nr.photos[0]==='p2'&&nr.items[0].d===1010&&!x.rooms[1].photos.length,'新房间可以接着用');
x=M.applyOps(rooms,[op('set',{room:'没有这间',field:'L',value:1}),op('set',{field:'L',value:-5}),op('item_set',{index:9,field:'w',value:5}),op('type',{text:'constructor'}),op('level',{value:9})],photos,T);ok(!x.lines.length&&x.fail.length===5&&JSON.stringify(x.rooms)===before,'说不通的一条都不执行');
x=M.applyOps(rooms,[op('merge',{text:b})],photos,T);ok(x.rooms.length===2&&x.rooms[0].photos.length===2);x=M.applyOps(rooms,[op('remove_room')],photos,T);ok(x.rooms.find(r=>r.name==='还没分房间').photos.includes('p1'),'删房间不丢照片');
// 填进报价
const pre=Q.presetRooms('terrace'),kit=pre.find(q=>q.type==='kitchen'),RM=o=>({id:'a',name:'厨房',type:'kitchen',level:kit.level||1,L:3510,W:3000,H:2600,openings:[{kind:'window',w:800,h:1500}],items:[{kind:'橱柜',name:'橱柜',w:3510,h:0,d:0}],note:'地砖不拆',photos:[],on:true,...o});
ok(M.targets([RM()],pre).a===kit.id,'自动对上还没量的同类房间');ok(M.targets([RM()],[{...kit,measured:true}]).a===''&&M.targets([RM()],[{...kit,packs:['floor']}]).a==='','量过或选过工程的不自动覆盖');
const f1=M.fillRoom(RM(),kit,Q.ROOMS,95);ok(kit.L===11.52&&kit.W===9.84&&kit.H===8.53&&kit.measured&&kit.windows[0].w===2.62&&kit.packs.includes('cabinets')&&kit.vals.cabinets.low===11.52);ok(f1.skip.some(m=>/地砖不拆/.test(m)),'放不进去的说出来');
const bed=Q.newRoom('bedroom',2,1),L0=bed.L,m2=M.fillRoom(RM({type:'bedroom',L:0,openings:[],note:'',items:[{kind:'衣柜',name:'衣柜',w:2400,h:3000,d:600},{kind:'衣柜',name:'衣柜 B',w:1200,h:3000,d:0},{kind:'其他',name:'屏风',w:1900,h:0,d:0},{kind:'其他',name:'猫柜',w:900,h:0,d:0}]}),bed,Q.ROOMS,95);
ok(bed.L===L0&&!bed.measured,'没量长就不当已量');ok(bed.vals.wardrobe.w===7.87&&bed.packNames.custom_cab==='衣柜 B'&&bed.vals.custom_cab.price===95&&bed.packNames.custom_cab2==='猫柜','同一间两个衣柜不互相覆盖');ok(m2.skip.length===1&&/屏风/.test(m2.skip[0]),'不是柜子的不乱套柜子价');ok(m2.assume.some(x=>/猫柜.*高没量/.test(x))&&m2.assume.some(x=>/暂按衣柜 RM95/.test(x)),'按默认值算的要说出来');
const ba=Q.newRoom('bath',1,1);M.fillRoom(RM({type:'bath',openings:[],items:[{kind:'淋浴房',name:'淋浴房',w:1130,h:2100,d:1005}],note:''}),ba,Q.ROOMS,95);eq(ba.vals.shower_area,{w:113,d:100.5,h:210},'淋浴房用厘米');
ok(kit.packs.length===1&&Q.geo(kit,{house:{}}).floor===Math.round(11.52*9.84*100)/100);
// 工程：一次勾选，套到适合的房间；填完不能有红色拦住出报价
for(const [w,x] of Object.entries(M.WORKS))for(const t of Object.keys(Q.ROOMS)){const has=x.p.some(c=>Q.ROOMS[t].packs.includes(c));ok(x.t.includes(t)===has||(['wet','kitchen'].includes(w)&&t==='extension'),`工程 ${w} 和房间 ${t} 对应`);}
const wr=RM({type:'bedroom'});M.setWork(wr,'ceil',true);M.setWork(wr,'ceiling',true);eq(wr.works,['ceiling'],'吊顶和天花刷漆不重复收');M.setWork(wr,'bath',true);eq(wr.works,['ceiling'],'卧室不能选卫生间工程');
x=M.applyOps([RM()],[op('work_add',{room:'a',text:'paint'}),op('work_add',{room:'a',text:'out'})],[],T);ok(x.lines.length===1&&/要做「墙面刷漆」/.test(x.lines[0])&&x.fail.length===1&&x.rooms[0].works[0]==='paint');
const all=Object.keys(Q.ROOMS).map((t,i)=>{const r=RM({id:'z'+i,name:t,type:t,L:i%2?0:3510,H:i%3?0:2800,openings:[{kind:'window',w:900,h:0}],items:[{kind:'鞋柜',name:'鞋柜',w:2400,h:0,d:0},{kind:'鞋柜',name:'鞋柜 2',w:1000,h:0,d:0},{kind:'神台',name:'神台',w:0,h:0,d:0}]});Object.keys(M.WORKS).forEach(w=>w!=='ceil'&&M.setWork(r,w,true));return r;});
const P={houseType:'terrace',info:{},rooms:[],house:{},extras:[],discount:0,plans:[{id:'A',name:'A',specs:{},roomSpecs:{}}],planId:'A',prices:{}},fill=()=>all.map((r,i)=>M.fillRoom(r,P.rooms[i]=P.rooms[i]||Q.newRoom(r.type,1,1),Q.ROOMS,95)),sum=()=>{const L=Q.buildLines(P);return {k:Q.checks(P,L,'estimate'),t:Q.totals(P,L).total};};
fill();const s1=sum();eq(s1.k.red,[],'缺尺寸也能直接出报价');ok(s1.t>50000);fill();eq(sum().t,s1.t,'同一批填两次，价钱不变');all[2].items=[];fill();ok(sum().t<s1.t,'改少了再填，价钱跟着少');
console.log(`quote measure: ${n} checks passed`);

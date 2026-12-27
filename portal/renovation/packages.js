/* 按套餐开单、按套餐报价：员工选公寓或排屋、选套餐，清单、价钱和付款计划一次带进整装订单或报价器，不用一项一项打。
 * 这个仓库是公开的：这里只写官网已经公开的名称、用料和 Ready Home 起价。
 * 尺寸、数量和另外两个套餐的价钱放在数据库，员工登录后用 package_spec_list() 读；还没放进去也能开单，只是那几格要自己填。
 * 每一项的编号和数据库 package_specs 的 id 一样，数据库有的以数据库为准。 */
(function(root,factory){const api=factory();if(typeof module==='object')module.exports=api;else root.RenoPackages=api;})(typeof globalThis!=='undefined'?globalThis:this,function(){
'use strict';
const HOMES={
 condo:{n:'公寓',en:'Condo',area:1000,ex:'3 房 2 卫',exEn:'3 bed 2 bath',ready:29999},
 terrace:{n:'排屋',en:'Terrace house',area:2000,ex:'双层 4 房 3 卫',exEn:'2-storey, 4 bed 3 bath',ready:53800}
};
const PACKS={s:['Ready Home','简装'],h:['Comfort Home','半装'],f:['Dream Home','全装']},ORDER=['s','h','f'];
// [编号, 项目, 用料, 品牌, 英文项目, 英文用料, 执行方式, 子单分组]
const W='全屋定制',K='厨房铝柜',HZ='HOUZY HOME',ENF=['ENF 级多层板','ENF-grade plywood'],AL=['全铝合金','All aluminium'],QZ=['15mm 石英石','15mm quartz'],PT=['立邦和 Jotun','Nippon Paint and Jotun'];
const row=(id,item,en,mat,brand,kind,group)=>({id,item,en,material:mat?.[0]||'',material_en:mat?.[1]||'',brand:brand||'',kind,group});
const ROWS=[
 row('condo-s-01','主人房到顶衣橱','Full-height master wardrobe',ENF,HZ,'custom',W),
 row('condo-s-02','客房到顶衣橱','Full-height wardrobes in the guest rooms',ENF,HZ,'custom',W),
 row('condo-s-03','柜子五金','Cabinet hardware',['悍高','HIGOLD'],'悍高','stock',W),
 row('condo-s-04','电视背景墙','TV feature wall',null,HZ,'custom',W),
 row('condo-s-05','全屋室内油漆','Interior paint throughout',PT,'','work','油漆'),
 row('condo-s-06','房屋保护','House protection during works',null,'','work','保护清洁'),
 row('condo-s-07','垃圾清运','Debris removal',null,'','work','保护清洁'),
 row('condo-h-02','客厅电视背景墙和电视柜','Living room TV feature wall and console',null,HZ,'custom',W),
 row('condo-h-03','玄关柜和全身镜','Foyer cabinet and full-length mirror',null,'','custom',W),
 row('condo-h-04','更多订制柜：餐边柜、书桌柜、房间梳妆台','More custom cabinets: sideboard, study and bedroom dresser',null,'','custom',W),
 row('condo-h-05','每间浴室换梳妆台、灯镜和淋浴玻璃','New vanity, lit mirror and shower screen in every bathroom',null,'','custom','浴室洁具'),
 row('condo-h-08','全屋灯具和安装','Lights supplied and installed',['雷士','NVC'],'雷士','stock','灯具'),
 row('condo-h-10','管理处申请和电梯保护','Management application and lift protection',null,'','work','保护清洁'),
 row('condo-f-02','全屋拆旧砖，重铺地砖','Old tiles hacked, new floor tiles throughout',null,'','work','瓷砖'),
 row('condo-f-03','客餐厅天花和灯槽','Plaster ceiling with cove lighting',null,'','work','天花'),
 row('condo-f-04','新房门、加插座、冷气管线','New doors, extra power points, air-con piping',null,'','work','电气和房门'),
 row('condo-f-05','厨房拆掉重做','Kitchen redone from scratch',['全铝合金橱柜，15mm 石英石台面','All-aluminium cabinets, 15mm quartz tops'],HZ,'custom',K),
 row('condo-f-07','全屋订制柜','Custom cabinets throughout',null,'','custom',W),
 row('condo-f-08','发光酒柜','Lit wine cabinet',null,'','custom',W),
 row('condo-f-09','每间浴室整间重做','Every bathroom fully redone',null,'','work','浴室泥水'),
 row('terrace-s-01','干厨房上柜','Dry kitchen wall cabinets',AL,HZ,'custom',K),
 row('terrace-s-02','干厨房下柜','Dry kitchen base cabinets',AL,HZ,'custom',K),
 row('terrace-s-03','干厨房台面','Dry kitchen countertop',QZ,HZ,'custom','厨房台面'),
 row('terrace-s-04','湿厨房下柜','Wet kitchen base cabinets',AL,HZ,'custom',K),
 row('terrace-s-05','湿厨房台面','Wet kitchen countertop',QZ,HZ,'custom','厨房台面'),
 row('terrace-s-06','主人房到顶衣橱','Full-height master wardrobe',ENF,HZ,'custom',W),
 row('terrace-s-07','其他睡房到顶衣橱','Full-height wardrobes in the other bedrooms',ENF,HZ,'custom',W),
 row('terrace-s-08','柜子五金','Cabinet hardware',['悍高','HIGOLD'],'悍高','stock',W),
 row('terrace-s-09','雷士筒灯','NVC downlights',['含灯位布线','Wiring included'],'','stock','灯具'),
 row('terrace-s-10','全屋室内油漆','Interior paint throughout',PT,'','work','油漆'),
 row('terrace-s-11','全屋垃圾清运','Whole-house debris removal',null,'','work','保护清洁'),
 row('terrace-s-12','地面保护','Floor protection',null,'','work','保护清洁'),
 row('terrace-s-13','设计费','Design fee',null,'','gift','赠品及设计'),
 row('terrace-h-02','后面加建，湿厨房变大','Rear extension for a bigger wet kitchen',null,'','work','加建泥水'),
 row('terrace-h-03','加建的图则和申请','Extension plans and application',null,'','work','加建泥水'),
 row('terrace-h-04','小改动：打通墙，加隔墙','Small changes: open up a wall, add a partition wall',null,'','work','加建泥水'),
 row('terrace-h-05','车棚','Car porch awning',null,'','work','车棚'),
 row('terrace-h-09','客厅电视背景墙和电视柜','Living room TV feature wall and console',null,'','custom',W),
 row('terrace-h-10','玄关柜和全身镜','Foyer cabinet and full-length mirror',null,'','custom',W),
 row('terrace-h-11','更多订制柜：餐边柜、书桌柜、房间梳妆台、厨房高柜','More custom cabinets: sideboard, study, bedroom dresser, kitchen tall units',null,'','custom',W),
 row('terrace-h-12','每间浴室换梳妆台、灯镜、淋浴玻璃和热水器','New vanity, lit mirror, shower screen and heater in every bathroom',null,'','custom','浴室洁具'),
 row('terrace-f-02','全屋拆旧砖，重铺地砖','Old tiles hacked, new floor tiles throughout',null,'','work','瓷砖'),
 row('terrace-f-03','悬浮楼梯，玻璃扶手加灯带','Floating staircase with glass railing and lights',null,'','custom','楼梯'),
 row('terrace-f-04','客餐厅天花和灯槽','Plaster ceiling with cove lighting',null,'','work','天花'),
 row('terrace-f-05','新房门、加插座、冷气管线','New doors, extra power points, air-con piping',null,'','work','电气和房门'),
 row('terrace-f-09','全屋订制柜','Custom cabinets throughout',null,'','custom',W),
 row('terrace-f-10','发光酒柜','Lit wine cabinet',null,'','custom',W),
 row('terrace-f-11','每间浴室整间重做','Every bathroom fully redone',null,'','work','浴室泥水')
];
const KNOWN=Object.fromEntries(ROWS.map(r=>[r.id,r]));
// 大套餐写着「包含前一个套餐全部项目」：开单时把前一个套餐的项目逐项列出来，下面这些重复说一次的就不再列
const REPEAT=new Set(['condo-h-01','condo-h-06','condo-h-07','condo-h-09','condo-f-01','condo-f-06','condo-f-10','condo-f-11','condo-f-12',
 'terrace-h-01','terrace-h-06','terrace-h-07','terrace-h-08','terrace-h-13','terrace-h-14','terrace-h-15','terrace-f-01','terrace-f-06','terrace-f-07','terrace-f-08','terrace-f-12','terrace-f-13','terrace-f-14']);
// 前一个套餐的项目升级成后面这一项，只列一次；原来的尺寸跟过来
const UPGRADE={'condo-s-04':'condo-h-02'};
const NOT={
 'condo-s':['灯具和安装、管理处申请和电梯保护、玄关柜和梳妆台','lights and installation, management application and lift protection, foyer cabinet and vanities'],
 'condo-h':['换地砖、重做厨房和浴室、天花、酒柜','new floor tiles, kitchen and bathroom redo, ceiling, wine cabinet'],
 'terrace-s':['水槽和龙头、加建、车棚、背景墙和玄关','sinks and taps, extension, car porch awning, feature wall and foyer'],
 'terrace-h':['换地砖、重做楼梯和浴室、天花、酒柜','new floor tiles, staircase and bathroom redo, ceiling, wine cabinet'],
 all:['家具、电器、冷气机和窗帘、防盗铁花、自动大门、换窗和外墙、全屋重拉电线、管理处押金和政府收费','furniture, appliances, air-con units and curtains, security grilles, autogate, windows and exterior, full rewiring, condo deposits and government fees']
};
// 数据库里的名称带数量（几间房、几面墙），这里不写；比对时先拿掉
const plain=t=>String(t||'').replace(/加?[一两二三四五六]道墙|[一两二三四五六][间面]/g,'').replace('另外','其他');
const GROUP_EN={全屋定制:'Custom cabinets',厨房铝柜:'Aluminium kitchen cabinets',厨房台面:'Kitchen countertops',油漆:'Painting',保护清洁:'Protection and cleaning',浴室洁具:'Bathroom fittings',灯具:'Lighting',瓷砖:'Tiling',天花:'Ceiling',电气和房门:'Electrical and doors',浴室泥水:'Bathroom works',加建泥水:'Extension works',车棚:'Car porch',楼梯:'Staircase',赠品及设计:'Gifts and design',设计及管理:'Package price'};
const cents=n=>Math.round((Number(n)+Number.EPSILON)*100);
const num=n=>Number(n).toLocaleString('en-US');
// 数据库里的尺寸和数量写法固定，换成英文给英文合同用；换不全就留空，生成英文合同时照旧请员工填
function sizeEn(t){
 let s=String(t||'');
 for(const [a,b] of [[/按约\s*/g,'approx. '],[/平方尺算?/g,' sq ft'],[/打通\s*(\d+)\s*面/g,'open up $1 wall'],[/加\s*(\d+)\s*面/g,'add $1 wall'],[/各\s*/g,'each '],[/呎/g,'ft'],[/深\s*/g,'depth '],[/，/g,', ']])s=s.replace(a,b);
 s=s.replace(/ {2,}/g,' ').trim();return /[㐀-鿿]/.test(s)?'':s;
}
const UNITS={间:'room',个:'pc',套:'set',件:'pc',扇:'pc',盏:'pc'};
// 员工改过的「用料 · 尺寸 · 品牌」：每一段都换得成英文才给，换不全就留空，之后再翻译或请员工填
const MAT_EN=Object.fromEntries(ROWS.filter(r=>r.material_en).map(r=>[r.material,r.material_en]));
const specEn=t=>{const p=String(t||'').split(/\s*·\s*/).filter(Boolean).map(x=>MAT_EN[x]||sizeEn(x));return p.length&&p.every(Boolean)?p.join(' · '):'';};
// 每个部件的质保年限（用户 2026-12-27：报价要带出哪些模块有质保）。改年限只改这里；没有依据的项目不要写年限。
// 依据：橱柜、台面、浴室、瓷砖 = 「产品说明与质保」和系统质保卡；订制柜 = 已签整装合同第 7 条；施工 = 合同第 7.2 条（12 个月，防水 5 年）
const BOOK='产品说明与质保；本合同附件「部件质保年限」',PACT='本合同附件「部件质保年限」',WORK='合同第 7.2 条',PARTS={
 kBody:['全铝橱柜柜体','All-aluminium kitchen cabinet body',11,BOOK],kDoor:['橱柜门板','Kitchen cabinet doors',4,BOOK],kHard:['橱柜五金','Kitchen cabinet hardware',6,BOOK],top:['厨房台面','Kitchen countertop',6,BOOK],
 wood:['衣橱和订制柜（柜体、板材、门板）','Wardrobes and custom cabinets (body, boards, doors)',5,PACT],wHard:['衣橱和订制柜五金','Wardrobe and custom cabinet hardware',5,PACT],tv:['电视柜（柜体、板材、门板）','TV console (body, boards, doors)',5,PACT],
 van:['浴室柜','Bathroom vanity',4,BOOK],sg:['淋浴房框架和玻璃','Shower frame and glass',6,BOOK],sh:['淋浴房五金','Shower fittings',3,BOOK],
 tile:['瓷砖本体','Tile body',11,BOOK],glaze:['瓷砖釉面和防滑','Tile glaze and slip resistance',6,BOOK],
 light:['灯具布线和安装','Lighting wiring and installation',1,WORK],paint:['油漆施工','Painting workmanship',1,WORK],tiling:['瓷砖铺贴施工','Tiling workmanship',1,WORK],ceil:['天花施工','Ceiling workmanship',1,WORK],elec:['电气施工','Electrical workmanship',1,WORK],mason:['泥水施工','Masonry workmanship',1,WORK],wp:['防水施工','Waterproofing',5,WORK]
};
const BATH='mason wp tiling tile glaze',COVER={
 'condo-s-01':'wood','condo-s-02':'wood','condo-s-03':'wHard','condo-s-05':'paint','condo-h-02':'tv','condo-h-03':'wood','condo-h-04':'wood','condo-h-05':'van sg sh','condo-h-08':'light',
 'condo-f-02':'tile glaze tiling','condo-f-03':'ceil','condo-f-04':'elec','condo-f-05':'kBody kDoor kHard top','condo-f-07':'wood','condo-f-09':BATH,
 'terrace-s-01':'kBody kDoor','terrace-s-02':'kBody kDoor','terrace-s-03':'top','terrace-s-04':'kBody kDoor','terrace-s-05':'top','terrace-s-06':'wood','terrace-s-07':'wood','terrace-s-08':'kHard wHard','terrace-s-09':'light','terrace-s-10':'paint',
 'terrace-h-02':'mason','terrace-h-04':'mason','terrace-h-09':'tv','terrace-h-10':'wood','terrace-h-11':'wood','terrace-h-12':'van sg sh',
 'terrace-f-02':'tile glaze tiling','terrace-f-04':'ceil','terrace-f-05':'elec','terrace-f-09':'wood','terrace-f-11':BATH
};
// 不需要质保的：服务、申请、赠送的设计费
const NO_COVER=new Set(['condo-s-06','condo-s-07','condo-h-10','terrace-s-11','terrace-s-12','terrace-s-13','terrace-h-03']);
// 员工把项目改成别的东西就不套用：名称要还是原来那一项，橱柜的用料要还是铝
function cover(l){
 const id=String(l.id||'').toLowerCase(),k=KNOWN[id];if(!k||!COVER[id]||!plain(l.name).includes(plain(k.item)))return [];
 const list=COVER[id].split(' ');return /^k(Body|Door)/.test(list[0])&&!/铝/.test(l.spec||'')&&!/铝/.test(l.name)?list.filter(p=>!/^k(Body|Door)$/.test(p)):list;
}
const warrantiesOf=l=>{const c=cover(l);return c.length?c.map(p=>({component:PARTS[p][0],en:PARTS[p][1],years:PARTS[p][2],source:PARTS[p][3]})):[{component:'质保待核对',years:null,source:'由套餐转入，按签署合同核对'}];};
// 整张清单的质保表：同一个部件只列一次，照 PARTS 的次序
const warrantyTable=ls=>{const on=new Set(ls.flatMap(cover));return Object.entries(PARTS).filter(([p])=>on.has(p)).map(([,[name,en,years]])=>({name,en,years}));};
// 清单里还没有质保年限的部分，提醒员工；一项里只有一部分有年限的，写明缺哪部分
const GAP={'terrace-s-09':'筒灯本身','condo-h-08':'灯具本身','condo-h-02':'电视背景墙','terrace-h-09':'电视背景墙','condo-h-03':'全身镜','terrace-h-10':'全身镜','condo-h-05':'灯镜','terrace-h-12':'灯镜和热水器','terrace-h-11':'厨房高柜','condo-f-04':'新房门和冷气管线','terrace-f-05':'新房门和冷气管线'};
const noWarranty=ls=>[...new Set(ls.filter(l=>String(l.name||'').trim()).map(l=>{const id=String(l.id||'').toLowerCase();return cover(l).length?GAP[id]:NO_COVER.has(id)?'':l.name;}).filter(Boolean))];
function toLine(r){
 const k=KNOWN[r.id]||{},same=(a,b)=>String(a||'')===String(b||'');
 const m=/^(\d+)\s*([间个套件扇盏])/.exec(String(r.qty||'').trim()),brand=r.brand&&!String(r.brand).split('、').every(b=>(r.item+r.material).includes(b))?r.brand:'';
 const extra=m?'':r.qty||'',spec=[r.material,r.size,extra,brand].filter(Boolean).join(' · ');
 const matEn=r.material?(same(r.material,k.material)?k.material_en:''):'',parts=[[r.material,matEn],[r.size,sizeEn(r.size)],[extra,sizeEn(extra)],[brand,/[㐀-鿿]/.test(brand)?'':brand]].filter(p=>p[0]);
 const l={id:r.id.toUpperCase(),name:r.item,spec,qty:m?Number(m[1]):1,unit:m?m[2]:'项',rate:0,kind:k.kind||'work',group:k.group||r.grp||'其他工程',included:true};
 l.warranties=warrantiesOf(l);
 if(k.kind==='gift'){delete l.included;l.free=true;if(GIFTS[r.id])l.worth=GIFTS[r.id];} // 赠送：不写「已含」
 if(k.en&&plain(r.item)===plain(k.item))l.en=k.en;
 if(GROUP_EN[l.group])l.group_en=GROUP_EN[l.group];
 if(spec&&parts.every(p=>p[1]))l.spec_en=parts.map(p=>p[1]).join(' · ');
 return l;
}
// 用户后来加进套餐、数据库还没有的项目（2026-12-27：排屋「还有全屋垃圾费」「地面保护费」「设计费赠送」）；数据库有了同一个编号就用数据库的
const ADDED=['terrace-s-11','terrace-s-12','terrace-s-13'];
// 赠送的项目值多少，只写给客户看；这个数已经算在下面 VALUES 里，不要再加一次。SOLO：只送这个套餐，大套餐不跟着带
const GIFTS={'terrace-s-13':3000},SOLO=new Set(['terrace-s-13']);
// 一个套餐实际要做的全部项目。rows 是数据库读回来的；没有就用上面公开的名称
function items(home,pack,rows){
 const own=r=>({...r,home:r.id.split('-')[0],package:r.id.split('-')[1],size:'',qty:''}),src=(rows&&rows.length?[...rows,...ADDED.filter(id=>!rows.some(r=>r.id===id)).map(id=>({...own(KNOWN[id]),sort:999}))]:ROWS.map(own)).filter(r=>r.home===home),chain=ORDER.slice(0,ORDER.indexOf(pack)+1);
 let out=chain.flatMap(p=>src.filter(r=>r.package===p).sort((a,b)=>(a.sort||0)-(b.sort||0))).filter(r=>!REPEAT.has(r.id)&&!(SOLO.has(r.id)&&r.package!==pack)).map(r=>({...r}));
 for(const [from,to] of Object.entries(UPGRADE)){const a=out.find(r=>r.id===from),b=out.find(r=>r.id===to);if(a&&b){if(!b.size)b.size=a.size;if(!b.brand)b.brand=a.brand;out=out.filter(r=>r!==a);}}
 return out;
}
const priceOf=(home,pack,prices)=>{const p=Number(prices?.[home+'-'+pack]);return p>0?p:pack==='s'?HOMES[home].ready:null;};
// 比例照报价器的 30 / 30 / 30 / 10。没有铺砖的套餐等不到「泥水瓷砖验收」，中间两期改按定制柜的进度
function payments(net,hasTile){
 const plan=[['签约定金',30],...(hasTile?[['水电隐蔽验收通过',30],['泥水瓷砖验收通过',30]]:[['定制柜复尺确认，下单前',30],['定制柜安装完成',30]]),['竣工验收交付',10]];let left=cents(net);
 return plan.map(([name,pct],i)=>{const a=i===plan.length-1?left:Math.round(cents(net)*pct/100);left-=a;return {name:`${name}（${pct}%）`,amount:a/100};});
}
const PAY_EN={签约定金:'Deposit on signing',水电隐蔽验收通过:'Concealed plumbing and electrical inspection passed',泥水瓷砖验收通过:'Masonry and tiling inspection passed','定制柜复尺确认，下单前':'Custom cabinets re-measured and confirmed, before ordering',定制柜安装完成:'Custom cabinets installed',竣工验收交付:'Completion and handover'};
const planName=(home,pack)=>`${HOMES[home].n} ${PACKS[pack][0]} 整装套餐`;
const notIn=(home,pack)=>{const no=[NOT[home+'-'+pack],NOT.all].filter(Boolean);return {not:no.map(x=>x[0]).join('；'),not_en:no.map(x=>x[1]).join('; ')};};
// 清单最前面的「套餐价」和「加价」两行；不含的项目写在套餐价那一行里
function heads({home,pack,price,area,adj,not,not_en}){
 const H=HOMES[home],P=PACKS[pack];
 const head={id:'PKG',name:planName(home,pack),en:`${H.en} ${P[0]} package`,qty:1,unit:'套',rate:price,kind:'work',group:'设计及管理',group_en:GROUP_EN.设计及管理,package_price:true,
  spec:`起价按约 ${num(H.area)} 平方尺、${H.ex}计算，本项目约 ${num(area)} 平方尺。标明「已含」的项目都在套餐价内。${not?`不含：${not}。`:''}`,
  warranties:[{component:'按下列各项核对',years:null,source:'由套餐转入，按签署合同核对'}]};
 if(!not||not_en)head.spec_en=`Starting price is based on about ${num(H.area)} sq ft, ${H.exEn}; this home is about ${num(area)} sq ft. Items marked “Included” are covered by the package price.${not?` Not included: ${not_en}.`:''}`;
 const out=[head];
 if(adj>0)out.push({id:'PKG-ADJ',name:'按现场面积和情况加价',en:'Adjustment for home size and site conditions',spec:`本项目约 ${num(area)} 平方尺`,spec_en:`This home is about ${num(area)} sq ft`,qty:1,unit:'项',rate:cents(adj)/100,kind:'work',group:'设计及管理',package_price:true,warranties:[{component:'不适用',years:null,source:'由套餐转入，按签署合同核对'}]});
 return out;
}
// o：home, pack, price（套餐价）, area（这间屋约几平方尺）, adjust（加价为正、减价为负）, rows（数据库的规格）
function build(o){
 const H=HOMES[o.home],P=PACKS[o.pack];if(!H||!P)throw new Error('请选房型和套餐');
 const price=Number(o.price),area=Number(o.area),blank=o.adjust===''||o.adjust===null||o.adjust===undefined,adj=blank?0:Number(o.adjust);
 if(!(price>0)||cents(price)/100!==price)throw new Error('请填这个套餐的价钱');
 if(!(area>0))throw new Error('请填这间屋约几平方尺');
 if(!Number.isFinite(adj))throw new Error('加减价请填数字');
 if(area>H.area&&blank)throw new Error(`${H.n}起价按约 ${num(H.area)} 平方尺算，这间屋比较大，请填要加多少；不加就填 0`);
 if(cents(price)+cents(adj)<=0)throw new Error('减价后合同价要大过 0');
 const list=items(o.home,o.pack,o.rows),lines=list.map(r=>{const l=toLine(r);delete l.worth;return l;}),plan=planName(o.home,o.pack),out=heads({home:o.home,pack:o.pack,price,area,adj,...notIn(o.home,o.pack)}),head=out[0];
 const net=(cents(price)+cents(adj))/100,noSize=o.rows?.length?list.filter((r,i)=>lines[i].kind==='custom'&&!r.size).map(r=>r.item):[],warnings=[`由套餐「${plan}」带入，共 ${lines.length} 项；请核对清单、尺寸和付款计划`];
 if(!o.rows?.length)warnings.push('套餐的尺寸和数量还没放进数据库，这张清单没有尺寸，请量尺后补上');
 else if(noSize.length)warnings.push(`还没写尺寸，请量尺后补上：${noSize.join('；')}`);
 if(o.home==='terrace'&&o.pack!=='s')warnings.push('湿厨房尺寸照 Ready Home 带入；加建后厨房变大，请按量尺改');
 return {lines:[...out,...lines],discount:adj<0?-cents(adj)/100:0,net,signed_on:'',source_text:'',contract_path:'',
  payments:payments(net,list.some(r=>/铺地砖|加建/.test(r.item))).map(p=>({...p,en:(PAY_EN[p.name.replace(/（\d+%）$/,'')]||'')+` (${/（(\d+)%）$/.exec(p.name)[1]}%)`})),warnings,
  from_quote:{plan,plan_en:head.en,at:new Date().toISOString(),package:{home:o.home,pack:o.pack,price,area,adjust:adj}}};
}
// ---------- 报价器里的套餐方案 ----------
// k = { home, pack, price, area, adjust, items（清单，和整装订单同一个格式）, pays:[{name,en,pct}], not, not_en }：员工改的都存在这里；
// 报价单、客户链接和转整装订单都从 k 算，所以三边的项目、总价和付款一定一样。金额都取整到 RM 1，和报价器其他方案一样。
// 「价值」只给客户比较看，不算进总价、付款和订单。默认数字由用户定，没有定就留空，不要自己编；单价明细不要写在这个公开文件里
const VALUES={'terrace-s':79400}; // 用户 2026-12-27 照自己平时的单价算的，已含全屋垃圾清运、地面保护和赠送的设计费；要改数字只改这里
const REV=2,OLD_VALUES={'terrace-s':76400}; // 默认数字或项目再改时：REV 加 1，旧数字写进 OLD_VALUES
const valueOf=k=>Math.max(0,whole(k.value));
// 加「价值」和后来加的项目以前选好的套餐：打开时补上一次；员工之后删掉或清空，不会再补
function refresh(k){
 if(!k||k.rev>=REV)return k;
 // 还是旧的默认数字、员工又没改过内容的，跟着换；改过的不动
 const c=k.home+'-'+k.pack,old=k.value===undefined||(!k.edited&&OLD_VALUES[c]&&whole(k.value)===OLD_VALUES[c]);k.rev=REV;if(!old)return k;
 k.value=VALUES[c]||'';
 for(const r of items(k.home,k.pack,null))if(ADDED.includes(r.id)&&!k.items.some(l=>l.id===r.id.toUpperCase()))k.items.push(toLine(r));
 return k;
}
function pick(home,pack,book){
 const list=items(home,pack,book?.rows),pays=payments(1000,list.some(r=>/铺地砖|加建/.test(r.item))).map(p=>{const m=/^(.*)（(\d+)%）$/.exec(p.name);return {name:m[1],en:PAY_EN[m[1]]||'',pct:Number(m[2])};});
 return {rev:REV,home,pack,price:priceOf(home,pack,book?.prices)||'',value:VALUES[home+'-'+pack]||'',area:'',adjust:'',items:list.map(toLine),pays,...notIn(home,pack)};
}
const whole=v=>Math.round(Number(String(v??'').replace(/[^\d.-]/g,''))||0);
const qtyOf=l=>Math.max(0,Math.round((Number(l.qty)||0)*100)/100),lineRM=l=>Math.floor(cents(qtyOf(l)*Math.max(0,whole(l.rate)))/100+1e-9);
function figures(k){
 const price=Math.max(0,whole(k.price)),adj=whole(k.adjust),off=adj<0?-adj:0,extra=k.items.reduce((t,l)=>t+lineRM(l),0),total=price+adj+extra;let left=total;
 // 省多少 = 价值 −（套餐价加减这间屋的调整），也就是同样内容实际付的钱；另外加的项目不是套餐内容，不算进去。没有省就不显示价值
 const v=valueOf(k),save=v-(price+adj),show=v>price&&save>0;
 return {price,add:adj>0?adj:0,off,extra,total,value:show?v:0,save:show?save:0,pay:k.pays.map((p,i)=>{const amt=i===k.pays.length-1?left:Math.round(total*(Number(p.pct)||0)/100);left-=amt;return {...p,pct:Number(p.pct)||0,amt};})};
}
function problems(k){
 const red=[],yellow=[],H=HOMES[k.home],area=whole(k.area),F=figures(k);
 if(!(F.price>0))red.push('请填套餐价');
 if(!(area>0))red.push('请填这间屋约几平方尺');
 else if(area>H.area&&String(k.adjust??'').trim()==='')red.push(`${H.n}起价按约 ${num(H.area)} 平方尺算，这间屋比较大，请填要加多少；不加就填 0`);
 if(F.price>0&&!(F.total>0))red.push('减价后总价要大过 0');
 if(!k.items.length)red.push('清单里还没有项目');
 k.items.forEach((l,i)=>{if(!String(l.name||'').trim())red.push(`第 ${i+1} 项还没写名称`);else if(!(qtyOf(l)>0))red.push(`「${l.name}」的数量要大过 0`);});
 const pct=F.pay.reduce((t,p)=>t+p.pct,0);if(Math.abs(pct-100)>.001)red.push(`付款比例加起来是 ${num(pct)}%，要刚好 100%`);
 if(k.pays.some(p=>!String(p.name||'').trim()))red.push('付款计划有一期还没写名称');
 const noSize=k.items.filter(l=>l.kind==='custom'&&!/\d\s*(呎|尺|平方尺|ft)/.test(l.spec||'')).map(l=>l.name);
 if(noSize.length)yellow.push(`还没写尺寸：${noSize.join('；')}`);
 if(k.home==='terrace'&&k.pack!=='s')yellow.push('湿厨房写的是没加建时的尺寸，加建后请按量尺改');
 return {red,yellow};
}
// 报价器 → 整装订单
function snapshot(k){
 const F=figures(k),area=whole(k.area),plan=planName(k.home,k.pack);
 const lines=[...heads({home:k.home,pack:k.pack,price:F.price,area,adj:F.add,not:k.not,not_en:k.not_en}),...k.items.map((l,i)=>{const rate=Math.max(0,whole(l.rate)),x={...l,id:l.id||'X'+(i+1),qty:qtyOf(l),unit:l.unit||'项',rate,warranties:warrantiesOf(l)};delete x.worth;if(rate>0){delete x.included;if(x.free){delete x.free;x.kind='work';}}else if(!x.free)x.included=true;return x;})];
 const gross=lines.reduce((t,l)=>t+cents(l.qty*l.rate),0),p=problems(k);
 return {lines,discount:(gross-cents(F.total))/100,net:F.total,signed_on:'',source_text:'',contract_path:'',
  payments:F.pay.filter(p=>p.amt>0).map(p=>({name:`${p.name}（${p.pct}%）`,amount:p.amt,...(p.en?{en:`${p.en} (${p.pct}%)`}:{})})),
  warnings:[`由报价器的「${plan}」转入，共 ${k.items.length} 项；请核对清单、尺寸和付款计划`,...p.yellow],
  from_quote:{quoter:true,plan,plan_en:lines[0].en,at:new Date().toISOString(),package:{home:k.home,pack:k.pack,price:F.price,area,adjust:F.add-F.off}}};
}
// 给客户看的内容：只有项目、用料、尺寸、数量、总价、不含什么和付款；中英文都带，客户自己可以切换
function share(k){
 const F=figures(k),H=HOMES[k.home],P=PACKS[k.pack],area=whole(k.area);
 const it=l=>({name:l.name,en:l.en||'',spec:l.spec||'',spec_en:l.spec?l.spec_en||'':'',group:l.group||'',group_en:l.group_en||GROUP_EN[l.group]||'',qty:qtyOf(l),unit:l.unit||'项',unit_en:UNITS[l.unit]||'',...(l.free&&!lineRM(l)?{gift:true,worth:whole(l.worth)}:{})});
 return {total:F.total,...(F.off?{orig:F.total+F.off,offs:[{name:'优惠',amount:F.off}]}:{}),
  package:{name:planName(k.home,k.pack),en:`${H.en} ${P[0]} package`,home:H.n,home_en:H.en,area,base:`起价按约 ${num(H.area)} 平方尺、${H.ex}计算`,base_en:`Starting price is based on about ${num(H.area)} sq ft, ${H.exEn}`,price:F.price,add:F.add,...(F.value?{value:F.value,save:F.save}:{}),
   items:k.items.filter(l=>!lineRM(l)).map(it),extra:k.items.filter(l=>lineRM(l)).map(l=>({...it(l),price:whole(l.rate),amount:lineRM(l)})),not:k.not||'',not_en:k.not?k.not_en||'':'',cover:warrantyTable(k.items)},
  pay:F.pay.filter(p=>p.amt>0).map(p=>({name:p.name,en:p.en||'',pct:p.pct,amt:p.amt}))};
}
// ---------- 开单页上的「按套餐开单」 ----------
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const st={home:'',pack:'',rows:null,prices:null,load:null,note:'',open:true};
let ctx=null;
async function load(sb){
 const {data,error}=await sb.rpc('package_spec_list');
 if(error)st.note=/PGRST202|Could not find the function/.test((error.code||'')+error.message)?'套餐的尺寸、数量，还有 Comfort Home 和 Dream Home 的价钱还没放进数据库：清单先没有尺寸，这两个套餐的价钱要自己填。':'套餐规格暂时读不到（'+error.message+'），清单先没有尺寸。';
 else if(data?.error)st.note='你的账号读不到套餐规格，清单先没有尺寸。';
 else{st.rows=data?.rows?.length?data.rows:null;st.prices=data?.prices||null;st.note=st.rows?'':'数据库里还没有套餐规格，清单先没有尺寸。';}
}
// c：el, sb, visible, picked（已带入的套餐，没有就 null）, onPick(snapshot)
function render(c){
 ctx=c;const el=c.el;el.hidden=!c.visible;if(!c.visible)return;
 if(!st.load)st.load=load(c.sb).catch(e=>{st.note='套餐规格暂时读不到，清单先没有尺寸。';}).then(()=>{if(ctx?.visible)draw();});
 draw();
}
function preset(home,pack){if(HOMES[home])st.home=home;if(PACKS[pack])st.pack=pack;}
function clear(){st.home='';st.pack='';st.open=true;st.keep=null;}
function draw(){
 const el=ctx.el,p=ctx.picked,money=n=>Number(n).toLocaleString('en-MY',{minimumFractionDigits:2,maximumFractionDigits:2});
 if(p&&!st.open){el.querySelector('[data-body]').innerHTML=`<p><b>已带入：${esc(p.plan)}</b> · 合同价 RM ${money(ctx.net)}</p><button type="button" class="secondary" data-again>换套餐或改价钱</button>`;return;}
 const keep=st.keep||{},base=st.home&&st.pack?priceOf(st.home,st.pack,st.prices):null,H=HOMES[st.home];
 const btn=(attr,k,on,a,b)=>`<button type="button" class="secondary" data-${attr}="${k}" aria-pressed="${on}"><b>${esc(a)}</b><small>${esc(b)}</small></button>`;
 el.querySelector('[data-body]').innerHTML=`${st.note?`<p class="warning">${esc(st.note)}</p>`:''}
 <div class="pk-pick" role="group" aria-label="房型">${Object.entries(HOMES).map(([k,h])=>btn('home',k,k===st.home,h.n,`起价按约 ${num(h.area)} 平方尺算`)).join('')}</div>
 ${H?`<div class="pk-pick" role="group" aria-label="套餐">${ORDER.map(k=>{const v=priceOf(st.home,k,st.prices);return btn('pack',k,k===st.pack,`${PACKS[k][0]} ${PACKS[k][1]}`,v?`RM ${num(v)} 起`:'价钱自己填');}).join('')}</div>`:''}
 ${H&&st.pack?`<div class="grid">${base?'':`<label>套餐价 RM<input data-f="price" type="number" min="0.01" step="0.01" inputmode="decimal" value="${esc(keep.price??'')}"></label>`}
  <label>这间屋约几平方尺<input data-f="area" type="number" min="1" step="1" inputmode="numeric" value="${esc(keep.area??'')}"></label>
  <label>加价或减价 RM（减价前面写 -）<input data-f="adjust" type="number" step="0.01" value="${esc(keep.adjust??'')}"></label></div>
  <details><summary>这个套餐做什么（${items(st.home,st.pack,st.rows).length} 项）</summary><ol class="pk-list">${items(st.home,st.pack,st.rows).map(toLine).map(l=>`<li><b>${esc(l.name)}</b>${l.qty>1?` · ${esc(l.qty)} ${esc(l.unit)}`:''}${l.free?' · 赠送':''}${l.spec?`<small>${esc(l.spec)}</small>`:''}</li>`).join('')}</ol></details>
  <p data-sum class="pk-sum" aria-live="polite"></p><button type="button" data-use>带入这个套餐</button>`:''}<p data-err class="error" role="alert"></p>`;
 sum();
}
const val=k=>ctx.el.querySelector(`[data-f="${k}"]`)?.value.trim()??'';
const form=()=>({home:st.home,pack:st.pack,price:priceOf(st.home,st.pack,st.prices)||val('price'),area:val('area'),adjust:val('adjust'),rows:st.rows});
function sum(){
 const out=ctx.el.querySelector('[data-sum]');if(!out)return;const f=form(),H=HOMES[st.home],t=Number(f.price)+Number(f.adjust||0);
 out.innerHTML=(Number(f.price)>0&&Number.isFinite(t)?`合同价 <b>RM ${t.toLocaleString('en-MY',{minimumFractionDigits:2,maximumFractionDigits:2})}</b>`:'')+(Number(f.area)>H.area&&!f.adjust?`<br>这间屋大过 ${num(H.area)} 平方尺，请填要加多少；不加就填 0。`:'');
}
function bind(el){
 el.addEventListener('input',e=>{if(!e.target.dataset.f)return;st.keep={price:val('price'),area:val('area'),adjust:val('adjust')};el.querySelector('[data-err]').textContent='';sum();});
 el.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;const d=b.dataset;
  if(d.home){st.home=d.home;st.keep={};draw();el.querySelector(`[data-home="${d.home}"]`).focus();}
  else if(d.pack){st.pack=d.pack;st.keep={...st.keep,price:''};draw();el.querySelector(`[data-pack="${d.pack}"]`).focus();}
  else if('again' in d){const k=ctx.picked?.package;if(k){st.home=k.home;st.pack=k.pack;st.keep={price:k.price,area:k.area,adjust:String(k.adjust)};}st.open=true;draw();}
  else if('use' in d){let s;try{s=build(form());}catch(x){el.querySelector('[data-err]').textContent=x.message;return;}st.open=false;if(ctx.onPick(s)===false)st.open=true;} // 先收起再带入，页面才会停在客户资料
 });
}
// 赠送项目给客户看的写法
const giftText=(worth,en)=>(en?'Free':'赠送')+(worth>0?en?` (worth RM ${num(worth)})`:`（价值 RM ${num(worth)}）`:'');
return {HOMES,PACKS,ORDER,ROWS,REPEAT,UPGRADE,giftText,warrantyTable,noWarranty,pick,figures,problems,snapshot,share,lineRM,whole,valueOf,refresh,items,toLine,priceOf,payments,build,sizeEn,specEn,render,bind,preset,clear};
});

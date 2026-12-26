/* 首页「整装套餐」：选房型、选套餐，新做的东西一件件掉进房子，最后价钱砸下来，再去 WhatsApp。
 * 只有 Ready Home 写起价。另外两个套餐的价钱不要写进这个文件：这个仓库是公开的。
 * 五种语言：中文和英文写在内容里，繁体在 TW，马来文和泰文在 TR（用英文原句当钥匙）。跟着 <html lang> 走。
 * WhatsApp 按钮是普通的 wa.me 链接，首页的 Google 转化统计和 ad-ref.js 照旧生效。 */
(function () {
'use strict';
const root = document.getElementById('hp'); if (!root) return;
const $ = i => document.getElementById('hp-' + i), WA = '60105898786', IMG = '/images/packages/';
const PRICE = { condo: 29999, terrace: 53800, villa: 72800 }; // Ready Home 起价，RM
const HOMES=[
{id:'condo',n:['公寓','Condo'],full:['公寓','Condo or apartment'],ex:['3 房 2 卫','3 bed 2 bath'],area:1000,know:['公寓交屋时多半已有橱柜和瓷砖，前两个套餐都保留。动工前要管理处书面批准，通常还要押金。','Condos usually come with kitchen cabinets and tiles, and the first two packages keep them. Works need written approval from management, usually with a deposit.']},
{id:'terrace',n:['排屋','Terrace'],full:['排屋','Terrace house'],ex:['双层 4 房 3 卫','2-storey, 4 bed 3 bath'],area:2000,ext:90,aw:320,know:['如需加建，请咨询我们。旧屋翻新量过再报价。','Planning an extension? Please ask us. Old houses are quoted after a site visit.']},
{id:'villa',n:['半独立 / 洋房','Semi-D / Bungalow'],full:['半独立或独立洋房','Semi-D or bungalow'],ex:['双层 5 房 4 卫','2-storey, 5 bed 4 bath'],area:3000,ext:110,aw:400,know:['如需加建，请咨询我们。外墙和庭院每间差别很大，量过才报价。','Planning an extension? Please ask us. Exterior and garden works vary a lot, so we measure before quoting.']}
];
// inc 包含：一组一组 [组名, 品牌标志, [[名称, 用料, 尺寸, 尺寸二]]]；no 不包含。c = 公寓（原有橱柜保留），t = 排屋，l = 有地房子。{e} 加建平方尺，{w} 雨棚平方尺
const PACKS=[
{id:'s',lv:1,k:['简装','Light'],n:['Ready Home','Ready Home'],s:{c:['衣橱、电视背景墙和油漆，原有橱柜保留','Wardrobes, TV feature wall and paint, existing kitchen kept'],l:['干湿厨房、衣橱、灯和油漆，装好就能住','Dry and wet kitchens, wardrobes, lights and paint']},
 inc:{c:[[['衣橱','Wardrobes'],'enf hz',[[['主人房到顶衣橱','Full-height master wardrobe'],['ENF 级多层板','ENF-grade plywood'],['6 × 9 呎','6 × 9 ft']],[['两间客房到顶衣橱','Full-height wardrobes in both guest rooms'],['ENF 级多层板','ENF-grade plywood'],['各 4 × 9 呎','4 × 9 ft each']]]],
   [['五金','Hardware'],'hg',[[['柜子五金','Cabinet hardware'],['悍高','HIGOLD']]]],
   [['客厅','Living room'],'hz',[[['电视背景墙','TV feature wall'],0,['6 × 6 呎','6 × 6 ft']]]],
   [['油漆','Paint'],'paint',[[['全屋室内油漆','Interior paint throughout'],['立邦和 Jotun','Nippon Paint and Jotun']]]],
   [['保护和清运','Protection and clean-up'],'',[[['房屋保护','House protection during works']],[['垃圾清运','Debris removal']]]]],
  t:[[['厨房','Kitchen'],'hz',[[['干厨房上柜','Dry kitchen wall cabinets'],['全铝合金','All aluminium'],['7 呎','7 ft']],[['干厨房下柜','Dry kitchen base cabinets'],['全铝合金','All aluminium'],['7 呎 × 600mm','7 ft × 600mm']],[['干厨房台面','Dry kitchen countertop'],['15mm 石英石','15mm quartz'],['7 呎 × 600mm','7 ft × 600mm']],[['湿厨房下柜','Wet kitchen base cabinets'],['全铝合金','All aluminium'],['10 呎 × 600mm','10 ft × 600mm']],[['湿厨房台面','Wet kitchen countertop'],['15mm 石英石','15mm quartz'],['10 呎 × 600mm','10 ft × 600mm']]]],
   [['衣橱','Wardrobes'],'enf hz',[[['主人房到顶衣橱','Full-height master wardrobe'],['ENF 级多层板','ENF-grade plywood'],['10 × 9 呎','10 × 9 ft'],['深 550mm','550mm deep']],[['另外三间睡房到顶衣橱','Full-height wardrobes in the other three bedrooms'],['ENF 级多层板','ENF-grade plywood'],['各 5 × 9 呎','5 × 9 ft each'],['深 550mm','550mm deep']]]],
   [['五金','Hardware'],'hg',[[['柜子五金','Cabinet hardware'],['悍高','HIGOLD']]]],
   [['灯具','Lights'],'nvc',[[['雷士筒灯','NVC downlights'],['含灯位布线','Wiring included'],['共 20 个','20 in total']]]],
   [['油漆','Paint'],'paint',[[['全屋室内油漆','Interior paint throughout'],['立邦和 Jotun','Nippon Paint and Jotun']]]]],
  l:[[['厨房','Kitchen'],'hz',[[['干厨房橱柜','Dry kitchen cabinets'],['全铝合金，一字型，地柜加吊柜','All aluminium, straight run, base and wall cabinets']],[['湿厨房橱柜','Wet kitchen cabinets'],['全铝合金，L 型','All aluminium, L-shaped']],[['台面','Countertops'],['15mm 石英石','15mm quartz']]]],
   [['衣橱','Wardrobes'],'enf hz',[[['每间睡房的到顶衣橱','Full-height wardrobes in every bedroom'],['ENF 级多层板','ENF-grade plywood']]]],
   [['五金','Hardware'],'hg',[[['柜子五金','Cabinet hardware'],['悍高','HIGOLD']]]],
   [['灯具','Lights'],'nvc',[[['全屋灯具和安装','Lights supplied and installed'],['雷士','NVC']]]],
   [['油漆','Paint'],'paint',[[['全屋室内油漆','Interior paint throughout'],['立邦和 Jotun','Nippon Paint and Jotun']]]]]},
 no:{c:[['灯具和安装','Lights and installation'],['管理处申请和电梯保护','Management application and lift protection'],['玄关柜和梳妆台','Foyer cabinet and vanities']],l:[['水槽和龙头','Sinks and taps'],['加建、车棚、背景墙和玄关','Extension, car porch awning, feature wall and foyer']]}},
{id:'h',lv:2,k:['半装','Half'],n:['Comfort Home','Comfort Home'],s:{c:['再加背景墙、玄关、浴室梳妆台和更多订制柜','Adds feature wall, foyer, bathroom vanities and more custom cabinets'],l:['再加建、搭车棚，做背景墙、玄关和更多订制柜','Adds extension, car porch awning, feature wall, foyer and more cabinets']},
 inc:{c:[[['基础','Base package'],'',[[['Ready Home 全部项目','Everything in Ready Home']]]],
   [['背景墙和订制柜','Feature wall and cabinets'],'',[[['客厅电视背景墙和电视柜','Living room TV feature wall and console']],[['玄关柜和全身镜','Foyer cabinet and full-length mirror']],[['更多订制柜：餐边柜、书桌柜、房间梳妆台','More custom cabinets: sideboard, study and bedroom dresser']]]],
   [['浴室','Bathroom'],'',[[['每间浴室换梳妆台、灯镜和淋浴玻璃','New vanity, lit mirror and shower screen in every bathroom']]]],
   [['衣橱','Wardrobes'],'enf hz',[[['衣橱','Wardrobes'],['ENF 级多层板','ENF-grade plywood']]]],
   [['五金','Hardware'],'hg',[[['柜子五金','Cabinet hardware'],['悍高','HIGOLD']]]],
   [['灯具','Lights'],'nvc',[[['全屋灯具和安装','Lights supplied and installed'],['雷士','NVC']]]],
   [['油漆','Paint'],'paint',[[['油漆','Paint'],['立邦和 Jotun','Nippon Paint and Jotun']]]],
   [['申请和保护','Approval and protection'],'',[[['管理处申请和电梯保护','Management application and lift protection']]]]],
  l:[[['基础','Base package'],'',[[['Ready Home 全部项目','Everything in Ready Home']]]],
   [['加建和改动','Extension and changes'],'',[[['后面加一道墙加建，湿厨房变大','Rear extension for a bigger wet kitchen'],0,['按约 {e} 平方尺算','Based on about {e} sq ft']],[['加建的图则和申请','Extension plans and application']],[['小改动：打通一面墙，加一面隔墙','Small changes: open one wall, add one partition']],[['车棚','Car porch awning'],0,['按约 {w} 平方尺算','Based on about {w} sq ft']]]],
   [['厨房','Kitchen'],'hz',[[['橱柜','Cabinets'],['全铝合金','All aluminium']],[['台面','Countertops'],['15mm 石英石','15mm quartz']]]],
   [['衣橱','Wardrobes'],'enf hz',[[['衣橱','Wardrobes'],['ENF 级多层板','ENF-grade plywood']]]],
   [['背景墙和订制柜','Feature wall and cabinets'],'',[[['客厅电视背景墙和电视柜','Living room TV feature wall and console']],[['玄关柜和全身镜','Foyer cabinet and full-length mirror']],[['更多订制柜：餐边柜、书桌柜、房间梳妆台、厨房高柜','More custom cabinets: sideboard, study, bedroom dresser, kitchen tall units']]]],
   [['浴室','Bathroom'],'',[[['每间浴室换梳妆台、灯镜、淋浴玻璃和热水器','New vanity, lit mirror, shower screen and heater in every bathroom']]]],
   [['五金','Hardware'],'hg',[[['柜子五金','Cabinet hardware'],['悍高','HIGOLD']]]],
   [['灯具','Lights'],'nvc',[[['灯具','Lights'],['雷士','NVC']]]],
   [['油漆','Paint'],'paint',[[['油漆','Paint'],['立邦和 Jotun','Nippon Paint and Jotun']]]]]},
 no:{c:[['换地砖、重做厨房和浴室、天花、酒柜','New floor tiles, kitchen and bathroom redo, ceiling, wine cabinet']],l:[['换地砖、重做楼梯和浴室、天花、酒柜','New floor tiles, staircase and bathroom redo, ceiling, wine cabinet']]}},
{id:'f',lv:3,k:['全装','Full'],n:['Dream Home','Dream Home'],s:{c:['推倒重做：地砖、厨房、浴室，全屋订制加酒柜','Full redo: tiles, kitchen, bathrooms, full custom cabinets, wine cabinet'],l:['推倒重做：地砖、楼梯、浴室，全屋订制加酒柜','Full redo: tiles, staircase, bathrooms, full custom cabinets, wine cabinet']},
 inc:{c:[[['基础','Base package'],'',[[['Comfort Home 全部项目','Everything in Comfort Home']]]],
   [['翻新工程','Renovation works'],'',[[['全屋拆旧砖，重铺地砖','Old tiles hacked, new floor tiles throughout']],[['客餐厅天花和灯槽','Plaster ceiling with cove lighting']],[['新房门、加插座、冷气管线','New doors, extra power points, air-con piping']]]],
   [['厨房','Kitchen'],'hz',[[['厨房拆掉重做','Kitchen redone from scratch'],['全铝合金橱柜，15mm 石英石台面','All-aluminium cabinets, 15mm quartz tops']]]],
   [['衣橱','Wardrobes'],'enf hz',[[['衣橱','Wardrobes'],['ENF 级多层板','ENF-grade plywood']]]],
   [['订制柜','Custom cabinets'],'',[[['全屋订制柜','Custom cabinets throughout']],[['发光酒柜','Lit wine cabinet']]]],
   [['浴室','Bathroom'],'',[[['每间浴室整间重做','Every bathroom fully redone']]]],
   [['五金','Hardware'],'hg',[[['柜子五金','Cabinet hardware'],['悍高','HIGOLD']]]],
   [['灯具','Lights'],'nvc',[[['全屋灯具和安装','Lights supplied and installed'],['雷士','NVC']]]],
   [['油漆','Paint'],'paint',[[['油漆','Paint'],['立邦和 Jotun','Nippon Paint and Jotun']]]]],
  l:[[['基础','Base package'],'',[[['Comfort Home 全部项目，包括加建和车棚','Everything in Comfort Home, extension and awning included']]]],
   [['翻新工程','Renovation works'],'',[[['全屋拆旧砖，重铺地砖','Old tiles hacked, new floor tiles throughout']],[['悬浮楼梯，玻璃扶手加灯带','Floating staircase with glass railing and lights']],[['客餐厅天花和灯槽','Plaster ceiling with cove lighting']],[['新房门、加插座、冷气管线','New doors, extra power points, air-con piping']]]],
   [['厨房','Kitchen'],'hz',[[['橱柜','Cabinets'],['全铝合金','All aluminium']],[['台面','Countertops'],['15mm 石英石','15mm quartz']]]],
   [['衣橱','Wardrobes'],'enf hz',[[['衣橱','Wardrobes'],['ENF 级多层板','ENF-grade plywood']]]],
   [['订制柜','Custom cabinets'],'',[[['全屋订制柜','Custom cabinets throughout']],[['发光酒柜','Lit wine cabinet']]]],
   [['浴室','Bathroom'],'',[[['每间浴室整间重做','Every bathroom fully redone']]]],
   [['五金','Hardware'],'hg',[[['柜子五金','Cabinet hardware'],['悍高','HIGOLD']]]],
   [['灯具','Lights'],'nvc',[[['灯具','Lights'],['雷士','NVC']]]],
   [['油漆','Paint'],'paint',[[['油漆','Paint'],['立邦和 Jotun','Nippon Paint and Jotun']]]]]},
 no:{c:[],l:[]}}
];
const NOT=[['家具、电器、冷气机和窗帘','Furniture, appliances, air-con units and curtains'],['防盗铁花、自动大门、换窗和外墙','Security grilles, autogate, windows and exterior'],['全屋重拉电线','Full rewiring'],['管理处押金和政府收费','Condo deposits and government fees']];
const T3=(a,b,c)=>[a,b,c];
const ROOMS=[
{id:'living',h:'v',n:['客厅','Living room'],b:'living0',a:['living1','living2','living3'],t:T3(['新灯、油漆','New lights and paint'],['再加电视背景墙、餐边柜','Plus TV feature wall and sideboard'],['新地砖、天花灯槽、酒柜','New tiles, cove ceiling, wine cabinet'])},
{id:'living',h:'t',n:['客厅','Living room'],b:'living0',a:['livingt','living2','living3'],t:T3(['雷士筒灯，新油漆','NVC downlights, new paint'],['再加电视背景墙、餐边柜','Plus TV feature wall and sideboard'],['新地砖、天花灯槽、酒柜','New tiles, cove ceiling, wine cabinet'])},
{id:'living',h:'c',n:['客厅','Living room'],b:'living0',a:['livingc','living2','living3'],t:T3(['电视背景墙 6 × 6 呎，新油漆','6 × 6 ft TV feature wall, new paint'],['再加电视背景墙、餐边柜','Plus TV feature wall and sideboard'],['新地砖、天花灯槽、酒柜','New tiles, cove ceiling, wine cabinet'])},
{id:'stair',h:'l',o:1,n:['楼梯和酒柜','Staircase and wine cabinet'],b:'stair0',a:[null,null,'stair3'],t:T3(0,0,['悬浮楼梯，发光酒柜','Floating stairs, lit wine cabinet'])},
{id:'foyer',o:1,n:['玄关','Foyer'],b:'foyr0',a:[null,'foyr1','foyr1'],t:T3(0,['到顶玄关柜，鞋子和包都放得下','Full-height cabinet for shoes and bags'],['到顶玄关柜，鞋子和包都放得下','Full-height cabinet for shoes and bags'])},
{id:'porch',h:'l',o:1,n:['车棚','Car porch'],b:'porch0',a:[null,'porch1','porch1'],t:T3(0,['搭雨棚，加灯','Awning and lights'],['搭雨棚，加灯','Awning and lights'])},
{id:'ext',h:'l',o:1,n:['后面加建','Rear extension'],b:'ext0',a:[null,'ext1','ext3'],t:T3(0,['后院加建成大湿厨房','Back yard becomes a bigger wet kitchen'],['后院加建成大湿厨房','Back yard becomes a bigger wet kitchen'])},
{id:'dryk',h:'l',n:['干厨房','Dry kitchen'],b:'dryk0',a:['dryk1','dryk1','dryk3'],t:Array(3).fill(['全铝合金，一字型，地柜加吊柜','All aluminium, straight run, base and wall cabinets'])},
{id:'wetk',h:'v',o:1,n:['湿厨房','Wet kitchen'],b:'kitchen0',a:['kitchen1',null,null],t:T3(['全铝合金，L 型','All aluminium, L-shaped'],0,0)},
{id:'wetk',h:'t',o:1,n:['湿厨房','Wet kitchen'],b:'kitchen0',a:['kitchent',null,null],t:T3(['全铝合金下柜，15mm 石英石台面','All-aluminium base cabinets, 15mm quartz top'],0,0)},
{id:'kit',h:'c',n:['厨房','Kitchen'],b:'kitchen2',a:[null,null,'kitchen3'],t:T3(['原有橱柜保留','Existing cabinets stay'],['原有橱柜保留','Existing cabinets stay'],['拆掉重做','Redone from scratch'])},
{id:'bedroom',h:'v',n:['睡房','Bedroom'],b:'bedroom0',a:['bedroom1','bedroom2','bedroom3'],t:T3(['到顶衣橱，ENF 级多层板','Full-height wardrobe, ENF-grade plywood'],['再加梳妆台','Plus dresser'],['木纹地板，床头墙板','Wood-look floor, panelled wall'])},
{id:'bedroom',h:'t',n:['睡房','Bedroom'],b:'bedroom0',a:['bedroomt','bedroom2','bedroom3'],t:T3(['到顶衣橱，主人房 10 × 9 呎，其他睡房各 5 × 9 呎','Full-height wardrobes, 10 × 9 ft master, 5 × 9 ft other bedrooms'],['再加梳妆台','Plus dresser'],['木纹地板，床头墙板','Wood-look floor, panelled wall'])},
{id:'bedroom',h:'c',n:['睡房','Bedroom'],b:'bedroom0',a:['bedroomc','bedroom2','bedroom3'],t:T3(['到顶衣橱，主人房 6 × 9 呎，客房各 4 × 9 呎','Full-height wardrobes, 6 × 9 ft master, 4 × 9 ft guest rooms'],['再加梳妆台','Plus dresser'],['木纹地板，床头墙板','Wood-look floor, panelled wall'])},
{id:'bath',n:['浴室','Bathroom'],b:'bath0',a:[null,'bath1','bath3'],t:T3(['交屋时已做好，保留','Kept as handed over'],['换梳妆台、灯镜、淋浴玻璃','New vanity, lit mirror, shower screen'],['整间重做','Fully redone'])}];
// 油漆品牌：图来自两家的官网，颜色和比例不要改，白底是为了晚上的深色也看得清楚
const LG = (f, a, w, h) => `<img src="${IMG}${f}.webp" alt="${a}" width="${w}" height="${h}">`;
// 每一组标题旁的品牌标志，一组只放一次。ENF 是国标 GB/T 39600 的等级，没有官方标志，所以用文字小标
const LOGO = { paint: () => LG('nippon-paint', 'Nippon Paint', 555, 160) + LG('jotun', 'Jotun', 550, 160), hz: () => '<span class="lockup" role="img" aria-label="HOUZY HOME"></span>', hg: () => LG('higold', '悍高 HIGOLD', 387, 96).replace('<img', '<img class="own"'), nvc: () => LG('nvc', 'NVC Lighting', 196, 101), enf: () => `<span class="enf">${T(['ENF 级', 'ENF grade'])}</span>` };
const NB = t => t.replace(/ × /g, '\u00a0×\u00a0').replace(/(\d) (?=呎|ft|kaki|ฟุต|มม)/g, '$1\u00a0'); // 尺寸不要断成两行
const HOOK = ['领取你的专属报价', 'Get your own quote'];
const ASK = {
 h: { l: ['想加建多大、柜子怎么做，发来平面图，我们按你家来算。', 'How big an extension, which cabinets? Send your floor plan and we price it for your home.'], c: ['背景墙和柜子怎么做，发来平面图，我们按你家来算。', 'Which feature wall and cabinets? Send your floor plan and we price it for your home.'] },
 f: { l: ['地砖、楼梯、浴室想怎么改，发来平面图，我们按你家来算。', 'How would you redo the tiles, stairs and bathrooms? Send your floor plan and we price it for your home.'], c: ['地砖、厨房、浴室想怎么改，发来平面图，我们按你家来算。', 'How would you redo the tiles, kitchen and bathrooms? Send your floor plan and we price it for your home.'] } };
const TX = {
 h: ['测测我的装修报价', 'See what your reno costs'], sub: ['选房子，再选套餐，看看大概多少。', 'Pick your home, then a package, for a rough price.'], pk: ['选一个套餐', 'Pick a package'],
 tip: ['房型和套餐已经帮你写好，打开后按发送就行。', 'Your home and package are already written in. Just press send.'], rs: ['拉动白线，对比交屋时和装好后。', 'Drag the white line to compare handover and finished.'],
 inc: ['包含', 'Included'], exc: ['不包含', 'Not included'], hook: ['想知道你家的准确报价？', 'Want the exact price for your home?'],
 hookp: ['到 WhatsApp 说一下你家的情况，每一项都写清楚给你。防盗铁花、自动大门或旧屋翻新，也可以一起问。', 'Tell us about your home on WhatsApp. Grilles, an autogate or an old-house redo can be quoted at the same time.'],
 ill: ['图片是电脑效果图，方便你想象，不是完工照片。图里的家具、水槽、龙头、窗帘、窗框和电器只是示意，不在套餐内。户型是常见格局的示意。', 'Images are computer renderings, not photos of finished projects. Furniture, sinks, taps, curtains, window frames and appliances are for illustration and not included. Layouts show a typical home.'],
 btn: ['WhatsApp 领取报价', 'Get my quote on WhatsApp'], plan: ['上传平面图', 'Upload floor plan'], close: ['关闭', 'Close'], less: ['收起', 'Close'],
 fin: ['看装好后', 'Show finished'], bef: ['看交屋时', 'Show at handover'], th: ['交屋时', 'Handover'], tf: ['装好后', 'Finished'], tu: ['保留原样', 'Unchanged'], f0: ['楼下', 'Ground floor'], f1: ['楼上', 'Upper floor'], ill1: ['效果图', 'Illustration'],
 from: ['{p}<i> 起</i>', 'from {p}'], base: ['按约 {a} 平方尺的{h}算，{x}。', 'Starting price for a {h} of about {a} sq ft, {x}.'], rh: ['{n} 每个地方做成怎样', 'Rooms in {n}'], rl: ['点开看前后对比：', 'Tap to compare before and after: '], ih: ['{n} 做什么', 'What {n} covers'], big: ['放大看：', 'Enlarge: '],
 m1: ['你好 HOUZY，我想领取{h} {n} 的专属报价。', "Hi HOUZY, I'd like my own quote for {n}.\nHome: {h}"], m2: ['\n网页显示：{p} 起', '\nWebsite price: from {p}'], m3: ['\n我接着发平面图给你。', "\nI'm sending my floor plan next."], m4: ['\n我可以发平面图。', '\nI can send my floor plan.'] };
const TW={
"干厨房上柜":"乾廚房上櫃",
"干厨房下柜":"乾廚房下櫃",
"干厨房台面":"乾廚房檯面",
"湿厨房下柜":"濕廚房下櫃",
"湿厨房台面":"濕廚房檯面",
"干厨房橱柜":"乾廚房櫥櫃",
"湿厨房橱柜":"濕廚房櫥櫃",
"台面":"檯面",
"橱柜":"櫥櫃",
"全铝合金":"全鋁合金",
"ENF 级多层板":"ENF 級多層板",
"全铝合金橱柜，15mm 石英石台面":"全鋁合金櫥櫃，15mm 石英石檯面",
"主人房到顶衣橱":"主人房到頂衣櫥",
"两间客房到顶衣橱":"兩間客房到頂衣櫥",
"另外三间睡房到顶衣橱":"另外三間睡房到頂衣櫥",
"柜子五金":"櫃子五金",
"灯具":"燈具",
"雷士筒灯":"雷士筒燈",
"含灯位布线":"含燈位佈線",
"共 20 个":"共 20 個",
"保护和清运":"保護和清運",
"基础":"基礎",
"背景墙和订制柜":"背景牆和訂製櫃",
"订制柜":"訂製櫃",
"加建和改动":"加建和改動",
"申请和保护":"申請和保護",
"后面加一道墙加建，湿厨房变大":"後面加一道牆加建，濕廚房變大",
"按约 {e} 平方尺算":"按約 {e} 平方尺算",
"按约 {w} 平方尺算":"按約 {w} 平方尺算",
"水槽和龙头":"水槽和龍頭",
"ENF 级":"ENF 級",
"全铝合金，一字型，地柜加吊柜":"全鋁合金，一字型，地櫃加吊櫃",
"全铝合金，L 型":"全鋁合金，L 型",
"全铝合金下柜，15mm 石英石台面":"全鋁合金下櫃，15mm 石英石檯面",
"雷士筒灯，新油漆":"雷士筒燈，新油漆",
"到顶衣橱，ENF 级多层板":"到頂衣櫥，ENF 級多層板",
"到顶衣橱，主人房 10 × 9 呎，其他睡房各 5 × 9 呎":"到頂衣櫥，主人房 10 × 9 呎，其他睡房各 5 × 9 呎",
"衣橱、电视背景墙和油漆，原有橱柜保留":"衣櫥、電視背景牆和油漆，原有櫥櫃保留",
"主人房到顶衣橱，6 × 9 呎":"主人房到頂衣櫥，6 × 9 呎",
"两间客房到顶衣橱，各 4 × 9 呎":"兩間客房到頂衣櫥，各 4 × 9 呎",
"房屋保护":"房屋保護",
"垃圾清运":"垃圾清運",
"灯具和安装":"燈具和安裝",
"玄关柜和梳妆台":"玄關櫃和梳妝台",
"电视背景墙 6 × 6 呎，新油漆":"電視背景牆 6 × 6 呎，新油漆",
"到顶衣橱，主人房 6 × 9 呎，客房各 4 × 9 呎":"到頂衣櫥，主人房 6 × 9 呎，客房各 4 × 9 呎",
"全屋油漆":"全屋油漆",
"简装":"簡裝",
"半装":"半裝",
"酒柜":"酒櫃",
"客厅":"客廳",
"关闭":"關閉",
"玄关":"玄關",
"车棚":"車棚",
"衣橱":"衣櫥",
"厨房":"廚房",
"全装":"全裝",
"楼上":"樓上",
"楼下":"樓下",
"新橱柜":"新櫥櫃",
"新地砖":"新地磚",
"餐边柜":"餐邊櫃",
"干厨房":"乾廚房",
"书桌柜":"書桌櫃",
"效果图":"效果圖",
"玄关柜":"玄關櫃",
"交屋时":"交屋時",
"装好后":"裝好後",
"湿厨房":"濕廚房",
"天花和灯":"天花和燈",
"悬浮楼梯":"懸浮樓梯",
"保留原样":"保留原樣",
"整间重做":"整間重做",
"到顶衣橱":"到頂衣櫥",
"后面加建":"後面加建",
"发光酒柜":"發光酒櫃",
"看交屋时":"看交屋時",
"看装好后":"看裝好後",
"浴室梳妆台":"浴室梳妝台",
"楼梯和酒柜":"樓梯和酒櫃",
"选一个套餐":"選一個套餐",
"上传平面图":"上傳平面圖",
"电视背景墙":"電視背景牆",
"再加梳妆台":"再加梳妝台",
"房间梳妆台":"房間梳妝台",
"全屋订制柜":"全屋訂製櫃",
"新灯、油漆":"新燈、油漆",
"全屋室内油漆":"全屋室內油漆",
"全屋重拉电线":"全屋重拉電線",
"搭雨棚，加灯":"搭雨棚，加燈",
"厨房拆掉重做":"廚房拆掉重做",
"全屋灯和油漆":"全屋燈和油漆",
"原有橱柜保留":"原有櫥櫃保留",
"3 房 2 卫":"3 房 2 衛",
"全屋灯具和安装":"全屋燈具和安裝",
"{n} 做什么":"{n} 做什麼",
"玄关柜和全身镜":"玄關櫃和全身鏡",
"加建的图则和申请":"加建的圖則和申請",
"每间浴室整间重做":"每間浴室整間重做",
"点开看前后对比：":"點開看前後對比：",
"客餐厅天花和灯槽":"客餐廳天花和燈槽",
"半独立或独立洋房":"半獨立或獨立洋房",
"测测我的装修报价":"測測我的裝修報價",
"领取你的专属报价":"領取你的專屬報價",
"半独立 / 洋房":"半獨立 / 洋房",
"悬浮楼梯，发光酒柜":"懸浮樓梯，發光酒櫃",
"后院加建成大湿厨房":"後院加建成大濕廚房",
"木纹地板，床头墙板":"木紋地板，床頭牆板",
"L 型，水槽对着窗":"L 型，水槽對著窗",
"每间睡房的到顶衣橱":"每間睡房的到頂衣櫥",
"交屋时已做好，保留":"交屋時已做好，保留",
"一字型，地柜加吊柜":"一字型，地櫃加吊櫃",
"双层 4 房 3 卫":"雙層 4 房 3 衛",
"\n我可以发平面图。":"\n我可以發平面圖。",
"双层 5 房 4 卫":"雙層 5 房 4 衛",
"管理处押金和政府收费":"管理處押金和政府收費",
"全屋拆旧砖，重铺地砖":"全屋拆舊磚，重鋪地磚",
"管理处申请和电梯保护":"管理處申請和電梯保護",
"新地砖、天花灯槽、酒柜":"新地磚、天花燈槽、酒櫃",
"想知道你家的准确报价？":"想知道你家的準確報價？",
"客厅电视背景墙和电视柜":"客廳電視背景牆和電視櫃",
"背景墙、玄关柜和梳妆台":"背景牆、玄關櫃和梳妝台",
"石英石台面、水槽和龙头":"石英石台面、水槽和龍頭",
"再加电视背景墙、餐边柜":"再加電視背景牆、餐邊櫃",
"悬浮楼梯，玻璃扶手加灯带":"懸浮樓梯，玻璃扶手加燈帶",
"家具、电器、冷气机和窗帘":"家具、電器、冷氣機和窗簾",
"新房门、加插座、冷气管线":"新房門、加插座、冷氣管線",
"\n网页显示：{p} 起":"\n網頁顯示：{p} 起",
"加建、车棚、背景墙和玄关":"加建、車棚、背景牆和玄關",
"换梳妆台、灯镜、淋浴玻璃":"換梳妝台、燈鏡、淋浴玻璃",
"{n} 每个地方做成怎样":"{n} 每個地方做成怎樣",
"\n我接着发平面图给你。":"\n我接著發平面圖給你。",
"WhatsApp 领取报价":"WhatsApp 領取報價",
"到顶玄关柜，鞋子和包都放得下":"到頂玄關櫃，鞋子和包都放得下",
"干厨房橱柜：一字型地柜加吊柜":"乾廚房櫥櫃：一字型地櫃加吊櫃",
"衣橱、灯和油漆，原有橱柜保留":"衣櫥、燈和油漆，原有櫥櫃保留",
"湿厨房橱柜：L 型，水槽对着窗":"濕廚房櫥櫃：L 型，水槽對著窗",
"Ready Home 全部项目":"Ready Home 全部項目",
"防盗铁花、自动大门、换窗和外墙":"防盜鐵花、自動大門、換窗和外牆",
"小改动：打通一面墙，加一面隔墙":"小改動：打通一面牆，加一面隔牆",
"拉动白线，对比交屋时和装好后。":"拉動白線，對比交屋時和裝好後。",
"每间浴室换梳妆台、灯镜和淋浴玻璃":"每間浴室換梳妝台、燈鏡和淋浴玻璃",
"选房子，再选套餐，看看大概多少。":"選房子，再選套餐，看看大概多少。",
"换地砖、重做楼梯和浴室、天花、酒柜":"換地磚、重做樓梯和浴室、天花、酒櫃",
"换地砖、重做厨房和浴室、天花、酒柜":"換地磚、重做廚房和浴室、天花、酒櫃",
"Comfort Home 全部项目":"Comfort Home 全部項目",
"干湿厨房、衣橱、灯和油漆，装好就能住":"乾濕廚房、衣櫥、燈和油漆，裝好就能住",
"更多订制柜：餐边柜、书桌柜、房间梳妆台":"更多訂製櫃：餐邊櫃、書桌櫃、房間梳妝台",
"再加背景墙、玄关、浴室梳妆台和更多订制柜":"再加背景牆、玄關、浴室梳妝台和更多訂製櫃",
"按约 {a} 平方尺的{h}算，{x}。":"按約 {a} 平方尺的{h}算，{x}。",
"每间浴室换梳妆台、灯镜、淋浴玻璃和热水器":"每間浴室換梳妝台、燈鏡、淋浴玻璃和熱水器",
"房型和套餐已经帮你写好，打开后按发送就行。":"房型和套餐已經幫你寫好，打開後按發送就行。",
"再加建、搭车棚，做背景墙、玄关和更多订制柜":"再加建、搭車棚，做背景牆、玄關和更多訂製櫃",
"推倒重做：地砖、厨房、浴室，全屋订制加酒柜":"推倒重做：地磚、廚房、浴室，全屋訂製加酒櫃",
"推倒重做：地砖、楼梯、浴室，全屋订制加酒柜":"推倒重做：地磚、樓梯、浴室，全屋訂製加酒櫃",
"背景墙和柜子怎么做，发来平面图，我们按你家来算。":"背景牆和櫃子怎麼做，發來平面圖，我們按你家來算。",
"更多订制柜：餐边柜、书桌柜、房间梳妆台、厨房高柜":"更多訂製櫃：餐邊櫃、書桌櫃、房間梳妝台、廚房高櫃",
"Comfort Home 全部项目，包括加建和车棚":"Comfort Home 全部項目，包括加建和車棚",
"想加建多大、柜子怎么做，发来平面图，我们按你家来算。":"想加建多大、櫃子怎麼做，發來平面圖，我們按你家來算。",
"你好 HOUZY，我想领取{h} {n} 的专属报价。":"你好 HOUZY，我想領取{h} {n} 的專屬報價。",
"地砖、厨房、浴室想怎么改，发来平面图，我们按你家来算。":"地磚、廚房、浴室想怎麼改，發來平面圖，我們按你家來算。",
"地砖、楼梯、浴室想怎么改，发来平面图，我们按你家来算。":"地磚、樓梯、浴室想怎麼改，發來平面圖，我們按你家來算。",
"如需加建，请咨询我们。旧屋翻新量过再报价。":"如需加建，請諮詢我們。舊屋翻新量過再報價。",
"如需加建，请咨询我们。外墙和庭院每间差别很大，量过才报价。":"如需加建，請諮詢我們。外牆和庭院每間差別很大，量過才報價。",
"公寓交屋时多半已有橱柜和瓷砖，前两个套餐都保留。动工前要管理处书面批准，通常还要押金。":"公寓交屋時多半已有櫥櫃和瓷磚，前兩個套餐都保留。動工前要管理處書面批准，通常還要押金。",
"到 WhatsApp 说一下你家的情况，每一项都写清楚给你。防盗铁花、自动大门或旧屋翻新，也可以一起问。":"到 WhatsApp 說一下你家的情況，每一項都寫清楚給你。防盜鐵花、自動大門或舊屋翻新，也可以一起問。",
"图片是电脑效果图，方便你想象，不是完工照片。图里的家具、水槽、龙头、窗帘、窗框和电器只是示意，不在套餐内。户型是常见格局的示意。":"圖片是電腦效果圖，方便你想像，不是完工照片。圖裡的家具、水槽、龍頭、窗簾、窗框和電器只是示意，不在套餐內。戶型是常見格局的示意。"};
const TR={"Dry kitchen wall cabinets":["Kabinet atas dapur kering","ตู้แขวนครัวแห้ง"],
"Dry kitchen base cabinets":["Kabinet bawah dapur kering","ตู้ล่างครัวแห้ง"],
"Dry kitchen countertop":["Permukaan dapur kering","ท็อปครัวแห้ง"],
"Wet kitchen base cabinets":["Kabinet bawah dapur basah","ตู้ล่างครัวเปียก"],
"Wet kitchen countertop":["Permukaan dapur basah","ท็อปครัวเปียก"],
"Dry kitchen cabinets":["Kabinet dapur kering","ตู้ครัวแห้ง"],
"Wet kitchen cabinets":["Kabinet dapur basah","ตู้ครัวเปียก"],
"Countertops":["Permukaan kaunter","ท็อปครัว"],
"Cabinets":["Kabinet","ตู้ครัว"],
"All aluminium":["Aluminium sepenuhnya","อะลูมิเนียมทั้งหมด"],
"15mm quartz":["Kuarza 15mm","ควอตซ์ 15 มม."],
"ENF-grade plywood":["Papan lapis gred ENF","ไม้อัดเกรด ENF"],
"All-aluminium cabinets, 15mm quartz tops":["Kabinet aluminium sepenuhnya, permukaan kuarza 15mm","ตู้อะลูมิเนียมทั้งหมด ท็อปควอตซ์ 15 มม."],
"Full-height master wardrobe":["Almari penuh ke siling bilik utama","ตู้เสื้อผ้าสูงถึงเพดานห้องนอนใหญ่"],
"Full-height wardrobes in both guest rooms":["Almari penuh ke siling di dua bilik tetamu","ตู้เสื้อผ้าสูงถึงเพดานห้องแขก 2 ห้อง"],
"Full-height wardrobes in the other three bedrooms":["Almari penuh ke siling di tiga bilik tidur lain","ตู้เสื้อผ้าสูงถึงเพดานอีก 3 ห้องนอน"],
"7 ft":["7 kaki","7 ฟุต"],
"7 ft × 600mm":["7 kaki × 600mm","7 ฟุต × 600 มม."],
"10 ft × 600mm":["10 kaki × 600mm","10 ฟุต × 600 มม."],
"6 × 9 ft":["6 × 9 kaki","6 × 9 ฟุต"],
"10 × 9 ft":["10 × 9 kaki","10 × 9 ฟุต"],
"6 × 6 ft":["6 × 6 kaki","6 × 6 ฟุต"],
"4 × 9 ft each":["4 × 9 kaki setiap satu","ห้องละ 4 × 9 ฟุต"],
"5 × 9 ft each":["5 × 9 kaki setiap satu","ห้องละ 5 × 9 ฟุต"],
"550mm deep":["dalam 550mm","ลึก 550 มม."],
"Hardware":["Perkakasan","อุปกรณ์ตู้"],
"Cabinet hardware":["Perkakasan kabinet","อุปกรณ์ตู้"],
"HIGOLD":["HIGOLD","HIGOLD"],
"Lights":["Lampu","โคมไฟ"],
"NVC":["NVC","NVC"],
"NVC downlights":["Lampu downlight NVC","ดาวน์ไลต์ NVC"],
"Wiring included":["Termasuk pendawaian","พร้อมเดินสายไฟ"],
"20 in total":["20 semuanya","รวม 20 ดวง"],
"Paint":["Cat","สี"],
"Nippon Paint and Jotun":["Nippon Paint dan Jotun","Nippon Paint และ Jotun"],
"TV feature wall":["Dinding TV","ผนังทีวี"],
"Protection and clean-up":["Perlindungan dan pembersihan","ป้องกันและขนทิ้ง"],
"Base package":["Pakej asas","แพ็กเกจพื้นฐาน"],
"Feature wall and cabinets":["Dinding hiasan dan kabinet","ผนังตกแต่งและตู้"],
"Custom cabinets":["Kabinet tempahan","ตู้สั่งทำ"],
"Extension and changes":["Sambungan dan ubah suai","ต่อเติมและปรับเปลี่ยน"],
"Renovation works":["Kerja ubah suai","งานรีโนเวท"],
"Approval and protection":["Permohonan dan perlindungan","การขออนุญาตและป้องกัน"],
"Rear extension for a bigger wet kitchen":["Sambungan belakang untuk dapur basah lebih besar","ต่อเติมด้านหลังให้ครัวเปียกใหญ่ขึ้น"],
"Based on about {e} sq ft":["Berdasarkan kira-kira {e} kaki persegi","คิดที่ประมาณ {e} ตารางฟุต"],
"Car porch awning":["Bumbung porch kereta","หลังคาที่จอดรถ"],
"Based on about {w} sq ft":["Berdasarkan kira-kira {w} kaki persegi","คิดที่ประมาณ {w} ตารางฟุต"],
"Sinks and taps":["Sinki dan paip",
"ซิงก์และก๊อกน้ำ"],
"ENF grade":["Gred ENF",
"เกรด ENF"],
"All aluminium, straight run, base and wall cabinets":["Aluminium sepenuhnya, sebaris, kabinet bawah dan atas",
"อะลูมิเนียมทั้งหมด แนวเดียว ตู้ล่างและตู้แขวน"],
"All aluminium, L-shaped":["Aluminium sepenuhnya, bentuk L",
"อะลูมิเนียมทั้งหมด รูปตัว L"],
"All-aluminium base cabinets, 15mm quartz top":["Kabinet bawah aluminium sepenuhnya, permukaan kuarza 15mm",
"ตู้ล่างอะลูมิเนียมทั้งหมด ท็อปควอตซ์ 15 มม."],
"NVC downlights, new paint":["Lampu downlight NVC, cat baharu",
"ดาวน์ไลต์ NVC และทาสีใหม่"],
"Full-height wardrobe, ENF-grade plywood":["Almari penuh ke siling, papan lapis gred ENF",
"ตู้เสื้อผ้าสูงถึงเพดาน ไม้อัดเกรด ENF"],
"Full-height wardrobes, 10 × 9 ft master, 5 × 9 ft other bedrooms":["Almari penuh ke siling, bilik utama 10 × 9 kaki, bilik lain 5 × 9 kaki",
"ตู้เสื้อผ้าสูงถึงเพดาน ห้องใหญ่ 10 × 9 ฟุต ห้องอื่น 5 × 9 ฟุต"],
"Wardrobes, TV feature wall and paint, existing kitchen kept":["Almari pakaian, dinding TV dan cat, dapur sedia ada dikekalkan",
"ตู้เสื้อผ้า ผนังทีวี และสี โดยเก็บครัวเดิมไว้"],
"Full-height wardrobe in the master bedroom, 6 × 9 ft":["Almari pakaian penuh ke siling di bilik tidur utama, 6 × 9 kaki",
"ตู้เสื้อผ้าสูงถึงเพดานในห้องนอนใหญ่ 6 × 9 ฟุต"],
"Full-height wardrobes in both guest bedrooms, 4 × 9 ft each":["Almari pakaian penuh ke siling di dua bilik tetamu, 4 × 9 kaki setiap satu",
"ตู้เสื้อผ้าสูงถึงเพดานในห้องนอนแขก 2 ห้อง ขนาดห้องละ 4 × 9 ฟุต"],
"House protection during works":["Perlindungan rumah semasa kerja",
"ป้องกันบ้านระหว่างทำงาน"],
"Debris removal":["Pembuangan sisa binaan",
"ขนทิ้งเศษวัสดุ"],
"Lights and installation":["Lampu dan pemasangan",
"โคมไฟและการติดตั้ง"],
"Foyer cabinet and vanities":["Kabinet foyer dan kabinet sinki",
"ตู้โถงทางเข้าและตู้อ่างล้างหน้า"],
"6 × 6 ft TV feature wall, new paint":["Dinding TV 6 × 6 kaki, cat baharu",
"ผนังทีวี 6 × 6 ฟุต และทาสีใหม่"],
"Full-height wardrobes, 6 × 9 ft master, 4 × 9 ft guest rooms":["Almari penuh ke siling, bilik utama 6 × 9 kaki, bilik tetamu 4 × 9 kaki",
"ตู้เสื้อผ้าสูงถึงเพดาน ห้องนอนใหญ่ 6 × 9 ฟุต ห้องแขก 4 × 9 ฟุต"],
"Paint throughout":["Cat seluruh rumah",
"ทาสีทั้งบ้าน"],
"Condo":["Kondo",
"คอนโด"],
"Condo or apartment":["Kondo atau apartmen",
"คอนโดหรืออพาร์ตเมนต์"],
"3 bed 2 bath":["3 bilik tidur, 2 bilik air",
"3 ห้องนอน 2 ห้องน้ำ"],
"Condos usually come with kitchen cabinets and tiles, and the first two packages keep them. Works need written approval from management, usually with a deposit.":["Kondo biasanya sudah ada kabinet dapur dan jubin, dan dua pakej pertama mengekalkannya. Kerja perlu kelulusan bertulis pihak pengurusan, biasanya dengan deposit.",
"คอนโดมักมีตู้ครัวและกระเบื้องมาแล้ว สองแพ็กเกจแรกจึงเก็บไว้ ก่อนเริ่มงานต้องได้รับอนุมัติเป็นหนังสือจากนิติบุคคล และมักต้องวางเงินประกัน"],
"Terrace":["Rumah teres",
"ทาวน์เฮาส์"],
"Terrace house":["Rumah teres",
"ทาวน์เฮาส์"],
"2-storey, 4 bed 3 bath":["2 tingkat, 4 bilik tidur, 3 bilik air",
"2 ชั้น 4 ห้องนอน 3 ห้องน้ำ"],
"Planning an extension? Please ask us. Old houses are quoted after a site visit.":["Mahu buat sambungan? Sila tanya kami. Rumah lama disebut harga selepas lawatan tapak.",
"หากต้องการต่อเติม โปรดสอบถามเรา บ้านเก่าจะเสนอราคาหลังวัดหน้างาน"],
"Semi-D / Bungalow":["Semi-D / Banglo",
"บ้านแฝด / บ้านเดี่ยว"],
"Semi-D or bungalow":["Semi-D atau banglo",
"บ้านแฝดหรือบ้านเดี่ยว"],
"2-storey, 5 bed 4 bath":["2 tingkat, 5 bilik tidur, 4 bilik air",
"2 ชั้น 5 ห้องนอน 4 ห้องน้ำ"],
"Planning an extension? Please ask us. Exterior and garden works vary a lot, so we measure before quoting.":["Mahu buat sambungan? Sila tanya kami. Kerja luar dan taman berbeza bagi setiap rumah, jadi kami ukur dahulu sebelum sebut harga.",
"หากต้องการต่อเติม โปรดสอบถามเรา งานภายนอกและสวนต่างกันมากในแต่ละหลัง เราจึงวัดก่อนเสนอราคา"],
"Light":["Asas",
"เริ่มต้น"],
"Half":["Separuh",
"ปานกลาง"],
"Full":["Penuh",
"ครบทั้งหลัง"],
"Wardrobes, lights and paint, existing kitchen kept":["Almari pakaian, lampu dan cat, dapur sedia ada dikekalkan",
"ตู้เสื้อผ้า ไฟ และสี โดยเก็บครัวเดิมไว้"],
"Dry and wet kitchens, wardrobes, lights and paint":["Dapur kering dan basah, almari pakaian, lampu dan cat",
"ครัวแห้งและครัวเปียก ตู้เสื้อผ้า ไฟ และสี"],
"Full-height wardrobes in every bedroom":["Almari pakaian penuh ke siling di setiap bilik tidur",
"ตู้เสื้อผ้าสูงถึงเพดานทุกห้องนอน"],
"Lights supplied and installed":["Lampu dibekal dan dipasang",
"โคมไฟพร้อมติดตั้งทั้งบ้าน"],
"Interior paint throughout":["Cat dalaman seluruh rumah",
"ทาสีภายในทั้งบ้าน"],
"Management application and lift protection":["Permohonan kepada pengurusan dan perlindungan lif",
"ยื่นขออนุญาตนิติบุคคลและป้องกันลิฟต์"],
"Dry kitchen: straight run of base and wall cabinets":["Dapur kering: kabinet bawah dan atas sebaris",
"ครัวแห้ง: ตู้ล่างและตู้แขวนแนวเดียว"],
"Wet kitchen: L-shaped cabinets, sink by the window":["Dapur basah: kabinet bentuk L, sinki di tepi tingkap",
"ครัวเปียก: ตู้รูปตัว L ซิงก์ริมหน้าต่าง"],
"Quartz tops, sinks and taps":["Permukaan kuarza, sinki dan paip",
"ท็อปควอตซ์ ซิงก์ และก๊อกน้ำ"],
"Feature wall, foyer cabinet and vanities":["Dinding hiasan, kabinet foyer dan kabinet sinki",
"ผนังตกแต่ง ตู้โถงทางเข้า และตู้อ่างล้างหน้า"],
"Extension, car porch awning, feature wall and foyer":["Sambungan, bumbung porch kereta, dinding hiasan dan foyer",
"งานต่อเติม หลังคาที่จอดรถ ผนังตกแต่ง และโถงทางเข้า"],
"Adds feature wall, foyer, bathroom vanities and more custom cabinets":["Tambah dinding hiasan, foyer, kabinet sinki bilik air dan lebih banyak kabinet tempahan",
"เพิ่มผนังตกแต่ง โถงทางเข้า ตู้อ่างล้างหน้า และตู้สั่งทำอีกหลายจุด"],
"Adds extension, car porch awning, feature wall, foyer and more cabinets":["Tambah sambungan, bumbung porch kereta, dinding hiasan, foyer dan lebih banyak kabinet",
"เพิ่มงานต่อเติม หลังคาที่จอดรถ ผนังตกแต่ง โถงทางเข้า และตู้อีกหลายจุด"],
"Everything in Ready Home":["Semua dalam Ready Home",
"ทุกอย่างใน Ready Home"],
"Living room TV feature wall and console":["Dinding TV dan kabinet TV ruang tamu",
"ผนังทีวีและตู้วางทีวีห้องนั่งเล่น"],
"Foyer cabinet and full-length mirror":["Kabinet foyer dan cermin penuh",
"ตู้โถงทางเข้าและกระจกเต็มตัว"],
"More custom cabinets: sideboard, study and bedroom dresser":["Lebih banyak kabinet tempahan: kabinet makan, meja belajar dan meja solek",
"ตู้สั่งทำเพิ่ม: ตู้ข้างโต๊ะอาหาร โต๊ะทำงาน และโต๊ะเครื่องแป้ง"],
"New vanity, lit mirror and shower screen in every bathroom":["Kabinet sinki, cermin berlampu dan skrin mandi baharu di setiap bilik air",
"ตู้อ่างล้างหน้า กระจกมีไฟ และฉากกั้นอาบน้ำใหม่ทุกห้องน้ำ"],
"Extension plans and application":["Pelan dan permohonan sambungan",
"แบบและการยื่นขออนุญาตต่อเติม"],
"Small changes: open one wall, add one partition":["Ubah suai kecil: buka satu dinding, tambah satu dinding sekat",
"ปรับเล็กน้อย: เปิดผนังหนึ่งด้าน เพิ่มผนังกั้นหนึ่งด้าน"],
"More custom cabinets: sideboard, study, bedroom dresser, kitchen tall units":["Lebih banyak kabinet tempahan: kabinet makan, meja belajar, meja solek, kabinet tinggi dapur",
"ตู้สั่งทำเพิ่ม: ตู้ข้างโต๊ะอาหาร โต๊ะทำงาน โต๊ะเครื่องแป้ง และตู้สูงในครัว"],
"New vanity, lit mirror, shower screen and heater in every bathroom":["Kabinet sinki, cermin berlampu, skrin mandi dan pemanas air baharu di setiap bilik air",
"ตู้อ่างล้างหน้า กระจกมีไฟ ฉากกั้นอาบน้ำ และเครื่องทำน้ำอุ่นใหม่ทุกห้องน้ำ"],
"New floor tiles, kitchen and bathroom redo, ceiling, wine cabinet":["Jubin lantai baharu, buat semula dapur dan bilik air, siling, kabinet wain",
"กระเบื้องพื้นใหม่ ทำครัวและห้องน้ำใหม่ ฝ้าเพดาน ตู้ไวน์"],
"New floor tiles, staircase and bathroom redo, ceiling, wine cabinet":["Jubin lantai baharu, buat semula tangga dan bilik air, siling, kabinet wain",
"กระเบื้องพื้นใหม่ ทำบันไดและห้องน้ำใหม่ ฝ้าเพดาน ตู้ไวน์"],
"Full redo: tiles, kitchen, bathrooms, full custom cabinets, wine cabinet":["Buat semula sepenuhnya: jubin, dapur, bilik air, kabinet tempahan seluruh rumah, kabinet wain",
"รื้อทำใหม่: กระเบื้อง ครัว ห้องน้ำ ตู้สั่งทำทั้งบ้าน และตู้ไวน์"],
"Full redo: tiles, staircase, bathrooms, full custom cabinets, wine cabinet":["Buat semula sepenuhnya: jubin, tangga, bilik air, kabinet tempahan seluruh rumah, kabinet wain",
"รื้อทำใหม่: กระเบื้อง บันได ห้องน้ำ ตู้สั่งทำทั้งบ้าน และตู้ไวน์"],
"Everything in Comfort Home":["Semua dalam Comfort Home",
"ทุกอย่างใน Comfort Home"],
"Old tiles hacked, new floor tiles throughout":["Jubin lama dipecahkan, jubin lantai baharu seluruh rumah",
"รื้อกระเบื้องเก่า ปูกระเบื้องพื้นใหม่ทั้งบ้าน"],
"Kitchen redone from scratch":["Dapur dibuat semula sepenuhnya",
"รื้อครัวทำใหม่ทั้งหมด"],
"Every bathroom fully redone":["Setiap bilik air dibuat semula sepenuhnya",
"ทำใหม่ทั้งห้องทุกห้องน้ำ"],
"Lit wine cabinet":["Kabinet wain berlampu",
"ตู้ไวน์มีไฟ"],
"Custom cabinets throughout":["Kabinet tempahan seluruh rumah",
"ตู้สั่งทำทั้งบ้าน"],
"Plaster ceiling with cove lighting":["Siling plaster dengan lampu tersembunyi",
"ฝ้าเพดานพร้อมไฟซ่อน"],
"New doors, extra power points, air-con piping":["Pintu baharu, soket tambahan, paip penyaman udara",
"ประตูใหม่ เพิ่มปลั๊กไฟ และเดินท่อแอร์"],
"Everything in Comfort Home, extension and awning included":["Semua dalam Comfort Home, termasuk sambungan dan bumbung porch",
"ทุกอย่างใน Comfort Home รวมงานต่อเติมและหลังคาที่จอดรถ"],
"Floating staircase with glass railing and lights":["Tangga terapung dengan susur kaca dan lampu",
"บันไดลอยตัวพร้อมราวกระจกและไฟ"],
"Living room":["Ruang tamu",
"ห้องนั่งเล่น"],
"New lights and paint":["Lampu dan cat baharu",
"ไฟและสีใหม่"],
"Plus TV feature wall and sideboard":["Tambah dinding TV dan kabinet makan",
"เพิ่มผนังทีวีและตู้ข้างโต๊ะอาหาร"],
"New tiles, cove ceiling, wine cabinet":["Jubin baharu, siling berlampu, kabinet wain",
"กระเบื้องใหม่ ฝ้าไฟซ่อน ตู้ไวน์"],
"Staircase and wine cabinet":["Tangga dan kabinet wain",
"บันไดและตู้ไวน์"],
"Floating stairs, lit wine cabinet":["Tangga terapung, kabinet wain berlampu",
"บันไดลอยตัว ตู้ไวน์มีไฟ"],
"Foyer":["Foyer",
"โถงทางเข้า"],
"Full-height cabinet for shoes and bags":["Kabinet penuh ke siling untuk kasut dan beg",
"ตู้สูงถึงเพดานสำหรับรองเท้าและกระเป๋า"],
"Car porch":["Porch kereta",
"ที่จอดรถ"],
"Awning and lights":["Bumbung dan lampu",
"หลังคาและไฟ"],
"Rear extension":["Sambungan belakang",
"ต่อเติมด้านหลัง"],
"Back yard becomes a bigger wet kitchen":["Halaman belakang jadi dapur basah lebih besar",
"ลานหลังบ้านกลายเป็นครัวเปียกที่ใหญ่ขึ้น"],
"Dry kitchen":["Dapur kering",
"ครัวแห้ง"],
"Straight run, base and wall cabinets":["Sebaris, kabinet bawah dan atas",
"แนวเดียว ตู้ล่างและตู้แขวน"],
"Wet kitchen":["Dapur basah",
"ครัวเปียก"],
"L-shaped, sink by the window":["Bentuk L, sinki di tepi tingkap",
"รูปตัว L ซิงก์ริมหน้าต่าง"],
"Kitchen":["Dapur",
"ห้องครัว"],
"Existing cabinets stay":["Kabinet sedia ada dikekalkan",
"เก็บตู้เดิมไว้"],
"Redone from scratch":["Dibuat semula sepenuhnya",
"รื้อทำใหม่ทั้งหมด"],
"Bedroom":["Bilik tidur",
"ห้องนอน"],
"Full-height wardrobe":["Almari pakaian penuh ke siling",
"ตู้เสื้อผ้าสูงถึงเพดาน"],
"Plus dresser":["Tambah meja solek",
"เพิ่มโต๊ะเครื่องแป้ง"],
"Wood-look floor, panelled wall":["Lantai rupa kayu, dinding berpanel",
"พื้นลายไม้ ผนังหัวเตียงบุแผ่น"],
"Bathroom":["Bilik air",
"ห้องน้ำ"],
"Kept as handed over":["Dikekalkan seperti serahan kunci",
"เก็บไว้ตามที่ส่งมอบ"],
"New vanity, lit mirror, shower screen":["Kabinet sinki, cermin berlampu, skrin mandi baharu",
"ตู้อ่างล้างหน้า กระจกมีไฟ ฉากกั้นอาบน้ำใหม่"],
"Fully redone":["Dibuat semula sepenuhnya",
"ทำใหม่ทั้งห้อง"],
"Furniture, appliances, air-con units and curtains":["Perabot, perkakas elektrik, unit penyaman udara dan langsir",
"เฟอร์นิเจอร์ เครื่องใช้ไฟฟ้า เครื่องปรับอากาศ และผ้าม่าน"],
"Security grilles, autogate, windows and exterior":["Gril keselamatan, pagar automatik, tingkap dan bahagian luar",
"เหล็กดัด ประตูรั้วอัตโนมัติ หน้าต่าง และงานภายนอก"],
"Full rewiring":["Pendawaian semula seluruh rumah",
"เดินสายไฟใหม่ทั้งบ้าน"],
"Condo deposits and government fees":["Deposit kondo dan yuran kerajaan",
"เงินประกันคอนโดและค่าธรรมเนียมราชการ"],
"Wardrobes":["Almari",
"ตู้เสื้อผ้า"],
"TV wall":["Dinding TV",
"ผนังทีวี"],
"Sideboard":["Kabinet makan",
"ตู้ข้างโต๊ะ"],
"Foyer cabinet":["Kabinet foyer",
"ตู้โถงทางเข้า"],
"Study":["Meja belajar",
"โต๊ะทำงาน"],
"Dresser":["Meja solek",
"โต๊ะเครื่องแป้ง"],
"Vanities":["Kabinet sinki",
"ตู้อ่างล้างหน้า"],
"New bathrooms":["Bilik air baharu",
"ห้องน้ำใหม่"],
"New floors":["Lantai baharu",
"พื้นใหม่"],
"Floating stairs":["Tangga terapung",
"บันไดลอยตัว"],
"New cabinets":["Kabinet baharu",
"ตู้ใหม่"],
"Wine cabinet":["Kabinet wain",
"ตู้ไวน์"],
"Ceiling and lights":["Siling dan lampu",
"ฝ้าและไฟ"],
"Lights and paint":["Lampu dan cat",
"ไฟและสี"],
"Renovation packages":["Pakej ubah suai",
"แพ็กเกจรีโนเวท"],
"See what your reno costs":["Kira harga ubah suai rumah saya",
"เช็กราคารีโนเวทบ้านของฉัน"],
"Pick your home, then a package, for a rough price.":["Pilih rumah, kemudian pakej, untuk lihat anggaran harga.",
"เลือกบ้าน แล้วเลือกแพ็กเกจ เพื่อดูราคาคร่าว ๆ"],
"Pick a package":["Pilih pakej",
"เลือกแพ็กเกจ"],
"Your home and package are already written in. Just press send.":["Jenis rumah dan pakej sudah ditulis. Tekan hantar sahaja.",
"เขียนแบบบ้านและแพ็กเกจไว้ให้แล้ว แค่กดส่ง"],
"Drag the white line to compare handover and finished.":["Tarik garisan putih untuk banding semasa serahan kunci dan selepas siap.",
"ลากเส้นสีขาวเพื่อเทียบตอนรับมอบกับหลังตกแต่งเสร็จ"],
"Included":["Termasuk",
"รวม"],
"Not included":["Tidak termasuk",
"ไม่รวม"],
"Want the exact price for your home?":["Mahu harga tepat untuk rumah anda?",
"อยากรู้ราคาที่แน่นอนสำหรับบ้านคุณไหม"],
"Tell us about your home on WhatsApp. Grilles, an autogate or an old-house redo can be quoted at the same time.":["Ceritakan tentang rumah anda di WhatsApp. Gril, pagar automatik atau ubah suai rumah lama boleh disebut harga sekali.",
"เล่าเรื่องบ้านของคุณทาง WhatsApp เหล็กดัด ประตูรั้วอัตโนมัติ หรือรีโนเวทบ้านเก่า ก็ขอราคาพร้อมกันได้"],
"Images are computer renderings, not photos of finished projects. Furniture, sinks, taps, curtains, window frames and appliances are for illustration and not included. Layouts show a typical home.":["Gambar ialah imej janaan komputer, bukan foto projek siap. Perabot, sinki, paip, langsir, bingkai tingkap dan perkakas hanya ilustrasi dan tidak termasuk. Susun atur menunjukkan rumah biasa.",
"ภาพเป็นภาพจำลองจากคอมพิวเตอร์ ไม่ใช่ภาพงานจริง เฟอร์นิเจอร์ ซิงก์ ก๊อกน้ำ ผ้าม่าน กรอบหน้าต่าง และเครื่องใช้ไฟฟ้าใช้ประกอบภาพเท่านั้น ไม่รวมในแพ็กเกจ แปลนเป็นตัวอย่างบ้านทั่วไป"],
"Get your own quote":["Dapatkan sebut harga anda",
"รับใบเสนอราคาของคุณ"],
"How big an extension, which cabinets? Send your floor plan and we price it for your home.":["Sambungan sebesar mana, kabinet yang mana? Hantar pelan lantai dan kami kira untuk rumah anda.",
"อยากต่อเติมแค่ไหน ทำตู้แบบใด ส่งแปลนบ้านมา เราคิดราคาตามบ้านคุณ"],
"Which feature wall and cabinets? Send your floor plan and we price it for your home.":["Dinding hiasan dan kabinet yang mana? Hantar pelan lantai dan kami kira untuk rumah anda.",
"อยากทำผนังตกแต่งและตู้แบบใด ส่งแปลนบ้านมา เราคิดราคาตามบ้านคุณ"],
"How would you redo the tiles, stairs and bathrooms? Send your floor plan and we price it for your home.":["Jubin, tangga dan bilik air mahu diubah bagaimana? Hantar pelan lantai dan kami kira untuk rumah anda.",
"อยากเปลี่ยนกระเบื้อง บันได และห้องน้ำอย่างไร ส่งแปลนบ้านมา เราคิดราคาตามบ้านคุณ"],
"How would you redo the tiles, kitchen and bathrooms? Send your floor plan and we price it for your home.":["Jubin, dapur dan bilik air mahu diubah bagaimana? Hantar pelan lantai dan kami kira untuk rumah anda.",
"อยากเปลี่ยนกระเบื้อง ครัว และห้องน้ำอย่างไร ส่งแปลนบ้านมา เราคิดราคาตามบ้านคุณ"],
"Get my quote on WhatsApp":["Dapatkan harga di WhatsApp",
"รับราคาทาง WhatsApp"],
"Upload floor plan":["Hantar pelan lantai",
"ส่งแปลนบ้าน"],
"Close":["Tutup",
"ปิด"],
"Show finished":["Lihat selepas siap",
"ดูหลังเสร็จ"],
"Show at handover":["Lihat semasa serahan",
"ดูตอนรับมอบ"],
"Handover":["Serahan kunci",
"ตอนรับมอบ"],
"Finished":["Siap",
"หลังเสร็จ"],
"Unchanged":["Kekal asal",
"คงเดิม"],
"Ground floor":["Tingkat bawah",
"ชั้นล่าง"],
"Upper floor":["Tingkat atas",
"ชั้นบน"],
"Illustration":["Ilustrasi",
"ภาพจำลอง"],
"from {p}":["dari {p}",
"เริ่มต้น {p}"],
"Starting price for a {h} of about {a} sq ft, {x}.":["Harga permulaan untuk {h} kira-kira {a} kaki persegi, {x}.",
"ราคาเริ่มต้นสำหรับ{h} ขนาดประมาณ {a} ตารางฟุต {x}"],
"Rooms in {n}":["Setiap ruang dalam {n}",
"แต่ละห้องใน {n}"],
"Tap to compare before and after: ":["Tekan untuk banding sebelum dan selepas: ",
"แตะเพื่อเทียบก่อนและหลัง: "],
"What {n} covers":["Apa yang ada dalam {n}",
"{n} มีอะไรบ้าง"],
"Enlarge: ":["Besarkan: ",
"ดูภาพใหญ่: "],
"Hi HOUZY, I'd like my own quote for {n}.\nHome: {h}":["Hi HOUZY, saya mahu sebut harga untuk {n}.\nRumah: {h}",
"สวัสดี HOUZY อยากขอใบเสนอราคาสำหรับ {n}\nบ้าน: {h}"],
"\nWebsite price: from {p}":["\nHarga di laman web: dari {p}",
"\nราคาบนเว็บไซต์: เริ่มต้น {p}"],
"\nI'm sending my floor plan next.":["\nSaya akan hantar pelan lantai selepas ini.",
"\nจะส่งแปลนบ้านให้ต่อจากนี้"],
"\nI can send my floor plan.":["\nSaya boleh hantar pelan lantai.",
"\nส่งแปลนบ้านให้ได้"]};
let lang = 'en';
const T = (a, v) => { let s = lang === 'zh-CN' ? a[0] : lang === 'zh-TW' ? (TW[a[0]] || a[0]) : lang === 'en' ? a[1] : ((TR[a[1]] || [])[lang === 'ms' ? 0 : 1] || a[1]); if (v) for (const k in v) s = s.split('{' + k + '}').join(v[k]); return s; };
const say = T; // 掉落那段里有一个叫 T 的局部变量，所以换个名字
const zh = () => lang.slice(0, 2) === 'zh', sep = () => zh() ? '，' : ', ';
// ===== 选套餐：新做的东西一件件掉进房子，落完价钱才砸下来 =====
// LAY：每一档一张拼图（img/ 里 d 结尾的图）。每件有「掉落时的样子」和「落地后的样子（带影子）」两块
const FXN={dryk:['干厨房','Dry kitchen'],wetk:['湿厨房','Wet kitchen'],w:['衣橱','Wardrobes'],ext:['后面加建','Rear extension'],awn:['车棚','Car porch'],tv:['电视背景墙','TV wall'],side:['餐边柜','Sideboard'],foyer:['玄关柜','Foyer cabinet'],study:['书桌柜','Study'],dress:['房间梳妆台','Dresser'],b2:['浴室梳妆台','Vanities'],b3:['浴室重做','New bathrooms'],fl:['新地砖','New floors'],stair:['悬浮楼梯','Floating stairs'],kit:['新橱柜','New cabinets'],wine:['酒柜','Wine cabinet'],lamp:['天花和灯','Ceiling and lights'],end:['全屋灯和油漆','Lights and paint'],endc:['全屋油漆','Paint throughout']};
const FXO='ext awn fl1 fl2 stair dryk wetk kit tv side foyer study w1 w2 w3 w4 w5 w6 dress wine b1 b2 b3 b4 lamp'.split(' '),HEAVY='ext awn fl1 fl2 stair dryk wetk kit'.split(' ');
const still=()=>!Element.prototype.animate||matchMedia?.('(prefers-reduced-motion:reduce)').matches;
function FX({mdl,fx,url,show}){
 let run=0,anims=[];
 const el=(c,r)=>{const e=document.createElement('div');e.className=c;if(r)e.style.cssText=`left:${r[0]}%;top:${r[1]}%;width:${r[2]}%;height:${r[3]}%`;fx.append(e);return e};
 const an=(e,k,o)=>{const a=e.animate(k,{fill:'both',...o});anims.push(a);return a};
 const cut=(e,t,a)=>{e.style.backgroundImage=`url(${url(t+'d')})`;const A=LAY[t];e.style.backgroundSize=`${A.w/a[2]*100}% ${A.h/a[3]*100}%`;e.style.backgroundPosition=`${a[0]/(A.w-a[2])*100}% ${a[1]/(A.h-a[3])*100}%`};
 const clear=()=>{run++;anims.forEach(a=>{try{a.cancel()}catch(e){}});anims=[];fx.textContent=''};
 const wait=(ms,id)=>new Promise(r=>setTimeout(()=>r(id===run),ms));
 const load=n=>{const i=new Image();i.src=url(n);return i.decode?i.decode().catch(()=>{}):Promise.resolve()};
 const list=t=>LAY[t].i.slice().sort((a,b)=>FXO.indexOf(a[0])-FXO.indexOf(b[0]));
 const name=(g,lv)=>{const k=FXN[g]?g:g[0]==='b'?(lv===3?'b3':'b2'):g.replace(/\d/,'');return k==='b1'||(g[0]==='b'&&g.length===2)?(lv===3?'b3':'b2'):k};
 // 名字落在东西上面，互相避开，也不挡「看交屋时」
 function tag(text,cx,cy,at,boxes,W,H){const e=el('nm');e.textContent=text;const w=e.offsetWidth||text.length*13+14,h=e.offsetHeight||24;let x=Math.min(W-w-4,Math.max(4,cx-w/2)),y=Math.min(H-h-4,Math.max(4,cy-h/2)),b=null;
  for(let d=0,ok=false;d<14&&!ok;d++){const yy=y+(d%2?1:-1)*Math.ceil(d/2)*(h+3);if(yy<2||yy+h>H-2)continue;b=[x,yy,w,h];ok=!boxes.some(q=>x<q[0]+q[2]+3&&x+w+3>q[0]&&yy<q[1]+q[3]+2&&yy+h+2>q[1]);if(ok)y=yy}
  boxes.push([x,y,w,h]);e.style.left=x+'px';e.style.top=y+'px';an(e,[{opacity:0,transform:'translate(0px,14px) scale(.5)'},{opacity:1,transform:'translate(0px,-3px) scale(1.12)',offset:.6},{opacity:1,transform:'translate(0px,0px) scale(1)'}],{duration:240,delay:at,easing:'ease-out'});return e}
 async function drop(home,lv,fast,id){
  const t=home+lv,A=LAY[t],W=mdl.clientWidth,H=mdl.clientHeight,boxes=[[W-112,0,112,54],[0,H-28,Math.min(W*.72,240),28]],names=new Set(),tags=[],pc=(r,i)=>r/(i%2?A.H:A.W)*100;
  let at=60;const fall=fast?300:380,B=fx.childElementCount;
  for(const[g,s,q,sa,qa]of list(t)){
   const hv=HEAVY.includes(g),S=s.map(pc),Q=q.map(pc),px=[S[0]*W/100,S[1]*H/100,S[2]*W/100,S[3]*H/100],hit=at+fall,up=px[1]+px[3]*.6+H*.3,r=hv?2.5:5,sg=(px[0]+px[2]/2)<W/2?-1:1;
   const pat=el('pt',Q);cut(pat,t,qa);an(pat,[{opacity:0},{opacity:1}],{duration:70,delay:hit});
   const sh=el('sw',[S[0],S[1]+S[3]*.25,S[2],S[3]*.8]);an(sh,[{opacity:0,transform:'scale(.45)'},{opacity:.55,transform:'scale(1)',offset:.7},{opacity:0,transform:'scale(1.05)'}],{duration:fall+110,delay:at,easing:'ease-in'});
   const rg=el('rg'+(hv?' hv':''),[S[0]+S[2]*.02,S[1]+S[3]*.35,S[2]*.96,S[3]*.7]);an(rg,[{opacity:0,transform:'scale(.5)'},{opacity:hv?1:.8,transform:'scale(.8)',offset:.12},{opacity:0,transform:`scale(${hv?1.45:1.6})`}],{duration:hv?520:400,delay:hit-10,easing:'ease-out'});
   const e=el('sp',S);cut(e,t,sa);const T=fall+(hv?300:240),o=fall/T;
   an(e,[{opacity:0,transform:`translate(0px,${-up}px) scale(${hv?1.7:2.7}) rotate(${sg*r}deg)`,easing:'cubic-bezier(.5,0,.9,.55)'},{opacity:1,transform:`translate(0px,${-up*.8}px) scale(${hv?1.55:2.35}) rotate(${sg*r*.8}deg)`,offset:o*.35,easing:'cubic-bezier(.55,.1,1,.8)'},{opacity:1,transform:'translate(0px,2px) scale(1.05,.93) rotate(0deg)',offset:o,easing:'ease-out'},{opacity:1,transform:`translate(0px,${hv?-5:-7}px) scale(.99,1.02) rotate(0deg)`,offset:o+(1-o)*.4,easing:'ease-in'},{opacity:1,transform:'translate(0px,0px) scale(1) rotate(0deg)',offset:o+(1-o)*.75},{opacity:0,transform:'translate(0px,0px) scale(1) rotate(0deg)'}],{duration:T,delay:at});
   const m=hv?9:3.5,z=hv?1.018:1.004;an(mdl,[{transform:'translate(0px,0px) rotate(0deg)'},{transform:`translate(${sg*m*.3}px,${m}px) scale(${z}) rotate(${sg*m*.05}deg)`,offset:.2},{transform:`translate(${-sg*m*.25}px,${-m*.55}px) rotate(${-sg*m*.03}deg)`,offset:.5},{transform:`translate(0px,${m*.2}px) rotate(0deg)`,offset:.78},{transform:'translate(0px,0px) rotate(0deg)'}],{duration:hv?340:190,delay:hit,fill:'none'});
   const k=name(g,lv);if(!names.has(k)){names.add(k);tags.push(tag(say(FXN[k]),px[0]+px[2]/2,px[1]+(g==='stair'?px[3]*.75:px[3]>H*.3?px[3]*.45:-9),hit+20,boxes,W,H))}
   at+=(/^(w|b)\d/.test(g)?120:hv?250:180)*(fast?.62:1)
  }
  const end=at+fall+(fast?60:150);
  if(!await wait(end,id))return false;
  // 灯亮、墙面刷新，整张成品图接上
  const lt=el('lt');an(lt,[{opacity:0},{opacity:.6,offset:.25},{opacity:0}],{duration:520,easing:'ease-out'});
  if(lv===1)tags.push(tag(say(home==='condo'?FXN.endc:FXN.end),W*.5,H*.5,60,boxes,W,H));
  await show(t,260);if(id!==run)return false;
  [...fx.children].forEach((e,i)=>{if(!tags.includes(e)&&e!==lt)e.remove()});
  tags.forEach(e=>an(e,[{opacity:1},{opacity:0}],{duration:400,delay:fast?120:2400,fill:'forwards'}));return true}
 function lift(home,a,b){let d=0;const H=mdl.clientHeight;for(let v=a;v>b;v--)for(const[g,s,,sa]of list(home+v).reverse()){const A=LAY[home+v],e=el('sp',s.map((r,i)=>r/(i%2?A.H:A.W)*100));cut(e,home+v,sa);const y=(s[1]+s[3])/A.H*H+30;an(e,[{opacity:1,transform:'translate(0px,0px) scale(1)'},{opacity:1,transform:'translate(0px,4px) scale(1.02,.97)',offset:.25},{opacity:0,transform:`translate(0px,${-y}px) scale(1.5)`}],{duration:330,delay:d,easing:'ease-in'});d+=32}return d+300}
 return{clear,load,
  // a → b：往上就一档一档掉下来，往下就收走。cb 在落完时叫价钱砸下来
  async go(home,a,b,cb){clear();const id=run;let done=false;const fin=()=>{if(!done&&id===run){done=true;cb()}};
   if(still()||!LAY[home+'1']||a===b){show(home+b,still()?0:300);fin();return}
   const need=[home+a,home+b];for(let v=Math.min(a,b)+1;v<=Math.max(a,b);v++)need.push(home+v,home+v+'d');
   const ok=await Promise.race([Promise.all(need.map(load)).then(()=>1),new Promise(r=>setTimeout(()=>r(0),3500))]);if(id!==run)return;
   if(!ok){show(home+b,300);fin();return}
   if(b<a){await show(home+b,0);if(id!==run)return;const ms=lift(home,a,b);if(await wait(Math.min(ms,420),id))fin();if(await wait(500,id))fx.textContent='';return}
   await show(home+a,120);if(id!==run)return;const safe=setTimeout(fin,6500);
   for(let v=a+1;v<=b;v++)if(!await drop(home,v,b-a>1,id)){clearTimeout(safe);return}
   clearTimeout(safe);fin();if(await wait(3200,id))fx.textContent=''}}
}
const LAY={"condo1":{"W":1440,"H":1238,"w":900,"h":266,"i":[["w1",[358,562,147,303],[343,547,176,333],[145,0,110,227],[0,0,141,266]],["w3",[599,109,93,247],[583,94,126,276],[720,0,70,185],[376,0,101,221]],["w2",[856,700,110,253],[840,686,141,281],[568,0,82,190],[259,0,113,225]],["tv",[457,555,83,251],[452,544,104,273],[654,0,62,188],[481,0,83,218]]]},"condo2":{"W":1440,"H":1238,"w":900,"h":499,"i":[["tv",[435,489,148,373],[426,481,168,381],[138,0,111,280],[0,0,134,305]],["b1",[306,273,206,221],[293,266,198,238],[162,309,154,166],[0,309,158,190]],["foyer",[667,105,82,260],[651,91,115,288],[673,0,62,195],[431,0,92,230]],["b2",[1082,479,190,288],[1067,464,218,307],[527,0,142,216],[253,0,174,246]],["dress",[1062,682,125,160],[1049,671,150,173],[444,309,94,120],[320,309,120,138]]]},"condo3":{"W":1440,"H":1238,"w":978,"h":1922,"i":[["fl1",[97,170,1238,946],[113,163,1218,918],[0,738,928,710],[0,0,974,734]],["kit",[765,138,311,328],[761,123,329,348],[267,1452,233,246],[0,1452,263,278]],["b1",[306,273,206,221],[291,264,221,235],[181,1734,154,166],[0,1734,177,188]],["wine",[620,217,83,252],[614,202,98,272],[894,1452,62,189],[666,1452,78,218]],["b2",[1082,479,190,288],[1079,473,198,286],[748,1452,142,216],[504,1452,158,229]],["lamp",[751,449,35,67],[745,444,46,78],[380,1734,26,50],[339,1734,37,62]]]},"terrace1":{"W":1440,"H":1037,"w":900,"h":248,"i":[["dryk",[832,429,151,131],[816,417,183,158],[624,0,113,98],[213,0,146,126]],["wetk",[978,437,165,106],[973,423,185,111],[219,159,124,80],[0,159,148,89]],["w1",[1099,588,110,120],[1084,574,140,148],[741,0,82,90],[363,0,112,118]],["w4",[780,106,84,118],[763,92,117,147],[152,159,63,88],[479,0,94,118]],["w2",[437,385,70,171],[426,377,96,194],[157,0,52,128],[0,0,77,155]],["w3",[733,322,57,145],[716,308,90,173],[577,0,43,109],[81,0,72,138]]]},"terrace2":{"W":1440,"H":1037,"w":900,"h":841,"i":[["ext",[996,335,334,246],[965,327,402,288],[326,403,250,184],[0,403,322,230]],["awn",[103,578,355,459],[97,538,405,499],[328,0,266,344],[0,0,324,399]],["tv",[443,523,161,126],[437,512,184,151],[542,637,121,94],[659,403,147,121]],["side",[655,484,101,113],[642,472,131,133],[0,756,76,85],[112,637,105,106]],["foyer",[438,779,99,107],[433,765,119,123],[148,756,74,80],[351,637,95,98]],["b1",[1068,552,132,119],[1054,546,157,133],[667,637,99,89],[221,637,126,106]],["study",[624,156,62,157],[609,142,94,176],[810,403,46,118],[580,403,75,141]],["b3",[816,241,110,90],[802,227,131,111],[226,756,82,68],[770,637,105,89]],["b2",[345,416,117,131],[335,411,135,144],[450,637,88,98],[0,637,108,115]],["dress",[455,264,54,83],[439,257,80,104],[312,756,40,62],[80,756,64,83]]]},"terrace3":{"W":1440,"H":1037,"w":900,"h":2099,"i":[["fl1",[382,424,914,551],[386,451,900,497],[0,0,686,413],[0,417,720,398]],["fl2",[284,182,686,410],[287,176,679,401],[0,1541,514,308],[0,1216,543,321]],["kit",[832,356,446,204],[816,349,466,216],[0,1853,334,153],[518,1541,373,173]],["stair",[564,406,343,497],[559,401,353,491],[286,819,257,373],[0,819,282,393]],["wine",[644,484,124,121],[630,469,154,141],[744,1853,93,91],[338,1853,123,113]],["b1",[1068,552,132,119],[1110,546,101,119],[0,2010,99,89],[659,1853,81,95]],["b3",[816,241,110,90],[811,227,127,109],[209,2010,82,68],[103,2010,102,87]],["b2",[345,416,117,131],[345,411,122,139],[567,1853,88,98],[465,1853,98,111]],["lamp",[715,610,64,47],[710,619,75,44],[295,2010,48,35],[347,2010,60,35]]]},"villa1":{"W":1440,"H":950,"w":900,"h":240,"i":[["w2",[1018,513,124,96],[1004,503,152,111],[209,151,93,72],[0,151,122,89]],["wetk",[446,145,116,138],[430,132,145,165],[523,0,87,104],[86,0,116,132]],["dryk",[242,115,71,155],[227,101,102,184],[466,0,53,116],[0,0,82,147]],["w1",[438,485,55,134],[424,470,85,159],[696,0,41,100],[332,0,68,127]],["w3",[1065,580,69,85],[1050,576,99,96],[306,151,52,64],[126,151,79,77]],["w4",[1109,619,51,136],[1103,604,72,158],[614,0,38,102],[404,0,58,126]],["w5",[988,259,47,134],[973,244,70,164],[741,0,35,100],[272,0,56,131]],["w6",[1145,283,48,135],[1130,268,78,165],[656,0,36,101],[206,0,62,132]]]},"villa2":{"W":1440,"H":950,"w":900,"h":520,"i":[["ext",[446,50,184,233],[411,43,261,265],[0,266,138,175],[662,0,209,212]],["awn",[26,518,400,295],[0,491,443,328],[358,0,300,221],[0,0,354,262]],["study",[989,375,105,103],[976,361,133,123],[800,266,79,77],[412,266,106,98]],["tv",[120,380,73,164],[106,370,102,180],[228,266,55,123],[142,266,82,144]],["side",[401,265,85,83],[397,257,106,100],[654,445,64,62],[711,266,85,80]],["foyer",[352,516,44,108],[347,511,55,118],[674,266,33,81],[522,266,44,94]],["b1",[589,409,101,96],[574,394,120,90],[203,445,76,72],[283,445,96,72]],["b3",[1207,526,109,98],[1194,511,134,88],[117,445,82,74],[383,445,107,70]],["b4",[1043,255,123,92],[1033,248,141,94],[494,445,92,69],[0,445,113,75]],["b2",[986,618,133,112],[979,613,151,124],[570,266,100,84],[287,266,121,99]],["dress",[849,504,53,66],[843,496,75,81],[722,445,40,50],[590,445,60,65]]]},"villa3":{"W":1440,"H":950,"w":900,"h":2231,"i":[["fl2",[737,265,610,547],[737,258,615,533],[0,1298,458,410],[0,441,492,426]],["fl1",[121,119,642,564],[127,126,633,546],[0,871,482,423],[0,0,506,437]],["kit",[242,65,347,218],[234,58,371,229],[0,1899,260,164],[462,1298,297,183]],["stair",[532,371,787,218],[527,366,803,229],[264,1899,590,164],[0,1712,642,183]],["wine",[393,266,101,87],[388,261,112,98],[696,2067,76,65],[222,2067,90,78]],["b1",[589,409,101,96],[584,403,108,78],[402,2067,76,72],[0,2169,86,62]],["b3",[1207,526,109,98],[1203,520,125,79],[316,2067,82,74],[776,2067,100,63]],["b4",[1043,255,123,92],[1033,247,142,89],[600,2067,92,69],[482,2067,114,71]],["b2",[986,618,133,112],[981,613,143,122],[118,2067,100,84],[0,2067,114,98]],["lamp",[318,311,46,33],[313,320,56,30],[90,2169,34,25],[128,2169,45,24]]]}};
const S = { h: 1, p: 0, bf: false }, fmt = n => Math.round(n).toLocaleString('en-US'), src = n => IMG + n + '.webp?v=2';
const home = () => HOMES[S.h], pack = () => PACKS[S.p], G = () => home().id === 'condo' ? 'c' : 'l', shown = p => p.id === 's', rm = h => 'RM' + fmt(PRICE[h.id]);
const AR = { condo: '1440/1238', terrace: '1440/1037', villa: '1440/950' }, FL = { condo: [], terrace: [[14, 56], [27, 13]], villa: [[28, 4], [77, 19]] };
const keep = () => { try { localStorage.setItem('houzy-packages', JSON.stringify({ h: S.h, p: S.p })); } catch (e) { /* 无痕模式 */ } };
let hit = '', at = '', lvl = 0, cur = 0, sn = 0, see = !('IntersectionObserver' in window), due = false, started = see;
// 网页不能替客人附图：点「上传平面图」时先写好一句，图在 WhatsApp 里发
const wa = plan => 'https://wa.me/' + WA + '?text=' + encodeURIComponent(T(TX.m1, { h: T(home().full), n: pack().n[0] }) + (shown(pack()) ? T(TX.m2, { p: rm(home()) }) : '') + T(plan ? TX.m3 : TX.m4));
// 换图：新图叠在旧图上面淡入，完成后才拿掉旧图，不会闪
async function show(n, ms) {
  const id = ++sn, nw = $('i' + (1 - cur)), old = $('i' + cur); if (old.dataset.n === n) return;
  nw.dataset.n = n; nw.src = src(n); nw.alt = old.alt; if (nw.decode) await nw.decode().catch(() => {}); if (id !== sn) return;
  cur = 1 - cur; nw.style.zIndex = 1; old.style.zIndex = 0; nw.className = 'on';
  if (ms && nw.animate && old.dataset.n) await nw.animate([{ opacity: 0 }, { opacity: 1 }], { duration: ms }).finished.catch(() => {});
  if (id === sn) { old.className = ''; old.dataset.n = ''; }
}
const fx = FX({ mdl: $('mdl'), fx: $('fx'), url: src, show });
const slamNow = () => { const e = $('deal'); e.classList.remove('slam'); void e.offsetWidth; e.classList.add('slam'); };
const slam = () => { if (see) slamNow(); else due = true; };
const busy = v => { if (v) $('deal').classList.remove('slam'); $('stage').classList.toggle('busy', v); $('deal').classList.toggle('wait', v); };
const seen = () => { const r = $('mdl').getBoundingClientRect(); return r.bottom > r.height * .25 && r.top < innerHeight * .9; };
// 模型跟着房型和套餐走。mv = true：先掉落，价钱等落完才砸
function stage(mv) {
  const h = home(), p = pack(), to = S.bf ? 0 : p.lv, k = h.id + to, alt = T(h.full) + sep() + (S.bf ? T(TX.th) : p.n[0]);
  $('stage').style.setProperty('--ar', AR[h.id]); $('i0').alt = $('i1').alt = alt; $('im').setAttribute('aria-label', T(TX.big) + alt);
  $('bfb').textContent = T(S.bf ? TX.fin : TX.bef); $('bfb').setAttribute('aria-pressed', S.bf);
  $('cap').textContent = T(h.n) + sep() + T(h.ex) + sep() + (S.bf ? T(TX.th) : p.n[0] + ' ' + T(TX.ill1));
  $('fls2').innerHTML = FL[h.id].map((q, i) => `<span class="fl" style="left:${q[0]}%;top:${q[1]}%">${T(i ? TX.f1 : TX.f0)}</span>`).join('');
  if (!started) return; // 还没滑到这一段：先不动，也不下载大图
  if (k !== at) {
    const same = at && at.startsWith(h.id), from = same ? lvl : Math.max(0, to - 1), end = () => { busy(false); if (mv) slam(); }; at = k; lvl = to;
    if (!seen() || (S.bf && !same)) { fx.clear(); show(k, 200); end(); }
    else { busy(!still()); if (!mv) $('deal').classList.remove('wait'); fx.go(h.id, from, to, end); }
  } else if (mv && !$('deal').classList.contains('wait')) slam();
}
function rooms() {
  const rs = ROOMS.filter(r => (!r.h || r.h === G() || r.h === home().id[0]) && (r.a[S.p] || !r.o)), k = S.p + lang + home().id, box = $('rooms');
  $('rl').textContent = T(TX.rl) + rs.map(r => T(r.n)).join(zh() ? '、' : ', ');
  if (box.dataset.k === k) return; box.textContent = ''; box.dataset.k = ''; if (!$('rd').open) return; box.dataset.k = k;
  box.innerHTML = rs.map((r, i) => { const a = r.a[S.p], t = T(r.n), cap = `<figcaption>${t}<span>${NB(T(r.t[S.p]))}</span></figcaption></figure>`, cmp = a && r.b;
    return `<figure class="rm${a && !i && rs.length % 2 ? ' w' : ''}" style="--x:${cmp ? 38 : 0}%"><div class="pic"><img src="${src(a || r.b)}" alt="${t}${sep()}${T(a ? TX.tf : TX.tu)}" loading="lazy">` + (cmp ? `<img class="bf" src="${src(r.b)}" alt="${t}${sep()}${T(TX.th)}" loading="lazy"><input type="range" min="0" max="100" value="38" aria-label="${t}${sep()}${T(TX.rs)}"><span class="bar2"></span><span class="tg a">${T(TX.th)}</span><span class="tg z">${T(TX.tf)}</span>` : a ? '' : `<span class="tg a">${T(TX.tu)}</span>`) + '</div>' + cap; }).join('');
}
function draw() {
  lang = document.documentElement.lang; if (!/^(zh-CN|zh-TW|ms|th)$/.test(lang)) lang = 'en';
  document.querySelectorAll('#packages [data-hp]').forEach(e => { e.textContent = T(TX[e.dataset.hp]); });
  const h = home(), p = pack(), g = G();
  $('homes').innerHTML = HOMES.map((x, i) => `<button type="button" data-h="${i}" aria-pressed="${i === S.h}">${T(x.n)}</button>`).join('');
  $('packs').innerHTML = PACKS.map((x, i) => `<button type="button" class="pk" data-p="${i}" aria-pressed="${i === S.p}"><b>${x.n[0]}</b><span>${T(x.k)}</span></button>`).join('');
  $('tag').textContent = T(p.s[g]); $('price').className = $('base').className = shown(p) ? '' : 'ask';
  $('price').innerHTML = shown(p) ? T(TX.from, { p: '<b>' + rm(h) + '</b>' }) : T(HOOK);
  $('base').textContent = shown(p) ? T(TX.base, { a: fmt(h.area), h: S.h < 2 ? T(h.n).toLowerCase() : T(h.n), x: T(h.ex) }) : T(ASK[p.id][g]);
  $('rh').textContent = T(TX.rh, { n: p.n[0] }); $('ih').textContent = T(TX.ih, { n: p.n[0] });
  const v = { e: h.ext, w: h.aw };
  $('inc').innerHTML = (p.inc[h.id[0]] || p.inc[g]).map(([n, l, r]) => `<div class="ig"><div class="ih"><h4>${T(n)}</h4>${l ? '<span class="pl">' + l.split(' ').map(k => LOGO[k]()).join('') + '</span>' : ''}</div><ul>` + r.map(([a, m, ...z]) => (a[0] === n[0] ? [m, 0, ...z] : [a, m, ...z])).map(([a, m, ...z]) => `<li><span class="nm">${T(a, v)}</span>${m ? `<span class="mt">${NB(T(m))}</span>` : ''}${z.length ? '<span class="sz">' + z.map(x => `<span>${T(x, v)}</span>`).join(lang === 'th' ? ' ' : sep()) + '</span>' : ''}</li>`).join('') + '</ul></div>').join('');
  $('exc').innerHTML = p.no[g].concat(NOT).map(x => `<li>${T(x)}</li>`).join('');
  $('know').textContent = T(h.know); $('wa2').href = $('wa3').href = wa(); $('planb').href = wa(true);
  rooms(); const k = S.h + '_' + S.p, mv = k !== hit; if (started) hit = k; stage(mv);
}
const pick = (box, key, f) => { $(box).onclick = e => { const b = e.target.closest('button'); if (!b) return; f(+b.dataset[key]); started = true; draw(); keep(); $(box).children[+b.dataset[key]].focus({ preventScroll: true }); }; };
pick('homes', 'h', i => { S.h = i; setTimeout(warm, 900); }); pick('packs', 'p', i => { S.p = i; S.bf = false; });
$('rd').ontoggle = rooms; $('less').onclick = () => { $('rd').open = false; $('rd').scrollIntoView({ block: 'center' }); $('rd').firstElementChild.focus({ preventScroll: true }); };
$('rooms').oninput = e => { if (e.target.type === 'range') e.target.closest('.rm').style.setProperty('--x', e.target.value + '%'); };
$('bfb').onclick = () => { S.bf = !S.bf; started = true; stage(); };
$('im').onclick = () => { $('zi').src = src(home().id + (S.bf ? 0 : pack().lv)); $('zi').alt = $('i' + cur).alt; if ($('zoom').showModal) $('zoom').showModal(); }; $('zx').onclick = () => $('zoom').close();
function warm() { const id = home().id; [0, 1, 2, 3].forEach(v => { fx.load(id + v); if (v) fx.load(id + v + 'd'); }); } // 先备好这个房型的图，选套餐时马上能掉
try { const o = JSON.parse(localStorage.getItem('houzy-packages')); if (o && HOMES[o.h] && PACKS[o.p]) { S.h = o.h; S.p = o.p; } } catch (e) { /* 用默认 */ }
draw();
new MutationObserver(draw).observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });
if (!see) {
  // 快滑到时先下载；看得到房子时才开始掉落
  const near = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) { near.disconnect(); const h = home().id, v = pack().lv; if (!started) show(h + (v - 1), 0); warm(); } }, { rootMargin: '900px 0px' }); near.observe($('mdl'));
  const first = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) { first.disconnect(); if (!started) { started = true; draw(); } } }, { threshold: .45 }); first.observe($('mdl')); first.observe($('pz'));
  new IntersectionObserver(es => { es.forEach(e => { see = e.isIntersecting; }); if (see && due) { due = false; slamNow(); } }, { threshold: .6 }).observe($('pz'));
}
})();

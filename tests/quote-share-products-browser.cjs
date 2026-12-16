// 为什么：只卖产品（如橱柜）的报价发给客户时，预览页不能按「工序」显示装修明细，要显示产品清单（中英文）；
// 有硬装的整装报价照旧按空间 / 工序显示。用户 2026-12-15 要求。
// 用法：node tests/quote-share-products-browser.cjs "$PWD"
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'/Users/xieting/.npm/_npx/9833c18b2d85bc59/node_modules/playwright');
const path=require('path'),fs=require('fs'),root=process.argv[2];
(async()=>{const b=await chromium.launch({channel:'chrome'});const p=await b.newPage();let ok=0,fail=0;const chk=(n,c,x='')=>{console.log((c?'PASS ':'FAIL ')+n+(c?'':' '+x));c?ok++:fail++;};
const errors=[];p.on('pageerror',e=>errors.push(e.message));
await p.addInitScript(()=>{try{sessionStorage.clear();}catch(e){}});
// 图文说明页的检查：线上已关掉（SHOW_GUIDE=false，用户 2026-12-16），测试里打开它以保证代码还能用；另外单独检查线上版没有
let guideOn=true;
await p.route('**/*',r=>{const u=new URL(r.request().url());if(u.hostname!=='houzyhome.com')return /supabase\.co$/.test(u.hostname)?r.abort():r.continue();const f=path.join(root,decodeURIComponent(u.pathname));if(!fs.existsSync(f))return r.fulfill({status:404,body:''});let body=fs.readFileSync(f,'utf8');if(guideOn&&f.endsWith('quote-share.html'))body=body.replace('const SHOW_GUIDE = false;','const SHOW_GUIDE = true;');r.fulfill({body,contentType:f.endsWith('.html')?'text/html':'application/javascript'});});
// 1) 用报价器里真正的 sharePlan 生成方案数据
await p.goto('https://houzyhome.com/portal/quote-v2.html');await p.waitForFunction(()=>window.QV2);
const src=fs.readFileSync(root+'/portal/quote-v2.html','utf8'),a=src.indexOf('  function sharePlan(id) {'),e=src.indexOf('\n  }\n',a)+4;
const fn=src.slice(a,e);
const make=(extras,settings)=>p.evaluate(([fn,extras,settings])=>{const Q=window.QV2,{PACKS,HOUSE_ITEMS,PRICE,STAGES}=Q,discRows=T=>window.__qv2.discRows(T);
  const P={houseType:'',rooms:[],house:{},prices:{},priceOverrideBookAt:{},pricebookAppliedAt:'',info:{name:'',phone:'',address:''},discount:0,design:true,plans:[{id:'A',name:'方案 A',specs:{},roomSpecs:{}}],planId:'A',quoteMode:'estimate',mig:{shower:1},settings,extras};
  return eval('('+fn.trim().replace(/^function sharePlan/,'function')+')')('A');},[fn,extras,settings]);
const x=(name,unit,stage,qty,price)=>({name,unit,stage,qty,price,cost:0});
const kitchen=[x('地柜 Base Cabinet','延尺','custom',12,580),x('台面','延尺','custom',12,230),x('整体高柜','平方尺','custom',70,180)];
const prod=await make(kitchen,{mgmtRate:0,pay:[['签约定金',50],['安装前',40],['完工',10]]});
chk('product-only plan carries a product list (auto site fees do not turn it into a renovation)',Array.isArray(prod.products)&&prod.products.slice(0,3).map(y=>y.name).join()==='地柜 Base Cabinet,台面,整体高柜',JSON.stringify(prod.products));
chk('product amounts add up to the quote total',prod.products.reduce((t,y)=>t+y.amount,0)===prod.total&&prod.products.slice(0,3).reduce((t,y)=>t+y.amount,0)===6960+2760+12600,prod.total);
chk('product line keeps qty, unit and unit price',prod.products[2].qty===70&&prod.products[2].unit==='平方尺'&&prod.products[2].price===180,JSON.stringify(prod.products[2]));
const withMgmt=await make(kitchen,{});chk('fees are spread into product amounts so they still add up',withMgmt.products.reduce((t,y)=>t+y.amount,0)===withMgmt.total&&withMgmt.total>22320,withMgmt.total);
const reno=await make([...kitchen,x('铺地砖','平方尺','tile',200,12)],{});
const areas=await make([x('地柜 Base Cabinet｜湿厨房Layout 1','延尺','custom',12,580),x('吊柜 Wall Cabinet｜湿厨房 Layout 1','延尺','custom',16,850),x('地柜 Base Cabinet｜干厨房 Layout 2','延尺','custom',8,580),x('衣柜｜主卧','平方尺','custom',72,150),x('鞋柜｜玄关','延尺','custom',4,450),x('浴室柜｜主浴','套','custom',1,1800),x('电视柜｜客厅','延尺','custom',8,480),x('吧台（含柜体和台面）｜客厅','延尺','custom',6,600)],{mgmtRate:0,pay:[['签约定金',100]]});
chk('a quote with hard renovation work has no product list',!reno.products&&reno.stages.length>0);
// 2) 客户预览页
const show=async(payload)=>{await p.evaluate(()=>localStorage.removeItem('houzy_client_lang')).catch(()=>{});await p.unroute('**/rest/v1/rpc/quote_share_open').catch(()=>{});
  await p.route('**/rest/v1/rpc/quote_share_open',r=>r.fulfill({contentType:'application/json',body:JSON.stringify({status:'ok',customer_name:'Kish',phone_mask:'****7628',expires_at:'2027-01-15T00:00:00Z',payload})}));
  await p.goto('https://houzyhome.com/portal/quote-share.html?s=430943ea-2e98-4e59-9fe1-43d4eb10df20&t=f9bb9d0b-96bc-4ca8-9442-72a475d8c54f');
  await p.fill('#code','7628');await p.click('#f button');await p.waitForSelector('.total');return p.textContent('#app');};
prod.products=prod.products.map(y=>({...y,name_en:/[A-Za-z]{3}/.test(y.name)?'':({台面:'Countertop',整体高柜:'Full-height tall cabinet'})[y.name],unit_en:({延尺:'linear ft',平方尺:'sq ft'})[y.unit]}));
// 图文说明单独一页（用户 2026-12-15）：报价页只放一个按钮，点开是新一页，返回回到报价
const openGuide=async()=>{await p.click('[data-guide]');await p.waitForSelector('.vi-row');return p.textContent('#app');};
const closeGuide=async()=>{await p.click('[data-back]');await p.waitForSelector('[data-guide]');};
guideOn=false;{const t0=await show({lang:'zh',houseType:'',plans:[prod]});chk('customer page no longer offers the visual guide (only quote + total)',!t0.includes('图文说明')&&(await p.locator('[data-guide]').count())===0&&t0.includes('总价'),t0.slice(0,200));}guideOn=true;
let t=await show({lang:'zh',houseType:'',plans:[prod]});
chk('product quote shows a bilingual product table',t.includes('产品Item')&&t.includes('单价Unit price'),t.slice(0,300));
chk('quote page has only a button for the visual guide, not the drawings',(await p.locator('.vi-row').count())===0&&(await p.locator('.pl-fig').count())===0&&t.includes('打开图文说明'));
chk('no 按工序看 / 按空间看 tabs on a product quote',!t.includes('按工序看')&&!t.includes('按空间看'));
chk('product quote is called 产品报价, not 装修方案, and no design fee wording',t.includes('产品报价')&&!t.includes('装修方案')&&!t.includes('设计、施工管理'));
chk('page header says 产品报价',(await p.textContent('#hsub')).includes('产品报价'));
chk('payment schedule still shown',t.includes('安装前')&&t.includes('RM '+prod.pay[1].amt.toLocaleString('en-MY')),t);
let tg=await openGuide();
chk('guide page: no quote table, no payment, has a way back',(await p.locator('.pl-table').count())===0&&!tg.includes('付款安排')&&(await p.locator('[data-back]').count())>0);
// 客户看不懂（2026-12-15）：示意图 + 编号 + 白话说明
chk('kitchen diagram shown in the guide',await p.locator('.pl-fig svg').count()===1&&tg.includes('延尺 = 沿墙量的长度'));
chk('each cabinet row has the number that matches the diagram',(await p.locator('.vi-row .pl-no').allInnerTexts()).slice(0,3).join()==='1,3,4',JSON.stringify(await p.locator('.vi-row .pl-no').allInnerTexts()));
chk('rows explain how the quantity is measured',tg.includes('落地的下柜，沿墙总长 12 尺')&&tg.includes('Floor-standing lower cabinets, 12 ft long along the wall')&&tg.includes('按柜子正面面积（宽 × 高）算，共 70 平方尺'),tg);
chk('product names in Chinese and English',tg.includes('台面')&&tg.includes('Countertop')&&tg.includes('Full-height tall cabinet')&&tg.includes('地柜 Base Cabinet'));
await p.goBack();await p.waitForSelector('[data-guide]');chk('phone back gesture (browser back) returns to the quote',(await p.locator('.pl-table').count())===1);
await p.screenshot({path:path.join(root,'output','quote-share-products.png'),fullPage:true}).catch(()=>{});
await p.click('#lang-toggle');const te=await p.textContent('#app');chk('English view: English only, no Chinese names',te.includes('product quotation')&&te.includes('Open visual guide')&&te.includes('Countertop')&&!te.includes('台面')&&!te.includes('By work stage'),te);
chk('English view: unit written once (not "linear ft linear ft")',te.includes('12 linear ft')&&!/linear ft\s*linear ft/.test(te)&&!/sq ft\s*sq ft/.test(te),te);
const teg=await openGuide();chk('English guide: diagram and explanations in English',teg.includes('Linear ft = length along the wall')&&teg.includes('Floor-standing lower cabinets, 12 ft long along the wall')&&!teg.includes('台面'));
await p.screenshot({path:path.join(root,'output','quote-share-products-en.png'),fullPage:true}).catch(()=>{});
await closeGuide();
// 手机：价格不能挤出屏幕（客户 2026-12-15 看不到右边的数量和金额）
await p.setViewportSize({width:390,height:844});await p.waitForTimeout(200);
chk('phone: each row shows qty × unit price = amount without sideways scrolling',(await p.locator('.pl-m').first().isVisible())&&(await p.locator('.pl-m').first().innerText()).includes('= RM')&&(await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth))<=1);
await p.setViewportSize({width:1280,height:720});
t=await show({lang:'zh',houseType:'双层排屋',plans:[reno]});
chk('renovation header still says 装修方案',(await p.textContent('#hsub')).includes('装修方案'));
chk('renovation quote keeps 按空间看 / 按工序看',t.includes('按工序看')&&t.includes('按空间看')&&!t.includes('产品清单'));
// 复杂报价（用户 2026-12-15）：有硬装也列定制柜；按区域分组；衣柜/浴室柜/鞋柜/电视柜各有示意图
chk('renovation quote also carries its custom cabinets as a list (tiles are not in it)',Array.isArray(reno.goods)&&reno.goods.map(y=>y.name).join()==='地柜 Base Cabinet,台面,整体高柜',JSON.stringify(reno.goods));
chk('custom list keeps qty and unit, with fees spread into the amount',reno.goods[0].qty===12&&reno.goods[0].unit==='延尺'&&reno.goods[0].amount>6960&&reno.goods.reduce((t,y)=>t+y.amount,0)<reno.total,JSON.stringify(reno.goods[0]));
chk('renovation page offers the visual guide, said to be inside the total',t.includes('打开图文说明')&&t.includes('金额已经包含在总价里'),t.slice(-900));
tg=await openGuide();
chk('renovation guide explains the cabinets with qty × unit price (the quote has none)',tg.includes('落地的下柜，沿墙总长 12 尺')&&(await p.locator('.vi-calc').first().innerText()).includes('× RM'));
await closeGuide();await p.click('[data-v=stage]');chk('visual guide button also under the work-stage view',(await p.textContent('#app')).includes('打开图文说明'));
chk('each product knows its area from the part after ｜',areas.products[3].space==='主卧'&&areas.products[0].space==='湿厨房Layout 1',JSON.stringify(areas.products.map(y=>y.space)));
t=await show({lang:'zh',houseType:'',plans:[areas]});
// 三层（用户 2026-12-15）：1 原来的报价 → 2 图文说明 → 3 总价在最下面
const order=['报价明细','图文说明','总价'].map(k=>t.indexOf(k));
chk('page is in three layers: quotation, visual guide, then the total at the bottom',order.every(i=>i>=0)&&order[0]<order[1]&&order[1]<order[2]&&t.indexOf('RM '+areas.total.toLocaleString('en-MY'))>order[2],JSON.stringify(order));
chk('layer 1 table lists every item with its price',(await p.locator('.pl-table tbody tr').count())===areas.products.length);
chk('guide button says how many areas and items',t.includes('7 个区域 · '+areas.products.length+' 项'),t);
tg=await openGuide();
const heads=await p.locator('.pl-grp-h').allInnerTexts();
chk('grouped by area (auto site fees under 全屋); "湿厨房Layout 1" and "湿厨房 Layout 1" are the same area',heads.filter(h=>h.startsWith('湿厨房')).length===1&&heads.length===7&&heads[6].startsWith('全屋'),JSON.stringify(heads));
chk('product guide does not repeat prices (they are in the quote)',!(await p.locator('.vi-calc').first().innerText()).includes('RM'));
chk('area name is not repeated in each row name',!(await p.locator('.pl-grp .vi-name').first().innerText()).includes('湿厨房'));
const caps=(await p.locator('.pl-kfig').allInnerTexts()).join('|');
chk('wardrobe, shoe cabinet, vanity and TV cabinet each get a diagram',(await p.locator('.pl-kfig').count())===4&&caps.includes('衣柜按柜子正面面积')&&caps.includes('鞋柜')&&caps.includes('浴室柜')&&caps.includes('电视柜'),caps);
chk('bar counter is not numbered as a kitchen countertop',!(await p.locator('.vi-row',{hasText:'吧台'}).locator('.pl-no').count()));
t=await show({lang:'zh',houseType:'',plans:[prod]});await openGuide();chk('a list with one area is not split into groups',(await p.locator('.pl-grp').count())===0);
// 赠送项（用户 2026-12-15）：客户页不写价钱，写「赠送」和价值
{const pr2=JSON.parse(JSON.stringify(prod));pr2.products[1]={...pr2.products[1],gift:true,giftValue:2760,amount:0,price:0};
 const tg=await show({lang:'zh',houseType:'',plans:[pr2]});chk('product quote shows 赠送 and its value instead of RM 0',tg.includes('赠送')&&tg.includes('价值 RM 2,760'),tg.slice(0,500));
 const rn2=JSON.parse(JSON.stringify(reno));rn2.stages[0].items[0]={...rn2.stages[0].items[0],gift:true,giftValue:999,price:0};
 await show({lang:'zh',houseType:'双层排屋',plans:[rn2]});await p.click('[data-v="stage"]');const ts=await p.textContent('#app');
 chk('renovation 按工序看 shows 赠送 for a gifted item',ts.includes('赠送')&&ts.includes('价值 RM 999'));
 const te=await show({lang:'en',houseType:'',plans:[pr2]});chk('English page says Free',te.includes('Free'));}
// 切 English：房间名、项目名、组名也要是英文（用户 2026-12-16）；登录前点的语言打开后不能被改回
{const te=await show({lang:'en',houseType:'双层排屋',plans:[reno]});const cjk=async sel=>(await p.locator(sel).allTextContents()).filter(x=>/[㐀-鿿]/.test(x));
 chk('English 按空间看: space names and items have no Chinese',(await cjk('.space-head span:first-child')).length===0&&(await cjk('.items span')).length===0,JSON.stringify([await cjk('.space-head span:first-child'),await cjk('.items span')]));
 await p.click('[data-v="stage"]');chk('English 按工序看: stage and item names have no Chinese (staff-typed custom names aside)',(await cjk('.space-head span:first-child')).length===0&&(await cjk('.line > span:first-child')).filter(x=>!x.startsWith('铺地砖')).length===0,JSON.stringify(await cjk('.line > span:first-child')));
 await p.unroute('**/rest/v1/rpc/quote_share_open').catch(()=>{});await p.route('**/rest/v1/rpc/quote_share_open',r=>r.fulfill({contentType:'application/json',body:JSON.stringify({status:'ok',customer_name:'Kish',phone_mask:'****7628',expires_at:'2027-01-15T00:00:00Z',payload:{lang:'zh',houseType:'',plans:[reno]}})}));
 await p.evaluate(()=>localStorage.removeItem('houzy_client_lang'));await p.goto('https://houzyhome.com/portal/quote-share.html?s=430943ea-2e98-4e59-9fe1-43d4eb10df20&t=f9bb9d0b-96bc-4ca8-9442-72a475d8c54f');if((await p.textContent('#lang-toggle')).trim()==='English')await p.click('#lang-toggle');await p.fill('#code','7628');await p.click('#f button');await p.waitForSelector('.total');
 {const tt=await p.textContent('#app');chk('English chosen before opening stays English after opening',tt.includes('Total')&&!tt.includes('总价'),tt.slice(0,200));}}
// 总价：先算钱再讲送了什么（用户 2026-12-16）—— 合计以上只放真正减的；设计费赠送、赠送项目放总价下面写「价值」；最后共为您节省 = 折扣 + 赠送
// 旧链接里「设计费赠送」还在 offs 里：也要当赠送显示，原价不能把它算进去，免得客户验算对不上
{const rd=JSON.parse(JSON.stringify(reno));rd.offs=[{name:'分组优惠',amount:2000},{name:'设计费赠送',amount:1000}];rd.giftValue=500;
 const tz=await show({lang:'zh',houseType:'双层排屋',plans:[rd]});
 chk('原价 = 总价 + 真正的折扣（不含设计费赠送），客户自己能算对',tz.includes('原价')&&tz.includes('RM '+(rd.total+2000).toLocaleString('en-US'))&&tz.includes('分组优惠')&&tz.includes('− RM 2,000')&&!tz.includes('− RM 1,000'),tz.slice(tz.indexOf('原价')-20,tz.indexOf('原价')+400));
 chk('设计费和赠送项目放在总价下面的「额外赠送」里写价值，并给出共为您节省 = 折扣 + 赠送',tz.indexOf('额外赠送')>tz.indexOf('优惠后总价')&&/设计费\s*价值 RM 1,000/.test(tz)&&/赠送项目\s*价值 RM 500/.test(tz)&&tz.includes('共为您节省')&&tz.includes('折扣 RM 2,000 + 赠送 RM 1,500')&&tz.includes('RM 3,500'));
 const tn=await show({lang:'zh',houseType:'双层排屋',plans:[reno]});chk('no discount, no gift → no 原价 / 赠送 box',!tn.includes('原价')&&!tn.includes('额外赠送'));
 const rg=JSON.parse(JSON.stringify(reno));rg.designGiftValue=800;const tg=await show({lang:'zh',houseType:'双层排屋',plans:[rg]});chk('only design fee gift → no 原价 line, gift box shows it',!tg.includes('原价')&&/设计费\s*价值 RM 800/.test(tg)&&tg.includes('共为您节省'));
 const tE=await show({lang:'en',houseType:'双层排屋',plans:[rd]});chk('English: Original price / Included free / Total you save',tE.includes('Original price')&&tE.includes('Included free')&&tE.includes('Design fee')&&tE.includes('Total you save'));}
chk('no page errors',errors.length===0,errors.join(' | '));
console.log(ok+' pass, '+fail+' fail');await b.close();process.exit(fail?1:0);})();

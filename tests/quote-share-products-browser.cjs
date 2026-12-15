// 为什么：只卖产品（如橱柜）的报价发给客户时，预览页不能按「工序」显示装修明细，要显示产品清单（中英文）；
// 有硬装的整装报价照旧按空间 / 工序显示。用户 2026-12-15 要求。
// 用法：node tests/quote-share-products-browser.cjs "$PWD"
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'/Users/xieting/.npm/_npx/9833c18b2d85bc59/node_modules/playwright');
const path=require('path'),fs=require('fs'),root=process.argv[2];
(async()=>{const b=await chromium.launch({channel:'chrome'});const p=await b.newPage();let ok=0,fail=0;const chk=(n,c,x='')=>{console.log((c?'PASS ':'FAIL ')+n+(c?'':' '+x));c?ok++:fail++;};
const errors=[];p.on('pageerror',e=>errors.push(e.message));
await p.addInitScript(()=>{try{sessionStorage.clear();}catch(e){}});
await p.route('**/*',r=>{const u=new URL(r.request().url());if(u.hostname!=='houzyhome.com')return /supabase\.co$/.test(u.hostname)?r.abort():r.continue();const f=path.join(root,decodeURIComponent(u.pathname));if(!fs.existsSync(f))return r.fulfill({status:404,body:''});r.fulfill({body:fs.readFileSync(f),contentType:f.endsWith('.html')?'text/html':'application/javascript'});});
// 1) 用报价器里真正的 sharePlan 生成方案数据
await p.goto('https://houzyhome.com/portal/quote-v2.html');await p.waitForFunction(()=>window.QV2);
const src=fs.readFileSync(root+'/portal/quote-v2.html','utf8'),a=src.indexOf('  function sharePlan(id) {'),e=src.indexOf('\n  }\n',a)+4;
const fn=src.slice(a,e);
const make=(extras,settings)=>p.evaluate(([fn,extras,settings])=>{const Q=window.QV2,{PACKS,HOUSE_ITEMS,PRICE,STAGES}=Q;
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
chk('a quote with hard renovation work has no product list',!reno.products&&reno.stages.length>0);
// 2) 客户预览页
const show=async(payload)=>{await p.unroute('**/rest/v1/rpc/quote_share_open').catch(()=>{});
  await p.route('**/rest/v1/rpc/quote_share_open',r=>r.fulfill({contentType:'application/json',body:JSON.stringify({status:'ok',customer_name:'Kish',phone_mask:'****7628',expires_at:'2027-01-15T00:00:00Z',payload})}));
  await p.goto('https://houzyhome.com/portal/quote-share.html?s=430943ea-2e98-4e59-9fe1-43d4eb10df20&t=f9bb9d0b-96bc-4ca8-9442-72a475d8c54f');
  await p.fill('#code','7628');await p.click('#f button');await p.waitForSelector('.total');return p.textContent('#app');};
prod.products=prod.products.map(y=>({...y,name_en:/[A-Za-z]{3}/.test(y.name)?'':({台面:'Countertop',整体高柜:'Full-height tall cabinet'})[y.name],unit_en:({延尺:'linear ft',平方尺:'sq ft'})[y.unit]}));
let t=await show({lang:'zh',houseType:'',plans:[prod]});
chk('product quote shows a bilingual product list',t.includes('产品清单Product list')&&t.includes('产品Item')&&t.includes('单价Unit price'),t.slice(0,300));
// 客户看不懂（2026-12-15）：示意图 + 编号 + 白话说明
chk('kitchen diagram shown above the list',await p.locator('.pl-fig svg').count()===1&&t.includes('延尺 = 沿墙量的长度'));
chk('each cabinet row has the number that matches the diagram',(await p.locator('tbody .pl-no').allInnerTexts()).slice(0,3).join()==='1,3,4',JSON.stringify(await p.locator('tbody .pl-no').allInnerTexts()));
chk('rows explain how the quantity is measured',t.includes('落地的下柜，沿墙总长 12 尺')&&t.includes('Floor-standing lower cabinets, 12 ft long along the wall')&&t.includes('按柜子正面面积（宽 × 高）算，共 70 平方尺'),t);
chk('product names in Chinese and English',t.includes('台面')&&t.includes('Countertop')&&t.includes('Full-height tall cabinet')&&t.includes('地柜 Base Cabinet'));
chk('no 按工序看 / 按空间看 tabs on a product quote',!t.includes('按工序看')&&!t.includes('按空间看'));
chk('product quote is called 产品报价, not 装修方案, and no design fee wording',t.includes('产品报价')&&!t.includes('装修方案')&&!t.includes('设计、施工管理'));
chk('page header says 产品报价',(await p.textContent('#hsub')).includes('产品报价'));
chk('payment schedule still shown',t.includes('安装前')&&t.includes('RM '+prod.pay[1].amt.toLocaleString('en-MY')),t);
await p.screenshot({path:path.join(root,'output','quote-share-products.png'),fullPage:true}).catch(()=>{});
await p.click('#lang-toggle');const te=await p.textContent('#app');chk('English view: English only, no Chinese names',te.includes('product quotation')&&te.includes('Product list')&&te.includes('Countertop')&&!te.includes('台面')&&!te.includes('By work stage'),te.slice(0,400));
chk('English view: unit written once (not "linear ft linear ft")',te.includes('12 linear ft')&&!/linear ft\s*linear ft/.test(te)&&!/sq ft\s*sq ft/.test(te),te);
chk('English view: diagram and explanations in English',te.includes('Linear ft = length along the wall')&&te.includes('Floor-standing lower cabinets, 12 ft long along the wall'));
await p.screenshot({path:path.join(root,'output','quote-share-products-en.png'),fullPage:true}).catch(()=>{});
// 手机：价格不能挤出屏幕（客户 2026-12-15 看不到右边的数量和金额）
await p.setViewportSize({width:390,height:844});await p.waitForTimeout(200);
chk('phone: each row shows qty × unit price = amount without sideways scrolling',(await p.locator('.pl-m').first().isVisible())&&(await p.locator('.pl-m').first().innerText()).includes('= RM')&&(await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth))<=1);
await p.setViewportSize({width:1280,height:720});
t=await show({lang:'zh',houseType:'双层排屋',plans:[reno]});
chk('renovation header still says 装修方案',(await p.textContent('#hsub')).includes('装修方案'));
chk('renovation quote keeps 按空间看 / 按工序看',t.includes('按工序看')&&t.includes('按空间看')&&!t.includes('产品清单'));
chk('no page errors',errors.length===0,errors.join(' | '));
console.log(ok+' pass, '+fail+' fail');await b.close();process.exit(fail?1:0);})();

// 为什么：客厅也常做餐边柜；列表里没有的柜子要能自己起名字报价（用户 2026-12-15）。
// 名称要一路带到报价单和客户页，没填单价要提醒，不能变成 0 元。
// 用法：node tests/quote-v2-custom-cab-browser.cjs "$PWD"
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'/Users/xieting/.hermes/hermes-agent/node_modules/playwright');
const path=require('path'),fs=require('fs'),root=process.argv[2];
const Q=require(path.join(root,'portal/quote-v2-rules.js'));
let ok=0,fail=0;const chk=(n,c,x='')=>{console.log((c?'PASS ':'FAIL ')+n+(c?'':' '+x));c?ok++:fail++;};
chk('living room can choose 餐边柜',Q.ROOMS.living.packs.includes('sideboard'));
chk('renamable 定制柜 is offered in living, bedroom and kitchen',['living','master','bedroom','kitchen','dining'].every(t=>Q.ROOMS[t].packs.includes('custom_cab')));
(async()=>{const b=await chromium.launch({channel:'chrome'});const p=await b.newPage({viewport:{width:1100,height:800}});const errors=[];p.on('pageerror',e=>errors.push(e.message));
await p.route('**/*',r=>{const u=new URL(r.request().url());if(u.hostname!=='houzyhome.com')return r.abort();const f=path.join(root,decodeURIComponent(u.pathname));if(!fs.existsSync(f))return r.fulfill({status:404,body:''});r.fulfill({body:fs.readFileSync(f),contentType:f.endsWith('.html')?'text/html':f.endsWith('.css')?'text/css':'application/javascript'});});
await p.goto('https://houzyhome.com/portal/quote-v2.html');await p.waitForFunction(()=>window.QV2);
await p.evaluate(()=>{const Q=window.QV2,r=Q.newRoom('living',1,1);r.name='客厅';r.packs=['custom_cab'];localStorage.setItem('houzy-quote-v2',JSON.stringify({houseType:'terrace',rooms:[r],plans:[{id:'A',name:'方案 A',specs:{},roomSpecs:{}}],planId:'A',info:{name:'T',phone:'',address:''}}));});
await p.reload();await p.waitForFunction(()=>window.QV2);await p.click('[data-tab="room"]');await p.waitForSelector('[data-cabname]');
const red=()=>p.evaluate(()=>{const Q=window.QV2,P=JSON.parse(localStorage.getItem('houzy-quote-v2'));return Q.check?JSON.stringify(Q.check(P)):'';});
await p.fill('[data-cabname]','猫柜');await p.locator('[data-cabname]').blur();
const lines=()=>p.evaluate(()=>{const Q=window.QV2,P=Q.migrate(JSON.parse(localStorage.getItem('houzy-quote-v2')));return Q.buildLines(P,'A').filter(l=>l.code==='custom_item').map(l=>({name:l.name,qty:l.qty,unit:l.unit,unitName:l.unitName,total:l.total,stage:l.stage}));});
let L=await lines();chk('the name typed is the name on the quote',L.length===1&&L[0].name==='猫柜',JSON.stringify(L));
chk('priced by sq ft = width × height (default 4 × 7)',L[0].qty===28&&L[0].unitName==='平方尺',JSON.stringify(L));
const warn=await p.evaluate(()=>document.body.innerText.includes('猫柜请填写每平方尺单价'));
await p.click('[data-tab="quote"]');await p.waitForTimeout(200);const warnQ=await p.evaluate(()=>document.body.innerText.includes('猫柜请填写每平方尺单价'));
chk('no unit price yet: the quote warns instead of silently charging RM 0',warn||warnQ);
await p.click('[data-tab="room"]');await p.waitForSelector('input[data-pv="custom_cab"][data-pk="price"]');
await p.fill('input[data-pv="custom_cab"][data-pk="price"]','180');await p.locator('input[data-pv="custom_cab"][data-pk="price"]').blur();await p.waitForTimeout(200);
L=await lines();chk('with RM 180/sq ft the line is 28 × 180',L[0].unit===180&&L[0].total===5040,JSON.stringify(L));
chk('counts as a custom cabinet (shows in the customer cabinet list)',L[0].stage==='custom');
chk('name is kept after reload',await (async()=>{await p.reload();await p.waitForFunction(()=>window.QV2);await p.click('[data-tab="room"]');await p.waitForSelector('[data-cabname]');return (await p.inputValue('[data-cabname]'))==='猫柜';})());
// 一屋多套柜子（用户 2026-12-15）：卡片上复制，名称自动加 1，尺寸单价带过去，各自改互不影响
await p.click('[data-cabdup="custom_cab"]');await p.waitForSelector('[data-cabname="custom_cab2"]');
chk('copy adds a second cabinet named 猫柜 2 with the same size and price',(await p.inputValue('[data-cabname="custom_cab2"]'))==='猫柜 2'&&(await p.inputValue('input[data-pv="custom_cab2"][data-pk="price"]'))==='180');
await p.fill('[data-cabname="custom_cab2"]','衣柜1');await p.locator('[data-cabname="custom_cab2"]').blur();await p.click('[data-cabdup="custom_cab2"]');await p.waitForSelector('[data-cabname="custom_cab3"]');
chk('a name ending in a number counts up (衣柜1 → 衣柜2)',(await p.inputValue('[data-cabname="custom_cab3"]'))==='衣柜2');
await p.fill('input[data-pv="custom_cab3"][data-pk="w"]','10');await p.locator('input[data-pv="custom_cab3"][data-pk="w"]').blur();await p.waitForTimeout(150);
L=await lines();chk('three cabinets on the quote, each with its own name and size',L.map(x=>x.name).join()==='猫柜,衣柜1,衣柜2'&&L[2].qty===70&&L[0].qty===28,JSON.stringify(L));
chk('no page errors',errors.length===0,errors.join(' | '));
console.log(ok+' pass, '+fail+' fail');await b.close();process.exit(fail?1:0);})();

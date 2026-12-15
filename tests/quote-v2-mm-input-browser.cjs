// 为什么：现场量的是 mm，销售要自己换算尺很容易错（用户 2026-12-15）。每个尺/平方尺/cm 格子旁能直接填 mm：
// 长度 mm ÷ 304.8 = 尺；面积 长 mm × 宽 mm ÷ 92903.04 = 平方尺；cm 格 mm ÷ 10。价格照旧按尺/平方尺算。
// 用法：node tests/quote-v2-mm-input-browser.cjs "$PWD"
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'/Users/xieting/.hermes/hermes-agent/node_modules/playwright');
const path=require('path'),fs=require('fs'),root=process.argv[2];
let ok=0,fail=0;const chk=(n,c,x='')=>{console.log((c?'PASS ':'FAIL ')+n+(c?'':' '+x));c?ok++:fail++;};
(async()=>{const b=await chromium.launch({channel:'chrome'});const p=await b.newPage({viewport:{width:1100,height:900}});const errors=[];p.on('pageerror',e=>errors.push(e.message));
await p.route('**/*',r=>{const u=new URL(r.request().url());if(u.hostname!=='houzyhome.com')return r.abort();const f=path.join(root,decodeURIComponent(u.pathname));if(!fs.existsSync(f))return r.fulfill({status:404,body:''});r.fulfill({body:fs.readFileSync(f),contentType:f.endsWith('.html')?'text/html':f.endsWith('.css')?'text/css':'application/javascript'});});
await p.goto('https://houzyhome.com/portal/quote-v2.html');await p.waitForFunction(()=>window.QV2);
await p.evaluate(()=>{const Q=window.QV2,r=Q.newRoom('living',1,1);r.name='客厅';r.packs=['sideboard','floor','window_new'];r.windows=[{w:4,h:4}];localStorage.setItem('houzy-quote-v2',JSON.stringify({houseType:'terrace',rooms:[r],plans:[{id:'A',name:'方案 A',specs:{},roomSpecs:{}}],planId:'A',info:{name:'T',phone:'',address:''}}));});
const open=async()=>{await p.reload();await p.waitForFunction(()=>window.QV2);await p.click('[data-tab="room"]');await p.waitForSelector('.mmin');};
await open();
const mm=(sel)=>p.locator(`.fld:has(input[data-pv="sideboard"][data-pk="${sel}"]) .mmin`);
const ft=(sel)=>p.inputValue(`input[data-pv="sideboard"][data-pk="${sel}"]`);
await mm('w').fill('1800');await mm('w').blur();await mm('h').fill('900');await mm('h').blur();await p.waitForTimeout(200);
chk('sideboard width 1800 mm becomes 5.91 尺',(await ft('w'))==='5.91',await ft('w'));
chk('sideboard height 900 mm becomes 2.95 尺',(await ft('h'))==='2.95',await ft('h'));
const sq=await p.evaluate(()=>{const Q=window.QV2,P=Q.migrate(JSON.parse(localStorage.getItem('houzy-quote-v2')));return Q.buildLines(P,'A').find(l=>l.code==='sideboard')?.qty;});
chk('area is still width × height in sq ft (5.91 × 2.95)',Math.abs(sq-17.43)<0.01,sq);
const L=p.locator('.fld:has(input[data-rf="L"]) .mmin');await L.fill('6000');await L.blur();await p.waitForTimeout(150);
chk('room length 6000 mm becomes 19.69 尺',(await p.inputValue('input[data-rf="L"]'))==='19.69');
const fa=p.locator('.fld:has(input[data-pv="floor"][data-pk="floor"]) .mmin');
chk('an area field (平方尺) asks for length × width in mm',(await fa.count())===2);
await fa.nth(0).fill('3000');await fa.nth(0).blur();await p.waitForTimeout(100);await fa.nth(1).fill('4000');await fa.nth(1).blur();await p.waitForTimeout(150);
chk('3000 × 4000 mm becomes 129.17 平方尺',(await p.inputValue('input[data-pv="floor"][data-pk="floor"]'))==='129.17',await p.inputValue('input[data-pv="floor"][data-pk="floor"]'));
chk('window width also takes mm',(await p.locator('.fld:has(input[data-win="0"][data-wk="w"]) .mmin').count())===1);
await open();chk('mm typed is still shown after reopening',(await mm('w').inputValue())==='1800'&&(await fa.nth(0).inputValue())==='3000');
await p.click('button[data-stp="+0.5"][data-pv="sideboard"][data-pk="w"]').catch(async()=>{await p.locator('[data-pv="sideboard"][data-pk="w"][data-stp]').last().click();});await p.waitForTimeout(150);
chk('after changing 尺 directly, the old mm is no longer shown (no mismatch)',(await mm('w').inputValue())===''&&(await mm('h').inputValue())==='900');
// 真人操作：点第一个框打字，直接点第二个框接着打（中间整页会重画，焦点要留在第二个框）
await p.click('.fld:has(input[data-pv="sideboard"][data-pk="w"]) .mmin');await p.keyboard.press('Meta+A');await p.keyboard.type('2100');
await p.click('.fld:has(input[data-pv="sideboard"][data-pk="h"]) .mmin');await p.keyboard.press('Meta+A');await p.keyboard.type('1200');await p.waitForTimeout(150);
chk('click box to box and type: both convert (2100 → 6.89, 1200 → 3.94)',(await ft('w'))==='6.89'&&(await ft('h'))==='3.94',(await ft('w'))+' '+(await ft('h')));
chk('no page errors',errors.length===0,errors.join(' | '));
console.log(ok+' pass, '+fail+' fail');await b.close();process.exit(fail?1:0);})();

// 为什么：方案 A/B 要能在报价器里直接改名（用户 2026-12-16）；改过名的按钮前面保留「方案 A」，清空恢复。
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'/Users/xieting/.hermes/hermes-agent/node_modules/playwright');let ok=0,fail=0;const chk=(n,c,x='')=>{console.log((c?'PASS ':'FAIL ')+n+(c?'':' '+x));c?ok++:fail++;};const path=require('path'),fs=require('fs');const root=process.argv[2];
(async()=>{const b=await chromium.launch({channel:'chrome'});const p=await b.newPage({viewport:{width:700,height:900},deviceScaleFactor:2});const errors=[];p.on('pageerror',e=>errors.push(e.message));
await p.route('**/*',r=>{const u=new URL(r.request().url());if(u.hostname!=='houzyhome.com')return r.abort();const f=path.join(root,decodeURIComponent(u.pathname));if(!fs.existsSync(f))return r.fulfill({status:404,body:''});r.fulfill({body:fs.readFileSync(f),contentType:f.endsWith('.html')?'text/html':f.endsWith('.css')?'text/css':'application/javascript'});});
await p.goto('https://houzyhome.com/portal/quote-v2.html');await p.waitForFunction(()=>window.QV2);
await p.evaluate(()=>{const Q=window.QV2,r=Q.newRoom('kitchen',1,1);r.packs=['floor'];localStorage.setItem('houzy-quote-v2',JSON.stringify({houseType:'terrace',rooms:[r],plans:[{id:'A',name:'方案 A',specs:{},roomSpecs:{}},{id:'B',name:'方案 B',specs:{},roomSpecs:{}}],planId:'A',info:{name:'T',phone:'',address:''}}));});

await p.reload();await p.waitForFunction(()=>window.QV2);await p.click('[data-tab="quote"]');
const nm=()=>p.evaluate(()=>JSON.parse(localStorage.getItem('houzy-quote-v2')).plans.map(x=>x.name));
await p.click('[data-planrename]');await p.waitForSelector('input[data-planname="A"]');
await p.fill('input[data-planname="A"]','厨房及主人房扩建');await p.press('input[data-planname="A"]','Enter');await p.waitForTimeout(200);
chk('plan A renamed',(await nm())[0]==='厨房及主人房扩建');
chk('button shows 方案 A · new name',(await p.locator('[data-plan="A"]').first().textContent()).includes('方案 A · 厨房及主人房扩建'));
await p.click('[data-plan="B"]');await p.waitForTimeout(150);await p.click('[data-planrename]');await p.fill('input[data-planname="B"]','只做厨房');await p.press('input[data-planname="B"]','Enter');await p.waitForTimeout(200);
chk('plan B renamed on its own',JSON.stringify(await nm())===JSON.stringify(['厨房及主人房扩建','只做厨房']));
await p.click('[data-planrename]');await p.fill('input[data-planname="B"]','');await p.press('input[data-planname="B"]','Enter');await p.waitForTimeout(200);
chk('clearing the name gives back 方案 B',(await nm())[1]==='方案 B');
chk('no page errors',errors.length===0,errors.join(' | '));
console.log(ok+' pass, '+fail+' fail');await b.close();process.exit(fail?1:0);})();
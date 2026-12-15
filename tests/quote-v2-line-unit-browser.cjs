// 为什么：报价单上要能直接改某一行的单价（用户 2026-12-15）。以前改的是整份报价该项目的标准价，两套吊柜选材不同，改一套另一套跟着变、填的数也会变。
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'/Users/xieting/.hermes/hermes-agent/node_modules/playwright');
const path=require('path'),fs=require('fs'),root=process.argv[2];
const Q=require(path.join(root,'portal/quote-v2-rules.js'));
let ok=0,fail=0;const chk=(n,c,x='')=>{console.log((c?'PASS ':'FAIL ')+n+(c?'':' '+x));c?ok++:fail++;};
(async()=>{const b=await chromium.launch({channel:'chrome'});const p=await b.newPage({viewport:{width:1100,height:900}});const errors=[];p.on('pageerror',e=>errors.push(e.message));p.on('dialog',d=>d.accept());
await p.route('**/*',r=>{const u=new URL(r.request().url());if(u.hostname!=='houzyhome.com')return r.abort();const f=path.join(root,decodeURIComponent(u.pathname));if(!fs.existsSync(f))return r.fulfill({status:404,body:''});r.fulfill({body:fs.readFileSync(f),contentType:f.endsWith('.html')?'text/html':f.endsWith('.css')?'text/css':'application/javascript'});});
await p.goto('https://houzyhome.com/portal/quote-v2.html');await p.waitForFunction(()=>window.QV2);
// 两套吊柜选材不同（干厨房加五金灯带）：改一套的单价，另一套不能跟着变
await p.evaluate(()=>{const Q=window.QV2,r=Q.newRoom('kitchen',1,1);r.name='厨房';r.packs=['cabinets','cabinets2'];r.vals={cabinets:{low:0,up:10},cabinets2:{low:0,up:8}};localStorage.setItem('houzy-quote-v2',JSON.stringify({houseType:'terrace',rooms:[r],plans:[{id:'A',name:'方案 A',specs:{},roomSpecs:{}}],planId:'A',info:{name:'T',phone:'',address:''}}));});
await p.reload();await p.waitForFunction(()=>window.QV2);await p.click('[data-tab="quote"]');await p.waitForTimeout(300);
const st=()=>p.evaluate(()=>{const Q=window.QV2,P=Q.migrate(JSON.parse(localStorage.getItem('houzy-quote-v2'))),L=Q.buildLines(P,'A');return {ups:L.filter(x=>x.code==='cab_up').map(x=>({k:x.nameKey,u:x.unit,t:x.total,q:x.qty})),book:JSON.stringify(P.prices||{})+JSON.stringify(P.plans[0].prices||{})};});
const s0=await st();
for(let n=0;n<10&&!(await p.locator('input[data-qunit="cab_up"]').count())&&(await p.locator('tr.qgrp[aria-expanded="false"]').count());n++){await p.locator('tr.qgrp[aria-expanded="false"]').first().click();await p.waitForTimeout(150);}
const box=p.locator(`input[data-qkey="${s0.ups[0].k}"]`);await box.fill('888');await box.press('Enter');await p.waitForTimeout(300);
chk('no dialog asking to change every 吊柜',(await p.locator('dialog[open]').count())===0);
const s1=await st();
chk('this line becomes exactly 888, total = qty × 888',s1.ups[0].u===888&&s1.ups[0].t===Math.round(s1.ups[0].q*888),JSON.stringify(s1.ups[0]));
chk('the other 吊柜 keeps its price',s1.ups[1].u===s0.ups[1].u&&s1.ups[1].t===s0.ups[1].t,JSON.stringify([s0.ups[1],s1.ups[1]]));
chk('company / quote price list untouched',s1.book===s0.book);
chk('shows 原价 to undo',(await p.locator('[data-qunitreset]').count())===1);
await p.click('[data-qunitreset]');await p.waitForTimeout(250);
const s2=await st();chk('「原价」 restores the computed price',s2.ups[0].u===s0.ups[0].u,JSON.stringify(s2.ups[0]));
chk('no page errors',errors.length===0,errors.join(' | '));
console.log(ok+' pass, '+fail+' fail');await b.close();process.exit(fail?1:0);})();
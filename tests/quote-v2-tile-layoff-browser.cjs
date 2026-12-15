// 为什么：瓷砖分「砖材」和「铺贴辅料及人工」两行，铺贴那行以前没有「去掉」（用户 2026-12-15）。只卖砖不铺时要能去掉铺贴、只收砖材，也能恢复。
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'/Users/xieting/.hermes/hermes-agent/node_modules/playwright');
const path=require('path'),fs=require('fs'),root=process.argv[2];
const Q=require(path.join(root,'portal/quote-v2-rules.js'));
let ok=0,fail=0;const chk=(n,c,x='')=>{console.log((c?'PASS ':'FAIL ')+n+(c?'':' '+x));c?ok++:fail++;};
(async()=>{const b=await chromium.launch({channel:'chrome'});const p=await b.newPage({viewport:{width:1100,height:900}});const errors=[];p.on('pageerror',e=>errors.push(e.message));p.on('dialog',d=>d.accept());
await p.route('**/*',r=>{const u=new URL(r.request().url());if(u.hostname!=='houzyhome.com')return r.abort();const f=path.join(root,decodeURIComponent(u.pathname));if(!fs.existsSync(f))return r.fulfill({status:404,body:''});r.fulfill({body:fs.readFileSync(f),contentType:f.endsWith('.html')?'text/html':f.endsWith('.css')?'text/css':'application/javascript'});});
await p.goto('https://houzyhome.com/portal/quote-v2.html');await p.waitForFunction(()=>window.QV2);
await p.evaluate(()=>{const Q=window.QV2,r=Q.newRoom('porch',1,1);r.name='侧院';r.packs=['porch_tile'];localStorage.setItem('houzy-quote-v2',JSON.stringify({houseType:'terrace',rooms:[r],plans:[{id:'A',name:'方案 A',specs:{},roomSpecs:{}}],planId:'A',info:{name:'T',phone:'',address:''}}));});
await p.reload();await p.waitForFunction(()=>window.QV2);await p.click('[data-tab="quote"]');await p.waitForTimeout(300);
const st=()=>p.evaluate(()=>{const Q=window.QV2,P=Q.migrate(JSON.parse(localStorage.getItem('houzy-quote-v2'))),L=Q.buildLines(P,'A'),T=Q.totals(P,L,'A'),l=L.find(x=>x.code==='porch_tile');return {t:l.total,mat:l.tile?Math.round(l.tile.materialTotal):Math.round(l.qty*l.matUnit),off:!!l.layOff,total:T.total};});
const s0=await st();
for(let n=0;n<10&&!(await p.locator('[data-qlayoff]').count())&&(await p.locator('tr.qgrp[aria-expanded="false"]').count());n++){await p.locator('tr.qgrp[aria-expanded="false"]').first().click();await p.waitForTimeout(150);}
chk('laying row has a 去掉 button',(await p.locator('[data-qlayoff]').count())===1);
await p.click('[data-qlayoff]');await p.waitForTimeout(250);const s1=await st();
chk('tile item now charges only the tile material',s1.off&&s1.t===s0.mat&&s1.t<s0.t,JSON.stringify([s0,s1]));
chk('laying row disappears, material row says 只卖砖',(await p.locator('table.q td',{hasText:'铺贴辅料及人工 ·'}).count())===0&&(await p.locator('table.q',{hasText:'只卖砖'}).count())===1);
chk('quote total goes down',s1.total<s0.total);
await p.click('[data-qlayon]');await p.waitForTimeout(250);const s2=await st();
chk('「恢复铺贴」 brings it back',!s2.off&&s2.t===s0.t&&s2.total===s0.total,JSON.stringify(s2));
chk('no page errors',errors.length===0,errors.join(' | '));
console.log(ok+' pass, '+fail+' fail');await b.close();process.exit(fail?1:0);})();
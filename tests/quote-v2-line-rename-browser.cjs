// 为什么：报价单上的项目名要能按这单的说法改（用户 2026-12-15，例如「门廊/车库户外防滑砖」）。
// 改名只改这个方案的名字，数量金额不变；客户页/PDF 同源（buildLines）；清空或点「原名」恢复。
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'/Users/xieting/.hermes/hermes-agent/node_modules/playwright');
const path=require('path'),fs=require('fs'),root=process.argv[2];
const Q=require(path.join(root,'portal/quote-v2-rules.js'));
let ok=0,fail=0;const chk=(n,c,x='')=>{console.log((c?'PASS ':'FAIL ')+n+(c?'':' '+x));c?ok++:fail++;};
(async()=>{const b=await chromium.launch({channel:'chrome'});const p=await b.newPage({viewport:{width:1100,height:800}});const errors=[];p.on('pageerror',e=>errors.push(e.message));
await p.route('**/*',r=>{const u=new URL(r.request().url());if(u.hostname!=='houzyhome.com')return r.abort();const f=path.join(root,decodeURIComponent(u.pathname));if(!fs.existsSync(f))return r.fulfill({status:404,body:''});r.fulfill({body:fs.readFileSync(f),contentType:f.endsWith('.html')?'text/html':f.endsWith('.css')?'text/css':'application/javascript'});});
await p.goto('https://houzyhome.com/portal/quote-v2.html');await p.waitForFunction(()=>window.QV2);

await p.evaluate(()=>{const Q=window.QV2,r=Q.newRoom('living',1,1);r.name='客厅';r.packs=['floor'];localStorage.setItem('houzy-quote-v2',JSON.stringify({houseType:'terrace',rooms:[r],plans:[{id:'A',name:'方案 A',specs:{},roomSpecs:{}}],planId:'A',info:{name:'T',phone:'',address:''}}));});
await p.reload();await p.waitForFunction(()=>window.QV2);await p.click('[data-tab="quote"]');await p.click('[data-qgrp="stage:tile"]');await p.waitForSelector('[data-qrename]');
const L=()=>p.evaluate(()=>{const Q=window.QV2,P=Q.migrate(JSON.parse(localStorage.getItem('houzy-quote-v2')));return Q.buildLines(P,'A').filter(l=>l.roomId).map(l=>({k:l.nameKey,name:l.name,total:l.total}));});
const before=await L();const i0=before.findIndex(l=>l.k.includes('|tile_')||l.name.includes('地砖'));const k=before[i0].k;
await p.click(`[data-qrename="${k}"]`);await p.waitForSelector('input[data-qname]');
const iv=await p.inputValue('input[data-qname]');chk('rename box opens with the current name',iv===before[i0].name.split(' · ')[0],iv+' vs '+before[i0].name);
await p.fill('input[data-qname]','门廊户外防滑砖');await p.press('input[data-qname]','Enter');await p.waitForTimeout(200);
let after=await L();
chk('line takes the new name, amount unchanged, other lines untouched',after[i0].name==='门廊户外防滑砖'&&after[i0].total===before[i0].total&&after.every((l,i)=>i===i0||l.name===before[i].name),JSON.stringify(after));
chk('new name shows on the quote',await p.locator('table.q td',{hasText:'门廊户外防滑砖'}).count()>0);
await p.reload();await p.waitForFunction(()=>window.QV2);await p.click('[data-tab="quote"]');
const openTile=async()=>{if(!(await p.locator('[data-qrename]').count()))await p.click('[data-qgrp="stage:tile"]');await p.waitForSelector('[data-qrename]');};await openTile();chk('new name kept after reload',(await p.locator('table.q td',{hasText:'门廊户外防滑砖'}).count())>0);
await p.click(`[data-qrename="${k}"]`);await p.waitForSelector('[data-qnamereset]');await p.click('[data-qnamereset]');await p.waitForTimeout(200);
after=await L();chk('「原名」restores the original name',after[i0].name===before[i0].name,after[i0].name);
// 送产品的项目（只收人工）也要能改单价（用户 2026-12-15 神台柜改不了价）：改的是原价，赠送金额跟着变，仍只收人工
await p.evaluate(()=>{const Q=window.QV2,r=Q.newRoom('living',1,1);r.name='客厅';r.packs=['altar'];r.gift={altar_cab:true};localStorage.setItem('houzy-quote-v2',JSON.stringify({houseType:'terrace',rooms:[r],plans:[{id:'A',name:'方案 A',specs:{},roomSpecs:{}}],planId:'A',info:{name:'T',phone:'',address:''}}));});
await p.reload();await p.waitForFunction(()=>window.QV2);await p.click('[data-tab="quote"]');await p.waitForTimeout(300);
const gl=()=>p.evaluate(()=>{const Q=window.QV2,P=Q.migrate(JSON.parse(localStorage.getItem('houzy-quote-v2')));return Q.buildLines(P,'A').find(l=>l.code==='altar_cab');});
const g0=await gl();
for(let n=0;n<10&&!(await p.locator('input[data-qunit="altar_cab"]').count())&&(await p.locator('tr.qgrp[aria-expanded="false"]').count());n++){await p.locator('tr.qgrp[aria-expanded="false"]').first().click();await p.waitForTimeout(150);}
chk('gift line (product free, labour charged) has an editable price box',g0&&g0.gift&&(await p.locator('input[data-qunit="altar_cab"]').count())===1,JSON.stringify(g0&&{gift:g0.gift,unit:g0.unit}));
chk('no page errors',errors.length===0,errors.join(' | '));
console.log(ok+' pass, '+fail+' fail');await b.close();process.exit(fail?1:0);})();
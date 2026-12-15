// 为什么：有些项目要送给客户（用户 2026-12-15）：报价单上点「赠送」，这一项不计入收费、写明价值；客户页显示「赠送」不显示价钱。
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'/Users/xieting/.hermes/hermes-agent/node_modules/playwright');
const path=require('path'),fs=require('fs'),root=process.argv[2];
const Q=require(path.join(root,'portal/quote-v2-rules.js'));
let ok=0,fail=0;const chk=(n,c,x='')=>{console.log((c?'PASS ':'FAIL ')+n+(c?'':' '+x));c?ok++:fail++;};
(async()=>{const b=await chromium.launch({channel:'chrome'});const p=await b.newPage({viewport:{width:1100,height:900}});const errors=[];p.on('pageerror',e=>errors.push(e.message));p.on('dialog',d=>d.accept());
await p.route('**/*',r=>{const u=new URL(r.request().url());if(u.hostname!=='houzyhome.com')return r.abort();const f=path.join(root,decodeURIComponent(u.pathname));if(!fs.existsSync(f))return r.fulfill({status:404,body:''});r.fulfill({body:fs.readFileSync(f),contentType:f.endsWith('.html')?'text/html':f.endsWith('.css')?'text/css':'application/javascript'});});
await p.goto('https://houzyhome.com/portal/quote-v2.html');await p.waitForFunction(()=>window.QV2);
await p.evaluate(()=>{const Q=window.QV2,r=Q.newRoom('living',1,1);r.name='客厅';r.packs=['tv_cab','floor'];localStorage.setItem('houzy-quote-v2',JSON.stringify({houseType:'terrace',rooms:[r],plans:[{id:'A',name:'方案 A',specs:{},roomSpecs:{}}],planId:'A',info:{name:'T',phone:'',address:''}}));});
await p.reload();await p.waitForFunction(()=>window.QV2);await p.click('[data-tab="quote"]');await p.waitForTimeout(300);
const st=()=>p.evaluate(()=>{const Q=window.QV2,P=Q.migrate(JSON.parse(localStorage.getItem('houzy-quote-v2'))),L=Q.buildLines(P,'A'),T=Q.totals(P,L,'A');const l=L.find(x=>x.code==='tv_cab');return {total:T.total,gift:T.gift,l:{t:l.total,g:l.giftAll,v:l.giftValue},key:l.nameKey,reno:Q.toReno?Q.toReno(P,'A').items?.filter(i=>/电视/.test(i.name)).map(i=>i.name+':'+i.rate):null};});
const s0=await st();
for(let n=0;n<10&&!(await p.locator(`[data-qfree="${s0.key}"]`).count())&&(await p.locator('tr.qgrp[aria-expanded="false"]').count());n++){await p.locator('tr.qgrp[aria-expanded="false"]').first().click();await p.waitForTimeout(150);}
await p.click(`[data-qfree="${s0.key}"]`);await p.waitForTimeout(250);
const s1=await st();
chk('gifted line charges nothing and records its value',s1.l.t===0&&s1.l.g===true&&s1.l.v===s0.l.t,JSON.stringify([s0.l,s1.l]));
chk('quote total drops by about that value (fees scale with it)',s1.total<s0.total&&s0.total-s1.total>=s0.l.t,JSON.stringify([s0.total,s1.total,s0.l.t]));
chk('quote row says 赠送',(await p.locator('table.q td',{hasText:'不计入收费'}).count())>0);
const src=fs.readFileSync(root+'/portal/quote-v2.html','utf8'),a0=src.indexOf('  function sharePlan(id) {'),fn=src.slice(a0,src.indexOf('\n  }\n',a0)+4);
const sh=await p.evaluate(fn=>{const Q=window.QV2,{PACKS,HOUSE_ITEMS,PRICE,STAGES,num}=Q,P=window.__qv2.get(),discRows=window.__qv2.discRows;return eval('('+fn.trim().replace(/^function sharePlan/,'function')+')')('A');},fn);
const it=sh&&[...(sh.stages||[]).flatMap(g=>g.items),...(sh.goods||[]),...(sh.products||[])].filter(x=>/电视/.test(x.name));
chk('customer page data marks it as 赠送 with its value',it&&it.length&&it.every(x=>x.gift&&x.giftValue>0),JSON.stringify(it));
await p.click(`[data-qfree="${s0.key}"]`);await p.waitForTimeout(250);
const s2=await st();chk('clicking again charges it again',s2.l.t===s0.l.t&&s2.total===s0.total,JSON.stringify(s2.l));
chk('no page errors',errors.length===0,errors.join(' | '));
console.log(ok+' pass, '+fail+' fail');await b.close();process.exit(fail?1:0);})();
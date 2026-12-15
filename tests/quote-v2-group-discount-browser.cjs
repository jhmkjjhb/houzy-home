// 为什么：报价单每一组旁边要能直接打折（用户 2026-12-16）：填「9折」或「10%」按比例减，填金额就是优惠后价；组里金额变了，百分比自动重算；各项单价不变。
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'/Users/xieting/.hermes/hermes-agent/node_modules/playwright');let ok=0,fail=0;const chk=(n,c,x='')=>{console.log((c?'PASS ':'FAIL ')+n+(c?'':' '+x));c?ok++:fail++;};const path=require('path'),fs=require('fs');const root=process.argv[2];
(async()=>{const b=await chromium.launch({channel:'chrome'});const p=await b.newPage({viewport:{width:700,height:900},deviceScaleFactor:2});const errors=[];p.on('pageerror',e=>errors.push(e.message));
await p.route('**/*',r=>{const u=new URL(r.request().url());if(u.hostname!=='houzyhome.com')return r.abort();const f=path.join(root,decodeURIComponent(u.pathname));if(!fs.existsSync(f))return r.fulfill({status:404,body:''});r.fulfill({body:fs.readFileSync(f),contentType:f.endsWith('.html')?'text/html':f.endsWith('.css')?'text/css':'application/javascript'});});
await p.goto('https://houzyhome.com/portal/quote-v2.html');await p.waitForFunction(()=>window.QV2);
await p.evaluate(()=>{const Q=window.QV2,r=Q.newRoom('living',1,1);r.name='客厅';r.packs=['floor','wall_finish'];localStorage.setItem('houzy-quote-v2',JSON.stringify({houseType:'terrace',rooms:[r],plans:[{id:'A',name:'方案 A',specs:{},roomSpecs:{}}],planId:'A',info:{name:'T',phone:'',address:''}}));});
await p.reload();await p.waitForFunction(()=>window.QV2);await p.click('[data-tab="quote"]');await p.waitForSelector('[data-qgdisc="stage:tile"]');
const T=()=>p.evaluate(()=>{const Q=window.QV2,P=Q.migrate(JSON.parse(localStorage.getItem('houzy-quote-v2'))),L=Q.buildLines(P,'A'),t=Q.totals(P,L,'A');return {tile:L.filter(l=>l.stage==='tile').reduce((a,l)=>a+l.total,0),off:t.groupOff,total:t.total,units:L.map(l=>l.unit).join()};});
const t0=await T();let ans='9折';p.on('dialog',d=>d.accept(ans));
await p.click('[data-qgdisc="stage:tile"]');await p.waitForTimeout(250);let t1=await T();
chk('「9折」 takes 10% off that group only',t1.off===t0.tile-Math.round(t0.tile*0.9),JSON.stringify([t0,t1]));
chk('line unit prices unchanged',t1.units===t0.units);
{const src=fs.readFileSync(root+'/portal/quote-v2.html','utf8'),a0=src.indexOf('  function sharePlan(id) {'),fn=src.slice(a0,src.indexOf('\n  }\n',a0)+4);
 const sh=await p.evaluate(fn=>{const Q=window.QV2,{PACKS,HOUSE_ITEMS,PRICE,STAGES,num}=Q,P=window.__qv2.get(),discRows=window.__qv2.discRows;return eval('('+fn.trim().replace(/^function sharePlan/,'function')+')')('A');},fn);
 chk('customer data carries 原价 and the discount',sh.orig===sh.total+t1.off&&sh.offs.some(x=>x.name.includes('分组')&&x.amount===t1.off),JSON.stringify({orig:sh.orig,total:sh.total,offs:sh.offs}));}
chk('group shows 本组优惠（9 折）',(await p.locator('tr.qdisc',{hasText:'9 折'}).count())===1);
ans='15%';await p.click('[data-qgdisc="stage:tile"]');await p.waitForTimeout(250);t1=await T();
chk('「15%」 takes 15% off',t1.off===t0.tile-Math.round(t0.tile*0.85),JSON.stringify(t1));
ans=String(t0.tile-500);await p.click('[data-qgdisc="stage:tile"]');await p.waitForTimeout(250);t1=await T();
chk('an amount sets the discounted group price',t1.off===500,JSON.stringify(t1));
ans='85折';await p.click('[data-qgdisc="stage:tile"]');await p.waitForTimeout(250);t1=await T();
chk('「85折」 = 15% off',t1.off===t0.tile-Math.round(t0.tile*0.85),JSON.stringify(t1));
await p.evaluate(()=>{const P=JSON.parse(localStorage.getItem('houzy-quote-v2'));P.rooms[0].L=30;localStorage.setItem('houzy-quote-v2',JSON.stringify(P));});
const t2=await T();chk('percentage follows when the group amount changes',t2.tile>t0.tile&&t2.off===t2.tile-Math.round(t2.tile*0.85),JSON.stringify(t2));
ans='';await p.click('[data-qgdisc="stage:tile"]');await p.waitForTimeout(250);
chk('clearing removes the discount',(await T()).off===0);
chk('no page errors',errors.length===0,errors.join(' | '));
console.log(ok+' pass, '+fail+' fail');await b.close();process.exit(fail?1:0);})();

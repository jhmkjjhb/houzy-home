// 为什么：报价器里厨房要能选「干厨房 / 湿厨房」（马来西亚有地住宅常有两个厨房，橱柜要分开报）；
// 选的时候页面不能跳回顶部（用户 2026-12-15）。类型看房间名称，选了改名称；没量过的房间换成干/湿厨房默认尺寸。
// 用法：node tests/quote-v2-kitchen-kind-browser.cjs "$PWD"
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'/Users/xieting/.hermes/hermes-agent/node_modules/playwright');
const path=require('path'),fs=require('fs'),root=process.argv[2];
const Q=require(path.join(root,'portal/quote-v2-rules.js'));
let ok=0,fail=0;const chk=(n,c,x='')=>{console.log((c?'PASS ':'FAIL ')+n+(c?'':' '+x));c?ok++:fail++;};
const nm=(name,k,h='terrace',L=12,W=10,m=false)=>{const r={name,L,W,measured:m};Q.setKitchenKind(r,k,h);return r;};
chk('plain 厨房 becomes 湿厨房 with the wet-kitchen default size',(r=>r.name==='湿厨房'&&r.L===12&&r.W===8)(nm('厨房','wet')));
chk('English names follow the same choice and keep their case',nm('WET KITCHEN','dry','terrace',12,8).name==='DRY KITCHEN'&&nm('Kitchen','wet','condo',10,7).name==='Wet kitchen');
chk('a measured kitchen keeps its size',(r=>r.L===12&&r.W===8)(nm('湿厨房','dry','terrace',12,8,true)));
chk('a custom name keeps its words',nm('Pantry','dry').name==='干厨房 · Pantry');
chk('kind is read from the name',Q.kitchenKind({name:'1楼 · WET KITCHEN'})==='wet'&&Q.kitchenKind({name:'干厨房'})==='dry'&&Q.kitchenKind({name:'厨房'})==='');
(async()=>{const b=await chromium.launch({channel:'chrome'});const p=await b.newPage({viewport:{width:390,height:700}});const errors=[];p.on('pageerror',e=>errors.push(e.message));
await p.route('**/*',r=>{const u=new URL(r.request().url());if(u.hostname!=='houzyhome.com')return r.abort();const f=path.join(root,decodeURIComponent(u.pathname));if(!fs.existsSync(f))return r.fulfill({status:404,body:''});r.fulfill({body:fs.readFileSync(f),contentType:f.endsWith('.html')?'text/html':f.endsWith('.css')?'text/css':'application/javascript'});});
await p.goto('https://houzyhome.com/portal/quote-v2.html');await p.waitForFunction(()=>window.QV2);
await p.evaluate(()=>{const Q=window.QV2,r=Q.newRoom('kitchen',1,1);r.name='厨房';r.L=12;r.W=10;r.packs=['cabinets'];localStorage.setItem('houzy-quote-v2',JSON.stringify({houseType:'terrace',rooms:[r],plans:[{id:'A',name:'方案 A',specs:{},roomSpecs:{}}],planId:'A',info:{name:'T',phone:'',address:''}}));});
await p.reload();await p.waitForFunction(()=>window.QV2);await p.click('[data-tab="room"]');await p.waitForSelector('[data-kkind="wet"]');
await p.evaluate(()=>{document.body.style.paddingBottom='3000px';});
const y0=await p.evaluate(()=>{const e=document.querySelector('[data-kkind="wet"]');window.scrollTo(0,e.getBoundingClientRect().top+scrollY-60);return scrollY;});
await p.click('[data-kkind="wet"]');await p.waitForTimeout(150);
chk('choosing 湿厨房 renames the room',(await p.inputValue('[data-rname]'))==='湿厨房');
chk('the 湿厨房 chip shows as chosen',(await p.locator('[data-kkind="wet"].on').count())===1&&(await p.locator('[data-kkind="dry"].on').count())===0);
const y1=await p.evaluate(()=>scrollY);chk('page stays where it was (no jump to the top)',y0>100&&Math.abs(y1-y0)<5,y0+'->'+y1);
chk('saved: room name and size are kept after reload',await p.evaluate(()=>{const x=JSON.parse(localStorage.getItem('houzy-quote-v2')).rooms[0];return x.name==='湿厨房'&&x.L===12&&x.W===8;}));
await p.click('[data-kkind="dry"]');chk('can switch back to 干厨房',(await p.inputValue('[data-rname]'))==='干厨房');
// 橱柜在合并空间（客厅 + 餐厅 + 干厨房）里：卡片上也能选干/湿，报价项目名注明（用户 2026-12-15 截图找不到）
await p.evaluate(()=>{const Q=window.QV2,r=Q.newRoom('living',1,1);r.name='客厅 + 餐厅';r.packs=['cabinets'];r.vals={cabinets:{low:10,up:8}};localStorage.setItem('houzy-quote-v2',JSON.stringify({houseType:'terrace',rooms:[r],plans:[{id:'A',name:'方案 A',specs:{},roomSpecs:{}}],planId:'A',info:{name:'T',phone:'',address:''}}));});
await p.reload();await p.waitForFunction(()=>window.QV2);await p.click('[data-tab="room"]');
chk('cabinet card in a living room offers 干厨房 / 湿厨房',(await p.locator('[data-cabkind]').count())===2);
await p.click('[data-cabkind="wet"]');await p.waitForTimeout(150);
const names=await p.evaluate(()=>{const Q=window.QV2,P=Q.migrate(JSON.parse(localStorage.getItem('houzy-quote-v2')));return Q.buildLines(P,'A').filter(l=>l.pack==='cabinets').map(l=>l.name);});
chk('cabinet lines say 湿厨房; the room name is not changed',names.length>0&&names.every(x=>x.endsWith('（湿厨房）'))&&(await p.inputValue('[data-rname]'))==='客厅 + 餐厅',JSON.stringify(names));
chk('a combined room already named 干厨房 is read as dry, without repeating it',Q.cabKind({type:'living',name:'客厅 + 餐厅 + 干厨房'})==='dry');
// 一个房间两套橱柜（用户 2026-12-15）：第二套卡片，各填长度、各选干/湿，报价两套都算、名称分清楚
chk('second cabinet set offered wherever cabinets are',['kitchen','living','dining'].every(t=>Q.ROOMS[t].packs.includes('cabinets2')));
await p.evaluate(()=>{const Q=window.QV2,r=Q.newRoom('kitchen',1,1);r.name='厨房';r.packs=['cabinets','cabinets2'];r.vals={cabinets:{low:12,up:12},cabinets2:{low:8,up:3}};localStorage.setItem('houzy-quote-v2',JSON.stringify({houseType:'terrace',rooms:[r],plans:[{id:'A',name:'方案 A',specs:{},roomSpecs:{}}],planId:'A',info:{name:'T',phone:'',address:''}}));});
await p.reload();await p.waitForFunction(()=>window.QV2);await p.click('[data-tab="room"]');
chk('each set has its own 干/湿 buttons',(await p.locator('[data-cabpack="cabinets"]').count())===2&&(await p.locator('[data-cabpack="cabinets2"]').count())===2);
await p.click('[data-cabpack="cabinets"][data-cabkind="wet"]');await p.waitForTimeout(150);
const two=await p.evaluate(()=>{const Q=window.QV2,P=Q.migrate(JSON.parse(localStorage.getItem('houzy-quote-v2')));return Q.buildLines(P,'A').filter(l=>l.code==='cab_low').map(l=>[l.name,l.qty]);});
chk('both sets are priced; second defaults to the other kind (干厨房)',two.length===2&&two[0][1]===12&&two[1][1]===8&&two[0][0].endsWith('（湿厨房）')&&two[1][0].endsWith('（干厨房）'),JSON.stringify(two));
await p.click('[data-cabpack="cabinets2"][data-cabkind="wet"]');await p.waitForTimeout(150);
chk('second set can be switched on its own',await p.evaluate(()=>JSON.parse(localStorage.getItem('houzy-quote-v2')).rooms[0].cabKinds.cabinets2==='wet'));
// 橱柜也能复制增加（用户 2026-12-15）：第三套起由「复制」生成，长度带过去，干/湿另选
await p.click('[data-cabsetdup="cabinets2"]');await p.waitForSelector('[data-cabpack="cabinets3"]');
const three=await p.evaluate(()=>{const Q=window.QV2,P=Q.migrate(JSON.parse(localStorage.getItem('houzy-quote-v2')));return Q.buildLines(P,'A').filter(l=>l.code==='cab_low').map(l=>[l.name,l.qty]);});
chk('copy adds a third set with the same length, named 第三套 until 干/湿 is chosen',three.length===3&&three[2][1]===8&&three[2][0].endsWith('（第三套）'),JSON.stringify(three));
await p.click('[data-cabpack="cabinets3"][data-cabkind="dry"]');await p.waitForTimeout(150);
const three2=await p.evaluate(()=>{const Q=window.QV2,P=Q.migrate(JSON.parse(localStorage.getItem('houzy-quote-v2')));return Q.buildLines(P,'A').filter(l=>l.code==='cab_low').map(l=>l.name);});
chk('third set takes its own 干/湿 choice',three2[2].endsWith('（干厨房）')&&three2[1].endsWith('（湿厨房）'),JSON.stringify(three2));
chk('third set card is titled 橱柜第三套',(await p.locator('text=橱柜第三套').count())>0);
chk('no page errors',errors.length===0,errors.join(' | '));
console.log(ok+' pass, '+fail+' fail');await b.close();process.exit(fail?1:0);})();

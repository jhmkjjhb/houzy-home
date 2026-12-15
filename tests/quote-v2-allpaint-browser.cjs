// 为什么：全屋重新刷漆很常见，一间间勾太慢（用户 2026-12-15）。「③ 全屋」一键给所有室内房间加墙面 + 天花油漆：
// 室外不加；吊顶的房间天花已含刷漆不重复加；卫生间（贴砖、没有墙面翻新）不加；面积按每间尺寸算；可全部去掉。
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'/Users/xieting/.hermes/hermes-agent/node_modules/playwright');
const path=require('path'),fs=require('fs'),root=process.argv[2];
const Q=require(path.join(root,'portal/quote-v2-rules.js'));
let ok=0,fail=0;const chk=(n,c,x='')=>{console.log((c?'PASS ':'FAIL ')+n+(c?'':' '+x));c?ok++:fail++;};
(async()=>{const b=await chromium.launch({channel:'chrome'});const p=await b.newPage({viewport:{width:1100,height:900}});const errors=[];p.on('pageerror',e=>errors.push(e.message));p.on('dialog',d=>d.accept());
await p.route('**/*',r=>{const u=new URL(r.request().url());if(u.hostname!=='houzyhome.com')return r.abort();const f=path.join(root,decodeURIComponent(u.pathname));if(!fs.existsSync(f))return r.fulfill({status:404,body:''});r.fulfill({body:fs.readFileSync(f),contentType:f.endsWith('.html')?'text/html':f.endsWith('.css')?'text/css':'application/javascript'});});
await p.goto('https://houzyhome.com/portal/quote-v2.html');await p.waitForFunction(()=>window.QV2);
await p.evaluate(()=>{const Q=window.QV2,mk=(t,n,packs)=>{const r=Q.newRoom(t,1,1);r.name=n;r.packs=packs;return r;};
  const rooms=[mk('living','客厅',['floor']),mk('master','主卧',['ceiling']),mk('bath','卫生间',[]),mk('porch','门廊',[])];
  localStorage.setItem('houzy-quote-v2',JSON.stringify({houseType:'terrace',rooms,plans:[{id:'A',name:'方案 A',specs:{},roomSpecs:{}}],planId:'A',info:{name:'T',phone:'',address:''}}));});
await p.reload();await p.waitForFunction(()=>window.QV2);await p.click('[data-tab="all"]');await p.waitForSelector('[data-allpaint="on"]');
await p.click('[data-allpaint="on"]');await p.waitForTimeout(200);
const st=()=>p.evaluate(()=>{const P=JSON.parse(localStorage.getItem('houzy-quote-v2'));return Object.fromEntries(P.rooms.map(r=>[r.name,r.packs.filter(c=>c==='wall_finish'||c==='ceil_paint'||c==='ceiling').sort().join('+')]));});
const s1=await st();
chk('living gets wall + ceiling paint',s1['客厅']==='ceil_paint+wall_finish',JSON.stringify(s1));
chk('room with 吊顶 gets wall paint only (ceiling already painted)',s1['主卧']==='ceiling+wall_finish',JSON.stringify(s1));
chk('bathroom and porch untouched',s1['卫生间']===''&&s1['门廊']==='',JSON.stringify(s1));
const paid=await p.evaluate(()=>{const Q=window.QV2,P=Q.migrate(JSON.parse(localStorage.getItem('houzy-quote-v2')));return Q.buildLines(P,'A').filter(l=>l.pack==='wall_finish'||l.pack==='ceil_paint').map(l=>l.room+':'+l.code+':'+l.qty);});
chk('paint lines priced per room size',paid.some(x=>x.startsWith('客厅')&&x.includes('paint_wall'))&&paid.some(x=>x.startsWith('客厅')&&x.includes('paint_ceiling'))&&paid.some(x=>x.startsWith('主卧')&&x.includes('paint_wall')),JSON.stringify(paid));
await p.click('[data-allpaint="on"]');await p.waitForTimeout(150);
chk('pressing again does not double up',JSON.stringify(await st())===JSON.stringify(s1));
await p.click('[data-allpaint="off"]');await p.waitForTimeout(200);const s2=await st();
chk('「全部去掉」 removes the paint, keeps 吊顶',s2['客厅']===''&&s2['主卧']==='ceiling',JSON.stringify(s2));
chk('no page errors',errors.length===0,errors.join(' | '));
console.log(ok+' pass, '+fail+' fail');await b.close();process.exit(fail?1:0);})();

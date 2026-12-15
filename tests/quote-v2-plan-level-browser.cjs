// 为什么：房间页的平面图只显示这间所在楼层，看不到别层（用户 2026-12-15 要能选一楼、二楼）。
// 用 SANMMAE 双层图（本机文件，不入库）：有两层图时出现楼层按钮，切过去显示那层的房间，点房间跳到那间。
// 用法：node tests/quote-v2-plan-level-browser.cjs "$PWD" /path/to/two-level.houzy-quote.json
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'/Users/xieting/.hermes/hermes-agent/node_modules/playwright');
const path=require('path'),fs=require('fs'),root=process.argv[2],src=process.argv[3];
let ok=0,fail=0;const chk=(n,c,x='')=>{console.log((c?'PASS ':'FAIL ')+n+(c?'':' '+x));c?ok++:fail++;};
const d=JSON.parse(fs.readFileSync(src,'utf8'));
(async()=>{const b=await chromium.launch({channel:'chrome'});const p=await b.newPage({viewport:{width:1100,height:900}});const errors=[];p.on('pageerror',e=>errors.push(e.message));
await p.route('**/*',r=>{const u=new URL(r.request().url());if(u.hostname!=='houzyhome.com')return r.abort();const f=path.join(root,decodeURIComponent(u.pathname));if(!fs.existsSync(f))return r.fulfill({status:404,body:''});r.fulfill({body:fs.readFileSync(f),contentType:f.endsWith('.html')?'text/html':f.endsWith('.css')?'text/css':'application/javascript'});});
await p.addInitScript(([pj,im])=>{if(!localStorage.getItem('houzy-quote-v2')){localStorage.setItem('houzy-quote-v2',pj);localStorage.setItem('houzy-quote-v2-images',im);localStorage.setItem('houzy-quote-v2-planopen','1');}},[JSON.stringify(d.project),JSON.stringify(d.images)]);
await p.goto('https://houzyhome.com/portal/quote-v2.html');await p.waitForFunction(()=>window.QV2);await p.click('[data-tab="room"]');if(!(await p.locator('.pmap').count()))await p.locator('[data-goroom]').first().click();await p.waitForSelector('.pmap');
const first=await p.evaluate(()=>{const P=JSON.parse(localStorage.getItem('houzy-quote-v2'));return P.rooms[0].level||1;});
chk('floor buttons shown when there are two floor plans',(await p.locator('[data-planlv]').count())===2);
chk('starts on this room\'s floor',(await p.locator(`[data-planlv="${first}"].on`).count())===1);
const other=first===1?2:1;await p.click(`[data-planlv="${other}"]`);await p.waitForTimeout(150);
const names=await p.locator('.pmap .pbox').evaluateAll(els=>els.map(e=>e.title));
const want=await p.evaluate(lv=>JSON.parse(localStorage.getItem('houzy-quote-v2')).rooms.filter(x=>x.box&&(x.level||1)===lv).map(x=>x.name),other);
chk('switching shows the other floor\'s rooms',names.length>0&&names.join()===want.join(),JSON.stringify(names));
await p.locator('.pmap .pbox').first().click();await p.waitForTimeout(150);
chk('clicking a room on that floor opens it',(await p.inputValue('[data-rname]'))===want[0]&&(await p.locator(`[data-planlv="${other}"].on`).count())===1);
chk('no page errors',errors.length===0,errors.join(' | '));
console.log(ok+' pass, '+fail+' fail');await b.close();process.exit(fail?1:0);})();

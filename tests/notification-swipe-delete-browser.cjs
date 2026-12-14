// 提醒记录：向左滑一条露出「删除」，点删除只删这一条（调用 notifications_delete）；
// 滑动不会误点开提醒；轻点照常打开详情；数据库脚本没跑时提示、不丢记录。
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const server=http.createServer((q,s)=>{const p=path.join(process.cwd(),decodeURIComponent(new URL(q.url,'http://x').pathname));fs.readFile(p,(e,b)=>{if(e){s.writeHead(404);s.end();return;}s.writeHead(200,{'content-type':p.endsWith('.js')?'application/javascript':'text/html; charset=utf-8'});s.end(b);});});
const page0=`<!doctype html><meta name=viewport content="width=device-width"><body><script src="/portal/push.js"></script></body>`;
const sbStub=missing=>`window.__calls=[];const items=[{id:'a',title:'新请款待批准 RM 2,000.00',body:'付给 Syaiful',url:'/portal/finance.html',created_at:'2026-12-12T03:08:00Z',read:false},{id:'b',title:'1 个问题过期未处理',body:'35 Austin',url:'/portal/site-feed.html',created_at:'2026-12-13T01:00:00Z',read:true}];
window.sb={rpc:async(n,a)=>{__calls.push({n,a});if(n==='notifications_mine')return {data:{unread:1,items:items.slice()}};if(n==='notifications_delete'){${missing?"return {error:{message:'Could not find the function public.notifications_delete'}};":"const i=items.findIndex(x=>x.id===a.p_id);if(i>=0)items.splice(i,1);return {data:null,error:null};"}}return {data:null,error:null};},
 from:()=>({select(){return this},eq(){return this},maybeSingle:async()=>({data:{tag:''}})})};`;
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));const base=`http://127.0.0.1:${server.address().port}`;
fs.writeFileSync('tests/.swipe.html',page0);
const browser=await chromium.launch({channel:'chrome',headless:true});let checks=0;const ok=(v,m)=>{assert(v,m);checks++;};
const open=async missing=>{const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true});const errors=[];page.on('pageerror',e=>errors.push(e.message));const dialogs=[];page.on('dialog',d=>{dialogs.push(d.message());d.accept();});
 await page.goto(base+'/tests/.swipe.html');await page.evaluate(sbStub(missing));await page.evaluate(()=>HouzyPush.openInbox(window.sb));await page.waitForSelector('[data-ib-go="a"]');return {page,errors,dialogs};};
const swipe=async(page,sel,dx)=>{const b=await page.locator(sel).boundingBox();const y=b.y+b.height/2,x=b.x+b.width-40;await page.mouse.move(x,y);await page.mouse.down();for(let i=1;i<=8;i++)await page.mouse.move(x+dx*i/8,y);await page.mouse.up();await page.waitForTimeout(300);};
try{
 {const {page,errors}=await open(false);
  ok(!(await page.locator('[data-ib-del="a"]').evaluate(b=>{const r=b.getBoundingClientRect(),el=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return el===b;})),'delete button is hidden before swiping');
  await swipe(page,'[data-ib-go="a"]',-150);
  ok(await page.locator('[data-ib-del="a"]').evaluate(b=>{const r=b.getBoundingClientRect(),el=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return el===b;}),'swiping left reveals 删除');
  ok(!(await page.locator('[data-ib="back"]').count()),'the swipe did not open the notification');
  await page.locator('[data-ib-del="a"]').click();await page.waitForFunction(()=>!document.querySelector('[data-ib-go="a"]'));
  const del=await page.evaluate(()=>__calls.filter(c=>c.n==='notifications_delete'));
  ok(del.length===1&&del[0].a.p_id==='a','deletes exactly the swiped notification');
  ok(await page.locator('[data-ib-go="b"]').count()===1,'other notifications stay');
  await swipe(page,'[data-ib-go="b"]',-30);ok(!(await page.locator('[data-ib-go="b"]').evaluate(b=>b.dataset.open)),'a short swipe springs back closed');
  await page.locator('[data-ib-go="b"]').click();await page.waitForSelector('[data-ib="back"]');ok(true,'a normal tap still opens the notification');
  ok(!errors.length,'no page errors: '+errors.join(' | '));await page.close();}
 {const {page,dialogs}=await open(true);
  await swipe(page,'[data-ib-go="a"]',-150);await page.locator('[data-ib-del="a"]').click();await page.waitForTimeout(400);
  ok(dialogs.some(m=>/还没开通/.test(m)),'tells the user when the database script has not been run');
  ok(await page.locator('[data-ib-go="a"]').isVisible(),'the notification is not lost if delete fails');await page.close();}
 console.log('notification swipe delete: '+checks+' checks passed');
}finally{fs.rmSync('tests/.swipe.html',{force:true});await browser.close();server.close();}})().catch(e=>{console.error(e);process.exit(1);});

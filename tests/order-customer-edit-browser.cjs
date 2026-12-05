// 订单详情里能改客户名和配送地址：开单时打错（例如写成「11」）要能当场改正；改的是客户档案本身，
// 存到数据库后重新打开订单显示新名字；名字不能改成空；数据库没改到（没权限）要说出来，不能假装成功。
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const stub=`(()=>{const calls=window.__calls=[];const cust=window.__cust={id:'c1',name:'11',phone:'6589229920',address:'11'};window.__deny=false;
const profile={id:'u1',name:'Amy',role:'store_manager',store_id:'s1',active:true,region:'JB'};
const order=()=>({id:'o1',customer_id:'c1',order_no:'001-20261203-0001',amount:100,currency:'MYR',status:'pending_payment',payment_status:'unpaid',store_id:'s1',staff_id:'u1',created_at:'2026-12-03T08:00:00Z',stores:{name:'Austin',code:'001'},customers:{...cust},order_billing:null,profiles:{name:'管理员'},suppliers:null,designers:null});
function q(table){let single=false,upd=null,eqs={};const f={select(){return f},eq(k,v){eqs[k]=v;return f},neq(){return f},in(){return f},is(){return f},gte(){return f},lte(){return f},lt(){return f},gt(){return f},not(){return f},or(){return f},ilike(){return f},order(){return f},limit(){return f},range(){return f},
 single(){single=true;return f},maybeSingle(){single=true;return f},insert(){return f},update(v){upd=v;calls.push({update:table,v});return f},delete(){return f},upsert(){return f},
 then(ok,no){let data;if(upd&&table==='customers'){if(window.__deny||eqs.id!=='c1')data=[];else{Object.assign(cust,upd);data=[{id:'c1'}];}}
  else if(table==='orders')data=single?order():[];else data=single?null:[];return Promise.resolve({data,error:null,count:0}).then(ok,no);}};return f;}
window.supabase={createClient:()=>({auth:{getSession:async()=>({data:{session:{user:{id:'u1'}}}}),onAuthStateChange(){return {data:{subscription:{unsubscribe(){}}}}},signOut:async()=>({})},from:q,
 channel(){const c={on(){return c},subscribe(){return c}};return c},removeChannel(){},functions:{invoke:async()=>({data:null,error:null})},
 storage:{from:()=>({upload:async()=>({error:null}),getPublicUrl:()=>({data:{publicUrl:''}})})},
 rpc:async(name)=>{calls.push({rpc:name});if(name==='get_my_profile')return {data:profile,error:null};return {data:null,error:null};}})};})();`;
const server=http.createServer((q,s)=>{const p=path.join(process.cwd(),decodeURIComponent(new URL(q.url,'http://x').pathname));fs.readFile(p,(e,b)=>{if(e){s.writeHead(404);s.end();return;}s.writeHead(200,{'content-type':p.endsWith('.html')?'text/html; charset=utf-8':'application/javascript'});s.end(b);});});
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));const base=`http://127.0.0.1:${server.address().port}`;
const browser=await chromium.launch({channel:'chrome',headless:true});const errors=[],dialogs=[];let checks=0;const ok=(v,m)=>{assert(v,m);checks++;};
try{
 const page=await browser.newPage({viewport:{width:1280,height:1000}});page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>{dialogs.push(d.message());d.accept();});
 await page.route('**/*',r=>{const u=new URL(r.request().url());if(u.hostname==='127.0.0.1')return r.continue();if(u.pathname.includes('supabase'))return r.fulfill({contentType:'application/javascript',body:stub});if(u.hostname==='cdn.tailwindcss.com')return r.fulfill({contentType:'application/javascript',body:'window.tailwind={}'});return r.abort();});
 await page.addInitScript(()=>{addEventListener('DOMContentLoaded',()=>{const st=document.createElement('style');st.textContent='.hidden{display:none!important}';document.head.append(st);});});
 await page.goto(base+'/portal/staff.html');await page.waitForFunction(()=>typeof goto==='function'&&window.__calls?.some(c=>c.rpc==='get_my_profile'));await page.waitForTimeout(500);
 await page.evaluate(()=>openDetail('o1','orders'));await page.locator('#cust-edit-o1').waitFor({state:'attached'});
 ok(!(await page.locator('#ce-name-o1').isVisible()),'edit form stays folded until 修改 is pressed');
 await page.locator('.ow-meta-label button',{hasText:'修改'}).click();ok(await page.locator('#ce-name-o1').isVisible(),'修改 opens the form with the current name');
 ok(await page.locator('#ce-name-o1').inputValue()==='11','form starts from the saved name');
 await page.locator('#ce-name-o1').fill('');await page.locator('#cust-edit-o1 button').click();await page.waitForTimeout(200);
 ok(dialogs.some(m=>/不能空/.test(m))&&!(await page.evaluate(()=>__calls.some(c=>c.update==='customers'))),'empty name is refused before touching the database');
 await page.evaluate(()=>{window.__deny=true;});await page.locator('#ce-name-o1').fill('陈先生');await page.locator('#cust-edit-o1 button').click();await page.waitForTimeout(300);
 ok(dialogs.some(m=>/没有权限/.test(m)),'a save the database ignored is reported, not shown as done');
 await page.evaluate(()=>{window.__deny=false;});await page.locator('#ce-name-o1').fill('陈先生 Tan');await page.locator('#ce-addr-o1').fill('No 8, Jalan Austin 3, Johor Bahru');await page.locator('#cust-edit-o1 button').click();
 await page.locator('.ow-meta-value',{hasText:'陈先生 Tan'}).first().waitFor();
 ok(await page.evaluate(()=>__cust.name==='陈先生 Tan'&&__cust.address==='No 8, Jalan Austin 3, Johor Bahru'),'name and address are saved to the customer record');
 ok((await page.locator('.ow-meta').innerText()).includes('No 8, Jalan Austin 3'),'reopened order shows the new address');
 await page.screenshot({path:'/private/tmp/claude-501/s/989106501952/scratchpad/cust-edit.png',clip:{x:0,y:0,width:1280,height:1000}});
 ok(!errors.length,'no page errors: '+errors.join(' | '));
 console.log('order customer edit: '+checks+' checks passed');
}finally{await browser.close();server.close();}})().catch(e=>{console.error(e);process.exit(1);});

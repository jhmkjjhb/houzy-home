// 店员没开通时选 4 期会退回 2 期；开通的店员和店长可以直接选；总经理能看到这个勾选。
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const out='output/playwright/staff-installments';fs.mkdirSync(out,{recursive:true});
const stub=`(()=>{const calls=window.__calls=[];const S=window.__s={quote:{payable:true,seq:1,installments:2,pct:50,amount:500,currency:'MYR'},pay:{payable:true,seq:1,installments:2,amount:500,payment_url:'https://pay.example/r1',payment_id:'r1',customer_phone:'60167475446'}};
const profile={id:'u1',name:'Amy',store_id:'s1',active:true,...window.__who};
const order={id:'o1',order_no:'001-1',amount:1000,currency:'MYR',status:'pending_payment',payment_status:'unpaid',installments:2,pay_splits:[50,50],store_id:'s1',staff_id:'u1',created_at:'2026-11-04T08:00:00Z',stores:{name:'Austin',code:'001'},customers:{id:'c1',name:'王先生',phone:'60167475446',address:''},order_billing:null,profiles:{name:'Amy'}};
S.payments=[];S.markPaid=()=>{order.status='paid';order.payment_status='paid';S.quote={payable:false,reason:'paid'};S.payments=[{amount:1000,method:'hitpay',paid_at:'2026-11-05T00:00:00Z',verified_at:'2026-11-05T00:00:00Z'}];};
const rows={stores:[{id:'s1',name:'Austin',code:'001',active:true,region:'JB'}]};
function q(t){let one=false;const f={select(){return f},eq(){return f},neq(){return f},in(){return f},is(){return f},gte(){return f},lte(){return f},lt(){return f},gt(){return f},not(){return f},or(){return f},ilike(){return f},order(){return f},limit(){return f},range(){return f},single(){one=true;return f},maybeSingle(){one=true;return f},insert(){return f},update(){return f},delete(){return f},upsert(){return f},
 then(ok,no){let data=rows[t]||[];if(t==='orders')data=one?order:[order];else if(one)data=data[0]||null;return Promise.resolve({data,error:null,count:0}).then(ok,no);}};return f;}
window.supabase={createClient:()=>({auth:{getSession:async()=>({data:{session:window.__guest?null:{user:{id:'u1'}}}}),onAuthStateChange(){return {data:{subscription:{unsubscribe(){}}}}},signOut:async()=>({})},from:q,channel(){const c={on(){return c},subscribe(){return c}};return c},removeChannel(){},
 functions:{invoke:async(n,o)=>{calls.push({fn:n,body:o.body});if(S.fail)return {data:null,error:new Error('down')};if(o.body.action==='check'){if(S.paidOnCheck)S.markPaid();return {data:{reconciled:!!S.paidOnCheck},error:null};}if(S.paidOnPay&&n==='hitpay-customer-payment'){S.markPaid();return {data:{payable:false,reason:'paid',message:'这笔订单已付清',reconciled:true},error:null};}return {data:S.pay,error:null};}},storage:{from:()=>({})},
 rpc:async(n,a)=>{calls.push({rpc:n,args:a});if(n==='get_my_profile')return {data:profile,error:null};if(n==='get_payment_hold')return {data:{expires_at:new Date(Date.now()+3600e3).toISOString(),extend_count:0,expired_at:null,max_hold_days:60,max_expires_at:new Date(Date.now()+59*864e5).toISOString(),enabled:true},error:null};if(n==='extend_payment_hold'){if(S.holdFail)return {data:null,error:{message:'延期次数已用完'}};return {data:{expires_at:new Date(Date.now()+3*864e5).toISOString(),extend_count:1},error:null};}if(n==='order_customer_payment_quote')return {data:S.quote,error:null};
  if(n==='get_orders_by_phone')return {data:[{...order}],error:null};if(n==='get_order_statement_by_phone')return {data:{order,items:[],payments:S.payments},error:null};if(n==='get_order_detail_by_phone')return {data:{status:order.status},error:null};if(n==='get_order_timeline')return {data:[],error:null};if(n==='get_order_items_by_phone')return {data:{items:[]},error:null};
  return {data:null,error:null};}})};})();`;
const server=http.createServer((q,s)=>{const p=path.join(process.cwd(),decodeURIComponent(new URL(q.url,'http://x').pathname));fs.readFile(p,(e,b)=>{if(e){s.writeHead(404);s.end();return;}s.writeHead(200,{'content-type':p.endsWith('.html')?'text/html; charset=utf-8':p.endsWith('.js')?'application/javascript':'application/octet-stream'});s.end(b);});});
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));const base=`http://127.0.0.1:${server.address().port}`;
const browser=await chromium.launch({channel:'chrome',headless:true});const errors=[];let checks=0;const ok=(v,m)=>{assert(v,m);checks++;};
const open=async(url,who)=>{const c=await browser.newContext({viewport:{width:1100,height:1000}});await c.grantPermissions(['clipboard-read','clipboard-write'],{origin:base});const page=await c.newPage();page.on('pageerror',e=>errors.push(url+': '+e.message));
 page.__dialogs=[];page.on('dialog',d=>{page.__dialogs.push(d.message());d.accept();});
 await page.addInitScript(g=>{window.__who=g;addEventListener('DOMContentLoaded',()=>{const st=document.createElement('style');st.textContent='.hidden{display:none!important}';document.head.append(st);});},who);
 await page.route('**/*',r=>{const u=new URL(r.request().url());if(u.hostname==='127.0.0.1')return r.continue();if(u.pathname.includes('supabase'))return r.fulfill({contentType:'application/javascript',body:stub});if(u.hostname==='cdn.tailwindcss.com')return r.fulfill({contentType:'application/javascript',body:'window.tailwind={}'});return r.abort();});
 await page.goto(base+url);return page;};
try{
 const cases=[['no',{role:'staff',extra_roles:[]},false],['yes',{role:'staff',extra_roles:['installments']},true],['manager',{role:'store_manager',extra_roles:[]},true]];
 await Promise.all(cases.map(async([k,who,can])=>{
  const p=await open('/portal/staff.html',who);await p.waitForFunction(()=>typeof setInstallments==='function'&&window.__calls?.some(c=>c.rpc==='get_my_profile'));await p.waitForTimeout(500);
  const n=await p.evaluate(()=>{setInstallments(4);return document.querySelectorAll('#inst-splits input[id^=split-]').length;});
  ok(n===(can?4:2),k+': 4 instalments '+(can?'opens':'falls back to 2'));ok(p.__dialogs.length===(can?0:1),k+': message only when refused');
  if(can)ok(await p.evaluate(()=>[1,2,3,4].map(i=>+document.getElementById('split-'+i).value).join())==='40,30,20,10',k+': default split');
  if(can){const set=(i,v)=>p.evaluate(([i,v])=>{const el=document.getElementById('split-'+i);el.value=v;el.dispatchEvent(new Event('input'));el.dispatchEvent(new Event('change'));return [1,2,3,4,5].map(j=>+document.getElementById('split-'+j).value).join();},[i,v]);
   const five=()=>p.evaluate(()=>setInstallments(5));const st=k==='yes';
   await five();ok(await set(2,10)==='30,10,20,20,20',k+': lowering one raises the last');
   await five();ok(await set(1,40)===(st?'40,20,20,15,5':'40,20,20,19,1'),k+': raising one takes from the last, then the one before');
   await five();ok(await set(5,25)==='30,20,20,5,25',k+': changing the last takes from the one before');
   await five();ok(await set(3,2)===(st?'30,20,5,20,25':'30,20,2,20,28'),k+': floor for one instalment');
   await five();ok(await set(1,5)==='5,20,20,20,35',k+': first can go down to 5');
   await five();ok(await set(1,2)===(st?'5,20,20,20,35':'2,20,20,20,38'),k+': staff first stops at 5');
   await five();ok(await set(2,99)===(st?'5,80,5,5,5':'1,96,1,1,1'),k+': too much is capped, total stays 100');
   await five();ok(await set(4,'')===(st?'30,20,20,5,25':'30,20,20,1,29'),k+': empty box becomes the floor');}
 }));
 const gm=await open('/portal/staff.html',{role:'general_manager',extra_roles:[]});await gm.waitForFunction(()=>typeof saveUser==='function'&&window.__calls?.some(c=>c.rpc==='get_my_profile'));
 ok(await gm.evaluate(()=>EXTRA_ROLE_LABEL.installments)==='开 3–5 期付款','the switch is listed for each person');
 ok(!errors.length,errors.join());console.log('staff instalments page:',checks,'checks passed');
}catch(e){console.error(e);process.exitCode=1}finally{await browser.close();server.close();}})();

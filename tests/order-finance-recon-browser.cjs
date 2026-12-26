// 商品单进财务对账页：和整装混在一起不能记错单；退款要写清楚退多少、为什么不退；订单变动看得懂改前改后。
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const stub=`(()=>{const calls=window.__calls=[];
const reno={id:'p1',contract_no:'HZ-RC-1',customer_name:'魏莉莉',store:'AUSTIN',kind:'receipt',amount:5000,method:'bank_transfer',paid_on:'2026-12-25',reference:'232507',verified:true,created_by:'Amy',created_at:'2026-12-25T02:00:00Z'};
const o=(x)=>({source:'order',kind:'receipt',store:'AUSTIN',currency:'MYR',verified:true,created_by:'Amy',note:'',order_status:'in_production',order_terms:3,...x});
const items=[o({id:'i1',contract_no:'JBN-20261226-0001',customer_name:'陈先生',amount:7500,method:'transfer',paid_on:'2026-12-26',reference:'UOB991',seqs:[1,2],order_amount:10000,order_received:7500,created_at:'2026-12-26T03:00:00Z'}),
 o({id:'i2',contract_no:'SGP-20261226-0002',customer_name:'Tan',currency:'SGD',amount:200,method:'hitpay',paid_on:'2026-12-26',reference:null,seqs:[1],order_terms:1,order_amount:200,order_received:200,order_status:'cancelled',created_at:'2026-12-26T02:00:00Z'})];
const refunds=[{id:'r1',order_no:'JBN-20261220-0003',customer_name:'林小姐',store:'AUSTIN',currency:'MYR',reason:'cancelled',due:500,approved:300,payee:'Maybank · LIM · 88',approved_by:'店长 Amy',kept_reason:'订金不退',status:'open',created_by:'Amy',created_at:'2026-12-26T01:00:00Z',why:'客户不要了'}];
const changes=[{id:'c1',order_no:'JBN-20261226-0001',customer_name:'陈先生',store:'AUSTIN',currency:'MYR',kind:'order',created_by:'Amy',created_at:'2026-12-26T04:00:00Z',seen:false,before:{amount:9000,plan:[2700,6300],stages:[null,'before_ship'],customer:'陈先生',store:'AUSTIN'},after:{amount:9600,plan:[2700,3900,3000],stages:[null,'before_ship','on_arrival'],customer:'陈先生',store:'AUSTIN'}},
 {id:'c2',order_no:'JBN-20261220-0003',customer_name:'<img src=x onerror=window.__xss=1>',store:'AUSTIN',currency:'MYR',kind:'order',created_by:'Amy',created_at:'2026-12-26T01:00:00Z',seen:true,before:{status:'paid',amount:1000,plan:[500,500]},after:{status:'cancelled',amount:1000,plan:[500,500]}}];
window.supabase={createClient:()=>({auth:{getSession:async()=>({data:{session:{user:{id:'fin'}}}}),onAuthStateChange(){return {data:{subscription:{unsubscribe(){}}}}}},
 from(){const f={select(){return f},eq(){return f},in(){return f},order(){return f},limit(){return f},then(ok){return Promise.resolve({data:[],error:null}).then(ok)}};return f},
 channel(){const c={on(){return c},subscribe(){return c}};return c},removeChannel(){},functions:{invoke:async()=>({data:null,error:null})},storage:{from:()=>({})},
 rpc:async(name,args)=>{calls.push({rpc:name,args});
  if(name==='finance_boot')return {data:{targets:{role:'finance',finance:true,all_stores:[],stores:[],projects:[]},counts:{recon:4}},error:null};
  if(name==='renovation_payment_reconcile_list')return {data:[reno],error:null};
  if(name==='order_finance_recon')return location.search.includes('off')?{data:null,error:{message:'Could not find the function public.order_finance_recon in the schema cache'}}:{data:{items,refunds,changes},error:null};
  if(name==='renovation_finance_overview')return {data:{projects:[],orders:[],months:[]},error:null};
  if(name==='finance_receipt_check')return {data:[{month:'all',currency:'MYR',registered:20000,confirmed:7500,waiting:12500,problem:0,oldest_days:12},{month:'now',currency:'MYR',registered:12500,confirmed:0,waiting:12500,problem:0,oldest_days:12}],error:null};
  if(name==='finance_counts')return {data:{recon:4},error:null};
  return {data:null,error:null}}})};})();`;
const server=http.createServer((q,s)=>{const p=path.join(process.cwd(),decodeURIComponent(new URL(q.url,'http://x').pathname));fs.readFile(p,(e,b)=>{if(e){s.writeHead(404);s.end();return;}s.writeHead(200,{'content-type':p.endsWith('.html')?'text/html; charset=utf-8':p.endsWith('.js')?'application/javascript':p.endsWith('.css')?'text/css':'image/png'});s.end(b);});});
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));const base=`http://127.0.0.1:${server.address().port}`;
const browser=await chromium.launch({channel:'chrome',headless:true});let checks=0;const ok=(v,m)=>{assert(v,m);checks++;};
const page=await browser.newPage({serviceWorkers:'block',viewport:{width:1100,height:900}});const errors=[];page.on('pageerror',e=>errors.push(e.message));
let answers=[];page.on('dialog',d=>d.accept(answers.shift()??''));
await page.route('**/*',r=>{const u=new URL(r.request().url());if(u.hostname==='127.0.0.1')return r.continue();if(u.pathname.includes('supabase'))return r.fulfill({contentType:'application/javascript',body:stub});return r.abort();});
try{
 const S=process.env.SHOT_DIR,shot=async n=>{if(S)await page.screenshot({path:S+'/'+n+'.png',fullPage:true});};
 await page.goto(base+'/portal/finance.html?tab=recon');await page.waitForSelector('[data-recon][data-id="i1"]');await shot('recon');
 const txt=()=>page.locator('#view').innerText();let v=await txt();
 ok(/第 1、2 期 \/ 共 3 期/.test(v)&&/还欠 RM 2,500.00/.test(v),'shows which terms and what is still owed');ok(/RM 12,500.00 \+ SGD 200.00/.test(v),'currencies are not added together');
 ok(!(await page.locator('[data-recon-void="i1"],[data-recon-date="i1"]').count())&&await page.locator('[data-recon-void="p1"]').count()===1,'void/date only for renovation receipts');
 const last=n=>page.evaluate(n=>__calls.filter(c=>c.rpc===n).map(c=>c.args).pop(),n);
 await page.click('[data-recon="ok"][data-id="i1"]');await page.waitForFunction(()=>__calls.some(c=>c.rpc==='order_finance_reconcile'));ok((await last('order_finance_reconcile')).p_item==='i1'&&!(await last('renovation_payment_reconcile')),'goods receipt goes to the goods function');
 await page.waitForTimeout(200);await page.click('[data-recon="ok"][data-id="p1"]');await page.waitForFunction(()=>__calls.some(c=>c.rpc==='renovation_payment_reconcile'));ok((await last('renovation_payment_reconcile')).p_payment==='p1','renovation unchanged');await page.waitForTimeout(200);
 // 退款
 const f=page.locator('[data-refund-form="r1"]');ok(!(await f.isVisible()),'form closed first');await page.click('.btn[data-refund-open="r1"]');await shot('refund');
 ok(!(await f.locator('[name=amount]').count())&&/批准人 店长 Amy/.test(await txt())&&/Maybank · LIM · 88/.test(await txt()),'approved amount is fixed, shows who approved and where to pay');
 await f.locator('[type=submit]').click();await page.waitForTimeout(150);ok(/参考号/.test(await page.locator('#msg').textContent())&&!(await last('order_finance_refund_act')),'needs a reference');
 await f.locator('[name=ref]').fill('RF1');await f.locator('[type=submit]').click();await page.waitForFunction(()=>__calls.some(c=>c.rpc==='order_finance_refund_act'));
 const a=await last('order_finance_refund_act');ok(a.p_due===500&&a.p_amount===300&&a.p_method==='transfer'&&a.p_reference==='RF1','pays exactly what was approved');await page.waitForTimeout(200);
 answers=['账号不对'];await page.click('[data-refund-back="r1"]');await page.waitForFunction(()=>__calls.some(c=>c.rpc==='refund_return'));ok((await last('refund_return')).p_reason==='账号不对','can send back');await page.waitForTimeout(200);
 const chk=await page.locator('.rc-chk').innerText();ok(/本月/.test(chk)&&/RM 20,000.00/.test(chk)&&/RM 12,500.00/.test(chk)&&/12 天没确认/.test(chk),'registered vs really received');
 ok(await page.locator('[data-recon="ok"][data-id="i2"]').innerText()==='HitPay 已收到'&&await page.locator('[data-recon="ok"][data-id="i1"]').innerText()==='银行已到账','button says what is being confirmed');
 ok(!(await page.locator('[data-tab="record"]').count()),'finance cannot record paid without approval');
 // 变动
 await page.click('[data-recon-scope="changes"]');await page.waitForSelector('.rc-chg');await shot('changes');v=await txt();
 ok(/RM 9,000.00 → RM 9,600.00（加 RM 600.00）/.test(v)&&/2 期（RM 2,700.00 \/ RM 6,300.00） → 3 期/.test(v)&&/退单（原来是已付款）/.test(v),'before and after');ok(!(await page.evaluate(()=>window.__xss)),'names are escaped');
 await page.click('[data-changes-seen]');await page.waitForFunction(()=>__calls.some(c=>c.rpc==='order_finance_changes_seen'));ok(JSON.stringify((await last('order_finance_changes_seen')).p_ids)==='["c1"]','only unseen');
 await page.waitForTimeout(200);await page.setViewportSize({width:390,height:844});await shot('changes-m');await page.click('[data-recon-scope="todo"]');await page.waitForSelector('[data-id="i1"]');await page.click('.btn[data-refund-open="r1"]');await shot('recon-m');
 ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'no sideways scroll on phone');await page.setViewportSize({width:1100,height:900});
 await page.goto(base+'/portal/finance.html?tab=overview');await page.waitForSelector('text=笔退款待付款');ok(/3 笔收款待对账/.test(await txt()),'home queue');await shot('home');
 // 数据库还没跑：整装照旧
 await page.goto(base+'/portal/finance.html?tab=recon&off=1');await page.waitForSelector('[data-id="p1"]');ok(/还没开通/.test(await txt()),'renovation still works before the SQL is run');
 ok(!errors.length,'no page errors: '+errors.join(' | '));console.log('order finance recon page: '+checks+' checks passed');
}finally{await browser.close();server.close();}})().catch(e=>{console.error(e);process.exit(1);});

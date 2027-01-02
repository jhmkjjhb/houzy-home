// 店长批退款：退多少、退到哪里、为什么不退要写清楚才送得出去；大额提示要老板批；工资、补批也在同一页。
// 整装页：只能申请退款，不能直接登记；店员后台看得到「收款对账」入口。
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const stub=`(()=>{const calls=window.__calls=[];const owner=location.search.includes('owner');
const refunds=[{id:'r1',order_no:'JBN-1',customer_name:'<img src=x onerror=window.__xss=1>',store:'AUSTIN',currency:'MYR',reason:'cancelled',due:500,payee:'',returned_note:'财务退回：账号不对',created_by:'Amy',created_at:'2026-12-26T01:00:00Z',order_amount:1000,received:500,why:'客户不要了'},
 {id:'r2',order_no:'HZ-9',customer_name:'魏小姐',store:'AUSTIN',currency:'MYR',reason:'reno',due:8000,payee:'Public 88',returned_note:'',created_by:'小李',created_at:'2026-12-26T02:00:00Z',why:'减项'}];
const late=[{id:'e1',payee:'TNB',amount:320,currency:'MYR',paid_on:'2026-12-28',where:'AUSTIN · 门店开销',created_by:'Fin',note:''}];
window.supabase={createClient:()=>({auth:{getSession:async()=>({data:{session:{user:{id:'me'}}}}),onAuthStateChange(){return {data:{subscription:{unsubscribe(){}}}}}},
 from(){const f={select(){return f},eq(){return f},in(){return f},order(){return f},limit(){return f},then(ok){return Promise.resolve({data:[],error:null}).then(ok)}};return f},
 channel(){const c={on(){return c},subscribe(){return c}};return c},removeChannel(){},functions:{invoke:async()=>({data:null,error:null})},storage:{from:()=>({})},
 rpc:async(name,args)=>{calls.push({rpc:name,args});
  if(name==='finance_boot')return {data:{targets:{role:owner?'superadmin':'store_manager',finance:owner,all_stores:[],stores:[],projects:[]},counts:{approve:3}},error:null};
  if(name==='approval_list')return {data:{limit:5000,owner,refunds,late,payslips:owner?[{id:'p1',fp:'f1',month:'2026-12',store:'AUSTIN',staff_name:'<img src=x onerror=window.__xss=1>',base:31000.5,gross:31000.5,net:31000.5,submitted_by:'Fin'}]:[]},error:null};
  if(name==='renovation_finance_overview')return {data:{projects:[],orders:[],months:[]},error:null};
  if(name==='renovation_expense_list')return {data:[],error:null};
  if(name==='finance_counts')return {data:{approve:3},error:null};
  return {data:null,error:null}}})};})();`;
const server=http.createServer((q,s)=>{const u=new URL(q.url,'http://x');if(u.pathname==='/reno'){s.writeHead(200,{'content-type':'text/html; charset=utf-8'});s.end('<div id="actual-payments"></div><script src="/portal/renovation/finance-view.js"></script><script src="/portal/renovation/finance-staff.js"></script>');return;}
 fs.readFile(path.join(process.cwd(),decodeURIComponent(u.pathname)),(e,b)=>{if(e){s.writeHead(404);s.end();return;}const p=u.pathname;s.writeHead(200,{'content-type':p.endsWith('.html')?'text/html; charset=utf-8':p.endsWith('.js')?'application/javascript':p.endsWith('.css')?'text/css':'image/png'});s.end(b);});});
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));const base=`http://127.0.0.1:${server.address().port}`;
const browser=await chromium.launch({channel:'chrome',headless:true});let checks=0;const ok=(v,m)=>{assert(v,m);checks++;};
const page=await browser.newPage({serviceWorkers:'block',viewport:{width:1100,height:900}});const errors=[];page.on('pageerror',e=>errors.push(e.message));let answers=[];page.on('dialog',d=>d.accept(answers.shift()??''));
await page.route('**/*',r=>{const u=new URL(r.request().url());if(u.hostname==='127.0.0.1')return r.continue();if(u.pathname.includes('supabase'))return r.fulfill({contentType:'application/javascript',body:stub});return r.abort();});
const S=process.env.SHOT_DIR,shot=async n=>{if(S)await page.screenshot({path:S+'/'+n+'.png',fullPage:true});};
const last=n=>page.evaluate(n=>__calls.filter(c=>c.rpc===n).map(c=>c.args).pop(),n),msg=()=>page.locator('#msg').textContent(),wait=n=>page.waitForFunction(n=>__calls.some(c=>c.rpc===n),n);
try{
 await page.goto(base+'/portal/finance.html?tab=approve');const f=page.locator('[data-ra-form="r1"]');await f.waitFor();await shot('approve');
 const v=await page.locator('#view').innerText();ok(/财务退回：账号不对/.test(v)&&/客户不要了/.test(v)&&/超过 RM 5,000.00 要总经理/.test(v)&&!/工资条待批准/.test(v),'manager sees why, the return note and the limit');ok(!(await page.evaluate(()=>window.__xss)),'escaped');
 await f.locator('[type=submit]').click();await page.waitForTimeout(120);ok(/退到哪里/.test(await msg())&&!(await last('refund_approve')),'needs where to pay');
 await f.locator('[name=payee]').fill('Maybank 1');await f.locator('[name=amount]').fill('300');await f.locator('[type=submit]').click();await page.waitForTimeout(120);ok(/200.00 不退，请写原因/.test(await msg())&&!(await last('refund_approve')),'partial needs a reason');
 await f.locator('[name=why]').fill('订金不退');await f.locator('[type=submit]').click();await wait('refund_approve');const a=await last('refund_approve');ok(a.p_refund==='r1'&&a.p_due===500&&a.p_amount===300&&a.p_payee==='Maybank 1'&&a.p_kept_reason==='订金不退','sends approval');await page.waitForTimeout(250);
 answers=['不同意',''];await page.click('[data-ra-none="r2"]');await page.waitForFunction(()=>__calls.filter(c=>c.rpc==='refund_approve').length===2);const n=await last('refund_approve');ok(n.p_refund==='r2'&&n.p_amount===0&&n.p_kept_reason==='不同意','refuse with reason');await page.waitForTimeout(250);
 await page.click('[data-late-ok="e1"]');await wait('expense_late_act');ok((await last('expense_late_act')).p_ok===true,'late approval');await page.waitForTimeout(250);
 await page.setViewportSize({width:390,height:844});await shot('approve-m');ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'phone fits');await page.setViewportSize({width:1100,height:900});
 await page.goto(base+'/portal/finance.html?tab=approve&owner=1');await page.waitForSelector('[data-ps-ok]');ok(await page.locator('[data-tab="record"]').count()===1&&!/要总经理/.test(await page.locator('#view').innerText()),'owner has no limit');
 await page.click('[data-ps-ok]');await wait('payroll_review');const p=await last('payroll_review');ok(p.p_items[0].id==='p1'&&p.p_items[0].fp==='f1'&&p.p_ok===true&&!(await page.evaluate(()=>window.__xss)),'payslip approval carries the figures seen');
 // 整装页
 await page.goto(base+'/reno');await page.evaluate(()=>{window.__c=[];const sb={rpc:async(n,a)=>{__c.push({n,a});return n==='renovation_payment_view'?{data:{summary:{total:10000,original_total:10000,paid:3000,received:3000,refunded:0,pending:0,balance:7000,status:'partial',additions_total:0,deductions_total:0},entries:[],installments:[{number:1,name:'定金',amount:4000,paid:3000,balance:1000}]}}:{data:n==='renovation_refund_status'?(window.__rs||[]):null}},from(){const f={select(){return f},eq(){return Promise.resolve({data:[]})}};return f}};
  window.__load=()=>RenoFinance.load({sb,project:{id:'P',state:'confirmed',revision:1,contract_no:'HZ'},actor:{id:'x',role:'store_manager'},onChange:async()=>{},canSave:()=>true});return __load();});
 ok(await page.locator('[data-field="kind"] option').count()===1,'cannot record a refund directly');await page.click('[data-refund-box] summary');await page.fill('[data-rf="amount"]','3500');await page.fill('[data-rf="reason"]','减项');await page.selectOption('[data-rf="installment"]','1');
 await page.click('[data-refund-ask]');ok(/不能超过/.test(await page.locator('[data-feedback]').textContent()),'capped at money received');await page.fill('[data-rf="amount"]','1000');await page.fill('[data-rf="payee"]','Public 88');await page.click('[data-refund-ask]');
 await page.waitForFunction(()=>__c.some(c=>c.n==='renovation_refund_request'));const q=await page.evaluate(()=>__c.find(c=>c.n==='renovation_refund_request').a);ok(q.p_amount===1000&&q.p_installment===1&&q.p_reason==='减项'&&q.p_payee==='Public 88','request sent');
 await page.evaluate(()=>{window.__rs=[{status:'open',due:1000,approved:null,returned_note:'',can:true}];return __load();});await page.waitForSelector('text=等店长或上级批准');ok(!(await page.locator('[data-refund-box]').count()),'one at a time');
 ok(!errors.length,'no page errors: '+errors.join(' | '));console.log('refund approval pages: '+checks+' checks passed');
}finally{await browser.close();server.close();}})().catch(e=>{console.error(e);process.exit(1);});

// 财务改收款日期：收款对账每笔有「改日期」，要填新日期和原因，调用 renovation_payment_set_date；格式不对或不写原因都不改。
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const stub=`(()=>{const calls=window.__calls=[];
const pay={id:'p1',contract_no:'HZ-RC-1',customer_name:'魏莉莉',store:'AUSTIN',kind:'receipt',amount:5000,method:'bank',paid_on:'2026-08-28',reference:'232507',verified:true,reconcile_status:'problem',reconcile_note:'重复'};
window.supabase={createClient:()=>({auth:{getSession:async()=>({data:{session:{user:{id:'fin'}}}}),onAuthStateChange(){return {data:{subscription:{unsubscribe(){}}}}}},
 from(){const f={select(){return f},eq(){return f},in(){return f},order(){return f},limit(){return f},then(ok){return Promise.resolve({data:[],error:null}).then(ok)}};return f},
 channel(){const c={on(){return c},subscribe(){return c}};return c},removeChannel(){},functions:{invoke:async()=>({data:null,error:null})},storage:{from:()=>({})},
 rpc:async(name,args)=>{calls.push({rpc:name,args});
  if(name==='finance_boot')return {data:{targets:{role:'finance',finance:true,all_stores:[],stores:[],projects:[]},counts:{}},error:null};
  if(name==='renovation_payment_reconcile_list')return {data:[pay],error:null};
  if(name==='finance_counts')return {data:{},error:null};
  return {data:null,error:null};}})};})();`;
const server=http.createServer((q,s)=>{const p=path.join(process.cwd(),decodeURIComponent(new URL(q.url,'http://x').pathname));fs.readFile(p,(e,b)=>{if(e){s.writeHead(404);s.end();return;}s.writeHead(200,{'content-type':p.endsWith('.html')?'text/html; charset=utf-8':p.endsWith('.js')?'application/javascript':p.endsWith('.css')?'text/css':'image/png'});s.end(b);});});
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));const base=`http://127.0.0.1:${server.address().port}`;
const browser=await chromium.launch({channel:'chrome',headless:true});let checks=0;const ok=(v,m)=>{assert(v,m);checks++;};
const page=await browser.newPage({viewport:{width:1100,height:900}});const errors=[];page.on('pageerror',e=>errors.push(e.message));
let answers=[];page.on('dialog',d=>d.accept(answers.shift()??''));
await page.route('**/*',r=>{const u=new URL(r.request().url());if(u.hostname==='127.0.0.1')return r.continue();if(u.pathname.includes('supabase'))return r.fulfill({contentType:'application/javascript',body:stub});return r.abort();});
try{
 await page.goto(base+'/portal/finance.html?tab=recon');await page.waitForSelector('[data-recon-date="p1"]');ok(true,'each payment has 改日期');
 const sets=()=>page.evaluate(()=>__calls.filter(c=>c.rpc==='renovation_payment_set_date').length);
 answers=['2026/8/30'];await page.click('[data-recon-date="p1"]');await page.waitForTimeout(200);
 ok(/格式不对/.test(await page.locator('#msg').textContent())&&!(await sets()),'bad date format changes nothing');
 answers=['2026-08-30','   '];await page.click('[data-recon-date="p1"]');await page.waitForTimeout(200);
 ok(/没写原因/.test(await page.locator('#msg').textContent())&&!(await sets()),'no reason changes nothing');
 answers=['2026-08-30','照银行流水，实际 8/30 到账'];await page.click('[data-recon-date="p1"]');await page.waitForFunction(()=>__calls.some(c=>c.rpc==='renovation_payment_set_date'));
 const a=await page.evaluate(()=>__calls.find(c=>c.rpc==='renovation_payment_set_date').args);
 ok(a.p_payment==='p1'&&a.p_date==='2026-08-30'&&a.p_reason==='照银行流水，实际 8/30 到账','sends payment, new date and reason');
 await page.waitForTimeout(200);ok(/已改成 2026-08-30/.test(await page.locator('#msg').textContent()),'confirms the new date');
 answers=[''];await page.click('[data-recon-void="p1"]');await page.waitForTimeout(200);
 ok(!(await page.evaluate(()=>__calls.some(c=>c.rpc==='renovation_payment_finance_void'))),'cancelling the void changes nothing');
 answers=['重复登记'];await page.click('[data-recon-void="p1"]');await page.waitForFunction(()=>__calls.some(c=>c.rpc==='renovation_payment_finance_void'));
 const v=await page.evaluate(()=>__calls.find(c=>c.rpc==='renovation_payment_finance_void').args);ok(v.p_payment==='p1'&&v.p_reason==='重复登记','finance voids the duplicate with a reason');
 await page.waitForTimeout(200);ok(/已作废/.test(await page.locator('#msg').textContent()),'confirms the void');
 ok(!errors.length,'no page errors: '+errors.join(' | '));
 console.log('payment set date + void: '+checks+' checks passed');
}finally{await browser.close();server.close();}})().catch(e=>{console.error(e);process.exit(1);});

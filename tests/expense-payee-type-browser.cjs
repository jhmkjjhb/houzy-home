// 兑换人民币：财务在「分小类」里选「兑换人民币」，必须填人民币金额，保存调用 expense_to_fx_exchange（不是普通分小类）；
// 记支付：菜单有「记支付」，打开是已勾「已经付了」的表单，下面列最近已付记录。非财务看不到这两个。
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
// 请款单收款账户要标个人户 / 公司户
const stub=role=>`(()=>{const calls=window.__calls=[];const today=new Date().toISOString().slice(0,10);
const oh={id:'o1',status:'paid',payee:'UOB 转账',amount:10000,currency:'MYR',category:'overhead',store_id:'s1',store_name:'JB',doc_type:'receipt',docs:[],spent_on:today,paid_on:today,creator:'Fin'};
window.supabase={createClient:()=>({auth:{getSession:async()=>({data:{session:{user:{id:'fin'}}}}),onAuthStateChange(){return {data:{subscription:{unsubscribe(){}}}}}},
 from(){const f={select(){return f},eq(){return f},in(){return f},order(){return f},limit(){return f},then(ok){return Promise.resolve({data:[],error:null}).then(ok)}};return f},
 channel(){const c={on(){return c},subscribe(){return c}};return c},removeChannel(){},functions:{invoke:async()=>({data:null,error:null})},
 storage:{from:()=>({upload:async()=>({error:null}),createSignedUrl:async()=>({data:{signedUrl:''},error:null})})},
 rpc:async(name,args)=>{calls.push({rpc:name,args});
  if(name==='finance_boot')return {data:{targets:{role:'${role}',finance:${role==='finance'},all_stores:[],stores:[],projects:[{id:'p1',kind:'project',contract_no:'HZ-RC-TEST',address:'1 Jalan Test',customer_name:'Test',work_orders:[]}]},counts:{}},error:null};
  if(name==='renovation_expense_list')return {data:args.p_scope==='all'?[oh]:[],error:null};
  if(name==='expense_to_fx_exchange')return {data:{rate:'1 MYR = 1.55 CNY'},error:null};
  return {data:null,error:null};}})};})();`;
const server=http.createServer((q,s)=>{const p=path.join(process.cwd(),decodeURIComponent(new URL(q.url,'http://x').pathname));fs.readFile(p,(e,b)=>{if(e){s.writeHead(404);s.end();return;}s.writeHead(200,{'content-type':p.endsWith('.html')?'text/html; charset=utf-8':p.endsWith('.js')?'application/javascript':p.endsWith('.css')?'text/css':'image/png'});s.end(b);});});
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));const base=`http://127.0.0.1:${server.address().port}`;
const browser=await chromium.launch({channel:'chrome',headless:true});let checks=0;const ok=(v,m)=>{assert(v,m);checks++;};
const open=async(role,tab)=>{const page=await browser.newPage({viewport:{width:1100,height:900}});const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
 await page.route('**/*',r=>{const u=new URL(r.request().url());if(u.hostname==='127.0.0.1')return r.continue();if(u.pathname.includes('supabase'))return r.fulfill({contentType:'application/javascript',body:stub(role)});return r.abort();});
 await page.goto(base+'/portal/finance.html?tab='+tab);await page.waitForFunction(()=>window.__calls?.some(c=>c.rpc==='finance_boot'));await page.waitForTimeout(500);return {page,errors};};
try{
 // 请款单：填了收款账号就必须选「个人户 / 公司户」，财务转账前一眼看出是付给个人还是公司
 {const {page,errors}=await open('supervisor','new');
  if(await page.locator('[data-recent="0"]').count())await page.locator('[data-recent="0"]').click();await page.locator('[data-cat]').first().click();
  await page.locator('[data-part="0"][data-k="amount"]').fill('800');
  await page.locator('[data-f="payee"]').fill('Ah Seng 水电');
  await page.locator('[data-f="bank"]').fill('Maybank 1234 5678 9012');
  await page.locator('input[data-shot][multiple]').setInputFiles('portal/pay-duitnow-qr.png');await page.waitForTimeout(300);
  const submit=page.locator('button',{hasText:/提交/}).last();
  await submit.click();await page.waitForTimeout(300);
  ok(/个人户还是公司户/.test(await page.locator('#msg').textContent()),'asks personal or company account when an account number is given');
  ok(!(await page.evaluate(()=>__calls.some(c=>c.rpc==='renovation_expense_submit'))),'not submitted without the account type');
  await page.locator('[data-f="bank_type"]').selectOption('公司');
  await submit.click();await page.waitForFunction(()=>__calls.some(c=>c.rpc==='renovation_expense_submit'));
  const d=await page.evaluate(()=>__calls.find(c=>c.rpc==='renovation_expense_submit').args.p_data);
  ok(d.payee_bank==='公司户 · Maybank 1234 5678 9012','account type is saved in front of the account: '+d.payee_bank);
  ok(!errors.length,'no page errors: '+errors.join(' | '));await page.close();}
 // 没填账号（例如付现金）不强制选
 {const {page}=await open('supervisor','new');
  if(await page.locator('[data-recent="0"]').count())await page.locator('[data-recent="0"]').click();await page.locator('[data-cat]').first().click();await page.locator('[data-part="0"][data-k="amount"]').fill('50');
  await page.locator('[data-f="payee"]').fill('Cash worker');await page.locator('input[data-shot][multiple]').setInputFiles('portal/pay-duitnow-qr.png');await page.waitForTimeout(300);
  await page.locator('button',{hasText:/提交/}).last().click();await page.waitForFunction(()=>__calls.some(c=>c.rpc==='renovation_expense_submit'));
  ok((await page.evaluate(()=>__calls.find(c=>c.rpc==='renovation_expense_submit').args.p_data.payee_bank))==='','no account → nothing forced, saved empty');await page.close();}
 console.log('payee account type: '+checks+' checks passed');
}finally{await browser.close();server.close();}})().catch(e=>{console.error(e);process.exit(1);});

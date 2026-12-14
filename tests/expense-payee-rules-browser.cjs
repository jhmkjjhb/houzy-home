// 兑换人民币：财务在「分小类」里选「兑换人民币」，必须填人民币金额，保存调用 expense_to_fx_exchange（不是普通分小类）；
// 记支付：菜单有「记支付」，打开是已勾「已经付了」的表单，下面列最近已付记录。非财务看不到这两个。
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
// 对公要发票、对私要 IC/护照号 + 收据：只提示不卡；IC 单独存（expense_payee_id_set），列表按权限显示
const stub=role=>`(()=>{const calls=window.__calls=[];const today=new Date().toISOString().slice(0,10);
const oh={id:'o1',status:'paid',payee:'UOB 转账',amount:10000,currency:'MYR',category:'overhead',store_id:'s1',store_name:'JB',doc_type:'receipt',docs:[],spent_on:today,paid_on:today,creator:'Fin'};
window.supabase={createClient:()=>({auth:{getSession:async()=>({data:{session:{user:{id:'fin'}}}}),onAuthStateChange(){return {data:{subscription:{unsubscribe(){}}}}}},
 from(){const f={select(){return f},eq(){return f},in(){return f},order(){return f},limit(){return f},then(ok){return Promise.resolve({data:[],error:null}).then(ok)}};return f},
 channel(){const c={on(){return c},subscribe(){return c}};return c},removeChannel(){},functions:{invoke:async()=>({data:null,error:null})},
 storage:{from:()=>({upload:async()=>({error:null}),createSignedUrl:async()=>({data:{signedUrl:''},error:null})})},
 rpc:async(name,args)=>{calls.push({rpc:name,args});
  if(name==='expense_payee_ids')return {data:${role==='finance'}?{x1:'900101-01-1234'}:{x1:'****1234'},error:null};
  if(name==='renovation_expense_list')return {data:[{id:'x1',status:'approved',payee:'Ali',amount:800,currency:'MYR',category:'labour',doc_type:'invoice',docs:[],spent_on:'2026-12-14',creator:'Lim',project_id:'p1',contract_no:'HZ-RC-TEST',store_name:'JB',payee_bank:'个人户 · Maybank 1'},{id:'x2',status:'approved',payee:'ABC Sdn Bhd',amount:900,currency:'MYR',category:'material',doc_type:'receipt',docs:[],spent_on:'2026-12-14',creator:'Lim',project_id:'p1',contract_no:'HZ-RC-TEST',store_name:'JB',payee_bank:'公司户 · CIMB 2'},{id:'x3',status:'approved',payee:'Ah Kow',amount:100,currency:'MYR',category:'labour',doc_type:'claim',docs:[],spent_on:'2026-12-14',creator:'Lim',project_id:'p1',contract_no:'HZ-RC-TEST',store_name:'JB',payee_bank:'个人户 · RHB 3'}],error:null};
  if(name==='renovation_expense_submit')return {data:{id:'new1',status:'approved'},error:null};
  if(name==='finance_counts')return {data:{},error:null};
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
 // 1. 监理请款：个人户显示 IC 框和收据提示；不填也能交（只提示）；填了就单独存 IC
 {const {page,errors}=await open('supervisor','new');
  if(await page.locator('[data-recent="0"]').count())await page.locator('[data-recent="0"]').click();
  await page.locator('[data-cat]').first().click();await page.locator('[data-part="0"][data-k="amount"]').fill('800');
  await page.locator('[data-f="payee"]').fill('Ali');await page.locator('[data-f="bank"]').fill('Maybank 1');
  await page.locator('[data-f="bank_type"]').selectOption('个人');await page.waitForTimeout(200);
  ok(await page.locator('[data-f="payee_id"]').isVisible(),'personal account shows the IC / passport box');
  ok(/收据 Receipt/.test(await page.locator('#view').innerText()),'personal account reminds to get a handwritten receipt');
  await page.locator('[data-f="payee_id"]').fill('900101-01-1234');
  await page.locator('input[data-shot][multiple]').setInputFiles('portal/pay-duitnow-qr.png');await page.waitForTimeout(300);
  await page.locator('button',{hasText:/提交/}).last().click();await page.waitForFunction(()=>__calls.some(c=>c.rpc==='expense_payee_id_set'));
  const a=await page.evaluate(()=>__calls.find(c=>c.rpc==='expense_payee_id_set').args);
  ok(a.p_no==='900101-01-1234','IC is saved through expense_payee_id_set');
  const sub=await page.evaluate(()=>__calls.find(c=>c.rpc==='renovation_expense_submit').args.p_data);
  ok(!JSON.stringify(sub).includes('900101'),'IC is not put into the normal request (so it never shows in pushes)');
  ok(!errors.length,'no page errors: '+errors.join(' | '));await page.close();}
 // 2. 公司户：提示要正式发票；选了收据会警告，但照样能交
 {const {page}=await open('supervisor','new');
  if(await page.locator('[data-recent="0"]').count())await page.locator('[data-recent="0"]').click();
  await page.locator('[data-f="bank"]').fill('CIMB 2');await page.locator('[data-f="bank_type"]').selectOption('公司');await page.waitForTimeout(200);
  ok(/正式发票 Invoice/.test(await page.locator('#view').innerText()),'company account asks for a formal invoice');
  ok(await page.locator('[data-f="payee_id"]').count()===0,'company account does not ask for IC');await page.close();}
 // 3. 财务待付款：对公无发票、对私缺收据 都标出来；IC 全号只给财务
 {const {page,errors}=await open('finance','pay');await page.waitForTimeout(600);const t=await page.locator('#view').innerText();
  ok(/对公转账：还没看到正式发票/.test(t),'flags company payment without an invoice');
  ok(/对私转账要收据/.test(t),'flags personal payment whose document is an invoice, not a receipt');
  ok(/900101-01-1234/.test(t),'finance sees the full IC');
  ok(!errors.length,'no page errors: '+errors.join(' | '));await page.close();}
 console.log('payee rules: '+checks+' checks passed');
}finally{await browser.close();server.close();}})().catch(e=>{console.error(e);process.exit(1);});

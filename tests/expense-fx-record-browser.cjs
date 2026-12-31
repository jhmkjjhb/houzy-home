// 兑换人民币：财务在「分小类」里选「兑换人民币」，必须填人民币金额，保存调用 expense_to_fx_exchange（不是普通分小类）；
// 记支付：菜单有「记支付」，打开是已勾「已经付了」的表单，下面列最近已付记录。非财务看不到这两个。
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const stub=role=>`(()=>{const calls=window.__calls=[];const today=new Date().toISOString().slice(0,10);
const oh={id:'o1',status:'paid',payee:'UOB 转账',amount:10000,currency:'MYR',category:'overhead',store_id:'s1',store_name:'JB',doc_type:'receipt',docs:[],spent_on:today,paid_on:today,creator:'Fin'};
window.supabase={createClient:()=>({auth:{getSession:async()=>({data:{session:{user:{id:'fin'}}}}),onAuthStateChange(){return {data:{subscription:{unsubscribe(){}}}}}},
 from(){const f={select(){return f},eq(){return f},in(){return f},order(){return f},limit(){return f},then(ok){return Promise.resolve({data:[],error:null}).then(ok)}};return f},
 channel(){const c={on(){return c},subscribe(){return c}};return c},removeChannel(){},functions:{invoke:async()=>({data:null,error:null})},
 storage:{from:()=>({upload:async()=>({error:null}),createSignedUrl:async()=>({data:{signedUrl:''},error:null})})},
 rpc:async(name,args)=>{calls.push({rpc:name,args});
  if(name==='finance_boot')return {data:{targets:{role:'${role==='finance'?'superadmin':role}',finance:${role==='finance'},all_stores:[],stores:[{id:'s1',name:'JB'}],projects:[]},counts:{unattr:{fx_no_doc:2}}},error:null};
  if(name==='renovation_expense_list')return {data:args.p_scope==='all'?[oh]:[],error:null};
  if(name==='renovation_expense_search')return {data:[{kind:'order',id:'o1',no:'JBN-1',customer_name:'客户甲',currency:'MYR'}],error:null};
  if(name==='company_ledger_transfer')return {data:{pair_key:'FX-1',rate:'汇率 1 马币 = 1.55 人民币'},error:null};
  if(name==='expense_to_fx_exchange')return {data:{rate:'1 MYR = 1.55 CNY'},error:null};
  return {data:null,error:null};}})};})();`;
const server=http.createServer((q,s)=>{const p=path.join(process.cwd(),decodeURIComponent(new URL(q.url,'http://x').pathname));fs.readFile(p,(e,b)=>{if(e){s.writeHead(404);s.end();return;}s.writeHead(200,{'content-type':p.endsWith('.html')?'text/html; charset=utf-8':p.endsWith('.js')?'application/javascript':p.endsWith('.css')?'text/css':'image/png'});s.end(b);});});
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));const base=`http://127.0.0.1:${server.address().port}`;
const browser=await chromium.launch({channel:'chrome',headless:true});let checks=0;const ok=(v,m)=>{assert(v,m);checks++;};
const open=async(role,tab)=>{const page=await browser.newPage({viewport:{width:1100,height:900}});const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
 await page.route('**/*',r=>{const u=new URL(r.request().url());if(u.hostname==='127.0.0.1')return r.continue();if(u.pathname.includes('supabase'))return r.fulfill({contentType:'application/javascript',body:stub(role)});return r.abort();});
 await page.goto(base+'/portal/finance.html?tab='+tab);await page.waitForFunction(()=>window.__calls?.some(c=>c.rpc==='finance_boot'));await page.waitForTimeout(500);return {page,errors};};
try{
 {const {page,errors}=await open('finance','overview');
  await page.locator('#tabs [data-area="out"]').click();await page.locator('#subnav [data-tab="record"]').click();await page.locator('#paid-recent [data-otype-edit="o1"]').click();
  const fxBtn=page.locator('[data-dotype="fx_cny"]');ok(await fxBtn.isVisible(),'finance sees 兑换人民币 in the sub-type dialog');
  await fxBtn.click();ok(/不是经营成本/.test(await page.locator('#otype-dlg').innerText()),'explains it is not an operating cost');
  await page.locator('[data-otype-ok]').click();ok(/收到多少人民币/.test(await page.locator('#otype-err').textContent()),'asks for the CNY amount before saving');
  ok(!(await page.evaluate(()=>__calls.some(c=>c.rpc==='expense_to_fx_exchange'))),'nothing saved without the CNY amount');
  await page.locator('[data-docny]').fill('15,500');await page.locator('[data-docnyacct]').selectOption('支付宝');await page.locator('[data-otype-ok]').click();
  await page.waitForFunction(()=>__calls.some(c=>c.rpc==='expense_to_fx_exchange'));
  const a=await page.evaluate(()=>__calls.find(c=>c.rpc==='expense_to_fx_exchange').args);
  ok(a.p_id==='o1'&&a.p_data.cny_amount===15500&&a.p_data.cny_account==='支付宝','sends the exchange with amount and CNY account');
  ok(!(await page.evaluate(()=>__calls.some(c=>c.rpc==='expense_set_overhead_type'))),'does not also save it as a normal sub-type');
  await page.waitForTimeout(300);ok(/兑换人民币.*1 MYR = 1.55 CNY/.test(await page.locator('#msg').textContent()),'confirms with the rate');
  ok(!errors.length,'no page errors: '+errors.join(' | '));await page.close();}
 {const {page,errors}=await open('finance','overview');
  await page.locator('#tabs [data-area="out"]').click();await page.locator('#subnav [data-tab="record"]').click();await page.waitForTimeout(400);
  ok(/记支付（已经付了的款）/.test(await page.locator('#view').innerText()),'记支付 opens the paid-record form');
  ok(await page.locator('#subnav [data-tab="record"]').evaluate(b=>b.classList.contains('on'))&&!(await page.locator('#subnav [data-tab="new"]').evaluate(b=>b.classList.contains('on'))),'记支付 is highlighted, not 请款');
  await page.waitForFunction(()=>/最近 60 天已付记录 · 1 笔/.test(document.getElementById('paid-recent')?.innerText||''));ok(true,'recent paid list shows paid items');
  await page.locator('#subnav [data-tab="new"]').click();await page.waitForTimeout(300);ok(/新的请款/.test(await page.locator('#view').innerText()),'switching to 请款 gives a normal request form');
  ok(!errors.length,'no page errors: '+errors.join(' | '));await page.close();}
 for(const tab of['new','record']){const {page,errors}=await open('finance','overview');ok(await page.locator('a[href="company-ledger.html?todo=doc"]').count()===1&&/补 2 笔换汇的发票/.test(await page.locator('#view').innerText()),'home reminds about missing invoices');
  await page.locator('#tabs [data-area="out"]').click();await page.locator(`#subnav [data-tab="${tab}"]`).click();await page.locator('[data-store="0"]').click();ok(await page.locator('[data-doctype]').count()>0,'a normal expense still asks for its document');
  await page.locator('[data-otype="fx_cny"]').click();ok(await page.locator('[data-doctype],[data-proof],[data-f="payee"]').count()===0,'an exchange asks for no payee, document type or slip');
  await page.locator('[data-submit]').click();ok(/收到多少人民币、付出多少马币/.test(await page.locator('#msg').textContent()),'amounts are still required');
  if(tab==='new'){await page.locator('[data-fxq]').fill('JB');await page.locator('[data-fxhit="0"]').click();ok(await page.locator('[data-fxdrop]').count()===1,'the order it was exchanged for can be picked');}
  await page.locator('[data-ocny]').fill('15,500');await page.locator('[data-part="0"]').fill('10,000');if(process.env.SHOT){for(const w of[1100,390]){await page.setViewportSize({width:w,height:900});await page.screenshot({path:process.env.SHOT+`/fx-${tab}-${w}.png`,fullPage:true});ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'fits '+w);}}
  await page.locator('[data-submit]').click();await page.waitForFunction(()=>__calls.some(c=>c.rpc==='company_ledger_transfer'));const p=await page.evaluate(()=>__calls.find(c=>c.rpc==='company_ledger_transfer').args.p_data);
  ok(tab==='new'?/^为订单 JBN-1 客户甲/.test(p.note):p.note==='','the picked order is written down, and it is optional');ok(p.from_amount===10000&&p.to_amount===15500&&p.from_account==='UOB 马币'&&p.to_account==='国内银行'&&p.from_currency==='MYR'&&p.to_currency==='CNY'&&p.docs.length===0,'recorded without an invoice');ok(!(await page.evaluate(()=>__calls.some(c=>c.rpc==='renovation_expense_submit'))),'and not as an expense');
  await page.waitForFunction(()=>/待补发票/.test(document.getElementById('msg').textContent));ok(!errors.length,'no page errors: '+errors.join(' | '));await page.close();}
 // 请款默认归订单；「其他」要写明为什么不属于订单，写进备注给批的人看；房租不用写
 {const {page,errors}=await open('finance','pay');await page.locator('#view [data-go="new"]').click();await page.waitForSelector('[data-search]');ok(/哪张订单（一定要选）/.test(await page.locator('#view').innerText()),'finance starts a request from the payments page and is asked for an order first');if(process.env.SHOT)await page.screenshot({path:process.env.SHOT+'/new-pick.png',fullPage:true});
  await page.locator('[data-store="0"]').click();await page.locator('[data-otype="rent"]').click();ok(await page.locator('[data-f="why"]').count()===0,'rent needs no reason');
  await page.locator('[data-otype="other"]').click();await page.locator('[data-part="0"]').fill('50');await page.locator('[data-f="payee"]').fill('文具店');await page.locator('[data-doctype="receipt"]').click();await page.locator('input[multiple][data-shot]').setInputFiles({name:'a.png',mimeType:'image/png',buffer:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==','base64')});
  await page.locator('[data-submit]').click();ok(/为什么不属于任何订单/.test(await page.locator('#msg').textContent()),'other needs a reason');if(process.env.SHOT)await page.screenshot({path:process.env.SHOT+'/new-why.png',fullPage:true});
  await page.locator('[data-f="why"]').fill('店里打印纸');await page.locator('[data-submit]').click();await page.waitForFunction(()=>__calls.some(c=>c.rpc==='renovation_expense_submit'));ok((await page.evaluate(()=>__calls.find(c=>c.rpc==='renovation_expense_submit').args.p_data.note))==='不属于订单：店里打印纸','the approver sees the reason');ok(!errors.length,'no page errors '+errors.join('|'));await page.close();}
 {const {page}=await open('store_manager','overview');ok(!(await page.locator('#subnav [data-tab="record"]').count()),'non-finance has no 记支付');await page.close();}
 console.log('fx + record: '+checks+' checks passed');
}finally{await browser.close();server.close();}})().catch(e=>{console.error(e);process.exit(1);});

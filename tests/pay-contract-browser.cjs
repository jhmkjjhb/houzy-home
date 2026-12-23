// 付款合同：分几期付给同一家（例：油漆总价 12,500 分 5 期），请款时要看到 已付 / 待付 / 本次 / 付完还剩 / 第几期，
// 超出总价必须写原因（不卡），提交后把请款挂到合同；审批列表里也要看到同一份数字，店长才不会多批、财务才不会多付。
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const stub=role=>`(()=>{const calls=window.__calls=[];const today=new Date().toISOString().slice(0,10);
const C={id:'c1',project_id:'p1',item:'油漆',payee:'阿明师傅',category:'labour',total:12500,status:'confirmed',paid:7500,pending:2500,creator:'Kah Loon',
 rows:[{id:'e1',amount:2500,status:'paid',spent_on:'2026-11-02'},{id:'e2',amount:2500,status:'paid',spent_on:'2026-11-16'},{id:'e3',amount:2500,status:'paid',spent_on:'2026-12-01'},{id:'e4',amount:2500,status:'approved',spent_on:'2026-12-15'}]};
const pend={id:'e5',status:'pending',payee:'阿明师傅',amount:1500,currency:'MYR',category:'labour',store_id:'s1',store_name:'JB',project_id:'p1',contract_no:'HZ-RC-TEST',customer_name:'Test',doc_type:'claim',docs:[],spent_on:today,creator:'Kah Loon',contract_id:'c1',over_reason:null};
window.supabase={createClient:()=>({auth:{getSession:async()=>({data:{session:{user:{id:'u'}}}}),onAuthStateChange(){return {data:{subscription:{unsubscribe(){}}}}}},
 from(){const f={select(){return f},eq(){return f},in(){return f},order(){return f},limit(){return f},then(ok){return Promise.resolve({data:[],error:null}).then(ok)}};return f},
 channel(){const c={on(){return c},subscribe(){return c}};return c},removeChannel(){},functions:{invoke:async()=>({data:null,error:null})},
 storage:{from:()=>({upload:async()=>({error:null}),createSignedUrl:async()=>({data:{signedUrl:''},error:null})})},
 rpc:async(name,args)=>{calls.push({rpc:name,args});
  if(name==='finance_boot')return {data:{targets:{role:'${role}',finance:false,all_stores:[],stores:[],projects:[{id:'p1',kind:'project',contract_no:'HZ-RC-TEST',address:'1 Jalan Test',customer_name:'Test',work_orders:[]}]},counts:{}},error:null};
  if(name==='finance_counts')return {data:{approve:0,pay:0,bankout:0,recon:0},error:null};
  if(name==='renovation_finance_overview')return {data:{projects:[{id:'p1',contract_no:'HZ-RC-TEST',customer_name:'Test',status:'executing',store_id:'s1',contract:100000,received:0,committed:0,paid:0,pending:0,shared:0,by_category:{},work_orders:[]}],orders:[],stores:[],months:[]},error:null};
  if(name==='renovation_finance_project')return {data:{id:'p1',contract_no:'HZ-RC-TEST',customer_name:'Test',status:'executing',payments:[],expenses:[],installments:[]},error:null};
  if(name==='pay_contract_act'||name==='pay_contract_link')return {data:{ok:true},error:null};
  if(name==='pay_contract_list'){const mgr='${role}'==='store_manager';return {data:{can_manage:mgr,contracts:mgr?[C,{...C,id:'c9',item:'电工',payee:'Ah Seng',total:9800,status:'draft',paid:0,pending:0,rows:[]}]:[C],unlinked:mgr?[{id:'old1',spent_on:'2026-10-01',payee:'Ah Seng',category:'labour',status:'paid',amount:800}]:[]},error:null};}
  if(name==='pay_contract_brief')return {data:{c1:{...C,pending:4000,rows:[...C.rows,{id:'e5',amount:1500,status:'pending',spent_on:today}]}},error:null};
  if(name==='pay_contract_save')return {data:{...args.p_data,id:'c2',status:'draft',total:Number(args.p_data.total),paid:0,pending:0,rows:[]},error:null};
  if(name==='renovation_expense_submit')return {data:{id:'new1',status:'pending'},error:null};
  if(name==='renovation_expense_list')return {data:args.p_scope==='approve'?[pend]:[],error:null};
  return {data:null,error:null};}})};})();`;
const server=http.createServer((q,s)=>{const p=path.join(process.cwd(),decodeURIComponent(new URL(q.url,'http://x').pathname));fs.readFile(p,(e,b)=>{if(e){s.writeHead(404);s.end();return;}s.writeHead(200,{'content-type':p.endsWith('.html')?'text/html; charset=utf-8':p.endsWith('.js')?'application/javascript':p.endsWith('.css')?'text/css':'image/png'});s.end(b);});});
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));const base=`http://127.0.0.1:${server.address().port}`;
const browser=await chromium.launch({channel:'chrome',headless:true});let checks=0;const ok=(v,m)=>{assert(v,m);checks++;};
const open=async(role,tab,w=1100)=>{const page=await browser.newPage({viewport:{width:w,height:900}});const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.dismiss());
 await page.route('**/*',r=>{const u=new URL(r.request().url());if(u.hostname==='127.0.0.1')return r.continue();if(u.pathname.includes('supabase'))return r.fulfill({contentType:'application/javascript',body:stub(role)});return r.abort();});
 await page.goto(base+'/portal/finance.html?tab='+tab);await page.waitForFunction(()=>window.__calls?.some(c=>c.rpc==='finance_boot'));await page.waitForTimeout(500);return {page,errors};};
const fill=async page=>{if(await page.locator('[data-recent="0"]').count())await page.locator('[data-recent="0"]').click();await page.waitForSelector('select[data-pc]');};
try{
 {const {page,errors}=await open('supervisor','new',390);await fill(page);
  await page.locator('[data-part="0"][data-k="amount"]').fill('1500');await page.locator('input[data-shot][multiple]').setInputFiles('portal/pay-duitnow-qr.png');await page.waitForTimeout(200);
  const submit=page.locator('button',{hasText:/提交/}).last();
  await page.locator('[data-cat]').first().click();await page.locator('[data-f="payee"]').fill('阿明师傅');
  await submit.click();await page.waitForTimeout(200);
  ok(/付款合同/.test(await page.locator('#msg').textContent()),'project with contracts: must pick one (or 零星开支)');
  await page.locator('select[data-pc]').selectOption('c1');
  ok(await page.locator('[data-f="payee"]').inputValue()==='阿明师傅','picking the contract fills the payee');
  let sum=await page.locator('#pc-sum').textContent();
  ok(/12,500\.00/.test(sum)&&/7,500\.00/.test(sum)&&/2,500\.00/.test(sum),'shows total, paid, pending: '+sum);
  ok(/付完这次还剩RM1,000\.00/.test(sum.replace(/\s/g,'')),'shows what is left after this request: '+sum.replace(/\s+/g,' '));
  ok(/第 5 期/.test(sum),'shows which installment this is');
  await page.locator('[data-part="0"][data-k="amount"]').fill('3500');await page.waitForTimeout(100);
  sum=await page.locator('#pc-sum').textContent();
  ok(/超出 RM 1,000\.00/.test(sum),'typing a bigger amount shows the overrun live');
  await submit.click();await page.waitForTimeout(200);
  ok(/超出原因/.test(await page.locator('#msg').textContent()),'over the total without a reason is not submitted');
  await page.locator('[data-f="pcReason"]').fill('业主加刷外墙');
  if(process.env.SHOT)await page.screenshot({path:process.env.SHOT+'/form.png',fullPage:true});
  await submit.click();await page.waitForFunction(()=>__calls.some(c=>c.rpc==='pay_contract_link'));
  const l=await page.evaluate(()=>__calls.find(c=>c.rpc==='pay_contract_link').args);
  ok(l.p_expense==='new1'&&l.p_contract==='c1'&&l.p_reason==='业主加刷外墙','request is linked to the contract with the reason');
  ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),'no sideways scroll on a phone');
  ok(!errors.length,'no page errors: '+errors.join(' | '));await page.close();}
 // 新建付款合同：监理录的是草稿，保存后自动选上
 {const {page,errors}=await open('supervisor','new');await fill(page);
  await page.locator('select[data-pc]').selectOption('new');
  await page.locator('[data-pcn="item"]').fill('电工');await page.locator('[data-pcn="payee"]').fill('Ah Seng');await page.locator('[data-pcn="total"]').fill('9800');
  await page.locator('[data-pcn-save]').click();await page.waitForFunction(()=>__calls.some(c=>c.rpc==='pay_contract_save'));
  const d=await page.evaluate(()=>__calls.find(c=>c.rpc==='pay_contract_save').args.p_data);
  ok(d.project_id==='p1'&&d.item==='电工'&&d.total==='9800','new contract saved on this project');
  ok(!errors.length,'no page errors (new): '+errors.join(' | '));await page.close();}
 // 店长审批列表：挂了合同的请款显示总价 / 已付 / 待付 / 第几期
 {const {page,errors}=await open('store_manager','approve');await page.waitForSelector('.pc-line b');
  const t=await page.locator('.pc-line').first().textContent();
  ok(/油漆 · 阿明师傅/.test(t)&&/第 5 期/.test(t)&&/12,500\.00/.test(t)&&/7,500\.00/.test(t)&&/还剩 RM 1,000\.00/.test(t),'approval card shows contract numbers: '+t.slice(0,160));
  ok(!errors.length,'no page errors (approve): '+errors.join(' | '));await page.close();}
 // 店长在整装单看板：确认草稿总价、旧请款补挂；有请款的合同不能作废（否则已付的钱会失去对照）
 {const {page,errors}=await open('store_manager','profit',390);
  await page.locator('[data-open-p="p1"]').first().click();await page.waitForSelector('#pc-panel');
  ok(await page.locator('[data-pc-act="void"]').count()===1&&await page.locator('[data-pc-act="void"]').getAttribute('data-id')==='c9','only the contract without requests can be voided');
  ok(await page.locator('[data-pcu="old1"]').inputValue()==='c9','old request suggests the contract with the same payee');
  await page.locator('[data-pc-act="confirm"]').click();await page.waitForFunction(()=>__calls.some(c=>c.rpc==='pay_contract_act'&&c.args.p_act==='confirm'&&c.args.p_id==='c9'));checks++;
  await page.waitForTimeout(400);await page.locator('[data-pc-link="old1"]').click();
  await page.waitForFunction(()=>__calls.some(c=>c.rpc==='pay_contract_link'&&c.args.p_expense==='old1'&&c.args.p_contract==='c9'));checks++;
  await page.waitForTimeout(400);
  if(process.env.SHOT)await page.locator('#pc-panel').screenshot({path:process.env.SHOT+'/panel.png'});
  ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),'project page fits a phone');
  ok(!errors.length,'no page errors (project): '+errors.join(' | '));await page.close();}
 console.log('pay contract: '+checks+' checks passed');
}finally{await browser.close();server.close();}})().catch(e=>{console.error(e);process.exit(1);});

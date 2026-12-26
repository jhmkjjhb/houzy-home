// 开销小类「＋ 自己加」：财务页（请款、分小类、批量分类）和公司总账都能当场加、加完自动选中、保存用的是这个名称；店员看不到；错误要说清楚。
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const stub=role=>`(()=>{const calls=window.__calls=[],own=['维修保养'];const today=new Date().toISOString().slice(0,10);
const oh={id:'o1',status:'paid',payee:'UOB 转账',amount:10000,currency:'MYR',category:'overhead',store_id:'s1',store_name:'JB',doc_type:'receipt',docs:[],spent_on:today,paid_on:today,creator:'Fin'};
window.supabase={createClient:()=>({auth:{getSession:async()=>({data:{session:{user:{id:'fin'}}}}),onAuthStateChange(){return {data:{subscription:{unsubscribe(){}}}}}},
 from(){const f={select(){return f},eq(){return f},in(){return f},order(){return f},limit(){return f},then(ok){return Promise.resolve({data:[],error:null}).then(ok)}};return f},
 channel(){const c={on(){return c},subscribe(){return c}};return c},removeChannel(){},functions:{invoke:async()=>({data:null,error:null})},
 storage:{from:()=>({upload:async()=>({error:null}),createSignedUrl:async()=>({data:{signedUrl:''},error:null})})},
 rpc:async(name,args)=>{calls.push({rpc:name,args});
  if(name==='finance_boot')return {data:{targets:{role:'${role==='finance'?'superadmin':role}',finance:${role==='finance'},all_stores:[{id:'s1',name:'Austin'}],stores:[{id:'s1',name:'Austin'}],projects:[]},counts:{}},error:null};
  if(name==='renovation_expense_list')return {data:args.p_scope==='all'?[oh,{...oh,id:'o2',payee:'XPACE',overhead_type:'维修保养'}]:[],error:null};
  if(name==='expense_to_fx_exchange')return {data:{rate:'1 MYR = 1.55 CNY'},error:null};
  if(name==='expense_custom_type_list')return window.__noSql||location.search.includes('nosql')?{data:null,error:{message:'Could not find the function'}}:{data:[...own],error:null};
  if(name==='expense_custom_type_add'){if(location.search.includes('nosql'))return {data:null,error:{message:'Could not find the function public.expense_custom_type_add in the schema cache'}};if(args.p_name==='房租')return {data:null,error:{message:'「房租」已经有了，直接选就行'}};own.push(args.p_name);return {data:args.p_name,error:null};}
  if(name==='expense_custom_type_remove'){if(args.p_name==='维修保养')return {data:null,error:{message:'「维修保养」已经用在 1 笔开销上，不能删'}};own.splice(own.indexOf(args.p_name),1);return {data:null,error:null};}
  if(name==='renovation_expense_targets')return {data:{all_stores:[{id:'s1',name:'Austin',active:true}],projects:[],stores:[]},error:null};
  if(name==='company_ledger_summary')return {data:{review_count:1,currencies:[]},error:null};
  if(name==='company_ledger_to_expense')return {data:{expense_id:'x9'},error:null};
  return {data:null,error:null};}})};})();`;
let window0='';const server=http.createServer((q,s)=>{const p=path.join(process.cwd(),decodeURIComponent(new URL(q.url,'http://x').pathname));fs.readFile(p,(e,b)=>{if(e){s.writeHead(404);s.end();return;}s.writeHead(200,{'content-type':p.endsWith('.html')?'text/html; charset=utf-8':p.endsWith('.js')?'application/javascript':p.endsWith('.css')?'text/css':'image/png'});s.end(b);});});
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));const base=`http://127.0.0.1:${server.address().port}`;
const browser=await chromium.launch({channel:'chrome',headless:true});let checks=0;const ok=(v,m)=>{assert(v,m);checks++;};
const open=async(role,tab)=>{const page=await browser.newPage({viewport:{width:1100,height:900}});const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
 await page.route('**/*',r=>{const u=new URL(r.request().url());if(u.hostname==='127.0.0.1')return r.continue();if(u.pathname.includes('supabase'))return r.fulfill({contentType:'application/javascript',body:stub(role)});return r.abort();});
 await page.goto(base+'/portal/finance.html?tab='+tab+(window0||''));await page.waitForFunction(()=>window.__calls?.some(c=>c.rpc==='finance_boot'));await page.waitForTimeout(500);return {page,errors};};
const call=(p,n)=>p.evaluate(n=>__calls.filter(c=>c.rpc===n).map(c=>c.args),n),SHOT=process.env.SHOT_DIR;
const addOwn=async(root,name,enter)=>{await root.locator('[data-et-add]').click();await root.locator('[data-et-box] input').fill(name);if(enter)await root.locator('[data-et-box] input').press('Enter');else await root.locator('[data-et-ok]').click();};
try{await Promise.all([
 (async()=>{const {page,errors}=await open('finance','overview');
  await page.locator('#tabs [data-area="out"]').click();await page.locator('#subnav [data-tab="record"]').click();await page.locator('#paid-recent [data-otype-edit="o1"]').click();const dlg=page.locator('#otype-dlg');
  ok(await dlg.locator('[data-dotype="维修保养"]').isVisible()&&await dlg.locator('[data-dotype="ads"]').isVisible(),'dialog lists fixed and added types');
  await addOwn(dlg,'房租');await page.waitForFunction(()=>/已经有了/.test(document.querySelector('#otype-dlg [data-et-err]')?.textContent));checks++;
  await dlg.locator('[data-et-box] input').fill('活动布置');await dlg.locator('[data-et-ok]').click();await dlg.locator('[data-dotype="活动布置"].on').waitFor();checks++;
  if(SHOT)await page.screenshot({path:SHOT+'/et-dialog.png'});
  await page.locator('[data-otype-ok]').click();await page.waitForFunction(()=>__calls.some(c=>c.rpc==='expense_set_overhead_type'));
  ok((await call(page,'expense_set_overhead_type'))[0].p_type==='活动布置','saves the added type');
  await page.waitForTimeout(300);await page.locator('#paid-recent [data-otype-edit="o2"]').click();ok(await dlg.locator('[data-dotype="维修保养"]').evaluate(b=>b.classList.contains('on')),'an existing expense opens with its own type selected');
  await dlg.locator('[data-et-del]').click();await page.waitForFunction(()=>/不能删/.test(document.querySelector('#otype-dlg').innerText));checks++;
  await dlg.locator('[data-dotype="活动布置"]').click();await dlg.locator('[data-et-del]').click();await dlg.locator('[data-dotype="活动布置"]').waitFor({state:'detached'});checks++;
  ok(!errors.length,errors.join('|'));})(),
 (async()=>{const {page,errors}=await open('store_manager','new');await page.setViewportSize({width:390,height:900});
  await page.locator('[data-store]').first().click();await addOwn(page.locator('#view'),'清洁用品',true);await page.locator('#view [data-otype="清洁用品"].on').waitFor();checks++;
  ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'fits a phone');await page.locator('#view [data-et-add]').click();if(SHOT)await page.locator('#view [data-et-box]').scrollIntoViewIfNeeded(),await page.screenshot({path:SHOT+'/et-phone.png'});
  ok(!errors.length,errors.join('|'));})(),
 (async()=>{const {page,errors}=await open('staff','new');await page.locator('[data-store]').first().click();ok(await page.locator('[data-otype="维修保养"]').isVisible()&&await page.locator('[data-et-add]').count()===0,'staff can choose an added type but not add one');ok(!errors.length,errors.join('|'));})(),
 (async()=>{const {page,errors}=await open('finance','otype');ok(/维修保养/.test(await page.locator('.rc-kpi').innerText()),'classification page totals the added type');
  await page.locator('[data-ot-pick="o1"]').check();await addOwn(page.locator('.ot-bar'),'停车费');await page.waitForFunction(()=>document.querySelector('[data-ot-type="o1"]')?.value==='停车费');checks++;ok(!errors.length,errors.join('|'));})(),
 (async()=>{const page=await browser.newPage({viewport:{width:1100,height:1200}});const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());page.setDefaultTimeout(10000);
  const led=stub('finance').replace("from(){const f={","from(t){const f={maybeSingle(){return f},").replace("Promise.resolve({data:[],error:null})","Promise.resolve({data:t==='profiles'?{role:'finance',active:true}:[{id:'e1',currency:'MYR',direction:'out',amount:800,status:'review',description:'XPACE',counterparty:'XPACE INTERIOR',category:'维修',entry_date:'2026-12-01',entry_kind:'operating_expense',account_name:'UOB 马币'}],error:null})");
  await page.route('**/*',r=>{const u=new URL(r.request().url());if(u.hostname==='127.0.0.1')return r.continue();return r.fulfill({contentType:'application/javascript',body:u.pathname.includes('supabase')?led:''});});
  await page.goto(base+'/portal/company-ledger.html');await page.locator('#rows tr').first().getByRole('button',{name:'核对并确认'}).click();const d=page.locator('#review-dialog');
  await d.locator('[data-ak="store"]').click();await d.locator('[data-aot="维修保养"]').waitFor();ok(await d.locator('[data-aot="ads"]').isVisible(),'ledger also has advertising');
  await addOwn(d,'展厅布置');await d.locator('[data-aot="展厅布置"]:not(.secondary)').waitFor();checks++;if(SHOT)await page.screenshot({path:SHOT+'/et-ledger.png'});
  await page.click('#confirm-review');await page.waitForFunction(()=>__calls.some(c=>c.rpc==='expense_set_overhead_type'));ok((await call(page,'expense_set_overhead_type'))[0].p_type==='展厅布置','ledger saves the added type');ok(!errors.length,errors.join('|'));})(),
]);
 window0='&nosql';{const {page,errors}=await open('finance','otype');await page.locator('[data-ot-pick="o1"]').check();await addOwn(page.locator('.ot-bar'),'x');await page.waitForFunction(()=>/还没开通/.test(document.querySelector('.ot-bar [data-et-err]')?.textContent));checks++;ok(!errors.length,errors.join('|'));}
 console.log(`PASS ${checks} custom expense type browser checks`);
}finally{await browser.close();server.close();}})().catch(e=>{console.error(e);process.exit(1);});

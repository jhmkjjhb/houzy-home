// 银行流水配对：利息一键记、AI 判定只给建议。没勾选确认的一笔都不能记；可能重复的、把握低的不能默认勾上。
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const S='/tmp';const SHOT=process.env.SHOT_DIR||S;
const rows=[['Transaction Date','Description','Withdrawal','Deposit'],['2026-12-01','Interest Credit','','12.34'],['2026-12-02','TNB electric','310.00',''],['2026-12-03','Tiles for Jalan 35','2000.00',''],['2026-12-04','Mystery','77.00',''],['2026-12-05','Glass supplier','900.00',''],['2026-12-06','Rent Dec','5000.00',''],['2026-12-07','TT TAN','','8000.00'],['2026-12-08','MISC CR','','3.21'],['2026-12-09','<b>TRF</b> XIE TING','600.00','']];
const sug=d=>({kind:'operating_expense',dest:'none',project_id:null,contract_no:'',work_order_id:null,work_order:'',store_id:null,store:'',category:'',source_note:'',person:'',confidence:.9,reason:'理由',...d});
const AI={'TNB electric':sug({dest:'store',store_id:'s1',store:'Austin',category:'overhead'}),'Tiles for Jalan 35':sug({dest:'project',project_id:'p1',contract_no:'HZ-35',work_order_id:'w1',work_order:'泥水',category:'material'}),'Mystery':sug({dest:'store',store_id:'s1',store:'Austin',confidence:.4}),'Glass supplier':sug({dest:'project',project_id:'p1',contract_no:'HZ-35',category:'material'}),'TT TAN':sug({kind:'income',dest:'income_project',project_id:'p1',contract_no:'HZ-35'}),'MISC CR':sug({kind:'income',dest:'income_other',source_note:'银行利息',confidence:.6}),'<b>TRF</b> XIE TING':sug({kind:'owner_repayment',person:'谢庭'})};
const stub=`(()=>{const calls=window.__calls=[],AI=${JSON.stringify(AI)};window.XLSX={read:()=>({SheetNames:['a'],Sheets:{a:1}}),utils:{sheet_to_json:()=>${JSON.stringify(rows)}}};
window.supabase={createClient:()=>({auth:{getSession:async()=>({data:{session:{user:{id:'fin'}}}}),onAuthStateChange(){return {data:{subscription:{unsubscribe(){}}}}}},
 from(){const f={select(){return f},eq(){return f},in(){return f},order(){return f},limit(){return f},then(ok){return Promise.resolve({data:[],error:null}).then(ok)}};return f},channel(){const c={on(){return c},subscribe(){return c}};return c},removeChannel(){},storage:{from:()=>({})},
 functions:{invoke:async(n,o)=>{calls.push({fn:n,body:o.body});if(window.__aiFail)return {data:{error:'AI 服务繁忙'},error:null};return {data:{engine:'AI（测试）',items:o.body.items.map(x=>({...AI[x.description],id:x.id}))},error:null};}},
 rpc:async(name,args)=>{calls.push({rpc:name,args});
  if(name==='finance_boot')return {data:{targets:{role:'finance',finance:true,all_stores:[{id:'s1',name:'Austin'}],stores:[{id:'s1',name:'Austin'}],projects:[]},counts:{}},error:null};
  if(name==='finance_counts')return {data:{},error:null};
  if(name==='renovation_expense_list')return {data:[{id:'u1',payee:'Glass',amount:905,currency:'MYR',status:'approved',spent_on:'2026-12-01'}],error:null};
  if(name==='finance_statement_post')return {data:null,error:{message:'Could not find the function in the schema cache'}};
  if(name==='finance_bank_ledger_hits')return {data:args.p_lines.filter(l=>l.key.includes('Rent')).map(l=>({key:l.key,id:'g',status:'confirmed',where:'Austin · 房租'})),error:null};
  if(name==='finance_bank_interest')return window.__noSql?{data:null,error:{message:'Could not find the function public.finance_bank_interest in the schema cache'}}:{data:{id:'i',linked:false,where:'公司总账 · 银行利息'},error:null};
  if(name==='renovation_expense_from_bank')return args.p_data.store_id?{data:null,error:{message:'请选马来西亚门店'}}:{data:{amount:args.p_data.amount},error:null};
  return {data:[],error:null};}})};})();`;
const server=http.createServer((q,s)=>{const p=path.join(process.cwd(),decodeURIComponent(new URL(q.url,'http://x').pathname));fs.readFile(p,(e,b)=>{if(e){s.writeHead(404);s.end();return;}s.writeHead(200,{'content-type':p.endsWith('.html')?'text/html; charset=utf-8':p.endsWith('.js')?'application/javascript':p.endsWith('.css')?'text/css':'image/png'});s.end(b);});});
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));const base=`http://127.0.0.1:${server.address().port}`;const browser=await chromium.launch({channel:'chrome',headless:true});let checks=0;const ok=(v,m)=>{assert(v,m);checks++;};
try{
 const page=await browser.newPage({viewport:{width:390,height:900}});page.setDefaultTimeout(8000);const errors=[];page.on('pageerror',e=>errors.push(e.message));let yes=true;page.on('dialog',d=>yes?d.accept():d.dismiss());
 await page.route('**/*',r=>{const u=new URL(r.request().url());if(u.hostname==='127.0.0.1')return r.continue();if(u.pathname.includes('supabase'))return r.fulfill({contentType:'application/javascript',body:stub});return r.abort();});
 await page.goto(base+'/portal/finance.html?tab=bankout');await page.locator('[data-stmt-file]').setInputFiles({name:'dec.csv',mimeType:'text/csv',buffer:Buffer.from('x')});await page.locator('[data-stmt-ai]').waitFor();
 const calls=k=>page.evaluate(k=>__calls.filter(c=>c.rpc===k||c.fn===k),k),item=t=>page.locator('.item',{hasText:t}).first(),msg=()=>page.locator('#msg').textContent();
 const writes=async()=>(await calls('renovation_expense_from_bank')).length+(await calls('finance_bank_interest')).length+(await calls('finance_asset_create')).length;
 ok(await page.locator('[data-stmt-interest]').count()===3,'every deposit has 银行利息');
 ok(/总账里已有同一天同金额的一笔（Austin · 房租）/.test(await item('Rent Dec').innerText()),'line already in the ledger is flagged');
 yes=false;await item('Interest Credit').locator('[data-stmt-interest]').click();ok(await writes()===0,'cancelling records nothing');yes=true;
 await page.evaluate(()=>{window.__aiFail=1});await page.click('[data-stmt-ai]');await page.waitForFunction(()=>/繁忙/.test(document.querySelector('#msg').textContent));ok(await page.locator('[data-stmt-ai]').isEnabled(),'AI failure is shown and can be retried');
 await page.evaluate(()=>{window.__aiFail=0});await page.click('[data-stmt-ai]');await page.waitForFunction(()=>/判定好了/.test(document.querySelector('#msg').textContent));
 const sent=(await calls('ledger-classify-ai'))[1].body.items;ok(sent.length===7&&!sent.some(x=>/Rent|Interest Credit/.test(x.description))&&sent.find(x=>x.description==='TT TAN').direction==='in','plain interest and ledger duplicates are not sent to AI');
 ok(await writes()===0,'AI alone records nothing');
 const box=t=>item(t).locator('[data-stmt-ai-pick]');
 ok(await box('Interest Credit').isChecked()&&await box('TNB electric').isChecked()&&await box('Tiles for').isChecked(),'confident ones are ticked');
 ok(!(await box('Mystery').isChecked())&&!(await box('MISC CR').isChecked()),'unsure ones are not ticked');
 ok(await box('Glass supplier').count()===0&&/还没付的请款/.test(await item('Glass supplier').innerText()),'possible duplicate of an unpaid request cannot be ticked');
 ok(await box('TT TAN').count()===0&&/HZ-35 的客户付款/.test(await item('TT TAN').innerText())&&await box('XIE TING').count()===0&&/归还垫付 · 谢庭/.test(await item('XIE TING').innerText()),'customer money and owner money are advice only');
 await page.screenshot({path:SHOT+'/bank-ai.png',fullPage:true});
 ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'fits a phone');
 ok(/（3 笔）/.test(await page.locator('[data-stmt-ai-apply]').innerText()),'button counts ticks');await box('MISC CR').check();ok(/（4 笔）/.test(await page.locator('[data-stmt-ai-apply]').innerText()),'count follows ticks');
 await page.click('[data-stmt-ai-apply]');await page.waitForFunction(()=>/已记入/.test(document.querySelector('#msg').textContent));
 ok(/已记入 3 笔。1 笔没成功.*请选马来西亚门店/.test(await msg()),'one failure does not stop the rest: '+await msg());
 const ints=await calls('finance_bank_interest'),exp=(await calls('renovation_expense_from_bank')).map(c=>c.args.p_data);
 ok(ints.length===2&&ints[0].args.p_data.amount===12.34&&/^bank:2026-12-01:in:12\.34:/.test(ints[0].args.p_data.bank_key),'interest goes to the ledger');
 ok(exp.length===2&&exp.find(x=>x.project_id==='p1').work_order_id==='w1'&&exp.find(x=>x.project_id==='p1').category==='material','expense goes to the suggested sub-order');
 ok(await box('TNB electric').count()===1&&!(await box('TNB electric').isChecked()),'failed one stays, unticked');
 await page.evaluate(()=>{window.__noSql=1});await item('TT TAN').locator('[data-stmt-interest]').click();await page.waitForFunction(()=>/还没开通/.test(document.querySelector('#msg').textContent));checks++;
 ok(!errors.length,errors.join('|'));

 // 公司总账：手动归类直接选「银行利息」
 const led=stub.replace(/from\(\)\{const f=\{/,"from(t){const f={maybeSingle(){return f},").replace("Promise.resolve({data:[],error:null})","Promise.resolve({data:t==='profiles'?{role:'finance',active:true}:[{id:'e1',currency:'MYR',direction:'in',amount:12.34,status:'review',description:'Interest Credit',entry_date:'2026-12-01',entry_kind:'income',account_name:'UOB 马币'}],error:null})").replace("if(name==='finance_boot')","if(name==='company_ledger_summary')return {data:{review_count:1,currencies:[]},error:null};if(name==='finance_boot')");
 const p2=await browser.newPage();const er2=[];p2.on('pageerror',e=>er2.push(e.message));p2.setDefaultTimeout(8000);await p2.route('**/*',r=>{const u=new URL(r.request().url());if(u.hostname==='127.0.0.1')return r.continue();return r.fulfill({contentType:'application/javascript',body:u.pathname.includes('supabase')?led:''});});
 await p2.goto(base+'/portal/company-ledger.html');await p2.locator('#rows tr').first().waitFor();await p2.locator('#rows input[type=checkbox]').first().check();await p2.locator('[data-batch-go]').click();
 ok(/记成「银行利息」/.test(await p2.locator('#b-host').innerText()),'interest is preselected for an interest entry');await p2.locator('dialog [data-ok]').click();
 await p2.waitForFunction(()=>__calls.some(c=>c.rpc==='company_ledger_set_source'));ok((await p2.evaluate(()=>__calls.find(c=>c.rpc==='company_ledger_set_source').args.p_data.note))==='银行利息','saved without typing');// 「账务性质」下拉里直接有「银行利息」：单笔和批量都不用再选来由；支出没有这个选项
 await p2.reload();await p2.locator('#rows tr').first().waitFor();await p2.locator('#rows tr').first().getByRole('button',{name:'核对并确认'}).click();
 ok(await p2.locator('#r-kind option[value=bank_interest]').innerText()==='银行利息','single dialog lists bank interest');
 await p2.locator('#r-kind').selectOption('bank_interest');await p2.locator('#r-source').waitFor({state:'hidden'});checks++;await p2.click('#confirm-review');
 await p2.waitForFunction(()=>__calls.some(c=>c.rpc==='company_ledger_set_status'));
 const one=await p2.evaluate(()=>({o:__calls.map(c=>c.rpc).filter(n=>/set_/.test(n)),s:__calls.find(c=>c.rpc==='company_ledger_set_source').args,t:__calls.find(c=>c.rpc==='company_ledger_set_status').args}));
 ok(one.o[0]==='company_ledger_set_source'&&one.s.p_data.note==='银行利息'&&one.t.p_kind==='income'&&one.t.p_category==='利息'&&one.t.p_status==='confirmed','saved as income with the interest reason first: '+JSON.stringify(one));
 await p2.reload();await p2.locator('#rows input[type=checkbox]').first().check();await p2.locator('[data-batch-go]').click();await p2.locator('#b-kind').selectOption('bank_interest');await p2.locator('dialog [data-ok]').click();
 await p2.waitForFunction(()=>__calls.some(c=>c.rpc==='company_ledger_set_status'));ok(await p2.evaluate(()=>__calls.find(c=>c.rpc==='company_ledger_set_status').args.p_kind==='income'&&__calls.find(c=>c.rpc==='company_ledger_set_source').args.p_data.note==='银行利息'),'batch works the same');
 ok(!er2.length,er2.join('|'));
 console.log('finance bank AI + interest: '+checks+' checks passed');
}finally{await browser.close();server.close();}})().catch(e=>{console.error(e);process.exit(1);});

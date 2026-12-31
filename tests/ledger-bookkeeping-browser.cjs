// 公司总账记账功能（网页）：
// 1. 记一笔：户口能从下拉选，凭证照片先上传再挂到这一笔，保存后直接弹出「核对并确认」——财务不用再去列表里找
// 2. 换汇/转账：一个窗口填两边，当场显示汇率，提交的就是填的数字
// 3. 月度报表：只算这一边已确认的流水，按月汇总，导出 Excel 里有汇总和明细
// 4. 归到订单的人民币支出显示折合多少马币和汇率
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const IMG='portal/pay-duitnow-qr.png';
const E=(id,cur,dir,amt,st,desc,extra={})=>({id,currency:cur,direction:dir,amount:amt,status:st,description:desc,entry_date:'2026-12-03',entry_kind:'operating_expense',account_name:cur==='CNY'?'国内银行':'UOB 马币',source_key:'k'+id,...extra});
const entries=[E('c1','CNY','out',10000,'confirmed','佛山瓷砖厂',{expense_id:'e1',expense_where:'整装 JB-001'}),E('m1','MYR','in',5000,'confirmed','客户 Tan',{entry_kind:'income',income_note:'JB-001',entry_date:'2026-11-20'}),E('m2','MYR','out',300,'confirmed','电费',{expense_id:'e2',expense_where:'Austin 门店开销'}),E('m3','MYR','out',80,'review','停车')];const due=E('x1','MYR','out',900,'confirmed','换汇：UOB 马币 → 国内银行',{entry_kind:'fx_exchange',counterparty:'国内银行',pair_key:'FX-9',doc_due:true});
const stub=`(()=>{const calls=window.__calls=[];const ENTRIES=window.__entries=${JSON.stringify(entries)};if(/todo=doc/.test(location.search))ENTRIES.push(${JSON.stringify(due)});
const EXPS=[{id:'e1',amount:6493.51,currency:'MYR',fx_rate:0.649351},{id:'e2',amount:300,currency:'MYR',fx_rate:null}];
window.supabase={createClient:()=>({auth:{getSession:async()=>({data:{session:{user:{id:'fin'}}}})},
 from(t){const st={};const f={select(){return f},eq(k,v){st[k]=v;return f},neq(k,v){st['!'+k]=v;return f},in(k,v){st.in=v;return f},order(){return f},limit(){return f},range(){return f},maybeSingle(){return f},
  then(ok){let data;if(t==='profiles')data={role:'finance',active:true};else if(t==='renovation_expenses'){calls.push({exp:st.in});data=EXPS.filter(e=>st.in.includes(e.id));}
   else{data=ENTRIES.filter(e=>(!st.status||e.status===st.status)&&(!st.currency||e.currency===st.currency)&&(!st['!currency']||e.currency!==st['!currency']));}return Promise.resolve({data,error:null}).then(ok)}};return f},
 functions:{invoke:async()=>({data:null,error:null})},
 storage:{from:()=>({upload:async p=>{calls.push({upload:p});return {error:null}},createSignedUrl:async()=>({data:{signedUrl:'about:blank'},error:null})})},
 rpc:async(n,a)=>{calls.push({rpc:n,args:a});
  if(n==='company_ledger_summary')return {data:{currencies:[{currency:'CNY',income:0,expense:10000,net:-10000},{currency:'MYR',income:5000,expense:300,net:4700}]},error:null};
  if(n==='finance_balances')return {data:[{account:'UOB 马币',kind:'bank',currency:'MYR',balance:4700,count:2},{account:'Maybank 马币',kind:'bank',currency:'MYR',balance:0,count:0},{account:'国内银行',kind:'bank',currency:'CNY',balance:-10000,count:1}],error:null};
  if(n==='company_ledger_import'){a.p_rows.forEach(r=>ENTRIES.unshift({...r,id:'new1',status:'review',amount:Number(r.amount)}));return {data:{inserted:1},error:null};}
  if(n==='company_ledger_transfer'&&!a.p_data.same)return {data:null,error:{code:'HZSAM',message:'x',details:JSON.stringify([{id:'g1',text:'2026-12-04 的一笔 1000（供应商）'},{id:'g2',text:'2026-12-06 的一笔 1000（FX）'}])}};
  if(n==='company_ledger_transfer')return {data:{pair_key:'FX-20261205-abc123',rate:'汇率 1 马币 = 1.54 人民币'},error:null};
  return {data:null,error:null};}})};
window.XLSX={utils:{book_new:()=>({sheets:[]}),aoa_to_sheet:a=>a,book_append_sheet:(wb,sh,name)=>wb.sheets.push({name,sh})},writeFile:(wb,name)=>{window.__xlsx={name,sheets:wb.sheets};}};})();`;
const server=http.createServer((q,s)=>{const p=path.join(process.cwd(),decodeURIComponent(new URL(q.url,'http://x').pathname));fs.readFile(p,(e,b)=>{if(e){s.writeHead(404);s.end();return;}s.writeHead(200,{'content-type':p.endsWith('.html')?'text/html; charset=utf-8':p.endsWith('.js')?'application/javascript':'image/png'});s.end(b);});});
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));const base=`http://127.0.0.1:${server.address().port}`;
const browser=await chromium.launch({channel:'chrome',headless:true});const errors=[];let checks=0;const ok=(v,m)=>{assert(v,m);checks++;};
try{
 const page=await browser.newPage({viewport:{width:1200,height:1000}});const asked=[];page.on('dialog',d=>{asked.push(d.message());return /供应商/.test(d.message())?d.dismiss():d.accept();});page.on('pageerror',e=>errors.push(e.message));
 await page.addInitScript(()=>{try{localStorage.setItem('houzy-ledger-side','CNY')}catch{}});
 await page.route('**/*',r=>{const u=new URL(r.request().url());if(u.hostname==='127.0.0.1')return r.continue();if(u.pathname.includes('supabase'))return r.fulfill({contentType:'application/javascript',body:stub});return r.fulfill({contentType:'application/javascript',body:''});});
 await page.goto(base+'/portal/company-ledger.html');await page.waitForFunction(()=>/已载入/.test(document.getElementById('count-note').textContent));await page.locator('#status-filter').selectOption('');
 // 4. 折合
 await page.waitForFunction(()=>document.getElementById('rows').innerText.includes('折合'));
 const t=await page.locator('#rows').innerText();ok(/折合 RM 6,493\.51（1 马币 = 1\.54 人民币）/.test(t),'RMB cost attributed to a ringgit job shows the converted amount and rate: '+t.match(/已归到[^\n]*/)?.[0]);
 // 换汇待补发票：提醒点进来直接看到那几笔（不管现在看哪一边），传了就消掉
 {const q=await browser.newPage({viewport:{width:1200,height:900}});q.on('pageerror',e=>errors.push(e.message));await q.addInitScript(()=>{try{localStorage.setItem('houzy-ledger-side','CNY')}catch{}});await q.route('**/*',r=>{const u=new URL(r.request().url());if(u.hostname==='127.0.0.1')return r.continue();return r.fulfill({contentType:'application/javascript',body:u.pathname.includes('supabase')?stub:''});});
  await q.goto(base+'/portal/company-ledger.html?todo=doc');await q.waitForSelector('[data-adddoc]',{state:'attached'});ok(await q.locator('#rows tr').count()===1&&/待补发票/.test(await q.locator('#rows').innerText()),'the reminder opens exactly the exchanges that need an invoice');if(process.env.SHOT)await q.screenshot({path:process.env.SHOT+'/fx-led.png'});
  await q.locator('[data-adddoc="x1"]').setInputFiles(IMG);await q.waitForFunction(()=>__calls.some(c=>c.rpc==='company_ledger_set_docs'));const a=await q.evaluate(()=>__calls.find(c=>c.rpc==='company_ledger_set_docs').args);ok(a.p_id==='x1'&&a.p_docs.length===1,'the invoice goes to that exchange');await q.close();}
 // 1. 记一笔
 await page.locator('[data-side="MYR"]').click();await page.locator('#toggle-new').click();
 ok(await page.locator('#f-currency').inputValue()==='MYR','form follows the side');
 const opts=await page.$$eval('#acct-list option',o=>o.map(x=>x.value));ok(opts.includes('UOB 马币')&&opts.includes('Maybank 马币')&&opts.includes('马币现金')&&!opts.includes('国内银行'),'account list offers this currency\'s accounts: '+opts.join(','));
 await page.locator('#f-amount').fill('120');await page.locator('#f-account').fill('UOB 马币');await page.locator('#f-description').fill('门店打印纸');await page.locator('#f-docs').setInputFiles([IMG,IMG]);
 await page.locator('#save-new').click();await page.locator('#review-dialog').waitFor();
 const c=await page.evaluate(()=>__calls);const imp=c.find(x=>x.rpc==='company_ledger_import'),docs=c.find(x=>x.rpc==='company_ledger_set_docs');
 ok(c.filter(x=>x.upload).length===2&&c.filter(x=>x.upload).every(x=>x.upload.startsWith('fin/ledger-')),'both receipt photos uploaded under the finance user');
 ok(docs&&docs.args.p_id==='new1'&&docs.args.p_docs.length===2,'photos are attached to the new entry');
 ok(imp.args.p_rows[0].account_name==='UOB 马币'&&imp.args.p_rows[0].currency==='MYR','entry saved with the chosen account');
 ok(await page.locator('#review-dialog').isVisible(),'核对并确认 opens straight away');
 await page.evaluate(()=>document.getElementById('review-dialog').close());await page.waitForTimeout(100);
 // 2. 换汇
 await page.locator('#open-transfer').click();const d=page.locator('#transfer-dlg');
 ok(await d.locator('[data-t="fc"]').inputValue()==='MYR'&&await d.locator('[data-t="tc"]').inputValue()==='CNY','exchange defaults from this side to the other');
 await d.locator('[data-t="fa"]').fill('UOB 马币');await d.locator('[data-t="fm"]').fill('10,000');await d.locator('[data-t="ta"]').fill('国内银行');await d.locator('[data-t="tm"]').fill('15400');
 ok(/1 马币 = 1\.54 人民币/.test(await d.locator('#t-rate').innerText()),'rate is shown before saving');
 await d.locator('[data-t-ok]').click();await page.waitForFunction(()=>__calls.some(c=>c.rpc==='company_ledger_transfer'));
 await page.waitForFunction(()=>__calls.filter(c=>c.rpc==='company_ledger_transfer').length===2);const x=await page.evaluate(()=>__calls.filter(c=>c.rpc==='company_ledger_transfer')[1].args.p_data);ok(x.same==='g2'&&asked.some(m=>/是不是就是这一笔/.test(m)),'asks whether it is the imported line');
 ok(x.from_amount===10000&&x.to_amount===15400&&x.from_currency==='MYR'&&x.to_currency==='CNY'&&x.from_account==='UOB 马币'&&x.to_account==='国内银行','both sides sent exactly as typed (comma in 10,000 handled)');
 await page.waitForFunction(()=>/FX-20261205/.test(document.getElementById('message').textContent));checks++;
 await page.locator('#open-transfer').click();await d.locator('[data-t-ok]').click();ok(/请选转出和转入的户口/.test(await d.locator('#t-err').innerText()),'empty exchange is refused with a reason');await d.locator('[data-t-cancel]').click();
 // 3. 月度报表（马来西亚这边）
 await page.locator('#open-report').click();const r=page.locator('#report-dlg');await r.waitFor();
 const rt=await r.innerText();ok(rt.includes('2026-12')&&rt.includes('2026-11')&&!rt.includes('10,000'),'report has this side\'s months only, no RMB');
 ok(/合计\s+5,000\.00\s+-300\.00\s+4,700\.00/.test(rt),'totals: in 5,000, out 300, net 4,700 (pending 停车 not counted)');
 await r.locator('[data-r-xlsx]').click();const xl=await page.evaluate(()=>window.__xlsx);
 ok(/马来西亚马币/.test(xl.name)&&xl.sheets.map(s=>s.name).join()==='月度汇总,流水明细'&&xl.sheets[1].sh.length===3,'Excel has a summary sheet and a detail sheet with the 2 confirmed rows');
 await page.screenshot({path:'/private/tmp/claude-501/s/989106501952/scratchpad/ledger-report.png'});
 ok(!errors.length,'no page errors: '+errors.join(' | '));
 console.log('ledger bookkeeping: '+checks+' checks passed');
}finally{await browser.close();server.close();}})().catch(e=>{console.error(e);process.exit(1);});

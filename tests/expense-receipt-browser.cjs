// 付款回单：财务点「已付」必须先选回单（只填参考号不行），回单随付款一起存；
// 请款人在「我提交的请款」里能把回单 + 付款说明发给收款方（手机弹系统分享，电脑下载回单并复制说明）。
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const IMG=process.argv[2]||'portal/pay-duitnow-qr.png';
const stub=role=>`(()=>{const calls=window.__calls=[];
const paid={id:'e1',status:'paid',payee:'Ah Seng 水电',amount:1250,currency:'MYR',category:'labour',doc_type:'claim',docs:['u1/claim.jpg'],spent_on:'2026-12-01',creator:'Lim',project_id:'p1',contract_no:'JB-001',customer_name:'Tan',work_order:'水电',paid_on:'2026-12-05',paid_ref:'UOB778',paid_proof:'fin/2026-12-05-r.jpg',doc_no:'WC-12'};
const appr={...paid,id:'e2',status:'approved',paid_on:null,paid_ref:null,paid_proof:null,payee:'橱柜厂'};
window.supabase={createClient:()=>({auth:{getSession:async()=>({data:{session:{user:{id:'${role==='finance'?'fin':'u1'}'}}}}),onAuthStateChange(){return {data:{subscription:{unsubscribe(){}}}}}},
 from(){const f={select(){return f},eq(){return f},in(){return f},order(){return f},limit(){return f},then(ok){return Promise.resolve({data:[],error:null}).then(ok)}};return f},
 channel(){const c={on(){return c},subscribe(){return c}};return c},removeChannel(){},functions:{invoke:async()=>({data:null,error:null})},
 storage:{from:()=>({upload:async(p)=>{calls.push({upload:p});return {error:null}},createSignedUrl:async(p)=>{calls.push({sign:p});return {data:{signedUrl:location.origin+'/${IMG}'},error:null}}})},
 rpc:async(name,args)=>{calls.push({rpc:name,args});
  if(name==='finance_boot')return {data:{targets:{role:'${role}',finance:${role==='finance'},all_stores:[],stores:[],projects:[]},counts:{}},error:null};
  if(name==='renovation_expense_list')return {data:args.p_scope==='mine'?[paid]:args.p_scope==='pay'?[appr]:[],error:null};
  return {data:null,error:null};}})};})();`;
const server=http.createServer((q,s)=>{const p=path.join(process.cwd(),decodeURIComponent(new URL(q.url,'http://x').pathname));fs.readFile(p,(e,b)=>{if(e){s.writeHead(404);s.end();return;}s.writeHead(200,{'content-type':p.endsWith('.html')?'text/html; charset=utf-8':p.endsWith('.js')?'application/javascript':'image/png'});s.end(b);});});
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));const base=`http://127.0.0.1:${server.address().port}`;
const browser=await chromium.launch({channel:'chrome',headless:true});let checks=0;const ok=(v,m)=>{assert(v,m);checks++;};
const open=async(role,tab,init)=>{const page=await browser.newPage({viewport:{width:1100,height:900},acceptDownloads:true});const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
 await page.route('**/*',r=>{const u=new URL(r.request().url());if(u.hostname==='127.0.0.1')return r.continue();if(u.pathname.includes('supabase'))return r.fulfill({contentType:'application/javascript',body:stub(role)});return r.abort();});
 if(init)await page.addInitScript(init);await page.goto(base+'/portal/finance.html?tab='+tab);await page.waitForFunction(()=>window.__calls?.some(c=>c.rpc==='renovation_expense_list'));await page.waitForTimeout(300);return {page,errors};};
try{
 // 1. 财务付款：没选回单不能标已付
 {const {page,errors}=await open('finance','pay');
  await page.locator('[data-paid-ref]').fill('UOB778');await page.locator('[data-paid-acct]').selectOption('UOB 马币');await page.locator('[data-act="pay"]').click();await page.waitForTimeout(200);
  ok(/回单/.test(await page.locator('#msg').textContent()),'paying with only a reference number asks for the receipt');
  ok(!(await page.evaluate(()=>__calls.some(c=>c.rpc==='renovation_expense_act'))),'nothing is marked paid without a receipt');
  await page.locator('[data-paid-proof]').setInputFiles(IMG);ok(/已选回单/.test(await page.locator('[data-payrow]').innerText()),'chosen receipt is acknowledged');
  await page.locator('[data-act="pay"]').click();await page.waitForFunction(()=>__calls.some(c=>c.rpc==='renovation_expense_act'));
  const act=await page.evaluate(()=>__calls.find(c=>c.rpc==='renovation_expense_act').args);
  const up=await page.evaluate(()=>__calls.find(c=>c.upload).upload);
  ok(act.p_action==='pay'&&act.p_data.paid_proof===up&&up.startsWith('fin/'),'the uploaded receipt is saved with the payment');
  ok(!errors.length,'no page errors (finance): '+errors.join(' | '));await page.close();}
 // 2. 请款人（手机）：系统分享，带回单文件和付款说明
 {const {page,errors}=await open('supervisor','mine',()=>{window.__shared=[];navigator.canShare=()=>true;navigator.share=async d=>{window.__shared.push({names:d.files.map(f=>f.name),type:d.files[0].type,size:d.files[0].size,text:d.text});};});
  const btn=page.locator('[data-share-receipt="e1"]');ok(await btn.isVisible(),'paid claim with a receipt offers 把回单发给收款方');
  ok(/付款回单/.test(await page.locator('.docs').innerText()),'receipt link is labelled 付款回单');
  await btn.click();await page.waitForFunction(()=>window.__shared.length>0);const s=await page.evaluate(()=>__shared[0]);
  ok(s.names[0]==='回单-Ah Seng 水电-2026-12-05.jpg'&&s.size>0,'the receipt file itself is shared: '+s.names[0]);
  ok(s.text.includes('RM')&&s.text.includes('1,250')&&s.text.includes('UOB778')&&s.text.includes('2026-12-05')&&s.text.includes('WC-12'),'message tells the payee amount, date, reference and invoice: '+s.text);
  ok(!errors.length,'no page errors (phone): '+errors.join(' | '));await page.close();}
 // 3. 请款人（电脑，不能分享文件）：下载回单 + 复制说明
 {const {page,errors}=await open('supervisor','mine',()=>{navigator.canShare=()=>false;window.__clip=null;Object.defineProperty(navigator,'clipboard',{value:{writeText:async t=>{window.__clip=t;}}});});
  const [dl]=await Promise.all([page.waitForEvent('download'),page.locator('[data-share-receipt="e1"]').click()]);
  ok(dl.suggestedFilename().startsWith('回单-')&&dl.suggestedFilename().endsWith('.jpg'),'desktop downloads the receipt');
  await page.waitForFunction(()=>window.__clip);ok(/已复制/.test(await page.locator('#msg').textContent()),'desktop copies the message and says how to send it');
  ok(!errors.length,'no page errors (desktop): '+errors.join(' | '));await page.close();}
 console.log('expense receipt: '+checks+' checks passed');
}finally{await browser.close();server.close();}})().catch(e=>{console.error(e);process.exit(1);});

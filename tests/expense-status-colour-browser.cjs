// 请款按状态分颜色：待付款（待处理）和已付的底色、左边色条不同，一眼分开。
// 原：付款回单：财务点「已付」必须先选回单（只填参考号不行），回单随付款一起存；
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
  if(name==='renovation_expense_list')return {data:args.p_scope==='mine'?[paid]:args.p_scope==='pay'?[appr]:args.p_scope==='all'?[{...paid,paid_on:new Date().toISOString().slice(0,10)}]:[],error:null};
  return {data:null,error:null};}})};})();`;
const server=http.createServer((q,s)=>{const p=path.join(process.cwd(),decodeURIComponent(new URL(q.url,'http://x').pathname));fs.readFile(p,(e,b)=>{if(e){s.writeHead(404);s.end();return;}s.writeHead(200,{'content-type':p.endsWith('.html')?'text/html; charset=utf-8':p.endsWith('.js')?'application/javascript':'image/png'});s.end(b);});});
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));const base=`http://127.0.0.1:${server.address().port}`;
const browser=await chromium.launch({channel:'chrome',headless:true});let checks=0;const ok=(v,m)=>{assert(v,m);checks++;};
const open=async(role,tab,init)=>{const page=await browser.newPage({viewport:{width:1100,height:900},acceptDownloads:true});const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
 await page.route('**/*',r=>{const u=new URL(r.request().url());if(u.hostname==='127.0.0.1')return r.continue();if(u.pathname.includes('supabase'))return r.fulfill({contentType:'application/javascript',body:stub(role)});return r.abort();});
 if(init)await page.addInitScript(init);await page.goto(base+'/portal/finance.html?tab='+tab);await page.waitForFunction(()=>window.__calls?.some(c=>c.rpc==='renovation_expense_list'));await page.waitForTimeout(300);return {page,errors};};
try{
 for(const w of [1100,390]){const {page,errors}=await open('finance','pay');await page.setViewportSize({width:w,height:900});await page.waitForTimeout(400);
  const st=await page.$$eval('#view .item',a=>a.map(x=>{const c=getComputedStyle(x);return {cls:x.className,bg:c.backgroundColor,bar:c.borderLeftColor,barW:c.borderLeftWidth};}));
  const todo=st.find(x=>/st-approved/.test(x.cls)),done=st.find(x=>/st-paid/.test(x.cls));
  ok(todo&&done,'both a waiting and a paid request are listed ('+w+'px)');
  ok(todo.bg!==done.bg,'waiting and paid have different backgrounds ('+w+'px)');
  ok(todo.bar!==done.bar&&parseFloat(todo.barW)>=4,'waiting and paid have different coloured side bars ('+w+'px)');
  if(w===390)await page.screenshot({path:process.env.SHOT||'/dev/null'}).catch(()=>{});
  ok(!errors.length,'no page errors: '+errors.join(' | '));await page.close();}
 console.log('status colours: '+checks+' checks passed');
}finally{await browser.close();server.close();}})().catch(e=>{console.error(e);process.exit(1);});

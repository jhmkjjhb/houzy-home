// 预计成本 = 合同价 × 门店比例：每单利润和整装单看板看还能花多少；批准前看到会不会超出；首页只列超出的；没开通数据库时照旧。
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const stub=`(()=>{const q=new URLSearchParams(location.search),role=q.get('r'),fin=role!=='store_manager',calls=window.__calls=[];
const J=[{id:'p1',no:'HZ-1',currency:'MYR',contract:100000,open:true,spent:62000,pct:60,est:60000},{id:'p2',no:'HZ-2',currency:'MYR',contract:50000,open:true,spent:10000,pct:60,est:30000},{id:'o1',no:'J1',currency:'MYR',contract:5000,open:true,spent:0,pct:60,est:3000},{id:'o2',no:'J2',currency:'MYR',contract:100,open:false,spent:70,pct:60,est:60}];
const U={ready:true,as_of:'2026-12-26',balance:1,in_after:0,out_after:0,cash:1,approved:0,approved_n:0,payroll:0,refunds:0,reserve:0,unverified:0,usable:1,jobs:[],stores:[{id:'s1',name:'A',pct:70},{id:'s2',name:'B',pct:70}]};
const P=(id,no,nm,c,s)=>({id,store_id:'s1',contract_no:no,customer_name:nm,state:'executing',contract:c,received:c/2,committed:s,paid:s,pending:0,work_orders:[],shared:0});
window.supabase={createClient:()=>({auth:{getSession:async()=>({data:{session:{user:{id:'me'}}}}),onAuthStateChange(){return {data:{subscription:{unsubscribe(){}}}}}},
 from(){const f={select(){return f},eq(){return f},in(){return f},order(){return f},limit(){return f},gte(){return f},is(){return f},maybeSingle:async()=>({data:null,error:null}),then(ok){return Promise.resolve({data:[],error:null}).then(ok)}};return f},
 channel(){const c={on(){return c},subscribe(){return c}};return c},removeChannel(){},functions:{invoke:async()=>({data:null,error:null})},storage:{from:()=>({})},
 rpc:async(name,a)=>{calls.push({rpc:name,args:a});const D=data=>({data:JSON.parse(JSON.stringify(data)),error:null}),X=m=>({data:null,error:{message:m}});
  if(name==='finance_boot')return D({targets:{role,finance:fin,all_stores:[{id:'s1',name:'AUSTIN'}],stores:[{id:'s1',name:'AUSTIN'}],projects:[],orders:[]},counts:{}});
  if(name==='finance_cost_pct_set'){await new Promise(r=>setTimeout(r,150));U.stores.find(x=>x.id===a.p_key).pct=a.p_pct;return D(null);}
  if(name==='finance_usable_cash'){await new Promise(r=>setTimeout(r,150));return D(U);}
  if(name==='job_cost_list')return q.has('nosql')?X('Could not find the function public.job_cost_list in the schema cache'):D(J);
  if(name==='renovation_finance_overview')return D({projects:[P('p1','HZ-1','<b>魏</b>',100000,62000),P('p2','HZ-2','林',50000,10000)],orders:[{id:'o1',store_id:'s1',order_no:'J1',customer_name:'陈',status:'in_production',currency:'MYR',contract:4000,received:2000,committed:0,paid:0,pending:0,by_category:{}}],months:[]});
  if(name==='renovation_finance_project')return D({id:a.p_id,contract_no:a.p_id==='p1'?'HZ-1':'HZ-2',customer_name:'魏',state:'executing',contract:100000,payments:[],installments:[],expenses:[{id:'e1',category:'material',amount:45000,currency:'MYR',status:'paid',payee:'厂',spent_on:'2026-12-01'},{id:'e2',category:'labour',amount:17000,currency:'MYR',status:'paid',payee:'师傅',spent_on:'2026-12-01'}]});
  if(name==='renovation_expense_list')return D(a.p_scope==='approve'?[{id:'a1',project_id:'p1',contract_no:'HZ-1',customer_name:'魏',amount:1000,currency:'MYR',status:'pending',payee:'厂',spent_on:'2026-12-20',category:'material',docs:[],doc_type:'invoice',creator:'李'},{id:'a2',order_id:'o1',order_no:'J1',amount:900,currency:'MYR',status:'pending',payee:'厂',spent_on:'2026-12-20',category:'material',docs:[],doc_type:'invoice',creator:'李'}]:[]);
  if(name==='approval_list')return D({});return D(null)}})};})();`;
const server=http.createServer((q,s)=>{fs.readFile(path.join(process.cwd(),decodeURIComponent(new URL(q.url,'http://x').pathname)),(e,b)=>{if(e){s.writeHead(404);s.end();return;}const p=q.url.split('?')[0];s.writeHead(200,{'content-type':p.endsWith('.html')?'text/html; charset=utf-8':p.endsWith('.js')?'application/javascript':p.endsWith('.css')?'text/css':'application/octet-stream'});s.end(b);});});
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));const base=`http://127.0.0.1:${server.address().port}/portal/finance.html?r=`;
const browser=await chromium.launch({channel:'chrome',headless:true});let checks=0;const ok=(v,m)=>{assert(v,m);checks++;};const errors=[];
const ctx=await browser.newContext({serviceWorkers:'block',viewport:{width:1150,height:850}});const page=await ctx.newPage();page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
await ctx.route('**/*',r=>{const u=new URL(r.request().url());if(u.hostname==='127.0.0.1')return r.continue();if(u.pathname.includes('supabase'))return r.fulfill({contentType:'application/javascript',body:stub});return r.abort();});
const S=process.env.SHOT_DIR,shot=async n=>{if(S)await page.screenshot({path:S+'/'+n+'.png',fullPage:true});};
const open=async q=>{await page.goto(base+q);await page.waitForFunction(()=>!/正在读取/.test(document.getElementById('view').innerText)&&document.querySelector('#tabs button'));await page.waitForTimeout(200);};
const view=()=>page.locator('#view').innerText(),wait=()=>page.waitForTimeout(200);
try{
 for(const r of ['superadmin','store_manager']){await open(r+'&tab=overview');const v=await view();ok(/1 张单超出预计成本[\s\S]*HZ-1/.test(v)&&!/填 /.test(v)&&!/J2/.test(v),r+' home: only open jobs over budget: '+v);}
 await page.click('.td-row [data-go="profit"]');await wait();let v=await view();await shot('jc-list');ok(/HZ-1[\s\S]*60,000\.00[\s\S]*超出 RM 2,000\.00[\s\S]*HZ-2[\s\S]*30,000\.00[\s\S]*还能花 RM 20,000\.00[\s\S]*J1[\s\S]*还能花 RM 3,000\.00/.test(v)&&/<b>魏<\/b>/.test(v),v);
 await page.click('tr[data-open-p="p1"] td:first-child');await wait();v=await view();await shot('jc-project');ok(/合同价 × 60%[\s\S]*已花 RM 62,000\.00 \/ 预计 RM 60,000\.00[\s\S]*超出 RM 2,000\.00/.test(v),v);
 await open('store_manager&tab=approve');v=await view();ok(/批了会超出预计成本 RM 3,000\.00/.test(v)&&/批了之后，这张单还能花 RM 2,100\.00/.test(v),v);
 for(const t of ['overview','profit','approve']){await open('superadmin&nosql=1&tab='+t);v=await view();ok(!/预计成本/.test(v)&&!/没读到|schema/.test(v),'before the SQL is run: '+t);}
 await open('superadmin&tab=overview');await page.waitForTimeout(300);await page.click('[data-use] summary');const R=i=>page.locator(`[data-use-pct="${i}"]`),sent=()=>page.evaluate(()=>__calls.filter(c=>c.rpc==='finance_cost_pct_set').map(c=>c.args.p_key+c.args.p_pct).join());
 await R('s1').fill('65');await page.keyboard.press('Tab');await page.keyboard.type('6');await page.waitForTimeout(600);await page.keyboard.type('0');ok(await R('s2').inputValue()==='60'&&await sent()==='s165','half-typed rate of the next store is not saved: '+await sent());
 await page.locator('h2').first().click();await page.waitForTimeout(600);ok(await sent()==='s165,s260'&&await R('s1').inputValue()==='65'&&await R('s2').inputValue()==='60'&&await R('s1').isEnabled(),await sent());
 await R('s1').fill('0');await page.keyboard.press('Tab');await page.waitForTimeout(200);ok(await R('s1').inputValue()==='65'&&await sent()==='s165,s260','bad rate goes back');
 await page.setViewportSize({width:390,height:844});await open('superadmin&tab=profit');await shot('jc-m');ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'phone');
 ok(!errors.length,errors.join(' | '));console.log('store cost pct page: '+checks+' checks passed');
}finally{await browser.close();server.close();}})().catch(e=>{console.error(e);process.exit(1);});

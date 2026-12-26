// 应付：一家供应商一块、最早要付的在前；已请款的不重复催；店员看不到；没开通数据库时首页照旧。
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const stub=`(()=>{const q=new URLSearchParams(location.search),role=q.get('r'),fin=!['store_manager','staff'].includes(role),calls=window.__calls=[];
const day=n=>new Date(Date.now()+8*36e5+n*864e5).toISOString().slice(0,10),c=(id,payee,item,total,paid,asked,due,amt,st)=>({kind:'contract',id,payee,item,store:'AUSTIN',project_id:'p1',no:'HZ-1',customer:'<b>魏</b>',currency:'MYR',total,paid,asked,owed:total-paid,status:st||'confirmed',due_on:due,due_amount:amt});
const A=[c('c1','<i>阿明</i> Sdn Bhd','油漆',10000,3000,0,day(-2),2500),c('c2','Seng','电工',5000,1000,0,day(5),null,'draft'),c('c3','Seng','水',900,0,900,day(1),null),c('c4','远','窗',800,0,0,day(20),null),{kind:'request',id:'r1',payee:'<i>阿明</i> SDN. BHD.',item:'运费',store:'AUSTIN',project_id:null,no:'J1',customer:null,currency:'CNY',total:60,paid:0,asked:60,owed:60,status:'approved',due_on:null,due_amount:null},c('c5','无日期','门',100,0,0,null,null)];
const P=(id,no,nm,c,s)=>({id,store_id:'s1',contract_no:no,customer_name:nm,state:'executing',contract:c,received:c/2,committed:s,paid:s,pending:0,work_orders:[],shared:0});
window.supabase={createClient:()=>({auth:{getSession:async()=>({data:{session:{user:{id:'me'}}}}),onAuthStateChange(){return {data:{subscription:{unsubscribe(){}}}}}},
 from(){const f={select(){return f},eq(){return f},in(){return f},order(){return f},limit(){return f},gte(){return f},is(){return f},maybeSingle:async()=>({data:null,error:null}),then(ok){return Promise.resolve({data:[],error:null}).then(ok)}};return f},
 channel(){const c={on(){return c},subscribe(){return c}};return c},removeChannel(){},functions:{invoke:async()=>({data:null,error:null})},storage:{from:()=>({})},
 rpc:async(name,a)=>{calls.push({rpc:name,args:a});const D=data=>({data:JSON.parse(JSON.stringify(data)),error:null}),X=m=>({data:null,error:{message:m}});
  if(name==='finance_boot')return D({targets:{role,finance:fin,all_stores:[{id:'s1',name:'AUSTIN'}],stores:[{id:'s1',name:'AUSTIN'}],projects:[],orders:[]},counts:{}});
  if(name==='payables_list')return q.has('nosql')?X('Could not find the function public.payables_list in the schema cache'):D({today:day(0),rows:A});
  if(name==='pay_contract_due'){if(a.p_amount===99999)return X('比还没付的 RM 7,000.00 多，请再看一次');Object.assign(A.find(x=>x.id===a.p_id),{due_on:a.p_due,due_amount:a.p_amount});return D(null);}
  if(name==='pay_contract_list')return D({can_manage:true,contracts:[],unlinked:[]});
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
 for(const r of ['superadmin','store_manager','finance']){await open(r+'&tab=overview');const v=await view();ok(/2 笔供应商款要请款[\s\S]*过了付款日[\s\S]*RM 6,500\.00/.test(v),r+' home: due and not requested yet: '+v);}
 await page.click('.td-row [data-go="payable"]');await wait();let v=await view();await shot('ap-list');
 ok(/应付 · 4 家/.test(v)&&/过了付款日\s*RM 2,500\.00[\s\S]*7 天内要付\s*RM 4,000\.00[\s\S]*没写付款日\s*1 条/.test(v),v);
 ok(/<i>阿明<\/i> Sdn Bhd[\s\S]*还没付 RM 7,000\.00.*60\.00[\s\S]*运费[\s\S]*等财务付[\s\S]*Seng[\s\S]*还没付 RM 4,900\.00[\s\S]*待店长确认[\s\S]*远[\s\S]*无日期/.test(v),'one block per payee, earliest first: '+v);
 const box=i=>page.locator(`[data-ap="${i}"]`);await box('c5').locator('[data-ap-due]').fill('2027-01-15');await box('c5').locator('[data-ap-amt]').fill('1,0.5');await box('c5').locator('[data-ap-save]').click();await wait();
 let a=await page.evaluate(()=>__calls.filter(c=>c.rpc==='pay_contract_due').at(-1).args);ok(a.p_id==='c5'&&a.p_due==='2027-01-15'&&a.p_amount===10.5,JSON.stringify(a));ok(/已记下/.test(await box('c5').innerText())&&/没写付款日\s*0 条/.test(await view()));
 await box('c1').locator('[data-ap-amt]').fill('99999');await box('c1').locator('[data-ap-save]').click();await wait();ok(/比还没付的/.test(await page.locator('#msg').innerText())&&await box('c1').locator('[data-ap-amt]').inputValue()==='99999','error keeps what was typed');
 const n0=await page.evaluate(()=>__calls.filter(c=>c.rpc==='pay_contract_due').length);await box('c1').locator('[data-ap-amt]').fill('abc');await box('c1').locator('[data-ap-save]').click();await wait();ok(await page.evaluate(()=>__calls.filter(c=>c.rpc==='pay_contract_due').length)===n0,'not a number: not sent');
 await page.locator('[data-open-p="p1"]').first().click();await wait();ok(await page.evaluate(()=>__calls.some(c=>c.rpc==='renovation_finance_project'&&c.args.p_id==='p1')),'opens the project');
 await open('staff&tab=payable');ok(!/应付/.test(await page.locator('#tabs').innerText())&&await page.evaluate(()=>!__calls.some(c=>c.rpc==='payables_list')),'staff cannot see it');
 await open('superadmin&nosql=1&tab=overview');v=await view();ok(!/供应商款/.test(v)&&!/没读到|schema/.test(v),v);await open('superadmin&nosql=1&tab=payable');ok(/还没运行/.test(await view()));
 await page.setViewportSize({width:390,height:844});await open('store_manager&tab=payable');await shot('ap-m');ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'phone');
 ok(!errors.length,errors.join(' | '));console.log('payables page: '+checks+' checks passed');
}finally{await browser.close();server.close();}})().catch(e=>{console.error(e);process.exit(1);});

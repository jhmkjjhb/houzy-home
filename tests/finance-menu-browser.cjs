// 财务菜单五大块：每个人只看到自己能用的；旧栏目一个都不能少；首页只列要做的事，点了去对的地方；
// 有资料读不到时不能说「都做完了」。老板首页先看余额，待办分「等你批准」和「财务还没做完」。
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const stub=`(()=>{const q=new URLSearchParams(location.search),role=q.get('r'),fin=role==='finance'||role==='superadmin'||q.has('fin'),empty=q.has('empty'),fail=q.has('fail');const calls=window.__calls=[];
const mon=new Date().toLocaleDateString('en-CA',{timeZone:'Asia/Kuala_Lumpur'}).slice(0,7);
const ex=(id,a,s)=>({id,amount:a,currency:'MYR',status:s,payee:'<b>厂家</b>',spent_on:mon+'-01',store_id:'s1',store_name:'AUSTIN',category:'material',docs:[],doc_type:'invoice',creator:'李'});
const U={ready:true,as_of:'2026-11-26',balance:9000,in_after:40000,out_after:3000,cash:46000,approved:1240.5,approved_n:2,payroll:0,refunds:0,reserve:21000,unverified:5660,stores:[{id:'s1',name:'<b>AUSTIN</b>',pct:70},{id:'s2',name:'KL',pct:65}],usable:23759.5,jobs:[{id:'j1',kind:'reno',no:'HZ-1',name:'<b>魏</b>',total:90000,got:50000,spent:14000,pct:70,own:false,keep:21000}]};
window.supabase={createClient:()=>({auth:{getSession:async()=>({data:{session:{user:{id:'me'}}}}),onAuthStateChange(){return {data:{subscription:{unsubscribe(){}}}}}},
 from(){const f={select(){return f},eq(){return f},in(){return f},order(){return f},limit(){return f},gte(){return f},is(){return f},maybeSingle:async()=>({data:null,error:null}),then(ok){return Promise.resolve({data:[],error:null}).then(ok)}};return f},
 channel(){const c={on(){return c},subscribe(){return c}};return c},removeChannel(){},functions:{invoke:async()=>({data:null,error:null})},storage:{from:()=>({})},
 rpc:async(name,args)=>{calls.push({rpc:name,args});if(window.__slow===name)await new Promise(r=>setTimeout(r,400));const D=data=>({data,error:null});
  if(name==='finance_boot')return D({targets:{role,finance:fin,all_stores:[{id:'s1',name:'AUSTIN'}],stores:[{id:'s1',name:'AUSTIN'}],projects:[],orders:[]},counts:empty?{}:{approve:3,pay:2,bankout:4,recon:3,stmt:{missing:['2026-11']},unattr:{unclassified:13,no_person:2,paid_no_account:5}}});
  if(name==='renovation_expense_list'){if(fail)return {data:null,error:{message:'网络断了'}};if(empty)return D([]);return D(args.p_scope==='approve'?[ex('a1',900,'pending')]:args.p_scope==='pay'?[ex('p1',1000,'approved'),ex('p2',240.5,'approved')]:[]);}
  if(name==='approval_list')return D(empty?{}:role==='finance'?{}:{limit:5000,owner:role==='superadmin',refunds:[{id:'r1',due:8000,currency:'MYR',order_no:'J1',customer_name:'林',reason:'cancelled',created_at:'2026-12-26T01:00:00Z'}],late:[],payslips:role==='superadmin'?[{id:'w1',fp:'f',month:'2026-12',store:'AUSTIN',staff_name:'A',net:31000,submitted_by:'F'}]:[]});
  if(name==='order_finance_recon'||name==='renovation_finance_recon'||name==='renovation_payment_recon_list')return D(null);
  if(name==='finance_balances')return D([{account:'UOB',currency:'MYR',kind:'bank',balance:182400,count:9,last_date:'2026-12-20'},{account:'工行',currency:'CNY',kind:'bank',balance:500,count:1,last_date:'2026-12-18'},{account:'垫付',currency:'MYR',kind:'advance',balance:-99,count:1,last_date:'2026-01-01'}]);
  if(name==='finance_cost_pct_set'){U.stores.find(s=>s.id===args.p_key).pct=args.p_pct;return D(null);}
  if(name==='finance_usable_cash'){if(q.has('nosql'))return {data:null,error:{message:'Could not find the function public.finance_usable_cash in the schema cache'}};return D({...U,...(q.has('short')?{usable:-41234.5}:{})});}
  if(name==='renovation_finance_overview')return D({projects:[],orders:[],months:[{store_id:'s1',month:mon,currency:'MYR',income:96300,project_cost:50000,order_cost:8000,overhead:900}]});
  return D(null)}})};})();`;
const server=http.createServer((q,s)=>{fs.readFile(path.join(process.cwd(),decodeURIComponent(new URL(q.url,'http://x').pathname)),(e,b)=>{if(e){s.writeHead(404);s.end();return;}const p=q.url.split('?')[0];s.writeHead(200,{'content-type':p.endsWith('.html')?'text/html; charset=utf-8':p.endsWith('.js')?'application/javascript':p.endsWith('.css')?'text/css':'image/png'});s.end(b);});});
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));const base=`http://127.0.0.1:${server.address().port}/portal/finance.html?r=`;
const browser=await chromium.launch({channel:'chrome',headless:true});let checks=0;const ok=(v,m)=>{assert(v,m);checks++;};const errors=[];
const ctx=await browser.newContext({serviceWorkers:'block',viewport:{width:1150,height:850}});const page=await ctx.newPage();page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
await ctx.route('**/*',r=>{const u=new URL(r.request().url());if(u.hostname==='127.0.0.1')return r.continue();if(u.pathname.includes('supabase'))return r.fulfill({contentType:'application/javascript',body:stub});return r.abort();});
const S=process.env.SHOT_DIR,shot=async n=>{if(S)await page.screenshot({path:S+'/'+n+'.png',fullPage:true});};
const open=async q=>{await page.goto(base+q);await page.waitForFunction(()=>!/正在读取/.test(document.getElementById('view').innerText)&&document.querySelector('#tabs button'));await page.waitForTimeout(150);};
const names=()=>page.locator('#tabs button').evaluateAll(b=>b.map(x=>x.dataset.area));
const map=async()=>{const o={};for(const k of await names()){await page.click(`#tabs [data-area="${k}"]`);await page.waitForTimeout(120);o[k]=await page.locator('#subnav > *').evaluateAll(b=>b.map(x=>x.dataset.tab||x.getAttribute('href')));assert(!/undefined|NaN|正在读取/.test(await page.locator('#view').innerText()),k);}return o;};
const view=()=>page.locator('#view').innerText();
try{
 // 老板：全部都有
 await open('superadmin');await shot('menu-own');let v=await view();
 ok(/公司余额[\s\S]*182,400\.00/.test(v)&&/500\.00/.test(v)&&!/182,301/.test(v)&&/96,300\.00/.test(v)&&/58,900\.00/.test(v),'owner sees balance per currency, advances not mixed in: '+v);
 ok(/等你批准[\s\S]*批 1 笔退款[\s\S]*8,000[\s\S]*2026-12 工资[\s\S]*31,000[\s\S]*财务还没做完[\s\S]*付 2 笔请款[\s\S]*1,240\.50/.test(v),'owner: own approvals first');
 ok(await page.locator('#tabs [data-area="home"] b').innerText()==='3','owner badge counts only what the owner must do');
 let m=await map();ok(m.home.length===0&&m.in.length===0,'single page needs no sub menu');
 ok(m.out.join()==='approve,pay,payable,new,mine,advance,payroll.html,record'&&m.bank.join()==='bankout,close,company-ledger.html'&&m.rep.join()==='sum,board,profit,month,vouchers,people,otype,budget.html,staff.html?view=reports','every old page is still reachable: '+JSON.stringify(m));
 // 快速切页：慢的旧页不能盖掉新页；首页「新请款」不能打开「记支付」
 await page.evaluate(()=>{window.__slow='approval_list'});await page.click('#tabs [data-area="out"]');await page.click('#subnav [data-tab="new"]');await page.waitForTimeout(650);v=await view();ok(/新的请款/.test(v)&&!/退款待批准/.test(v),'slow page does not replace the form: '+v.slice(0,80));
 await page.evaluate(()=>{window.__slow='finance_receipt_check'});await page.click('#tabs [data-area="in"]');await page.click('#tabs [data-area="rep"]');await page.waitForTimeout(650);ok(/支出构成/.test(await view()),'slow receipts do not replace the report');await page.evaluate(()=>{window.__slow=''});
 await page.click('#tabs [data-area="out"]');await page.click('#subnav [data-tab="record"]');await page.waitForTimeout(200);ok(/记支付/.test(await view()),'record form');await page.click('#tabs [data-area="home"]');await page.click('.cta[data-go="new"]');await page.waitForTimeout(200);ok(/新的请款/.test(await view()),'new request is not a paid record');
 // 财务
 await open('finance');await shot('menu-fin');v=await view();ok(!/等你批准/.test(v)&&/导入 UOB[\s\S]*2026-11[\s\S]*核对 4 笔[\s\S]*5 笔已付款没选户口[\s\S]*还有 15 笔没归/.test(v),v);ok(!(await page.locator('#own-sum').count()),'money strip is for the owner');
 await page.click('.td-row [data-go="pay"]');await page.waitForTimeout(150);ok(await page.locator('#subnav .on').innerText().then(t=>/待付款/.test(t))&&await page.locator('#tabs .on').getAttribute('data-area')==='out','todo opens the right page');
 await page.click('#tabs [data-area="home"]');await page.click('.td-more summary');await page.fill('[data-home-q]','厂家');await page.waitForTimeout(500);ok(await page.locator('.td-more').evaluate(d=>d.open)&&await page.locator('.td-more tbody tr').count()===2,'search stays open');await page.fill('[data-home-q]','没有这个');await page.waitForTimeout(500);ok(/没有需要处理/.test(await view())&&/付 2 笔请款/.test(await view()),'search does not hide the to-do list');
 m=await map();ok(!m.out.includes('approve')&&!m.out.includes('record')&&!m.rep.includes('staff.html?view=reports'),'finance cannot approve, record paid or open the staff office');
 await page.click('#tabs [data-area="rep"]');await page.waitForSelector('[data-home-store]');await shot('menu-sum');await page.selectOption('[data-home-store]','s1');await page.waitForTimeout(200);ok(/37,400\.00/.test(await view())&&/成交/.test(await view()),'report: balance left and how it is counted');await page.click('#tabs [data-area="home"]');await page.waitForTimeout(150);ok(/付 2 笔请款/.test(await view()),'store filter in reports does not hide to-dos');await page.locator('.td-row [data-go="bankout"]').nth(1).click();await page.waitForTimeout(200);{const c=await page.evaluate(()=>__calls.filter(c=>c.args&&'p_store' in c.args).pop());ok(c&&!c.args.p_store,'company-wide count opens company-wide list: '+JSON.stringify(c));}
 // 店长、兼财务的店员、店员
 await open('store_manager');await shot('menu-mgr');v=await view();ok(/批 1 笔退款/.test(v)&&/批 1 笔请款/.test(v)&&!/笔收款|UOB|公司余额/.test(v),v);m=await map();ok(!m.in&&!m.bank&&m.out.join()==='approve,payable,new,mine'&&m.rep.join()==='sum,board,profit,month,staff.html?view=reports','manager menu: '+JSON.stringify(m));
 await open('store_manager&tab=approve');ok(await page.locator('#subnav .on').getAttribute('data-tab')==='approve','link from notifications still works');
 await open('staff&fin=1');m=await map();ok(m.in&&m.bank&&!m.out.includes('approve')&&!m.out.includes('record'),'part-time finance');
 await open('staff');ok((await names()).join()==='new,mine'&&!(await page.locator('#subnav > *').count()),'staff only request');
 // 老板：真正能动用的钱；差多少说清楚；改比例；没跑 SQL 时不出错；别人看不到
 await open('superadmin');v=await view();ok(/真正能动用的钱[\s\S]*能动用[\s\S]*23,759\.50/.test(v),v);await page.click('[data-use] summary');await page.waitForTimeout(100);await shot('use-own');v=await view();
 ok(/11-26[\s\S]*9,000\.00[\s\S]*40,000\.00[\s\S]*3,000\.00[\s\S]*46,000\.00[\s\S]*1,240\.50[\s\S]*21,000\.00[\s\S]*<b>魏<\/b>[\s\S]*5,660\.00/.test(v),'every step is shown: '+v);
 await page.fill('[data-use-pct="s1"]','65%');await page.locator('[data-use-pct="s1"]').blur();await page.waitForTimeout(200);let c1=await page.evaluate(()=>__calls.filter(c=>c.rpc==='finance_cost_pct_set'));ok(c1.length===1&&c1[0].args.p_key==='s1'&&c1[0].args.p_pct===65&&await page.locator('[data-use]').evaluate(d=>d.open)&&await page.inputValue('[data-use-pct="s1"]')==='65','rate saved, stays open');
 await page.fill('[data-use-pct="s1"]','');await page.locator('[data-use-pct="s1"]').blur();await page.waitForTimeout(200);ok((await page.evaluate(()=>__calls.filter(c=>c.rpc==='finance_cost_pct_set').length))===1&&/1 到 200/.test(await page.locator('#msg').innerText()),'empty rate refused');
 await open('superadmin&short=1');v=await view();ok(/不够，还差[\s\S]*41,234\.50/.test(v),v);await open('superadmin&nosql=1');v=await view();ok(!/能动用|没读到/.test(v)&&/公司余额/.test(v),'page works before the SQL is run');
 for(const r of ['finance','store_manager']){await open(r);ok(!/能动用/.test(await view())&&!(await page.evaluate(()=>__calls.some(c=>c.rpc==='finance_usable_cash'))),r+' never asks for it');}
 // 做完 / 读不到
 await open('superadmin&empty=1');ok(/都做完了/.test(await view()),'all done');await open('superadmin&fail=1');v=await view();ok(/没读到/.test(v)&&!/都做完了/.test(v),'never claims done when data is missing');
 // 手机
 await page.setViewportSize({width:390,height:844});await open('superadmin&short=1');await page.click('[data-use] summary');await page.waitForTimeout(100);await shot('use-m');ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'usable cash fits the phone');
 await page.setViewportSize({width:390,height:844});for(const [r,n] of [['superadmin',5],['finance',5],['store_manager',3],['staff',3]]){await open(r);ok(await page.locator('#mobile-tabs > *').count()===n,r+' dock');await shot('menu-m-'+r);for(let i=0;i<(r==='staff'?2:n);i++){await page.locator('#mobile-tabs > *').nth(i).click();await page.waitForTimeout(120);ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),r+' fits '+i);ok(await page.locator('#mobile-tabs > *').nth(i).evaluate(b=>b.classList.contains('active')),'active');}}
 ok(!errors.length,errors.join(' | '));console.log('finance menu: '+checks+' checks passed');
}finally{await browser.close();server.close();}})().catch(e=>{console.error(e);process.exit(1);});

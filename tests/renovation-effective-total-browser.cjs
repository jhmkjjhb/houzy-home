const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const fs=require('node:fs');const assert=require('node:assert/strict');
const fixture=()=>{
 const states=['executing','draft','confirmed','accepted'];
 const projects=states.map((state,i)=>({id:`30000000-0000-4000-8000-00000000000${i}`,store_id:'store',customer_name:['林先生（演示）','陈女士（演示）','黄先生（演示）','李女士（演示）'][i],customer_phone:'60100000000',address:['Austin · 双层排屋 / Jalan Mutiara','Eco Botanic · 公寓 / Jalan Eko','Bukit Indah · 住宅 / Jalan Indah','Mount Austin · 公寓 / Jalan Austin'][i],contract_no:`HZ-RC-DEMO-00${i+1}`,state,revision:2,created_at:'2026-10-25',current_total:[171000,68400,128000,95600][i],snapshot:{net:[171000,68400,128000,95600][i],discount:0,contract_path:'demo.pdf',signed_on:'2026-10-22',payments:[{name:'签约首期款',amount:42750},{name:'施工进场',amount:68400},{name:'安装工程',amount:51300},{name:'竣工交付',amount:8550}],lines:[{id:'01',name:'全铝橱柜',spec:'厨房定制地柜 · 合同规格',qty:1,rate:171000,unit:'项',kind:'custom',group:'橱柜安装',warranties:[]}]}}));
 const rpc=async(name,args)=>{
  if(name==='get_my_profile')return {data:{id:'manager',role:'store_manager',store_id:'store'}};
  if(name==='renovation_addition_view'){const p=projects.find(p=>p.id===args.p_id);return {data:{entries:[],lines:p.snapshot.lines,plan:p.snapshot.payments,original_total:p.snapshot.net,total:p.snapshot.net,additions_total:5000}};}
  if(name==='renovation_payment_view')return {data:{summary:{total:171000,paid:72750,balance:98250,status:'partial',original_total:171000},installments:[{number:1,name:'签约首期款',amount:42750,paid:42750,balance:0,percentage:25},{number:2,name:'施工进场',amount:68400,paid:30000,balance:38400,percentage:40}],entries:[]}};
  // Change orders (10-28) and contract e-signature load with every project.
  if(name==='renovation_deduction_view'){const p=projects.find(p=>p.id===args.p_id);return {data:{entries:[],lines:p.snapshot.lines,original_net:p.snapshot.net,original_gross:p.snapshot.net,deductions_total:1000,current_total:p.current_total}};}
  if(name==='renovation_contract_esign_view')return {data:null};
  // Fulfilment tracking (11-03) loads with the list and with every project.
  if(name==='renovation_my_todos')return {data:{items:[],handovers:[]}};
  if(name==='renovation_handover_people')return {data:[]};
  // Site supervision (11-20) loads with every project.
  if(name==='renovation_supervisor_candidates')return {data:[]};
  throw new Error('Unexpected RPC '+name);
 };
 window.supabase={createClient:()=>({rpc,auth:{getSession:async()=>({data:{session:{user:{id:'manager'}}}})},from(table){let id;const q={select(){return q},eq(k,v){if(k==='id')id=v;return q},order(){return q},limit(){return q},single(){return Promise.resolve({data:projects.find(p=>p.id===id)})},then(resolve,reject){let data=table==='stores'?[{id:'store',name:'Austin 门店'}]:table==='renovation_projects'?projects:table==='renovation_audit'?[{action:'confirm',created_at:'2026-10-24T10:00:00Z'}]:[{id:'work',group_name:'橱柜安装',line_ids:['01'],status:'draft',assignee:''}];return Promise.resolve({data}).then(resolve,reject)}};return q}})};
};
// 合同确认后的「清单合计 / 合同总价」只算客户已签的增减项：原清单 ＋ 已签增项 5,000 － 已签减项 1,000；草稿照旧。
(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true});
 try{
 const page=await (await browser.newContext({viewport:{width:1300,height:1000}})).newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/*',route=>{const u=new URL(route.request().url());if(u.hostname==='127.0.0.1')return route.continue();if(u.pathname.endsWith('supabase.min.js'))return route.fulfill({contentType:'application/javascript',body:`(${fixture.toString()})()`});return route.abort();});
 await page.goto((process.env.RENO_BASE_URL||'http://127.0.0.1:8140')+'/portal/renovation.html');await page.waitForFunction(()=>document.querySelector('#count-all')?.textContent==='4');
 const open=async name=>{await page.locator('#back-list').isVisible()&&await page.locator('#back-list').click();await page.locator('#project-search').fill(name);await page.locator('#list .project:visible [data-open]').first().click();await page.waitForFunction(()=>document.getElementById('gross').textContent!=='');await page.waitForTimeout(300);};
 const num=s=>Number(String(s).replace(/[^0-9.]/g,''));
 await open('林先生');
 const p=await page.evaluate(()=>({gross:document.getElementById('gross').textContent,net:document.getElementById('net').value,note:document.getElementById('gross-note')?.textContent||''}));
 assert(/已签增项 RM 5,000\.00/.test(p.note)&&/已签减项 RM 1,000\.00/.test(p.note),'explains signed additions and deductions: '+p.note);
 const m=p.note.match(/原合同清单 RM ([\d,.]+)（合同价 RM ([\d,.]+)）/);assert(m,'note shows original figures');
 assert.equal(num(p.gross),Math.round((num(m[1])+4000)*100)/100,'list total = original list + 5,000 − 1,000');
 assert.equal(Number(p.net),Math.round((num(m[2])+4000)*100)/100,'contract total = original contract + 5,000 − 1,000');
 await open('陈女士');
 assert(!(await page.locator('#gross-note').isVisible().catch(()=>false)),'draft project: no signed-change note, original figures');
 assert(!errors.length,'no page errors: '+errors.join(' | '));
 console.log('renovation effective totals: 5 checks passed');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});

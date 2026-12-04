// 工作日历：自己的事项能拖去别的日子改期（提醒跟着走由数据库算）；监理巡场能拖，但已经过去的巡场不能拖（过去的留作记录）；
// 交房日、问题期限只读、不能拖；新建事项发给数据库的内容要对（日期、时间、工地、提醒提前分钟数）。
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const T=new Date().toLocaleDateString('en-CA',{timeZone:'Asia/Kuala_Lumpur'}),add=(d,n)=>{const x=new Date(d+'T00:00:00Z');x.setUTCDate(x.getUTCDate()+n);return x.toISOString().slice(0,10)};
const D={T,T1:add(T,1),T2:add(T,2),Y:add(T,-1)};
const stub=role=>`(()=>{const calls=window.__calls=[];const D=${JSON.stringify(D)};
const profile={id:'u1',name:'Kah Loon',role:'${role}',store_id:'s1',active:true};
const rows={work_items:[{id:'w1',owner_id:'u1',created_by:'u1',title:'看水电验收',on_date:D.T,start_time:'10:00:00',end_time:null,project_id:'p1',note:'',remind_at:null,done_at:null}],
 renovation_projects:[{id:'p1',contract_no:'35AM',address:'35 Jalan AM',handover_on:D.T2}],
 renovation_site_entries:[{id:'e1',project_id:'p1',note:'墙面裂缝',data:{due_on:D.T1},status:'open'}]};
function q(t){const f={select(){return f},eq(){return f},in(){return f},gte(){return f},lte(){return f},order(){return f},then(ok,no){return Promise.resolve({data:rows[t]||[],error:null}).then(ok,no)}};return f;}
window.supabase={createClient:()=>({auth:{getSession:async()=>({data:{session:{user:{id:'u1'}}}})},from:q,
 rpc:async(name,args)=>{calls.push({rpc:name,args});
  if(name==='get_my_profile')return {data:profile,error:null};
  if(name==='renovation_site_my')return {data:[{project_id:'p1',contract_no:'35AM',address:'35 Jalan AM',handover_on:D.T2}],error:null};
  if(name==='renovation_site_my_plan')return {data:{visits:[{id:'v1',project_id:'p1',on_date:D.T1,slot:'am',note:''},{id:'v0',project_id:'p1',on_date:D.Y,slot:'pm',note:''}],logs:[]},error:null};
  if(name==='work_assignees')return {data:[{id:'u1',name:'Kah Loon'}],error:null};
  return {data:null,error:null};}})};})();`;
const server=http.createServer((q,s)=>{const p=path.join(process.cwd(),decodeURIComponent(new URL(q.url,'http://x').pathname));fs.readFile(p,(e,b)=>{if(e){s.writeHead(404);s.end();return;}s.writeHead(200,{'content-type':p.endsWith('.html')?'text/html; charset=utf-8':'application/javascript'});s.end(b);});});
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));const base=`http://127.0.0.1:${server.address().port}`;
const browser=await chromium.launch({channel:'chrome',headless:true});const errors=[];let checks=0;const ok=(v,m)=>{assert(v,m);checks++;};
try{
 const open=async(role,vp)=>{const page=await browser.newPage({viewport:vp||{width:1280,height:1000}});page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
  await page.route('**/*',r=>{const u=new URL(r.request().url());if(u.hostname==='127.0.0.1')return r.continue();if(u.pathname.includes('supabase'))return r.fulfill({contentType:'application/javascript',body:stub(role)});return r.abort();});
  await page.goto(base+'/portal/work-calendar.html');await page.waitForSelector('[data-drag]');return page;};
 const calls=(page,n)=>page.evaluate(n=>window.__calls.filter(c=>c.rpc===n),n);
 const dragTo=async(page,sel,day)=>{const a=await page.locator('.cgrid '+sel).first().boundingBox(),b=await page.locator(`.cd[data-day="${day}"]`).boundingBox();
  await page.mouse.move(a.x+5,a.y+5);await page.mouse.down();await page.mouse.move(a.x+30,a.y+30,{steps:3});await page.mouse.move(b.x+b.width/2,b.y+b.height-8,{steps:5});await page.mouse.up();await page.waitForTimeout(150);};

 const p=await open('supervisor');
 ok(await page_has(p,'.chip.ro','交房'),'handover date shows as a read-only chip');
 ok(await page_has(p,'.chip.due','问题期限'),'issue deadline shows as a read-only chip');
 ok(await p.locator('.cgrid .chip.ro[data-drag], .cgrid .chip.due[data-drag]').count()===0,'read-only key dates cannot be dragged');
 ok(await p.locator(`.cd[data-day="${D.Y}"] .chip.v[data-drag]`).count()===0,'a past site visit cannot be dragged (kept as record)');
 if(D.T.slice(0,7)===D.T2.slice(0,7)){
  await dragTo(p,'[data-drag="item:w1"]',D.T2);
  const mv=await calls(p,'work_item_move');ok(mv.length===1&&mv[0].args.p_id==='w1'&&mv[0].args.p_on===D.T2,'dragging my item to another day reschedules it: '+JSON.stringify(mv));
  await dragTo(p,'[data-drag="visit:v1"]',D.T2);
  const vm=await calls(p,'renovation_site_visit_move');ok(vm.length===1&&vm[0].args.p_id==='v1'&&vm[0].args.p_on===D.T2,'dragging a future site visit reschedules the visit (not a work item): '+JSON.stringify(vm));
 } else console.log('skip drag checks: month boundary');
 // 新建
 await p.click(`[data-new]`);await p.fill('[data-k=title]','给业主送样板');await p.fill('[data-k=start_time]','14:30');
 await p.selectOption('[data-k=remind_min]','30');await p.selectOption('[data-k=project_id]','p1');await p.click('[data-save]');await p.waitForTimeout(150);
 const sv=(await calls(p,'work_item_save'))[0]?.args?.p;
 ok(sv&&sv.title==='给业主送样板'&&sv.start_time==='14:30'&&sv.remind_min==='30'&&sv.project_id==='p1'&&sv.owner_id==='u1','new item sends title/time/site/remind minutes to the database: '+JSON.stringify(sv));
 ok(await p.locator('#sheet').isHidden(),'form closes after save');
 // 改：已有事项带出原值
 await p.click(`.cd[data-day="${D.T}"] .n`);await p.click('.row [data-item="w1"].btn');ok(await p.inputValue('[data-k=start_time]')==='10:00','editing an item shows its saved time');
 await p.click('[data-close]');
 // 员工的返回链接、监理的返回链接
 ok(await p.getAttribute('#back','href')==='renovation-site.html','supervisor goes back to my sites page');
 const s=await open('store_manager');ok(await s.getAttribute('#back','href')==='staff.html','staff go back to staff portal');
 const m=await open('supervisor',{width:390,height:900});ok(await m.locator('.seg [data-mode=list].on').count()===1,'phone opens in the 31-day list view');
 ok(!errors.length,'no page errors: '+errors.join(' | '));
 console.log(`work-calendar: ${checks} checks passed`);
}catch(e){console.error(e.message);process.exitCode=1}finally{await browser.close();server.close();}
async function page_has(pg,sel,txt){return (await pg.locator('.cgrid '+sel).allTextContents()).some(t=>t.includes(txt));}
})();

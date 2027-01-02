// 工资条整条走一遍（页面 + 真的数据库脚本，假资料）：财务做表提交 → 店长批 → 员工手机上签 / 退回 → 财务付款。
// SHOT_DIR=目录 会存截图。
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const stub=`(()=>{const uid=new URLSearchParams(location.search).get('as')||sessionStorage.as;sessionStorage.as=uid;const go=b=>fetch('/__db',{method:'POST',body:JSON.stringify({uid,...b})}).then(r=>r.json());
const from=t=>{const b={t,op:'select',eq:{}},q={select(){return q},eq(k,v){b.eq[k]=v;return q},order(k){b.order=k;return q},limit(){return q},in(){return q},maybeSingle(){b.one=1;return q},single(){b.one=1;return q},insert(r){b.op='insert';b.rows=[].concat(r);return q},upsert(r,o){b.op='upsert';b.rows=[].concat(r);b.key=o.onConflict;return q},delete(){b.op='delete';return q},then(a,c){return go(b).then(a,c)}};return q};
window.supabase={createClient:()=>({auth:{getSession:async()=>({data:{session:{user:{id:uid,email:'demo@example.com'}}}}),onAuthStateChange(){return {data:{subscription:{unsubscribe(){}}}}}},from,rpc:(f,args)=>go({f,args:args||{}}),channel(){const c={on(){return c},subscribe(){return c}};return c},removeChannel(){},functions:{invoke:async()=>({data:null,error:null})},storage:{from:()=>({createSignedUrl:async()=>({data:null})})}})};})();`;
(async()=>{
const {makeDb,read,U,A,B}=await import('./fixtures/payslip-db.mjs');const db=await makeDb();await db.exec(read('payslip_sign_migration.sql'));
await db.exec(`GRANT EXECUTE ON FUNCTION _is_finance() TO authenticated;UPDATE profiles SET name='林店长（示例）' WHERE id='${U.mgrA}';UPDATE profiles SET name='陈店长（示例）' WHERE id='${U.mgrB}';UPDATE profiles SET name='小财（示例）' WHERE id='${U.fin}';UPDATE profiles SET name='阿明（示例）' WHERE id='${U.ming}';UPDATE profiles SET name='Rina（示例）' WHERE id='${U.rina}';UPDATE profiles SET name='阿波（示例）' WHERE id='${U.bo}';UPDATE stores SET name='示例甲店' WHERE id='${A}';UPDATE stores SET name='示例乙店' WHERE id='${B}';
INSERT INTO payroll_staff(profile_id,base_salary,allowance,bank_name,bank_account) VALUES('${U.ming}',3200,200,'示例银行','0000001111'),('${U.rina}',2600,0,'示例银行','0000002222'),('${U.bo}',2800,100,'示例银行','0000003333');`);
const types=new Map();let chain=Promise.resolve();
const data={finance_boot:u=>({targets:{role:u===U.mgrA?'store_manager':'finance',finance:u===U.fin,all_stores:[],stores:[],projects:[]},counts:{approve:1}}),finance_counts:()=>({approve:1}),renovation_expense_list:()=>[],renovation_finance_overview:()=>({projects:[],orders:[],months:[]}),
 staff_card_directory:async u=>(await db.query(`SELECT p.id profile_id,p.name,p.role,s.name store_name,p.id=$1 me FROM profiles p LEFT JOIN stores s ON s.id=p.store_id WHERE p.id=$1`,[u])).rows};
async function serve(b){
 if(b.f&&data[b.f])return {data:await data[b.f](b.uid),error:null};
 if(b.f&&!types.has(b.f)){const r=(await db.query(`SELECT proargnames n,ARRAY(SELECT format_type(t,NULL) FROM unnest(proargtypes) t) t,prorettype::regtype::text r FROM pg_proc WHERE proname=$1`,[b.f])).rows[0];types.set(b.f,r||null);}
 if(b.f&&!types.get(b.f))return {data:null,error:null};
 await db.exec(`SET t.uid='${b.uid}';SET ROLE authenticated`);
 try{let r;
  if(b.f){const ty=types.get(b.f),k=Object.keys(b.args),v=k.map(x=>{const a=b.args[x];return a===null?null:Array.isArray(a)&&ty.t[ty.n.indexOf(x)]==='uuid[]'?'{'+a.join(',')+'}':typeof a==='object'?JSON.stringify(a):String(a);});
   r=await db.query(`SELECT ${b.f}(${k.map((x,i)=>`${x}=>$${i+1}::text::${ty.t[ty.n.indexOf(x)]}`).join(',')}) v`,v);return {data:ty.r==='void'?null:r.rows[0].v,error:null};}
  const w=Object.keys(b.eq),wh=w.length?' WHERE '+w.map((k,i)=>`"${k}"=$${i+1}`).join(' AND '):'';
  if(b.op==='select'){r=await db.query(`SELECT to_jsonb(x) v FROM (SELECT * FROM ${b.t}${wh}${b.order?` ORDER BY "${b.order}"`:''}) x`,Object.values(b.eq));const L=r.rows.map(x=>x.v);return {data:b.one?L[0]??null:L,error:null};}
  if(b.op==='delete'){await db.query(`DELETE FROM ${b.t}${wh}`,Object.values(b.eq));return {data:null,error:null};}
  const c=Object.keys(b.rows[0]),cs=c.map(x=>`"${x}"`).join(','),up=b.op==='upsert'?` ON CONFLICT (${b.key}) DO UPDATE SET ${c.map(x=>`"${x}"=EXCLUDED."${x}"`).join(',')}`:'';
  await db.query(`INSERT INTO ${b.t}(${cs}) SELECT ${cs} FROM jsonb_populate_recordset(NULL::${b.t},$1::text::jsonb)${up}`,[JSON.stringify(b.rows)]);
  return {data:b.one?(await db.query(`SELECT to_jsonb(x) v FROM ${b.t} x WHERE month=$1`,[b.rows[0].month])).rows[0].v:null,error:null};
 }catch(e){return {data:null,error:{message:e.message,code:e.code}};}finally{await db.exec('RESET ROLE');}}
const server=http.createServer((q,s)=>{const u=new URL(q.url,'http://x');if(u.pathname==='/__db'){let t='';q.on('data',d=>t+=d).on('end',()=>{chain=chain.then(()=>serve(JSON.parse(t))).then(r=>{s.writeHead(200,{'content-type':'application/json'});s.end(JSON.stringify(r));});});return;}
 fs.readFile(path.join(process.cwd(),decodeURIComponent(u.pathname)),(e,b)=>{if(e){s.writeHead(404);s.end();return;}const p=u.pathname;s.writeHead(200,{'content-type':p.endsWith('.html')?'text/html; charset=utf-8':p.endsWith('.js')?'application/javascript':p.endsWith('.css')?'text/css':p.endsWith('.svg')?'image/svg+xml':'image/png'});s.end(b);});});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const base=`http://127.0.0.1:${server.address().port}/portal/`;
const browser=await chromium.launch({channel:'chrome',headless:true});let checks=0;const ok=(v,m)=>{assert(v,m);checks++;},errors=[],S=process.env.SHOT_DIR;let answer='';
const open=async(url,who,w=1280,h=800)=>{const c=await browser.newContext({viewport:{width:w,height:h},serviceWorkers:'block',deviceScaleFactor:w<500?2:1});const p=await c.newPage();p.on('pageerror',e=>errors.push(e.message));c.on('page',x=>x.on('pageerror',e=>errors.push(e.message)));p.on('dialog',d=>{p.lastDialog=d.message();d.accept(answer);});
 await c.route('**/*',r=>{const u=new URL(r.request().url());if(u.hostname==='127.0.0.1')return r.continue();if(u.pathname.includes('supabase'))return r.fulfill({contentType:'application/javascript',body:stub});return r.fulfill({contentType:'application/javascript',body:''});});
 const [u,hash]=url.split('#');await p.goto(base+u+(u.includes('?')?'&':'?')+'as='+who+(hash?'#'+hash:''));return p;};
const shot=async(p,n,o={})=>{if(S)await p.screenshot({path:path.join(S,n+'.png'),...o});},txt=(p,s)=>p.locator(s).innerText(),has=(p,s,re)=>p.waitForFunction(([s,r])=>new RegExp(r).test(document.querySelector(s)?.innerText||''),[s,re.source]);
const draw=async p=>{const b=await p.locator('#sign-pad').boundingBox();await p.mouse.move(b.x+40,b.y+110);await p.mouse.down();for(const [x,y] of [[60,50],[75,120],[95,60],[115,118],[140,70],[160,112],[185,66],[215,105],[250,80]])await p.mouse.move(b.x+x,b.y+y,{steps:4});await p.mouse.up();};
try{
 // 1 财务做表、提交
 const fin=await open('payroll.html?month=2026-12',U.fin,1440,760);await fin.waitForFunction(()=>document.querySelectorAll('#staff-table tbody tr').length>2);await fin.click('#gen');await has(fin,'#msg',/已加入 3 人/);
 const row=n=>fin.locator('#run-table tbody tr',{hasText:n});await row('阿明').locator('[data-l="commission"]').fill('850');await row('Rina').locator('[data-l="ot"]').fill('120');await fin.click('#save');await has(fin,'#msg',/已保存/);
 ok(/草稿/.test(await txt(fin,'#flow'))&&await fin.locator('#pay').count()===0,'没批没签，没有付款按钮');await shot(fin,'1-财务做工资条');
 await fin.click('#submit-run');await has(fin,'#msg',/已提交/);ok(/林店长/.test(await row('阿明').innerText())&&/陈店长/.test(await row('阿波').innerText()),'看得到在等谁批');
 // 2 店长批
 const mgr=await open('finance.html?tab=approve',U.mgrA,1100,820);await mgr.waitForSelector('[data-ps-ok]');const v=await txt(mgr,'#view');ok(/阿明/.test(v)&&/Rina/.test(v)&&!/阿波/.test(v),'店长只看到本店');
 ok(!/0000001111|1111/.test(await mgr.content()),'店长页面上没有银行户口');for(const s of await mgr.locator('[data-ps-group] summary').all())await s.click();ok(/提成/.test(await txt(mgr,'#view')),'点开看明细');await shot(mgr,'2-店长批准',{fullPage:false});
 await mgr.setViewportSize({width:390,height:844});ok(await mgr.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'手机放得下');await shot(mgr,'2-店长批准-手机');await mgr.click('[data-ps-all]');await has(mgr,'#msg',/已批准/);await mgr.waitForFunction(()=>!document.querySelector('[data-ps-ok]'));ok(/RM/.test(mgr.lastDialog),'批之前先问，写明合计');
 // 3 员工：阿明签，Rina 说不对
 const ming=await open('me.html#payslips',U.ming,390,844);await ming.waitForSelector('#todo-sign [data-sign]');await shot(ming,'3-员工收到');await ming.click('#todo-sign [data-sign]');await ming.click('#do-sign');ok(/先在框里手写签名/.test(await txt(ming,'#sign-msg')),'不签名不能签收');
 await ming.locator('#sign-pad').scrollIntoViewIfNeeded();await draw(ming);ok(await ming.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'手机放得下');await shot(ming,'3-员工手写签收');await ming.click('#do-sign');await has(ming,'#payslips',/已签，等财务付款/);ok(await ming.locator('#todo-sign').isHidden(),'签完就没有待办');
 const rina=await open('me.html#payslips',U.rina,390,844);await rina.click('#todo-sign [data-sign]');await rina.click('#not-ok');await rina.click('#do-bad');ok(/请写哪里不对/.test(await txt(rina,'#sign-msg')),'退回要写原因');await rina.fill('#bad-note','加班应该是 150');await shot(rina,'3-员工说金额不对');await rina.click('#do-bad');await has(rina,'#payslips',/已退回/);
 // 4 财务：签了的先付，没签的看得到是谁；改了数字重新走
 await fin.reload();await fin.waitForSelector('#pay');const f=await txt(fin,'#flow');ok(/已签的 1 人/.test(f)&&/Rina/.test(f),'一个人没签不卡住别人');ok(/加班应该是 150/.test(await row('Rina').innerText()),'看得到员工写的原因');await shot(fin,'4-财务付款');
 await fin.click('#pay');await has(fin,'#msg',/已标记 1 人已付/);ok(/不会转钱/.test(fin.lastDialog)&&await row('阿明').locator('[data-l="base"]').isDisabled()&&!(await row('Rina').locator('[data-l="base"]').isDisabled()),'已付的锁住，没付的还能改');
 await row('Rina').locator('[data-l="ot"]').fill('150');await fin.click('#save');await has(fin,'#flow',/^1\s*草稿/);ok(/重新批、重新签/.test(fin.lastDialog)&&/草稿/.test(await row('Rina').innerText()),'改了批过的数字会先问，再回到草稿');
 await fin.click('#submit-run');await has(fin,'#msg',/已提交/);answer='加班单没附上';await mgr.reload();await mgr.click('[data-ps-no]');await has(mgr,'#msg',/已退回/);await fin.reload();await has(fin,'#run-table',/被退回：加班单没附上/);ok(true,'退回原因财务看得到');
 answer='';await fin.click('#submit-run');await has(fin,'#msg',/已提交/);await mgr.reload();await mgr.click('[data-ps-ok]');await has(mgr,'#msg',/已批准/);await rina.reload();await rina.click('#todo-sign [data-sign]');await rina.locator('#sign-pad').scrollIntoViewIfNeeded();await draw(rina);await rina.click('#do-sign');await has(rina,'#payslips',/已签/);
 await fin.reload();await fin.waitForSelector('#pay');await row('Rina').locator('[data-pay1]').click();await has(fin,'#msg',/已标记 1 人已付/);await row('Rina').locator('[data-log]').click();await fin.waitForSelector('#log[open]');const lg=await txt(fin,'#log-body');ok(['提交批准','批准','员工说不对','改了数字','退回','员工签收','标记已付'].every(x=>lg.includes(x)),'每一步都有记录：'+lg);await shot(fin,'4-每一步的记录');await fin.click('#log-close');
 // 员工存底的工资单：有批准人、签名、付款日
 await ming.reload();await has(ming,'#payslips',/已付/);await ming.click('#slips [data-slip]');const pop=ming;await pop.waitForSelector('#slip-view');const sl=await pop.locator('#slip-view .pg').innerText();ok(await pop.locator('#slip-view').evaluate(e=>e.scrollWidth<=innerWidth),'手机放得下工资单');if(process.env.SHOT)await pop.screenshot({path:process.env.SHOT+'/slip-phone.png'});ok(/林店长/.test(sl)&&await pop.locator('#slip-view .sg img').evaluate(i=>i.naturalWidth>50)&&/•••• 1111/.test(sl)&&!/无需签名/.test(sl),'工资单有批准人和签名');await shot(pop,'5-签好的工资单');await pop.locator('#slip-view [data-back]').click();await pop.waitForSelector('#slip-view',{state:'detached'});ok(await pop.locator('#payslips').isVisible(),'返回到我的资料');
 ok(!errors.length,'no page errors: '+errors.join(' | '));console.log('payslip sign pages: '+checks+' checks passed');
}finally{await browser.close();server.close();}})().catch(e=>{console.error(e);process.exit(1);});

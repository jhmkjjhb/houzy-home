// 工资页：生成工资表时底薪津贴自动带出、EPF/SOCSO/EIS 自动算；改提成会重算法定扣款和实发；
// 保存只发可改的字段（不发数据库算的应发/实发）；标记已发后锁住；工资单显示实发；员工在「我的资料」看到自己的工资单。
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const stub=`(()=>{const calls=window.__calls=[];let run=null,lines=[];
const staff=[{profile_id:'u1',name:'阿明',role:'staff',store_id:'s1',store_name:'Austin',pay:{base_salary:3000,allowance:0,category:'local',on_payroll:true,bank_name:'Maybank',bank_account:'1234567890'}},
 {profile_id:'u2',name:'Rina',role:'staff',store_id:'s1',store_name:'Austin',pay:{base_salary:2500,allowance:0,category:'foreign',on_payroll:true}},
 {profile_id:'u3',name:'没填的',role:'staff',store_id:'s1',store_name:'Austin',pay:null}];
const q=t=>{const b={_t:t,_f:{},select(){return b},eq(k,v){b._f[k]=v;return b},order(){return b},
 maybeSingle:async()=>({data:t==='payroll_runs'&&run&&run.month===b._f.month?run:null,error:null}),
 single:async()=>({data:b._ins,error:null}),
 insert(r){calls.push({insert:t,rows:r});if(t==='payroll_runs'){run={id:'r1',status:'draft',...r};b._ins=run;}else{lines.push(...[].concat(r).map((x,i)=>({id:'l'+(lines.length+i+1),...x})));}return b},
 upsert:async(r,o)=>{calls.push({upsert:t,rows:r,opt:o});if(t==='payroll_lines')r.forEach(x=>Object.assign(lines.find(l=>l.id===x.id),x));return {error:null}},
 delete(){return b},then(res){res({data:t==='payroll_lines'?lines:[],error:null})}};return b;};
window.supabase={createClient:()=>({auth:{getSession:async()=>({data:{session:{user:{id:'f'}}}})},from:q,
 rpc:async(n,a)=>{calls.push({rpc:n,args:a});if(n==='payroll_staff_list')return {data:staff,error:null};if(n==='payroll_sales_reference')return {data:[{profile_id:'u1',currency:'MYR',orders:2,amount:18000}],error:null};
  if(n==='payroll_submit'){run.submitted_at='x';return {error:null}}if(n==='payroll_set_paid'){run.status=a.p_paid?'paid':'draft';run.paid_on=a.p_paid?'2026-12-05':null;return {error:null}}return {data:null,error:null}}})};})();`;
const server=http.createServer((q,s)=>{const p=path.join(process.cwd(),decodeURIComponent(new URL(q.url,'http://x').pathname));fs.readFile(p,(e,b)=>{if(e){s.writeHead(404);s.end();return;}s.writeHead(200,{'content-type':p.endsWith('.html')?'text/html; charset=utf-8':'application/javascript'});s.end(b);});});
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));const base=`http://127.0.0.1:${server.address().port}`;
const browser=await chromium.launch({channel:'chrome',headless:true});let checks=0;const ok=(v,m)=>{assert(v,m);checks++;};
try{
 const ctx=await browser.newContext({viewport:{width:1300,height:900}});const page=await ctx.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
 await ctx.route('**/*',r=>{const u=new URL(r.request().url());if(u.hostname==='127.0.0.1')return r.continue();if(u.pathname.includes('supabase'))return r.fulfill({contentType:'application/javascript',body:stub});return r.fulfill({contentType:'application/javascript',body:''});});
 await page.goto(base+'/portal/payroll.html');await page.waitForFunction(()=>document.querySelector('#staff-table tbody tr'));
 ok(/生成 \d{4}-\d{2} 工资表/.test(await page.textContent('#gen')),'no payroll yet → generate button');
 await page.click('#gen');await page.waitForFunction(()=>document.querySelectorAll('#run-table tbody tr').length===2);
 const ins=await page.evaluate(()=>__calls.find(c=>c.insert==='payroll_lines').rows);
 const a=ins.find(r=>r.profile_id==='u1'),b=ins.find(r=>r.profile_id==='u2');
 ok(ins.length===2&&!ins.some(r=>r.profile_id==='u3'),'only staff with pay data are added');
 ok(a.base===3000&&a.epf_ee===330&&a.epf_er===390&&a.eis_ee===5.9,'local RM3,000: EPF 330 / 390, EIS 5.90');
 ok(b.epf_ee===50&&b.epf_er===50&&b.eis_ee===0&&b.socso_ee===0,'foreign RM2,500: EPF 2% each, no EIS, no employee SOCSO');
 ok(/本月签单 2 单 MYR 18,000\.00/.test(await page.textContent('#run-table')),'shows this month\'s orders as commission reference');
 const row=page.locator('#run-table tbody tr').first();
 await row.locator('[data-l="commission"]').fill('3000');
 ok(await row.locator('[data-l="epf_ee"]').inputValue()==='660'&&await row.locator('[data-l="epf_er"]').inputValue()==='720','commission 3000 → wage 6000: EPF recalculated 660 / 720 (employer 12% above 5k)');
 await row.locator('[data-l="pcb"]').fill('120');
 const tf0=await page.textContent('#run-table tfoot');const net=await row.locator('[data-out="net"]').textContent();ok(net==='5,178.35','net = 6000 − 660 − 29.75 − 11.90 − 120 = 5,178.35, got '+net);
 await row.locator('[data-l="ot"]').fill('200');ok(await row.locator('[data-l="epf_ee"]').inputValue()==='660','overtime does not count for EPF');ok(await page.textContent('#run-table tfoot')!==tf0&&(await row.locator('[data-l="pcb"]').inputValue())==='120','totals row updates while typing and typed values are kept');
 await page.click('#save');await page.waitForFunction(()=>/已保存/.test(document.getElementById('msg').textContent));
 const up=await page.evaluate(()=>__calls.find(c=>c.upsert==='payroll_lines'));
 ok(up.rows.length===2&&!('net' in up.rows[0])&&!('gross' in up.rows[0])&&Number(up.rows.find(r=>r.profile_id==='u1').commission)===3000,'save sends editable fields only (database works out gross/net)');
 const [pop]=await Promise.all([page.waitForEvent('popup'),row.locator('[data-slip]').click()]);await pop.waitForLoadState();
 const slipText=await pop.textContent('body');ok(/工资单 Payslip/.test(slipText)&&slipText.includes('5,378.35'),'payslip shows net pay incl. overtime 200 (5,178.35 + 200 = 5,378.35)');
 ok(slipText.includes('•••• 7890')&&!slipText.includes('1234567890'),'payslip masks the bank account');await pop.close();
 await page.click('#pay');await page.waitForFunction(()=>/已标记发放/.test(document.getElementById('msg').textContent));
 ok(await page.locator('#run-table [data-l="commission"]').first().isDisabled()&&await page.locator('#reopen').isVisible()&&await page.locator('#pay').isHidden(),'paid payroll is locked; reopen offered');
 ok(!errors.length,'no page errors: '+errors.join(' | '));
 // 数据库开通审批后：没批准不能标记已发，只能提交
 const p2=await ctx.newPage();p2.on('dialog',d=>d.accept());await p2.goto(base+'/portal/payroll.html');await p2.waitForFunction(()=>document.querySelector('#staff-table tbody tr'));
 await p2.evaluate(()=>{const c=window.supabase.createClient().from('payroll_runs');c.insert({month:document.getElementById('month').value,approved_at:null,submitted_at:null});document.getElementById('month').onchange();});await p2.click('#gen');await p2.waitForSelector('#submit-run:not([hidden])');
 ok(await p2.locator('#pay').isHidden(),'cannot mark paid before approval');await p2.click('#submit-run');await p2.waitForFunction(()=>/等总经理/.test(document.getElementById('run-status').textContent));ok(await p2.locator('#pay').isHidden()&&await p2.locator('#submit-run').isHidden(),'waiting for approval');
 console.log('payroll browser: '+checks+' checks passed');
}finally{await browser.close();server.close();}})().catch(e=>{console.error(e);process.exit(1);});

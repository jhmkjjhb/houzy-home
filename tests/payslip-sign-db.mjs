// 工资条流程（数据库）：财务提交 → 店长或以上批准 → 员工签收 → 财务付款。
// 店长只看得到本店、看不到上级；自己的要别人批；改了数字批准和签名都作废；没签的付不了；一个人没签不卡住别人；旧的已发月份不动。
import assert from 'node:assert/strict';import {makeDb,read,U,A,B} from './fixtures/payslip-db.mjs';
const db=await makeDb();let n=0;
const eq=(a,b,m)=>{assert.deepEqual(a,b,m);n++;},no=(p,re,m)=>assert.rejects(p,re,m).then(()=>{n++;});
const as=async(u,q,p=[])=>{await db.exec(`SET t.uid='${u}';SET ROLE authenticated`);try{return (await db.query(q,p)).rows;}finally{await db.exec('RESET ROLE');}};
const one=async(u,q,p)=>(await as(u,q,p))[0]?.v,raw=async q=>(await db.query(q)).rows,push=async()=>{const r=await raw('SELECT * FROM pushes');await db.exec('DELETE FROM pushes');return r;};
const addLine=(run,p,name,store,base,x='')=>as(U.fin,`INSERT INTO payroll_lines(run_id,profile_id,staff_name,store_id,base,epf_ee) VALUES($1,$2,$3,$4,$5,100) RETURNING id v`,[run,p,name,store,base]).then(r=>r[0].v);

// ---- 升级前：一个已发旧月份、一个老板批过还没发的月份 ----
const r11=await one(U.fin,`INSERT INTO payroll_runs(month) VALUES('2026-11') RETURNING id v`);await addLine(r11,U.ming,'阿明',A,3000);await addLine(r11,U.old,'旧同事',A,2000);
await as(U.boss,`SELECT payroll_set_paid($1,true,'2026-11-30')`,[r11]);
const r12=await one(U.fin,`INSERT INTO payroll_runs(month) VALUES('2026-12') RETURNING id v`);const L={ming:await addLine(r12,U.ming,'阿明',A,3100)};L.boss=await addLine(r12,U.boss,'老板',null,9000);
await as(U.fin,'SELECT payroll_submit($1)',[r12]);await as(U.boss,`SELECT payroll_approve($1,(SELECT sum(net) FROM payroll_lines WHERE run_id=$1),true)`,[r12]);
await db.exec(`INSERT INTO company_ledger_entries(entry_date,direction,amount) VALUES('2026-12-31','in',100000)`);
const cash=()=>one(U.boss,'SELECT finance_usable_cash() v'),before=await cash(),old11=JSON.stringify(await raw(`SELECT * FROM payroll_lines WHERE run_id='${r11}' ORDER BY id`)),oldRun=JSON.stringify(await raw(`SELECT * FROM payroll_runs WHERE id='${r11}'`));
const sql=read('payslip_sign_migration.sql');await db.exec(sql);await db.exec(sql);await push();

// ---- 升级后 ----
const strip=s=>JSON.parse(s),now11=await raw(`SELECT * FROM payroll_lines WHERE run_id='${r11}' ORDER BY id`);
eq(now11.every((l,i)=>Object.entries(strip(old11)[i]).every(([k,v])=>JSON.stringify(l[k])===JSON.stringify(v))&&l.paid_on===null&&l.signed_at===null),true,'旧的已发月份一行都没动');eq(JSON.stringify(await raw(`SELECT * FROM payroll_runs WHERE id='${r11}'`)),oldRun);
let mine=await one(U.ming,'SELECT my_payslips() v');eq(mine.map(x=>[x.month,x.state]),[['2026-12','sign'],['2026-11','paid']],'旧月份照样看得到；老板批过的变成等签收');
eq((await raw(`SELECT approved_at IS NULL a,submitted_at IS NOT NULL s FROM payroll_lines WHERE id='${L.boss}'`))[0],{a:true,s:true},'老板自己那张不能算自己批的');
const c0=await cash();eq(Number(before.payroll)-Number(c0.payroll),9000,'能动用的钱：没批的老板那张先不扣，其余一样');

// 财务塞不进批准 / 签名 / 付款
for(const c of ['approved_at=now()','signed_at=now()','paid_on=current_date',"signature_id=gen_random_uuid()"])await no(as(U.fin,`UPDATE payroll_lines SET ${c} WHERE id=$1`,[L.ming]),/permission denied/);
await no(as(U.fin,`INSERT INTO payroll_lines(run_id,profile_id,approved_at) VALUES($1,$2,now())`,[r12,U.rina]),/permission denied/);await no(as(U.fin,`INSERT INTO payroll_runs(month,status) VALUES('2027-01','paid')`),/permission denied/);
await no(as(U.fin,`INSERT INTO payroll_signatures(profile_id,month,fp,snapshot,signature) VALUES($1,'2026-12','x','{}','y')`,[U.ming]),/permission denied/);

// 1) 财务提交
L.rina=await addLine(r12,U.rina,'Rina',A,2500);L.bo=await addLine(r12,U.bo,'阿波',B,2600);L.mgrA=await addLine(r12,U.mgrA,'甲店长',A,5000);L.fin=await addLine(r12,U.fin,'小财',A,4000);
await no(as(U.mgrA,'SELECT payroll_submit($1)',[r12]),/只有财务/);await as(U.fin,'SELECT payroll_submit($1)',[r12]);await no(as(U.fin,'SELECT payroll_submit($1)',[r12]),/没有要提交/);
let ps=await push();const got=u=>ps.find(p=>p.users[0]===u)?.title||'';
eq([/1 人/.test(got(U.mgrA)),/1 人/.test(got(U.mgrB)),/2 人/.test(got(U.region)),/4 人/.test(got(U.boss)),/5 人/.test(got(U.gm)),ps.some(p=>/\d{3}/.test(p.title.replace('2026-12','')+p.body))],[true,true,true,true,true,false],'各自只通知能批的人数，通知里没有金额');

// 2) 谁看得到、谁能批
const wait=async u=>(await one(u,'SELECT approval_list() v')).payslips,nm=async u=>(await wait(u)).map(x=>x.staff_name).sort();
eq([await nm(U.mgrA),await nm(U.mgrB),await nm(U.ming),await nm(U.fin)],[['Rina'],['阿波'],[],[]],'店长只看到本店店员，看不到自己、财务和别店');
eq(await nm(U.region),['Rina','甲店长'],'区域经理看本区，含店长，不含财务');eq((await nm(U.boss)).includes('老板'),false,'老板看不到自己那张在待批里');eq((await nm(U.gm)).includes('老板'),true);
const it=(await wait(U.mgrA))[0];eq(['ic_no','bank_account','epf_no','profile_id'].some(k=>k in it),false,'批准的人看不到身份证和户口');
for(const t of ['payroll_lines','payroll_staff','payroll_runs','payroll_signatures','payroll_events'])eq((await as(U.mgrA,`SELECT count(*)::int v FROM ${t}`))[0].v,0,'店长直接读表读不到：'+t);
const items=async(u,...w)=>{const all=await raw(`SELECT id,_payroll_fp(l) fp FROM payroll_lines l`);return JSON.stringify(w.map(k=>({id:L[k],fp:all.find(x=>x.id===L[k]).fp})));},review=async(u,ok,why,...w)=>one(u,'SELECT payroll_review($1,$2,$3) v',[await items(u,...w),ok,why]);
await no(review(U.mgrA,true,'','bo'),/不能批/,'别店');await no(review(U.mgrA,true,'','mgrA'),/自己的/);await no(review(U.mgrA,true,'','fin'),/不能批/,'财务的要上级批');await no(review(U.boss,true,'','boss'),/自己的/);await no(review(U.ming,true,'','rina'),/不能批/);await no(review(U.fin,true,'','rina'),/不能批/,'财务不能批');
await no(review(U.mgrA,true,'','rina','bo'),/不能批/,'夹带别店的整批不算');eq((await nm(U.mgrA)).length,1);
await no(review(U.mgrA,false,' ','rina'),/退回原因/);await push();eq(await review(U.mgrA,false,'少算加班','rina'),1);ps=await push();eq([ps[0].users.includes(U.fin),/Rina/.test(ps[0].title)],[true,true]);eq((await raw(`SELECT return_note r FROM payroll_lines WHERE id='${L.rina}'`))[0].r,'少算加班');
const stale=await items(U.mgrA,'rina');await as(U.fin,'UPDATE payroll_lines SET ot=120 WHERE id=$1',[L.rina]);await as(U.fin,'SELECT payroll_submit($1)',[r12]);await no(one(U.mgrA,'SELECT payroll_review($1,true) v',[stale]),/刚刚改过/,'看到的是旧数字不给批');
await push();await review(U.mgrA,true,'','rina');ps=await push();eq([ps[0].users[0],ps[0].url],[U.rina,'/portal/me.html#payslips']);await no(review(U.mgrA,true,'','rina'),/处理过/);
// 兼财务的店长：自己提交的不能自己批
L.old=await as(U.finMgr,`INSERT INTO payroll_lines(run_id,profile_id,staff_name,store_id,base) VALUES($1,$2,'旧同事',$3,1000) RETURNING id v`,[r12,U.old,A]).then(r=>r[0].v);await as(U.finMgr,'SELECT payroll_submit($1)',[r12]);await no(review(U.finMgr,true,'','old'),/不能批/);eq((await nm(U.mgrA)),['旧同事'],'另一位店长可以批');

// 3) 员工签收
const sig='data:image/png;base64,'+'A'.repeat(400),fp=async k=>(await raw(`SELECT _payroll_fp(l) f FROM payroll_lines l WHERE id='${L[k]}'`))[0].f,sign=async(u,k,s=sig,f)=>as(u,'SELECT payroll_sign($1,$2,$3)',[L[k],f||await fp(k),s]);
eq((await one(U.bo,'SELECT my_payslips() v')).length,0,'没批准员工看不到');await no(sign(U.bo,'bo'),/刚刚改过/,'没批准不能签');await no(sign(U.ming,'rina'),/只能处理自己的/);await no(sign(U.fin,'rina'),/只能处理自己的/,'财务不能代签');
await no(sign(U.rina,'rina','x'),/签名没有收到/);await no(sign(U.rina,'rina',sig,'bad'),/刚刚改过/);eq((await one(U.rina,'SELECT staff_today() v')).payslip_sign,1,'首页提醒');
// 不同意 → 财务回复 → 再签
await no(as(U.rina,`SELECT payroll_dispute($1,$2,' ')`,[L.rina,await fp('rina')]),/哪里不对/);await as(U.rina,`SELECT payroll_dispute($1,$2,'加班是 130')`,[L.rina,await fp('rina')]);eq([(await one(U.rina,'SELECT my_payslips() v'))[0].state,(await one(U.rina,'SELECT staff_today() v')).payslip_sign],['disputed',0]);
await no(as(U.fin,'SELECT payroll_pay($1)',[[L.rina]]),/还没签收/);await no(as(U.mgrA,`SELECT payroll_dispute_reply($1,'x')`,[L.rina]),/只有财务/);await as(U.fin,`SELECT payroll_dispute_reply($1,'打卡是 120')`,[L.rina]);eq((await one(U.rina,'SELECT my_payslips() v'))[0].dispute_reply,'打卡是 120');
await sign(U.rina,'rina');await no(sign(U.rina,'rina'),/已经签过/);const g=(await raw(`SELECT * FROM payroll_signatures WHERE line_id='${L.rina}'`))[0];eq([Number(g.snapshot.net),g.snapshot.month,'bank_account' in g.snapshot],[2520,'2026-12',false],'留底是签的时候的数字');
eq((await one(U.rina,'SELECT my_payslips() v'))[0].signature,sig);
// 签了以后改数字：批准和签名都作废，旧签名留底
await as(U.fin,'UPDATE payroll_lines SET ot=120,note=$2 WHERE id=$1',[L.rina,'内部备注']);eq((await raw(`SELECT signed_at IS NOT NULL s FROM payroll_lines WHERE id='${L.rina}'`))[0].s,true,'没改数字不作废');
await as(U.fin,'UPDATE payroll_lines SET ot=130 WHERE id=$1',[L.rina]);eq((await raw(`SELECT submitted_at s,approved_at a,signed_at g,signature_id i FROM payroll_lines WHERE id='${L.rina}'`))[0],{s:null,a:null,g:null,i:null});eq((await raw(`SELECT void_reason v FROM payroll_signatures WHERE line_id='${L.rina}'`))[0].v,'数字改了');
await no(as(U.fin,'SELECT payroll_pay($1)',[[L.rina]]),/还没批准/);await as(U.fin,'SELECT payroll_submit($1)',[r12]);await review(U.mgrA,true,'','rina');await no(as(U.fin,'SELECT payroll_pay($1)',[[L.rina]]),/还没签收/);await sign(U.rina,'rina');

// 4) 付款：签了的先付，没签的不卡别人
await no(as(U.mgrA,'SELECT payroll_pay($1)',[[L.rina]]),/只有财务/);await no(as(U.fin,'SELECT payroll_pay($1)',[[L.rina,L.ming]]),/还没签收/,'夹一个没签的整批不算');eq((await raw(`SELECT paid_on p FROM payroll_lines WHERE id='${L.rina}'`))[0].p,null);
await no(as(U.fin,`SELECT payroll_pay($1,current_date+3)`,[[L.rina]]),/以后的日子/);await no(as(U.fin,'SELECT payroll_set_paid($1,true)',[r12]),/还没签收，不能整月/);await no(as(U.boss,'SELECT payroll_set_paid($1,true)',[r12]),/还没签收/,'老板也不能跳过');
const flow=await one(U.fin,'SELECT payroll_flow($1) v',[r12]);eq([flow[L.rina].approved_name,flow[L.boss].approvers,flow[L.bo].approvers[0]],['甲店长',['总经理'],'乙店长']);await no(as(U.mgrA,'SELECT payroll_flow($1)',[r12]),/只有财务/);
await push();eq(await one(U.fin,`SELECT payroll_pay($1,'2026-12-31') v`,[[L.rina]]),1);ps=await push();eq([ps[0].users[0],/2530/.test(ps[0].title+ps[0].body)],[U.rina,false]);eq((await one(U.rina,'SELECT my_payslips() v'))[0].state,'paid');
eq((await as(U.fin,'UPDATE payroll_lines SET ot=1 WHERE id=$1 RETURNING id',[L.rina])).length,0,'已付的锁住');eq((await as(U.fin,'DELETE FROM payroll_lines WHERE id=$1 RETURNING id',[L.rina])).length,0);await no(as(U.fin,'SELECT payroll_pay($1)',[[L.rina]]),/已经付过/);
eq(await one(U.fin,'SELECT payroll_remind($1) v',[r12]),1,'只提醒阿明');
// 其余走完，整月自动变已发
await review(U.mgrA,true,'','old');await review(U.boss,true,'','bo','mgrA','fin');await review(U.gm,true,'','boss');await push();for(const k of ['ming','old','bo','mgrA','fin'])await sign(U[k],k);eq((await push()).length,0,'还差一个，不吵财务');await sign(U.boss,'boss');ps=await push();eq(/都签好了/.test(ps[0].title),true);
const c1=await cash();await as(U.fin,`SELECT payroll_pay($1,'2026-12-31')`,[[L.ming,L.old,L.bo,L.mgrA,L.fin,L.boss]]);eq((await raw(`SELECT status s,to_char(paid_on,'YYYY-MM-DD') d FROM payroll_runs WHERE id='${r12}'`))[0],{s:'paid',d:'2026-12-31'});
eq(Number((await cash()).usable),Number(c1.usable),'付了以后能动用的钱不会变多');

// 付了才发现错：只开一个人，其他人照旧
await no(as(U.fin,`SELECT payroll_reopen_line($1,'')`,[L.bo]),/为什么/);await as(U.fin,`SELECT payroll_reopen_line($1,'少算奖金')`,[L.bo]);eq([(await one(U.bo,'SELECT my_payslips() v')).length,(await one(U.ming,'SELECT my_payslips() v'))[0].state],[0,'paid']);
await as(U.fin,'UPDATE payroll_lines SET bonus=50 WHERE id=$1',[L.bo]);await as(U.fin,'SELECT payroll_submit($1)',[r12]);await review(U.mgrB,true,'','bo');await sign(U.bo,'bo');await as(U.fin,'SELECT payroll_pay($1)',[[L.bo]]);eq((await raw(`SELECT status s FROM payroll_runs WHERE id='${r12}'`))[0].s,'paid');
// 旧月份重新打开补人：已付的还是已付；没改就锁回去
await as(U.fin,'SELECT payroll_set_paid($1,false)',[r11]);eq((await one(U.ming,'SELECT my_payslips() v')).find(x=>x.month==='2026-11').state,'paid');await as(U.fin,'SELECT payroll_set_paid($1,true)',[r11]);eq((await raw(`SELECT status s,to_char(paid_on,'YYYY-MM-DD') d FROM payroll_runs WHERE id='${r11}'`))[0],{s:'paid',d:'2026-11-30'});
// 记录齐
eq((await raw(`SELECT action FROM payroll_events WHERE line_id='${L.bo}' ORDER BY id`)).map(x=>x.action),['submitted','approved','signed','paid','reopened','submitted','approved','signed','paid']);
await no(as(U.boss,'SELECT payroll_approve($1,1,true)',[r12]),/刷新页面/);
await db.exec('SET ROLE anon');for(const f of ['my_payslips()',`payroll_pay('{}')`,`payroll_review('[]',true)`])await no(db.query('SELECT '+f),/permission denied/);await db.exec('RESET ROLE');
await no(as(U.ming,'SELECT _payslips_waiting()'),/permission denied/);
console.log('payslip sign db: '+n+' checks passed');

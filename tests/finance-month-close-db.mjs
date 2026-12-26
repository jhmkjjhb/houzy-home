// 关账后旧月份的钱谁都不能悄悄改；没核对完、余额没对，不能关；对不上要写明原因；只有老板能关和重开。
// 汇率只取真的换汇；个人垫的钱抵回后，公司户口不少钱，欠垫付人的数不变。
import fs from 'node:fs';import assert from 'node:assert/strict';
const {PGlite}=await import(process.env.RENO_PGLITE_MODULE||'@electric-sql/pglite');const db=new PGlite();let n=0;const ok=(v,m)=>{assert(v,m);n++;};
const id=i=>`00000000-0000-4000-8000-0000000000${String(i).padStart(2,'0')}`,F=id(1),B=id(2),S=id(3),ST=id(4),P=id(5),O=id(6);
await db.exec(`CREATE ROLE anon;CREATE ROLE authenticated;CREATE SCHEMA auth;GRANT USAGE ON SCHEMA auth TO authenticated;CREATE SCHEMA cron;CREATE TABLE cron.j(n text);
CREATE FUNCTION cron.schedule(a text,b text,c text) RETURNS bigint LANGUAGE sql AS $$INSERT INTO cron.j VALUES(a);SELECT 1::bigint$$;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$SELECT nullif(current_setting('t.uid',true),'')::uuid$$;
CREATE TABLE profiles(id uuid PRIMARY KEY,role text,name text,active bool DEFAULT true);INSERT INTO profiles VALUES('${F}','finance','Fin'),('${B}','superadmin','老板'),('${S}','store_manager','Amy');
CREATE FUNCTION _is_finance() RETURNS bool LANGUAGE sql SECURITY DEFINER AS $$SELECT EXISTS(SELECT 1 FROM profiles WHERE id=auth.uid() AND role IN('finance','superadmin'))$$;
CREATE FUNCTION _is_owner() RETURNS bool LANGUAGE sql SECURITY DEFINER AS $$SELECT EXISTS(SELECT 1 FROM profiles WHERE id=auth.uid() AND role='superadmin')$$;
CREATE FUNCTION _push_who(p uuid) RETURNS text LANGUAGE sql AS $$SELECT coalesce((SELECT name FROM profiles WHERE id=p),'')$$;
CREATE TABLE pushes(t text,b text);CREATE FUNCTION _push_send(p uuid[],t text,b text,u text,g text) RETURNS void LANGUAGE sql AS $$INSERT INTO pushes VALUES(t,b)$$;CREATE FUNCTION _push_finance() RETURNS uuid[] LANGUAGE sql AS $$SELECT ARRAY['${F}'::uuid]$$;
CREATE TABLE miss(m text);CREATE FUNCTION _statement_missing(p text) RETURNS text[] LANGUAGE sql AS $$SELECT coalesce(array_agg(m),'{}') FROM miss$$;
CREATE TABLE orders(id uuid PRIMARY KEY,order_no text);INSERT INTO orders VALUES('${O}','J1');
CREATE TABLE renovation_projects(id uuid PRIMARY KEY,contract_no text,customer_name text);INSERT INTO renovation_projects VALUES('${P}','HZ-1','魏');
CREATE TABLE renovation_payments(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),project_id uuid,kind text,amount numeric,paid_on date,voided_at timestamptz,reconcile_status text,note text);
CREATE TABLE order_payments(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),order_id uuid,amount numeric,paid_at timestamptz DEFAULT now(),reference text);
CREATE TABLE order_finance_items(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),order_id uuid,kind text,amount numeric,currency text,paid_on date,voided_at timestamptz,reconcile_status text);
CREATE TABLE finance_assets(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),store_id uuid,currency text,amount numeric,months int,start_month date,status text,note text);
CREATE TABLE renovation_expenses(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),store_id uuid,project_id uuid,order_id uuid,work_order_id uuid,category text,payee text,amount numeric,currency text DEFAULT 'MYR',orig_currency text,orig_amount numeric,spent_on date,paid_on date,paid_account text,advanced_by text,source text DEFAULT 'form',status text,bank_status text,note text);
CREATE TABLE company_ledger_entries(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),entry_date date,currency text,account_name text,direction text,entry_kind text,amount numeric,description text DEFAULT '',counterparty text DEFAULT '',pair_key text DEFAULT '',source_key text UNIQUE DEFAULT gen_random_uuid()::text,review_note text DEFAULT '',status text DEFAULT 'confirmed');`);
const sql=fs.readFileSync('supabase/finance_month_close_migration.sql','utf8');await db.exec(sql);await db.exec(sql);
const as=async(u,q,p=[])=>{await db.exec(`SET t.uid='${u}';SET ROLE authenticated`);try{return (await db.query(q,p)).rows[0];}finally{await db.exec('RESET ROLE');}};
const bad=async(f,re,m)=>{await assert.rejects(f,e=>re.test(e.message)||assert.fail(m+': '+e.message),m);n++;};
const today=new Date().toLocaleDateString('en-CA',{timeZone:'Asia/Kuala_Lumpur'}),ym=(k)=>{const d=new Date(today.slice(0,7)+'-01T00:00:00Z');d.setUTCMonth(d.getUTCMonth()+k);return d.toISOString().slice(0,7);};
const M=ym(-1),M0=ym(-2),D=M+'-10',D0=M0+'-10',NOW=ym(0)+'-01';
const st=async(u=F,m=null)=>(await as(u,'SELECT finance_close_status($1) r',[m])).r;
await bad(()=>st(S),/只有财务/,'manager cannot see');await db.exec('SET ROLE authenticated');await bad(()=>db.query('SELECT * FROM finance_closings'),/permission denied/,'table is closed to the browser');await db.exec('RESET ROLE');
const C='合屋整装 · 人民币',U='UOB',A='谢庭个人垫付';
const led=async(d,cur,acc,dir,kind,amt,x={})=>(await db.query('INSERT INTO company_ledger_entries(entry_date,currency,account_name,direction,entry_kind,amount,description,pair_key,status) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id',[d,cur,acc,dir,kind,amt,x.t||'',x.p||'',x.s||'confirmed'])).rows[0].id;
await led(D0,'MYR',U,'in','capital',10000);const cost=await led(D,'CNY',C,'out','operating_expense',15000,{t:'工人工资'}),adv=await led(M+'-12','CNY',A,'in','owner_advance',15000);await led(D,'CNY',C,'in','capital',20000);await led(NOW,'MYR',U,'out','operating_expense',1);
// —— 余额、垫付抵回
let s=await st();ok(s.month===M&&s.ended&&!s.closed&&!s.owner,'defaults to last month');const acc=(s,a)=>s.accounts.find(x=>x.account===a);
ok(acc(s,U).system===10000&&acc(s,C).system===5000&&acc(s,A).advance&&s.accounts.at(-1).account===A,'balance to month end only, advances last');
ok(s.advance_twice.length===1&&s.advance_twice[0].amount===15000,'spots money advanced by a person but also taken from the company account');
const net=async()=>(await as(F,'SELECT finance_advances() r')).r,owed=r=>r.items.reduce((t,x)=>t+(x.kind==='repay'?-1:1)*x.amount,0);const b0=await net();
await bad(()=>as(S,'SELECT finance_advance_link($1,$2)',[cost,adv]),/只有财务/,'finance only');await as(F,'SELECT finance_advance_link($1,$2)',[cost,adv]);await bad(()=>as(F,'SELECT finance_advance_link($1,$2)',[cost,adv]),/处理过/,'once only');
s=await st();const b1=await net();ok(acc(s,C).system===20000&&acc(s,A).system===15000&&!s.advance_twice.length&&owed(b0)===15000&&owed(b1)===15000&&b1.balances.find(x=>x.currency==='CNY').net===20000,'company account restored, still owed to the person');
// —— 填余额
const chk=(u,a,cur,parts,note='',m=M)=>as(u,'SELECT finance_balance_check($1,$2,$3,$4,$5) r',[m,a,cur,JSON.stringify(parts),note]);
await bad(()=>chk(S,U,'MYR',{a:'1'}),/只有财务/,'manager cannot');await bad(()=>chk(F,U,'MYR',{UOB:'9990'}),/差 -10\.00/,'difference needs a reason');await bad(()=>chk(F,U,'MYR',{UOB:'abc'}),/没填对/,'not a number');await bad(()=>chk(F,U,'MYR',{}),/请填/,'empty');await bad(()=>chk(F,'假的','MYR',{a:'1'}),/没有这个户口/,'unknown');await bad(()=>chk(F,U,'MYR',{a:'1'},'x',ym(0)),/没过完/,'month not over');
await chk(F,U,'MYR',{UOB:'10000'});const r=(await chk(F,C,'CNY',{国内银行:'12000.50',支付宝:'5000',微信:'2999.50'})).r;ok(r.diff===0&&r.actual===20000,'bank + Alipay + WeChat add up');await chk(F,A,'CNY',{欠:'14000'},'少一张单');
// —— 没核对完不能关
const close=(u,note='',m=M)=>as(u,'SELECT finance_month_close($1,$2)',[m,note]);
await bad(()=>close(F),/只有总经理/,'finance cannot close');await bad(()=>close(B,'',ym(0)),/没过完/,'current month');
const block=async(ins,fix,label)=>{const i=(await db.query(ins+' RETURNING id')).rows[0].id;await bad(()=>close(B,'x'),/没核对完/,label);await db.query(fix,[i]);};
await block(`INSERT INTO renovation_payments(project_id,kind,amount,paid_on) VALUES('${P}','receipt',100,'${D}')`,`UPDATE renovation_payments SET reconcile_status='ok' WHERE id=$1`,'receipt not seen in bank');
await block(`INSERT INTO order_finance_items(order_id,kind,amount,paid_on,reconcile_status) VALUES('${O}','receipt',100,'${D}','problem')`,`UPDATE order_finance_items SET reconcile_status='ok' WHERE id=$1`,'problem is not done');
await block(`INSERT INTO renovation_expenses(status,amount,spent_on,paid_on,category,project_id,orig_currency,paid_account) VALUES('paid',500,'${D}','${D}','material','${P}','CNY','支付宝')`,`UPDATE renovation_expenses SET bank_status='ok' WHERE id=$1`,'payment');
await block(`INSERT INTO renovation_expenses(status,amount,spent_on) VALUES('pending',9,'${D}')`,`UPDATE renovation_expenses SET status='rejected' WHERE id=$1`,'pending request');
await block(`INSERT INTO renovation_expenses(status,amount,spent_on,orig_currency) VALUES('approved',9,'${D}','CNY')`,`UPDATE renovation_expenses SET status='void' WHERE id=$1`,'rate not final');
await block(`INSERT INTO company_ledger_entries(entry_date,currency,account_name,direction,entry_kind,amount,status) VALUES(NULL,'CNY','${C}','out','unclassified',1,'review')`,`UPDATE company_ledger_entries SET status='void' WHERE id=$1`,'undated ledger line');
await db.exec(`INSERT INTO miss VALUES('${M}')`);await bad(()=>close(B,'x'),/没核对完/,'statement missing');await db.exec('DELETE FROM miss');
await db.exec(`INSERT INTO renovation_expenses(status,amount,spent_on) VALUES('approved',77,'${D}'),('pending',8,'${NOW}')`);
await bad(()=>close(B),/对不上（谢庭个人垫付/,'accepting a difference needs a reason');
const late=await led(D,'MYR',U,'in','income',5);await bad(()=>close(B,'x'),/UOB.*余额还没对/,'ledger moved after the check');ok(acc(await st(),U).stale,'shown as stale');await db.query(`UPDATE company_ledger_entries SET status='void' WHERE id=$1`,[late]);
s=await st(B);ok(s.landed.length===1&&s.landed[0].goods===500&&Object.values(s.todo).every(v=>v===0),'China goods without freight is only a hint');
const e0=(await db.query(`SELECT id FROM renovation_expenses WHERE amount=77`)).rows[0].id,p0=(await db.query('SELECT id FROM renovation_payments')).rows[0].id;
await db.exec(`INSERT INTO order_payments(order_id,amount,paid_at) VALUES('${O}',300,'${D} 10:00+08')`);const paidEx=(await db.query(`SELECT id FROM renovation_expenses WHERE status='paid'`)).rows[0].id;
await close(B,'少的 1,000 下月补单');s=await st();ok(s.closed&&s.locked===M&&s.history[0].closed_by==='老板','closed');await bad(()=>close(B,'x'),/已经关账/,'twice');await bad(()=>chk(F,U,'MYR',{a:'1'},'x'),/已经关账/,'no more checks');
// —— 关账后
const L=/已经关账，不能再改/,q=(t,p)=>db.query(t,p);
await bad(()=>led(D,'MYR',U,'in','income',5),L,'ledger insert');await bad(()=>led(D0,'MYR',U,'in','income',5),L,'older months are locked too');await bad(()=>q('UPDATE company_ledger_entries SET amount=1 WHERE id=$1',[cost]),L,'ledger amount');await bad(()=>q(`UPDATE company_ledger_entries SET status='void' WHERE id=$1`,[cost]),L,'ledger void');await bad(()=>q(`UPDATE company_ledger_entries SET entry_date='${NOW}' WHERE id=$1`,[cost]),L,'move out of month');
await bad(()=>q('UPDATE renovation_payments SET voided_at=now() WHERE id=$1',[p0]),L,'void receipt');await bad(()=>q('DELETE FROM order_payments'),L,'delete order payment');await bad(()=>q(`INSERT INTO order_payments(order_id,amount,paid_at) VALUES('${O}',1,'${M}-28 23:30+08')`),L,'back-dated order payment');
await bad(()=>q(`INSERT INTO renovation_expenses(status,amount,spent_on) VALUES('pending',5,'${D}')`),L,'back-dated request');await bad(()=>q('UPDATE renovation_expenses SET amount=1 WHERE id=$1',[paidEx]),L,'cost');await bad(()=>q(`UPDATE renovation_expenses SET status='void' WHERE id=$1`,[e0]),L,'drop approved cost');await bad(()=>q(`UPDATE renovation_expenses SET project_id=NULL WHERE id=$1`,[paidEx]),L,'move to another order');await bad(()=>q(`UPDATE renovation_expenses SET paid_account='微信' WHERE id=$1`,[paidEx]),L,'change paying account');
await bad(()=>q(`UPDATE renovation_expenses SET status='paid',paid_on='${D}' WHERE id=$1`,[e0]),L,'paid with an old date');await bad(()=>q(`INSERT INTO finance_assets(amount,months,start_month,status) VALUES(1,3,'${M}-01','active')`),L,'asset');await bad(()=>q(`INSERT INTO order_finance_items(kind,amount,paid_on) VALUES('refund',5,'${D}')`),L,'refund');
await q(`UPDATE renovation_expenses SET status='paid',paid_on='${NOW}',paid_account='UOB' WHERE id=$1`,[e0]);await q(`UPDATE renovation_expenses SET note='补单据',bank_status='ok' WHERE id=$1`,[paidEx]);await q(`UPDATE company_ledger_entries SET review_note='补凭证' WHERE id=$1`,[cost]);await q(`UPDATE renovation_payments SET note='x' WHERE id=$1`,[p0]);await q(`UPDATE order_payments SET reference='x'`);await led(NOW,'MYR',U,'in','income',5);await q(`INSERT INTO order_payments(order_id,amount) VALUES('${O}',9)`);await q(`INSERT INTO renovation_expenses(status,amount,spent_on) VALUES('pending',5,'${NOW}')`);ok(true,'paying an approved bill now, notes and this month still work');
// —— 重开
await bad(()=>as(F,`SELECT finance_month_reopen('${M}','x')`),/只有总经理/,'finance cannot reopen');await bad(()=>as(B,`SELECT finance_month_reopen('${M}',' ')`),/为什么/,'reason');await bad(()=>as(B,`SELECT finance_month_reopen('${M0}','x')`),/最近关账/,'latest only');
await as(B,`SELECT finance_month_reopen('${M}','漏一张单')`);await q('UPDATE renovation_payments SET amount=101 WHERE id=$1',[p0]);s=await st();ok(!s.closed&&s.locked===null&&s.history[0].reason==='漏一张单'&&/重新打开/.test((await q('SELECT * FROM pushes')).rows[0].t),'reopened, recorded and finance told');
// —— 汇率
const fx=async(d=null,u=S)=>(await as(u,'SELECT finance_fx_latest($1) r',[d])).r;ok(await fx()===null,'no exchange, no rate');
await led(D,'MYR',U,'out','fx_exchange',25500);await led(D,'CNY',C,'in','fx_exchange',40125);ok((await fx()).rate===1.5735&&!(await fx()).paired,'real rate from the two sides');ok(await fx(D0)===null,'not before it happened');
await led(M+'-11','CNY',C,'in','fx_exchange',42000);ok(await fx()===null,'two possible matches: do not guess');await led(M+'-20','MYR',U,'out','fx_exchange',10000,{p:'FX-1'});await led(M+'-20','CNY',C,'in','fx_exchange',15800,{p:'FX-1'});ok((await fx()).rate===1.58&&(await fx()).paired,'paired wins');
// —— 每周提醒
await q('DELETE FROM pushes');await q('SELECT _push_finance_weekly()');const w=(await q('SELECT * FROM pushes')).rows;ok(w.length===1&&/还没关账/.test(w[0].b)&&!/\b0 笔/.test(w[0].b),w[0]?.b);await db.exec('SET ROLE authenticated');await bad(()=>db.query('SELECT _push_finance_weekly()'),/permission denied/,'browser cannot send');await db.exec('RESET ROLE');
await q(`UPDATE renovation_expenses SET bank_status='ok'`);await q(`INSERT INTO finance_closings(month) VALUES('${M}')`);await q('DELETE FROM pushes');await q('SELECT _push_finance_weekly()');ok(!(await q('SELECT * FROM pushes')).rows.length,'quiet when all done');
console.log('finance month close db: '+n+' checks passed');

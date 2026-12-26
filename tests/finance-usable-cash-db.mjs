// 老板看的「真正能动用的钱」：客户订金里要花的成本不能当成自己的钱；同一笔不能扣两次、也不能算进两次；
// 没查到账的收款不算；只有老板能看、能改比例。
import fs from 'node:fs';import assert from 'node:assert/strict';
const {PGlite}=await import(process.env.RENO_PGLITE_MODULE||'@electric-sql/pglite');const db=new PGlite();let n=0;const ok=(v,m)=>{assert(v,m);n++;},eq=(a,b,m)=>{assert.equal(Number(a),b,m);n++;};
const id=i=>`00000000-0000-4000-8000-0000000000${String(i).padStart(2,'0')}`,F=id(1),B=id(2),P=id(5),P2=id(6),P3=id(7),O=id(8),O2=id(9),R=id(10);
await db.exec(`CREATE ROLE anon;CREATE ROLE authenticated;CREATE SCHEMA auth;GRANT USAGE ON SCHEMA auth TO authenticated;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$SELECT nullif(current_setting('t.uid',true),'')::uuid$$;
CREATE FUNCTION _is_owner() RETURNS bool LANGUAGE sql AS $$SELECT auth.uid()='${B}'$$;
CREATE TABLE finance_rules(id int PRIMARY KEY DEFAULT 1,refund_owner_over numeric NOT NULL DEFAULT 5000);INSERT INTO finance_rules VALUES(1,5000);
CREATE TABLE customers(id uuid,name text);CREATE TABLE stores(id uuid,name text,is_entity bool DEFAULT false,active bool DEFAULT true);INSERT INTO stores VALUES('${id(50)}','A 店'),('${id(51)}','B 店');INSERT INTO stores VALUES('${id(52)}','国内公司',true,true),('${id(53)}','旧店',false,false);
CREATE TABLE orders(id uuid,order_no text,customer_id uuid,amount numeric,status text,currency text,payment_status text,store_id uuid DEFAULT '${id(50)}');
CREATE TABLE renovation_projects(id uuid,contract_no text,customer_name text,current_total numeric,state text,store_id uuid DEFAULT '${id(50)}');
CREATE TABLE renovation_payments(project_id uuid,kind text,amount numeric,paid_on date,voided_at timestamptz,reconcile_status text,method text DEFAULT 'bank_transfer');
CREATE TABLE order_payments(id uuid DEFAULT gen_random_uuid(),order_id uuid,amount numeric,paid_at timestamptz,method text DEFAULT 'transfer');
CREATE TABLE order_finance_items(order_id uuid,kind text,amount numeric,currency text DEFAULT 'MYR',paid_on date,voided_at timestamptz,reconcile_status text,payment_ids uuid[],method text DEFAULT 'transfer');
CREATE TABLE order_finance_refunds(order_id uuid,project_id uuid,currency text DEFAULT 'MYR',due numeric,approved numeric,status text,approved_at timestamptz);
CREATE TABLE renovation_expenses(id uuid DEFAULT gen_random_uuid(),project_id uuid,order_id uuid,amount numeric,currency text DEFAULT 'MYR',status text,paid_on date,paid_account text,spent_on date DEFAULT '2026-11-14',orig_currency text,source text DEFAULT 'request');
CREATE TABLE company_ledger_entries(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),asset_id uuid,pair_key text DEFAULT '',entry_kind text DEFAULT 'unclassified',entry_date date,currency text,account_name text,direction text,amount numeric,status text DEFAULT 'confirmed',source_file text DEFAULT '',stmt_keys text[] DEFAULT '{}',expense_id uuid,income_project_id uuid,income_order_id uuid);
CREATE TABLE payroll_runs(id uuid,month text DEFAULT '2026-12',status text,approved_at timestamptz,paid_on date);
CREATE TABLE payroll_lines(run_id uuid,net numeric,epf_ee numeric DEFAULT 0,epf_er numeric DEFAULT 0,socso_ee numeric DEFAULT 0,socso_er numeric DEFAULT 0,eis_ee numeric DEFAULT 0,eis_er numeric DEFAULT 0,pcb numeric DEFAULT 0);`);
const sql=fs.readFileSync('supabase/finance_usable_cash_migration.sql','utf8')+fs.readFileSync('supabase/store_cost_pct_migration.sql','utf8');await db.exec(sql);
const as=async(u,q,p=[])=>{await db.exec(`SET t.uid='${u}';SET ROLE authenticated`);try{return (await db.query(q,p)).rows[0]?.r;}finally{await db.exec('RESET ROLE');}};
const use=()=>as(B,'SELECT finance_usable_cash() r'),set=(k,v,u=B)=>as(u,'SELECT finance_cost_pct_set($1,$2) r',[k,v]),bad=async(f,re)=>{await assert.rejects(f,re);n++;};
await bad(()=>as(F,'SELECT finance_usable_cash() r'),/只有总经理/);await bad(()=>set('reno',50,F),/只有总经理/);
await db.exec('SET ROLE anon');await bad(()=>db.query('SELECT finance_usable_cash()'),/permission denied/);await db.exec('RESET ROLE');
ok((await use()).ready===false,'no statement yet: no made-up number');
const led=(d,cur,acc,dir,a,x={})=>db.query('INSERT INTO company_ledger_entries(entry_date,currency,account_name,direction,amount,status,source_file,expense_id,income_project_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)',[d,cur,acc,dir,a,x.s||'confirmed',x.f??'uob.csv',x.e||null,x.p||null]);
await led('2026-11-30','MYR','UOB 1','in',100000);await led('2026-11-20','MYR','UOB 1','out',777,{s:'void'});await led('2026-12-20','CNY','国内','in',9999);await led('2026-12-20','MYR','谢庭个人垫付','in',5000);
let u=await use();ok(u.as_of==='2026-11-30','statement date, not the later CNY / advance rows');eq(u.usable,100000);
// 客户订金：收 50,000，成本 70% = 35,000，已花 10,000 → 还要留 25,000
await db.exec(`INSERT INTO renovation_projects VALUES('${P}','HZ-1','魏',100000,'executing');INSERT INTO renovation_payments VALUES('${P}','receipt',50000,'2026-11-10',NULL,'ok'),('${P}','receipt',9000,'2026-11-10',now(),'ok');
INSERT INTO renovation_expenses(project_id,amount,status,paid_on) VALUES('${P}',10000,'paid','2026-11-15'),('${P}',4000,'pending',NULL),('${P}',4000,'rejected',NULL)`);
u=await use();eq(u.reserve,25000);eq(u.usable,75000,'deposit is not free money');
// 批准一笔 3,000：预留变少、待付变多，合起来不能扣两次
await db.exec(`INSERT INTO renovation_expenses(id,project_id,amount,status) VALUES('${R}','${P}',3000,'approved')`);u=await use();eq(u.approved,3000);eq(u.reserve,22000);eq(u.usable,75000,'approving does not count twice');
// 付掉它（流水还没到）、再导入流水：能动用的数都不变
await db.exec(`UPDATE renovation_expenses SET status='paid',paid_on='2026-12-05',paid_account='UOB 马币' WHERE id='${R}'`);u=await use();eq(u.out_after,3000);eq(u.usable,75000,'paying does not change it');
await led('2026-12-05','MYR','UOB 1','out',3000,{e:R});u=await use();eq(u.out_after,0);eq(u.usable,75000,'nor does the statement');ok(u.as_of==='2026-12-05','moved on');
// 花超过比例：不会变成「多出来的钱」
await db.exec(`INSERT INTO renovation_projects VALUES('${P2}','HZ-2','林',9000,'confirmed'),('${P3}','HZ-3','陈',9000,'accepted');INSERT INTO renovation_payments VALUES('${P2}','receipt',1000,'2026-11-01',NULL,'ok'),('${P3}','receipt',9000,'2026-11-01',NULL,'ok');INSERT INTO renovation_expenses(project_id,amount,status,paid_on) VALUES('${P2}',5000,'paid','2026-11-01')`);
u=await use();eq(u.reserve,22000,'overspent job keeps 0, accepted job keeps nothing');ok(!u.jobs.some(j=>j.no==='HZ-3'),'accepted not listed');
// 流水之后的收款：没查到账不算；查到账才加，并留成本
await db.exec(`INSERT INTO renovation_payments VALUES('${P}','receipt',10000,'2026-12-20',NULL,NULL)`);u=await use();eq(u.unverified,10000);eq(u.usable,75000,'unseen money does not count');
await db.exec(`UPDATE renovation_payments SET reconcile_status='ok' WHERE paid_on='2026-12-20'`);u=await use();eq(u.in_after,10000);eq(u.reserve,29000);eq(u.usable,78000,'only the 30% is free');
await led('2026-12-20','MYR','UOB 1','in',10000,{f:'',p:P});u=await use();eq(u.in_after,0);eq(u.usable,78000,'already in the ledger by hand: not added twice');
// 商品单；个人垫的、人民币户口付的不从马币户口扣
await db.exec(`INSERT INTO orders VALUES('${O}','J1',NULL,4000,'in_production','MYR'),('${O2}','J2',NULL,4000,'cancelled',NULL);INSERT INTO order_payments VALUES('${id(20)}','${O}',2000,'2026-12-21'),('${id(21)}','${O2}',1000,'2026-11-02');`);
u=await use();eq(u.unverified,2000);await db.exec(`INSERT INTO order_finance_items(order_id,kind,amount,paid_on,reconcile_status,payment_ids) VALUES('${O}','receipt',2000,'2026-12-21','ok','{${id(20)}}')`);
u=await use();eq(u.usable,78600);await db.exec(`INSERT INTO renovation_expenses(amount,status,paid_on,paid_account) VALUES(500,'paid','2026-12-22','个人垫付'),(600,'paid','2026-12-22','国内银行')`);eq((await use()).usable,78600);
// 退款：待退先扣；付掉后不变
await db.exec(`INSERT INTO order_finance_refunds VALUES('${O2}',NULL,'MYR',1000,NULL,'open',NULL)`);eq((await use()).usable,77600);
await db.exec(`UPDATE order_finance_refunds SET status='done';INSERT INTO order_finance_items(order_id,kind,amount,paid_on) VALUES('${O2}','refund',1000,'2026-12-23')`);u=await use();eq(u.refunds,0);eq(u.usable,77600,'refund paid, not yet on the statement');
// 还在做的单要退 1,000：退款全扣，但不用再为这 1,000 留成本
await db.exec(`INSERT INTO order_finance_refunds VALUES(NULL,'${P}','MYR',1000,NULL,'open',NULL)`);eq((await use()).usable,77300);await db.exec(`DELETE FROM order_finance_refunds WHERE status='open'`);
// 工资：批了才扣，发了不再扣
await db.exec(`INSERT INTO payroll_runs(id,status) VALUES('${id(30)}','draft');INSERT INTO payroll_lines(run_id,net,epf_ee,epf_er) VALUES('${id(30)}',800,100,100)`);eq((await use()).payroll,0);
await db.exec(`UPDATE payroll_runs SET approved_at='2026-12-24'`);eq((await use()).usable,76600);
await db.exec(`UPDATE payroll_runs SET status='paid',paid_on='2026-12-28'`);u=await use();eq(u.usable,76600,'paying wages does not bring the money back');eq(u.payroll,200,'EPF and tax still owed');
await led('2026-12-21','MYR','UOB 1','in',2000);await led('2026-12-23','MYR','UOB 1','out',1000);await led('2026-12-28','MYR','UOB 1','out',800);u=await use();eq(u.out_after,0,'refund and wage found on the statement');eq(u.usable,76600);
await db.exec(`DELETE FROM payroll_lines;DELETE FROM company_ledger_entries WHERE amount=800`);eq((await use()).usable,77600);
// 比例：每家店一个，全店的单都照它算
const SA=id(50),SB=id(51),keep=async()=>{const m={};for(const j of (await use()).jobs)m[j.no]=Number(j.keep);return m;};
ok((await use()).stores.map(s=>s.name+s.pct).join()==='A 店70,B 店70','own companies and closed stores are not listed');
await db.exec(`UPDATE orders SET store_id='${SB}'`);const k0=await keep();await set(SA,50);const k1=await keep();ok(k0['HZ-1']===29000&&k1['HZ-1']===17000&&k1.J1===k0.J1&&k1.J1===1400,'one store only: '+JSON.stringify([k0,k1]));
await set(SB,60);ok((await keep()).J1===1200,'goods orders follow their store');
for(const v of [0,null,'NaN',201])await bad(()=>set(SA,v),/1 到 200/);await bad(()=>set(id(99),50),/找不到这家店/);await bad(()=>set('reno',50),/找不到这家店/);
await db.exec(`INSERT INTO renovation_projects(id,contract_no,state,store_id) VALUES('${id(60)}','HZ-OLD','executing','${id(53)}')`);ok((await use()).stores.some(s=>s.name==='旧店'),'a closed store with open jobs can still be set');
await db.exec(sql);ok((await use()).stores.find(s=>s.id===SA).pct===50,'running the file again keeps the rates');eq((await db.query('SELECT refund_owner_over v FROM finance_rules')).rows[0].v,5000);
await db.exec('CREATE TABLE job_costs(a int);INSERT INTO job_costs VALUES(1)');await bad(()=>db.exec(sql),/已经有 1 张单填过/);await db.exec('ROLLBACK;DROP TABLE job_costs');
// —— 复核找到的情况：每个都从 100,000、流水截至 12-26 开始
const reset=async()=>{await db.exec('TRUNCATE company_ledger_entries,renovation_projects,renovation_payments,renovation_expenses,orders,order_payments,order_finance_items,order_finance_refunds,payroll_runs,payroll_lines');await db.exec(`UPDATE finance_rules SET cost_pct='{}'`);await led('2026-12-26','MYR','UOB 1','in',100000);},is=async(v,m)=>eq((await use()).usable,v,m);
const E=id(40),exp=(a,st,x={})=>db.query('INSERT INTO renovation_expenses(id,amount,status,spent_on,paid_on,paid_account,orig_currency) VALUES($1,$2,$3,$4,$5,$6,$7)',[x.id||E,a,st,x.s||'2026-12-24',x.p||null,x.a||null,x.o||null]);
await reset();await exp(5000,'approved');await is(95000);await db.exec("UPDATE renovation_expenses SET status='paid',paid_on='2026-12-26'");await is(95000,'paid on the last statement day, not on the statement yet');
await led('2026-12-26','MYR','UOB 1','out',5000,{s:'review'});await is(95000,'then the statement catches up');
await reset();await led('2026-12-25','MYR','UOB 1','out',5000,{s:'review'});await exp(5000,'approved');await is(95000,'bank already took it, nobody clicked paid yet');await exp(5000,'approved',{id:id(41)});await is(90000,'one bank line covers one request only');
await db.exec(`UPDATE renovation_expenses SET status='paid',paid_on='2026-12-28' WHERE id='${E}'`);await is(90000,'clicked late');
await reset();await led('2026-12-25','MYR','UOB 1','out',5000);await exp(5000,'approved');await is(90000,'a line already settled as something else does not cover it');
await reset();await db.exec(`INSERT INTO renovation_projects VALUES('${P}','HZ','a',1,'accepted');INSERT INTO renovation_payments VALUES('${P}','receipt',20000,'2026-12-28',NULL,'ok')`);await is(120000);await led('2026-12-25','MYR','UOB 1','in',20000,{p:P});await is(120000,'store wrote a later date than the bank');
await db.exec(`INSERT INTO renovation_payments VALUES('${P}','receipt',20000,'2026-12-28',NULL,'ok')`);await is(140000,'a second real transfer still counts');
await reset();await db.exec(`INSERT INTO orders VALUES('${O}','J1',NULL,4000,'closed','MYR','paid');INSERT INTO order_payments(id,order_id,amount,paid_at) VALUES('${id(20)}','${O}',1000,'2026-12-28'),('${id(21)}','${O}',2000,'2026-12-28');INSERT INTO order_finance_items(order_id,kind,amount,paid_on,reconcile_status,payment_ids) VALUES('${O}','receipt',3000,'2026-12-28','ok','{${id(20)},${id(21)}}')`);await led('2026-12-27','MYR','UOB 1','in',3000);await is(103000,'one transfer for two instalments');
await reset();await db.exec(`INSERT INTO orders VALUES('${O}','J1',NULL,4000,'cancelled','MYR','partial');INSERT INTO order_payments(id,order_id,amount,paid_at) VALUES('${id(20)}','${O}',2000,'2026-12-27');INSERT INTO order_finance_refunds VALUES('${O}',NULL,'MYR',2000,NULL,'open',NULL)`);await is(100000,'refund of money we never counted');
await reset();await db.exec(`INSERT INTO orders VALUES('${O}','J1',NULL,10000,'in_production','','paid')`);u=await use();eq(u.reserve,7000,'old order marked paid still needs its cost');
await reset();await db.exec(`INSERT INTO renovation_projects VALUES('${P}','HZ','a',1,'accepted');INSERT INTO renovation_payments VALUES('${P}','receipt',8000,'2026-12-27',NULL,'ok','cash')`);u=await use();eq(u.usable,100000);eq(u.cash_hand,8000,'cash is shown, counted once banked');
await reset();await exp(600,'paid',{p:'2026-12-28',o:'CNY'});await is(100000,'paid in CNY, account left blank');await exp(700,'approved',{id:id(41),o:'CNY'});eq((await use()).approved_fx,700);
await reset();await db.exec(`INSERT INTO payroll_runs VALUES('${id(30)}','2026-11','paid',now(),'2026-11-30');INSERT INTO payroll_lines(run_id,net,epf_er) VALUES('${id(30)}',900,100)`);await is(100000,'November wages and EPF are past');
// 第二次复核
const sal=(st,x='NULL')=>db.exec(`INSERT INTO payroll_runs VALUES('${id(30)}','2026-12','${st}','2026-12-27',${x});INSERT INTO payroll_lines(run_id,net) VALUES('${id(30)}',20000),('${id(30)}',10000)`);
await reset();await db.exec("UPDATE company_ledger_entries SET entry_date='2026-12-31'");await led('2026-12-08','MYR','UOB 1','out',3000,{s:'review'});await exp(3000,'paid',{s:'2026-12-08',p:'2026-12-08'});await is(97000);await exp(3000,'approved',{id:id(41),s:'2026-12-10'});await is(94000,'an older paid request keeps its own bank line');
await reset();await db.exec(`INSERT INTO renovation_projects VALUES('${P}','HZ','a',1,'executing');INSERT INTO renovation_payments VALUES('${P}','receipt',10000,'2026-12-24',NULL,NULL,'hitpay')`);await led('2026-12-25','MYR','UOB 1','in',9850);await is(102850,'HitPay fee: cost is still kept');
await reset();await db.exec(`INSERT INTO renovation_projects VALUES('${P}','HZ','a',1,'executing');INSERT INTO renovation_payments VALUES('${P}','receipt',8000,'2026-12-28',NULL,NULL,'cash')`);for(const d of ['2026-12-26','2026-12-30','2027-01-03']){await db.exec(`UPDATE company_ledger_entries SET entry_date='${d}'`);await is(94400,'cash job keeps its cost, no jump '+d);}
await reset();await sal('paid',"'2026-12-28'");await is(70000);await led('2026-12-28','MYR','UOB 1','out',30000);await is(70000,'wages sent as one transfer');
await reset();await sal('draft');await is(70000);await led('2026-12-28','MYR','UOB 1','out',20000);await led('2026-12-28','MYR','UOB 1','out',10000);await is(70000,'bank paid the wages before anyone clicked paid');
await reset();await db.exec(`INSERT INTO order_finance_refunds VALUES('${O}',NULL,'MYR',2000,2000,'open','2026-12-26')`);await is(98000);await led('2026-12-27','MYR','UOB 1','out',2000,{s:'review'});await is(98000,'refund left the bank before anyone recorded it');
await reset();await db.exec(`INSERT INTO renovation_projects VALUES('${P}','HZ','a',1,'executing');INSERT INTO renovation_payments VALUES('${P}','receipt',20000,'2026-12-26',NULL,'ok')`);await is(106000,'seen in the bank on the last statement day');
await reset();await db.exec(`INSERT INTO renovation_projects VALUES('${P}','HZ','a',1,'accepted');INSERT INTO renovation_payments VALUES('${P}','refund',1000,'2026-12-28',NULL,NULL,'cash')`);await is(100000,'cash refund does not leave the bank');
// 工资流水已由财务归到门店开销（记成从银行来的支出）：不再扣一次
for(const st of ['paid','draft']){await reset();await sal(st,st==='paid'?"'2026-12-28'":'NULL');await db.exec(`INSERT INTO renovation_expenses(id,amount,status,paid_on,source) VALUES('${E}',30000,'paid','2026-12-28','bank')`);await led('2026-12-28','MYR','UOB 1','out',30000,{e:E});await db.exec("UPDATE company_ledger_entries SET entry_kind='operating_expense' WHERE amount=30000");await is(70000,'wages already filed from the statement '+st);}
console.log('usable cash db: '+n+' checks passed');

// 付出去的钱都要先批准：没批的退款财务看不到也付不了；付的只能是批准的数；大额要老板；订单又变了要重新批；
// 财务不能自己批自己付（记支付、小额请款、改汇率、工资）。
import fs from 'node:fs';import assert from 'node:assert/strict';
const {PGlite}=await import(process.env.RENO_PGLITE_MODULE||'@electric-sql/pglite');const db=new PGlite();const B='20000000-0000-4000-8000-000000000003',S1='20000000-0000-4000-8000-000000000004',M2='20000000-0000-4000-8000-000000000005',ST2='30000000-0000-4000-8000-000000000002',PJ='60000000-0000-4000-8000-000000000001';let checks=0;
const eq=(a,b,m)=>{assert.deepEqual(a,b,m);checks++;};
const U='20000000-0000-4000-8000-000000000001',F='20000000-0000-4000-8000-000000000002',ST='30000000-0000-4000-8000-000000000001',C='40000000-0000-4000-8000-000000000001';
const read=f=>fs.readFileSync('supabase/'+f,'utf8');
const stages=read('order_pay_stages_migration.sql');
const fn=n=>{const i=stages.indexOf('CREATE OR REPLACE FUNCTION public.'+n+'(');assert(i>=0,n);return stages.slice(i,stages.indexOf('END $$;',i)+7);};
await db.exec(`CREATE ROLE anon;CREATE ROLE authenticated;CREATE ROLE service_role;CREATE SCHEMA auth;GRANT USAGE ON SCHEMA auth TO authenticated;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$SELECT coalesce(nullif(current_setting('t.uid',true),''),'${U}')::uuid$$;
CREATE TABLE stores(id uuid PRIMARY KEY,name text,region text);INSERT INTO stores VALUES('${ST}','AUSTIN','JB');
CREATE TABLE customers(id uuid PRIMARY KEY,name text);INSERT INTO customers VALUES('${C}','陈先生');
CREATE TABLE suppliers(id uuid PRIMARY KEY,name text);
CREATE TABLE profiles(id uuid PRIMARY KEY,role text,name text,active bool DEFAULT true,store_id uuid,region text);INSERT INTO profiles VALUES('${U}','store_manager','Amy',true,'${ST}'),('${F}','finance','Fin',true,NULL);
CREATE FUNCTION _is_finance() RETURNS bool LANGUAGE sql AS $$SELECT EXISTS(SELECT 1 FROM profiles WHERE id=auth.uid() AND role='finance')$$;
CREATE FUNCTION _expense_manager(uuid) RETURNS bool LANGUAGE sql AS $$SELECT true$$;
CREATE FUNCTION finance_statement_status() RETURNS jsonb LANGUAGE sql AS $$SELECT '{}'::jsonb$$;CREATE FUNCTION finance_unattributed_counts() RETURNS jsonb LANGUAGE sql AS $$SELECT '{}'::jsonb$$;
CREATE FUNCTION _order_visible(uuid) RETURNS bool LANGUAGE sql AS $$SELECT true$$;CREATE FUNCTION auth_user_level() RETURNS int LANGUAGE sql AS $$SELECT 2$$;
CREATE TABLE pushes(users uuid[],title text,body text);
CREATE FUNCTION _push_send(p uuid[],t text,b text,u text,g text) RETURNS void LANGUAGE sql AS $$INSERT INTO pushes VALUES(p,t,b)$$;
CREATE FUNCTION _push_finance() RETURNS uuid[] LANGUAGE sql AS $$SELECT ARRAY['${F}'::uuid]$$;CREATE FUNCTION _push_managers(uuid) RETURNS uuid[] LANGUAGE sql AS $$SELECT ARRAY['${U}'::uuid]$$;
CREATE FUNCTION _push_who(p uuid) RETURNS text LANGUAGE sql AS $$SELECT coalesce((SELECT name FROM profiles WHERE id=p),'')$$;
CREATE FUNCTION _push_money(n numeric,cur text DEFAULT 'MYR') RETURNS text LANGUAGE sql AS $$SELECT cur||' '||n$$;
CREATE FUNCTION _sales_from() RETURNS date LANGUAGE sql AS $$SELECT date '2020-01-01'$$;
CREATE TABLE orders(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),order_no text,store_id uuid,customer_id uuid,supplier_id uuid,staff_id uuid,created_at timestamptz DEFAULT now(),amount numeric,status text,payment_status text,currency text DEFAULT 'MYR',
 installments int DEFAULT 1 CONSTRAINT orders_installments_check CHECK(installments BETWEEN 1 AND 5),pay_splits jsonb,pay_stages jsonb,pay_stage_waivers jsonb NOT NULL DEFAULT '{}',needs_install bool DEFAULT true,
 draft_pending bool DEFAULT false,hitpay_status text,hitpay_payment_id text,hitpay_paid_at timestamptz,hitpay_amount numeric,updated_at timestamptz);
CREATE TABLE order_logs(order_id uuid REFERENCES orders ON DELETE CASCADE,status text NOT NULL,operator_id uuid,operator_role text NOT NULL,operator_name text,notes text,created_at timestamptz DEFAULT now());
CREATE TABLE order_payments(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),order_id uuid REFERENCES orders ON DELETE CASCADE,seq int CONSTRAINT order_payments_seq_check CHECK(seq BETWEEN 1 AND 5),pct int CONSTRAINT order_payments_pct_check CHECK(pct BETWEEN 1 AND 100),amount numeric,method text,paid_at timestamptz,verified_at timestamptz,recorded_by uuid,verified_by uuid,UNIQUE(order_id,seq));
CREATE TABLE renovation_expenses(id uuid,store_id uuid,order_id uuid,project_id uuid,work_order_id uuid,status text,bank_status text,amount numeric,currency text,category text,spent_on date,created_by uuid);
CREATE TABLE renovation_projects(id uuid,store_id uuid,state text,contract_no text,customer_name text,current_total numeric,snapshot jsonb,created_at timestamptz,sales_by uuid);
CREATE TABLE renovation_payments(id uuid,project_id uuid,kind text,amount numeric,method text,paid_on date,voided_at timestamptz,verified_at timestamptz,reconcile_status text);
CREATE TABLE renovation_work_orders(id uuid,project_id uuid,group_name text,line_ids jsonb,cancelled_at timestamptz);`);
await db.exec(`CREATE TABLE order_payment_links(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),order_id uuid,seq int,amount numeric,payment_request_id text,status text DEFAULT 'open',paid_amount numeric,paid_at timestamptz);
CREATE FUNCTION _order_hold_deadline(uuid) RETURNS timestamptz LANGUAGE sql AS $$SELECT now()+interval '1 day'$$;
CREATE FUNCTION _hitpay_log(uuid,text,text) RETURNS void LANGUAGE sql AS $$INSERT INTO order_logs(order_id,status,operator_role,notes) VALUES($1,$2,'system',$3)$$;
${fn('_order_splits')}${fn('_pay_stages_ok')}${fn('_raise_pay_stage')}${fn('_pay_plan_actor')}`);
await db.exec(read('order_addon_spread_migration.sql'));await db.exec(read('order_addon_extra_payment_migration.sql'));await db.exec(read('order_record_payment_actual_migration.sql'));
const sales=read('sales_summary_migration.sql');const so=sales.indexOf('CREATE OR REPLACE FUNCTION public._sales_orders');await db.exec(sales.slice(so,sales.indexOf('$$;',so)+3));
const sql=read('order_finance_recon_migration.sql');await db.exec(sql);await db.exec(sql);

await db.exec(`INSERT INTO stores VALUES('${ST2}','OTHER','KL');INSERT INTO profiles VALUES('${B}','superadmin','老板',true,NULL),('${S1}','staff','小李',true,'${ST}'),('${M2}','store_manager','外店',true,'${ST2}');
ALTER TABLE profiles ADD COLUMN extra_roles text[] DEFAULT '{}';
CREATE OR REPLACE FUNCTION _is_finance() RETURNS bool LANGUAGE sql SECURITY DEFINER AS $$SELECT EXISTS(SELECT 1 FROM profiles WHERE id=auth.uid() AND role IN ('finance','superadmin'))$$;
CREATE FUNCTION _reno_access(p_store uuid,p_creator uuid,p_manager bool DEFAULT false) RETURNS bool LANGUAGE sql SECURITY DEFINER AS $$SELECT EXISTS(SELECT 1 FROM profiles p WHERE p.id=auth.uid() AND (p.role='superadmin' OR (p.role='store_manager' AND p.store_id=p_store) OR (NOT p_manager AND p.role='staff' AND p.id=p_creator)))$$;
CREATE OR REPLACE FUNCTION _expense_manager(uuid) RETURNS bool LANGUAGE sql SECURITY DEFINER AS $$SELECT _reno_access($1,NULL,true)$$;
CREATE OR REPLACE FUNCTION _expense_where(uuid,uuid,uuid,uuid) RETURNS text LANGUAGE sql AS $$SELECT '某处'$$;
CREATE FUNCTION _expense_project_ok(uuid) RETURNS bool LANGUAGE sql AS $$SELECT true$$;CREATE FUNCTION _expense_order_ok(uuid) RETURNS bool LANGUAGE sql AS $$SELECT true$$;
CREATE FUNCTION _reno_billing_plan(uuid) RETURNS jsonb LANGUAGE sql AS $$SELECT '[{"amount":4000},{"amount":6000}]'::jsonb$$;
CREATE FUNCTION _reno_check_installment_totals(uuid) RETURNS void LANGUAGE sql AS $$SELECT$$;
DROP TABLE renovation_projects,renovation_payments,renovation_expenses CASCADE;
CREATE TABLE renovation_projects(id uuid PRIMARY KEY,store_id uuid,created_by uuid,state text,contract_no text,customer_name text,current_total numeric,snapshot jsonb DEFAULT '{}',revision int DEFAULT 1,updated_at timestamptz,created_at timestamptz DEFAULT now(),sales_by uuid);
CREATE TABLE renovation_payments(id uuid PRIMARY KEY,project_id uuid,kind text,amount numeric,method text,paid_on date,reference text,note text DEFAULT '',created_by uuid,created_at timestamptz DEFAULT now(),verified_by uuid,verified_at timestamptz,voided_by uuid,voided_at timestamptz,void_reason text,installment int,allocations jsonb,reconcile_status text,reconcile_note text DEFAULT '');
CREATE TABLE renovation_audit(project_id uuid,actor uuid,action text,payload jsonb);
CREATE TABLE renovation_site_supervisors(project_id uuid,profile_id uuid,active bool,kind text);CREATE TABLE renovation_site_entries(project_id uuid,kind text,status text);
ALTER TABLE orders ADD deadline_at timestamptz,ADD follower_id uuid;
CREATE SCHEMA storage;CREATE TABLE storage.objects(bucket_id text,name text);
CREATE TABLE renovation_expenses(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),store_id uuid,project_id uuid,work_order_id uuid,order_id uuid,category text,payee text,payee_bank text,amount numeric,sst numeric,doc_type text,doc_no text,docs jsonb,doc_hashes jsonb,spent_on date,note text,status text,source text DEFAULT 'request',currency text DEFAULT 'MYR',
 created_by uuid,created_at timestamptz DEFAULT now(),approved_by uuid,approved_at timestamptz,paid_by uuid,paid_at timestamptz,paid_on date,paid_ref text,paid_proof text,bank_status text,bank_note text);
CREATE TABLE payroll_runs(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),month text,status text DEFAULT 'draft',paid_on date,paid_by uuid,created_by uuid);
CREATE TABLE payroll_lines(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),run_id uuid,net numeric,updated_at timestamptz);
INSERT INTO renovation_projects(id,store_id,created_by,state,contract_no,customer_name,current_total) VALUES('${PJ}','${ST}','${S1}','confirmed','HZ-1','魏小姐',10000);`);
const sql2=read('refund_approval_migration.sql');await db.exec(sql2);await db.exec(sql2);
await db.exec('GRANT SELECT ON renovation_projects TO authenticated;GRANT ALL ON renovation_payments,renovation_expenses,payroll_runs,payroll_lines TO authenticated');
await db.exec('GRANT ALL ON orders,order_payments,order_logs TO authenticated');

const one=async(q,p)=>(await db.query(q,p)).rows[0];
const as=async(uid,q,p)=>{await db.exec(`SET t.uid='${uid}';SET ROLE authenticated`);try{return await db.query(q,p);}finally{await db.exec('RESET ROLE;RESET t.uid');}};
const mk=async(amount,splits=[100],o={})=>(await one(`INSERT INTO orders(order_no,store_id,customer_id,staff_id,amount,status,payment_status,installments,pay_splits,created_at,currency) VALUES($1,'${ST}','${C}','${U}',$2,$3,'unpaid',$4,$5,now()-interval '1 day',$6) RETURNING id`,
 ['A'+Math.random(),amount,o.status||'pending_payment',splits.length,JSON.stringify(splits),o.cur||'MYR'])).id;
const rec=(id,seq,due,a,m='transfer',ref=null)=>as(U,`SELECT order_record_payment($1,$2,$3,$4,$5,NULL,$6,'客户这样付',true)`,[id,seq,due,a,m,ref]);
const recon=async(s='todo')=>(await as(F,'SELECT order_finance_recon($1) v',[s])).rows[0].v;
const of=async(id,s)=>{const r=await recon(s),no=(await one('SELECT order_no FROM orders WHERE id::text=$1',[id]))?.order_no||id;return {items:r.items.filter(x=>x.contract_no===no),refunds:r.refunds.filter(x=>x.order_no===no),changes:r.changes.filter(x=>x.order_no===no)};};
const act=(r,a,o={})=>as(F,'SELECT order_finance_refund_act($1,$2,$3,$4,$5,$6,$7)',[r.id,r.due,a,o.m??'transfer',o.on??'2026-01-02',o.ref??'R1',o.why??null]);
const set=(id,s)=>as(U,`UPDATE orders SET ${s} WHERE id=$1`,[id]);
const income=async()=>Number((await as(F,'SELECT renovation_finance_overview() v')).rows[0].v.months.filter(m=>m.currency==='MYR').reduce((t,m)=>t+Number(m.goods_income),0));


const no=(p,re,m)=>assert.rejects(p,re,m).then(()=>{checks++;});
const pushes=async()=>{const r=(await db.query('SELECT users,title FROM pushes')).rows;await db.exec('DELETE FROM pushes');return r;};
const list=async u=>(await as(u,'SELECT approval_list() v')).rows[0].v;
const appr=(u,r,a,to='Maybank 123 陈',why=null)=>as(u,'SELECT refund_approve($1,$2,$3,$4,$5)',[r.id,r.due,a,to,why]);
const pay=(u,r,a,o={})=>as(u,'SELECT order_finance_refund_act($1,$2,$3,$4,$5,$6)',[r.id,r.due,a,o.m||'transfer','2026-01-02',o.ref===undefined?'R1':o.ref]);

// 退单：先通知店长，财务看不到、付不了
let id=await mk(1000);await rec(id,1,1000,1000);await pushes();await set(id,"status='cancelled'");
let ps=await pushes();eq(ps.some(p=>/待你批准/.test(p.title)&&p.users.includes(U)),true);eq(ps.some(p=>p.users.includes(F)),false,'没批准，不通知财务');
let r=(await list(U)).refunds[0];eq([Number(r.due),(await of(id)).refunds.length,(await list(M2)).refunds.length,(await list(S1)).refunds.length],[1000,0,0,0],'财务、外店店长、店员都看不到');
await no(pay(F,r,1000),/还没有店长批准/);await no(appr(F,r,1000),/只有店长/);await no(appr(S1,r,1000),/只有店长/);await no(appr(M2,r,1000),/只有店长/);
await no(appr(U,r,800),/为什么不退/);await no(appr(U,r,1000,' '),/退到哪里/);await no(appr(U,r,1001),/0 到/);
eq((await as(U,'SELECT order_finance_status($1) v',[id])).rows[0].v.refunds[0].can,true);
await appr(U,r,800,'Maybank 123','订金不退');ps=await pushes();eq(ps.some(p=>/退款已批准，待付款 MYR 800/.test(p.title)&&p.users.includes(F)),true,'批了才通知财务');
r=(await of(id)).refunds[0];eq([Number(r.approved),r.payee,r.kept_reason,(await list(U)).refunds.length],[800,'Maybank 123','订金不退',0]);
await no(pay(F,r,1000),/批准的退款是 800/);await no(pay(U,r,800),/只有财务/);
// 财务退回重批
await no(as(F,'SELECT refund_return($1,$2)',[r.id,'']),/原因/);await as(F,'SELECT refund_return($1,$2)',[r.id,'账号不对']);eq([(await of(id)).refunds.length,(await list(U)).refunds[0].returned_note],[0,'财务退回：账号不对']);
r=(await list(U)).refunds[0];await appr(U,r,800,'CIMB 9','订金不退');await pay(F,(await of(id)).refunds[0],800);
eq((await db.query('SELECT status,refunded::int r,kept::int k FROM order_finance_refunds WHERE id=$1',[r.id])).rows[0],{status:'done',r:800,k:200});
eq((await of(id)).items.filter(x=>x.kind==='refund').length,1,'付了再对银行');await no(pay(F,r,800),/处理过/);

// 批准之后订单又变：作废批准，财务要停手
id=await mk(1000);await rec(id,1,1000,1000);await set(id,'amount=800');r=(await list(U)).refunds[0];await appr(U,r,200);await pushes();await set(id,'amount=700');
ps=await pushes();eq([(await of(id)).refunds.length,Number((await list(U)).refunds[0].due),ps.some(p=>/先不要退款/.test(p.title)&&p.users.includes(F)),ps.some(p=>/重新批准/.test(p.title)&&p.users.includes(U))],[0,300,true,true]);
await no(pay(F,{...r,due:300},200),/还没有店长批准/);await set(id,'amount=1000');eq((await list(U)).refunds.length,0,'改回来就不用退');
// 全部不退：不用经过财务
id=await mk(400);await rec(id,1,400,400);await set(id,"status='cancelled'");await appr(U,(await list(U)).refunds[0],0,'','订金全部不退');eq([(await of(id)).refunds.length,(await list(U)).refunds.length],[0,0]);
// 大额要老板
id=await mk(6000);await rec(id,1,6000,6000);await set(id,"status='cancelled'");r=(await list(U)).refunds[0];await no(appr(U,r,6000),/超过 5,000，要总经理/);await no(appr(U,r,5000.01,'x','y'),/总经理/);
eq((await list(B)).owner,true);await appr(B,r,6000);eq(Number((await of(id)).refunds[0].approved),6000);await pay(F,(await of(id)).refunds[0],6000);

// 整装：不能直接登记退款；店员只能申请；财务付了才算退
const cmd=(u,k)=>as(u,`SELECT renovation_payment_command($1,(SELECT revision FROM renovation_projects WHERE id=$1),'add',gen_random_uuid(),$2)`,[PJ,JSON.stringify({kind:k,amount:3000,method:'bank_transfer',paid_on:'2026-01-02',reference:'K'+k,note:'补登'})]);
await db.query(`UPDATE renovation_projects SET snapshot='{"net":10000}'`);await cmd(U,'receipt');await no(cmd(U,'refund'),/先提交申请/);await no(cmd(B,'refund'),/先提交申请/);
const ask=(u,a,why='减项')=>as(u,'SELECT renovation_refund_request($1,$2,$3,$4,$5) v',[PJ,a,1,'Public 88',why]);
await no(ask(S1,3001),/0.01 到 3000/);await no(ask(S1,100,' '),/原因/);await no(ask(M2,100),/无此门店/);await ask(S1,1000);await no(ask(U,5),/已经有一笔/);
eq((await one(`SELECT count(*)::int n FROM renovation_payments WHERE kind='refund'`)).n,0);await no(appr(S1,(await list(U)).refunds[0],1000),/只有店长/);
r=(await list(U)).refunds[0];eq([r.reason,r.why,r.payee],['reno','减项','Public 88']);await appr(U,r,1000);r=(await recon()).refunds.find(x=>x.reason==='reno');await no(pay(F,r,1000,{m:'hitpay'}),/整装退款请选/);await no(pay(F,r,1000,{ref:null}),/参考号/);await pay(F,r,1000,{ref:'RN1'});
eq((await db.query(`SELECT amount::int a,method,created_by,installment i,(verified_at IS NOT NULL) v FROM renovation_payments WHERE kind='refund'`)).rows,[{a:1000,method:'bank_transfer',created_by:F,i:1,v:true}]);
eq((await as(S1,'SELECT renovation_refund_status($1) v',[PJ])).rows[0].v[0].status,'done');
await ask(U,500);await pushes();r=(await list(U)).refunds[0];await appr(U,r,0,'','不同意');eq([(await list(U)).refunds.length,(await recon()).refunds.length],[0,0],'驳回');await ask(S1,2000);eq((await list(U)).refunds.length,1,'驳回后可以再申请');

// 财务不能自己批自己付
const exp=(u,a,o={})=>as(u,'SELECT (renovation_expense_submit($1)).status s',[JSON.stringify({store_id:ST,category:'overhead',payee:'P'+Math.random(),amount:a,doc_type:'receipt',docs:[u+'/a'+(o.k||a)],...o})]).then(x=>x.rows[0].s);
for(const u of [U,F,B,S1])for(const k of [100,501,102,103,104])await db.query(`INSERT INTO storage.objects VALUES('renovation-expenses',$1)`,[u+'/a'+k]);
eq([await exp(U,100),await exp(F,100),await exp(B,100),await exp(U,501)],['approved','pending','approved','pending'],'财务自己的小额也要批');
await no(exp(F,102,{paid:'true',paid_ref:'X'}),/先批准才能付/);eq(await exp(B,103,{paid:'true',paid_ref:'X'}),'paid');
const E1=(await one(`INSERT INTO renovation_expenses(store_id,amount,status,approved_by,created_by) VALUES('${ST}',1000,'approved','${U}','${S1}') RETURNING id`)).id,stat=async()=>(await one('SELECT status s FROM renovation_expenses WHERE id=$1',[E1])).s;
await as(F,'UPDATE renovation_expenses SET amount=1040 WHERE id=$1',[E1]);eq(await stat(),'approved','汇率小波动不用重批');await as(F,'UPDATE renovation_expenses SET amount=2000 WHERE id=$1',[E1]);eq(await stat(),'pending','改大要重批');
// 银行已扣的补批；旧账不用
const late=(d)=>as(F,`INSERT INTO renovation_expenses(store_id,amount,status,source,paid_on,created_by,bank_status) VALUES('${ST}',50,'paid','bank',$1,'${F}','ok') RETURNING id,late_review`,[d]).then(x=>x.rows[0]);
eq((await late('2026-12-26')).late_review,null);let l=await late('2026-12-28');eq(l.late_review,'wait');eq((await list(U)).late.length,1);await no(as(F,'SELECT expense_late_act($1,true)',[l.id]),/只有店长/);await no(as(U,'SELECT expense_late_act($1,false)',[l.id]),/哪里不对/);
await as(U,`SELECT expense_late_act($1,false,'不认识')`,[l.id]);eq([(await one('SELECT bank_status b FROM renovation_expenses WHERE id=$1',[l.id])).b,(await list(U)).late.length],['problem',0]);

// 工资：老板批准才能发；批准后改了要重批；重新保存一样的数不算改
const run=(await as(F,`INSERT INTO payroll_runs(month,approved_at) VALUES('2026-12',now()) RETURNING id,approved_at`)).rows[0];eq(run.approved_at,null,'不能自己塞批准');
const paid=u=>as(u,'SELECT payroll_set_paid($1,true)',[run.id]),okp=(u,n,y=true,w='')=>as(u,'SELECT payroll_approve($1,$2,$3,$4)',[run.id,n,y,w]);
await no(as(F,'SELECT payroll_submit($1)',[run.id]),/空的/);await as(F,'INSERT INTO payroll_lines(run_id,net) VALUES($1,3000)',[run.id]);await no(paid(F),/还没批准/);
await as(F,'SELECT payroll_submit($1)',[run.id]);eq([(await list(B)).payroll.length,(await list(U)).payroll.length],[1,0],'店长看不到工资');await no(okp(F,3000),/总经理/);await no(okp(U,3000),/总经理/);await no(okp(B,2999),/刚刚改过/);await okp(B,3000);
await as(F,'UPDATE payroll_lines SET net=3000 WHERE run_id=$1',[run.id]);await as(F,'UPDATE payroll_lines SET net=9000 WHERE run_id=$1',[run.id]);await no(paid(F),/还没批准/,'批准后改数不能发');
await as(F,'SELECT payroll_submit($1)',[run.id]);await okp(B,9000);await paid(F);eq((await one('SELECT status s FROM payroll_runs')).s,'paid');

// 收款到账：登记 = 确认 + 有问题 + 还没查；数字条数一致
let c=(await as(F,'SELECT finance_receipt_check() v')).rows[0].v.find(x=>x.month==='all'&&x.currency==='MYR');eq([Number(c.confirmed),c.registered],[0,c.waiting]);
const it=(await recon()).items.find(x=>x.kind==='receipt');await as(F,'SELECT order_finance_reconcile($1,$2)',[it.id,'ok']);const c2=(await as(F,'SELECT finance_receipt_check() v')).rows[0].v.find(x=>x.month==='all'&&x.currency==='MYR');
eq([Number(c2.confirmed),Number(c2.registered)-Number(c2.waiting)-Number(c2.problem)],[Number(it.amount),Number(it.amount)]);await no(as(U,'SELECT finance_receipt_check()'),/只有财务/);
const w=await list(U),t=(await as(U,'SELECT staff_today() v')).rows[0].v,fc=(await as(F,'SELECT finance_counts() v')).rows[0].v,rr=(await as(F,'SELECT staff_today() v')).rows[0].v;eq([t.refund_approve,t.recon],[w.refunds.length+w.late.length,null]);eq(fc.recon,rr.recon,'首页和财务页数字一样');
console.log('refund approval db: '+checks+' checks passed');

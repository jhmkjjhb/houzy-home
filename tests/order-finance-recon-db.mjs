// 商品单收款进财务对账：每一分收到的钱都要到财务；订单后来怎么变（退单、改低金额、恢复、改分期、删单、改收款），
// 财务看到的「该退多少」永远等于 已收 − 已退 − 不退 − 应收。
import fs from 'node:fs';import assert from 'node:assert/strict';
const {PGlite}=await import(process.env.RENO_PGLITE_MODULE||'@electric-sql/pglite');const db=new PGlite();let checks=0;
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

// 收款进待对账；少付调整后面各期不另算变动；一笔钱抵两期合并成一笔
let id=await mk(10000,[30,40,30]);await rec(id,1,3000,3000,'transfer','REF1');let v=await of(id);
eq([v.items.length,Number(v.items[0].amount),v.items[0].reference,v.items[0].customer_name,v.items[0].source,Number(v.items[0].order_received)],[1,3000,'REF1','陈先生','order',3000]);
await rec(id,2,4000,2500);v=await of(id);eq([v.items.length,v.changes.length,v.refunds.length],[2,0,0],'少付不算变动');
id=await mk(10000,[30,40,30]);await rec(id,1,3000,7500);v=await of(id);eq([v.items.length,Number(v.items[0].amount),v.items[0].seqs],[1,7500,[1,2]],'抵两期合并一笔');
eq((await one(`SELECT count(*)::int n FROM pushes WHERE title LIKE '%7500%'`)).n,1,'只通知一次，金额是合计');
// 对账；非财务不行；对过账的收款又被改，要退回来
await assert.rejects(()=>as(U,'SELECT order_finance_reconcile($1,$2)',[v.items[0].id,'ok']),/只有财务/);await assert.rejects(()=>as(U,'SELECT order_finance_recon()'),/只有财务/);await assert.rejects(()=>as(U,'SELECT * FROM order_finance_items'),/permission denied/);checks+=3;
await assert.rejects(()=>as(F,'SELECT order_finance_reconcile($1,$2)',[v.items[0].id,'problem']),/写明/);checks++;
await as(F,'SELECT order_finance_reconcile($1,$2)',[v.items[0].id,'ok']);eq([(await of(id)).items.length,(await of(id,'done')).items.length],[0,1]);
await db.query('UPDATE order_payments SET amount=amount-100 WHERE order_id=$1 AND seq=1',[id]);v=await of(id);eq([v.items[0].reconcile_status,/7,500.00 → 7,400.00/.test(v.items[0].reconcile_note)],['problem',true],'对账后被改要退回');
// 现金：没核对也看得到，核对后变已核对
id=await mk(500);await rec(id,1,500,500,'cash');eq((await of(id)).items[0].verified,false);await db.query('UPDATE order_payments SET verified_at=now() WHERE order_id=$1',[id]);eq((await of(id)).items[0].verified,true);

// 退单：没收过钱的不打扰；收过的多一条待退款，恢复就撤回
id=await mk(800);await set(id,"status='cancelled'");v=await of(id);eq([v.refunds.length,v.changes.length],[0,0]);
const base=await income();
id=await mk(1000,[50,50]);await rec(id,1,500,500);await set(id,"status='cancelled'");v=await of(id);eq([v.refunds.length,Number(v.refunds[0].due),v.refunds[0].reason,v.changes[0].after.status],[1,500,'cancelled','cancelled']);
await set(id,"status='paid'");eq((await of(id)).refunds.length,0,'恢复后不用退');eq((await one(`SELECT count(*)::int n FROM pushes WHERE title LIKE '✋%'`)).n,1);
await set(id,"status='cancelled'");let r=(await of(id)).refunds[0];
await assert.rejects(()=>act(r,600),/0 到 500/);await assert.rejects(()=>act(r,300),/为什么不退/);await assert.rejects(()=>act({...r,due:400},400),/已经变成/);await assert.rejects(()=>act(r,500,{ref:' '}),/参考号/);checks+=4;
eq(await income()-base,500,'退单但还没退：钱还在公司');
await act(r,300,{why:'订金不退 200'});v=await of(id);eq([v.refunds.length,v.items.filter(x=>x.kind==='refund').map(x=>Number(x.amount))],[0,[300]],'退款再去对银行流水');eq(await income()-base,200,'收入只剩不退的 200');
await assert.rejects(()=>act(r,300,{why:'x'}),/处理过/);checks++;
// 退了 300 之后又恢复：实际只剩 200；再退单，只该再处理 200
await set(id,"status='paid'");eq((await of(id)).refunds.length,0);await set(id,"status='cancelled'");eq(Number((await of(id)).refunds[0].due),200);
// 改低金额：多收的要退；改回来就撤回
id=await mk(1000);await rec(id,1,1000,1000);await set(id,'amount=800');v=await of(id);eq([Number(v.refunds[0].due),v.refunds[0].reason,v.changes[0].before.amount,v.changes[0].after.amount],[200,'overpaid',1000,800]);
await set(id,'amount=700');eq((await of(id)).refunds.map(x=>Number(x.due)),[300],'还是一条，金额更新');await act((await of(id)).refunds[0],300);eq((await of(id)).refunds.length,0);
eq(Number((await one(`SELECT sum(amount) s FROM _sales_receipts(4,NULL,NULL) WHERE ref=$1`,[id])).s),700,'业绩已收款扣掉退款');
await set(id,"status='cancelled'");eq(Number((await of(id)).refunds[0].due),700,'退过 300，退单只剩 700');
// 改分期、补录加钱、换客户、关闭：都留变动，写明前后；平常进度不吵财务
id=await mk(9000,[30,70]);await rec(id,1,2700,2700);await set(id,`installments=3,pay_splits='[30,40,30]'`);v=await of(id);eq([v.changes.length,v.changes[0].before.plan,v.changes[0].after.plan],[1,[2700,6300],[2700,3600,2700]]);
await set(id,"status='in_production'");eq((await of(id)).changes.length,1,'进度不算');await set(id,'amount=9600');v=await of(id);eq([v.changes.length,v.changes[0].after.plan,v.refunds.length],[2,[2700,3900,3000],0],'补录');
await as(F,'SELECT order_finance_changes_seen($1)',[v.changes.map(x=>x.id)]);eq((await of(id)).changes.every(x=>x.seen),true);
await set(id,"status='closed'");eq((await of(id)).changes[0].after.status,'closed');
// 删收款、删单：钱不能悄悄不见
id=await mk(600);await rec(id,1,600,600);await db.query('DELETE FROM order_payments WHERE order_id=$1',[id]);v=await of(id);eq([v.items.length,v.changes[0].kind,Number(v.changes[0].before.amount)],[0,'payment_deleted',600]);
id=await mk(700);await rec(id,1,700,700);const no=(await one('SELECT order_no FROM orders WHERE id=$1',[id])).order_no;await db.query('DELETE FROM orders WHERE id=$1',[id]);v=await of(no);
eq([v.items.length,v.items[0].order_status,v.refunds.length,v.refunds[0].reason,Number(v.refunds[0].due),v.changes[0].kind],[1,'deleted',1,'deleted',700,'order_deleted']);await act(v.refunds[0],700);eq((await of(no)).refunds.length,0);
// 开单失败自动撤回：不留痕迹
id=await mk(300);await db.query('UPDATE orders SET created_at=now() WHERE id=$1',[id]);await rec(id,1,300,300);const n2=(await one('SELECT order_no FROM orders WHERE id=$1',[id])).order_no;
await db.query('DELETE FROM order_payments WHERE order_id=$1',[id]);await db.query('DELETE FROM orders WHERE id=$1',[id]);v=await of(n2);eq([v.items.length,v.refunds.length,v.changes.length],[0,0,0]);
// 老订单只标了已付清、没有收款记录，退单也要处理
id=await mk(450);await db.query(`UPDATE orders SET payment_status='paid',status='completed' WHERE id=$1`,[id]);await set(id,"status='cancelled'");eq(Number((await of(id)).refunds[0].due),450);
// 新币单分开；待办数字 = 待对账 + 待退款；门店看得到结果
id=await mk(100,[100],{cur:'SGD'});await rec(id,1,100,100);v=await of(id);eq(v.items[0].currency,'SGD');
await as(F,'SELECT order_finance_reconcile($1,$2,$3)',[v.items[0].id,'problem','银行没有这笔']);eq((await as(U,'SELECT order_finance_status($1) v',[id])).rows[0].v.items[0].note,'银行没有这笔');
const all=await recon();eq((await as(F,'SELECT finance_counts() v')).rows[0].v.recon,all.items.length+all.refunds.length);
console.log('order finance recon db: '+checks+' checks passed');

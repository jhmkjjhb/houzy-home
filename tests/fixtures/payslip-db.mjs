// 工资条测试用的假公司：两家店、几个假员工、空的工资表，跑的是仓库里真正的脚本（升级前的状态）。
import fs from 'node:fs';import assert from 'node:assert/strict';
export const read=f=>fs.readFileSync(new URL('../../supabase/'+f,import.meta.url),'utf8');
export const id=i=>`00000000-0000-4000-8000-${String(i).padStart(12,'0')}`;
export const U={boss:id(1),fin:id(2),mgrA:id(3),mgrB:id(4),ming:id(5),rina:id(6),bo:id(7),region:id(8),gm:id(9),finMgr:id(10),old:id(11)};
export const A=id(50),B=id(51);
export async function makeDb(){const {PGlite}=await import(process.env.PGLITE_MODULE||process.env.RENO_PGLITE_MODULE||'@electric-sql/pglite');const db=new PGlite();
await db.exec(`CREATE ROLE anon;CREATE ROLE authenticated;CREATE SCHEMA auth;GRANT USAGE ON SCHEMA auth,public TO authenticated,anon;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$SELECT nullif(current_setting('t.uid',true),'')::uuid$$;
CREATE TABLE stores(id uuid PRIMARY KEY,name text,region text);INSERT INTO stores VALUES('${A}','甲店','JB'),('${B}','乙店','KL');
CREATE TABLE profiles(id uuid PRIMARY KEY,name text,role text,store_id uuid,region text,active bool DEFAULT true,extra_roles text[] DEFAULT '{}');
INSERT INTO profiles(id,name,role,store_id,region) VALUES('${U.boss}','老板','superadmin',NULL,NULL),('${U.fin}','小财','finance',NULL,NULL),('${U.mgrA}','甲店长','store_manager','${A}',NULL),('${U.mgrB}','乙店长','store_manager','${B}',NULL),
 ('${U.ming}','阿明','staff','${A}',NULL),('${U.rina}','Rina','staff','${A}',NULL),('${U.bo}','阿波','staff','${B}',NULL),('${U.region}','区经理','regional_manager','${A}','JB'),('${U.gm}','总经理','general_manager',NULL,NULL),('${U.finMgr}','兼财务店长','store_manager','${A}',NULL),('${U.old}','旧同事','staff','${A}',NULL);
UPDATE profiles SET extra_roles='{finance}' WHERE id='${U.finMgr}';
CREATE FUNCTION _is_finance() RETURNS bool LANGUAGE sql STABLE SECURITY DEFINER AS $$SELECT EXISTS(SELECT 1 FROM profiles WHERE id=auth.uid() AND active AND (role IN('finance','general_manager','admin','superadmin') OR 'finance'=ANY(extra_roles)))$$;
CREATE FUNCTION _is_owner() RETURNS bool LANGUAGE sql STABLE SECURITY DEFINER AS $$SELECT EXISTS(SELECT 1 FROM profiles WHERE id=auth.uid() AND role IN('general_manager','admin','superadmin'))$$;
CREATE FUNCTION _expense_manager(uuid) RETURNS bool LANGUAGE sql AS $$SELECT true$$;
CREATE FUNCTION _push_who(p uuid) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER AS $$SELECT coalesce((SELECT name FROM profiles WHERE id=p),'')$$;
CREATE FUNCTION _push_finance() RETURNS uuid[] LANGUAGE sql AS $$SELECT ARRAY['${U.fin}'::uuid]$$;
CREATE TABLE pushes(users uuid[],title text,body text,url text);CREATE FUNCTION _push_send(p uuid[],t text,b text,u text,g text) RETURNS void LANGUAGE sql SECURITY DEFINER AS $$INSERT INTO pushes VALUES(p,t,b,u)$$;
CREATE TABLE orders(id uuid,staff_id uuid,amount numeric,currency text,status text,created_at timestamptz);
CREATE TABLE order_finance_refunds(id uuid,order_id uuid,project_id uuid,order_no text,customer_name text,store_id uuid,currency text DEFAULT 'MYR',reason text,due numeric,approved numeric,payee text,returned_note text,note text,status text,approved_at timestamptz,created_by uuid,created_at timestamptz);
CREATE TABLE finance_rules(id int PRIMARY KEY,refund_owner_over numeric);INSERT INTO finance_rules VALUES(1,5000);`);
await db.exec(read('payroll_migration.sql'));
// 审批脚本里只拿工资要用到的几段
const ra=read('refund_approval_migration.sql'),cut=(a,b)=>{const i=ra.indexOf(a);assert(i>=0,a);return ra.slice(i,ra.indexOf(b,i)+b.length);};
await db.exec(`CREATE TABLE renovation_expenses(id uuid,payee text,amount numeric,currency text,paid_on date,note text,project_id uuid,work_order_id uuid,order_id uuid,store_id uuid,created_by uuid,late_review text,status text,source text,spent_on date,orig_currency text,paid_account text);
CREATE TABLE order_payments(id uuid,order_id uuid,amount numeric,paid_at timestamptz,method text);CREATE TABLE order_logs(order_id uuid,status text,notes text,created_at timestamptz);CREATE FUNCTION _expense_where(uuid,uuid,uuid,uuid) RETURNS text LANGUAGE sql AS $$SELECT ''$$;
`+cut('ALTER TABLE public.payroll_runs ADD','approved_by uuid;')+cut('CREATE OR REPLACE FUNCTION public.approval_list()','END $$;')+cut('CREATE OR REPLACE FUNCTION public._approvals_waiting()','::int;\n$$;')+cut('CREATE OR REPLACE FUNCTION public._payroll_unapprove()','-- 收款有没有真的到银行').replace(/-- 收款.*$/,'')
+`CREATE FUNCTION _push_money(n numeric,c text) RETURNS text LANGUAGE sql AS $$SELECT n::text$$;CREATE FUNCTION _push_owners() RETURNS uuid[] LANGUAGE sql AS $$SELECT ARRAY['${U.boss}'::uuid]$$;
CREATE FUNCTION public.staff_today() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $f$ BEGIN RETURN jsonb_build_object(
  'refund_approve', public._approvals_waiting(),
  'x', 1); END $f$;
GRANT EXECUTE ON FUNCTION approval_list(),staff_today() TO authenticated;`);
// 「真正能动用的钱」用仓库最新那版
await db.exec(`CREATE TABLE customers(id uuid,name text);ALTER TABLE orders ADD order_no text,ADD customer_id uuid,ADD payment_status text,ADD store_id uuid;ALTER TABLE stores ADD is_entity bool DEFAULT false,ADD active bool DEFAULT true;
CREATE TABLE renovation_projects(id uuid,contract_no text,customer_name text,current_total numeric,state text,store_id uuid);CREATE TABLE renovation_payments(project_id uuid,kind text,amount numeric,paid_on date,voided_at timestamptz,reconcile_status text,method text);
CREATE TABLE order_finance_items(order_id uuid,kind text,amount numeric,currency text,paid_on date,voided_at timestamptz,reconcile_status text,payment_ids uuid[],method text);
CREATE TABLE company_ledger_entries(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),asset_id uuid,pair_key text DEFAULT '',entry_kind text DEFAULT 'unclassified',entry_date date,currency text DEFAULT 'MYR',account_name text DEFAULT 'UOB',direction text,amount numeric,status text DEFAULT 'confirmed',source_file text DEFAULT 'u.csv',stmt_keys text[] DEFAULT '{}',expense_id uuid,income_project_id uuid,income_order_id uuid);`);
await db.exec(read('finance_usable_cash_migration.sql')+read('store_cost_pct_migration.sql'));

return db;}

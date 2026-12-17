// 兼任店员：施工监理等勾了「店员」就有店员（L1）权限——能存云端报价、开单、看自己签的订单和整装单；
// 没勾的监理没有这些权限，主职位是店员的人不受影响。迁移可重复运行。
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const { PGlite } = await import(process.env.PGLITE_MODULE || '@electric-sql/pglite');
const db = new PGlite();
const U = { gm: '11111111-1111-4111-8111-111111111111', xia: '22222222-2222-4222-8222-222222222222', sup: '33333333-3333-4333-8333-333333333333' };
const S1 = 'aaaaaaaa-0000-4000-8000-000000000001', P1 = 'bbbbbbbb-0000-4000-8000-000000000001', O1 = 'cccccccc-0000-4000-8000-000000000001';
await db.exec(`
 CREATE ROLE authenticated; CREATE ROLE anon;
 CREATE SCHEMA auth; GRANT USAGE ON SCHEMA auth TO authenticated, anon;
 CREATE TABLE auth.users(id uuid PRIMARY KEY);
 CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
 CREATE SCHEMA storage; CREATE TABLE storage.buckets(id text PRIMARY KEY, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
 CREATE TABLE storage.objects(id uuid DEFAULT gen_random_uuid(), bucket_id text, name text); ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
 CREATE TABLE public.stores(id uuid PRIMARY KEY, name text, region text, active boolean DEFAULT true);
 CREATE TABLE public.profiles(id uuid PRIMARY KEY, role text NOT NULL CHECK (role IN ('staff','store_manager','regional_manager','general_manager','admin','superadmin','supervisor','finance','customer')), store_id uuid, region text, active boolean DEFAULT true, name text DEFAULT '', phone text);
 GRANT SELECT, UPDATE ON public.profiles TO authenticated; ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
 CREATE POLICY self_all ON public.profiles FOR ALL TO authenticated USING (true) WITH CHECK (true); -- 最坏情况：表权限放得很宽，靠触发器挡
 CREATE TABLE public.customers(id uuid PRIMARY KEY, name text, phone text, address text);
 CREATE TABLE public.suppliers(id uuid PRIMARY KEY, name text, user_id uuid);
 CREATE TABLE public.orders(id uuid PRIMARY KEY, order_no text, store_id uuid, customer_id uuid, staff_id uuid, supplier_id uuid, amount numeric, payment_status text, status text, description text, currency text DEFAULT 'MYR', created_at timestamptz DEFAULT now(), updated_at timestamptz DEFAULT now(), completed_at timestamptz);
 CREATE TABLE public.order_items(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), order_id uuid, supplier_id uuid);
 CREATE TABLE public.order_payments(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), order_id uuid, amount numeric, paid_at timestamptz);
 CREATE TABLE public.order_logs(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), order_id uuid, status text, operator_id uuid, notes text, created_at timestamptz DEFAULT now());
 CREATE TABLE public.renovation_projects(id uuid PRIMARY KEY, store_id uuid, created_by uuid, contract_no text, customer_name text, customer_phone text DEFAULT '', address text, state text, snapshot jsonb, current_total numeric, created_at timestamptz DEFAULT now(), updated_at timestamptz DEFAULT now());
 CREATE TABLE public.renovation_work_orders(id uuid PRIMARY KEY, project_id uuid, group_name text, line_ids jsonb, assignee text DEFAULT '', cancelled_at timestamptz);
 CREATE TABLE public.renovation_payments(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), project_id uuid, kind text, amount numeric, paid_on date, voided_at timestamptz);
 CREATE TABLE public.renovation_audit(id serial, project_id uuid, actor uuid, action text, payload jsonb, created_at timestamptz DEFAULT now());
 CREATE TABLE public.renovation_site_supervisors(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), project_id uuid, profile_id uuid, active boolean, kind text, name text DEFAULT '');
 CREATE TABLE public.renovation_site_entries(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), project_id uuid, supervisor_id uuid, kind text, on_date date, status text DEFAULT 'done');
 CREATE TABLE public.quote_shares(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), owner_id uuid, view_count int DEFAULT 0, created_at timestamptz DEFAULT now());
 CREATE TABLE public.quote_cloud_slots(owner_id uuid, slot int, updated_at timestamptz DEFAULT now());
`);
const read = f => readFile(new URL('../supabase/' + f, import.meta.url), 'utf8');
const orders = await read('renovation_orders_migration.sql'), vis = await read('order_visibility_migration.sql');
await db.exec(orders.slice(orders.indexOf('CREATE OR REPLACE FUNCTION public._reno_access'), orders.indexOf('ALTER TABLE public.renovation_projects ENABLE')));
await db.exec(vis.slice(vis.indexOf('CREATE OR REPLACE FUNCTION public._order_row_visible'), vis.indexOf('REVOKE ALL ON FUNCTION public._order_row_visible')));
await db.exec(await read('renovation_expenses_migration.sql'));
const sql = await read('staff_extra_roles_migration.sql'); await db.exec(sql); await db.exec(sql);
const mig = await read('staff_extra_staff_migration.sql'); await db.exec(mig); await db.exec(mig);
const O2 = 'cccccccc-0000-4000-8000-0000000000aa', P2 = 'bbbbbbbb-0000-4000-8000-0000000000aa';
await db.exec(`
 INSERT INTO stores VALUES ('${S1}','Austin','south',true);
 INSERT INTO profiles(id,role,store_id,name) VALUES ('${U.gm}','general_manager',NULL,'老板'),('${U.xia}','staff','${S1}','小霞'),('${U.sup}','supervisor','${S1}','Kah Loon');
 INSERT INTO orders(id,order_no,store_id,staff_id,amount,payment_status,status) VALUES ('${O2}','009-1','${S1}','${U.sup}',800,'unpaid','pending_payment');
 INSERT INTO renovation_projects(id,store_id,created_by,contract_no,customer_name,address,state,snapshot,current_total) VALUES ('${P2}','${S1}','${U.sup}','C-77','Lim','JB','draft','{}',0);
`);
const as = who => db.exec(`RESET ROLE; SET ROLE authenticated; SET request.jwt.claim.sub = '${who}';`);
const q1 = (sqlText) => db.query(sqlText).then(r => r.rows[0]);
const check = async who => { await as(who); const r = await q1(`SELECT auth_user_level() lvl, _order_row_visible('${O2}','${S1}','${U.sup}',NULL,'pending_payment') ord, _reno_access('${S1}','${U.sup}') reno, _reno_access('${S1}','${U.sup}',true) mgr`); await db.exec('RESET ROLE'); return r; };

await assert.rejects(db.query(`UPDATE profiles SET extra_roles='{admin}' WHERE id='${U.sup}'`), /extra_roles_check/, '兼任只能是店员、财务、监理');
// 没勾店员：监理只有工地权限，报价器存云端（L1）、自己的订单、整装单都不行
assert.deepEqual(await check(U.sup), { lvl: 0, ord: false, reno: false, mgr: false });
// 员工不能给自己加「店员」
await as(U.sup); await assert.rejects(db.query(`UPDATE profiles SET extra_roles='{staff}' WHERE id='${U.sup}'`), /只有总经理/); await db.exec('RESET ROLE');
// 总经理给他勾上店员
await as(U.gm); await db.query(`UPDATE profiles SET extra_roles='{staff}' WHERE id='${U.sup}'`); await db.exec('RESET ROLE');
const on = await check(U.sup);
assert.equal(on.lvl, 1, '兼任店员 = L1，报价器云端、图片、发客户链接都按 L1 放行');
assert.equal(on.ord, true, '能看自己签的订单'); assert.equal(on.reno, true, '能看自己建的整装单');
assert.equal(on.mgr, false, '只是店员，不给店长级操作');
// 主职位是店员的人不变
await as(U.xia); assert.equal((await q1('SELECT auth_user_level() lvl')).lvl, 1); await db.exec('RESET ROLE');
// 取消勾选就收回
await as(U.gm); await db.query(`UPDATE profiles SET extra_roles='{}' WHERE id='${U.sup}'`); await db.exec('RESET ROLE');
assert.deepEqual(await check(U.sup), { lvl: 0, ord: false, reno: false, mgr: false });
console.log('staff extra staff: tick 店员 gives L1 quote/order access, untick removes it, rerun-safe passed');

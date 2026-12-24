// 收款后补录加钱：已收的期数不变，加的钱平均分到还没收的几期；每期应收加已收必须等于订单金额，
// 否则客户会多付或少付。付款链接的金额由 _order_payment_quote 决定，所以直接验它。
import fs from 'node:fs';import assert from 'node:assert/strict';
const {PGlite}=await import(process.env.RENO_PGLITE_MODULE||'@electric-sql/pglite');const db=new PGlite();let checks=0;
const eq=(a,b,m)=>{assert.deepEqual(a,b,m);checks++;};
const U='20000000-0000-4000-8000-000000000001';
await db.exec(`CREATE ROLE anon;CREATE ROLE authenticated;CREATE SCHEMA auth;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$SELECT '${U}'::uuid$$;
CREATE TABLE profiles(id uuid PRIMARY KEY,role text,name text);INSERT INTO profiles VALUES('${U}','store_manager','Amy');
CREATE TABLE orders(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),order_no text,amount numeric,status text,payment_status text,currency text DEFAULT 'MYR',installments int,pay_splits jsonb,draft_pending bool DEFAULT false,hitpay_status text);
CREATE TABLE order_logs(order_id uuid,status text NOT NULL,operator_id uuid,operator_role text NOT NULL,operator_name text,notes text);
CREATE TABLE order_payments(order_id uuid,seq int,pct numeric,amount numeric,method text,verified_at timestamptz);
CREATE FUNCTION _order_hold_deadline(uuid) RETURNS timestamptz LANGUAGE sql AS $$SELECT now()+interval '1 day'$$;
GRANT SELECT,INSERT,UPDATE ON orders,order_payments TO authenticated;GRANT USAGE ON SCHEMA auth TO authenticated;`);
const sql=fs.readFileSync('supabase/order_addon_spread_migration.sql','utf8');await db.exec(sql);await db.exec(sql);
const mk=async(amount,splits,status='paid')=>(await db.query(`INSERT INTO orders(order_no,amount,status,payment_status,installments,pay_splits) VALUES('T',$1,$2,'partial',$3,$4) RETURNING id`,[amount,status,splits.length,JSON.stringify(splits)])).rows[0].id;
const quote=async id=>(await db.query('SELECT _order_payment_quote($1) v',[id])).rows[0].v;
const pay=async(id,seq,pct,amount)=>db.query(`INSERT INTO order_payments VALUES($1,$2,$3,$4,'transfer',now())`,[id,seq,pct,amount]);
const raise=async(id,amount)=>{await db.exec('SET ROLE authenticated');await db.query('UPDATE orders SET amount=$2 WHERE id=$1',[id,amount]);await db.exec('RESET ROLE');};
const get=async id=>(await db.query('SELECT amount::float a,pay_adjust j FROM orders WHERE id=$1',[id])).rows[0];
const settle=async id=>{const out=[];for(let q=await quote(id);q.payable;q=await quote(id)){out.push(Number(q.amount));await pay(id,q.seq,q.pct,q.amount);}
 const s=(await db.query('SELECT sum(amount)::float s FROM order_payments WHERE order_id=$1',[id])).rows[0].s;eq(s,(await get(id)).a,'全部收完等于订单金额');return out;};

let id=await mk(39000.30,[20,30,30,20]);await pay(id,1,20,7800.06);await raise(id,45000.30);
eq((await get(id)).j,[0,2000,2000,2000],'6000 平均分到后面三期');
eq((await db.query('SELECT notes FROM order_logs WHERE order_id=$1',[id])).rows.map(r=>r.notes),['订单金额 39000.30 → 45000.30，加的 6000.00 平均分到还没收的第 2、3、4 期'],'留日志');
eq(await settle(id),[13700.09,13700.09,9800.06],'每期各加 2000');

id=await mk(39000.30,[20,30,30,20]);await pay(id,1,20,7800.06);await raise(id,45000.30);await pay(id,2,30,13700.09);await raise(id,45100.35);
eq((await get(id)).j,[0,2000,2050.03,2050.02],'再补录：只分到剩下的第 3、4 期，分不尽的放最后一期');
eq(await settle(id),[13750.12,9850.08],'第二次补录后的金额');

id=await mk(1000,[50,50],'pending_payment');await raise(id,1200);eq((await get(id)).j,null,'还没收款：照旧按百分比');eq(Number((await quote(id)).amount),600,'首期跟着变');
id=await mk(1000,[50,50]);await pay(id,1,50,500);await raise(id,900);eq((await get(id)).j,null,'金额调低不分摊');eq(Number((await quote(id)).amount),400,'剩下的在最后一期');
id=await mk(1000,[50,50],'draft');await pay(id,1,50,500);await raise(id,1200);eq((await get(id)).j,null,'草稿不分摊');
id=await mk(1000,[30,30,40]);await pay(id,1,30,300);await db.exec(`SET ROLE authenticated;UPDATE orders SET pay_adjust='[0,-300,0]' WHERE id='${id}';RESET ROLE`);
eq((await get(id)).j,null,'网页不能自己改每期加多少');eq(Number((await quote(id)).amount),300,'付款金额没被改');
console.log(`PASS ${checks} addon spread checks`);

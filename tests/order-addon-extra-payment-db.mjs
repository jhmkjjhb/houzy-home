// 全部收齐后才补录加钱：必须多出一期收这笔钱，否则系统当成已付清，客户付不了；
// 补录款没收前不能变回已结清，也不能发货；收了之后各期加起来等于订单金额。
import fs from 'node:fs';import assert from 'node:assert/strict';
const {PGlite}=await import(process.env.RENO_PGLITE_MODULE||'@electric-sql/pglite');const db=new PGlite();let checks=0;
const eq=(a,b,m)=>{assert.deepEqual(a,b,m);checks++;};
const U='20000000-0000-4000-8000-000000000001';
const stages=fs.readFileSync('supabase/order_pay_stages_migration.sql','utf8');
const fn=n=>{const i=stages.indexOf('CREATE OR REPLACE FUNCTION public.'+n+'(');assert(i>=0,n);return stages.slice(i,stages.indexOf('END $$;',i)+7);};
await db.exec(`CREATE ROLE anon;CREATE ROLE authenticated;CREATE ROLE service_role;CREATE SCHEMA auth;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$SELECT '${U}'::uuid$$;
CREATE TABLE profiles(id uuid PRIMARY KEY,role text,name text);INSERT INTO profiles VALUES('${U}','store_manager','Amy');
CREATE FUNCTION auth_user_level() RETURNS int LANGUAGE sql AS $$SELECT 2$$;
CREATE TABLE orders(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),order_no text,amount numeric,status text,payment_status text,currency text DEFAULT 'MYR',
 installments int DEFAULT 1 CONSTRAINT orders_installments_check CHECK(installments BETWEEN 1 AND 5),pay_splits jsonb,pay_stages jsonb,pay_stage_waivers jsonb NOT NULL DEFAULT '{}',needs_install bool DEFAULT true,
 draft_pending bool DEFAULT false,hitpay_status text,hitpay_payment_id text,hitpay_paid_at timestamptz,hitpay_amount numeric,updated_at timestamptz);
CREATE TABLE order_logs(order_id uuid,status text NOT NULL,operator_id uuid,operator_role text NOT NULL,operator_name text,notes text);
CREATE TABLE order_payments(order_id uuid,seq int CONSTRAINT order_payments_seq_check CHECK(seq BETWEEN 1 AND 5),pct int CONSTRAINT order_payments_pct_check CHECK(pct BETWEEN 1 AND 100),amount numeric,method text,paid_at timestamptz,verified_at timestamptz);
CREATE TABLE order_payment_links(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),order_id uuid,seq int,amount numeric,payment_request_id text,status text DEFAULT 'open',paid_amount numeric,paid_at timestamptz);
CREATE FUNCTION _order_hold_deadline(uuid) RETURNS timestamptz LANGUAGE sql AS $$SELECT now()+interval '1 day'$$;
CREATE FUNCTION _hitpay_log(uuid,text,text) RETURNS void LANGUAGE sql AS $$INSERT INTO order_logs(order_id,status,operator_role,notes) VALUES($1,$2,'system',$3)$$;
${fn('_order_splits')}${fn('_pay_stages_ok')}${fn('_raise_pay_stage')}
GRANT SELECT,INSERT,UPDATE ON orders,order_payments TO authenticated;GRANT USAGE ON SCHEMA auth TO authenticated;`);
await db.exec(fs.readFileSync('supabase/order_addon_spread_migration.sql','utf8'));
const sql=fs.readFileSync('supabase/order_addon_extra_payment_migration.sql','utf8');await db.exec(sql);await db.exec(sql);
await db.exec(`${fn('_guard_order_pay_stage')};CREATE TRIGGER trg_guard_order_pay_stage BEFORE INSERT OR UPDATE ON orders FOR EACH ROW EXECUTE FUNCTION _guard_order_pay_stage();`);
const one=async(q,p)=>(await db.query(q,p)).rows[0];
const mk=async(amount,splits,o={})=>{const id=(await one(`INSERT INTO orders(order_no,amount,status,payment_status,installments,pay_splits,pay_stages,hitpay_status) VALUES('T',$1,$2,$3,$4,$5,$6,$7) RETURNING id`,
 [amount,o.status||'paid',o.ps||'paid',splits?.length||1,splits&&JSON.stringify(splits),o.stages?JSON.stringify(o.stages):null,o.hp||null])).id;
 let sum=0;const s=splits||[100];for(let i=0;i<(o.paid??s.length);i++){const a=i===s.length-1?amount-sum:amount*s[i]/100;sum+=a;await pay(id,i+1,s[i],a);}return id;};
const pay=(id,seq,pct,a,m='transfer',v=true)=>db.query(`INSERT INTO order_payments VALUES($1,$2,$3,$4,$5,now(),CASE WHEN $6::bool THEN now() END)`,[id,seq,pct,a,m,v]);
const staff=async(q,p)=>{await db.exec('SET ROLE authenticated');try{return await db.query(q,p);}finally{await db.exec('RESET ROLE');}};
const raise=(id,a)=>staff(`UPDATE orders SET amount=$2,payment_status=CASE WHEN payment_status='paid' THEN 'partial' ELSE payment_status END WHERE id=$1`,[id,a]);
const quote=async id=>(await one('SELECT _order_payment_quote($1) v',[id])).v;
const get=id=>one('SELECT amount::float a,installments n,pay_splits s,pay_stages g,pay_adjust j,payment_status ps,hitpay_status hp FROM orders WHERE id=$1',[id]);
const extra=async id=>(await one('SELECT _order_extra_due($1) v',[id])).v;
let r=0;const hitpay=async id=>{const q=await quote(id),rq='r'+(++r);await db.query('INSERT INTO order_payment_links(order_id,seq,amount,payment_request_id) VALUES($1,$2,$3,$4)',[id,q.seq,q.amount,rq]);return (await one('SELECT hitpay_record_payment($1,NULL,$2) v',[rq,q.amount])).v;};
const total=async id=>(await one('SELECT sum(amount)::float s FROM order_payments WHERE order_id=$1',[id])).s;

// 两期都收齐，再加 6000
let id=await mk(10000,[50,50],{stages:[null,'before_ship'],hp:'completed'});await raise(id,16000);let o=await get(id);
eq([o.n,o.s,o.g,o.j,o.ps,o.hp],[3,[50,50,0],[null,'before_ship','before_ship'],[0,0,6000],'partial','partial'],'多一期补录款，前面不变');
let q=await quote(id);eq([q.payable,q.seq,Number(q.pct),Number(q.amount)],[true,3,0,6000],'付款链接收 6000，不是「已付清」');eq(await extra(id),true,'补录款还没收');
await assert.rejects(()=>staff(`UPDATE orders SET status='shipped' WHERE id=$1`,[id]),/第 3 期款还没付清/);checks++;
await raise(id,16500);eq((await get(id)).j,[0,0,6500],'没收前再补录：加进同一期');eq((await get(id)).n,3,'不多开一期');
eq((await hitpay(id)).fully_paid,true,'收到补录款才算付清');o=await get(id);eq([o.ps,o.hp,await total(id)],['paid','completed',16500],'各期加起来等于订单金额');
await staff(`UPDATE orders SET status='shipped' WHERE id=$1`,[id]);checks++;
await raise(id,16800);o=await get(id);eq([o.n,o.s,o.g.at(-1),Number((await quote(id)).amount)],[4,[50,50,0,0],'on_arrival',300],'收了再补录：再多一期；已发货的改成安装前收');
await assert.rejects(()=>staff(`UPDATE orders SET status='installing' WHERE id=$1`,[id]),/第 4 期款还没付清/);checks++;
// 现金没核对不算收到
await pay(id,4,0,300,'cash',false);eq(await extra(id),true,'现金没核对，补录款还算没收');await db.query(`UPDATE order_payments SET verified_at=now() WHERE order_id=$1`,[id]);eq(await extra(id),false,'核对后才算');
// 一次付清（没有存分期）
id=await mk(1000,null);await raise(id,1200);o=await get(id);eq([o.n,o.s,o.j,Number((await quote(id)).amount)],[2,[100,0],[0,200],200],'全款单也会多一期');
// 五期单可以有第 6 期
id=await mk(1000,[30,20,20,20,10]);await raise(id,1100);eq((await get(id)).n,6,'5 期单加补录款');eq((await hitpay(id)).fully_paid,true,'第 6 期收得到');
// 补录错了又删掉
id=await mk(1000,[50,50],{stages:[null,'on_arrival']});await raise(id,1300);await staff('UPDATE orders SET amount=1000 WHERE id=$1',[id]);o=await get(id);eq([o.n,o.s,o.g,o.ps],[2,[50,50],[null,'on_arrival'],'paid'],'金额调回，补录款拿掉，恢复结清');
// 完成的单不加；还有没收的期数照旧平均分；分期没存好的单不当成收齐
id=await mk(1000,[50,50],{status:'completed'});await raise(id,1300);eq((await get(id)).n,2,'已完成的单不加');
id=await mk(39000.30,[20,30,30,20],{paid:1,ps:'partial'});await raise(id,45000.30);o=await get(id);eq([o.n,o.j,Number((await quote(id)).amount)],[4,[0,2000,2000,2000],13700.09],'没收齐的照旧平均分');
id=await mk(1000,null,{paid:0,ps:'partial'});await pay(id,1,50,500);await raise(id,1300);eq((await get(id)).n,1,'只收了一半的不算收齐');
console.log(`PASS ${checks} extra payment checks`);

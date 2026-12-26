// 实收金额和应收不一样：每种情况下各期实收 + 还欠都要等于订单金额，付款链接的应收也要跟着变；
// 店员、越期、超额、旧金额、没写原因都不能记。
import fs from 'node:fs';import assert from 'node:assert/strict';
const {PGlite}=await import(process.env.RENO_PGLITE_MODULE||'@electric-sql/pglite');const db=new PGlite();let checks=0;
const eq=(a,b,m)=>{assert.deepEqual(a,b,m);checks++;};
const U='20000000-0000-4000-8000-000000000001';
const stages=fs.readFileSync('supabase/order_pay_stages_migration.sql','utf8');
const fn=n=>{const i=stages.indexOf('CREATE OR REPLACE FUNCTION public.'+n+'(');assert(i>=0,n);return stages.slice(i,stages.indexOf('END $$;',i)+7);};
await db.exec(`CREATE ROLE anon;CREATE ROLE authenticated;CREATE ROLE service_role;CREATE SCHEMA auth;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$SELECT '${U}'::uuid$$;
CREATE TABLE profiles(id uuid PRIMARY KEY,role text,name text,active bool DEFAULT true);INSERT INTO profiles VALUES('${U}','store_manager','Amy');
CREATE FUNCTION _order_visible(uuid) RETURNS bool LANGUAGE sql AS $$SELECT current_setting('t.hide',true) IS DISTINCT FROM 'on'$$;
CREATE FUNCTION auth_user_level() RETURNS int LANGUAGE sql AS $$SELECT 2$$;
CREATE TABLE orders(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),order_no text,amount numeric,status text,payment_status text,currency text DEFAULT 'MYR',
 installments int DEFAULT 1 CONSTRAINT orders_installments_check CHECK(installments BETWEEN 1 AND 5),pay_splits jsonb,pay_stages jsonb,pay_stage_waivers jsonb NOT NULL DEFAULT '{}',needs_install bool DEFAULT true,
 draft_pending bool DEFAULT false,hitpay_status text,hitpay_payment_id text,hitpay_paid_at timestamptz,hitpay_amount numeric,updated_at timestamptz);
CREATE TABLE order_logs(order_id uuid,status text NOT NULL,operator_id uuid,operator_role text NOT NULL,operator_name text,notes text);
CREATE TABLE order_payments(order_id uuid,seq int CONSTRAINT order_payments_seq_check CHECK(seq BETWEEN 1 AND 5),pct int CONSTRAINT order_payments_pct_check CHECK(pct BETWEEN 1 AND 100),amount numeric,method text,paid_at timestamptz,verified_at timestamptz,recorded_by uuid,verified_by uuid,UNIQUE(order_id,seq));
CREATE TABLE order_payment_links(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),order_id uuid,seq int,amount numeric,payment_request_id text,status text DEFAULT 'open',paid_amount numeric,paid_at timestamptz);
CREATE FUNCTION _order_hold_deadline(uuid) RETURNS timestamptz LANGUAGE sql AS $$SELECT now()+interval '1 day'$$;
CREATE FUNCTION _hitpay_log(uuid,text,text) RETURNS void LANGUAGE sql AS $$INSERT INTO order_logs(order_id,status,operator_role,notes) VALUES($1,$2,'system',$3)$$;
${fn('_order_splits')}${fn('_pay_stages_ok')}${fn('_raise_pay_stage')}${fn('_pay_plan_actor')}
GRANT SELECT,INSERT,UPDATE ON orders,order_payments TO authenticated;GRANT USAGE ON SCHEMA auth TO authenticated;`);
await db.exec(fs.readFileSync('supabase/order_addon_spread_migration.sql','utf8'));
const sql=fs.readFileSync('supabase/order_addon_extra_payment_migration.sql','utf8');await db.exec(sql);await db.exec(sql);
await db.exec(`${fn('_guard_order_pay_stage')};CREATE TRIGGER trg_guard_order_pay_stage BEFORE INSERT OR UPDATE ON orders FOR EACH ROW EXECUTE FUNCTION _guard_order_pay_stage();`);
const act=fs.readFileSync('supabase/order_record_payment_actual_migration.sql','utf8');await db.exec(act);await db.exec(act);
const one=async(q,p)=>(await db.query(q,p)).rows[0];
const mk=async(amount,splits,o={})=>{const id=(await one(`INSERT INTO orders(order_no,amount,status,payment_status,installments,pay_splits,pay_stages,hitpay_status) VALUES('T',$1,$2,$3,$4,$5,$6,$7) RETURNING id`,
 [amount,o.status||'paid',o.ps||'paid',splits?.length||1,splits&&JSON.stringify(splits),o.stages?JSON.stringify(o.stages):null,o.hp||null])).id;
 let sum=0;const s=splits||[100];for(let i=0;i<(o.paid??s.length);i++){const a=i===s.length-1?amount-sum:amount*s[i]/100;sum+=a;await pay(id,i+1,s[i],a);}return id;};
const pay=(id,seq,pct,a,m='transfer',v=true)=>db.query(`INSERT INTO order_payments(order_id,seq,pct,amount,method,paid_at,verified_at) VALUES($1,$2,$3,$4,$5,now(),CASE WHEN $6::bool THEN now() END)`,[id,seq,pct,a,m,v]);
const staff=async(q,p)=>{await db.exec('SET ROLE authenticated');try{return await db.query(q,p);}finally{await db.exec('RESET ROLE');}};
const raise=(id,a)=>staff(`UPDATE orders SET amount=$2,payment_status=CASE WHEN payment_status='paid' THEN 'partial' ELSE payment_status END WHERE id=$1`,[id,a]);
const quote=async id=>(await one('SELECT _order_payment_quote($1) v',[id])).v;
const get=id=>one('SELECT amount::float a,installments n,pay_splits s,pay_stages g,pay_adjust j,payment_status ps,hitpay_status hp FROM orders WHERE id=$1',[id]);
const extra=async id=>(await one('SELECT _order_extra_due($1) v',[id])).v;
let r=0;const hitpay=async id=>{const q=await quote(id),rq='r'+(++r);await db.query('INSERT INTO order_payment_links(order_id,seq,amount,payment_request_id) VALUES($1,$2,$3,$4)',[id,q.seq,q.amount,rq]);return (await one('SELECT hitpay_record_payment($1,NULL,$2) v',[rq,q.amount])).v;};
const total=async id=>(await one('SELECT sum(amount)::float s FROM order_payments WHERE order_id=$1',[id])).s;

const rec=async(id,seq,due,a,o={})=>(await staff('SELECT order_record_payment($1,$2,$3,$4,$5,$6,$7,$8,$9) v',[id,seq,due,a,o.m||'transfer',o.on||null,o.ref||null,'why' in o?o.why:'客户先付这些',!!o.dup])).rows[0].v;
const paid=async id=>(await db.query('SELECT seq,amount::float a FROM order_payments WHERE order_id=$1 ORDER BY seq',[id])).rows.map(r=>[r.seq,r.a]);
const due=async id=>{const q=await quote(id);return q.payable?[q.seq,Number(q.amount)]:q.reason;};
const S3=[null,'before_ship','on_arrival'];

// 少付：第 2 期应收 4000 只付 2500，第 3 期变 4500
let id=await mk(10000,[30,40,30],{paid:1,ps:'partial',stages:S3});
await rec(id,2,4000,2500);eq([await paid(id),await due(id)],[[[1,3000],[2,2500]],[3,4500]],'少的转到第 3 期');
await rec(id,3,4500,4500);eq([await total(id),(await get(id)).n],[10000,3],'收齐等于订单金额，不多一期');
// 少付后面还有几期：平均分，除不尽的分也不丢
id=await mk(10000,[20,30,30,20],{paid:0,ps:'unpaid'});await rec(id,1,2000,1000);
eq([await due(id),(await get(id)).j],[[2,3333.33],[-1000,333.33,333.33,333.34]],'平均加到后面三期');
await rec(id,2,3333.33,3333.33);await rec(id,3,3333.33,3333.33);eq(await due(id),[4,2333.34],'最后一期收剩下的');await rec(id,4,2333.34,2333.34);eq(await total(id),10000);
// 补录过的单也照样
id=await mk(10000,[50,30,20],{paid:1,ps:'partial'});await raise(id,11000);eq(await due(id),[2,3500]);await rec(id,2,3500,3000);eq(await due(id),[3,3000],'含补录 500 + 少收 500');
// 最后一期少付：多一期余款；没收不能发货、不能算付清
id=await mk(10000,[50,50],{paid:1,ps:'partial',stages:[null,'before_ship']});let r1=await rec(id,2,5000,4200);let o=await get(id);
eq([r1.extra_stage,o.n,o.s,o.g,o.ps,await due(id),await extra(id)],[true,3,[50,50,0],[null,'before_ship','before_ship'],'partial',[3,800],true],'多一期余款 800');
await assert.rejects(()=>staff(`UPDATE orders SET status='shipped' WHERE id=$1`,[id]),/第 3 期款还没付清/);checks++;
await rec(id,3,800,300);eq([(await get(id)).n,await due(id)],[4,[4,500]],'余款再少付，再多一期');await rec(id,4,500,500);eq([await total(id),await due(id),await extra(id)],[10000,'paid',false]);
await staff(`UPDATE orders SET status='shipped' WHERE id=$1`,[id]);checks++;
// 余款不收了：把订单金额调低就结清
id=await mk(10000,[50,50],{paid:1,ps:'partial'});await rec(id,2,5000,4990);await staff('UPDATE orders SET amount=9990 WHERE id=$1',[id]);o=await get(id);eq([o.n,o.ps],[2,'paid'],'零头不收，调低金额后结清');
// 余款的收款时间不能早过最后一期；全款单也可以少付
id=await mk(10000,[50,40,10],{paid:2,ps:'partial',stages:[null,'before_ship','on_completion']});await rec(id,3,1000,900);eq((await get(id)).g.at(-1),'on_completion');
id=await mk(1000,null,{paid:0,ps:'unpaid',status:'pending_payment'});await rec(id,1,1000,900);o=await get(id);eq([o.s,o.g,await due(id)],[[100,0],[null,'before_ship'],[2,100]]);
id=await mk(1000,null,{paid:0,ps:'partial',status:'installing'});await rec(id,1,1000,900);eq((await get(id)).g,[null,'on_arrival'],'第 2 期最晚只能到货时收');
// 多付：先抵下一期；抵满就连下一期一起收；一次付清
id=await mk(10000,[30,40,30],{paid:0,ps:'unpaid'});await rec(id,1,3000,3500);eq([await paid(id),await due(id)],[[[1,3500]],[2,3500]],'多付 500 抵第 2 期');
await rec(id,2,3500,4000);eq(await due(id),[3,2500],'再多付 500 抵最后一期');await rec(id,3,2500,2500);eq(await total(id),10000);
id=await mk(10000,[30,40,30],{paid:0,ps:'unpaid'});r1=await rec(id,1,3000,7000);eq([r1.covered,await paid(id),await due(id)],[[1,2],[[1,3000],[2,4000]],[3,3000]],'刚好两期');
id=await mk(10000,[30,40,30],{paid:0,ps:'unpaid'});r1=await rec(id,1,3000,8000);eq([await paid(id),await due(id)],[[[1,3000],[2,5000]],[3,2000]],'两期多 1000');
id=await mk(10000,[30,40,30],{paid:0,ps:'unpaid'});await rec(id,1,3000,10000);eq([await paid(id),await due(id)],[[[1,3000],[2,4000],[3,3000]],'paid'],'一次付清');
id=await mk(39000.30,[20,30,30,20],{paid:1,ps:'partial'});await rec(id,2,11700.09,25000.01);eq([await total(id),await due(id)],[32800.07,[4,6200.23]],'有分的金额也对');
// 不该收的
id=await mk(10000,[30,40,30],{paid:1,ps:'partial'});
for(const [a,re] of [[[id,2,4000,7000.01],/超过整张单还欠的 7000/],[[id,3,3000,3000],/请先收第 2 期/],[[id,2,4100,4100],/已经变成 4000.00/],[[id,2,4000,3000,{why:'  '}],/请写原因/],[[id,2,4000,0],/实收金额不正确/],[[id,2,4000,-5],/实收金额不正确/],[[id,2,4000,4000,{m:'hitpay'}],/请选付款方式/],[[id,2,4000,4000,{on:'2099-01-01'}],/不能是将来/]]){await assert.rejects(()=>rec(...a),re);checks++;}
eq(await paid(id),[[1,3000]],'失败的都没有留下记录');
await db.exec("SET t.hide='on'");await assert.rejects(()=>rec(id,2,4000,4000),/店长及以上/);checks++;await db.exec("SET t.hide='off'");
await db.exec('CREATE OR REPLACE FUNCTION auth_user_level() RETURNS int LANGUAGE sql AS $$SELECT 1$$');await assert.rejects(()=>rec(id,2,4000,4000),/店长及以上/,'店员不能收款');checks++;await db.exec('CREATE OR REPLACE FUNCTION auth_user_level() RETURNS int LANGUAGE sql AS $$SELECT 2$$');
// 日期、参考号、旧链接、现金
await db.query("INSERT INTO order_payment_links(order_id,seq,amount,payment_request_id) VALUES($1,2,4000,'old')",[id]);
await rec(id,2,4000,4000,{on:'2026-12-01',ref:'MBB123',why:null});let p=await one("SELECT reference,(paid_at AT TIME ZONE 'Asia/Kuala_Lumpur')::date::text d,verified_at IS NOT NULL v FROM order_payments WHERE order_id=$1 AND seq=2",[id]);
eq(p,{reference:'MBB123',d:'2026-12-01',v:true});eq((await one("SELECT status FROM order_payment_links WHERE payment_request_id='old'")).status,'superseded','旧付款链接作废');
eq(await rec(id,3,3000,3000,{ref:'mbb123'}),{ok:false,duplicate_reference:true},'同一张截图先提醒');eq((await paid(id)).length,2);
await rec(id,3,3000,2000,{ref:'mbb123',dup:true,m:'cash'});eq([(await one('SELECT verified_at v FROM order_payments WHERE order_id=$1 AND seq=3',[id])).v,(await quote(id)).reason],[null,'pending_verify'],'现金等店长核对');
const log=(await one("SELECT notes FROM order_logs WHERE order_id=$1 AND notes LIKE '确认收款 2000%'",[id])).notes;eq(/应收 3000\.00.*少收 1000\.00 另立一期余款；原因：客户先付这些；参考号 mbb123/.test(log),true,log);
// —— 同一张付款截图不能入账两次：同一张图、同一参考号（写法不同也认）、整装单互查；真的是另一笔要能放行
await db.exec(`CREATE FUNCTION _is_finance() RETURNS bool LANGUAGE sql AS $$SELECT true$$;CREATE TABLE renovation_projects(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),contract_no text);CREATE TABLE renovation_payments(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),project_id uuid,kind text,amount numeric,paid_on date,reference text,voided_at timestamptz);CREATE TABLE company_ledger_entries(account_name text);INSERT INTO company_ledger_entries VALUES('UOB 2263089059 HOUZY');SET check_function_bodies=off;ALTER TABLE order_payments ADD IF NOT EXISTS created_at timestamptz DEFAULT now()`);
const slipSql=fs.readFileSync('supabase/payment_slip_duplicate_migration.sql','utf8');await db.exec(slipSql);await db.exec(slipSql);
const H='a'.repeat(64),H2='b'.repeat(64),sr=async(id,seq,a,o={})=>(await staff('SELECT order_record_payment($1,$2,$3,$3,$4,$5,$6,NULL,$7,$8) v',[id,seq,a,o.m||'transfer',o.on||null,o.ref||null,!!o.dup,o.h||null])).rows[0].v;
const two=()=>mk(1000,[50,50],{paid:0,ps:'pending',stages:null});let s1=await two(),s2=await two();
eq((await sr(s1,1,500,{h:H,ref:'MBB 2612-778899'})).ok,true,'第一次照常');
let dd=await sr(s2,1,500,{h:H});eq([dd.ok,/同一张付款截图.*订单 T（500\.00）/.test(dd.where)],[false,true],'同一张图，AI 没读到参考号也拦：'+dd.where);eq((await paid(s2)).length,0,'没有记进去');
eq(/同一个参考号/.test((await sr(s2,1,500,{h:H2,ref:'mbb2612778899'})).where),true,'空格横线大小写不同');eq(/同一个参考号/.test((await sr(s2,1,500,{h:H2,ref:'DuitNow 2612778890 20261220'})).where),false,'不同的号不误拦');
eq((await paid(s2)).length,1,'上一笔已经照常记了');
let s3=await two();eq((await sr(s3,1,500,{h:H,dup:true})).ok,true,'确定是另一笔，放行');
let s4=await two();await db.exec(`INSERT INTO renovation_projects(contract_no) VALUES('HZ-9');INSERT INTO renovation_payments(project_id,kind,amount,paid_on,reference) SELECT id,'receipt',500,'2026-12-20','FT-88776655 JALAN' FROM renovation_projects`);
eq(/整装单 HZ-9/.test((await sr(s4,1,500,{ref:'FT88776655'})).where),true,'整装单记过的也认得');await db.exec(`UPDATE renovation_payments SET voided_at=now()`);eq((await sr(s4,1,500,{ref:'FT88776655'})).ok,true,'作废的不算');
eq(/同一天已经记过/.test((await sr(s4,2,500,{})).where),true,'同单同天同金额、没有参考号：先问');eq((await sr(s4,2,500,{ref:'OTHER123456'})).ok,true,'参考号不同就是另一笔');
for(const [a,b] of [['TT A1 26122026','TT B2 26122026'],['IBG 2263089059 a1','IBG 2263089059 b2'],['Tan 0123456789','Lim 0123456789'],['deposit','Deposit'],['首期 20261220','二期 20261220']]){const x=await two(),y=await two();await sr(x,1,500,{ref:a});eq((await sr(y,1,500,{ref:b})).ok,true,'不是参考号的字不误报：'+b);}
let s5=await two();await sr(s5,1,500,{m:'cash'});eq((await sr(s5,2,500,{m:'cash'})).ok,true,'现金没有截图，照旧');
eq(/同一张付款截图/.test((await staff('SELECT payment_slip_check($1,$2,NULL,500,NULL) v',[s5,H])).rows[0].v),true,'AI 读完马上提醒');
await db.exec('SET ROLE authenticated');for(const q of ['SELECT * FROM payment_slips',"SELECT _payment_slip_dup(NULL,NULL,NULL,1,NULL)"]){let e=null;try{await db.query(q);}catch(x){e=x.message;}eq(/permission denied/.test(e||''),true,'内部表和函数不开放');}await db.exec('RESET ROLE');
console.log(`PASS ${checks} actual payment checks`);

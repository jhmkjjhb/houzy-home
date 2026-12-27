// 商品单收款和整装一样：期数和每期应收不变，一期可以分几次收，收满才算收齐；多收的自动补到下一期。
// 不管怎么分次，各期实收 + 还差 = 订单金额；没收齐不能放行发货，也不能被当成没付款自动取消。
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
// 截图防重复那版的收款函数、挂单到期、改分期，和线上一样的顺序装上去；最后装这次的
await db.exec(`ALTER TABLE orders ADD IF NOT EXISTS deadline_at timestamptz;CREATE TABLE IF NOT EXISTS company_ledger_entries(account_name text);SET check_function_bodies=off;ALTER TABLE renovation_payments ADD IF NOT EXISTS reference text;ALTER TABLE order_payments ADD IF NOT EXISTS created_at timestamptz DEFAULT now(),ADD IF NOT EXISTS notes text;`);
await db.exec(read('payment_slip_duplicate_migration.sql'));
const top=read('order_payment_topup_migration.sql');await db.exec(top);await db.exec(top);
await db.exec(`${fn('_guard_order_pay_stage')};DROP TRIGGER IF EXISTS trg_guard_order_pay_stage ON orders;CREATE TRIGGER trg_guard_order_pay_stage BEFORE INSERT OR UPDATE ON orders FOR EACH ROW EXECUTE FUNCTION _guard_order_pay_stage()`);
const S4=[null,'before_ship','on_arrival','on_completion'];
const mks=async(a,s,g,st='paid')=>{const id=await mk(a,s,{status:st});if(g)await db.query(`UPDATE orders SET pay_stages=$2 WHERE id=$1`,[id,JSON.stringify(g)]);return id;};
const pays=async id=>(await db.query('SELECT seq,pct,amount::float a,partial p FROM order_payments WHERE order_id=$1 ORDER BY seq,created_at,partial DESC',[id])).rows.map(r=>[r.seq,r.pct,r.a,r.p]);
const quote=async id=>(await one('SELECT _order_payment_quote($1) v',[id])).v;
const due=async id=>{const q=await quote(id);return q.payable?[q.seq,Number(q.amount)]:q.reason;};
const plan=async id=>(await one('SELECT _order_finance_plan(o) v FROM orders o WHERE id=$1',[id])).v.map(Number);
const ord=id=>one('SELECT installments n,pay_splits s,pay_adjust j,payment_status ps,status st FROM orders WHERE id=$1',[id]);
const gate=async(id,g)=>(await one('SELECT _pay_stage_unpaid_seq(o,$2) v FROM orders o WHERE id=$1',[id,g])).v;
const sum=async id=>(await one('SELECT coalesce(sum(amount),0)::float v,coalesce(sum(pct),0)::int p FROM order_payments WHERE order_id=$1',[id]));

// 最后一期少收：不多出一期，还差的下次补（用户截图那种情况）
let id=await mks(10000,[50,50],[null,'before_ship']);await rec(id,1,5000,5000);await rec(id,2,5000,2500);
eq([(await ord(id)).n,(await ord(id)).s,await due(id),await plan(id)],[2,[50,50],[2,2500],[5000,5000]],'期数不变，每期应收不变，只收还差的');
eq(await gate(id,1),2,'没收齐前仍挡发货');await assert.rejects(()=>set(id,"status='shipped'"),/第 2 期款还没付清/);checks++;
await rec(id,2,2500,1000);eq([await due(id),(await sum(id)).p],[[2,1500],50],'可以分很多次');await rec(id,2,1500,1500);
eq([await due(id),await sum(id),await gate(id,1),(await ord(id)).n],['paid',{v:10000,p:100},null,2],'补满才算收齐');await set(id,"status='shipped'");checks++;
// 中间一期少收：后面各期应收不变，下一笔先补这一期，多的再到下一期
id=await mks(39000.30,[20,30,30,20],S4);await rec(id,1,7800.06,7800.06);await rec(id,2,11700.09,10000);eq([await due(id),await plan(id),(await ord(id)).j],[[2,1700.09],[7800.06,11700.09,11700.09,7800.06],null],'差额不推到后面');
await assert.rejects(()=>rec(id,3,11700.09,100),/请先收第 2 期/);checks++;await assert.rejects(()=>rec(id,2,11700.09,100),/已经变成 1700\.09/);checks++;
await rec(id,2,1700.09,10000);eq([await pays(id),await due(id)],[[[1,20,7800.06,false],[2,0,10000,true],[2,30,1700.09,false],[3,0,8299.91,true]],[3,3400.18]],'一笔钱补满第 2 期，剩下的到第 3 期');
let v=await of(id);eq([v.items.length,v.items.map(x=>Number(x.amount)).sort((a,b)=>a-b),v.changes.length],[3,[7800.06,10000,10000],0],'财务看到的就是银行那三笔，不另外报变动');eq(v.items.find(x=>x.seqs.length===2).seqs,[2,3]);
await rec(id,3,3400.18,11200.24);eq([await due(id),await sum(id),(await ord(id)).n],['paid',{v:39000.30,p:100},4],'最后一次付清，分毫不差');await assert.rejects(()=>rec(id,4,0,1),/每一期都已经收过/);checks++;
// 多收、一次付清、超额
id=await mks(10000,[30,40,30]);await rec(id,1,3000,3500);eq([await due(id),await plan(id)],[[2,3500],[3000,4000,3000]],'多的 500 补到第 2 期');await rec(id,2,3500,6500);eq(await sum(id),{v:10000,p:100});
id=await mks(10000,[30,40,30]);await assert.rejects(()=>rec(id,1,3000,10000.01),/超过整张单/);checks++;eq(await pays(id),[],'拒绝就什么都没留下');
// 不用写原因；全款单也能分次
id=await mks(1000,[100]);await as(U,`SELECT order_record_payment($1,1,1000,900,'transfer')`,[id]);eq([await due(id),(await ord(id)).n],[[1,100],1],'全款单先收 900，还差 100，仍是一期');
// 现金：没核对前不能再往这一期加，付款链接也不给；核对后继续
id=await mks(1000,[50,50],[null,'before_ship']);await rec(id,1,500,500);await rec(id,2,500,200,'cash');eq((await quote(id)).reason,'pending_verify');await assert.rejects(()=>rec(id,2,300,300),/现金还没核对/);checks++;
await as(U,`UPDATE order_payments SET verified_at=now() WHERE order_id=$1 AND method='cash'`,[id]);eq(await due(id),[2,300]);await rec(id,2,300,300,'cash');eq(await gate(id,1),2,'补满那笔是现金，没核对前还是挡');
// 线上付款接着补：付款链接只收还差的，付完这一期收齐
id=await mks(1000,[40,60]);await rec(id,1,400,100);let q=await quote(id);eq([Number(q.amount),q.pct],[300,40]);await db.query(`INSERT INTO order_payment_links(order_id,seq,amount,payment_request_id) VALUES($1,1,300,'hp1')`,[id]);
eq((await one(`SELECT hitpay_record_payment('hp1',NULL,300) v`)).v,{result:'recorded',order_id:id,fully_paid:false});eq([await due(id),await sum(id)],[[2,600],{v:400,p:40}]);
await db.query(`UPDATE orders SET hitpay_payment_id='whole' WHERE id=$1`,[id]);await rec(id,2,600,100);eq([(await one(`SELECT hitpay_record_payment('whole',NULL,500) v`)).v.fully_paid,await sum(id)],[true,{v:1000,p:100}],'旧的整单链接也只补还差的');
// 首期先收一部分：不算收过首期，也不会被当成没付款自动取消
id=await mks(1000,[50,50],null,'pending_payment');await rec(id,1,500,200);eq((await sum(id)).p,0);
await db.exec(`CREATE TABLE payment_hold_policy(singleton bool,enabled bool);INSERT INTO payment_hold_policy VALUES(true,true);CREATE TABLE order_payment_holds(order_id uuid,expires_at timestamptz,expired_at timestamptz,updated_at timestamptz,extend_count int DEFAULT 0)`);
const idle=await mks(1000,[100],null,'pending_payment');await db.query(`INSERT INTO order_payment_holds(order_id,expires_at) VALUES($1,now()-interval '1 hour'),($2,now()-interval '1 hour')`,[id,idle]);await db.exec('SELECT auto_expire_unpaid_orders()');
eq([(await ord(id)).st,(await ord(idle)).st],['pending_payment','cancelled'],'收过一部分的不取消，真的没付的照旧取消');
// 补录加钱：分到还没收齐的各期，已先收的照算
id=await mks(10000,[50,30,20]);await rec(id,1,5000,5000);await rec(id,2,3000,1000);await set(id,'amount=11000');eq([await due(id),await plan(id)],[[2,2500],[5000,3500,2500]]);await rec(id,2,2500,2500);await rec(id,3,2500,2500);eq(await sum(id),{v:11000,p:100});
// 零头不收了：金额调低，已收的够了就结清
id=await mks(10000,[50,50],[null,'before_ship']);await rec(id,1,5000,5000);await rec(id,2,5000,4990);await set(id,'amount=9990');eq([(await ord(id)).ps,await sum(id),await gate(id,1),(await of(id)).refunds.length],['paid',{v:9990,p:100},null,0],'调低后付清');
id=await mks(10000,[50,30,20]);await rec(id,1,5000,5000);await rec(id,2,3000,2900);await set(id,'amount=9500');eq([await due(id),(await sum(id)).p],[[3,1600],80],'第 2 期已够，算收齐，剩下的在最后一期');
const low=async(a,s,cash,to,m)=>{const id=await mks(a,s,s.length>1?S4.slice(0,s.length):null,'pending_payment');await rec(id,1,a*s[0]/100,cash,m);await set(id,'amount='+to);return id;};
id=await low(1000,[100],900,900);eq([(await ord(id)).ps,await sum(id),await due(id)],['paid',{v:900,p:100},'paid'],'全款单零头不收');
id=await low(1000,[50,50],400,800);eq([await due(id),(await sum(id)).p],[[2,400],50],'首期够了');
id=await low(10000,[50,50],4000,4000);let z=await ord(id);eq([z.ps,z.n,z.s,await sum(id),await gate(id,3),await due(id)],['paid',1,[100],{v:4000,p:100},null,'paid'],'后面没钱要收的期拿掉，不会卡住');
await set(id,'amount=5000');z=await ord(id);eq([z.n,z.ps,await due(id)],[2,'partial',[2,1000]],'再加钱照旧另立补录款');await rec(id,2,1000,400);await rec(id,2,600,600);eq((await sum(id)).v,5000);
id=await low(10000,[30,40,30],2900,6000);eq([await due(id),await plan(id)],[[2,1300],[2900,1300,1800]],'多出来的补到下一期');
id=await low(10000,[50,30,20],6000,6000,'cash');eq((await quote(id)).reason,'pending_verify');eq((await ord(id)).ps==='paid',false,'现金没核对不算付清');await as(U,`UPDATE order_payments SET verified_at=now() WHERE order_id=$1`,[id]);eq([await due(id),(await sum(id)).p],['paid',100],'核对后没有款要再收');
id=await mks(1000,[50,50]);await rec(id,1,500,500);await set(id,'amount=500');eq([await due(id),(await ord(id)).ps,(await sum(id)).p],['paid','paid',100]);
// 旧规则留下的余款期也能分次收
id=await mks(1000,[50,50,0]);await db.query(`UPDATE orders SET installments=3 WHERE id=$1`,[id]);await rec(id,1,500,500);await rec(id,2,500,400);eq(await due(id),[2,100]);
// 改收款阶段：先收了一部分的那一期还能改，收齐的不能
id=await mks(1000,[40,30,30],[null,'before_ship','on_arrival']);await rec(id,1,400,400);await rec(id,2,300,100);const stg=g=>as(U,'SELECT order_set_pay_plan($1,$2,$3)',[id,JSON.stringify([40,30,30]),JSON.stringify(g)]);
await stg([null,'on_arrival','on_arrival']);checks++;await rec(id,2,200,200);await assert.rejects(()=>stg([null,'before_ship','on_arrival']),/第 2 期已收款/);checks++;
await assert.rejects(()=>as(U,`INSERT INTO order_payments(order_id,seq,pct,amount,method) VALUES($1,1,40,400,'transfer')`,[id]),/duplicate key/);checks++;
if(process.env.FIX_SQL){ // 旧规则下收过两次少收的单，摆正后和从头按新规则收一样
 const f=fs.readFileSync(process.env.FIX_SQL,'utf8');id=await mks(45000.30,[20,30,30,20],S4);const no=f.match(/order_no='([^']+)'/)[1];
 await db.query(`UPDATE orders SET order_no=$2 WHERE id=$1`,[id,no]);await db.exec(`SET houzy.pay_adjust_rpc='on'`);await db.query(`UPDATE orders SET pay_adjust='[0,-1700.09,-1700.09,9400.18]' WHERE id=$1`,[id]);await db.exec(`SET houzy.pay_adjust_rpc='off'`);
 for(const [s,p,a] of [[1,20,7800.06],[2,30,10000],[3,30,10000]])await db.query(`INSERT INTO order_payments(order_id,seq,pct,amount,method,paid_at,verified_at,reference) VALUES($1,$2,$3,$4,'transfer',now(),now(),$5)`,[id,s,p,a,'R'+s]);
 await db.query(`UPDATE order_finance_items SET reconcile_status='ok',reconciled_at=now() WHERE order_id=$1`,[id]);const before=(await db.query(`SELECT id,amount FROM order_finance_items WHERE order_id=$1 ORDER BY id`,[id])).rows;eq(await due(id),[4,17200.24]);
 await db.exec(f);await db.exec(f);eq([await due(id),await plan(id),await sum(id)],[[3,7400.18],[7800.06,13700.09,13700.09,9800.06],{v:27800.06,p:50}]);
 eq((await db.query(`SELECT id,amount FROM order_finance_items WHERE order_id=$1 AND reconcile_status='ok' ORDER BY id`,[id])).rows,before,'财务对过账的三笔不变');
 await rec(id,3,7400.18,2500);eq([await due(id),(await ord(id)).n],[[3,4900.18],4]);await rec(id,3,4900.18,14700.24);eq([await due(id),(await sum(id)).v],['paid',45000.30]);
}
console.log(`PASS ${checks} order payment topup checks`);

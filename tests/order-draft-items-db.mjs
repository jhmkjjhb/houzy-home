// 为什么：2026-12-30 老板在真的草稿上补录存不了——之前的测试用假数据库，没有草稿保护和自动推进的触发器。这里用仓库里真的数据库规则跑。
import fs from 'node:fs';import assert from 'node:assert/strict';
const {PGlite}=await import(process.env.RENO_PGLITE_MODULE||'@electric-sql/pglite');const db=new PGlite();let n=0;const eq=(a,b,m)=>{assert.deepEqual(a,b,m);n++;};
const read=f=>fs.readFileSync('supabase/'+f,'utf8');const M='20000000-0000-4000-8000-000000000001',S='20000000-0000-4000-8000-000000000002',X='20000000-0000-4000-8000-000000000003',ST='30000000-0000-4000-8000-000000000001',ST2='30000000-0000-4000-8000-000000000002';
await db.exec(`CREATE ROLE anon;CREATE ROLE authenticated;CREATE SCHEMA auth;CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$SELECT nullif(current_setting('t.uid',true),'')::uuid$$;
CREATE TABLE stores(id uuid PRIMARY KEY,region text);INSERT INTO stores VALUES('${ST}','JB'),('${ST2}','SG');CREATE TABLE suppliers(id uuid,user_id uuid,name text);
CREATE TABLE profiles(id uuid PRIMARY KEY,role text,name text,store_id uuid,region text,active bool DEFAULT true,extra_roles text[] DEFAULT '{}');
INSERT INTO profiles VALUES('${M}','store_manager','Amy','${ST}','JB'),('${S}','staff','Ben','${ST}','JB'),('${X}','store_manager','Eve','${ST2}','SG');
CREATE TABLE orders(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),order_no text,store_id uuid DEFAULT '${ST}',staff_id uuid,supplier_id uuid,amount numeric(12,2) NOT NULL DEFAULT 0,status text NOT NULL,payment_status text NOT NULL DEFAULT 'unpaid',currency text DEFAULT 'MYR',
 installments int,pay_splits jsonb,install_fee numeric DEFAULT 0,designer_discount_pct numeric NOT NULL DEFAULT 0,tax_inclusive bool NOT NULL DEFAULT false,deadline_at timestamptz,updated_at timestamptz,created_at timestamptz DEFAULT now(),
 hitpay_status text,hitpay_paid_at timestamptz,hitpay_payment_id text,hitpay_payment_url text,hitpay_amount numeric);
CREATE TABLE order_items(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),order_id uuid REFERENCES orders(id) ON DELETE CASCADE,product_name text NOT NULL,model_spec text,quantity numeric,unit text,uom text,unit_price numeric,total_price numeric,sort_order int,product_type varchar(20),fulfillment_type text DEFAULT 'custom',section text,supplier_id uuid,item_status text DEFAULT 'pending');
CREATE TABLE order_logs(order_id uuid,status text NOT NULL,operator_id uuid,operator_role text NOT NULL,operator_name text,notes text);
CREATE TABLE order_payments(id uuid DEFAULT gen_random_uuid(),order_id uuid,seq int,pct numeric,amount numeric,method text,verified_at timestamptz);
CREATE TABLE order_payment_links(order_id uuid,payment_request_id text,status text,closed_at timestamptz);CREATE TABLE order_payment_holds(order_id uuid PRIMARY KEY,expires_at timestamptz,extend_count int,expired_at timestamptz,updated_at timestamptz);
CREATE FUNCTION _order_hold_deadline(uuid) RETURNS timestamptz LANGUAGE sql AS $$SELECT now()+interval '1 day'$$;`);
await db.exec(read('staff_extra_staff_migration.sql').match(/CREATE OR REPLACE FUNCTION public\.auth_user_level[\s\S]*?\$\$;/)[0]);
// 真的规则：自动推进、草稿保护和草稿四个函数、谁看得到订单、加钱分期
await db.exec(read('recompute_and_reject_migration.sql'));
const D=read('order_drafts_migration.sql');await db.exec(D.slice(0,D.indexOf('CREATE OR REPLACE FUNCTION public._reject_draft_payment'))+D.match(/CREATE OR REPLACE FUNCTION public\._order_row_visible[\s\S]*?\$\$;/)[0]+'COMMIT;');
await db.exec(`CREATE FUNCTION _order_visible(p uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$SELECT EXISTS(SELECT 1 FROM orders o WHERE id=p AND _order_row_visible(o.id,store_id,staff_id,supplier_id,status))$$;`);
await db.exec(read('order_drafts_amount_guard_migration.sql'));await db.exec(read('order_item_product_info_migration.sql'));
await db.exec(read('order_addon_spread_migration.sql'));
const V=read('order_visibility_migration.sql');
await db.exec(`ALTER TABLE orders ENABLE ROW LEVEL SECURITY;ALTER TABLE order_items ENABLE ROW LEVEL SECURITY;CREATE POLICY o ON orders FOR ALL USING(auth_user_level()>=1 AND _order_visible(id));CREATE POLICY i ON order_items FOR ALL USING(auth_user_level()>=1 AND _order_visible(order_id));
GRANT USAGE ON SCHEMA auth,public TO authenticated,anon;GRANT SELECT,INSERT,UPDATE,DELETE ON orders,order_items,order_logs,order_payments TO authenticated;GRANT SELECT ON profiles,stores TO authenticated;GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO authenticated;`);
const mk=async(st,amount,items,extra={})=>{await db.exec(`ALTER TABLE orders DISABLE TRIGGER USER;ALTER TABLE order_items DISABLE TRIGGER USER`);const c={order_no:'T',status:st,amount,...extra},k=Object.keys(c);
 const id=(await db.query(`INSERT INTO orders(${k}) VALUES(${k.map((_,i)=>'$'+(i+1))}) RETURNING id`,Object.values(c))).rows[0].id;
 for(const [q,p,u] of items)await db.query(`INSERT INTO order_items(order_id,product_name,quantity,unit,uom,unit_price,total_price,sort_order) VALUES($1,'原有',$2,$4,$4,$3::numeric,$2::numeric*$3::numeric,0)`,[id,q,p,u||'套']);
 await db.exec(`ALTER TABLE orders ENABLE TRIGGER USER;ALTER TABLE order_items ENABLE TRIGGER USER`);return id;};
const as=async(u,f)=>{await db.exec(`SET t.uid='${u}';SET ROLE authenticated`);try{return await f();}finally{await db.exec(`RESET ROLE`);}};
const err=async f=>{try{await f();return '';}catch(e){return e.message;}};
const row={product_name:'测试遮阳棚',quantity:349,unit:'平方尺',uom:'平方尺',unit_price:85,sort_order:1001,product_type:'MC',fulfillment_type:'custom',section:'铝合金门窗',model_spec:'',product_model:null,customer_note:''};
const add=(id,rows=[row],u=M)=>as(u,async()=>(await db.query('SELECT order_draft_items($1,$2) v',[id,JSON.stringify(rows)])).rows[0].v);
const call=(id,a,up,del)=>as(M,async()=>(await db.query('SELECT order_draft_items($1,$2,$3,$4) v',[id,JSON.stringify(a),JSON.stringify(up),del])).rows[0].v);
const o=async id=>(await db.query('SELECT status,amount::float a,order_discount_amount::float d,draft_pending p FROM orders WHERE id=$1',[id])).rows[0],cnt=async id=>(await db.query('SELECT count(*)::int c FROM order_items WHERE order_id=$1',[id])).rows[0].c;
const direct=(id,u=M)=>as(u,()=>db.query(`INSERT INTO order_items(order_id,product_name,quantity,unit,unit_price,total_price) VALUES($1,'直接加',1,'套',100,100)`,[id]));

// 0. 修之前：跟老板截图同一句，而且一行都没存进去
let id=await mk('draft',1000,[[1,1000]]);
eq(await err(()=>direct(id)),'草稿及订单优惠只能通过草稿操作办理','重现');eq([await cnt(id),await o(id)],[1,{status:'draft',a:1000,d:0,p:false}],'整笔退回，没有存进一半');
eq(await err(()=>as(M,()=>db.query('UPDATE orders SET amount=1 WHERE id=$1',[id]))),'草稿及订单优惠只能通过草稿操作办理','改草稿金额也被挡：所以改、删商品也没更新到金额');
// 临时办法：确认 → 补录 → 转回草稿
id=await mk('draft',900,[[1,1000]],{order_discount_amount:100,order_discount_reason:'促销'});await as(M,async()=>{await db.query('SELECT order_confirm_draft($1)',[id]);});await direct(id);await as(M,async()=>{await db.query('UPDATE orders SET amount=1000 WHERE id=$1',[id]);await db.query('SELECT order_request_draft($1)',[id]);await db.query('SELECT order_finalize_draft($1)',[id]);});
eq(await o(id),{status:'draft',a:1000,d:100,p:false},'临时办法走得通，优惠还在');

const F=read('order_draft_items_migration.sql');await db.exec(F);await db.exec(F);n++;// 可重复跑
await db.exec('SET t.uid=\'\'');
// 1. 草稿
id=await mk('draft',1000,[[1,1000]]);let r=await add(id);eq([r.amount,r.was,r.added,r.check_tax],[30665,1000,1,false],'29,665 + 1,000');eq([await o(id),await cnt(id)],[{status:'draft',a:30665,d:0,p:false},2],'还是草稿');
eq((await db.query(`SELECT unit,uom,total_price::float t,sort_order,section,product_type,supplier_id,item_status,customer_note FROM order_items WHERE order_id=$1 AND sort_order=1001`,[id])).rows[0],{unit:'平方尺',uom:'平方尺',t:29665,sort_order:1001,section:'铝合金门窗',product_type:'MC',supplier_id:null,item_status:'pending',customer_note:null},'整行内容');
eq((await db.query('SELECT notes FROM order_logs WHERE order_id=$1',[id])).rows.map(x=>x.notes),['草稿商品：补录 1 项；金额 1000.00 → 30665.00'],'留日志');
// 2. 有优惠、设计师折扣、安装费
id=await mk('draft',900+50-100,[[1,1000]],{order_discount_amount:100,order_discount_reason:'促销',designer_discount_pct:10,install_fee:50});r=await add(id);eq([r.amount,(await o(id)).d],[27598.5-100+50,100].map((x,i)=>i?100:Math.round((30665*.9+50-100)*100)/100),'优惠金额不变，总价对');
// 3. 负数优惠行、尺、两行
id=await mk('draft',1000,[[1,1000]]);r=await add(id,[{...row,quantity:6.5,unit:'尺',uom:'尺',unit_price:200},{...row,product_name:'柜体优惠',quantity:1,unit_price:-300}]);eq(r.amount,2000,'1000+1300-300');
// 4. 全有或全无
id=await mk('draft',1000,[[1,1000]]);eq(/货品名称和数量/.test(await err(()=>add(id,[row,{...row,quantity:0}]))),true,'第二行不对');eq([await cnt(id),(await o(id)).a],[1,1000],'第一行也不存');
eq(/check/.test(await err(()=>add(id,[row,{...row,product_model:'乱写'}]))),true,'型号不对');eq([await cnt(id),(await o(id)).a],[1,1000],'一样不存');
// 5. 改、删：金额跟着变；只碰这张单；以前漏更新的金额会补正
id=await mk('draft',1000,[[1,1000],[2,250,'m²']]);const ids=(await db.query('SELECT id,quantity FROM order_items WHERE order_id=$1 ORDER BY quantity',[id])).rows.map(x=>x.id),other=await mk('draft',10,[[1,10]]),oi=(await db.query('SELECT id FROM order_items WHERE order_id=$1',[other])).rows[0].id;
r=await call(id,[],[{id:ids[1],product_name:'改过',model_spec:null,quantity:3,unit:'m²',unit_price:250}],[]);eq([r.was,r.amount],[1000,1750],'改数量');eq((await db.query('SELECT uom,product_name FROM order_items WHERE id=$1',[ids[1]])).rows[0],{uom:'m²',product_name:'改过'},'没送的格子照旧');
r=await call(id,[],[],[ids[0]]);eq([r.amount,r.removed],[750,1],'删一项');
eq(/不在这张单/.test(await err(()=>call(id,[],[{id:oi,product_name:'x',quantity:1,unit_price:1}],[]))),true,'改不到别张单');r=await call(id,[],[],[oi]);eq([r.removed,await cnt(other)],[0,1],'删不到别张单');
// 6. 税：外加 6% 的照样加，含税的照旧，看不出的提醒
id=await mk('draft',1060,[[1,1000]],{tax_inclusive:true});r=await add(id,[{...row,quantity:1,unit_price:500}]);eq([r.amount,r.check_tax],[1590,false],'1500×1.06');
id=await mk('draft',1000,[[1,1000]],{tax_inclusive:true});r=await add(id,[{...row,quantity:1,unit_price:500}]);eq([r.amount,r.check_tax],[1500,false],'含税');
id=await mk('draft',1060-100,[[1,1000]],{tax_inclusive:true,order_discount_amount:100,order_discount_reason:'x'});r=await add(id,[{...row,quantity:1,unit_price:500}]);eq([r.amount,r.check_tax],[1490,false],'先加税再优惠');
id=await mk('draft',1234,[[1,1000]],{tax_inclusive:true});r=await add(id,[{...row,quantity:1,unit_price:500}]);eq([r.amount,r.check_tax],[1500,true],'看不出怎么算的，提醒核对');
// 7. 保护还在：直接加商品可以但草稿不会变成已付款；直接改金额、状态照样挡
id=await mk('draft',1000,[[1,1000]]);await direct(id);eq((await o(id)).status,'draft','不会被推成已付款');
for(const s of ['amount=1',"status='paid'",'order_discount_amount=5','draft_pending=true'])eq(await err(()=>as(M,()=>db.query(`UPDATE orders SET ${s} WHERE id=$1`,[id]))),'草稿及订单优惠只能通过草稿操作办理',s);
await add(id);eq(await err(()=>as(M,async()=>{await db.exec('BEGIN');try{await db.query('SELECT order_draft_items($1,$2)',[id,JSON.stringify([row])]);await db.query('UPDATE orders SET amount=1 WHERE id=$1',[id]);}finally{await db.exec('ROLLBACK');}})),'草稿及订单优惠只能通过草稿操作办理','用完就关上');
// 8. 权限
eq(/店长/.test(await err(()=>add(id,[row],S))),true,'店员不行');eq(/店长/.test(await err(()=>add(id,[row],X))),true,'别店店长不行');eq(/permission denied/.test(await err(async()=>{await db.exec('SET ROLE anon');try{await db.query('SELECT order_draft_items($1)',[id]);}finally{await db.exec('RESET ROLE');}})),true,'没登录不行');
// 9. 不是草稿的不能走这条；正式单、有优惠的正式单照旧直接补录
for(const [st,x] of [['pending_payment',{}],['pending_payment',{draft_pending:true}],['paid',{}]]){const z=await mk(st,1000,[[1,1000]],x);eq(/已不是草稿/.test(await err(()=>add(z))),true,st);}
for(const st of ['pending_payment','paid']){id=await mk(st,900,[[1,1000]],{order_discount_amount:100,order_discount_reason:'促销'});await direct(id);await as(M,()=>db.query('UPDATE orders SET amount=1000 WHERE id=$1',[id]));eq([await o(id),await cnt(id)],[{status:st,a:1000,d:100,p:false},2],st+' 有优惠也能补录');}
// 10. 补录完照样能改优惠、确认正式单
id=await mk('draft',1000,[[1,1000]]);await add(id);await as(M,async()=>{await db.query("SELECT order_set_draft_discount($1,665,'取整')",[id]);await db.query('SELECT order_confirm_draft($1)',[id]);});eq(await o(id),{status:'pending_payment',a:30000,d:665,p:false},'确认成正式单');
// 11. 已收款的单推进进度跟以前一样
id=await mk('paid',1000,[[1,1000]]);await db.query("UPDATE order_items SET item_status='in_production' WHERE order_id=$1",[id]);eq((await o(id)).status,'in_production','自动推进没坏');
console.log('order draft items db: '+n+' checks passed');

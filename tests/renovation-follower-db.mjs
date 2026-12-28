// 为什么：跟单员要能跟进整装项目，但成交价、收款、合同绝不能给出去；转走后负责人和业绩不变；收回或离职后马上看不到。
import fs from 'node:fs';import assert from 'node:assert/strict';
const SIGNOFF=['renovation_party_signoffs','renovation_signoff_owner_proof','renovation_signoff_schedule'];
const {PGlite}=await import(process.env.RENO_PGLITE_MODULE||'@electric-sql/pglite');const db=new PGlite();let checks=0;
const ok=(v,m)=>{assert(v,m);checks++;};const reject=async(fn,re)=>{await assert.rejects(fn,re);checks++;};
const store='10000000-0000-4000-8000-000000000001',other='10000000-0000-4000-8000-000000000002';
const staff='20000000-0000-4000-8000-000000000001',manager='20000000-0000-4000-8000-000000000002',colleague='20000000-0000-4000-8000-000000000003',outsider='20000000-0000-4000-8000-000000000004',legacyOwner='20000000-0000-4000-8000-000000000005',customerUser='20000000-0000-4000-8000-000000000006',supplierUser='20000000-0000-4000-8000-000000000007';
const id='30000000-0000-4000-8000-000000000001',oldId='30000000-0000-4000-8000-000000000002';
await db.exec(`CREATE ROLE anon;CREATE ROLE authenticated;CREATE ROLE service_role;CREATE SCHEMA auth;CREATE SCHEMA storage;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
GRANT USAGE ON SCHEMA auth,storage TO authenticated,anon;GRANT EXECUTE ON FUNCTION auth.uid() TO authenticated,anon;
CREATE TABLE stores(id uuid PRIMARY KEY,name text,region text);CREATE TABLE profiles(id uuid PRIMARY KEY,name text DEFAULT '',active boolean,role text,store_id uuid,region text,phone text);
CREATE TABLE storage.buckets(id text PRIMARY KEY,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);CREATE TABLE storage.objects(id uuid DEFAULT gen_random_uuid(),bucket_id text,name text);ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;GRANT SELECT,INSERT ON storage.objects TO authenticated,anon;
INSERT INTO stores VALUES('${store}','Austin','JB'),('${other}','Other','KL');
INSERT INTO profiles(id,name,active,role,store_id,region,phone) VALUES('${staff}','Ali',true,'staff','${store}','JB','+60 11'),('${manager}','Mei',true,'store_manager','${store}','JB','+60 22'),('${colleague}','Bo',true,'staff','${store}','JB','+60 33'),('${outsider}','Out',true,'staff','${other}','KL',null),('${legacyOwner}','Old',true,'staff','${store}','JB',null),('${customerUser}','Cust',true,'customer',null,null,null),('${supplierUser}','Sup',true,'supplier',null,null,null);`);
for(const name of ['renovation_orders','renovation_payments','renovation_payment_installments','renovation_phone_lookup','renovation_customer_orders','renovation_additions','renovation_addition_signatures','renovation_signing_link','renovation_payment_allocations','renovation_customer_progress','renovation_deductions','renovation_partial_deductions','renovation_contract_esign','renovation_installment_statements','renovation_statement_contact'])
 await db.exec(fs.readFileSync(`supabase/${name}_migration.sql`,'utf8'));
// Performance reports need tables outside this test, so they are stubbed. The real files must still contain the text the migration patches.
await db.exec(`CREATE FUNCTION public._dash_kpi_period(date,date,integer,uuid,text) RETURNS text LANGUAGE plpgsql AS $f$BEGIN RETURN 'SELECT p.id, p.created_by, p.current_total';END$f$;
CREATE FUNCTION public.get_store_performance(date,date,uuid,boolean) RETURNS text LANGUAGE plpgsql AS $f$BEGIN RETURN 'OR p.created_by=a.id';END$f$;`);
const lines=[{id:'C1',name:'衣柜',spec:'白色',qty:1,rate:1000,kind:'custom',group:'全屋定制',unit:'lot',warranties:[]},{id:'C2',name:'地柜',spec:'灰色',qty:2,rate:500,kind:'custom',group:'全屋定制',unit:'lot',warranties:[]},{id:'S1',name:'龙头',qty:1,rate:100,kind:'stock',group:'全屋定制',unit:'pc',warranties:[]},{id:'W1',name:'铺砖',qty:1,rate:100,kind:'work',group:'泥水',unit:'lot',warranties:[]},{id:'G1',name:'设计',qty:1,rate:0,kind:'gift',group:'赠品',unit:'项',warranties:[]},{id:'W2',name:'拆除',qty:1,rate:200,kind:'work',group:'拆除',unit:'lot',warranties:[]}];
const snap=JSON.stringify({net:2400,discount:0,payments:[{name:'全款',amount:2400}],lines});
// A project already running before the migration, with an order placed outside the system.
await db.query(`INSERT INTO renovation_projects(id,store_id,created_by,contract_no,customer_name,customer_phone,address,state,snapshot) VALUES($1,$2,$3,'OLD','Owner','60101234567','Addr','executing',$4::jsonb)`,[oldId,store,legacyOwner,JSON.stringify({net:1000,discount:0,payments:[{name:'全款',amount:1000}],lines:[lines[0],lines[3]]})]);
await db.query(`INSERT INTO renovation_work_orders(project_id,group_name,line_ids,assignee,status) VALUES($1,'全屋定制','["C1"]'::jsonb,'师傅','working'),($1,'泥水','["W1"]'::jsonb,'工长','done')`,[oldId]);
const migration=fs.readFileSync('supabase/renovation_fulfillment_migration.sql','utf8');await db.exec(migration);await db.exec(migration);checks++;
await db.exec(`INSERT INTO renovation_projects(id,store_id,created_by,contract_no,customer_name,customer_phone,address,state,snapshot) VALUES('${id}','${store}','${staff}','NEW','Owner','60101234567','Addr','executing','${snap}'::jsonb);
INSERT INTO renovation_work_orders(project_id,group_name,line_ids) VALUES('${id}','全屋定制','["C1","C2","S1"]'::jsonb),('${id}','泥水','["W1"]'::jsonb),('${id}','赠品','["G1"]'::jsonb),('${id}','拆除','["W2"]'::jsonb);
INSERT INTO storage.objects(bucket_id,name) VALUES('renovation-fulfillment','${id}/d1.pdf'),('renovation-fulfillment','${id}/d2.pdf'),('renovation-fulfillment','${id}/d3.pdf'),('renovation-fulfillment','${id}/paper.pdf'),('renovation-fulfillment','${id}/photo.jpg');`);
const HASH='a'.repeat(64),today=(await db.query("select (now() at time zone 'Asia/Kuala_Lumpur')::date::text d")).rows[0].d,later='2099-01-01';
const strokes=[[[0.1,0.1],[0.2,0.2],[0.3,0.3],[0.4,0.4],[0.5,0.5],[0.6,0.6],[0.7,0.7],[0.8,0.8],[0.9,0.9]]];
const actor=async(who,role='authenticated')=>db.exec(`RESET ROLE;SET request.jwt.claim.sub='${who}';SET ROLE ${role}`);
const sys=async(sql,args=[])=>{await db.exec('RESET ROLE');return (await db.query(sql,args)).rows;};
const rev=async(p=id)=>(await sys('SELECT revision FROM renovation_projects WHERE id=$1',[p]))[0].revision;
const wo=async(name,p=id)=>(await sys('SELECT * FROM renovation_work_orders WHERE project_id=$1 AND group_name=$2',[p,name]))[0];
const items=async(p=id)=>Object.fromEntries((await sys('SELECT * FROM renovation_work_items WHERE project_id=$1',[p])).map(i=>[i.line_id,i]));
async function run(who,action,data,p=id){const r=await rev(p);await actor(who);return (await db.query('SELECT renovation_fulfillment_command($1,$2,$3,$4::jsonb) v',[p,r,action,JSON.stringify(data)])).rows[0].v;}


await sys(`ALTER TABLE profiles ADD CONSTRAINT profiles_role_check CHECK (role IN ('customer','staff','store_manager','regional_manager','general_manager','superadmin','admin','supplier','logistics','warehouse'))`);
for(const f of ['renovation_schedule','renovation_planning','renovation_site_supervision']){const sql=fs.readFileSync(`supabase/${f}_migration.sql`,'utf8');await db.exec('RESET ROLE');await db.exec(sql);if(f.includes('site'))await db.exec(sql);}checks++;
const as=async(who,sql,args)=>{await actor(who);return (await db.query(sql,args)).rows[0]?.v;};
await sys(`ALTER TABLE profiles ADD COLUMN IF NOT EXISTS extra_roles text[] DEFAULT '{}'`);
await sys(`CREATE TABLE IF NOT EXISTS sent(who uuid,title text,body text)`);
await sys(`CREATE OR REPLACE FUNCTION _push_send(p uuid[],t text,b text,url text,tag text) RETURNS void LANGUAGE sql SECURITY DEFINER AS $$INSERT INTO sent SELECT x,t,b FROM unnest(p) x WHERE x IS NOT NULL AND x IS DISTINCT FROM auth.uid()$$`);
await sys(`ALTER TABLE renovation_projects ADD COLUMN IF NOT EXISTS phase_setup jsonb,ADD COLUMN IF NOT EXISTS phase_baseline_locked_at timestamptz`);
for(const f of ['renovation_phase_plan','renovation_design_files']){await sys('SELECT 1');await db.exec(fs.readFileSync(`supabase/${f}_migration.sql`,'utf8'));}
const mig=fs.readFileSync('supabase/renovation_follower_migration.sql','utf8');await db.exec(mig);await db.exec(mig);checks++;
const info=who=>as(who,'SELECT renovation_follow_info($1) v',[id]),set=(who,to,note)=>as(who,'SELECT renovation_set_follower($1,$2,$3) v',[id,to,note??null]);
const view=who=>as(who,'SELECT renovation_site_view($1) v',[id]),my=who=>as(who,'SELECT renovation_site_my() v');
const count=async(who,t)=>{await actor(who);return (await db.query(`SELECT count(*)::int n FROM ${t}`)).rows[0].n;};
let i=await info(staff);ok(i.people.some(p=>p.id===colleague)&&!i.people.some(p=>[staff,manager,outsider].includes(p.id)),'只列同店在职店员，没有负责人自己和别店的人');
ok((await info(colleague))===null&&(await my(colleague)).length===0,'转之前同事什么都看不到');
await reject(()=>set(colleague,colleague),/不能转/);await reject(()=>set(outsider,colleague),/不能转/);await reject(()=>set(staff,outsider),/不能转给/);await reject(()=>set(manager,supplierUser),/不能转给/);
await set(staff,colleague,'等客户选花色');
ok((await my(colleague))[0].duty==='follow','转了就在我的工地看到');
// 付款合同和请款都靠 _expense_project_ok 把关：跟单员不行，同一个人是监理就照旧可以
await sys(`CREATE OR REPLACE FUNCTION _is_finance() RETURNS boolean LANGUAGE sql AS $$SELECT false$$`);
{const q=fs.readFileSync('supabase/anon_report_lockdown_migration.sql','utf8');await db.exec(q);await db.exec(q);const can=w=>as(w,'SELECT _expense_project_ok($1) v',[id]);
 ok((await can(colleague))===false,'跟单员不能看付款合同、不能记支出');ok((await can(staff))===true,'负责人照旧');
 await sys(`UPDATE renovation_site_supervisors SET duty='supervise' WHERE profile_id='${colleague}'`);ok((await can(colleague))===true,'监理照旧');await sys(`UPDATE renovation_site_supervisors SET duty='follow' WHERE profile_id='${colleague}'`);}
// 跟单员登记下单和排期、看每期收了没有；价钱绝不能跟着回传
{const q=fs.readFileSync('supabase/renovation_follower_fulfil_migration.sql','utf8');await db.exec('RESET ROLE');await db.exec(q);await db.exec(q);checks++;
 const go=(who,act,d)=>as(who,'SELECT renovation_follow_fulfil($1,$2,$3::jsonb) v',[id,act,JSON.stringify(d)]),noMoney=o=>!/[:"]\s*(2400|1500|900)\b|"rate"|"net"|snapshot|current_total|"amount"|balance|"paid":|contract_path/.test(JSON.stringify(o));
 const W=await wo('泥水'),C=await wo('全屋定制'),O={work_order_id:C.id,supplier:'龙头厂',order_no:'A1',ordered_on:today,expected_on:later,stock_confirmed:true};
 await sys(`UPDATE renovation_work_orders SET assignee='' WHERE id='${W.id}'`);await reject(()=>go(colleague,'schedule',{work_order_id:W.id,line_ids:['W1'],on:later}),/先指定执行人/);
 await sys(`UPDATE renovation_work_orders SET assignee='师傅' WHERE id IN ('${W.id}','${C.id}')`);
 const a=await go(colleague,'schedule',{work_order_id:W.id,line_ids:['W1'],on:later});ok(a.ok&&(await items()).W1.stage==='scheduled','排上了');ok(noMoney(a),'跟单员能排期，不带价钱');
 await reject(()=>go(colleague,'place_order',{...O,line_ids:['C1']}),/业主签名/);
 const o=await go(colleague,'place_order',{...O,line_ids:['S1']});ok((await items()).S1.stage==='ordered'&&noMoney(o),'跟单员能登记现货下单，不带价钱');
 ok((await sys(`SELECT actor FROM renovation_audit WHERE project_id=$1 AND action='fulfillment_place_order' ORDER BY created_at DESC LIMIT 1`,[id]))[0].actor===colleague,'记录写的是跟单员本人');
 for(const w of [outsider,staff,supplierUser])await reject(()=>go(w,'schedule',{work_order_id:W.id,line_ids:['W1'],on:later}),/不是这个项目的跟单员/);
 for(const x of ['finish','request_signature','legacy_order','correct_batch',null])await reject(()=>go(colleague,x,{work_order_id:W.id}),/不支持的操作/);
 // 绕过页面直接叫原来的函数：能做的也拿不到价钱，不能做的照样挡
 const direct=await run(colleague,'schedule',{work_order_id:W.id,line_ids:['W1'],on:later});ok(noMoney(direct)&&Object.keys(direct).sort().join()==='id,revision','直接调用也不回成交价');
 await reject(()=>run(colleague,'correct_batch',{}),/无此项目权限/);await reject(()=>run(outsider,'schedule',{work_order_id:W.id}),/无此项目权限/);
 ok((await run(staff,'schedule',{work_order_id:W.id,line_ids:['W1'],on:later})).snapshot.net===2400,'负责人照旧拿到整份项目');
 const pay=async()=>(await view(colleague)).follow.payments;let ps=await pay();ok(ps.length===1&&ps[0].state==='unpaid'&&ps[0].name==='全款','未收');
 const add=(amt,ver)=>sys(`INSERT INTO renovation_payments(id,project_id,kind,amount,method,paid_on,reference,note,created_by,installment,verified_by,verified_at) VALUES(gen_random_uuid(),$1,'receipt',$2,'bank_transfer',current_date,gen_random_uuid()::text,'',$3,1,$4,$5)`,[id,amt,staff,ver?manager:null,ver?new Date().toISOString():null]);
 await sys('ALTER TABLE renovation_payments DISABLE TRIGGER USER');await add(900,true);ps=await pay();ok(ps[0].state==='partial'&&noMoney(ps)&&Object.keys(ps[0]).sort().join()==='is_addition,name,number,state','收了一部分，不回金额');
 await add(1500,true);ok((await pay())[0].state==='paid','已收');await sys(`UPDATE renovation_projects SET snapshot=jsonb_set(snapshot,'{payments,0,name}','"首期 RM 2,400.00（30%）"') WHERE id=$1`,[id]);ok(!/2,?400/.test(JSON.stringify(await pay()))&&/30%/.test((await pay())[0].name),'名称里写了金额也抹掉');
 await sys(`UPDATE renovation_projects SET snapshot=jsonb_set(snapshot,'{payments,0,name}','"全款"') WHERE id=$1`,[id]);await sys('DELETE FROM renovation_payments WHERE project_id=$1',[id]);await sys('ALTER TABLE renovation_payments ENABLE TRIGGER USER');
 for(const f of ['renovation_follow_fulfil(uuid,text,jsonb)','_reno_follow_payments(uuid)','_reno_is_follower(uuid)'])ok((await sys(`SELECT has_function_privilege('anon','${f}','EXECUTE') v`))[0].v===false,'未登录不能用');}
// 履约子订单全流程：工厂确认 → 下单 → 生产 → 出货 → 到货。为什么：跟单员要自己跟完，不用每步找负责人；但价钱、别的文件、别家店照样碰不到。
{await db.exec('RESET ROLE');for(const f of SIGNOFF)await db.exec(fs.readFileSync(`supabase/${f}_migration.sql`,'utf8'));
 const q=fs.readFileSync('supabase/renovation_follower_orderflow_migration.sql','utf8');await db.exec(q);await db.exec(q);checks++;
 const C=await wo('全屋定制'),go=(who,act,d)=>as(who,'SELECT renovation_follow_fulfil($1,$2,$3::jsonb) v',[id,act,JSON.stringify(d)]),flow=async()=>(await view(colleague)).follow.flow,clean=o=>!/[:"]\s*(2400|1500|900|1000)\b|"rate"|"net"|snapshot|current_total|"amount"|balance|秘密成本/.test(JSON.stringify(o));
 const ago=n=>new Date(Date.parse(today)-n*864e5).toISOString().slice(0,10);
 await sys(`UPDATE renovation_purchase_batches SET ordered_on='${ago(5)}',note='秘密成本 RM 88' WHERE project_id='${id}'`);
 let f=await flow(),b=f.batches[0];ok(f.batches.length===1&&b.supplier==='龙头厂'&&b.line_ids.join()==='S1'&&clean(f)&&!('note' in b),'看得到自己下的单，备注不带出来');
 await reject(()=>go(colleague,'making',{batch_id:b.id,on:ago(9)}),/早于下单/);await reject(()=>go(colleague,'making',{batch_id:b.id,on:later}),/日期/);
 let r=await go(colleague,'making',{batch_id:b.id,on:ago(3)});ok(r.site.follow.flow.batches[0].production_on===ago(3)&&clean(r),'生产中');
 await reject(()=>go(colleague,'shipped',{batch_id:b.id,on:ago(4),expected_on:later}),/早于/);await reject(()=>go(colleague,'shipped',{batch_id:b.id,on:today,expected_on:ago(1)}),/不能早于出货/);await reject(()=>go(colleague,'shipped',{batch_id:b.id,on:today}),/预计到货日/);
 r=await go(colleague,'shipped',{batch_id:b.id,on:today,ship_ref:' SF123 ',expected_on:later});b=r.site.follow.flow.batches[0];ok(b.shipped_on===today&&b.ship_ref==='SF123','已出货');await reject(()=>go(colleague,'making',{batch_id:b.id,on:today}),/已登记出货/);
 await go(colleague,'undo',{batch_id:b.id});b=(await flow()).batches[0];ok(!b.shipped_on&&b.ship_ref===''&&b.production_on===ago(3),'撤回只退一步');await go(colleague,'undo',{batch_id:b.id});await reject(()=>go(colleague,'undo',{batch_id:b.id}),/没有可以撤回/);
 await reject(()=>go(colleague,'edit',{batch_id:b.id,order_no:'A2',expected_on:'2098-01-01'}),/写明原因/);await go(colleague,'edit',{batch_id:b.id,order_no:'A2',expected_on:'2098-01-01',reason:'工厂延后'});b=(await flow()).batches[0];ok(b.order_no==='A2'&&b.expected_on==='2098-01-01','改到货日');
 const log=(await sys(`SELECT actor,action,payload FROM renovation_audit WHERE project_id=$1 AND action LIKE 'batch_%' ORDER BY created_at`,[id]));ok(log.length===5&&log.every(x=>x.actor===colleague)&&log.at(-1).payload.reason==='工厂延后'&&log.at(-1).payload.before.supplier_order_no==='A1','每一步记谁做的、改之前是什么');
 // 店员也能登记；别人不行；没登录不行
 const step=(who,bid=b.id,p=id)=>as(who,'SELECT renovation_batch_progress($1,$2,$3,$4::jsonb) v',[p,bid,'making',JSON.stringify({on:today})]);ok((await step(staff)).ok,'负责人也能登记');for(const w of [outsider,supplierUser,customerUser])await reject(()=>step(w),/无此项目权限/);await reject(()=>step(legacyOwner,b.id,oldId),/下单记录不存在/);
 for(const x of ['renovation_batch_progress(uuid,uuid,text,jsonb)','_reno_follow_flow(uuid)','renovation_follow_fulfil(uuid,text,jsonb)'])ok((await sys(`SELECT has_function_privilege('anon','${x}','EXECUTE') v`))[0].v===false,'未登录不能用');ok((await sys(`SELECT has_function_privilege('authenticated','_reno_follow_flow(uuid)','EXECUTE') v`))[0].v===false,'内部函数不能直接叫');
 // 材料有问题：标了就不能点收，解决了才行
 await go(colleague,'flag_issue',{work_order_id:C.id,line_ids:['S1'],note:'颜色错',follow_up_on:later});ok((await items()).S1.issue_note==='颜色错','标记问题');await go(colleague,'resolve_issue',{work_order_id:C.id,line_ids:['S1']});ok((await items()).S1.issue_note===null,'问题已解决');
 // 发给工厂确认
 r=await go(colleague,'factory_send',{work_order_id:C.id,line_ids:['C1'],party:'希雅',note:'',document_path:`${id}/contract.pdf`,purpose:'install'});ok(/^\d{4}$/.test(r.result.code)&&clean(r),'生成链接和验证码');const so=(await sys('SELECT * FROM renovation_party_signoffs WHERE id=$1',[r.result.id]))[0];ok(so.purpose==='order'&&so.document_path===null&&so.created_by===colleague&&clean(so.terms),'只能是工厂确认下单，不能夹带别的文件');
 f=await flow();ok(f.signoffs[0].access_code===r.result.code&&f.signoffs[0].signing_token===r.result.token,'可以再复制');
 const cmd=(who,act,d)=>as(who,'SELECT renovation_signoff_command($1,$2,$3::jsonb) v',[id,act,JSON.stringify(d)]),S={work_order_id:C.id,line_ids:['C1'],party:'x'};
 for(const d of [{...S,purpose:'arrival'},{...S,purpose:'issue'},S,{...S,purpose:'order',document_path:`${id}/d1.pdf`,document_sha256:HASH}])await reject(()=>cmd(colleague,'create',d),/无此项目权限/);await reject(()=>cmd(outsider,'create',{...S,purpose:'order'}),/无此项目权限/);
 const mine=await cmd(staff,'create',{...S,purpose:'install'});await reject(()=>cmd(colleague,'void',{signoff_id:mine.id,reason:'x'}),/无此项目权限/);await reject(()=>cmd(colleague,'void',{}),/无此项目权限/);ok((await flow()).signoffs.length===1,'别的签字单不给看');
 await reject(()=>go(colleague,'factory_void',{signoff_id:so.id,reason:''}),/撤销原因/);await go(colleague,'factory_void',{signoff_id:so.id,reason:'发错'});ok((await flow()).signoffs.length===0,'撤销');
 // 到齐以后不能再改
 await sys(`UPDATE renovation_work_items SET stage='arrived',arrived_on=current_date WHERE project_id='${id}' AND line_id='S1'`);await reject(()=>go(colleague,'making',{batch_id:b.id,on:today}),/已经到齐/);
 await sys(`UPDATE renovation_projects SET state='completed' WHERE id='${id}'`).catch(()=>{});await sys(`UPDATE renovation_projects SET state='executing' WHERE id='${id}'`);}
const v=await view(colleague),text=JSON.stringify(v);
ok(v.follow.customer_phone==='60101234567'&&v.follow.customer_name==='Owner'&&v.follow.note==='等客户选花色'&&v.follow.owner_name==='Ali'&&Array.isArray(v.follow.todos),'看得到客户电话、交代、待办');
ok(v.work_orders.length>0&&v.work_orders.some(w=>w.items.some(x=>x.name==='衣柜')),'看得到工项');
ok(!/2400|"rate"|"net"|snapshot|"amount"|current_total|contract_path/.test(text),'资料里没有成交价和收款');
for(const t of ['renovation_projects','renovation_payments','renovation_additions','renovation_audit'])ok(await count(colleague,t)===0,'直接读表也读不到：'+t);
ok(/_reno_access/.test(fs.readFileSync('supabase/renovation_orders_migration.sql','utf8').match(/CREATE POLICY reno_files_select[\s\S]*?;/)?.[0]||''),'合同文件只给有项目权限的人');await actor(colleague);ok((await db.query('SELECT _reno_access(store_id,created_by) v FROM (SELECT $1::uuid store_id,$2::uuid created_by) x',[store,staff])).rows[0].v===false,'跟单员没有项目权限，所以合同打不开');
ok((await sys('SELECT created_by::text c,sales_by::text s FROM renovation_projects WHERE id=$1',[id])).every(r=>r.c===staff&&r.s===staff),'负责人和业绩不变');
ok((await sys(`SELECT * FROM sent WHERE who='${colleague}'`)).some(r=>r.body.includes('等客户选花色')),'对方收到通知');
await reject(()=>set(colleague,manager),/不能转/);
ok(await as(colleague,'SELECT _reno_plan_editor($1) v',[id])===true,'能改施工计划');
const sid=v.supervisor.id;await reject(()=>sys(`INSERT INTO renovation_site_entries(project_id,supervisor_id,kind,on_date,note,data) VALUES('${id}','${sid}','inspection',current_date,'x','{}')`),/验收由施工监理做/);
await sys(`INSERT INTO renovation_site_entries(project_id,supervisor_id,kind,on_date,note,data) VALUES('${id}','${sid}','issue',current_date,'漏水','{}')`);checks++;
await sys(`UPDATE profiles SET active=false WHERE id='${colleague}'`);await reject(()=>view(colleague),/不是这个工地/);await sys(`UPDATE profiles SET active=true WHERE id='${colleague}'`);
await set(manager,null);ok((await my(colleague)).length===0,'收回后看不到');await reject(()=>view(colleague),/不是这个工地/);
await set(manager,colleague);await set(colleague,null);ok((await sys(`SELECT 1 FROM sent WHERE who='${staff}' AND title LIKE '%交回%'`)).length===1&&(await info(staff)).follower_id===null,'跟单员交回，负责人收到通知');
ok((await sys(`SELECT count(*)::int n FROM renovation_audit WHERE action LIKE 'follower_%'`))[0].n===4,'每次都有记录');
await sys(`UPDATE renovation_projects SET state='draft' WHERE id='${id}'`);await reject(()=>set(staff,colleague),/合同确认后/);await sys(`UPDATE renovation_projects SET state='executing' WHERE id='${id}'`);
// 监理照旧：没有客户电话，可以验收
await sys(`INSERT INTO profiles(id,name,active,role) VALUES('${supplierUser}','陈监理',true,'supervisor') ON CONFLICT (id) DO UPDATE SET role='supervisor',active=true`);await as(staff,'SELECT renovation_supervisor_save($1,$2::jsonb) v',[id,JSON.stringify({profile_id:supplierUser})]);
const s=await view(supplierUser);ok(!s.follow&&!JSON.stringify(s).includes('60101234567')&&s.supervisor.duty==='supervise','监理看到的跟以前一样');
await sys(`INSERT INTO renovation_site_entries(project_id,supervisor_id,kind,on_date,note,data) VALUES('${id}','${s.supervisor.id}','inspection',current_date,'x','{}')`);checks++;
for(const f of ['renovation_follow_info(uuid)','renovation_set_follower(uuid,uuid,text)'])ok((await sys(`SELECT has_function_privilege('anon','${f}','EXECUTE') v`))[0].v===false,'未登录不能调用');
console.log(`renovation follower db: ${checks} checks passed`);await db.close();

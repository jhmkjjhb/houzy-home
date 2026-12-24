// 为什么：监理不处理的问题以前没人关得掉，每天响；换了监理提醒发给旧的人；竣工的工地还在响；没填期限的从来不响。
import fs from 'node:fs';import assert from 'node:assert/strict';
const {PGlite}=await import(process.env.RENO_PGLITE_MODULE||'@electric-sql/pglite');
const db=new PGlite();let n=0;const ok=(v,m)=>{assert(v,m);n++;};const bad=async(f,re)=>{await assert.rejects(f,re);n++;};
const u=k=>`20000000-0000-4000-8000-00000000000${k}`,[mgr,other,oldS,newS,staff,offS]=[1,2,3,4,5,6].map(u),st=u(8),st2=u(9);
const P=k=>`30000000-0000-4000-8000-00000000000${k}`,S=k=>`40000000-0000-4000-8000-00000000000${k}`;
await db.exec(`CREATE ROLE anon;CREATE ROLE authenticated;CREATE SCHEMA auth;CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$SELECT nullif(current_setting('t.uid',true),'')::uuid$$;
CREATE TABLE stores(id uuid,region text);CREATE TABLE profiles(id uuid,name text,active bool,role text,store_id uuid,region text);
CREATE TABLE renovation_projects(id uuid PRIMARY KEY,store_id uuid,created_by uuid,contract_no text,address text,state text);
CREATE TABLE renovation_site_supervisors(id uuid,project_id uuid,profile_id uuid,name text,active bool);
CREATE TABLE renovation_site_entries(id uuid DEFAULT gen_random_uuid(),project_id uuid,supervisor_id uuid,kind text,on_date date,note text,data jsonb DEFAULT '{}',status text,resolved_at timestamptz,resolution jsonb,reviewed_by uuid,reviewed_at timestamptz,review_note text,created_at timestamptz DEFAULT now());
CREATE TABLE renovation_audit(project_id uuid,actor uuid,action text,payload jsonb);CREATE TABLE sent(who uuid,title text,tag text);
CREATE TABLE renovation_expenses(status text,store_id uuid,created_by uuid,created_at timestamptz);CREATE TABLE renovation_payments(project_id uuid,voided_at timestamptz,verified_at timestamptz,reconcile_status text);
CREATE TABLE orders(deadline_at timestamptz,status text,store_id uuid,staff_id uuid,follower_id uuid);
CREATE FUNCTION _expense_manager(uuid) RETURNS bool LANGUAGE sql AS $$SELECT true$$;CREATE FUNCTION _push_who(uuid) RETURNS text LANGUAGE sql AS $$SELECT ''$$;
CREATE FUNCTION _reno_access(p_store uuid,p_creator uuid,p_manager boolean DEFAULT false) RETURNS boolean LANGUAGE sql AS $$SELECT EXISTS(SELECT 1 FROM profiles WHERE id=auth.uid() AND store_id=p_store AND (NOT p_manager OR role='store_manager'))$$;
CREATE FUNCTION _push_managers(p uuid) RETURNS uuid[] LANGUAGE sql AS $$SELECT array_agg(id) FROM profiles WHERE role='store_manager' AND store_id=p$$;
CREATE FUNCTION _push_send(p uuid[],t text,b text,url text,tag text) RETURNS void LANGUAGE sql AS $$INSERT INTO sent SELECT DISTINCT x,t,tag FROM unnest(p) x WHERE x IS NOT NULL$$;
INSERT INTO profiles VALUES('${mgr}','店长',true,'store_manager','${st}'),('${other}','别店店长',true,'store_manager','${st2}'),('${oldS}','旧监理',true,'supervisor',null),('${newS}','新监理',true,'supervisor',null),('${staff}','店员',true,'staff','${st}'),('${offS}','停用',false,'supervisor',null);
INSERT INTO renovation_projects VALUES('${P(1)}','${st}','${staff}','C1','A','executing'),('${P(2)}','${st}','${staff}','C2','B','accepted'),('${P(3)}','${st}','${staff}','C3','C','executing');
INSERT INTO renovation_site_supervisors VALUES('${S(1)}','${P(1)}','${oldS}','旧监理',false),('${S(2)}','${P(1)}','${newS}','新监理',true),('${S(3)}','${P(1)}','${offS}','停用',true),('${S(4)}','${P(2)}','${oldS}','旧监理',true),('${S(5)}','${P(3)}','${oldS}','旧监理',true);`);
const mig=fs.readFileSync('supabase/site_issue_close_migration.sql','utf8');await db.exec(mig);await db.exec(mig);
await db.exec('CREATE TRIGGER push_on_issue_status AFTER UPDATE OF status ON renovation_site_entries FOR EACH ROW EXECUTE FUNCTION _push_on_issue_status()');
const add=async(p,s,kind,status,day,due,ex='')=>(await db.query(`INSERT INTO renovation_site_entries(project_id,supervisor_id,kind,status,on_date,note,data,resolved_at,resolution) VALUES($1,$2,$3,$4,(now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date-$5::int,'漏水',jsonb_build_object('due_on',CASE WHEN $6::int IS NULL THEN NULL ELSE ((now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date+$6::int)::text END),CASE WHEN $4='resolved' THEN now()-interval '2 days' END,CASE WHEN $4='resolved' THEN '{"note":"补好"}'::jsonb END) RETURNING id`,[p,s,kind,status,day,due])).rows[0].id;
const get=async i=>(await db.query('SELECT * FROM renovation_site_entries WHERE id=$1',[i])).rows[0];
const as=async(w,i,a,note)=>{await db.exec(`SET t.uid='${w}'`);return db.query('SELECT renovation_site_review($1,$2,$3)',[i,a,note]);};
const remind=async()=>{await db.exec('DELETE FROM sent;SELECT _site_issue_daily_remind()');return (await db.query('SELECT * FROM sent')).rows;};
const wipe=()=>db.exec('DELETE FROM renovation_site_entries;DELETE FROM sent');
// 直接关闭
let i=await add(P(1),S(1),'issue','open',20,-10);
await bad(()=>as(mgr,i,'close','  '),/请写明原因/);await bad(()=>as(staff,i,'close','x'),/只有店长/);await bad(()=>as(other,i,'close','x'),/只有店长/);await bad(()=>as(mgr,i,'confirm',''),/监理还没点/);
ok((await remind()).length===2,'没关之前每天响');await as(mgr,i,'close','测试记录');let e=await get(i);
ok(e.status==='confirmed'&&e.data.closed.note==='测试记录'&&e.data.closed.by==='店长'&&e.reviewed_by===mgr&&e.data.due_on,'关掉，留下谁和原因，原资料还在');ok(e.resolved_at===null,'不冒充监理按期处理');
ok((await db.query(`SELECT 1 FROM renovation_audit WHERE action='site_review_close'`)).rows.length===1,'操作记录');ok((await remind()).length===0,'关了就不再响');await bad(()=>as(mgr,i,'close','再关'),/已经关闭/);
i=await add(P(1),S(2),'issue','resolved',5,1);await bad(()=>as(mgr,i,'close','x'),/看照片确认/);await as(mgr,i,'confirm','');ok((await get(i)).status==='confirmed','原来的确认照旧');
i=await add(P(1),S(2),'delay','open',1,null);await bad(()=>as(mgr,i,'close','x'),/只有问题/);await as(mgr,i,'reject','不属实');ok((await get(i)).status==='rejected','延误驳回照旧');
// 提醒发给谁、什么时候发
await wipe();await add(P(1),S(1),'issue','open',9,-1);let r=await remind();ok(r.some(x=>x.who===newS)&&r.some(x=>x.who===mgr)&&!r.some(x=>x.who===oldS)&&!r.some(x=>x.who===offS),'换监理后发给现在的监理，旧的和停用的不发');
await wipe();await add(P(1),S(2),'issue','open',9,0);ok((await remind()).length===0,'今天到期还没过，不响；填了期限就按期限，不看记了几天');
await wipe();i=await add(P(1),S(2),'issue','open',2,null);ok((await remind()).length===0,'没期限满 3 天前不响');await db.query('UPDATE renovation_site_entries SET on_date=on_date-1 WHERE id=$1',[i]);ok((await remind()).length===2,'没期限满 3 天响');
await wipe();await add(P(2),S(4),'issue','open',30,-20);await add(P(2),S(4),'issue','resolved',30,-20);await add(P(2),S(4),'delay','open',30,null);ok((await remind()).length===0,'竣工不再响');
await db.exec(`SET t.uid='${mgr}'`);let t=(await db.query('SELECT staff_today() v')).rows[0].v;ok(t.issue_confirm===0&&t.delay_confirm===0,'竣工的不占首页数字');
await add(P(1),S(2),'issue','resolved',5,1);await add(P(1),S(2),'pause','open',1,null);t=(await db.query('SELECT staff_today() v')).rows[0].v;ok(t.issue_confirm===1&&t.delay_confirm===1,'施工中的照数');ok((await remind()).length===1,'等确认只提醒店长');
// 退回
await wipe();i=await add(P(1),S(1),'issue','resolved',5,1);await as(mgr,i,'reject','还漏');r=(await db.query('SELECT who FROM sent')).rows;ok(r.length===1&&r[0].who===newS,'原监理已结束，退回通知给新监理');
await wipe();i=await add(P(3),S(5),'issue','resolved',5,1);await as(mgr,i,'reject','还漏');r=(await db.query('SELECT who FROM sent')).rows;ok(r.length===1&&r[0].who===oldS&&(await get(i)).status==='open','原监理还在就发给他');
console.log(`site issue close db: ${n} checks passed`);await db.close();

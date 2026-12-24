import assert from 'node:assert/strict';import fs from 'node:fs';
const {PGlite}=await import(process.env.RENO_PGLITE_MODULE||'@electric-sql/pglite');const db=new PGlite();let checks=0;
const ok=(v,m)=>{assert(v,m);checks++;};const reject=async(fn,re)=>{await assert.rejects(fn,re);checks++;};
const boss='20000000-0000-4000-8000-000000000001',manager='20000000-0000-4000-8000-000000000002',former='20000000-0000-4000-8000-000000000003';
const others=['staff','supervisor','finance','warehouse','supplier','logistics','customer'],otherId=i=>'20000000-0000-4000-8000-0000000001'+String(i).padStart(2,'0'),region='20000000-0000-4000-8000-000000000004',oldManager='20000000-0000-4000-8000-000000000005';
await db.exec(`DO $$ BEGIN CREATE ROLE anon; EXCEPTION WHEN duplicate_object THEN NULL; END $$;DO $$ BEGIN CREATE ROLE authenticated; EXCEPTION WHEN duplicate_object THEN NULL; END $$;CREATE SCHEMA auth;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
GRANT USAGE ON SCHEMA auth TO authenticated,anon;GRANT USAGE ON SCHEMA public TO authenticated,anon;
CREATE TABLE profiles(id uuid PRIMARY KEY,active boolean,role text,name text);
INSERT INTO profiles VALUES('${boss}',true,'superadmin','Boss'),('${manager}',true,'store_manager','Manager'),('${former}',false,'general_manager','Former'),('${region}',true,'regional_manager','Region'),('${oldManager}',false,'store_manager','Old'),${others.map((o,i)=>`('${otherId(i)}',true,'${o}','${o}')`).join(',')}`);
// The small file that upgrades the live database holds the same two functions as the full migration.
const patch=fs.readFileSync('supabase/ads_store_manager_view_migration.sql','utf8');for(const f of patch.split(/\n(?=CREATE OR REPLACE FUNCTION)/).slice(1))ok(fs.readFileSync('supabase/ads_dashboard_migration.sql','utf8').includes(f.split('\nNOTIFY')[0].trim()),'patch matches the full migration');
const migration=fs.readFileSync('supabase/ads_dashboard_migration.sql','utf8');await db.exec(migration);await db.exec(migration);await db.exec(patch);
ok((await db.query('select count(*)::int n from ads_platforms')).rows[0].n===3,'re-running the migration keeps one row per platform');
const actor=async(id,role='authenticated')=>{await db.exec(`RESET ROLE;SET request.jwt.claim.sub='${id}';SET ROLE ${role}`);};
const rpc=async(name,...a)=>(await db.query(`select ${name}(${a.map((_,i)=>'$'+(i+1)).join(',')}) v`,a)).rows[0].v;

// Spend and results are internal: visitors, shop staff, other roles and people who left see nothing.
await actor('','anon');
for(const t of ['ads_platforms','ads_daily','ads_changes','ads_touches','ads_leads','ads_breakdown','ads_todo'])await reject(()=>db.query('select * from '+t),/permission denied/);
await reject(()=>rpc('ads_report','2026-12-01','2026-12-07'),/permission denied/);await reject(()=>rpc('ads_new_token','google'),/permission denied/);
for(const who of [former,oldManager,...others.map((_,i)=>otherId(i))]){await actor(who);await reject(()=>rpc('ads_report','2026-12-01','2026-12-07'),/仅限店长以上/);await reject(()=>rpc('ads_new_token','google'),/只有总经理/);
 ok((await db.query('select * from ads_leads')).rows.length===0,'no leads for '+who);await reject(()=>db.query("insert into ads_leads(day,name) values('2026-12-01','x')"),/row-level security/);}
// The sync key is shown once and only its hash is stored; even the owner cannot read it back.
await actor(boss);const token=await rpc('ads_new_token','google');ok(/^[0-9a-f]{64}$/.test(token),'64-character key');
await reject(()=>db.query('select token_hash from ads_platforms'),/permission denied/);
await db.exec('RESET ROLE');ok((await db.query('select token_hash from ads_platforms where platform=$1',['google'])).rows[0].token_hash!==token,'only the hash is stored');

const row=(day,key,o={})=>({day,key,campaign_id:'1',campaign:'主系列',adgroup_id:'11',adgroup:'全屋',name:key,impressions:100,clicks:5,cost:20,conversions:1,...o});
const pack=(o={})=>({from:'2026-12-01',to:'2026-12-14',currency:'CNY',levels:{campaign:[row('2026-12-03','1',{extra:{budget:85,eligible:200,lost_budget:.4,lost_rank:.1}}),row('2026-12-10','1',{cost:30,extra:{budget:85,eligible:100,lost_budget:.1,lost_rank:.2}})],keyword:[row('2026-12-10','11~5',{name:'jb renovation'})]},...o});
await actor('','anon');
await reject(()=>rpc('ads_ingest','0'.repeat(64),pack()),/同步密钥无效/);await reject(()=>rpc('ads_ingest','',pack()),/同步密钥无效/);await reject(()=>rpc('ads_ingest',null,pack()),/同步密钥无效/);
ok((await rpc('ads_ingest',token,{ping:'1'})).last_day===null,'first contact reports no data yet, so the script backfills');
await reject(()=>rpc('ads_ingest',token,pack({from:'2026-01-01'})),/日期范围无效/);
await reject(()=>rpc('ads_ingest',token,pack({levels:{secret:[]}})),/数据层级无效/);
ok((await rpc('ads_ingest',token,pack())).rows===3,'rows written');
// Google restates conversions for days: sending the same dates again must replace, never add up.
await rpc('ads_ingest',token,pack());await actor(boss);let r=await rpc('ads_report','2026-12-08','2026-12-14');
const camp=r.items.find(x=>x.level==='campaign');ok(Number(camp.cost)===30&&Number(camp.p_cost)===20,'current and previous period are separate and not doubled');
ok(r.prev_from==='2026-12-01'&&Number(camp.eligible)===100&&Math.abs(Number(camp.lost_budget)-10)<1e-9&&Number(camp.budget)===85,'impression share is weighted by eligible impressions');
// A level that could not be read is left out of the package and keeps its old rows.
await actor('','anon');await rpc('ads_ingest',token,pack({levels:{campaign:[row('2026-12-10','1',{cost:31})]},errors:['keyword: timeout']}));
await actor(boss);r=await rpc('ads_report','2026-12-08','2026-12-14');ok(r.items.some(x=>x.level==='keyword')&&r.platforms.find(p=>p.platform==='google').last_status==='partial','failed level keeps old data and is reported');
ok(!JSON.stringify(r).includes('token_hash'),'report never carries the key hash');

// Source codes: the website records a random code, Google later tells which keyword the click came from.
await actor('','anon');const touch=o=>rpc('ads_touch_log',o),gclid='Cj0KCQiA_test-click.id';
await touch({code:'7K2QF3',platform:'google',click_id:gclid,page:'/'});await touch({code:'7K2QF3',platform:'meta',click_id:'x'.repeat(20)});
await touch({code:'bad code',platform:'google'});await touch({code:'AAAAAA',platform:'tiktok'});await touch({});
await reject(()=>db.query('select * from ads_touches'),/permission denied/);
await db.exec('RESET ROLE');let t=(await db.query('select * from ads_touches')).rows;ok(t.length===1&&t[0].platform==='google','only well-formed codes are kept and a code cannot be overwritten');
await actor(boss);await db.query("insert into ads_leads(day,name,code) values('2026-12-10','Demo A','7K2QF3')");await db.query("insert into ads_leads(day,name,platform) values('2026-12-11','Demo B',null)");
await reject(()=>db.query("insert into ads_leads(day,name,code) values('2026-12-10','Demo','ZZZZZZ')"),/foreign key/);
r=await rpc('ads_report','2026-12-08','2026-12-14');ok(r.leads.find(l=>l.name==='Demo A').platform==='google'&&!r.leads.find(l=>l.name==='Demo A').mapped,'platform known at once, keyword not yet');
await actor('','anon');ok((await rpc('ads_ingest',token,pack({clicks:[{click_id:gclid,campaign_id:'1',campaign:'主系列',adgroup_id:'11',adgroup:'全屋',keyword:'jb renovation'},{click_id:'someone-else-click',campaign_id:'1',campaign:'x'}]}))).mapped===1,'only recorded clicks are matched');
await actor(boss);r=await rpc('ads_report','2026-12-08','2026-12-14');const a=r.leads.find(l=>l.name==='Demo A'),b=r.leads.find(l=>l.name==='Demo B');
ok(a.keyword==='jb renovation'&&a.adgroup_id==='11'&&a.mapped,'customer traced to the keyword');ok(b.platform===null,'customer without a code stays unknown');
// Flooding the public endpoint stops at 300 codes an hour.
await db.exec('RESET ROLE');await db.exec("insert into ads_touches(code,platform) select 'X'||i,'google' from generate_series(1000,1400) i");
await actor('','anon');await touch({code:'BBBBBB',platform:'google'});await db.exec('RESET ROLE');ok(!(await db.query("select 1 from ads_touches where code='BBBBBB'")).rows.length,'flood limit');
// Fixed codes for Facebook ads, change notes and rules.
await actor(boss);await rpc('ads_code_add','meta','fb01','全屋','视频 A');await reject(()=>rpc('ads_code_add','meta','FB01','x','y'),/已经用过/);
await db.query("insert into ads_leads(day,name,code) values('2026-12-12','Demo C','FB01')");r=await rpc('ads_report','2026-12-08','2026-12-14');ok(r.leads.find(l=>l.name==='Demo C').platform==='meta'&&r.codes[0].ad==='视频 A','fixed ad code traces the lead');
await db.query("insert into ads_changes(platform,day,summary) values('google','2026-12-12','改预算')");await reject(()=>db.query("insert into ads_changes(platform,day,summary,origin,key) values('google','2026-12-12','x','auto','k')"),/row-level security/);
await rpc('ads_rule_save','meta',30,50,100);await reject(()=>rpc('ads_rule_save','meta',50,30,100),/标准无效/);
ok((await rpc('ads_report','2026-12-08','2026-12-14')).platforms.find(p=>p.platform==='meta').rule.win===30,'rule saved per platform');
// Breakdowns: replace per day, snapshots keep only the newest, hours are grouped by weekday.
const part=(day,key,o={})=>({day,key,campaign_id:'1',impressions:10,clicks:2,cost:5,conversions:1,...o});
await actor('','anon');await reject(()=>rpc('ads_ingest',token,pack({breakdown:{secret:[]}})),/数据分项无效/);
const bd=()=>pack({breakdown:{hour:[part('2026-12-08','14'),part('2026-12-09','14'),part('2026-12-02','14')],device:[part('2026-12-08','MOBILE')],quality:[part('2026-12-14','11~5',{extra:{qs:4}})],negative:[part('2026-12-14','job~BROAD',{extra:{text:'job'}})]},changes:[{key:'k1',day:'2026-12-10',summary:'主系列：修改预算',campaign:'主系列'}]});
await rpc('ads_ingest',token,bd());await rpc('ads_ingest',token,bd());await actor(boss);r=await rpc('ads_report','2026-12-08','2026-12-14');
ok(r.breakdown.filter(x=>x.kind==='hour').map(x=>x.key).sort().join()==='2~14,3~14'&&Number(r.breakdown.find(x=>x.kind==='device').cost)===5,'hours by weekday, not doubled, only the chosen dates');ok(r.spans['google:hour'].from==='2026-12-08'&&r.spans['google:quality'].to==='2026-12-13','dates covered are reported');
await actor('','anon');await rpc('ads_ingest',token,pack({breakdown:{negative:[part('2026-12-14','used~BROAD',{extra:{text:'used'}})]}}));await actor(boss);r=await rpc('ads_report','2026-12-08','2026-12-14');
ok(r.breakdown.filter(x=>x.kind==='negative').map(x=>x.extra.text).join()==='used'&&r.breakdown.some(x=>x.kind==='quality'),'a new list replaces the old one, parts not sent stay');ok(r.changes.find(c=>c.origin==='auto').campaign==='主系列','a change knows its campaign');
await rpc('ads_ingest',token,pack({levels:{adgroup:[row('2026-12-10','11')]}}));ok((await rpc('ads_report','2026-12-08','2026-12-14')).history[0].adgroup==='全屋','daily history for the last 60 days');
await db.query("insert into ads_todo(key,state,until) values('google:x','skip',current_date+14),('google:old','done',current_date-1)");ok((await rpc('ads_report','2026-12-08','2026-12-14')).todo.map(t=>t.key).join()==='google:x','dismissed advice returns after two weeks');
await db.query("insert into ads_leads(day,name,stage) values('2026-12-12','Demo D','visited')");await reject(()=>db.query("insert into ads_leads(day,name,stage) values('2026-12-12','x','maybe')"),/ads_leads_stage_check/);
// Store and regional managers read the numbers, never customers, and change nothing.
{const full=await rpc('ads_report','2026-12-08','2026-12-14');ok(full.can_edit===true&&full.leads.some(l=>l.name==='Demo A'),'the boss edits and sees names');
await db.query("update ads_leads set stage='won',amount=12345,note='private note' where name='Demo A'");
const rows=async()=>[await db.query('select * from ads_leads order by id'),await db.query('select * from ads_changes order by id'),await db.query('select * from ads_todo order by key')].map(x=>x.rows);await db.exec('RESET ROLE');const kept=JSON.stringify(await rows());
for(const who of [manager,region]){await actor(who);const v=await rpc('ads_report','2026-12-08','2026-12-14'),text=JSON.stringify(v);
 ok(v.can_edit===false&&JSON.stringify(v.daily)===JSON.stringify(full.daily)&&JSON.stringify(v.items)===JSON.stringify(full.items)&&v.leads.length===full.leads.length,'same advertising numbers and customer totals');
 ok(!/Demo [A-D]|12345|private note|7K2QF3/.test(text)&&v.leads.every(l=>l.id===null&&l.name===null&&l.amount===null&&l.note===null),'no name, code, amount or note');
 for(const t of ['ads_leads','ads_changes','ads_todo','ads_touches'])ok(!(await db.query('select * from '+t)).rows.length,'no direct read of '+t);
 for(const t of ['ads_platforms','ads_daily','ads_breakdown'])await reject(()=>db.query('select * from '+t),/permission denied/);
 await reject(()=>rpc('ads_new_token','google'),/只有总经理/);await reject(()=>rpc('ads_rule_save','google',1,2,3),/只有总经理/);await reject(()=>rpc('ads_code_add','meta','ZZ99','a','b'),/只有总经理/);
 await reject(()=>db.query("insert into ads_leads(day,name) values('2026-12-01','x')"),/row-level security/);await reject(()=>db.query("insert into ads_changes(platform,day,summary) values('google','2026-12-12','x')"),/row-level security/);
 for(const q of ["update ads_leads set amount=1","delete from ads_leads","delete from ads_changes","delete from ads_todo"])await db.exec(q);}
await db.exec('RESET ROLE');ok(JSON.stringify(await rows())===kept,'their updates and deletes touched nothing');await actor(boss);}
await actor(manager);ok(!(await db.query('select * from ads_todo')).rows.length,'store managers cannot read the to-do table');await reject(()=>db.query("insert into ads_todo(key,state,until) values('y','done',current_date)"),/row-level security/);await actor(boss);
// Upgrading a database that already ran the first version keeps its rows.
await db.exec('RESET ROLE');const before=(await db.query('select count(*)::int n from ads_daily')).rows[0].n;await db.exec(migration);ok((await db.query('select count(*)::int n from ads_daily')).rows[0].n===before,'re-running keeps the data');await actor(boss);
// A new key switches the old one off.
const second=await rpc('ads_new_token','google');await actor('','anon');await reject(()=>rpc('ads_ingest',token,pack()),/同步密钥无效/);ok((await rpc('ads_ingest',second,{ping:'1'})).ok,'new key works');
console.log('PASS',checks,'ads dashboard database checks: access, key handling, replace-not-add sync, partial sync, source codes, leads, flood limit, rules');await db.close();

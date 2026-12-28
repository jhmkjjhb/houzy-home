// AI 问候存库：只给在职员工读；同一天只写一次，失败能再试但不会一直花钱；员工自己改不了内容。
import assert from 'node:assert/strict';import fs from 'node:fs';
const {PGlite}=await import(process.env.PGLITE_MODULE||'@electric-sql/pglite');const db=new PGlite();let n=0;const ok=(v,m)=>{assert.ok(v,m);n++;};
await db.exec(`CREATE ROLE anon;CREATE ROLE authenticated;CREATE ROLE service_role;CREATE SCHEMA auth;GRANT USAGE ON SCHEMA auth,public TO authenticated,anon,service_role;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$SELECT nullif(current_setting('t.uid',true),'')::uuid$$;
CREATE TABLE profiles(id uuid,active boolean,role text);`);
const id=k=>`00000000-0000-4000-8000-00000000000${k}`,roles=['staff','warehouse','finance','supervisor','logistics','customer','supplier'];
for(const [i,r] of roles.entries())await db.query('INSERT INTO profiles VALUES($1,true,$2)',[id(i+1),r]);await db.query("INSERT INTO profiles VALUES($1,false,'staff')",[id(9)]);
const sql=fs.readFileSync(new URL('../supabase/staff_greeting_migration.sql',import.meta.url),'utf8');await db.exec(sql);await db.exec(sql);
const as=async(role,uid,q,p=[])=>{await db.exec(`SET t.uid='${uid||''}';SET ROLE ${role}`);try{return (await db.query(q,p)).rows;}finally{await db.exec('RESET ROLE');}};
const today=async k=>(await as('authenticated',id(k),'SELECT staff_greeting_today() r'))[0].r,no=async(...a)=>{await assert.rejects(as(...a),/permission denied/);n++;};
for(let i=1;i<=5;i++)ok((await today(i)).make===true,roles[i-1]+' 能读，还没写就叫人写');
for(const k of [6,7,9])ok(await today(k)===null,'客户、厂家、停用的账号读不到');
await no('anon',null,'SELECT staff_greeting_today()');await no('authenticated',id(1),'SELECT * FROM staff_greetings');await no('authenticated',id(1),'SELECT staff_greeting_reserve()');await no('authenticated',id(1),"SELECT staff_greeting_save(current_date,'{}','{}')");
const reserve=async()=>(await as('service_role',null,'SELECT staff_greeting_reserve()::text r'))[0].r;
const d=await reserve();ok(d,'第一个人触发');ok(await reserve()===null,'同时第二个人不会再写一次');ok((await today(1)).make===false,'写着的时候不再叫');
for(let i=2;i<=3;i++){await db.exec("UPDATE staff_greetings SET started_at=now()-interval '11 minutes'");ok((await today(1)).make===true&&await reserve()===d,'失败 10 分钟后可再试');}
await db.exec("UPDATE staff_greetings SET started_at=now()-interval '11 minutes'");ok(await reserve()===null&&(await today(1)).make===false,'一天最多试 3 次');
await db.exec("INSERT INTO staff_greetings(day) VALUES(current_date-60)");
await as('service_role',null,'SELECT staff_greeting_save($1::date,$2::jsonb,$3::jsonb)',[d,'{"5":[["早","早","a","b","c"]]}','{}']);let r=await today(3);ok(r.lines['5'][0][0]==='早'&&r.make===false&&r.day===d,'写好就给大家用');
await as('service_role',null,'SELECT staff_greeting_save($1::date,$2::jsonb,$3::jsonb)',[d,'{"5":[]}','{}']);ok((await today(3)).lines['5'].length===1,'写好的不会被盖掉');
await db.exec('DELETE FROM staff_greetings WHERE lines IS NOT NULL');await reserve();ok((await db.query('SELECT 1 FROM staff_greetings WHERE day<current_date-31')).rows.length===0,'旧的自动清掉');
console.log('PASS '+n+' staff greeting db checks');

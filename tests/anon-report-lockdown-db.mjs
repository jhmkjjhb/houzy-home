// 为什么：没登录的人级别是空值，「级别 < 2 就拒绝」拦不住，营业报表曾被公开读到（2026-12-28 发现）
import fs from 'node:fs';import assert from 'node:assert/strict';
const {PGlite}=await import(process.env.RENO_PGLITE_MODULE||'@electric-sql/pglite');
const d=new PGlite();const names=['get_dashboard_kpis(date)','get_sst_summary(date,date)','get_staff_performance(date,date)','staff_override_mark_ready(uuid,uuid,text)','staff_override_ship_items(uuid,uuid,text,text,text,text)','drawing_upload(uuid,uuid,text)','drawing_confirm(uuid,uuid)'];
await d.exec('SET check_function_bodies=off;CREATE ROLE anon;CREATE ROLE authenticated;CREATE ROLE service_role;'+names.map(n=>'CREATE FUNCTION public.'+n+' RETURNS int LANGUAGE sql AS $$ select 1 $$;GRANT EXECUTE ON FUNCTION public.'+n+' TO anon;').join(''));
const m=fs.readFileSync(new URL('../supabase/anon_report_lockdown_migration.sql',import.meta.url),'utf8');await d.exec(m);await d.exec(m);let c=0;
for(const n of names)for(const [r,want] of [['anon',false],['authenticated',true],['service_role',true]]){const x=(await d.query("SELECT has_function_privilege('"+r+"','public."+n+"','execute') h")).rows[0].h;assert.equal(x,want,r+' '+n);c++;}
console.log('anon report lockdown: '+c+' checks passed');

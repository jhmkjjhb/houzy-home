// 开 3–5 期付款要按人开通：没开通的店员绕过页面直接写也不行；每期低于 5% 不行；收过款的单不能由店员改；店长和系统照旧。
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const { PGlite } = await import(process.env.PGLITE_MODULE || '@electric-sql/pglite');
const db = new PGlite(); let n = 0; const ok = (v, m) => { assert(v, m); n++; };
const U = { gm: '11111111-1111-4111-8111-111111111111', mgr: '22222222-2222-4222-8222-222222222222', yes: '33333333-3333-4333-8333-333333333333', no: '44444444-4444-4444-8444-444444444444', off: '55555555-5555-4555-8555-555555555555' };
const pick = (s, re) => { const m = s.match(re); assert(m, 'source function not found'); return m[0]; };
const stages = await readFile('supabase/order_pay_stages_migration.sql', 'utf8'), extra = await readFile('supabase/staff_extra_staff_migration.sql', 'utf8'), roles = await readFile('supabase/staff_extra_roles_migration.sql', 'utf8'), sql = await readFile('supabase/staff_installments_permission_migration.sql', 'utf8');
await db.exec(`CREATE ROLE authenticated; CREATE ROLE anon; CREATE SCHEMA auth; GRANT USAGE ON SCHEMA auth TO authenticated;
 CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
 CREATE TABLE profiles(id uuid PRIMARY KEY, role text, active boolean DEFAULT true, extra_roles text[] NOT NULL DEFAULT '{}');
 CREATE TABLE orders(id int PRIMARY KEY, status text DEFAULT 'pending_payment', installments int, pay_splits jsonb);
 CREATE TABLE order_payments(order_id int); GRANT ALL ON profiles, orders, order_payments TO authenticated;`);
await db.exec(pick(extra, /CREATE OR REPLACE FUNCTION public\.auth_user_level[\s\S]*?\n\$\$;/));
await db.exec(pick(stages, /CREATE OR REPLACE FUNCTION public\._order_splits[\s\S]*?END \$\$;/));
await db.exec(pick(roles, /CREATE OR REPLACE FUNCTION public\._guard_profile_roles[\s\S]*?EXECUTE FUNCTION public\._guard_profile_roles\(\);/));
await db.exec(sql); await db.exec(sql); n++;
await db.exec(`INSERT INTO profiles VALUES('${U.gm}','general_manager',true,'{}'),('${U.mgr}','store_manager',true,'{}'),('${U.yes}','staff',true,'{}'),('${U.no}','staff',true,'{}'),('${U.off}','staff',false,'{installments}')`);
const as = async (u, q) => { await db.exec(`SELECT set_config('request.jwt.claim.sub','${u || ''}',false); SET ROLE authenticated`); try { return await db.query(q); } finally { await db.exec('RESET ROLE'); } };
const no = async (p, re, m) => { try { await p; } catch (e) { return ok(re.test(e.message), m + ': ' + e.message); } assert.fail(m); };
await no(as(U.no, `UPDATE profiles SET extra_roles='{installments}' WHERE id='${U.no}'`), /总经理/, 'staff cannot switch it on for themselves');
await no(as(U.mgr, `UPDATE profiles SET extra_roles='{installments}' WHERE id='${U.no}'`), /总经理/, 'nor can a store manager');
await as(U.gm, `UPDATE profiles SET extra_roles='{installments}' WHERE id='${U.yes}'`); n++;
let id = 0; const open = async (u, k, sp) => { id++; await as(u, `INSERT INTO orders(id) VALUES(${id})`); return as(u, `UPDATE orders SET installments=${k}, pay_splits='${JSON.stringify(sp)}' WHERE id=${id}`); };   // 和开单页一样：先建单再写分期
for (const u of [U.no, U.yes]) { await open(u, 1, [100]); await open(u, 2, [20, 80]); n++; }
await no(open(U.no, 4, [40, 30, 20, 10]), /分 4 期要店长/, 'staff without the switch');
await no(open(U.no, 1, [40, 30, 30]), /分 3 期要店长/, 'cannot hide it by writing a wrong count');
await no(open(U.no, 4, null), /分 4 期要店长/, 'nor by leaving the split empty');
await no(as(U.no, `INSERT INTO orders(id,installments,pay_splits) VALUES(900,3,'[50,40,10]')`), /店长/, 'nor on insert');
await no(open(U.off, 3, [50, 40, 10]), /店长/, 'a disabled account has no permission');
for (const [k, s] of [[3, [50, 40, 10]], [4, [40, 30, 20, 10]], [5, [30, 20, 20, 20, 10]]]) { await open(U.yes, k, s); n++; }
await open(U.yes, 5, [5, 20, 25, 25, 25]); n++;
await no(open(U.yes, 4, [4, 36, 30, 30]), /5%/, 'first instalment under 5%');
await open(U.yes, 5, [30, 55, 5, 5, 5]); n++;
await no(open(U.yes, 5, [30, 30, 30, 6, 4]), /每期不能低于 5%/, 'each instalment at least 5%');
await open(U.yes, 2, [50, 50]); await db.query(`INSERT INTO order_payments VALUES(${id})`);
await no(as(U.yes, `UPDATE orders SET installments=4, pay_splits='[50,20,20,10]' WHERE id=${id}`), /收款记录/, 'not after money came in');
await open(U.mgr, 4, [10, 30, 30, 30]); n++; const mg = id; await as(U.no, `UPDATE orders SET status='paid' WHERE id=${mg}`); n++;   // 店员照常推进店长开的 4 期单
await open(null, 5, [10, 20, 20, 20, 30]); n++;
console.log('staff instalments db:', n, 'checks passed');

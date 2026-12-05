// 工资权限和锁：只有财务 / 管理层能看能改工资；普通员工、店长都看不到别人的工资；
// 已发的工资表锁住不能改，重新打开才能改；员工只看得到自己「已发」月份的工资单；实发、应发由数据库算。
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const { PGlite } = await import(process.env.PGLITE_MODULE || '@electric-sql/pglite');
const db = new PGlite();
const U = { fin: '11111111-1111-4111-8111-111111111111', a: '22222222-2222-4222-8222-222222222222', mgr: '33333333-3333-4333-8333-333333333333', gone: '44444444-4444-4444-8444-444444444444' };
await db.exec(`
 CREATE ROLE authenticated; CREATE ROLE anon;
 CREATE SCHEMA auth; GRANT USAGE ON SCHEMA auth TO authenticated, anon;
 CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
 GRANT USAGE ON SCHEMA public TO authenticated;
 CREATE TABLE stores(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text);
 INSERT INTO stores(id,name) VALUES ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','Austin');
 CREATE TABLE profiles(id uuid PRIMARY KEY, name text, role text, store_id uuid, active boolean DEFAULT true);
 INSERT INTO profiles VALUES ('${U.fin}','财务','finance',NULL,true),('${U.a}','阿明','staff','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',true),('${U.mgr}','店长','store_manager','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',true),('${U.gone}','离职','staff',NULL,false);
 CREATE TABLE orders(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), staff_id uuid, amount numeric, currency text, status text, created_at timestamptz);
 INSERT INTO orders(staff_id,amount,currency,status,created_at) VALUES ('${U.a}',10000,'MYR','paid','2026-11-10T03:00:00Z'),('${U.a}',5000,'MYR','draft','2026-11-11T03:00:00Z'),('${U.a}',2000,'MYR','completed','2026-10-30T03:00:00Z'),('${U.a}',3000,'MYR','cancelled','2026-11-12T03:00:00Z');
 CREATE FUNCTION public._is_finance() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER AS $$ SELECT EXISTS(SELECT 1 FROM profiles WHERE id=auth.uid() AND role IN ('finance','general_manager','admin','superadmin')) $$;
 GRANT EXECUTE ON FUNCTION public._is_finance() TO authenticated;
`);
const sql = await readFile(new URL('../supabase/payroll_migration.sql', import.meta.url), 'utf8');
await db.exec(sql); await db.exec(sql);
const as = who => db.exec(`RESET ROLE; SET ROLE authenticated; SET request.jwt.claim.sub = '${who}';`);
const one = async (q, p) => (await db.query(q, p)).rows[0];
let checks = 0; const ok = (v, m) => { assert.ok(v, m); checks++; };
const deny = async (p, m) => { await assert.rejects(p, /row-level security|只有财务|权限|42501/, m); checks++; };

await as(U.fin);
await db.query(`INSERT INTO payroll_staff(profile_id,base_salary,allowance,category,bank_account) VALUES ($1,3000,200,'local','1234567890')`, [U.a]);
const list = (await one('SELECT payroll_staff_list() d')).d;
ok(list.length === 3 && list.find(s => s.profile_id === U.a).pay.base_salary == 3000 && !list.some(s => s.profile_id === U.gone), 'finance sees active staff with pay data; disabled staff not listed');
const run = (await one(`INSERT INTO payroll_runs(month) VALUES ('2026-11') RETURNING id`)).id;
const ln = await one(`INSERT INTO payroll_lines(run_id,profile_id,staff_name,base,allowance,commission,ot,epf_ee,socso_ee,eis_ee,pcb,deduction,epf_er) VALUES ($1,$2,'阿明',3000,200,500,100,407,18.25,7.30,50,20,481) RETURNING gross,net`, [run, U.a]);
ok(Number(ln.gross) === 3800 && Number(ln.net) === 3297.45, 'gross and net worked out by the database: 3800 / 3297.45');
const ref = (await one(`SELECT payroll_sales_reference('2026-11') d`)).d;
ok(ref.length === 1 && Number(ref[0].amount) === 10000 && ref[0].orders === 1, 'sales reference counts only that month\'s real orders (no drafts/cancelled/other months)');

for (const who of [U.a, U.mgr]) {
 await as(who);
 ok((await one('SELECT count(*)::int n FROM payroll_staff')).n === 0 && (await one('SELECT count(*)::int n FROM payroll_lines')).n === 0, `${who === U.a ? 'staff' : 'store manager'} cannot see anyone's pay`);
 await deny(db.query('SELECT payroll_staff_list()'), 'non-finance cannot list pay');
 await deny(db.query(`INSERT INTO payroll_runs(month) VALUES ('2026-12')`), 'non-finance cannot create a payroll');
 await deny(db.query(`SELECT payroll_set_paid($1,true)`, [run]), 'non-finance cannot mark paid');
}
await as(U.a); ok((await one('SELECT my_payslips() d')).d.length === 0, 'draft month not visible on the payslip yet');

await as(U.fin); await db.query(`SELECT payroll_set_paid($1,true,'2026-11-30')`, [run]);
const upd = await db.query(`UPDATE payroll_lines SET bonus=999 WHERE run_id=$1`, [run]);
ok(upd.affectedRows === 0 && Number((await one('SELECT bonus FROM payroll_lines')).bonus) === 0, 'paid payroll is locked (edits do nothing)');
await deny(db.query(`INSERT INTO payroll_lines(run_id,profile_id) VALUES ($1,$2)`, [run, U.mgr]), 'cannot add people to a paid payroll');

await as(U.a); const mine = (await one('SELECT my_payslips() d')).d;
ok(mine.length === 1 && mine[0].month === '2026-11' && Number(mine[0].net) === 3297.45 && mine[0].bank_account === '1234567890', 'employee sees own paid payslip');
await as(U.mgr); ok((await one('SELECT my_payslips() d')).d.length === 0, 'others do not see it');

await as(U.fin); await db.query(`SELECT payroll_set_paid($1,false)`, [run]);
await db.query(`UPDATE payroll_lines SET deduction=5000 WHERE run_id=$1`, [run]);
ok(Number((await one('SELECT net FROM payroll_lines')).net) < 0, 'reopened payroll can be edited');
await assert.rejects(db.query(`SELECT payroll_set_paid($1,true)`, [run]), /负数/); checks++;
console.log('payroll db: ' + checks + ' checks passed');

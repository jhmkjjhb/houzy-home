// 门店预算：只有财务 / 管理层能看能改，店长、店员看不到；同一门店同月同项只有一条（改就是覆盖）；
// 门店开销多了「广告」小类：Google / Facebook 等自动标广告，财务也能手动改成广告。
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const { PGlite } = await import(process.env.PGLITE_MODULE || '@electric-sql/pglite');
const db = new PGlite();
const U = { fin: '11111111-1111-4111-8111-111111111111', mgr: '22222222-2222-4222-8222-222222222222', st: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' };
await db.exec(`
 CREATE ROLE authenticated; CREATE ROLE anon;
 CREATE SCHEMA auth; GRANT USAGE ON SCHEMA auth TO authenticated, anon;
 CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
 GRANT USAGE ON SCHEMA public TO authenticated;
 CREATE TABLE stores(id uuid PRIMARY KEY, name text); INSERT INTO stores VALUES ('${U.st}','Austin');
 CREATE TABLE profiles(id uuid PRIMARY KEY, role text, store_id uuid);
 INSERT INTO profiles VALUES ('${U.fin}','finance',NULL),('${U.mgr}','store_manager','${U.st}');
 CREATE FUNCTION public._is_finance() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER AS $$ SELECT EXISTS(SELECT 1 FROM profiles WHERE id=auth.uid() AND role IN ('finance','general_manager','admin','superadmin')) $$;
 CREATE FUNCTION public._expense_manager(s uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER AS $$ SELECT EXISTS(SELECT 1 FROM profiles WHERE id=auth.uid() AND role='store_manager' AND store_id=s) $$;
 GRANT EXECUTE ON FUNCTION public._is_finance(), public._expense_manager(uuid) TO authenticated;
 CREATE TABLE renovation_expenses(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), store_id uuid, category text, payee text NOT NULL DEFAULT '', note text NOT NULL DEFAULT '', status text DEFAULT 'paid', created_by uuid, amount numeric DEFAULT 100, spent_on date DEFAULT current_date, currency text DEFAULT 'MYR'); GRANT SELECT ON renovation_expenses TO authenticated;
`);
// 先跑原来的开销小类脚本（建列、约束、触发器），再跑本次脚本
await db.exec(await readFile(new URL('../supabase/expense_overhead_type_migration.sql', import.meta.url), 'utf8'));
await db.exec(`INSERT INTO renovation_expenses(store_id,category,payee) VALUES ('${U.st}','overhead','Meta Platforms'),('${U.st}','overhead','Ikea')`);
const sql = await readFile(new URL('../supabase/store_budget_migration.sql', import.meta.url), 'utf8');
await db.exec(sql); await db.exec(sql);
const as = who => db.exec(`RESET ROLE; SET ROLE authenticated; SET request.jwt.claim.sub = '${who}';`);
const one = async (q, p) => (await db.query(q, p)).rows[0];
let checks = 0; const ok = (v, m) => { assert.ok(v, m); checks++; };

ok((await one(`SELECT overhead_type t FROM renovation_expenses WHERE payee='Meta Platforms'`)).t === 'ads', 'existing Facebook/Meta store expense tagged as ads');
ok((await one(`SELECT overhead_type t FROM renovation_expenses WHERE payee='Ikea'`)).t === null, 'unrelated expense left alone');
await db.exec(`INSERT INTO renovation_expenses(store_id,category,payee,note) VALUES ('${U.st}','overhead','Google Asia','12月广告')`);
ok((await one(`SELECT overhead_type t FROM renovation_expenses WHERE payee='Google Asia'`)).t === 'ads', 'new Google ad expense guessed as ads');

await as(U.fin);
const ikea = (await one(`SELECT id FROM renovation_expenses WHERE payee='Ikea'`)).id;
await db.query(`SELECT expense_set_overhead_type($1,'ads')`, [ikea]);
ok((await one(`SELECT overhead_type t FROM renovation_expenses WHERE id=$1`, [ikea])).t === 'ads', 'finance can set an expense to ads');
await db.query(`INSERT INTO store_budgets(store_id,month,item,amount) VALUES ($1,'2026-12','rent',5000),($1,'2026-12','ads',2000)`, [U.st]);
await db.query(`INSERT INTO store_budgets(store_id,month,item,amount) VALUES ($1,'2026-12','rent',5500) ON CONFLICT (store_id,month,item) DO UPDATE SET amount=excluded.amount`, [U.st]);
ok((await db.query(`SELECT * FROM store_budgets WHERE item='rent'`)).rows.length === 1 && Number((await one(`SELECT amount FROM store_budgets WHERE item='rent'`)).amount) === 5500, 'one budget per store/month/item; saving again overwrites');
ok((await one(`SELECT updated_by FROM store_budgets WHERE item='rent'`)).updated_by === U.fin, 'records who changed the budget');
await assert.rejects(db.query(`INSERT INTO store_budgets(store_id,month,item,amount) VALUES ($1,'2026-12','party',1)`, [U.st]), /check/i); checks++;

await as(U.mgr);
ok((await one('SELECT count(*)::int n FROM store_budgets')).n === 0, 'store manager cannot see budgets');
await assert.rejects(db.query(`INSERT INTO store_budgets(store_id,month,item,amount) VALUES ($1,'2026-11','rent',1)`, [U.st]), /row-level security/); checks++;
console.log('store budget db: ' + checks + ' checks passed');

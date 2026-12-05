// 兑换人民币：被记成门店开销的马币换汇，改记后不再算开销（撤掉），总账里马币转出 + 人民币转入配成一对换汇；
// 总账里已有对得上的就直接用（不重复记）；银行对账认它已处理；只有财务能做；非马币、已撤销、非门店开销都不行。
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
 CREATE TABLE profiles(id uuid PRIMARY KEY, role text); INSERT INTO profiles VALUES ('${U.fin}','finance'),('${U.mgr}','store_manager');
 CREATE FUNCTION public._is_finance() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER AS $$ SELECT EXISTS(SELECT 1 FROM profiles WHERE id=auth.uid() AND role='finance') $$;
 GRANT EXECUTE ON FUNCTION public._is_finance() TO authenticated;
 CREATE TABLE renovation_projects(id uuid PRIMARY KEY, contract_no text); CREATE TABLE renovation_work_orders(id uuid PRIMARY KEY, group_name text); CREATE TABLE orders(id uuid PRIMARY KEY, order_no text);
 CREATE TABLE finance_assets(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), store_id uuid, bank_key text, months int, status text);
 CREATE TABLE renovation_expenses(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), store_id uuid, project_id uuid, work_order_id uuid, order_id uuid, category text, payee text DEFAULT '', amount numeric, currency text DEFAULT 'MYR',
  status text, spent_on date, paid_on date, paid_account text, overhead_type text, closed_reason text, bank_key text, created_by uuid);
 CREATE TABLE company_ledger_entries(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), entry_date date, currency text, account_name text DEFAULT '', direction text, entry_kind text DEFAULT 'unclassified', amount numeric,
  description text DEFAULT '', counterparty text DEFAULT '', pair_key text NOT NULL DEFAULT '', source_key text UNIQUE, review_note text DEFAULT '', status text DEFAULT 'review', expense_id uuid, expense_where text DEFAULT '', created_at timestamptz DEFAULT now());
 -- A：银行流水归过来的门店开销，总账里有一笔归到它；国内流水里有一笔对得上的人民币收入
 INSERT INTO renovation_expenses(id,store_id,category,payee,amount,status,spent_on,paid_on,paid_account,overhead_type,bank_key) VALUES
  ('e0000000-0000-4000-8000-000000000001','${U.st}','overhead','Wise',3000,'paid','2026-12-01','2026-12-01','UOB 马币','other','BANK-1'),
  ('e0000000-0000-4000-8000-000000000002','${U.st}','overhead','Transfer',1000,'paid','2026-12-03','2026-12-03','UOB 马币',NULL,NULL),
  ('e0000000-0000-4000-8000-000000000003','${U.st}','overhead','SGD thing',500,'paid','2026-12-03','2026-12-03',NULL,NULL,NULL),
  ('e0000000-0000-4000-8000-000000000004','${U.st}','material','Tiles',800,'paid','2026-12-03','2026-12-03',NULL,NULL,NULL);
 UPDATE renovation_expenses SET currency='SGD' WHERE payee='SGD thing';
 INSERT INTO company_ledger_entries(entry_date,currency,direction,entry_kind,amount,status,expense_id,account_name) VALUES ('2026-12-01','MYR','out','operating_expense',3000,'confirmed','e0000000-0000-4000-8000-000000000001','UOB 马币');
 INSERT INTO company_ledger_entries(entry_date,currency,direction,amount,status,account_name) VALUES ('2026-12-03','CNY','in',4650,'review','国内银行');
`);
const sql = await readFile(new URL('../supabase/expense_fx_exchange_migration.sql', import.meta.url), 'utf8');
await db.exec(sql); await db.exec(sql);
const as = who => db.exec(`RESET ROLE; SET ROLE authenticated; SET request.jwt.claim.sub = '${who}';`);
const one = async (q, p) => (await db.query(q, p)).rows[0];
let checks = 0; const ok = (v, m) => { assert.ok(v, m); checks++; };
const E1 = 'e0000000-0000-4000-8000-000000000001', E2 = 'e0000000-0000-4000-8000-000000000002';

await as(U.mgr);
await assert.rejects(db.query(`SELECT expense_to_fx_exchange($1,'{"cny_amount":4650}')`, [E1]), /只有财务/); checks++;
await as(U.fin);
await assert.rejects(db.query(`SELECT expense_to_fx_exchange($1,'{}')`, [E1]), /人民币/); checks++;
const r = (await one(`SELECT expense_to_fx_exchange($1,'{"cny_amount":4650}') r`, [E1])).r;
await db.exec('RESET ROLE');
const e1 = await one(`SELECT status, closed_reason, overhead_type FROM renovation_expenses WHERE id=$1`, [E1]);
ok(e1.status === 'void' && /^改记为兑换人民币/.test(e1.closed_reason) && e1.overhead_type === null, 'expense voided so it no longer counts as store cost');
const pair = (await db.query(`SELECT * FROM company_ledger_entries WHERE pair_key=$1 ORDER BY currency DESC`, [r.pair_key])).rows;
ok(pair.length === 2 && pair.every(x => x.entry_kind === 'fx_exchange' && x.status === 'confirmed'), 'ledger has one fx pair: MYR out + CNY in');
ok((await one(`SELECT count(*)::int n FROM company_ledger_entries`)).n === 2, 'reused the existing ledger rows — nothing duplicated');
ok(pair.find(x => x.currency === 'MYR').expense_id === null && /1\.55/.test(r.rate), 'MYR side no longer points at the expense; rate 1 MYR = 1.55 CNY');
await as(U.fin);
const keys = (await one(`SELECT renovation_expense_bank_keys(ARRAY['BANK-1']) k`)).k;
ok(keys.length === 1 && /兑换人民币/.test(keys[0].where), 'bank reconciliation treats the bank row as handled (兑换人民币)');
await assert.rejects(db.query(`SELECT expense_to_fx_exchange($1,'{"cny_amount":1}')`, [E1]), /已经撤销/); checks++;
await assert.rejects(db.query(`SELECT expense_to_fx_exchange('e0000000-0000-4000-8000-000000000003','{"cny_amount":1}')`), /马币/); checks++;
await assert.rejects(db.query(`SELECT expense_to_fx_exchange('e0000000-0000-4000-8000-000000000004','{"cny_amount":1}')`), /门店/); checks++;
// B：总账里没有对得上的 → 两边都新记
const r2 = (await one(`SELECT expense_to_fx_exchange($1,'{"cny_amount":1540,"cny_account":"支付宝"}') r`, [E2])).r;
await db.exec('RESET ROLE');
const p2 = (await db.query(`SELECT * FROM company_ledger_entries WHERE pair_key=$1`, [r2.pair_key])).rows;
ok(p2.length === 2 && p2.find(x => x.currency === 'CNY').account_name === '支付宝' && Number(p2.find(x => x.currency === 'MYR').amount) === 1000, 'no match in ledger → both sides recorded new');
console.log('expense fx exchange db: ' + checks + ' checks passed');

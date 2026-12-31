// 公司总账记账：换汇一步记两边（配对、汇率、直接确认、余额两边各自变）；同币种转账两边金额必须一样；
// 只有财务能记；凭证只能挂自己上传好的文件。
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const { PGlite } = await import(process.env.PGLITE_MODULE || '@electric-sql/pglite');
const db = new PGlite();
const FIN = '33333333-3333-4333-8333-333333333333', STAFF = '11111111-1111-4111-8111-111111111111';
await db.exec(`
 CREATE ROLE authenticated; CREATE ROLE anon;
 CREATE SCHEMA auth; GRANT USAGE ON SCHEMA auth TO authenticated, anon;
 CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
 CREATE SCHEMA storage; GRANT USAGE ON SCHEMA storage TO authenticated, anon;
 CREATE TABLE storage.objects(id uuid DEFAULT gen_random_uuid(), bucket_id text, name text);
 CREATE TABLE public.profiles(id uuid PRIMARY KEY, role text, active boolean DEFAULT true);
 INSERT INTO profiles VALUES ('${FIN}','finance',true),('${STAFF}','staff',true);
 GRANT USAGE ON SCHEMA public TO authenticated;
 CREATE FUNCTION public._is_finance() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
  SELECT EXISTS(SELECT 1 FROM profiles p WHERE p.id=auth.uid() AND p.active AND p.role IN ('finance','admin')) $$;
 GRANT EXECUTE ON FUNCTION public._is_finance() TO authenticated;
`);
for (const f of ['company_ledger_migration.sql', 'ledger_bookkeeping_migration.sql', 'ledger_bookkeeping_migration.sql'])
  await db.exec(await readFile(new URL('../supabase/' + f, import.meta.url), 'utf8'));
const as = who => db.exec(`RESET ROLE; SET ROLE authenticated; SET request.jwt.claim.sub = '${who}';`);
const root = () => db.exec('RESET ROLE');
const xfer = d => db.query('SELECT public.company_ledger_transfer($1::jsonb) r', [JSON.stringify(d)]).then(r => r.rows[0].r);
const bal = async () => { await root(); return Object.fromEntries((await db.query(`SELECT account_name||'/'||currency k, sum(CASE direction WHEN 'in' THEN amount ELSE -amount END)::float v FROM company_ledger_entries WHERE status='confirmed' GROUP BY 1`)).rows.map(r => [r.k, r.v])); };
let checks = 0; const ok = (v, m) => { assert.ok(v, m); checks++; };

await as(STAFF);
await assert.rejects(xfer({ from_account: 'UOB 马币', from_currency: 'MYR', from_amount: 1000, to_account: '国内银行', to_currency: 'CNY', to_amount: 1540 }), /仅公司财务/); checks++;

await as(FIN);
const r = await xfer({ date: '2026-12-05', from_account: 'UOB 马币', from_currency: 'MYR', from_amount: 10000, to_account: '国内银行', to_currency: 'CNY', to_amount: 15400, note: '付佛山货款' });
ok(/^FX-20261205-/.test(r.pair_key), 'exchange gets a pair number: ' + r.pair_key);
ok(r.rate === '汇率 1 马币 = 1.5400 人民币', 'rate is written as 1 ringgit = x RMB: ' + r.rate);
await root(); const two = (await db.query('SELECT * FROM company_ledger_entries WHERE pair_key=$1 ORDER BY direction', [r.pair_key])).rows;
ok(two.length === 2 && two.every(x => x.status === 'confirmed' && x.entry_kind === 'fx_exchange'), 'both sides recorded, confirmed, as 币种兑换');
ok(two.find(x => x.direction === 'out').currency === 'MYR' && Number(two.find(x => x.direction === 'in').amount) === 15400, 'out of the ringgit account, into the RMB account');
const b = await bal(); ok(b['UOB 马币/MYR'] === -10000 && b['国内银行/CNY'] === 15400, 'each side balance moves in its own currency');

await as(FIN);
await assert.rejects(xfer({ from_account: 'UOB 马币', from_currency: 'MYR', from_amount: 500, to_account: '马币现金', to_currency: 'MYR', to_amount: 490 }), /金额要一样/); checks++;
await assert.rejects(xfer({ from_account: 'UOB 马币', from_currency: 'MYR', from_amount: 500, to_account: 'UOB 马币', to_currency: 'MYR', to_amount: 500 }), /同一个户口/); checks++;
const t = await xfer({ from_account: 'UOB 马币', from_currency: 'MYR', from_amount: 500, to_account: '马币现金', to_currency: 'MYR', to_amount: 500 });
ok(/^TR-/.test(t.pair_key) && t.rate === null, 'same-currency move is a transfer with no rate');

// 凭证：只能挂自己上传好的
await root(); await db.query(`INSERT INTO storage.objects(bucket_id,name) VALUES ('renovation-expenses',$1),('renovation-expenses',$2)`, [`${FIN}/r.jpg`, `${STAFF}/x.jpg`]);
const id = two[0].id; await as(FIN);
await db.query('SELECT public.company_ledger_set_docs($1,$2::jsonb)', [id, JSON.stringify([`${FIN}/r.jpg`])]);
await root(); ok((await db.query('SELECT docs FROM company_ledger_entries WHERE id=$1', [id])).rows[0].docs[0] === `${FIN}/r.jpg`, 'receipt photo attached');
await as(FIN);
await assert.rejects(db.query('SELECT public.company_ledger_set_docs($1,$2::jsonb)', [id, JSON.stringify([`${STAFF}/x.jpg`])]), /别人的文件/); checks++;
await assert.rejects(db.query('SELECT public.company_ledger_set_docs($1,$2::jsonb)', [id, JSON.stringify([`${FIN}/missing.jpg`])]), /还没上传好/); checks++;
await assert.rejects(xfer({ from_account: 'A', from_currency: 'MYR', from_amount: 1, to_account: 'B', to_currency: 'CNY', to_amount: 1, docs: [`${FIN}/missing.jpg`] }), /还没上传好/); checks++;
await as(STAFF);
await assert.rejects(db.query('SELECT public.company_ledger_set_docs($1,$2::jsonb)', [id, '[]']), /仅公司财务/); checks++;
// 换汇先入账、发票后补：只有没传凭证的换汇要补；补上或作废就不再提醒；普通转账、以前的换汇不追
await root(); await db.exec(`CREATE TABLE IF NOT EXISTS renovation_expenses(id uuid, status text, paid_account text, source text, bank_status text, paid_on date);
 ALTER TABLE company_ledger_entries ADD COLUMN IF NOT EXISTS asset_id uuid, ADD COLUMN IF NOT EXISTS expense_id uuid, ADD COLUMN IF NOT EXISTS income_project_id uuid, ADD COLUMN IF NOT EXISTS income_order_id uuid, ADD COLUMN IF NOT EXISTS income_note text DEFAULT '';
 CREATE FUNCTION _ledger_open_uob(text,text,text,numeric,date,text) RETURNS uuid LANGUAGE sql AS 'SELECT NULL::uuid';
 CREATE TABLE sent(title text, url text); CREATE FUNCTION _push_finance() RETURNS uuid[] LANGUAGE sql AS 'SELECT NULL::uuid[]';
 CREATE FUNCTION _push_send(uuid[],text,text,text,text) RETURNS void LANGUAGE sql AS 'INSERT INTO sent VALUES($2,$4)';`);
const mig = await readFile(new URL('../supabase/fx_doc_later_migration.sql', import.meta.url), 'utf8'); await db.exec(mig); await db.exec(mig);
const due = async () => { await root(); return (await db.query("SELECT (public._finance_unattributed()->>'fx_no_doc')::int n")).rows[0].n; };
ok(await due() === 0, 'exchanges recorded before are not chased');
const fx = d => xfer({ from_account: 'UOB 马币', from_currency: 'MYR', from_amount: 100, to_account: '国内银行', to_currency: 'CNY', to_amount: 154, ...d });
await as(FIN); const f1 = await fx(); ok(await due() === 1, 'an exchange without an invoice is recorded once as due'); ok(Number((await bal())['国内银行/CNY']) === 15554, 'and already counts in the balance');
await as(FIN); await fx({ docs: [`${FIN}/r.jpg`] }); await as(FIN); await xfer({ from_account: 'UOB 马币', from_currency: 'MYR', from_amount: 5, to_account: '马币现金', to_currency: 'MYR', to_amount: 5 }); ok(await due() === 1, 'not with an invoice, not for a plain transfer');
await root(); await db.exec('SELECT _push_unattributed_digest()'); const mon = (await db.query("SELECT extract(isodow FROM now() AT TIME ZONE 'Asia/Kuala_Lumpur')::int d")).rows[0].d === 1; ok((await db.query("SELECT count(*)::int n FROM sent WHERE url LIKE '%todo=doc'")).rows[0].n === (mon ? 1 : 0), 'reminder is sent on Mondays only');
await as(FIN); await db.query('SELECT public.company_ledger_set_docs($1,$2::jsonb)', [f1.out_id, JSON.stringify([`${FIN}/r.jpg`])]); ok(await due() === 0, 'adding the invoice clears it');
await as(FIN); const f2 = await fx(); await root(); await db.query("UPDATE company_ledger_entries SET status='void' WHERE id=$1", [f2.out_id]); ok(await due() === 0, 'so does voiding it');
await as(STAFF); await assert.rejects(fx(), /仅公司财务/); checks++; await assert.rejects(db.query('SELECT public._finance_unattributed()'), /permission/); checks++;
console.log('ledger bookkeeping db: ' + checks + ' checks passed');

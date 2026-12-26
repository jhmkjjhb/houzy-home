// UOB 流水自动记进总账：同一笔绝不能记两次（重复导入、以前整份导过、换了描述），成本也不能算两次
// （请款已付过的，总账不能再归一次）；在流水页归好，总账同时归好；别的银行的流水不能混进来；已关账的月份不动。
import fs from 'node:fs';import assert from 'node:assert/strict';
const {PGlite}=await import(process.env.RENO_PGLITE_MODULE||'@electric-sql/pglite');const db=new PGlite();let n=0;const ok=(v,m)=>{assert(v,m);n++;};
const id=i=>`00000000-0000-4000-8000-0000000000${String(i).padStart(2,'0')}`,F=id(1),A=id(2),ST=id(4),P=id(5),O=id(6);
await db.exec(`SET check_function_bodies=off;CREATE ROLE anon;CREATE ROLE authenticated;CREATE SCHEMA auth;GRANT USAGE ON SCHEMA auth TO authenticated;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$SELECT nullif(current_setting('t.uid',true),'')::uuid$$;
CREATE TABLE profiles(id uuid PRIMARY KEY,role text);INSERT INTO profiles VALUES('${F}','finance'),('${A}','store_manager');
CREATE FUNCTION _is_finance() RETURNS bool LANGUAGE sql SECURITY DEFINER AS $$SELECT EXISTS(SELECT 1 FROM profiles WHERE id=auth.uid() AND role='finance')$$;
CREATE FUNCTION _expense_project_ok(p uuid) RETURNS bool LANGUAGE sql AS $$SELECT true$$;CREATE TABLE lk(d date);CREATE FUNCTION _finance_locked_through() RETURNS date LANGUAGE sql AS $$SELECT max(d) FROM lk$$;
CREATE TABLE stores(id uuid PRIMARY KEY,name text,is_entity bool DEFAULT false);INSERT INTO stores VALUES('${ST}','001 Austin');
CREATE TABLE orders(id uuid PRIMARY KEY,order_no text,store_id uuid,status text,currency text);INSERT INTO orders VALUES('${O}','J1','${ST}','confirmed','MYR');
CREATE TABLE renovation_projects(id uuid PRIMARY KEY,contract_no text,store_id uuid);INSERT INTO renovation_projects VALUES('${P}','HZ-1','${ST}');
CREATE TABLE renovation_work_orders(id uuid PRIMARY KEY,project_id uuid,group_name text,cancelled_at timestamptz);
CREATE TABLE renovation_payments(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),project_id uuid,kind text,amount numeric,voided_at timestamptz);
CREATE TABLE order_finance_items(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),order_id uuid,kind text,amount numeric,voided_at timestamptz);
CREATE TABLE finance_assets(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),store_id uuid,name text,amount numeric,months int,bank_key text,status text DEFAULT 'active');
CREATE TABLE renovation_expenses(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),source text DEFAULT 'request',bank_key text,order_id uuid,currency text DEFAULT 'MYR',store_id uuid DEFAULT '${ST}',project_id uuid,work_order_id uuid,category text,payee text DEFAULT 'x',payee_bank text,amount numeric,sst numeric,doc_type text,doc_no text,docs jsonb,spent_on date,note text,status text,created_by uuid,approved_by uuid,approved_at timestamptz,paid_by uuid,paid_at timestamptz,paid_on date,paid_ref text,paid_account text,advanced_by text,orig_currency text,orig_amount numeric,fx_rate numeric,fx_est_rate numeric,fx_final bool,bank_status text,bank_note text,bank_checked_at timestamptz,bank_checked_by uuid);
CREATE TABLE company_ledger_entries(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),entry_date date,currency text,account_name text DEFAULT '',direction text,entry_kind text DEFAULT 'unclassified',amount numeric,category text DEFAULT '',description text DEFAULT '',counterparty text DEFAULT '',project_ref text DEFAULT '',voucher_ref text DEFAULT '',pair_key text DEFAULT '',source_file text DEFAULT '',source_key text UNIQUE DEFAULT gen_random_uuid()::text,review_note text DEFAULT '',status text DEFAULT 'review',created_at timestamptz DEFAULT clock_timestamp(),expense_id uuid,expense_where text DEFAULT '',asset_id uuid,income_project_id uuid,income_order_id uuid,income_note text DEFAULT '',bank_key text);`);
await db.exec(fs.readFileSync('tests/fixtures/statement-ledger-functions.sql','utf8'));await db.exec('CREATE TRIGGER rr BEFORE UPDATE ON company_ledger_entries FOR EACH ROW EXECUTE FUNCTION _company_ledger_require_reason()');
const sql=fs.readFileSync('supabase/finance_statement_ledger_migration.sql','utf8');await db.exec(sql);await db.exec(sql);
const as=async(u,q,p=[])=>{await db.exec(`SET t.uid='${u}';SET ROLE authenticated`);try{return (await db.query(q,p)).rows[0].r;}finally{await db.exec('RESET ROLE');}};
const bad=async(f,re,m)=>{await assert.rejects(f,e=>re.test(e.message)||assert.fail(m+': '+e.message),m);n++;};
const L=(d,side,amount,desc='',ref,x='')=>({key:`bank:${d}:${side}:${amount.toFixed(2)}:${desc}${x}`,d,side,amount,desc,cp:'',ref}),post=(ls,ac=['2263089059'],u=F)=>as(u,'SELECT finance_statement_post($1,$2) r',[JSON.stringify(ls),ac]);
const one=async(q,p)=>(await db.query(q,p)).rows[0],cnt=async()=>(await one('SELECT count(*)::int c FROM company_ledger_entries')).c,row=k=>one('SELECT * FROM company_ledger_entries WHERE source_key=$1',['stmt:'+k]);
const exp=async(amount,on,x={})=>(await one(`INSERT INTO renovation_expenses(status,amount,paid_on,spent_on,bank_status,paid_account,project_id) VALUES('paid',$1,$2,$2,$3,$4,$5) RETURNING id`,[amount,on,x.bs||null,x.acct||null,x.p||null])).id;
const U='UOB 2263089059 HOUZY';await db.query(`INSERT INTO company_ledger_entries(entry_date,currency,account_name,direction,amount) VALUES('2026-11-26','MYR',$1,'out',50),('2026-11-26','MYR',$1,'out',50)`,[U]);
await bad(()=>post([],[],A),/只有财务/,'finance only');await bad(()=>post([L('2026-12-01','in',5)],['8001234567']),/不是公司的 UOB/,'another bank');await bad(()=>post([{key:'x',d:'2026-12-01',side:'in',amount:1}]),/不完整/,'garbage');ok(await cnt()===2,'nothing written');
// —— 不重复
const file=[L('2026-11-26','out',50,'a'),L('2026-11-26','out',50,'b'),L('2026-11-26','out',50,'c'),L('2026-12-01','in',12.34,'Interest'),L('2026-12-02','out',310,'TNB'),L('2026-12-03','out',2000,'Tiles'),L('2026-12-04','in',5000,'cust'),L('2026-12-05','out',900,'Glass')];
let r=await post(file);ok(r.inserted===6&&r.existed===2&&await cnt()===8,'two were there already, third identical one is new');ok((await row(file[4].key)).status==='review'&&(await row(file[4].key)).account_name===U,'same account, waiting for finance');
r=await post(file);ok(r.inserted===0&&await cnt()===8,'same file twice');r=await post(file.map(l=>({...l,key:l.key+' csv'})));ok(r.inserted===0&&await cnt()===8,'same month exported in another format');
r=await post([file[5],file[4]]);ok(r.inserted===0,'part of the file, other order');await db.query(`UPDATE company_ledger_entries SET status='void' WHERE source_key=$1`,['stmt:'+file[7].key]);r=await post(file);ok(r.inserted===0&&r.lines[7].done,'finance voided it: stays voided');await db.query(`UPDATE company_ledger_entries SET status='review' WHERE source_key=$1`,['stmt:'+file[7].key]);
// —— 归到…：总账同时归好，只算一次成本
const fb=l=>as(F,'SELECT to_jsonb(renovation_expense_from_bank($1)) r',[JSON.stringify({bank_key:l.key,amount:l.amount,paid_on:l.d,description:l.desc,store_id:ST})]);
await fb(file[4]);let g=await row(file[4].key);ok(g.expense_id&&g.status==='confirmed'&&g.expense_where==='001 Austin · 门店开销','filed on the statement page = filed in the ledger');
await as(F,'SELECT company_ledger_to_expense($1,$2) r',[(await row(file[7].key)).id,JSON.stringify({store_id:ST})]);await bad(()=>fb(file[7]),/已经归过了/,'filed in the ledger: cannot be filed again from the statement');
await as(F,'SELECT finance_bank_interest($1) r',[JSON.stringify({bank_key:file[3].key,amount:12.34,paid_on:'2026-12-01',description:'Interest'})]);ok(await cnt()===8&&(await row(file[3].key)).income_note==='银行利息','interest uses the same line');
r=await post(file);ok(r.inserted===0&&r.lines[3].done&&r.lines[4].done&&r.lines[7].done&&!r.lines[5].done,'shown as done next time');
// —— 对上了请款
const e1=await exp(2000,'2026-12-02',{p:P}),t=(await row(file[5].key)).id;
await bad(()=>as(F,'SELECT company_ledger_to_expense($1,$2) r',[t,JSON.stringify({store_id:ST})]),/成本会算两次/,'a paid request exists: pair it, do not file again');
await db.query(`UPDATE company_ledger_entries SET category='租金' WHERE id=$1`,[t]);ok((await as(F,'SELECT finance_ledger_auto_classify() r')).store===0,'auto filing leaves it alone too');
await bad(()=>post([{...file[4+3],ref:{kind:'expense',id:e1}}]).then(async()=>{const q=L('2026-12-09','out',7,'z',{kind:'expense',id:e1});await post([q]);}),/对不上/,'amounts must agree');ok(!(await row(L('2026-12-09','out',7,'z').key)),'and nothing half done');
await post([{...file[5],ref:{kind:'expense',id:e1}}]);g=await row(file[5].key);ok(g.expense_id===e1&&g.expense_where==='整装 HZ-1 · 整单公共'&&g.status==='confirmed','linked to the request');
ok((await one('SELECT count(*)::int c FROM renovation_expenses WHERE amount=2000')).c===1,'cost counted once');await post([{...file[5],ref:{kind:'expense',id:e1}}]);ok(true,'retry is harmless');
// —— 收款、退款
const rp=(await one(`INSERT INTO renovation_payments(project_id,kind,amount) VALUES('${P}','receipt',5000) RETURNING id`)).id,rf=(await one(`INSERT INTO order_finance_items(order_id,kind,amount) VALUES('${O}','refund',88) RETURNING id`)).id;
await post([{...file[6],ref:{kind:'renovation',id:rp}}]);g=await row(file[6].key);ok(g.income_project_id===P&&g.entry_kind==='income'&&/HZ-1/.test(g.income_note),'customer payment');
await bad(()=>post([L('2026-12-10','in',88,'r',{kind:'order',id:rf})]),/对不上/,'a refund is not money in');const rl=L('2026-12-10','out',88,'r',{kind:'order',id:rf});await post([rl]);g=await row(rl.key);ok(g.income_order_id===O&&g.direction==='out'&&/退款/.test(g.income_note),'refund');
// —— 早就标过「对上了」的：只有一种可能才自动认
const e2=await exp(640,'2026-12-04',{bs:'ok'}),q2=L('2026-12-05','out',640,'old');await post([q2]);ok((await row(q2.key)).expense_id===e2,'already checked against the bank, single match');
await exp(70,'2026-12-04',{bs:'ok'});const a=L('2026-12-05','out',70,'m'),b=L('2026-12-06','out',70,'n');await post([a,b]);ok(!(await row(a.key)).expense_id&&!(await row(b.key)).expense_id,'two candidates: ask a person');
await exp(33,'2026-12-05',{bs:'ok',acct:'支付宝'});const c=L('2026-12-05','out',33,'ali');await post([c]);ok(!(await row(c.key)).expense_id,'paid from Alipay is not a UOB line');
// —— 资产、关账、余额简称
const as1=L('2026-12-11','out',1200,'aircon');await post([as1]);await db.query(`INSERT INTO finance_assets(store_id,name,amount,months,bank_key) VALUES('${ST}','冷气',1200,36,$1)`,[as1.key]);ok((await row(as1.key)).asset_id,'asset');
await db.exec(`INSERT INTO lk VALUES('2026-11-30')`);const before=await cnt();r=await post([L('2026-11-30','out',9,'late'),L('2026-12-12','out',9,'now')]);ok(r.locked===1&&r.inserted===1&&await cnt()===before+1,'closed month untouched, the rest still goes in');
await db.exec(`INSERT INTO company_ledger_entries(entry_date,currency,account_name,direction,entry_kind,amount) VALUES('2026-12-12','MYR','UOB 马币','out','fx_exchange',1000),('2026-12-12','CNY','国内银行','in','fx_exchange',1570),('2026-12-12','CNY','合屋整装 · 人民币','out','operating_expense',70)`);
const bal=(await db.query(`SELECT * FROM _finance_account_balances('2026-12-31')`)).rows;ok(bal.length===2&&Number(bal.find(x=>x.currency==='CNY').system)===1500&&bal.find(x=>x.currency==='MYR').account===U,'short names are the same account: '+JSON.stringify(bal));
await db.exec('SET ROLE authenticated');await bad(()=>db.query(`SELECT _ledger_link_expense('${id(1)}','${id(1)}')`),/permission denied/,'inner functions closed');
console.log('statement to ledger db: '+n+' checks passed');

// 为什么：报价链接被转发去比价——同一链接被 8 个以上不同网络打开要自动作废；销售报价客户端不能拿到规格尺寸（旧链接也一样）。
// 用法：PGLITE_MODULE=<pglite 路径> node tests/quote-share-ip-limit-db.mjs
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const { PGlite } = await import(process.env.PGLITE_MODULE || '@electric-sql/pglite');
const db = new PGlite();
const userA = '11111111-1111-4111-8111-111111111111';
await db.exec(`
  CREATE ROLE authenticated; CREATE ROLE anon;
  CREATE SCHEMA auth; GRANT USAGE ON SCHEMA auth TO authenticated, anon;
  CREATE TABLE auth.users(id uuid PRIMARY KEY); INSERT INTO auth.users(id) VALUES ('${userA}');
  CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  CREATE FUNCTION public._is_active_staff(integer) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT auth.uid() IS NOT NULL $$;`);
for (const f of ['quote_share_migration.sql', 'quote_share_ip_limit_migration.sql']) await db.exec(await readFile(new URL('../supabase/' + f, import.meta.url), 'utf8'));
await db.exec(await readFile(new URL('../supabase/quote_share_ip_limit_migration.sql', import.meta.url), 'utf8')); // 可重复执行
const as = who => db.exec(who ? `SET ROLE authenticated; SET request.jwt.claim.sub = '${who}';` : `RESET ROLE; SET ROLE anon; SET request.jwt.claim.sub = '';`);
const ip = a => db.exec(`SET request.headers = '${JSON.stringify(a ? { 'x-forwarded-for': a + ', 10.0.0.1' } : {})}'`);
const create = data => db.query('SELECT public.quote_share_create($1::jsonb) AS r', [JSON.stringify(data)]).then(r => r.rows[0].r);
const open = (s, code = '7628') => db.query('SELECT public.quote_share_open($1,$2,$3) AS r', [s.id, s.token, code]).then(r => r.rows[0].r);

await as(userA);
const reno = await create({ customer_name: '魏莉莉', phone: '0179337628', payload: { plans: [{ name: 'A', total: 1, spaces: [], pay: [] }] } });
const sale = await create({ customer_name: '魏莉莉', phone: '0179337628', payload: { kind: 'sales_order_quote', items: [{ product_name: '橱柜', model_spec: '3000×600×720', quantity: 1, unit_price: 5000 }, { product_name: '台面', model_spec: '石英石 20mm', quantity: 2, unit_price: 100 }], plans: [{ name: 'SO-1', total: 1, spaces: [], pay: [] }] } });
await as(null);

// 销售报价：规格不给客户（旧链接快照里有 model_spec 也去掉），其它字段和顺序不变
await ip('1.1.1.1');
const r = await open(sale);
assert.equal(r.status, 'ok');
assert.deepEqual(r.payload.items.map(i => i.product_name), ['橱柜', '台面']);
assert.ok(r.payload.items.every(i => !('model_spec' in i)), '客户拿不到规格尺寸');
assert.equal(r.payload.items[0].unit_price, 5000);

// 整装方案：8 个不同网络都能开，同一网络重复开不算，第 9 个网络打开即作废
for (let i = 1; i <= 8; i++) { await ip('2.2.2.' + i); assert.equal((await open(reno)).status, 'ok', `第 ${i} 个网络可以打开`); }
await ip('2.2.2.3'); assert.equal((await open(reno)).status, 'ok', '已经开过的网络再开不算新网络');
await ip(null); assert.equal((await open(reno)).status, 'ok', '取不到 IP 不计数也不拦');
await ip('9.9.9.9'); assert.equal((await open(reno, '0000')).status, 'bad_code', '输错后 4 位不算打开、不计网络');
let x = await open(reno); assert.deepEqual([x.status, x.reason], ['revoked', 'too_many_ips'], '第 9 个网络打开就自动作废');
await ip('2.2.2.1'); x = await open(reno); assert.deepEqual([x.status, x.reason], ['revoked', 'too_many_ips'], '作废后原来的客户也打不开，要员工重发');
await db.exec('RESET ROLE'); const row = (await db.query(`SELECT revoke_reason, cardinality(opened_ips) n, opened_ips[1] h FROM quote_shares WHERE id=$1`, [reno.id])).rows[0];
assert.equal(row.revoke_reason, 'too_many_ips'); assert.equal(row.n, 8); assert.ok(!row.h.includes('2.2.2'), 'IP 只存哈希');

// 员工手动停用仍是普通「已停用」
await as(userA); await db.query('SELECT public.quote_share_revoke($1)', [sale.id]); await as(null);
x = await open(sale); assert.equal(x.status, 'revoked'); assert.equal(x.reason, null);
console.log('quote-share-ip-limit-db: all checks passed');

// 为什么：报价链接被转发去比价——整装方案被 8 台以上、销售报价被 5 台以上不同设备打开要自动作废；销售报价客户端不能拿到规格尺寸（旧链接也一样）。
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
for (const f of ['quote_share_migration.sql', 'quote_share_device_limit_migration.sql']) await db.exec(await readFile(new URL('../supabase/' + f, import.meta.url), 'utf8'));
await db.exec(await readFile(new URL('../supabase/quote_share_device_limit_migration.sql', import.meta.url), 'utf8')); // 可重复执行
const as = who => db.exec(who ? `SET ROLE authenticated; SET request.jwt.claim.sub = '${who}';` : `RESET ROLE; SET ROLE anon; SET request.jwt.claim.sub = '';`);
let dev = null; const ip = a => { dev = a ? ('device-' + a).replace(/[^A-Za-z0-9-]/g, '_').padEnd(20, 'x') : null; };
const create = data => db.query('SELECT public.quote_share_create($1::jsonb) AS r', [JSON.stringify(data)]).then(r => r.rows[0].r);
const open = (s, code = '7628') => db.query('SELECT public.quote_share_open($1,$2,$3,$4) AS r', [s.id, s.token, code, dev]).then(r => r.rows[0].r);

await as(userA);
const reno = await create({ customer_name: '魏莉莉', phone: '0179337628', payload: { plans: [{ name: 'A', total: 1, spaces: [], pay: [] }] } });
const sale = await create({ customer_name: '魏莉莉', phone: '0179337628', payload: { kind: 'sales_order_quote', items: [{ product_name: '橱柜', model_spec: '3000×600×720', quantity: 1, unit_price: 5000 }, { product_name: '台面', model_spec: '石英石 20mm', quantity: 2, unit_price: 100 }], plans: [{ name: 'SO-1', total: 1, spaces: [], pay: [] }] } });
await as(null);

// 销售报价：规格不给客户（旧链接快照里有 model_spec 也去掉），其它字段和顺序不变
ip('s1');
const r = await open(sale);
assert.equal(r.status, 'ok');
assert.deepEqual(r.payload.items.map(i => i.product_name), ['橱柜', '台面']);
assert.ok(r.payload.items.every(i => !('model_spec' in i)), '客户拿不到规格尺寸');
assert.equal(r.payload.items[0].unit_price, 5000);

// 整装方案：8 台设备都能开，同一设备重复开不算，第 9 台打开即作废
for (let i = 1; i <= 8; i++) { ip('r' + i); assert.equal((await open(reno)).status, 'ok', `第 ${i} 台设备可以打开`); }
ip('r3'); assert.equal((await open(reno)).status, 'ok', '已经开过的设备再开不算新设备');
ip(null); assert.equal((await open(reno)).status, 'ok', '没带设备码（旧页面）不计数');
ip('r9'); assert.equal((await open(reno, '0000')).status, 'bad_code', '输错后 4 位不算打开');
let x = await open(reno); assert.deepEqual([x.status, x.reason], ['revoked', 'too_many_devices'], '第 9 台设备打开就自动作废');
ip('r1'); x = await open(reno); assert.deepEqual([x.status, x.reason], ['revoked', 'too_many_devices'], '作废后原来的客户也打不开，要员工重发');
await db.exec('RESET ROLE'); const row = (await db.query(`SELECT revoke_reason, cardinality(opened_devices) n FROM quote_shares WHERE id=$1`, [reno.id])).rows[0];
assert.equal(row.revoke_reason, 'too_many_devices'); assert.equal(row.n, 8);
await as(null);

// 销售报价：上限 5 台（上面 1.1.1.1 已算 1 台）
for (let i = 2; i <= 5; i++) { ip('s' + i); assert.equal((await open(sale)).status, 'ok', `销售报价第 ${i} 台设备可以打开`); }
ip('s6'); x = await open(sale); assert.deepEqual([x.status, x.reason], ['revoked', 'too_many_devices'], '销售报价第 6 台设备打开就作废');

// 员工手动停用仍是普通「已停用」
await as(userA); const man = await create({ customer_name: '魏莉莉', phone: '0179337628', payload: { plans: [{ name: 'B', total: 1, spaces: [], pay: [] }] } });
await db.query('SELECT public.quote_share_revoke($1)', [man.id]); await as(null);
x = await open(man); assert.equal(x.status, 'revoked'); assert.equal(x.reason, null);
console.log('quote-share-device-limit-db: all checks passed');

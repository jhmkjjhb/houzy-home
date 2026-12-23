import fs from 'node:fs';import assert from 'node:assert/strict';
const {PGlite}=await import(process.env.PGLITE_MODULE||'@electric-sql/pglite');const db=new PGlite(),sql=fs.readFileSync('supabase/order_item_product_info_migration.sql','utf8');
await db.exec("CREATE TABLE order_items(id int PRIMARY KEY,product_name text);INSERT INTO order_items VALUES(1,'旧商品')");await db.exec(sql);const r=await db.exec(sql);assert.equal(r.at(-1).rows.length,2);
assert.deepEqual((await db.query('SELECT * FROM order_items')).rows,[{id:1,product_name:'旧商品',product_model:null,customer_note:null}]);
await db.query("UPDATE order_items SET product_model='HZ-D09',customer_note=$1",['说'.repeat(300)]);
await assert.rejects(db.query("UPDATE order_items SET product_model='乱写'"));await assert.rejects(db.query("UPDATE order_items SET customer_note=$1",['说'.repeat(301)]));
console.log('order product info db: 5 checks passed');

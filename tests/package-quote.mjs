// 报价器里的套餐方案：客户链接上的项目、总价、付款，必须和转过去的整装订单一样；客户看不到成本、备注这些内部资料。
// 为什么要测：客户是看着链接答应的，转单以后数字不一样就会有争议。
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const require = createRequire(import.meta.url), K = require('../portal/renovation/packages.js'), Q = require('../portal/quote-v2-rules.js'), C = require('../portal/renovation/core.js');
const project = pkg => ({ houseType: '', info: {}, rooms: [], house: {}, extras: [], plans: [{ id: 'A', name: '方案 A', specs: {}, roomSpecs: {} }, { id: 'B', name: '套餐', specs: {}, roomSpecs: {}, pkg }], planId: 'B', prices: {} });
for (const home of ['condo', 'terrace']) for (const pack of ['s', 'h', 'f']) for (const adjust of ['0', '1,500', '-800']) {
  const pkg = K.pick(home, pack, { prices: { [`${home}-${pack}`]: 40001 } }); Object.assign(pkg, { area: K.HOMES[home].area + 1, adjust });
  pkg.items.push({ id: 'X1', name: '加的柜子', spec: '', qty: 2.5, unit: '个', rate: '333', kind: 'work', group: '另加项目' });
  const P = project(pkg), L = Q.buildLines(P, 'B'), T = Q.totals(P, L, 'B'), s = Q.toReno(P, 'B'), v = K.share(pkg), at = `${home}-${pack} ${adjust}`;
  const want = 40001 + Number(adjust.replace(',', '')) + 832;
  assert.deepEqual(C.validate(s).errors, [], at + '：整装订单核对通过');
  assert.deepEqual([T.total, v.total, s.net], [want, want, want], at + '：报价、客户链接、整装订单总价一样');
  assert.deepEqual(v.pay.map(p => p.amt), s.payments.map(p => p.amount)); assert.deepEqual(T.pay.map(p => p.amt), v.pay.map(p => p.amt)); assert.equal(v.pay.reduce((t, p) => t + p.amt, 0), want);
  assert.deepEqual([...v.package.items, ...v.package.extra].map(x => [x.name, x.spec, x.qty, x.unit]), s.lines.filter(l => !l.package_price).map(l => [l.name, l.spec, l.qty, l.unit]), at + '：项目一样');
  assert.equal(v.package.extra.length, 1); assert.deepEqual(Q.checks(P, L, 'estimate').red, []);
  assert.ok(!/warrant|质保|cost|edited|"kind"|"id"/.test(JSON.stringify(v)), '客户资料里没有内部字段');
}
const k = K.pick('condo', 's', null), red = o => K.problems({ ...k, ...o }).red.join();
assert.match(red({}), /平方尺/); assert.match(red({ area: 5000 }), /比较大/); assert.equal(red({ area: 5000, adjust: '0' }), ''); assert.match(red({ area: 900, price: '' }), /套餐价/);
assert.match(red({ area: 900, pays: [{ name: '定金', pct: 30 }] }), /100%/); assert.match(red({ area: 900, adjust: '-99999' }), /大过 0/); assert.equal(K.pick('condo', 'h', null).price, '', '没登录就读不到另外两个套餐的价钱');
// 价值（用户 2026-12-27）：只有排屋 Ready Home 有默认数字；省多少按同样内容实际付的钱算；不影响总价、付款和订单
{ const v = o => { const p = Object.assign(K.pick('terrace', 's', null), { area: 1800, value: '70,000' }, o), s = K.share(p).package; return [s.value, s.save, K.figures(p).total, K.snapshot(p).net]; };
  assert.deepEqual(v({}), [70000, 16200, 53800, 53800]); assert.deepEqual(v({ value: undefined }), [undefined, undefined, 53800, 53800]);
  assert.deepEqual(v({ adjust: '2000' }), [70000, 14200, 55800, 55800]); assert.deepEqual(v({ adjust: '-800' }), [70000, 17000, 53000, 53000]);
  assert.deepEqual(v({ items: [{ id: 'X', name: '加项', qty: 1, unit: '项', rate: 1000, kind: 'work' }] }), [70000, 16200, 54800, 54800], '另外加的项目不算进省多少');
  for (const value of ['', '0', '53800', '50000']) assert.deepEqual(v({ value }), [undefined, undefined, 53800, 53800]); assert.equal(v({ adjust: '40000' })[0], undefined, '没有省就不显示');
  for (const c of ['condo-s', 'condo-h', 'condo-f', 'terrace-h', 'terrace-f']) assert.equal(K.pick(...c.split('-'), null).value, '');
  assert.equal(K.pick('terrace', 's', null).value, 76400);
  // 排屋的全屋垃圾清运和地面保护：数据库没有也带得出来，三个套餐都只列一次；以前选好的套餐打开时补一次
  const db = K.ROWS.filter(r => !['terrace-s-11', 'terrace-s-12'].includes(r.id)).map((r, i) => ({ ...r, home: r.id.split('-')[0], package: r.id.split('-')[1], sort: i, size: '', qty: '' }));
  for (const rows of [null, db, [...db, { ...db[0], id: 'terrace-s-11', home: 'terrace', package: 's', item: '全屋垃圾清运' }]]) for (const pack of ['s', 'h', 'f']) for (const w of [/垃圾/, /地面保护/]) assert.equal(K.items('terrace', pack, rows).filter(r => w.test(r.item)).length, 1);
  assert.equal(K.items('condo', 's', db).filter(r => /垃圾/.test(r.item)).length, 1);
  const old = K.pick('terrace', 's', null); delete old.value; old.items = old.items.filter(l => !/垃圾|地面保护/.test(l.name)); const P = Q.migrate(project(old)), now = P.plans[1].pkg; assert.equal(now.value, 76400); assert.equal(now.items.filter(l => /垃圾|地面保护/.test(l.name)).length, 2);
  now.value = ''; now.items.pop(); now.items.pop(); Q.migrate(P); assert.equal(now.value, ''); assert.ok(!now.items.some(l => /垃圾|地面保护/.test(l.name)));
  assert.ok(!/70000|价值/.test(JSON.stringify(K.snapshot({ ...K.pick('terrace', 's', null), value: 70000 })))); }
// 没有套餐的方案照旧按房间算
assert.equal(Q.buildLines(project(k), 'A').length, 0); assert.equal(K.specEn('ENF 级多层板 · 1 × 2 呎'), 'ENF-grade plywood · 1 × 2 ft'); assert.equal(K.specEn('别的'), '');
// 手机开深色模式：以前报价器只换掉一半颜色，字看不见（用户 2026-12-27）。三个页面都固定浅色，按钮的字色要写明
for (const f of ['quote-v2.html', 'quote-share.html', 'renovation.html']) { const h = fs.readFileSync('portal/' + f, 'utf8'); assert.ok(!/prefers-color-scheme:\s*dark/.test(h) && /name="color-scheme" content="light only"/.test(h), f + ' 固定浅色'); }
assert.match(fs.readFileSync('portal/quote-v2.html', 'utf8'), /\n  button \{[^}]*color: var\(--ink\)/);
console.log('package quote: customer link, quotation and renovation order agree passed');

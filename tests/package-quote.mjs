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
  assert.ok(!/warrant|质保|cost|edited|source|附件|"kind"|"id"/.test(JSON.stringify(v)), '客户资料里没有内部字段');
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
  assert.equal(K.pick('terrace', 's', null).value, 79400);
  // 排屋的全屋垃圾清运和地面保护：数据库没有也带得出来，三个套餐都只列一次；以前选好的套餐打开时补一次
  const db = K.ROWS.filter(r => !['terrace-s-11', 'terrace-s-12'].includes(r.id)).map((r, i) => ({ ...r, home: r.id.split('-')[0], package: r.id.split('-')[1], sort: i, size: '', qty: '' }));
  for (const rows of [null, db, [...db, { ...db[0], id: 'terrace-s-11', home: 'terrace', package: 's', item: '全屋垃圾清运' }]]) for (const pack of ['s', 'h', 'f']) for (const w of [/垃圾/, /地面保护/]) assert.equal(K.items('terrace', pack, rows).filter(r => w.test(r.item)).length, 1);
  assert.equal(K.items('condo', 's', db).filter(r => /垃圾/.test(r.item)).length, 1);
  const old = K.pick('terrace', 's', null); delete old.value; delete old.rev; old.items = old.items.filter(l => !/垃圾|地面保护/.test(l.name)); const P = Q.migrate(project(old)), now = P.plans[1].pkg; assert.equal(now.value, 79400); assert.equal(now.items.filter(l => /垃圾|地面保护|设计费/.test(l.name)).length, 3);
  now.value = ''; now.items.splice(-3); Q.migrate(P); assert.equal(now.value, ''); assert.ok(!now.items.some(l => /垃圾|地面保护/.test(l.name)));
  assert.ok(!/70000|价值/.test(JSON.stringify(K.snapshot({ ...K.pick('terrace', 's', null), value: 70000 })))); }
// 设计费赠送、价值 RM 3,000（用户 2026-12-27）：客户看到「赠送」，RM 0；3,000 已在价值里，不重复算；只有排屋 Ready Home 有
{ const G = 'TERRACE-S-13', p = Object.assign(K.pick('terrace', 's', null), { area: 1800 }), v = K.share(p), s = K.snapshot(p), g = v.package.items.filter(x => x.gift), l = s.lines.find(x => x.id === G);
  assert.deepEqual([v.total, v.package.value, v.package.save, s.net], [53800, 79400, 25600, 53800]); assert.deepEqual(g.map(x => [x.name, x.en, x.worth]), [['设计费', 'Design fee', 3000]]);
  assert.deepEqual([l.kind, l.rate, l.free, l.included, l.worth], ['gift', 0, true, undefined, undefined]); assert.deepEqual(C.validate(s).errors, []); assert.equal(K.giftText(3000), '赠送（价值 RM 3,000）'); assert.equal(K.giftText(3000, true), 'Free (worth RM 3,000)');
  const b = K.build({ home: 'terrace', pack: 's', price: 53800, area: 1800, adjust: '' }); assert.equal(b.lines.filter(x => x.id === G && x.kind === 'gift' && x.free && !x.worth).length, 1); assert.deepEqual(C.validate(b).errors, []);
  const q = Q.buildLines(project(p), 'B').find(x => x.name === '设计费'); assert.deepEqual([q.pkgFree, q.pkgWorth, q.included, q.total], [true, 3000, false, 0]);
  for (const c of ['condo-s', 'condo-h', 'condo-f', 'terrace-h', 'terrace-f']) assert.ok(!K.pick(...c.split('-'), null).items.some(x => /设计费/.test(x.name)), c);
  p.items.find(x => x.id === G).rate = '500'; const s2 = K.snapshot(p), l2 = s2.lines.find(x => x.id === G); assert.deepEqual([l2.kind, l2.free, s2.net, K.share(p).package.extra[0].gift], ['work', undefined, 54300, undefined]); assert.deepEqual(C.validate(s2).errors, []);
  // 以前选好的：还是旧默认 76,400 又没改过的，换新数字、补一次；员工改过的不动
  const was = o => { const k = Object.assign(K.pick('terrace', 's', null), { value: 76400 }, o); delete k.rev; k.items = k.items.filter(x => x.id !== G); return Q.migrate(project(k)); }, see = P => { const k = P.plans[1].pkg; return [k.value, k.items.filter(x => x.id === G).length]; };
  const P = was({}); assert.deepEqual(see(P), [79400, 1]); assert.deepEqual(see(Q.migrate(P)), [79400, 1]); P.plans[1].pkg.items.pop(); P.plans[1].pkg.value = 76400; assert.deepEqual(see(Q.migrate(P)), [76400, 0], '员工之后删掉就不再补');
  assert.deepEqual(see(was({ edited: true })), [76400, 0]); assert.deepEqual(see(was({ value: 70000 })), [70000, 0]); }
// 质保（用户 2026-12-27：报价要带出哪些模块有质保）：客户链接、整装订单同一套年限；没有依据的不写；员工改成别的东西就不套用
{ const p = Object.assign(K.pick('terrace', 's', null), { area: 1800 }), v = K.share(p).package.cover, s = K.snapshot(p), years = n => v.find(x => x.name.startsWith(n))?.years;
  assert.deepEqual(['全铝橱柜柜体', '橱柜门板', '橱柜五金', '厨房台面', '衣橱和订制柜（', '衣橱和订制柜五金', '灯具布线', '油漆施工'].map(years), [11, 4, 6, 6, 5, 5, 1, 1]); assert.equal(v.length, 8);
  const inOrder = new Set(s.lines.flatMap(l => l.warranties.filter(w => w.years).map(w => w.component + w.years))); assert.deepEqual([...inOrder].sort(), v.map(x => x.name + x.years).sort(), '客户看到的和订单里的一样');
  assert.ok(s.lines.every(l => l.warranties.length && l.warranties.every(w => w.source && (w.years === null || w.en)))); assert.deepEqual(K.noWarranty(p.items), ['筒灯本身']);
  const at = id => p.items.find(x => x.id === id); at('TERRACE-S-06').name = '开放层架'; at('TERRACE-S-07').name = '开放层架'; p.items = p.items.filter(x => x.id !== 'TERRACE-S-08'); const v2 = K.share(p).package.cover; assert.ok(!v2.some(x => /衣橱|五金/.test(x.name)) && v2.length === 5); assert.ok(K.noWarranty(p.items).includes('开放层架'));
  for (const i of ['01', '02', '04']) at('TERRACE-S-' + i).spec = '多层板'; assert.ok(!K.share(p).package.cover.some(x => /全铝|门板/.test(x.name)), '不是铝柜就不写铝柜的年限');
  for (const h of ['condo', 'terrace']) for (const c of ['s', 'h', 'f']) { const b = K.build({ home: h, pack: c, price: 40000, area: 900, adjust: '' }); assert.deepEqual(C.validate(b).errors, []); assert.ok(K.share(K.pick(h, c, null)).package.cover.length); }
  // 部件年限不能和系统质保卡、合同第 7.2 条不一样
  const card = Object.fromEntries([...fs.readFileSync('portal/staff.html', 'utf8').matchAll(/name:'([^']+)',\s*years:(\d+)/g)].map(m => [m[1], +m[2]])), all = Object.fromEntries(['condo', 'terrace'].flatMap(h => K.share(K.pick(h, 'f', null)).package.cover).map(x => [x.name, x.years]));
  assert.deepEqual([all['全铝橱柜柜体'], all['橱柜门板'], all['橱柜五金'], all['厨房台面'], all['浴室柜'], all['淋浴房框架和玻璃'], all['淋浴房五金'], all['瓷砖本体'], all['瓷砖釉面和防滑']], ['全铝合金橱柜柜体', '橱柜门板', '橱柜五金', '台面', '浴室柜', '淋浴房框架', '淋浴房五金', '瓷砖本体', '釉面层'].map(n => card[n]));
  assert.match(fs.readFileSync('portal/renovation/contract-gen.js', 'utf8'), /防水工程质保五（5）年.*十二（12）个月/); assert.equal(all['防水施工'], 5); assert.equal(all['油漆施工'], 1); }
// 没有套餐的方案照旧按房间算
assert.equal(Q.buildLines(project(k), 'A').length, 0); assert.equal(K.specEn('ENF 级多层板 · 1 × 2 呎'), 'ENF-grade plywood · 1 × 2 ft'); assert.equal(K.specEn('别的'), '');
// 手机开深色模式：以前报价器只换掉一半颜色，字看不见（用户 2026-12-27）。三个页面都固定浅色，按钮的字色要写明
for (const f of ['quote-v2.html', 'quote-share.html', 'renovation.html']) { const h = fs.readFileSync('portal/' + f, 'utf8'); assert.ok(!/prefers-color-scheme:\s*dark/.test(h) && /name="color-scheme" content="light only"/.test(h), f + ' 固定浅色'); }
assert.match(fs.readFileSync('portal/quote-v2.html', 'utf8'), /\n  button \{[^}]*color: var\(--ink\)/);
console.log('package quote: customer link, quotation and renovation order agree passed');

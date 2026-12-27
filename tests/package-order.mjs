// 按套餐开单：带进整装订单的清单必须过得了整装订单的核对规则，合同价 = 套餐价 + 加减价，付款各期加起来 = 合同价。
// 也检查这个公开文件：项目名称和官网一致，没有写进尺寸、数量，也没有写 Comfort Home 和 Dream Home 的价钱。
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const require = createRequire(import.meta.url), P = require('../portal/renovation/packages.js'), C = require('../portal/renovation/core.js');
const src = fs.readFileSync('portal/renovation/packages.js', 'utf8'), site = fs.readFileSync('packages.js', 'utf8');
assert.ok(!/\d\s*(呎|mm×|× ?\d)|row\([^)]*[一两二三四五六][间面]/.test(src), '公开文件不写尺寸和数量');
for (const h of ['condo', 'terrace']) {
  assert.ok(site.includes(`${h}: ${P.HOMES[h].ready}`), h + '：Ready Home 起价和官网一样');
  for (const k of ['h', 'f']) assert.equal(P.priceOf(h, k, null), null, '另外两个套餐的价钱不在公开文件里');
  for (const k of ['s', 'h', 'f']) {
    const area = P.HOMES[h].area, o = { home: h, pack: k, price: 40000, area };
    for (const adjust of ['', 1234.56, -500]) {
      const s = P.build({ ...o, adjust }), v = C.validate(s);
      assert.deepEqual(v.errors, [], `${h}-${k} ${adjust}：整装订单核对通过`);
      assert.equal(s.net, 40000 + Number(adjust || 0)); assert.ok(s.lines.every(l => l.en), '每项都有英文名');
      assert.equal(s.lines.filter(l => Number(l.rate)).length, adjust > 0 ? 2 : 1, '只有套餐价和加价有金额');
    }
    assert.throws(() => P.build({ ...o, area: area + 1, adjust: '' }), /比较大/); assert.equal(P.build({ ...o, area: area + 1, adjust: '0' }).net, 40000);
    assert.throws(() => P.build({ ...o, area: '' }), /平方尺/); assert.throws(() => P.build({ ...o, price: '' }), /价钱/); assert.throws(() => P.build({ ...o, adjust: -40000 }), /大过 0/);
  }
}
// 数据库读回来的规格：尺寸、数量带进清单；数据库改了名称就用数据库的，不套旧英文
const rows = P.ROWS.map((r, i) => ({ ...r, home: r.id.split('-')[0], package: r.id.split('-')[1], sort: i, size: '', qty: '' })), set = (id, o) => Object.assign(rows.find(r => r.id === id), o);
set('condo-s-01', { size: '1 × 2 呎', qty: '1 间主人房' }); set('condo-s-04', { size: '3 × 3 呎' }); set('terrace-s-09', { qty: '5 个' }); set('terrace-h-04', { qty: '打通 1 面，加 1 面' }); set('terrace-s-10', { item: '外墙油漆' }); set('terrace-s-07', { item: '另外六间睡房到顶衣橱' });
const line = (h, k, id) => P.build({ home: h, pack: k, price: 1000, area: 500, rows }).lines.find(l => l.id === id);
assert.deepEqual([line('condo', 's', 'CONDO-S-01').qty, line('condo', 's', 'CONDO-S-01').unit, line('condo', 's', 'CONDO-S-01').spec_en], [1, '间', 'ENF-grade plywood · 1 × 2 ft · HOUZY HOME']);
assert.equal(line('condo', 'h', 'CONDO-S-04'), undefined, '升级后的背景墙只列一次'); assert.match(line('condo', 'h', 'CONDO-H-02').spec, /3 × 3 呎/);
assert.equal(line('terrace', 's', 'TERRACE-S-09').qty, 5); assert.equal(line('terrace', 'h', 'TERRACE-H-04').spec_en, 'open up 1 wall, add 1 wall'); assert.equal(line('terrace', 's', 'TERRACE-S-10').en, undefined); assert.ok(line('terrace', 's', 'TERRACE-S-07').en);
console.log('package → renovation order: totals, payments, public file and database sizes passed');

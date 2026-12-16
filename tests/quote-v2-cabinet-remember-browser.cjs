// 用户 2026-12-16「全屋木定制第一次选择后，同一份方案，自动默许之前选择，这样不用每次都点一下」
// 要保证：在一个柜子上选了（例如 18 mm 背板），同方案里还没单独选的其他柜子自动变成同样的选择并算进价格；
// 已经单独选过的柜子不被覆盖；另一个方案不受影响。用法：node tests/quote-v2-cabinet-remember-browser.cjs <repo> <.houzy-quote.json>
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright'); const path = require('path'), fs = require('fs'); const root = process.argv[2], d = JSON.parse(fs.readFileSync(process.argv[3], 'utf8'));
let pass = 0, fail = 0; const chk = (n, c, x) => { c ? pass++ : fail++; console.log((c ? 'PASS ' : 'FAIL ') + n + (c ? '' : ' ' + (x || ''))); };
(async () => { const b = await chromium.launch({ channel: 'chrome' }); const p = await b.newPage({ viewport: { width: 1200, height: 900 } }); p.on('dialog', x => x.dismiss()); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.route('**/*', r => { const u = new URL(r.request().url()); if (u.hostname !== 'houzyhome.com') return r.abort(); const f = path.join(root, decodeURIComponent(u.pathname)); if (!fs.existsSync(f)) return r.fulfill({ status: 404, body: '' }); r.fulfill({ body: fs.readFileSync(f), contentType: f.endsWith('.html') ? 'text/html' : f.endsWith('.css') ? 'text/css' : 'application/javascript' }); });
  await p.addInitScript(pj => { if (!sessionStorage.x) { localStorage.setItem('houzy-quote-v2', pj); sessionStorage.x = 1; } }, JSON.stringify(d.project));
  await p.goto('https://houzyhome.com/portal/quote-v2.html'); await p.waitForFunction(() => window.QV2);
  // 给当前方案找两处不同房间的定制柜（放在不同房间里，才能看出「另一处自动沿用」）
  const cabs = await p.evaluate(() => { const P = window.__qv2.get(), Q = window.QV2; const CODES = ['wine_cab', 'wardrobe', 'tv_cab', 'shoe_cab', 'altar_cab', 'sideboard', 'bookcase', 'laundry_cab', 'headboard', 'cab_low', 'cab_up'];
    const out = []; Q.buildLines(P, Q.activePlan(P).id).forEach(l => { if (l.roomId && l.pack && ['wardrobe', 'bookcase', 'shoe_cab', 'headboard'].includes(l.code)) out.push({ room: l.roomId, pack: l.pack, name: l.name }); }); return out; });
  const two = cabs.filter((x, i) => cabs.findIndex(y => y.room === x.room) === i).slice(0, 3);
  chk('fixture has cabinets in at least 3 rooms', two.length >= 3, JSON.stringify(cabs));
  if (two.length < 3) { console.log(pass + ' pass, ' + fail + ' fail'); await b.close(); return; }
  const [A, B, C] = two;
  // 模拟「新加的柜子还没选过」：清掉这几处已有的柜子选材和方案整体选材
  await p.evaluate(xs => { const P = window.__qv2.get(), pl = window.QV2.activePlan(P); xs.forEach(x => { const o = pl.roomSpecs?.[x.room]?.['@' + x.pack]; if (o) delete o.cabinet; }); if (pl.specs) delete pl.specs.cabinet; }, two);
  const val = (x, k) => p.evaluate(([x, k]) => { const P = window.__qv2.get(); return window.QV2.specOf(P, P.rooms.find(r => r.id === x.room), 'cabinet', k, null, x.pack); }, [x, k]);
  const total = () => p.evaluate(() => { const P = window.__qv2.get(), Q = window.QV2, id = Q.activePlan(P).id; return Q.totals(P, Q.buildLines(P, id), id).total; });
{ const v = await val(B, 'back'); chk('B starts at standard 9 mm, not decided', v.v === '9 mm 背板' && !v.decided, JSON.stringify(v)); }
  // C 单独选了 9 mm（标准），A 再选 18 mm
  await p.evaluate(x => { document.body.insertAdjacentHTML('beforeend', `<button id="t1" data-place="${x.pack}" data-room="${x.room}" data-spec-cat="cabinet" data-spec-k="back" data-spec-v="9 mm 背板"></button>`); document.getElementById('t1').click(); }, C);
    const t0 = await total();
  await p.evaluate(x => { document.body.insertAdjacentHTML('beforeend', `<button id="t2" data-place="${x.pack}" data-room="${x.room}" data-spec-cat="cabinet" data-spec-k="back" data-spec-v="18 mm 加厚背板"></button>`); document.getElementById('t2').click(); }, A);
  const vb = await val(B, 'back');
  chk('after choosing 18 mm on the first cabinet, another cabinet follows automatically (and counts as chosen)', vb.v === '18 mm 加厚背板' && vb.decided, JSON.stringify(vb));
  chk('a cabinet that was chosen on its own keeps its choice', (await val(C, 'back')).v === '9 mm 背板');
  chk('the price goes up for the followers too (more than A alone)', (await total()) > t0, `${t0} -> ${await total()}`);
  const other = await p.evaluate(() => { const P = window.__qv2.get(), Q = window.QV2; const o = Q.plans(P).find(x => x.id !== Q.activePlan(P).id); return o ? (o.specs?.cabinet?.back || null) : 'none'; });
  chk('other plan is not touched', other === null || other === 'none', other);
  chk('no page errors', !errs.length, errs.join('|'));
  console.log(pass + ' pass, ' + fail + ' fail'); await b.close(); })();

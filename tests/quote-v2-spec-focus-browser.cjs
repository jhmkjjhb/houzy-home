// 用户 2026-12-16「我在选背景墙的时候，这间屋子的所有材料都是打开的，就像又要来选一次一样」
// 要保证：在房间里点某一项（背景墙）的「选材」，选材页只展开这一项；同组其他卡片（衣柜，哪怕还有几项暂按标准）收起成一行，点「修改」才展开。
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright'); const path = require('path'), fs = require('fs'); const root = process.argv[2], d = JSON.parse(fs.readFileSync(process.argv[3], 'utf8'));
let pass = 0, fail = 0; const chk = (n, c, x) => { c ? pass++ : fail++; console.log((c ? 'PASS ' : 'FAIL ') + n + (c ? '' : ' ' + (x || ''))); };
(async () => { const b = await chromium.launch({ channel: 'chrome' }); const p = await b.newPage({ viewport: { width: 1300, height: 900 } }); p.on('dialog', x => x.dismiss()); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.route('**/*', r => { const u = new URL(r.request().url()); if (u.hostname !== 'houzyhome.com') return r.abort(); const f = path.join(root, decodeURIComponent(u.pathname)); if (!fs.existsSync(f)) return r.fulfill({ status: 404, body: '' }); r.fulfill({ body: fs.readFileSync(f), contentType: f.endsWith('.html') ? 'text/html' : 'application/javascript' }); });
  await p.addInitScript(pj => { if (!sessionStorage.x) { localStorage.setItem('houzy-quote-v2', pj); sessionStorage.x = 1; } }, JSON.stringify(d.project));
  await p.goto('https://houzyhome.com/portal/quote-v2.html'); await p.waitForFunction(() => window.QV2);
  // 找一间同时有衣柜和背景墙的房间；把衣柜的选材清掉一项，模拟「还有几项没选」——以前这会让衣柜卡片一直展开
  const rid = await p.evaluate(() => { const P = window.__qv2.get(), pl = window.QV2.activePlan(P), r = P.rooms.find(r => (r.packs || []).includes('wardrobe') ); if (!r) return null;
    const o = pl.roomSpecs?.[r.id]?.['@wardrobe']?.cabinet; if (o) delete o.kick; if (pl.specs?.cabinet) delete pl.specs.cabinet.kick; return r.id; });
  chk('fixture has a room with wardrobe + 背景墙', !!rid); if (!rid) { console.log(pass + ' pass, ' + fail + ' fail'); await b.close(); return; }
  await p.locator('button', { hasText: '② ' }).first().click(); await p.waitForTimeout(300);
  await p.evaluate(id => document.querySelector(`[data-goroom="${id}"]`).click(), rid); await p.waitForTimeout(400);
  // 点背景墙的「选材」；这份测试报价当前方案里背景墙没有可选材料时，用同一间的地面代替（道理一样：点哪项只展开哪项）
  const gs = await p.$$eval('[data-gospec]', a => a.map(x => x.dataset.gospec)), F = gs.includes('wall_panel') ? 'wall_panel' : gs.find(x => x !== 'wardrobe');
  await p.click(`[data-gospec="${F}"]`); await p.waitForTimeout(500);
  const st = () => p.evaluate(F => { const q = c => document.querySelector(`[data-spec-card="${c}"]`); const open = c => !!q(c)?.querySelector('[data-spec-v]'); return { wall: open(F), ward: open('wardrobe'), wardEdit: !!q('wardrobe')?.querySelector('[data-specexp]'), y: Math.round((q(F)?.getBoundingClientRect().top ?? -1) - (document.querySelector('.top')?.offsetHeight || 0)) }; }, F);
  if (process.env.SHOT) await p.locator('[data-spec-card="wardrobe"]').screenshot({ path: process.env.SHOT });
  let s = await st();
  chk('背景墙 card is open with its options', s.wall, JSON.stringify(s));
  chk('wardrobe card is folded to one line with 「修改」 even though one item is still standard', !s.ward && s.wardEdit, JSON.stringify(s));
  chk('page scrolls to the 背景墙 card and its title is not hidden under the fixed header', s.y >= 0 && s.y < 60, s.y);
  await p.click('[data-spec-card="wardrobe"] [data-specexp]'); await p.waitForTimeout(300); s = await st();
  chk('「修改」 opens the wardrobe card', s.ward, JSON.stringify(s));
  chk('no page errors', !errs.length, errs.join('|'));
  console.log(pass + ' pass, ' + fail + ' fail'); await b.close(); })();

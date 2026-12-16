// 用户 2026-12-16「这个增加项根本没有增加材料的，如玻璃门长*宽的这些」
// 要保证：人工增加项能填材料/规格（报价单上看得到）；单位选平方尺时填宽 × 高（可填 mm）× 块数，面积自动成为数量并算钱。
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright'); const path = require('path'), fs = require('fs'); const root = process.argv[2], d = JSON.parse(fs.readFileSync(process.argv[3], 'utf8'));
let pass = 0, fail = 0; const chk = (n, c, x) => { c ? pass++ : fail++; console.log((c ? 'PASS ' : 'FAIL ') + n + (c ? '' : ' ' + (x || ''))); };
(async () => { const b = await chromium.launch({ channel: 'chrome' }); const p = await b.newPage({ viewport: { width: 1300, height: 900 } }); p.on('dialog', x => x.dismiss()); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.route('**/*', r => { const u = new URL(r.request().url()); if (u.hostname !== 'houzyhome.com') return r.abort(); const f = path.join(root, decodeURIComponent(u.pathname)); if (!fs.existsSync(f)) return r.fulfill({ status: 404, body: '' }); r.fulfill({ body: fs.readFileSync(f), contentType: f.endsWith('.html') ? 'text/html' : 'application/javascript' }); });
  await p.addInitScript(pj => { if (!sessionStorage.x) { localStorage.setItem('houzy-quote-v2', pj); sessionStorage.x = 1; } }, JSON.stringify(d.project));
  await p.goto('https://houzyhome.com/portal/quote-v2.html'); await p.waitForFunction(() => window.QV2);
  await p.locator('button', { hasText: '② ' }).first().click(); await p.waitForTimeout(400);
  const rid = await p.evaluate(() => window.__qv2.get().rooms.find(r => (r.packs || []).length).id);
  await p.evaluate(id => document.querySelector(`[data-goroom="${id}"]`).click(), rid); await p.waitForTimeout(400);
  const n0 = await p.evaluate(() => (window.__qv2.get().extras || []).length);
  await p.click(`[data-addextra="${rid}"]`); await p.waitForTimeout(300);
  const i = n0, sel = k => `:is(input,select)[data-extra="${i}"][data-ek="${k}"]`;
  chk('empty new item stays under 不确定 (below 还可以加的项目)', await p.evaluate(i => { const del = document.querySelector(`[data-delextra="${i}"]`), more = [...document.querySelectorAll('h3')].find(h => h.textContent.includes('还可以加的项目')); return !!(del && more && (more.compareDocumentPosition(del) & Node.DOCUMENT_POSITION_FOLLOWING)); }, i));
  await p.fill(sel('name'), '玻璃推拉门'); await p.fill(sel('spec'), '8 mm 钢化玻璃 + 铝框'); await p.press(sel('spec'), 'Tab');
  await p.selectOption(sel('unit'), '平方尺'); await p.waitForTimeout(300);
  chk('平方尺 shows 宽 / 高 / 块数 instead of a bare 数量', await p.locator(sel('w')).count() === 1 && await p.locator(sel('h')).count() === 1 && await p.locator(sel('n')).count() === 1 && await p.locator(sel('qty')).count() === 0);
  // 宽填 mm：1500 mm ≈ 4.92 尺；高填 7 尺；2 樘
  const mmW = p.locator(`input.mmin[data-mm*="extra=${i}|ek=w"]`);
  chk('宽 has 「或填 mm」', await mmW.count() === 1);
  await mmW.fill('1500'); await mmW.press('Tab'); await p.waitForTimeout(300);
  await p.fill(sel('h'), '7'); await p.press(sel('h'), 'Tab'); await p.waitForTimeout(300);
  await p.fill(sel('n'), '2'); await p.press(sel('n'), 'Tab'); await p.waitForTimeout(300);
  await p.fill(sel('price'), '50'); await p.press(sel('price'), 'Tab'); await p.waitForTimeout(400);
  // 用户 2026-12-16「填好后要移到上面」：名称、数量、单价都填好，就放进上面「已选」里，不再留在「不确定」下面
  const pos = await p.evaluate(i => { const del = document.querySelector(`[data-delextra="${i}"]`), more = [...document.querySelectorAll('h3')].find(h => h.textContent.includes('还可以加的项目')), chosen = [...document.querySelectorAll('h3')].find(h => /^已选 \d+ 项/.test(h.textContent));
    return { above: !!(del && more && (del.compareDocumentPosition(more) & Node.DOCUMENT_POSITION_FOLLOWING)), head: chosen?.textContent }; }, i);
  chk('filled-in item moves up into 「已选」 (above 还可以加的项目)', pos.above, JSON.stringify(pos));
  const x = await p.evaluate(i => window.__qv2.get().extras[i], i);
  const want = Math.round(num(x.w) * 7 * 2 * 100) / 100; function num(v) { return Number(v) || 0; }
  chk('1500 mm converted to about 4.92 尺', Math.abs(num(x.w) - 4.92) < 0.02, x.w);
  chk('数量 = 宽 × 高 × 块数', x.qty === want && want > 60, JSON.stringify(x));
  const line = await p.evaluate(rid => { const P = window.__qv2.get(), Q = window.QV2; return Q.buildLines(P, Q.activePlan(P).id).find(l => l.roomId === rid && l.name === '玻璃推拉门'); }, rid);
  chk('quote line priced by area and carries the 材料/规格', line && line.total === Math.round(want * 50) && line.spec === '8 mm 钢化玻璃 + 铝框', JSON.stringify(line && { t: line.total, s: line.spec }));
  if (process.env.SHOT) await p.locator(`[data-delextra="${i}"]`).locator('xpath=ancestor::div[contains(@class,"card")][1]').screenshot({ path: process.env.SHOT });
  await p.locator('button', { hasText: '⑤ 报价单' }).first().click(); await p.waitForTimeout(600);
  { for (const k of await p.$$eval('tr[data-qgrp]', a => a.map(x => x.dataset.qgrp))) { await p.evaluate(k => { const tr = document.querySelector(`tr[data-qgrp="${k}"]`); if (tr && !document.body.innerHTML.includes('玻璃推拉门')) tr.click(); }, k); await p.waitForTimeout(150); } const t = await p.locator('body').innerText(); const k = t.indexOf('玻璃推拉门'); chk('报价单 shows the 材料/规格 under the name', t.includes('8 mm 钢化玻璃 + 铝框'), k < 0 ? 'name not found ' + (await p.evaluate(() => document.body.innerHTML.includes('玻璃推拉门'))) + ' ' + t.slice(0, 600).replace(/\n/g, ' | ') : t.slice(k - 80, k + 160)); }
  chk('no page errors', !errs.length, errs.join('|'));
  console.log(pass + ' pass, ' + fail + ' fail'); await b.close(); })();

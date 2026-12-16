// 用户 2026-12-17「识别不到可以划进来吗」：AI 漏了的房间，在识别结果的平面图上按住拖一个框就加一行；
// 尺寸按同一张图上已读到尺寸的房间比例估算；单纯点框仍是跳到那一行，不会误加。
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright'); const path = require('path'), fs = require('fs'); const root = process.argv[2];
let pass = 0, fail = 0; const chk = (n, c, x) => { c ? pass++ : fail++; console.log((c ? 'PASS ' : 'FAIL ') + n + (c ? '' : ' ' + (x || ''))); };
(async () => { const b = await chromium.launch({ channel: 'chrome' }); const p = await b.newPage({ viewport: { width: 1300, height: 900 } }); p.on('dialog', x => x.dismiss()); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.route('**/*', r => { const u = new URL(r.request().url()); if (u.hostname !== 'houzyhome.com') return r.abort(); const f = path.join(root, decodeURIComponent(u.pathname)); if (!fs.existsSync(f)) return r.fulfill({ status: 404, body: '' }); r.fulfill({ body: fs.readFileSync(f), contentType: f.endsWith('.html') ? 'text/html' : f.endsWith('.jpg') ? 'image/jpeg' : 'application/javascript' }); });
  await p.goto('https://houzyhome.com/portal/quote-v2.html'); await p.waitForFunction(() => window.QV2);
  // 选个房型，上传 1 楼平面图（随便一张图当平面图）
  const ht = await p.$$eval('[data-house]', a => a.map(x => x.dataset.house)); if (ht.length) await p.click(`[data-house="${ht[0]}"]`); await p.waitForTimeout(300);
  const [fc] = await Promise.all([p.waitForEvent('filechooser'), p.click('[data-pick="plan:1"]')]); await fc.setFiles(path.join(root, 'portal/img/quote/window-profile.jpg')); await p.waitForTimeout(1200);
  // 模拟 AI 结果：两间，左半边一间 20×10 尺（框宽 0.5）
  await p.click('[data-pasterecog="1"]'); await p.waitForTimeout(200);
  await p.fill('#pastebox', JSON.stringify({ rooms: [{ name: 'LIVING', type: 'living', level: 1, length_ft: 20, width_ft: 10, size_source: '图上标注', box: [0, 0, 0.5, 0.25] }, { name: 'BED 1', type: 'bedroom', level: 1, length_ft: null, width_ft: null, size_source: '读不出', box: [0.5, 0, 1, 0.25] }], notes: '' }));
  await p.click('[data-pasteok]'); await p.waitForTimeout(400);
  const rows = () => p.locator('#recog input[data-rk="name"]').count();
  chk('two recognised rows', await rows() === 2);
  const map = p.locator('[data-recogdraw] .pmap').first(); await map.scrollIntoViewIfNeeded(); const bb = await map.boundingBox();
  // 单纯点一下框：不加行
  await p.mouse.click(bb.x + bb.width * 0.25, bb.y + bb.height * 0.1); await p.waitForTimeout(300);
  chk('a plain click on a box does not add a row', await rows() === 2);
  if (process.env.DBG) { p.on('console', m => console.log('LOG', m.text())); await p.evaluate(() => ['pointerdown', 'pointermove', 'pointerup'].forEach(t => document.addEventListener(t, e => { if (t !== 'pointermove' || Math.random() < 0.3) console.log(t, e.target.tagName, e.target.className, !!e.target.closest('[data-recogdraw] .pmap')); }, true))); }
  // 在下半边拖一个框：宽 0.25（= 一半的一半）→ 长边约 10 尺
  await p.mouse.move(bb.x + bb.width * 0.1, bb.y + bb.height * 0.6); await p.mouse.down();
  await p.mouse.move(bb.x + bb.width * 0.2, bb.y + bb.height * 0.65, { steps: 4 }); await p.mouse.move(bb.x + bb.width * 0.35, bb.y + bb.height * 0.7, { steps: 4 }); await p.mouse.up(); await p.waitForTimeout(400);
  chk('dragging a box adds a third row', await rows() === 3, JSON.stringify({ bb, n: await p.locator('[data-recogdraw] .pmap').count(), step: await p.locator('#recog .hint').first().innerText() }));
  if (await rows() !== 3) { console.log(pass + ' pass, ' + fail + ' fail'); await b.close(); return; }
  const r3 = await p.evaluate(() => ({ L: document.querySelector('#recog input[data-rc="2"][data-rk="L"]').value, focus: document.activeElement?.dataset?.rc, ev: document.querySelector('#rc2')?.closest('tr')?.innerText }));
  chk('new row gets a size from the other room\'s scale (≈10 尺)', Math.abs(Number(r3.L) - 10) <= 1, JSON.stringify(r3));
  chk('cursor jumps to the new row\'s name box', r3.focus === '2', JSON.stringify(r3));
  chk('the new row says it was drawn by hand', /手动框选/.test(r3.ev || ''), r3.ev);
  if (process.env.SHOT) await p.locator('#recog').screenshot({ path: process.env.SHOT });
  await p.fill('#recog input[data-rc="2"][data-rk="name"]', 'STORE'); await p.press('#recog input[data-rc="2"][data-rk="name"]', 'Tab');
  await p.click('[data-recogapply]'); await p.waitForTimeout(500);
  chk('drawn room is added to the quote with its box', await p.evaluate(() => { const r = window.__qv2.get().rooms.find(x => x.name === 'STORE'); return !!(r && r.box); }));
  chk('no page errors', !errs.length, errs.join('|'));
  console.log(pass + ' pass, ' + fail + ' fail'); await b.close(); })();

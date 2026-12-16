// 用户 2026-12-16：产品说明与质保接进客户报价页，做成「按空间看 / 按工序看」旁边第三个页签。
// 要保证：页签在、点开有六章、图片都能加载（服务器分大小写，文件名要对）、不横向溢出、产品页样式不污染报价页其他部分。
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright'); const path = require('path'), fs = require('fs'); const root = process.argv[2];
let pass = 0, fail = 0; const chk = (n, c, x) => { c ? pass++ : fail++; console.log((c ? 'PASS ' : 'FAIL ') + n + (c ? '' : ' ' + (x || ''))); };
const pay = { lang: 'zh', houseType: '双层排屋', plans: [{ id: 'A', name: '方案 A', total: 1000, spaces: [{ name: '厨房', price: 1000, items: [{ name: '橱柜', price: 1000 }] }], stages: [{ name: '木作', price: 1000, items: [{ name: '橱柜', space: '厨房', price: 1000 }] }], pay: [] }] };
(async () => { const b = await chromium.launch({ channel: 'chrome' });
  for (const w of [390, 1100]) { const p = await b.newPage({ viewport: { width: w, height: 900 } }); const errs = [], miss = []; p.on('pageerror', e => errs.push(e.message));
    await p.route('**/*', r => { const u = new URL(r.request().url()); if (u.hostname !== 'houzyhome.com') return /supabase\.co$/.test(u.hostname) ? r.abort() : r.continue();
      const rel = decodeURIComponent(u.pathname).replace(/^\//, ''), dir = path.join(root, path.dirname(rel));
      // 线上服务器分大小写：按目录里真实文件名精确匹配
      if (!fs.existsSync(dir) || !fs.readdirSync(dir).includes(path.basename(rel))) { miss.push(rel); return r.fulfill({ status: 404, body: '' }); }
      const f = path.join(root, rel); r.fulfill({ body: fs.readFileSync(f), contentType: f.endsWith('.html') ? 'text/html' : f.endsWith('.jpg') ? 'image/jpeg' : 'application/javascript' }); });
    await p.route('**/rest/v1/rpc/quote_share_open', r => r.fulfill({ contentType: 'application/json', body: JSON.stringify({ status: 'ok', customer_name: 'Test', phone_mask: '****1234', expires_at: '2027-01-15T00:00:00Z', payload: pay }) }));
    await p.goto('https://houzyhome.com/portal/quote-share.html?s=1&t=2'); await p.fill('#code', '1234'); await p.click('#f button'); await p.waitForSelector('.tabs');
    const h1Before = await p.evaluate(() => getComputedStyle(document.querySelector('h1')).fontSize);
    chk(`[${w}] third tab 产品说明与质保 is there`, (await p.locator('[data-v="book"]').innerText()) === '产品说明与质保');
    await p.click('[data-v="book"]'); await p.evaluate(() => document.querySelectorAll('.pbk img').forEach(i => i.loading = 'eager')); await p.waitForTimeout(1500);
    const r = await p.evaluate(() => ({ ch: document.querySelectorAll('.pbk .chapter').length, imgs: [...document.querySelectorAll('.pbk img')].map(i => [i.getAttribute('src'), i.naturalWidth]), sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, logoW: Math.min(...[...document.querySelectorAll('.pbk .brand-card img')].map(i => i.getBoundingClientRect().width)), zoom: !!document.querySelector('.pbk a.zoom[href="img/quote/window-profile.jpg"]'), h1: getComputedStyle(document.querySelector('h1')).fontSize }));
    chk(`[${w}] six chapters`, r.ch === 6, r.ch);
    chk(`[${w}] every image loads (exact file names)`, r.imgs.length >= 14 && r.imgs.every(x => x[1] > 0) && !miss.some(m => /img\//.test(m)), JSON.stringify(r.imgs.filter(x => !x[1])) + miss.join(','));
    chk(`[${w}] brand logos are visible, not dots`, r.logoW > 40, r.logoW);
    chk(`[${w}] window diagram opens full size`, r.zoom);
    chk(`[${w}] no sideways scrolling`, r.sw <= r.cw, r.sw + '>' + r.cw);
    chk(`[${w}] product book styles stay inside (page title unchanged)`, r.h1 === h1Before, r.h1 + ' vs ' + h1Before);
    await p.click('[data-v="space"]'); chk(`[${w}] switching back to 按空间看 works`, (await p.locator('.pbk').count()) === 0 && (await p.locator('.space').count()) > 0);
    chk(`[${w}] no page errors`, !errs.length, errs.join('|')); await p.close(); }
  // 英文版（用户 2026-12-16「英文版内容也翻译好」）：页签和内容都是英文，文字里不能剩中文（图片里的字除外）
  { const p = await b.newPage({ viewport: { width: 390, height: 900 } });
    await p.route('**/*', r => { const u = new URL(r.request().url()); if (u.hostname !== 'houzyhome.com') return /supabase\.co$/.test(u.hostname) ? r.abort() : r.continue(); const f = path.join(root, decodeURIComponent(u.pathname)); if (!fs.existsSync(f)) return r.fulfill({ status: 404, body: '' }); r.fulfill({ body: fs.readFileSync(f), contentType: f.endsWith('.html') ? 'text/html' : f.endsWith('.jpg') ? 'image/jpeg' : 'application/javascript' }); });
    await p.route('**/rest/v1/rpc/quote_share_open', r => r.fulfill({ contentType: 'application/json', body: JSON.stringify({ status: 'ok', customer_name: 'Test', phone_mask: '****1234', expires_at: '2027-01-15T00:00:00Z', payload: pay }) }));
    await p.goto('https://houzyhome.com/portal/quote-share.html?s=1&t=2&l=en'); await p.fill('#code', '1234'); await p.click('#f button'); await p.waitForSelector('.tabs');
    chk('[en] tab reads Products & warranty', (await p.locator('[data-v="book"]').innerText()) === 'Products & warranty');
    await p.click('[data-v="book"]'); const t = await p.locator('.pbk').innerText(); const alts = await p.$$eval('.pbk img', a => a.map(i => i.alt).join(' '));
    chk('[en] book is in English with no Chinese left in the text', /Products & Warranty/.test(t) && /Built for the tropics/.test(t) && /ENF only/.test(t) && /Hinge brands/.test(t) && !/[\u3400-\u9fff]/.test(t + alts), (t + alts).match(/.{0,20}[\u3400-\u9fff].{0,20}/));
    chk('[en] still six chapters', (await p.locator('.pbk .chapter').count()) === 6); await p.close(); }
  console.log(pass + ' pass, ' + fail + ' fail'); await b.close(); })();

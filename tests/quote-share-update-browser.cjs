// 用户 2026-12-16：报价器改了以后，发出去的同一个链接要能「更新成最新报价」，客户页要写「报价已于 X 更新」。
// 要保证：客户页有 updated_at 才显示更新日期（中英文都对）、没更新过的链接不显示；
// 报价器里点「更新成最新报价」会用原链接的方案和语言调 quote_share_update，内容是报价器现在的价格，不是另开新链接。
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright'); const path = require('path'), fs = require('fs'); const root = process.argv[2], quoteFile = process.argv[3];
let pass = 0, fail = 0; const chk = (n, c, x) => { c ? pass++ : fail++; console.log((c ? 'PASS ' : 'FAIL ') + n + (c ? '' : ' ' + (x || ''))); };
const serve = p => p.route('**/*', r => { const u = new URL(r.request().url()); if (u.hostname !== 'houzyhome.com') return /supabase\.co$/.test(u.hostname) ? r.abort() : r.continue(); const f = path.join(root, decodeURIComponent(u.pathname)); if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) return r.fulfill({ status: 404, body: '' }); r.fulfill({ body: fs.readFileSync(f), contentType: f.endsWith('.html') ? 'text/html' : f.endsWith('.css') ? 'text/css' : f.endsWith('.jpg') ? 'image/jpeg' : 'application/javascript' }); });
const plan = { id: 'A', name: '方案 A', total: 1000, spaces: [{ name: '厨房', price: 1000, items: ['橱柜'] }], stages: [{ name: '木作', price: 1000, items: [{ name: '橱柜', space: '厨房', price: 1000 }] }], pay: [] };
(async () => { const b = await chromium.launch({ channel: 'chrome' });
  const open = async (payload, q) => { const p = await b.newPage({ viewport: { width: 390, height: 900 } }); const errs = []; p.on('pageerror', e => errs.push(e.message)); await serve(p);
    await p.route('**/rest/v1/rpc/quote_share_open', r => r.fulfill({ contentType: 'application/json', body: JSON.stringify({ status: 'ok', customer_name: 'Test', phone_mask: '****1234', expires_at: '2027-01-15T00:00:00Z', payload }) }));
    await p.goto('https://houzyhome.com/portal/quote-share.html?s=1&t=2' + (q || '')); await p.fill('#code', '1234'); await p.click('#f button'); await p.waitForSelector('h1'); await p.waitForTimeout(300);
    const t = await p.locator('#app').innerText(); await p.close(); return { t, errs }; };
  let r = await open({ lang: 'zh', plans: [plan], updated_at: '2026-12-16T06:00:00Z' });
  chk('updated link shows 报价已于 2026/12/16 更新', /报价已于 2026\/12\/16 更新/.test(r.t), r.t.slice(0, 200));
  r = await open({ lang: 'zh', plans: [plan] });
  chk('never-updated link shows no update line', !/更新/.test(r.t.split('\n').slice(0, 4).join('')) && !/报价已于/.test(r.t));
  r = await open({ lang: 'en', plans: [plan], updated_at: '2026-12-16T06:00:00Z' }, '&l=en');
  chk('English: Quotation updated on 16/12/2026', /Quotation updated on 16\/12\/2026/.test(r.t), r.t.slice(0, 200));
  chk('customer page no errors', !r.errs.length, r.errs.join('|'));
  // 报价器：打开「发客户看」，已有一条英文链接（方案 A），点「更新成最新报价」
  const fakeSb = `window.supabase={createClient:()=>{const st=window.__sb={calls:[],rows:[]};const q={select(){return q},order(){return q},limit(){return Promise.resolve({data:st.rows,error:null})}};
    return {auth:{getSession:async()=>({data:{session:{user:{id:'u'}}},error:null}),onAuthStateChange(){return{data:{subscription:{unsubscribe(){}}}}}},from:()=>q,
      rpc:async(n,a)=>{st.calls.push([n,a]);return {data:{id:'L1',updated_at:new Date().toISOString()},error:null};}};}};`;
  const doc = JSON.parse(fs.readFileSync(quoteFile, 'utf8'));
  const p = await b.newPage({ viewport: { width: 1280, height: 900 } }); const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.accept());
  await p.route('**/*', r => { const u = new URL(r.request().url()); if (u.hostname === 'cdn.jsdelivr.net' && /supabase/.test(u.pathname)) return r.fulfill({ body: fakeSb, contentType: 'application/javascript' }); if (u.hostname !== 'houzyhome.com') return r.abort(); const f = path.join(root, decodeURIComponent(u.pathname)); if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) return r.fulfill({ status: 404, body: '' }); r.fulfill({ body: fs.readFileSync(f), contentType: f.endsWith('.html') ? 'text/html' : f.endsWith('.css') ? 'text/css' : 'application/javascript' }); });
  await p.addInitScript(pj => { if (!sessionStorage.x) { localStorage.setItem('houzy-quote-v2', pj); sessionStorage.x = 1; } }, JSON.stringify(doc.project));
  await p.goto('https://houzyhome.com/portal/quote-v2.html'); await p.waitForFunction(() => window.QV2);
  const info = await p.evaluate(() => { const P = window.__qv2.get(); return { name: P.info.name, phone: P.info.phone, ids: window.QV2.plans(P).map(x => x.id) }; });
  await p.locator('button', { hasText: '⑤ 报价单' }).first().click(); await p.waitForTimeout(500);
  // 先打开一次让假 supabase 装好，再放入一条「已发出的链接」
  await p.evaluate(() => document.querySelector('[data-share-open]').click()); await p.waitForFunction(() => window.__sb);
  await p.evaluate(i => { window.__sb.rows.push({ id: 'L1', token: 't', customer_name: i.name, phone_mask: '***' + String(i.phone).replace(/\D/g, '').slice(-4), expires_at: '2099-01-01T00:00:00Z', revoked_at: null, view_count: 2, last_opened_at: '2026-12-15T00:00:00Z', created_at: '2026-12-10T00:00:00Z', payload: { lang: 'en', plans: [{ id: i.ids[0], name: 'Old', total: 1 }] } }); }, info);
  await p.click('[data-share-close]'); await p.evaluate(() => document.querySelector('[data-share-open]').click());
  await p.waitForSelector('[data-share-update]');
  chk('live link has 「更新成最新报价」 button', (await p.locator('[data-share-update]').innerText()) === '更新成最新报价');
  await p.click('[data-share-update]'); await p.waitForFunction(() => window.__sb.calls.length);
  const [name, args] = await p.evaluate(() => window.__sb.calls[0]);
  const now = await p.evaluate(id => { const P = window.__qv2.get(); const L = window.QV2.buildLines(P, id); return window.QV2.totals(P, L, id).total; }, info.ids[0]);
  chk('calls quote_share_update on the same link (not a new link)', name === 'quote_share_update' && args.p_id === 'L1', name + ' ' + JSON.stringify(args).slice(0, 80));
  chk('keeps the link language (English) and its plan', args.p_payload.lang === 'en' && args.p_payload.plans.length === 1 && args.p_payload.plans[0].id === info.ids[0]);
  chk('new content carries the current total from the tool', args.p_payload.plans[0].total === now && now > 1, args.p_payload.plans[0].total + ' vs ' + now);
  // 生成新链接（抽出 buildPayload 后）照常：调 quote_share_create，内容同样是当前价格
  await p.click('[data-share-make]'); await p.waitForFunction(() => window.__sb.calls.length > 1);
  const [n2, a2] = await p.evaluate(() => window.__sb.calls[1]);
  chk('「生成链接」 still creates a new link with current prices', n2 === 'quote_share_create' && a2.p_data.payload.plans[0].total === now && a2.p_data.payload.lang === 'zh', n2);
  chk('quote tool no errors', !errs.length, errs.join('|'));
  console.log(pass + ' pass, ' + fail + ' fail'); await b.close(); })();

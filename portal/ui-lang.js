'use strict';
// 界面语言：语言选择 + 自动补翻译（2026-12-21）
// 人工翻译在 staff-i18n-*.js；缺的字用数据库 ui_translations 里存好的 AI 翻译，再没有才请云端函数 ui-translate 翻一次并存起来。
// 网页只会发出 ui-keys.json 清单里的界面文字；商品表和订单商品行由云端自己从数据库读（已滤掉客户资料）。姓名、电话、地址、备注永远保持原样。
(function () {
  const BASE = 'https://csabbxiijzghooppayae.supabase.co', KEY = 'sb_publishable__9KY2RRSxb1excfVxBTH_Q_5HtFWxmH';
  const PHRASES = ['staff-i18n-more.js?v=20261130', 'staff-i18n-phrases.js?v=ai-20261224e'];
  let own = {};   // 页面自带词典（中文 → 当前语言），比 AI 的优先
  const LANGS = { 'zh-CN': '简体中文', 'zh-TW': '繁體中文', en: 'English', ms: 'Bahasa Melayu', th: 'ภาษาไทย' };
  const STORE = 'houzy-ui-pack', HAN = /[\u4e00-\u9fff]/, HANS = /[\u4e00-\u9fff]/g;
  const norm = s => s.replace(/\s+/g, ' ').trim();
  let lang = 'zh-CN', ready = false, rows = {}, at = null, memo = new Map(), index = null;
  let keys = null, keysLoading = null, misses = new Set(), asked = new Set(), busy = 0, timer = 0, stopped = false;

  // 带 {} 的句子：固定的字按顺序对上，中间的就是数据
  function compile(list) {
    const exact = new Set(), alias = new Map(), pats = [];
    for (const k of list) {
      if (!k.includes('{}')) { exact.add(k); continue; }
      // 开头的 {} 常是图标：没有它的时候也要认得
      if (/^\{\} ./.test(k)) { const rest = k.slice(3); if (rest.includes('{}')) pats.push(pat(k, rest, true)); else if (!exact.has(rest)) alias.set(rest, k); }
      pats.push(pat(k, k, false));
    }
    return { exact, alias, pats: pats.sort((a, b) => b.fixed - a.fixed || b.k.length - a.k.length) };
  }
  function pat(k, src, lead) {
      const parts = src.split('{}'), fixed = (parts.join('').match(HANS) || []).length;
      return { k, lead, parts, fixed, longest: parts.reduce((a, b) => b.length > a.length ? b : a, '') };
  }
  function holes(p, s) {
    const n = p.parts.length - 1, first = p.parts[0], last = p.parts[n], end = s.length - last.length;
    if (!s.includes(p.longest) || !s.startsWith(first) || !s.endsWith(last) || end < first.length) return null;
    const out = []; let pos = first.length;
    for (let i = 1; i < n; i++) {
      const j = s.indexOf(p.parts[i], pos); if (j < 0 || j + p.parts[i].length > end) return null;
      out.push(s.slice(pos, j)); pos = j + p.parts[i].length;
    }
    out.push(s.slice(pos, end));
    return out;
  }
  // 固定字太少的句式容易碰上客户写的话：空位里还有中文就不当成界面文字
  // 「BEDROOM 4、2楼」是两样东西，不能整个塞进「{}楼」
  const loose = (p, vals) => p.fixed < 4 && vals.some(v => HAN.test(v) || v.includes('、'));

  function lookup(text, translate) {
    const s = norm(text);
    if (lang === 'zh-CN') return null;
    if (!ready) return own[s] || null;
    if (memo.has(s)) return memo.get(s);
    memo.set(s, null);
    let out = own[s] || rows[s] || null;
    if (!out && index.alias.has(s)) out = rows[index.alias.get(s)].replace('{1}', '').trim();
    if (!out) for (const p of index.pats) {
      const h = holes(p, s); if (!h) continue;
      const vals = h.map(v => v && HAN.test(v) ? translate(v) : v);
      if (loose(p, vals) || p.fixed < 4 && h.some(v => v.includes('、'))) continue;
      if (p.lead) vals.unshift('');
      out = rows[p.k].replace(/\{(\d+)\}/g, (_, i) => vals[i - 1] ?? '').trim(); break;
    }
    memo.set(s, out);
    if (!out) miss(s);
    return out;
  }

  function miss(s) {
    if (stopped || misses.has(s)) return;
    misses.add(s); clearTimeout(timer); timer = setTimeout(fill, 250);
  }
  function loadKeys() {
    return keysLoading ||= fetch('ui-keys.json').then(r => r.ok ? r.json() : []).catch(() => []).then(l => { keys = compile(l); });
  }
  async function fill() {
    if (!keys) await loadKeys();
    const want = []; let other = false;
    for (const s of misses) {
      const k = keys.exact.has(s) ? s : keys.alias.get(s) || keys.pats.find(p => { const h = holes(p, s); return h && !loose(p, h); })?.k;
      if (k && !rows[k] && !asked.has(k)) { asked.add(k); want.push(k); }
      if (!k) other = true;
    }
    misses.clear();
    if (other) moreProducts();   // 可能是刚录入的商品名：不发这段字，只请云端看数据库里有没有新的
    const batches = []; let size = 0;
    for (const k of want) {
      if (!batches.length || batches.at(-1).length >= 20 || size + k.length > 900) { batches.push([]); size = 0; }
      batches.at(-1).push(k); size += k.length;
    }
    while (batches.length && !stopped) await Promise.all(batches.splice(0, 3).map(ask));
  }
  async function ask(texts) {
    const forLang = lang;
    try {
      const r = await fetch(BASE + '/functions/v1/ui-translate', { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: KEY }, body: JSON.stringify({ texts }) });
      if (r.status === 429 || r.status === 503 || r.status === 404) stopped = true;   // 到了每天上限或还没开通：先显示中文
      if (!r.ok) return;
      const got = (await r.json()).rows || {};
      if (forLang !== lang) return;
      merge(Object.fromEntries(Object.entries(got).map(([k, v]) => [k, v[lang]]).filter(x => x[1]))); redraw();
    } catch { /* 网络不通：保持中文 */ }
  }

  // 原文本来就是「中文 / English」成对写的：换语言后只留一份，不然会变成 Paid / Paid in Full
  const PAIR = /^[^/]*[一-鿿][^/]* \/ (?=.*[a-z]{3})[A-Z][^/）一-鿿]*$/, count = s => s.split('{}').length;
  function merge(more) {
    if (lang !== 'zh-TW') for (const k in more) if (PAIR.test(k)) {
      const [a, b] = k.split(' / '), out = more[k].split(' / ');
      if (count(a) >= count(b) && out.length === 2) more[k] = out[0];
    }
    Object.assign(rows, more); index = compile(Object.keys(rows)); memo.clear();
  }
  const redraw = () => window.StaffPhrases?.apply(lang);

  function jwt() {
    try { const t = JSON.parse(localStorage.getItem('sb-csabbxiijzghooppayae-auth-token')); return t.expires_at * 1000 > Date.now() + 5000 ? t.access_token : ''; } catch { return ''; }
  }
  async function load(next) {
    if (next === lang) return;
    lang = next; ready = false; rows = {}; at = null; asked.clear(); misses.clear(); memo.clear(); notes.clear();
    document.documentElement.lang = lang;
    if (lang === 'zh-CN') return;
    try { const c = JSON.parse(localStorage.getItem(STORE)); if (c?.lang === lang) { at = c.at; signed = !!c.signed; merge(c.rows); ready = true; } } catch { /* 没有存过 */ }
    index ||= compile([]);
    const mine = lang;
    await pull(mine);
    if (mine !== lang) return;
    ready = true; redraw(); products();
  }
  // 读数据库里存好的翻译（只拿上次之后新的）
  async function pull(mine) {
    const t = jwt();
    if (t && !signed) at = null;   // 上次没登录，只拿到界面文字：登录后要整份重读，才有产品名
    signed = !!t;
    try {
      const r = await fetch(BASE + '/rest/v1/rpc/ui_translation_pack', { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: KEY, ...(t && { Authorization: 'Bearer ' + t }) }, body: JSON.stringify({ p_lang: lang, p_since: at }) });
      if (mine !== lang) return;
      if (r.ok) {
        const d = await r.json(), n = Object.keys(d.rows || {}).length;
        if (n) merge(d.rows);
        at = d.at || at;
        if (n) try { localStorage.setItem(STORE, JSON.stringify({ lang, at, signed, rows })); } catch { /* 手机空间不够就每次重新读 */ }
        waiting = d.pending_products > 0;
      }
    } catch { /* 网络不通：用上次存的 */ }
  }
  // 商品表、订单商品行还没翻的：请云端一批批翻完，再读回来换上。翻不成的这次登录不再重试
  // 员工点了「AI 翻译」才翻的备注、留言：只留在这个页面的记忆里，不写进设备
  const notes = new Map();
  const note = s => notes.size ? notes.get(norm(s)) || null : null;
  async function translateNotes(list) {
    const mine = lang, todo = [...new Set(list.map(norm))].filter(s => HAN.test(s) && !notes.has(s)), got = new Map(), batches = [];
    const cut = s => s.length <= 480 ? [s] : s.match(/.{1,479}[。；！？，]|.{1,480}/g);
    let size = 0, limit = false, done = 0;
    for (const x of new Set(todo.flatMap(cut).filter(x => HAN.test(x)))) {
      if (!batches.length || batches.at(-1).length >= 15 || size + x.length > 1200) { batches.push([]); size = 0; }
      batches.at(-1).push(x); size += x.length;
    }
    // 翻好一批就先换上一批，清单长的整装合同不用等到最后
    const put = () => { let n = 0; for (const s of todo) { if (notes.has(s)) continue; const bits = cut(s); if (bits.every(b => got.has(b) || !HAN.test(b))) { notes.set(s, bits.map(b => got.get(b) || b).join(' ')); n++; } } if (n) { done += n; redraw(); } };
    await Promise.all([1, 2, 3, 4, 5].map(async () => { for (let texts; !limit && mine === lang && (texts = batches.shift());) {
      try {
        const r = await fetch(BASE + '/functions/v1/ui-translate', { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: KEY, Authorization: 'Bearer ' + jwt() }, body: JSON.stringify({ notes: true, texts }) });
        if (r.status === 429) limit = true;
        if (r.ok) { for (const [k, v] of Object.entries((await r.json()).rows || {})) if (v[mine]) got.set(k, v[mine]); if (mine === lang) put(); }
      } catch { /* 网络不通：保持中文 */ }
    } }));
    return mine === lang ? { done, failed: todo.length - done, limit } : { done: 0, failed: 0, limit };
  }

  // ---------- 「AI 翻译本页」：员工后台、财务、整装订单、工地动态 ----------
  // 只翻标了 data-ai-tr 或包在 <ai-tr> 里的手写文字；云端先遮住姓名、电话、地址再发给 AI。
  const AI = {
    'zh-TW': ['AI 即時翻譯本頁', '翻譯中…', '已翻好 {n} 段', '這一頁沒有要翻的了', '有 {n} 段沒翻成，請再點一次', '今天的翻譯額度用完了，明天再試'],
    en: ['AI translate this page', 'Translating…', '{n} translated', 'Nothing left to translate here', '{n} not translated, tap to retry', 'Daily limit reached, try again tomorrow'],
    ms: ['Terjemah halaman ini (AI)', 'Menterjemah…', '{n} diterjemah', 'Tiada lagi untuk diterjemah', '{n} belum diterjemah, cuba lagi', 'Had harian dicapai, cuba esok'],
    th: ['แปลหน้านี้ด้วย AI', 'กำลังแปล…', 'แปลแล้ว {n} รายการ', 'ไม่มีข้อความที่ต้องแปล', 'แปลไม่สำเร็จ {n} รายการ แตะเพื่อลองใหม่', 'ครบโควตาวันนี้ ลองใหม่พรุ่งนี้'],
  };
  let aiTimer = 0;
  function aiLabel(now, i = 0, n = 0) {
    const d = AI[now]; clearTimeout(aiTimer);
    document.querySelectorAll('[data-ai-page]:not(html)').forEach(b => { b.classList.toggle('hidden', !d); b.hidden = !d; b.disabled = i === 1; if (d) b.querySelector('[data-ai-page-label]').textContent = d[i].replace('{n}', n); });
    if (i > 1) aiTimer = setTimeout(() => aiLabel(lang), 6000);
  }
  async function aiPage() {
    const P = window.StaffPhrases, mine = lang;
    if (!P || !AI[mine]) return { done: 0 };
    aiLabel(mine, 1);
    const texts = [];
    for (const el of document.querySelectorAll('[data-ai-tr], ai-tr')) {
      if (el.closest('[hidden], [id^="v-"].hidden') || P.skipped(el)) continue;
      for (const n of el.childNodes) {
        const s = n.nodeType === 3 ? P.source(n).trim() : ''; if (!HAN.test(s) || note(s)) continue;
        const out = P.translate(s); if (mine === 'zh-TW' ? out === s : HAN.test(out)) texts.push(s);
      }
    }
    const [r] = await Promise.all([texts.length ? translateNotes(texts) : { done: 0, failed: 0 }, moreProducts(true)]);
    if (mine === lang) aiLabel(mine, r.limit ? 5 : r.failed ? 4 : r.done ? 2 : 3, r.failed || r.done);
    return r;
  }
  let signed = false, waiting = false, working = false, checkedAt = 0;
  async function products() {
    if (!waiting || working || sessionStorage.getItem('houzy-ui-products-stop')) return;
    working = true; let got = 0;
    try {
      for (let i = 0; i < 15; i++) {
        const r = await fetch(BASE + '/functions/v1/ui-translate', { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: KEY }, body: '{"products":true}' });
        const d = r.ok ? await r.json() : {};
        if (!d.saved) { if (!r.ok || d.asked) sessionStorage.setItem('houzy-ui-products-stop', '1'); break; }
        got += d.saved;
      }
    } catch { /* 网络不通：下次再翻 */ }
    working = false;
    if (got && lang !== 'zh-CN') { const mine = lang; await pull(mine); if (mine === lang) redraw(); }
  }
  async function moreProducts(now) {
    if (now === true) sessionStorage.removeItem('houzy-ui-products-stop');
    if (working || !jwt() || now !== true && Date.now() - checkedAt < 60000) return;
    checkedAt = Date.now(); const mine = lang;
    await pull(mine); if (mine !== lang) return;
    redraw(); await products();
  }

  // 弹窗里的字也翻
  for (const f of ['alert', 'confirm', 'prompt']) {
    const native = window[f].bind(window);
    window[f] = (msg, ...rest) => native(typeof msg === 'string' && lang !== 'zh-CN' && window.StaffPhrases
      ? msg.split('\n').map(x => window.StaffPhrases.translate(x)).join('\n') : msg, ...rest);
  }

  // ---------- 语言选择（自己有切换按钮的页面在 setLang 里调用 HouzyUiLang.set，其他页面加在标题栏） ----------
  let loading = null;
  const engine = () => loading ||= PHRASES.reduce((p, src) => p.then(() => new Promise((ok, no) => {
    const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = no; document.head.append(s);
  })), Promise.resolve()).catch(() => { loading = null; });
  async function set(next, dict) {
    if (dict) { const zh = dict['zh-CN'], to = dict[next] || {}; own = {}; for (const k in zh) if (typeof zh[k] === 'string' && typeof to[k] === 'string') own[norm(zh[k])] = to[k]; memo.clear(); }
    if (next !== 'zh-CN' && !window.StaffPhrases) await engine();
    window.StaffPhrases?.apply(next);
  }
  window.HouzyUiLang = { load, lookup, set, note, aiPage, aiLabel };
  if (document.querySelector('#lang-label, #lang-sel') || document.documentElement.hasAttribute('data-own-lang')) return;
  const saved = localStorage.getItem('houzy-lang') || 'zh-CN';
  const box = document.createElement('label');
  box.className = 'ui-lang'; box.setAttribute('translate', 'no');
  box.innerHTML = `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"/></svg><span></span><select aria-label="Language">${Object.entries(LANGS).map(([k, v]) => `<option value="${k}"${k === saved ? ' selected' : ''}>${v}</option>`).join('')}</select>`;
  const css = document.createElement('style');
  css.textContent = `.ui-lang{position:relative;display:inline-flex;flex:none;align-items:center;gap:5px;margin:0;padding:0 11px;height:30px;border:1px solid currentColor;border-radius:99px;font:500 12.5px/1 system-ui,sans-serif;letter-spacing:0;width:max-content;box-sizing:border-box;cursor:pointer}
.ui-ai{display:inline-flex;flex:none;align-items:center;gap:5px;margin:0!important;padding:0 11px!important;height:30px;min-height:30px!important;border:1px solid currentColor!important;border-radius:99px!important;background:none!important;box-shadow:none!important;font:500 12.5px/1 system-ui,sans-serif!important;letter-spacing:0;width:max-content!important;white-space:nowrap;box-sizing:border-box;cursor:pointer;position:relative}.ui-ai[hidden]{display:none!important}.ui-ai:disabled{opacity:.7;cursor:wait}.ui-ai::after{content:'';position:absolute;inset:-7px 0}
header:not(.workspace-topbar):not(:has(>.theme-pref))>.ui-ai{position:absolute;right:16px;top:calc(48px + env(safe-area-inset-top))}
.workspace-topbar:has(>.ui-ai:not([hidden]))>.ui-lang{margin-left:auto}.workspace-topbar>.ui-ai{margin-left:10px!important}
@media(max-width:899px){header:has(>.theme-pref)>.ui-ai{margin-top:10px!important}}
.workspace-topbar+.ui-ai{position:absolute;top:68px;right:16px;color:#3a3034!important}
.ui-lang svg{flex:none}.ui-lang select{position:absolute;inset:-7px 0;width:100%;height:44px;margin:0;padding:0;border:0;opacity:0;cursor:pointer;font-size:16px}.ui-lang:focus-within{outline:2px solid #c9a96a;outline-offset:2px}
header:not(.workspace-topbar)>.ui-lang{position:absolute;right:16px;top:10px}header:has(>.theme-pref)>.ui-lang{top:calc(48px + env(safe-area-inset-top))}@media(min-width:900px){header:has(>.theme-pref)>.ui-lang{position:relative;right:auto;top:auto}}header>.ui-lang.ui-lang-in,.ui-lang-in{position:relative;right:auto;top:auto;margin-left:auto;vertical-align:middle;color:inherit}.ui-lang-bar{display:flex;justify-content:flex-end;padding:8px 14px}`;
  document.head.append(css);
  const slot = document.querySelector('[data-ui-lang-slot]'), top = document.querySelector('header.workspace-topbar'), head = document.querySelector('body>header');
  if (slot) { box.classList.add('ui-lang-in'); slot.replaceWith(box); }
  else if (top) top.insertBefore(box, top.querySelector('.mobile-return'));
  else if (head) { if (getComputedStyle(head).position === 'static') head.style.position = 'relative'; head.append(box); }
  else { const bar = document.createElement('div'); bar.className = 'ui-lang-bar'; bar.append(box); document.body.prepend(bar); }
  const inHead = slot ? null : (top || head)?.querySelector('h1,a'); if (inHead) box.style.color = getComputedStyle(inHead).color;
  if (document.documentElement.hasAttribute('data-ai-page')) {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'ui-ai'; b.hidden = true; b.setAttribute('data-ai-page', ''); b.setAttribute('translate', 'no');
    b.innerHTML = '<span aria-hidden="true">✨</span><span data-ai-page-label aria-live="polite"></span>'; if (box.style.color) b.style.setProperty('color', box.style.color);
    b.onclick = aiPage; (top && matchMedia('(max-width:899px)').matches ? top : box).after(b);   // 手机上整装的标题栏会跟着滚动，按钮放在它下面，不挡内容
  }
  const SHORT = { 'zh-CN': '简体', 'zh-TW': '繁體', en: 'EN', ms: 'BM', th: 'ไทย' }, short = k => { box.querySelector('span').textContent = SHORT[k] || k; };
  short(saved);
  box.querySelector('select').onchange = e => { localStorage.setItem('houzy-lang', e.target.value); short(e.target.value); change(e.target.value); };
  // 报价器另有「中文 / EN」（也决定导出的报价单），跟着一起切
  const change = k => { document.dispatchEvent(new CustomEvent('houzy-ui-lang', { detail: k })); aiLabel(k); return set(k); };
  if (saved !== 'zh-CN') change(saved);
})();

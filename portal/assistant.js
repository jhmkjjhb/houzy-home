'use strict';
// 后台右下角的小猫助手（2026-12-25）：问系统怎么用；觉得不好用的地方整理成修改单。
// 回答来自云端函数 houzy-assistant（只有系统说明书、产品资料和零售价，看不到订单、客户和成本）；修改单和建议存在数据库 system_requests。
(function () {
  const BASE = 'https://csabbxiijzghooppayae.supabase.co', KEY = 'sb_publishable__9KY2RRSxb1excfVxBTH_Q_5HtFWxmH';
  const saved = () => { try { return JSON.parse(localStorage.getItem('sb-csabbxiijzghooppayae-auth-token')); } catch { return null; } };
  if (window.top !== window || window.HouzyAssistant || !saved()?.user?.id) return;   // 没登录、被别的页面嵌着：不出现
  const T = {
    'zh-CN': { name: '小猫助手', open: '打开小猫助手', close: '关闭', hello: '你好，我可以帮你三件事：\n1. 系统怎么用\n2. 公司有什么产品、怎么介绍、客户适合哪一款\n3. 系统哪里不好用，或者对产品、服务有建议，我帮你写好交给老板', ph: '例如：不锈钢浴室柜怎么介绍？', send: '发送', wait: '小猫在想…', chat: '聊天', list: '建议 / 修改', fresh: '新对话', card: '系统修改草稿', idea: '建议草稿', kinds: ['系统修改', '建议'], wanted: '希望', same: '已经有人提过同一件事，提交后会加进那一条。', submit: '提交', drop: '不提交', sent: '已提交。老板看过后会处理，结果在「建议 / 修改」里看。', none: '还没有建议或修改。', tip: '不用写客户姓名和电话。答案可能有错，收款、合同、报价请再确认一次。', login: '登录已过期，请刷新页面重新登录。', net: '网络不通，请再试一次。', reply: '给员工的回复', save: '保存', ok: '已保存', by: '提出人', people: '{} 人提过', st: { new: '待处理', doing: '处理中', done: '已完成', rejected: '不采纳' }, say: '老板回复' },
    'zh-TW': { name: '小貓助手', open: '打開小貓助手', close: '關閉', hello: '你好，我可以幫你三件事：\n1. 系統怎麼用\n2. 公司有什麼產品、怎麼介紹、客戶適合哪一款\n3. 系統哪裡不好用，或者對產品、服務有建議，我幫你寫好交給老闆', ph: '例如：不鏽鋼浴室櫃怎麼介紹？', send: '發送', wait: '小貓在想…', chat: '聊天', list: '建議 / 修改', fresh: '新對話', card: '系統修改草稿', idea: '建議草稿', kinds: ['系統修改', '建議'], wanted: '希望', same: '已經有人提過同一件事，提交後會加進那一條。', submit: '提交', drop: '不提交', sent: '已提交。老闆看過後會處理，結果在「建議 / 修改」裡看。', none: '還沒有建議或修改。', tip: '不用寫客戶姓名和電話。答案可能有錯，收款、合約、報價請再確認一次。', login: '登入已過期，請重新整理頁面再登入。', net: '網路不通，請再試一次。', reply: '給員工的回覆', save: '儲存', ok: '已儲存', by: '提出人', people: '{} 人提過', st: { new: '待處理', doing: '處理中', done: '已完成', rejected: '不採納' }, say: '老闆回覆' },
    en: { name: 'Cat assistant', open: 'Open the cat assistant', close: 'Close', hello: 'Hi! I can help with three things:\n1. How to use this system\n2. Our products: what we have, how to present them, which one suits a customer\n3. Problems with the system, or ideas about products and service. I will write them up for the boss', ph: 'e.g. How do I present the stainless steel vanity?', send: 'Send', wait: 'Thinking…', chat: 'Chat', list: 'Ideas & fixes', fresh: 'New chat', card: 'Draft system fix', idea: 'Draft idea', kinds: ['System fix', 'Idea'], wanted: 'Wanted', same: 'Someone already reported this. Yours will be added to it.', submit: 'Submit', drop: 'Discard', sent: 'Submitted. The boss will review it; see the result under Ideas & fixes.', none: 'Nothing here yet.', tip: 'Leave out customer names and phone numbers. Answers can be wrong: double-check payments, contracts and quotes.', login: 'Your login has expired. Refresh the page and log in again.', net: 'No connection. Please try again.', reply: 'Reply to staff', save: 'Save', ok: 'Saved', by: 'From', people: 'Reported by {}', st: { new: 'New', doing: 'In progress', done: 'Done', rejected: 'Declined' }, say: 'Reply' },
    ms: { name: 'Pembantu kucing', open: 'Buka pembantu kucing', close: 'Tutup', hello: 'Hai! Saya boleh bantu tiga perkara:\n1. Cara guna sistem ini\n2. Produk kita: apa yang ada, cara terangkan, yang mana sesuai untuk pelanggan\n3. Masalah sistem atau cadangan tentang produk dan servis. Saya tuliskan untuk bos', ph: 'Contoh: Bagaimana terangkan kabinet bilik air keluli tahan karat?', send: 'Hantar', wait: 'Sedang berfikir…', chat: 'Sembang', list: 'Cadangan', fresh: 'Sembang baharu', card: 'Draf pembaikan sistem', idea: 'Draf cadangan', kinds: ['Pembaikan sistem', 'Cadangan'], wanted: 'Dikehendaki', same: 'Sudah ada orang melaporkan perkara ini. Laporan anda akan ditambah.', submit: 'Hantar permintaan', drop: 'Buang', sent: 'Sudah dihantar. Bos akan menyemak; lihat keputusan di Cadangan.', none: 'Belum ada cadangan.', tip: 'Jangan tulis nama dan telefon pelanggan. Jawapan mungkin silap: semak semula bayaran, kontrak dan sebut harga.', login: 'Log masuk telah tamat. Muat semula halaman dan log masuk lagi.', net: 'Tiada sambungan. Cuba lagi.', reply: 'Balasan kepada staf', save: 'Simpan', ok: 'Disimpan', by: 'Daripada', people: 'Dilaporkan oleh {}', st: { new: 'Baharu', doing: 'Sedang dibuat', done: 'Selesai', rejected: 'Tidak diterima' }, say: 'Balasan bos' },
    th: { name: 'ผู้ช่วยแมว', open: 'เปิดผู้ช่วยแมว', close: 'ปิด', hello: 'สวัสดี ช่วยได้สามเรื่อง:\n1. วิธีใช้ระบบ\n2. สินค้าของเรา มีอะไรบ้าง แนะนำอย่างไร แบบไหนเหมาะกับลูกค้า\n3. ปัญหาของระบบ หรือข้อเสนอแนะเรื่องสินค้าและบริการ จะเขียนส่งให้เจ้านาย', ph: 'เช่น แนะนำตู้ห้องน้ำสแตนเลสอย่างไร', send: 'ส่ง', wait: 'กำลังคิด…', chat: 'แชต', list: 'ข้อเสนอแนะ', fresh: 'แชตใหม่', card: 'ร่างแก้ไขระบบ', idea: 'ร่างข้อเสนอแนะ', kinds: ['แก้ไขระบบ', 'ข้อเสนอแนะ'], wanted: 'ต้องการ', same: 'มีคนแจ้งเรื่องนี้แล้ว ของคุณจะถูกเพิ่มเข้าไป', submit: 'ส่งคำขอ', drop: 'ไม่ส่ง', sent: 'ส่งแล้ว เจ้านายจะตรวจดู ดูผลได้ที่ข้อเสนอแนะ', none: 'ยังไม่มีข้อเสนอแนะ', tip: 'ไม่ต้องใส่ชื่อและเบอร์ลูกค้า คำตอบอาจผิดได้ โปรดตรวจเรื่องการชำระเงิน สัญญา และราคาอีกครั้ง', login: 'การเข้าสู่ระบบหมดอายุ โปรดรีเฟรชแล้วเข้าสู่ระบบใหม่', net: 'เชื่อมต่อไม่ได้ ลองอีกครั้ง', reply: 'ตอบกลับพนักงาน', save: 'บันทึก', ok: 'บันทึกแล้ว', by: 'จาก', people: 'แจ้งแล้ว {} คน', st: { new: 'รอดำเนินการ', doing: 'กำลังทำ', done: 'เสร็จแล้ว', rejected: 'ไม่รับ' }, say: 'เจ้านายตอบ' },
  };
  const lang = () => { const l = localStorage.getItem('houzy-lang') || 'zh-CN'; return T[l] ? l : 'zh-CN'; }, t = () => T[lang()];
  // 现在在哪一页哪一栏（后台、仓库用 v-xxx 分栏，财务用 #tabs）
  const page = () => { const p = document.querySelector('[id^="v-"]:not(.hidden)')?.id.slice(2) || document.querySelector('#tabs [data-tab].active')?.dataset.tab; return (location.pathname.split('/').pop() || '') + (p ? '#' + p : ''); };
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; if (tag === 'button') e.type = 'button'; return e; };
  const store = 'houzy-cat-' + saved().user.id;
  let talk = []; try { talk = JSON.parse(sessionStorage.getItem(store)) || []; } catch { /* 没有存过 */ }
  const keep = () => { try { sessionStorage.setItem(store, JSON.stringify(talk.slice(-30))); } catch { /* 空间不够就不留 */ } };

  const CAT = '<svg viewBox="32 34 70 62" fill="none" stroke="#b08d57" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M38 92A24 30 0 0 1 86 92z" fill="#f6f2ea"/><path d="M86 92A15 15 0 0 0 96 70"/><path d="M38.2 54L37 39.5L45.5 47.6z" fill="#193d30"/><path d="M48.5 47.6L57 39.5L55.8 54z" fill="#193d30"/><circle cx="47" cy="58" r="12" fill="#f6f2ea"/><path d="M42 59h4M50 59h4" stroke-width="1.4"/></svg>';
  const css = el('style');
  css.textContent = `.hzc,.hzc *{box-sizing:border-box}
.hzc-cat{position:fixed;right:16px;bottom:16px;z-index:34;width:56px;height:56px;min-height:0;margin:0;padding:7px 5px 7px 8px;border:1px solid #b08d57;border-radius:50%;background:#fffdf8;cursor:grab;touch-action:none;-webkit-user-select:none;user-select:none;-webkit-touch-callout:none;box-shadow:0 4px 14px rgba(25,61,48,.18)}
.hzc-cat.drag{cursor:grabbing;box-shadow:0 10px 26px rgba(25,61,48,.32)}.hzc-cat svg{pointer-events:none}
.hzc-cat svg{display:block;width:100%;height:100%}
.hzc-box{position:fixed;right:16px;bottom:16px;z-index:9000;display:flex;flex-direction:column;width:380px;max-width:calc(100vw - 32px);height:min(600px,calc(100dvh - 32px));background:#fffdf8;color:#24312b;border:1px solid #cbb78f;border-radius:14px;box-shadow:0 16px 48px rgba(0,0,0,.24);font:400 15px/1.6 system-ui,-apple-system,"PingFang SC",sans-serif;overflow:hidden;text-align:left}
.hzc-box[hidden],.hzc-cat[hidden]{display:none}
.hzc-box button{margin:0;min-height:44px;padding:0 14px;border:1px solid #193d30;border-radius:9px;background:none;color:#193d30;font:500 14px/1.2 inherit;font-family:inherit;cursor:pointer;width:auto;white-space:nowrap;flex:none}
.hzc-box button.main{background:#193d30;color:#fff}.hzc-box button:disabled{opacity:.5;cursor:default}
.hzc-box button:focus-visible,.hzc-cat:focus-visible,.hzc-box textarea:focus-visible,.hzc-box select:focus-visible{outline:2px solid #b08d57;outline-offset:2px}
.hzc-top{display:flex;align-items:center;gap:2px;padding:6px 6px 6px 14px;border-bottom:1px solid #e6dcc6}
.hzc-top b{flex:1;font-weight:600;font-size:15px}.hzc-top button{border:0;padding:0 9px;color:#193d30}.hzc-top button[aria-pressed=true]{text-decoration:underline;text-underline-offset:5px}
.hzc-top .x{width:44px;padding:0;font-size:22px}
.hzc-body{flex:1;overflow-y:auto;overscroll-behavior:contain;padding:14px;display:flex;flex-direction:column;gap:10px}
.hzc-msg{max-width:88%;padding:9px 12px;border-radius:12px;background:#f1ece0;white-space:pre-wrap;overflow-wrap:anywhere;align-self:flex-start}
.hzc-msg.me{align-self:flex-end;background:#193d30;color:#fff}.hzc-msg.err{background:#fbe9e4;color:#8a2c16}
.hzc-card{border:1px solid #cbb78f;border-radius:12px;padding:12px;background:#fff;white-space:pre-wrap;overflow-wrap:anywhere}
.hzc-card b{display:block;font-weight:600}.hzc-card small{display:block;color:#5d6a63;font-size:13px}.hzc-card p{margin:6px 0 0}
.hzc-row{display:flex;gap:8px;margin-top:10px;flex-wrap:wrap}
.hzc-foot{border-top:1px solid #e6dcc6;padding:10px 12px calc(10px + env(safe-area-inset-bottom))}.hzc-foot form{display:flex;gap:8px;align-items:flex-end;margin:0}
.hzc-box textarea,.hzc-box select{width:100%;margin:0;padding:10px 12px;border:1px solid #b9b3a3;border-radius:9px;background:#fff;color:#24312b;font:400 16px/1.4 inherit;font-family:inherit;resize:none;min-height:44px}
.hzc-foot small{display:block;margin-top:6px;color:#5d6a63;font-size:12px;line-height:1.4}
@media(max-width:899px){.hzc-cat{right:10px;bottom:calc(88px + env(safe-area-inset-bottom));width:50px;height:50px}}
@media(max-width:599px){.hzc-box{inset:auto 0 0 0;width:100%;max-width:none;height:min(86dvh,680px);border-radius:16px 16px 0 0}}
@media print{.hzc{display:none!important}}`;
  document.head.append(css);

  const cat = el('button', 'hzc hzc-cat'), box = el('section', 'hzc hzc-box'), body = el('div', 'hzc-body'), foot = el('div', 'hzc-foot');
  cat.innerHTML = CAT; box.hidden = true; box.setAttribute('role', 'dialog');
  for (const x of [cat, box]) x.setAttribute('translate', 'no');
  body.setAttribute('aria-live', 'polite');
  const top = el('div', 'hzc-top'), title = el('b'), fresh = el('button'), tab = el('button'), x = el('button', 'x', '×');
  top.append(title, fresh, tab, x);
  const form = el('form'), input = el('textarea'), send = el('button', 'main'), tip = el('small');
  input.rows = 1; input.maxLength = 1500; send.type = 'submit'; form.append(input, send); foot.append(form, tip);
  box.append(top, body, foot); document.body.append(cat, box);
  let view = 'chat', busy = false, writing = '', waiting = null, warm = 0;

  async function post(path, data) {
    const s = saved();
    if (!s?.access_token || s.expires_at * 1000 < Date.now()) throw Error(t().login);
    let r; try { r = await fetch(BASE + path, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: KEY, Authorization: 'Bearer ' + s.access_token }, body: JSON.stringify(data) }); } catch { throw Error(t().net); }
    if (!r.ok) { const d = await r.json().catch(() => null); throw Error(d?.error || d?.message || t().net); }
    return r;
  }
  const call = async (path, data) => (await post(path, data)).json().catch(() => null);
  // 回答一边写一边显示：每行一个 JSON
  async function askCat(data, live) {
    const r = await post('/functions/v1/houzy-assistant', data), reader = r.body.getReader(), dec = new TextDecoder();
    let buf = '', text = '', fail = '';
    try {
      for (;;) {
        const { done, value } = await reader.read(); buf += done ? '\n' : dec.decode(value, { stream: true });
        const lines = buf.split('\n'); buf = lines.pop();
        for (const line of lines) {
          if (!line.trim()) continue;
          const x = JSON.parse(line);
          if (x.done) return x.done;
          if (x.error) fail = x.error;
          if (x.d) live(text += x.d);
        }
        if (done) break;
      }
    } catch { /* 断线：当作没答完 */ }
    throw Error(fail || t().net);
  }
  const bubble = (text, cls) => { const m = el('div', 'hzc-msg' + (cls ? ' ' + cls : ''), text); body.append(m); return m; };
  const down = () => { body.scrollTop = body.scrollHeight; };

  function labels() {
    const w = t(); cat.setAttribute('aria-label', w.open); cat.title = w.name; box.setAttribute('aria-label', w.name);
    title.textContent = w.name; fresh.textContent = w.fresh; tab.textContent = view === 'chat' ? w.list : w.chat; x.setAttribute('aria-label', w.close);
    input.placeholder = w.ph; input.setAttribute('aria-label', w.ph); send.textContent = w.send; tip.textContent = w.tip;
    fresh.hidden = foot.hidden = view !== 'chat'; fresh.style.display = fresh.hidden ? 'none' : ''; foot.style.display = foot.hidden ? 'none' : '';
  }
  function drawChat() {
    labels(); body.replaceChildren(); bubble(t().hello);
    talk.forEach(m => { bubble(m.text, m.role === 'user' ? 'me' : m.err ? 'err' : ''); if (m.request) card(m); });
    if (busy) waiting = bubble(writing || t().wait);
    down();
  }
  function card(m) {
    const w = t(), q = m.request, c = el('div', 'hzc-card'); c.append(el('small', '', q.kind === 'idea' ? w.idea : w.card), el('b', '', q.title), el('p', '', q.detail));
    if (q.wanted) c.append(el('p', '', w.wanted + '：' + q.wanted));
    if (q.same_as) c.append(el('small', '', w.same));
    if (m.state === 'sent') c.append(el('small', '', '✓ ' + w.sent));
    else {
      const row = el('div', 'hzc-row'), ok = el('button', 'main', w.submit), no = el('button', '', w.drop); row.append(ok, no); c.append(row);
      no.onclick = () => { delete m.request; keep(); drawChat(); };
      ok.onclick = async () => {
        ok.disabled = no.disabled = true;
        try { await call('/rest/v1/rpc/system_request_submit', { p_page: m.page || page(), p_title: q.title, p_detail: q.detail, p_wanted: q.wanted, p_same: q.same_as, p_kind: q.kind || 'fix' }); m.state = 'sent'; keep(); drawChat(); }
        catch (e) { ok.disabled = no.disabled = false; c.querySelector('.hzc-err')?.remove(); c.append(el('small', 'hzc-err', e.message)); }
      };
    }
    body.append(c);
  }
  async function ask(text) {
    busy = true; writing = ''; send.disabled = true; const mine = talk;
    talk.push({ role: 'user', text }); keep(); drawChat();
    try {
      const p = page(), a = await askCat({ stream: true, page: p, lang: lang(), messages: talk.filter(m => !m.err).slice(-12).map(m => ({ role: m.role, text: m.text })) }, text => {
        if (talk !== mine) return; writing = text; if (view !== 'chat' || !waiting?.isConnected) return;
        const low = body.scrollHeight - body.scrollTop - body.clientHeight < 60; waiting.textContent = text; if (low) down();   // 员工往上翻看时不抢
      });
      mine.push({ role: 'assistant', text: a.answer, page: p, ...(a.request && { request: a.request }) });
    } catch (e) { mine.push({ role: 'assistant', text: e.message, err: true }); if (mine === talk && !input.value) input.value = text; }
    busy = false; send.disabled = false; keep(); if (view === 'chat') drawChat();
  }
  async function drawList() {
    labels(); body.replaceChildren(); const w = t();
    let d; try { d = await call('/rest/v1/rpc/system_request_list', {}); } catch (e) { bubble(e.message, 'err'); return; }
    if (view !== 'list') return;
    body.replaceChildren();
    if (!d.rows.length) return void bubble(w.none);
    for (const r of d.rows) {
      const c = el('div', 'hzc-card'), when = new Date(r.created_at).toLocaleDateString(lang(), { month: 'numeric', day: 'numeric' });
      c.append(el('small', '', [w.kinds[r.kind === 'idea' ? 1 : 0], w.st[r.status], when, r.page, r.by_name && w.by + ' ' + r.by_name, r.people > 1 && w.people.replace('{}', r.people)].filter(Boolean).join(' · ')), el('b', '', r.title), el('p', '', r.detail));
      if (r.wanted) c.append(el('p', '', w.wanted + '：' + r.wanted));
      if (!d.manage) { if (r.reply) c.append(el('p', '', w.say + '：' + r.reply)); }
      else {
        const s = el('select'), note = el('textarea'), row = el('div', 'hzc-row'), ok = el('button', 'main', w.save), msg = el('small');
        for (const k in w.st) s.append(new Option(w.st[k], k, false, k === r.status));
        s.setAttribute('aria-label', w.list); note.rows = 1; note.maxLength = 500; note.value = r.reply; note.placeholder = w.reply; note.setAttribute('aria-label', w.reply);
        row.append(s, note, ok); c.append(row, msg);
        ok.onclick = async () => { ok.disabled = true; try { await call('/rest/v1/rpc/system_request_update', { p_id: r.id, p_status: s.value, p_reply: note.value }); msg.textContent = '✓ ' + w.ok; } catch (e) { msg.textContent = e.message; } ok.disabled = false; };
      }
      body.append(c);
    }
  }
  function show(next) {
    // 打开聊天时先让服务器准备好资料，第一句答得快；不算次数
    if (next === 'chat' && Date.now() - warm > 240000) { warm = Date.now(); post('/functions/v1/houzy-assistant', { warm: true }).catch(() => {}); }
    view = next; box.hidden = false; cat.hidden = true; if (view === 'chat') drawChat(); else drawList(); }
  function hide() { box.hidden = true; cat.hidden = false; cat.focus(); }
  // 拖动小猫：松手记住位置（这台设备）；窗口变小时不会跑出画面
  const SPOT = 'houzy-cat-spot', M = 6; let from = null, moved = false, spot = null;
  try { spot = JSON.parse(localStorage.getItem(SPOT)); } catch { /* 没有存过 */ }
  function place() {   // 位置存成比例，换横屏、改窗口大小也合适
    if (!(spot?.x >= 0 && spot.x <= 1 && spot.y >= 0 && spot.y <= 1)) return;
    const w = cat.offsetWidth || 56;
    cat.style.cssText = `left:${M + spot.x * (innerWidth - w - 2 * M)}px;top:${M + spot.y * (innerHeight - w - 2 * M)}px;right:auto;bottom:auto`;
  }
  cat.addEventListener('pointerdown', e => { if (e.button) return; const r = cat.getBoundingClientRect(); from = { x: e.clientX, y: e.clientY, l: r.left, t: r.top }; moved = false; cat.setPointerCapture(e.pointerId); });
  cat.addEventListener('pointermove', e => {
    if (!from) return;
    const dx = e.clientX - from.x, dy = e.clientY - from.y;
    if (!moved && Math.hypot(dx, dy) < 8) return;   // 手指轻微抖动仍算点击
    moved = true; cat.classList.add('drag');
    const w = cat.offsetWidth, part = (v, size) => Math.min(1, Math.max(0, (v - M) / (size - w - 2 * M)));
    spot = { x: part(from.l + dx, innerWidth), y: part(from.t + dy, innerHeight) }; place();
  });
  const drop = () => { if (!from) return; from = null; cat.classList.remove('drag'); if (moved) try { localStorage.setItem(SPOT, JSON.stringify(spot)); } catch { /* 存不了就只这次有效 */ } };
  cat.addEventListener('pointerup', drop); cat.addEventListener('pointercancel', drop);
  addEventListener('resize', place); place();
  cat.onclick = e => { if (moved && e.detail) { moved = false; return; } show('chat'); if (matchMedia('(min-width:900px)').matches) input.focus(); };
  x.onclick = hide; tab.onclick = () => show(view === 'chat' ? 'list' : 'chat');
  fresh.onclick = () => { if (busy) return; talk = []; keep(); drawChat(); };
  box.addEventListener('keydown', e => e.stopPropagation());   // 页面自己的快捷键不受打字影响
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !box.hidden) { e.stopPropagation(); hide(); } }, true);
  form.onsubmit = e => { e.preventDefault(); const text = input.value.trim(); if (!text || busy) return; input.value = ''; ask(text); };
  input.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && e.keyCode !== 229) { e.preventDefault(); form.requestSubmit(); } });
  window.HouzyAssistant = { show };
  labels();
  if (new URLSearchParams(location.search).get('assistant') === 'requests') show('list');   // 点手机通知进来
})();

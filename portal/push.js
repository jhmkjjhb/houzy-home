'use strict';
// 「🔔 开启手机提醒」：新订单、收款待对账、请款待批 / 待付款会推送到这台手机或电脑，锁屏也会响。
// iPhone 要先「添加到主屏幕」，从桌面图标打开才能开（苹果规定，iOS 16.4 以上）。
// 用法：HouzyPush.mount(容器元素, supabase 客户端)
window.HouzyPush = (() => {
  const KEY = 'BDu3XYSdU72wkTi78dTKZhRjao2fD_rHRfULqgZgUjNo0kCqobtM05BCaW6dL9whYnR7dmd9ulnc27tfXwUcJYs';
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const standalone = window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone === true;
  const ok = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  const b64 = s => { const p = '='.repeat((4 - s.length % 4) % 4), r = atob((s + p).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from(r, c => c.charCodeAt(0)); };
  const device = () => (ios ? 'iPhone/iPad' : /android/i.test(navigator.userAgent) ? 'Android' : /mac/i.test(navigator.userAgent) ? 'Mac' : /windows/i.test(navigator.userAgent) ? 'Windows' : '其他') + ' · ' + (navigator.userAgent.match(/(Edg|Chrome|Firefox|Safari)\/[\d.]+/)?.[0] || '');
  async function reg() { return (await navigator.serviceWorker.getRegistration('/')) || navigator.serviceWorker.register('/sw.js', { scope: '/' }); }
  async function current() { if (!ok) return null; const r = await reg(); await navigator.serviceWorker.ready; return r.pushManager.getSubscription(); }
  // 提醒记录：系统发过的每一条提醒都留在这里（手机通知划掉了也能翻到），点一条直接打开对应页面
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const when = t => { const d = new Date(t), m = Math.round((Date.now() - d) / 60000); return m < 1 ? '刚刚' : m < 60 ? m + ' 分钟前' : m < 1440 ? Math.round(m / 60) + ' 小时前' : d.toLocaleString('zh-CN', { timeZone: 'Asia/Kuala_Lumpur', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }); };
  const DEL = 84; // 左滑露出的「删除」宽度
  async function openInbox(sb, onChange) {
    let box = document.getElementById('hz-inbox');
    if (!box) { box = document.createElement('div'); box.id = 'hz-inbox'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', '提醒记录'); box.style.cssText = 'position:fixed;inset:0;z-index:200;background:rgba(0,0,0,.45);display:flex;justify-content:flex-end'; document.body.appendChild(box); }
    const draw = (items, note) => {
      box.innerHTML = `<div style="background:#fff;width:min(440px,100%);height:100%;display:flex;flex-direction:column;font:15px/1.5 -apple-system,'PingFang SC',sans-serif;color:#1f2d26">
        <div style="display:flex;align-items:center;gap:8px;padding:calc(12px + env(safe-area-inset-top)) 14px 12px;border-bottom:1px solid #e5e7eb"><b style="flex:1;font-size:17px">📬 提醒记录</b><button type="button" data-ib="rules" style="min-height:40px;padding:0 12px;border:1px solid #d0c8b8;background:#fff;border-radius:8px;font:inherit;font-size:13px">提醒规则</button><button type="button" data-ib="all" style="min-height:40px;padding:0 12px;border:1px solid #d0c8b8;background:#fff;border-radius:8px;font:inherit;font-size:13px">全部已读</button><button type="button" data-ib="x" aria-label="关闭" style="min-width:44px;min-height:44px;border:0;background:none;font-size:22px">✕</button></div>
        <div data-ib-body style="flex:1;overflow:auto;padding:4px 14px calc(20px + env(safe-area-inset-bottom))">${note ? `<p style="color:#6b7280;font-size:13px">${esc(note)}</p>` : ''}${items.map(n => `<div data-ib-row style="position:relative;overflow:hidden;border-bottom:1px solid #f1ede4"><button type="button" data-ib-del="${esc(n.id)}" tabindex="-1" style="position:absolute;top:0;right:0;bottom:0;width:${DEL}px;border:0;background:#b42318;color:#fff;font:inherit;font-weight:600">删除</button><button type="button" data-ib-go="${esc(n.id)}" data-url="${esc(n.url)}" style="position:relative;display:block;width:100%;text-align:left;border:0;background:${n.read ? '#fff' : '#fbf7ee'};padding:12px 8px;font:inherit;color:inherit;cursor:pointer;touch-action:pan-y;transition:transform .2s"><span style="display:flex;justify-content:space-between;gap:8px"><b style="font-size:15px">${n.read ? '' : '<span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:#c2410c;margin-right:6px;vertical-align:middle"></span>'}${esc(n.title)}</b><small style="color:#6b7280;white-space:nowrap">${esc(when(n.created_at))}</small></span>${n.body ? `<span style="display:block;color:#4b5563;font-size:14px;margin-top:2px;white-space:pre-wrap">${esc(n.body)}</span>` : ''}</button></div>`).join('') || '<p style="color:#6b7280;padding:20px 0;text-align:center">还没有提醒。</p>'}
          <p style="color:#9ca3af;font-size:12px;text-align:center;margin-top:12px">只保留最近 60 天的提醒${items.length ? ' · 向左滑可删除' : ''}</p></div></div>`;
    };
    let last = [];
    const pane = h => { const c = box.querySelector('[data-ib-body]'); if (c) { c.innerHTML = h; c.scrollTop = 0; } };
    const detailLib = () => window.HouzyPushDetail ? Promise.resolve() : new Promise(ok => { const s = document.createElement('script'); s.src = '/portal/push-detail.js?v=20261204e'; s.onload = ok; s.onerror = ok; document.head.appendChild(s); });
    draw([], '正在读取…');
    const load = async () => { const { data, error } = await sb.rpc('notifications_mine', { p_limit: 100 }); last = data?.items || []; if (error) { draw([], /function|schema/i.test(error.message) ? '提醒记录还没开通（数据库脚本未运行）' : error.message); return; } draw(data.items || []); onChange?.(); };
    // 向左滑一条提醒，露出「删除」；滑过的那次不算点开
    let sw = null, moved = false;
    const shut = keep => box.querySelectorAll('[data-ib-go][data-open]').forEach(x => { if (x !== keep) { x.style.transform = ''; delete x.dataset.open; } });
    box.onpointerdown = e => { const g = e.target.closest('[data-ib-go]'); moved = false; sw = g ? { g, x: e.clientX, y: e.clientY, base: g.dataset.open ? -DEL : 0, dx: 0 } : null; };
    box.onpointermove = e => {
      if (!sw) return; const dx = e.clientX - sw.x, dy = e.clientY - sw.y;
      if (!sw.on) { if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) { sw = null; return; } if (Math.abs(dx) < 10) return; sw.on = true; moved = true; shut(sw.g); sw.g.style.transition = 'none'; }
      sw.dx = Math.min(0, Math.max(-DEL - 20, sw.base + dx)); sw.g.style.transform = `translateX(${sw.dx}px)`;
    };
    box.onpointerup = box.onpointercancel = () => {
      if (!sw?.on) { sw = null; return; } const g = sw.g, open = sw.dx < -DEL / 2; sw = null;
      g.style.transition = ''; g.style.transform = open ? `translateX(${-DEL}px)` : ''; if (open) g.dataset.open = '1'; else delete g.dataset.open;
    };
    box.onclick = async e => {
      if (e.target === box) { box.remove(); return; }
      if (moved) { moved = false; e.stopPropagation(); return; }
      const del = e.target.closest('[data-ib-del]');
      if (del) {
        const row = del.closest('[data-ib-row]'), id = del.dataset.ibDel; row.style.display = 'none';
        const { error } = await sb.rpc('notifications_delete', { p_id: id });
        if (error) { row.style.display = ''; alert(/function|schema/i.test(error.message) ? '删除功能还没开通（数据库脚本未运行）' : '删除失败：' + error.message); return; }
        row.remove(); last = last.filter(x => x.id !== id); onChange?.(); return;
      }
      const open = e.target.closest('[data-ib-go][data-open]'); if (open) { shut(); return; }
      const b = e.target.closest('[data-ib],[data-ib-go]'); if (!b) return;
      if (b.dataset.ib === 'x') { box.remove(); return; }
      if (b.dataset.ib === 'all') { await sb.rpc('notifications_read', { p_id: null }); await load(); return; }
      if (b.dataset.ib === 'back') { await load(); return; }
      if (b.dataset.ib === 'open') { location.href = b.dataset.url || '/portal/staff.html'; return; }
      if (b.dataset.ib === 'rules') { await detailLib(); pane(`<button type="button" data-ib="back" style="min-height:40px;border:0;background:none;color:var(--green,var(--hz-green,#153927));font:inherit;font-weight:600;padding:0">‹ 返回提醒列表</button><h3 style="margin:8px 0 0">提醒规则</h3>${window.HouzyPushDetail ? HouzyPushDetail.rules() : ''}`); return; }
      if (b.dataset.ibGo) {
        const id = b.dataset.ibGo, n = last.find(x => x.id === id) || {};
        sb.rpc('notifications_read', { p_id: id }).then(() => onChange?.());
        pane(`<button type="button" data-ib="back" style="min-height:40px;border:0;background:none;color:var(--green,var(--hz-green,#153927));font:inherit;font-weight:600;padding:0">‹ 返回提醒列表</button><h3 style="margin:8px 0 2px;font-size:17px">${esc(n.title)}</h3><p style="margin:0;color:#6b7280;font-size:13px">${esc(when(n.created_at))}</p><p style="margin:8px 0;white-space:pre-wrap">${esc(n.body)}</p><div data-ib-detail style="color:#6b7280;font-size:13px">正在读取详细内容…</div><button type="button" data-ib="open" data-url="${esc(n.url)}" style="margin-top:14px;width:100%;min-height:48px;border:0;border-radius:10px;background:var(--green,var(--hz-green,#153927));color:#fff;font:inherit;font-weight:600">打开相关页面 ›</button>`);
        await detailLib();
        const { data: row } = await sb.from('notifications').select('tag').eq('id', id).maybeSingle();
        const h = window.HouzyPushDetail ? await HouzyPushDetail.body(sb, { ...n, tag: row?.tag || '' }) : '';
        const el = box.querySelector('[data-ib-detail]'); if (el) { el.style.color = '#1f2d26'; el.style.fontSize = '14px'; el.innerHTML = h || '<span style="color:#6b7280">这条提醒没有更多内容，可以点下面打开相关页面。</span>'; }
      }
    };
    await load();
  }
  async function badge(row, sb) {
    const { data, error } = await sb.rpc('notifications_mine', { p_limit: 1 });
    const n = error ? 0 : Number(data?.unread || 0), c = row.querySelector('[data-ib-count]');
    if (c) { c.textContent = n > 99 ? '99+' : n; c.style.display = n ? 'inline-block' : 'none'; }
  }
  function mount(el, sb) {
    if (!el) return;
    // 一行就够：提醒记录 + 手机提醒状态；点「手机提醒 ▾」才展开开启 / 测试 / 关闭（展开状态记在这台设备）
    const pill = 'display:inline-flex;align-items:center;gap:5px;padding:5px 11px;border-radius:999px;border:1px solid #d9cfb8;background:#fff;color:var(--green,var(--hz-green,#153927));font:inherit;font-size:13px;min-height:32px;cursor:pointer';
    el.innerHTML = `<div data-inbox-row style="display:flex;flex-wrap:wrap;gap:6px;align-items:center"><button type="button" data-ib-open title="系统发过的每条提醒都能在这里翻到" style="${pill}">📬 提醒记录 <span data-ib-count style="display:none;min-width:18px;padding:0 5px;border-radius:9px;background:#c2410c;color:#fff;font-size:11px;text-align:center"></span></button><button type="button" data-hp-toggle style="${pill}">🔔 <span data-hp-state>手机提醒</span> <span data-hp-arrow style="font-size:10px;color:#8a8170">▾</span></button></div><div data-push-area hidden style="margin-top:8px"></div>`;
    const row = el.querySelector('[data-inbox-row]'), area = el.querySelector('[data-push-area]'), KEYO = 'houzy-push-open';
    const setOpen = o => { area.hidden = !o; row.querySelector('[data-hp-arrow]').textContent = o ? '▴' : '▾'; try { localStorage.setItem(KEYO, o ? '1' : '0'); } catch (e) {} };
    row.querySelector('[data-hp-toggle]').onclick = () => setOpen(area.hidden);
    const state = (t, c) => { const s = row.querySelector('[data-hp-state]'); s.textContent = t; s.style.color = c || 'var(--green,var(--hz-green,#153927))'; };
    row.querySelector('[data-ib-open]').onclick = () => openInbox(sb, () => badge(row, sb));
    badge(row, sb).catch(() => {});
    const elOrig = el; el = area;
    const btn = (t, a, cls = '') => `<button type="button" data-push="${a}" style="padding:6px 12px;border-radius:8px;border:1px solid #c9a96a;background:${cls === 'pri' ? 'var(--green,var(--hz-green,#153927))' : '#fff'};color:${cls === 'pri' ? '#fff' : 'var(--green,var(--hz-green,#153927))'};font-weight:600;cursor:pointer;font-size:13px">${t}</button>`;
    const say = (h, st, c) => { if (st) state(st, c); el.innerHTML = `<div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;font-size:13px">${h}</div><p data-push-msg style="font-size:12px;color:#6b7280;margin:4px 0 0"></p>`; };
    const msg = t => { const m = el.querySelector('[data-push-msg]'); if (m) m.textContent = t; };
    async function draw() {
      let open = null; try { open = localStorage.getItem(KEYO); } catch (e) {}
      if (ios && !standalone) { setOpen(open === '1'); return say('iPhone 请先在 Safari 点「分享 → <b>添加到主屏幕</b>」，再从桌面图标打开，就能开启手机提醒。', '手机提醒：要先加到主屏幕', '#8a5a00'); }
      if (!ok) { setOpen(open === '1'); return say('这个浏览器不支持手机提醒，请用 Chrome（安卓 / 电脑）或 iPhone 桌面图标打开。', '手机提醒：这个浏览器不支持', '#6b7280'); }
      if (Notification.permission === 'denied') { setOpen(open !== '0'); return say('提醒被拒绝了：请到手机「设置 → 通知」或浏览器网站设置里，允许 houzyhome.com 发通知，再刷新。', '手机提醒：被拒绝了', '#b42318'); }
      const sub = await current().catch(() => null);
      setOpen(sub ? open === '1' : open !== '0');
      say(sub ? `<span style="color:#15803d;font-weight:600">这台设备已开启</span>${btn('发一条测试', 'test')}${btn('关闭', 'off')}` : `<span>新订单 / 收款对账 / 请款，手机响铃提醒</span>${btn('开启手机提醒', 'on', 'pri')}`, sub ? '手机提醒已开启 ✓' : '手机提醒没开', sub ? '#15803d' : '#b45309');
    }
    el.addEventListener('click', async e => {
      const b = e.target.closest('[data-push]'); if (!b) return; b.disabled = true;
      try {
        if (b.dataset.push === 'on') {
          if ((await Notification.requestPermission()) !== 'granted') { await draw(); return; }
          const r = await reg(); await navigator.serviceWorker.ready;
          const sub = (await r.pushManager.getSubscription()) || await r.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64(KEY) });
          const j = sub.toJSON();
          const { error } = await sb.rpc('push_subscribe', { p_endpoint: j.endpoint, p_p256dh: j.keys.p256dh, p_auth: j.keys.auth, p_device: device() });
          if (error) throw new Error(/function|schema/i.test(error.message) ? '提醒功能还没开通（数据库脚本未运行）' : error.message);
          await draw(); msg('已开启。可以点「发一条测试」试试声音。');
        } else if (b.dataset.push === 'off') {
          const sub = await current(); if (sub) { await sb.rpc('push_unsubscribe', { p_endpoint: sub.endpoint }); await sub.unsubscribe(); }
          await draw(); msg('已关闭这台设备的提醒。');
        } else if (b.dataset.push === 'test') {
          const { error } = await sb.rpc('push_test'); if (error) throw new Error(error.message);
          msg('已发送，几秒内会收到。没收到的话，检查手机是否静音、是否允许通知。');
        }
      } catch (err) { msg('没成功：' + (err.message || err)); } finally { b.disabled = false; }
    });
    draw().catch(() => {});
  }
  return { mount, openInbox };
})();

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
  function mount(el, sb) {
    if (!el) return;
    const btn = (t, a, cls = '') => `<button type="button" data-push="${a}" style="padding:6px 12px;border-radius:8px;border:1px solid #c9a96a;background:${cls === 'pri' ? '#153927' : '#fff'};color:${cls === 'pri' ? '#fff' : '#153927'};font-weight:600;cursor:pointer;font-size:13px">${t}</button>`;
    const say = (h) => { el.innerHTML = `<div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;font-size:13px">${h}</div><p data-push-msg style="font-size:12px;color:#6b7280;margin:4px 0 0"></p>`; };
    const msg = t => { const m = el.querySelector('[data-push-msg]'); if (m) m.textContent = t; };
    async function draw() {
      if (ios && !standalone) return say('🔔 手机提醒：iPhone 请先在 Safari 点「分享 → <b>添加到主屏幕</b>」，再从桌面图标打开，就能开启。');
      if (!ok) return say('🔔 这个浏览器不支持手机提醒，请用 Chrome（安卓 / 电脑）或 iPhone 桌面图标打开。');
      if (Notification.permission === 'denied') return say('🔔 提醒被拒绝了：请到手机「设置 → 通知」或浏览器网站设置里，允许 houzyhome.com 发通知，再刷新。');
      const sub = await current().catch(() => null);
      say(sub ? `<span style="color:#15803d;font-weight:600">🔔 手机提醒已开启</span>${btn('发一条测试', 'test')}${btn('关闭', 'off')}` : `<span>🔔 新订单 / 收款对账 / 请款，手机响铃提醒</span>${btn('开启手机提醒', 'on', 'pri')}`);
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
  return { mount };
})();

/* 跟着屏幕走的 WhatsApp 图标：右下角，一打开就有，手机和电脑都显示。放在所有给客人看的页面，员工后台不放。
 * 它就是一个普通的 wa.me 链接，所以页面里的 Google 转化统计和 ad-ref.js 的来源码照旧生效，不另外记一次。
 * 菜单（z-index 40 以上）打开时会盖住它；小猫弹窗在 mascot.js 里让出了右下角。 */
(function () {
  'use strict';
  if (document.querySelector('.hz-waf')) return;
  var LABEL = { zh: 'WhatsApp 咨询', en: 'Chat on WhatsApp', ms: 'WhatsApp kami', th: 'WhatsApp หาเรา' };
  var css = document.createElement('style');
  css.textContent = '.hz-waf{position:fixed;right:calc(16px + env(safe-area-inset-right));bottom:calc(16px + env(safe-area-inset-bottom));z-index:35;width:56px;height:56px;border-radius:50%;background:#1fa855;color:#fff;display:grid;place-items:center;box-shadow:0 3px 12px rgba(0,0,0,.32)}' +
    '.hz-waf svg{width:32px;height:32px;fill:#fff;display:block}.hz-waf:hover{background:#178a45}.hz-waf:focus-visible{outline:3px solid #fff;outline-offset:3px}' +
    '@media(min-width:900px){.hz-waf{right:28px;bottom:28px;width:60px;height:60px}}@media print{.hz-waf{display:none}}';
  document.head.appendChild(css);
  var a = document.createElement('a');
  a.className = 'hz-waf'; a.href = 'https://wa.me/60105898786'; a.target = '_blank'; a.rel = 'noopener';
  a.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z"/></svg>';
  function name() { var t = LABEL[(document.documentElement.lang || 'en').slice(0, 2)] || LABEL.en; a.setAttribute('aria-label', t); a.title = t; }
  name();
  new MutationObserver(name).observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });
  document.body.appendChild(a);
})();

/* HOUZY 专属线条图标（2026-12-04 用户选定 A 款）
   细线 + 一笔金色记号。金色用 CSS 变量 --li-acc（森林绿配色金色，玫瑰配色浅玫瑰），线条跟随文字颜色。
   用法：<span data-li="orders"></span>，页面加载后自动画上；或 HZLI('orders') 取 SVG 字符串。 */
(function () {
  var I = {
    overview: ['<rect x="3.5" y="3.5" width="7" height="7" rx="1.6"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.6"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.6"/>', '<rect x="13.5" y="13.5" width="7" height="7" rx="1.6"/>'],
    orders: ['<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8.5 11h7M8.5 14.5h7M8.5 18h4"/>', '<path d="M9 3v4.6l1.6-1.1 1.6 1.1V3"/>'],
    create: ['<rect x="3.5" y="3.5" width="17" height="17" rx="4.5"/>', '<path d="M12 8v8M8 12h8"/>'],
    customers: ['<circle cx="9" cy="8.5" r="3.5"/><path d="M3.5 19.5c.8-3.3 3-5.2 5.5-5.2s4.7 1.9 5.5 5.2"/>', '<circle cx="16.8" cy="9.6" r="2.4"/><path d="M16.3 14.4c2.2.2 3.8 2 4.3 5"/>'],
    quote: ['<path d="M4 11 12 4.5 20 11v8.5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1z"/>', '<path d="M7.5 15.5h9M9.5 15.5v2M12 15.5v1.3M14.5 15.5v2"/>'],
    reno: ['<path d="M4 11 12 4.5 20 11v8.5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1z"/>', '<path d="M10 20.5v-4.8h4v4.8"/>'],
    finance: ['<rect x="3.5" y="7" width="17" height="13" rx="2.5"/><path d="M6.5 7 15 3.8 16.6 7"/>', '<path d="M20.5 11.5h-4a2 2 0 0 0 0 4h4"/><circle cx="16.6" cy="13.5" r=".6"/>'],
    feed: ['<path d="M5 16.5a7 7 0 0 1 14 0"/><path d="M10 9.9V7.2h4v2.7"/><path d="M3.5 16.5h17"/>', '<path d="M7 20.3h10"/>'],
    site: ['<path d="M6.5 21V3.8"/><path d="M6.5 4.5h10.5l-2.2 3.6 2.2 3.6H6.5"/>', '<path d="M3.5 21h8"/>'],
    pricing: ['<path d="M3.5 12.6V4.6a1 1 0 0 1 1-1h8l8 8a1.4 1.4 0 0 1 0 2l-7.1 7.1a1.4 1.4 0 0 1-2 0z"/>', '<circle cx="8.2" cy="8.2" r="1.5"/>'],
    designer: ['<circle cx="12" cy="4.6" r="1.6"/><path d="M11.3 6.1 6.5 20.5M12.7 6.1l4.8 14.4"/>', '<path d="M7.3 16.6a8 8 0 0 0 9.4 0"/>'],
    reports: ['<path d="M3.5 20.5h17"/><rect x="5.5" y="14" width="3" height="6.5" rx=".8"/><rect x="10.5" y="10" width="3" height="10.5" rx=".8"/><rect x="15.5" y="12.5" width="3" height="8" rx=".8"/>', '<path d="m4.5 10 4.6-3.6 3.8 2.2 6.6-5"/>'],
    registrations: ['<rect x="4" y="3.5" width="13" height="17" rx="2"/><path d="M7 8h7M7 11.5h4.5"/>', '<path d="m13 17 2.1 2.1 4.4-4.8"/>'],
    users: ['<path d="M12 3.5 19 6.1v5.3c0 4.4-3 7.6-7 9.1-4-1.5-7-4.7-7-9.1V6.1z"/>', '<circle cx="12" cy="10" r="2"/><path d="M8.9 15.6c.8-1.6 1.8-2.4 3.1-2.4s2.3.8 3.1 2.4"/>'],
    recon: ['<rect x="3.5" y="9" width="17" height="11.5" rx="2.5"/><path d="M3.5 13h17"/>', '<path d="M12 2.8v7.4M9 7.4l3 3 3-3"/>'],
    pay: ['<rect x="3.5" y="9" width="17" height="11.5" rx="2.5"/><path d="M3.5 13h17"/>', '<path d="M12 10.4V3M9 6l3-3 3 3"/>'],
    bankout: ['<path d="M3.5 9 12 4l8.5 5z"/><path d="M6.5 11.5v6M12 11.5v6M17.5 11.5v6"/>', '<path d="M4 20.5h16"/>'],
    approve: ['<circle cx="12" cy="12" r="8.5"/>', '<path d="m8.3 12.2 2.6 2.6 4.8-5.2"/>'],
    mine: ['<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8.5 11.5h7M8.5 15h7"/>', '<path d="M8.5 7.5h4.5"/>'],
    board: ['<path d="M3.5 17.5a8.5 8.5 0 0 1 17 0"/><path d="M3.5 20.5h17"/>', '<path d="m12 17.5 4.2-5"/><circle cx="12" cy="17.5" r="1"/>'],
    profit: ['<ellipse cx="10" cy="6.5" rx="6" ry="2.5"/><path d="M4 6.5v4.5c0 1.4 2.7 2.5 6 2.5s6-1.1 6-2.5V6.5M4 11v4.5c0 1.4 2.7 2.5 6 2.5"/>', '<path d="m15 20.5 5-5M17 15.5h3v3"/>'],
    month: ['<rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M3.5 9.5h17M8 3v4M16 3v4"/>', '<circle cx="12" cy="15" r="1.5"/>'],
    advance: ['<path d="M4 8.5h14M14.5 5l3.5 3.5-3.5 3.5"/>', '<path d="M20 15.5H6M9.5 12 6 15.5 9.5 19"/>'],
    people: ['<circle cx="12" cy="8" r="3"/><path d="M6.5 19.5c.7-3 2.8-4.8 5.5-4.8s4.8 1.8 5.5 4.8"/>', '<circle cx="5" cy="10.5" r="1.8"/><circle cx="19" cy="10.5" r="1.8"/>'],
    ledger: ['<path d="M5 18V6.5a2 2 0 0 1 2-2h11V16H7a2 2 0 0 0-2 2 2 2 0 0 0 2 2h11"/>', '<path d="M9 8.5h5.5"/>'],
    issue: ['<path d="M12 4 21 19.5H3z"/>', '<path d="M12 10v4.2M12 16.9v.1"/>'],
    delay: ['<circle cx="12" cy="12.5" r="8"/>', '<path d="M12 8v4.5l3 2"/>'],
    camera: ['<rect x="3.5" y="7" width="17" height="12.5" rx="2.5"/><path d="M8.5 7l1.3-2.5h4.4L15.5 7"/>', '<circle cx="12" cy="13.2" r="3"/>'],
    drawing: ['<path d="M6 3.5h8.5l3.5 3.5v13.5H6z"/><path d="M14.5 3.5V7H18"/>', '<path d="M8.8 17.5V12h6.4v5.5M8.8 14.5h6.4"/>'],
    gantt: ['<path d="M4 4v16.5h16.5"/>', '<path d="M7.5 8h6M10 12h7.5M8.5 16h5"/>'],
    todo: ['<rect x="4" y="4" width="16" height="16" rx="3.5"/>', '<path d="m8.3 12.2 2.6 2.6 4.8-5.2"/>'],
    door: ['<path d="M6.5 21V4.5a1 1 0 0 1 1-1h9a1 1 0 0 1 1 1V21M3.5 21h17"/>', '<circle cx="14.3" cy="12.5" r="1"/>'],
    swatch: ['<rect x="3.5" y="3.5" width="6.5" height="17" rx="1.6"/><path d="M10 8.2 14.6 4.9a1.5 1.5 0 0 1 2.1.4l1 1.4a1.5 1.5 0 0 1-.4 2.1L10 14"/><path d="M10 17.2l8.6-3.9a1.5 1.5 0 0 1 2 .8l.4.9a1.5 1.5 0 0 1-.8 2L12.4 20.5H6.8"/>', '<circle cx="6.8" cy="17" r="1.2"/>'],
    inquiry: ['<path d="M4 5.5a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-7l-4.5 4v-4H6a2 2 0 0 1-2-2z"/>', '<path d="M8.5 9h7M8.5 12h4"/>'],
    warranty: ['<path d="M12 3.5 19 6.1v5.3c0 4.4-3 7.6-7 9.1-4-1.5-7-4.7-7-9.1V6.1z"/>', '<path d="m8.8 12.1 2.2 2.2 4.2-4.6"/>'],
    h_condo: ['<path d="M7 21V4.5a1 1 0 0 1 1-1h8a1 1 0 0 1 1 1V21"/><path d="M10 7h1M13 7h1M10 10.5h1M13 10.5h1M10 14h1M13 14h1"/>', '<path d="M3.5 21h17M11 21v-3h2v3"/>'],
    h_apartment: ['<path d="M4 21V9.5a1 1 0 0 1 1-1h14a1 1 0 0 1 1 1V21"/><path d="M7.5 12h2M14.5 12h2M7.5 15.5h2M14.5 15.5h2"/>', '<path d="M2.5 21h19M11 21v-3h2v3"/>'],
    h_terrace: ['<path d="M2.5 21v-8.5L6 9.5l3.5 3 3.5-3 3.5 3 3.5-3 3.5 3V21"/><path d="M9.5 12.5V21M16.5 12.5V21"/>', '<path d="M1.5 21h21M5 21v-2.5h2V21M12 21v-2.5h2V21"/>'],
    h_semi: ['<path d="M3 21v-9l5-4.5 4 3.6 4-3.6 5 4.5v9"/><path d="M12 11.1V21"/>', '<path d="M2 21h20M6.5 21v-3.5h2V21M15.5 21v-3.5h2V21"/>'],
    h_bungalow: ['<path d="M3.5 11.5 11 5.5l7.5 6V21h-15z"/><path d="M6.5 14h3v3h-3z"/>', '<path d="M2 21h20M12.5 21v-4.5h3V21M21 21v-5M19.6 16.5a1.5 1.5 0 1 1 2.8 0"/>'],
    h_townhouse: ['<path d="M5 21V9l7-5 7 5v12"/><path d="M5 14.5h14"/>', '<path d="M3 21h18M10.5 21v-3h3v3M10.5 11.5h3"/>'],
    more: ['<path d="M4 7h16M4 12h16"/>', '<path d="M4 17h10"/>']
  };
  window.HZLI = function (k) {
    var x = I[k]; if (!x) return '';
    return '<svg class="hz-li" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + x[0] + '<g stroke="var(--li-acc,#c8a96e)" stroke-width="1.6">' + x[1] + '</g></svg>';
  };
  window.HZLI.fill = function (root) {
    var els = (root || document).querySelectorAll('[data-li]');
    for (var i = 0; i < els.length; i++) if (!els[i].firstElementChild) els[i].innerHTML = window.HZLI(els[i].getAttribute('data-li'));
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { window.HZLI.fill(); });
  else window.HZLI.fill();
})();

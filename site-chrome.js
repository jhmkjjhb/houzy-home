/* Shared header links, phone menu and footer for the inner pages (collections, craft, partner),
   so they match the homepage, plus the homepage's five-language picker (languages in site-lang.js).
   Each page provides window.houzySetLang(code); labels follow <html lang>. */
(function () {
  var WA = 'https://wa.me/60105898786';
  var WA_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z"/></svg>';
  var T = {
    'zh-CN': { home: '返回首页', shop: '商城', portal: '客户中心', book: '预约', menu: '菜单', close: '关闭', styles: '风格系列', craft: '精工工艺', windows: '系统门窗', kitchen: '铝合金橱柜', custom: '全屋定制', bath: '浴室',
          packages: '整装套餐', store: '线上商城', g1: '产品与服务', g2: '风格与做工', g3: '关于合屋', partners: '合作伙伴', story: '品牌故事', more: '更多', follow: '关注', contact: '联系',
          hours: '每天 10:00 – 19:30', careers: '企业招聘', partner: '合作伙伴', brand: '品牌手册', staff: '员工入口',
          copy: '© 2026 HOUZY HOME SDN. BHD. · 中国合屋整装控股广州有限公司 版权所有。图片和文字未经许可，不得复制、转载或用于训练 AI。' },
    en: { home: 'Back to home', shop: 'Shop', portal: 'Customer Portal', book: 'Book', menu: 'Menu', close: 'Close', styles: 'Styles', craft: 'Craftsmanship', windows: 'System Windows', kitchen: 'Aluminium Kitchens', custom: 'Custom Joinery', bath: 'Bathrooms',
          packages: 'Renovation Packages', store: 'Online Shop', g1: 'Services', g2: 'Design & Build', g3: 'About', partners: 'Partners', story: 'Our Story', more: 'More', follow: 'Follow', contact: 'Contact',
          hours: 'Daily 10:00 – 19:30', careers: 'Careers', partner: 'Partner with HOUZY', brand: 'Brand & Identity', staff: 'Staff',
          copy: '© 2026 HOUZY HOME SDN. BHD. · 中国合屋整装控股广州有限公司 All rights reserved. Photos and text may not be copied, republished or used to train AI without permission.' },
    'zh-TW': { home: '返回首頁', shop: '商城', portal: '客戶中心', book: '預約', menu: '選單', close: '關閉', styles: '風格系列', craft: '精工工藝', windows: '系統門窗', kitchen: '鋁合金櫥櫃', custom: '全屋訂製', bath: '浴室',
          packages: '整裝套餐', store: '線上商城', g1: '產品與服務', g2: '風格與做工', g3: '關於合屋', partners: '合作夥伴', story: '品牌故事', more: '更多', follow: '關注', contact: '聯絡',
          hours: '每天 10:00 – 19:30', careers: '企業招聘', partner: '合作夥伴', brand: '品牌手冊', staff: '員工入口',
          copy: '© 2026 HOUZY HOME SDN. BHD. · 中国合屋整装控股广州有限公司 版權所有。圖片和文字未經許可，不得複製、轉載或用於訓練 AI。', lang: '語言' },
    ms: { home: 'Kembali ke laman utama', shop: 'Kedai', portal: 'Portal Pelanggan', book: 'Tempah', menu: 'Menu', close: 'Tutup', styles: 'Gaya', craft: 'Ketukangan', windows: 'Tingkap Sistem', kitchen: 'Kabinet Dapur Aluminium', custom: 'Perabot Binaan', bath: 'Bilik Air',
          packages: 'Pakej Renovasi', store: 'Kedai Dalam Talian', g1: 'Perkhidmatan', g2: 'Gaya & Kerja', g3: 'Tentang Kami', partners: 'Rakan Kongsi', story: 'Kisah Kami', more: 'Lagi', follow: 'Ikuti', contact: 'Hubungi',
          hours: 'Setiap hari 10:00 – 19:30', careers: 'Kerjaya', partner: 'Jadi rakan HOUZY', brand: 'Jenama & Visual', staff: 'Staf',
          copy: '© 2026 HOUZY HOME SDN. BHD. · 中国合屋整装控股广州有限公司 Hak cipta terpelihara. Gambar dan teks tidak boleh disalin, diterbitkan semula atau digunakan untuk melatih AI tanpa kebenaran.', lang: 'Bahasa' },
    th: { home: 'กลับหน้าแรก', shop: 'ร้านค้า', portal: 'พอร์ทัลลูกค้า', book: 'จอง', menu: 'เมนู', close: 'ปิด', styles: 'สไตล์', craft: 'งานฝีมือ', windows: 'หน้าต่างระบบ', kitchen: 'ตู้ครัวอะลูมิเนียม', custom: 'เฟอร์นิเจอร์บิวท์อิน', bath: 'ห้องน้ำ',
          packages: 'แพ็กเกจรีโนเวท', store: 'ร้านค้าออนไลน์', g1: 'บริการ', g2: 'สไตล์และงานฝีมือ', g3: 'เกี่ยวกับเรา', partners: 'พาร์ทเนอร์', story: 'เรื่องราวของเรา', more: 'เพิ่มเติม', follow: 'ติดตาม', contact: 'ติดต่อ',
          hours: 'ทุกวัน 10:00 – 19:30', careers: 'ร่วมงานกับเรา', partner: 'ร่วมงานกับ HOUZY', brand: 'แบรนด์ & ภาพ', staff: 'พนักงาน',
          copy: '© 2026 HOUZY HOME SDN. BHD. · 中国合屋整装控股广州有限公司 สงวนลิขสิทธิ์ · ห้ามคัดลอก เผยแพร่ซ้ำ หรือนำภาพและข้อความไปฝึก AI โดยไม่ได้รับอนุญาต', lang: 'ภาษา' }
  };
  T['zh-CN'].lang = '语言'; T.en.lang = 'Language';
  var ext = ' target="_blank" rel="noopener"';
  function k(key) { return '<span data-hz="' + key + '"></span>'; }

  // Header: the homepage's four links, then the language picker (replaces the page's old 中文/EN toggle).
  var right = document.querySelector('.nav-right, .bar-r');
  if (!right) return;
  var nav = document.createElement('span');
  nav.className = 'hz-nav';
  nav.innerHTML = '<a href="https://houzyhomestore.com"' + ext + '>' + k('shop') + '</a><a href="/portal/login.html">' + k('portal') + '</a>' +
    '<a class="hz-wa" href="' + WA + '"' + ext + '>' + WA_ICON + 'WhatsApp</a>';
  var lang = document.createElement('div');
  lang.className = 'hz-lang';
  lang.innerHTML = '<button type="button" class="hz-lang-btn" aria-haspopup="true" aria-expanded="false"></button><div class="hz-lang-menu" hidden>' +
    HOUZY_LANGS.map(function (l) { return '<button type="button" lang="' + l[0] + '" data-code="' + l[0] + '">' + l[1] + '</button>'; }).join('') + '</div>';
  var oldLang = right.querySelector('.lang');
  if (oldLang) oldLang.replaceWith(lang); else right.appendChild(lang);
  right.insertBefore(nav, lang);
  var langBtn = lang.firstChild, langMenu = lang.lastChild;
  function setLangMenu(open) { langMenu.hidden = !open; langBtn.setAttribute('aria-expanded', String(open)); }
  langBtn.addEventListener('click', function () { setLangMenu(langMenu.hidden); });
  langMenu.addEventListener('click', function (e) {
    var b = e.target.closest('[data-code]'); if (!b) return;
    try { localStorage.setItem('houzy-lang', b.dataset.code); } catch (err) {}
    if (window.houzySetLang) window.houzySetLang(b.dataset.code);
    setLangMenu(false);
  });
  document.addEventListener('click', function (e) { if (!lang.contains(e.target)) setLangMenu(false); });
  var burger = document.createElement('button');
  burger.type = 'button'; burger.className = 'hz-burger'; burger.setAttribute('aria-controls', 'hzMenu'); burger.setAttribute('aria-expanded', 'false');
  right.appendChild(burger);
  document.documentElement.classList.add('hz-chrome');

  // "Back to home" above the page's first heading, so visitors who arrive on an inner page see the way out.
  var first = document.querySelector('[data-t="kicker"], .hero-copy .eyebrow, .c-intro h1');
  if (first) {
    var back = document.createElement('a');
    back.className = 'hz-back'; back.href = '/';
    back.innerHTML = '← ' + k('home');
    first.parentNode.insertBefore(back, first);
  }

  // Phone menu, same order as the homepage menu with Customer Portal first.
  var menu = document.createElement('nav');
  menu.className = 'hz-menu'; menu.id = 'hzMenu';
  menu.innerHTML = '<button class="hz-mx" type="button">×</button>' +
    '<a class="hz-portal" href="/portal/login.html">' + k('portal') + '</a>' +
    '<p class="hz-g">' + k('g1') + '</p><a class="hz-h" href="/#packages">' + k('packages') + '<i class="hz-hui" hidden></i></a><a class="hz-h" href="/kitchen.html">' + k('kitchen') + '</a>' +
    '<a class="hz-h" href="/custom.html">' + k('custom') + '</a><a class="hz-h" href="/bathroom.html">' + k('bath') + '</a><a class="hz-h" href="/windows.html">' + k('windows') + '</a><a class="hz-h" href="https://houzyhomestore.com"' + ext + '>' + k('store') + '</a>' +
    '<p class="hz-g">' + k('g2') + '</p><a class="hz-h" href="/collections.html">' + k('styles') + '</a><a class="hz-h" href="/craft.html">' + k('craft') + '</a>' +
    '<p class="hz-g">' + k('g3') + '</p><a class="hz-h" href="/#about">' + k('story') + '</a><a class="hz-h" href="/partner.html">' + k('partners') + '</a>' +
    '<p class="hz-row"><a class="hz-wa" href="' + WA + '"' + ext + '>' + WA_ICON + 'WhatsApp</a></p>';
  document.body.appendChild(menu);
  function setMenu(open) {
    menu.classList.toggle('open', open); burger.setAttribute('aria-expanded', String(open));
    document.body.style.overflow = open ? 'hidden' : '';
  }
  burger.addEventListener('click', function () { setMenu(true); });
  menu.querySelector('.hz-mx').addEventListener('click', function () { setMenu(false); });
  menu.addEventListener('click', function (e) { if (e.target.closest('a')) setMenu(false); });
  addEventListener('keydown', function (e) { if (e.key === 'Escape') { setMenu(false); setLangMenu(false); } });

  // Footer: the homepage's columns (staff manual and academy stay on the homepage only).
  var foot = document.createElement('footer');
  foot.className = 'hz-ft';
  foot.innerHTML =
    '<div><span class="hz-s">HOUZY HOME SDN. BHD.</span><p>141, Jalan Mutiara Emas 10/19<br>Taman Mount Austin, 81100 Johor Bahru<br>' + k('hours') + '</p></div>' +
    '<div><span class="hz-s">' + k('more') + '</span><ul><li><a href="/#careers">' + k('careers') + '</a></li><li><a href="/partner.html">' + k('partner') + '</a></li>' +
      '<li><a href="/brand.html"' + ext + '>' + k('brand') + '</a></li><li><a href="/hub/">' + k('staff') + '</a></li></ul></div>' +
    '<div><span class="hz-s">' + k('follow') + '</span><ul><li><a href="https://www.instagram.com/houzyhome" target="_blank" rel="noopener noreferrer">Instagram</a></li>' +
      '<li><a href="https://www.facebook.com/share/1ETsA9Cttx/" target="_blank" rel="noopener noreferrer">Facebook</a></li>' +
      '<li><a href="https://xhslink.com/m/4Cao6QNE2VT" target="_blank" rel="noopener noreferrer">小红书</a></li><li><a href="https://houzyhomestore.com"' + ext + '>' + k('store') + '</a></li></ul></div>' +
    '<div><span class="hz-s">' + k('contact') + '</span><p><a href="' + WA + '"' + ext + '>WhatsApp +60 10-589 8786</a></p></div>' +
    '<p class="hz-copy">' + k('copy') + '</p>';
  var old = document.querySelector('footer.foot');
  if (old) old.replaceWith(foot); else document.body.insertBefore(foot, menu);

  function words() {
    var code = document.documentElement.lang, t = T[code] || T.en;
    var l = HOUZY_LANGS.filter(function (x) { return x[0] === code; })[0] || HOUZY_LANGS[0];
    langBtn.textContent = l[2] + ' ▾'; langBtn.setAttribute('aria-label', t.lang + ': ' + l[1]);
    langMenu.querySelectorAll('[data-code]').forEach(function (b) { b.setAttribute('aria-current', String(b.dataset.code === code)); });
    document.querySelectorAll('[data-hz]').forEach(function (el) { el.textContent = t[el.dataset.hz]; });
    burger.setAttribute('aria-label', t.menu); menu.querySelector('.hz-mx').setAttribute('aria-label', t.close);
  }
  words();
  new MutationObserver(words).observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });
})();

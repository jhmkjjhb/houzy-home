/* 「装修与设计」页的图片（给所有人看的部分）：案例、做好的家、效果图排进同一个看图框（#pv），工地另外一块，没有图就不出现。图片是老板点过「可以」的。
   登录过员工系统的设备，再载入 design-photos-staff.js（上传和审核）。真正的权限在数据库：supabase/home_photos_migration.sql。
   预览页先放好 window.HP_DEMO，就不连后台。 */
(function () {
  var SB = 'https://csabbxiijzghooppayae.supabase.co', KEY = 'sb_publishable__9KY2RRSxb1excfVxBTH_Q_5HtFWxmH', demo = window.HP_DEMO, sets = [], more = {};
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); };
  var HP = window.HP = { SB: SB, KEY: KEY, esc: esc,
    small: function (p) { return p.replace(/\.jpg$/, '-s.jpg'); },
    url: function (p) { return demo ? demo.url(p) : SB + '/storage/v1/object/public/home-photos-public/' + p; } };
  // 官网文件里的两组案例（图在 images/cases/，名字和张数照原来放上去的），跟老板审核过的图排在同一个看图框。[文件, 房间]
  var C = '/images/cases/', CASES = [
    { id: 'nq', kind: 'case', name: 'The Novelty Qaseh', photos: [['the-novelty-qaseh/NQ-02-living-room', 'living'], ['the-novelty-qaseh/NQ-01-living-entrance', 'living'], ['the-novelty-qaseh/NQ-03-dining-room', 'dining'], ['the-novelty-qaseh/NQ-04-dry-kitchen', 'kitchen'], ['the-novelty-qaseh/NQ-05-wet-kitchen', 'wet'], ['the-novelty-qaseh/NQ-06-study', 'study'], ['the-novelty-qaseh/NQ-07-bedroom-black', 'bed'], ['the-novelty-qaseh/NQ-08-wardrobe', 'ward'], ['the-novelty-qaseh/NQ-09-bedroom-beige', 'bed'], ['the-novelty-qaseh/NQ-10-bedroom-blue', 'bed'], ['the-novelty-qaseh/NQ-11-bedroom-arches', 'bed']] },
    { id: 'seg', kind: 'done', name: 'Setia Eco Gardens', photos: ['outside', 'living', 'living', 'dining', 'living', 'living', 'dining', 'kitchen', 'kitchen', 'bed', 'bed', 'bed', 'ward', 'bath', 'living', 'living'].map(function (r, i) { return ['detached-house/DH-' + (i < 9 ? '0' : '') + (i + 1), r]; }) }];
  // 装修金额（马币）：老板给了、对过才写，名字要跟项目名一字不差；没有写的项目不出现金额。ABOUT 里的写「同款风格装修」，是做同样风格的价钱，不是那一间的造价
  var COST = { 'Setia Eco Gardens': 660000, 'The Novelty Qaseh': 185000, 'East Ledang 独栋': 360000 }, ABOUT = { 'The Novelty Qaseh': 1 };
  var cost = function (s) { var n = COST[s.name], w = ABOUT[s.name] ? { 'zh-CN': '同款风格装修', 'zh-TW': '同款風格裝修', en: 'Renovation in this style', ms: 'Ubah suai gaya serupa', th: 'ค่ารีโนเวทสไตล์เดียวกัน' } : { 'zh-CN': '装修', 'zh-TW': '裝修', en: 'Renovation', ms: 'Kos ubah suai', th: 'ค่ารีโนเวท' }; return n ? (w[document.documentElement.lang] || w.en) + ' RM\u00a0' + String(n).replace(/\B(?=(\d{3})+$)/g, ',') : ''; };

  CASES.reverse();   // 老板确认过的 Setia Eco Gardens 先出来
  CASES.forEach(function (c) { c.photos = c.photos.map(function (p) { return { src: C + p[0] + '.webp', room: p[1], note: '' }; }); });
  var pv = document.getElementById('pv'), cur = '', at = 0, open = false, TOP = 5;
  var img = function (p, k) { return p.src ? '<img src="' + p.src + '" alt="' + k + '" loading="lazy">' : '<img src="' + esc(HP.url(HP.small(p.path))) + '" srcset="' + esc(HP.url(HP.small(p.path))) + ' 900w,' + esc(HP.url(p.path)) + ' 1800w" sizes="(max-width:899px) 100vw,800px" alt="' + k + '" loading="lazy">'; };
  var word = function (p) { var t = window.houzyT; if (p.cap) return p.cap; return [t['m_' + p.room], p.note].filter(Boolean).join(' · '); };
  // 每一间都标明是什么图：做好的家、效果图、设计效果图，完工照，几种不混
  var tag = function (s) { var t = window.houzyT; return s.kind === 'home' ? t.o_h : s.kind === 'render' ? t.im : s.kind === 'done' ? t.pj_d : t.pj_e; };
  function mark() { var s = pv._s; if (!s) return; pv.querySelector('.vb b').textContent = word(s.photos[at]); pv.querySelector('.vb span').textContent = (at + 1) + ' / ' + s.photos.length; }
  function view() {
    var t = window.houzyT; if (!t || !pv) return;
    var list = CASES.concat(sets.filter(function (s) { return s.kind === 'home'; }), sets.filter(function (s) { return s.kind === 'render'; }));
    var s = list.filter(function (x) { return x.id === cur; })[0] || list[0], same = pv._s && pv._s.id === s.id; cur = s.id; at = same ? Math.min(at, s.photos.length - 1) : 0; pv._s = s;
    var shown = open || list.indexOf(s) >= TOP ? list : list.slice(0, TOP), full = s.name + (s.area && s.name.indexOf(s.area) < 0 ? (/^zh/.test(document.documentElement.lang) ? '，' : ', ') + s.area : '');
    pv.innerHTML = '<div class="vw"><div class="vs" tabindex="0" role="group" aria-label="' + esc(s.name) + '">' + s.photos.map(function (p) { return img(p, esc(word(p))); }).join('') + '</div><span class="im">' + esc(tag(s)) + '</span><button type="button" class="zo" data-z><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M9.5 2H14v4.5M14 2 9 7M6.5 14H2V9.5M2 14l5-5"/></svg>' + esc(t.z_o) + '</button>' +
      '<div class="vb"><b></b><span></span>' + (s.photos.length > 1 ? '<div><button type="button" data-v="-1" aria-label="' + esc(t.o_pv) + '">‹</button><button type="button" data-v="1" aria-label="' + esc(t.o_nx) + '">›</button></div>' : '') + '</div></div>' +
      '<div class="pa"><div class="pt" role="tablist">' + shown.map(function (x) { return '<button type="button" role="tab" data-p="' + esc(x.id) + '" aria-selected="' + (x === s) + '"><img src="' + esc(x.photos[0].src || HP.url(HP.small(x.photos[0].path))) + '" alt="" loading="lazy"><span><b>' + esc(x.name) + '</b><small>' + [tag(x), x.house && t['t_' + x.house], x.designer && t.o_d.replace('{n}', function () { return x.designer; }), t.pj_n.replace('{n}', x.photos.length)].filter(Boolean).map(esc).join(' · ') + '</small>' + (cost(x) ? '<em class="co">' + esc(cost(x)) + '</em>' : '') + '</span></button>'; }).join('') + '</div>' +
      (shown.length < list.length ? '<button type="button" class="al pm" data-all>' + esc(t.o_m) + '</button>' : '') +
      (cost(s) ? '<p class="co">' + esc(cost(s)) + '</p>' : '') +
      '<a class="wa o" target="_blank" rel="noopener" href="' + esc(houzyWa(t.q5.replace('{n}', function () { return full; }), 5)) + '">' + document.querySelector('.wa svg').outerHTML + '<span>' + esc(t.o_w) + '</span></a></div>';
    var v = pv.querySelector('.vs'); if (at) v.scrollLeft = at * v.clientWidth; mark();
    var pt = pv.querySelector('.pt'), on = pt.querySelector('[aria-selected=true]'); if (pt.scrollWidth > pt.clientWidth) pt.scrollLeft = on.offsetLeft - pt.offsetLeft - (pt.clientWidth - on.offsetWidth) / 2;   // 手机：选中的名字留在画面里
    v.addEventListener('scroll', function () { var i = Math.round(v.scrollLeft / v.clientWidth); if (i !== at && s.photos[i]) { at = i; mark(); } }, { passive: true });
  }
  function turn(d) { var v = pv.querySelector('.vs'), n = pv._s.photos.length, i = (at + d + n) % n; v.scrollTo({ left: i * v.clientWidth, behavior: Math.abs(i - at) > 1 || matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' }); }
  // 看大图：点照片（或「看大图」）铺满屏幕，翻同一个项目的照片；再点一下照片放大，点旁边、叉或 Esc 关掉。大图翻到哪张才载哪张
  var Z, zs, zn = 0, zset, zback, zy = 0, still = function () { return matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth'; };
  function zfit(m) { var r = m.naturalWidth / m.naturalHeight || 1.5, W = zs.clientWidth, H = zs.clientHeight, w = Math.min(W, H * r); m._w = w; m._r = r; m.style.width = w + 'px'; m.style.height = w / r + 'px'; m.classList.toggle('zi', m._big && m.naturalWidth > w * 1.25); }
  function zload(i) {
    var b = zs.children[i], p = zset.photos[i]; if (!b || b.firstChild) return;
    var m = new Image(); m.alt = word(p); m.draggable = false; b.appendChild(m); m._big = !!p.src;
    m.onload = function () { zfit(m); if (m._big) return; var n = new Image(); m._big = 1; n.onload = function () { m.src = n.src; }; n.src = HP.url(p.path); };   // 后台的图：先放已经载过的小图，大图到了再换
    m.src = p.src || HP.url(HP.small(p.path)); zfit(m);
  }
  function zmark() { zload(zn); zload(zn + 1); zload(zn - 1); var p = zset.photos[zn]; Z.querySelector('.zc').textContent = word(p); if (p.tag) { Z.querySelector('.zt').textContent = p.tag; Z.querySelector('header b').textContent = p.name; } Z.querySelector('.zk').textContent = (zn + 1) + ' / ' + zset.photos.length; }
  function zout() { var m = zs.querySelector('.zz img'); if (!m) return; m.parentNode.classList.remove('zz'); zs.style.overflowX = ''; zfit(m); }
  function zturn(d) { zout(); var n = zset.photos.length, i = (zn + d + n) % n; zs.scrollTo({ left: i * zs.clientWidth, behavior: Math.abs(i - zn) > 1 ? 'auto' : still() }); }
  function zopen(set, i, back) {
    var t = window.houzyT, s = zset = set || pv._s; zback = back;
    if (!Z) {
      Z = document.createElement('dialog'); Z.className = 'zm'; document.body.appendChild(Z);
      Z.addEventListener('click', function (e) {
        var b = e.target.closest('button'), m = e.target.closest('.zs img'); if (b) return b.dataset.zd ? zturn(+b.dataset.zd) : Z.close();
        if (!m) { if (e.target.closest('.zs') || e.target === Z) Z.close(); return; }
        if (m._drag) { m._drag = 0; return; } if (m.parentNode.classList.contains('zz')) return zout(); if (!m.classList.contains('zi')) return;
        var r = m.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height, w = Math.min(m.naturalWidth, m._w * 3), box = m.parentNode;
        box.classList.add('zz'); zs.style.overflowX = 'hidden'; m.style.width = w + 'px'; m.style.height = w / m._r + 'px'; box.scrollLeft = x * w - box.clientWidth / 2; box.scrollTop = y * w / m._r - box.clientHeight / 2; });
      Z.addEventListener('pointerdown', function (e) { var b = e.pointerType === 'mouse' && e.target.closest('.zz'); if (!b) return;   // 电脑：放大以后按住拖着看
        var x = e.clientX, y = e.clientY, l = b.scrollLeft, o = b.scrollTop, mv = function (v) { if (Math.abs(v.clientX - x) + Math.abs(v.clientY - y) > 6) b.firstChild._drag = 1; b.scrollLeft = l + x - v.clientX; b.scrollTop = o + y - v.clientY; };
        addEventListener('pointermove', mv); addEventListener('pointerup', function () { removeEventListener('pointermove', mv); }, { once: true }); });
      Z.addEventListener('keydown', function (e) { var d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (d) { e.preventDefault(); zturn(d); } });
      Z.addEventListener('close', function () {   // 回到原来的位置，看图框停在刚才那一张
        document.documentElement.style.overflow = ''; if (pv._s.id === zset.id && pv._s.photos[zn]) { at = zn; var v = pv.querySelector('.vs'); v.scrollLeft = at * v.clientWidth; mark(); }
        zs.textContent = ''; scrollTo({ top: zy, behavior: 'instant' }); (zback || pv.querySelector('.zo')).focus({ preventScroll: true }); });
      addEventListener('resize', function () { if (!Z.open) return; var n = zn; zout(); [].forEach.call(zs.querySelectorAll('img'), zfit); zs.scrollLeft = n * zs.clientWidth; });
    }
    Z.setAttribute('aria-label', s.name);
    Z.innerHTML = '<header><span class="zt">' + esc(set ? '' : tag(s)) + '</span><b>' + esc(s.name) + '</b><button type="button" class="zx" aria-label="' + esc(t.z_x) + '">×</button></header><div class="zs" tabindex="-1">' + s.photos.map(function () { return '<div></div>'; }).join('') + '</div>' +
      '<footer aria-live="polite"><span class="zc"></span><span class="zk"></span></footer>' + (s.photos.length > 1 ? '<button type="button" class="zp" data-zd="-1" aria-label="' + esc(t.o_pv) + '">‹</button><button type="button" class="zp zr" data-zd="1" aria-label="' + esc(t.o_nx) + '">›</button>' : '');
    zs = Z.querySelector('.zs'); zn = set ? i : at; zy = scrollY; document.documentElement.style.overflow = 'hidden'; Z.showModal(); zs.scrollLeft = zn * zs.clientWidth; zmark();
    zs.addEventListener('scroll', function () { var i = Math.round(zs.scrollLeft / zs.clientWidth); if (Z.open && i !== zn && zset.photos[i]) { zn = i; zmark(); } }, { passive: true });
  }
  HP.zoom = zopen;   // 「从图纸到新家」也用同一个看大图
  if (pv) {
    pv.addEventListener('click', function (e) { if (e.target.closest('.vs img,[data-z]')) return zopen(); var b = e.target.closest('[data-v],[data-p],[data-all]'); if (!b) return;
      if (b.dataset.v) return turn(+b.dataset.v); if (b.dataset.p) cur = b.dataset.p; else open = true;
      view(); pv.querySelector('[aria-selected=true]').focus({ preventScroll: true }); });
    pv.addEventListener('keydown', function (e) { var d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (!e.target.classList.contains('vs')) return; if (d) { e.preventDefault(); turn(d); } else if (e.key === 'Enter') { e.preventDefault(); zopen(); } });
    addEventListener('resize', function () { var v = pv.querySelector('.vs'); if (v) v.scrollLeft = at * v.clientWidth; });
  }
  function draw() {
    var t = window.houzyT; if (!t) return; view();
    document.querySelectorAll('.hp').forEach(function (box) {
      var k = box.dataset.k, list = sets.filter(function (s) { return s.kind === k; }), top = more[k] ? list.length : 4;
      box.closest('[data-hp]').hidden = !list.length;
      box.innerHTML = list.slice(0, top).map(function (s) {
        return '<article class="pj"><header><div><h3>' + esc(s.name) + '</h3><p>' + [s.area, t['t_' + s.house]].concat(s.designer ? t.o_d.replace('{n}', function () { return s.designer; }) : []).map(esc).join(' · ') + '</p></div>' +
          (s.photos.length > 1 ? '<span class="pj-n"><button type="button" data-go="-1" aria-label="' + esc(t.o_pv) + '">‹</button><button type="button" data-go="1" aria-label="' + esc(t.o_nx) + '">›</button></span>' : '') + '</header>' +
          '<div class="pj-s" tabindex="0" role="group" aria-label="' + esc(s.name) + '">' + s.photos.map(function (p) { var c = esc(word(p)); return '<figure>' + img(p, c) + '<figcaption>' + c + '</figcaption></figure>'; }).join('') + '</div></article>'; }).join('') +
        (list.length > top ? '<button type="button" class="al" data-more="' + k + '">' + esc(t.o_m) + '</button>' : '');
    });
  }
  function step(strip, d) { var w = strip.firstChild.getBoundingClientRect().width + 12; strip.scrollBy({ left: d * w, behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' }); }
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-go],[data-more]'); if (!b) return;
    if (b.dataset.more) { more[b.dataset.more] = 1; draw(); } else step(b.closest('.pj').querySelector('.pj-s'), +b.dataset.go);
  });
  document.addEventListener('keydown', function (e) { var d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (d && e.target.classList && e.target.classList.contains('pj-s')) { e.preventDefault(); step(e.target, d); } });
  HP.load = function () {
    return (demo ? demo.rpc('home_photos_public') : fetch(SB + '/rest/v1/rpc/home_photos_public', { method: 'POST', headers: { apikey: KEY, 'Content-Type': 'application/json' }, body: '{}' }).then(function (r) { if (!r.ok) throw r.status; return r.json(); }))
      .then(function (d) { sets = Array.isArray(d) ? d : []; sets.forEach(function (x) { x.id = 'db' + x.photos[0].path; }); draw(); }).catch(function () {});  // 读不到就照没有图处理
  };
  addEventListener('houzy-lang', draw);
  draw(); HP.load();   // 先排文件里的案例，读到审核过的图再加进去
  // 这台设备登录过员工系统，才载入上传工具；进去以后还会再问数据库这个账号能不能用
  var token; try { token = localStorage.getItem('sb-csabbxiijzghooppayae-auth-token'); } catch (e) {}
  if (!demo && !token) return;
  var add = function (src, next) { var s = document.createElement('script'); s.src = src; s.onload = next; document.head.appendChild(s); };
  if (demo) { if (HP_DEMO.ready) HP_DEMO.ready(); }
  else add('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.0/dist/umd/supabase.min.js', function () { add('/design-photos-staff.js?v=20261228p'); });
})();

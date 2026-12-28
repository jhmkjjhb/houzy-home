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
  CASES.reverse();   // 老板确认过的 Setia Eco Gardens 先出来
  CASES.forEach(function (c) { c.photos = c.photos.map(function (p) { return { src: C + p[0] + '.webp', room: p[1], note: '' }; }); });
  var pv = document.getElementById('pv'), cur = '', at = 0, open = false, TOP = 5;
  var img = function (p, k) { return p.src ? '<img src="' + p.src + '" alt="' + k + '" loading="lazy">' : '<img src="' + esc(HP.url(HP.small(p.path))) + '" srcset="' + esc(HP.url(HP.small(p.path))) + ' 900w,' + esc(HP.url(p.path)) + ' 1800w" sizes="(max-width:899px) 100vw,800px" alt="' + k + '" loading="lazy">'; };
  var word = function (p) { var t = window.houzyT; return [t['m_' + p.room], p.note].filter(Boolean).join(' · '); };
  // 每一间都标明是什么图：做好的家、效果图、设计效果图，完工照，几种不混
  var tag = function (s) { var t = window.houzyT; return s.kind === 'home' ? t.o_h : s.kind === 'render' ? t.im : s.kind === 'done' ? t.pj_d : t.pj_e; };
  function mark() { var s = pv._s; if (!s) return; pv.querySelector('.vb b').textContent = word(s.photos[at]); pv.querySelector('.vb span').textContent = (at + 1) + ' / ' + s.photos.length; }
  function view() {
    var t = window.houzyT; if (!t || !pv) return;
    var list = CASES.concat(sets.filter(function (s) { return s.kind === 'home'; }), sets.filter(function (s) { return s.kind === 'render'; }));
    var s = list.filter(function (x) { return x.id === cur; })[0] || list[0], same = pv._s && pv._s.id === s.id; cur = s.id; at = same ? Math.min(at, s.photos.length - 1) : 0; pv._s = s;
    var shown = open || list.indexOf(s) >= TOP ? list : list.slice(0, TOP), full = s.name + (s.area && s.name.indexOf(s.area) < 0 ? (/^zh/.test(document.documentElement.lang) ? '，' : ', ') + s.area : '');
    pv.innerHTML = '<div class="vw"><div class="vs" tabindex="0" role="group" aria-label="' + esc(s.name) + '">' + s.photos.map(function (p) { return img(p, esc(word(p))); }).join('') + '</div><span class="im">' + esc(tag(s)) + '</span>' +
      '<div class="vb"><b></b><span></span>' + (s.photos.length > 1 ? '<div><button type="button" data-v="-1" aria-label="' + esc(t.o_pv) + '">‹</button><button type="button" data-v="1" aria-label="' + esc(t.o_nx) + '">›</button></div>' : '') + '</div></div>' +
      '<div class="pa"><div class="pt" role="tablist">' + shown.map(function (x) { return '<button type="button" role="tab" data-p="' + esc(x.id) + '" aria-selected="' + (x === s) + '"><img src="' + esc(x.photos[0].src || HP.url(HP.small(x.photos[0].path))) + '" alt="" loading="lazy"><span><b>' + esc(x.name) + '</b><small>' + [tag(x), x.house && t['t_' + x.house], x.designer && t.o_d.replace('{n}', function () { return x.designer; }), t.pj_n.replace('{n}', x.photos.length)].filter(Boolean).map(esc).join(' · ') + '</small></span></button>'; }).join('') + '</div>' +
      (shown.length < list.length ? '<button type="button" class="al pm" data-all>' + esc(t.o_m) + '</button>' : '') +
      '<a class="wa o" target="_blank" rel="noopener" href="' + esc(houzyWa(t.q5.replace('{n}', function () { return full; }), 5)) + '">' + document.querySelector('.wa svg').outerHTML + '<span>' + esc(t.o_w) + '</span></a></div>';
    var v = pv.querySelector('.vs'); if (at) v.scrollLeft = at * v.clientWidth; mark();
    var pt = pv.querySelector('.pt'), on = pt.querySelector('[aria-selected=true]'); if (pt.scrollWidth > pt.clientWidth) pt.scrollLeft = on.offsetLeft - pt.offsetLeft - (pt.clientWidth - on.offsetWidth) / 2;   // 手机：选中的名字留在画面里
    v.addEventListener('scroll', function () { var i = Math.round(v.scrollLeft / v.clientWidth); if (i !== at && s.photos[i]) { at = i; mark(); } }, { passive: true });
  }
  function turn(d) { var v = pv.querySelector('.vs'), n = pv._s.photos.length, i = (at + d + n) % n; v.scrollTo({ left: i * v.clientWidth, behavior: Math.abs(i - at) > 1 || matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' }); }
  if (pv) {
    pv.addEventListener('click', function (e) { var b = e.target.closest('[data-v],[data-p],[data-all]'); if (!b) return;
      if (b.dataset.v) return turn(+b.dataset.v); if (b.dataset.p) cur = b.dataset.p; else open = true;
      view(); pv.querySelector('[aria-selected=true]').focus({ preventScroll: true }); });
    pv.addEventListener('keydown', function (e) { var d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (d && e.target.classList.contains('vs')) { e.preventDefault(); turn(d); } });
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

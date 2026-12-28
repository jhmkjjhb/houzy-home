/* 「装修与设计」页的图片（给所有人看的部分）：读老板点过「可以」的图片，排进做好的家、效果图、工地三块；没有图的那一块不出现。
   登录过员工系统的设备，再载入 design-photos-staff.js（上传和审核）。真正的权限在数据库：supabase/home_photos_migration.sql。
   预览页先放好 window.HP_DEMO，就不连后台。 */
(function () {
  var SB = 'https://csabbxiijzghooppayae.supabase.co', KEY = 'sb_publishable__9KY2RRSxb1excfVxBTH_Q_5HtFWxmH', demo = window.HP_DEMO, sets = [], more = {};
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); };
  var HP = window.HP = { SB: SB, KEY: KEY, esc: esc,
    small: function (p) { return p.replace(/\.jpg$/, '-s.jpg'); },
    url: function (p) { return demo ? demo.url(p) : SB + '/storage/v1/object/public/home-photos-public/' + p; } };
  function draw() {
    var t = window.houzyT; if (!t) return;
    document.querySelectorAll('.hp').forEach(function (box) {
      var k = box.dataset.k, list = sets.filter(function (s) { return s.kind === k; }), top = more[k] ? list.length : 4;
      box.closest('[data-hp]').hidden = !list.length;
      box.innerHTML = list.slice(0, top).map(function (s) {
        var ask = 'https://wa.me/60105898786?text=' + encodeURIComponent(t.q5.replace('{n}', function () { return s.name + (/^zh/.test(document.documentElement.lang) ? '，' : ', ') + s.area; }) + '\n[' + ({ 'zh-CN': '官网', 'zh-TW': '官網' }[document.documentElement.lang] || 'Web') + ' D5]');
        return '<article class="pj"><header><div><h3>' + esc(s.name) + '</h3><p>' + [s.area, t['t_' + s.house]].concat(s.designer ? t.o_d.replace('{n}', function () { return s.designer; }) : []).map(esc).join(' · ') + '</p></div>' +
          (s.photos.length > 1 ? '<span class="pj-n"><button type="button" data-go="-1" aria-label="' + esc(t.o_pv) + '">‹</button><button type="button" data-go="1" aria-label="' + esc(t.o_nx) + '">›</button></span>' : '') + '</header>' +
          '<div class="pj-s" tabindex="0" role="group" aria-label="' + esc(s.name) + '">' + s.photos.map(function (p) {
            var cap = [t['m_' + p.room], p.note].filter(Boolean).join(' · ');
            return '<figure style="--r:' + (p.w / p.h).toFixed(3) + '"><img src="' + esc(HP.url(HP.small(p.path))) + '" srcset="' + esc(HP.url(HP.small(p.path))) + ' 900w,' + esc(HP.url(p.path)) + ' 1800w" sizes="(max-width:899px) 86vw,700px" width="' + p.w + '" height="' + p.h + '" alt="' + esc(cap) + '" loading="lazy">' +
              (k === 'render' ? '<span class="im">' + esc(t.im) + '</span>' : '') + '<figcaption>' + esc(cap) + '</figcaption></figure>'; }).join('') + '</div>' +
          (k === 'site' ? '' : '<a class="ln" target="_blank" rel="noopener" href="' + esc(ask) + '">' + esc(t.o_w) + '</a>') + '</article>'; }).join('') +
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
      .then(function (d) { sets = Array.isArray(d) ? d : []; draw(); }).catch(function () {});  // 读不到就照没有图处理
  };
  addEventListener('houzy-lang', draw);
  HP.load();
  // 这台设备登录过员工系统，才载入上传工具；进去以后还会再问数据库这个账号能不能用
  var token; try { token = localStorage.getItem('sb-csabbxiijzghooppayae-auth-token'); } catch (e) {}
  if (!demo && !token) return;
  var add = function (src, next) { var s = document.createElement('script'); s.src = src; s.onload = next; document.head.appendChild(s); };
  if (demo) { if (HP_DEMO.ready) HP_DEMO.ready(); }
  else add('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.0/dist/umd/supabase.min.js', function () { add('/design-photos-staff.js?v=20261228p'); });
})();

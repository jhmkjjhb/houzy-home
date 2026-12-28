/* 自动轮换的完工照：「装修与设计」页第一屏（design）和首页「不只卖材料」那一段（home）。
   两页不要放同一张。要换图只改下面这张表：每行是 [大图, 大图宽度, 手机用的小图, 对准哪里（可以不写）]。
   只放老板确认可以用、来历清楚的图。现在全部是 Setia Eco Gardens 的完工照（老板 2026-12-28 确认是 HOUZY 做的、屋主同意）；
   换成别的项目或效果图时，图上写的「完工照 · Setia Eco Gardens」也要跟着改：design.html 的 im_d、首页的 db_1。 */
(function () {
  var C = '/images/cases/detached-house/DH-', LIST = {
    design: [[C + '06.webp', 1680, C + '06-800.webp'], [C + '09.webp', 1680, C + '09-800.webp'], [C + '14.webp', 1680, C + '14-800.webp', '100% 50%']],
    home: [[C + '03.webp', 1680, C + '03-800.webp'], [C + '07.webp', 1680, C + '07-800.webp'], [C + '11.webp', 1680, C + '11-800.webp'], [C + '13.webp', 1680, C + '13-800.webp']]
  }, STAY = 5000;
  var css = document.createElement('style');
  css.textContent = '.rot{position:relative;overflow:hidden;isolation:isolate;touch-action:pan-y}.rot img.rs{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;opacity:0;transition:opacity 1.4s ease}.rot img.rs.on{opacity:1;z-index:1}.rot img.rs.rs-t{z-index:2}.rot>:not(img){z-index:3}' +
    '.rot-d{display:flex}.rot-d button{width:28px;height:44px;padding:0;border:0;background:none;cursor:pointer;display:grid;place-items:center}.rot-d button::before{content:"";width:8px;height:8px;border-radius:50%;box-shadow:inset 0 0 0 1px currentColor}.rot-d [aria-current=true]::before{background:currentColor}' +
    '@media(prefers-reduced-motion:reduce){.rot img.rs{transition:none}}';
  document.head.appendChild(css);
  var still = matchMedia('(prefers-reduced-motion:reduce)');
  document.querySelectorAll('[data-rot]').forEach(function (box) {
    var list = LIST[box.dataset.rot], dots = document.querySelector('[data-rot-dots="' + box.dataset.rot + '"]'), at = 0, timer = 0, seen = false, swiped = 0, x0 = null, imgs = [box.querySelector('img')], sizes = imgs[0].sizes;
    // 其余的图等第一张出来、而且快看到这一段时才一张一张载
    function load(i) {
      if (imgs[i]) return imgs[i];
      var m = new Image(), s = list[i]; m.className = 'rs'; m.alt = ''; m.decoding = 'async'; m.draggable = false;
      if (s[3]) m.style.objectPosition = s[3];
      if (s[2]) { m.sizes = sizes; m.srcset = s[2] + ' 800w, ' + s[0] + ' ' + s[1] + 'w'; } m.src = s[0];
      imgs[0].after(m); return imgs[i] = m;
    }
    function show(i, now) {
      i = (i + list.length) % list.length; clearTimeout(timer);
      var m = load(i), go = function () {
        at = i; m.offsetWidth;   // 新图从上面淡进来，旧图等它盖满才收；回到第一张就是上面的淡出去
        imgs.forEach(function (e, k) { if (!e || !k) return; e.classList.toggle('rs-t', k === i); if (k === i) e.classList.add('on'); else if (!i) e.classList.remove('on'); });
        if (i) setTimeout(function () { if (at === i) imgs.forEach(function (e, k) { if (e && k && k !== i) e.classList.remove('on'); }); }, 1500);
        [].forEach.call(dots.children, function (b, k) { b.setAttribute('aria-current', k === i); });
        load((i + 1) % list.length); next();
      };
      if (m.complete) go(); else { m.onload = go; m.onerror = function () { at = i; next(); }; }
    }
    function next() { clearTimeout(timer); if (seen && !document.hidden && !still.matches) timer = setTimeout(function () { show(at + 1); }, STAY); }
    dots.innerHTML = list.map(function (s, i) { return '<button type="button" aria-label="' + (i + 1) + ' / ' + list.length + '" aria-current="' + !i + '"></button>'; }).join('');
    dots.onclick = function (e) { var i = [].indexOf.call(dots.children, e.target.closest('button')); if (i >= 0) show(i); };
    box.addEventListener('touchstart', function (e) { x0 = e.touches[0].clientX; }, { passive: true });
    box.addEventListener('touchend', function (e) { var d = e.changedTouches[0].clientX - x0; if (Math.abs(d) > 40) { swiped = Date.now(); show(at + (d < 0 ? 1 : -1)); } }, { passive: true });
    box.addEventListener('click', function (e) { if (Date.now() - swiped < 500) e.preventDefault(); });   // 滑动不算点链接
    var watch = function () { var r = box.getBoundingClientRect(), v = r.bottom > 0 && r.top < innerHeight; if (v !== seen) { seen = v; next(); } };
    addEventListener('scroll', watch, { passive: true }); addEventListener('resize', watch); document.addEventListener('visibilitychange', next);
    if (document.readyState === 'complete') watch(); else addEventListener('load', watch);
  });
})();

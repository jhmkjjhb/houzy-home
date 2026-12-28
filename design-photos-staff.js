/* 「装修与设计」页的上传和审核工具，只有登录了员工系统的人会载入。
   设计师、员工：上传，改自己传的。总经理、管理员：再加审核。谁能做什么由数据库决定，这里只是画面。 */
(function () {
  var HP = window.HP, esc = HP.esc, demo = window.HP_DEMO, root = document.getElementById('photos'), me = null, view = '', form = null, urls = {}, busy = '', msg = null, edit = null, back = null, sure = '';
  // [中文, 英文]
  var S = {
    hi: ['官网图片', 'Website photos'], wait: ['{n} 张待审核', '{n} waiting for approval'], none: ['没有待审核的图片', 'Nothing waiting for approval'], add: ['上传图片', 'Upload photos'], all: ['全部图片', 'All photos'], mine: ['我传的图片', 'My photos'], close: ['收起', 'Close'],
    kind: ['这一组是什么？', 'What are these?'], home: ['做好的家', 'Finished home'], site: ['正在做的工地', 'Work in progress'], render: ['效果图', 'Rendering'],
    name: ['项目名', 'Project name'], nameP: ['例：Adda Heights 排屋', 'e.g. Adda Heights terrace'], area: ['地区', 'Area'], areaP: ['例：Mount Austin', 'e.g. Mount Austin'], house: ['房型', 'Home type'], by: ['谁设计（会写在官网上，可以不填）', 'Designed by (shown on the website, optional)'],
    priv: ['名字和地区客户看得到。不要写屋主名字、门牌号码。', 'Customers see the name and area. Leave out the owner’s name and house number.'],
    pick: ['选图片', 'Choose photos'], pickM: ['再选几张', 'Choose more'], pickP: ['一次最多 20 张，JPG、PNG 都可以。只传 HOUZY 自己做的家和自己画的图。', 'Up to 20 at a time, JPG or PNG. Only homes and drawings made by HOUZY.'],
    room: ['哪个空间', 'Which room'], note: ['说明，可以不填', 'Note, optional'], tiny: ['这张太小，放上去会糊', 'Small photo, may look blurry'], bad: ['「{n}」打不开，请换成 JPG 再传', '“{n}” can’t be opened. Please save it as JPG'], over: ['一次最多 20 张，多出来的没有加', 'Only 20 at a time. The rest were not added'],
    ok: ['屋主已经同意把这些照片放上官网', 'The owner has agreed to these photos going on the website'], send: ['送审 {n} 张', 'Send {n} for approval'], send0: ['送审', 'Send for approval'],
    e_kind: ['先选这一组是什么', 'Choose what these are first'], e_name: ['请填项目名', 'Enter a project name'], e_area: ['请填地区', 'Enter the area'], e_house: ['请选房型', 'Choose the home type'], e_pic: ['请选图片', 'Choose some photos'], e_room: ['还有 {n} 张没选空间', '{n} photos still need a room'], e_ok: ['先问过屋主，同意了再勾', 'Ask the owner first, then tick the box'],
    read: ['正在读图片 {n}', 'Reading photos {n}'], up: ['正在上传 {n}，先不要关页面', 'Uploading {n}. Keep this page open'], sent: ['已送审。老板点「可以」以后，客户才看得到。', 'Sent. Customers will see them once approved.'],
    st_pending: ['待审核', 'Waiting'], st_public: ['已公开', 'Live'], st_back: ['退回', 'Sent back'], st_off: ['没公开', 'Not live'],
    yes: ['可以', 'Approve'], yesN: ['这 {n} 张都可以，放上官网', 'Approve all {n}'], no: ['退回', 'Send back'], why: ['为什么退回？上传的人会看到', 'Why? The uploader will see this'], doNo: ['确定退回', 'Send back'], off: ['撤下', 'Take down'], offP: ['先不送审', 'Withdraw'], again: ['再送审', 'Send again'], del: ['删除', 'Delete'], delS: ['确定删除？', 'Delete for good?'],
    more: ['再加几张', 'Add photos'], info: ['改资料', 'Edit details'], fix: ['改说明', 'Edit'], save: ['保存', 'Save'], cancel: ['取消', 'Cancel'], warn: ['改了以后，已公开的会先收起来，等老板再看一次。', 'Live photos will be hidden until approved again.'], left: ['往前', 'Move earlier'], right: ['往后', 'Move later'], upS: ['项目往上', 'Move project up'], downS: ['项目往下', 'Move project down'],
    from: ['上传：{n}', 'Uploaded by {n}'], putting: ['正在放上官网 {n}', 'Publishing {n}'], live: ['已经放上官网。', 'Now live on the website.'], empty: ['还没有图片。', 'No photos yet.'], fail: ['没有成功：', 'That did not work: '], drop: ['官网上已经看不到了，但图片文件还没清掉，请再点一次「清理」。', 'No longer shown, but the file was not removed. Tap Clean up.'], clean: ['清理', 'Clean up'], net: ['网络断了，请再试一次', 'Connection lost. Please try again'], old: ['登录过期了，请重新登录', 'Please sign in again'], login: ['登录', 'Sign in']
  };
  var ROOMS = ['living', 'dining', 'kitchen', 'wet', 'bed', 'bath', 'foyer', 'study', 'outside', 'other'], HOUSES = ['condo', 'terrace', 'semid', 'bungalow', 'shop', 'other'];
  var zh = function () { return /^zh/.test(document.documentElement.lang); };
  var s = function (k, n) { return S[k][zh() ? 0 : 1].replace('{n}', function () { return n; }); };
  var W = function (k) { return (window.houzyT || {})[k] || k; };
  var uid = function () { return crypto.randomUUID ? crypto.randomUUID() : '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, function (c) { return (c ^ crypto.getRandomValues(new Uint8Array(1))[0] & 15 >> c / 4).toString(16); }); };
  var api = demo;
  if (!demo) {
    var sb = supabase.createClient(HP.SB, HP.KEY), st = function (b) { return sb.storage.from(b); };
    var out = function (r) { if (r.error) throw new Error(/fetch|network/i.test(r.error.message) ? s('net') : r.error.message); return r.data; };
    api = {
      rpc: function (n, a) { return sb.rpc(n, a).then(out); },
      put: function (b, p, f) { return st(b).upload(p, f, { contentType: 'image/jpeg', cacheControl: '3600' }).then(function (r) { if (r.error && (String(r.error.statusCode) === '409' || /already exists/i.test(r.error.message))) return; out(r); }); },
      get: function (p) { return st('home-photos').download(p).then(out); },
      sign: function (ps) { return st('home-photos').createSignedUrls(ps, 3600).then(out).then(function (l) { l.forEach(function (x) { if (x.signedUrl) urls[x.path] = x.signedUrl; }); }); },
      drop: function (b, ps) { return st(b).remove(ps).then(out); }
    };
  }
  var both = function (ps) { return ps.reduce(function (a, p) { return a.concat(p, HP.small(p)); }, []); };

  // 缩到 1800 和 900 两张 JPG。重新画一次，照片里的定位、手机型号这些资料就不会跟着传
  function open(file) {
    if (window.createImageBitmap) return createImageBitmap(file, { imageOrientation: 'from-image' }).catch(function () { return tag(file); });
    return tag(file);
  }
  function tag(file) { return new Promise(function (ok, no) { var u = URL.createObjectURL(file), i = new Image(); i.onload = function () { ok(i); setTimeout(function () { URL.revokeObjectURL(u); }, 5000); }; i.onerror = no; i.src = u; }); }
  function jpg(img, max, q) {
    var W0 = img.naturalWidth || img.width, H0 = img.naturalHeight || img.height, k = Math.min(1, max / Math.max(W0, H0)), c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(W0 * k)); c.height = Math.max(1, Math.round(H0 * k));
    var g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.imageSmoothingQuality = 'high'; g.drawImage(img, 0, 0, c.width, c.height);
    return new Promise(function (ok, no) { c.toBlob(function (b) { b ? ok({ b: b, w: c.width, h: c.height }) : no(); }, 'image/jpeg', q); });
  }
  HP.shrink = HP.shrink || function (file) {
    return open(file).then(function (img) {
      var big = Math.max(img.naturalWidth || img.width, img.naturalHeight || img.height);
      return jpg(img, 1800, 0.84).then(function (a) { return a.b.size > 2.9e6 ? jpg(img, 1800, 0.6) : a; }).then(function (a) { return jpg(img, 900, 0.8).then(function (b) { if (img.close) img.close(); return { big: a.b, small: b.b, w: a.w, h: a.h, tiny: big < 1000 }; }); });
    });
  };

  var LIVE = 'role="status" aria-live="polite"';
  var opt = function (list, pre, v, ph) { return '<option value="">' + esc(ph) + '</option>' + list.map(function (k) { return '<option value="' + k + '"' + (k === v ? ' selected' : '') + '>' + esc(W(pre + k)) + '</option>'; }).join(''); };
  var btn = function (act, label, cls, attr) { return '<button type="button" class="' + (cls || 'b2') + '" data-a="' + act + '" ' + (attr || '') + (busy ? ' disabled' : '') + '>' + esc(label) + '</button>'; };
  var note = function () { return '<p class="ph-m' + (msg && msg.bad ? ' bad' : '') + '" ' + LIVE + '>' + (busy ? esc(busy) : msg ? esc(msg.t) + (msg.pull ? ' ' + btn('clean', s('clean')) : '') + (msg.login ? ' <a href="/portal/login.html?next=/design.html">' + esc(s('login')) + '</a>' : '') : '') + '</p>'; };
  function fields(d, o) {
    return '<fieldset class="ph-k"><legend>' + esc(s('kind')) + '</legend>' + ['home', 'site', 'render'].map(function (k) { return '<button type="button" data-k="' + k + '" aria-pressed="' + (d.kind === k) + '">' + esc(s(k)) + '</button>'; }).join('') + '</fieldset>' +
      '<div class="ph-g"><label>' + esc(s('name')) + '<input id="ph-name" data-f="name" maxlength="60" autocomplete="off" placeholder="' + esc(s('nameP')) + '" value="' + esc(d.name) + '"></label><label>' + esc(s('area')) + '<input id="ph-area" data-f="area" maxlength="40" autocomplete="off" placeholder="' + esc(s('areaP')) + '" value="' + esc(d.area) + '"></label>' +
      '<label>' + esc(s('house')) + '<select id="ph-house" data-f="house">' + opt(HOUSES, 't_', d.house, '—') + '</select></label><label>' + esc(s('by')) + '<input id="ph-by" data-f="designer" maxlength="40" autocomplete="off" value="' + esc(d.designer) + '"></label></div><p class="ph-s">' + esc(s('priv')) + '</p>' + (o || '');
  }
  var okBox = function (d) { return d.kind === 'render' ? '' : '<label class="ph-c"><input type="checkbox" id="ph-ok" data-f="owner_ok"' + (d.owner_ok ? ' checked' : '') + '><span>' + esc(s('ok')) + '</span></label>'; };
  function formHtml() {
    var f = form, pics = '<ul class="ph-p">' + f.pics.map(function (p, i) {
      return '<li><img src="' + esc(p.src) + '" alt=""><div><select data-pr="' + i + '" id="ph-r' + i + '" aria-label="' + esc(s('room')) + '">' + opt(ROOMS, 'm_', p.room, s('room')) + '</select><input data-pn="' + i + '" id="ph-n' + i + '" maxlength="80" autocomplete="off" aria-label="' + esc(s('note')) + '" placeholder="' + esc(s('note')) + '" value="' + esc(p.note) + '">' + (p.tiny ? '<small class="bad">' + esc(s('tiny')) + '</small>' : '') +
        '<span class="ph-o">' + btn('pl', '‹', 'b3', 'data-i="' + i + '" aria-label="' + esc(s('left')) + '"') + btn('pr', '›', 'b3', 'data-i="' + i + '" aria-label="' + esc(s('right')) + '"') + btn('px', '×', 'b3', 'data-i="' + i + '" aria-label="' + esc(s('del')) + '"') + '</span></div></li>'; }).join('') + '</ul>';
    return '<div class="ph-f">' + (f.set ? '<h3>' + esc(f.set.name) + '</h3>' : fields(f.d)) +
      '<div class="ph-d"><label class="b1"><input type="file" id="ph-file" accept="image/jpeg,image/png,image/webp" multiple' + (busy ? ' disabled' : '') + '>' + esc(s(f.pics.length ? 'pickM' : 'pick')) + '</label><span class="ph-s">' + esc(s('pickP')) + '</span></div>' + pics +
      (f.set ? '' : okBox(f.d)) + '<div class="ph-e">' + btn('send', f.pics.length ? s('send', f.pics.length) : s('send0'), 'b1') + btn('close', s('cancel')) + '</div></div>';
  }
  function tile(x, set, i, n) {
    var d = 'data-p="' + x.id + '"', a = '';
    if (edit === x.id) a = '<select id="ph-er" aria-label="' + esc(s('room')) + '">' + opt(ROOMS, 'm_', x.room, s('room')) + '</select><input id="ph-en" maxlength="80" autocomplete="off" aria-label="' + esc(s('note')) + '" placeholder="' + esc(s('note')) + '" value="' + esc(x.note) + '">' + (x.status === 'public' && me.role !== 'boss' ? '<small>' + esc(s('warn')) + '</small>' : '') + '<span class="ph-o">' + btn('psave', s('save'), 'b1', d) + btn('uned', s('cancel')) + '</span>';
    else if (back === x.id) a = '<input id="ph-why" maxlength="120" autocomplete="off" aria-label="' + esc(s('why')) + '" placeholder="' + esc(s('why')) + '"><span class="ph-o">' + btn('donot', s('doNo'), 'b1', d) + btn('uned', s('cancel')) + '</span>';
    else {
      var L = [];
      if (x.status === 'pending' && me.role === 'boss') L.push(btn('yes', s('yes'), 'b1', d), btn('not', s('no'), 'b2', d));
      else if (x.status === 'pending') L.push(btn('off', s('offP'), 'b2', d));
      if (x.status === 'public') L.push(btn('off', s('off'), 'b2', d));
      if (x.status === 'off' || x.status === 'back') L.push(btn('again', s('again'), 'b2', d), btn('del', sure === x.id ? s('delS') : s('del'), sure === x.id ? 'b2 bad' : 'b2', d));
      L.push(btn('ped', s('fix'), 'b2', d)); if (i) L.push(btn('ml', '‹', 'b3', d + ' aria-label="' + esc(s('left')) + '"')); if (i < n - 1) L.push(btn('mr', '›', 'b3', d + ' aria-label="' + esc(s('right')) + '"'));
      a = '<b>' + esc([W('m_' + x.room), x.note].filter(Boolean).join(' · ')) + '</b>' + (x.reason ? '<small class="bad">' + esc(x.reason) + '</small>' : '') + '<span class="ph-o">' + L.join('') + '</span>';
    }
    return '<li><span class="ph-i"><img src="' + esc((demo ? demo.url(x.path) : urls[HP.small(x.path)]) || '') + '" alt="" loading="lazy"><em class="' + x.status + '">' + esc(s('st_' + x.status)) + '</em></span><div>' + a + '</div></li>';
  }
  function listHtml() {
    var L = me.sets.slice(), wait = function (z) { return z.photos.filter(function (x) { return x.status === 'pending'; }); };
    if (me.role === 'boss') L.sort(function (a, b) { return !!wait(b).length - !!wait(a).length; });
    return L.map(function (z) {
      var w = wait(z), at = 'data-s="' + z.id + '"', i = me.sets.indexOf(z);
      return '<article class="ph-l">' + (edit === z.id ? '<div class="ph-f">' + fields(form.d, okBox(form.d)) + (me.role !== 'boss' && z.photos.some(function (x) { return x.status === 'public'; }) ? '<p class="ph-s">' + esc(s('warn')) + '</p>' : '') + '<div class="ph-e">' + btn('ssave', s('save'), 'b1', at) + btn('uned', s('cancel')) + '</div></div>'
        : '<header><div><h3>' + esc(z.name) + '</h3><p>' + esc([s(z.kind), z.area, W('t_' + z.house)].concat(z.designer ? W('o_d').replace('{n}', function () { return z.designer; }) : [], me.role === 'boss' ? s('from', z.by) : []).join(' · ')) + '</p></div><span class="ph-o">' +
          btn('sed', s('info'), 'b2', at) + btn('more', s('more'), 'b2', at) + (me.role === 'boss' ? (i ? btn('su', '↑', 'b3', at + ' aria-label="' + esc(s('upS')) + '"') : '') + (i < me.sets.length - 1 ? btn('sd', '↓', 'b3', at + ' aria-label="' + esc(s('downS')) + '"') : '') : '') + '</span></header>') +
        (me.role === 'boss' && w.length > 1 && edit !== z.id ? btn('yesall', s('yesN', w.length), 'b1', at) : '') +
        '<ul class="ph-t">' + z.photos.map(function (x, j) { return tile(x, z, j, z.photos.length); }).join('') + '</ul></article>'; }).join('') || '<p class="ph-s">' + esc(s('empty')) + '</p>';
  }
  function draw() {
    if (!root) return; root.hidden = !me || !me.role; if (root.hidden) { root.innerHTML = ''; return; }
    var n = me.sets.reduce(function (a, z) { return a + z.photos.filter(function (x) { return x.status === 'pending'; }).length; }, 0);
    root.innerHTML = '<div class="w"><div class="ph-b"><div><b>' + esc(s('hi')) + '</b><span>' + esc(n ? s('wait', n) : s('none')) + '</span></div><span class="ph-o">' + (view === 'form' ? '' : btn('new', s('add'), 'b1')) + btn(view === 'list' ? 'close' : 'list', view === 'list' ? s('close') : s(me.role === 'boss' ? 'all' : 'mine')) + '</span></div>' + (view === 'form' ? formHtml() : view === 'list' ? listHtml() : '') + note() + '</div>';
  }
  var keep = function () { var a = document.activeElement, id = root.contains(a) && a.id, r = id && a.type === 'text' ? [a.selectionStart, a.selectionEnd] : 0; draw(); a = id && document.getElementById(id); if (a) { a.focus({ preventScroll: true }); if (r) a.setSelectionRange(r[0], r[1]); } };
  function load() {
    return api.rpc('home_photos_mine').then(function (d) {
      me = d || {}; me.sets = me.sets || [];
      var ps = []; me.sets.forEach(function (z) { z.photos.forEach(function (x) { var p = HP.small(x.path); if (!urls[p]) ps.push(p); }); });
      return ps.length ? api.sign(ps) : 0;
    }).then(draw);
  }
  function run(p, done) {   // 一次只做一件事；做完重读，客户看到的那几块也一起更新
    msg = null; busy = busy || '…'; keep();
    return p().then(function (r) { busy = ''; msg = done ? { t: done } : msg; edit = back = null; sure = ''; return Promise.all([load(), HP.load()]).then(function () { return r; }); })
      .catch(function (e) { busy = ''; var t = e && e.message || s('net'); msg = { t: s('fail') + t, bad: 1, login: /JWT|登录/.test(t) }; draw(); });
  }
  // 从公开区把文件拿走。数据库已经先收起来了，这一步失败也不会再显示
  function pull(r) { if (!r || !r.pull || !r.pull.length) return; return api.drop('home-photos-public', both(r.pull)).catch(function () { throw { pull: r.pull }; }); }
  var pulled = function (r) { return Promise.resolve(pull(r)).catch(function (e) { left = e.pull || r.pull; setTimeout(function () { msg = { t: s('drop'), bad: 1, pull: 1 }; draw(); }, 900); }); }, left = [];
  var per = function (list, n, fn) { var i = 0, go = function () { var x = list[i++]; return x === undefined ? 0 : fn(x).then(go); }; return Promise.all(Array.from({ length: Math.min(n, list.length) }, go)); };
  function publish(list) {
    var k = 0, step = function () { busy = s('putting', k + ' / ' + list.length); keep(); }; busy = s('putting', '0 / ' + list.length);
    return run(function () { return per(list, 3, function (x) { return Promise.all([x.path, HP.small(x.path)].map(function (p) { return api.get(p).then(function (b) { return api.put('home-photos-public', p, b); }); })).then(function () { k++; step(); }); })
      .then(function () { return api.rpc('home_photos_review', { p_ids: list.map(function (x) { return x.id; }), p_ok: true, p_reason: '' }); }); }, s('live'));
  }
  function add(files) {
    var list = Array.from(files), room = 20 - form.pics.length, over = list.length > room, bad = [], k = 0; list = list.slice(0, room); if (!list.length) { if (over) { msg = { t: s('over'), bad: 1 }; keep(); } return; }
    msg = null; var f = form, chain = Promise.resolve();
    list.forEach(function (x) { chain = chain.then(function () { busy = s('read', ++k + ' / ' + list.length); keep(); return HP.shrink(x).then(function (p) { p.src = demo ? demo.src(p.small) : URL.createObjectURL(p.small); p.room = ''; p.note = ''; f.pics.push(p); }, function () { bad.push(x.name); }); }); });
    chain.then(function () { busy = ''; if (bad.length || over) msg = { t: bad.map(function (n) { return s('bad', n); }).concat(over ? s('over') : []).join(' '), bad: 1 }; draw(); });
  }
  function check() {
    var f = form, d = f.d, n = f.pics.filter(function (p) { return !p.room; }).length;
    if (!f.set) { if (!d.kind) return 'e_kind'; if (!d.name.trim()) return ['e_name', 'ph-name']; if (!d.area.trim()) return ['e_area', 'ph-area']; if (!d.house) return ['e_house', 'ph-house']; }
    if (!f.pics.length) return ['e_pic', 'ph-file']; if (n) return ['e_room', 'ph-r' + f.pics.findIndex(function (p) { return !p.room; }), n];
    if (!f.set && d.kind !== 'render' && !d.owner_ok) return ['e_ok', 'ph-ok'];
  }
  function send() {
    var e = check(), f = form, k = 0; if (e) { e = [].concat(e); msg = { t: s(e[0], e[2]), bad: 1 }; draw(); var el = document.getElementById(e[1]); if (el) { el.focus(); el.scrollIntoView({ block: 'center' }); } return; }
    busy = s('up', '0 / ' + f.pics.length);
    run(function () {
      return per(f.pics, 3, function (p) { p.path = p.path || me.uid + '/' + uid() + '.jpg'; return (p.done ? Promise.resolve() : api.put('home-photos', p.path, p.big).then(function () { return api.put('home-photos', HP.small(p.path), p.small); })).then(function () { p.done = 1; busy = s('up', ++k + ' / ' + f.pics.length); keep(); }); })
        .then(function () { return api.rpc('home_photos_submit', { p_set: f.set ? { id: f.set.id } : f.d, p_photos: f.pics.map(function (p) { return { path: p.path, w: p.w, h: p.h, room: p.room, note: p.note }; }) }); })
        .then(function (r) { form = null; view = 'list'; return r; });
    }, s('sent'));
  }
  var blank = function () { return { d: { kind: '', name: '', area: '', house: '', designer: '', owner_ok: false }, pics: [] }; };
  var find = function (id) { var r; me.sets.forEach(function (z) { z.photos.forEach(function (x, i) { if (x.id === id) r = { z: z, x: x, i: i }; }); }); return r; }, set = function (id) { return me.sets.filter(function (z) { return z.id === id; })[0]; };
  var swap = function (a, i, j) { var b = a.slice(), t = b[i]; b[i] = b[j]; b[j] = t; return b; };
  var A = {
    'new': function () { view = 'form'; form = blank(); msg = null; draw(); }, list: function () { view = 'list'; form = edit = back = null; msg = null; draw(); }, close: function () { view = view === 'form' && form && form.set ? 'list' : ''; form = edit = back = null; msg = null; draw(); }, send: send,
    more: function (b) { var z = set(b.dataset.s); form = blank(); form.set = z; view = 'form'; msg = null; draw(); root.scrollIntoView(); },
    pl: function (b) { var i = +b.dataset.i; if (i) form.pics = swap(form.pics, i, i - 1); draw(); }, pr: function (b) { var i = +b.dataset.i; if (i < form.pics.length - 1) form.pics = swap(form.pics, i, i + 1); draw(); }, px: function (b) { form.pics.splice(+b.dataset.i, 1); draw(); },
    yes: function (b) { publish([find(b.dataset.p).x]); }, yesall: function (b) { publish(set(b.dataset.s).photos.filter(function (x) { return x.status === 'pending'; })); },
    not: function (b) { back = b.dataset.p; edit = null; draw(); document.getElementById('ph-why').focus(); }, donot: function (b) { var w = document.getElementById('ph-why').value; run(function () { return api.rpc('home_photos_review', { p_ids: [b.dataset.p], p_ok: false, p_reason: w }); }); },
    off: function (b) { run(function () { return api.rpc('home_photos_do', { p_do: 'off', p_ids: [b.dataset.p] }).then(pulled); }); }, again: function (b) { run(function () { return api.rpc('home_photos_do', { p_do: 'send', p_ids: [b.dataset.p] }); }, s('sent')); },
    del: function (b) { if (sure !== b.dataset.p) { sure = b.dataset.p; draw(); return; } run(function () { return api.rpc('home_photos_do', { p_do: 'del', p_ids: [b.dataset.p] }).then(function (r) { return api.drop('home-photos', both(r.trash)).catch(function () {}); }); }); },
    ped: function (b) { edit = b.dataset.p; back = null; draw(); }, uned: function () { edit = back = null; form = null; draw(); },
    psave: function (b) { var r = document.getElementById('ph-er').value, t = document.getElementById('ph-en').value; if (!r) { msg = { t: s('e_room', 1), bad: 1 }; document.querySelector('#photos .ph-m').textContent = msg.t; return; } run(function () { return api.rpc('home_photo_edit', { p_photo: b.dataset.p, p_room: r, p_note: t }).then(pulled); }); },
    sed: function (b) { var z = set(b.dataset.s); edit = z.id; back = null; form = { d: { kind: z.kind, name: z.name, area: z.area, house: z.house, designer: z.designer, owner_ok: z.owner_ok }, pics: [] }; draw(); },
    ssave: function (b) { var d = form.d, e = !d.name.trim() ? 'e_name' : !d.area.trim() ? 'e_area' : !d.house ? 'e_house' : d.kind !== 'render' && !d.owner_ok && set(b.dataset.s).photos.some(function (x) { return x.status === 'pending' || x.status === 'public'; }) ? 'e_ok' : ''; if (e) { msg = { t: s(e), bad: 1 }; draw(); return; } run(function () { return api.rpc('home_photo_set_edit', { p_set: b.dataset.s, p_data: d }).then(pulled); }); },
    ml: function (b) { move(b, -1); }, mr: function (b) { move(b, 1); }, su: function (b) { moveSet(b, -1); }, sd: function (b) { moveSet(b, 1); },
    clean: function () { run(function () { return api.drop('home-photos-public', both(left)); }); }
  };
  function move(b, d) { var f = find(b.dataset.p), ids = f.z.photos.map(function (x) { return x.id; }); run(function () { return api.rpc('home_photo_order', { p_set: f.z.id, p_ids: swap(ids, f.i, f.i + d) }); }); }
  function moveSet(b, d) { var i = me.sets.indexOf(set(b.dataset.s)); run(function () { return api.rpc('home_photo_set_order', { p_ids: swap(me.sets.map(function (z) { return z.id; }), i, i + d) }); }); }
  root.addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b || busy) return;
    if (b.dataset.k) { form.d.kind = b.dataset.k; msg = null; draw(); } else if (A[b.dataset.a]) A[b.dataset.a](b);
  });
  root.addEventListener('input', function (e) { var t = e.target, v = t.type === 'checkbox' ? t.checked : t.value; if (!form) return; if (t.dataset.f) form.d[t.dataset.f] = v; if (t.dataset.pn) form.pics[+t.dataset.pn].note = v; if (t.dataset.pr) form.pics[+t.dataset.pr].room = v; });
  root.addEventListener('change', function (e) { if (e.target.type === 'file') { add(e.target.files); e.target.value = ''; } });
  root.addEventListener('dragover', function (e) { if (view === 'form') e.preventDefault(); });
  root.addEventListener('drop', function (e) { if (view === 'form' && !busy) { e.preventDefault(); add(Array.from(e.dataTransfer.files).filter(function (f) { return /^image\//.test(f.type); })); } });
  addEventListener('beforeunload', function (e) { if (busy || form && form.pics.length) e.preventDefault(); });
  addEventListener('houzy-lang', function () { if (me) draw(); });
  HP.staff = function () { view = ''; form = edit = back = msg = null; sure = ''; urls = {}; return load().then(function () { if (me.role && (location.hash === '#photos' || demo)) { view = me.role === 'boss' ? 'list' : me.sets.length ? 'list' : 'form'; if (view === 'form') form = blank(); draw(); if (!demo) root.scrollIntoView(); } }).catch(function () { me = null; draw(); }); };
  if (!demo) HP.staff();
})();

/* 体验优惠券：看还剩几套、申请、保存、约到店，和「整装套餐」后面的小标志。活动名称、名额、券码、价钱和日期全部由后台给（supabase/trial_coupon_migration.sql），
 * 换下一轮活动不用改这个文件。后台没有正在开的活动时，券和标志都不显示。五种语言，跟着 <html lang> 走。二维码里是员工核销页的网址，只有登录的员工能核销。 */
(function () {
  'use strict';
  var WA = 'https://wa.me/60105898786', SAVED = 'houzy-coupon', packs = document.querySelector('#packages .quote'), hui = document.querySelectorAll('.hz-hui');
  if (!packs && !hui.length) return;
  /*API*/
  function api(fn, args) {
    var KEY = 'sb_publishable__9KY2RRSxb1excfVxBTH_Q_5HtFWxmH';
    return fetch('https://csabbxiijzghooppayae.supabase.co/rest/v1/rpc/' + fn, { method: 'POST', headers: { apikey: KEY, 'Content-Type': 'application/json' }, body: JSON.stringify(args) })
      .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); });
  }
  /*END*/
  var LG = ['zh-CN', 'zh-TW', 'en', 'ms', 'th'], PK = { s: 'Ready Home', h: 'Comfort Home', f: 'Dream Home' };
  var HM = { condo: ['公寓', '公寓', 'Condo', 'Kondo', 'คอนโด'], terrace: ['排屋', '排屋', 'Terrace', 'Rumah teres', 'ทาวน์เฮาส์'], villa: ['半独立 / 洋房', '半獨立 / 洋房', 'Semi-D / Bungalow', 'Semi-D / Banglo', 'บ้านแฝด / บ้านเดี่ยว'] };
  var X = {
    hero: ['{e}：限量 {q} 套体验价', '{e}：限量 {q} 套體驗價', '{e}: trial price, {q} homes only', '{e}: harga percubaan, {q} rumah sahaja', '{e}: ราคาทดลองเพียง {q} หลัง'],
    hui: ['惠', '惠', 'PROMO', 'PROMO', 'โปร'],
    soon: ['{d}开始申请', '{d}開始申請', 'Opens {d}', 'Dibuka {d}', 'เปิดรับ {d}'],
    soonh: ['{e}：{d}开始申请', '{e}：{d}開始申請', '{e}: opens {d}', '{e}: dibuka {d}', '{e}: เปิดรับ {d}'],
    full: ['{q} 套已经领完', '{q} 套已經領完', 'All {q} have been claimed', 'Semua {q} telah dituntut', 'ครบ {q} หลังแล้ว'],
    ask: ['申请{e}体验价', '申請{e}體驗價', 'Get {e} price', 'Mohon harga {e}', 'รับราคา {e}'],
    lim: ['限量|套', '限量|套', 'Only|homes', 'Hanya|rumah', 'เพียง|หลัง'],
    see: ['欢迎来门店看产品', '歡迎來門店看產品', 'Come and see the products', 'Datang lihat produk kami', 'มาดูสินค้าจริงที่โชว์รูม'],
    mine: ['看我的体验券', '看我的體驗券', 'View my coupon', 'Lihat kupon saya', 'ดูคูปองของฉัน'],
    h: ['申请体验优惠券', '申請體驗優惠券', 'Get your trial coupon', 'Dapatkan kupon percubaan', 'รับคูปองทดลอง'],
    pack: ['套餐', '套餐', 'Package', 'Pakej', 'แพ็กเกจ'], price: ['体验价', '體驗價', 'Trial price', 'Harga percubaan', 'ราคาทดลอง'],
    until: ['到店核销截止', '到店核銷截止', 'Redeem by', 'Tebus sebelum', 'ใช้ได้ถึง'], name: ['怎么称呼你', '怎麼稱呼你', 'Your name', 'Nama anda', 'ชื่อของคุณ'],
    phone: ['WhatsApp 电话', 'WhatsApp 電話', 'WhatsApp number', 'Nombor WhatsApp', 'เบอร์ WhatsApp'], home: ['你家是哪一种', '你家是哪一種', 'Your home', 'Jenis rumah', 'ประเภทบ้าน'],
    note: ['一个电话领一张。姓名和电话只用来核对这张券、约你到店。', '一個電話領一張。姓名和電話只用來核對這張券、約你到店。', 'One coupon per phone number. We use your name and number only to check this coupon and arrange your visit.', 'Satu kupon bagi setiap nombor. Nama dan nombor anda hanya untuk menyemak kupon ini dan mengatur lawatan.', 'หนึ่งเบอร์ต่อหนึ่งคูปอง เราใช้ชื่อและเบอร์เพื่อตรวจสอบคูปองนี้และนัดเข้าชมเท่านั้น'],
    go: ['领取我的券', '領取我的券', 'Claim my coupon', 'Tuntut kupon saya', 'รับคูปองของฉัน'], wait: ['正在申请…', '正在申請…', 'Claiming…', 'Sedang menuntut…', 'กำลังรับ…'],
    done: ['你的体验券', '你的體驗券', 'Your trial coupon', 'Kupon percubaan anda', 'คูปองทดลองของคุณ'],
    save: ['保存图片', '保存圖片', 'Save image', 'Simpan imej', 'บันทึกรูป'], copy: ['复制编码', '複製編碼', 'Copy code', 'Salin kod', 'คัดลอกรหัส'], copied: ['已复制', '已複製', 'Copied', 'Disalin', 'คัดลอกแล้ว'],
    visit: ['WhatsApp 约到店', 'WhatsApp 約到店', 'Book my visit on WhatsApp', 'Tempah lawatan di WhatsApp', 'นัดเข้าชมทาง WhatsApp'],
    how: ['到店时给同事看这张券，或报上编码。每张券只能核销一次。保存不到的话，长按上面的图片。', '到店時給同事看這張券，或報上編碼。每張券只能核銷一次。保存不到的話，長按上面的圖片。', 'Show this coupon or tell us the code at the showroom. Each code works once. If saving fails, press and hold the image.', 'Tunjukkan kupon ini atau beritahu kodnya di bilik pameran. Setiap kod sah sekali. Jika tidak dapat disimpan, tekan lama pada imej.', 'แสดงคูปองนี้หรือแจ้งรหัสที่โชว์รูม แต่ละรหัสใช้ได้ครั้งเดียว หากบันทึกไม่ได้ ให้กดค้างที่รูป'],
    msg: ['你好 HOUZY，我领了「{e}」体验券 {c}（{h}），想约时间到店。', '你好 HOUZY，我領了「{e}」體驗券 {c}（{h}），想約時間到店。', "Hi HOUZY, I have the {e} trial coupon {c} ({h}). I'd like to book a showroom visit.", 'Hai HOUZY, saya ada kupon percubaan {e} {c} ({h}). Saya mahu menempah lawatan ke bilik pameran.', 'สวัสดี HOUZY ฉันมีคูปองทดลอง {e} {c} ({h}) อยากนัดเข้าชมโชว์รูม'],
    close: ['关闭', '關閉', 'Close', 'Tutup', 'ปิด'], tbd: ['待定', '待定', 'To be confirmed', 'Akan disahkan', 'รอยืนยัน'], once: ['每张券只能核销一次', '每張券只能核銷一次', 'Each code works once', 'Setiap kod sah sekali sahaja', 'แต่ละรหัสใช้ได้ครั้งเดียว'],
    e_name: ['请写怎么称呼你。', '請寫怎麼稱呼你。', 'Please enter your name.', 'Sila isi nama anda.', 'กรุณากรอกชื่อ'],
    e_phone: ['请写完整的 WhatsApp 电话。新加坡号码前面加 65。', '請寫完整的 WhatsApp 電話。新加坡號碼前面加 65。', 'Please enter your full WhatsApp number. Add 65 in front of a Singapore number.', 'Sila isi nombor WhatsApp penuh. Tambah 65 di depan nombor Singapura.', 'กรุณากรอกเบอร์ WhatsApp ให้ครบ เบอร์สิงคโปร์ให้ใส่ 65 นำหน้า'],
    e_home: ['请选你家的房型。', '請選你家的房型。', 'Please choose your home type.', 'Sila pilih jenis rumah.', 'กรุณาเลือกประเภทบ้าน'],
    e_again: ['这个电话已经领过一张。找不到券的话，到店报电话就能查到。', '這個電話已經領過一張。找不到券的話，到店報電話就能查到。', 'This number already has a coupon. If you lost it, our showroom can look it up by your number.', 'Nombor ini sudah ada kupon. Jika hilang, bilik pameran kami boleh menyemaknya dengan nombor anda.', 'เบอร์นี้รับคูปองแล้ว หากหาไม่เจอ โชว์รูมค้นหาจากเบอร์ของคุณได้'],
    e_full: ['刚刚领完了，没有名额了。', '剛剛領完了，沒有名額了。', 'Sorry, the last one has just been claimed.', 'Maaf, yang terakhir baru sahaja dituntut.', 'ขออภัย คูปองสุดท้ายเพิ่งถูกรับไป'],
    e_closed: ['现在不能申请，活动还没开始或已经结束。', '現在不能申請，活動還沒開始或已經結束。', 'The coupon is not open for claims right now.', 'Kupon belum dibuka atau sudah tamat.', 'ขณะนี้ยังไม่เปิดรับหรือสิ้นสุดแล้ว'],
    e_busy: ['申请太多次了，请过一小时再试。', '申請太多次了，請過一小時再試。', 'Too many tries. Please try again in an hour.', 'Terlalu banyak percubaan. Cuba lagi dalam sejam.', 'ลองหลายครั้งเกินไป กรุณาลองใหม่ในหนึ่งชั่วโมง'],
    e_net: ['网络不通，请再按一次。', '網絡不通，請再按一次。', 'No connection. Please try again.', 'Tiada sambungan. Sila cuba lagi.', 'เชื่อมต่อไม่ได้ กรุณาลองอีกครั้ง']
  };
  function L() { var l = document.documentElement.lang, i = LG.indexOf(l === 'zh' ? 'zh-CN' : l); return i < 0 ? 2 : i; }
  function t(k, v) { var s = (typeof k === 'string' ? X[k] : k)[L()]; for (var n in v || {}) s = s.split('{' + n + '}').join(v[n]); return s; }
  function nm(o) { var n = (o && o.names) || {}, l = LG[L()]; return n[l] || (L() < 2 && n['zh-CN']) || n.en || ''; }
  function rm(n) { return n == null ? t('tbd') : 'RM' + Number(n).toLocaleString('en-MY', { maximumFractionDigits: 2 }); }
  function md(d) { if (!d) return t('tbd'); var a = d.split('-'); return L() < 2 ? +a[1] + ' 月 ' + +a[2] + ' 日' : new Date(d + 'T00:00:00Z').toLocaleDateString(['', '', 'en-GB', 'ms-MY', 'th-TH-u-ca-gregory'][L()], { day: 'numeric', month: 'short', timeZone: 'UTC' }); }
  function day(d) { if (!d) return t('tbd'); var a = d.split('-'); return L() < 2 ? a[0] + ' 年 ' + +a[1] + ' 月 ' + +a[2] + ' 日' : new Date(d + 'T00:00:00Z').toLocaleDateString(['', '', 'en-GB', 'ms-MY', 'th-TH-u-ca-gregory'][L()], { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }); }
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  // 每一轮活动存一张：正在开的那一轮没有领过，就可以再领；没有活动时给回最近那张
  function mine(v) {
    var m = {}; try { m = JSON.parse(localStorage.getItem(SAVED) || '{}'); if (v) { m[v.id] = v; m.last = v.id; localStorage.setItem(SAVED, JSON.stringify(m)); } } catch (e) { if (v) m[v.id] = v; }
    if (v) memo = v; return st && /^(open|soon|full)$/.test(st.state) ? m[st.id] || (memo && memo.id === st.id ? memo : null) : m[m.last] || memo;
  }

  var st = null, memo = null;

  // 二维码：固定用版本 4、纠错 M，最多 62 个字
  function qr(text) {
    var EXP = [], LOG = [], x = 1, i, j; for (i = 0; i < 255; i++) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x & 256) x ^= 285; } for (i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
    var b = [], put = function (v, n) { while (n--) b.push(v >> n & 1); }; if (text.length > 62) throw new Error('qr');
    put(4, 4); put(text.length, 8); for (i = 0; i < text.length; i++) put(text.charCodeAt(i), 8); put(0, Math.min(4, 512 - b.length)); while (b.length % 8) b.push(0);
    var D = []; for (i = 0; i < b.length; i += 8) D.push(parseInt(b.slice(i, i + 8).join(''), 2)); for (i = 0; D.length < 64; i++) D.push(i % 2 ? 17 : 236);
    var G = [1]; for (i = 0; i < 18; i++) { var n = G.concat(0); for (j = 0; j < G.length; j++) n[j + 1] ^= G[j] ? EXP[LOG[G[j]] + i] : 0; G = n; }
    var ec = function (d) { var r = d.concat(Array(18).fill(0)); for (var a = 0; a < d.length; a++) if (r[a]) for (var c = 0, f = LOG[r[a]]; c < 19; c++) r[a + c] ^= EXP[LOG[G[c]] + f]; return r.slice(d.length); };
    var A = D.slice(0, 32), B = D.slice(32), out = []; [[A, B], [ec(A), ec(B)]].forEach(function (p) { p[0].forEach(function (v, k) { out.push(v, p[1][k]); }); });
    var N = 33, M = [], F = []; for (i = 0; i < N; i++) { M.push(Array(N).fill(0)); F.push(Array(N).fill(0)); }
    var set = function (r, c, v) { if (r >= 0 && c >= 0 && r < N && c < N) { M[r][c] = v ? 1 : 0; F[r][c] = 1; } };
    [[0, 0], [0, N - 7], [N - 7, 0]].forEach(function (p) { for (var r = -1; r < 8; r++) for (var c = -1; c < 8; c++) { var m = Math.max(Math.abs(r - 3), Math.abs(c - 3)); set(p[0] + r, p[1] + c, m !== 2 && m < 4); } });
    for (i = 8; i < N - 8; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
    for (i = -2; i < 3; i++) for (j = -2; j < 3; j++) set(26 + i, 26 + j, Math.max(Math.abs(i), Math.abs(j)) !== 1);
    var fmt = function (mask) { var d = mask, r = d << 10; for (var a = 4; a >= 0; a--) if (r >> (a + 10) & 1) r ^= 1335 << a; r = (d << 10 | r) ^ 21522; for (a = 0; a < 15; a++) { var v = r >> a & 1; set(a < 6 ? a : a < 8 ? a + 1 : N - 15 + a, 8, v); set(8, a < 8 ? N - 1 - a : a < 9 ? 7 : 14 - a, v); } set(N - 8, 8, 1); };
    fmt(0); var bits = []; out.forEach(function (v) { for (var a = 7; a >= 0; a--) bits.push(v >> a & 1); });
    var k = 0, up = true; for (var c = N - 1; c > 0; c -= 2) { if (c === 6) c--; for (i = 0; i < N; i++) { var row = up ? N - 1 - i : i; for (j = 0; j < 2; j++) if (!F[row][c - j]) { M[row][c - j] = (bits[k++] || 0) ^ ((row + c - j) % 2 === 0 ? 1 : 0); } } up = !up; }
    return M;
  }
  // 整张券画成一张图，客人看到的和存下来的是同一张
  function draw(k) {
    var c = document.createElement('canvas'), W = c.width = 1080, H = c.height = 1500, g = c.getContext('2d'), S = getComputedStyle(packs), sans = S.fontFamily || 'sans-serif', serif = getComputedStyle(document.getElementById('pkg-h')).fontFamily || 'serif';
    var tx = function (s, x, y, font, col, max, al) { g.font = font; g.fillStyle = col; g.textAlign = al || 'left'; g.fillText(s, x, y, max); };
    g.fillStyle = '#FBF6EA'; g.fillRect(0, 0, W, H); g.fillStyle = '#8F2A1F'; g.fillRect(0, 0, W, 430);
    g.strokeStyle = '#D9B26A'; g.lineWidth = 3; g.strokeRect(28, 28, W - 56, H - 56);
    tx('HOUZY HOME', 80, 128, '500 40px ' + sans, '#F6E7C4', 300); tx(nm(k), W - 80, 128, '400 36px ' + sans, '#F6E7C4', 590, 'right');
    tx(PK[k.package] || t('pack') + ' ' + t('tbd'), 80, 252, '400 78px ' + serif, '#FFFFFF', W - 160);
    tx(HM[k.home][L()], 80, 340, '400 42px ' + sans, '#F6E7C4', 420); tx(t('price') + ' ' + rm(k.price), W - 80, 340, '500 54px ' + sans, '#FFFFFF', 580, 'right');
    var Q = qr('https://houzyhome.com/portal/coupon.html#' + k.code), s = 15, o = (W - 33 * s) / 2, y = 500; g.fillStyle = '#FFFFFF'; g.fillRect(o - 60, y - 20, 33 * s + 120, 33 * s + 100); g.fillStyle = '#1C1C1A';
    for (var r = 0; r < 33; r++) for (var i = 0; i < 33; i++) if (Q[r][i]) g.fillRect(o + i * s, y + 20 + r * s, s, s);
    tx(k.code, W / 2, 1200, '600 84px ' + sans, '#8F2A1F', W - 120, 'center');
    tx(k.name, W / 2, 1268, '400 38px ' + sans, '#1C1C1A', W - 160, 'center'); tx(t('until') + '　' + day(k.valid_until), W / 2, 1326, '400 36px ' + sans, '#1C1C1A', W - 160, 'center');
    tx('141, Jalan Mutiara Emas 10/19, Mount Austin, Johor Bahru', W / 2, 1384, '400 30px ' + sans, '#5C5648', W - 140, 'center'); tx(t('once'), W / 2, 1430, '400 30px ' + sans, '#5C5648', W - 140, 'center');
    return c;
  }

  var css = document.createElement('style');
  css.textContent = '.hz-hui{display:inline-flex;align-items:center;gap:3px;height:20px;margin-inline-start:7px;padding:0 6px 0 4px;border-radius:4px;background:#A92A1C;color:#FFF3DC;vertical-align:.1em;white-space:nowrap;text-shadow:none;letter-spacing:0}.hz-hui[hidden]{display:none}.hz-hui b{font:600 13px/1 var(--sans,system-ui,sans-serif);letter-spacing:0}html:not([lang^="zh"]) .hz-hui{height:18px;gap:2px;margin-inline-start:5px;padding:0 5px 0 3px}html:not([lang^="zh"]) .hz-hui b{font-size:10px;letter-spacing:.03em}.hz-hui svg{width:11px;height:14px;flex:none;overflow:visible}.side .hz-hui{position:absolute;margin-top:2px}html[lang="en"] .side a:has(.hz-hui:not([hidden])){max-width:150px}' +
    '@media(prefers-reduced-motion:no-preference){.hz-hui .f1,.hz-hui .f2,.tc-ask .f1,.tc-ask .f2{transform-origin:50% 100%;transform-box:fill-box;animation:hz-fire 1.5s ease-in-out infinite}.hz-hui .f2,.tc-ask .f2{animation-duration:1.05s}}@keyframes hz-fire{0%,100%{transform:none}30%{transform:scale(.94,1.1) skewX(-4deg)}60%{transform:scale(1.03,.94) skewX(3deg)}80%{transform:scale(.97,1.05)}}' +
    '.tc-in,.tc-hero,#tc{--red:#8F2A1F;--cream:#FBF6EA;letter-spacing:.02em}.tc-in[hidden],.tc-hero[hidden]{display:none!important}' +
    '.tc-hero{display:inline-flex;align-items:center;min-height:52px;margin:20px 0 0 10px;padding:10px 22px;background:var(--red);color:#fff;border:0;font:400 17px/1.4 var(--sans);cursor:pointer;pointer-events:auto}.tc-hero:hover{background:#a5352a}' +
    '.tc-in{display:flex;flex-wrap:wrap;align-items:center;gap:10px 28px;margin-top:16px;padding:14px 18px;border:1px solid var(--rule);color:var(--ink);font:400 16px/1.6 var(--sans)}.tc-in>div{flex:1 1 240px}.tc-in small{display:block;font-size:14px;color:var(--soft)}.tc-in b{display:block;font-weight:500}.tc-in button{min-height:46px;padding:8px 24px;border:1px solid var(--ink);background:none;color:inherit;font:400 16px/1.4 var(--sans);cursor:pointer}' +
    '#tc{width:min(480px,calc(100vw - 24px));max-width:none;max-height:calc(100dvh - 24px);margin:auto;padding:0;border:0;background:#FBF6EA;color:#1c1c1a;font:400 16px/1.6 var(--sans);overflow:auto;overscroll-behavior:contain}#tc::backdrop{background:rgba(10,8,5,.72)}' +
    '#tc .ev{margin:0 44px 2px 0;font-size:15px;font-weight:500;color:#7a5a24}' +
    '#packages #hp-pz{flex-wrap:wrap;gap:8px 18px}.tc-ask{--r:#A92A1C;position:relative;flex:1 1 230px;max-width:340px;display:flex;align-items:stretch;min-height:60px;padding:0;border:1px solid var(--r);border-radius:6px;background:none;color:var(--ink);font:400 16px/1.35 var(--sans);letter-spacing:.02em;text-align:start;cursor:pointer;transition:opacity .2s,background-color .3s}[data-time="night"] .tc-ask{--r:#E5866F}.tc-ask[hidden]{display:none!important}.tc-ask:disabled{cursor:default}.tc-ask:disabled strong::after{content:none!important}.tc-ask:not(:disabled):hover{background:color-mix(in srgb,var(--r) 9%,transparent)}.tc-ask .st{position:relative;flex:none;width:80px;display:flex;flex-direction:column;align-items:center;justify-content:center;color:var(--r);border-right:1px dashed var(--r)}.tc-ask .st>span{white-space:nowrap}html:not([lang^="zh"]) .tc-ask .st{width:104px}.tc-ask b{margin:0 3px}.tc-ask small{font-size:12px;line-height:1.35;letter-spacing:.04em}.tc-ask b{font:500 25px/1.1 var(--sans);letter-spacing:0}.tc-ask svg{display:inline-block;width:11px;height:14px;vertical-align:1px;overflow:visible}.tc-ask .tx{flex:1;min-width:0;align-self:center;padding:8px 12px}.tc-ask strong,.tc-ask .tx small{display:block}.tc-ask strong{font-weight:500}.tc-ask strong::after{content:"→";margin-inline-start:6px;color:var(--r)}.tc-ask .tx small{font-size:13px;letter-spacing:.02em;color:var(--soft)}html:not([lang^="zh"]) .tc-ask strong{font-size:15px;letter-spacing:0}.tc-ask .st::before,.tc-ask .st::after{content:"";position:absolute;right:-6px;width:11px;height:11px;border:1px solid var(--r);border-radius:50%;background:var(--tile);transition:background-color 1.4s ease}.tc-ask .st::before{top:-6px;clip-path:inset(5px -1px -1px)}.tc-ask .st::after{bottom:-6px;clip-path:inset(-1px -1px 5px)}#hp-deal.wait .tc-ask{opacity:0;pointer-events:none}' +
    '@media(max-width:899px){#packages #hp-pz:has(.tc-ask:not([hidden])){margin-bottom:12px}#packages:has(.tc-ask:not([hidden])){--mh:max(150px,min(24svh,420px))}.tc-ask{max-width:none}}' +
    '#tc>div{padding:22px 22px 26px}#tc h2{font:400 26px/1.35 var(--serif);margin:0 44px 14px 0;color:var(--red)}#tc .x{position:absolute;top:10px;right:10px;width:44px;height:44px;border:0;background:none;color:inherit;font-size:26px;cursor:pointer}' +
    '#tc dl{margin:0 0 18px;border-top:1px solid #ddd0b4}#tc dl div{display:flex;justify-content:space-between;gap:16px;padding:8px 0;border-bottom:1px solid #ddd0b4}#tc dt{color:#5c5648}#tc dd{margin:0;text-align:right;font-weight:500}' +
    '#tc label,#tc legend{display:block;font-size:15px;padding:0;margin:0 0 4px}#tc input[type=text],#tc input[type=tel]{width:100%;height:50px;margin:0 0 14px;padding:0 14px;border:1px solid #8d8470;border-radius:0;background:#fff;color:#1c1c1a;font:400 17px var(--sans)}#tc fieldset{border:0;margin:0 0 14px;padding:0}' +
    '#tc .hm{display:flex;align-items:center;gap:10px;min-height:48px;margin:0 0 6px;padding:6px 14px;border:1px solid #8d8470;background:#fff;cursor:pointer}#tc .hm span{flex:1}#tc .hm b{font-weight:500;color:var(--red)}#tc .hm:has(:checked){border-color:var(--red);box-shadow:inset 0 0 0 1px var(--red)}#tc .hm input{accent-color:#8F2A1F;width:18px;height:18px;margin:0}' +
    '#tc .tp{position:absolute;left:-9999px}#tc .go,#tc .bs button,#tc .bs a{display:flex;align-items:center;justify-content:center;width:100%;min-height:54px;padding:8px 14px;border:0;background:var(--red);color:#fff;font:500 18px/1.4 var(--sans);text-align:center;text-decoration:none;cursor:pointer}#tc .go:disabled{opacity:.6}#tc .er{margin:0 0 12px;padding:10px 14px;background:#f6ddd8;color:#7a1f15}#tc .er:empty{display:none}#tc .n{margin:12px 0 0;font-size:14px;color:#5c5648}' +
    '#tc .im{display:block;width:min(100%,46dvh);height:auto;margin:0 auto 12px;border:1px solid #ddd0b4}#tc .cd{margin:0 0 12px;text-align:center;font-size:26px;font-weight:600;color:var(--red);user-select:all}#tc .bs{display:flex;flex-wrap:wrap;gap:8px}#tc .bs button{flex:1 1 40%;width:auto}#tc .bs a{flex:1 1 100%;background:#008069}#tc .bs .g{background:#fff;color:#1c1c1a;border:1px solid #8d8470}' +
    '#tc :focus-visible,.tc-in :focus-visible,.tc-hero:focus-visible,.tc-ask:focus-visible{outline:3px solid #c8a96e;outline-offset:2px}@media(max-width:899px){.tc-hero{margin:10px 0 0;font-size:16px;min-height:48px;padding:8px 18px}.tc-in{margin-top:12px}.tc-in button{flex:1}}';
  document.head.appendChild(css);

  // 「整装套餐」后面的小标志：只有活动正在开的时候才出现，活动停了自己消失
  function badge() {
    var on = !!st && /^(open|soon)$/.test(st.state); hui.forEach(function (e) { e.hidden = !on; if (on) { if (!e.firstChild) { e.innerHTML = FIRE; e.append(el('b')); } e.lastChild.textContent = t('hui'); } });
  }
  var FIRE = '<svg viewBox="0 0 20 24" aria-hidden="true"><path class="f1" fill="#FFB32E" d="M10.6.6c.9 4-1.5 5.8-3.4 8.3-.5-1-.7-1.9-.6-3C3.6 8.3 1.5 11.3 1.5 14.9c0 4.8 3.700 8.500 8.500 8.500s8.500-3.700 8.500-8.500c0-3-1.200-5.200-2.900-7.200-.2 1.5-.8 2.500-1.900 3.200C14.200 7 13.300 3 10.6.6z"/><path class="f2" fill="#FFF0B8" d="M10.3 11.3c.2 2.100-1 2.900-2.100 4.200-.8.900-1.200 1.800-1.200 2.900 0 2 1.400 3.500 3.200 3.500s3.200-1.5 3.200-3.500c0-2.900-1.300-5.200-3.100-7.100z"/></svg>';

  // 价格后面的按钮：只有选到活动里的套餐和房型才出现，点了就带着这个房型去申请
  var ask = el('button', 'tc-ask'), HI = ['condo', 'terrace', 'villa'], PI = ['s', 'h', 'f'];
  function sel(id, k, a) { var b = document.querySelector('#' + id + ' [aria-pressed=true]'); return b ? a[+b.dataset[k]] : ''; }
  function live() { return !!st && /^(open|soon|full)$/.test(st.state); }
  function near() {
    var h = sel('hp-homes', 'h', HI), on = live() && st.package === sel('hp-packs', 'p', PI) && h in st.prices; ask.hidden = !on; if (!on) return;
    home = h; var u = t('lim').split('|'), q = ask.querySelectorAll('small,b,strong'); // 小票：左边限量几套，右边申请和邀请到店
    [u[0], st.quota, u[1], mine() ? t('mine') : st.state === 'open' ? t('ask', { e: nm(st).replace(/\s*\d{4}$/, '') }) : t(st.state, { q: st.quota, d: md(st.starts_on) }), t('see')].forEach(function (x, k) { q[k].textContent = x; }); ask.disabled = !mine() && st.state !== 'open'; // 还没到日期或已经领完：看得到，申请不了
  }

  var box = null, view = '', home = '', hero = el('button', 'tc-hero'), strip = el('aside', 'tc-in');
  hero.type = 'button'; hero.hidden = strip.hidden = true; hero.onclick = jump;
  strip.innerHTML = '<div><small></small><b></b></div><button type="button"></button>'; strip.querySelector('button').onclick = open;
  if (packs) {
    packs.insertAdjacentElement('afterend', strip); ask.hidden = true; ask.type = 'button'; ask.onclick = function () { near(); open(); };
    ask.innerHTML = '<span class="st"><small></small><span>' + FIRE + '<b></b><small></small></span></span><span class="tx"><strong></strong><small></small></span>';
    document.getElementById('hp-pz').append(ask); ['hp-homes', 'hp-packs'].forEach(function (i) { new MutationObserver(near).observe(document.getElementById(i), { childList: true }); });
  } var hk = document.getElementById('hk-hero'); if (hk) hk.insertAdjacentElement('afterend', hero);

  function paint() {
    badge(); if (!packs) return; near();
    var own = mine(), go = !!st && /^(open|soon)$/.test(st.state); hero.hidden = !go; if (go) hero.textContent = t(st.state === 'open' ? 'hero' : 'soonh', { e: nm(st), q: st.quota, d: md(st.starts_on) });
    strip.hidden = live() || !own; if (strip.hidden) return; // 活动开着时只留价格后面的小票；活动停了，领过券的客人在这里还打得开自己的券
    strip.querySelector('small').textContent = nm(own); strip.querySelector('b').textContent = t('done'); strip.querySelector('button').textContent = t('mine');
  }
  // 首屏的红色按钮：选好活动里的套餐，滑到价钱那里。屏幕太矮时，以看得到价格后面的申请按钮为准
  function jump() {
    var i = PI.indexOf(st.package), h = sel('hp-homes', 'h', HI), b; if (!(h in st.prices)) { b = HI.filter(function (k) { return k in st.prices; })[0]; b = document.querySelector('#hp-homes [data-h="' + HI.indexOf(b) + '"]'); if (b) b.click(); }
    if (sel('hp-packs', 'p', PI) !== st.package) { b = document.querySelector('#hp-packs [data-p="' + i + '"]'); if (b) b.click(); } near();
    var hd = document.querySelector('.hd'), top = document.getElementById('packages').getBoundingClientRect().top - (hd ? hd.offsetHeight : 0), low = ask.getBoundingClientRect().bottom + 14 - innerHeight;
    scrollTo({ top: scrollY + Math.max(top, low), behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' });
  }
  function open() {
    if (!box) { box = el('dialog'); box.id = 'tc'; document.body.appendChild(box); box.addEventListener('click', function (e) { if (e.target === box) box.close(); }); }
    mine() ? coupon(mine()) : form(); if (!box.open) box.showModal(); box.scrollTop = 0;
  }
  function frame(title, o) { box.textContent = ''; var d = el('div'), x = el('button', 'x', '×'); x.type = 'button'; x.setAttribute('aria-label', t('close')); x.onclick = function () { box.close(); }; var h = el('h2', '', t(title)); h.id = 'tc-h'; box.setAttribute('aria-labelledby', 'tc-h'); d.append(x, el('p', 'ev', nm(o)), h); box.append(d); return d; }
  function form() {
    view = 'form'; var d = frame('h', st), dl = el('dl'); [['pack', PK[st.package] || t('tbd')], ['until', day(st.valid_until)]].forEach(function (r) { var w = el('div'); w.append(el('dt', '', t(r[0])), el('dd', '', r[1])); dl.append(w); }); d.append(dl);
    var f = el('form'); f.noValidate = true;
    f.innerHTML = '<fieldset><legend></legend></fieldset><label for="tc-n"></label><input id="tc-n" type="text" maxlength="40" autocomplete="name"><label for="tc-p"></label><input id="tc-p" type="tel" inputmode="tel" maxlength="20" autocomplete="tel" placeholder="012 345 6789"><input class="tp" type="text" name="website" tabindex="-1" autocomplete="off" aria-hidden="true"><p class="er" role="alert"></p><button class="go"></button><p class="n"></p>';
    var fs = f.querySelector('fieldset'), ks = Object.keys(HM).filter(function (k) { return k in st.prices; }); f.querySelector('legend').textContent = t('home') + ' · ' + t('price');
    ks.forEach(function (k) { var l = el('label', 'hm'), r = el('input'); r.type = 'radio'; r.name = 'home'; r.value = k; r.checked = k === home || ks.length === 1; l.append(r, el('span', '', t(HM[k])), el('b', '', rm(st.prices[k]))); fs.append(l); });
    var lb = f.querySelectorAll('label[for]'); lb[0].textContent = t('name'); lb[1].textContent = t('phone'); f.querySelector('.go').textContent = t('go'); f.querySelector('.n').textContent = t('note');
    f.onsubmit = function (e) {
      e.preventDefault(); var h = f.querySelector('[name=home]:checked'), n = f.querySelector('#tc-n'), p = f.querySelector('#tc-p'), er = f.querySelector('.er'), go = f.querySelector('.go'); home = h ? h.value : '';
      var bad = function (k, at) { er.textContent = t('e_' + k); if (at) at.focus(); go.disabled = false; go.textContent = t('go'); }; er.textContent = '';
      if (!h) return bad('home', fs.querySelector('input')); if (!n.value.trim()) return bad('name', n); if (p.value.replace(/\D/g, '').length < 9) return bad('phone', p);
      go.disabled = true; go.textContent = t('wait');
      api('trial_claim', { p_campaign: st.id, p_name: n.value, p_phone: p.value, p_home: h.value, p_trap: f.querySelector('.tp').value }).then(function (r) {
        if (!r || !r.code) { bad(r && X['e_' + r.error] ? r.error : 'net', { name: n, phone: p }[r && r.error]); if (r && r.error === 'full') { st.state = 'full'; paint(); } return; }
        st.left = r.left; if (!r.left) st.state = 'full'; mine(r); paint(); if (box.open) coupon(r);
      }).catch(function () { bad('net'); });
    };
    d.append(f);
  }
  function coupon(k) {
    view = 'coupon'; var d = frame('done', k), im = el('img', 'im'), c; try { c = draw(k); im.src = c.toDataURL('image/png'); } catch (e) { im.hidden = true; } im.alt = k.code;
    var cd = el('p', 'cd', k.code), bs = el('div', 'bs'), s = el('button', '', t('save')), y = el('button', 'g', t('copy')), a = el('a', '', t('visit')); s.type = y.type = 'button'; a.target = '_blank'; a.rel = 'noopener'; a.dataset.hk = '7';
    a.href = WA + '?text=' + encodeURIComponent(t('msg', { e: nm(k), c: k.code, h: (PK[k.package] ? PK[k.package] + ' · ' : '') + t(HM[k.home]) }));
    s.onclick = function () {
      if (!c) return; c.toBlob(function (b) {
        var n = 'HOUZY-' + k.code + '.png', f; try { f = new File([b], n, { type: 'image/png' }); } catch (e) { f = null; }
        if (f && matchMedia('(pointer:coarse)').matches && navigator.canShare && navigator.canShare({ files: [f] })) { navigator.share({ files: [f] }).catch(function () {}); return; }
        var l = el('a'); l.href = URL.createObjectURL(b); l.download = n; document.body.append(l); l.click(); l.remove(); setTimeout(function () { URL.revokeObjectURL(l.href); }, 9000);
      });
    };
    y.onclick = function () { var ok = function () { y.textContent = t('copied'); setTimeout(function () { y.textContent = t('copy'); }, 1800); }; (navigator.clipboard ? navigator.clipboard.writeText(k.code) : Promise.reject()).then(ok, function () { var r = document.createRange(); r.selectNodeContents(cd); var g = getSelection(); g.removeAllRanges(); g.addRange(r); if (document.execCommand && document.execCommand('copy')) ok(); }); };
    bs.append(s, y, a); d.append(im, cd, bs, el('p', 'n', t('how')));
  }
  function load() { return api('trial_status', {}).then(function (r) { st = r; }, function () { st = null; }).then(paint); }
  new MutationObserver(function () { paint(); if (box && box.open) view === 'form' ? form() : coupon(mine()); }).observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });
  document.addEventListener('visibilitychange', function () { if (!document.hidden && st && st.state === 'soon') load(); }); // 开着页面跨过开始那天，回来时自己换成可以申请
  load().then(function () { if (packs && location.hash === '#coupon' && (mine() || (st && st.state === 'open'))) open(); }); // houzyhome.com/#coupon 直接打开申请
})();

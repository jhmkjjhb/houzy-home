/* 广告来源码：客户从广告进官网、再点 WhatsApp 时，在预设文字后面加一个随机码（例如 [HZ-7K2QF3]），
 * 并把「这个码来自哪次广告点击」记到后台。不记姓名、电话，也不读 WhatsApp 内容。
 * 不是从广告来的客户，链接完全不变。自动回复短链接（wa.me/message/…）不能带文字，也保持不变。 */
(function () {
  'use strict';
  var API = 'https://csabbxiijzghooppayae.supabase.co/rest/v1/rpc/ads_touch_log', KEY = 'sb_publishable__9KY2RRSxb1excfVxBTH_Q_5HtFWxmH';
  var STORE = 'houzy-ad', DAYS = 30, CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  var HELLO = { zh: '你好，我想咨询装修。', ms: 'Hi, saya nak tanya tentang renovasi.', th: 'สวัสดีค่ะ อยากสอบถามเรื่องรีโนเวทบ้าน', en: 'Hi, I would like to ask about renovation.' };

  function fromUrl(search) {
    var q = new URLSearchParams(search), g = q.get('gclid') || q.get('gbraid') || q.get('wbraid'), src = (q.get('utm_source') || '').toLowerCase(), medium = (q.get('utm_medium') || '').toLowerCase();
    var paid = /cpc|paid|ads?$/.test(medium);
    var platform = g ? 'google' : /^(facebook|fb|instagram|ig|meta)$/.test(src) && paid ? 'meta' : /^(xhs|xiaohongshu|rednote)$/.test(src) && paid ? 'xhs' : '';
    if (!platform) return null;
    return { platform: platform, click_id: q.get('gclid') || q.get('fbclid') || null, campaign: q.get('utm_campaign') || '', keyword: q.get('utm_term') || q.get('utm_content') || '', at: Date.now() };
  }
  function load() {
    try { var a = JSON.parse(localStorage.getItem(STORE) || 'null'); return a && Date.now() - a.at < DAYS * 864e5 ? a : null; } catch (e) { return null; }
  }
  function save(a) { try { localStorage.setItem(STORE, JSON.stringify(a)); } catch (e) { /* 无痕模式：只在本页有效 */ } }
  function newCode() {
    var b = new Uint8Array(6); crypto.getRandomValues(b);
    return Array.prototype.map.call(b, function (x) { return CHARS[x % CHARS.length]; }).join('');
  }
  function tag(href, code, lang) {
    var u; try { u = new URL(href); } catch (e) { return null; }
    var numbers = window.HOUZY_WA_NUMBERS || ['60105898786'];
    var n = u.hostname === 'wa.me' ? u.pathname.slice(1) : /^(api|web)\.whatsapp\.com$/.test(u.hostname) ? u.searchParams.get('phone') : '';
    if (numbers.indexOf(String(n || '').replace(/\D/g, '')) < 0) return null;
    var text = u.searchParams.get('text') || HELLO[lang] || HELLO.en, mark = '[HZ-' + code + ']';
    if (text.indexOf('[HZ-') < 0) text += ' ' + mark;
    var rest = u.origin + u.pathname + '?' + (u.searchParams.get('phone') ? 'phone=' + encodeURIComponent(u.searchParams.get('phone')) + '&' : '');
    return rest + 'text=' + encodeURIComponent(text);
  }

  var ad = fromUrl(location.search);
  if (ad) save(ad); else ad = load();
  window.HouzyAdRef = { fromUrl: fromUrl, tag: tag };
  if (!ad) return;
  document.addEventListener('click', function (e) {
    var a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
    if (!a) return;
    var code = ad.code || newCode(), href = tag(a.href, code, (document.documentElement.lang || 'en').slice(0, 2));
    if (!href) return;
    a.href = href;
    if (ad.code) return;
    ad.code = code; save(ad);
    // 记不成也不能挡住客户打开 WhatsApp
    try {
      fetch(API, { method: 'POST', keepalive: true, headers: { apikey: KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ p_data: { code: code, platform: ad.platform, click_id: ad.click_id, campaign: ad.campaign, keyword: ad.keyword, page: location.pathname } }) }).catch(function () {});
    } catch (err) { /* 同上 */ }
  }, true);
})();

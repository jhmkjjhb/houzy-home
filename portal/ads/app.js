'use strict';
(() => {
  if (typeof document === 'undefined' || !document.getElementById('board')) return;
  const V = window.AdsView, $ = id => document.getElementById(id), esc = V.esc;
  const URL_BASE = 'https://csabbxiijzghooppayae.supabase.co', KEY = 'sb_publishable__9KY2RRSxb1excfVxBTH_Q_5HtFWxmH';
  const state = { platform: 'all', from: '', to: '', level: 'keyword', verdict: '', more: false };
  let sb, data, board;
  const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kuala_Lumpur' }).format(new Date());
  const message = (t, error = false) => { $('message').textContent = t; $('message').hidden = !t; $('message').classList.toggle('error', error); };
  const press = (box, attr, value) => $(box).querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b.dataset[attr] === String(value)));
  const time = t => new Date(t).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });

  function render() {
    board = V.board(data, state);
    const b = board, any = data.platforms.filter(p => p.first_day);
    $('platforms').innerHTML = [['all', '全部'], ...Object.entries(V.PLATFORMS)].map(([k, n]) => { const on = k === 'all' || any.some(p => p.platform === k); return `<button type="button" data-platform="${k}" aria-pressed="${state.platform === k}">${n}${on ? '' : '<small>未接入</small>'}</button>`; }).join('');
    $('from').value = data.from; $('to').value = data.to;
    const synced = any.filter(p => p.last_sync_at).map(p => `${V.PLATFORMS[p.platform]} 更新到 ${V.md(p.last_day)}（${time(p.last_sync_at)} 同步）`);
    $('freshness').textContent = synced.length ? synced.join('；') + '。最近两三天的 WhatsApp 点击，Google 之后还可能补上。' : '哪个广告带来客户，花了多少钱，值不值得继续。';
    const empty = !b.active.length;
    ['answer', 'insights', 'trend', 'funnel', 'kpis'].forEach(id => { $(id).hidden = empty; });
    $('alerts').innerHTML = V.alerts(b).map(a => `<p class="ads-alert">${esc(a)}</p>`).join('') + (empty ? `<p class="ads-empty">${state.platform === 'all' ? '还没有广告数据。请在下面「数据来源」接上 Google Ads。' : any.some(p => p.platform === state.platform) ? '这段时间没有投放。' : `${V.PLATFORMS[state.platform]} 还没有接入，所以这里没有数字。怎么接见下面「数据来源」。`}</p>` : '');
    if (!empty) {
      $('kpis').innerHTML = V.kpis(b); renderTable();
      $('insight-list').innerHTML = V.insightList(V.insights(b)); drawCharts();
      $('changes').innerHTML = changeList(); $('funnel-steps').innerHTML = V.funnel(b);
      $('funnel-note').textContent = '「点 WhatsApp」只代表按了官网的 WhatsApp 按钮，不代表真的发了消息。';
    }
    renderLeads(); renderSources();
  }
  function renderTable() {
    const b = board, rows = b.rows(state.level), one = b.active.length === 1 ? b.active[0] : null, r = one && b.rule(one), cur = b.currency;
    $('rule-line').textContent = r ? `标准：每次 WhatsApp 点击 ${V.money(r.win, cur)} 以内有用；${V.money(r.win, cur)} 到 ${V.money(r.stop, cur)} 再跑一周；超过 ${V.money(r.stop, cur)}，或花满 ${V.money(r.max, cur)} 还没有就停。` : '还没定标准的平台不下结论，请在「数据来源」里填。各平台「转化」的算法不同，数字不能直接比大小。';
    $('spend-bar').innerHTML = V.spendBar(rows, cur);
    const count = k => rows.filter(x => x.verdict.key === k).length;
    $('verdicts').innerHTML = [['', '全部', rows.length], ...Object.entries(V.VERDICT).map(([k, n]) => [k, n, count(k)])].filter(x => x[2]).map(([k, n, c]) => `<button type="button" data-verdict="${k}" aria-pressed="${state.verdict === k}">${n} ${c}</button>`).join('');
    const list = rows.filter(x => !state.verdict || x.verdict.key === state.verdict);
    $('table').innerHTML = V.table(list, state.level, { more: state.more, platform: state.platform, multi: b.active.length > 1, tracked: b.sourced > 0, filtered: !!state.verdict });
    const cover = rows.reduce((t, x) => t + Number(x.cost), 0) / (b.now.cost || 1);
    $('table-note').textContent = state.level === 'search_term' ? `Google 出于隐私只公开一部分搜索。这里看得到的占总花费 ${Math.round(cover * 100)}%，其余 Google 不给看。` + (list.length > 60 ? ' 只列花费最高的 60 个。' : '') : state.level === 'keyword' && rows.some(x => x.rest) ? '「没有对应广告词」是 Google 按你的网页内容自动匹配的搜索。' : '';
    if (!b.sourced && state.level !== 'search_term') $('table-note').textContent += '「真实客户」显示 — 是因为还没有客户登记来源码，不是没有客户。';
  }
  function drawCharts() {
    const box = $('charts'); box.innerHTML = V.charts(board, Math.max(340, Math.min(1100, box.clientWidth || 960)));
    const tip = box.querySelector('.ads-tip'); if (!tip) return;
    const show = e => { const h = e.target.closest?.('.hit'); if (!h) { tip.hidden = true; return; } const r = h.getBoundingClientRect(), o = box.getBoundingClientRect(); tip.textContent = h.getAttribute('aria-label'); tip.hidden = false;
      tip.style.left = Math.max(0, Math.min(o.width - tip.offsetWidth, r.left - o.left + r.width / 2 - tip.offsetWidth / 2)) + 'px'; tip.style.top = r.top - o.top - tip.offsetHeight + 14 + 'px'; };
    box.onpointermove = show; box.onfocusin = show; box.onpointerleave = box.onfocusout = () => { tip.hidden = true; };
  }
  function changeList() {
    const list = board.changes.filter(c => c.day >= board.from), platforms = Object.entries(V.PLATFORMS);
    return `<h3>改动记录</h3>${list.length ? `<ul class="ads-changes">${list.slice(0, 30).map(c => `<li><time>${V.md(c.day)}</time><span>${esc(c.summary)}</span>${c.origin === 'manual' ? `<button type="button" class="ads-link" data-drop-change="${esc(c.id)}">删除</button>` : ''}</li>`).join('')}</ul>` : '<p class="ads-note">这段时间没有记录到改动。</p>'}
    <form id="change-form" class="ads-form"><label>日期<input type="date" id="change-day" value="${board.to}" required></label><label>平台<select id="change-platform">${platforms.map(([k, n]) => `<option value="${k}">${n}</option>`).join('')}</select></label><label class="grow">改了什么<input id="change-text" maxlength="300" required placeholder="例如：橱柜广告换新标题"></label><button type="submit" class="secondary">记一笔改动</button></form>`;
  }
  function source(l) {
    if (!l.platform) return '未知来源';
    const where = [V.PLATFORMS[l.platform], l.campaign, l.adgroup, l.keyword].filter(Boolean).join(' · ');
    return where + (l.code ? (l.mapped || l.campaign ? '' : '（广告词要等明天同步后才查得到）') : '（客户自己说的）');
  }
  function renderLeads() {
    const list = board.leads; if (!$('lead-day').value) $('lead-day').value = today();
    $('lead-list').innerHTML = list.length ? `<div class="ads-scroll"><table class="ads-table"><thead><tr><th scope="col">客户</th><th scope="col">从哪个广告来</th><th scope="col">进度</th><th scope="col">成交金额</th><th scope="col"></th></tr></thead><tbody>${list.map(l => `<tr><th scope="row"><b>${esc(l.name)}</b><small>${V.md(l.day)}${l.code ? ' · HZ-' + esc(l.code) : ''}</small></th><td>${esc(source(l))}</td><td><select data-stage="${esc(l.id)}" aria-label="${esc(l.name)} 的进度">${Object.entries(V.STAGE).map(([k, n]) => `<option value="${k}" ${k === l.stage ? 'selected' : ''}>${n}</option>`).join('')}</select></td><td>${l.stage === 'won' ? `<label class="ads-amount">${V.MONEY[l.currency] || esc(l.currency)}<input type="number" min="0" step="0.01" data-amount="${esc(l.id)}" value="${l.amount ?? ''}" aria-label="${esc(l.name)} 的成交金额"></label>` : '—'}</td><td><button type="button" class="ads-link" data-drop-lead="${esc(l.id)}">删除</button></td></tr>`).join('')}</tbody></table></div>` : '<p class="ads-empty">这段时间还没有登记客户。</p>';
  }
  function renderSources() {
    const p = Object.fromEntries(data.platforms.map(x => [x.platform, x])), g = p.google, codes = (data.codes || []);
    const rule = x => `<form class="ads-form ads-rule" data-rule="${x.platform}"><label>有用：每次不超过<input type="number" min="1" step="1" name="win" value="${x.rule?.win ?? ''}" required></label><label>该停：每次超过<input type="number" min="1" step="1" name="stop" value="${x.rule?.stop ?? ''}" required></label><label>没转化时最多花<input type="number" min="1" step="1" name="max" value="${x.rule?.max ?? ''}" required></label><button type="submit" class="secondary">保存标准（${esc(x.currency)}）</button></form>`;
    const errors = x => (x.last_errors || []).length ? `<ul class="ads-errors">${x.last_errors.slice(0, 8).map(e => `<li>${esc(e)}</li>`).join('')}</ul>` : '';
    const block = (x, name, status, body) => `<article class="ads-source"><h3>${name}<span class="${x.first_day ? 'on' : ''}">${status}</span></h3>${body}</article>`;
    $('source-list').innerHTML =
      block(g, 'Google Ads', g.first_day ? '已接入' : '等第一次同步', `<p>「转化」= 有人在官网按了 WhatsApp 按钮。数据由 Google Ads 里的每日脚本送来，不用开电脑。</p>${errors(g)}<div class="actions"><button type="button" id="google-token" class="${g.has_token ? 'secondary' : ''}">${g.has_token ? '更换密钥并重新复制脚本' : '复制每日同步脚本'}</button></div><p class="ads-note" id="token-note">${g.has_token ? '更换后旧脚本会立刻停用，要把新脚本重新贴进 Google Ads。' : '点一下会生成密钥并复制整段脚本，贴进 Google Ads 的「脚本」页就行。'}</p>${rule(g)}`) +
      block(p.meta, 'Facebook', p.meta.first_day ? '已接入' : '未接入', `<p>开投时先给每条广告定一个来源码，写进广告的 WhatsApp 预设文字，例如 [HZ-FB01]。客户一发消息就知道来自哪条广告。</p>${codeForm(codes)}${rule(p.meta)}`) +
      block(p.xhs, '小红书', p.xhs.first_day ? '已接入' : '未接入', `<p>还没有投放。官方数据接口要先有投放账户，再由小红书销售发起审批。来源码的做法和 Facebook 一样。</p>`);
  }
  const codeForm = codes => `<form id="code-form" class="ads-form"><label>平台<select id="code-platform"><option value="meta">Facebook</option><option value="xhs">小红书</option></select></label><label>来源码<input id="code-text" maxlength="10" required placeholder="FB01"></label><label>广告系列<input id="code-campaign" maxlength="200" placeholder="例如：全屋装修"></label><label class="grow">广告名字<input id="code-ad" maxlength="300" required placeholder="例如：奶油风视频 A"></label><button type="submit" class="secondary">登记来源码</button></form>` +
    (codes.length ? `<ul class="ads-changes">${codes.map(c => `<li><time>[HZ-${esc(c.code)}]</time><span>${esc([V.PLATFORMS[c.platform], c.campaign, c.ad].filter(Boolean).join(' · '))}</span></li>`).join('')}</ul>` : '');

  async function load() {
    const { data: d, error } = await sb.rpc('ads_report', { p_from: state.from, p_to: state.to });
    if (error) throw new Error(/ads_report|schema cache/.test(error.message) ? '广告看板的数据库还没装好，请联系管理员。' : error.message);
    data = d; render(); $('board').hidden = false; drawIfReady(); message('');
  }
  const drawIfReady = () => { if (board?.active.length) drawCharts(); };
  const range = days => { state.to = V.shift(today(), -1); state.from = V.shift(state.to, 1 - days); };
  const guard = fn => async e => { try { await fn(e); } catch (err) { message(err.message || '操作失败，请再试一次。', true); } };
  const check = r => { if (r.error) throw new Error(r.error.message); return r.data; };
  const codeOf = s => { const t = s.trim().toUpperCase(); if (!t) return null; const m = t.match(/HZ-([A-Z0-9]{3,10})/) || t.match(/^([A-Z0-9]{3,10})$/); if (!m) throw new Error('来源码看起来不对。它像 HZ-7K2QF3。'); return m[1]; };

  document.addEventListener('click', guard(async e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.platform) { state.platform = b.dataset.platform; state.verdict = ''; render(); }
    else if (b.dataset.days) { range(Number(b.dataset.days)); press('periods', 'days', b.dataset.days); await load(); }
    else if (b.dataset.level) { state.level = b.dataset.level; state.verdict = ''; press('levels', 'level', state.level); renderTable(); }
    else if ('verdict' in b.dataset) { state.verdict = b.dataset.verdict; renderTable(); }
    else if (b.dataset.dropLead) { if (!confirm('删除这位客户的登记？')) return; check(await sb.from('ads_leads').delete().eq('id', b.dataset.dropLead)); await load(); }
    else if (b.dataset.dropChange) { check(await sb.from('ads_changes').delete().eq('id', b.dataset.dropChange)); await load(); }
    else if (b.id === 'google-token') await copyScript(b);
  }));
  async function copyScript(b) {
    if (data.platforms.find(p => p.platform === 'google').has_token && !confirm('更换后，Google Ads 里现在的脚本会停用，要重新贴一次。确定？')) return;
    b.disabled = true;
    try {
      const res = await fetch('ads/google-ads-script.js?v=ads-20261224'); if (!res.ok) throw new Error('脚本读不到，请刷新再试。');
      const token = check(await sb.rpc('ads_new_token', { p_platform: 'google' }));
      const text = (await res.text()).replace('__URL__', URL_BASE).replace('__KEY__', KEY).replace('__TOKEN__', token);
      try { await navigator.clipboard.writeText(text); $('token-note').textContent = '已复制。贴进 Google Ads → 工具 → 批量操作 → 脚本，授权后先运行一次，再设为每天运行。'; }
      catch { const t = document.createElement('textarea'); t.className = 'ads-script'; t.readOnly = true; t.value = text; $('token-note').replaceChildren('浏览器不让自动复制，请全选下面的内容复制：', t); t.select(); }
    } finally { b.disabled = false; }
  }
  document.addEventListener('submit', guard(async e => {
    e.preventDefault(); const f = e.target;
    if (f.id === 'lead-form') {
      const code = codeOf($('lead-code').value), r = await sb.from('ads_leads').insert({ name: $('lead-name').value.trim(), day: $('lead-day').value, code, platform: code ? null : $('lead-platform').value || null });
      if (r.error) throw new Error(r.error.code === '23503' ? '找不到这个来源码。请核对客户消息里的 [HZ-…]，或留空来源码、只选平台。' : r.error.message);
      f.reset(); $('lead-day').value = today(); await load(); message('已登记。');
    } else if (f.id === 'change-form') { check(await sb.from('ads_changes').insert({ day: $('change-day').value, platform: $('change-platform').value, summary: $('change-text').value.trim() })); await load(); }
    else if (f.id === 'code-form') { check(await sb.rpc('ads_code_add', { p_platform: $('code-platform').value, p_code: codeOf($('code-text').value), p_campaign: $('code-campaign').value, p_ad: $('code-ad').value })); await load(); message('来源码已登记，记得写进广告的预设文字。'); }
    else if (f.dataset.rule) { const v = n => Number(f.elements[n].value); check(await sb.rpc('ads_rule_save', { p_platform: f.dataset.rule, p_win: v('win'), p_stop: v('stop'), p_max: v('max') })); await load(); message('标准已保存。'); }
  }));
  document.addEventListener('change', guard(async e => {
    const t = e.target;
    if (t.id === 'more') { state.more = t.checked; renderTable(); }
    else if (t.id === 'from' || t.id === 'to') { if (!$('from').value || !$('to').value) return; if ($('to').value < $('from').value) { message('结束日期要在开始日期之后。', true); return; } state.from = $('from').value; state.to = $('to').value; press('periods', 'days', ''); await load(); }
    else if (t.dataset.stage) { check(await sb.from('ads_leads').update({ stage: t.value }).eq('id', t.dataset.stage)); await load(); }
    else if (t.dataset.amount) { check(await sb.from('ads_leads').update({ amount: t.value === '' ? null : Number(t.value) }).eq('id', t.dataset.amount)); await load(); }
  }));
  let resize; addEventListener('resize', () => { clearTimeout(resize); resize = setTimeout(drawIfReady, 150); });

  (async () => { try {
    if (!window.supabase) throw new Error('登录组件加载失败，请刷新或检查网络');
    sb = supabase.createClient(URL_BASE, KEY);
    const { data: { session }, error } = await sb.auth.getSession(); if (error) throw error;
    if (!session) { location.replace('login.html?next=ads.html'); return; }
    const me = await sb.rpc('get_my_profile'); if (me.error || !me.data) throw new Error('无法读取员工身份');
    if (me.data.active === false || !['general_manager', 'admin', 'superadmin'].includes(me.data.role)) throw new Error('广告看板仅限总经理和管理员查看。');
    range(14); await load();
  } catch (err) { message(err.message || '广告看板暂时读不到。', true); } })();
})();

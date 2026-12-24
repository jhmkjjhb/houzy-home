'use strict';
(() => {
  if (typeof document === 'undefined' || !document.getElementById('board')) return;
  const V = window.AdsView, P = window.AdsPro, $ = id => document.getElementById(id), esc = V.esc;
  const URL_BASE = 'https://csabbxiijzghooppayae.supabase.co', KEY = 'sb_publishable__9KY2RRSxb1excfVxBTH_Q_5HtFWxmH';
  const state = { tab: 'boss', days: 7, platform: 'all', from: '', to: '', level: 'keyword', verdict: '', sort: 'cost', desc: true, groups: [], find: '', campaign: null, adgroup: null, size: 1, heat: 'conversions', plan: {}, moreActs: false };
  // 店长、区域经理只能看；数据库也是这样挡的，这里只是把用不了的按钮收起来
  const LEVEL = { store_manager: 2, regional_manager: 3, general_manager: 4, admin: 4, superadmin: 5 };
  let sb, data, board, level = 0;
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
    $('freshness').textContent = synced.length ? synced.join('；') + '。最近两三天的 WhatsApp 点击，Google 之后还可能补上。' : '目标：花最少的钱，找更多的客户。';
    const empty = !b.active.length;
    $('alerts').innerHTML = V.alerts(b).map(a => `<p class="ads-alert">${esc(a)}</p>`).join('') + (empty && !['leads', 'sources'].includes(state.tab) ? `<p class="ads-empty">${state.platform === 'all' ? '还没有广告数据。请在「平台与数据」接上 Google Ads。' : any.some(p => p.platform === state.platform) ? '这段时间没有投放。' : `${V.PLATFORMS[state.platform]} 还没有接入，所以这里没有数字。怎么接见「平台与数据」。`}</p>` : '');
    $('board').dataset.tab = state.tab;
    document.querySelectorAll('[data-view]').forEach(v => { v.hidden = v.dataset.view !== state.tab || (empty && !['leads', 'sources'].includes(state.tab)); });
    document.querySelectorAll('.ads-tabs [data-tab], .ads-toc [data-tab]').forEach(t => { const on = t.dataset.tab === state.tab; t.toggleAttribute('aria-current', on); if (on) t.setAttribute('aria-current', 'page'); });
    document.querySelectorAll('[data-span]').forEach(n => { n.textContent = P.spanNote(b, n.dataset.span); });
    if (!empty || ['leads', 'sources'].includes(state.tab)) VIEWS[state.tab]();
  }
  const width = id => Math.max(330, Math.min(1100, $(id).clientWidth || 960));
  const VIEWS = {
    boss() { $('boss').innerHTML = P.bossView(board, state.days === 30 ? 30 : 7); },
    today() {
      const b = board, one = b.active.length === 1 ? b.active[0] : null, r = one && b.rule(one), m = v => V.money(v, b.currency);
      $('rule-line').textContent = r ? `你的标准：每次 WhatsApp 点击 ${m(r.win)} 以内有用；${m(r.win)} 到 ${m(r.stop)} 再跑一周；超过 ${m(r.stop)}，或花满 ${m(r.max)} 还没有就停。` : one ? '还没定标准，先不下结论。请到「平台与数据」里填。' : '请在上面选一个平台分开看。';
      $('kpis').innerHTML = V.kpis(b); $('actions').innerHTML = P.actionList(b, state.moreActs); $('pacing').innerHTML = P.pacingView(b); $('why').innerHTML = P.whyView(b); $('funnel-steps').innerHTML = V.funnel(b); drawCharts();
    },
    detail() { renderTable(); },
    terms() {
      const b = board, rows = b.rows('search_term'); $('negatives').innerHTML = P.negativeBox(b); $('terms').innerHTML = P.termView(b, state.size); press('sizes', 'size', state.size);
      $('terms-note').textContent = `Google 出于隐私只公开一部分搜索，这里看得到的占总花费 ${Math.round(V.sum(rows, 'cost') / (b.now.cost || 1) * 100)}%。一个搜索含几个字，花费会算进每个字，所以加起来会超过总数。`;
    },
    segments() {
      $('heats').innerHTML = Object.entries(P.HEAT).map(([k, n]) => `<button type="button" data-heat="${k}" aria-pressed="${state.heat === k}">${n}</button>`).join('');
      $('heat').innerHTML = P.heat(board, state.heat);
      $('parts').innerHTML = P.bars(board, 'device', '设备') + P.bars(board, 'geo', '地区') + P.bars(board, 'age', '年龄') + P.bars(board, 'gender', '性别');
    },
    creative() { $('ads-list').innerHTML = P.adView(board); $('pages').innerHTML = P.pageView(board); $('quality').innerHTML = P.qualityView(board); },
    compete() {
      const s = board.shareSpan; $('share').innerHTML = P.shareView(board); $('auction').innerHTML = P.auctionView(board);
      $('share-note').textContent = '输在排名：要改文案、页面或出价。预算用完：加预算才有用。' + (s ? `这一块的数据是 ${V.md(s.from)} 到 ${V.md(s.to)}。` : '');
    },
    leads() { const r = Number($('rate').value) || 0; $('payback').innerHTML = P.paybackView(board, r); $('lead-sources').innerHTML = P.sourceView(board); renderLeads(); },
    changes() { $('change-box').innerHTML = data.can_edit ? changeForm() : ''; $('impacts').innerHTML = P.impactView(board); },
    plan() { $('plan').innerHTML = P.planView(board, state.plan); },
    sources() { $('platform-table').innerHTML = P.platformView(board); renderSources(); }
  };
  function renderTable() {
    const b = board, { all } = P.detailRows(b, state), cur = b.currency;
    press('levels', 'level', state.level);
    $('crumbs').innerHTML = state.campaign ? `<button type="button" class="ads-link" data-up="all">全部</button> › ${state.adgroup ? `<button type="button" class="ads-link" data-up="campaign">${esc(state.campaign.name)}</button> › <b>${esc(state.adgroup.name)}</b>` : `<b>${esc(state.campaign.name)}</b>`}` : '点广告系列或广告组的名字，可以往下看里面的词。';
    $('spend-bar').innerHTML = V.spendBar(all, cur); $('bubble').innerHTML = P.bubble(b, state, width('bubble')); tips('bubble');
    const count = k => all.filter(x => x.verdict.key === k).length;
    $('verdicts').innerHTML = [['', '全部', all.length], ...Object.entries(V.VERDICT).map(([k, n]) => [k, n, count(k)])].filter(x => x[2]).map(([k, n, c]) => `<button type="button" data-verdict="${k}" aria-pressed="${state.verdict === k}">${n} ${c}</button>`).join('');
    $('columns').innerHTML = '<span>多看几列</span>' + Object.entries(P.GROUPS).map(([k, n]) => `<label class="ads-check"><input type="checkbox" data-group="${k}" ${state.groups.includes(k) ? 'checked' : ''}> ${n}</label>`).join('');
    drawTable();
  }
  function drawTable() {
    const b = board, { all, list } = P.detailRows(b, state);
    $('table').innerHTML = P.grid(b, state);
    const cover = V.sum(all, 'cost') / (b.now.cost || 1);
    $('table-note').textContent = [state.level === 'search_term' ? `Google 出于隐私只公开一部分搜索，这里看得到的占总花费 ${Math.round(cover * 100)}%。` : all.some(x => x.rest) ? '「没有对应广告词」是 Google 按你的网页内容自动匹配的搜索。' : '', list.length > 80 ? '只列前 80 行，导出可以看全部。' : '', state.groups.includes('lead') && !b.sourced ? '「真实客户」显示 — 是因为还没有客户登记来源码，不是没有客户。' : '', state.groups.includes('share') && b.shareSpan ? `份额是 ${V.md(b.shareSpan.from)} 到 ${V.md(b.shareSpan.to)} 的数据。` : ''].join('');
  }
  function tips(id) {
    const box = $(id), tip = box.querySelector('.ads-tip'); if (!tip) return;
    const show = e => { const h = e.target.closest?.('.hit'); if (!h) { tip.hidden = true; return; } const r = h.getBoundingClientRect(), o = box.getBoundingClientRect(); tip.textContent = h.getAttribute('aria-label'); tip.hidden = false;
      tip.style.left = Math.max(0, Math.min(o.width - tip.offsetWidth, r.left - o.left + r.width / 2 - tip.offsetWidth / 2)) + 'px'; tip.style.top = Math.max(0, r.top - o.top - tip.offsetHeight + 4) + 'px'; };
    box.onpointermove = show; box.onfocusin = show; box.onpointerleave = box.onfocusout = () => { tip.hidden = true; };
  }
  function drawCharts() { $('charts').innerHTML = V.charts(board, width('charts')); tips('charts'); }
  function changeForm() {
    const names = [...new Set(board.live.map(x => x.campaign))];
    return `<form id="change-form" class="ads-form"><label>日期<input type="date" id="change-day" value="${today()}" required></label><label>平台<select id="change-platform">${Object.entries(V.PLATFORMS).map(([k, n]) => `<option value="${k}">${n}</option>`).join('')}</select></label><label>改的是<select id="change-campaign"><option value="">整个账户</option>${names.map(n => `<option>${esc(n)}</option>`).join('')}</select></label><label class="grow">改了什么<input id="change-text" maxlength="300" required placeholder="例如：橱柜广告换新标题"></label><button type="submit" class="secondary">记一笔改动</button></form>`;
  }
  function source(l) {
    if (!l.platform) return '未知来源';
    const where = [V.PLATFORMS[l.platform], l.campaign, l.adgroup, l.keyword].filter(Boolean).join(' · ');
    return where + (l.code ? (l.mapped || l.campaign ? '' : '（广告词要等明天同步后才查得到）') : '（客户自己说的）');
  }
  function renderLeads() {
    const list = board.leads; if (!$('lead-day').value) $('lead-day').value = today();
    $('lead-list').innerHTML = list.length ? `<div class="ads-scroll"><table class="ads-table"><thead><tr><th scope="col">客户</th><th scope="col">从哪个广告来</th><th scope="col">进度</th><th scope="col">报价或成交金额</th><th scope="col"></th></tr></thead><tbody>${list.map(l => `<tr><th scope="row"><b>${esc(l.name)}</b><small>${V.md(l.day)}${l.code ? ' · HZ-' + esc(l.code) : ''}</small></th><td>${esc(source(l))}</td><td><select data-stage="${esc(l.id)}" aria-label="${esc(l.name)} 的进度">${Object.entries(V.STAGE).map(([k, n]) => `<option value="${k}" ${k === l.stage ? 'selected' : ''}>${n}</option>`).join('')}</select></td><td>${['quoted', 'won'].includes(l.stage) ? `<label class="ads-amount">${V.MONEY[l.currency] || esc(l.currency)}<input type="number" min="0" step="0.01" data-amount="${esc(l.id)}" value="${l.amount ?? ''}" aria-label="${esc(l.name)} 的金额"></label>` : '—'}</td><td><button type="button" class="ads-link" data-drop-lead="${esc(l.id)}">删除</button></td></tr>`).join('')}</tbody></table></div>` : '<p class="ads-empty">这段时间还没有登记客户。</p>';
  }
  function renderSources() {
    const p = Object.fromEntries(data.platforms.map(x => [x.platform, x])), g = p.google, codes = (data.codes || []);
    const rule = x => !data.can_edit ? `<p>${x.rule ? `判断标准：每次 ${V.money(x.rule.win, x.currency)} 以内有用，超过 ${V.money(x.rule.stop, x.currency)} 或花满 ${V.money(x.rule.max, x.currency)} 还没有就停。` : '还没定判断标准。'}</p>` : `<form class="ads-form ads-rule" data-rule="${x.platform}"><label>有用：每次不超过<input type="number" min="1" step="1" name="win" value="${x.rule?.win ?? ''}" required></label><label>该停：每次超过<input type="number" min="1" step="1" name="stop" value="${x.rule?.stop ?? ''}" required></label><label>没转化时最多花<input type="number" min="1" step="1" name="max" value="${x.rule?.max ?? ''}" required></label><button type="submit" class="secondary">保存标准（${esc(x.currency)}）</button></form>`;
    const errors = x => (x.last_errors || []).length ? `<ul class="ads-errors">${x.last_errors.slice(0, 8).map(e => `<li>${esc(e)}</li>`).join('')}</ul>` : '';
    const block = (x, name, status, body) => `<article class="ads-source"><h3>${name}<span class="${x.first_day ? 'on' : ''}">${status}</span></h3>${body}</article>`;
    $('source-list').innerHTML =
      block(g, 'Google Ads', g.first_day ? '已接入' : '等第一次同步', `<p>「转化」= 有人在官网按了 WhatsApp 按钮。数据由 Google Ads 里的每日脚本送来，不用开电脑。</p>${errors(g)}${!data.can_edit ? '' : `<div class="actions"><button type="button" id="google-token" class="${g.has_token ? 'secondary' : ''}">${g.has_token ? '更换密钥并重新复制脚本' : '复制每日同步脚本'}</button></div><p class="ads-note" id="token-note">${g.has_token ? '更换后旧脚本会立刻停用，要把新脚本重新贴进 Google Ads。' : '点一下会生成密钥并复制整段脚本，贴进 Google Ads 的「脚本」页就行。'}</p>`}${rule(g)}`) +
      block(p.meta, 'Facebook', p.meta.first_day ? '已接入' : '未接入', `<p>开投时先给每条广告定一个来源码，写进广告的 WhatsApp 预设文字，例如 [HZ-FB01]。客户一发消息就知道来自哪条广告。</p>${codeForm(codes)}${rule(p.meta)}`) +
      block(p.xhs, '小红书', p.xhs.first_day ? '已接入' : '未接入', `<p>还没有投放。官方数据接口要先有投放账户，再由小红书销售发起审批。来源码的做法和 Facebook 一样。</p>`);
  }
  const codeForm = codes => (!data.can_edit ? '' : `<form id="code-form" class="ads-form"><label>平台<select id="code-platform"><option value="meta">Facebook</option><option value="xhs">小红书</option></select></label><label>来源码<input id="code-text" maxlength="10" required placeholder="FB01"></label><label>广告系列<input id="code-campaign" maxlength="200" placeholder="例如：全屋装修"></label><label class="grow">广告名字<input id="code-ad" maxlength="300" required placeholder="例如：奶油风视频 A"></label><button type="submit" class="secondary">登记来源码</button></form>`) +
    (codes.length ? `<ul class="ads-changes">${codes.map(c => `<li><time>[HZ-${esc(c.code)}]</time><span>${esc([V.PLATFORMS[c.platform], c.campaign, c.ad].filter(Boolean).join(' · '))}</span></li>`).join('')}</ul>` : '');

  async function load() {
    const { data: d, error } = await sb.rpc('ads_report', { p_from: state.from, p_to: state.to });
    if (error) throw new Error(/ads_report|schema cache/.test(error.message) ? '广告看板的数据库还没装好，请联系管理员。' : error.message);
    data = { ...d, can_edit: level >= 4 && d.can_edit !== false }; $('board').hidden = false; $('view-only').hidden = data.can_edit;
    document.querySelectorAll('[data-tab="leads"]').forEach(x => { x.hidden = !data.can_edit; });
    if (!data.can_edit && state.tab === 'leads') state.tab = 'boss';
    render(); message('');
  }
  const drawIfReady = () => { if (!board?.active.length) return; if (state.tab === 'today') drawCharts(); else if (state.tab === 'detail') renderTable(); };
  const range = days => { state.days = days; press('periods', 'days', days); state.to = V.shift(today(), -1); state.from = V.shift(state.to, 1 - days); };
  const guard = fn => async e => { try { await fn(e); } catch (err) { message(err.message || '操作失败，请再试一次。', true); } };
  const check = r => { if (r.error) throw new Error(r.error.message); return r.data; };
  const codeOf = s => { const t = s.trim().toUpperCase(); if (!t) return null; const m = t.match(/HZ-([A-Z0-9]{3,10})/) || t.match(/^([A-Z0-9]{3,10})$/); if (!m) throw new Error('来源码看起来不对。它像 HZ-7K2QF3。'); return m[1]; };

  document.addEventListener('click', guard(async e => {
    const b = e.target.closest('button, a[data-tab]'); if (!b) return;
    const d = b.dataset, to = level => { state.level = level; state.verdict = ''; renderTable(); };
    if (d.tab) { e.preventDefault(); await go(d.tab); }
    else if (d.platform) { Object.assign(state, { platform: d.platform, verdict: '', campaign: null, adgroup: null }); render(); }
    else if (d.days) { range(Number(d.days)); await load(); }
    else if (d.level) { if (d.level === 'campaign') state.campaign = state.adgroup = null; if (d.level === 'adgroup') state.adgroup = null; to(d.level); }
    else if (d.drill) { state[d.drill] = { id: d.id, name: d.name }; to(P.NEXT[d.drill]); }
    else if (d.up) { state.adgroup = null; if (d.up === 'all') state.campaign = null; to(d.up === 'all' ? 'campaign' : 'adgroup'); }
    else if (d.sort) { state.desc = state.sort === d.sort ? !state.desc : true; state.sort = d.sort; drawTable(); }
    else if ('verdict' in d) { state.verdict = d.verdict; renderTable(); }
    else if (d.size) { state.size = Number(d.size); VIEWS.terms(); }
    else if (d.heat) { state.heat = d.heat; VIEWS.segments(); }
    else if (b.id === 'more-acts') { state.moreActs = true; VIEWS.today(); }
    else if (b.id === 'export') save();
    else if (b.id === 'copy-neg') await copyNegatives();
    else if (d.todo) { check(await sb.from('ads_todo').upsert({ key: d.key, state: d.todo, until: V.shift(today(), 14) })); if (d.todo === 'done') check(await sb.from('ads_changes').insert({ day: today(), platform: d.key.split(':')[0], summary: ('照建议处理：' + d.title).slice(0, 300) })); await load(); }
    else if (b.dataset.dropLead) { if (!confirm('删除这位客户的登记？')) return; check(await sb.from('ads_leads').delete().eq('id', b.dataset.dropLead)); await load(); }
    else if (b.dataset.dropChange) { check(await sb.from('ads_changes').delete().eq('id', b.dataset.dropChange)); await load(); }
    else if (b.id === 'google-token') await copyScript(b);
  }));
  async function go(tab, push = true) { if (!P.TAB[tab] || (tab === 'leads' && !data?.can_edit)) return; state.tab = tab; const reload = tab === 'boss' && ![7, 30].includes(state.days); if (push) try { history.replaceState(null, '', '#' + tab); } catch { /* 地址改不了也照样切换 */ } if (reload) { range(7); await load(); } else render(); if (push) $('platforms').scrollIntoView({ block: 'nearest' }); document.querySelector('.ads-tabs [aria-current]')?.scrollIntoView({ block: 'nearest', inline: 'center' }); }
  addEventListener('hashchange', () => { if (board) go(location.hash.slice(1), false); });
  function save() {
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([P.csv(board, state)], { type: 'text/csv' })); a.download = `HOUZY 广告 ${V.LEVELS[state.level]} ${state.from} 到 ${state.to}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }
  async function copyNegatives() {
    const words = [...document.querySelectorAll('[data-neg]:checked')].map(x => x.dataset.neg), note = $('copy-note'); if (!words.length) { note.textContent = '先勾选要否掉的字。'; return; }
    try { await navigator.clipboard.writeText(words.join('\n')); note.textContent = `已复制 ${words.length} 个字，贴进 Google Ads 的「否定关键字」。`; }
    catch { const t = document.createElement('textarea'); t.className = 'ads-script'; t.readOnly = true; t.value = words.join('\n'); note.replaceChildren('浏览器不让自动复制，请选中下面的内容复制：', t); t.select(); }
  }
  async function copyScript(b) {
    if (data.platforms.find(p => p.platform === 'google').has_token && !confirm('更换后，Google Ads 里现在的脚本会停用，要重新贴一次。确定？')) return;
    b.disabled = true;
    try {
      const res = await fetch('ads/google-ads-script.js?v=ads-20261224s'); if (!res.ok) throw new Error('脚本读不到，请刷新再试。');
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
    } else if (f.id === 'change-form') { check(await sb.from('ads_changes').insert({ day: $('change-day').value, platform: $('change-platform').value, campaign: $('change-campaign').value || null, summary: $('change-text').value.trim() })); await load(); }
    else if (f.id === 'code-form') { check(await sb.rpc('ads_code_add', { p_platform: $('code-platform').value, p_code: codeOf($('code-text').value), p_campaign: $('code-campaign').value, p_ad: $('code-ad').value })); await load(); message('来源码已登记，记得写进广告的预设文字。'); }
    else if (f.dataset.rule) { const v = n => Number(f.elements[n].value); check(await sb.rpc('ads_rule_save', { p_platform: f.dataset.rule, p_win: v('win'), p_stop: v('stop'), p_max: v('max') })); await load(); message('标准已保存。'); }
  }));
  document.addEventListener('change', guard(async e => {
    const t = e.target;
    if (t.dataset.group) { state.groups = t.checked ? [...state.groups, t.dataset.group] : state.groups.filter(g => g !== t.dataset.group); drawTable(); }
    else if (t.dataset.plan) { state.plan[t.dataset.plan] = Math.max(0, Number(t.value) || 0); VIEWS.plan(); }
    else if (t.id === 'rate') { try { localStorage.setItem('houzy-ads-rate', t.value); } catch { /* 不记也能用 */ } VIEWS.leads(); }
    else if (t.id === 'from' || t.id === 'to') { if (!$('from').value || !$('to').value) return; if ($('to').value < $('from').value) { message('结束日期要在开始日期之后。', true); return; } state.from = $('from').value; state.to = $('to').value; state.days = 0; press('periods', 'days', ''); await load(); }
    else if (t.dataset.stage) { check(await sb.from('ads_leads').update({ stage: t.value }).eq('id', t.dataset.stage)); await load(); }
    else if (t.dataset.amount) { check(await sb.from('ads_leads').update({ amount: t.value === '' ? null : Number(t.value) }).eq('id', t.dataset.amount)); await load(); }
  }));
  $('find').addEventListener('input', e => { state.find = e.target.value.trim(); drawTable(); });
  try { $('rate').value = localStorage.getItem('houzy-ads-rate') || ''; } catch { /* 同上 */ }
  let resize; addEventListener('resize', () => { clearTimeout(resize); resize = setTimeout(drawIfReady, 150); });

  (async () => { try {
    if (!window.supabase) throw new Error('登录组件加载失败，请刷新或检查网络');
    sb = supabase.createClient(URL_BASE, KEY);
    const { data: { session }, error } = await sb.auth.getSession(); if (error) throw error;
    if (!session) { location.replace('login.html?next=ads.html'); return; }
    const me = await sb.rpc('get_my_profile'); if (me.error || !me.data) throw new Error('无法读取员工身份');
    level = me.data.active === false ? 0 : LEVEL[me.data.role] || 0;
    if (level < 2) throw new Error('广告看板仅限店长以上查看。');
    if (P.TAB[location.hash.slice(1)]) state.tab = location.hash.slice(1); range(7); await load();
  } catch (err) { message(err.message || '广告看板暂时读不到。', true); } })();
})();

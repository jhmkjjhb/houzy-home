'use strict';
// 广告看板的计算和画面（不碰网络，测试见 tests/ads-view.cjs）。app.js 负责登录、读数据和按钮。
window.AdsView = (() => {
  const PLATFORMS = { google: 'Google', meta: 'Facebook', xhs: '小红书' };
  const MONEY = { CNY: '¥', MYR: 'RM', SGD: 'S$' };
  const LEVELS = { keyword: '广告词', adgroup: '广告组', campaign: '广告系列', search_term: '客户搜的字' };
  const VERDICT = { good: '有用', watch: '再观察', stop: '该停', few: '数据太少', none: '未定标准' };
  const STAGE = { inquiry: '询盘', visited: '到店或量尺', quoted: '已报价', won: '已成交', invalid: '无效' };
  const MATCH = { EXACT: '完全匹配', PHRASE: '词组匹配', BROAD: '广泛匹配', AI_MAX: 'Google 自动匹配' };
  const THIN = 3; // 转化少于 3 次时，结论只当参考
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const num = (v, d = 0) => Number(v || 0).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
  const money = (v, cur = 'CNY', d = 0) => v == null || !isFinite(v) ? '—' : (MONEY[cur] || cur + ' ') + num(v, d);
  // Google 会把一次转化分摊给几个广告，所以会有小数；整数时不显示小数
  const conv = v => { const n = Math.round(Number(v || 0) * 10) / 10; return Number.isInteger(n) ? num(n) : num(n, 1); };
  const pct = v => v == null || !isFinite(v) ? '—' : (v * 100).toFixed(1) + '%';
  const div = (a, b) => b > 0 ? a / b : null;
  const sum = (list, k) => list.reduce((t, x) => t + Number(x[k] || 0), 0);
  const md = d => { const [, m, n] = String(d).split('-'); return Number(m) + '/' + Number(n); };
  const shift = (d, n) => { const t = new Date(d + 'T00:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };

  // 用户定的规则：每次转化 ≤win 有用；win–stop 再跑一周；>stop，或花满 max 还没有转化，就停。
  function verdict(x, rule, cur = 'CNY') {
    const cost = Number(x.cost || 0), n = Number(x.conversions || 0), m = v => money(v, cur);
    if (!rule) return { key: 'none', why: '这个平台的判断标准还没定' };
    if (n < 1) return cost >= rule.max
      ? { key: 'stop', why: `花了 ${m(cost)}，还没有带来 1 次 WhatsApp 点击` }
      : { key: 'few', why: `才花 ${m(cost)}，花满 ${m(rule.max)} 再下结论` };
    const each = cost / n, thin = n < THIN;
    const key = each <= rule.win ? 'good' : each <= rule.stop ? 'watch' : 'stop';
    const why = key === 'good' ? `每次 ${m(each)}，在 ${m(rule.win)} 以内` : key === 'watch' ? `每次 ${m(each)}，在 ${m(rule.win)} 到 ${m(rule.stop)} 之间，再跑一周` : `每次 ${m(each)}，超过 ${m(rule.stop)}`;
    return { key, thin, why: why + (thin ? `；只有 ${conv(n)} 次，先当参考` : '') };
  }
  const live = x => !x.status || !/PAUSED|REMOVED|DISAPPROVED|EXCLUDED/.test(x.status);
  const STATUS = { PAUSED: '已暂停', REMOVED: '已删除', DISAPPROVED: '被拒登', EXCLUDED: '已排除' };

  // 真实客户对到哪一行：来源码查到了广告词才算到广告词；搜索字词查不到，不硬凑
  function leadMatches(level, x, l) {
    if (l.stage === 'invalid' || l.platform !== x.platform) return false;
    const same = (id, name) => l[id] ? l[id] === x[id] : !!l[name] && l[name] === x[name];
    if (level === 'campaign') return same('campaign_id', 'campaign');
    if (level === 'adgroup') return !!l.adgroup_id && l.adgroup_id === x.adgroup_id;
    if (level === 'keyword') return !!l.keyword && l.adgroup_id === x.adgroup_id && l.keyword.toLowerCase() === String(x.name).toLowerCase();
    return false;
  }

  const label = x => x.level === 'campaign' ? x.campaign : x.level === 'adgroup' ? x.adgroup : x.name;

  function board(data, opt) {
    const pf = Object.fromEntries((data.platforms || []).map(p => [p.platform, p]));
    const pick = x => opt.platform === 'all' || x.platform === opt.platform;
    const cur = p => pf[p]?.currency || 'CNY', rule = p => pf[p]?.rule || null;
    const items = (data.items || []).filter(pick).map(x => ({ ...x }));
    const inNow = l => l.day >= data.from && l.day <= data.to;
    // 「全部」看所有登记的客户；单个平台只看对得上那个平台的
    const leadsAll = (data.leads || []).filter(l => opt.platform === 'all' || l.platform === opt.platform);
    const leads = leadsAll.filter(inNow), valid = leads.filter(l => l.stage !== 'invalid');
    const daily = (data.daily || []).filter(pick);
    const now = daily.filter(d => d.day >= data.from), before = daily.filter(d => d.day < data.from);
    const active = [...new Set(items.map(x => x.platform))];
    const currencies = [...new Set(active.map(cur))];

    function rows(level) {
      let list = items.filter(x => x.level === level || (level === 'keyword' && x.level === 'ad')); // Facebook 没有关键词，一条广告算一行
      if (level === 'keyword') list = list.concat(leftovers());
      return list.filter(x => x.cost > 0 || x.clicks > 0).map(x => {
        const own = valid.filter(l => leadMatches(level, x, l));
        return { ...x, leads: own.length, won: own.filter(l => l.stage === 'won').length, verdict: verdict(x, rule(x.platform), cur(x.platform)), currency: cur(x.platform), live: live(x) };
      }).sort((a, b) => b.cost - a.cost);
    }
    // 广告组花费减去组里各广告词的花费 = Google 自动匹配、没有对应广告词的部分
    function leftovers() {
      const keys = items.filter(x => x.level === 'keyword');
      return items.filter(x => x.level === 'adgroup').map(g => {
        const own = keys.filter(k => k.platform === g.platform && k.adgroup_id === g.adgroup_id), rest = { ...g, level: 'keyword', key: 'rest~' + g.key, name: '没有对应广告词', match: 'AI_MAX', rest: true };
        for (const f of ['impressions', 'clicks', 'cost', 'conversions', 'p_clicks', 'p_cost', 'p_conversions']) rest[f] = Math.max(0, Math.round((Number(g[f] || 0) - sum(own, f)) * 100) / 100);
        return rest;
      }).filter(x => x.cost >= 1);
    }
    const total = list => ({ impressions: sum(list, 'impressions'), clicks: sum(list, 'clicks'), cost: sum(list, 'cost'), conversions: sum(list, 'conversions') });
    return { from: data.from, to: data.to, prevFrom: data.prev_from, platform: opt.platform, pf, cur, rule, active, currencies, currency: currencies.length === 1 ? currencies[0] : null, rows, now: total(now), before: total(before), hasBefore: before.length > 0, daily,
      leads, valid, sourced: valid.filter(l => l.code && l.platform).length, won: valid.filter(l => l.stage === 'won').length, unknown: valid.filter(l => !l.platform).length,
      raw: data, allLeads: data.leads || [], items, history: (data.history || []).filter(pick), breakdown: (data.breakdown || []).filter(pick), spans: data.spans || {}, shareSpan: data.share_span || null, todo: data.todo || [], live: items.filter(x => x.level === 'campaign' && live(x)),
      changes: (data.changes || []).filter(pick), touches: data.touches || {}, days: (Date.parse(data.to) - Date.parse(data.from)) / 864e5 + 1 };
  }

  const delta = (a, b, goodDown) => {
    if (!(b > 0) || a == null) return '';
    const r = a / b - 1; if (Math.abs(r) < 0.005) return '<em>和上期一样</em>';
    const tone = goodDown == null ? '' : (r < 0) === goodDown ? 'up' : 'down';
    return `<em class="${tone}">比上期${r > 0 ? '多' : '少'} ${Math.abs(r * 100).toFixed(0)}%</em>`;
  };
  function kpis(b) {
    const n = b.now, p = b.before, c = b.currency, r = b.active.length === 1 ? b.rule(b.active[0]) : null;
    if (!c) return `<p class="ads-note ads-span">两个平台的货币不同，不能直接相加。请在上面选一个平台分开看。</p>`;
    const each = div(n.cost, n.conversions), was = div(p.cost, p.conversions), real = b.valid.length;
    const spark = f => { const d = []; for (let x = b.from; x <= b.to; x = shift(x, 1)) d.push(f(b.daily.filter(y => y.day === x))); const top = Math.max(...d, 0); if (!(top > 0) || d.length < 3) return ''; return `<svg class="ads-spark" viewBox="0 0 100 24" preserveAspectRatio="none" aria-hidden="true"><path d="${d.map((v, i) => (i ? 'L' : 'M') + (i / (d.length - 1) * 100).toFixed(1) + ' ' + (22 - v / top * 20).toFixed(1)).join('')}"/></svg>`; };
    const cell = (label, value, note, line = '') => `<div><span>${label}</span><strong>${value}</strong><small>${note}</small>${line}</div>`;
    const cvr = div(n.conversions, n.clicks), cvr0 = div(p.conversions, p.clicks);
    return cell('真实客户', real ? num(real) : '还没登记', real ? `${b.sourced} 位对得上广告，${real - b.sourced} 位还对不上` : 'WhatsApp 点击不等于客户') +
      cell('每个客户花多少', b.sourced ? money(div(n.cost, b.sourced), c) : '—', b.sourced ? (b.touches.first && b.touches.first > b.from ? `来源码 ${md(b.touches.first)} 才开始记，之前的花费也算在内` : '花费 ÷ 对得上广告的客户') : '登记客户后才算得出') +
      cell('花费', money(n.cost, c), delta(n.cost, p.cost) || '没有上期数据', spark(l => sum(l, 'cost'))) +
      cell('WhatsApp 点击', conv(n.conversions), delta(n.conversions, p.conversions, false) || '没有上期数据', spark(l => sum(l, 'conversions'))) +
      cell('每次 WhatsApp 点击', money(each, c, 2), (r ? `标准 ${money(r.win, c)} 以内；` : '') + (delta(each, was, true) || '没有上期数据')) +
      cell('进官网后点 WhatsApp', pct(cvr), delta(cvr, cvr0, false) || '没有上期数据');
  }

  function spendBar(rows, currency) {
    const all = sum(rows, 'cost'); if (!all || !currency) return '';
    const parts = ['good', 'watch', 'stop', 'few', 'none'].map(k => ({ k, v: sum(rows.filter(x => x.verdict.key === k), 'cost') })).filter(x => x.v > 0);
    return `<div class="ads-bar" role="img" aria-label="${parts.map(x => `${VERDICT[x.k]} ${money(x.v, currency)}`).join('，')}">${parts.map(x => `<i class="v-${x.k}" style="flex-grow:${x.v}"></i>`).join('')}</div>
    <div class="ads-legend">${parts.map(x => `<span><i class="v-${x.k}"></i>${VERDICT[x.k]} <b>${money(x.v, currency)}</b> ${Math.round(x.v / all * 100)}%</span>`).join('')}</div>`;
  }

  // 走势图：上面是每天花费，下面是最近 7 天滚动的每次 WhatsApp 点击费用
  function charts(b, width = 960) {
    if (!b.currency || !b.daily.length) return '<p class="ads-empty">这段时间没有每日数据。</p>';
    const cur = b.currency, days = []; for (let d = b.from; d <= b.to; d = shift(d, 1)) days.push(d);
    const at = d => b.daily.filter(x => x.day === d);
    const roll = d => { const s = shift(d, -6), w = b.daily.filter(x => x.day >= s && x.day <= d); return b.prevFrom > s ? null : sum(w, 'conversions') >= 1 ? sum(w, 'cost') / sum(w, 'conversions') : null; };
    const pts = days.map(d => ({ d, cost: sum(at(d), 'cost'), conv: sum(at(d), 'conversions'), roll: roll(d), notes: b.changes.filter(c => c.day === d) }));
    const L = 52, R = 78, W = width, slot = (W - L - R) / pts.length, x = i => L + slot * (i + .5);
    const nice = v => { const p = 10 ** Math.floor(Math.log10(v || 1)); return [1, 1.2, 1.5, 2, 3, 4, 5, 6, 8, 10].map(k => k * p).find(k => k >= v); };
    const every = Math.ceil(pts.length / (W < 560 ? 5 : 10));
    const axis = (top, h, y) => [0, .5, 1].map(f => `<line class="grid" x1="${L}" x2="${W - R}" y1="${y - h * f}" y2="${y - h * f}"/><text x="${L - 8}" y="${y - h * f + 4}" text-anchor="end">${money(top * f, cur)}</text>`).join('');
    const dates = y => pts.map((p, i) => i % every ? '' : `<text x="${x(i)}" y="${y}" text-anchor="middle">${md(p.d)}</text>`).join('');
    const hits = h => pts.map((p, i) => `<rect class="hit" data-i="${i}" x="${L + slot * i}" y="0" width="${slot}" height="${h}" tabindex="0" aria-label="${tip(p, cur)}"/>`).join('');
    const H = 190, y0 = 150, h0 = 120, top1 = nice(Math.max(...pts.map(p => p.cost), 1)), bw = Math.min(24, slot - 2);
    const bar = (p, i) => { const h = p.cost / top1 * h0; if (h < .5) return ''; const r = Math.min(4, h), X = x(i) - bw / 2, Y = y0 - h; return `<path class="bar" d="M${X} ${y0}V${Y + r}Q${X} ${Y} ${X + r} ${Y}H${X + bw - r}Q${X + bw} ${Y} ${X + bw} ${Y + r}V${y0}Z"/>`; };
    const marks = pts.map((p, i) => p.notes.length ? `<circle class="mark" cx="${x(i)}" cy="${y0 + 28}" r="4"/>` : '').join('');
    const rule = b.active.length === 1 ? b.rule(b.active[0]) : null, vals = pts.map(p => p.roll).filter(v => v != null);
    const top2 = nice(Math.max(...vals, rule ? rule.win * 1.2 : 1)), yy = v => y0 - v / top2 * h0;
    let path = '', pen = false; pts.forEach((p, i) => { if (p.roll == null) { pen = false; return; } path += (pen ? 'L' : 'M') + x(i).toFixed(1) + ' ' + yy(p.roll).toFixed(1); pen = true; });
    const last = pts.map((p, i) => ({ ...p, i })).filter(p => p.roll != null).pop();
    const near = rule && last && Math.abs(yy(last.roll) - yy(rule.win)) < 16;
    const svg = (inner, name) => `<svg viewBox="0 0 ${W} ${H}" role="group" aria-label="${name}">${inner}</svg>`;
    return `<figure class="ads-chart"><figcaption>每天花费<small>圆点 = 那天改过广告设置</small></figcaption>${svg(axis(top1, h0, y0) + pts.map(bar).join('') + dates(y0 + 16) + marks + hits(H), '每天花费')}</figure>
    <figure class="ads-chart"><figcaption>每次 WhatsApp 点击花多少<small>每一点都是截至当天的最近 7 天平均，因为单日次数太少</small></figcaption>${vals.length ? svg(axis(top2, h0, y0) + (rule ? `<line class="goal" x1="${L}" x2="${W - R}" y1="${yy(rule.win)}" y2="${yy(rule.win)}"/><text x="${W - R + 8}" y="${yy(rule.win) + (near && last.roll > rule.win ? 14 : 4)}">标准 ${money(rule.win, cur)}</text>` : '') + `<path class="line" d="${path}"/>` + `<circle class="dot" cx="${x(last.i)}" cy="${yy(last.roll)}" r="4.5"/><text class="end" x="${W - R + 8}" y="${yy(last.roll) + (near ? (last.roll > rule.win ? -4 : 16) : 4)}">${money(last.roll, cur)}</text>` + dates(y0 + 16) + hits(H), '每次 WhatsApp 点击费用') : '<p class="ads-empty">转化太少，还画不出来。</p>'}</figure>
    <div class="ads-tip" hidden></div>
    <details class="ads-daily"><summary>看每天的数字</summary><div class="ads-scroll"><table class="ads-table"><thead><tr><th scope="col">日期</th><th scope="col" class="n">花费</th><th scope="col" class="n">WhatsApp 点击</th><th scope="col" class="n">最近 7 天平均每次</th></tr></thead><tbody>${pts.slice().reverse().map(p => `<tr><th scope="row">${md(p.d)}</th><td class="n">${money(p.cost, cur, 2)}</td><td class="n">${conv(p.conv)}</td><td class="n">${money(p.roll, cur, 2)}</td></tr>`).join('')}</tbody></table></div></details>`;
  }
  const tip = (p, cur) => esc(`${md(p.d)}：花 ${money(p.cost, cur, 2)}，WhatsApp 点击 ${conv(p.conv)} 次` + (p.roll != null ? `，最近 7 天平均每次 ${money(p.roll, cur)}` : '') + (p.notes.length ? `。改动：${p.notes.map(n => n.summary).join('；')}` : ''));

  function funnel(b) {
    const n = b.now, step = (name, v, rate) => `<div><span>${name}</span><strong>${v}</strong><small>${rate || '&nbsp;'}</small></div>`;
    return step('看到广告', num(n.impressions)) + step('点广告', num(n.clicks), pct(div(n.clicks, n.impressions)) + ' 的人点了') + step('点 WhatsApp', conv(n.conversions), pct(div(n.conversions, n.clicks)) + ' 的点击') +
      step('真实客户', b.sourced ? num(b.sourced) : '—', b.sourced ? '对得上广告的' : '还没对上') + step('成交', b.sourced ? num(b.valid.filter(l => l.code && l.platform && l.stage === 'won').length) : '—', b.sourced ? '对得上广告的' : '还没对上');
  }

  function alerts(b, now = Date.now()) {
    const out = [], hours = t => (now - Date.parse(t)) / 36e5;
    for (const p of b.active) {
      const s = b.pf[p];
      if (s?.last_sync_at && hours(s.last_sync_at) > 36) out.push(`${PLATFORMS[p]} 的数据已经 ${Math.floor(hours(s.last_sync_at) / 24)} 天没更新，请到 Google Ads 的脚本页看每日同步有没有出错。`);
      if (s?.last_status === 'partial') out.push(`${PLATFORMS[p]} 上次同步有几项没读到，其他数字正常。详情在「平台与数据」。`);
    }
    return out;
  }
  return { PLATFORMS, LEVELS, VERDICT, STAGE, STATUS, MATCH, MONEY, esc, num, money, conv, pct, div, sum, md, shift, label, leadMatches, verdict, live, board, kpis, spendBar, charts, funnel, alerts };
})();

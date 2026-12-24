'use strict';
// 专业分析：今天该做什么、下钻表格、搜索词拆字、时段热力图、质量得分、竞争、改动效果、预算试算。
// 只做计算和画面，不碰网络。测试见 tests/ads-pro.cjs。
window.AdsPro = (V => {
  const { esc, num, money, conv, pct, div, sum, md, shift, label, VERDICT, PLATFORMS, STATUS, MATCH } = V;
  const q = s => `「${s}」`, tag = (k, text) => `<span class="ads-tag v-${k}">${text}</span>`, empty = t => `<p class="ads-empty">${t}</p>`;
  const each = x => div(Number(x.cost), Number(x.conversions) >= 1 ? Number(x.conversions) : 0);

  /* ---------- 是真的，还是运气 ---------- */
  // 泊松分布：平均该有 e 次时，出现不超过 n 次的机会
  const poisson = (n, e) => { let t = Math.exp(-e), s = t; for (let i = 1; i <= n; i++) { t *= e / i; s += t; } return Math.min(1, s); };
  // 花了 cost、得到 n 次；如果它和平均一样好，这么极端的结果有多难出现。越难出现，证据越强
  function grade(cost, n, ref) {
    if (!(ref > 0) || !(cost > 0)) return { key: 'low', text: '证据弱' };
    const e = cost / ref, k = Math.round(n), p = k <= e ? poisson(k, e) : 1 - (k ? poisson(k - 1, e) : 0);
    return p <= .05 ? { key: 'high', text: '证据强', p } : p <= .2 ? { key: 'mid', text: '证据中等', p } : { key: 'low', text: '证据弱', p };
  }
  // 两段时间的转化率是不是真的不同（按花费分摊的精确二项检验，双侧）
  function luck(n1, c1, n2, c2) {
    const a = Math.round(n1), t = a + Math.round(n2), r = c1 / (c1 + c2); if (!(t > 0) || !(r > 0 && r < 1)) return 1;
    const pr = []; let l = t * Math.log(1 - r); for (let i = 0; i <= t; i++) { pr.push(Math.exp(l)); l += Math.log((t - i) / (i + 1)) + Math.log(r / (1 - r)); }
    return Math.min(1, pr.reduce((s, x) => s + (x <= pr[a] * 1.0000001 ? x : 0), 0));
  }
  // 次数的 90% 可能范围
  const span90 = n => { const lo = n > 0 ? n * (1 - 1 / (9 * n) - 1.645 / (3 * Math.sqrt(n))) ** 3 : 0, m = n + 1; return [Math.max(0, lo), m * (1 - 1 / (9 * m) + 1.645 / (3 * Math.sqrt(m))) ** 3]; };

  /* ---------- 取数 ---------- */
  function parts(b, kind, by = x => x.key) {
    const m = new Map();
    for (const x of b.breakdown.filter(x => x.kind === kind)) {
      const k = by(x), o = m.get(k) || { key: k, impressions: 0, clicks: 0, cost: 0, conversions: 0, extra: x.extra || {}, campaign_id: x.campaign_id, platform: x.platform };
      for (const f of ['impressions', 'clicks', 'cost', 'conversions']) o[f] += Number(x[f] || 0); m.set(k, o);
    }
    return [...m.values()].map(o => ({ ...o, cost: Math.round(o.cost * 100) / 100, conversions: Math.round(o.conversions * 100) / 100 }));
  }
  const spanOf = (b, kind) => { const s = Object.entries(b.spans).find(([k]) => k.endsWith(':' + kind) && (b.platform === 'all' || k.startsWith(b.platform + ':')))?.[1]; return s ? `${md(s.from)} 到 ${md(s.to)}` : ''; };
  const spanNote = (b, kind) => { const s = spanOf(b, kind); return s && s !== `${md(b.from)} 到 ${md(b.to)}` ? `这一块的数据是 ${s}，不跟上面选的时间走。` : ''; };
  const refOf = list => { const c = sum(list, 'cost'), n = sum(list, 'conversions'); return n >= 1 ? c / n : null; };
  const isLive = x => !/PAUSED|REMOVED|DISAPPROVED/.test(x.extra?.status || '');
  const one = b => b.active.length === 1 ? b.active[0] : null;
  const ruleOf = b => one(b) ? b.rule(one(b)) : null;

  /* ---------- 搜索词拆字 ---------- */
  const PLACE = /^(near|me|the|for|and|dan|in|di|to|of|a|johor|bahru|jb|malaysia|skudai)$/;
  // 自己的名字、公司后缀、买家常用的字，都不能当成浪费
  const KEEP = /^(houzy|houzyhome|hewu|合屋|sdn|bhd|shop|kedai|company|syarikat|price|harga|package|pakej|showroom)$/;
  const clean = s => String(s).toLowerCase().replace(/["'[\]+]/g, ' ').split(/\s+/).filter(Boolean);
  function ngrams(b, size = 1) {
    const terms = b.rows('search_term'), own = new Set(b.items.filter(x => x.level === 'keyword').flatMap(x => clean(x.name)));
    const neg = b.breakdown.filter(x => x.kind === 'negative').map(x => clean(x.extra?.text || x.key).join(' ')), ref = refOf(terms), m = new Map();
    for (const t of terms) { const w = clean(t.name), seen = new Set();
      for (let i = 0; i + size <= w.length; i++) { const g = w.slice(i, i + size); if (g.every(x => PLACE.test(x) || x.length < 2)) continue; seen.add(g.join(' ')); }
      for (const g of seen) { const o = m.get(g) || { word: g, terms: [], cost: 0, clicks: 0, conversions: 0 }; o.terms.push(t.name); o.cost += t.cost; o.clicks += t.clicks; o.conversions += t.conversions; m.set(g, o); } }
    return [...m.values()].map(o => {
      const words = o.word.split(' '), blocked = neg.some(n => ` ${o.word} `.includes(` ${n} `)), mine = words.every(w => own.has(w) || PLACE.test(w) || KEEP.test(w));
      return { ...o, cost: Math.round(o.cost * 100) / 100, conversions: Math.round(o.conversions * 100) / 100, blocked, mine, grade: grade(o.cost, o.conversions, ref),
        state: blocked ? 'blocked' : o.conversions >= 1 ? 'good' : o.conversions > 0 ? 'some' : mine ? 'mine' : 'waste' };
    }).sort((x, y) => y.cost - x.cost);
  }
  // 建议否定词：没带来转化、不是自己在投的字、还没否掉。花得少的也列，但先后按花费
  const suggestNegatives = b => ngrams(b, 1).filter(w => w.state === 'waste' && w.cost >= 3 && w.clicks >= 2).slice(0, 12);
  const termCost = (b, list) => { const w = new Set(list.flatMap(x => x.terms)); return sum(b.rows('search_term').filter(t => w.has(t.name)), 'cost'); }; // 同一个搜索只算一次
  const suggestKeywords = b => { const own = new Set(b.items.filter(x => x.level === 'keyword').map(x => clean(x.name).join(' '))); const neg = b.breakdown.filter(x => x.kind === 'negative').map(x => clean(x.extra?.text || x.key).join(' ')); return b.rows('search_term').filter(t => { const w = clean(t.name); return t.conversions >= 1 && t.status !== 'ADDED' && t.status !== 'EXCLUDED' && (w.length > 1 || /[\u4e00-\u9fff]{3}/.test(t.name)) && !own.has(w.join(' ')) && !neg.some(n => ` ${w.join(' ')} `.includes(` ${n} `)); }).slice(0, 12); };
  const WORD = { waste: ['stop', '建议否掉'], blocked: ['none', '已经否了'], good: ['good', '有转化'], some: ['watch', '有一点转化'], mine: ['few', '自己在投的字'] };
  function termView(b, size) {
    const list = ngrams(b, size), cur = b.currency;
    return list.length ? `<table class="ads-table cards"><thead><tr><th scope="col">字</th><th scope="col">结论</th><th scope="col" class="n">出现在几个搜索</th><th scope="col" class="n">花费</th><th scope="col" class="n">WhatsApp 点击</th><th scope="col" class="n">每次</th></tr></thead><tbody>${list.slice(0, 40).map(w => `<tr><th scope="row"><b>${esc(w.word)}</b><small>${esc(w.terms.slice(0, 3).join('；'))}${w.terms.length > 3 ? ' 等' : ''}</small></th><td>${tag(...WORD[w.state])}</td><td class="n" data-h="搜索">${w.terms.length}</td><td class="n" data-h="花费">${money(w.cost, cur, 2)}</td><td class="n" data-h="WhatsApp 点击">${conv(w.conversions)}</td><td class="n" data-h="每次">${money(each(w), cur, 2)}</td></tr>`).join('')}</tbody></table>` : empty('这段时间没有读到客户搜的字。');
  }
  function negativeBox(b) {
    const list = suggestNegatives(b), add = suggestKeywords(b), cur = b.currency, have = b.breakdown.filter(x => x.kind === 'negative').length;
    return `<div class="ads-two"><div><h3>建议加的否定词</h3>${list.length ? `<p class="ads-note">含这些字的搜索一共花了 ${money(termCost(b, list), cur)}，没有带来 WhatsApp 点击。勾选你确定不要的，再复制。</p><ul class="ads-picks">${list.map(w => `<li><label><input type="checkbox" data-neg="${esc(w.word)}"> <b>${esc(w.word)}</b><small>${money(w.cost, cur, 2)} · ${w.clicks} 次点击 · ${esc(w.terms[0])}</small></label></li>`).join('')}</ul><button type="button" id="copy-neg">复制选中的字</button><p class="ads-note" id="copy-note">贴进 Google Ads 的「否定关键字」。${have ? `账户里现有 ${have} 条否定词，已经否掉的不会再列。` : ''}</p>` : empty('没有需要否掉的字。')}</div>
    <div><h3>值得加的广告词</h3>${add.length ? `<p class="ads-note">客户这样搜、也点了 WhatsApp，但你还没直接投这个词。有的可能是同行的名字，先看清楚。</p><ul class="ads-picks">${add.map(t => `<li><b>${esc(t.name)}</b><small>${conv(t.conversions)} 次 WhatsApp 点击，花 ${money(t.cost, cur, 2)} · ${esc(t.adgroup || t.match && MATCH[t.match] || '')}</small></li>`).join('')}</ul>` : empty('目前没有新的词值得加。')}</div></div>`;
  }

  /* ---------- 今天该做什么 ---------- */
  function actions(b) {
    const out = [], cur = b.currency, rule = ruleOf(b); if (!cur || !b.active.length) return out;
    const m = (v, d) => money(v, cur, d), n = b.now, p = b.before, avg = div(n.cost, n.conversions), week = c => c / b.days * 7;
    const add = (key, tone, title, why, todo, o = {}) => out.push({ key: b.active[0] + ':' + key, tone, title, why, todo, plain: title, ...o });
    const saves = v => v >= 1 ? { value: v, text: `每周约省 ${m(v)}` } : null, more = (v, lead = '') => v > 0 && avg ? { value: v * avg, text: v >= .95 ? `${lead}每周约多 ${Math.round(v)} 次 WhatsApp 点击` : '' } : null;
    const spanDays = kind => { const s = Object.entries(b.spans).find(([k]) => k.endsWith(':' + kind))?.[1]; return s ? (Date.parse(s.to) - Date.parse(s.from)) / 864e5 + 1 : b.days; };
    const at = kind => { const s = spanOf(b, kind); return s && s !== `${md(b.from)} 到 ${md(b.to)}` ? `（${s}）` : ''; };
    const seen = new Set();
    // 1 文案
    if (rule) {
      const ads = parts(b, 'ad').filter(isLive), ref = refOf(parts(b, 'ad'));
      for (const x of ads) { const v = V.verdict(x, rule, cur); if (v.key !== 'stop') continue;
        const better = ads.filter(y => y !== x && y.extra.adgroup === x.extra.adgroup && y.conversions >= 3 && each(y) < (each(x) || Infinity)).sort((s, t) => each(s) - each(t))[0];
        add('ad~' + x.key, 'bad', `文案${q(x.extra.title.split(' / ').slice(0, 2).join(' / '))}到了该停的线`, v.why.replace(/；只有.*$/, '') + `，共 ${conv(x.conversions)} 次。` + (better ? `同一组的${q(better.extra.title.split(' / ')[0])}每次只要 ${m(each(better), 2)}。` : '') + at('ad'), better ? '暂停这条，让原来那条继续跑。' : '暂停，换一条新文案。', { grade: grade(x.cost, x.conversions, ref), gain: better ? more((x.cost / each(better) - x.conversions) / spanDays('ad') * 7) : saves(x.cost / spanDays('ad') * 7), plain: `停掉文案${q(x.extra.title.split(' / ').slice(0, 2).join(' / '))}` + (better ? `，它每次要 ${m(each(x) || x.cost)}，旧的那条只要 ${m(each(better))}` : ''), tab: 'creative' }); }
    }
    // 2 广告组和广告词
    for (const x of [...b.rows('adgroup'), ...b.rows('keyword').filter(x => !x.rest)].filter(x => x.live && x.verdict.key === 'stop')) {
      if (x.level === 'keyword' && seen.has(x.adgroup_id)) continue; if (x.level === 'adgroup') seen.add(x.adgroup_id);
      add(`${x.level}~${x.key}`, 'bad', `${V.LEVELS[x.level] || '广告'}${q(label(x))}到了该停的线`, x.verdict.why.replace(/；只有.*$/, '') + (x.conversions >= 1 ? `，共 ${conv(x.conversions)} 次` : '') + '。', x.verdict.thin && x.conversions >= 1 ? '次数少，可以再跑几天确认；不想等就先暂停。' : '暂停，把钱留给有用的广告词。', { grade: grade(x.cost, x.conversions, avg), gain: avg ? more((x.cost / avg - x.conversions) / b.days * 7) : saves(week(x.cost)), plain: `停掉${x.level === 'keyword' ? '广告词' : '广告组'}${q(label(x))}，花了 ${m(x.cost)} ` + (x.conversions >= 1 ? `只来 ${conv(x.conversions)} 次` : '一次都没有'), tab: 'detail' });
    }
    // 3 否定词
    const neg = suggestNegatives(b); const negCost = termCost(b, neg); if (neg.length && negCost >= 5) add('neg~' + neg.slice(0, 3).map(w => w.word).join('+'), 'watch', `${neg.length} 个字只花钱、没客户：${neg.slice(0, 4).map(w => w.word).join('、')}${neg.length > 4 ? ' 等' : ''}`, `含这些字的搜索花了 ${m(negCost)}，没有带来 WhatsApp 点击。`, '到「搜索词」勾选你确定不要的，复制后贴进 Google Ads 的否定关键字。', { grade: grade(negCost, 0, avg), gain: saves(week(negCost)), plain: `挡掉不相关的搜索（${neg.slice(0, 3).map(w => w.word).join('、')} 等），它们花了 ${m(negCost)}，没有人联系`, tab: 'terms' });
    // 4 着陆页
    const qs = parts(b, 'quality').filter(isLive), known = qs.filter(x => x.extra.page), low = known.filter(x => x.extra.page === 'BELOW_AVERAGE'), pages = parts(b, 'landing').sort((x, y) => y.cost - x.cost), all = sum(pages, 'cost');
    if (known.length && sum(low, 'cost') > sum(known, 'cost') * .3) {
      const single = pages[0] && pages[0].cost > all * .9 && /^https?:\/\/[^/]+\/?$/.test(pages[0].key);
      add('page', 'watch', single ? '所有广告都进首页，Google 给的着陆页评价偏低' : '不少广告词的着陆页评价偏低', `${low.length} 个在投的词「着陆页体验」低于平均，花了 ${m(sum(low, 'cost'))}，占有评分的词的 ${Math.round(sum(low, 'cost') / sum(known, 'cost') * 100)}%。评价低，同样的位置要付更多钱。${at('quality')}`, single ? '让橱柜广告进橱柜页，全屋广告进装修页，一次改一组，再看两周。' : '先改花钱最多那几个词的页面。', { grade: { key: 'high', text: 'Google 评分' }, rank: 60, plain: single ? '让橱柜广告进橱柜页、装修广告进装修页，现在全部都进首页' : '改好花钱最多那几个词的页面', tab: 'creative' });
    }
    // 5 质量得分太低
    const weak = qs.filter(x => x.extra.qs && x.extra.qs <= 3); if (weak.length) add('qs~' + weak.map(x => x.key).join('+'), 'watch', `${weak.map(x => q(x.extra.name)).join('、')}质量得分只有 ${weak.map(x => x.extra.qs).join('、')}（满分 10）`, `Google 觉得文案和页面跟这个词对不上，会少展示、收更贵。它们花了 ${m(sum(weak, 'cost'))}，带来 ${conv(sum(weak, 'conversions'))} 次 WhatsApp 点击。${at('quality')}`, weak.some(x => /[\u4e00-\u9fff]/.test(x.extra.name)) ? '中文词单独开一组，配中文文案和中文页面。' : '给它们写对应的文案和页面。', { grade: { key: 'high', text: 'Google 评分' }, rank: 45, plain: weak.some(x => /[\u4e00-\u9fff]/.test(x.extra.name)) ? '给中文广告词配中文文案和中文页面，现在 Google 很少展示它们' : `给${weak.map(x => q(x.extra.name)).join('、')}写对应的文案和页面`, tab: 'creative' });
    // 6 排名还是预算
    for (const x of b.rows('campaign').filter(x => x.live && x.eligible > 0)) { const s = shareOf(x); if (x.verdict.key !== 'good') continue;
      if (s.rank >= .3 && s.rank > s.budget) add('rank~' + x.key, 'watch', `${q(x.campaign)}少掉的机会，多半输在排名，不是预算`, `100 次有人搜，只出现 ${Math.round(s.got * 100)} 次；${Math.round(s.rank * 100)} 次输在排名，${Math.round(s.budget * 100)} 次因为预算用完。`, '先改文案和着陆页，再加预算，钱才花得值。', { grade: { key: 'high', text: 'Google 数据' }, rank: 50, plain: '先把文案和页面改好，再加预算；现在多半是排名输给别人', tab: 'compete' });
      else if (s.budget >= .2 && grade(x.cost, x.conversions, rule?.win).key !== 'low') add('budget~' + x.key, 'good', `${q(x.campaign)}还有加预算的空间`, `每次 ${m(each(x), 2)}，在标准以内；有 ${Math.round(s.budget * 100)}% 的机会因为预算用完没展示。`, '到「预算试算」看加多少合适。', { grade: grade(x.cost, x.conversions, rule?.win), rank: 50, tab: 'plan' }); }
    // 7 地区
    for (const x of parts(b, 'geo').filter(x => x.key !== 'other' && x.conversions < 1)) { const g = grade(x.cost, x.conversions, refOf(parts(b, 'geo'))); if (g.key === 'high') add('geo~' + x.key, 'watch', `${geoName(x.key)}花了 ${m(x.cost)}，还没有 WhatsApp 点击`, `${x.clicks} 次点击，一次都没有点 WhatsApp。${at('geo')}`, '那里要是接不了工程，就排除；接得了，再观察两周。', { grade: g, gain: saves(x.cost / spanDays('geo') * 7), plain: `${geoName(x.key)}要是接不了工程，就别在那里投；花了 ${m(x.cost)}，没有人联系`, tab: 'segments' }); }
    // 8 整体变贵
    const was = div(p.cost, p.conversions);
    if (avg && was && p.conversions >= 1) { const r = avg / was - 1, pv = luck(n.conversions, n.cost, p.conversions, p.cost); if (Math.abs(r) >= .15) add('cpa', r > 0 ? (pv <= .1 ? 'bad' : 'watch') : 'good', `每次 WhatsApp 点击${r > 0 ? '变贵' : '变便宜'}：${m(was, 2)} 变成 ${m(avg, 2)}`, pv <= .05 ? '次数够多，不像只是运气。' : pv <= .2 ? '有可能是真的变化，也可能是运气，再看一周。' : '次数还少，很可能只是正常波动。', r > 0 ? '看下面「为什么变了」，找到是哪个广告组。' : '保持现在的设置。', { grade: pv <= .05 ? { key: 'high', text: '证据强' } : pv <= .2 ? { key: 'mid', text: '证据中等' } : { key: 'low', text: '证据弱' }, rank: 40, tab: 'today' }); }
    // 改动之后变差的
    const worse = impacts(b).find(x => x.state === 'stop' && x.day >= shift(b.to, -14)); if (worse) add('change~' + worse.day + worse.campaign, 'bad', worse.z ? `${md(worse.day)} 改动之后，每次 WhatsApp 点击从 ${m(worse.a, 2)} 变成 ${m(worse.z, 2)}` : `${md(worse.day)} 改动之后，花了 ${m(worse.after.cost)} 还没有 WhatsApp 点击`, `那天改的是：${changeText(worse.list)}。` + (worse.days < 7 ? `改完才 ${worse.days} 天，Google 还可能补几次，但差别已经不太像运气。` : '差别不太像运气。'), '先把那天的改动退回一项，再看一周。', { grade: { key: worse.p <= .05 ? 'high' : 'mid', text: worse.p <= .05 ? '证据强' : '证据中等' }, rank: 95, plain: `检查 ${md(worse.day)} 的改动，那次之后每次费用` + (worse.z ? `从 ${m(worse.a)} 变成 ${m(worse.z)}` : '明显变贵'), tab: 'changes' });
    // 9 做得好的
    const best = b.rows('keyword').filter(x => x.live && !x.rest && x.verdict.key === 'good' && !x.verdict.thin).sort((x, y) => y.conversions - x.conversions)[0];
    if (best && grade(best.cost, best.conversions, avg).key !== 'low') add('keep~' + best.key, 'good', `${q(best.name)}最有用，别动`, `花 ${m(best.cost)}，带来 ${conv(best.conversions)} 次 WhatsApp 点击，每次 ${m(each(best), 2)}。`, '保留现在的设置。', { grade: grade(best.cost, best.conversions, avg), rank: 5, tab: 'detail' });
    const copy = rule && parts(b, 'ad').filter(x => isLive(x) && x.conversions >= 5 && V.verdict(x, rule, cur).key === 'good').sort((x, y) => each(x) - each(y))[0];
    if (copy) add('keepad~' + copy.key, 'good', `文案${q(copy.extra.title.split(' / ')[0])}最划算`, `每次 ${m(each(copy), 2)}，共 ${conv(copy.conversions)} 次。${at('ad')}`, '新文案先照这条的写法改。', { grade: grade(copy.cost, copy.conversions, refOf(parts(b, 'ad'))), rank: 4, tab: 'creative' });
    if (!b.sourced && b.raw?.can_edit !== false) add('leads', 'watch', '还不知道哪个广告带来真实客户', b.valid.length ? `登记了 ${b.valid.length} 位客户，但都没有来源码。` : `只看得到 WhatsApp 按钮被点了 ${conv(n.conversions)} 次，看不到几个人真的发了消息。`, '把消息里的 [HZ-…] 来源码登记到「客户与回本」。', { rank: 100, plain: '把 WhatsApp 来的客户登记进来，才知道广告有没有带来生意', tab: 'leads' });
    const hide = new Map(b.todo.map(t => [t.key, t.state])), W = { high: 1, mid: .7, low: .4 };
    return out.map(x => ({ ...x, state: hide.get(x.key) || '', score: x.tone === 'good' ? x.rank || 0 : x.gain ? 1000 + x.gain.value * (W[x.grade?.key] ?? .7) : 500 + (x.rank || 0) * (W[x.grade?.key] ?? .7) })).sort((x, y) => y.score - x.score);
  }
  const TAB = { boss: '老板总结', today: '总览', detail: '广告明细', terms: '搜索词', segments: '时段·地区·人群', creative: '文案与页面', compete: '竞争', leads: '客户与回本', changes: '改动效果', plan: '预算试算', sources: '平台与数据' };
  function actionList(b, showAll = false) {
    const list = actions(b), open = list.filter(x => !x.state), doing = open.filter(x => x.tone !== 'good'), good = open.filter(x => x.tone === 'good'), hid = list.length - open.length;
    const item = (x, i) => `<li class="ads-act t-${x.tone}"><div><h3>${i != null ? `<i>${i + 1}</i>` : ''}${esc(x.title)}</h3><p>${esc(x.why)}</p><p class="todo"><b>建议</b>${esc(x.todo)}</p></div><div class="side">${x.grade ? `<span class="ads-grade g-${x.grade.key}" title="证据强 = 不太可能只是运气">${x.grade.text}</span>` : ''}${x.gain?.text && x.tone !== 'good' ? `<span class="ads-save">${esc(x.gain.text)}</span>` : ''}<span class="ads-act-do">${x.tab && x.tab !== 'today' ? `<button type="button" class="ads-link" data-tab="${x.tab}">去看</button>` : ''}${x.tone !== 'good' && b.raw?.can_edit !== false && x.key !== b.active[0] + ':cpa' ? `<button type="button" class="ads-link" data-todo="done" data-key="${esc(x.key)}" data-title="${esc(x.title)}">已做</button><button type="button" class="ads-link" data-todo="skip" data-key="${esc(x.key)}">先不管</button>` : ''}</span></div></li>`;
    return (doing.length ? `<ol class="ads-acts">${doing.slice(0, showAll ? 99 : 5).map(item).join('')}</ol>${doing.length > 5 && !showAll ? `<button type="button" class="secondary" id="more-acts">还有 ${doing.length - 5} 条</button>` : ''}` : empty('目前没有要动手的事。')) + (good.length ? `<h3 class="ads-sub">做得好的，别动</h3><ul class="ads-acts">${good.map(x => item(x)).join('')}</ul>` : '') + (hid ? `<p class="ads-note">${hid} 条已处理或先不管，两周后还没改善会再出现。</p>` : '');
  }

  /* ---------- 预算进度 ---------- */
  function pacing(b) {
    const start = b.to.slice(0, 8) + '01', [y, mo] = b.to.split('-').map(Number), dim = new Date(Date.UTC(y, mo, 0)).getUTCDate(), gone = Number(b.to.slice(8)), camps = b.live.filter(x => x.budget > 0);
    const h = b.history.filter(x => x.day >= start && x.day <= b.to), last = b.history.filter(x => x.day > shift(b.to, -7) && x.day <= b.to), spent = sum(h, 'cost'), rate = sum(last, 'cost') / 7, daily = sum(camps, 'budget');
    return { start, dim, gone, spent, rate, daily, end: spent + rate * (dim - gone), full: spent + daily * (dim - gone), conversions: sum(h, 'conversions'),
      rows: camps.map(c => { const l = last.filter(x => x.campaign_id === c.campaign_id); return { campaign: c.campaign, budget: Number(c.budget), avg: sum(l, 'cost') / 7, share: c.eligible > 0 ? shareOf(c) : null }; }) };
  }
  function pacingView(b) {
    if (!b.currency || !b.history.length) return empty('还没有足够的数据算预算进度。');
    const p = pacing(b), c = b.currency, w = v => Math.min(100, v / Math.max(p.full, p.end, 1) * 100);
    return `<div class="ads-pace"><div><span>${Number(b.to.slice(5, 7))} 月已花</span><strong>${money(p.spent, c)}</strong><small>${p.gone} 天，共 ${conv(p.conversions)} 次 WhatsApp 点击</small></div><div><span>照现在的速度，月底大约</span><strong>${money(p.end, c)}</strong><small>最近 7 天平均每天 ${money(p.rate, c)}</small></div><div><span>预算每天都用完的话</span><strong>${money(p.full, c)}</strong><small>现在每天预算共 ${money(p.daily, c)}</small></div></div>
    <div class="ads-track" role="img" aria-label="已花 ${money(p.spent, c)}，预计月底 ${money(p.end, c)}"><i class="end" style="width:${w(p.end)}%"></i><i class="now" style="width:${w(p.spent)}%"></i></div>
    ${p.rows.length ? `<div class="ads-scroll"><table class="ads-table cards"><thead><tr><th scope="col">广告系列</th><th scope="col" class="n">每天预算</th><th scope="col" class="n">最近 7 天平均</th><th scope="col" class="n">因预算用完少掉的机会</th></tr></thead><tbody>${p.rows.map(r => `<tr><th scope="row"><b>${esc(r.campaign)}</b></th><td class="n" data-h="每天预算">${money(r.budget, c)}</td><td class="n" data-h="最近 7 天平均">${money(r.avg, c)}</td><td class="n" data-h="少掉的机会">${r.share ? Math.round(r.share.budget * 100) + '%' : '—'}</td></tr>`).join('')}</tbody></table></div>` : ''}`;
  }

  /* ---------- 为什么变了 ---------- */
  function why(b) {
    const n = b.now, p = b.before; if (!b.currency || !(p.conversions >= 1) || !(n.conversions >= 1) || !(p.clicks && n.clicks)) return null;
    const c0 = p.cost / p.clicks, c1 = n.cost / n.clicks, r0 = p.conversions / p.clicks, r1 = n.conversions / n.clicks, a0 = c0 / r0, a1 = c1 / r1, price = ((c1 - c0) / r0 + (c1 - c0) / r1) / 2;
    return { a0, a1, c0, c1, r0, r1, price, rate: a1 - a0 - price, p: luck(n.conversions, n.cost, p.conversions, p.cost),
      groups: b.rows('adgroup').map(x => ({ name: x.adgroup, live: x.live, cost: x.cost, was: Number(x.p_cost || 0), n: x.conversions, n0: Number(x.p_conversions || 0), extra: x.cost - x.conversions * a0 })).sort((x, y) => y.extra - x.extra) };
  }
  function whyView(b) {
    const w = why(b), c = b.currency; if (!w) return empty('上期数据不够，还比不出来。');
    const s = v => (v > 0 ? '贵了 ' : '便宜了 ') + money(Math.abs(v), c, 2);
    return `<p>每次 WhatsApp 点击从 ${money(w.a0, c, 2)} 变成 ${money(w.a1, c, 2)}。${w.p <= .05 ? '次数够多，不像只是运气。' : w.p <= .2 ? '可能是真的变化，也可能是运气。' : '次数还少，很可能只是正常波动。'}</p>
    <div class="ads-pace two"><div><span>广告点击的价钱</span><strong>${s(w.price)}</strong><small>每次点击 ${money(w.c0, c, 2)} 变成 ${money(w.c1, c, 2)}</small></div><div><span>进来的人去点 WhatsApp 的比例</span><strong>${s(w.rate)}</strong><small>${pct(w.r0)} 变成 ${pct(w.r1)}</small></div></div>
    <div class="ads-scroll"><table class="ads-table cards"><thead><tr><th scope="col">广告组</th><th scope="col" class="n">上期每次</th><th scope="col" class="n">这期每次</th><th scope="col" class="n">比照上期水平多花</th></tr></thead><tbody>${w.groups.slice(0, 8).map(g => `<tr class="${g.live ? '' : 'off'}"><th scope="row"><b>${esc(g.name)}</b><small>${conv(g.n0)} 次变成 ${conv(g.n)} 次</small></th><td class="n" data-h="上期每次">${money(g.n0 >= 1 ? g.was / g.n0 : null, c, 2)}</td><td class="n" data-h="这期每次">${money(g.n >= 1 ? g.cost / g.n : null, c, 2)}</td><td class="n" data-h="多花"><b class="${g.extra > 0 ? 'bad' : 'fine'}">${g.extra > 0 ? '+' : '−'}${money(Math.abs(g.extra), c)}</b></td></tr>`).join('')}</tbody></table></div><p class="ads-note">「多花」= 这期花费减去「同样多的 WhatsApp 点击，按上期平均价该花的钱」。数字大的，就是拖累的那一组。</p>`;
  }

  /* ---------- 明细表：下钻、排序、选列、导出 ---------- */
  const shareOf = x => { const e = Number(x.eligible); return e > 0 ? { got: Number(x.share_impressions || x.impressions) / e, budget: Number(x.lost_budget || 0) / e, rank: Number(x.lost_rank || 0) / e } : null; };
  const COLS = {
    cost: ['花费', x => x.cost, (v, c) => money(v, c, 2), 'core'], conversions: ['WhatsApp 点击', x => x.conversions, v => conv(v), 'core'], cpa: ['每次 WhatsApp', x => each(x), (v, c) => money(v, c, 2), 'core'],
    leads: ['真实客户', x => x.leads, v => v == null ? '—' : num(v), 'lead'], cpl: ['每个客户', x => x.leads ? x.cost / x.leads : null, (v, c) => money(v, c), 'lead'],
    impressions: ['展示', x => x.impressions, v => num(v), 'click'], clicks: ['广告点击', x => x.clicks, v => num(v), 'click'], ctr: ['点击率', x => div(x.clicks, x.impressions), pct, 'click'], cpc: ['每次广告点击', x => div(x.cost, x.clicks), (v, c) => money(v, c, 2), 'click'], cvr: ['点 WhatsApp 的比例', x => div(x.conversions, x.clicks), pct, 'click'],
    p_cost: ['上期花费', x => Number(x.p_cost || 0), (v, c) => money(v, c, 2), 'prev'], p_conv: ['上期 WhatsApp', x => Number(x.p_conversions || 0), v => conv(v), 'prev'], p_cpa: ['上期每次', x => div(Number(x.p_cost), Number(x.p_conversions) >= 1 ? Number(x.p_conversions) : 0), (v, c) => money(v, c, 2), 'prev'],
    got: ['展示份额', x => x.q?.share ?? shareOf(x)?.got ?? null, pct, 'share'], lost_budget: ['缺预算', x => shareOf(x)?.budget ?? null, pct, 'share'], lost_rank: ['缺排名', x => x.q ? x.q.lost_rank ?? null : shareOf(x)?.rank ?? null, pct, 'share'], qs: ['质量得分', x => x.q?.qs ?? null, v => v == null ? '—' : v + ' / 10', 'share']
  };
  const GROUPS = { click: '点击', prev: '和上期比', share: '份额与质量', lead: '真实客户' };
  const NEXT = { campaign: 'adgroup', adgroup: 'keyword', keyword: 'search_term' };
  function detailRows(b, st) {
    const qual = Object.fromEntries(b.breakdown.filter(x => x.kind === 'quality').map(x => [x.platform + x.key, x.extra]));
    let list = b.rows(st.level).map(x => ({ ...x, q: st.level === 'keyword' ? qual[x.platform + x.key] || null : null }));
    if (st.campaign) list = list.filter(x => x.campaign_id === st.campaign.id);
    if (st.adgroup) list = list.filter(x => x.adgroup_id === st.adgroup.id);
    if (st.find) { const f = st.find.toLowerCase(); list = list.filter(x => [label(x), x.adgroup, x.campaign].some(t => String(t).toLowerCase().includes(f))); }
    const all = list; if (st.verdict) list = list.filter(x => x.verdict.key === st.verdict);
    const get = COLS[st.sort]?.[1] || COLS.cost[1], dir = st.desc === false ? 1 : -1;
    list = [...list].sort((x, y) => { const a = get(x), c = get(y); return a == null ? 1 : c == null ? -1 : (a - c) * dir; });
    return { list, all };
  }
  const colKeys = (st, tracked) => Object.keys(COLS).sort((x, y) => (COLS[y][3] === 'lead') - (COLS[x][3] === 'lead')).filter(k => COLS[k][3] === 'core' || (tracked && COLS[k][3] === 'lead') || (st.groups || []).includes(COLS[k][3])).filter(k => !(st.level === 'search_term' && /lead|share/.test(COLS[k][3])));
  function grid(b, st) {
    const { list } = detailRows(b, st), tracked = b.sourced > 0, keys = colKeys(st, tracked);
    if (!list.length) return empty(st.find || st.verdict ? '没有符合条件的内容。' : '这段时间没有数据。');
    const total = { cost: sum(list, 'cost'), conversions: sum(list, 'conversions'), clicks: sum(list, 'clicks'), impressions: sum(list, 'impressions'), p_cost: sum(list, 'p_cost'), p_conversions: sum(list, 'p_conversions') }, cur = b.currency;
    const head = keys.map(k => `<th scope="col" class="n" aria-sort="${st.sort === k ? (st.desc === false ? 'ascending' : 'descending') : 'none'}"><button type="button" data-sort="${k}">${COLS[k][0]}${st.sort === k ? (st.desc === false ? ' ↑' : ' ↓') : ''}</button></th>`).join('');
    const cell = (x, k, c) => { let v = COLS[k][1](x); if (COLS[k][3] === 'lead' && !tracked) v = null; return `<td class="n" data-h="${COLS[k][0]}">${COLS[k][2](v, c)}</td>`; };
    const body = list.slice(0, 80).map(x => { const place = [b.platform === 'all' && b.active.length > 1 ? PLATFORMS[x.platform] : '', st.level === 'keyword' || st.level === 'search_term' ? x.adgroup : st.level === 'adgroup' ? x.campaign : '', MATCH[x.match] || ''].filter(Boolean).join(' · '), drill = NEXT[st.level] && !x.rest && st.level !== 'keyword';
      return `<tr class="${x.live ? '' : 'off'}"><th scope="row">${drill ? `<button type="button" class="ads-drill" data-drill="${st.level}" data-id="${esc(st.level === 'campaign' ? x.campaign_id : x.adgroup_id)}" data-name="${esc(label(x))}">${esc(label(x))}</button>` : `<b>${esc(label(x))}</b>`}${STATUS[x.status] ? ` <span class="ads-off">${STATUS[x.status]}</span>` : ''}<small>${esc(place)}</small></th><td>${tag(x.verdict.key, VERDICT[x.verdict.key])}<small>${esc(x.verdict.why)}</small></td>${keys.map(k => cell(x, k, x.currency)).join('')}</tr>`; }).join('');
    return `<table class="ads-table cards"><thead><tr><th scope="col">${V.LEVELS[st.level]}</th><th scope="col">结论</th>${head}</tr></thead><tbody>${body}</tbody>${cur ? `<tfoot><tr><th scope="row">合计 ${list.length} 行</th><td></td>${keys.map(k => /lead|share/.test(COLS[k][3]) ? '<td class="n"></td>' : cell(total, k, cur)).join('')}</tr></tfoot>` : ''}</table>`;
  }
  function csv(b, st) {
    const { list } = detailRows(b, st), keys = Object.keys(COLS), cell = v => { let t = v == null ? '' : typeof v === 'number' ? String(Math.round(v * 10000) / 10000) : String(v); if (/^[=+\-@\t]/.test(t) && typeof v !== 'number') t = "'" + t; return /[",\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; };
    return '\ufeff' + [['名称', '广告系列', '广告组', '状态', '结论', '原因', ...keys.map(k => COLS[k][0])], ...list.map(x => [label(x), x.campaign, x.adgroup, STATUS[x.status] || '投放中', VERDICT[x.verdict.key], x.verdict.why, ...keys.map(k => COLS[k][3] === 'lead' && !b.sourced ? null : COLS[k][1](x))])].map(r => r.map(cell).join(',')).join('\r\n');
  }
  // 花费 × 每次费用：右上角又贵又花得多，左下角可以加码
  function bubble(b, st, W = 960) {
    const rule = ruleOf(b), c = b.currency, list = detailRows(b, st).all.filter(x => x.cost >= 5); if (!c || list.length < 2) return '';
    const H = W < 560 ? 300 : 320, L = 54, R = 24, T = 34, B = 40, mx = Math.max(...list.map(x => x.cost)) * 1.12, vals = list.map(each).filter(v => v != null), my = Math.min(Math.max(...vals, rule ? rule.stop * 1.25 : 1) * 1.1, rule ? rule.stop * 2.2 : Infinity);
    const X = v => L + Math.sqrt(v / mx) * (W - L - R), Y = v => H - B - Math.min(v, my) / my * (H - T - B), nice = v => { const p = 10 ** Math.floor(Math.log10(v)); return [1, 2, 5, 10].map(k => k * p).find(k => k >= v); }, sy = nice(my / 4), sx = [.05, .2, .5, 1].map(f => mx * f / 1.12);
    const placed = [], pts = list.map(x => ({ x, cx: X(x.cost), cy: each(x) == null ? T - 12 : Y(each(x)), r: 5 + Math.sqrt(x.conversions) * 1.6 }));
    const names = [...pts].sort((s, t) => t.x.cost - s.x.cost).slice(0, W < 560 ? 4 : 9).map(p => { const t = label(p.x).slice(0, 22), w = [...t].reduce((n, ch) => n + (ch > '\u2e80' ? 12 : 6.6), 0), left = p.cx + p.r + 4 + w > W - 4, x0 = left ? p.cx - p.r - 4 - w : p.cx + p.r + 4, box = [x0, p.cy - 8, x0 + w, p.cy + 6]; if (placed.some(z => z[0] < box[2] && z[2] > box[0] && z[1] < box[3] && z[3] > box[1])) return ''; placed.push(box); return `<text class="end" x="${x0.toFixed(1)}" y="${(p.cy + 4).toFixed(1)}">${esc(t)}</text>`; }).join('');
    const ys = []; for (let v = 0; v <= my; v += sy) ys.push(v);
    return `<figure class="ads-chart"><figcaption>花得多不多 × 贵不贵<small>越往右花得越多，越往上每次越贵；圈越大 WhatsApp 点击越多；最上面一排是还没有 WhatsApp 点击的</small></figcaption><svg viewBox="0 0 ${W} ${H}" role="group" aria-label="花费和每次费用">${ys.map(v => `<line class="grid" x1="${L}" x2="${W - R}" y1="${Y(v)}" y2="${Y(v)}"/><text x="${L - 8}" y="${Y(v) + 4}" text-anchor="end">${money(v, c)}</text>`).join('')}${sx.map(v => `<text x="${X(v)}" y="${H - 18}" text-anchor="middle">${money(v, c)}</text>`).join('')}<text x="${W - R}" y="${H - 2}" text-anchor="end">花费</text>
    ${rule ? [['win', '有用线'], ['stop', '该停线']].map(([k, n]) => rule[k] <= my ? `<line class="goal" x1="${L}" x2="${W - R}" y1="${Y(rule[k])}" y2="${Y(rule[k])}"/><text x="${W - R}" y="${Y(rule[k]) - 5}" text-anchor="end">${n} ${money(rule[k], c)}</text>` : '').join('') : ''}${pts.map(p => `<circle class="pt v-${p.x.verdict.key}${p.x.live ? '' : ' off'}" cx="${p.cx.toFixed(1)}" cy="${p.cy.toFixed(1)}" r="${p.r.toFixed(1)}"/>`).join('')}${names}${pts.map(p => `<circle class="hit" tabindex="0" cx="${p.cx.toFixed(1)}" cy="${p.cy.toFixed(1)}" r="${Math.max(12, p.r)}" aria-label="${esc(label(p.x))}：花 ${money(p.x.cost, c, 2)}，WhatsApp 点击 ${conv(p.x.conversions)} 次${each(p.x) ? `，每次 ${money(each(p.x), c, 2)}` : ''}，${VERDICT[p.x.verdict.key]}"/>`).join('')}</svg></figure><div class="ads-tip" hidden></div>`;
  }

  /* ---------- 时段、设备、地区、人群 ---------- */
  const NAMES = { MOBILE: '手机', DESKTOP: '电脑', TABLET: '平板', CONNECTED_TV: '电视', OTHER: '其他', MALE: '男', FEMALE: '女', UNDETERMINED: '未知', AGE_RANGE_18_24: '18–24 岁', AGE_RANGE_25_34: '25–34 岁', AGE_RANGE_35_44: '35–44 岁', AGE_RANGE_45_54: '45–54 岁', AGE_RANGE_55_64: '55–64 岁', AGE_RANGE_65_UP: '65 岁以上', AGE_RANGE_UNDETERMINED: '年龄未知', other: '没标明地区' };
  const GEO = { 'Johor Bahru': '新山', 'Masai': '马西', 'Ulu Tiram': '乌鲁地南', 'Pasir Gudang': '巴西古当', 'Gelang Patah': '振林山', 'Iskandar Puteri': '依斯干达公主城', 'Skudai': '士古来', 'Senai': '士乃', 'Kulai': '古来' };
  const geoName = k => GEO[k] || NAMES[k] || k, nameOf = k => NAMES[k] || geoName(k);
  const WEEK = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'], ORDER = [1, 2, 3, 4, 5, 6, 0];
  const HEAT = { conversions: 'WhatsApp 点击', cost: '花费', clicks: '广告点击', cpa: '每次 WhatsApp' };
  function heat(b, metric = 'conversions') {
    const cells = parts(b, 'hour'), c = b.currency; if (!cells.length || !c) return empty('还没有时段数据。');
    const at = {}; for (const x of cells) at[x.key] = x; const hours = [...new Set(cells.map(x => Number(x.key.split('~')[1])))].sort((x, y) => x - y), H = []; for (let h = hours[0]; h <= hours[hours.length - 1]; h++) H.push(h);
    const get = x => !x ? null : metric === 'cpa' ? each(x) : x[metric], fmt = v => v == null ? '' : metric === 'cost' || metric === 'cpa' ? num(v) : conv(v), group = f => { const l = cells.filter(f); return { cost: sum(l, 'cost'), clicks: sum(l, 'clicks'), conversions: sum(l, 'conversions') }; }, top = Math.max(...cells.map(x => get(x) || 0), 1);
    const td = (x, cls = '') => { const v = get(x), a = v ? Math.max(.06, v / top) : 0; return `<td class="${cls}${a > .55 && !cls ? ' dark' : ''}" ${a && !cls ? `style="--a:${a.toFixed(2)}"` : ''} title="${x ? `花 ${money(x.cost, c, 2)}，${x.clicks} 次点击，${conv(x.conversions)} 次 WhatsApp` : '没有展示'}">${fmt(v)}</td>`; };
    const day = d => group(x => Number(x.key.split('~')[0]) === d), hour = h => group(x => Number(x.key.split('~')[1]) === h);
    return `<div class="ads-scroll"><table class="ads-heat"><thead><tr><th scope="col"></th>${H.map(h => `<th scope="col">${h}点</th>`).join('')}<th scope="col">合计</th></tr></thead><tbody>${ORDER.map(d => `<tr><th scope="row">${WEEK[d]}</th>${H.map(h => td(at[d + '~' + h])).join('')}${td(day(d), 'sum')}</tr>`).join('')}<tr><th scope="row">合计</th>${H.map(h => td(hour(h), 'sum')).join('')}${td(group(() => true), 'sum')}</tr></tbody></table></div>${heatSay(b)}`;
  }
  // 把小时并成几段再下结论，单个小时次数太少
  function heatSay(b) {
    const cells = parts(b, 'hour'), ref = refOf(cells), c = b.currency; if (!ref) return '';
    const slot = [['早上 8 到 11 点', 8, 11], ['中午 11 到 2 点', 11, 14], ['下午 2 到 6 点', 14, 18], ['晚上 6 到 10 点', 18, 22]].map(([n, f, t]) => { const l = cells.filter(x => { const h = Number(x.key.split('~')[1]); return h >= f && h < t; }), o = { n, cost: sum(l, 'cost'), conversions: sum(l, 'conversions') }; return { ...o, g: grade(o.cost, o.conversions, ref) }; }).filter(x => x.cost > 0);
    return `<div class="ads-slots">${slot.map(s => `<div><span>${s.n}</span><strong>${money(each(s), c, 2)}</strong><small>${conv(s.conversions)} 次，花 ${money(s.cost, c)}；${Math.abs((each(s) || 1e9) / ref - 1) < .1 ? '和平均差不多' : (each(s) || 1e9) < ref ? '比平均便宜' : '比平均贵'}，${s.g.text}</small></div>`).join('')}</div>`;
  }
  function bars(b, kind, title, note = '') {
    const list = parts(b, kind).filter(x => x.cost > 0), ref = refOf(list), c = b.currency; if (!list.length || !c) return `<div class="ads-seg-box"><h3>${title}</h3>${empty('还没有这项数据。')}</div>`;
    const order = kind === 'age' ? (x, y) => (x.key > y.key ? 1 : -1) : (x, y) => y.cost - x.cost, top = Math.max(...list.map(x => x.cost));
    return `<div class="ads-seg-box"><h3>${title}</h3><table class="ads-table ads-bars"><thead><tr><th scope="col"></th><th scope="col">花费</th><th scope="col" class="n">WhatsApp</th><th scope="col" class="n">每次</th></tr></thead><tbody>${list.sort(order).slice(0, 12).map(x => { const g = grade(x.cost, x.conversions, ref), v = each(x), better = v != null && v < ref, k = g.key === 'low' ? 'few' : better ? 'good' : 'stop'; return `<tr><th scope="row">${esc(nameOf(x.key))}</th><td><span class="ads-mini"><i style="width:${x.cost / top * 100}%"></i></span><small>${money(x.cost, c)}</small></td><td class="n">${conv(x.conversions)}</td><td class="n">${money(v, c, 2)}<small>${tag(k, g.key === 'low' ? '看不出差别' : (better ? '比平均好' : '比平均差') + (g.key === 'mid' ? '（可能）' : ''))}</small></td></tr>`; }).join('')}</tbody></table>${note ? `<p class="ads-note">${note}</p>` : ''}</div>`;
  }

  /* ---------- 文案、页面、质量得分 ---------- */
  const STRENGTH = { EXCELLENT: '极佳', GOOD: '良好', AVERAGE: '一般', POOR: '较差', PENDING: '待评' }, LEVEL = { ABOVE_AVERAGE: ['good', '高于平均'], AVERAGE: ['watch', '平均'], BELOW_AVERAGE: ['stop', '低于平均'] };
  function adView(b) {
    const list = parts(b, 'ad').sort((x, y) => y.cost - x.cost), rule = ruleOf(b), c = b.currency, ref = refOf(list); if (!list.length || !c) return empty('还没有文案数据。');
    return `<table class="ads-table cards"><thead><tr><th scope="col">文案</th><th scope="col">结论</th><th scope="col" class="n">花费</th><th scope="col" class="n">WhatsApp 点击</th><th scope="col" class="n">每次 WhatsApp</th><th scope="col" class="n">点击率</th><th scope="col">Google 评的效力</th></tr></thead><tbody>${list.map(x => { const v = V.verdict(x, rule, c), t = (x.extra.title || '没有标题').split(' / '); return `<tr class="${isLive(x) ? '' : 'off'}"><th scope="row"><b>${esc(t[0])}</b>${isLive(x) ? '' : ' <span class="ads-off">已暂停</span>'}<small>${esc(t.slice(1).join(' / '))}</small><small>${esc(x.extra.adgroup || '')}</small></th><td>${tag(v.key, VERDICT[v.key])}<small>${esc(v.why)}${v.key === 'few' ? '' : '；' + grade(x.cost, x.conversions, ref).text}</small></td><td class="n" data-h="花费">${money(x.cost, c, 2)}</td><td class="n" data-h="WhatsApp 点击">${conv(x.conversions)}</td><td class="n" data-h="每次">${money(each(x), c, 2)}</td><td class="n" data-h="点击率">${pct(div(x.clicks, x.impressions))}</td><td data-h="效力">${STRENGTH[x.extra.strength] || '—'}</td></tr>`; }).join('')}</tbody></table>`;
  }
  function qualityView(b) {
    const list = parts(b, 'quality', x => x.campaign_id + x.key).filter(x => isLive(x) && x.cost > 0).sort((x, y) => y.cost - x.cost), c = b.currency; if (!list.length || !c) return empty('还没有质量得分。');
    const lv = k => LEVEL[k] ? tag(...LEVEL[k]) : '<span class="ads-muted">还没评</span>', row = x => `<tr><th scope="row"><b>${esc(x.extra.name)}</b><small>${esc(x.extra.adgroup || '')}</small></th><td class="n" data-h="质量得分"><b class="ads-qs ${!x.extra.qs ? '' : x.extra.qs <= 3 ? 'bad' : x.extra.qs >= 7 ? 'fine' : ''}">${x.extra.qs || '—'}</b></td><td data-h="文案对得上">${lv(x.extra.rel)}</td><td data-h="着陆页体验">${lv(x.extra.page)}</td><td data-h="预期点击率">${lv(x.extra.ctr)}</td><td class="n" data-h="花费">${money(x.cost, c, 2)}</td><td class="n" data-h="每次">${money(each(x), c, 2)}</td></tr>`;
    const head = '<thead><tr><th scope="col">广告词</th><th scope="col" class="n">质量得分</th><th scope="col">文案对得上</th><th scope="col">着陆页体验</th><th scope="col">预期点击率</th><th scope="col" class="n">花费</th><th scope="col" class="n">每次 WhatsApp</th></tr></thead>';
    return `<table class="ads-table cards">${head}<tbody>${list.slice(0, 25).map(row).join('')}</tbody></table>`;
  }
  function pageView(b) {
    const list = parts(b, 'landing').sort((x, y) => y.cost - x.cost), c = b.currency; if (!list.length || !c) return empty('还没有着陆页数据。');
    const path = u => { try { const p = new URL(u); return p.pathname === '/' ? '首页' : p.pathname; } catch { return u; } }, all = sum(list, 'cost');
    return `<table class="ads-table cards"><thead><tr><th scope="col">客户进哪一页</th><th scope="col" class="n">占花费</th><th scope="col" class="n">点击</th><th scope="col" class="n">WhatsApp 点击</th><th scope="col" class="n">每次</th></tr></thead><tbody>${list.slice(0, 12).map(x => `<tr><th scope="row"><b>${esc(path(x.key))}</b></th><td class="n" data-h="占花费">${Math.round(x.cost / all * 100)}%</td><td class="n" data-h="点击">${num(x.clicks)}</td><td class="n" data-h="WhatsApp 点击">${conv(x.conversions)}</td><td class="n" data-h="每次">${money(each(x), c, 2)}</td></tr>`).join('')}</tbody></table>`;
  }

  /* ---------- 竞争 ---------- */
  function shareView(b) {
    const list = b.rows('campaign').filter(x => shareOf(x)); if (!list.length) return empty('还没有展示份额数据。');
    return `<div class="ads-legend"><span><i class="s-got"></i>拿到的</span><span><i class="s-rank"></i>输在排名</span><span><i class="s-budget"></i>预算用完</span></div>${list.map(x => { const s = shareOf(x), p = v => Math.round(v * 100); return `<div class="ads-share"><div><b>${esc(x.campaign)}</b>${x.live ? '' : ' <span class="ads-off">已暂停</span>'}</div><div class="ads-bar" role="img" aria-label="拿到 ${p(s.got)}%，输在排名 ${p(s.rank)}%，预算用完 ${p(s.budget)}%"><i class="s-got" style="flex-grow:${s.got}"></i><i class="s-rank" style="flex-grow:${s.rank}"></i><i class="s-budget" style="flex-grow:${s.budget}"></i></div><small>100 次有人搜：出现 ${p(s.got)} 次，输在排名 ${p(s.rank)} 次，预算用完 ${p(s.budget)} 次</small></div>`; }).join('')}`;
  }
  function auctionView(b) {
    const list = b.breakdown.filter(x => x.kind === 'auction'); if (!list.length) return empty('还没有读到同行数据。Google 没有对每个账户都开放给脚本，也可以在 Google Ads 的「竞价分析」里看。');
    const p = v => v == null || v === '' ? '—' : typeof v === 'string' ? esc(v) : pct(v), me = x => /^(您|you|自己)$/i.test(x.key);
    return `<table class="ads-table cards"><thead><tr><th scope="col">谁</th><th scope="col" class="n">展示份额</th><th scope="col" class="n">和你同时出现</th><th scope="col" class="n">排在你前面</th><th scope="col" class="n">你赢过它</th><th scope="col" class="n">在页首</th></tr></thead><tbody>${list.sort((x, y) => me(y) - me(x) || (Number(y.extra.overlap) || 0) - (Number(x.extra.overlap) || 0)).slice(0, 12).map(x => `<tr><th scope="row"><b>${me(x) ? 'HOUZY' : esc(x.key)}</b></th><td class="n" data-h="展示份额">${p(x.extra.share)}</td><td class="n" data-h="同时出现">${p(x.extra.overlap)}</td><td class="n" data-h="排在前面">${p(x.extra.above)}</td><td class="n" data-h="你赢过它">${p(x.extra.win)}</td><td class="n" data-h="在页首">${p(x.extra.top)}</td></tr>`).join('')}</tbody></table>`;
  }

  /* ---------- 客户与回本 ---------- */
  const DEPTH = { inquiry: 1, visited: 2, quoted: 3, won: 4 };
  function payback(b, rate) {
    const mine = b.valid.filter(l => l.code && l.platform), cost = b.now.cost, at = d => mine.filter(l => DEPTH[l.stage] >= d), won = mine.filter(l => l.stage === 'won' && l.amount), income = {}; for (const l of won) income[l.currency] = (income[l.currency] || 0) + Number(l.amount);
    const same = Object.entries(income).reduce((t, [k, v]) => t == null ? null : k === b.currency ? t + v : k === 'MYR' && b.currency === 'CNY' && rate > 0 ? t + v * rate : null, 0);
    return { steps: [['询盘', 1], ['到店或量尺', 2], ['报价', 3], ['成交', 4]].map(([n, d]) => ({ n, count: at(d).length, each: div(cost, at(d).length) })), income, back: won.length && same != null ? same / cost : null, need: won.length && same == null, mine: mine.length };
  }
  function paybackView(b, rate) {
    const p = payback(b, rate), c = b.currency; if (!c) return empty('两个平台货币不同，请先选一个平台。');
    if (!p.mine) return empty('还没有对得上广告的客户。登记第一位带来源码的客户后，这里会算出每个询盘、每个报价、每个成交各花多少。');
    return `<div class="ads-funnel four">${p.steps.map(s => `<div><span>${s.n}</span><strong>${s.count}</strong><small>${s.count ? '每个 ' + money(s.each, c) : '还没有'}</small></div>`).join('')}</div><p>${Object.keys(p.income).length ? '广告带来的成交：' + Object.entries(p.income).map(([k, v]) => money(v, k)).join('、') + '。' : '还没有填成交金额。'}${p.back != null ? `每花 ¥1 收回 ${money(p.back, c, 1)}。` : p.need ? '填上汇率就能算回本。' : ''}</p>`;
  }
  function sourceView(b) {
    const m = new Map(), c = b.currency; for (const l of b.valid) { const k = l.platform ? [PLATFORMS[l.platform], l.adgroup || l.campaign || (l.code ? '广告词还没查到' : '客户自己说的'), l.keyword].filter(Boolean).join(' · ') : '未知来源', o = m.get(k) || { k, n: 0, q: 0, w: 0 }; o.n++; if (DEPTH[l.stage] >= 3) o.q++; if (l.stage === 'won') o.w++; m.set(k, o); }
    return m.size ? `<table class="ads-table cards"><thead><tr><th scope="col">来源</th><th scope="col" class="n">客户</th><th scope="col" class="n">报价</th><th scope="col" class="n">成交</th></tr></thead><tbody>${[...m.values()].sort((x, y) => y.n - x.n).map(o => `<tr><th scope="row"><b>${esc(o.k)}</b></th><td class="n" data-h="客户">${o.n}</td><td class="n" data-h="报价">${o.q}</td><td class="n" data-h="成交">${o.w}</td></tr>`).join('')}</tbody></table>` : '';
  }

  /* ---------- 改动效果 ---------- */
  function impacts(b, size = 7) {
    const m = new Map(); for (const c of b.changes) { const k = c.day + '|' + (c.campaign || ''), o = m.get(k) || { day: c.day, campaign: c.campaign || '', platform: c.platform, list: [] }; o.list.push(c); m.set(k, o); }
    const first = b.history.length ? b.history[0].day : null, names = new Set(b.history.map(x => x.campaign));
    return [...m.values()].sort((x, y) => x.day < y.day ? 1 : -1).map(o => {
      const h = b.history.filter(x => x.platform === o.platform && (!names.has(o.campaign) || x.campaign === o.campaign)), pick = (f, t) => { const l = h.filter(x => x.day >= f && x.day <= t); return { cost: sum(l, 'cost'), clicks: sum(l, 'clicks'), conversions: sum(l, 'conversions') }; };
      const end = shift(o.day, size) < b.to ? shift(o.day, size) : b.to, days = Math.max(0, (Date.parse(end) - Date.parse(o.day)) / 864e5), before = pick(shift(o.day, -size), shift(o.day, -1)), after = pick(shift(o.day, 1), end), was = !first || shift(o.day, -size) < first ? Math.max(0, (Date.parse(o.day) - Date.parse(first || o.day)) / 864e5) : size;
      const a = each(before), z = each(after), p = luck(after.conversions, after.cost, before.conversions, before.cost), ready = was >= size && before.cost > 0 && (days >= size || (days >= 4 && p <= .05)); // 不满 7 天，差别要很明显才下结论
      return { ...o, before, after, days, a, z, p, state: !ready ? 'wait' : p > .2 ? 'flat' : (after.conversions / after.cost) > (before.conversions / before.cost) ? 'good' : 'stop' };
    });
  }
  const EFFECT = { wait: ['few', '天数还不够'], flat: ['watch', '看不出差别'], good: ['good', '变好了'], stop: ['stop', '变差了'] };
  function impactView(b) {
    const list = impacts(b), c = b.currency; if (!list.length || !c) return empty('还没有改动记录。');
    return `<table class="ads-table cards"><thead><tr><th scope="col">改了什么</th><th scope="col">效果</th><th scope="col" class="n">前 7 天每次</th><th scope="col" class="n">后 7 天每次</th><th scope="col" class="n">WhatsApp 点击</th><th scope="col"></th></tr></thead><tbody>${list.slice(0, 30).map(x => `<tr><th scope="row"><b>${md(x.day)}</b><small>${esc(changeText(x.list))}</small></th><td>${tag(...EFFECT[x.state])}<small>${x.state === 'wait' ? (x.days < 7 ? `改完才 ${x.days} 天` : '改之前的数据不够 7 天') : x.p <= .05 ? '不太像运气' + (x.days < 7 ? `，不过才 ${x.days} 天` : '') : x.p <= .2 ? '有可能是运气' : '次数少，差别在正常波动里'}</small></td><td class="n" data-h="前 7 天每次">${money(x.a, c, 2)}</td><td class="n" data-h="后 7 天每次">${money(x.z, c, 2)}</td><td class="n" data-h="WhatsApp 点击">${conv(x.before.conversions)} → ${conv(x.after.conversions)}</td><td>${x.list.filter(l => l.origin === 'manual' && b.raw?.can_edit !== false).map(l => `<button type="button" class="ads-link" data-drop-change="${esc(l.id)}">删除</button>`).join('')}</td></tr>`).join('')}</tbody></table>`;
  }

  /* ---------- 预算试算 ---------- */
  function plan(b, set = {}) {
    const from = shift(b.to, -27), h = b.history.filter(x => x.day >= from), first = h[0]?.day > from ? h[0].day : from;
    return b.live.filter(x => x.budget > 0).map(c => {
      const l = h.filter(x => x.campaign_id === c.campaign_id && x.day <= b.to), start = l[0]?.day || first, days = (Date.parse(b.to) - Date.parse(start)) / 864e5 + 1, cost = sum(l, 'cost'), n = sum(l, 'conversions'), recent = sum(b.history.filter(x => x.campaign_id === c.campaign_id && x.day > shift(b.to, -7)), 'cost') / 7;
      const now = Number(c.budget), next = set[c.campaign_id] ?? now, s = shareOf(c), room = s && s.got > 0 ? recent * (s.got + s.budget) / s.got : null, spend = v => Math.min(v * (now > 0 ? Math.min(1, recent / now || 1) : 1), room ?? Infinity), r = cost > 0 ? n / cost : 0, [lo, hi] = span90(n);
      const out = v => { const w = spend(v) * 7; return { spend: w, n: w * r, lo: cost ? w * lo / cost : 0, hi: cost ? w * hi / cost : 0 }; };
      return { id: c.campaign_id, campaign: c.campaign, now, next, cpa: n >= 1 ? cost / n : null, n, days, room, big: Math.abs(next / now - 1) > .3, a: out(now), z: out(next) };
    });
  }
  function planView(b, set) {
    const list = plan(b, set), c = b.currency; if (!list.length || !c) return empty('没有正在投、又读得到预算的广告系列。');
    const t = (k, f) => list.reduce((s, x) => s + x[k][f], 0), r1 = v => conv(v);
    return `<div class="ads-scroll"><table class="ads-table cards ads-plan"><thead><tr><th scope="col">广告系列</th><th scope="col">每天预算改成</th><th scope="col" class="n">现在每周大约</th><th scope="col" class="n">改后每周大约</th></tr></thead><tbody>${list.map(x => `<tr><th scope="row"><b>${esc(x.campaign)}</b><small>最近 ${x.days} 天每次 ${money(x.cpa, c, 2)}，共 ${conv(x.n)} 次</small></th><td><label class="ads-amount">${V.MONEY[c] || ''}<input type="number" min="0" step="1" data-plan="${esc(x.id)}" value="${x.next}" aria-label="${esc(x.campaign)} 每天预算"></label><small>现在 ${money(x.now, c)}${x.room != null ? `；多过 ${money(x.room, c)} 大概花不出去` : ''}</small></td><td class="n" data-h="现在每周">${r1(x.a.n)} 次<small>花 ${money(x.a.spend, c)}</small></td><td class="n" data-h="改后每周"><b>${r1(x.z.n)} 次</b><small>${r1(x.z.lo)} 到 ${r1(x.z.hi)} 次，花 ${money(x.z.spend, c)}</small>${x.big && x.next ? '<small class="bad">一次改超过三成，Google 要重新学习</small>' : ''}</td></tr>`).join('')}</tbody><tfoot><tr><th scope="row">合计</th><td>每天 ${money(sum(list, 'next'), c)}<small>现在 ${money(sum(list, 'now'), c)}</small></td><td class="n">${r1(t('a', 'n'))} 次<small>花 ${money(t('a', 'spend'), c)}</small></td><td class="n"><b>${r1(t('z', 'n'))} 次</b><small>花 ${money(t('z', 'spend'), c)}</small></td></tr></tfoot></table></div><p class="ads-note">算法：假设多花的钱和现在一样有效，实际通常会差一点；后面的范围是九成机会会落在的区间。这里只是试算，不会改你的广告。</p>`;
  }

  /* ---------- 老板总结 ---------- */
  // 目标：花最少的钱，找更多的客户。所以只看两件事：来了多少、平均一个多少钱。
  // 长假前后客户少是正常的，两段时间假期天数差太多就不比。每年底要补下一年的日期。
  const HOLIDAYS = [['圣诞节', '2026-12-24', '2026-12-26'], ['元旦', '2026-12-31', '2027-01-01'], ['农历新年', '2027-02-03', '2027-02-14'], ['开斋节', '2027-03-08', '2027-03-14'], ['屠妖节', '2027-10-28', '2027-10-30'], ['圣诞节', '2027-12-24', '2027-12-26'], ['元旦', '2027-12-31', '2028-01-01']];
  const holidayDays = (f, t) => { const hit = new Set(); let n = 0; for (let d = f; d <= t; d = shift(d, 1)) { const h = HOLIDAYS.find(x => d >= x[1] && d <= x[2]); if (h) { n++; hit.add(h[0]); } } return { n, names: [...hit] }; };
  const bare = l => l.campaign && l.summary.startsWith(l.campaign + '：') ? l.summary.slice(l.campaign.length + 1) : l.summary;
  const changeText = list => { const g = new Map(); list.forEach(l => { const k = bare(l) === l.summary ? '' : l.campaign; g.set(k, [...(g.get(k) || []), bare(l)]); }); return [...g].map(([k, v]) => (k ? k + '：' : '') + v.join('、')).join('；'); };
  const changePlain = list => { const v = [...new Set(list.map(l => bare(l).replace(/（\d+ 处）$/, '').replace('否定词或定位', '不想要的搜索词').replace('关键词', '广告词')))]; return v.slice(0, 4).join('、') + (v.length > 4 ? ` 等 ${v.length} 项` : ''); };
  function verdictOf(b, pf, size, now = Date.now()) {
    const cur = b.cur(pf), from = shift(b.to, 1 - size), pTo = shift(from, -1), pFrom = shift(from, -size), info = b.pf[pf] || {}, h = b.history.filter(x => x.platform === pf);
    const pick = (f, t) => { const l = h.filter(x => x.day >= f && x.day <= t), days = new Set(l.filter(x => Number(x.cost) > 0).map(x => x.day)).size, mine = b.allLeads.filter(x => x.day >= f && x.day <= t && x.stage !== 'invalid' && x.platform === pf); return { cost: sum(l, 'cost'), clicks: sum(l, 'clicks'), wa: sum(l, 'conversions'), days, customers: mine.filter(x => x.code).length, unsure: mine.filter(x => !x.code).length }; };
    const a = pick(from, b.to), z = pick(pFrom, pTo), first = b.touches.first, registered = b.allLeads.some(x => x.platform === pf && x.code);
    // 来源码两段时间都有在记、客户也够多，才用真实客户下结论；不然先用 WhatsApp 点击代替
    const real = !!first && first <= pFrom && a.customers + z.customers >= 10, n1 = real ? a.customers : a.wa, n0 = real ? z.customers : z.wa;
    const p1 = div(a.cost, n1 >= 1 ? n1 : 0), p0 = div(z.cost, n0 >= 1 ? n0 : 0), rn = n0 > 0 ? n1 / n0 - 1 : null, rp = p0 && p1 ? p1 / p0 - 1 : null, gap = size - z.days, hN = holidayDays(from, b.to), hP = holidayDays(pFrom, pTo);
    const o = { pf, cur, size, from, to: b.to, pFrom, pTo, a, z, n1, n0, p1, p0, rn, rp, real, registered, gap, unit: real ? '客户' : 'WhatsApp 点击', word: real ? '客户' : '按 WhatsApp 的人' };
    const wait = (why, next) => ({ ...o, key: 'wait', head: '还不能下结论', why, next });
    if (info.last_sync_at && now - Date.parse(info.last_sync_at) > 36 * 36e5) return wait('看板的数据超过一天半没更新，现在的数字可能不准。', '先看看每日同步有没有停。');
    if (z.days < size * .5) return wait(`上一段时间只投了 ${z.days} 天广告，没有东西可以比。`, '再投一段时间就能比。');
    if (Math.abs(hN.n - hP.n) >= size * .2) return wait(`${[...new Set([...hN.names, ...hP.names])].join('、')}前后，找装修的人本来就会变，和平时比不公平。`, '过完节一周再看。');
    if (n1 + n0 < 10) return wait(`两段时间加起来只有 ${conv(n1 + n0)} 次${o.unit}，太少了。`, '再看一周。');
    const fair = gap <= size * .2, sn = fair && luck(n1, 1, n0, 1) <= .1 && Math.abs(rn ?? 1) >= .15, sp = luck(n1, a.cost, n0, z.cost) <= .1 && Math.abs(rp ?? 1) >= .15, up = fair && rn >= .15, down = fair && (rn ?? 0) <= -.15, dear = p1 == null || rp >= .15, cheap = p1 != null && (p0 == null || rp <= -.15);
    if (!sn && !sp) return fair && Math.abs(rn) < .15 && Math.abs(rp) < .15 && n1 + n0 >= 20 ? { ...o, key: 'flat', head: '和之前差不多', say: `${o.word}和每个的价钱，变化都不到一成半。` } : wait(`${cheap ? '看起来便宜了一些' : dear ? '看起来贵了一些' : '价钱差不多'}${fair ? '' : `（上一段有 ${gap} 天没投广告）`}，但次数还少，可能只是碰巧。`, '再看一周。');
    if (up && dear) return { ...o, key: 'mixed', head: `${o.word}多了，但更贵`, say: '不能算变好：多花的钱比多来的人还多。' };
    if (down && cheap) return { ...o, key: 'mixed', head: `省了钱，但${o.word}少了`, say: '不能算变好：每个便宜了，来的人却少了。' };
    if (up || cheap) return { ...o, key: 'good', head: '变好了', say: up && cheap ? `${o.word}多了，平均每个还更便宜。` : up ? `${o.word}多了，平均每个的价钱差不多。` : fair ? `${o.word}差不多，但平均每个更便宜。` : '平均每个更便宜。' };
    return { ...o, key: 'bad', head: '变差了', say: down && dear ? `${o.word}少了，平均每个还更贵。` : down ? `${o.word}少了，平均每个的价钱差不多。` : `${o.word}没有变多，平均每个却更贵。` };
  }
  // 主要原因，最多三句，只说数字看得出来的
  function reasons(b, v) {
    const out = [], m = (x, d) => money(x, v.cur, d), { a, z } = v; if (!['good', 'bad', 'mixed'].includes(v.key) || !(a.clicks && z.clicks)) return out;
    if (Math.abs(a.clicks / z.clicks - 1) >= .15 && luck(a.clicks, 1, z.clicks, 1) <= .1) out.push(`从广告点进官网的人次，从 ${num(z.clicks)} ${a.clicks < z.clicks ? '掉到' : '升到'} ${num(a.clicks)}。`);
    const c1 = a.cost / a.clicks, c0 = z.cost / z.clicks, r1 = a.wa / a.clicks, r0 = z.wa / z.clicks, dc = Math.abs(Math.log(c1 / c0)), dr = r1 > 0 && r0 > 0 ? Math.abs(Math.log(r1 / r0)) : 9, ten = x => (x * 100).toFixed(0);
    if (dr >= dc && dr > .1) out.push(`点进官网的人，每 100 个里去按 WhatsApp 的，从 ${ten(r0)} 个${r1 < r0 ? '掉到' : '升到'} ${ten(r1)} 个。`); else if (dc > .1) out.push(`广告点一次的价钱，从 ${m(c0, 2)} ${c1 > c0 ? '涨到' : '降到'} ${m(c1, 2)}。`);
    const worse = v.key !== 'good' && (v.rp ?? 1) > 0, h = b.history.filter(x => x.platform === v.pf && x.day >= v.from && x.day <= v.to), groups = [...new Set(h.map(x => x.adgroup_id))].map(id => { const l = h.filter(x => x.adgroup_id === id); return { name: l[0].adgroup, cost: sum(l, 'cost'), n: sum(l, 'conversions') }; }), base = div(z.cost, z.wa);
    if (base) { const x = groups.map(g => ({ ...g, extra: g.cost - g.n * base })).sort((s, t) => worse ? t.extra - s.extra : s.extra - t.extra)[0]; if (x && Math.abs(x.extra) > a.cost * .1 && (x.extra > 0) === worse) out.push(worse ? `拖累最多的是${q(x.name)}这组：花了 ${m(x.cost)}，${x.n >= 1 ? `只来 ${conv(x.n)} 次 WhatsApp 点击` : '没有带来 WhatsApp 点击'}。` : `出力最多的是${q(x.name)}这组：花了 ${m(x.cost)}，来了 ${conv(x.n)} 次 WhatsApp 点击。`); }
    const c = impacts(b).find(x => x.platform === v.pf && x.day >= shift(v.from, -1) && x.day < v.to && x.state === (v.key === 'good' ? 'good' : 'stop')); if (c) out.push(`时间上刚好接着 ${md(c.day)} 的改动：${changePlain(c.list)}。`);
    return out;
  }
  const FACE = { good: '↑', bad: '↓', mixed: '⇅', flat: '→', wait: '…' };
  const chg = (r, goodUp) => r == null ? '' : Math.abs(r) < .02 ? '<em>和之前一样</em>' : `<em class="${goodUp == null ? '' : (r > 0) === goodUp ? 'up' : 'down'}">${r > 0 ? '多' : '少'}了 ${Math.round(Math.abs(r) * 100)}%</em>`;
  function weeks(b, v) {
    const h = b.history.filter(x => x.platform === v.pf), list = []; for (let i = 7; i >= 0; i--) { const t = shift(b.to, -7 * i), f = shift(t, -6), l = h.filter(x => x.day >= f && x.day <= t), n = sum(l, 'conversions'), c = sum(l, 'cost'); if (new Set(l.filter(x => Number(x.cost) > 0).map(x => x.day)).size >= 5) list.push({ f, t, n, c, each: div(c, n >= 1 ? n : 0) }); }
    if (list.length < 3) return ''; const top = Math.max(...list.map(x => x.n), 1);
    return `<section class="boss-box"><h3>最近几周</h3><div class="boss-weeks">${list.map((x, i) => `<div class="${i === list.length - 1 ? 'now' : ''}"><b>${conv(x.n)}</b><span class="bar"><i style="height:${Math.max(3, x.n / top * 100)}%"></i></span><small>${money(x.each, v.cur)}</small><small>${md(x.f)}</small></div>`).join('')}</div><p class="ads-note">柱子是按 WhatsApp 的人次，下面是平均每次多少钱，和那一周从哪天开始。</p></section>`;
  }
  function bossOne(b, pf, size, now, many) {
    const v = verdictOf(b, pf, size, now), other = verdictOf(b, pf, size === 7 ? 30 : 7, now), m = (x, d) => money(x, v.cur, d), why = reasons(b, v), { a, z } = v, had = z.days >= 1;
    const card = (cls, name, tagText, value, sub) => `<div class="${cls}"><span>${name}${tagText ? `<u>${tagText}</u>` : ''}</span><strong>${value}</strong><small>${sub}</small></div>`, was = (t, c) => had ? `之前 ${t}，${c || '没得比'}` : '之前没有数据';
    const main = v.real ? card('big', '来了几个真实客户', '', num(v.n1), was(num(v.n0), chg(v.rn, true))) + card('big', '平均一个客户多少钱', '', m(v.p1), was(m(v.p0), chg(v.rp, false).replace('多了', '贵了').replace('少了', '便宜了')))
      : card('big', '按了 WhatsApp 的人次', '先代替真实客户', conv(a.wa), was(conv(z.wa), chg(z.wa > 0 ? a.wa / z.wa - 1 : null, true))) + card('big', '平均每次多少钱', '先代替每个客户的钱', m(div(a.cost, a.wa >= 1 ? a.wa : 0)), was(m(div(z.cost, z.wa >= 1 ? z.wa : 0)), chg(a.wa >= 1 && z.wa >= 1 ? a.cost / a.wa / (z.cost / z.wa) - 1 : null, false).replace('多了', '贵了').replace('少了', '便宜了')));
    const side = card('', '花了多少广告费', '', m(a.cost), was(m(z.cost), chg(z.cost > 0 ? a.cost / z.cost - 1 : null))) + (v.real ? card('', '按了 WhatsApp 的人次', '', conv(a.wa), was(conv(z.wa), chg(z.wa > 0 ? a.wa / z.wa - 1 : null, true))) : card('', '真实客户', '', v.registered ? num(a.customers) : '还没有数据', v.registered ? `登记得还不够久，先不拿来下结论` : b.raw?.can_edit === false ? '还没登记' : '<button type="button" class="ads-link" data-tab="leads">登记第一位客户</button>'));
    const scoped = V.board(b.raw, { platform: pf }), list = actions(scoped).filter(x => x.tone !== 'good' && !x.state && x.grade?.key !== 'low' && !/:cpa$/.test(x.key)).slice(0, 3);
    return `<article class="boss b-${v.key}">${many ? `<h2 class="boss-pf">${PLATFORMS[pf]}</h2>` : ''}
    <header class="boss-head"><i aria-hidden="true">${FACE[v.key]}</i><div><p>最近 ${size} 天，和之前 ${size} 天比</p><h2>${esc(v.head)}</h2><p class="say">${esc(v.key === 'wait' ? v.why + v.next : v.say)}</p></div></header>
    <div class="boss-nums">${main}${side}</div>
    <p class="boss-other">${size === 7 ? '拉长到 30 天看' : '只看最近 7 天'}：<b>${esc(other.head)}</b>。${esc(other.key === 'wait' ? other.why : other.say)}</p>
    ${why.length ? `<section class="boss-box"><h3>为什么</h3><ul class="boss-why">${why.map(x => `<li>${esc(x)}</li>`).join('')}</ul></section>` : ''}
    <section class="boss-box"><h3>现在该做的事</h3>${list.length ? `<ol class="boss-do">${list.map(x => `<li><div><b>${esc(x.plain)}</b>${x.gain?.text ? `<small>${esc(x.gain.text)}</small>` : ''}</div><button type="button" class="ads-link" data-tab="${x.tab}">看详细</button></li>`).join('')}</ol>` : '<p>目前没有要动手的事。</p>'}</section>
    ${weeks(b, v)}<p class="ads-note">${md(v.from)} 到 ${md(v.to)}，对比 ${md(v.pFrom)} 到 ${md(v.pTo)}。最近两三天的 WhatsApp 点击，Google 之后还可能补上几次。</p></article>`;
  }
  const bossView = (b, size, now = Date.now()) => b.active.length ? b.active.map(pf => bossOne(b, pf, size, now, b.active.length > 1)).join('') : empty('还没有广告数据。');

  /* ---------- 平台对比 ---------- */
  function platformView(b) {
    const row = k => { const p = b.pf[k]; if (!p) return ''; const d = b.daily.filter(x => x.platform === k && x.day >= b.from), l = b.leads.filter(x => x.platform === k && x.stage !== 'invalid'), t = { cost: sum(d, 'cost'), n: sum(d, 'conversions'), c: sum(d, 'clicks') }, on = !!p.first_day;
      return `<tr class="${on ? '' : 'off'}"><th scope="row"><b>${PLATFORMS[k]}</b>${on ? '' : ' <span class="ads-off">未接入</span>'}</th>${(on ? [money(t.cost, p.currency), num(t.c), money(div(t.cost, t.c), p.currency, 2), conv(t.n), money(div(t.cost, t.n >= 1 ? t.n : 0), p.currency, 2), l.length ? num(l.length) : '—', l.length ? money(t.cost / l.length, p.currency) : '—'] : Array(7).fill('')).map((v, i) => `<td class="n" data-h="${['花费', '点击', '每次点击', '平台报的转化', '每次转化', '真实客户', '每个客户'][i]}">${v}</td>`).join('')}</tr>`; };
    return `<table class="ads-table cards"><thead><tr><th scope="col">平台</th><th scope="col" class="n">花费</th><th scope="col" class="n">点击</th><th scope="col" class="n">每次点击</th><th scope="col" class="n">平台报的转化</th><th scope="col" class="n">每次转化</th><th scope="col" class="n">真实客户</th><th scope="col" class="n">每个客户</th></tr></thead><tbody>${Object.keys(PLATFORMS).map(row).join('')}</tbody></table><p class="ads-note">各平台报的「转化」算法不同，不能直接比。要比，就比最右边「每个客户」。</p>`;
  }
  return { TAB, COLS, GROUPS, HEAT, NEXT, grade, luck, span90, parts, spanNote, ngrams, suggestNegatives, suggestKeywords, termCost, termView, negativeBox, actions, actionList, pacing, pacingView, why, whyView, detailRows, grid, csv, bubble, heat, bars, adView, qualityView, pageView, shareOf, shareView, auctionView, payback, paybackView, sourceView, impacts, impactView, plan, planView, platformView, verdictOf, reasons, bossView, changeText, changePlain };
})(window.AdsView);

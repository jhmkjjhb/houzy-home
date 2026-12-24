/* HOUZY 广告看板 · Google Ads 每日同步
 * 只读取广告数据并写进 HOUZY 后台，不改任何广告、预算或关键词。
 * 在 Google Ads：工具 → 批量操作 → 脚本 → 新建，整段贴上，授权后设为每天运行。
 * 请从看板的「平台与数据」里复制，那里会自动填好同步密钥。不要把填好密钥的版本发给别人。 */
var CONFIG = {
  url: '__URL__',
  key: '__KEY__',
  token: '__TOKEN__',
  days: 14,          // 每天重读最近 14 天，因为 Google 会事后补算转化
  backfillDays: 90   // 第一次运行时补读的天数
};

function main() {
  var first = send({ ping: '1' });
  var tz = AdsApp.currentAccount().getTimeZone();
  var span = first.last_day ? CONFIG.days : CONFIG.backfillDays;
  var windows = split(span, 14);
  windows.forEach(function (w, i) {
    var from = day(w[0], tz), to = day(w[1], tz), errors = [], levels = {};
    var where = " AND segments.date BETWEEN '" + from + "' AND '" + to + "'";
    read(levels, errors, 'campaign', function () { return campaigns(where); });
    read(levels, errors, 'adgroup', function () { return adgroups(where); });
    read(levels, errors, 'keyword', function () { return keywords(where); });
    read(levels, errors, 'search_term', function () { return searchTerms(where); });
    var extra = {}, breakdown = {};
    Object.keys(DAILY).forEach(function (k) { read(breakdown, errors, k, function () { return DAILY[k](where); }); });
    // 改动记录 Google 只给最近 30 天；点击对应的广告词要一天一天查
    if (i === windows.length - 1) {
      read(extra, errors, 'changes', function () { return changes(tz); });
      read(extra, errors, 'clicks', function () { return clicks(Math.min(span, 14), tz); });
      // 快照：最近 30 天，记在今天名下
      var recent = " AND segments.date BETWEEN '" + day(30, tz) + "' AND '" + day(1, tz) + "'";
      read(breakdown, errors, 'quality', function () { return quality(recent, to); });
      read(breakdown, errors, 'negative', function () { return negatives(to); });
      // 同行竞价不是每个账户都开放给脚本，读不到不算出错
      read(breakdown, [], 'auction', function () { return auction(recent, to); });
    }
    var out = send({ from: from, to: to, currency: AdsApp.currentAccount().getCurrencyCode(), levels: levels, breakdown: breakdown, changes: extra.changes || [], clicks: extra.clicks || [], errors: errors });
    Logger.log(from + ' 到 ' + to + '：写入 ' + out.rows + ' 行' + (errors.length ? '，有 ' + errors.length + ' 项没读到：' + errors.join('；') : ''));
  });
}

// 某一项读不到时照样同步其他项，并把原因记到看板上
function read(target, errors, name, fn) {
  try { target[name] = fn(); } catch (e) { errors.push(name + ': ' + String(e.message || e).slice(0, 180)); }
}

function rows(query) {
  var out = [], it = AdsApp.search(query);
  while (it.hasNext()) out.push(it.next());
  return out;
}

function base(r) {
  var m = r.metrics;
  return { day: r.segments.date, campaign_id: String(r.campaign.id), campaign: r.campaign.name,
    impressions: Number(m.impressions || 0), clicks: Number(m.clicks || 0),
    cost: Math.round(Number(m.costMicros || 0) / 10000) / 100, conversions: Math.round(Number(m.conversions || 0) * 100) / 100 };
}
function add(o, more) { for (var k in more) o[k] = more[k]; return o; }
var METRICS = 'segments.date, metrics.impressions, metrics.clicks, metrics.cost_micros, metrics.conversions';

function campaigns(where) {
  return rows('SELECT campaign.id, campaign.name, campaign.status, campaign_budget.amount_micros, metrics.search_impression_share, metrics.search_budget_lost_impression_share, metrics.search_rank_lost_impression_share, ' + METRICS +
    ' FROM campaign WHERE metrics.impressions > 0' + where).map(function (r) {
    var b = base(r), extra = { budget: Number((r.campaignBudget || {}).amountMicros || 0) / 1e6 }, share = Number(r.metrics.searchImpressionShare || 0);
    if (share > 0) add(extra, { eligible: Math.round(b.impressions / share), lost_budget: Number(r.metrics.searchBudgetLostImpressionShare || 0), lost_rank: Number(r.metrics.searchRankLostImpressionShare || 0) });
    return add(b, { key: b.campaign_id, status: r.campaign.status, extra: extra });
  });
}

function adgroups(where) {
  return rows('SELECT campaign.id, campaign.name, campaign.status, ad_group.id, ad_group.name, ad_group.status, ' + METRICS + ' FROM ad_group WHERE metrics.impressions > 0' + where).map(function (r) {
    var id = String(r.adGroup.id);
    return add(base(r), { key: id, adgroup_id: id, adgroup: r.adGroup.name, status: r.campaign.status === 'ENABLED' ? r.adGroup.status : r.campaign.status });
  });
}

function keywords(where) {
  return rows('SELECT campaign.id, campaign.name, campaign.status, ad_group.id, ad_group.name, ad_group.status, ad_group_criterion.criterion_id, ad_group_criterion.keyword.text, ad_group_criterion.keyword.match_type, ad_group_criterion.status, ' + METRICS +
    ' FROM keyword_view WHERE metrics.impressions > 0' + where).map(function (r) {
    var c = r.adGroupCriterion, live = r.campaign.status === 'ENABLED' && r.adGroup.status === 'ENABLED';
    return add(base(r), { key: r.adGroup.id + '~' + c.criterionId, adgroup_id: String(r.adGroup.id), adgroup: r.adGroup.name, name: c.keyword.text, match: c.keyword.matchType, status: live ? c.status : 'PAUSED' });
  });
}

function searchTerms(where) {
  function query(source) {
    return rows('SELECT campaign.id, campaign.name, ad_group.id, ad_group.name, search_term_view.search_term, search_term_view.status, ' + (source ? 'segments.search_term_match_source, ' : '') + METRICS +
      ' FROM search_term_view WHERE metrics.clicks > 0' + where);
  }
  var list;
  try { list = query(true); } catch (e) { list = query(false); }
  return list.map(function (r) {
    var src = r.segments.searchTermMatchSource || '', term = r.searchTermView.searchTerm;
    return add(base(r), { key: r.adGroup.id + '~' + src + '~' + term, adgroup_id: String(r.adGroup.id), adgroup: r.adGroup.name, name: term, match: src.indexOf('AI_MAX') === 0 ? 'AI_MAX' : '', status: r.searchTermView.status });
  });
}

// 分项数据：同一天里按时段、设备、地区、人群、落地页、文案拆开
function part(r, key, extra) {
  var b = base(r), o = { day: b.day, campaign_id: b.campaign_id, key: String(key), impressions: b.impressions, clicks: b.clicks, cost: b.cost, conversions: b.conversions };
  if (extra) o.extra = extra;
  return o;
}
function parts(fields, from, where, key, extra) {
  return rows('SELECT campaign.id, campaign.name, ' + fields + ', ' + METRICS + ' FROM ' + from + ' WHERE metrics.impressions > 0' + where).map(function (r) { return part(r, key(r), extra && extra(r)); });
}
var DAILY = {
  hour: function (w) { return parts('segments.hour', 'campaign', w, function (r) { return r.segments.hour; }); },
  device: function (w) { return parts('segments.device', 'campaign', w, function (r) { return r.segments.device; }); },
  age: function (w) { return parts('ad_group_criterion.age_range.type', 'age_range_view', w, function (r) { return r.adGroupCriterion.ageRange.type; }); },
  gender: function (w) { return parts('ad_group_criterion.gender.type', 'gender_view', w, function (r) { return r.adGroupCriterion.gender.type; }); },
  landing: function (w) { return parts('landing_page_view.unexpanded_final_url', 'landing_page_view', w, function (r) { return String(r.landingPageView.unexpandedFinalUrl || '').split(/[?#]/)[0]; }); },
  geo: function (w) {
    var list = parts('segments.geo_target_city, geographic_view.country_criterion_id', 'geographic_view', w, function (r) { return r.segments.geoTargetCity || 'other'; }), ids = {}, names = {};
    list.forEach(function (x) { if (x.key !== 'other') ids[x.key] = 1; });
    var all = Object.keys(ids);
    for (var i = 0; i < all.length; i += 200) rows("SELECT geo_target_constant.resource_name, geo_target_constant.name FROM geo_target_constant WHERE geo_target_constant.resource_name IN ('" + all.slice(i, i + 200).join("','") + "')").forEach(function (r) { names[r.geoTargetConstant.resourceName] = r.geoTargetConstant.name; });
    list.forEach(function (x) { x.key = names[x.key] || 'other'; });
    return list;
  },
  ad: function (w) {
    return parts('campaign.status, ad_group.id, ad_group.name, ad_group.status, ad_group_ad.ad.id, ad_group_ad.status, ad_group_ad.ad_strength, ad_group_ad.ad.final_urls, ad_group_ad.ad.responsive_search_ad.headlines', 'ad_group_ad', w, function (r) { return r.adGroupAd.ad.id; }, function (r) {
      var a = r.adGroupAd, live = r.campaign.status === 'ENABLED' && r.adGroup.status === 'ENABLED';
      return { title: (((a.ad.responsiveSearchAd || {}).headlines) || []).slice(0, 3).map(function (h) { return h.text; }).join(' / '), campaign: r.campaign.name, adgroup: r.adGroup.name, status: live ? a.status : 'PAUSED', strength: a.adStrength || '', url: String((a.ad.finalUrls || [])[0] || '').split(/[?#]/)[0] };
    });
  }
};
function quality(where, today) {
  return rows('SELECT campaign.id, campaign.status, ad_group.id, ad_group.name, ad_group.status, ad_group_criterion.criterion_id, ad_group_criterion.keyword.text, ad_group_criterion.status, ad_group_criterion.quality_info.quality_score, ad_group_criterion.quality_info.creative_quality_score, ad_group_criterion.quality_info.post_click_quality_score, ad_group_criterion.quality_info.search_predicted_ctr, metrics.impressions, metrics.clicks, metrics.cost_micros, metrics.conversions, metrics.search_impression_share, metrics.search_rank_lost_impression_share FROM keyword_view WHERE metrics.impressions > 0' + where).map(function (r) {
    var c = r.adGroupCriterion, q = c.qualityInfo || {}, m = r.metrics, live = r.campaign.status === 'ENABLED' && r.adGroup.status === 'ENABLED';
    return { day: today, campaign_id: String(r.campaign.id), key: r.adGroup.id + '~' + c.criterionId, impressions: Number(m.impressions || 0), clicks: Number(m.clicks || 0), cost: Math.round(Number(m.costMicros || 0) / 10000) / 100, conversions: Math.round(Number(m.conversions || 0) * 100) / 100,
      extra: { name: c.keyword.text, adgroup: r.adGroup.name, status: live ? c.status : 'PAUSED', qs: Number(q.qualityScore || 0) || null, rel: q.creativeQualityScore || '', page: q.postClickQualityScore || '', ctr: q.searchPredictedCtr || '', share: Number(m.searchImpressionShare || 0) || null, lost_rank: Number(m.searchRankLostImpressionShare || 0) } };
  });
}
function negatives(today) {
  return rows("SELECT campaign.id, campaign_criterion.criterion_id, campaign_criterion.keyword.text, campaign_criterion.keyword.match_type FROM campaign_criterion WHERE campaign_criterion.negative = TRUE AND campaign_criterion.type = 'KEYWORD' AND campaign.status != 'REMOVED'").map(function (r) {
    var k = r.campaignCriterion.keyword;
    return { day: today, campaign_id: String(r.campaign.id), key: k.text + '~' + k.matchType, extra: { match: k.matchType, text: k.text } };
  });
}
function auction(where, today) {
  return rows('SELECT campaign.id, segments.auction_insight_domain, metrics.auction_insight_search_impression_share, metrics.auction_insight_search_overlap_rate, metrics.auction_insight_search_position_above_rate, metrics.auction_insight_search_outranking_share, metrics.auction_insight_search_top_impression_percentage, metrics.auction_insight_search_absolute_top_impression_percentage FROM campaign WHERE campaign.status = \'ENABLED\'' + where).map(function (r) {
    var m = r.metrics;
    return { day: today, campaign_id: String(r.campaign.id), key: r.segments.auctionInsightDomain, extra: { share: m.auctionInsightSearchImpressionShare, overlap: m.auctionInsightSearchOverlapRate, above: m.auctionInsightSearchPositionAboveRate, win: m.auctionInsightSearchOutrankingShare, top: m.auctionInsightSearchTopImpressionPercentage, abs: m.auctionInsightSearchAbsoluteTopImpressionPercentage } };
  });
}

var KINDS = { CAMPAIGN: '广告系列设置', CAMPAIGN_BUDGET: '预算', AD_GROUP: '广告组', AD_GROUP_AD: '广告', AD: '广告文案', AD_GROUP_CRITERION: '关键词', CAMPAIGN_CRITERION: '否定词或定位', ASSET: '素材', CAMPAIGN_ASSET: '素材', AD_GROUP_ASSET: '素材' };
var OPS = { CREATE: '新增', UPDATE: '修改', REMOVE: '删除' };
function changes(tz) {
  var from = day(28, tz), to = day(0, tz), seen = {};
  rows("SELECT change_event.change_date_time, change_event.change_resource_type, change_event.resource_change_operation, campaign.name FROM change_event WHERE change_event.change_date_time >= '" + from + "' AND change_event.change_date_time <= '" + to + " 23:59:59' ORDER BY change_event.change_date_time DESC LIMIT 2000").forEach(function (r) {
    var c = r.changeEvent, d = String(c.changeDateTime).slice(0, 10), name = (r.campaign || {}).name || '账户';
    var key = [d, c.changeResourceType, c.resourceChangeOperation, name].join('|');
    if (!seen[key]) seen[key] = { key: key, day: d, n: 0, campaign: (r.campaign || {}).name || '', text: name + '：' + (OPS[c.resourceChangeOperation] || '改动') + (KINDS[c.changeResourceType] || '其他设置') };
    seen[key].n++;
  });
  return Object.keys(seen).map(function (k) { var s = seen[k]; return { key: s.key, day: s.day, campaign: s.campaign, summary: s.text + (s.n > 1 ? '（' + s.n + ' 处）' : '') }; });
}

// 点击编号对应的广告词。后台只会用它更新官网记过来源码的点击，其他的不保存。
function clicks(days, tz) {
  var out = [];
  for (var i = days; i >= 0; i--) {
    rows("SELECT click_view.gclid, click_view.keyword_info.text, campaign.id, campaign.name, ad_group.id, ad_group.name, segments.date FROM click_view WHERE segments.date = '" + day(i, tz) + "'").forEach(function (r) {
      if (r.clickView.gclid) out.push({ click_id: r.clickView.gclid, campaign_id: String(r.campaign.id), campaign: r.campaign.name, adgroup_id: String((r.adGroup || {}).id || ''), adgroup: (r.adGroup || {}).name || '', keyword: (r.clickView.keywordInfo || {}).text || '' });
    });
  }
  return out;
}

function split(span, size) {
  var out = [];
  for (var start = span; start > 0; start -= size) out.push([start, Math.max(0, start - size + 1)]);
  if (!out.length || out[out.length - 1][1] > 0) out.push([0, 0]);
  return out;
}
function day(ago, tz) { return Utilities.formatDate(new Date(Date.now() - ago * 864e5), tz, 'yyyy-MM-dd'); }

function send(data) {
  var res = UrlFetchApp.fetch(CONFIG.url + '/rest/v1/rpc/ads_ingest', { method: 'post', contentType: 'application/json', headers: { apikey: CONFIG.key }, payload: JSON.stringify({ p_token: CONFIG.token, p_data: data }), muteHttpExceptions: true });
  if (res.getResponseCode() !== 200) throw new Error('写入 HOUZY 后台失败（' + res.getResponseCode() + '）：' + res.getContentText().slice(0, 300));
  return JSON.parse(res.getContentText());
}

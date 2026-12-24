// Google Ads 每日脚本和官网来源码：用假的 AdsApp / 浏览器跑，不连任何账户。
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');let checks=0;const ok=(v,m)=>{assert(v,m);checks++;};
function run({last_day,fail}={}){
 const sent=[],queries=[],now=Date.parse('2026-12-24T01:00:00Z');class D extends Date{constructor(...a){a.length?super(...a):super(now)}static now(){return now}}
 const M={impressions:'100',clicks:'5',costMicros:'20340000',conversions:1.3333},C={id:'1',name:'主系列',status:'ENABLED'},G={id:'11',name:'全屋',status:'ENABLED'},S={date:'2026-12-20'};
 const answer=q=>{queries.push(q);if(fail&&fail(q))throw new Error('unsupported field');
  if(/auction_insight/.test(q))throw new Error('not allowed for this account');
  if(/segments\.hour/.test(q))return [{campaign:C,segments:{...S,hour:14},metrics:M}];if(/segments\.device/.test(q))return [{campaign:C,segments:{...S,device:'MOBILE'},metrics:M}];
  if(/FROM geographic_view/.test(q))return [{campaign:C,segments:{...S,geoTargetCity:'geoTargetConstants/1'},metrics:M},{campaign:C,segments:S,metrics:M}];if(/FROM geo_target_constant/.test(q))return [{geoTargetConstant:{resourceName:'geoTargetConstants/1',name:'Johor Bahru'}}];
  if(/FROM age_range_view/.test(q))return [{campaign:C,adGroupCriterion:{ageRange:{type:'AGE_RANGE_25_34'}},segments:S,metrics:M}];if(/FROM gender_view/.test(q))return [{campaign:C,adGroupCriterion:{gender:{type:'MALE'}},segments:S,metrics:M}];
  if(/FROM landing_page_view/.test(q))return [{campaign:C,landingPageView:{unexpandedFinalUrl:'https://example.com/a?gclid=secret'},segments:S,metrics:M}];
  if(/FROM ad_group_ad/.test(q))return [{campaign:C,adGroup:G,adGroupAd:{status:'ENABLED',adStrength:'GOOD',ad:{id:'9',finalUrls:['https://example.com/'],responsiveSearchAd:{headlines:[{text:'A'},{text:'B'}]}}},segments:S,metrics:M}];
  if(/quality_info/.test(q))return [{campaign:C,adGroup:G,adGroupCriterion:{criterionId:'5',status:'ENABLED',keyword:{text:'jb renovation'},qualityInfo:{qualityScore:5,postClickQualityScore:'BELOW_AVERAGE'}},metrics:M}];
  if(/FROM campaign_criterion/.test(q))return [{campaign:C,campaignCriterion:{keyword:{text:'job',matchType:'BROAD'}}}];
  if(/FROM campaign /.test(q))return [{campaign:C,campaignBudget:{amountMicros:'85000000'},segments:S,metrics:{...M,searchImpressionShare:.5,searchBudgetLostImpressionShare:.3,searchRankLostImpressionShare:.2}}];
  if(/FROM ad_group /.test(q))return [{campaign:C,adGroup:G,segments:S,metrics:M}];
  if(/FROM keyword_view/.test(q))return [{campaign:C,adGroup:G,adGroupCriterion:{criterionId:'5',status:'ENABLED',keyword:{text:'jb renovation',matchType:'EXACT'}},segments:S,metrics:M}];
  if(/FROM search_term_view/.test(q))return [{campaign:C,adGroup:G,searchTermView:{searchTerm:'kitchen',status:'NONE'},segments:{...S,searchTermMatchSource:/match_source/.test(q)?'AI_MAX_BROAD_MATCH':undefined},metrics:M}];
  if(/FROM change_event/.test(q))return [1,2].map(()=>({campaign:C,changeEvent:{changeDateTime:'2026-12-23 02:10:00',changeResourceType:'CAMPAIGN_CRITERION',resourceChangeOperation:'CREATE'}}));
  if(/FROM click_view/.test(q))return [{campaign:C,adGroup:G,clickView:{gclid:'gclid-1',keywordInfo:{text:'jb renovation'}}}];throw new Error('unexpected query '+q);};
 const ctx={Date:D,JSON,Logger:{log(){}},Utilities:{formatDate:d=>new Date(d).toISOString().slice(0,10)},AdsApp:{currentAccount:()=>({getTimeZone:()=>'Asia/Shanghai',getCurrencyCode:()=>'CNY'}),search:q=>{const r=answer(q);let i=0;return {hasNext:()=>i<r.length,next:()=>r[i++]};}},
  UrlFetchApp:{fetch:(u,o)=>{const b=JSON.parse(o.payload);sent.push(b.p_data);return {getResponseCode:()=>200,getContentText:()=>JSON.stringify(b.p_data.ping?{ok:true,last_day}:{ok:true,rows:1})};}}};
 vm.runInNewContext(fs.readFileSync('portal/ads/google-ads-script.js','utf8')+';main();',ctx);return {sent:sent.filter(s=>!s.ping),queries};
}
let {sent,queries}=run({last_day:'2026-12-23'});ok(sent.length===1&&sent[0].from==='2026-12-10'&&sent[0].to==='2026-12-24'||sent.length===2,'daily run covers two weeks');
const all=run({last_day:null}).sent;const days=new Set();for(const s of all)for(let d=Date.parse(s.from);d<=Date.parse(s.to);d+=864e5){assert(!days.has(d),'windows overlap');days.add(d);}
ok(days.size===91,'first run reads 90 days back to today without gaps or overlaps');
const L=sent[0].levels;ok(L.campaign[0].cost===20.34&&L.campaign[0].extra.budget===85&&L.campaign[0].extra.eligible===200,'money converted from micros, share kept');ok(L.keyword[0].key==='11~5'&&L.keyword[0].match==='EXACT'&&L.search_term[0].match==='AI_MAX','keyword and search term rows');
const last=sent[sent.length-1];ok(last.changes.length===1&&/主系列：新增否定词或定位（2 处）/.test(last.changes[0].summary)&&last.clicks[0].keyword==='jb renovation','changes grouped, clicks carry the keyword');
ok(!/user_email/.test(queries.join()),'who made a change is not read');ok(!/\b(pause|enable|setBudget|mutate|remove)\s*\(/.test(fs.readFileSync('portal/ads/google-ads-script.js','utf8')),'script only reads the account');
{const x=last.breakdown;ok(x.hour[0].key==='14'&&x.device[0].key==='MOBILE'&&x.age.length===1&&x.gender.length===1&&x.ad[0].extra.title==='A / B','breakdowns sent');ok(x.geo.map(g=>g.key).join()==='Johor Bahru,other','places by name');ok(x.landing[0].key==='https://example.com/a','page address without the click id');
ok(x.quality[0].extra.qs===5&&x.quality[0].day===last.to&&x.negative[0].extra.text==='job','snapshots dated today');ok(!('auction' in x)&&!last.errors.length,'rivals not available to this account: no false alarm');ok(!sent.slice(0,-1).some(s=>s.breakdown.quality),'snapshots only once per run');}
// One unsupported field must not cost the whole day.
sent=run({last_day:'2026-12-23',fail:q=>/match_source/.test(q)}).sent;ok(sent[0].levels.search_term.length===1&&!sent[0].errors.length,'search terms still read without the match source');
sent=run({last_day:'2026-12-23',fail:q=>/keyword_view/.test(q)&&!/quality_info/.test(q)}).sent;ok(!('keyword' in sent[0].levels)&&/^keyword: /.test(sent[0].errors[0])&&sent[0].levels.campaign.length,'failed part is reported, the rest is sent');

function site(search,{stored,href='https://wa.me/60105898786',lang='zh-CN'}={}){
 const calls=[],mem={...(stored?{'houzy-ad':JSON.stringify(stored)}:{})};let click;const ctx={URL,URLSearchParams,JSON,Date,Uint8Array,crypto:require('node:crypto').webcrypto,location:{search,pathname:'/kitchen.html'},localStorage:{getItem:k=>mem[k]??null,setItem:(k,v)=>{mem[k]=v}},document:{documentElement:{lang},addEventListener:(t,f)=>{click=f}},fetch:(u,o)=>{calls.push(JSON.parse(o.body).p_data);return Promise.resolve()}};ctx.window=ctx;
 vm.runInNewContext(fs.readFileSync('ad-ref.js','utf8'),ctx);const a={href};const press=()=>{click&&click({target:{closest:()=>a}});return decodeURIComponent(a.href)};return {press,calls,mem};}
let s=site('?gclid=Cj0KCQ_test-1'),h=s.press();ok(/^https:\/\/wa\.me\/60105898786\?text=你好，我想咨询装修。 \[HZ-[A-HJ-NP-Z2-9]{6}\]$/.test(h),'ad visitor gets a code: '+h);ok(s.calls.length===1&&s.calls[0].click_id==='Cj0KCQ_test-1'&&s.calls[0].platform==='google','click recorded once');
ok(s.press()===h&&s.calls.length===1,'a second press keeps the same code');
s=site('',{});ok(s.press()==='https://wa.me/60105898786'&&!s.calls.length,'ordinary visitors: nothing changes');
s=site('?gclid=Cj0KCQ_test-1',{href:'https://wa.me/60105898786?text=Hi%2C%20kitchen'});ok(/Hi, kitchen \[HZ-/.test(s.press()),'existing message kept');
for(const href of ['https://wa.me/8613632435304','https://wa.me/message/QGHOL7T7XDZEL1','https://example.com/'])ok(site('?gclid=Cj0KCQ_test-1',{href}).press()===href,'left alone: '+href);
ok(site('?utm_source=facebook&utm_medium=paid&utm_content=video-a').press().includes('[HZ-')&&!site('?utm_source=facebook').press().includes('[HZ-'),'Facebook ads yes, ordinary Facebook posts no');
ok(site('',{stored:{platform:'google',click_id:'x',at:Date.now()-5*864e5}}).press().includes('[HZ-')&&!site('',{stored:{platform:'google',click_id:'x',at:Date.now()-31*864e5}}).press().includes('[HZ-'),'remembered for 30 days');
console.log('PASS',checks,'ads sync script and website source code checks');

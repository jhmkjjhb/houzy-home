const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');let checks=0;const ok=(v,m)=>{assert(v,m);checks++;},near=(a,b,e,m)=>ok(Math.abs(a-b)<=e,`${m}: ${a} vs ${b}`);
const ctx={window:{},Intl,Date,URL};for(const f of ['portal/ads/view.js','portal/ads/pro.js','tests/ads-demo.js'])vm.runInNewContext(fs.readFileSync(f,'utf8'),ctx);const {AdsView:V,AdsPro:P,AdsDemo}=ctx.window;
const demo=AdsDemo(14),board=(o={},pf='all')=>V.board({...demo,...o},{platform:pf}),b=board();
// 是真的还是运气：对照统计教科书数值
near(P.grade(100,0,33.333).p,Math.exp(-3),1e-3,'zero results where three were expected');ok(P.grade(100,0,33).key==='high'&&P.grade(50,0,33).key==='low'&&P.grade(0,0,33).key==='low','little money proves nothing');
near(P.luck(0,1,5,1),2*.5**5,1e-9,'exact two-sided test 0 vs 5');near(P.luck(5,1,5,1),1,1e-9,'no difference');ok(P.luck(5,100,5,20)<.05&&P.luck(1,100,2,100)>.5,'spend is taken into account');
{const [lo,hi]=P.span90(10);near(lo,5.43,.05,'90% low');near(hi,16.96,.05,'90% high');ok(P.span90(0)[0]===0&&P.span90(0)[1]>2.9&&P.span90(0)[1]<3.1,'nothing yet can still mean up to three');}
// 搜索词：同一个搜索只算一次钱；自己的词、有转化的、已经否的都不建议否
const neg=P.suggestNegatives(b).map(w=>w.word);ok(neg.includes('sink')&&neg.includes('table')&&!neg.includes('saw')&&!neg.includes('kitchen')&&!neg.includes('price'),'negative ideas: '+neg);
near(P.termCost(b,P.suggestNegatives(b)),V.sum(b.rows('search_term').filter(t=>!t.conversions&&P.suggestNegatives(b).some(w=>w.terms.includes(t.name))),'cost'),1e-9,'a search with two bad words counts once');ok(P.ngrams(b,2).some(w=>w.word==='demo table'),'two-word groups');
ok(P.suggestKeywords(b).some(t=>t.name==='demo terrace house renovation')&&!P.suggestKeywords(b).some(t=>t.name==='demo renovation'),'new keywords exclude the ones already bought');
{const h=board({items:[...demo.items,{...demo.items.find(x=>x.level==='search_term'),key:'z1',name:'houzy sdn bhd',cost:50,clicks:9,conversions:0}]});ok(!P.suggestNegatives(h).some(w=>/houzy|sdn|bhd/.test(w.word)),'our own name is never called waste');}
// 今天该做什么
const acts=P.actions(b),has=(re,l=acts)=>l.some(a=>re.test(a.title));
ok(has(/Year-End Promo.*该停/)&&!has(/Cream Home/),'losing copy is named, paused copy is not');ok(acts.find(a=>/Year-End/.test(a.title)).why.includes('Demo Kitchen Cabinets'),'the better copy next to it is named');
ok(has(/所有广告都进首页/)&&has(/质量得分只有 2/)&&has(/输在排名/)&&has(/振林山/),'page, quality, rank and area problems found');ok(acts.filter(a=>a.tone!=='good').every((a,i,l)=>!i||l[i-1].score>=a.score)&&acts[0].tone!=='good','most important first');
{const key=acts[0].key,h=board({todo:[{key,state:'skip'}]});ok(P.actions(h).find(a=>a.key===key).state==='skip'&&!P.actionList(h,true).includes(`data-key="${key}"`)&&/1 条已处理/.test(P.actionList(h)),'dismissed advice stays hidden');}
ok(P.actions(board({platforms:demo.platforms.map(p=>({...p,rule:null}))})).every(a=>!/该停的线/.test(a.title)),'no rule, no stop advice');ok(!P.actions(board({},'meta')).length,'unconnected platform gives no advice');
// 预算进度
const p=P.pacing(b),march=demo.history.filter(x=>x.day>='2026-03-01');near(p.spent,V.sum(march,'cost'),.01,'month to date');ok(p.dim===31&&p.gone===22&&p.daily===70,'days and live budgets only');near(p.end,p.spent+p.rate*9,.01,'month end at the current pace');
// 为什么变了：两部分加起来等于总变化
const w=P.why(b);if(w)near(w.price+w.rate,w.a1-w.a0,1e-9,'price and rate explain the whole change');near(w.groups.reduce((t,g)=>t+g.extra,0),b.now.cost-b.now.conversions*w.a0,.5,'group shares add up');
// 明细
const st={level:'keyword',sort:'cost',desc:true,groups:['share']};let g=P.grid(b,st);ok(!g.includes('<b>sink</b>')&&/质量得分/.test(g)&&g.includes('5 / 10'),'quality joined to keywords');
ok(P.detailRows(b,{...st,sort:'cpa',desc:false}).list.filter(x=>x.conversions>=1).every((x,i,l)=>!i||l[i-1].cost/l[i-1].conversions<=x.cost/x.conversions),'sorted by cost per result, blanks last');
ok(P.detailRows(b,{level:'keyword',adgroup:{id:'12'}}).list.every(x=>x.adgroup_id==='12')&&P.detailRows(b,{level:'keyword',find:'装修'}).list.length>=1,'drill-down and search');
ok(!P.grid(b,{level:'search_term',sort:'cost',groups:[]}).includes('<b>sink'),'search terms escaped');
{const c=P.csv(board({items:[{...demo.items.find(x=>x.level==='keyword'),name:'=HYPERLINK("x")',cost:9}]}),{level:'keyword'});ok(c.startsWith('\ufeff')&&c.includes(`"'=HYPERLINK(""x"")"`),'export opens in Excel and cannot run a formula');}
// 时段
{const cells=demo.breakdown.filter(x=>x.kind==='hour'),h=P.heat(b,'cost');ok(h.includes('周一')&&(h.match(/<th scope="col">\d+点/g)||[]).length===14,'only hours that ran');near(V.sum(P.parts(b,'hour'),'cost'),V.sum(cells,'cost'),.01,'hour totals kept');}
ok(/看不出差别/.test(P.bars(b,'device','设备'))&&/比平均差/.test(P.bars(b,'geo','地区')),'thin rows are not judged');
// 份额三段合起来是 100%
{const s=P.shareOf(b.rows('campaign')[0]);near(s.got+s.rank+s.budget,1,.001,'share adds up');}
// 回本：人民币花费、马币成交，没有汇率不硬算
{const r=P.payback(b,0);ok(r.steps[0].count===2&&r.steps[2].count===2&&r.steps[3].count===1&&r.need&&r.back===null,'pipeline counts, no made-up rate');near(P.payback(b,1.6).back,30000*1.6/b.now.cost,1e-6,'return with the owner rate');ok(/未知来源/.test(P.sourceView(b)),'unmatched customers get their own row');}
// 改动前后
{const l=P.impacts(b),c1=l.find(x=>x.list[0].id==='c1'),c3=l.find(x=>x.list[0].id==='c3');ok(c1.state==='wait'&&c1.days===1,'one day after is too early');ok(c3.days===7&&c3.state!=='wait','a week after is judged');const d=c3.day,pre=demo.history.filter(x=>x.day>=ctx.window.AdsView.shift(d,-7)&&x.day<d);near(c3.before.cost,V.sum(pre,'cost'),.01,'seven days before, change day left out');}
// 试算
{const a=P.plan(b),z=P.plan(b,{1:120});ok(a.length===2&&a.every(x=>x.next===x.now),'paused campaigns left out');ok(z[0].z.n>a[0].z.n&&z[0].z.lo<z[0].z.n&&z[0].z.hi>z[0].z.n&&z[0].big,'more budget, a range and a warning');ok(P.plan(b,{1:99999})[0].z.spend<=z[0].room*7+.01,'cannot spend more than there are searches');ok(P.plan(b,{1:0})[0].z.n===0,'zero budget, zero results');}
// 每个画面都能画，也不会漏出 undefined
for(const days of [7,14,30])for(const pf of ['all','google','meta']){const x=V.board(AdsDemo(days),{platform:pf});for(const f of ['negativeBox','actionList','pacingView','whyView','heat','adView','qualityView','pageView','shareView','auctionView','paybackView','sourceView','impactView','planView','platformView']){const h=P[f](x);assert(typeof h==='string'&&!/undefined|NaN|Infinity/.test(h),f+' '+days+pf);}
 for(const level of Object.keys(V.LEVELS)){const s={level,sort:'cost',groups:Object.keys(P.GROUPS)};for(const f of ['grid','csv','bubble'])assert(!/undefined|NaN|Infinity/.test(P[f](x,s)),f+level);}}checks++;
{const x=board({breakdown:[],history:[],spans:{}});for(const f of ['negativeBox','actionList','pacingView','heat','adView','qualityView','pageView','auctionView','impactView','planView'])assert(!/undefined|NaN|Infinity/.test(P[f](x)),'empty '+f);checks++;}
console.log('PASS',checks,'ads pro checks: evidence, search terms, to-do list, pacing, causes, drill-down, export, hours, share, payback, change effect, budget plan');

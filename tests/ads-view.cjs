const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const ctx={window:{},Intl,Date};vm.runInNewContext(fs.readFileSync('portal/ads/view.js','utf8'),ctx);const V=ctx.window.AdsView;let checks=0;const ok=(v,m)=>{assert(v,m);checks++;};
const rule={win:40,stop:70,max:120},v=(cost,conversions)=>V.verdict({cost,conversions},rule);
// The owner's rule, at its edges: at the win line it wins, at the stop line it gets another week, above it stops, max spent with nothing stops.
ok(v(400,10).key==='good'&&v(401,10).key==='watch'&&v(700,10).key==='watch'&&v(701,10).key==='stop','cost per conversion limits');
ok(v(119.99,0).key==='few'&&v(120,0).key==='stop','no conversion: wait until the limit');
ok(v(20,.33).key==='few','a shared fraction of one conversion is not a win');ok(v(30,2).thin&&!v(90,3).thin,'under 3 conversions is marked as thin');
ok(V.verdict({cost:999,conversions:0},null).key==='none','no rule, no verdict');
const P=(o={})=>[{platform:'google',currency:'CNY',rule,first_day:'2026-12-01',last_sync_at:'2026-12-15T00:00:00Z',last_status:'ok',...o},{platform:'meta',currency:'MYR',rule:null},{platform:'xhs',currency:'CNY',rule:null}];
const it=(level,key,o)=>({platform:'google',level,key,campaign_id:'1',campaign:'主系列',adgroup_id:'11',adgroup:'全屋',name:'',match:'',status:'ENABLED',impressions:1000,clicks:50,cost:100,conversions:4,p_clicks:0,p_cost:0,p_conversions:0,...o});
const data=(o={})=>({from:'2026-12-08',to:'2026-12-14',prev_from:'2026-12-01',platforms:P(),items:[it('campaign','1',{cost:400,clicks:200,conversions:10}),it('adgroup','11',{cost:400,clicks:200,conversions:10}),it('keyword','11~1',{name:'jb renovation',cost:300,clicks:150,conversions:9}),it('keyword','11~2',{name:'<img src=x>',cost:20,clicks:5,conversions:0})],
 daily:[{platform:'google',day:'2026-12-03',cost:200,clicks:90,impressions:900,conversions:8},{platform:'google',day:'2026-12-10',cost:400,clicks:200,impressions:2000,conversions:10}],changes:[{id:'c',platform:'google',day:'2026-12-10',summary:'<b>改预算</b>',origin:'manual'}],
 leads:[{id:'a',day:'2026-12-10',name:'A',code:'7K2QF3',stage:'won',platform:'google',campaign_id:'1',campaign:'主系列',adgroup_id:'11',adgroup:'全屋',keyword:'JB Renovation',mapped:true},{id:'b',day:'2026-12-11',name:'B',code:null,stage:'inquiry',platform:null},{id:'d',day:'2026-12-11',name:'D',code:'AAAAAA',stage:'invalid',platform:'google',adgroup_id:'11',keyword:'jb renovation'}],touches:{},codes:[],...o});
let b=V.board(data(),{platform:'all'}),k=b.rows('keyword');
// Money without a keyword is shown, so the keyword list adds up to the account.
ok(k.find(x=>x.rest).cost===80&&k.reduce((t,x)=>t+x.cost,0)===400,'unassigned spend listed, total matches');
// A real customer counts only when traced; clicks are never presented as customers.
const jb=k.find(x=>x.name==='jb renovation');ok(jb.leads===1&&jb.won===1,'traced customer counted, invalid one ignored');ok(b.sourced===1&&b.unknown===1&&b.valid.length===2,'unknown source kept separate');
ok(/1 位对得上广告，1 位还对不上/.test(V.kpis(b))&&V.kpis(b).includes('¥400'),'cost per customer uses traced customers only');
const none=V.board(data({leads:[]}),{platform:'all'});ok(V.kpis(none).includes('还没登记')&&/data-h="真实客户">—</.test(V.table(none.rows('keyword'),'keyword',{tracked:none.sourced>0})),'no customers registered: says so instead of showing zeros or clicks');
ok(V.funnel(none).includes('还没对上')&&V.insights(none).some(i=>/真实客户/.test(i.title)),'missing attribution is raised');
// Text typed by strangers or read from Google is shown as text.
ok(!V.table(k,'keyword',{}).includes('<img')&&!V.charts(b).includes('<b>改预算'),'names and notes escaped');
// Platforms that are not connected show nothing at all, and currencies are never added together.
const meta=V.board(data(),{platform:'meta'});ok(!meta.active.length&&!meta.rows('campaign').length&&meta.now.cost===0,'unconnected platform has no numbers');
const mixed=V.board(data({items:[...data().items,{...it('campaign','m',{}),platform:'meta'}],platforms:P().map(p=>p.platform==='meta'?{...p,first_day:'2026-12-10'}:p)}),{platform:'all'});ok(mixed.currency===null&&/不能直接相加/.test(V.kpis(mixed)),'different currencies are not summed');
ok(mixed.rows('campaign').find(x=>x.platform==='meta').verdict.key==='none','a new platform needs its own rule first');
// Paused items never get a “stop it” suggestion; waste words exclude what is being advertised.
const paused=V.board(data({items:[it('adgroup','11',{cost:400,conversions:1,status:'PAUSED'}),it('campaign','1',{cost:400,conversions:1})]}),{platform:'all'});ok(!V.insights(paused).some(i=>/该停的线/.test(i.title)),'paused ads are not suggested for pausing');
const terms=['sink a1','sink b2','sink c3','kitchen a','kitchen b','kitchen c'].map(name=>({name,cost:5,conversions:0}));ok(V.wastedWords(terms,['kitchen cabinet jb']).map(w=>w.word).join()==='sink','own keywords are not called waste');
// Stale or partial data is announced.
ok(V.alerts(b,Date.parse('2026-12-17T00:00:00Z')).length===1&&!V.alerts(b,Date.parse('2026-12-15T12:00:00Z')).length,'stale data warning after 36 hours');
ok(V.alerts(V.board(data({platforms:P({last_status:'partial'})}),{platform:'all'}),Date.parse('2026-12-15T01:00:00Z')).length===1,'partial sync warning');
ok(V.charts(b).includes('标准 ¥40')&&V.charts(b).includes('class="mark"'),'goal line and change marker drawn');
console.log('PASS',checks,'ads view checks: rule limits, thin data, totals, customers vs clicks, escaping, platforms, currencies, suggestions, stale data');

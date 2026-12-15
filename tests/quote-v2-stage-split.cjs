// 为什么：报价单上油漆要单独一组、橱柜和全屋定制柜要分开（用户 2026-12-15）。只改分组，金额不能变。
const Q=require(require('path').join(process.argv[2]||process.cwd(),'portal/quote-v2-rules.js'));
let ok=0,fail=0;const chk=(n,c,x='')=>{console.log((c?'PASS ':'FAIL ')+n+(c?'':' '+x));c?ok++:fail++;};
const k=Q.newRoom('kitchen',1,1);k.packs=['cabinets','wall_finish','ceil_paint','floor'];const m=Q.newRoom('master',1,1);m.packs=['wardrobe','ceiling','wall_finish'];
const P=Q.migrate({houseType:'terrace',rooms:[k,m],plans:[{id:'A',name:'A',specs:{},roomSpecs:{}}],planId:'A',info:{}});
const L=Q.buildLines(P,'A'),T=Q.totals(P,L,'A'),st=c=>L.filter(l=>l.code===c).map(l=>l.stage);
chk('wall and ceiling paint (incl. 批灰) go to 油漆',['skim','paint_wall','paint_ceiling'].every(c=>st(c).length&&st(c).every(s=>s==='paint')),JSON.stringify(['skim','paint_wall','paint_ceiling'].map(st)));
chk('吊顶 itself stays in 天花',st('plaster_ceiling').every(s=>s==='ceil')&&st('plaster_ceiling').length>0);
chk('kitchen cabinets go to 橱柜',['cab_low','cab_up','counter'].every(c=>st(c).length&&st(c).every(s=>s==='kcab')));
chk('wardrobe stays in 定制柜',st('wardrobe').length>0&&st('wardrobe').every(s=>s==='custom'));
const names=T.byStage.filter(s=>s.total).map(s=>s.name);
chk('quote shows 油漆 and 橱柜 as their own groups, 油漆 right after 天花',names.some(n=>n.includes('墙面油漆'))&&names.includes('橱柜')&&names.indexOf('橱柜')<names.findIndex(n=>n.includes('定制柜'))&&T.byStage.findIndex(s=>s.id==='paint')===T.byStage.findIndex(s=>s.id==='ceil')+1,JSON.stringify(names));
chk('group totals still add up to the direct cost',T.byStage.reduce((t,s)=>t+s.total,0)===L.reduce((t,l)=>t+l.total,0));
console.log(ok+' pass, '+fail+' fail');process.exit(fail?1:0);

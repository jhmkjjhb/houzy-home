// 为什么：阳光房上面已经有顶（楼上阳台、原有屋檐）时只做四周玻璃（用户 2026-12-15）。
// 顶面面积填 0 → 报价不收顶棚，玻璃围合照算；卡片要写明可以填 0。
const Q=require(require('path').join(process.argv[2]||process.cwd(),'portal/quote-v2-rules.js'));
let ok=0,fail=0;const chk=(n,c,x='')=>{console.log((c?'PASS ':'FAIL ')+n+(c?'':' '+x));c?ok++:fail++;};
const mk=area=>{const r=Q.newRoom('balcony',1,1);r.packs=['sunroom'];r.vals={sunroom:{area,len:20,h:9}};return Q.buildLines(Q.migrate({houseType:'terrace',rooms:[r],plans:[{id:'A',name:'A',specs:{},roomSpecs:{}}],planId:'A',info:{}}),'A').filter(l=>l.roomId===r.id).map(l=>l.code);};
chk('roof 0: no roof charge, glass walls still charged',mk(0).join()==='sunroom_wall',JSON.stringify(mk(0)));
chk('roof filled: roof and glass both charged',mk(100).join()==='awning,sunroom_wall',JSON.stringify(mk(100)));
chk('card says roof can be 0',Q.PACKS.sunroom.inputs[0].label.includes('已有顶填 0'));
console.log(ok+' pass, '+fail+' fail');process.exit(fail?1:0);

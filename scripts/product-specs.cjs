// 门窗型号资料：从官网 windows.html 生成 portal/product-specs.js（只有一个来源，不手抄）。
// 改了官网门窗资料后重跑：node scripts/product-specs.cjs；--check 只核对是否一致。
const fs=require('node:fs'),path=require('node:path'),root=path.join(__dirname,'..'),out=path.join(root,'portal/product-specs.js');
const html=fs.readFileSync(path.join(root,'windows.html'),'utf8');
const T=JSON.parse(/id="i18n">(.*?)<\/script>/s.exec(html)[1]);
const lit=name=>{const at=html.indexOf(`const ${name}=`);if(at<0)throw new Error('windows.html 找不到 '+name);let i=at+name.length+7,d=0,q='';const s=i;for(;;i++){const c=html[i];if(q){if(c==='\\')i++;else if(c===q)q='';}else if(c==="'"||c==='"')q=c;else if(c==='{'||c==='[')d++;else if((c==='}'||c===']')&&!--d)break;}return Function('return '+html.slice(s,i+1))();};
const S=lit('S'),NM=lit('NM'),ADV=lit('ADV'),HIDE=new Set(Function('return '+/const HIDE=new Set\((\[.*?\])\)/.exec(html)[1])());
const specs={};
for(const [cat,list] of Object.entries(S))for(const m of list){if(HIDE.has(m.c))continue;const both=k=>['zh-CN','en'].map(l=>{if(!T[l][k])throw new Error(`缺文案 ${l} ${k}`);return T[l][k];});
 specs[m.c]={cat,name:[NM[m.c][0],NM[m.c][2]],img:'a'+String(m.i).padStart(2,'0'),alloy:m.al,wall:m.w,glass:m.g,nb:!!m.nb,open:m.o.map(o=>both('o_'+o)),grades:m.gr,points:[ADV[m.c]['zh-CN'],ADV[m.c].en]};
 if(!fs.existsSync(path.join(root,'images/windows',specs[m.c].img+'.webp')))throw new Error('缺图片 '+m.c);}
// 岩板台面：花色图和中英文名取自官网 kitchen.html
{const K=JSON.parse(/type="application\/json" id="[^"]*">(.*?)<\/script>/s.exec(fs.readFileSync(path.join(root,'kitchen.html'),'utf8'))[1]),both=k=>['zh-CN','en'].map(l=>{if(!K[l][k])throw new Error(`kitchen.html 缺文案 ${l} ${k}`);return K[l][k];});
 if(both('wt_1')[0]!=='岩板')throw new Error('wt_1 不是岩板');
 const swatches=[1,2,3,4,5,6,7,8].map(i=>{if(!fs.existsSync(path.join(root,`images/kitchen/wt-s${i}.webp`)))throw new Error('缺花色图 '+i);return [...both('wt_s'+i),'wt-s'+i];});
 specs['HZ-T01']={cat:'stone',name:['岩板台面','Sintered stone worktop'],swatches};}
// 岛台款式图：用户 2026-12-23 提供；不写出厂价、厂名。能否伸缩厂家未确认，页面上不承诺
specs['HZ-T02']={cat:'island',name:['岛台','Kitchen island'],desc:['岛台与餐桌连成一体，先选喜欢的款式。','An island with a joined dining table. Pick the style you like first.'],
 swatches:Array.from({length:12},(_,i)=>{if(!fs.existsSync(path.join(root,`images/kitchen/isl-${i+1}.webp`)))throw new Error('缺岛台图 '+(i+1));return [`款式 ${i+1}`,`Style ${i+1}`,'isl-'+(i+1)];}),
 foot:['图片为款式参考，岩板纹路和颜色以实物样板为准。尺寸、伸缩方式、水槽、酒柜、灯带等配置和最终价格，选定款式后由顾问与您确认；椅子和摆设不包含。','Photos are for style reference; confirm stone pattern and colour on a real sample. Size, extension, sink, wine storage, lighting and the final price are confirmed with your consultant after you choose. Chairs and props are not included.']};
// 车棚款式图：用户 2026-12-23 提供（图里是门上雨棚，只作外观参考）
if(!fs.existsSync(path.join(root,'images/kitchen/canopy-1.webp')))throw new Error('缺车棚图');
specs['HZ-T03']={cat:'canopy',name:['车棚','Car porch canopy'],desc:['外观参考：深色铝框，底面木纹格栅。','Look for reference: dark aluminium frame with a wood-look slatted underside.'],
 swatches:[['深色铝框 + 木纹格栅底面','Dark frame, wood-look slats','canopy-1']],
 foot:['图片只作外观参考，图里是门上方的小雨棚；您的车棚按报价尺寸另外设计。立柱、排水水槽、顶面材料、颜色和格栅是否包含，以确认的图纸和报价为准。','For appearance only: the photo shows a small canopy above a door. Your car porch is designed separately to the quoted size. Posts, gutter, roofing, colour and whether slats are included follow the confirmed drawing and quotation.']};
// 卖点（用户 2026-12-23）：只写查得到或用户给的；不写「不会裂 / 不变形 / 防白蚁」
specs['HZ-T01'].points=[['耐热：高温烧制，不含树脂','耐刮：表面硬，日常使用不易刮花','好清洁：几乎不吸水，酱油、咖啡、油渍容易擦掉','不易变色：晒到太阳也不容易发黄','纹路统一：台面、后挡水、岛台侧面可以做同一款'],['Heat resistant: fired at high temperature, no resin','Scratch resistant: a hard surface for everyday use','Easy to clean: absorbs almost no water, so sauce, coffee and oil wipe off easily','Colour-stable: does not yellow easily in sunlight','Matching veins: worktop, splashback and island sides can share one pattern']];
specs['HZ-T02'].points=[['一台两用：备餐台连餐桌，家人客人都坐得下','伸缩款平时收起省地方，来客人再拉开','柜体用 ENF 级板材，甲醛释放量低','岩板台面耐热、耐刮、好清洁','水槽、酒柜、插座、灯带可按需要选配'],['Two in one: a prep counter joined to a dining table','Extending styles stay compact day to day and pull out for guests','ENF-grade cabinet board with low formaldehyde emission','Sintered stone top: handles heat and scratches, easy to clean','Sink, wine storage, sockets and lighting are optional']];
specs['HZ-T02'].facts=[['柜体','Cabinet','品牌多层板','Branded plywood'],['环保等级','Emission grade','ENF 级','ENF'],['台面','Top','品牌岩板，12–15 mm','Branded sintered stone, 12–15 mm']];
specs['HZ-T03'].points=[['铝合金框架，不像铁那样生红锈，适合多雨天气','遮阳挡雨：车和门口少晒少淋','可配排水水槽，雨水集中排走','日常冲水就能清洁'],['Aluminium frame: no red rust like iron, suited to rainy weather','Shade and rain cover for the car and entrance','Optional gutter carries rainwater away','Simply hose down to clean']];
specs['HZ-T03'].facts=[['框架','Frame','铝合金','Aluminium']];
specs['HZ-T04']={cat:'glass',name:['Low-E 玻璃','Low-E glass'],points:[['挡热：减少太阳热量进屋，西晒房间最有用','省冷气：冷气负担更小','不影响采光：屋里还是亮的'],['Cuts solar heat coming indoors, most useful in west-facing rooms','Eases the load on your air conditioning','Keeps rooms bright']]};
specs['HZ-T05']={cat:'bed',name:['实木床','Solid wood bed'],points:[['实木床架，结实耐用','天然木纹，每张都不一样','用旧了可以打磨翻新'],['Solid, long-lasting wooden frame','Natural grain, so no two are the same','Can be sanded and refinished later on']]};
const text='// 自动生成，不要手改：node scripts/product-specs.cjs（来源：windows.html、kitchen.html）\nwindow.HOUZY_PRODUCT_SPECS = '+JSON.stringify(specs)+';\n';
if(process.argv.includes('--check')){if(fs.readFileSync(out,'utf8')!==text){console.error('portal/product-specs.js 和官网不一致，请重跑 node scripts/product-specs.cjs');process.exit(1);}console.log(`product specs match the website: ${Object.keys(specs).length} models`);}
else{fs.writeFileSync(out,text);console.log('written',Object.keys(specs).length);}

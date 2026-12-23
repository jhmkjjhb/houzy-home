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
 specs['HZ-T01']={cat:'stone',name:['岩板台面','Sintered stone worktop'],desc:both('wt_1d'),swatches};}
// 岛台款式图：用户 2026-12-23 提供；不写出厂价、厂名。能否伸缩厂家未确认，页面上不承诺
specs['HZ-T02']={cat:'island',name:['岛台','Kitchen island'],desc:['岛台与餐桌连成一体，先选喜欢的款式。','An island with a joined dining table. Pick the style you like first.'],
 swatches:Array.from({length:12},(_,i)=>{if(!fs.existsSync(path.join(root,`images/kitchen/isl-${i+1}.webp`)))throw new Error('缺岛台图 '+(i+1));return [`款式 ${i+1}`,`Style ${i+1}`,'isl-'+(i+1)];}),
 foot:['图片为款式参考，岩板纹路和颜色以实物样板为准。尺寸、材料、伸缩方式、水槽、酒柜、灯带等配置和最终价格，选定款式后由顾问与您确认；椅子和摆设不包含。','Photos are for style reference; confirm stone pattern and colour on a real sample. Size, materials, extension, sink, wine storage, lighting and the final price are confirmed with your consultant after you choose. Chairs and props are not included.']};
// 车棚款式图：用户 2026-12-23 提供（图里是门上雨棚，只作外观参考）
if(!fs.existsSync(path.join(root,'images/kitchen/canopy-1.webp')))throw new Error('缺车棚图');
specs['HZ-T03']={cat:'canopy',name:['车棚','Car porch canopy'],desc:['外观参考：深色铝框，底面木纹格栅。','Look for reference: dark aluminium frame with a wood-look slatted underside.'],
 swatches:[['深色铝框 + 木纹格栅底面','Dark frame, wood-look slats','canopy-1']],
 foot:['图片只作外观参考，图里是门上方的小雨棚；您的车棚按报价尺寸另外设计。立柱、排水水槽、顶面材料、颜色和格栅是否包含，以确认的图纸和报价为准。','For appearance only: the photo shows a small canopy above a door. Your car porch is designed separately to the quoted size. Posts, gutter, roofing, colour and whether slats are included follow the confirmed drawing and quotation.']};
const text='// 自动生成，不要手改：node scripts/product-specs.cjs（来源：windows.html、kitchen.html）\nwindow.HOUZY_PRODUCT_SPECS = '+JSON.stringify(specs)+';\n';
if(process.argv.includes('--check')){if(fs.readFileSync(out,'utf8')!==text){console.error('portal/product-specs.js 和官网不一致，请重跑 node scripts/product-specs.cjs');process.exit(1);}console.log(`product specs match the website: ${Object.keys(specs).length} models`);}
else{fs.writeFileSync(out,text);console.log('written',Object.keys(specs).length);}

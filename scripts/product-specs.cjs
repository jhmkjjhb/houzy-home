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
const text='// 自动生成，不要手改：node scripts/product-specs.cjs（来源：windows.html、kitchen.html）\nwindow.HOUZY_PRODUCT_SPECS = '+JSON.stringify(specs)+';\n';
if(process.argv.includes('--check')){if(fs.readFileSync(out,'utf8')!==text){console.error('portal/product-specs.js 和官网不一致，请重跑 node scripts/product-specs.cjs');process.exit(1);}console.log(`product specs match the website: ${Object.keys(specs).length} models`);}
else{fs.writeFileSync(out,text);console.log('written',Object.keys(specs).length);}

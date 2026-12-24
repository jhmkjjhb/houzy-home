// 小猫助手的产品资料：从导购学堂和官网门窗型号抽出文字，不手抄。改了 academy.html 或 product-specs.js 后重跑，再更新数据库 assistant_manual。
// 用法：node scripts/assistant-products.cjs > 产品资料.txt
const fs=require('node:fs'),path=require('node:path'),P=path.join(__dirname,'../portal');
const s=fs.readFileSync(path.join(P,'academy.html'),'utf8'),a=s.indexOf('const CH = ['),end=s.indexOf('\n];',a);
if(a<0||end<0)throw new Error('academy.html 找不到课程内容');
const code=s.slice(s.indexOf('>',s.lastIndexOf('<script',a))+1,end+3);
const CH=new Function('document','window','localStorage',code+';return CH')({},{},{getItem(){}});
const win={};new Function('window',fs.readFileSync(path.join(P,'product-specs.js'),'utf8'))(win);const SPEC=Object.values(win.HOUZY_PRODUCT_SPECS);
const txt=h=>h.replace(/<(script|style|svg)[\s\S]*?<\/\1>/g,'').replace(/<\/t[dh]>\s*<t[dh][^>]*>/g,' | ').replace(/<small>[A-Z &]+<\/small>/g,'').replace(/<h3[^>]*>/g,'\n### ').replace(/<li[^>]*>/g,'\n- ').replace(/<br\s*\/?>|<\/(p|tr|li|h\d|div|ul|table|b|strong|span)>/g,m=>/b|strong|span/.test(m)&&!/br/.test(m)?' ':'\n').replace(/<[^>]+>/g,'').replace(/&nbsp;/g,' ').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&amp;/g,'&').replace(/[ \t]+/g,' ').replace(/ *\n\s*/g,'\n').trim();
const model=k=>`${k.name[0]}${k.name[0]===k.name[1]?'':'（'+k.name[1]+'）'}：${[k.alloy&&k.alloy!=='—'&&`铝材 ${k.alloy}`,k.wall&&k.wall!=='—'&&`壁厚 ${k.wall} mm`,k.glass&&k.glass!=='—'&&`玻璃 ${k.glass}`,k.nb&&'普通铝（非断桥）',k.open?.length&&k.open.map(o=>o[0]).join('/'),k.desc?.[0],k.points?.[0]?.join('；'),k.swatches&&'款式/花色：'+k.swatches.map(x=>x[0]).join('、'),k.facts?.map(f=>f[0]+' '+f[2]).join('，')].filter(Boolean).join('；')}`;
let o='';
for(const c of CH){let t=txt(c.body());
 // 课程里的门窗清单含官网已隐藏的型号，改用官网现有型号；计算器在这里没有用
 t=t.split('\n### ').filter(x=>!/片数计算器|面积计算器/.test(x.split('\n')[0])&&!(c.id==='window'&&/全部门窗/.test(x.split('\n')[0]))).join('\n### ').replace('祝融 112 / 鲲龙 120','祝融 112');
 o+=`\n## 产品介绍：${c.title}\n${t}\n`;
 if(c.id==='window')o+=`### 现有门窗型号（和官网一致）\n${SPEC.filter(k=>['door','slide','case','room'].includes(k.cat)).map(model).join('\n')}\n`;}
o+=`\n## 产品介绍：台面花色、岛台、车棚等\n${SPEC.filter(k=>!['door','slide','case','room'].includes(k.cat)).map(model).join('\n')}\n`;
o=o.replace(/、?成本较低，?/g,'，').replace(/，，/g,'，');   // 「成本」两个字不要出现在产品介绍里，免得员工误会
if(/悟空|鲲龙|玉兔|梦舟/.test(o))throw new Error('还有官网已隐藏的型号');
process.stdout.write(o.trim()+'\n');

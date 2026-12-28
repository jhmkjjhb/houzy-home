// 从页面代码里抽出界面文字，生成 portal/ui-keys.json（自动翻译的白名单）。
// 只有代码里写死的字会进清单；姓名、电话、地址、备注是数据，在清单里只是 {}，所以不会发给 AI。
// 用法：node scripts/ui-keys.cjs [--check]    提交前由 .githooks/pre-commit 自动重跑。
// 已经有人工翻译的（staff-i18n-*.js）不进清单；合同、付款单、工资单这些正式文件的文字也不进。
const fs=require('fs'),path=require('path'),P=path.join(__dirname,'../portal');
const acorn=require('./vendor/acorn.js');
const PAGES=['staff','finance','renovation','renovation-site','work-calendar','site-feed','payroll','me','budget','company-ledger',
  'login','warehouse','supplier','logistics','product-lookup','customer','academy','lead-radar','ads','supplier-price-quote','quote-v2'];
const SKIP=/^(quote-v2-i18n|staff-i18n|staff-greeting|ui-lang|html2pdf|product-book|client-lang|order-pdf|contract-gen|installment-statement|verified-contract|payroll-calc|assistant)/;
const HAN=/[\u4e00-\u9fff]/,HOLE='\u0001',SPLIT='\u0002',cond=[],keys=new Map();
const ent=s=>s.replace(/&nbsp;/g,' ').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&#39;/g,"'").replace(/&amp;/g,'&');
// 人工翻译过的句子
const human=new Set,win={};
for(const f of ['staff-i18n-more.js','staff-i18n-phrases.js'])new Function('window','document','MutationObserver','NodeFilter',fs.readFileSync(path.join(P,f),'utf8'))(win,{},class{observe(){}takeRecords(){}},{});
win.StaffPhrases.keys().forEach(k=>human.add(k.replace(/\s+/g,' ')));
function add(s,from){if(/\n/.test(s.trim())){s.split('\n').forEach(x=>add(x,from));return}
  // 空位里是带标签的内容：两边各自是一段文字；也留一份连着的（那段内容没出现时）
  if(s.includes(SPLIT)){s.split(SPLIT).forEach(x=>add(x,from));add(s.split(SPLIT).join(HOLE),from);return}
  // 空位里是「二选一」的固定文字，而旁边没有别的中文：把每种情况都列出来
  if(/\u0003/.test(s)){const base=s.replace(/\u0003\d+\u0003/g,HOLE);if(HAN.test(base)){add(base,from);return}
    let all=[s];while(all.length<=16&&all.some(x=>/\u0003/.test(x)))all=all.flatMap(x=>{const m=x.match(/\u0003(\d+)\u0003/);return m?cond[m[1]].map(b=>x.replace(m[0],()=>b)):[x]});
    all.filter(x=>!/\u0003/.test(x)).forEach(x=>add(x,from));return}
  s=ent(s).replace(/\s+/g,' ').trim().replace(/\u0001(\s*\u0001)+/g,HOLE);
  if(!HAN.test(s)||s.length>600)return;
  const fixed=s.split(HOLE).join('');if((fixed.match(/[\u4e00-\u9fff]/g)||[]).length<1)return;
  if(/^[.#\[][\w-]|=>|\bfunction\b|\$\{|;\s*(const|let|return)\b/.test(s))return;
  const k=s.split(HOLE).join('{}');if(human.has(k))return;if(!keys.has(k))keys.set(k,from)}
function markup(s,from){if(!/<[a-zA-Z\/!]/.test(s)){add(s,from);return}
  const tag=/<!--[\s\S]*?-->|<\/?[a-zA-Z](?:"[^"]*"|'[^']*'|[^'">])*>/g;let at=0;
  for(let m;m=tag.exec(s);){add(s.slice(at,m.index),from);at=tag.lastIndex;for(const a of m[0].matchAll(/\b(?:placeholder|title|aria-label|alt)=(?:"([^"]*)"|'([^']*)')/g))add(a[1]??a[2]??'',from)}
  const rest=s.slice(at);if(!/^[^<]*<[a-zA-Z]/.test(rest))add(rest,from);else add(rest.slice(0,rest.search(/<[a-zA-Z]/)),from)}
function flat(n){if(n.type==='Literal')return typeof n.value==='string'?n.value:typeof n.value==='number'?String(n.value):HOLE;
  if(n.type==='TemplateLiteral')return n.quasis.map((q,i)=>(q.value.cooked??'')+(i<n.expressions.length?flat(n.expressions[i]).replace(/^(?![\s\S]*)$/,HOLE):'')).join('');
  if(n.type==='BinaryExpression'&&n.operator==='+')return !/['"`]/.test(SRC.slice(n.start,n.end))?HOLE: flat(n.left)+flat(n.right);
  if(n.type==='LogicalExpression'&&/<[a-z]/i.test(SRC.slice(n.start,n.end))||n.type==='ConditionalExpression'&&/<[a-z]/i.test(SRC.slice(n.consequent.start,n.end)))return SPLIT;
  if(n.type==='ConditionalExpression'){const b=[n.consequent,n.alternate].map(flat);cond.push(b);return '\u0003'+(cond.length-1)+'\u0003'}return HOLE}
let SRC=''
function code(src,from){let ast;SRC=src;try{ast=acorn.parse(src,{ecmaVersion:'latest',sourceType:'module',allowReturnOutsideFunction:true,allowAwaitOutsideFunction:true})}catch(e){try{ast=acorn.parse(src,{ecmaVersion:'latest',sourceType:'script',allowReturnOutsideFunction:true,allowAwaitOutsideFunction:true})}catch(e){throw Error(from+': '+e.message)}}
  (function walk(n,inside){if(!n||typeof n.type!=='string')return;
    if(n.type==='VariableDeclarator'&&/^(STAFF_I18N|LANG_LABELS|LANG_SHORT|[A-Z0-9]+_I18N|CI18N|ITX)$/.test(n.id.name||'')||n.type==='CallExpression'&&n.callee.object?.name==='console')return;
    const text=n.type==='TemplateLiteral'||n.type==='BinaryExpression'&&n.operator==='+'||n.type==='Literal'&&typeof n.value==='string';
    if(text&&!inside){const s=flat(n);if(HAN.test(s)||s.includes("\u0003"))markup(s,from)}
    const deep=text&&(n.type==='TemplateLiteral'||n.type==='BinaryExpression');
    for(const k in n){if(k==='type'||k==='start'||k==='end')continue;const v=n[k];
      for(const c of Array.isArray(v)?v:[v])if(c&&typeof c.type==='string')walk(c,deep&&(c.type==='Literal'||c.type==='TemplateLiteral'||c.type==='BinaryExpression'&&c.operator==='+'))}
  })(ast,false)}
const seen=new Set;
function js(f){if(seen.has(f))return;seen.add(f);code(fs.readFileSync(path.join(P,f),'utf8'),f)}
for(const p of PAGES){const f=p+'.html',h=fs.readFileSync(path.join(P,f),'utf8');
  let page=h.replace(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi,(m,a,s)=>{const u=a.match(/src="([^"?]+)/);
    if(u){if(!/^https?:/.test(u[1])&&!SKIP.test(path.basename(u[1]))){const q=path.normalize(u[1]);if(fs.existsSync(path.join(P,q)))js(q)}}else if(!/type="(application|text\/template)/.test(a))code(s,f);return ' '}).replace(/<style[\s\S]*?<\/style>/gi,'');
  markup(page,f)}
const out=[...keys.keys()].sort();
if(process.argv.includes('--stat')){const by={};for(const v of keys.values())by[v]=(by[v]||0)+1;console.log(by)}
const file=path.join(P,'ui-keys.json'),text=JSON.stringify(out).replace(/","/g,'",\n"')+'\n';
if(process.argv.includes('--check')){if(fs.readFileSync(file,'utf8')!==text){console.error('ui-keys.json 过期，请重跑 scripts/ui-keys.cjs');process.exit(1)}}
else fs.writeFileSync(file,text);
console.log(out.length,'条，',out.join('').length,'字');

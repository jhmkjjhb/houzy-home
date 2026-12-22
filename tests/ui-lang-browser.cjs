// 各页面选语言：缺的字自动补上并记住；客户资料不发出去也不改；下拉选项存进数据库的值仍是中文；切回简体完全还原。
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const SHOT=process.env.SHOT_DIR||'/tmp',KEYS=JSON.parse(fs.readFileSync('portal/ui-keys.json','utf8')),known=new Set(KEYS);
const fake=k=>{let i=0;const s=[...k].length;return 'Tx'+'word '.repeat(Math.max(0,Math.round(s/2)-1)).trimEnd()+k.replace(/\{\}/g,()=>` {${++i}} `).replace(/[^\s{}\d]+/g,m=>/^\W+$/.test(m)&&!/[\u4e00-\u9fff]/.test(m)?m:'')};
const HOLD=KEYS.find(k=>/^[\u4e00-\u9fff]{4}$/.test(k));// 故意不在包里，要当场去翻
const stub=`(()=>{const calls=window.__calls=[],U={id:'11111111-1111-4111-8111-111111111111',email:'a@b.c'},P={id:U.id,name:'陈大文',role:window.__role||'admin',active:true,store_id:'s1',stores:{name:'Austin',code:'001'}};
const EXP=[{id:'e1',payee:'王师傅水电行',title:'客厅水电 尾款 请联系陈太',amount:905,currency:'MYR',status:'pending',spent_on:'2026-12-01',created_at:'2026-12-01T00:00:00Z',category:'material'}];
const table=t=>({profiles:[P],stores:[{id:'s1',name:'Austin',code:'001'}],customers:[{id:'c1',name:'陈大文',phone:'+60123456789',address:'柔佛新山百合花园 12 号'}]})[t]||[];
window.supabase={createClient:()=>({auth:{getUser:async()=>({data:{user:window.__noSession?null:U}}),getSession:async()=>({data:{session:window.__noSession?null:{user:U,access_token:'x'}}}),onAuthStateChange(){return {data:{subscription:{unsubscribe(){}}}}},signOut:async()=>({})},
 from(t){let one=false;const f=new Proxy({},{get(_,k){if(k==='then')return (ok,no)=>Promise.resolve({data:one?table(t)[0]||null:table(t),error:null,count:table(t).length}).then(ok,no);return ()=>{if(k==='single'||k==='maybeSingle')one=true;return f;}}});return f},channel(){const c={on(){return c},subscribe(){return c}};return c},removeChannel(){},storage:{from:()=>({createSignedUrls:async()=>({data:[]}),createSignedUrl:async()=>({data:null})})},
 functions:{invoke:async()=>({data:{},error:null})},
 rpc:async(name,args)=>{calls.push({rpc:name,args});if(name==='get_my_profile')return {data:/supplier|logistics|academy|lookup/.test(location.pathname)?P:[P],error:null};if(name==='auth_user_level')return {data:5,error:null};
  if(name==='finance_boot')return {data:{targets:{role:'finance',finance:true,all_stores:[{id:'s1',name:'Austin'}],stores:[{id:'s1',name:'Austin'}],projects:[]},counts:{}},error:null};
  if(name==='renovation_expense_list')return {data:EXP,error:null};
  return {data:/counts|boot|summary|get_/.test(name)?{}:[],error:null};}})};})();`;
const types={'.html':'text/html; charset=utf-8','.js':'application/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml'};
const server=http.createServer((q,s)=>{const p=path.join(process.cwd(),decodeURIComponent(new URL(q.url,'http://x').pathname));fs.readFile(p,(e,b)=>{if(e){s.writeHead(404);s.end();return;}s.writeHead(200,{'content-type':types[path.extname(p)]||'image/png'});s.end(b);});});
const REAL=process.env.PACKS&&JSON.parse(fs.readFileSync(process.env.PACKS,'utf8'))[process.env.TO||'en'];// 用真译文看版面
const PAGES=(process.env.PAGES?process.env.PAGES.split(','):['finance','renovation','work-calendar','renovation-site','site-feed','payroll','me','budget','company-ledger','staff','login','warehouse','supplier','logistics','product-lookup','customer','academy','lead-radar','supplier-price-quote','quote-v2']).filter((_,i)=>!process.env.PART||i%2==process.env.PART);
// 有自己切换按钮的页面
const pick=(page,name,l)=>name==='quote-v2'?page.locator(`[data-lang="${l==='zh-CN'?'zh':l}"]`).click():name==='customer'?page.evaluate(l=>setCLang(l),l):['staff','login','warehouse','supplier','logistics','product-lookup'].includes(name)?page.evaluate(l=>setLang(l),l):page.locator('.ui-lang select').selectOption(l);
(async()=>{setTimeout(()=>{console.error('timeout');process.exit(1)},110000);await new Promise(r=>server.listen(0,'127.0.0.1',r));const base=`http://127.0.0.1:${server.address().port}`;const browser=await chromium.launch({channel:'chrome',headless:true});let checks=0;const bad=[];const ok=(v,m)=>{checks++;if(!v)bad.push(m);};
const TO=process.env.TO||'en',HAN=/[\u4e00-\u9fff]/;
const texts=p=>p.evaluate(()=>{const out=[],w=document.createTreeWalker(document.body,4);for(let n;n=w.nextNode();){const e=n.parentElement;if(!n.nodeValue.trim()||e.closest('script,style,textarea,body [translate="no"],.lang-switch,[onclick^="setLang("],[id*="lang-label"]'))continue;out.push(n.nodeValue.trim().replace(/\s+/g,' '))}return out});
await Promise.all(PAGES.map(async name=>{
 const ctx=await browser.newContext({serviceWorkers:'block',viewport:process.env.WIDE?{width:1280,height:800}:{width:390,height:844}});const page=await ctx.newPage();const errors=[],sent=[];let packs=0;page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.dismiss());
 await page.route('**/*',r=>{const u=new URL(r.request().url()),J=d=>r.fulfill({contentType:'application/json',headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*'},body:JSON.stringify(d)});
  if(u.hostname==='127.0.0.1'||/^cdn\.tailwindcss|^fonts\./.test(u.hostname))return r.continue();
  if(r.request().method()==='OPTIONS')return J({});
  if(u.pathname.endsWith('/ui_translation_pack')){packs++;const b=JSON.parse(r.request().postData());return J({rows:b.p_since?{}:REAL||Object.fromEntries(KEYS.filter(k=>k!==HOLD).map(k=>[k,fake(k)])),at:'2026-12-21T00:00:00Z',pending_products:0});}
  if(u.pathname.endsWith('/ui-translate')){const t=JSON.parse(r.request().postData()).texts||[];sent.push(...t);return J({rows:Object.fromEntries(t.map(k=>[k,{en:fake(k),ms:fake(k),th:fake(k),'zh-TW':fake(k)}]))});}
  if(u.pathname.includes('supabase'))return r.fulfill({contentType:'application/javascript',body:stub});return r.abort();});
 const url=`${base}/portal/${name}.html`;
 if(name==='login'||name==='customer')await page.addInitScript(()=>window.__noSession=1);if(['supplier','logistics','warehouse'].includes(name))await page.addInitScript(r=>window.__role=r,name);
 await page.goto(url);await page.waitForTimeout(1500);if(!page.url().startsWith(url))console.log(name,'跳到了',page.url());const zh=await texts(page),e0=errors.length;
 if(name==='customer')await pick(page,name,'zh-CN');if(!zh.some(t=>HAN.test(t)))console.log(name,'一开始就没有中文',page.url());await pick(page,name,TO);
 await page.waitForTimeout(2500);
 let en=await texts(page);const left=[...new Set(en.filter(t=>HAN.test(t)))];
 console.log(name,'中文',zh.filter(t=>HAN.test(t)).length,'→ 剩',left.length,left.slice(0,12).join(' | ').slice(0,300),errors.slice(e0));
 ok(errors.length===e0,name+' 换语言时报错 '+errors);ok(REAL||!left.some(t=>known.has(t)),name+' 清单里的字还是中文');
 ok(sent.every(t=>known.has(t)),name+' 发出了清单以外的字 '+sent.filter(t=>!known.has(t)));
 ok(await page.evaluate(()=>[...document.querySelectorAll('option')].every(o=>!/[\u4e00-\u9fff]/.test(o.dataset.zh||''))&&[...document.querySelectorAll('option')].filter(o=>/Tx/.test(o.value)).length===0),name+' 选项的值被翻译了');
 ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),name+' 手机上变宽了');
 await page.screenshot({path:`${SHOT}/${process.env.OUT||'lang'}-${name}.png`});
 await page.reload();await page.waitForTimeout(1800);const n=sent.length,again=await texts(page);ok(again.filter(t=>HAN.test(t)).length<=left.length+2,name+' 重新打开没有保持语言 '+again.filter(t=>HAN.test(t)).slice(0,5));
 await pick(page,name,'zh-CN');
 await page.waitForTimeout(500);const back=await texts(page);ok(!back.some(t=>/Tx/.test(t)),name+' 切回简体没还原 '+back.filter(t=>/Tx/.test(t)).slice(0,3));
 if(!['staff','customer'].includes(name)){const a=new Set(zh);const diff=back.filter(t=>HAN.test(t)&&!a.has(t));ok(diff.length<4,name+' 切回后和原来不同 '+diff.slice(0,4));}
 await ctx.close();}));
 // 引擎本身：客户写的话、弹窗、下拉选项
 const page=await browser.newPage({serviceWorkers:'block'});page.setDefaultTimeout(6000);page.on('pageerror',e=>console.log('页面错误',e.message));const sent=[];await page.route('**/*',r=>{const u=new URL(r.request().url()),J=d=>r.fulfill({contentType:'application/json',headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*'},body:JSON.stringify(d)});if(u.hostname==='127.0.0.1')return r.continue();if(r.request().method()==='OPTIONS')return J({});if(u.pathname.endsWith('pack'))return J({rows:{'{}客户':'{1} customer','本次应付 {} 元，共 {} 期':'{2} terms, due {1}','本人':'Self','{}楼':'Level {1}','已付款 / Paid in Full':'Paid / Paid in Full','对比夹板 / MDF':'Compare plywood / MDF'},at:'2026-12-21T00:00:00Z'});if(u.pathname.endsWith('ui-translate')){const t=JSON.parse(r.request().postData()).texts;sent.push(...t);return J({rows:Object.fromEntries(t.map(k=>[k,{en:'Saved!'}]))});}return r.abort();});
 await page.route(/blank\.html/,r=>r.fulfill({contentType:'text/html',body:`<meta charset=utf-8><body><header>x</header><p id=a>请联系陈太太这个客户</p><p id=b>本次应付 500 元，共 3 期</p><p id=c>陈大文 住柔佛新山百合花园</p><select id=s><option>本人</option></select><button id=z>${HOLD}</button><p id=f>1楼 · BEDROOM 4、2楼 · BEDROOM 3</p><p id=h>已付款 / Paid in Full</p><p id=i>对比夹板 / MDF</p><p id=d translate="no">本人</p><article class="order-statement"><b id=e>本人</b></article><textarea id=t>本人</textarea><script src="ui-lang.js"></script>`}));
 await page.goto(base+'/portal/blank.html');await page.locator('.ui-lang select').selectOption('en');await page.waitForTimeout(1500);
 const g=id=>page.locator('#'+id).textContent();
 ok(await g('a')==='请联系陈太太这个客户','客户写的话被改了 '+await g('a'));ok(await g('b')==='3 terms, due 500','带数字的句子 '+await g('b'));ok(await g('c')==='陈大文 住柔佛新山百合花园','姓名地址被改');
 ok(await g('f')==='Level 1 · BEDROOM 4, Level 2 · BEDROOM 3','楼层和房间对错位 '+await g('f'));
 ok(await g('h')==='Paid','双语文字重复 '+await g('h'));ok(await g('i')==='Compare plywood / MDF','材料缩写被删 '+await g('i'));
 ok(await page.locator('#s').inputValue()==='本人'&&(await page.locator('#s option').textContent())==='Self','选项显示英文、存中文');ok(await g('d')==='本人'&&await g('e')==='本人'&&await page.locator('#t').inputValue()==='本人','不翻的地方');
 if(!known.has(HOLD))console.log('注意：测试用的字不在清单',HOLD);else ok(sent.join()===HOLD&&await g('z')==='Saved!','缺的字自动补 '+sent);
 const said=[];page.on('dialog',d=>{said.push(d.message());d.accept();});await page.evaluate(()=>alert('本次应付 5 元，共 2 期\n陈大文'));ok(said[0]==='2 terms, due 5\n陈大文','弹窗 '+said);
 console.log(bad.length?bad:'全部通过',checks,'项');process.exit(bad.length?1:0);
})();

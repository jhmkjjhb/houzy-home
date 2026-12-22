// 报价器用马来文界面：报价内容和金额不能变、保存的资料不能混进译文，导出的报价单仍是中文。
// 用法：node tests/quote-v2-ui-lang-browser.cjs <repo> <.houzy-quote.json>
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright'),fs=require('fs'),path=require('path'),root=process.argv[2];
const KEYS=JSON.parse(fs.readFileSync(root+'/portal/ui-keys.json')),REAL=process.env.PACKS&&JSON.parse(fs.readFileSync(process.env.PACKS)).ms;
const raw=JSON.parse(fs.readFileSync(process.argv[3],'utf8')),Q0=raw.project||raw.quote||raw.data||raw.P||raw;Q0.info={...Q0.info,name:'Tan 测试',phone:'0123456789',address:'12 Jalan Test'};
(async()=>{setTimeout(()=>{console.log('timeout');process.exit(1)},55000);const b=await chromium.launch({channel:'chrome'}),p=await b.newPage({viewport:{width:1300,height:900},serviceWorkers:'block'});let pass=0,fail=0;const ok=(v,m)=>{v?pass++:(fail++,console.log('FAIL',m));};const err=[],asked=[];p.on('pageerror',e=>err.push(e.message));p.on('dialog',d=>{console.log('弹窗',d.message().slice(0,80));d.accept()});
await p.route('**/*',r=>{const u=new URL(r.request().url()),J=d=>r.fulfill({contentType:'application/json',headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*'},body:JSON.stringify(d)});
 if(u.hostname==='local.test'){const f=path.join(root,decodeURIComponent(u.pathname));return fs.existsSync(f)?r.fulfill({body:fs.readFileSync(f),contentType:f.endsWith('.html')?'text/html':f.endsWith('.css')?'text/css':f.endsWith('.json')?'application/json':'application/javascript'}):r.fulfill({status:404,body:''});}
 if(r.request().method()==='OPTIONS')return J({});if(u.pathname.endsWith('ui_translation_pack'))return J({rows:REAL||Object.fromEntries(KEYS.map(k=>{let i=0;return [k,'Zz '+k.replace(/[^{}]+/g,' ').replace(/\{\}/g,()=>`{${++i}}`)]})),at:'2026-12-21T00:00:00Z',pending_products:0});
 if(u.pathname.endsWith('ui-translate')){asked.push(...(JSON.parse(r.request().postData()).texts||[]));return J({rows:{}});}if(/supabase-js/.test(u.href))return r.fulfill({contentType:'application/javascript',body:'window.supabase={createClient:()=>({auth:{getSession:async()=>({data:{session:null}}),onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})}})}'});return r.abort();});
await p.addInitScript(q=>{if(!sessionStorage.s){sessionStorage.s=1;localStorage.setItem('houzy-quote-v2',q);}window.__dom=null;Object.defineProperty(window,'html2pdf',{configurable:true,get(){return ()=>{const c={set:()=>c,from:e=>{window.__dom=e.innerText;return c},save:()=>Promise.resolve()};return c}},set(){}});},JSON.stringify(Q0));
await p.goto('http://local.test/portal/quote-v2.html');await p.waitForTimeout(1200);
const state=()=>p.evaluate(()=>({p:JSON.stringify(__qv2.get()),t:__qv2.compute().T.total})),a=await state();
const pdf=async()=>{await p.locator('[data-tab=quote]').click();await p.waitForTimeout(400);await p.evaluate(()=>{window.__dom=null;const b=document.querySelector('[data-print=detail]');b.disabled=false;b.click()});await p.waitForTimeout(900);return p.evaluate(()=>window.__dom);};
const zhPdf=await pdf();
await p.locator('[data-lang=ms]').click();await p.waitForTimeout(1200);
const left={};let slow=0;
for(let i=0;i<await p.locator('[data-tab]').count();i++){const el=p.locator('[data-tab]').nth(i),name=await el.getAttribute('data-tab');if(name==='supplier'||!await el.isVisible())continue;slow=Math.max(slow,await p.evaluate(i=>{const t=performance.now();document.querySelectorAll('[data-tab]')[i].click();document.body.offsetHeight;return performance.now()-t},i));await p.waitForTimeout(500);
 await p.evaluate(()=>document.querySelectorAll('details').forEach(d=>d.open=true));await p.waitForTimeout(300);
 left[name]=await p.evaluate(()=>{const o=[],w=document.createTreeWalker(document.body,4);for(let n;n=w.nextNode();)if(/[\u4e00-\u9fff]/.test(n.nodeValue)&&!n.parentElement.closest('script,style,textarea,.lang-switch,option'))o.push(n.nodeValue.trim());return [...new Set(o)]});
 if(process.env.SHOT_DIR)await p.screenshot({path:process.env.SHOT_DIR+'/q-'+name+'.png'});}
for(const k in left)console.log(k,'剩',left[k].length,left[k].slice(0,+process.env.N||8).map(x=>x.slice(0,50)).join(' ¦ '));
const c=await state();ok(c.t===a.t,'金额变了 '+a.t+' → '+c.t);ok(!/Zz /.test(c.p),'译文混进了报价资料');
const msPdf=await pdf();if(zhPdf!==msPdf){const A=(zhPdf||'').split('\n'),B=(msPdf||'').split('\n');console.log('不同处',A.length,B.length,A.map((x,i)=>x===B[i]?'':x.slice(0,60)+' → '+(B[i]||'').slice(0,60)).filter(Boolean).slice(0,6));}ok(zhPdf&&zhPdf===msPdf,'导出的报价单和中文界面不一样');
await p.locator('[data-lang=zh]').click();await p.waitForTimeout(600);ok(!/Zz /.test(await p.evaluate(()=>document.body.innerText)),'切回中文没还原');
ok(!err.length,'报错 '+err);ok(asked.every(t=>KEYS.includes(t)),'发出清单外的字');console.log('换页最慢',Math.round(slow),'毫秒；',pass+' pass, '+fail+' fail');process.exit(fail?1:0)})();

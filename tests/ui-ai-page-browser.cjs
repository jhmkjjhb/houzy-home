// 「AI 翻译」按钮：看简体时没有；点了只送备注和留言，不送页面上的客户姓名地址；切回简体还原；失败要说出来；手机上也能点。
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const src=fs.readFileSync('tests/ui-lang-browser.cjs','utf8'),stub=src.match(/const stub=`([\s\S]*?)`;\nconst types/)[1];
const types={'.html':'text/html; charset=utf-8','.js':'application/javascript','.css':'text/css','.json':'application/json'};
const server=http.createServer((q,s)=>{const p=path.join(process.cwd(),decodeURIComponent(new URL(q.url,'http://x').pathname));fs.readFile(p,(e,b)=>{s.writeHead(e?404:200,{'content-type':types[path.extname(p)]||'image/png'});s.end(e?'':b);});});
(async()=>{setTimeout(()=>{console.error('timeout');process.exit(1)},55000);await new Promise(r=>server.listen(0,'127.0.0.1',r));const base=`http://127.0.0.1:${server.address().port}`,b=await chromium.launch({channel:'chrome',headless:true});let n=0;const ok=(v,m)=>{assert.ok(v,m);n++;};
await Promise.all([1280,390].map(async W=>{
 const page=await(await b.newContext({serviceWorkers:'block',viewport:{width:W,height:844}})).newPage(),sent=[],errors=[];let mode='ok';page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.dismiss());
 await page.route('**/*',r=>{const u=new URL(r.request().url()),J=(d,s=200)=>r.fulfill({status:s,contentType:'application/json',headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*'},body:JSON.stringify(d)});
  if(u.hostname==='127.0.0.1'||/^cdn\.tailwindcss|^fonts\./.test(u.hostname))return r.continue();if(r.request().method()==='OPTIONS')return J({});
  if(u.pathname.endsWith('/ui_translation_pack'))return J({rows:{'套':'set','待下单':'To order','等客户签字':'Awaiting signature'},at:'2026-12-24T00:00:00Z',pending_products:0});
  if(u.pathname.endsWith('/ui-translate')){const d=JSON.parse(r.request().postData());if(!d.notes)return J({rows:{}});if(mode==='bad')return J({},502);if(mode==='limit')return J({},429);sent.push({auth:r.request().headers().authorization,texts:d.texts});return J({rows:Object.fromEntries(d.texts.map((t,i)=>[t,{en:'Note '+t.length,ms:'Nota',th:'T','zh-TW':'譯'}]))});}
  if(u.pathname.includes('supabase'))return r.fulfill({contentType:'application/javascript',body:stub});return r.abort();});
 await page.addInitScript(()=>localStorage.setItem('sb-csabbxiijzghooppayae-auth-token',JSON.stringify({access_token:'x',expires_at:Date.now()/1000+9999})));
 await page.goto(base+'/portal/staff.html');await page.waitForTimeout(1500);
 const btn=page.locator('[data-ai-page]:visible'),open=async()=>{if(W<768&&!await page.locator('#mobile-overlay').isVisible())await page.evaluate(()=>toggleMobileMenu())};
 await open();ok(await btn.count()===0,'看简体时不显示按钮');
 await page.evaluate(()=>{for(const v of document.querySelectorAll('[id^="v-"]'))v.classList.toggle('hidden',v.id!=='v-detail');
  document.getElementById('detail-content').innerHTML='<b id=nm>陈大文</b><i id=ad>柔佛新山百合花园</i><p id=n1 data-ai-tr>客户说颜色要再深一点</p><p id=n2 data-ai-tr>'+'门要先量再做。'.repeat(100)+'</p><p id=n3 data-ai-tr>已付款</p><p id=n4 data-ai-tr>OK</p><p id=t1>'+t('oi_pay_on_arrival')+'</p><p id=t2>'+t('lbl_order_status')+'</p><p id=t3>1 套</p><p id=t4>待下单 4</p><p id=t5>等客户签字 ▸</p>';
  document.getElementById('v-users').insertAdjacentHTML('beforeend','<p data-ai-tr>别的页面上的留言</p>');setLang('en');});
 await page.waitForTimeout(700);ok(!/[\u4e00-\u9fff]/.test(await page.textContent('#t1')+await page.textContent('#t2'))&&await page.textContent('#t3')==='1 set','先开订单再切语言，页面字也要换 '+await page.textContent('#t1')+await page.textContent('#t2')+await page.textContent('#t3'));ok(await page.textContent('#t4')==='To order 4'&&await page.textContent('#t5')==='Awaiting signature ▸','带数字、箭头的也要翻 '+await page.textContent('#t4')+await page.textContent('#t5'));await open();ok(await btn.count()===1&&/AI translate/.test(await btn.innerText()),'英文时在语言下面 '+await btn.count());
 const box=await btn.boundingBox(),lang=await page.locator((W<768?'#m-lang-label':'#lang-label')).boundingBox();ok(box.y>lang.y&&box.y-lang.y<70,'按钮紧跟在语言下面');if(process.env.SHOT_DIR)await page.screenshot({path:`${process.env.SHOT_DIR}/ai-page-${W}.png`});
 mode='bad';await btn.click();await page.waitForTimeout(600);ok(/2 not translated/.test(await btn.innerText()),'失败要说 '+await btn.innerText());ok(await page.textContent('#n1')==='客户说颜色要再深一点','失败保持中文');
 mode='limit';await btn.click();await page.waitForTimeout(600);ok(/limit/.test(await btn.innerText()),'额度用完要说');
 mode='ok';await btn.click();await page.waitForTimeout(600);ok(/2 translated/.test(await page.locator('[data-ai-page]').first().innerText()+await page.locator('[data-ai-page]').last().innerText()),'翻好几段');
 const all=sent.flatMap(s=>s.texts);ok(sent.every(s=>s.auth==='Bearer x'),'带员工登录');ok(all.includes('客户说颜色要再深一点')&&all.every(t=>t.length<=500),'长的分段');
 ok(!all.some(t=>/陈大文|百合花园|别的页面|已付款/.test(t)),'客户资料、别的页面、已经会翻的都不送 '+all);
 ok(await page.textContent('#n1')==='Note 10'&&/^Note/.test(await page.textContent('#n2'))&&await page.textContent('#nm')==='陈大文'&&await page.textContent('#ad')==='柔佛新山百合花园','只换备注');
 await page.waitForTimeout(1000);const c=sent.length;await page.evaluate(()=>aiTranslatePage());await page.waitForTimeout(300);ok(sent.length===c,'再点不重复送');
 await page.evaluate(()=>{const x=document.getElementById('detail-content');x.innerHTML='<p id=n1 data-ai-tr>客户说颜色要再深一点</p>'});await page.waitForTimeout(200);ok(await page.textContent('#n1')==='Note 10','订单重新载入后译文还在');
 await page.evaluate(()=>setLang('zh-CN'));await page.waitForTimeout(300);ok(await page.textContent('#n1')==='客户说颜色要再深一点','切回简体还原');
 ok(!errors.length,'报错 '+errors);await page.close();}));
// 财务、整装、工地动态：按钮在语言旁边；真实的行渲染出来，只有手写的文字送出去
await Promise.all(['finance','renovation','site-feed'].flatMap(name=>[1280,390].map(async W=>{
 const page=await(await b.newContext({serviceWorkers:'block',viewport:{width:W,height:844}})).newPage(),sent=[],errors=[],at=name+W+' ';page.on('pageerror',e=>errors.push(e.message));
 await page.addInitScript(()=>localStorage.setItem('sb-csabbxiijzghooppayae-auth-token',JSON.stringify({access_token:'x',expires_at:Date.now()/1000+9999,user:{id:'1'}})));
 await page.route('**/*',r=>{const u=new URL(r.request().url()),J=d=>r.fulfill({contentType:'application/json',headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*'},body:JSON.stringify(d)});if(u.hostname==='127.0.0.1')return r.continue();if(r.request().method()==='OPTIONS')return J({});
  if(u.pathname.endsWith('/ui_translation_pack'))return J({rows:{},at:'2026-12-24T00:00:00Z',pending_products:0});if(u.pathname.endsWith('/ui-translate')){const d=JSON.parse(r.request().postData());if(!d.notes)return J({rows:{}});sent.push(...d.texts);return J({rows:Object.fromEntries(d.texts.map(t=>[t,{en:'Note '+t.length}]))});}
  if(u.pathname.includes('supabase-js'))return r.fulfill({contentType:'application/javascript',body:stub});return r.abort();});
 await page.goto(`${base}/portal/${name}.html`);await page.waitForTimeout(1500);const btn=page.locator('.ui-ai');ok(!await btn.isVisible(),at+'看简体时不显示');
 await page.evaluate(name=>{const x=document.createElement('div');x.id='T';let h='<p id=who2>陈大文 · 百合花园 12 号</p><div hidden><ai-tr>藏起来的内容</ai-tr></div>';
  if(name==='site-feed'){D={proj:{p:{address:'百合花园 12 号'}},sup:{s:'王监理'},urls:{},entries:[],projects:[]};h+=row({id:'1',kind:'issue',status:'open',project_id:'p',supervisor_id:'s',created_at:'2026-12-24T00:00:00Z',note:'厨房地砖有两片空鼓',data:{rejected:{note:'照片看不清楚'}}});}
  else h+='<small>备注：<ai-tr>厨房地砖有两片空鼓</ai-tr></small><small><ai-tr>照片看不清楚</ai-tr></small>';x.innerHTML=h;document.querySelector('main').append(x);},name);
 await page.locator('.ui-lang select').selectOption('en');await page.waitForTimeout(700);ok(await btn.isVisible(),at+'英文时显示');
 const a=await btn.boundingBox(),l=await page.locator('.ui-lang').boundingBox();ok(Math.abs(a.y-l.y)<70&&a.x>=0&&a.x+a.width<=W,at+'在语言附近、没有超出画面 '+JSON.stringify([a,l]));
 await btn.click();await page.waitForTimeout(700);assert.deepEqual(sent.sort(),['厨房地砖有两片空鼓','照片看不清楚'].sort(),at+'只送手写的备注');n++;
 ok(/2 translated/.test(await btn.innerText())&&/Note 9/.test(await page.textContent('#T'))&&/百合花园/.test(await page.textContent('#who2')),at+'换上译文，姓名地址不动');
 await page.locator('.ui-lang select').selectOption('zh-CN');await page.waitForTimeout(400);ok(/厨房地砖有两片空鼓/.test(await page.textContent('#T'))&&!await btn.isVisible(),at+'切回简体还原');
 ok(!errors.length,at+'报错 '+errors);await page.close();})));
console.log(n+' checks ok');process.exit(0)})().catch(e=>{console.error(e);process.exit(1)});

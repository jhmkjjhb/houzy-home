// 订单商品行翻译：登录后要重读整份（没登录时只拿到界面文字）；云端一批批翻完再换上；客户姓名不从网页发出；可编辑的格子保留中文，译文显示在下面。
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const staff=fs.readFileSync('portal/staff.html','utf8'),itemTr=staff.match(/const itemTr = v => .*;/)[0],css=staff.match(/^ *\.item-tr \{.*$/m)[0];
const server=http.createServer((q,s)=>fs.readFile(path.join(process.cwd(),new URL(q.url,'http://x').pathname),(e,b)=>{s.writeHead(e?404:200,{'content-type':'application/javascript'});s.end(e?'':b);}));
(async()=>{setTimeout(()=>{console.error('timeout');process.exit(1)},50000);await new Promise(r=>server.listen(0,'127.0.0.1',r));const base=`http://127.0.0.1:${server.address().port}`;
 const b=await chromium.launch({channel:'chrome',headless:true}),ctx=await b.newContext({serviceWorkers:'block'}),page=await ctx.newPage(),packs=[],sent=[],errors=[];page.on('pageerror',e=>errors.push(e.message));let n=0;const ok=(v,m)=>{assert.ok(v,m);n++;};
 const UI={'保存':'Save'},DONE={'岩板餐桌':'Sintered stone table'},WAIT=[{'一楼折叠门·大':'Large folding door, Level 1'},{'湿厨房吊柜':'Wet kitchen wall cabinet'}];
 await page.route('**/*',r=>{const u=new URL(r.request().url()),J=d=>r.fulfill({contentType:'application/json',headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*'},body:JSON.stringify(d)});
  if(/t\.html/.test(u.pathname))return r.fulfill({contentType:'text/html',body:`<!DOCTYPE html><html lang="zh-CN"><meta charset=utf-8><style>${css}</style><body><header>x</header><b id=ui>保存</b><p id=old>岩板餐桌</p><p id=name>陈大文</p><div id=row></div><script>const escHtml=s=>s;${itemTr}
   document.getElementById('row').innerHTML='<input id=in value="一楼折叠门·大">'+itemTr('一楼折叠门·大')+'<p id=spec>湿厨房吊柜</p>'+itemTr('Sink A')</script><script src="ui-lang.js"></script>`});
  if(u.pathname.endsWith('ui-keys.json'))return J(['保存']);
  if(u.hostname==='127.0.0.1')return r.continue();if(r.request().method()==='OPTIONS')return J({});
  const body=JSON.parse(r.request().postData()||'{}'),auth=!!r.request().headers().authorization;
  if(u.pathname.endsWith('pack')){packs.push({auth,since:body.p_since});return J({rows:auth?{...(body.p_since?{}:UI),...DONE}:body.p_since?{}:UI,at:'2026-12-24T00:00:00Z',pending_products:auth?WAIT.length:0});}
  if(u.pathname.endsWith('ui-translate')){sent.push(body);const one=WAIT.shift();if(one)Object.assign(DONE,one);return J({saved:one?1:0,asked:one?1:0});}return r.abort();});
 const txt=id=>page.locator(id).textContent();
 await page.goto(base+'/portal/t.html');ok(!await page.locator('.item-tr').isVisible(),'看简体时不多显示一行');ok(await page.locator('.item-tr').count()===1,'没有中文的不加');
 await page.locator('.ui-lang select').selectOption('en');await page.waitForTimeout(1200);
 ok(await txt('#ui')==='Save'&&await txt('#old')==='岩板餐桌','没登录只有界面文字');ok(!sent.length,'没登录不触发翻译');
 await page.evaluate(()=>localStorage.setItem('sb-csabbxiijzghooppayae-auth-token',JSON.stringify({access_token:'x',expires_at:Date.now()/1000+9999})));
 const k=packs.length;await page.reload();await page.waitForTimeout(2000);
 ok(packs[k].auth&&packs[k].since===null,'登录后整份重读');ok(await txt('#old')==='Sintered stone table','旧的产品译文读到了');
 ok(await txt('#spec')==='Wet kitchen wall cabinet','等着的商品行翻完就换上 '+await txt('#spec'));ok(await txt('.item-tr')==='Large folding door, Level 1'&&await page.locator('.item-tr').isVisible(),'译文显示在格子下面');
 ok(await page.locator('#in').inputValue()==='一楼折叠门·大','格子里仍是中文原文');ok(await txt('#name')==='陈大文','姓名不变');
 ok(sent.length&&sent.every(s=>JSON.stringify(s)==='{"products":true}'),'网页没有发出任何订单文字 '+JSON.stringify(sent));
 const c=sent.length;await page.reload();await page.waitForTimeout(1500);ok(sent.length===c,'翻完后不再请求');ok(packs.at(-1).since,'第二次只拿新的');
 await page.locator('.ui-lang select').selectOption('zh-CN');await page.waitForTimeout(400);ok(await txt('#spec')==='湿厨房吊柜'&&!await page.locator('.item-tr').isVisible(),'切回简体还原');
 ok(!errors.length,'报错 '+errors);console.log(n+' checks ok');await b.close();process.exit(0);
})().catch(e=>{console.error(e);process.exit(1)});

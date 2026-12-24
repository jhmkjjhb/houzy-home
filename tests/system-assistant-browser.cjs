// 小猫助手窗口：没登录不出现；问答、修改单提交、老板改状态；员工打的字和 AI 的回答不能当网页代码执行；手机上不挡底部菜单。
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const server=http.createServer((q,s)=>{const u=new URL(q.url,'http://x');if(u.pathname==='/portal/staff.html'){s.writeHead(200,{'content-type':'text/html; charset=utf-8'});return s.end('<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><body style="margin:0;background:#faf7f0"><div id="v-dashboard" class="hidden"></div><div id="v-orders">订单</div><nav style="position:fixed;left:0;right:0;bottom:0;height:70px;background:#193d30" class="dock"></nav><script src="/portal/assistant.js"></script></body></html>');}
 fs.readFile(path.join(process.cwd(),u.pathname),(e,b)=>{s.writeHead(e?404:200,{'content-type':'application/javascript'});s.end(b);});});
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));const url=`http://127.0.0.1:${server.address().port}/portal/staff.html`;
const browser=await chromium.launch({channel:'chrome',headless:true});let n=0;const ok=(v,m)=>{assert(v,m);n++;},errors=[];
const open=async(w,h,o={})=>{const c=await browser.newContext({viewport:{width:w,height:h}}),p=await c.newPage(),calls=[];p.on('pageerror',e=>errors.push(e.message));p.on('dialog',d=>{errors.push('dialog '+d.message());d.dismiss();});
 await p.addInitScript(o=>{if(o.login!==false)localStorage.setItem('sb-csabbxiijzghooppayae-auth-token',JSON.stringify({access_token:'jwt',expires_at:Date.now()/1000+(o.expired?-9:3600),user:{id:'u1'}}));if(o.lang)localStorage.setItem('houzy-lang',o.lang);},o);
 await p.route('**://csabbxiijzghooppayae.supabase.co/**',r=>{const q=r.request(),d=q.postDataJSON(),k=new URL(q.url()).pathname.split('/').pop();calls.push({k,d,a:q.headers().authorization});const [st,b]=o.api(k,d);return r.fulfill({status:st,contentType:'application/json',headers:{'access-control-allow-origin':'*'},body:JSON.stringify(b)});});
 await p.goto(url+(o.q||''));return{p,calls};};
const req={title:'搜索难找',detail:'在订单页找不到搜索框',wanted:'放大',same_as:7};
const api=(k,d)=>k==='houzy-assistant'?[200,d.messages.at(-1).text.includes('难')?{answer:'请看一下下面的修改单',request:req}:{answer:'1. 打开「订单」\n2. 点 <img src=x onerror=alert(1)>「＋ 补录商品明细」',request:null}]:k==='system_request_submit'?[200,7]:k==='system_request_list'?[200,{manage:true,rows:[{id:7,created_at:'2026-12-25T01:00:00Z',page:'staff.html#orders',title:'搜索难找',detail:'找不到',wanted:'放大',status:'new',reply:'',people:2,by_name:'Amy'}]}]:[204,null];
try{
 let {p}=await open(1280,800,{api,login:false});ok(await p.locator('.hzc').count()===0,'没登录看不到小猫');
 let calls;({p,calls}=await open(1280,800,{api}));await p.click('.hzc-cat');ok(await p.locator('.hzc-box').isVisible(),'打开');ok(calls.length===0,'打开不花钱');
 await p.fill('.hzc-box textarea','怎么补录<b>商品</b>');await p.keyboard.press('Enter');await p.getByText('补录商品明细').waitFor();
 ok(calls[0].d.page==='staff.html#orders'&&calls[0].a==='Bearer jwt','带上所在栏目和登录');ok(await p.locator('.hzc-body img,.hzc-body .hzc-msg b').count()===0,'文字不会变成网页代码');
 await p.fill('.hzc-box textarea','搜索好难找');await p.click('.hzc-foot button');await p.getByRole('button',{name:'提交',exact:true}).waitFor();ok(calls.at(-1).d.messages.length===3,'带上前面的对话');
 ok(!calls.some(c=>c.k==='system_request_submit'),'员工没点提交就不提交');await p.screenshot({path:process.env.SHOT+'/cat-desktop.png'});
 await p.getByRole('button',{name:'提交',exact:true}).click();await p.getByText('已提交').waitFor();ok(calls.at(-1).d.p_same===7&&calls.at(-1).d.p_title==='搜索难找','提交内容');
 await p.reload();await p.click('.hzc-cat');ok(await p.getByText('已提交').count()===1&&await p.getByRole('button',{name:'提交',exact:true}).count()===0,'刷新后对话还在，不会重复提交');
 await p.getByRole('button',{name:'修改单'}).click();await p.getByText('提出人 Amy').waitFor();await p.selectOption('.hzc-card select','done');await p.fill('.hzc-card textarea','放大了');await p.getByRole('button',{name:'保存'}).click();await p.getByText('✓ 已保存').waitFor();
 ok(JSON.stringify(calls.at(-1).d)===JSON.stringify({p_id:7,p_status:'done',p_reply:'放大了'}),'老板改状态');await p.keyboard.press('Escape');ok(await p.locator('.hzc-cat').isVisible(),'Esc 关闭');
 const m=await open(390,844,{api,q:'?assistant=requests',lang:'en'});await m.p.getByText('Reported by 2').waitFor();ok(true,'手机通知直接打开修改单，英文');await m.p.screenshot({path:process.env.SHOT+'/cat-mobile-list.png'});
 await m.p.getByRole('button',{name:'Close'}).click();const c=await m.p.locator('.hzc-cat').boundingBox(),d=await m.p.locator('.dock').boundingBox();ok(c.y+c.height<=d.y,'不挡底部菜单');await m.p.screenshot({path:process.env.SHOT+'/cat-mobile.png'});
 ok(await m.p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'手机不会左右滑');
 const z=await open(390,844,{api:()=>[429,{error:'你今天问的次数到上限了，明天再来'}]});await z.p.click('.hzc-cat');await z.p.fill('.hzc-box textarea','你好');await z.p.click('.hzc-foot button');await z.p.getByText('到上限了').waitFor();ok(await z.p.inputValue('.hzc-box textarea')==='你好','失败时保留打的字');
 const e=await open(390,844,{api,expired:true});await e.p.click('.hzc-cat');await e.p.fill('.hzc-box textarea','你好');await e.p.click('.hzc-foot button');await e.p.getByText('登录已过期').waitFor();ok(e.calls.length===0,'登录过期不发送');
 const g=await open(1280,800,{api}),G=g.p.locator('.hzc-cat'),at=()=>G.boundingBox(),drag=async(x,y)=>{const b=await at();await g.p.mouse.move(b.x+28,b.y+28);await g.p.mouse.down();await g.p.mouse.move(x,y,{steps:6});await g.p.mouse.up();};
 await drag(300,300);let b=await at();ok(Math.abs(b.x+28-300)<2&&Math.abs(b.y+28-300)<2,'拖到哪里就在哪里');ok(await g.p.locator('.hzc-box').isHidden(),'拖动不会误开聊天');
 await g.p.reload();b=await at();ok(Math.abs(b.x+28-300)<2&&Math.abs(b.y+28-300)<2,'刷新后记住位置');await G.click();ok(await g.p.locator('.hzc-box').isVisible(),'拖过之后点一下照样打开');await g.p.keyboard.press('Escape');
 await drag(5000,5000);await g.p.setViewportSize({width:390,height:600});await g.p.waitForTimeout(300);b=await at();ok(b.x>=0&&b.y>=0&&b.x+b.width<=390&&b.y+b.height<=600,'不会拖出画面，窗口变小也在里面 '+JSON.stringify(b));
 await G.focus();await g.p.keyboard.press('Enter');ok(await g.p.locator('.hzc-box').isVisible(),'键盘也能打开');
 {const c=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true}),p=await c.newPage();await p.addInitScript(()=>localStorage.setItem('sb-csabbxiijzghooppayae-auth-token',JSON.stringify({access_token:'jwt',expires_at:9e9,user:{id:'u1'}})));await p.goto(url);const q=await p.locator('.hzc-cat').boundingBox(),s=await c.newCDPSession(p),T=(type,x,y)=>s.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[{x,y}]});
 await T('touchStart',q.x+25,q.y+25);for(let i=1;i<=6;i++)await T('touchMove',q.x+25-i*45,q.y+25-i*60);await T('touchEnd');const r=await p.locator('.hzc-cat').boundingBox();ok(Math.abs(r.x-(q.x-270))<3&&Math.abs(r.y-(q.y-360))<3,'手机手指拖动');ok(await p.locator('.hzc-box').isHidden(),'手机拖动不误开');await p.locator('.hzc-cat').tap();ok(await p.locator('.hzc-box').isVisible(),'手机轻点打开');}
 assert.deepEqual(errors,[]);n++;console.log(n+' checks ok');
}finally{await browser.close();server.close();}})().catch(e=>{console.error(e);process.exit(1);});

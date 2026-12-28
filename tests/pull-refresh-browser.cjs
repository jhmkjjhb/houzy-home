// 为什么：转给跟单员的整装单要在对方的订单列表看得到、点得进去、不带价钱；手机往下拉要能刷新，但不能误触、不能丢掉正在填的内容。
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright'),assert=require('node:assert/strict'),fs=require('fs'),path=require('path'),root=path.join(__dirname,'..');let n=0;const ok=(c,m)=>{assert(c,m);n++;};
const src=fs.readFileSync(path.join(__dirname,'order-open-browser.cjs'),'utf8'),base=src.match(/const stub=(\(\)=>\{[\s\S]*?\n);?\(async/)[1].trim().replace(/;$/,'');
const ID='11111111-1111-4111-8111-111111111111';
const extra=ID=>{const mk=window.supabase.createClient;window.__rpc=[];window.supabase.createClient=(...a)=>{const c=mk(...a),old=c.rpc;c.rpc=(f,x)=>{__rpc.push(f);const site={project:{id:ID,contract_no:'HZ-T-9',address:'测试花园 8 号',state:'executing',phase_plan:{},phase_setup:{}},supervisor:{id:'s1',name:'Bo',kind:'internal',duty:'follow'},today:'2026-12-28',work_orders:[],entries:[],design:[],follow:{customer_name:'客A',todos:[]}};
 const v=f==='renovation_site_my'?[{project_id:ID,contract_no:'HZ-T-9',address:'测试花园 8 号',state:'executing',duty:'follow',handover_on:'2027-02-01'},{project_id:'x',contract_no:'HZ-SUP',address:'监理的',state:'executing',duty:'supervise'}]:f==='renovation_site_view'?site:f==='renovation_site_my_plan'?{visits:[],logs:[]}:null;
 if(v){const p=Promise.resolve({data:v,error:null});p.single=p.maybeSingle=()=>p;return p;}return old(f,x);};return c;};};
(async()=>{const b=await chromium.launch({channel:'chrome',headless:true});try{
 const open=async u0=>{const ctx=await b.newContext({viewport:{width:390,height:800},hasTouch:true,isMobile:true,locale:'zh-CN'}),p=await ctx.newPage();p.errs=[];p.asked=[];p.yes=true;p.on('pageerror',e=>p.errs.push(e.message));p.on('dialog',d=>{p.asked.push(d.message());p.yes?d.accept():d.dismiss();});
  await p.route('**/*',r=>{const u=new URL(r.request().url());if(u.pathname.includes('supabase')&&u.pathname.endsWith('.js'))return r.fulfill({contentType:'application/javascript',body:`(${base})();(${extra})(${JSON.stringify(ID)})`});if(u.hostname!=='houzyhome.com')return r.abort();const f=path.join(root,decodeURIComponent(u.pathname));return fs.existsSync(f)&&fs.statSync(f).isFile()?r.fulfill({body:fs.readFileSync(f),contentType:{'.html':'text/html','.css':'text/css','.svg':'image/svg+xml'}[path.extname(f)]||'application/javascript'}):r.fulfill({status:404,body:''});});
  await p.goto('https://houzyhome.com/portal/'+u0);await p.waitForTimeout(1300);const cdp=await ctx.newCDPSession(p);
  p.pull=async(dy=200,y=330,x=200,dx=0)=>{const t=(type,a)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:a});await t('touchStart',[{x,y}]);for(let i=1;i<=8;i++)await t('touchMove',[{x:x+dx*i/8,y:y+dy*i/8}]);const text=await p.evaluate(()=>document.getElementById('houzy-pull')?.textContent||'');await t('touchEnd',[]);return text;};return p;};
 let p=await open('staff.html');await p.evaluate(()=>{goto('orders');filterOrders();});await p.waitForTimeout(200);
 const row=p.locator('.ord-mobile a[href*="renovation-site.html"]');let t=await row.innerText();
 ok(await row.count()===1&&t.includes('HZ-T-9')&&t.includes('转给我跟')&&t.includes('测试花园')&&t.includes('2027-02-01'),'跟单的整装单在订单列表');ok(!/RM|MYR|0\.00|9999/.test(t),'没有价钱');
 ok((await row.getAttribute('href')).endsWith('?project='+ID)&&!(await p.locator('#orders-table').innerText()).includes('HZ-SUP'),'点了进工地；监理的不混进来');
 ok(await p.evaluate(()=>document.querySelector('.ord-mobile').innerText.trim().startsWith('HZ-T-9')),'排在最上面');
 if(process.env.SHOT_DIR)await p.screenshot({path:process.env.SHOT_DIR+'/follow-list.png'});
 // 下拉
 await p.evaluate(()=>{window.__mark=1;window.__n=0;const f=loadOrders;loadOrders=async()=>{__n++;return f();};});
 ok(await p.pull(200)==='松开刷新','提示松开');await p.waitForTimeout(500);ok(await p.evaluate(()=>__n===1&&__mark===1),'重读列表，不用整页重来');await p.waitForTimeout(1100);ok(await p.locator('#houzy-pull').count()===0,'提示会消失');
 ok(await p.pull(70)==='下拉刷新','拉一点点');await p.waitForTimeout(200);ok(await p.evaluate(()=>__n)===1,'拉不够不刷新');
 await p.pull(60,330,60,250);await p.pull(-200,600);await p.waitForTimeout(200);ok(await p.evaluate(()=>__n)===1,'左右滑、往上滑不刷新');
 await p.evaluate(()=>{const m=document.querySelector('main');m.querySelector('#v-orders').style.minHeight='3000px';m.scrollTop=300;});await p.pull(200);await p.waitForTimeout(300);ok(await p.evaluate(()=>__n)===1,'没滑到顶不刷新');
 // 看单时：重读这张单；有没保存的内容先问
 await p.evaluate(()=>openDetail('o1'));await p.evaluate(()=>{document.querySelector('main').scrollTop=0;window.__d=0;const f=openDetail;openDetail=async(...a)=>{__d++;return f(...a);};});await p.pull(200);await p.waitForTimeout(1500);ok(await p.evaluate(()=>__d)===1&&(await p.locator('#detail-content').innerText()).includes('T-1'),'停在同一张单');
 await p.evaluate(()=>{const i=document.createElement('textarea');i.id='memo';document.getElementById('detail-content').prepend(i);i.value='写了一半';i.dispatchEvent(new Event('input',{bubbles:true}));});p.yes=false;await p.pull(200,500);await p.waitForTimeout(300);ok(p.asked.length===1&&p.asked[0].includes('没保存')&&await p.evaluate(()=>__d)===1&&await p.locator('#memo').inputValue()==='写了一半','没保存先问，按取消不丢');
 // 弹窗上面往下拉不算
 await p.evaluate(()=>{document.getElementById('memo').remove();const d=document.createElement('div');d.style.cssText='position:fixed;inset:0;background:#fff;z-index:99';d.id='dlg';document.body.append(d);});await p.pull(200);await p.waitForTimeout(300);ok(await p.evaluate(()=>__d)===1,'弹窗里不刷新');ok(!p.errs.length,p.errs.join());
 // 其他页：整页重新载入；工地页：直接打开、停在同一个工地
 await p.evaluate(()=>{document.getElementById('dlg').remove();goto('dashboard');});await p.pull(200);await p.waitForFunction(()=>!window.__mark);n++;
 p=await open('renovation-site.html?project='+ID);t=await p.locator('#site').innerText();ok(t.includes('测试花园')&&t.includes('材料进度')&&await p.locator('[data-back]').count()===1,'从列表点进来直接开那个工地');
 await p.locator('[data-tab="docs"]').click();await p.evaluate(()=>{window.__mark=1;__rpc.length=0;});await p.pull(200,300);await p.waitForTimeout(400);ok(await p.evaluate(()=>__mark===1&&__rpc.includes('renovation_site_view')&&document.querySelector('[data-tab="docs"]').classList.contains('on')),'工地页停在原来那一页');await p.locator('[data-back]').click();await p.getByText('HZ-SUP').waitFor();ok(!p.errs.length,p.errs.join());
 console.log(`pull refresh: ${n} checks passed`);}finally{await b.close();}})().catch(e=>{console.error(e);process.exit(1)});

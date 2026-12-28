// 为什么：店员要一眼看出在等谁；没审核好不能有「发给客户」按钮；客户凭手机后 4 位能看能签，图没显示出来不能签。
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright'),assert=require('node:assert/strict'),fs=require('fs'),path=require('path'),root=path.join(__dirname,'..');let n=0;const ok=(c,m)=>{assert(c,m);n++;};
const TK='a'.repeat(32),PNG=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==','base64');
(async()=>{const b=await chromium.launch({channel:'chrome',headless:true});try{
 const page=async(w,state,o={})=>{const p=await (await b.newContext({viewport:{width:w,height:850},locale:o.locale||'zh-CN'})).newPage();p.sent=[];p.errs=[];p.on('pageerror',e=>p.errs.push(e.message));
  await p.route('**/*',r=>{const u=new URL(r.request().url()),q=r.request();
   if(u.pathname==='/api/factory'){if(q.method()==='GET')return o.hang?undefined:o.noFile?r.fulfill({status:404,body:'x'}):r.fulfill({contentType:'image/png',body:PNG});
    const body=JSON.parse(q.postData()),a=u.searchParams.get('a');p.sent.push([a,body,q.headers()['x-link']]);return r.fulfill({json:state(a,body)});}
   if(u.hostname!=='houzyhome.com')return r.abort();let f=path.join(root,decodeURIComponent(u.pathname));if(u.pathname.endsWith('/'))f+='index.html';
   return fs.existsSync(f)?r.fulfill({contentType:{'.html':'text/html','.svg':'image/svg+xml','.js':'application/javascript','.css':'text/css'}[path.extname(f)]||'application/octet-stream',body:fs.readFileSync(f)}):r.fulfill({status:404,body:''});});
  await p.goto('https://houzyhome.com/d/?'+(o.token??TK));return p;};
 const doc={status:'sign',order_no:'T-1',version:2,files:[{q:'?a=file&p=x.png',name:'factory/x.png'}],items:[{name:'<b>衣柜</b>',spec:'2.4米',qty:1,unit:'套'}]};
 const enter=async(p,c)=>{await p.fill('#code',c);await p.locator('.gate button').click();};
 const draw=async p=>{await p.locator('#sig').scrollIntoViewIfNeeded();const r=await p.locator('#sig').boundingBox();await p.mouse.move(r.x+30,r.y+60);await p.mouse.down();for(let i=1;i<14;i++)await p.mouse.move(r.x+30+i*9,r.y+60+(i%3)*14);await p.mouse.up();};
 for(const w of [390,1280]){let signed=false;const p=await page(w,(a,x)=>a==='sign_submit'?(signed=true,{status:'signed'}):x.code!=='6789'?{status:'wrong',remaining:7}:signed?{...doc,status:'signed',signer:'陈先生',signed_at:'2026-12-28T03:00:00Z'}:doc);
  await enter(p,'12');ok((await p.locator('#err').innerText()).includes('4 位数字')&&!p.sent.length,'没填满不送');await enter(p,'1111');await p.getByText('还可以试 7 次').waitFor();n++;
  await enter(p,'6789');await p.locator('.g img').waitFor();ok(p.sent.at(-1)[2]===TK,'带链接码');ok(await p.locator('.it b').first().innerText()==='<b>衣柜</b>','文字不当网页代码');
  ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),w+' 不撑宽');
  await p.locator('.g button').click();ok(await p.getByRole('dialog').isVisible(),'能放大');await p.getByRole('button',{name:'关闭'}).click();
  await p.locator('#go').click();ok((await p.locator('#err').innerText()).includes('姓名'),'要写姓名');await p.fill('#who','陈先生');await p.locator('#go').click();ok((await p.locator('#err').innerText()).includes('手写签名'),'要手写');
  await draw(p);if(process.env.SHOT_DIR)await p.screenshot({path:`${process.env.SHOT_DIR}/dsign-${w}.png`,fullPage:true});
  await p.locator('#go').click();await p.getByText('图纸已签名确认').waitFor();const s=p.sent.find(x=>x[0]==='sign_submit')[1];ok(s.version===2&&s.name==='陈先生'&&s.code==='6789'&&/^data:image\/png;base64,[A-Za-z0-9+/]+=*$/.test(s.sign)&&s.sign.length<400000,'送出版本、姓名、签名');
  ok(await p.locator('#sig').count()===0&&(await p.locator('main').innerText()).includes('陈先生'),'签完显示谁签的');ok(!p.errs.length,p.errs.join());}
 let p=await page(390,()=>doc,{noFile:true});await enter(p,'6789');await p.getByText('图纸打不开').waitFor();await p.fill('#who','陈');await draw(p);await p.locator('#go').click();ok((await p.locator('#err').innerText()).includes('没有全部显示')&&!p.sent.some(x=>x[0]==='sign_submit'),'看不到图不能签');
 // 图还在加载、外部链接没点开：客户没看过，不能签
 for(const [o,d] of [[{hang:1},doc],[{},{...doc,files:[{url:'https://example.com/a.pdf',name:'a'}]}]]){p=await page(390,()=>d,o);await enter(p,'6789');await p.locator('#go').waitFor();await p.fill('#who','陈');await draw(p);await p.locator('#go').click();ok((await p.locator('#err').innerText()).includes('请等图纸全部显示')&&!p.sent.some(x=>x[0]==='sign_submit'),'没看过图不能签');
  if(!o.hang){await p.locator('[data-link]').evaluate(e=>{e.addEventListener('click',x=>x.preventDefault());e.click();});await p.locator('#go').click();await p.waitForTimeout(300);ok(p.sent.some(x=>x[0]==='sign_submit'),'点开过就能签');}}
 let k=0;p=await page(390,a=>a==='sign_submit'?{status:'changed'}:{...doc,version:k++?3:2});await enter(p,'6789');await p.locator('.g img').waitFor();await p.fill('#who','陈');await draw(p);await p.locator('#go').click();await p.getByText('图纸刚刚更新了').waitFor();ok((await p.locator('main').innerText()).includes('第 3 版'),'换图后重新看新版');
 p=await page(390,()=>({status:'updating',order_no:'T-1'}));await enter(p,'6789');await p.getByText('图纸正在更新').waitFor();n++;
 p=await page(390,()=>({status:'locked'}));await enter(p,'6789');await p.getByText('链接已锁').waitFor();n++;
 p=await page(390,()=>doc,{token:'bad'});await p.getByText('链接无效').waitFor();n++;
 p=await page(390,()=>doc,{locale:'en-MY'});ok(await p.getByRole('button',{name:'View drawing'}).isVisible(),'英文手机看到英文');

 // 店里的卡片：直接用页面里的函数画
 const src=fs.readFileSync(path.join(root,'portal/staff.html'),'utf8'),cut=(a,z)=>src.slice(src.indexOf(a),src.indexOf(z,src.indexOf(a)));
 const js=cut('function renderDrawingCard','async function drawingUpload(')+cut('async function drawingSend','async function drawingConfirm(');
 const s=await (await b.newContext({viewport:{width:390,height:800}})).newPage();await s.setContent('<div id="x"></div>');await s.evaluate(j=>{const f=document.createElement('script');f.textContent="const fmtDateTime=x=>'12-28 10:00',facFile=x=>x;"+j;document.body.append(f);},js);
 const card=(d,l,no='T-1')=>s.evaluate(([d,l,no])=>{document.getElementById('x').innerHTML=renderDrawingCard({id:'o1',order_no:no,status:'in_production'},[{supplier_id:'f1'}],[{id:'f1',name:'阿厂'}],d?[{supplier_id:'f1',version:1,drawing_url:'factory/a.pdf',files:[],...d}]:[],l?[{supplier_id:'f1',state:l}]:[]);return document.getElementById('x').innerText;},[d,l,no]);
 const at='2026-12-28T02:00:00Z';let t;
 t=await card(null);ok(t.includes('现在等：上传图纸')&&!t.includes('发给客户签名'),'没图');
 t=await card(null,'drawing_wait');ok(t.includes('工厂已交图纸'),'工厂交了图写清楚去哪审');
 t=await card({});ok(t.includes('现在等：门店审核、工厂确认')&&t.includes('审核通过')&&!t.includes('WhatsApp'),'两边都没确认');
 t=await card({sup_confirmed_at:at});ok(t.includes('现在等：门店审核')&&!t.includes('WhatsApp'),'等门店');
 t=await card({staff_confirmed_at:at,staff_confirmed_name:'Amy'});ok(t.includes('现在等：工厂确认图纸')&&t.includes('Amy')&&!t.includes('审核通过')&&!t.includes('WhatsApp'),'等工厂');
 t=await card({staff_confirmed_at:at,sup_confirmed_at:at},'customer_wait');ok(t.includes('现在等：客户签名')&&t.includes('WhatsApp 发给客户签名')&&!/运营|店面/.test(t),'等客户');if(process.env.SHOT_DIR)await s.screenshot({path:process.env.SHOT_DIR+'/dcard.png'});
 t=await card({staff_confirmed_at:at,sup_confirmed_at:at},'produce');ok(t.includes('没签，店长已同意先生产')&&!t.includes('现在等'),'店长放行了不再说等客户');
 t=await card({staff_confirmed_at:at,sup_confirmed_at:at,cust_confirmed_at:at,cust_signed_name:'<i>陈</i>'});ok(t.includes('三方都确认了')&&t.includes('<i>陈</i>')&&!t.includes('WhatsApp'),'都确认了');
 const send=(how,res)=>s.evaluate(async([how,res])=>{const o=window.__o={alerts:[],rpc:null,tab:{close(){o.closed=1;}}};window.alert=m=>o.alerts.push(m);window.confirm=()=>true;window.open=()=>o.tab;window.sb={rpc:async(f,a)=>(o.rpc=[f,a],res)};Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async t=>{o.copy=t;}}});await drawingSend('o1','f1','T-1',how,document.createElement('button'));return {alerts:o.alerts,rpc:o.rpc,url:o.tab.location,closed:o.closed,copy:o.copy};},[how,res]);
 let r=await send('wa',{data:{token:TK,phone:'60123456789'}});ok(r.url.startsWith('https://wa.me/60123456789?text=')&&decodeURIComponent(r.url).includes('https://houzyhome.com/d/?'+TK)&&decodeURIComponent(r.url).includes('后 4 位'),'WhatsApp 内容');
 r=await send('copy',{data:{token:TK,phone:'6'}});ok(r.copy.includes('/d/?'+TK)&&r.rpc[1].p_renew===false,'复制');r=await send('renew',{data:{token:TK,phone:'6'}});ok(r.rpc[1].p_renew===true,'换新');
 r=await send('wa',{error:{message:'图纸还没审核好'}});ok(r.closed&&r.alerts[0].includes('还没审核好'),'失败关掉空白页并说明');r=await send('wa',{data:{locked:true}});ok(r.closed&&r.alerts[0].includes('换新链接'),'锁了写清楚');
 console.log(`order drawing sign browser: ${n} checks passed`);}finally{await b.close();}})().catch(e=>{console.error(e);process.exit(1)});

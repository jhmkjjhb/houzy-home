// 为什么：打开订单不能空白卡住。HitPay 没回复也要先看到单；读不到要说清楚并能重试；连点两张单不能显示错单；收款读不到不能当成没收款。
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright'),assert=require('node:assert/strict'),fs=require('fs'),path=require('path'),root=path.join(__dirname,'..');let n=0;const ok=(c,m)=>{assert(c,m);n++;};
const stub=()=>{const at='2026-12-28T02:00:00Z',W=window.__w={delay:{},fail:{},hit:'hang',calls:0,max:0,on:0};
 const od=(id,no)=>({id,order_no:no,status:'in_production',payment_status:'partial',amount:8800,currency:'MYR',store_id:'s1',created_at:at,updated_at:at,deadline_at:at,hitpay_payment_id:'h1',hitpay_status:'pending',customers:{name:'客'+no,phone:'60123456789'},stores:{name:'A',code:'1'}});
 const it=id=>({id:'i'+id,order_id:id,product_name:'门窗'+id,quantity:2,unit:'平方米',unit_price:1100,total_price:2200,product_type:'MZ',item_status:'in_production',fulfillment_type:'custom',supplier_id:'f1'});
 const T={orders:[od('o1','T-1'),od('o2','T-2')],order_items:[it('o1'),it('o2')],suppliers:[{id:'f1',name:'阿尔维',active:true,product_types:['MZ']}],stores:[{id:'s1',name:'A',active:true}]};
 const wait=(k,v)=>{W.on++;W.max=Math.max(W.max,W.on);return new Promise(r=>setTimeout(()=>{W.on--;r(v);},W.delay[k]??40));};
 const q=t=>{const e={};let one;const f=new Proxy({},{get:(_,k)=>k==='then'?(a,b)=>{let d=(T[t]||[]).filter(r=>Object.entries(e).every(([k,v])=>!(k in r)||r[k]===v));const bad=W.fail[t];return wait(t+':'+(e.id||e.order_id||''),bad?{data:null,error:{message:'x',code:'E1'}}:{data:one?d[0]||null:d,error:null,count:d.length}).then(a,b);}:(...x)=>{if(k==='eq')e[x[0]]=x[1];if(/ingle/.test(k))one=1;return f;}});return f;};
 const ch={on:()=>ch,subscribe:()=>ch};
 window.supabase={createClient:()=>({auth:{getSession:async()=>({data:{session:{user:{id:'u1'}}}}),onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})},from:q,channel:()=>ch,removeChannel(){},functions:{invoke:f=>{if(f!=='hitpay-payment')return Promise.resolve({data:null});W.calls++;return W.hit==='hang'?new Promise(()=>{}):wait('hit',{data:{reconciled:true}});}},storage:{from:()=>({createSignedUrls:async()=>({data:[]})})},
  rpc:f=>{if(W.dead===f)return new Promise(()=>{});if(W.bad?.[f])return wait('rpc',{data:null,error:{code:W.bad[f]}});const p=wait('rpc',{data:f==='get_my_profile'?{id:'u1',name:'Amy',role:'superadmin',store_id:'s1',active:true}:null,error:null});p.single=p.maybeSingle=()=>p;return p;}})};};
(async()=>{const b=await chromium.launch({channel:'chrome',headless:true});try{
 const open=async()=>{const p=await (await b.newContext({viewport:{width:390,height:850}})).newPage();p.errs=[];p.on('pageerror',e=>p.errs.push(e.message));
  await p.route('**/*',r=>{const u=new URL(r.request().url());if(u.pathname.includes('supabase')&&u.pathname.endsWith('.js'))return r.fulfill({contentType:'application/javascript',body:`(${stub})()`});if(u.hostname!=='houzyhome.com')return r.abort();const f=path.join(root,decodeURIComponent(u.pathname));return fs.existsSync(f)&&fs.statSync(f).isFile()?r.fulfill({body:fs.readFileSync(f),contentType:{'.html':'text/html','.css':'text/css','.svg':'image/svg+xml'}[path.extname(f)]||'application/javascript'}):r.fulfill({status:404,body:''});});
  await p.goto('https://houzyhome.com/portal/staff.html');await p.waitForFunction(()=>typeof openDetail==='function');await p.waitForTimeout(1200);return p;};
 const box=p=>p.locator('#detail-content').innerText();
 let p=await open();
 await p.evaluate(()=>{__w.max=0;window.__t=performance.now();window.__p=openDetail('o1').then(()=>{window.__ms=performance.now()-__t;});});ok((await box(p)).includes('正在读取'),'马上有字，不是空白');
 await p.waitForFunction(()=>window.__ms);const ms=await p.evaluate(()=>__ms);ok((await box(p)).includes('T-1'),'HitPay 一直没回复也看得到单');ok(await p.evaluate(()=>__w.calls)===1,'后台有去核对 HitPay');ok(ms<900,'一起读，不排队：'+Math.round(ms));ok(await p.evaluate(()=>__w.max)>=10,'同时读');
 // 连点两张单，先点的慢回来也不能盖掉
 await p.evaluate(()=>{__w.delay={'order_items:o1':700};openDetail('o1');});await p.waitForTimeout(120);await p.evaluate(()=>openDetail('o2'));await p.waitForTimeout(1200);let t=await box(p);ok(t.includes('T-2')&&!t.includes('T-1'),'显示最后点的那张');
 // 读不到：说清楚、能重试
 for(const k of ['orders','order_items','order_payments']){await p.evaluate(k=>{__w.delay={};__w.fail={[k]:1};delete document.getElementById('detail-content').dataset.order;return openDetail('o1');},k);t=await box(p);ok(t.includes({orders:'订单',order_items:'商品',order_payments:'收款'}[k]+'没有读到（E1）')&&!t.includes('T-1'),k+' 读不到不能显示半张单');}
 await p.evaluate(()=>{__w.fail={};});await p.locator('[data-detail-retry]').click();await p.waitForFunction(()=>document.getElementById('detail-content').innerText.includes('T-1'));ok(!(await box(p)).includes('没有读到'),'重试成功');
 // 太慢：10 秒后给重试，慢慢读完照样显示
 await p.evaluate(()=>{__w.delay={'orders:o2':11200};openDetail('o2');});await p.waitForTimeout(10300);ok((await box(p)).includes('还在读取')&&await p.locator('[data-detail-retry]').count()===1,'太慢有提示');await p.waitForFunction(()=>document.getElementById('detail-content').innerText.includes('T-2'));ok(await p.locator('[data-detail-msg]').count()===0,'读完提示消失');ok(!p.errs.length,p.errs.join());
 // 附属资料一直不回来：8 秒后照样看到订单，并写明哪一项没读到；没开通的功能不提示
 p=await open();await p.evaluate(()=>{__w.dead='factory_link_list';__w.bad={order_follow_info:'PGRST202',drawing_get_for_order:'E9'};openDetail('o1');});await p.locator('[data-detail-missed]').waitFor({timeout:9500});t=await box(p);ok(t.includes('T-1')&&t.includes('图纸、工厂进度')&&!t.includes('跟单、')&&t.includes('不代表没有'),'先显示订单，写明没读到什么');
 // HitPay 有变化才刷新，而且只刷新一次；正在填写不刷新
 p=await open();await p.evaluate(()=>{__w.hit='ok';window.__o=0;const f=_loadDetail;_loadDetail=(...a)=>{__o++;return f(...a);};return openDetail('o1');});await p.waitForTimeout(900);ok(await p.evaluate(()=>__o)===2&&await p.evaluate(()=>__w.calls)===1,'刷新一次，不会一直转');
 await p.evaluate(()=>{__w.delay={hit:300};const i=document.createElement('input');document.body.append(i);window.__o=0;return openDetail('o2').then(()=>i.focus());});await p.waitForTimeout(800);ok(await p.evaluate(()=>__o)===1,'正在填写不刷新');
 // 2026-12-28：错误编号 300 被 Chrome 一直存着，修好后那张单还是打不开。用真的浏览器请求验证
 {const src=fs.readFileSync(path.join(root,'portal/staff.html'),'utf8');const f=src.match(/global: \{ fetch: (\(url, opt\) => .*?\)) \} \}\);/)?.[1];ok(f&&/suppliers!orders_supplier_id_fkey\(name,phone\)/.test(src),'读取方式写清楚是哪一种对应关系');
  let hits=0;const srv=require('http').createServer((q,r)=>{if(!q.url.startsWith('/api')){r.end('x');return;}hits++;r.writeHead(hits===1?300:200,{'content-type':'text/plain'});r.end(hits===1?'bad':'good');});await new Promise(r=>srv.listen(0,r));
  const pg=await (await b.newContext()).newPage();await pg.goto('http://127.0.0.1:'+srv.address().port);const get=()=>pg.evaluate(f=>eval(f)('/api',{headers:{apikey:'k'}}).then(r=>r.text()),f);ok(await get()==='bad'&&await get()==='good','修好后再打开就读到新的');srv.close();}
 console.log(`order open browser: ${n} checks passed`);}finally{await b.close();}})().catch(e=>{console.error(e);process.exit(1)});

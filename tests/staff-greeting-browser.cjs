// 首页问候：按马来西亚时间分时段、随机、不跳来跳去，五种语言都有。
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const out='output/playwright/staff-greeting';fs.mkdirSync(out,{recursive:true});
const stub=`(()=>{const calls=window.__calls=[];
const profile={id:'u1',name:'Amy',role:'store_manager',store_id:'s1',active:true,region:'JB'};
const rows=window.__rows={stores:[{id:'s1',name:'Austin',code:'001',active:true,region:'JB'}],
 products:[{id:'p1',sku:'HH-B01-0001',name:'熔岩白',unit:'片',category:'CZ',price:12},{id:'p2',sku:'HH-WJ-0002',name:'铰链',unit:'个',category:'WJ',price:null}],
 inventory:[{product_id:'p1',qty_on_hand:8,qty_reserved:3,unit_cost:5,cost_at:'2026-10-01T00:00:00Z'},{product_id:'p1',warehouse_id:'w3',qty_on_hand:2,qty_reserved:0,unit_cost:6,cost_at:null},{product_id:'p1',warehouse_id:'w2',qty_on_hand:0,qty_reserved:0,unit_cost:4,cost_at:'2026-11-20T00:00:00Z'},{product_id:'p2',qty_on_hand:0,qty_reserved:0,unit_cost:7}]};
function q(table){const eqs={};const f={select(){return f},eq(k,v){eqs[k]=v;return f},neq(){return f},in(){return f},is(){return f},gte(){return f},lte(){return f},lt(){return f},gt(){return f},not(){return f},or(){return f},ilike(){return f},order(){return f},limit(){return f},range(){return f},
 single(){f.s=1;return f},maybeSingle(){f.s=1;return f},insert(){return f},update(){return f},delete(){return f},upsert(){return f},
 then(ok,no){let data=(rows[table]||[]).filter(r=>Object.entries(eqs).every(([k,v])=>!(k in r)||r[k]===v));if(f.s)data=data[0]||null;return Promise.resolve({data,error:null,count:0}).then(ok,no);}};return f;}
window.supabase={createClient:()=>({auth:{getSession:async()=>({data:{session:{user:{id:'u1'}}}}),onAuthStateChange(){return {data:{subscription:{unsubscribe(){}}}}},signOut:async()=>({})},from:q,
 channel(){const c={on(){return c},subscribe(){return c}};return c},removeChannel(){},functions:{invoke:async()=>({data:null,error:null})},
 storage:{from:()=>({upload:async()=>({error:null}),getPublicUrl:()=>({data:{publicUrl:''}})})},
 rpc:async(name)=>{calls.push({rpc:name});if(name==='get_my_profile')return {data:profile,error:null};return {data:null,error:null};}})};})();`;
const server=http.createServer((q,s)=>{const p=path.join(process.cwd(),decodeURIComponent(new URL(q.url,'http://x').pathname));fs.readFile(p,(e,b)=>{if(e){s.writeHead(404);s.end();return;}s.writeHead(200,{'content-type':p.endsWith('.html')?'text/html; charset=utf-8':'application/javascript'});s.end(b);});});

(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));const base=`http://127.0.0.1:${server.address().port}`;
const browser=await chromium.launch({channel:'chrome',headless:true});const errors=[],dialogs=[];let checks=0;const ok=(v,m)=>{assert(v,m);checks++;};
try{
 const page=await browser.newPage({viewport:{width:390,height:900}});page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>{dialogs.push(d.message());d.accept();});
 await page.route('**/*',r=>{const u=new URL(r.request().url());if(u.hostname==='127.0.0.1')return r.continue();if(u.pathname.includes('supabase'))return r.fulfill({contentType:'application/javascript',body:stub});if(u.hostname==='cdn.tailwindcss.com')return r.fulfill({contentType:'application/javascript',body:'window.tailwind={}'});return r.abort();});
 await page.addInitScript(()=>{addEventListener('DOMContentLoaded',()=>{const st=document.createElement('style');st.textContent='.hidden{display:none!important}';document.head.append(st);});});
 await page.goto(base+'/portal/staff.html');await page.waitForFunction(()=>typeof goto==='function'&&window.__calls?.some(c=>c.rpc==='get_my_profile'));await page.waitForTimeout(500);

 const get=(h,lang='zh-CN',day=28)=>page.evaluate(([h,lang,day])=>StaffGreeting.get('Amy',lang,Date.UTC(2026,11,day,h-8,30)),[h,lang,day]);
 // 每个时段说对的话；半夜 0–5 点不能说「早上好」
 for(const [h,hi] of [[0,'夜深了'],[4,'夜深了'],[5,'早上好'],[8,'早上好'],[9,'上午好'],[11,'上午好'],[12,'中午好'],[14,'下午好'],[17,'下午好'],[18,'晚上好'],[21,'晚上好'],[22,'夜深了'],[23,'夜深了']]){const g=await get(h);ok(g.hi===hi+'，Amy',h+' 点：'+g.hi);}
 // 每句五种语言齐全，非中文里不混中文
 ok(await page.evaluate(()=>StaffGreeting.SLOTS.every(s=>s.say.length>=20&&[s.hi,...s.say].every(r=>r.length===5&&r.every(x=>x.trim())&&!r.slice(2).some(x=>/[\u4e00-\u9fff]/.test(x))))),'五种语言齐全');
 // 同一时段刷新数据不会换句子；换天会换，而且不和上次同一句
 await page.evaluate(()=>localStorage.removeItem('houzy-greet-seen'));const one=await get(10);for(let i=0;i<8;i++)ok((await get(10)).say===one.say,'同一时段不跳');
 const list=[];for(let d=1;d<=28;d++)list.push((await get(10,'zh-CN',d)).say);ok(new Set([one.say,...list.slice(0,19)]).size===20,'一轮 20 句看完才会重复');ok(list.every((x,i)=>!i||x!==list[i-1]),'不连着重复');
 // 页面上：名字按文字显示，切语言跟着换，不被自动翻译改掉
 const txt=id=>page.locator('#'+id).textContent();await page.evaluate(()=>{profile.name='<b>Amy</b>';goto('dashboard');});
 ok((await txt('dash-greet')).endsWith('，<b>Amy</b>'),await txt('dash-greet'));ok((await txt('dash-greet-say')).length>3,'有一句问候');
 const zh=await txt('dash-greet-say');await page.evaluate(()=>setLang('en'));await page.waitForTimeout(300);ok(!/[\u4e00-\u9fff]/.test(await txt('dash-greet')+await txt('dash-greet-say')),'英文界面没有中文');await page.evaluate(()=>setLang('zh-CN'));await page.waitForTimeout(300);ok(await txt('dash-greet-say')===zh,'切回来还是同一句');
 // AI 问候：今天写好的先用；别天的不用；坏格式不会弄坏页面；还没写就请后台写，不等它
 const ai=await page.evaluate(async()=>{const day=new Date(Date.now()+8*3600e3).toISOString().slice(0,10),h=new Date(Date.now()+8*3600e3).getUTCHours(),from=[22,18,14,12,9,5].find(x=>h>=x)||22,row=k=>[k+'简',k+'繁',k+'en',k+'ms',k+'th'];
  const src=await fetch('/portal/staff-greeting.js').then(r=>r.text()),wait=ms=>new Promise(r=>setTimeout(r,ms)),out={};
  const open=async(reply,delay=0)=>{const el=document.getElementById('dash-greet-say');el.textContent='';out.calls=[];(0,eval)(src);const s=()=>el.textContent;StaffGreeting.show('Amy',{rpc:async()=>{await wait(delay);if(reply instanceof Error)throw reply;return {data:reply,error:null};},functions:{invoke:async n=>{out.calls.push(n);return {};}}});const first=s();await wait(60);const mid=s();await wait(Math.max(0,delay?1400:0));return {first,mid,last:s(),calls:out.calls.slice()};};
  const clear=()=>['houzy-greet-pack','houzy-greet-seen'].forEach(k=>localStorage.removeItem(k));
  clear();const a=await open({day,lines:{[from]:[row('甲'),row('乙')]}});const b=await open(null),c=await open(null);
  clear();const old=await open({day:'2020-01-01',lines:{[from]:[row('旧')]}});
  clear();const make=await open({day,lines:null,make:true});clear();const bad=await open({day,lines:{[from]:[['只有一种'],null,3]}});clear();const err=await open(new Error('x'));clear();const slow=await open({day,lines:{[from]:[row('慢')]}},3000);return {a,b,c,old,make,bad,err,slow};});
 ok(/^[甲乙]简$/.test(ai.a.mid)&&ai.a.first.trim()==='','AI 的先用，等的时候不会先闪一句别的 '+JSON.stringify(ai.a));ok([ai.a.mid,ai.b.mid].sort().join()==='乙简,甲简','下次打开换另一句，不用再问');ok(!/^[甲乙]简$/.test(ai.c.mid)&&ai.c.mid.length>4,'AI 的看完接着用备用的');
 for(const k of ['old','make','bad','err'])ok(ai[k].mid.trim().length>4&&!/简$/.test(ai[k].mid),k+' 照样有问候 '+ai[k].mid);ok(ai.make.calls.join()==='staff-greeting'&&!ai.a.calls.length,'没写才请后台写');ok(ai.slow.last.trim().length>4&&ai.slow.last!=='慢简','等太久就先用备用的');
 await page.evaluate(()=>{profile.name='Amy';renderDashboard();});
 ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'手机不会左右滑');await page.screenshot({path:out+'/home.png'});
 ok(errors.length===0,errors.join());console.log('PASS '+checks+' staff greeting checks');
}finally{await browser.close();server.close();}})().catch(e=>{console.error(e);process.exit(1);});

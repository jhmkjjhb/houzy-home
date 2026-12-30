// 草稿订单也能加商品：店长以上在草稿（含转草稿暂停付款）里看得到「＋ 补录商品明细」，和改/删商品同一权限；
// 补录后草稿金额按全部商品重算（加负数优惠行会往下调），正式订单仍只往上调。
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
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
 const page=await browser.newPage({viewport:{width:1280,height:1000}});page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>{dialogs.push(d.message());d.accept();});
 await page.route('**/*',r=>{const u=new URL(r.request().url());if(u.hostname==='127.0.0.1')return r.continue();if(u.pathname.includes('supabase'))return r.fulfill({contentType:'application/javascript',body:stub});if(u.hostname==='cdn.tailwindcss.com')return r.fulfill({contentType:'application/javascript',body:'window.tailwind={}'});return r.abort();});
 await page.addInitScript(()=>{addEventListener('DOMContentLoaded',()=>{const st=document.createElement('style');st.textContent='.hidden{display:none!important}';document.head.append(st);});});
 await page.goto(base+'/portal/staff.html');await page.waitForFunction(()=>typeof goto==='function'&&window.__calls?.some(c=>c.rpc==='get_my_profile'));await page.waitForTimeout(500);
 const items=[{id:'i1',product_name:'岛台',quantity:6,unit:'尺',unit_price:500,total_price:3000,fulfillment_type:'custom'}];
 const has=o=>page.evaluate(o=>renderItemsCard([{id:'i1',product_name:'岛台',quantity:6,unit:'尺',unit_price:500,total_price:3000,fulfillment_type:'custom'}],o,[]).includes('补录商品明细'),o);
 ok(await has({id:'o1',status:'draft',draft_pending:false,currency:'MYR'}),'店长在草稿订单里有「补录商品明细」');
 ok(await has({id:'o1',status:'pending_payment',draft_pending:true,currency:'MYR'}),'转草稿暂停付款的订单也有');
 ok(await has({id:'o1',status:'paid',draft_pending:false,currency:'MYR'}),'正式订单照旧有');
 await page.evaluate(()=>{profile.role='staff';});
 ok(!(await has({id:'o1',status:'draft',draft_pending:false,currency:'MYR'})),'店员在草稿里改不了商品，也不给加');
 await page.evaluate(()=>{profile.role='store_manager';});
 // 金额：模拟订单表，草稿加一行负数优惠后金额往下调；正式订单不往下调
 const amt=await page.evaluate(async()=>{const out={};
  for(const st of ['draft','paid']){let order={amount:3000,install_fee:0,designer_discount_pct:0,order_discount_amount:0,payment_status:st==='paid'?'paid':'unpaid',status:st,draft_pending:false};
   const all=[{total_price:3000}];
   sb.from=(t=>{const f={_t:t,select(){return f},eq(){return f},single(){f.s=1;return f},insert(r){all.push(...r.map(x=>({total_price:x.total_price})));return f},update(u){Object.assign(order,u);return f},
    then(ok){return Promise.resolve({data:t==="orders"?order:all,error:null}).then(ok)}};return f});
   // 草稿由数据库 order_draft_items 整笔存（order-draft-items-db.mjs 验真的规则），这里照它的算法回
   sb.rpc=async(f,a)=>{if(f==='order_draft_items'){a.p_add.forEach(x=>all.push({total_price:x.quantity*x.unit_price}));order.amount=all.reduce((s,x)=>s+x.total_price,0);return {data:{amount:order.amount},error:null};}return {data:null,error:null};};
   openAddItemsPanel('o1','MYR');

   document.querySelectorAll('#add-items-list input').forEach(i=>{if(/name/.test(i.id))i.value='优惠';if(/qty/.test(i.id))i.value='1';if(/price/.test(i.id))i.value='-500';});
   window.openDetail=()=>{};await saveAddedItems();out[st]=order.amount;}
  return out;});
 ok(amt.draft===2500,'草稿加负数优惠行后金额降到 2500，实际 '+amt.draft);
 ok(amt.paid===3000,'正式订单补录不往下调，实际 '+amt.paid);
 // 收款后补录 6000：后面三期各加 2000，和付款链接的金额（order-addon-spread-db.mjs）一样
 const panel=await page.evaluate(()=>{const o={id:'o1',status:'paid',payment_status:'partial',currency:'MYR',amount:45000.30,installments:4,pay_splits:[20,30,30,20],pay_stages:[null,'before_ship','on_arrival','on_completion']};
  const pays=[{seq:1,pct:20,amount:7800.06,method:'transfer',paid_at:'2026-12-23T00:00:00Z'}];const read=x=>{const d=document.createElement('div');d.innerHTML=renderPaymentPanel(x,pays);return d.textContent.replace(/\s+/g,' ');};
  return {spread:read({...o,pay_adjust:[0,2000,2000,2000]}),plain:read(o)};});
 ok((panel.spread.match(/应收 RM 13,700\.09/g)||[]).length===2&&panel.spread.includes('应收 RM 9,800.06')&&panel.spread.includes('RM 7,800.06'),'每期各加 2000：'+panel.spread);
 ok((panel.spread.match(/含补录加的 RM 2,000\.00/g)||[]).length===3,'每期写明含补录加的 2000');
 ok(panel.plain.includes('应收 RM 13,500.09')&&!panel.plain.includes('含补录'),'没分摊的旧单照旧');
 // 收齐后补录：多一期「补录款」，收了才算结清；完成的单不能再加钱
 const ex=await page.evaluate(async()=>{const o={id:'o1',status:'paid',payment_status:'partial',currency:'MYR',amount:16000,installments:3,pay_splits:[50,50,0],pay_stages:[null,'before_ship','before_ship'],pay_adjust:[0,0,6000]};
  const pays=[1,2].map(seq=>({seq,pct:50,amount:5000,method:'transfer',paid_at:'2026-12-23T00:00:00Z'}));const d=document.createElement('div');d.innerHTML=renderPaymentPanel(o,pays);
  const out={text:d.textContent.replace(/\s+/g,' '),stage:!!d.querySelector('#pay-stage-3'),term:d.querySelector('#pay-term-3')?.textContent,status:[]};
  for(const list of [pays,[...pays,{seq:3,pct:0,amount:6000,method:'cash'}],[...pays,{seq:3,pct:0,amount:6000,method:'transfer'}]]){let up;
   sb.from=(t=>{const f={select(){return f},eq(){return f},single(){return f},update(u){up=u;return f},then(ok){return Promise.resolve({data:t==='orders'?(up?[{id:'o1'}]:o):list,error:null}).then(ok)}};return f});await _recalcPaymentStatus('o1');out.status.push(up.payment_status);}
  let saved=0;sb.from=(t=>{const f={select(){return f},eq(){return f},single(){return f},insert(){saved++;return f},update(){saved++;return f},then(ok){return Promise.resolve({data:t==='orders'?{amount:1000,status:'after_sales',payment_status:'paid'}:[{total_price:1000}],error:null}).then(ok)}};return f});
  openAddItemsPanel('o1','MYR');document.querySelectorAll('#add-items-list input').forEach(i=>{if(/name/.test(i.id))i.value='加购';if(/qty/.test(i.id))i.value='1';if(/price/.test(i.id))i.value='300';});await saveAddedItems();out.saved=saved;return out;});
 ok(ex.term==='补录款'&&ex.text.includes('应收 RM 6,000.00')&&ex.text.includes('发货前要先收补录款')&&!ex.text.includes('· 0%'),'付款进度显示补录款：'+ex.text);
 ok(!ex.stage,'补录款的收款时间由系统定，不显示选单');
 ok(ex.status.join()==='partial,partial,paid','没收或现金没核对都是部分付款，收了才结清：'+ex.status);
 ok(ex.saved===0&&dialogs.at(-1).includes('补件单'),'已完成的单不保存，提示开补件单');
 ok(!errors.length,'no page errors: '+errors.join(' | '));
 console.log('order draft add items: '+checks+' checks passed');
}finally{await browser.close();server.close();}})().catch(e=>{console.error(e);process.exit(1);});

// (stub copied from order-item-stock-browser)
// 开单选产品：开单页每次打开都重新读产品档案（仓库后来新建的产品要搜得到）；
// 商品价目的成本是最新一批入库价（不是任意一条、也不是最低价）；选中后显示实时可用库存；没定零售价的不能拿成本价顶替（否则会按进货价卖出去），只提示手填。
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
 await page.evaluate(()=>goto('create'));await page.waitForTimeout(300);
 await page.evaluate(()=>{document.getElementById('items-list').innerHTML='';itemRowCount=0;addBundle('橱柜');});
 const secs=await page.$$eval('#items-list select[id^="item-section-"]',s=>s.map(x=>x.value));
 ok(secs.includes('橱柜·冰箱柜')&&secs.indexOf('橱柜·冰箱柜')===secs.indexOf('橱柜·吊柜')+1,'cabinet bundle now includes 冰箱柜 right after 吊柜: '+secs.join(','));
 const fid=await page.evaluate(()=>[...document.querySelectorAll('select[id^="item-section-"]')].find(s=>s.value==='橱柜·冰箱柜').id.split('-').pop());
 ok(await page.inputValue(`#item-unit-${fid}`)==='套','fridge cabinet defaults to 套');
 ok(await page.locator(`#item-more-${fid}`).isHidden()&&await page.locator(`#item-qty-${fid}`).isVisible()&&await page.locator(`#item-price-${fid}`).isVisible()&&await page.locator(`#item-type-${fid}`).isHidden()&&await page.locator(`#item-name-${fid}`).isHidden(),'set rows show only qty/unit/price; module, type, name tucked under 更多');
 ok(await page.inputValue(`#item-qty-${fid}`)===''&&(await page.evaluate(()=>getItemRows())).length===0,'set rows start with empty qty and empty ones are not put on the order');
 await page.click(`.item-row[data-row-id="${fid}"] button:has-text("更多")`);ok(await page.locator(`#item-type-${fid}`).isVisible(),'更多 opens the extra fields');
 await page.fill(`#item-qty-${fid}`,'1');
 ok(/还没点/.test(await page.textContent('#item-save-count')),'header shows how many items are not saved yet');
 // 没填单价不能保存
 await page.fill(`#item-price-${fid}`,'');await page.click(`.item-row[data-row-id="${fid}"] button:has-text("保存这一项")`);
 ok(dialogs.some(m=>/还没填好：.*单价/.test(m))&&await page.locator(`#item-body-${fid}`).isVisible(),'a row missing its price is not saved');
 await page.fill(`#item-qty-${fid}`,'1');await page.fill(`#item-price-${fid}`,'2800');await page.click(`.item-row[data-row-id="${fid}"] button:has-text("保存这一项")`);
 ok(await page.locator(`#item-body-${fid}`).isHidden()&&await page.locator(`#item-summary-${fid}`).isVisible(),'saved row folds into a one-line summary');
 const sum=await page.textContent(`#item-summary-${fid}`);ok(sum.includes('橱柜·冰箱柜')&&sum.includes('RM 2,800.00'),'summary shows module and amount: '+sum.replace(/\s+/g,' '));
 ok(await page.locator(`.item-row[data-row-id="${fid}"]`).evaluate(r=>r.classList.contains('item-done')&&getComputedStyle(r).backgroundColor==='rgb(238, 246, 240)'),'saved row turns light green');
 ok(/已保存 1/.test(await page.textContent('#item-save-count')),'header counts saved items');
 const rows=await page.evaluate(()=>getItemRows());ok(rows.length===1,'only the filled set row goes on the order');const fr=rows.find(r=>r.section==='橱柜·冰箱柜')||rows.find(r=>Number(r.unit_price)===2800);
 ok(fr&&Number(fr.unit_price)===2800&&Number(fr.quantity)===1,'a folded row is still read when the order is created');
 await page.click(`#item-summary-${fid} button`);ok(await page.locator(`#item-body-${fid}`).isVisible()&&!(await page.locator(`.item-row[data-row-id="${fid}"]`).evaluate(r=>r.classList.contains('item-done'))),'修改 opens it again');
 // 单位换算：2 延米 × RM1,800 → 尺，小计不变（橱柜整套 12-06 起默认呎，这里先切回延米）
 const bid=await page.evaluate(()=>[...document.querySelectorAll('select[id^="item-section-"]')].find(s=>s.value==='橱柜·地柜').id.split('-').pop());
 await page.selectOption(`#item-unit-${bid}`,'延米');await page.fill(`#item-qty-${bid}`,'2');await page.fill(`#item-price-${bid}`,'1800');await page.evaluate(i=>calcItemRow(i),bid);
 await page.selectOption(`#item-unit-${bid}`,'尺');
 ok(await page.inputValue(`#item-qty-${bid}`)==='6.56'&&await page.inputValue(`#item-price-${bid}`)==='548.64','延米 → 呎 converts qty and price (2 m = 6.56 ft, RM1800/m = RM548.64/ft)');
 ok(Math.abs(parseFloat(await page.inputValue(`#item-sub-${bid}`).then(v=>v.replace(/,/g,'')))-3600)<1,'subtotal stays about the same after conversion');
 ok(/6\.56/.test(await page.textContent(`#item-unit-hint-${bid}`)),'shows the conversion under the unit');
 await page.selectOption(`#item-unit-${bid}`,'套');
ok(await page.inputValue(`#item-qty-${bid}`)==='6.56','switching to an unrelated unit (套) does not convert');
 // 记住单价：冰箱柜填过 2800，再带一次整套自动填上
 await page.evaluate(()=>{document.getElementById('items-list').innerHTML='';itemRowCount=0;addBundle('橱柜');});
 const fid2=await page.evaluate(()=>[...document.querySelectorAll('select[id^="item-section-"]')].find(s=>s.value==='橱柜·冰箱柜').id.split('-').pop());
 ok(await page.inputValue(`#item-price-${fid2}`)==='2800','next time the set remembers last price for 冰箱柜');
 // 单个商品：默认数量 1，名称可见
 await page.evaluate(()=>addItemRow());const sid=await page.evaluate(()=>itemRowCount);
 ok(await page.locator(`#item-name-${sid}`).isVisible()&&await page.inputValue(`#item-qty-${sid}`)==='1'&&await page.locator(`#item-section-${sid}`).isHidden(),'single item shows name, qty 1, price; extras hidden');
 await page.screenshot({path:'/private/tmp/claude-501/s/989106501952/scratchpad/item-rows.png',fullPage:false});
 ok(!errors.length,'no page errors: '+errors.join(' | '));
 console.log('order item save: '+checks+' checks passed');
}finally{await browser.close();server.close();}})().catch(e=>{console.error(e);process.exit(1);});

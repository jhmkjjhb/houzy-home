// 为什么：老板用手机补录，单位里没有「尺」，也没有开单的模块、门窗宽高、型号、说明，还要把上面的商品重打一遍（2026-12-30）。
// 补录和开单要用同一份选项；上面的商品勾了就能复制下来改；订单里原来的单位（门窗的 m²）不能一打开就变成「尺」。
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright'),assert=require('node:assert/strict'),fs=require('fs'),path=require('path'),root=path.join(__dirname,'..');let n=0;const ok=(c,m)=>{assert(c,m);n++;};
const stub=({role,old,status})=>{const calls=window.__calls=[];const cols=old?{}:{product_model:null,customer_note:null,uom:null,section:null};
 const mk=(id,name,extra)=>({id,order_id:'o1',product_name:name,quantity:2,unit:'套',unit_price:100,total_price:200,product_type:'QT',fulfillment_type:'custom',item_status:'pending',sort_order:0,...cols,...extra});
 const T=window.__T={orders:[{id:'o1',order_no:'T-1',status:status||'draft',amount:4470,install_fee:0,designer_discount_pct:0,order_discount_amount:0,payment_status:'unpaid',currency:'MYR',store_id:'s1',created_at:'2026-12-22T00:00:00Z',customers:{name:'测试客户',phone:'60123456789'},stores:{name:'A',code:'1'}}],
  order_items:[mk('a','测试折叠门 3\'6" <样>',{unit:'m²',...(old?{}:{uom:'m²',section:'铝合金门窗',product_model:'HZ-D01',customer_note:'测试说明'}),product_type:'MZ',quantity:3,unit_price:1000,total_price:3000,model_spec:'位置:客厅 | 1500×2000mm',supplier_id:'f1',item_status:'accepted',sort_order:1000}),mk('b','测试踢脚线',{unit:'延尺',quantity:10,unit_price:12,total_price:120}),mk('c','测试地柜',{unit:'延米',quantity:1,unit_price:1350,total_price:1350,sort_order:1})],
  stores:[{id:'s1',name:'A',active:true}],products:[{id:'p1',sku:'HH-B01-0001',name:'测试瓷砖',unit:'片',category:'DB',price:12}],inventory:[{product_id:'p1',qty_on_hand:8,qty_reserved:3,unit_cost:5}]};
 const q=t=>{const e={};let up,one,ins;const f=new Proxy({},{get:(_,k)=>k==='then'?(a,b)=>{let d=(T[t]||[]).filter(r=>Object.entries(e).every(([k,v])=>!(k in r)||r[k]===v));if(ins){calls.push([t,'insert',ins]);(T[t]=T[t]||[]).push(...[].concat(ins).map((r,i)=>({id:'new'+i+calls.length,...r})));}if(up){calls.push([t,e.id,up]);d.forEach(r=>Object.assign(r,up));}return Promise.resolve({data:one?d[0]||null:structuredClone(d),error:null,count:0}).then(a,b);}:k==='eq'?(k,v)=>{e[k]=v;return f;}:k==='insert'?v=>{ins=v;return f;}:k==='update'?v=>{up=v;return f;}:k==='single'||k==='maybeSingle'?()=>{one=1;return f;}:()=>f});return f;};
 const ch={on:()=>ch,subscribe:()=>ch};
 window.supabase={createClient:()=>({auth:{getSession:async()=>({data:{session:{user:{id:'u1'}}}}),onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})},from:q,channel:()=>ch,removeChannel(){},functions:{invoke:async()=>({data:null})},storage:{from:()=>({getPublicUrl:()=>({data:{publicUrl:''}})})},
  rpc:async(f,a)=>{if(f==='get_my_profile')return {data:{id:'u1',name:'Amy',role,store_id:'s1',active:true}};if(f==='cost_check_lines')return {data:{under:a.p_lines.filter(l=>l.name==='测试瓷砖'&&l.price<5).length},error:null};if(f==='order_draft_items'){if(window.__fail){const m=window.__fail;if(m==='throw')throw new TypeError('Failed to fetch');return {data:null,error:m};}calls.push(['draft_items',a]);const o=T.orders[0],D=T.order_items;(a.p_add||[]).forEach((r,i)=>D.push({id:'d'+calls.length+i,order_id:'o1',...r,total_price:Math.round(r.quantity*r.unit_price*100)/100}));(a.p_update||[]).forEach(u=>Object.assign(D.find(r=>r.id===u.id),u));if(a.p_delete)T.order_items=D.filter(r=>!a.p_delete.includes(r.id));o.amount=T.order_items.reduce((s,r)=>s+r.total_price,0)-o.order_discount_amount;return {data:{amount:o.amount,check_tax:false},error:null};}return {data:null,error:null};}})};};
const serve=(p,body)=>p.route('**/*',r=>{const u=new URL(r.request().url());if(u.pathname.includes('supabase')&&u.pathname.endsWith('.js'))return r.fulfill({contentType:'application/javascript',body});if(u.hostname!=='houzyhome.com')return r.abort();const f=path.join(root,decodeURIComponent(u.pathname));return fs.existsSync(f)&&fs.statSync(f).isFile()?r.fulfill({body:fs.readFileSync(f),contentType:{'.html':'text/html','.js':'application/javascript','.css':'text/css'}[path.extname(f)]||'text/plain'}):r.fulfill({status:404,body:''});});
(async()=>{const b=await chromium.launch({channel:'chrome',headless:true});try{
 const staff=async cfg=>{const p=await (await b.newContext({viewport:{width:390,height:844}})).newPage();p.dlg=[];p.errs=[];p.on('pageerror',e=>p.errs.push(e.message));p.on('dialog',d=>{p.dlg.push(d.message());d.accept();});await serve(p,`(${stub})(${JSON.stringify(cfg)})`);
  await p.goto('https://houzyhome.com/portal/staff.html');await p.waitForFunction(()=>typeof openDetail==='function');await p.waitForTimeout(700);await p.evaluate(()=>openDetail('o1'));await p.waitForSelector('[data-label="货品名称"]',{state:'attached',timeout:8000});return p;};
 const p=await staff({role:'store_manager'});
 const opts=s=>p.$$eval(s+' option',o=>o.map(x=>x.value+'|'+x.textContent));
 // 1. 选项一样
 const id0=await p.evaluate(()=>{goto('create');document.getElementById('items-list').innerHTML='';addItemRow();return itemRowCount;});
 const create={};for(const k of ['unit','type','section'])create[k]=await opts(`#item-${k}-${id0}`);
 await p.evaluate(()=>openDetail('o1'));await p.waitForSelector('[data-label="货品名称"]');
 await p.evaluate(()=>openAddItemsPanel('o1','MYR'));await p.waitForTimeout(100);
 const id=await p.evaluate(()=>itemRowCount);
 for(const k of ['unit','type','section'])assert.deepEqual(await opts(`#item-${k}-${id}`),create[k],k+' 和开单一样'),n++;
 ok(create.unit.length===12&&create.unit.some(x=>x.startsWith('尺|'))&&create.unit.some(x=>x.startsWith('平方尺|')),'单位齐：'+create.unit);
 ok((await opts('[data-item-id="c"][data-field="unit"]')).join()===create.unit.join(),'订单里改商品的单位也一样');
 assert.deepEqual(await opts(`#item-model-${id}`),await opts('[data-item-id="c"][data-field="product_model"]'));n++;
 ok(await p.isVisible(`#item-spec-${id}`)&&await p.isVisible(`#item-section-${id}`)&&await p.isVisible(`#item-ft-stock-${id}`)&&await p.isVisible(`#item-note-${id}`),'规格、模块、定制/现货、说明直接看得到');
 // 2. 旧单位不变成第一个
 ok(await p.inputValue('[data-item-id="a"][data-field="unit"]')==='m²'&&await p.inputValue('[data-item-id="b"][data-field="unit"]')==='延尺'&&await p.inputValue('[data-item-id="c"][data-field="unit"]')==='延米','订单原来的单位照旧选中');
 // 3. 规格自动算面积；尺换米
 await p.fill(`#item-name-${id}`,'测试玻璃');await p.selectOption(`#item-unit-${id}`,'平方尺');await p.fill(`#item-spec-${id}`,'450 × 555 mm');await p.fill(`#item-price-${id}`,'100');
 ok(await p.inputValue(`#item-qty-${id}`)==='2.69'&&/269\.00/.test(await p.textContent('#add-items-total')),'尺寸自动算平方，合计跟着变');
 // 4. 复制两件：一件门窗（m²、MZ、型号、说明），一件延尺
 await p.click('.aic-open');ok((await p.$$eval('.aic-list b',x=>x.map(y=>y.textContent))).join('|')==='测试折叠门 3\'6" <样>|测试踢脚线|测试地柜','上面的商品全部列出来');
 await p.evaluate(()=>{const c=[...document.querySelectorAll('.aic-list input')];c[0].click();c[1].click();});
 ok(/复制选中的 2 项/.test(await p.textContent('#aic-go')),'写出选了几项');await p.click('#aic-go');
 const ids=await p.$$eval('#add-items-list .item-row',r=>r.map(x=>x.dataset.rowId));ok(ids.length===3,'已填的那行保留，再加两行');
 const v=(k,i)=>p.inputValue(`#item-${k}-${i}`),A=ids[1];
 ok(await v('name',A)==='测试折叠门 3\'6" <样>'&&await v('unit',A)==='m²'&&await v('qty',A)==='3'&&await v('price',A)==='1000'&&await v('type',A)==='MZ'&&await v('section',A)==='铝合金门窗'&&await v('spec',A)==='位置:客厅 | 1500×2000mm'&&await v('model',A)==='HZ-D01'&&await v('note',A)==='测试说明','整件资料都复制下来');
 ok(await v('unit',ids[2])==='延尺','旧单位也带得过来');
 await p.fill(`#item-name-${A}`,'测试推拉门');ok(await v('type',A)==='MZ','改名称不会把类型猜成别的');
 await p.selectOption(`#item-unit-${A}`,'平方尺');ok(await v('qty',A)==='32.29'&&await v('price',A)==='92.9','m² 换平方尺，数量和单价一起换算');await p.selectOption(`#item-unit-${A}`,'平方米');await p.fill(`#item-qty-${A}`,'3');await p.fill(`#item-price-${A}`,'1000');
 // 5. 门窗：宽 × 高
 await p.evaluate(()=>addToOrder('window'));const w=await p.evaluate(()=>document.querySelector('#add-windows-list .window-row').dataset.winId);
 for(const [k,x] of [['series','测试窗'],['w','2000'],['h','1500'],['price','500']])await p.fill(`#win-${k}-${w}`,x);
 ok(/4,889\.00/.test(await p.textContent('#add-items-total')),'合计 = 269 + 3000 + 120 + 1500：'+await p.textContent('#add-items-total'));
 // 6. 整套橱柜：没填数量的不存；柜体优惠自动算
 await p.evaluate(()=>addToOrder('橱柜'));const cab=await p.evaluate(()=>document.querySelector('#add-items-list [data-cab-body="1"]').dataset.rowId);await p.fill(`#item-price-${cab}`,'100');await p.fill(`#item-qty-${cab}`,'10');
 ok(/5,589\.00/.test(await p.textContent('#add-items-total')),'地柜 1000 减 30%：'+await p.textContent('#add-items-total'));
 ok((await p.evaluate(()=>getItemRows().length))===0||(await p.evaluate(()=>getItemRows().every(r=>!/测试推拉门/.test(r.product_name)))),'补录的行不会混进开单页');
 // 7. 存：单位、uom、排序、供应商不带
 const live=await p.evaluate(()=>itemRowCount);await p.evaluate(()=>saveAddedItems());await p.waitForTimeout(400);
 const calls=await p.evaluate(()=>window.__calls),ins=calls.find(c=>c[0]==='draft_items')[1].p_add;ok(!calls.some(c=>c[1]==='insert'&&c[0]==='order_items')&&!calls.some(c=>c[0]==='orders'&&c[2].amount),'草稿不直接写商品和金额（数据库会挡），整笔交给 order_draft_items');
 ok(ins.length===6,'只存填了数量的：'+ins.map(x=>x.product_name));ok(ins.every((r,i)=>!('order_id' in r)&&r.sort_order===1001+i&&r.uom===r.unit&&!('supplier_id' in r)&&!('item_status' in r)),'排在后面、uom 一致、没有带供应商和状态');
 ok(ins[1].unit==='平方米'&&ins[1].product_type==='MZ'&&ins[1].product_model==='HZ-D01'&&ins[1].customer_note==='测试说明'&&ins[3].product_name==='铝合金地柜，不含台面'&&ins[4].quantity*ins[4].unit_price===-300&&ins[5].unit==='m²'&&ins[5].quantity===3,'内容对：'+JSON.stringify(ins));
 ok(new Set(ins.map(r=>Object.keys(r).sort().join())).size===1,'每行格子一样，数据库才收');
 const am=await p.evaluate(()=>__T.orders[0].amount);ok(am===4470+5589,'订单金额 '+am);
 // 8. 再开一次还能存；没填名称、数量 0 会提醒；尺照存
 await p.waitForSelector('[data-label="货品名称"]');await p.evaluate(()=>openAddItemsPanel('o1','MYR'));ok(await p.evaluate(()=>!document.getElementById('add-items-save-btn').disabled&&document.querySelectorAll('#add-items-list .item-row').length===1),'第二次打开是干净的，保存键可按');
 const id2=await p.evaluate(()=>itemRowCount);await p.fill(`#item-price-${id2}`,'5');await p.evaluate(()=>saveAddedItems());ok(/名称/.test(p.dlg.at(-1)),'没名称会提醒');
 await p.fill(`#item-name-${id2}`,'测试线条');await p.fill(`#item-qty-${id2}`,'0');await p.evaluate(()=>saveAddedItems());ok(/数量/.test(p.dlg.at(-1)),'数量 0 会提醒');
 await p.fill(`#item-qty-${id2}`,'6.5');await p.selectOption(`#item-unit-${id2}`,'尺');
 for(const [f,re] of [[{message:'数据库不给存'},/保存失败：数据库不给存/],[{code:'PGRST202',message:'x'},/确认正式订单/],['throw',/网络断了/]]){await p.evaluate(f=>{window.__fail=f;return saveAddedItems();},f);ok(re.test(p.dlg.at(-1)),'提示：'+p.dlg.at(-1));ok(await p.evaluate(()=>{const b=document.getElementById('add-items-save-btn');return !b.disabled&&b.textContent==='保存'&&!document.getElementById('add-items-modal').classList.contains('hidden');})&&await p.inputValue(`#item-name-${id2}`)==='测试线条','存不了：按钮还原，内容还在');}
 await p.evaluate(()=>{window.__fail=null;return saveAddedItems();});await p.waitForTimeout(400);
 const c2=(await p.evaluate(()=>window.__calls)).filter(c=>c[0]==='draft_items').at(-1)[1].p_add;ok(c2.length===1&&c2[0].unit==='尺'&&c2[0].uom==='尺'&&c2[0].quantity*c2[0].unit_price===32.5&&c2[0].sort_order===1007,'尺存得进去：'+JSON.stringify(c2));
 const pdf=await p.evaluate(()=>HouzyOrderPDF.render(__T.orders[0],__T.order_items,[],{legalName:'T'}));ok(/6\.5 尺/.test(pdf)&&/3 m²/.test(pdf),'PDF 有尺和 m²');
 // 9. 订单里什么都没改就保存：单位不变，uom 不碰；改了单位两格一起改
 await p.waitForSelector('[data-item-id="a"][data-field="unit"]');await p.selectOption('[data-item-id="c"][data-field="unit"]','尺');await p.evaluate(()=>{window.__calls.length=0;return saveEditedOrderItems('o1');});await p.waitForTimeout(300);
 const up=Object.fromEntries((await p.evaluate(()=>window.__calls)).find(c=>c[0]==='draft_items')[1].p_update.map(u=>[u.id,u]));ok(up.a.unit==='m²'&&!('uom' in up.a)&&up.b.unit==='延尺'&&up.c.unit==='尺'&&up.c.uom==='尺','保存修改：'+JSON.stringify(up));
 await p.waitForSelector('[data-item-id="b"][data-field="unit"]');await p.evaluate(()=>deleteOrderItem('o1','b'));ok((await p.evaluate(()=>window.__calls)).some(c=>c[0]==='draft_items'&&c[1].p_delete?.[0]==='b')&&await p.evaluate(()=>!__T.order_items.some(r=>r.id==='b')),'草稿删商品也走同一条');
 // 正式待付款单、有优惠的，照旧直接存
 const f1=await staff({role:'store_manager',status:'pending_payment'});await f1.evaluate(()=>{__T.orders[0].order_discount_amount=100;__T.orders[0].amount=4370;openAddItemsPanel('o1','MYR');});const fid=await f1.evaluate(()=>itemRowCount);await f1.fill(`#item-name-${fid}`,'测试加购');await f1.fill(`#item-price-${fid}`,'500');await f1.evaluate(()=>saveAddedItems());await f1.waitForTimeout(200);
 const fc=await f1.evaluate(()=>window.__calls);ok(fc.some(c=>c[0]==='order_items'&&c[1]==='insert')&&fc.find(c=>c[0]==='orders'&&c[2].amount)[2].amount===4870&&!fc.some(c=>c[0]==='draft_items'),'正式单：4370+500，优惠还在');
 ok(!p.errs.length,p.errs.join());ok(!f1.errs.length,f1.errs.join());
 // 10. 店员：低过成本要店长；数据库还没有型号两格的旧情况照样能用
 const s=await staff({role:'staff',old:true,status:'paid'});await s.evaluate(()=>openAddItemsPanel('o1','MYR'));await s.waitForTimeout(100);const sid=await s.evaluate(()=>itemRowCount);
 ok(await s.evaluate(i=>!document.getElementById('item-model-'+i),sid),'没有型号那两格就不显示');
 await s.fill(`#item-name-${sid}`,'测试瓷砖');await s.waitForTimeout(100);ok(await s.inputValue(`#item-price-${sid}`)==='12.00'&&await s.inputValue(`#item-unit-${sid}`)==='片'&&await s.inputValue(`#item-ft-${sid}`)==='stock','选目录里的产品会带单位、单价、现货');
 await s.fill(`#item-price-${sid}`,'3');await s.evaluate(()=>saveAddedItems());ok(/店长/.test(s.dlg.at(-1))&&!(await s.evaluate(()=>window.__calls)).some(c=>c[1]==='insert'&&c[0]==='order_items'),'低过成本店员存不了');
 await s.fill(`#item-price-${sid}`,'12');await s.evaluate(()=>saveAddedItems());await s.waitForTimeout(200);const si=(await s.evaluate(()=>window.__calls)).find(c=>c[1]==='insert'&&c[0]==='order_items')[2];ok(!('product_model' in si[0])&&si[0].product_name==='测试瓷砖','照常存');
 ok(!s.errs.length,s.errs.join());
 console.log('order add items same as create: '+n+' checks passed');
}finally{await b.close();}})().catch(e=>{console.error(e);process.exit(1);});

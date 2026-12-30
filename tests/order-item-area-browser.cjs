// 为什么：店员在规格里写了尺寸，还要自己按计算器算平方，容易填错（450 × 555 mm 是 2.69 平方尺，不是 1.01），金额就跟着错。
// 看不准的尺寸宁可不算，不能把店员手填的数量盖掉。
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright'),assert=require('node:assert/strict'),fs=require('fs'),path=require('path'),root=path.join(__dirname,'..');let n=0;const ok=(c,m)=>{assert(c,m);n++;};
const stub=({role,old})=>{const calls=window.__calls=[];const cols=old?{}:{product_model:null,customer_note:null};
 const mk=(id,name,extra)=>({id,order_id:'o1',product_name:name,quantity:2,unit:'平方米',unit_price:1100,total_price:2200,product_type:'门窗',fulfillment_type:'custom',item_status:'pending',...cols,...extra});
 const T={orders:[{id:'o1',order_no:'T-1',status:'pending_payment',amount:8800,currency:'MYR',store_id:'s1',created_at:'2026-12-22T00:00:00Z',customers:{name:'测试',phone:'60123456789'},stores:{name:'A',code:'1'}}],order_items:[mk('a','二楼推拉门（2400 × 2745 mm）'),mk('b','卧室推拉门'),mk('c','卧室窗'),mk('d','岩板台面')],stores:[{id:'s1',name:'A',active:true}]};
 const q=t=>{const e={};let up,one;const f=new Proxy({},{get:(_,k)=>k==='then'?(a,b)=>{let d=(T[t]||[]).filter(r=>Object.entries(e).every(([k,v])=>!(k in r)||r[k]===v));if(up){calls.push([t,e.id,up]);d.forEach(r=>Object.assign(r,up));}return Promise.resolve({data:one?d[0]||null:structuredClone(d),error:null,count:0}).then(a,b);}:k==='eq'?(k,v)=>{e[k]=v;return f;}:k==='update'?v=>{up=v;return f;}:k==='single'||k==='maybeSingle'?()=>{one=1;return f;}:()=>f});return f;};
 const ch={on:()=>ch,subscribe:()=>ch};
 window.supabase={createClient:()=>({auth:{getSession:async()=>({data:{session:{user:{id:'u1'}}}}),onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})},from:q,channel:()=>ch,removeChannel(){},functions:{invoke:async()=>({data:null})},storage:{from:()=>({getPublicUrl:()=>({data:{publicUrl:''}})})},
  rpc:async(f,a)=>{if(f==='get_my_profile')return {data:{id:'u1',name:'Amy',role,store_id:'s1',active:true}};if(f==='quote_share_create'){calls.push(['share',a.p_data.payload]);return {data:{id:'430943ea-2e98-4e59-9fe1-43d4eb10df20',token:'f9bb9d0b-96bc-4ca8-9442-72a475d8c54f'}};}return {data:null,error:null};}})};};
const serve=(p,body)=>p.route('**/*',r=>{const u=new URL(r.request().url());if(u.pathname.includes('supabase')&&body&&u.pathname.endsWith('.js'))return r.fulfill({contentType:'application/javascript',body});if(u.hostname!=='houzyhome.com')return r.abort();const f=path.join(root,decodeURIComponent(u.pathname));return fs.existsSync(f)&&fs.statSync(f).isFile()?r.fulfill({body:fs.readFileSync(f),contentType:{'.html':'text/html','.js':'application/javascript','.css':'text/css','.webp':'image/webp'}[path.extname(f)]||'text/plain'}):r.fulfill({status:404,body:''});});
(async()=>{const b=await chromium.launch({channel:'chrome',headless:true});try{
 const staff=async cfg=>{const p=await (await b.newContext({viewport:{width:cfg.w||1280,height:1000}})).newPage();p.dlg=[];p.errs=[];p.on('pageerror',e=>p.errs.push(e.message));p.on('dialog',d=>{p.dlg.push(d.message());d.accept(d.type()==='prompt'?'7':undefined);});await serve(p,`(${stub})(${JSON.stringify(cfg)})`);
  await p.goto('https://houzyhome.com/portal/staff.html');await p.waitForFunction(()=>typeof openDetail==='function');await p.waitForTimeout(700);await p.evaluate(()=>openDetail('o1'));await p.waitForSelector('[data-label="货品名称"]',{state:'attached',timeout:8000});return p;};
 const p=await staff({role:'store_manager'}),f=(id,k)=>p.locator(`[data-item-id="${id}"][data-field="${k}"]`),area=id=>p.locator(`[data-item-area="${id}"]`).innerText();
 await p.evaluate(()=>document.querySelectorAll('.fold').forEach(x=>x.classList.add('open')));
 const A=await p.evaluate(()=>Object.fromEntries(['450 × 555 mm','450x555','450*555','45cm × 55.5cm','45 × 55.5 cm','0.45m x 0.555m','W450 × H555 mm','宽450 × 高555','450 × 555 × 18 mm','450 × 555 尺寸','黑色 450 × 555 mm 304 不锈钢','1,450 × 2,000 mm','8尺 × 4尺',"8' x 4'",'18" × 22"','450 × 555 mm × 4 片','450 × 555 mm x 4pcs',
  '','岩板','45 × 55','600 × 400 × 800 mm','450 × 555 mm、600 × 700 mm',"3'6\" × 7'","8' × 4' 6\"",'450000 × 555000 mm','0 × 555 mm','450 × 555 mm × 3','450 × 555 mm × 18 mm × 4'].map(x=>[x,+specAreaM2(x).toFixed(4)])));
 for(const k of ['450 × 555 mm','450x555','450*555','45cm × 55.5cm','45 × 55.5 cm','0.45m x 0.555m','W450 × H555 mm','宽450 × 高555','450 × 555 × 18 mm','450 × 555 尺寸','黑色 450 × 555 mm 304 不锈钢'])ok(Math.abs(A[k]-0.24975)<.0001,k+' → '+A[k]);
 ok(A['1,450 × 2,000 mm']===2.9&&Math.abs(A['8尺 × 4尺']-2.9729)<.0001&&Math.abs(A["8' x 4'"]-2.9729)<.0001&&Math.abs(A['18" × 22"']-.2555)<.0001,'逗号、尺、寸 '+JSON.stringify(A));
 ok(A['450 × 555 mm × 4 片']===.999&&A['450 × 555 mm x 4pcs']===.999,'片数乘进去');
 for(const k of ['','岩板','45 × 55','600 × 400 × 800 mm','450 × 555 mm、600 × 700 mm',"3'6\" × 7'","8' × 4' 6\"",'450000 × 555000 mm','0 × 555 mm','450 × 555 mm × 3','450 × 555 mm × 18 mm × 4'])ok(A[k]===0,'看不准就不算：'+k+' → '+A[k]);
 // 订单详情
 await f('a','quantity').fill('1.01');await f('a','unit').selectOption('平方尺');await f('a','unit_price').fill('100');
 ok(await f('a','quantity').inputValue()==='1.01','没写尺寸：手填的数量不动');
 await f('a','model_spec').fill('450 × 555 mm');
 ok(await f('a','quantity').inputValue()==='2.69','平方尺自动算');ok(/269\.00/.test(await p.locator('[data-item-subtotal="a"]').innerText()),'小计跟着变');
 ok(/2\.69.*0\.25/.test(await area('a')),'两种平方都写出来：'+await area('a'));
 await f('a','unit').selectOption('平方米');ok(await f('a','quantity').inputValue()==='0.25'&&Math.abs(Number(await f('a','unit_price').inputValue())-1076.39)<.01,'换平方米：数量和单价一起换算');
 await f('a','unit').selectOption('平方尺');ok(await f('a','quantity').inputValue()==='2.69'&&await f('a','unit_price').inputValue()==='100','换回来');
 await f('a','quantity').fill('3');ok(await f('a','quantity').inputValue()==='3','算好后还能手改（加损耗）');
 await f('b','unit').selectOption('件');await f('b','model_spec').fill('450 × 555 mm');ok(await f('b','quantity').inputValue()==='2'&&await area('b')==='','按件卖的不动数量');
 await f('b','unit').selectOption('平方尺');ok(await f('b','quantity').inputValue()==='2.69'&&await f('b','unit_price').inputValue()==='1100','先写尺寸再选平方尺也会算，单价不动');
 await p.evaluate(()=>{document.querySelector('[data-item-area=a]').scrollIntoView({block:'center'});});await p.screenshot({path:process.env.SHOT_DIR+'/area-detail.png'});
 await p.evaluate(()=>saveEditedOrderItems('o1'));await p.waitForTimeout(500);
 const up=Object.fromEntries((await p.evaluate(()=>window.__calls)).filter(c=>c[0]==='order_items').map(c=>[c[1],c[2]]));
 ok(up.b.quantity===2.69&&up.b.unit==='平方尺'&&up.b.total_price===2959&&up.a.quantity===3&&up.c.quantity===2,'保存的是算好的数，别的行没动');
 // 开单页
 await p.evaluate(()=>{goto('create');document.getElementById('items-list').innerHTML='';addItemRow({unit:'平方尺',unit_price:100});});const id=await p.evaluate(()=>itemRowCount),v=k=>p.evaluate(([k,i])=>document.getElementById(`item-${k}-${i}`).value,[k,id]);
 const set=(k,x,e)=>p.evaluate(([k,i,x,e])=>{const el=document.getElementById(`item-${k}-${i}`);el.value=x;el.dispatchEvent(new Event(e,{bubbles:true}));},[k,id,x,e]);
 await set('spec','450 × 555 mm','input');ok(await v('qty')==='2.69'&&await v('sub')==='269.00','开单页也自动算');
 await set('unit','平方米','change');ok(await v('qty')==='0.25'&&await v('price')==='1076.39','开单页换平方米');
 await set('unit','套','change');await set('qty','1','input');await set('spec','900 × 2100 mm','input');ok(await v('qty')==='1','按套卖的不动');
 await set('unit','平方米','change');ok(await v('qty')==='1.89','选了平方米才算');
 ok(!p.errs.length,p.errs.join());
 const m=await staff({role:'store_manager',w:390});await m.evaluate(()=>document.querySelectorAll('.fold').forEach(x=>x.classList.add('open')));await m.evaluate(()=>{const s=document.querySelector('[data-item-id=a][data-field=model_spec]');s.value='450 × 555 mm × 4 片';s.dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('[data-item-area=a]').scrollIntoView({block:'center'});});
 ok(await m.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'手机不撑宽');await m.screenshot({path:process.env.SHOT_DIR+'/area-phone.png'});
 console.log(`order item area: ${n} checks passed`);
}finally{await b.close();}})().catch(e=>{console.error(e);process.exit(1);});

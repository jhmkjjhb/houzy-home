// 为什么：转单要在订单里一眼找到、手机点得到；没选人不能转；没权限的人看不到按钮。
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright'),assert=require('node:assert/strict'),fs=require('fs'),path=require('path'),root=path.join(__dirname,'..');let n=0;const ok=(c,m)=>{assert(c,m);n++;};
const stub=({role,old})=>{const calls=window.__calls=[];const cols=old?{}:{product_model:null,customer_note:null};
 const mk=(id,name,extra)=>({id,order_id:'o1',product_name:name,quantity:2,unit:'平方米',unit_price:1100,total_price:2200,product_type:'门窗',fulfillment_type:'custom',item_status:'pending',...cols,...extra});
 const it=(id,ty,extra)=>mk(id,'门窗'+id,{product_type:ty,model_spec:'位置:客厅',supplier_id:null,...extra});
 const T={orders:[{id:'o1',order_no:'T-1',status:'paid',payment_status:'partial',amount:8800,currency:'MYR',store_id:'s1',created_at:'2026-12-22T00:00:00Z',customers:{name:'测试',phone:'60123456789'},stores:{name:'A',code:'1'}}],
  order_items:[it('a','MZ'),it('b','MZ'),it('c','MZ'),it('d','MZ'),it('e','XX'),it('f','MZ',{supplier_id:'f3',item_status:'in_production'})],
  suppliers:[{id:'f1',name:'甲厂',active:true,product_types:['MZ']},{id:'f2',name:'乙厂',active:true,product_types:['XX']},{id:'f3',name:'丙厂',active:true,product_types:['MZ']}],stores:[{id:'s1',name:'A',active:true}]};
 const q=t=>{const e={};let up,one;const f=new Proxy({},{get:(_,k)=>k==='then'?(a,b)=>{let d=(T[t]||[]).filter(r=>Object.entries(e).every(([k,v])=>!(k in r)||r[k]===v));if(up){calls.push([t,e.id,up]);d.forEach(r=>Object.assign(r,up));}return Promise.resolve({data:one?d[0]||null:structuredClone(d),error:null,count:0}).then(a,b);}:k==='eq'?(k,v)=>{e[k]=v;return f;}:k==='update'?v=>{up=v;return f;}:k==='single'||k==='maybeSingle'?()=>{one=1;return f;}:()=>f});return f;};
 const ch={on:()=>ch,subscribe:()=>ch};
 window.supabase={createClient:()=>({auth:{getSession:async()=>({data:{session:{user:{id:'u1'}}}}),onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})},from:q,channel:()=>ch,removeChannel(){},functions:{invoke:async()=>({data:null})},storage:{from:()=>({getPublicUrl:()=>({data:{publicUrl:''}})})},
  rpc:async(f,a)=>{if(f==='get_my_profile')return {data:{id:'u1',name:'Amy',role,store_id:'s1',active:true}};if(f==='quote_share_create'){calls.push(['share',a.p_data.payload]);return {data:{id:'430943ea-2e98-4e59-9fe1-43d4eb10df20',token:'f9bb9d0b-96bc-4ca8-9442-72a475d8c54f'}};}return {data:null,error:null};}})};};
const serve=(p,body)=>p.route('**/*',r=>{const u=new URL(r.request().url());if(u.pathname.includes('supabase')&&body&&u.pathname.endsWith('.js'))return r.fulfill({contentType:'application/javascript',body});if(u.hostname!=='houzyhome.com')return r.abort();const f=path.join(root,decodeURIComponent(u.pathname));return fs.existsSync(f)&&fs.statSync(f).isFile()?r.fulfill({body:fs.readFileSync(f),contentType:{'.html':'text/html','.js':'application/javascript','.css':'text/css','.webp':'image/webp'}[path.extname(f)]||'text/plain'}):r.fulfill({status:404,body:''});});
(async()=>{const b=await chromium.launch({channel:'chrome',headless:true});try{
 const open=async(info,w,role='superadmin')=>{const p=await (await b.newContext({viewport:{width:w,height:900}})).newPage();p.errs=[];p.msgs=[];p.on('pageerror',e=>p.errs.push(e.message));p.on('dialog',d=>{p.msgs.push(d.message());d.accept();});await serve(p,`(${stub.toString()})(${JSON.stringify({role})})`);
  await p.goto('https://houzyhome.com/portal/staff.html');await p.waitForFunction(()=>typeof openDetail==='function');await p.waitForTimeout(700);
  await p.evaluate(f=>{window.__f=[];const old=sb.rpc.bind(sb);sb.rpc=(n,a)=>n==='order_follow_info'?Promise.resolve({data:f}):n==='order_set_follower'?(window.__f.push(a),Promise.resolve({data:{ok:true},error:null})):old(n,a);return openDetail('o1');},info);await p.waitForTimeout(700);return p;};
 const people=[{id:'u2',name:'Amy',store:'A店'},{id:'u3',name:'Ben',store:'B店'}];
 for(const w of [390,1280]){const p=await open({follower_id:null,follower_name:null,can_set:true,can_return:false,people},w);
  const btn=p.getByRole('button',{name:'转给别人跟'});ok(await btn.isVisible(),w+' 看得到按钮');await btn.scrollIntoViewIfNeeded();await btn.click();ok(await p.locator('#follow-to').isVisible(),w+' 点开能选人');
  ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),w+' 不撑宽');ok((await p.locator('#follow-to').innerText()).includes('Amy（A店）'),w+' 跨店时写明门店');
  if(process.env.SHOT)await p.screenshot({path:process.env.SHOT+'-follow-'+w+'.png'});
  await p.getByRole('button',{name:'确定转'}).click();ok(p.msgs.some(m=>m.includes('先选'))&&!(await p.evaluate(()=>__f.length)),w+' 没选人不提交');
  await p.selectOption('#follow-to','u2');await p.fill('#follow-note','等客户选花色');await p.getByRole('button',{name:'确定转'}).click();await p.waitForTimeout(500);
  const c=await p.evaluate(()=>__f[0]);ok(c&&c.p_to==='u2'&&c.p_note==='等客户选花色'&&c.p_order==='o1',w+' 提交正确');ok(!p.errs.length,p.errs.join());}
 let p=await open({follower_id:'u2',follower_name:'Amy',can_set:true,can_return:false,people},390);ok(await p.getByText('跟单：').isVisible(),'显示谁在跟');await p.getByRole('button',{name:'换人跟 / 收回'}).click();await p.getByRole('button',{name:'收回，不用别人跟'}).click();await p.waitForTimeout(400);ok((await p.evaluate(()=>__f[0])).p_to===null,'可以收回');
 p=await open({follower_id:'u1',follower_name:'我',can_set:false,can_return:true,people:[]},390,'staff');ok(await p.getByRole('button',{name:'转给别人跟'}).count()===0,'跟单的人不能再转');await p.getByRole('button',{name:'交回给开单人'}).click();await p.waitForTimeout(400);ok((await p.evaluate(()=>__f[0])).p_to===null,'可以交回');
 p=await open(null,390,'staff');ok(await p.locator('#follow-box').count()===0&&!p.errs.length,'数据库没开通时照旧');
 // 店员列表必须带上转给我的单，否则转了也找不到
 const f=await p.evaluate(()=>{const c=[],q={or:x=>(c.push(x),q),eq:(k,v)=>(c.push(k+'='+v),q),in:()=>q};scopeOrdersQuery(q);return c.join();});ok(f.includes('follower_id.eq.u1')&&f.includes('staff_id.eq.u1'),'店员列表含转给我的单');
 // 列表里的标签不能断成两行
 for(const w of [390,1280]){const q=await open(null,w);await q.evaluate(()=>{goto('orders');renderOrdersTable([{id:'o9',order_no:'JBN-20261222-0009',status:'paid',payment_status:'partial',amount:3802.41,follower_id:'u2',store_id:'s1',created_at:'2026-12-22T00:00:00Z',stores:{name:'A店'},customers:{name:'陈先生',phone:'60123456789'}}]);});await q.waitForTimeout(300);
  const h=await q.evaluate(()=>[...document.querySelectorAll('#orders-table span')].filter(s=>s.textContent==='已转跟单'&&s.offsetParent).map(s=>s.getBoundingClientRect().height));ok(h.length===1&&h[0]<30,w+' 标签一行 '+h);if(process.env.SHOT)await q.screenshot({path:process.env.SHOT+'-badge-'+w+'.png'});}
 console.log(`order follower browser: ${n} checks passed`);}finally{await b.close();}})().catch(e=>{console.error(e);process.exit(1)});

const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');const assert=require('node:assert/strict');let n=0;const ok=(c,m)=>{assert(c,m);n++;};
const fixture=()=>{
 const line={id:'A1',name:'旧项目',spec:'',qty:1,rate:1000,unit:'项',kind:'work',group:'水电隐蔽',warranties:[]};
 const mk=(id,state,name)=>({id,store_id:'store',customer_name:name,customer_phone:'60100000000',address:'Demo',contract_no:'DEMO-'+state,state,revision:2,created_at:'2026-10-25',current_total:1000,snapshot:{net:1000,discount:0,contract_path:'',signed_on:'',payments:[{name:'首期',amount:300},{name:'尾款',amount:700}],lines:[line]}});
 const projects=[mk('30000000-0000-4000-8000-000000000001','draft','草稿客户'),mk('30000000-0000-4000-8000-000000000002','executing','执行客户')];
 window.__calls=[];window.__ai={};
 const rpc=async(name,args)=>{window.__calls.push(name);const p=projects.find(p=>p.id===args?.p_id);
  if(name==='get_my_profile')return {data:{id:'manager',role:'store_manager',store_id:'store'}};
  if(name==='renovation_addition_view')return {data:{entries:[],lines:p.snapshot.lines,plan:p.snapshot.payments,original_total:1000,total:1000,additions_total:0}};
  if(name==='renovation_payment_view')return {data:{summary:{total:1000,paid:0,balance:1000,status:'unpaid',original_total:1000},installments:[],entries:[]}};
  if(name==='renovation_deduction_view')return {data:{entries:[],lines:p.snapshot.lines,original_net:1000,original_gross:1000,deductions_total:0,current_total:1000}};
  if(name==='renovation_contract_esign_view')return {data:null};if(name==='renovation_my_todos')return {data:{items:[],handovers:[]}};return {data:[]};};
 window.supabase={createClient:()=>({rpc,functions:{invoke:async(f,o)=>{window.__sent={f,...o.body};return {data:window.__ai};}},auth:{getSession:async()=>({data:{session:{user:{id:'manager'}}}})},from(table){let id;const q={select(){return q},eq(k,v){if(k==='id')id=v;return q},order(){return q},limit(){return q},single(){return Promise.resolve({data:projects.find(p=>p.id===id)})},then(a,b){return Promise.resolve({data:table==='stores'?[{id:'store',name:'门店'}]:table==='renovation_projects'?projects:[]}).then(a,b)}};return q}})};
};
(async()=>{const browser=await chromium.launch({channel:'chrome',headless:true});try{
 const page=await (await browser.newContext({viewport:{width:390,height:844}})).newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));let dialogs=[];page.on('dialog',d=>{dialogs.push(d.message());d.accept();});
 await page.route('**/*',r=>{const u=new URL(r.request().url());if(u.hostname==='127.0.0.1')return r.continue();if(u.pathname.endsWith('supabase.min.js'))return r.fulfill({contentType:'application/javascript',body:`(${fixture})()`});return r.abort();});
 await page.goto((process.env.RENO_BASE_URL||'http://127.0.0.1:8140')+'/portal/renovation.html');await page.waitForFunction(()=>document.querySelector('#count-all')?.textContent==='2');
 const it=(name,quantity,unit_price)=>({name,spec:'',quantity,unit:'项',unit_text:'',unit_price,amount:quantity*unit_price});
 const read=async(ai,text='报价')=>{await page.evaluate(a=>window.__ai=a,ai);await page.fill('#reno-ai [data-text]',text);await page.click('#reno-ai [data-ai=read]');await page.waitForSelector('#reno-ai [data-ai=fill]');};
 const open=async name=>{if(await page.locator('#back-list').isVisible())await page.click('#back-list');await page.fill('#project-search',name);await page.locator('#list .project:visible [data-open]').first().click();await page.waitForTimeout(300);};
 // 新建
 await page.click('#new-project');await page.fill('#customer-name','已填姓名');await page.click('#ai-order');
 await read({items:[it('橱柜',10,500),it('优惠',1,-500)],total:4500,customer:{name:'别的名字',phone:'012-345 6789',address:'1 Jalan Demo'}});
 ok(await page.evaluate(()=>window.__sent.f==='order-draft-ai'&&window.__sent.text==='报价'),'用同一个识别函数');
 ok(/对得上/.test(await page.textContent('#reno-ai [data-sum]')),'总计核对');
 ok(await page.evaluate(()=>{const d=document.querySelector('#reno-ai');return d.scrollWidth<=d.clientWidth;}),'手机上不左右滑');
 if(process.env.SHOT)await page.screenshot({path:process.env.SHOT});
 const before=await page.evaluate(()=>window.__calls.length);await page.click('#reno-ai [data-ai=fill]');
 const v=await page.evaluate(()=>Object.fromEntries(['customer-name','customer-phone','address','net','discount','contract-no'].map(i=>[i,document.getElementById(i).value])));
 ok(v['customer-name']==='已填姓名'&&v['customer-phone']==='+60123456789'&&v.address==='1 Jalan Demo','客户资料只补空格子');
 ok(v.net==='4500'&&v.discount==='500'&&/6789$/.test(v['contract-no']),'合同价、优惠、编号：'+JSON.stringify(v));
 ok(await page.evaluate(b=>!window.__calls.slice(b).includes('renovation_command'),before),'没有自动保存');
 // 草稿：接在后面，付款计划按比例重算
 await open('草稿客户');await page.click('#ai-order');await read({items:[it('天花',1,1000)],total:1200});
 ok(/相差/.test(await page.textContent('#reno-ai [data-sum]')),'对不上会提示');dialogs=[];await page.click('#reno-ai [data-ai=fill]');ok(dialogs.length===1,'对不上要再确认一次');
 ok(await page.inputValue('#net')==='2000'&&await page.locator('#lines details.line').count()===2,'接在现有清单后面');
 ok(JSON.stringify(await page.locator('[data-pkey=amount]').evaluateAll(e=>e.map(x=>+x.value)))==='[600,1400]','付款计划按原比例');
 await page.click('#ai-order');await read({items:[it('天花',1,3000)]});await page.check('#reno-ai [value=replace]');await page.click('#reno-ai [data-ai=fill]');
 ok(await page.inputValue('#net')==='3000'&&await page.locator('#lines details.line').count()===1,'替换现有清单');
 // 合同确认后：清单锁定，增项可用
 await open('执行客户');ok(await page.isDisabled('#ai-order'),'合同锁定后不能改原清单');
 await page.click('[data-ai-add]');await read({items:[it('龙头',2,150),it('镜柜',1,400)]});await page.click('#reno-ai [data-ai=fill]');await page.waitForSelector('[data-row="1"]');
 ok(/700\.00/.test(await page.textContent('[data-bundle-total]')),'材料逐项填入');
 await page.click('[data-ai-add]');await read({items:[it('加插座',3,80),it('补墙',1,100)]});await page.check('#reno-ai [value=work]');await page.click('#reno-ai [data-ai=fill]');
 ok(await page.inputValue('[data-field=rate]')==='340.00'&&/加插座/.test(await page.inputValue('[data-field=spec]')),'工项合成一张');
 ok(await page.evaluate(()=>!window.__calls.some(c=>/addition_(bundle_)?command/.test(c))),'增项没有自动登记');
 ok(!errors.length,'页面没有报错：'+errors);console.log(`renovation AI order browser: ${n} checks passed`);
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exit(1);});

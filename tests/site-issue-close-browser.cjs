// 为什么：从提醒点进来的店长要当场能处理完；没写原因不能关；店员看不到按钮；手机不能撑宽。
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright'),assert=require('node:assert/strict'),fs=require('fs'),path=require('path'),root=path.join(__dirname,'..');let n=0;const ok=(c,m)=>{assert(c,m);n++;};
const out=path.join(root,'output/playwright/site-issue-close');fs.mkdirSync(out,{recursive:true});
const stub=({role})=>{window.__calls=[];const now=new Date().toISOString(),mk=(id,kind,status,data)=>({id,project_id:'p1',supervisor_id:'s1',kind,status,data,on_date:now.slice(0,10),note:'问题'+id,photos:[],created_at:now,resolution:status==='resolved'?{note:'补好',photos:[]}:null});
 const T={renovation_projects:[{id:'p1',contract_no:'T-1',address:'测试地址',state:'executing'}],renovation_site_supervisors:[{id:'s1',project_id:'p1',name:'监理甲',active:true,kind:'internal',started_on:'2026-12-01'}],
  renovation_site_entries:[mk('a','issue','open',{due_on:'2026-12-02'}),mk('b','issue','resolved',{}),mk('c','delay','open',{reason:'weather',days:2}),mk('d','pause','open',{from:'2026-12-20',to:'2026-12-21'})]};
 const q=t=>{const f=new Proxy({},{get:(_,k)=>k==='then'?(a,b)=>Promise.resolve({data:structuredClone(T[t]||[]),error:null}).then(a,b):()=>f});return f;};
 window.supabase={createClient:()=>window.__sb={auth:{getSession:async()=>({data:{session:{user:{id:'u1'}}}}),onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})},from:q,storage:{from:()=>({createSignedUrls:async()=>({data:[]})})},
  rpc:async(f,a)=>{if(f==='get_my_profile')return {data:{id:'u1',name:'测试',role}};if(f==='renovation_site_review'){window.__calls.push(a);const e=T.renovation_site_entries.find(x=>x.id===a.p_entry);e.status=a.p_action==='reject'?'rejected':'confirmed';if(a.p_action==='close')e.data.closed={note:a.p_note};return {data:{ok:true},error:null};}return {data:[],error:null};}}};};
(async()=>{const b=await chromium.launch({channel:'chrome',headless:true});try{
 const open=async(role,w,url='site-feed.html',html)=>{const p=await (await b.newContext({viewport:{width:w,height:900}})).newPage();p.errs=[];p.on('pageerror',e=>p.errs.push(e.message));
  await p.route('**/*',r=>{const u=new URL(r.request().url());if(u.pathname.includes('supabase')&&u.pathname.endsWith('.js'))return r.fulfill({contentType:'application/javascript',body:`(${stub})(${JSON.stringify({role})})`});if(u.hostname!=='houzyhome.com')return r.abort();if(html&&u.pathname.endsWith(url))return r.fulfill({contentType:'text/html',body:html});
   const f=path.join(root,decodeURIComponent(u.pathname));return fs.existsSync(f)&&fs.statSync(f).isFile()?r.fulfill({body:fs.readFileSync(f),contentType:f.endsWith('.html')?'text/html':f.endsWith('.css')?'text/css':'application/javascript'}):r.abort();});
  await p.goto('https://houzyhome.com/portal/'+url);return p;};
 for(const w of [390,1280]){const p=await open('store_manager',w),box=i=>p.locator(`[data-rv="${i}"]`),calls=()=>p.evaluate(()=>__calls);await box('a').waitFor();
  await p.screenshot({path:`${out}/feed-${w}.png`,fullPage:true});
  ok(await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth)<=1,w+' 不撑宽');
  ok(await box('b').locator('[data-rv-act="close"]').count()===0,'监理处理过的要看照片，不给直接关');
  await box('a').getByText('直接关闭').click();ok((await calls()).length===0&&(await box('a').locator('small').innerText()).includes('请写关闭原因'),'没写原因不能关');
  await box('a').locator('input').fill('测试记录');await box('a').getByText('直接关闭').click();await box('a').waitFor({state:'detached'});
  ok(JSON.stringify((await calls())[0])==='{"p_entry":"a","p_action":"close","p_note":"测试记录"}','送出关闭和原因');ok((await p.locator('#view').innerText()).includes('关闭原因：测试记录'),'动态里看得到原因');
  await box('c').getByText('属实，确认').click();await box('c').waitFor({state:'detached'});ok((await calls())[1].p_action==='confirm','延误当场确认');
  await box('d').getByText('驳回',{exact:true}).click();ok((await calls()).length===2,'驳回要写原因');await box('d').locator('input').fill('没停工');await box('d').getByText('驳回',{exact:true}).click();await box('d').waitFor({state:'detached'});
  ok((await p.locator('#view').innerText()).includes('店长已驳回'),'停工驳回后显示已驳回');ok(await box('b').locator('button').count()===2,'确认 / 退回照旧');ok(p.errs.length===0,p.errs.join());await p.context().close();}
 const s=await open('staff',390);await s.locator('.item').first().waitFor();ok(await s.locator('[data-rv]').count()===0,'店员只能看');await s.context().close();
 const html=`<meta charset="utf-8"><div id="site-staff"></div><script src="supabase.js"></script><script src="renovation/site-staff.js"></script><script>const c={sb:supabase.createClient(),project:{id:'p1',state:'executing'},actor:{role:new URLSearchParams(location.search).get('r')||'store_manager'}};RenoSiteStaff.bind(document.getElementById('site-staff'));RenoSiteStaff.load(c)</script>`;
 const o=await open('store_manager',390,'order-tab.html',html);await o.getByText('不用监理处理，直接关闭').click();const bt=o.locator('[data-sact="close"]'),fm=o.locator('[data-sid="a"]');await fm.locator('input').fill('重复记录');await bt.click();await bt.waitFor({state:'detached'});
 ok((await o.evaluate(()=>__calls))[0].p_action==='close'&&(await o.locator('#site-staff').innerText()).includes('店长已关闭：重复记录'),'订单里也关得掉');ok(o.errs.length===0,o.errs.join());
 console.log(`site issue close browser: ${n} checks passed`);}finally{await b.close();}})().catch(e=>{console.error(e);process.exit(1)});

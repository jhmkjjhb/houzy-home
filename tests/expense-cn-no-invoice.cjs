// 中国厂家没有发票也能请款：全部是假资料。开真的 finance.html（jsdom），填表、提交，再看待付款清单和 CSV。
// 跑法：NODE_PATH=<有 jsdom 的 node_modules> node tests/expense-cn-no-invoice.cjs
const {JSDOM,VirtualConsole}=require('jsdom'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const ROOT=path.join(__dirname,'..','portal');let checks=0;const ok=(v,m)=>{assert(v,m);checks++;};
const wait=ms=>new Promise(r=>setTimeout(r,ms)),CN='中国厂家单据（没有发票）',NOTE='中国厂家没有发票，凭厂家单据付款';
const row=(id,o)=>({id,status:'approved',payee:'假厂家'+id,amount:100,currency:'MYR',category:'material',doc_type:'voucher',docs:['u/a.jpg'],spent_on:'2026-12-14',creator:'Lim',project_id:'p1',contract_no:'HZ-TEST',store_name:'JB',payee_bank:'公司户 · 测试银行 1',note:'',...o});
const LIST=[row('cn',{note:NOTE+' · 浴室柜'}),row('voucher',{}),row('typed',{note:'补：'+NOTE}),row('inv',{doc_type:'invoice'}),row('cnp',{payee_bank:'个人户 · 测试银行 2',note:NOTE})];
async function boot(role,tab){
 const errors=[],calls=[],blobs=[],vc=new VirtualConsole();vc.on('jsdomError',e=>{if(!/Not implemented/.test(e.message))errors.push(e.message);});
 const html=fs.readFileSync(path.join(ROOT,'finance.html'),'utf8').replace(/<script[^>]*src="([^"?]+)[^"]*"[^>]*><\/script>/g,(m,s)=>['expense-types.js'].includes(s)?'<script>'+fs.readFileSync(path.join(ROOT,s),'utf8')+'</script>':'');
 const dom=new JSDOM(html,{url:'https://test.local/portal/finance.html?tab='+tab,runScripts:'dangerously',pretendToBeVisual:true,virtualConsole:vc,beforeParse(w){
  w.scrollTo=()=>{};w.createImageBitmap=async()=>{throw 0};w.matchMedia=()=>({matches:false,addEventListener(){}});w.confirm=()=>true;Object.defineProperty(w,'crypto',{value:globalThis.crypto});
  w.URL.createObjectURL=b=>{blobs.push(b);return 'blob:t';};w.URL.revokeObjectURL=()=>{};
  const q=()=>{const p={then:(a,b)=>Promise.resolve({data:[],error:null}).then(a,b)};for(const k of['select','in','neq','gt','gte','lte','order','limit','eq','is'])p[k]=()=>p;p.maybeSingle=async()=>({data:null});return p;};
  w.supabase={createClient:()=>({auth:{getSession:async()=>({data:{session:{user:{id:'me'}}}}),onAuthStateChange(){}},from:q,channel(){const c={on(){return c},subscribe(){return c}};return c},removeChannel(){},functions:{invoke:async()=>({data:null})},
   storage:{from:()=>({upload:async()=>({error:null}),createSignedUrl:async()=>({data:{signedUrl:''}})})},
   rpc:async(n,a)=>{calls.push({n,a});return {error:null,data:n==='finance_boot'?{targets:{role,finance:role==='finance',all_stores:[],stores:[{id:'s1',name:'假门店'}],projects:[{id:'p1',kind:'project',contract_no:'HZ-TEST',address:'假地址',customer_name:'假客户',work_orders:[]}]},counts:{}}
    :n==='renovation_expense_list'?LIST:n==='renovation_expense_submit'?{id:'new',status:'approved'}:n==='pay_contract_list'||n==='approval_list'?{contracts:[]}:/payee_ids|counts/.test(n)?{}:null};}})};}});
 for(let i=0;i<200&&!calls.some(c=>c.n==='finance_boot');i++)await wait(10);await wait(400);
 const w=dom.window,D=w.document,$=s=>D.querySelector(s),click=s=>{const e=typeof s==='string'?$(s):s;assert(e,'找不到 '+s);e.dispatchEvent(new w.MouseEvent('click',{bubbles:true,cancelable:true}));};
 const fill=(f,v)=>{const e=$(f[0]==='['?f:`[data-f="${f}"]`);assert(e,'没有格子 '+f);e.value=v;e.dispatchEvent(new w.Event('input',{bubbles:true}));};
 return {w,D,$,click,fill,errors,calls,blobs,text:()=>$('#view').textContent,submits:()=>calls.filter(c=>c.n==='renovation_expense_submit').map(c=>c.a.p_data)};
}
const shot=(t,names)=>{const i=t.$('input[data-shot][multiple]');Object.defineProperty(i,'files',{value:names.map(n=>new t.w.File([n],n,{type:'image/jpeg'})),configurable:true});i.dispatchEvent(new t.w.Event('change',{bubbles:true}));};
const start=async(t)=>{t.click('[data-recent="0"]');await wait(80);t.click('[data-cat="material"]');t.fill('[data-part="0"][data-k="amount"]','1599.9');t.fill('payee','假浴室柜厂');t.fill('bank','测试银行 1');};
const red='现在选的不是正式发票';
(async()=>{
 {const t=await boot('staff','new');await start(t);t.fill('bank_type','公司');
  ok(t.text().includes(`中国厂家不开发票的，选「${CN}」`),'公司户的提醒里指到新选项');ok(!t.text().includes(red),'还没选单据类型时没有红字');
  t.click('[data-doctype="voucher"]');ok(t.text().includes(red),'别的公司户没发票，照旧红字提醒');
  t.click('[data-doctype="receipt"]');ok(t.text().includes(red),'选收据也照旧提醒');
  t.click('[data-doctype="cn"]');ok(!t.text().includes(red)&&!t.text().includes('请对方开正式发票'),'选中国厂家后不再催发票');
  ok(t.text().includes('送货单、订货单或报价单')&&t.text().includes('付款截图也一起上传'),'说明要拍什么');ok(t.$('[data-doctype="cn"]').className==='on'&&t.D.querySelectorAll('[data-doctype].on').length===1,'只选中这一个');
  t.click('[data-submit]');await wait(50);ok(t.$('#msg').textContent.includes('单据照片')&&!t.submits().length,'没有照片不能提交');
  shot(t,['单.jpg','付款.jpg']);t.fill('note','浴室柜');t.click('[data-submit]');for(let i=0;i<100&&!t.submits().length;i++)await wait(10);await wait(50);
  const p=t.submits()[0];ok(p.doc_type==='voucher','存成数据库认得的类型');ok(p.note===NOTE+' · 浴室柜','备注写明没有发票，自己写的备注留着');ok(p.docs.length===2&&p.sst===0&&p.amount===1599.9,'两张照片、金额、没有 SST');
  ok(p.payee_bank==='公司户 · 测试银行 1','账户照旧');ok(t.$('#msg').textContent.includes('已提交'),'提交成功');ok(!t.errors.length,t.errors.join('|'));}
 {const t=await boot('staff','new');await start(t);t.fill('bank_type','公司');t.click('[data-doctype="voucher"]');shot(t,['a.jpg']);t.fill('note','普通签收单');t.click('[data-submit]');for(let i=0;i<100&&!t.submits().length;i++)await wait(10);
  const p=t.submits()[0];ok(p.doc_type==='voucher'&&p.note==='普通签收单','普通付款签收单一个字没变');}
 {const t=await boot('staff','new');await start(t);t.fill('bank_type','个人');ok(t.text().includes('手写收据'),'个人户照旧要手写收据');t.click('[data-doctype="cn"]');
  ok(!t.text().includes('手写收据')&&t.$('[data-f="payee_id"]'),'中国厂家收个人户：不催收据，IC / 护照格子还在');
  shot(t,['a.jpg']);t.fill('note','字'.repeat(500));t.click('[data-submit]');for(let i=0;i<100&&!t.submits().length;i++)await wait(10);const p=t.submits()[0];ok(p.note.length===500&&p.note.startsWith(NOTE),'备注写满也不超过 500 字');}
 {const t=await boot('store_manager','new');t.click('[data-store="0"]');await wait(50);const other=[...t.D.querySelectorAll('[data-otype]')].find(b=>b.textContent.trim()==='其他日常开销');t.click(other);
  t.fill('why','店里样品');t.fill('[data-part="0"][data-k="amount"]','10');t.fill('payee','假厂家');t.click('[data-doctype="cn"]');shot(t,['a.jpg']);t.click('[data-submit]');for(let i=0;i<100&&!t.submits().length;i++)await wait(10);
  ok(t.submits()[0]?.note===NOTE+' · 不属于订单：店里样品','门店开销的原因还在：'+t.$('#msg').textContent);}
 {const t=await boot('supervisor','new');ok(!t.$('[data-doctype="cn"]'),'监理还没选单时没有新选项');if(t.$('[data-recent="0"]'))t.click('[data-recent="0"]');await wait(50);t.fill('bank_type','公司');
  ok(!t.$('[data-doctype]')&&t.text().includes('工人请款单')&&!t.text().includes(CN),'监理照旧只能用工人请款单');}
 {const t=await boot('finance','pay');const item=n=>[...t.D.querySelectorAll('.item')].find(x=>x.querySelector('.item-head b')?.firstChild.textContent==='假厂家'+n);
  ok(item('cn').textContent.includes(CN)&&!/还没看到正式发票/.test(item('cn').textContent),'财务看到「没有发票」，不红字');ok(!item('cn').textContent.includes('付款签收单'),'不会写成付款签收单');
  ok(/还没看到正式发票/.test(item('voucher').textContent)&&item('voucher').textContent.includes('付款签收单'),'普通签收单照旧红字');ok(/还没看到正式发票/.test(item('typed').textContent),'备注中间提到不算');
  ok(!/还没看到/.test(item('inv').textContent)&&item('inv').textContent.includes('正式发票'),'有发票的照旧');ok(item('cnp').textContent.includes('收款人 IC')&&!/要收据/.test(item('cnp').textContent),'个人户照旧看 IC');ok(!t.errors.length,t.errors.join('|'));}
 console.log('中国厂家没有发票：'+checks+' 项通过');process.exit(0);
})().catch(e=>{console.error(e.message,e.stack||e);process.exit(1);});

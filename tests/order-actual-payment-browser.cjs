// 线下收款填实收金额 + AI 读付款截图：少付多付要先说清楚钱去哪，期数不变、按顺序补满（和整装一样）；AI 只填格子，不会自己记账。
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const out='output/playwright/order-actual-payment';fs.mkdirSync(out,{recursive:true});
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

 // 只画付款进度；数据库和 AI 都用假的，看页面送出去什么
 await page.evaluate(()=>{window.__rpc=[];window.__fn=[];window.openDetail=()=>{};window.loadOrders=async()=>{};window._recalcPaymentStatus=async()=>{window.__recalc=(window.__recalc||0)+1;};
  sb.rpc=async(n,a)=>{if(n==='payment_slip_check'){window.__chk=a;return {data:window.__dup||null,error:null};}__rpc.push({n,a});return window.__reply?.shift()||{data:{ok:true},error:null};};
  sb.functions.invoke=async(n,o)=>{__fn.push({n,kind:o.body.kind,img:(o.body.images?.[0]||'').slice(0,23)});return {data:window.__slip,error:null};};
  window.show=(o,pays)=>{document.body.innerHTML='<div id="t" style="padding:12px"></div>';document.getElementById('t').innerHTML=renderPaymentPanel({id:'o1',status:'paid',payment_status:'partial',currency:'MYR',amount:10000,installments:3,pay_splits:[30,40,30],pay_stages:[null,'before_ship','on_arrival'],...o},pays??[{seq:1,pct:30,amount:3000,method:'transfer',paid_at:'2026-12-01T00:00:00Z'}]);};show();});
 const txt=()=>page.locator('#t').innerText(),val=id=>page.locator('#pay-'+id).inputValue(),last=()=>page.evaluate(()=>__rpc.at(-1));
 ok(await page.locator('#pay-offline-2').isHidden(),'选 HitPay 时没有实收格子');ok(await page.locator('#pay-actual-3').count()===0,'只有轮到的那一期可以填实收');
 await page.selectOption('#pay-method-2','transfer');ok(await page.locator('#pay-actual-2').isVisible()&&await val('actual-2')==='4000.00','银行转账：实收先填好应收 4000');ok(await page.locator('#pay-diff-2').isHidden(),'一样就没有提示');
 // 少付
 await page.fill('#pay-actual-2','2500');let d=await page.locator('#pay-diff-text-2').innerText();ok(/少 RM 1,500\.00：先记在第 2 期，.*自动补齐，期数不变。.*还没付清/.test(d)&&!d.includes('余款'),d);
 let n;
 await page.fill('#pay-why-2','客户下周补');await page.fill('#pay-date-2','2026-12-20');await page.fill('#pay-ref-2','MBB1');await page.screenshot({path:out+'/short.png'});await page.click('#pay-action-2');await page.waitForFunction(()=>window.__recalc===1);
 let c=await last();ok(c.n==='order_record_payment'&&JSON.stringify(c.a)===JSON.stringify({p_order:'o1',p_seq:2,p_due:4000,p_amount:2500,p_method:'transfer',p_paid_on:'2026-12-20',p_reference:'MBB1',p_reason:'客户下周补',p_allow_dup:false}),JSON.stringify(c));
 ok(dialogs.at(-1).includes('实收 RM 2,500.00（应收 RM 4,000.00）'),'确认框写明实收和应收');ok(await page.evaluate(()=>__fn.at(-1).n)==='hitpay-close-links','旧付款链接一起关');
 // 多付、超额、最后一期
 const hint=async v=>{await page.fill('#pay-actual-2',v);return page.locator('#pay-diff-text-2').innerText();};await page.evaluate(()=>show());await page.selectOption('#pay-method-2','cash');
 ok((await hint('4500')).includes('多 RM 500.00：第 2 期收齐，剩下 RM 500.00 自动补到第 3 期，期数不变。'),'多付抵下一期');ok((await hint('7000')).includes('第 2 期、第 3 期收齐，期数不变。'),'刚好两期');ok((await hint('7000.01')).includes('超过整张单还欠的 RM 7,000.00'),'超额');
 n=await page.evaluate(()=>__rpc.length);await page.click('#pay-action-2');ok(await page.evaluate(()=>__rpc.length)===n,'超额不送出');
 await page.evaluate(()=>show({installments:4,pay_splits:[20,30,30,20],pay_stages:null}));await page.selectOption('#pay-method-2','cash');const four=await page.evaluate(()=>[payDiffText(2,1000).text,payDiffText(2,4000).text]);ok(four[0].includes('先记在第 2 期'),four[0]);ok(four[1].includes('RM 1,000.00 自动补到第 3 期'),four[1]);
 await page.evaluate(()=>show({installments:2,pay_splits:[30,70],pay_stages:[null,'before_ship']}));await page.selectOption('#pay-method-2','cash');d=await hint('6000');ok(d.includes('先记在第 2 期')&&!d.includes('余款'),'最后一期少付也不多一期');
 // 记完以后：余款、少收的标注；补录款照旧叫补录款
 await page.evaluate(()=>show({pay_adjust:[0,-1500,1500]},[{seq:1,pct:30,amount:3000,method:'transfer',paid_at:'2026-12-01T00:00:00Z'},{seq:2,pct:40,amount:2500,method:'transfer',paid_at:'2026-12-20T00:00:00Z'}]));let s=await txt();ok(s.includes('RM 2,500.00')&&s.includes('应收 RM 4,500.00')&&s.includes('含前面少收的 RM 1,500.00'),s);
 await page.evaluate(()=>show({installments:3,pay_splits:[50,50,0],pay_stages:[null,'before_ship','before_ship'],pay_adjust:[0,-800,800]},[{seq:1,pct:50,amount:5000,method:'transfer',paid_at:'2026-12-01T00:00:00Z'},{seq:2,pct:50,amount:4200,method:'transfer',paid_at:'2026-12-20T00:00:00Z'}]));s=await txt();ok(s.includes('发货前要先收余款')&&s.includes('应收 RM 800.00')&&!s.includes('补录'),s);
 // 一期分几次收：已收多少、还差多少、下次默认收还差的；期数不变；收齐后列出每一笔
 const P=(seq,pct,amount,partial,o={})=>({id:'y'+seq+amount,seq,pct,amount,partial,method:'transfer',paid_at:'2026-12-2'+seq+'T00:00:00Z',...o});
 const show4=ps=>page.evaluate(ps=>show({amount:45000.30,installments:4,pay_splits:[20,30,30,20],pay_stages:[null,'before_ship','on_arrival','on_completion'],pay_adjust:[0,2000,2000,2000]},ps),ps);
 const base4=[P(1,20,7800.06,false),P(2,0,10000,true),P(2,30,3700.09,false),P(3,0,6299.91,true)];
 await show4(base4);s=await txt();ok(s.includes('2/4 期已收')&&s.includes('应收 RM 13,700.09 · 已收 RM 13,700.09')&&s.includes('分 2 次收齐')&&s.includes('应收 RM 7,800.06 · 已收 RM 7,800.06')&&s.includes('应收合计 RM 45,000.30 · 已收 RM 27,800.06 · 还欠 RM 17,200.24')&&s.includes('应收 RM 9,800.06 · 已收 RM 0.00')&&/第3期 · 30%\s+应收 RM 13,700\.09\s+RM 6,299\.91[\s\S]*已收 RM 6,299\.91，还差 RM 7,400\.18[\s\S]*未收齐/.test(s)&&s.includes('应收 RM 9,800.06'),s);
 await page.selectOption('#pay-method-3','transfer');ok(await val('actual-3')==='7400.18','默认收还差的');await page.fill('#pay-actual-3','2500');ok((await page.locator('#pay-diff-text-3').innerText()).includes('先记在第 3 期'));
 await page.evaluate(()=>{window.__rc0=window.__recalc;});await page.click('#pay-action-3');await page.waitForFunction(()=>window.__recalc===window.__rc0+1);c=await last();ok(c.a.p_seq===3&&c.a.p_due===7400.18&&c.a.p_amount===2500&&c.a.p_reason===null,'不用写原因也能记');
 ok(await page.evaluate(()=>{const a=document.getElementById('pay-date-3').getBoundingClientRect(),b=document.getElementById('pay-offline-3').getBoundingClientRect();return a.right<=b.right+1;}),'日期格子不超出');await page.screenshot({path:out+'/topup.png',fullPage:true});
 await show4([...base4,P(3,0,500,true,{method:'cash'})]);s=await txt();ok(s.includes('待店长核对')&&s.includes('还差 RM 6,900.18')&&await page.locator('#pay-actual-3').count()===0,'先收的现金没核对前，这一期先不能再收');
 await page.evaluate(()=>show({amount:1000,installments:1,pay_splits:null,pay_stages:null},[{id:'z',seq:1,pct:0,partial:true,amount:900,method:'transfer',paid_at:'2026-12-01T00:00:00Z'}]));s=await txt();ok(s.includes('还差 RM 100.00')&&!s.includes('分期没有存进去')&&!s.includes('第2期')&&s.includes('0/1 期已收'),s);
 // AI 填：填好但不会自己记账
 const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==','base64');
 const read=async slip=>{await page.evaluate(x=>{show();window.__slip=x;},slip);await page.setInputFiles('#pay-slip-2',{name:'a.png',mimeType:'image/png',buffer:png});await page.waitForFunction(()=>!document.getElementById('pay-ai-msg-2').dataset.busy&&document.getElementById('pay-ai-msg-2').textContent);return page.locator('#pay-ai-msg-2').innerText();};
 n=await page.evaluate(()=>__rpc.length);let m=await read({payer:'TAN AH KOW',amount:2500,date:'2026-12-22',currency:'MYR',reference:'REF99',method:'bank_transfer',bank:'Maybank',notes:''});
 const f=await page.evaluate(()=>__fn.at(-1));ok(f.n==='expense-receipt-ai'&&f.kind==='payment'&&f.img==='data:image/jpeg;base64,','沿用整装的收款识别');
 ok([await val('method-2'),await val('actual-2'),await val('date-2'),await val('ref-2')].join()==='transfer,2500.00,2026-12-22,REF99','四格都填好');ok(m.includes('TAN AH KOW')&&m.includes('核对钱已到账'),m);ok(await page.locator('#pay-diff-2').isVisible()&&(await page.locator('#pay-action-2').innerText())==='确认收款','自动算差额，按钮变确认收款');
 ok(await page.evaluate(()=>__rpc.length)===n,'AI 不会自己记账');await page.screenshot({path:out+'/ai.png'});ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'手机不会左右滑');
 m=await read({payer:'',amount:900,date:'2027-05-01',currency:'SGD',reference:'',method:'',bank:'',notes:'收款方不是 HOUZY'});ok(await val('actual-2')===''&&m.includes('币种')&&m.includes('日期没读清楚')&&m.includes('收款方不是 HOUZY'),m);
 m=await read({payer:'',amount:null,date:null,currency:'MYR',reference:'',method:'ewallet',bank:'',notes:''});ok(await val('actual-2')===''&&await val('method-2')==='ewallet'&&m.includes('没读出金额'),'读不出金额就留空，不留应收');
 // 同一张截图：AI 读完就提醒；记账时把图的指纹一起送，换别的单也认得出
 await page.evaluate(()=>{window.__dup='同一张付款截图，2026-12-20 已记在订单 J1（2500.00）';});m=await read({payer:'',amount:2500,date:'2026-12-22',currency:'MYR',reference:'',method:'transfer',bank:'',notes:''});ok(m.includes('可能重复')&&m.includes('J1')&&/^[0-9a-f]{64}$/.test((await page.evaluate(()=>__chk)).p_hash),m);
 await page.fill('#pay-why-2','x');await page.evaluate(()=>{window.__reply=[{data:{ok:false,duplicate_reference:true,where:'同一张付款截图，已记在订单 J1'},error:null},{data:{ok:true},error:null}];window.__rc0=window.__recalc;});await page.click('#pay-action-2');await page.waitForFunction(()=>window.__recalc===window.__rc0+1);ok(dialogs.at(-1).includes('可能重复入账')&&dialogs.at(-1).includes('J1')&&/^[0-9a-f]{64}$/.test((await last()).a.p_slip),'问清楚才记，带着指纹');await page.evaluate(()=>{window.__dup=null;window.__recalc=1;show();});
 // 同一参考号先问；数据库拒绝就不更新状态
 await page.evaluate(()=>{show();window.__reply=[{data:{ok:false,duplicate_reference:true},error:null},{data:{ok:true},error:null}];});await page.selectOption('#pay-method-2','transfer');await page.click('#pay-action-2');await page.waitForFunction(()=>window.__recalc===2);ok(dialogs.at(-1).includes('已经登记过')&&(await last()).a.p_allow_dup===true,'重复参考号先问');
 await page.evaluate(()=>{show();window.__reply=[{data:null,error:{message:'请先收第 2 期'}}];});await page.selectOption('#pay-method-2','transfer');await page.click('#pay-action-2');await page.waitForTimeout(200);ok(dialogs.at(-1).includes('没有记下')&&await page.evaluate(()=>window.__recalc)===2&&await page.locator('#pay-action-2').isEnabled(),'失败会说，可以再试');
 await page.evaluate(()=>{profile.role='staff';show();});ok(await page.locator('#pay-actual-2').count()===0&&!(await txt()).includes('AI 识别'),'店员看不到收款');
 // 财务对账结果给门店看：三种状态各写在自己那一期，退款写明退多少、为什么不退；还没开通时什么都不显示
 const fin=f=>page.evaluate(f=>{document.body.innerHTML='<div id="t"></div>';document.getElementById('t').innerHTML=renderPaymentPanel({id:'o1',status:'cancelled',payment_status:'paid',currency:'MYR',amount:900,installments:3,pay_splits:[30,40,30]},[1,2,3].map(q=>({id:'x'+q,seq:q,pct:[30,40,30][q-1],amount:300,method:'transfer',paid_at:'2026-12-01'})),f);return document.getElementById('t').innerText;},f);
 let ft=await fin({items:[{payment_ids:['x1'],status:'ok',note:''},{payment_ids:['x2'],status:'problem',note:'银行没有<b>'},{payment_ids:['x3'],status:null,note:''}],refunds:[{status:'done',due:900,refunded:600,kept:300,kept_reason:'订金不退'},{status:'open',due:50,can:true},{status:'open',due:90,approved:70}]});
 ok(/财务已对账[\s\S]*财务说有问题：银行没有<b>[\s\S]*等财务对账/.test(ft)&&/退 RM 600\.00，不退 RM 300\.00（订金不退）/.test(ft)&&/退款等店长批准：最多要退 RM 50\.00 · 去批准/.test(ft)&&/退款已批准，等财务付款 RM 70\.00/.test(ft),ft);ok(!/财务/.test(await fin(null)),'没开通时不显示');
 ok(!errors.length,'no page errors: '+errors.join(' | '));
 console.log('order actual payment: '+checks+' checks passed');
}finally{await browser.close();server.close();}})().catch(e=>{console.error(e);process.exit(1);});

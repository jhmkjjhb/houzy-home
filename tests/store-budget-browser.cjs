// 预算预测页：预算 vs 实际（超了标红，没分小类的算「其他」）；改预算不丢正在填的格子；复制上月、从工资表带出；
// 历史 6 个月利润；预测默认 = 前 3 个月平均收款、前 6 个月成本率、本月预算合计；保本收款 = 开销 ÷ (1 − 成本率)。
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const now=new Date().toLocaleDateString('en-CA',{timeZone:'Asia/Kuala_Lumpur'}).slice(0,7);
const shift=(m,n)=>{const [y,mo]=m.split('-').map(Number);return new Date(Date.UTC(y,mo-1+n,1)).toISOString().slice(0,7);};
const months=[1,2,3,4,5,6].map(i=>({store_id:'s1',month:shift(now,-i),currency:'MYR',income:i<=3?30000:20000,project_cost:i<=3?15000:10000,order_cost:0,overhead:8000}));
months.push({store_id:'s1',month:now,currency:'MYR',income:5000,project_cost:1000,order_cost:0,overhead:3000});
const fx={stores:[{id:'s1',name:'Austin'}],overhead:[{store_id:'s1',month:now,currency:'MYR',type:'rent',amount:6000},{store_id:'s1',month:now,currency:'MYR',type:'ads',amount:500},{store_id:'s1',month:now,currency:'MYR',type:'whatever',amount:300}],
 ov:{months,projects:[{store_id:'s1',currency:'MYR',state:'executing',contract:100000,received:40000}],orders:[{store_id:'s1',currency:'MYR',status:'paid',contract:8000,received:3000}]},
 budgets:{[shift(now,-1)]:[{item:'rent',amount:5000,currency:'MYR'},{item:'utility',amount:800,currency:'MYR'}]},
 runs:[{id:'r1',month:shift(now,-1)}],lines:[{store_id:'s1',gross:6000,epf_er:720,socso_er:104.15,eis_er:11.9},{store_id:'s1',gross:2500,epf_er:50,socso_er:30.65,eis_er:0}]};
const stub=`(()=>{const fx=${JSON.stringify(fx)};const calls=window.__calls=[];const saved={};
const q=t=>{const f={};const b={select(){return b},eq(k,v){f[k]=v;return b},lte(){return b},order(){return b},limit(){return b},in(){return b},
 upsert:async(r)=>{calls.push({upsert:t,rows:r});r.forEach(x=>{(saved[x.month]=saved[x.month]||{})[x.item]=x});return {error:null}},delete(){calls.push({del:t,f});return b},
 then(res){let d=[];if(t==='stores')d=fx.stores;if(t==='store_budgets')d=Object.values(saved[f.month]||{}).length?Object.values(saved[f.month]):(fx.budgets[f.month]||[]);if(t==='payroll_runs')d=fx.runs;if(t==='payroll_lines')d=fx.lines.filter(l=>!f.store_id||l.store_id===f.store_id);res({data:d,error:null})}};return b;};
window.supabase={createClient:()=>({auth:{getSession:async()=>({data:{session:{user:{id:'f'}}}})},from:q,rpc:async n=>({data:n==='finance_overhead_breakdown'?fx.overhead:n==='renovation_finance_overview'?fx.ov:null,error:null})})};})();`;
const server=http.createServer((q,s)=>{const p=path.join(process.cwd(),decodeURIComponent(new URL(q.url,'http://x').pathname));fs.readFile(p,(e,b)=>{if(e){s.writeHead(404);s.end();return;}s.writeHead(200,{'content-type':p.endsWith('.html')?'text/html; charset=utf-8':'application/javascript'});s.end(b);});});
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));const base=`http://127.0.0.1:${server.address().port}`;
const browser=await chromium.launch({channel:'chrome',headless:true});let checks=0;const ok=(v,m)=>{assert(v,m);checks++;};
try{
 const page=await browser.newPage({viewport:{width:1100,height:1400}});const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/*',r=>{const u=new URL(r.request().url());if(u.hostname==='127.0.0.1')return r.continue();if(u.pathname.includes('supabase'))return r.fulfill({contentType:'application/javascript',body:stub});return r.abort();});
 await page.goto(base+'/portal/budget.html');await page.waitForFunction(()=>document.querySelector('#budget tbody tr'));
 const cell=(item,i)=>page.locator(`#budget tr[data-item="${item}"] td`).nth(i).textContent();
 ok(await cell('rent',2)==='6,000.00'&&await cell('other',2)==='300.00','actual by item; unclassified type counts as 其他');
 await page.fill('[data-b="rent"]','5000');
 ok(/超 1,000\.00/.test(await cell('rent',3))&&await page.locator('#budget tr[data-item="rent"] td').nth(3).evaluate(e=>e.classList.contains('over')),'over budget shows 超 in red');
 await page.click('[data-b="ads"]');await page.keyboard.type('2000');
 ok(await page.inputValue('[data-b="ads"]')==='2000'&&await page.inputValue('[data-b="rent"]')==='5000','typing in another cell keeps both values');
 ok(/剩 1,500\.00/.test(await cell('ads',3)),'under budget shows 剩');
 ok(/7,000\.00/.test(await page.textContent('#budget tfoot')),'total budget updates while typing (5,000 + 2,000)');
 await page.click('#copy');ok(await page.inputValue('[data-b="utility"]')==='800'&&await page.inputValue('[data-b="rent"]')==='5000','copy last month fills its budget');
 await page.click('#from-pay');await page.waitForFunction(()=>/已按/.test(document.getElementById('msg').textContent));
 ok(await page.inputValue('[data-b="salary"]')==='8500'&&await page.inputValue('[data-b="statutory"]')==='916.7','from payroll: wages 6000+2500, employer contributions 916.70');
 await page.click('#save');await page.waitForFunction(()=>/预算已保存/.test(document.getElementById('msg').textContent));
 const up=await page.evaluate(()=>__calls.find(c=>c.upsert==='store_budgets').rows);ok(up.length===5&&up.every(r=>r.store_id==='s1'&&r.currency==='MYR'),'saves filled items for this store and month');
 const h=await page.textContent('#history');ok(h.includes('5,000.00')&&h.includes('（本月，未完）'),'history shows 6 months incl. this month marked unfinished');
 ok(await page.inputValue('#a-income')==='30000'&&await page.inputValue('#a-ratio')==='50'&&await page.inputValue('#a-overhead')==='17216.7','forecast defaults: 3-month avg income, 6-month cost ratio 75,000 ÷ 150,000 = 50%, this month budget total 17,216.70');
 const k=await page.textContent('#kpi');ok(/MYR -2,216\.70/.test(k.replace(/\s+/g,' ')),'monthly profit = 30,000 − 15,000 − 17,216.70 = −2,216.70: '+k.replace(/\s+/g,' '));
 ok(/34,433\.40/.test(k),'break-even = 17,216.70 ÷ 0.5 = 34,433.40');
 ok(/65,000\.00/.test(k)&&/2\.2 个月/.test(k),'signed-but-unpaid = 60,000 + 5,000, about 2.2 months of income');
 await page.fill('#a-income','40000');ok(/MYR 2,783\.30/.test((await page.textContent('#kpi')).replace(/\s+/g,' ')),'changing an assumption updates the forecast');
 ok(await page.locator('#forecast tbody tr').count()===3,'3-month forecast by default');
 ok(!errors.length,'no page errors: '+errors.join(' | '));
 console.log('store budget browser: '+checks+' checks passed');
}finally{await browser.close();server.close();}})().catch(e=>{console.error(e);process.exit(1);});

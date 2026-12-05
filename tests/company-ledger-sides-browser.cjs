// 公司总账分两边：马来西亚账户（马币，其他外币也算这边）和国内账户（人民币）。
// 一次只看一边：余额、收支汇总、待复核数、流水都只算这一边，免得两种钱混在一起看乱；换汇那种两边各一笔的，注明对面那笔。
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const E=(id,cur,dir,amt,st,desc,extra={})=>({id,currency:cur,direction:dir,amount:amt,status:st,description:desc,entry_date:'2026-12-0'+(id.length%9+1),entry_kind:'other',account_name:cur==='CNY'?'国内银行':'UOB 马币',...extra});
const entries=[E('m1','MYR','in',5000,'confirmed','客户 Tan 付款',{income_note:'JB-001'}),E('m2','MYR','out',800,'review','电费'),E('m3','MYR','out',20000,'confirmed','换汇给国内',{pair_key:'FX1',expense_id:'x',expense_where:'换汇'}),
 E('c1','CNY','in',95000,'confirmed','收到马来西亚换汇',{pair_key:'FX1',income_note:'换汇'}),E('c2','CNY','out',3000,'review','佛山瓷砖厂'),E('c3','CNY','out',1200,'review','物流'),E('s1','SGD','out',50,'review','新币小额')];
const stub=`(()=>{const ENTRIES=${JSON.stringify(entries)};
window.supabase={createClient:()=>({auth:{getSession:async()=>({data:{session:{user:{id:'fin'}}}})},
 from(t){const f={select(){return f},eq(){return f},order(){return f},limit(){return f},maybeSingle(){f.one=1;return f},then(ok){return Promise.resolve({data:t==='profiles'?{role:'finance',active:true}:ENTRIES,error:null}).then(ok)}};return f},
 functions:{invoke:async()=>({data:null,error:null})},
 rpc:async(n)=>{if(n==='company_ledger_summary')return {data:{review_count:4,currencies:[{currency:'CNY',income:95000,expense:0,net:95000},{currency:'MYR',income:5000,expense:20000,net:-15000}]},error:null};
  if(n==='finance_balances')return {data:[{account:'UOB 马币',kind:'bank',currency:'MYR',balance:-15800,count:3},{account:'国内银行',kind:'bank',currency:'CNY',balance:90800,count:3},{account:'谢庭个人垫付',kind:'advance',currency:'CNY',balance:4000,count:1}],error:null};
  return {data:null,error:null};}})};})();`;
const server=http.createServer((q,s)=>{const p=path.join(process.cwd(),decodeURIComponent(new URL(q.url,'http://x').pathname));fs.readFile(p,(e,b)=>{if(e){s.writeHead(404);s.end();return;}s.writeHead(200,{'content-type':p.endsWith('.html')?'text/html; charset=utf-8':'application/javascript'});s.end(b);});});
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));const base=`http://127.0.0.1:${server.address().port}`;
const browser=await chromium.launch({channel:'chrome',headless:true});const errors=[];let checks=0;const ok=(v,m)=>{assert(v,m);checks++;};
try{
 const page=await browser.newPage({viewport:{width:1200,height:1000}});page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/*',r=>{const u=new URL(r.request().url());if(u.hostname==='127.0.0.1')return r.continue();if(u.pathname.includes('supabase'))return r.fulfill({contentType:'application/javascript',body:stub});return r.fulfill({contentType:'application/javascript',body:''});});
 await page.goto(base+'/portal/company-ledger.html');await page.locator('#rows tr').first().waitFor();await page.locator('.bal-row').first().waitFor();
 const rows=()=>page.locator('#rows').innerText();
 // 默认马来西亚账户
 ok(await page.locator('[data-side="MYR"]').getAttribute('aria-pressed')==='true','opens on the Malaysia side');
 await page.locator('#status-filter').selectOption('');let t=await rows();ok(t.includes('电费')&&t.includes('客户 Tan')&&!t.includes('佛山瓷砖厂'),'Malaysia side lists ringgit entries only');
 ok(t.includes('新币小额'),'other foreign currency counts as the Malaysia side');
 ok(!(await page.locator('#balances').innerText()).includes('国内银行'),'Malaysia balances hide the China bank');
 ok(!(await page.locator('#totals').innerText()).includes('人民币'),'Malaysia totals do not mix in RMB');
 ok((await page.locator('#review-count').innerText())==='待复核 2','review count is this side only (电费 + 新币)');
 ok((await page.locator('#side-CNY').innerText()).includes('2 笔待复核'),'the other tab still shows its own pending count');
 ok(t.includes('换汇 ↔ 国内账户 收 ¥95,000')||/换汇 ↔ 国内账户 收 .*95,000/.test(t),'exchange shows the matching China-side entry: '+t.match(/换汇[^\n]*/)?.[0]);
 // 切到国内
 await page.locator('[data-side="CNY"]').click();t=await rows();
 ok(t.includes('佛山瓷砖厂')&&!t.includes('电费')&&!t.includes('新币小额'),'China side lists RMB only');
 const bal=await page.locator('#balances').innerText();ok(bal.includes('国内银行')&&bal.includes('谢庭个人垫付')&&!bal.includes('UOB'),'China balances: China bank + RMB advances');
 ok((await page.locator('#totals').innerText()).includes('人民币收支概览')&&!(await page.locator('#totals').innerText()).includes('马币收支'),'China totals are RMB only');
 ok(/换汇 ↔ 马来西亚账户 付/.test(t),'exchange on China side points back to Malaysia');
 ok(await page.locator('#f-currency').inputValue()==='CNY','new entries default to this side currency');
 await page.screenshot({path:'/private/tmp/claude-501/s/989106501952/scratchpad/ledger-cny.png'});
 await page.reload();await page.locator('#rows tr').first().waitFor();ok(await page.locator('[data-side="CNY"]').getAttribute('aria-pressed')==='true','remembers the last side on this device');
 ok(!errors.length,'no page errors: '+errors.join(' | '));
 console.log('ledger sides: '+checks+' checks passed');
}finally{await browser.close();server.close();}})().catch(e=>{console.error(e);process.exit(1);});

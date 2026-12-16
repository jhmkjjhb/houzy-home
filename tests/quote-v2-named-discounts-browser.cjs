// 用户 2026-12-16「优惠名自己可以加」：员工在报价器加多项「名称+金额」优惠；必须真的从合计里减，且报价单逐项列出（用法：node tests/quote-v2-named-discounts-browser.cjs <repo> <某个 .houzy-quote.json>）
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');const path=require('path'),fs=require('fs');const root=process.argv[2],d=JSON.parse(fs.readFileSync(process.argv[3],'utf8'));
let pass=0,fail=0;const chk=(n,c,x)=>{c?pass++:fail++;console.log((c?'PASS ':'FAIL ')+n+(c?'':' '+(x||'')));};
(async()=>{const b=await chromium.launch({channel:'chrome'});const p=await b.newPage({viewport:{width:1200,height:900}});p.on('dialog',x=>x.dismiss());const errs=[];p.on('pageerror',e=>errs.push(e.message));
await p.route('**/*',r=>{const u=new URL(r.request().url());if(u.hostname!=='houzyhome.com')return r.abort();const f=path.join(root,decodeURIComponent(u.pathname));if(!fs.existsSync(f))return r.fulfill({status:404,body:''});r.fulfill({body:fs.readFileSync(f),contentType:f.endsWith('.html')?'text/html':f.endsWith('.css')?'text/css':'application/javascript'});});
await p.addInitScript(pj=>{if(!sessionStorage.x){localStorage.setItem('houzy-quote-v2',pj);sessionStorage.x=1;}},JSON.stringify(d.project));
await p.goto('https://houzyhome.com/portal/quote-v2.html');await p.waitForFunction(()=>window.QV2);
// 找到有「加一项优惠」按钮的页签
for(const t of await p.$$eval('button',bs=>bs.map(b=>b.textContent.trim()).filter(t=>/^[①②③④⑤⑥]/.test(t)))){await p.locator('button',{hasText:t}).first().click();await p.waitForTimeout(300);if(await p.locator('[data-cdadd]').count())break;}
chk('settings show 「＋ 加一项优惠」',await p.locator('[data-cdadd]').count()===1);
const before=await p.evaluate(()=>{const T=window.__qv2.compute?null:null;return document.body.innerText.length});
await p.click('[data-cdadd]');await p.fill('[data-cdn="0"]','老客户优惠');await p.press('[data-cdn="0"]','Tab');await p.fill('[data-cda="0"]','2000');await p.press('[data-cda="0"]','Tab');await p.waitForTimeout(300);
await p.click('[data-cdadd]');await p.fill('[data-cdn="1"]','开业优惠');await p.press('[data-cdn="1"]','Tab');await p.fill('[data-cda="1"]','1,500');await p.press('[data-cda="1"]','Tab');await p.waitForTimeout(300);
const pl=await p.evaluate(()=>{return window.QV2.activePlan(window.__qv2.get()).discounts;});
chk('two named discounts saved on the plan (1,500 parsed as 1500)',JSON.stringify(pl)===JSON.stringify([{name:'老客户优惠',amt:2000},{name:'开业优惠',amt:1500}]),JSON.stringify(pl));
// 硬装 / 材料折扣的名称也能改（用户 2026-12-16「这个现在还不能改名」）：折数自动接在后面
await p.fill('input[data-clsoff="hard"]','5');await p.press('input[data-clsoff="hard"]','Tab');await p.waitForTimeout(300);
await p.fill('[data-clsname="hard"]','开业硬装优惠');await p.press('[data-clsname="hard"]','Tab');await p.waitForTimeout(300);
await p.locator('button',{hasText:'⑤ 报价单'}).first().click();await p.waitForTimeout(600);
const tx=await p.locator('.totals').first().innerText();
chk('each named discount is its own − line above 合计, and 共为您节省 counts them',/老客户优惠\s*−\s*RM 2,000/.test(tx)&&/开业优惠\s*−\s*RM 1,500/.test(tx)&&tx.indexOf('开业优惠')<tx.lastIndexOf('合计')&&(!tx.includes('共为您节省')||tx.includes('折扣 RM '+[...tx.matchAll(/−\s*RM ([\d,]+)/g)].reduce((t,m)=>t+Number(m[1].replace(/,/g,'')),0).toLocaleString('en-US'))),tx);
const nums=s=>Number((s.match(/RM ([\d,]+)/)||[,'0'])[1].replace(/,/g,''));
const g=nums(tx.split('合计').pop());const direct=nums(tx.split('工程直接费')[1]);const mg=nums(tx.split('管理费')[1]);
const offs=[...tx.matchAll(/−\s*RM ([\d,]+)/g)].reduce((t,m)=>t+Number(m[1].replace(/,/g,'')),0);
chk('renamed category discount shows the new name with the 折 rate',/开业硬装优惠（9\.5 折）\s*−\s*RM [\d,]+/.test(tx)&&!tx.includes('硬装施工优惠'),tx);
chk('total = direct + mgmt − all deductions (named discounts really reduce the price)',g===direct+mg-offs,`${g} vs ${direct}+${mg}-${offs}`);
for(const t of await p.$$eval('button',bs=>bs.map(b=>b.textContent.trim()).filter(t=>/^[①②③④⑥]/.test(t)))){await p.locator('button',{hasText:t}).first().click();await p.waitForTimeout(300);if(await p.locator('[data-cdadd]').count())break;}
await p.click('[data-cddel="0"]');await p.waitForTimeout(300);
chk('delete removes only that one',JSON.stringify(await p.evaluate(()=>{return window.QV2.activePlan(window.__qv2.get()).discounts;}))===JSON.stringify([{name:'开业优惠',amt:1500}]));
chk('no page errors',!errs.length,errs.join('|'));
console.log(pass+' pass, '+fail+' fail');await b.close();})();

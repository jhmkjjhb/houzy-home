// 待客户签署合计：只算还没签、也没作废的新增单（工项 + 材料），单独显示，不改「项目当前应收总额」；
// 签署或作废后重新渲染，合计跟着变。
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
(async()=>{const browser=await chromium.launch({channel:'chrome',headless:true});let checks=0;const ok=(v,m)=>{assert(v,m);checks++;};
try{
 const page=await browser.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.setContent('<!doctype html><meta charset="utf-8"><div id="project-additions"></div>');await page.evaluate(()=>{if(!crypto.randomUUID)crypto.randomUUID=()=>'00000000-0000-4000-8000-'+String(Math.random()).slice(2,14).padEnd(12,'0');});
 for(const f of ['finance-view.js','additions.js'])await page.addScriptTag({content:fs.readFileSync(path.join('portal/renovation',f),'utf8')});
 const draw=entries=>page.evaluate(entries=>{const base={category:'work',spec:'',qty:1,unit:'项',rate:0,payment_node:'增项确认后',created_by:'u1',line_items:[]};
  RenoAdditions.render({data:{original_total:100000,additions_total:2000,total:102000,entries:entries.map(e=>({...base,...e}))},project:{id:'p',state:'active',revision:1},actor:{id:'u1',role:'store_manager'},sb:{},onChange(){},canSave:()=>true});},entries);
 const box=async()=>(await page.locator('[data-pending-total]').innerText()).replace(/\s+/g,' ');
 const total=async()=>(await page.locator('#project-additions .grid').first().innerText()).match(/项目当前应收总额\s*(RM [\d,.]+)/)[1];
 const all=[{id:'w1',name:'加隔墙',amount:3780,signature_status:'pending'},{id:'m1',name:'材料单',category:'material',amount:1250.5,signature_status:'pending',line_items:[{name:'瓷砖',qty:10,unit:'片',rate:125.05}]},
  {id:'s1',name:'已签',amount:2000,signature_status:'signed'},{id:'v1',name:'作废的',amount:9999,signature_status:'pending',voided_at:'2026-12-05T01:00:00Z',void_reason:'填错'}];
 await draw(all);
 ok((await box()).includes('RM 5,030.50')&&(await box()).includes('2 张未签'),'pending = unsigned work 3,780 + unsigned materials 1,250.50; signed and voided left out: '+await box());
 ok(/不计入应收/.test(await box()),'labelled view-only, not in receivable');
 ok(await total()==='RM 102,000.00','current receivable total unchanged by pending sheets');
 await draw(all.map(e=>e.id==='w1'?{...e,signature_status:'signed'}:e));
 ok((await box()).includes('RM 1,250.50')&&(await box()).includes('1 张未签'),'after the customer signs one, the pending total drops: '+await box());
 await draw(all.map(e=>e.id==='w1'?{...e,signature_status:'signed'}:e.id==='m1'?{...e,voided_at:'2026-12-05T02:00:00Z',void_reason:'客户不要'}:e));
 ok((await box()).includes('RM 0.00')&&(await box()).includes('0 张未签'),'after voiding the last one it is zero: '+await box());
 // 已签的收成一行，点开看明细
 await draw(all);
 const sg=page.locator('details.reno-signed-entry');ok(await sg.count()===1&&/已签 · 点开看明细/.test(await sg.locator('summary').innerText())&&/RM 2,000\.00/.test(await sg.locator('summary').innerText()),'signed sheet folds into one line with name and amount');
 ok(!(await sg.evaluate(e=>e.open))&&!(await page.locator('details.reno-signed-entry article').isVisible()),'folded by default');
 await sg.locator('summary').click();ok(await page.locator('details.reno-signed-entry article').isVisible(),'click opens it');
 await sg.locator('summary').click();ok(!(await page.locator('details.reno-signed-entry article').isVisible()),'click again folds it');
 ok(await page.locator('article.customer-line:has-text("加隔墙")').isVisible(),'pending sheets stay open');
 ok(!errors.length,'no page errors: '+errors.join(' | '));
 console.log('addition pending total: '+checks+' checks passed');
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exit(1);});

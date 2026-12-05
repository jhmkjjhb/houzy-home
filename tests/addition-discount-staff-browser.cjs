// 增项打折要让人看得出来：填了原价的，店员卡片上显示原价、几折、优惠多少（和客户签署页一致），
// 店员不用点「改原价」就能确认客户会看到折扣；没填原价的待签增项提醒「客户看不到折扣」。
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
(async()=>{const browser=await chromium.launch({channel:'chrome',headless:true});let checks=0;const ok=(v,m)=>{assert(v,m);checks++;};
try{
 const page=await browser.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.setContent('<!doctype html><meta charset="utf-8"><div id="project-additions"></div>');await page.evaluate(()=>{if(!crypto.randomUUID)crypto.randomUUID=()=>'00000000-0000-4000-8000-'+String(Math.random()).slice(2,14).padEnd(12,'0');});
 for(const f of ['finance-view.js','additions.js'])await page.addScriptTag({content:fs.readFileSync(path.join('portal/renovation',f),'utf8')});
 await page.evaluate(()=>{const base={category:'work',spec:'1:2600mm*3000 隔墙',qty:84,unit:'平方呎',payment_node:'增项确认后',signature_status:'pending',created_by:'u1',line_items:[]};
  RenoAdditions.render({data:{original_total:100000,additions_total:0,total:100000,entries:[{...base,id:'a1',name:'二楼木框架隔墙',rate:45,list_rate:50,amount:3780},{...base,id:'a2',name:'没打折的',rate:30,list_rate:null,amount:2520}]},contractDiscount:{discount:15000,net:85000},project:{id:'p1',state:'confirmed',revision:1},actor:{id:'u1',role:'store_manager'},sb:{},onChange(){},canSave:()=>true});});
 const t=await page.locator('#project-additions').innerText();
 ok(/原价 RM 50\.00 × 84 = RM 4,200\.00 · 9 折 · 优惠 －RM 420\.00/.test(t),'discounted addition shows list price, 9 折 and the saving: '+(t.match(/原价[^\n]*/)||[''])[0]);
 ok(t.includes('本单合计：RM 3,780.00'),'the amount the customer pays is still the discounted total');
 ok(/没打折的[\s\S]*客户看不到折扣/.test(t),'an addition without a list price warns that the customer sees no discount');
 // 填增项：按整单折扣自动算；不勾可以填几折；也可以直接写折后价
 const f=k=>page.locator(`[data-field="${k}"]`);await page.locator('[data-new="work"]').click();
 ok(/按整单折扣（85 折/.test(await page.locator('#project-additions').textContent()),'whole-order option shows the contract discount (85,000 ÷ 100,000 = 85 折)');
 await f('qty').fill('203');await f('list_rate').fill('19');await f('whole').check();
 ok(await f('rate').inputValue()==='16.15'&&await f('rate').evaluate(e=>e.readOnly)&&await f('pct').isDisabled(),'ticked: 19 × 0.85 = 16.15, locked so it stays the whole-order price');
 ok(/RM 3,278\.45（原价 RM 3,857\.00，85 折，优惠 RM 578\.55）/.test(await page.locator('[data-preview]').innerText()),'preview shows total, original and saving: '+await page.locator('[data-preview]').innerText());
 await f('whole').uncheck();await f('pct').fill('9');ok(await f('rate').inputValue()==='17.10','unticked: a different discount per item (9 折 → 17.10)');
 await f('rate').fill('15');ok(await f('pct').inputValue()===''&&/RM 3,045\.00/.test(await page.locator('[data-preview]').innerText()),'typing the price directly still works and clears the 几折 box');
 await f('list_rate').fill('');await f('whole').check();ok(/请先填原价单价/.test(await page.locator('[data-feedback]').innerText()),'whole-order discount without a list price asks for it');
 ok(!errors.length,'no page errors: '+errors.join(' | '));
 console.log('addition discount staff: '+checks+' checks passed');
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exit(1);});

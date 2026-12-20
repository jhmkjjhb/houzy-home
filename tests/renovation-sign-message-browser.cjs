// The copied message must tell the owner which project and what changes, carry a short link and never show money
// (the link may land in a group chat). The short link must land on the right signing page.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');const assert=require('node:assert/strict');
const base=process.env.RENO_BASE_URL||'http://127.0.0.1:8137';
(async()=>{const browser=await chromium.launch();let checks=0;const ok=(v,m)=>{assert(v,m);checks++;};
try{
 const page=await browser.newPage({viewport:{width:390,height:844}});const errors=[];page.on('pageerror',e=>errors.push(e.message));
 let reply={status:200,body:'null'};
 await page.route('**/*',r=>{const u=new URL(r.request().url());if(u.hostname==='127.0.0.1')return r.continue();if(u.pathname.endsWith('renovation_sign_code_resolve'))return r.fulfill({status:reply.status,contentType:'application/json',headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*'},body:reply.body});return r.abort();});
 await page.goto(base+'/portal/renovation-sign.html');
 await page.evaluate(()=>{document.body.innerHTML='<div id="project-additions"></div><div id="project-deductions"></div>';Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async t=>{if(window.__deny)throw new Error('no');window.__copied=t;}}});});
 for(const f of ['sign-message.js','additions.js','deductions.js'])await page.addScriptTag({url:base+'/portal/renovation/'+f});
 const U='33333333-3333-4333-8333-333333333333',K='22222222-2222-4222-8222-222222222222';
 await page.evaluate(({U,K})=>{
  const project={id:'p',state:'confirmed',revision:1,contract_no:'TEST-1',address:'12 Jalan Test',customer_name:'客户名',customer_phone:'60101234567'},e=(id,o)=>({id,signing_token:K,category:'work',spec:'',qty:3,unit:'个',rate:777,amount:2331,payment_node:'增项确认后',signature_status:'pending',line_items:[],...o});
  RenoAdditions.render({data:{original_total:1,additions_total:0,total:1,entries:[e('a1',{name:'主卧增加插座',sign_code:'Ab3kP9xQ2m'}),e('a2',{name:'材料包（7项）',category:'material',sign_code:'Ab3kP9xQ2n',line_items:[1,2,3,4,5,6,7].map(n=>({name:'材料'+n,qty:n,unit:'片',rate:777}))}),e(U,{name:'旧库'})]},project,actor:{id:'u',role:'store_manager'},sb:{},onChange(){},canSave:()=>true});
  const d=(id,o)=>({id,signing_token:K,line_id:'1',line_name:'玄关鞋柜',original_amount:777,line_amount:777,discount_credit:777,reason:'x',status:'pending',partial:false,...o});
  RenoDeductions.render({data:{original_net:1,original_gross:1,deductions_total:0,current_total:1,lines:[],entries:[d('d1',{sign_code:'Zb3kP9xQ2m'}),d('d2',{partial:true,sign_code:'Zb3kP9xQ2n',status:'signed',signer_name:'A',signed_at:'2026-12-01T00:00:00Z'})]},project,sb:{},onChange(){},canSave:()=>true});
 },{U,K});
 const copy=async sel=>{await page.evaluate(s=>document.querySelector(s).click(),sel);await page.waitForTimeout(30);return page.evaluate(()=>window.__copied);};
 const one=await copy('[data-copy-sign="a1"]');console.log(one+'\n');
 ok(one.includes('新增项目确认')&&one.includes('TEST-1 · 12 Jalan Test')&&one.includes('1. 主卧增加插座 × 3 个'),'says which project and what is added');
 ok(one.includes(base+'/s/?Ab3kP9xQ2m\n')&&!one.includes(K),'short link only');
 const many=await copy('[data-copy-sign="a2"]');ok(many.includes('5. 材料5 × 5 片')&&!many.includes('材料6')&&many.includes('共 7 项'),'a bundle lists five materials then the total count');
 const old=await copy(`[data-copy-sign="${U}"]`);ok(old.includes(`/portal/renovation-sign.html?addition=${U}&sign=${K}`),'before the SQL is run the long link still works');
 const ded=await copy('[data-copy="d1"]');console.log(ded+'\n');ok(ded.includes('减项确认')&&ded.includes('玄关鞋柜（取消')&&ded.includes('/s/?Zb3kP9xQ2m'),'deduction says what is cancelled');
 const part=await copy('[data-copy="d2"]');ok(part.includes('部分减少')&&part.includes('已签署')&&!part.includes('并签名确认'),'partial and signed sheets are worded correctly');
 for(const t of [one,many,old,ded,part])ok(!/777|2,?331|RM/.test(t)&&!t.includes('60101234567')&&!t.includes('客户名'),'no money, name or phone in the message');
 await page.evaluate(()=>{window.__deny=true;document.querySelector('[data-copy-sign="a1"]').click();});await page.waitForTimeout(30);ok(await page.locator('#project-additions textarea').last().inputValue()===one,'manual copy box holds the full message');

 const code=base+'/s/?Ab3kP9xQ2m';
 for(const [kind,path] of [['addition','renovation-sign'],['deduction','renovation-deduction-sign']]){reply={status:200,body:JSON.stringify({kind,id:U,sign:K})};await page.goto(code);await page.waitForURL(`**/portal/${path}.html?${kind}=${U}&sign=${K}`);checks++;}
 reply={status:200,body:'null'};await page.goto(code);await page.waitForFunction(()=>document.body.innerText.includes('链接无效'));checks++;
 await page.goto(base+'/s/');await page.waitForFunction(()=>document.body.innerText.includes('链接无效'));checks++;
 reply={status:503,body:'{}'};await page.goto(code);await page.getByText('再试一次').waitFor();checks++;
 reply={status:200,body:JSON.stringify({kind:'addition',id:U,sign:K})};await page.goto(code+'&fbclid=abc');await page.waitForURL('**/portal/renovation-sign.html?**');checks++;
 ok(!errors.length,errors.join('|'));console.log('PASS '+checks+' sign message and short link checks');
}finally{await browser.close();}})().catch(e=>{console.error('FAIL:',e.message);process.exit(1);});

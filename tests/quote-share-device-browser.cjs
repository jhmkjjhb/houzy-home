// 为什么：报价被转发超限后客户要看到温馨提示（报价失效 + 联系我们），并且每次打开都要带同一个设备码，换网络不变。
// 用法：node tests/quote-share-device-browser.cjs "$PWD"
const {chromium}=require('/Users/xieting/.npm/_npx/9833c18b2d85bc59/node_modules/playwright');
const path=require('path'),fs=require('fs'),root=process.argv[2];
(async()=>{const b=await chromium.launch({channel:'chrome'});const ctx=await b.newContext();const p=await ctx.newPage();let ok=0,fail=0;const chk=(n,c)=>{console.log((c?'PASS ':'FAIL ')+n);c?ok++:fail++;};
await p.route('https://houzyhome.com/**',r=>{const u=new URL(r.request().url());const f=path.join(root,decodeURIComponent(u.pathname));if(!fs.existsSync(f))return r.fulfill({status:404,body:''});r.fulfill({body:fs.readFileSync(f),contentType:f.endsWith('.html')?'text/html':'application/javascript'});});
const devs=[];let reply={status:'revoked',reason:'too_many_devices'};
await p.route('**/rest/v1/rpc/quote_share_open',r=>{devs.push(JSON.parse(r.request().postData()).p_device);r.fulfill({contentType:'application/json',body:JSON.stringify(reply)});});
const url='https://houzyhome.com/portal/quote-share.html?s=430943ea-2e98-4e59-9fe1-43d4eb10df20&t=f9bb9d0b-96bc-4ca8-9442-72a475d8c54f';
const enter=async()=>{await p.goto(url);await p.fill('#code','7628');await p.click('#f button');await p.waitForTimeout(800);};
await enter();const t=await p.textContent('#app');
chk('温馨提示 shown',t.includes('温馨提示')&&t.includes('报价现已失效')&&t.includes('重新联系我们'));
chk('WhatsApp button',(await p.getAttribute('#app a','href')).startsWith('https://wa.me/60105898786?text='));
if(process.argv[3])await p.screenshot({path:process.argv[3]});
await enter();chk('device code sent',/^[A-Za-z0-9_-]{16,64}$/.test(devs[0]||''));chk('same device code on reopen',devs[0]===devs[1]);
reply={status:'revoked'};await enter();chk('manual revoke keeps old text',(await p.textContent('#app')).includes('旧链接已停用'));
console.log(ok+' pass, '+fail+' fail');await b.close();process.exit(fail?1:0);})();

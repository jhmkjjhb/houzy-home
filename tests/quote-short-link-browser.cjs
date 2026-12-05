const {chromium}=require('/Users/xieting/.npm/_npx/9833c18b2d85bc59/node_modules/playwright');
// 为什么：客户看到长串 portal/quote-share.html 链接不知道是什么；短链接 /quote/?k= 必须解回同一个 s/t，旧链接也要继续能开。用法：node tests/quote-short-link-browser.cjs "$PWD"
const path=require('path'),fs=require('fs'),root=process.argv[2];
const qk=(a,b)=>{const h=(a+b).replace(/-/g,'');let s='';for(let i=0;i<64;i+=2)s+=String.fromCharCode(parseInt(h.slice(i,i+2),16));return Buffer.from(s,'latin1').toString('base64').replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');};
const id='430943ea-2e98-4e59-9fe1-43d4eb10df20',tk='f9bb9d0b-96bc-4ca8-9442-72a475d8c54f';
(async()=>{const b=await chromium.launch({channel:'chrome'});const p=await b.newPage();let ok=0,fail=0;const chk=(n,c)=>{console.log((c?'PASS ':'FAIL ')+n);c?ok++:fail++;};
await p.route('https://houzyhome.com/**',r=>{const u=new URL(r.request().url());let f=path.join(root,decodeURIComponent(u.pathname));if(f.endsWith('/'))f+='index.html';
 if(!fs.existsSync(f))return r.fulfill({status:404,body:'nf'});r.fulfill({body:fs.readFileSync(f),contentType:f.endsWith('.html')?'text/html':f.endsWith('.png')?'image/png':'application/javascript'});});
const k=qk(id,tk);chk('k is 43 chars',k.length===43);
await p.goto('https://houzyhome.com/quote/?k='+k);await p.waitForURL(/quote-share/);let u=new URL(p.url());
chk('short link -> s',u.searchParams.get('s')===id);chk('short link -> t',u.searchParams.get('t')===tk);chk('zh no l',!u.searchParams.get('l'));
await p.goto('https://houzyhome.com/quote/?k='+k+'&l=en');await p.waitForURL(/quote-share/);u=new URL(p.url());chk('en kept',u.searchParams.get('l')==='en');
await p.goto('https://houzyhome.com/quote/?s='+id+'&t='+tk);await p.waitForURL(/quote-share/);u=new URL(p.url());chk('s/t passthrough',u.searchParams.get('t')===tk);
await p.goto('https://houzyhome.com/portal/quote-share.html?s='+id+'&t='+tk);await p.waitForTimeout(1500);chk('old link still shows gate',(await p.textContent('body')).includes('手机号'));
chk('og:image present',fs.readFileSync(root+'/quote/index.html','utf8').includes('og:image" content="https://houzyhome.com/images/og-quote-thumb.png'));
chk('og png exists',fs.statSync(root+'/images/og-quote-thumb.png').size<300000);
// 员工页生成的链接格式（同一函数文本）
const src=fs.readFileSync(root+'/portal/staff.html','utf8');const a=src.indexOf('const _qk=')+10,e=src.indexOf('const link=new URL',a);const qk2=eval('('+src.slice(a,e).replace(/;$/,'')+')');const v=fs.readFileSync(root+'/portal/quote-v2.html','utf8');const a2=v.indexOf('const _qk=')+10,e2=v.indexOf(' const u = new URL',a2);chk('quote-v2 _qk == test',eval('('+v.slice(a2,e2).replace(/;$/,'')+')')(id,tk)===k);chk('staff _qk == test',qk2(id,tk)===k);
console.log(ok+' pass, '+fail+' fail');await b.close();process.exit(fail?1:0);})();

// 为什么：专属文件多了不好找；文件名要带客户电话（纯数字、马来西亚号码 0 开头），在电脑或手机里打电话号码就能搜到。用户 2026-12-15 要求。
// 只改专属文件；PDF / Excel 会发给客户，文件名不带电话。
// 用法：node tests/quote-v2-export-filename-phone.cjs "$PWD"
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'/Users/xieting/.npm/_npx/9833c18b2d85bc59/node_modules/playwright');
const path=require('path'),fs=require('fs'),root=process.argv[2];
(async()=>{const b=await chromium.launch({channel:'chrome'});let ok=0,fail=0;const chk=(n,c,x='')=>{console.log((c?'PASS ':'FAIL ')+n+(c?'':' → '+x));c?ok++:fail++;};
const exportName=async(info)=>{const ctx=await b.newContext({acceptDownloads:true});const p=await ctx.newPage();
  await p.route('**/*',r=>{const u=new URL(r.request().url());if(u.hostname!=='houzyhome.com')return r.abort();const f=path.join(root,decodeURIComponent(u.pathname));if(!fs.existsSync(f))return r.fulfill({status:404,body:''});r.fulfill({body:fs.readFileSync(f),contentType:f.endsWith('.html')?'text/html':'application/javascript'});});
  await p.addInitScript(info=>{if(!localStorage.getItem('houzy-quote-v2'))localStorage.setItem('houzy-quote-v2',JSON.stringify({houseType:'',rooms:[],house:{},prices:{},info,plans:[{id:'A',name:'方案 A',specs:{},roomSpecs:{}}],planId:'A',mig:{shower:1},extras:[{name:'地柜 Base Cabinet',unit:'延尺',stage:'custom',qty:12,price:580,cost:0}]}));},info);
  await p.goto('https://houzyhome.com/portal/quote-v2.html');await p.waitForFunction(()=>window.QV2);
  const [d]=await Promise.all([p.waitForEvent('download',{timeout:10000}),p.evaluate(()=>{const b=document.createElement('button');b.setAttribute('data-export-project','');document.body.append(b);b.click();})]);
  const n=d.suggestedFilename();await ctx.close();return n;};
let n=await exportName({name:'Tan-Lee',phone:'+60 12-345 6789',address:'Jalan Test'});
chk('Malaysian +60 number becomes 0-prefixed digits in the file name',n.includes('-0123456789-'),n);
chk('client name with a dash stays whole, phone right after it',n.startsWith('HOUZY-报价-Tan-Lee-0123456789-'),n);
chk('still a quote file',n.endsWith('.houzy-quote.json'),n);
n=await exportName({name:'王先生',phone:'016 778 9900',address:'JB'});
chk('local number typed with spaces is saved as digits',n.includes('-0167789900-'),n);
n=await exportName({name:'李女士',phone:'+86 138 0013 8000',address:'深圳'});
chk('China number kept with its country code',n.includes('-8613800138000-'),n);
console.log(ok+' pass, '+fail+' fail');await b.close();process.exit(fail?1:0);})();

// 我的资料与电子名片：资料带出默认值（名字、电话、登录邮箱），改了名片马上变；
// 保存时照片先上传再存资料；下载的图片是公司统一版式、二维码指向本人 WhatsApp；通讯录文件带电话、公司、照片；
// 普通员工看同事名片只能看不能改，总经理能帮人填。
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const PHOTO='images/careers/houzy-careers.jpg';
const stub=role=>`(()=>{const calls=window.__calls=[];window.__qr=[];
const dir=[{profile_id:'u1',name:'陈小明',role:'${role}',phone_profile:'012-3456789',store_name:'Austin',store_address:'141, Jalan Mutiara Emas 10/19, Taman Mount Austin, 81100 Johor Bahru',card:null,me:true},
 {profile_id:'u2',name:'李美玲',role:'staff',phone_profile:'011-2223333',store_name:'Austin',store_address:'',card:{name_zh:'李美玲',name_en:'Mei Ling',title_zh:'设计师',title_en:'Designer',phone:'011-2223333',whatsapp:'',email:'',photo_path:''},me:false}];
window.QRCode=function(el,o){window.__qr.push(o.text);const c=document.createElement('canvas');c.width=c.height=o.width;c.getContext('2d').fillRect(0,0,10,10);el.append(c);};window.QRCode.CorrectLevel={M:0};
window.supabase={createClient:()=>({auth:{getSession:async()=>({data:{session:{user:{id:'u1',email:'xiaoming@houzyhome.com'}}}})},
 from(t){return {upsert:async(row,opt)=>{calls.push({upsert:t,row,opt});return {error:null};}}},
 storage:{from:b=>({upload:async(p,blob,o)=>{calls.push({upload:p,bucket:b,type:o.contentType,size:blob.size});return {error:null}},createSignedUrl:async()=>({data:{signedUrl:''},error:null})})},
 rpc:async n=>{calls.push({rpc:n});if(n==='staff_card_directory')return {data:dir,error:null};return {data:null,error:null};}})};})();`;
const server=http.createServer((q,s)=>{const p=path.join(process.cwd(),decodeURIComponent(new URL(q.url,'http://x').pathname));fs.readFile(p,(e,b)=>{if(e){s.writeHead(404);s.end();return;}s.writeHead(200,{'content-type':p.endsWith('.html')?'text/html; charset=utf-8':p.endsWith('.js')?'application/javascript':p.endsWith('.svg')?'image/svg+xml':'image/png'});s.end(b);});});
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));const base=`http://127.0.0.1:${server.address().port}`;
const browser=await chromium.launch({channel:'chrome',headless:true});let checks=0;const ok=(v,m)=>{assert(v,m);checks++;};
const open=async role=>{const page=await browser.newPage({viewport:{width:1200,height:1100},acceptDownloads:true});const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/*',r=>{const u=new URL(r.request().url());if(u.hostname==='127.0.0.1')return r.continue();if(u.pathname.includes('supabase'))return r.fulfill({contentType:'application/javascript',body:stub(role)});return r.fulfill({contentType:'application/javascript',body:''});});
 await page.goto(base+'/portal/me.html');await page.waitForFunction(()=>document.getElementById('name_zh').value!=='');return {page,errors};};
try{
 {const {page,errors}=await open('staff');
  ok(await page.inputValue('#name_zh')==='陈小明'&&await page.inputValue('#phone')==='012-3456789'&&await page.inputValue('#email')==='xiaoming@houzyhome.com','defaults come from the account (name, phone, login email)');
  await page.fill('#name_en','Alex Tan');await page.fill('#title_zh','设计顾问');await page.fill('#title_en','Design Consultant');
  ok(await page.evaluate(()=>__qr.at(-1))==='https://wa.me/60123456789','QR opens WhatsApp with the Malaysian number (012-3456789 → 60123456789)');
  await page.fill('#whatsapp','+65 8123 4567');ok(await page.evaluate(()=>__qr.at(-1))==='https://wa.me/6581234567','a separate WhatsApp number is used when given');
  const blank=await page.evaluate(()=>{const c=document.getElementById('card'),d=c.getContext('2d').getImageData(830,170,300,95).data;let ink=0;for(let i=0;i<d.length;i+=4)if(d[i]<120)ink++;return ink;});ok(blank>50,'name is drawn on the card');
  await page.locator('#photo').setInputFiles(PHOTO);await page.waitForFunction(()=>/照片已选好/.test(document.getElementById('msg').textContent));
  await page.fill('#phone','');await page.click('#save');ok(/请填手机/.test(await page.textContent('#msg')),'phone is required');await page.fill('#phone','012-3456789');
  await page.fill('#email','abc');await page.click('#save');ok(/邮箱格式不对/.test(await page.textContent('#msg')),'bad email refused');await page.fill('#email','xiaoming@houzyhome.com');
  await page.click('#save');await page.waitForFunction(()=>/已保存/.test(document.getElementById('msg').textContent));
  const c=await page.evaluate(()=>__calls);const up=c.find(x=>x.upload),sv=c.find(x=>x.upsert);
  ok(up&&up.bucket==='staff-photos'&&up.upload.startsWith('u1/')&&up.type==='image/jpeg','photo uploaded to the staff photo store under my id');
  ok(sv.row.profile_id==='u1'&&sv.row.photo_path===up.upload&&sv.row.name_en==='Alex Tan'&&sv.row.title_en==='Design Consultant'&&sv.opt.onConflict==='profile_id','card saved with the new photo and fields');
  ok(c.indexOf(up)<c.indexOf(sv),'photo is uploaded before the card is saved');
  const [png]=await Promise.all([page.waitForEvent('download'),page.click('#dl-png')]);ok(/陈小明-名片\.png$/.test(png.suggestedFilename()),'card image downloads: '+png.suggestedFilename());
  const pngPath=await png.path();ok(fs.statSync(pngPath).size>20000,'card image is a real full-size picture');fs.copyFileSync(pngPath,'/private/tmp/claude-501/s/989106501952/scratchpad/card.png');
  const [vcf]=await Promise.all([page.waitForEvent('download'),page.click('#dl-vcf')]);const v=fs.readFileSync(await vcf.path(),'utf8');
  ok(/^BEGIN:VCARD/.test(v)&&v.includes('FN:陈小明 Alex Tan')&&v.includes('TEL;TYPE=CELL:012-3456789')&&v.includes('ORG:HOUZY HOME SDN. BHD.;Austin')&&v.includes('TITLE:设计顾问 / Design Consultant')&&v.includes('PHOTO;ENCODING=b;TYPE=JPEG:'),'contact file has name, phone, company, title and photo');
  // 同事：只能看
  await page.click('[data-open="u2"]');await page.waitForFunction(()=>document.getElementById('name_zh').value==='李美玲');
  ok(await page.locator('#save').isHidden()&&await page.locator('#name_zh').evaluate(e=>e.readOnly),'a colleague\'s card is view-only for normal staff');
  ok(/只能看和下载/.test(await page.textContent('#editing')),'says why it cannot be edited');
  ok(!errors.length,'no page errors: '+errors.join(' | '));await page.close();}
 {const {page,errors}=await open('general_manager');
  await page.click('[data-open="u2"]');await page.waitForFunction(()=>document.getElementById('name_zh').value==='李美玲');
  ok(await page.locator('#save').isVisible()&&!(await page.locator('#name_zh').evaluate(e=>e.readOnly)),'general manager can fill in a colleague\'s card');
  await page.fill('#title_zh','高级设计师');await page.click('#save');await page.waitForFunction(()=>/已保存/.test(document.getElementById('msg').textContent));
  ok(await page.evaluate(()=>__calls.find(x=>x.upsert).row.profile_id)==='u2','saved against the colleague, not the manager');
  ok(!errors.length,'no page errors (manager): '+errors.join(' | '));await page.close();}
 console.log('staff card: '+checks+' checks passed');
}finally{await browser.close();server.close();}})().catch(e=>{console.error(e);process.exit(1);});

// 量尺照片：选照片 → 读 → 核对 → 对话改 → 填进报价。照片在页面里现画，不用真实客户的。AI 用假数据，标签剪裁是真的。
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright'),fs=require('fs'),path=require('path'),assert=require('node:assert/strict'),root=path.join(__dirname,'..'),Q=require('../portal/quote-v2-rules.js');let n=0;const ok=(c,m)=>{assert(c,m);n++;};
const stub=()=>{window.__login=window.__login??true;window.__calls=window.__calls||[];window.supabase={createClient:()=>({auth:{getSession:async()=>({data:{session:window.__login?{user:{id:'u'},access_token:'x'}:null}}),onAuthStateChange(){return {data:{subscription:{unsubscribe(){}}}}}},rpc:async()=>({data:[]}),functions:{invoke:async(f,{body:b})=>{window.__calls.push({f,...b});if(window.__fail){window.__fail--;return {error:{name:'x',context:{json:async()=>({error:'AI 服务繁忙，请稍后再试'})}}};}
 const dim=(value,axis,what)=>({value,raw:String(value),axis,what,doubt:''}),base=(+window.__calls.filter(c=>c.action==='read').length-1)*3;
 if(b.action==='read')return {data:{photos:b.images.map((_,index)=>({index,texts:[],dims:index===0?[dim(3600,'across','后墙'),dim(1000,'depth','侧墙'),dim(3000,'up','墙高')]:[dim(2400,'across','墙')],place:'卧室',place_written:false,scene:''}))}};
 if(b.action==='labels')return {data:{sheets:b.sheets.map((_,index)=>({index,rows:(index===0?['3600','1005','3000']:['2400']).map((v,i)=>({row:i+1,values:[v]}))}))}};
 if(b.action==='group')return {data:{rooms:[{name:'主卧',name_written:false,type:'master',level:2,level_sure:false,photos:['p1'],L:'p1.1',W:'p1.2',H:'p1.3',openings:[],items:[],note:'',ask:''},{name:'卧室',name_written:false,type:'bedroom',level:2,level_sure:false,photos:['p2'],L:'',W:'',H:'',openings:[],items:[],note:'',ask:'这是哪一间？'}],skipped:[]}};
 const r=b.state.rooms[0];return {data:{reply:'我准备在主卧加衣柜。',ops:[{op:'item_add',room:r.id,photo:'',index:null,field:'',value:null,text:'衣柜',kind:'衣柜',w:3600,h:3000,d:null}]}};}},from(){const q=new Proxy({},{get:(_,k)=>k==='then'?(a,b)=>Promise.resolve({data:[]}).then(a,b):()=>q});return q}})};};
(async()=>{const b=await chromium.launch({channel:'chrome',headless:true});try{
 const run=async(w,h)=>{const ctx=await b.newContext({viewport:{width:w,height:h}}),p=await ctx.newPage(),errs=[];p.setDefaultTimeout(8000);p.on('pageerror',e=>errs.push(e.message));p.on('dialog',d=>{errs.push('弹窗 '+d.message());d.accept();});
  await p.route('**/*',r=>{const u=new URL(r.request().url());if(u.pathname.endsWith('supabase.min.js'))return r.fulfill({contentType:'application/javascript',body:`(${stub})()`});if(u.hostname!=='houzyhome.com')return r.abort();const f=path.join(root,decodeURIComponent(u.pathname));if(!fs.existsSync(f))return r.fulfill({status:404,body:''});r.fulfill({body:fs.readFileSync(f),contentType:f.endsWith('.html')?'text/html':f.endsWith('.css')?'text/css':'application/javascript'});});
  const project={houseType:'terrace',info:{name:'测试',phone:'',address:''},rooms:Q.presetRooms('terrace'),house:{},extras:[],discount:0,plans:[{id:'A',name:'方案 A',specs:{},roomSpecs:{}}],planId:'A',prices:{}};
  await p.addInitScript(x=>{if(!sessionStorage.x){localStorage.setItem('houzy-quote-v2',x);sessionStorage.x=1;}},JSON.stringify(project));
  await p.goto('https://houzyhome.com/portal/quote-v2.html');await p.waitForFunction(()=>window.__qv2&&window.QV2_MEASURE);
  const get=()=>p.evaluate(()=>JSON.parse(JSON.stringify(window.__qv2.get()))),fits=()=>p.evaluate(()=>{const d=document.querySelector('#qv-ms');return d.scrollWidth<=d.clientWidth&&[...d.querySelectorAll('.ls,.st,.ct')].every(x=>x.scrollWidth<=x.clientWidth+1);});
  await p.locator('.tab[data-tab=house]').click();await p.locator('[data-measure]').click();
  const pics=await p.evaluate(()=>[['3600','1005','3000'],['2400']].map(v=>{const c=document.createElement('canvas');c.width=1080;c.height=1440;const g=c.getContext('2d');g.fillStyle='#8a8f88';g.fillRect(0,0,1080,1440);v.forEach((t,i)=>{g.save();g.translate(300+i*200,400+i*300);g.rotate(-.8*i);g.lineCap='round';g.strokeStyle='#86a8f0';g.lineWidth=11;g.beginPath();g.moveTo(-150,40);g.lineTo(150,40);g.stroke();g.strokeStyle='#ffa500';g.lineWidth=5;g.stroke();g.fillStyle='#ffa500';g.beginPath();g.roundRect(-24,-9,48,18,9);g.fill();g.fillStyle='#fff';g.font='13px sans-serif';g.textAlign='center';g.textBaseline='middle';g.fillText(t,0,1);g.restore();});return c.toDataURL('image/jpeg',.95).split(',')[1];}));
  const thumb=await p.evaluate(()=>{const c=document.createElement('canvas');c.width=210;c.height=157;return c.toDataURL('image/jpeg').split(',')[1];});
  const f=(name,s)=>({name,mimeType:'image/jpeg',buffer:Buffer.from(s,'base64')});await p.locator('#ms-file').setInputFiles([f('1.jpg',pics[0]),f('2.jpg',pics[1]),f('2_thumb.jpg',thumb)]);
  await p.getByText('已选 2 张').waitFor();ok(/1 张是缩略图/.test(await p.textContent('#qv-ms')),'缩略图不算进去');ok(await fits(),'选照片页不左右滑');
  await p.evaluate(()=>window.__login=false);await p.click('[data-ms=read]');await p.locator('#qv-ms [role=alert]').waitFor();ok(/登录/.test(await p.textContent('#qv-ms [role=alert]')),'没登录会说明');
  await p.evaluate(()=>{window.__login=true;window.__fail=1;});await p.click('[data-ms=read]');await p.waitForFunction(()=>/繁忙/.test(document.querySelector('#qv-ms [role=alert]')?.textContent||''));ok(await p.getByText('已选 2 张').count()===1,'失败后照片还在');
  await p.click('[data-ms=read]');await p.locator('#qv-ms .rm2').first().waitFor();
  const calls=await p.evaluate(()=>window.__calls.map(c=>[c.action,c.sheets?.length,c.images?.length]));ok(calls.some(c=>c[0]==='labels'&&c[1]===2),'两张都剪出了标签 '+JSON.stringify(calls));
  const n3=await p.evaluate(async s=>{const i=new Image();i.src='data:image/jpeg;base64,'+s;await i.decode();const c=document.createElement('canvas');c.width=i.width;c.height=i.height;c.getContext('2d').drawImage(i,0,0);const o=new Image();o.src=QV2_MEASURE.labelSheet(c);await o.decode();return o.height/90;},pics[0]);ok(n3===3,'三个标签都剪到、线不算 '+n3);
  let t=await p.textContent('#qv-ms .ls');ok(/放大看是 1005/.test(t)&&/这是哪一间/.test(t)&&/没量：长、宽、高/.test(t)&&/还有 2 处红色/.test(t),'红色提示');ok(await fits(),'核对页不左右滑');
  const W=p.locator('#qv-ms .nums input').nth(1);ok(await W.inputValue()==='1005','用放大后的数字');
  if(process.env.SHOT)await p.screenshot({path:process.env.SHOT.replace('.png',`-${w}-rooms.png`)});
  await p.click('[data-ms=alt]');ok(await W.inputValue()==='1000'&&/还有 1 处红色/.test(await p.textContent('#qv-ms .ls')),'可以直接选回第一次的数字');await p.click('[data-ms=undo]');ok(await W.inputValue()==='1005');
  if(w<820)await p.click('[data-ms=tab][data-t=chat]');await p.fill('#ms-say','主卧这面墙做衣柜，到顶');await p.keyboard.press('Enter');await p.locator('[data-ms=yes]').waitFor();
  ok(await p.evaluate(()=>window.__calls.at(-1).message)==='主卧这面墙做衣柜，到顶');ok(await p.locator('#qv-ms [id$="items0w"]').count()===0,'确认前没改');ok(await fits(),'对话不左右滑');if(process.env.SHOT)await p.screenshot({path:process.env.SHOT.replace('.png',`-${w}-chat.png`)});
  await p.click('[data-ms=yes]');ok(await p.locator('#qv-ms [id$="items0w"]').first().inputValue()==='3600','确认后才改');
  await p.click('[data-ms=undo]');ok(await p.locator('#qv-ms [id$="items0w"]').count()===0,'可以撤销');
  await p.fill('#ms-say','主卧做衣柜');await p.click('[data-ms=send]');await p.locator('[data-ms=yes]').waitFor();await p.click('[data-ms=yes]');
  // 关掉网页再打开，草稿还在
  await p.waitForTimeout(200);await p.reload();await p.waitForFunction(()=>window.__qv2);await p.locator('.tab[data-tab=house]').click();await p.locator('[data-measure]').click();await p.locator('#qv-ms .rm2').first().waitFor();ok(await p.locator('#qv-ms [id$="items0w"]').first().inputValue()==='3600','重开还在');
  await p.locator('#qv-ms .ph button').first().click();await p.locator('#ms-move').waitFor();await p.click('[data-ms=unview]');
  await p.locator('#qv-ms [data-k=on]').nth(1).uncheck();const pre=await get(),m0=pre.rooms.find(r=>r.type==='master');ok(!m0.measured,'填之前报价没动');
  await p.click('[data-ms=fill]');await p.click('[data-ms=cyes]');await p.getByText('已经填进报价').waitFor();const P=await get(),m=P.rooms.find(r=>r.id===m0.id);
  ok(P.rooms.length===pre.rooms.length&&m.L===11.81&&m.W===3.3&&m.H===9.84&&m.measured&&m.packs.includes('wardrobe')&&m.vals.wardrobe.w===11.81&&m.vals.wardrobe.h===9.84,'填进原来的主人房 '+JSON.stringify([m.L,m.W,m.H,m.packs]));
  ok(P.rooms.filter(r=>r.id!==m0.id).every(r=>!r.measured),'没勾的房间不动');ok(await p.evaluate(id=>JSON.parse(localStorage.getItem('houzy-quote-v2-images')).rooms[id].length,m0.id)===1,'照片附到房间');
  await p.click('[data-ms=cno]');await p.click('[data-ms=close]');ok(!errs.length,'无报错 '+errs);await ctx.close();};
 await Promise.all([run(1300,900),run(390,844)]);console.log(`quote measure browser: ${n} checks passed`);
}finally{await b.close();}})().catch(e=>{console.error(e);process.exit(1);});

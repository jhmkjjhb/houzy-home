'use strict';
// 施工监理手机页。内部监理用自己的账号登录；外部监理用门店给的链接 + 4 位验证码。
// 页面上没有任何金额。照片拍完先在手机上印好水印（日期时间、位置、工地、监理、记录类型）再上传。
(()=>{
 const E=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const URL_SB='https://csabbxiijzghooppayae.supabase.co',KEY='sb_publishable__9KY2RRSxb1excfVxBTH_Q_5HtFWxmH',BUCKET='renovation-fulfillment';
 const params=new URLSearchParams(location.search),sid=params.get('site'),token=params.get('t');
 const uuid=s=>/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(s||'');
 const KIND={log:'工地日志',arrival:'到货点收',start:'开工',finish:'完工',inspection:'验收',issue:'问题',delay:'延误',pause:'停工',order:'登记下单',schedule:'施工排期',factory_send:'发给工厂确认',factory_void:'撤销签字链接',making:'开始生产',shipped:'登记出货',edit:'改到货日 / 单号',undo:'撤回上一步',flag_issue:'材料有问题',resolve_issue:'问题已解决'};
 const REASON={factory:'工厂',owner:'业主',weather:'天气',crew:'施工方',other:'其他'};
 const STAGE={pending:'待处理',confirmed:'待下单',ordered:'已下单',arrived:'已到货',scheduled:'已排期',working:'施工中',done:'已完成'};
 // 验收节点：每个节点要拍照逐项打勾
 const CHECKS={
  '水电隐蔽验收':['线管走向和图纸一致','强弱电间距 30cm 以上','水管打压 0.8MPa、30 分钟不掉压','开关插座底盒高度一致'],
  '防水闭水验收':['闭水 48 小时，楼下无渗水','淋浴区防水上墙 1.8 米','地漏、管根加强处理','门槛石挡水'],
  '泥水验收':['敲击无空鼓','2 米靠尺平整度 ≤2mm','砖缝宽度一致','排水坡度正确，不积水'],
  '木工 / 柜体安装验收':['柜体水平、垂直','门板缝隙均匀','五金开合顺畅','尺寸、颜色和定稿图纸一致'],
  '油漆验收':['墙面平整无裂纹','阴阳角顺直','颜色和样板一致','无流坠、无透底'],
  '交房验收':['全屋清洁完成','通水通电全部测试','门窗、五金正常','遗留问题全部处理']
 };
 let sb,el,auth=null,site=null,list=null,busy=false,fix=null,place='';
 // 员工写的清单备注 / 做法（只读）。每个工地读一次，失败就不显示
 let notes={},notesFor=null;
 function loadNotes(){const id=site?.project?.id;if(!id||notesFor===id)return;notesFor=id;notes={};sb.rpc('renovation_site_line_notes',{p_project:id,p_auth:auth?{sid:auth.sid,token:auth.token,code:auth.code}:null}).then(({data,error})=>{if(error||!data||site?.project?.id!==id)return;notes=data;if(Object.keys(notes).length)render();}).catch(()=>{});}
 const today=()=>site?.today||new Date().toLocaleDateString('en-CA',{timeZone:'Asia/Kuala_Lumpur'});
 const say=(t,err)=>{const m=document.getElementById('site-msg');if(!m)return;m.textContent=t||'';m.className=err?'site-msg error':'site-msg';};

 // ── 定位：打开页面就开始找，拍照时用最新的位置 ──
 function locate(){
  if(!navigator.geolocation)return Promise.resolve(fix);
  return new Promise(ok=>navigator.geolocation.getCurrentPosition(p=>{fix={lat:+p.coords.latitude.toFixed(6),lng:+p.coords.longitude.toFixed(6),acc:Math.round(p.coords.accuracy),at:Date.now()};nameIt(fix);ok(fix);},()=>ok(fix),{enableHighAccuracy:true,timeout:8000,maximumAge:60000}));
 }
 // 坐标转成地址（OpenStreetMap，只发经纬度；拿不到就只印经纬度）
 const placeCache={};
 async function nameIt(f){
  const k=f.lat.toFixed(3)+','+f.lng.toFixed(3);if(placeCache[k]!==undefined){place=placeCache[k];return;}
  try{const r=await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=17&accept-language=zh,en&lat=${f.lat}&lon=${f.lng}`,{referrerPolicy:'no-referrer'});
   const j=await r.json();const a=j.address||{};place=placeCache[k]=[a.road,a.suburb||a.neighbourhood,a.city||a.town||a.village].filter(Boolean).join(', ')||'';}
  catch(e){placeCache[k]='';}
 }

 // ── 照片原始拍摄时间（相册照片用，读 JPEG 里的 EXIF DateTimeOriginal）──
 function exifTime(buf){
  try{const v=new DataView(buf);if(v.getUint16(0)!==0xFFD8)return null;let o=2;
   while(o<v.byteLength-4){const m=v.getUint16(o),len=v.getUint16(o+2);
    if(m===0xFFE1&&v.getUint32(o+4)===0x45786966){const t=o+10,le=v.getUint16(t)===0x4949,g16=x=>v.getUint16(t+x,le),g32=x=>v.getUint32(t+x,le);
     const scan=(ifd,want)=>{const n=g16(ifd);for(let i=0;i<n;i++){const e=ifd+2+i*12;if(g16(e)===want)return e;}return 0;};
     const ex=scan(g32(4),0x8769);if(!ex)return null;const d=scan(g32(ex+8),0x9003)||scan(g32(4),0x0132);if(!d)return null;
     const at=g32(d+8);let s='';for(let i=0;i<19;i++)s+=String.fromCharCode(v.getUint8(t+at+i));
     const m2=/^(\d{4}):(\d\d):(\d\d) (\d\d):(\d\d)/.exec(s);return m2?`${m2[1]}-${m2[2]}-${m2[3]} ${m2[4]}:${m2[5]}`:null;}
    o+=2+len;}
  }catch(e){}return null;
 }
 async function sha256(buf){return [...new Uint8Array(await crypto.subtle.digest('SHA-256',buf))].map(b=>b.toString(16).padStart(2,'0')).join('');}
 const WEEK='日一二三四五六';
 // ── 水印相机：照片缩到最长 1600px，左下角印水印，压成 JPEG ──
 async function watermark(file,source,kindLabel){
  const buf=await file.arrayBuffer(),hash=await sha256(buf),shot=exifTime(buf);
  const bmp=await createImageBitmap(file,{imageOrientation:'from-image'});
  const scale=Math.min(1,1600/Math.max(bmp.width,bmp.height)),w=Math.round(bmp.width*scale),h=Math.round(bmp.height*scale);
  const c=document.createElement('canvas');c.width=w;c.height=h;const g=c.getContext('2d');g.drawImage(bmp,0,0,w,h);bmp.close?.();
  const now=new Date(),kl=new Date(now.toLocaleString('en-US',{timeZone:'Asia/Kuala_Lumpur'}));
  const hhmm=`${String(kl.getHours()).padStart(2,'0')}:${String(kl.getMinutes()).padStart(2,'0')}`;
  const date=`${kl.getFullYear()}-${String(kl.getMonth()+1).padStart(2,'0')}-${String(kl.getDate()).padStart(2,'0')} 星期${WEEK[kl.getDay()]}`;
  const loc=fix?`${place?place+' · ':''}${fix.lat}, ${fix.lng}（±${fix.acc}m）`:'未取得定位';
  const lines=[`📍 ${loc}`,`🏠 ${site.project.contract_no} · ${site.project.address||''}`,`👷 ${site.supervisor.name} · ${kindLabel}`];
  if(source==='album')lines.unshift(`⚠ 相册照片${shot?' · 原拍摄 '+shot:' · 无原拍摄时间'}`);
  const u=Math.max(14,Math.round(w/42)),pad=Math.round(u*.8),big=Math.round(u*2.6);
  g.font=`700 ${big}px system-ui,-apple-system,"PingFang SC",sans-serif`;const tw=g.measureText(hhmm).width;
  g.font=`500 ${u}px system-ui,-apple-system,"PingFang SC",sans-serif`;
  const maxW=Math.min(w-pad*2,Math.max(tw+u*12,...lines.map(l=>g.measureText(l).width))+pad*2);
  const boxH=pad+big+u*.6+lines.length*u*1.45+pad*.6,x=pad,y=h-boxH-pad;
  g.fillStyle='rgba(0,0,0,.45)';g.fillRect(x,y,maxW,boxH);g.fillStyle='#c8a96e';g.fillRect(x,y,Math.max(4,u/4),boxH);
  g.fillStyle='#fff';g.textBaseline='top';g.font=`700 ${big}px system-ui,-apple-system,"PingFang SC",sans-serif`;g.fillText(hhmm,x+pad,y+pad);
  g.font=`500 ${u}px system-ui,-apple-system,"PingFang SC",sans-serif`;g.fillText(date,x+pad+tw+u,y+pad+big-u*1.3);
  lines.forEach((l,i)=>{let s=l;while(g.measureText(s).width>maxW-pad*2&&s.length>4)s=s.slice(0,-2);if(s!==l)s=s.slice(0,-1)+'…';g.fillText(s,x+pad,y+pad+big+u*.6+i*u*1.45);});
  g.font=`700 ${Math.round(u*.8)}px system-ui,sans-serif`;g.globalAlpha=.7;g.fillText('HOUZY HOME 工地记录',w-pad-g.measureText('HOUZY HOME 工地记录').width,pad);g.globalAlpha=1;
  const blob=await new Promise(r=>c.toBlob(r,'image/jpeg',.85));
  return {blob,preview:URL.createObjectURL(blob),meta:{sha256:hash,taken_at:now.toISOString(),lat:fix?.lat??null,lng:fix?.lng??null,source,shot_at:shot}};
 }
 async function upload(p){
  const path=`${site.project.id}/site/${site.supervisor.id}/${crypto.randomUUID()}.jpg`;
  const {error}=await sb.storage.from(BUCKET).upload(path,p.blob,{contentType:'image/jpeg',upsert:false});
  if(error)throw new Error('照片上传失败：'+error.message);
  return {...p.meta,path};
 }

 // ── 读数据 ──
 const rpcAuth=()=>auth?{sid:auth.sid,token:auth.token,code:auth.code}:null;
 // 设计图纸：只显示每张图的最新版；签名链接 1 小时有效，按需取
 const designUrls={};
 const linkOf=f=>{if(f?.mime!=='text/uri-list')return '';const u=String(f.path||'').slice(42);return /^https?:\/\//i.test(u)?u:'';};
 function designList(){
  const KIND={render:'效果图',drawing:'施工图'};
  return (site.design||[]).map(f=>{const l=linkOf(f),u=l||designUrls[f.path],img=/^image\//.test(f.mime||'');
   return `<a class="site-design" ${u?`href="${E(u)}" target="_blank" rel="noopener"`:''}>${img&&u?`<img src="${E(u)}" alt="${E(f.title)}" loading="lazy">`:`<span class="site-design-ico">${l?'🔗':img?'🖼':'PDF'}</span>`}<span><b>${E(f.title)}</b><small>${KIND[f.kind]||''} · 第 ${E(f.version)} 版</small></span></a>`;}).join('');
 }
 async function fillDesign(){
  const need=(site?.design||[]).filter(f=>f.mime!=='text/uri-list').map(f=>f.path).filter(p=>!designUrls[p]);if(!need.length)return;
  try{const {data}=await sb.storage.from(BUCKET).createSignedUrls(need,3600);let got=0;for(const x of data||[])if(x.signedUrl){designUrls[x.path]=x.signedUrl;got++;}
   const box=document.querySelector('[data-design]');if(got&&box)box.innerHTML=designList();}catch(e){}
 }
 async function reload(){
  if(auth){const {data,error}=await sb.rpc('renovation_site_open',{p_sid:auth.sid,p_token:auth.token,p_code:auth.code});if(error||!data||data.status!=='ok')return gate(data?.status==='ended'?'这个链接已停用，请联系门店。':'验证已过期，请重新输入验证码。');site=data.site;}
  else{const {data,error}=await sb.rpc('renovation_site_view',{p_project:site.project.id});if(error)throw error;site=data;}
  render();
 }
 async function post(kind,data){
  const {data:r,error}=await sb.rpc('renovation_site_post',{p_project:site.project.id,p_auth:rpcAuth(),p_kind:kind,p_data:data});
  if(error)throw new Error(error.message);site=r.site;render();
 }

 // ── 外部监理：输入验证码 ──
 function gate(note=''){
  el.innerHTML=`<section class="site-card"><h2>输入验证码</h2><p>请输入门店另外发给你的 <b>4 位验证码</b>。</p><label>验证码<input data-code inputmode="numeric" maxlength="4" autocomplete="one-time-code"></label><button type="button" data-verify class="site-primary">进入工地</button><p class="site-msg" role="status">${E(note)}</p></section>`;
  const input=el.querySelector('[data-code]'),go=async()=>{const v=input.value.trim();if(!/^\d{4}$/.test(v)){el.querySelector('.site-msg').textContent='请输入 4 位数字。';return;}
   const {data,error}=await sb.rpc('renovation_site_open',{p_sid:sid,p_token:token,p_code:v});
   if(error||!data)return gate('链接无效，请联系门店重新发送。');
   if(data.status==='wrong_code')return gate(`验证码不正确，还可以试 ${data.remaining} 次。`);
   if(data.status==='locked')return gate('验证码错太多次，链接已锁定，请联系门店。');
   if(data.status==='ended')return gate('这个链接已停用，请联系门店。');
   auth={sid,token,code:v};try{sessionStorage.setItem('site-code-'+sid,v);}catch(e){}site=data.site;render();};
  el.querySelector('[data-verify]').onclick=go;input.onkeydown=e=>{if(e.key==='Enter')go();};input.focus();
 }

 // ── 内部监理：我的工地 ──
 // ── 工序：用施工计划算每道工序的日期、进度、是否超期 ──
 const md=d=>d?String(d).slice(5):'';
 const dayDiff=(a,b)=>Math.round((new Date(b)-new Date(a))/864e5);
 function stagesOf(s){
  const P=window.RenoSitePlan?.build(s);if(!P||!P.tasks.length)return [];
  const plan=s.project.phase_plan||{},order=P.phases.map(p=>p.key),t=s.today||today();
  return P.tasks.slice().sort((a,b)=>order.indexOf(a.key)-order.indexOf(b.key)).map(tk=>{
   const pl=plan[tk.key]||{start:tk.start,end:tk.end},all=tk.lines.length,done=tk.lines.filter(l=>l.stage==='done').length,fin=all>0&&done===all;
   return {key:tk.key,name:tk.name,start:pl.start,end:pl.end,all,done,fin,late:!fin&&pl.end&&pl.end<t?dayDiff(pl.end,t):0,lines:tk.lines};
  });
 }
 // 一个工地的概况：现在在哪道工序、落后几天
 function summary(s){
  const st=stagesOf(s),cur=st.findIndex(x=>!x.fin),late=st.reduce((m,x)=>Math.max(m,x.late),0);
  return {st,cur,curName:cur<0?(st.length?'全部完成':'未排工序'):st[cur].name,late};
 }
 const bar=(st,cur,late)=>`<div class="sx-bar" style="grid-template-columns:repeat(${Math.max(st.length,1)},minmax(0,1fr))">${st.map((x,i)=>`<i class="${x.fin?'d':i===cur?(late?'l':'c'):''}" title="${E(x.name)}"></i>`).join('')}</div>`;

 // ── 内部监理：我的工地（多工地总览）──
 let briefs={};
 function renderList(){
  const rows=list.map(p=>{const b=briefs[p.project_id],sm=b?summary(b):null;return {p,sm,score:(p.open_issues?4:0)+(sm?.late?3:0)+(p.logged_today||p.duty==='follow'?0:1)+(p.arriving?1:0)};}).sort((a,b)=>b.score-a.score);
  const n=k=>rows.filter(k).length;
  // 全部都是跟单的人：看材料，不看监理那套（日志、巡场、问题）
  const follow=list.length>0&&list.every(p=>p.duty==='follow'),mats=k=>Object.values(briefs).reduce((t,b)=>t+matGroups(b)[k].length,0);
  const tiles=follow?[[list.length,'我跟的单','','site'],[mats('order'),'材料待下单','warn','orders'],[mats('late'),'到货逾期','bad','delay'],[mats('way'),'等到货','','orders']]:[[list.length,'在管工地','','site'],[n(r=>r.sm?.late),'进度落后','bad','delay'],[list.reduce((t,p)=>t+(p.open_issues||0),0),'问题未处理','warn','issue'],[n(r=>!r.p.logged_today&&r.p.duty!=='follow'),'今天未交日志','','mine']];
  el.innerHTML=`<section class="site-head"><p class="site-eyebrow">${follow?'HOUZY 跟单':'HOUZY 施工监理'}</p><h1>${follow?'我跟的整装单':'我的工地'}</h1>${auth?'':'<p translate="no"><span data-greet="hi" hidden></span><br><span data-greet="say" hidden></span></p>'}<div class="sx-tiles">${tiles.map(([v,l,c,k])=>`<div><i class="ti">${window.HZLI?HZLI(k):''}</i><b class="${v?c:''}">${v}</b><span>${l}</span></div>`).join('')}</div>${auth?'':'<a class="sx-pay" href="work-calendar.html">📅 工作日历 · '+(follow?'我的事项':'我的事项和巡场')+'（可拖动改期、到点提醒）</a><a class="sx-pay" href="me.html">👤 我的资料 · 工资单 · 电子名片</a>'}</section>
  ${!auth&&window.HouzyPush?'<section class="site-card" id="push-box"></section>':''}
  ${window.RenoSiteCal&&list.length&&!follow?RenoSiteCal.html({sb,list,briefs,stagesOf,today,rerender:()=>{if(!site)renderList();}}):''}
  ${list.length?`<p class="sx-sub">按紧急程度排，红色的先处理</p>${rows.map(({p,sm})=>{
   const m=p.duty==='follow'&&briefs[p.project_id]?matGroups(briefs[p.project_id]):null;
   const flags=m?[m.late.length?`<span class="bad">⚠ 到货逾期 ${m.late.length} 项</span>`:'',m.order.length?`<span class="warn">待下单 ${m.order.length} 项</span>`:'',m.way.length?`<span>等到货 ${m.way.length} 项</span>`:'','<span>我跟单</span>'].join(''):[p.open_issues?`<span class="bad">⚠ ${p.open_issues} 个问题未处理</span>`:'',p.arriving?`<span>今天到货 ${p.arriving} 项</span>`:'',p.duty==='follow'?'<span>我跟单</span>':p.logged_today?'<span class="ok">今天日志已交 ✓</span>':'<span class="warn">今天日志未交</span>'].join('');
   const days=p.handover_on?dayDiff(today(),p.handover_on):null;
   return `<button type="button" class="site-card sx-site" data-open="${p.project_id}"><span class="sx-top"><span><b>${E(p.address||p.contract_no)}</b><small>${E(p.contract_no)}${days!==null?` · 交房${days>=0?'还有 '+days+' 天':'已过 '+(-days)+' 天'}`:''}</small></span>${sm?`<em class="${sm.late?'bad':'ok'}">${sm.late?'落后 '+sm.late+' 天':'正常'}</em>`:''}</span>
    ${sm?`<span class="sx-now"><b>${E(sm.curName)}</b>${sm.cur>=0?`<small>第 ${sm.cur+1}/${sm.st.length} 道工序</small>`:''}</span>${bar(sm.st,sm.cur,sm.late)}`:'<span class="sx-now"><small>正在读取进度…</small></span>'}
    <span class="sx-flags">${flags}</span></button>`;}).join('')}`:'<section class="site-card"><p>还没有分配给你的工地，请联系店长。</p></section>'}`;
  if(!auth&&window.HouzyPush){const pb=document.getElementById('push-box');if(pb&&!pb.dataset.on){pb.dataset.on='1';HouzyPush.mount(pb,sb);}}
 }

 // ── 工地页：今天 / 进度 / 清单 / 图纸 / 记录 ──
 let tab='today';
 function todo(){
  const t=today(),out=[];
  for(const w of site.work_orders){
   const arriving=w.items.filter(i=>i.stage==='ordered'),startable=w.items.filter(i=>i.kind==='work'&&['pending','scheduled'].includes(i.stage)),finishable=w.items.filter(i=>(['custom','stock'].includes(i.kind)&&i.stage==='arrived')||(i.kind==='work'&&i.stage==='working'));
   const ad=arriving.map(i=>i.expected_on).filter(Boolean).sort()[0];
   if(ad&&ad<=t)out.push({w,act:'arrival',date:ad,label:`到货点收：${w.group_name}`,sub:`${arriving.length} 项，预计 ${md(ad)} 到`});
   if(startable.length&&w.planned_start&&w.planned_start<=t)out.push({w,act:'start',date:w.planned_start,label:`开工：${w.group_name}`,sub:`计划 ${md(w.planned_start)} 开工`});
   if(finishable.length&&w.planned_end&&w.planned_end<=t)out.push({w,act:'finish',date:w.planned_end,label:`完工：${w.group_name}`,sub:`计划 ${md(w.planned_end)} 完工`});
  }
  return out.sort((a,b)=>a.date<b.date?-1:1);
 }
 // 跟单员登记下单和到货；定制项要业主签了名（confirmed）才算可下单
 const canOrder=i=>!i.issue&&(i.kind==='custom'?i.stage==='confirmed':i.kind==='stock'&&['pending','confirmed'].includes(i.stage)),canPlan=i=>!i.issue&&i.kind==='work'&&['pending','scheduled'].includes(i.stage);
 const woActs=w=>{const a=[];
  if(site.follow&&site.project.state==='executing'){if(w.items.some(canOrder))a.push(['order','登记下单']);if(w.items.some(i=>i.stage==='ordered'))a.push(['arrival','到货点收']);return a;}
  if(site.follow)return a;
  if(w.items.some(i=>i.stage==='ordered'))a.push(['arrival','到货点收']);
  if(w.items.some(i=>i.kind==='work'&&['pending','scheduled'].includes(i.stage)))a.push(['start','开工']);
  if(w.items.some(i=>(['custom','stock'].includes(i.kind)&&i.stage==='arrived')||(i.kind==='work'&&i.stage==='working')))a.push(['finish','完工']);
  return a;};
 const itemLi=i=>`<li><span>${E(i.name)}${i.spec?` <small>${E(i.spec)}</small>`:''}${notes[i.line_id||i.id]?`<small class="sx-note">📝 ${E(notes[i.line_id||i.id])}</small>`:''}</span><em class="st-${i.stage}">${E(STAGE[i.stage]||i.stage)}${i.stage==='ordered'&&i.expected_on?' · '+E(md(i.expected_on))+' 到':''}</em></li>`;
 function tabToday(){
  const t=today(),open=site.entries.filter(e=>e.kind==='issue'&&e.status==='open'),logged=site.entries.some(e=>e.kind==='log'&&e.on_date===t&&e.mine);
  const tasks=todo(),now=tasks.filter(x=>x.date>=t),late=tasks.filter(x=>x.date<t);
  return `<section class="site-card"><h2>${window.HZLI?HZLI('todo'):''}今天要做</h2>
   <button type="button" class="sx-task${logged?' ok':' warn'}" data-act="log"><b>${logged?'✓ 今天的工地日志已交':'交今天的工地日志'}</b><span>拍 1 张以上现场照片 + 一句话，只给公司看</span></button>
   ${open.map(e=>`<button type="button" class="sx-task bad" data-act="resolve" data-id="${e.id}"><b>⚠ 问题：${E(e.note)}</b>${e.data?.rejected?`<span style="display:block;color:#9a3412;font-weight:600">↩ 店长说没解决：${E(e.data.rejected.note)}</span>`:''}<span>${e.data?.responsible?E(e.data.responsible)+' · ':''}${e.data?.due_on?E(md(e.data.due_on))+' 前处理':'未定期限'} · 处理好拍照，点这里登记</span></button>`).join('')}
   ${site.entries.filter(e=>e.kind==='issue'&&e.status==='resolved').map(e=>`<div class="sx-task"><b>⏳ 已处理，等店长确认：${E(e.note)}</b><span>店长看过处理照片确认后才算解决</span></div>`).join('')}
   ${now.map(x=>`<button type="button" class="sx-task" data-act="${x.act}" data-wo="${x.w.id}"><b>${E(x.label)}</b><span>${E(x.sub)}</span></button>`).join('')}
   ${!open.length&&!now.length?'<p class="sx-sub" style="margin:4px 0 0">今天没有其他到期的事。</p>':''}
   ${late.length?`<details class="sx-late"><summary>逾期没处理 · ${late.length} 项 <span>点开</span></summary>${late.map(x=>`<div class="sx-late-row"><span>${E(x.label)}<small>${E(x.sub)}（已过 ${dayDiff(x.date,t)} 天）</small></span><button type="button" data-act="${x.act}" data-wo="${x.w.id}">处理</button></div>`).join('')}<p class="sx-sub">日期不对的，到「进度」页改计划。</p></details>`:''}
  </section>`;
 }
 // 整装订单里同一张甘特图（只看；改计划用下面的「施工计划」卡片，改完两边一起变）
 function schedCtx(){
  const seen=new Set(),lines=[];for(const w of site.work_orders)for(const i of w.items)if(!seen.has(i.line_id)){seen.add(i.line_id);lines.push({id:i.line_id,name:i.name,spec:i.spec||'',qty:i.qty,unit:i.unit||'',kind:i.kind});}
  return {sb,actorName:site.supervisor?.name||'',lines,payments:[],manager:false,site:true,locked:!canEditPlan(),project:{...site.project},
   work:site.work_orders.map(w=>({id:w.id,group_name:w.group_name,assignee:w.assignee||'',planned_start:w.planned_start||null,planned_end:w.planned_end||null,cancelled_at:null,line_ids:w.items.map(i=>i.line_id)})),
   tracking:{items:site.work_orders.flatMap(w=>w.items.map(i=>({work_order_id:w.id,line_id:i.line_id,kind:i.kind,stage:i.stage}))),batches:[]}};
 }
 function drawGantt(){
  const box=document.getElementById('schedule');if(!box||!window.RenoSchedule)return;
  try{RenoSchedule.render(box,schedCtx());if(!box.dataset.bound){box.dataset.bound='1';RenoSchedule.bind(box,{sb,data:schedCtx,onChange:reload,message:(m,err)=>say(m,err)});}}
  catch(e){box.innerHTML=`<p class="sx-sub">甘特图打不开：${E(e.message||e)}</p>`;}
 }
 const canEditPlan=()=>!auth&&!site.follow&&site.supervisor?.kind==='internal';
 function tabProgress(sm){
  const plan=window.RenoSitePlan?RenoSitePlan.section(site,canEditPlan()):'';
  if(!sm.st.length)return plan||'<section class="site-card"><h2>'+(window.HZLI?HZLI('month'):'')+'施工计划</h2><p>这个工地还没有排施工计划（还没有子单或工序），请店长在整装订单里先排好。</p></section>';
  return `<section class="site-card sx-gantt"><h2>${window.HZLI?HZLI('gantt'):''}施工进度图（和整装订单同一张）</h2><p class="sx-sub" style="margin:0 0 6px">${(canEditPlan()?'点横条或右边的「N天」改开始、完成日期和天数；拖动横条整条挪。改好点「保存计划」，整装订单同步更新，并记入调整记录（写你的名字）。改先后顺序、加工序用下面的「施工计划」。':'只能看。日期由门店和内部监理调整。')}</p><div id="schedule"></div></section>
   ${plan}`;
 }
 function tabList(){
  return `<section class="site-card"><h2>${window.HZLI?HZLI('orders'):''}这个客户要做的 · 按子单</h2><p class="sx-sub" style="margin:0 0 6px">每个子单下面是要做的项目、状态和员工写的做法备注。</p>${site.work_orders.map((w,k)=>{const done=w.items.every(i=>i.stage==='done'),acts=woActs(w);
   return `<details class="site-wo"${k===0?' open':''}><summary><b>${E(w.group_name)}</b><span>${done?'✓ 已完成':`${w.items.filter(i=>i.stage==='done').length}/${w.items.length} · ${w.planned_start?E(md(w.planned_start))+'–'+E(md(w.planned_end||'')):'未排期'}`}${w.assignee?' · '+E(w.assignee):''}</span></summary>
    <ul>${w.items.map(itemLi).join('')}</ul>${acts.length?`<div class="site-row">${acts.map(([a,l])=>`<button type="button" data-act="${a}" data-wo="${w.id}">${l}</button>`).join('')}</div>`:''}</details>`;}).join('')||'<p>还没有子单。</p>'}</section>`;
 }
 const tabDocs=()=>`<section class="site-card"><h2>${window.HZLI?HZLI('drawing'):''}设计图纸（最新版）</h2>${(site.design||[]).length?`<div data-design>${designList()}</div>`:'<p class="sx-sub">还没有上传图纸。</p>'}</section>`;
 const tabLog=()=>`<section class="site-card"><h2>${window.HZLI?HZLI('mine'):''}最近记录</h2><ul class="site-log">${site.entries.slice(0,40).map(e=>`<li><b>${E(KIND[e.kind])}</b> · ${E(md(e.on_date))}${e.photo_count?` · 📷${e.photo_count}`:''}${e.kind==='delay'?` · ${E(REASON[e.data?.reason]||'')} ${e.data?.days||''} 天`:''}${e.kind==='inspection'?` · ${E(e.data?.milestone)} ${e.data?.pass?'通过':'不合格'}`:''}${['delay','pause'].includes(e.kind)?` · ${e.status==='confirmed'?'店长已确认':e.status==='rejected'?'店长已驳回':'等店长确认'}`:''}${e.kind==='issue'?` · ${e.status==='open'?(e.data?.rejected?'店长说没解决':'未处理'):e.status==='resolved'?'等店长确认':'已解决'}`:''}${e.note?`<br><small>${E(e.note)}</small>`:''}</li>`).join('')||'<li>还没有记录。</li>'}</ul></section>`;
 // 跟单员：主要跟材料走到哪一步；工地进展只看不做（日志、问题、延误、停工、验收是监理的事）；收款只看收了没有
 const PAID={paid:'✓ 已收',partial:'收了一部分',review:'待财务核对',unpaid:'未收'};
 function matGroups(st){
  const g={issue:[],late:[],order:[],sign:[],way:[],here:[],done:[]},t=today();
  for(const w of st?.work_orders||[])for(const i of w.items)if(i.kind==='custom'||i.kind==='stock')
   g[i.issue?'issue':i.stage==='done'?'done':i.stage==='arrived'?'here':i.stage==='ordered'?(i.expected_on&&i.expected_on<t?'late':'way'):i.kind==='custom'&&i.stage==='pending'?'sign':'order'].push({...i,w});
  g.late.sort((a,b)=>a.expected_on<b.expected_on?-1:1);g.way.sort((a,b)=>(a.expected_on||'9')<(b.expected_on||'9')?-1:1);g.order.sort((a,b)=>(a.w.planned_start||'9')<(b.w.planned_start||'9')?-1:1);
  return g;
 }
 const MAT=[['issue','⚠ 有问题','bad'],['late','⚠ 到货逾期，要催厂家','bad'],['order','待下单','warn'],['sign','等业主签名才能下单',''],['way','已下单，等到货',''],['here','已到货，等安装','ok'],['done','已装好','ok']];
 function tabMaterials(){
  const g=matGroups(site),all=MAT.reduce((n,[k])=>n+g[k].length,0),t=today(),live=site.project.state==='executing';
  if(!all)return '<section class="site-card"><h2>材料进度</h2><p>还没有要跟的材料。负责人排好子单后会出现在这里。</p></section>';
  const say1=(k,i)=>k==='issue'?E(i.issue):k==='late'?`应该 ${E(md(i.expected_on))} 到，已迟 ${dayDiff(i.expected_on,t)} 天`:k==='way'?(makeState(batchOf(i.w,i))?E(makeState(batchOf(i.w,i)))+' · ':'')+(i.expected_on?`预计 ${E(md(i.expected_on))} 到${i.expected_on===t?'（今天）':''}`:'没填预计到货日，请问厂家'):k==='here'?(i.arrived_on?`${E(md(i.arrived_on))} 到货`:'已到货'):k==='done'?(i.done_on?`${E(md(i.done_on))} 装好`:'已装好'):k==='sign'?`找负责人${site.follow.owner_name?' '+E(site.follow.owner_name):''}发给业主签`:'还没下单';
  return `<section class="site-card"><h2>${window.HZLI?HZLI('orders'):''}材料进度</h2><p class="sx-sub" style="margin:0">共 ${all} 项 · ${MAT.filter(([k])=>g[k].length).map(([k,n])=>`${n.replace(/^⚠ |，.*$/g,'')} ${g[k].length}`).join(' · ')}</p></section>
   ${MAT.filter(([k])=>g[k].length).map(([k,n])=>{
    const by=new Map();for(const i of g[k])by.set(i.w,[...(by.get(i.w)||[]),i]);
    const act=!live?null:k==='order'?['order','登记下单']:['late','way'].includes(k)?['arrival','到货点收']:null;
    const inner=[...by].map(([w,items])=>`<div class="mat-wo"><p><b><ai-tr>${E(w.group_name)}</ai-tr></b>${w.planned_start&&!['here','done'].includes(k)?`<small${w.planned_start<=t?' class="late"':''}> · 工地计划 ${E(md(w.planned_start))} 用</small>`:''}</p>
     <ul>${items.map(i=>`<li><span>${E(i.name)}${i.spec?` <small>${E(i.spec)}</small>`:''}${notes[i.line_id]?`<small class="sx-note">📝 ${E(notes[i.line_id])}</small>`:''}<small class="mat-say">${say1(k,i)}</small></span><em>${E(i.qty??'')} ${E(i.unit||'')}</em></li>`).join('')}</ul>${act?`<div class="site-row"><button type="button" data-act="${act[0]}" data-wo="${w.id}">${act[1]}</button></div>`:''}</div>`).join('');
    return `<details class="site-card mat mat-${k}"${k==='done'?'':' open'}><summary><b>${n}</b><span>${g[k].length} 项</span></summary>${inner}</details>`;}).join('')}`;
 }
 // 履约子订单：每张子单从 工厂确认 → 下单 → 生产 → 出货 → 到货 一路登记
 const FLOW_ACTS=['order','schedule','factory_send','factory_void','making','shipped','edit','undo','flag_issue','resolve_issue'];
 const goods=w=>w.items.filter(i=>i.kind==='custom'||i.kind==='stock');
 const batchOf=(w,i)=>(site.follow?.flow?.batches||[]).find(b=>b.work_order_id===w.id&&b.line_ids.includes(i.line_id));
 const makeState=b=>!b?'':b.shipped_on?`已出货 ${md(b.shipped_on)}${b.ship_ref?` · 物流单号 ${b.ship_ref}`:''}`:b.production_on?`生产中（${md(b.production_on)} 开始）`:'';
 const factorySigned=w=>(site.follow?.flow?.signoffs||[]).filter(s=>s.work_order_id===w.id&&s.status==='signed');
 function tabOrders(){
  const F=site.follow.flow,live=site.project.state==='executing',t=today(),list=site.work_orders.filter(w=>goods(w).length);
  if(!list.length)return '<section class="site-card"><h2>履约子订单</h2><p>还没有要下单的子单。负责人排好后会出现在这里。</p></section>';
  const btn=(act,label,w,x='',cls='')=>live?`<button type="button" data-act="${act}" data-wo="${w.id}"${x}${cls?` class="${cls}"`:''}>${label}</button>`:'';
  const names=xs=>xs.map(i=>`<ai-tr>${E(i.name)}</ai-tr>`).join('、');
  return `<h2 style="margin:4px 2px">履约子订单</h2><p class="sx-sub">每张子单从下单跟到出货、到货。做完一步就登记，负责人那边会同步看到。</p>${list.map((w,k)=>{
   const g=goods(w),c=g.filter(i=>i.kind==='custom'),out=i=>['ordered','arrived','done'].includes(i.stage),here=i=>['arrived','done'].includes(i.stage),signed=factorySigned(w),fOk=i=>out(i)||signed.some(s=>s.line_ids.includes(i.line_id));
   const steps=[c.length&&['业主签名',c.filter(i=>i.stage!=='pending').length,c.length],c.length&&['工厂确认',c.filter(fOk).length,c.length],['下单',g.filter(out).length,g.length],['生产',g.filter(i=>here(i)||batchOf(w,i)?.production_on||batchOf(w,i)?.shipped_on).length,g.length],['出货',g.filter(i=>here(i)||batchOf(w,i)?.shipped_on).length,g.length],['到货',g.filter(here).length,g.length]].filter(Boolean);
   const unsigned=c.filter(i=>i.stage==='pending'),can=g.filter(canOrder),needF=can.filter(i=>i.kind==='custom'&&!fOk(i)),wait=F.signoffs.filter(s=>s.work_order_id===w.id&&s.status==='pending'),bad=g.filter(i=>i.issue),bs=F.batches.filter(b=>b.work_order_id===w.id&&g.some(i=>i.stage==='ordered'&&b.line_ids.includes(i.line_id))),all=g.every(here);
   return `<details class="site-card mat of" data-of="${w.id}"${!all&&(k===0||bad.length||can.length||bs.length)?' open':''}><summary><b><ai-tr>${E(w.group_name)}</ai-tr></b><span>${all?'✓ 全部到货':`${g.filter(here).length}/${g.length} 到货`}</span></summary>
    <ol class="of-steps">${steps.map(([n,a,z])=>`<li class="${a>=z?'ok':a?'half':''}">${a>=z?'✓ ':''}${n}${a>0&&a<z?` ${a}/${z}`:''}</li>`).join('')}</ol>
    ${bad.length?`<div class="mat-wo"><p><b>⚠ 有问题</b></p><ul>${bad.map(i=>`<li><span><ai-tr>${E(i.name)}</ai-tr><small class="mat-say"><ai-tr>${E(i.issue)}</ai-tr></small></span></li>`).join('')}</ul><div class="site-row">${btn('resolve_issue','问题已解决',w)}</div></div>`:''}
    ${unsigned.length?`<div class="mat-wo"><p><b>等业主签名</b></p><p class="sx-sub">${names(unsigned)}。找负责人${site.follow.owner_name?' '+E(site.follow.owner_name):''}发给业主签，签了才能下单。</p></div>`:''}
    ${wait.map(s=>`<div class="mat-wo"><p><b>等工厂签字 · ${E(s.party)}</b></p><p class="sx-sub">${s.line_ids.length} 项 · 验证码 <b>${E(s.access_code)}</b>（和链接分开发）${s.locked?' · 验证码错太多次已锁住，请撤销后重发':''}</p><div class="site-row"><button type="button" data-copylink="${s.id}">复制链接</button><button type="button" data-copycode="${E(s.access_code)}">复制验证码</button>${btn('factory_void','撤销',w,` data-id="${s.id}"`)}</div></div>`).join('')}
    ${can.length?`<div class="mat-wo"><p><b>可以下单</b></p><p class="sx-sub">${names(can)}${needF.length&&!wait.length?'。定制的建议先发给工厂确认，急的话也可以直接下单。':''}</p>${signed.filter(s=>s.line_ids.some(x=>can.some(i=>i.line_id===x))).map(s=>`<p class="sx-sub">✓ ${E(s.signer_company)} 已签字${s.factory_ref?` · 单号 ${E(s.factory_ref)}`:''}${s.ship_on?` · ${E(md(s.ship_on))} 出货`:''}</p>`).join('')}<div class="site-row">${needF.length&&!wait.length?btn('factory_send','发给工厂确认',w):''}${btn('order','登记下单',w)}</div></div>`:''}
    ${bs.map(b=>{const its=g.filter(i=>i.stage==='ordered'&&b.line_ids.includes(i.line_id)),late=b.expected_on<t,x=` data-id="${b.id}"`;return `<div class="mat-wo"><p><b>${E(b.supplier)}</b><small> · ${its.length} 项${b.order_no?` · 单号 ${E(b.order_no)}`:''}</small></p>
     <p class="sx-sub">${names(its)}</p><p class="sx-sub">${E(md(b.ordered_on))} 下单${makeState(b)?' · '+E(makeState(b)):' · 等工厂开始生产'} · <b${late?' class="of-late"':''}>${late?`应该 ${E(md(b.expected_on))} 到，已迟 ${dayDiff(b.expected_on,t)} 天`:`预计 ${E(md(b.expected_on))} 到`}</b></p>
     <div class="site-row">${b.shipped_on?btn('arrival','到货点收',w,x):b.production_on?btn('shipped','登记出货',w,x):btn('making','开始生产',w,x)+btn('shipped','直接登记出货',w,x)}</div>
     ${live?`<details class="of-more"><summary>更多</summary><div class="site-row">${btn('edit','改到货日 / 单号',w,x)}${b.production_on||b.shipped_on?btn('undo','撤回上一步',w,x):''}${b.shipped_on?'':btn('arrival','到货点收',w,x)}${btn('flag_issue','材料有问题',w,x)}</div></details>`:''}</div>`;}).join('')}
   </details>`;}).join('')}`;
 }
 const telOf=f=>String(f?.customer_phone||'').replace(/\D/g,'');
 function tabClient(){
  const f=site.follow,tel=telOf(f);
  return `<section class="site-card"><h2>客户 · ${E(f.customer_name)}</h2><p>${tel?'+'+tel:'没有电话'}</p>${f.note?`<p>交代：<ai-tr>${E(f.note)}</ai-tr></p>`:''}</section>
   ${f.payments?.length?`<section class="site-card"><h2>收款</h2><ul class="site-log">${f.payments.map(x=>`<li>${x.is_addition?'':`第 ${E(x.number)} 期 · `}<ai-tr>${E(String(x.name||'').replace(/^增项-[0-9a-f-]{36} · ?/i,'增项 · '))}</ai-tr> · <b>${PAID[x.state]||''}</b></li>`).join('')}</ul></section>`:''}
   <section class="site-card"><p class="sx-sub">发给业主签字、收款和合同由负责人${f.owner_name?` ${E(f.owner_name)} `:''}处理。</p><button type="button" class="site-back" data-giveback>不跟了，交回给负责人</button></section>`;
 }
 function render(){
  const P=site.project,t=today(),sm=summary(site),days=P.handover_on?dayDiff(t,P.handover_on):null,openN=site.entries.filter(e=>e.kind==='issue'&&e.status==='open').length;
  loadNotes();
  const TABS=site.follow?[['today','材料'],...(site.follow.flow?[['orders','子订单']]:[]),['progress','工地进展'],['client','客户收款'],['docs','图纸']]:[['today','今天'],['progress','进度'],['list','清单'],['docs','图纸'],['log','记录']],tel=telOf(site.follow);
  if(!TABS.some(x=>x[0]===tab))tab='today';
  el.innerHTML=`<section class="site-head">${list&&list.length?'<button type="button" class="site-back" data-back>‹ '+(site.follow?'我跟的整装单':'我的工地 · 工作计划')+'</button>':''}<p class="site-eyebrow">${site.follow?'HOUZY 跟单':'HOUZY 施工监理'} · ${E(site.supervisor.name)}</p>
   <div class="sx-top"><span><h1>${E(P.address||P.contract_no)}</h1><p>${E(P.contract_no)}${days!==null?` · 交房 ${E(md(P.handover_on))}（${days>=0?'还有 '+days+' 天':'已过 '+(-days)+' 天'}）`:''}</p></span>${sm.st.length?`<em class="${sm.late?'bad':'ok'}">${sm.late?'落后 '+sm.late+' 天':'正常'}</em>`:''}</div>
   ${sm.st.length?`<p class="sx-cur">现在：<b>${E(sm.curName)}</b>${sm.cur>=0?` · 第 ${sm.cur+1}/${sm.st.length} 道工序`:''}</p>${bar(sm.st,sm.cur,sm.late)}`:''}
   ${tel?`<a class="sx-pay" href="tel:+${tel}">📞 打给客户</a> <a class="sx-pay" href="https://wa.me/${tel}" target="_blank" rel="noopener">WhatsApp</a>`:''}
   ${auth||site.follow?'':`<a class="sx-pay" href="finance.html?project=${E(P.id)}">💰 请款 / 记支出（拍单据）</a>`}</section>
   <nav class="sx-tabs"${TABS.length===4?' style="grid-template-columns:repeat(4,minmax(0,1fr))"':''}>${TABS.map(([k,n])=>`<button type="button" data-tab="${k}" class="${tab===k?'on':''}">${n}${k==='today'&&openN&&!site.follow?`<i>${openN}</i>`:''}</button>`).join('')}</nav>
   <p id="site-msg" class="site-msg" role="status"></p>
   ${tab==='progress'?(site.follow?'<p class="sx-sub">只看，方便你判断材料什么时候要到。工地上的事由施工监理登记。</p>':'')+tabProgress(sm)+(site.follow?tabLog():''):tab==='client'?tabClient():tab==='orders'?tabOrders():tab==='list'?tabList():tab==='docs'?tabDocs():tab==='log'?tabLog():site.follow?tabMaterials():tabToday()}
   ${site.follow?'':`<div class="sx-bar-acts">${[['log','交日志','日'],['inspection','验收','验'],['issue','记问题','!'],['delay','延误','延'],['pause','停工','停']].map(([a,l,i])=>`<button type="button" data-act="${a}"><span>${i}</span>${l}</button>`).join('')}</div>`}
   <div id="sheet" class="site-sheet" hidden></div>`;
  if(tab==='docs')fillDesign();
  if(tab==='progress')drawGantt();
 }

 // ── 填写面板（拍照 + 表单）──
 let shots=[];
 const photoBox=label=>`<div class="site-photos"><div class="site-thumbs" data-thumbs></div><div class="site-row"><label class="site-shot">${window.HZLI?HZLI('camera'):''}拍照<input type="file" accept="image/*" capture="environment" data-shot="camera"></label><label class="site-shot ghost">🖼 相册（可多选）<input type="file" accept="image/*" multiple data-shot="album"></label></div><small>${E(label)}相册一次最多选 9 张，拍照可以连续拍；必须打开手机定位才能加照片；照片会自动印上日期时间、位置和工地名，并读出拍摄时间</small></div>`;
 function openSheet(act,ds){
  shots=[];const s=document.getElementById('sheet'),w=site.work_orders.find(x=>x.id===ds.wo);
  const lot=(site.follow?.flow?.batches||[]).find(b=>b.id===ds.id),inLot=i=>!lot||lot.line_ids.includes(i.line_id),sgn=w&&act==='order'?factorySigned(w).find(x=>x.line_ids.some(l=>w.items.some(i=>i.line_id===l&&canOrder(i)))):null,val=x=>x?` value="${E(x)}"`:'';
  const itemsFor=(test)=>w?w.items.filter(test).map(i=>`<label class="check"><input type="checkbox" data-line value="${E(i.line_id)}" checked> ${E(i.name)}</label>`).join(''):'';
  const woSelect=`<label>子单（选填）<select data-f="work_order_id"><option value="">整个工地</option>${site.work_orders.map(x=>`<option value="${x.id}">${E(x.group_name)}</option>`).join('')}</select></label>`;
  let body='';
  if(act==='log')body=`${photoBox('')}<label>今天做了什么<textarea data-f="note" rows="2" placeholder="例如：泥水师傅 2 人，客厅铺砖完成 70%"></textarea></label>`;
  else if(act==='arrival')body=`<p>${E(w.group_name)}：勾选今天到的</p>${itemsFor(i=>i.stage==='ordered'&&!i.issue&&inLot(i))}${photoBox('')}<label class="check"><input type="checkbox" data-f="bad"> 有缺件 / 破损</label><label>情况说明（有缺件或破损必填）<textarea data-f="note" rows="2"></textarea></label>`;
  else if(act==='start')body=`<p>${E(w.group_name)}：开工</p>${itemsFor(i=>i.kind==='work'&&['pending','scheduled'].includes(i.stage))}${photoBox('')}<label>说明（选填）<textarea data-f="note" rows="2"></textarea></label>`;
  else if(act==='finish')body=`<p>${E(w.group_name)}：完工</p>${itemsFor(i=>(['custom','stock'].includes(i.kind)&&i.stage==='arrived')||(i.kind==='work'&&i.stage==='working'))}${photoBox('完工')}<label>说明（选填）<textarea data-f="note" rows="2"></textarea></label>`;
  else if(act==='order')body=`<p>${E(w.group_name)}：勾选这次下单的</p>${itemsFor(canOrder)}<label>厂家<input data-f="supplier" maxlength="120"${val(sgn?.signer_company)}></label><label>厂家单号（选填，工厂给了再补）<input data-f="order_no" maxlength="120"${val(sgn?.factory_ref)}></label><label>下单日期<input type="date" data-f="ordered_on" value="${today()}"></label><label>预计到货日${sgn?.ship_on?`（工厂 ${E(md(sgn.ship_on))} 出货）`:''}<input type="date" data-f="expected_on"${val(sgn?.ship_on)}></label>${w.items.some(i=>canOrder(i)&&i.kind==='stock')?'<label class="check"><input type="checkbox" data-f="stock_confirmed"> 现货的规格和数量已跟业主确认</label>':''}<label>说明（选填）<textarea data-f="note" rows="2"></textarea></label>`;
  else if(act==='schedule')body=`${w.assignee?'':'<p class="site-msg">这张子单还没指定执行人，请负责人先指定才能排期。</p>'}<p>${E(w.group_name)}：勾选要排期的</p>${itemsFor(canPlan)}<label>排期日期<input type="date" data-f="on" value="${E(w.planned_start||'')}"></label>`;
  else if(act==='factory_send')body=`<p>工厂打开链接会看到清单和业主签名时的图纸，填好出货日期后签字。看不到价钱。</p>${itemsFor(i=>canOrder(i)&&i.kind==='custom')}<label>工厂名称<input data-f="party" maxlength="120"></label><label>给工厂的说明（选填）<textarea data-f="note" rows="2" maxlength="1000"></textarea></label>`;
  else if(act==='factory_void')body='<p>撤销后，工厂手上的链接就打不开了。</p><label>撤销原因<input data-f="reason" maxlength="300"></label>';
  else if(act==='making')body=`<p>${E(lot?.supplier)}：工厂开始做了</p><label>开始生产日期<input type="date" data-f="on" value="${today()}" max="${today()}"></label>`;
  else if(act==='shipped')body=`<p>${E(lot?.supplier)}：货已经发出来了</p><label>出货日期<input type="date" data-f="on" value="${today()}" max="${today()}"></label><label>物流单号 / 柜号 / 司机电话（选填）<input data-f="ship_ref" maxlength="120"></label><label>预计到货日<input type="date" data-f="expected_on"${val(lot&&lot.expected_on>=today()?lot.expected_on:'')}></label>`;
  else if(act==='edit')body=`<p>${E(lot?.supplier)}</p><label>厂家单号<input data-f="order_no" maxlength="120"${val(lot?.order_no)}></label><label>预计到货日<input type="date" data-f="expected_on"${val(lot?.expected_on)}></label><label>为什么改到货日（改了日期必填）<input data-f="reason" maxlength="300"></label>`;
  else if(act==='undo')body=`<p>按错了可以撤回：${lot?.shipped_on?'「已出货」会变回还没出货。':'「生产中」会变回刚下单。'}</p>`;
  else if(act==='flag_issue')body=`<p>勾选有问题的，例如工厂做错、缺件、做不了</p>${itemsFor(i=>i.stage==='ordered'&&!i.issue&&inLot(i))}<label>什么问题<textarea data-f="note" rows="2" maxlength="1000"></textarea></label><label>几号前跟进<input type="date" data-f="follow_up_on"></label><small>标记后，这几项要先按「问题已解决」才能点收。</small>`;
  else if(act==='resolve_issue')body=`<p>勾选已经解决的</p>${itemsFor(i=>i.issue&&['custom','stock'].includes(i.kind))}`;
  else if(act==='inspection')body=`<label>验收节点<select data-f="milestone">${Object.keys(CHECKS).map(k=>`<option>${E(k)}</option>`).join('')}</select></label><div data-checks></div>${photoBox('验收')}<label>不合格要返工什么（有不合格必填）<textarea data-f="note" rows="2"></textarea></label>`;
  else if(act==='issue')body=`${woSelect}<label>问题<textarea data-f="note" rows="2" placeholder="例如：主卧墙角瓷砖空鼓"></textarea></label><label>谁处理<input data-f="responsible" placeholder="例如：泥水师傅"></label><label>几号前处理<input type="date" data-f="due_on"></label>${photoBox('')}`;
  else if(act==='resolve'){const e=site.entries.find(x=>x.id===ds.id);body=`<p>问题：${E(e?.note)}</p>${photoBox('处理后')}<label>怎么处理的<textarea data-f="note" rows="2"></textarea></label>`;}
  else if(act==='delay')body=`${woSelect}<label>慢了几天<input type="number" min="1" max="60" data-f="days" value="1"></label><div class="site-grid" data-reasons>${Object.entries(REASON).map(([k,v])=>`<button type="button" data-reason="${k}">${v}</button>`).join('')}</div><input type="hidden" data-f="reason"><label>说明（业主或其他原因必填）<textarea data-f="note" rows="2"></textarea></label><small>只有「施工方」原因扣监理的工期分；原因要店长确认。</small>`;
  else if(act==='pause')body=`<label>从<input type="date" data-f="from"></label><label>到<input type="date" data-f="to"></label><label>原因<textarea data-f="note" rows="2" placeholder="例如：业主出国，12/20–1/5 暂停"></textarea></label><small>停工期间不算延误、不用交日志；要店长确认。</small>`;
  s.innerHTML=`<div class="site-sheet-box" role="dialog" aria-label="${E(KIND[act]||'处理问题')}"><div class="site-sheet-head"><b>${E(act==='resolve'?'问题已处理':KIND[act])}</b><button type="button" data-close aria-label="关闭">✕</button></div>${body}<p class="site-msg" data-sheet-msg role="status"></p><button type="button" class="site-primary" data-submit="${act}" data-wo="${E(ds.wo||'')}" data-id="${E(ds.id||'')}">提交</button></div>`;
  s.hidden=false;s.dataset.act=act;
  if(act==='inspection'){const sel=s.querySelector('[data-f="milestone"]'),fill=()=>{s.querySelector('[data-checks]').innerHTML=CHECKS[sel.value].map(c=>`<label class="check site-check"><input type="checkbox" data-check="${E(c)}"> ${E(c)}</label>`).join('');};sel.onchange=fill;fill();}
  locate();
 }
 async function copyFactory(id){const s=site.follow?.flow?.signoffs.find(x=>x.id===id);if(!s)return false;try{await navigator.clipboard.writeText(RenoSignMessage.text({kind:'party',project:site.project,entry:s}));return true;}catch(e){return false;}}
 async function submit(btn){
  const s=document.getElementById('sheet'),act=btn.dataset.submit,v=n=>s.querySelector(`[data-f="${n}"]`)?.value?.trim()||'',msg=s.querySelector('[data-sheet-msg]');
  if(busy)return;busy=true;btn.disabled=true;msg.textContent='正在上传照片…';
  try{
   if(FLOW_ACTS.includes(act)){
    const line_ids=[...s.querySelectorAll('[data-line]:checked')].map(x=>x.value);if(s.querySelector('[data-line]')&&!line_ids.length)throw new Error('请至少勾选一项');msg.textContent='正在保存…';
    const d=act==='order'?{supplier:v('supplier'),order_no:v('order_no'),ordered_on:v('ordered_on'),expected_on:v('expected_on'),note:v('note'),stock_confirmed:!!s.querySelector('[data-f="stock_confirmed"]')?.checked}:Object.fromEntries([...s.querySelectorAll('[data-f]')].map(x=>[x.dataset.f,x.value.trim()]));
    if(act==='factory_void')d.signoff_id=btn.dataset.id;else if(['making','shipped','edit','undo'].includes(act))d.batch_id=btn.dataset.id;
    if(act==='factory_send'&&!d.party)throw new Error('请填工厂名称');
    const {data:r,error}=await sb.rpc('renovation_follow_fulfil',{p_project:site.project.id,p_action:act==='order'?'place_order':act,p_data:{...d,work_order_id:btn.dataset.wo,line_ids}});if(error)throw new Error(error.message);site=r.site;render();
    if(act==='factory_send'){const copied=await copyFactory(r.result?.id);say(`${copied?'链接已复制，发给工厂就行。':'链接已生成，点「复制链接」。'}验证码 ${r.result?.code||''} 请分开发。`);return;}
    say(`${KIND[act]}已保存`);return;}
   if(!['delay','pause'].includes(act)&&!shots.length)throw new Error(act==='resolve'?'请拍至少 1 张处理后的照片，店长要看照片确认':'请至少拍 1 张现场照片');
   const photos=[];for(const p of shots)photos.push(await upload(p));msg.textContent='正在保存…';
   const lines=[...s.querySelectorAll('[data-line]:checked')].map(x=>x.value);
   if(['arrival','start','finish'].includes(act)&&!lines.length)throw new Error('请至少勾选一项');
   if(act==='resolve'){if(!photos.length)throw new Error('请拍至少 1 张处理后的照片，店长要看照片确认');const {data,error}=await sb.rpc('renovation_site_resolve',{p_entry:btn.dataset.id,p_auth:rpcAuth(),p_data:{note:v('note'),photos}});if(error)throw new Error(error.message);site=data.site;render();say('已提交，等店长看照片确认');return;}
   const data={note:v('note'),photos};
   if(['arrival','start','finish'].includes(act)){data.work_order_id=btn.dataset.wo;data.line_ids=lines;}
   if(act==='arrival'&&s.querySelector('[data-f="bad"]')?.checked)data.ok=false;
   if(act==='inspection'){data.milestone=v('milestone');data.checks=[...s.querySelectorAll('[data-check]')].map(x=>({item:x.dataset.check,ok:x.checked}));}
   if(act==='issue'){data.work_order_id=v('work_order_id')||null;data.responsible=v('responsible');data.due_on=v('due_on');}
   if(act==='delay'){data.work_order_id=v('work_order_id')||null;data.days=v('days');data.reason=v('reason');}
   if(act==='pause'){data.from=v('from');data.to=v('to');}
   await post(act,data);say(`${KIND[act]}已保存`);
  }catch(e){msg.textContent=e.message||String(e);}finally{busy=false;btn.disabled=false;}
 }
 function bind(){
  window.RenoSiteCal?.bind(el);
  window.RenoSitePlan?.bind(el,{get sb(){return sb;},site:()=>site,reload,render,say});
  el.addEventListener('click',async e=>{
   const b=e.target.closest('button');if(!b)return;
   if(b.dataset.tab){tab=b.dataset.tab;render();scrollTo(0,0);return;}
   if(b.dataset.open){tab='today';site={project:{id:b.dataset.open}};try{await reload();}catch(err){say(err.message,true);}return;}
   if(b.hasAttribute('data-back')){site=null;await loadList();return;}
   if(b.hasAttribute('data-giveback')){if(!confirm('把这个项目交回给负责人？交回后你就看不到它了。'))return;const {error}=await sb.rpc('renovation_set_follower',{p_project:site.project.id,p_to:null});if(error)throw error;site=null;await loadList();return;}
   if(b.dataset.copylink){say(await copyFactory(b.dataset.copylink)?'链接已复制。验证码请分开发给工厂。':'没有复制成功，请再点一次。');return;}
   if(b.dataset.copycode){try{await navigator.clipboard.writeText(b.dataset.copycode);say('验证码已复制');}catch(e){say('验证码是 '+b.dataset.copycode);}return;}
   if(b.dataset.act){openSheet(b.dataset.act,b.dataset);return;}
   if(b.hasAttribute('data-close')){document.getElementById('sheet').hidden=true;shots=[];return;}
   if(b.dataset.reason){const s=document.getElementById('sheet');s.querySelector('[data-f="reason"]').value=b.dataset.reason;s.querySelectorAll('[data-reason]').forEach(x=>x.classList.toggle('on',x===b));return;}
   if(b.dataset.submit){await submit(b);return;}
   if(b.dataset.drop!==undefined){shots.splice(+b.dataset.drop,1);thumbs();return;}
  });
  el.addEventListener('change',async e=>{
   const inp=e.target.closest('[data-shot]');if(!inp||!inp.files?.length)return;
   const s=document.getElementById('sheet'),msg=s.querySelector('[data-sheet-msg]'),act=s.dataset.act;
   // 一次最多选 9 张；一笔记录最多 12 张（数据库限制）
   const files=[...inp.files].slice(0,9),room=12-shots.length,take=files.slice(0,Math.max(0,room)),extra=inp.files.length-take.length;
   msg.textContent='正在定位…';await locate();
   if(!fix||Date.now()-fix.at>120000){msg.textContent='没有取得现场定位，不能加照片：请打开手机定位，并允许浏览器使用位置，然后重拍。';inp.value='';return;}
   try{let i=0;for(const f of take){msg.textContent=`正在印水印 ${++i}/${take.length}…`;shots.push(await watermark(f,inp.dataset.shot,act==='resolve'?'问题处理':KIND[act]));}thumbs();
    msg.textContent=[extra>0?`这次选了 ${inp.files.length} 张，${room<files.length?`这一笔最多 12 张，`:''}只加了 ${take.length} 张（一次最多 9 张）。`:''].filter(Boolean).join(' ');}
   catch(err){msg.textContent='照片处理失败：'+(err.message||err);}
   inp.value='';
  });
 }
 function thumbs(){const t=document.querySelector('#sheet [data-thumbs]');if(t)t.innerHTML=shots.map((p,i)=>`<figure><img src="${p.preview}" alt="现场照片 ${i+1}"><figcaption>${p.meta.shot_at?'拍摄 '+E(p.meta.shot_at.slice(5)):'无拍摄时间'}</figcaption><button type="button" data-drop="${i}" aria-label="删除这张">✕</button></figure>`).join('');}
 async function loadList(){const {data,error}=await sb.rpc('renovation_site_my');if(error)throw error;list=data||[];renderList();
  // 每个工地读一次详情，算出现在的工序和落后几天
  await Promise.all(list.map(async p=>{try{const {data}=await sb.rpc('renovation_site_view',{p_project:p.project_id});if(data)briefs[p.project_id]=data;}catch(e){}}));if(!site)renderList();}

 // 手机下拉刷新：停在同一个工地、同一页
 window.HouzyPullRefresh=async()=>{if(!sb||(sid&&!auth))return false;if(site)await reload();else await loadList();return true;};
 addEventListener('DOMContentLoaded',async()=>{
  el=document.getElementById('site');const msg=document.getElementById('message');
  try{
   if(!window.supabase)throw new Error('网络组件没有加载，请刷新重试。');
   bind();locate();
   if(sid||token){
    if(!uuid(sid)||!uuid(token))throw new Error('请使用门店发送的完整链接。');
    sb=supabase.createClient(URL_SB,KEY,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
    let saved='';try{saved=sessionStorage.getItem('site-code-'+sid)||'';}catch(e){}
    msg.hidden=true;el.hidden=false;
    if(saved){auth={sid,token,code:saved};try{await reload();}catch(e){gate();}}else gate();
   }else{
    sb=supabase.createClient(URL_SB,KEY);
    const {data:{session}}=await sb.auth.getSession();if(!session){location.replace('login.html?next=renovation-site.html');return;}
    msg.hidden=true;el.hidden=false;
    // 兼任店员：顶部给一个回店员后台的入口（报价器、开单）
    sb.from('profiles').select('name,extra_roles').eq('id',session.user.id).maybeSingle().then(({data})=>{window.StaffGreeting?.show(data?.name,sb);if(!(data?.extra_roles||[]).includes('staff')||document.getElementById('to-staff'))return;
     const a=document.createElement('a');a.id='to-staff';a.href='staff.html';a.textContent='店员后台（报价器、开单）→';a.style.cssText='display:block;margin:0 0 12px;padding:12px 14px;border:1px solid var(--line,#ddd);border-radius:10px;background:#fff;color:inherit;font-weight:600;text-decoration:none';
     el.parentNode.insertBefore(a,el);},()=>{});
    // 从订单列表点进来：直接开那个工地
    const want=params.get('project');
    if(uuid(want)){const {data}=await sb.rpc('renovation_site_my');list=data||[];if(list.some(p=>p.project_id===want)){site={project:{id:want}};try{await reload();}catch(e){site=null;}}}
    if(!site)await loadList();
   }
  }catch(e){msg.textContent=e.message;msg.classList.add('error');}
 });
})();

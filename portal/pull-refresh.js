'use strict';
// 手机下拉刷新：在页面最上面往下拉，松手就刷新。装到桌面的 App 没有浏览器自带的下拉刷新，所以自己做。
// 页面可以提供 window.HouzyPullRefresh（只更新资料）；没有、或它返回 false，就整页重新载入。
(()=>{
 if(!('ontouchstart' in window)||window.__houzyPull)return;window.__houzyPull=1;
 const NEED=120,MAX=84;let y0=0,x0=0,on=false,pull=0,busy=false,box=null;const typed=new Set();
 document.documentElement.style.overscrollBehaviorY='contain';
 // 改过又还看得见的输入框 = 可能没保存；搜索和筛选不算
 document.addEventListener('input',e=>{const t=e.target;if(t?.matches?.('input,textarea,select,[contenteditable]')&&t.type!=='search'&&!/^f-|search/i.test(t.id||'')&&!/搜索|search/i.test(t.placeholder||''))typed.add(t);},true);
 const unsaved=()=>[...typed].some(t=>t.isConnected&&t.offsetParent&&(t.type==='checkbox'||t.type==='radio'||String(t.value??t.textContent??'').trim()));
 const allowed=t=>{
  if(!t?.closest||t.closest('input,textarea,select,canvas,video,[contenteditable],[data-no-pull],[role="dialog"]'))return false;
  for(let e=t;e&&e!==document.documentElement;e=e.parentElement){const s=getComputedStyle(e);
   if(s.position==='fixed'||s.touchAction==='none')return false;                                    // 弹窗、菜单、拖动的图
   if(e!==document.body&&/auto|scroll/.test(s.overflowY)&&e.scrollTop>0)return false;}                // 里面还没滑到顶
  return (window.scrollY||document.documentElement.scrollTop||0)<=0;
 };
 const show=(h,text)=>{
  if(!box){box=document.createElement('div');box.id='houzy-pull';box.setAttribute('role','status');
   box.style.cssText='position:fixed;left:50%;top:calc(env(safe-area-inset-top,0px) + 8px);z-index:9999;padding:8px 16px;border-radius:999px;background:#1a3a2a;color:#fff;font-size:13px;line-height:1.4;box-shadow:0 4px 14px rgba(0,0,0,.18);pointer-events:none;white-space:nowrap';document.body.append(box);}
  box.style.transform=`translate(-50%,${h-60}px)`;box.style.opacity=Math.min(1,h/50);if(box.textContent!==text)box.textContent=text;
 };
 const hide=()=>{box?.remove();box=null;pull=0;on=false;};
 document.addEventListener('touchstart',e=>{on=false;if(busy||e.touches.length!==1||!allowed(e.target))return;on=true;pull=0;y0=e.touches[0].clientY;x0=e.touches[0].clientX;},{passive:true});
 document.addEventListener('touchmove',e=>{
  if(!on)return;const dy=e.touches[0].clientY-y0,dx=Math.abs(e.touches[0].clientX-x0);
  if(e.touches.length!==1||(!pull&&(dy<-4||dx>10&&dx>dy)))return hide();
  if(dy<12){if(pull)show(0,'');pull=0;return;}
  pull=dy;if(e.cancelable)e.preventDefault();show(Math.min(MAX,dy*.6),dy>=NEED?'松开刷新':'下拉刷新');
 },{passive:false});
 document.addEventListener('touchcancel',hide,{passive:true});
 document.addEventListener('touchend',async()=>{
  if(!on)return;if(pull<NEED)return hide();on=false;
  if(unsaved()&&!confirm('还有填了没保存的内容，刷新后会不见。确定刷新吗？'))return hide();
  busy=true;show(MAX,'正在刷新…');
  try{if(!navigator.onLine)throw new Error('offline');
   const r=window.HouzyPullRefresh?await Promise.race([window.HouzyPullRefresh(),new Promise((_,no)=>setTimeout(()=>no(new Error('slow')),15000))]):false;
   if(r===false){location.reload();return;}typed.clear();show(MAX,'已更新');}
  catch(err){show(MAX,'没有刷新到，请检查网络');}
  setTimeout(()=>{busy=false;hide();},900);
 },{passive:true});
})();

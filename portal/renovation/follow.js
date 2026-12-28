'use strict';
// 整装项目「转给跟单员」：跟单员在工地页跟进，看不到成交价、收款金额和合同（只看到每期收了没有）；负责人和业绩不变。能转给谁由数据库决定。
window.RenoFollow=(()=>{
 const E=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 let ver=0;
 async function load({sb,project}){
  const el=document.getElementById('reno-follow'),id=++ver;if(!el)return;el.innerHTML='';
  if(!project||!['confirmed','executing'].includes(project.state))return;
  const {data:f,error}=await sb.rpc('renovation_follow_info',{p_project:project.id});
  if(id!==ver||error||!f)return;   // 数据库没开通时画面照旧
  const people=f.people||[],many=new Set(people.map(p=>p.store||'')).size>1;
  el.innerHTML=`${f.follower_name?`<p>跟单员：<b>${E(f.follower_name)}</b></p>`:''}<details><summary>${f.follower_id?'换跟单员 / 收回':'转给跟单员'}</summary>
   <div class="grid"><label>转给谁<select data-to><option value="">请选择</option>${people.map(p=>`<option value="${E(p.id)}">${E(p.name||'未填姓名')}${many?`（${E(p.store||'未设门店')}）`:''}</option>`).join('')}</select></label><label>交代一句（选填）<input data-note maxlength="300"></label></div>
   <p class="muted">${people.length?'对方会收到通知，在「我的工地」跟进：在「履约子订单」从下单、生产、出货跟到到货；看得到客户电话、图纸、工地进展和每期收了没有；看不到成交价、收款金额和合同。业绩不变。':'没有可以转的店员：要在职，而且在同一家店。'}</p>
   <div class="actions"><button type="button" data-set>确定转</button>${f.follower_id?'<button type="button" class="secondary" data-end>收回，不用别人跟</button>':''}</div><p data-msg role="status"></p></details>`;
  const q=s=>el.querySelector(s),go=async(to,b)=>{b.disabled=true;const {error}=await sb.rpc('renovation_set_follower',{p_project:project.id,p_to:to,p_note:q('[data-note]').value||null});b.disabled=false;if(error){q('[data-msg]').textContent='没有转成功：'+error.message;return;}await load({sb,project});};
  q('[data-set]').onclick=e=>{const to=q('[data-to]').value;if(!to){q('[data-msg]').textContent='请先选一位同事。';return;}return go(to,e.target);};
  if(q('[data-end]'))q('[data-end]').onclick=e=>{if(confirm('收回这个项目？跟单员就看不到它了。'))return go(null,e.target);};
 }
 return {load};
})();

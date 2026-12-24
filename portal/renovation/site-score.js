'use strict';
// 施工监理考核分（试行，只显示，不和管理费挂钩）。规则 2026-11-20 用户定：
// 工期 30%：只扣店长确认为「施工方」原因的延误；店长驳回的延误也算施工方（报的原因不属实）。每天扣 5 分。
// 验收一次通过 25%：每个验收节点第一次验收就合格、且没被店长抽查驳回，才算一次通过。
// 问题处理 15%：按期限处理（没填期限按 7 天）；还没到期的未处理问题不算；自己发现问题本身不扣分；店长确认后照样计分；店长直接关闭的（没有处理时间）不计。
// 日志 15%：监理在任期内每个工作日（周一到周六，不含今天、不含店长确认的停工）有没有交日志。
// 业主评价 15%：还没有收集业主评价的地方，暂不计；没有数据的项不计，其余按权重折算成百分制。
(function(root){
 const W={schedule:30,inspection:25,issues:15,logs:15,owner:15};
 const day=s=>new Date(String(s).slice(0,10)+'T00:00:00Z');
 const iso=d=>d.toISOString().slice(0,10);
 const addDays=(s,n)=>{const d=day(s);d.setUTCDate(d.getUTCDate()+n);return iso(d);};
 const band=t=>t>=90?100:t>=80?90:t>=70?75:t>=60?50:30;

 function score(sup,entries,today){
  const mine=(entries||[]).filter(e=>e.supervisor_id===sup.id);
  const end=sup.ended_on&&sup.ended_on<today?sup.ended_on:today;
  const parts={};

  const crew=mine.filter(e=>e.kind==='delay'&&((e.status==='confirmed'&&e.data?.reason==='crew')||e.status==='rejected'));
  const crewDays=crew.reduce((n,e)=>n+(Number(e.data?.days)||0),0);
  parts.schedule={score:Math.max(0,100-5*crewDays),detail:crewDays?`施工方原因延误 ${crewDays} 天`:'没有施工方原因的延误'};

  const byMilestone={};
  for(const e of mine.filter(e=>e.kind==='inspection').sort((a,b)=>String(a.created_at).localeCompare(String(b.created_at)))){
   const k=e.data?.milestone;if(k&&!byMilestone[k])byMilestone[k]=e;
  }
  const firsts=Object.values(byMilestone);
  if(firsts.length){const pass=firsts.filter(e=>e.data?.pass&&e.status!=='rejected').length;
   parts.inspection={score:Math.round(pass/firsts.length*100),detail:`${firsts.length} 个节点，一次通过 ${pass} 个`};}

  let onTime=0,late=0;
  for(const e of mine.filter(e=>e.kind==='issue')){
   const due=e.data?.due_on||addDays(e.on_date,7);
   if(['resolved','confirmed'].includes(e.status)&&e.resolved_at){(String(e.resolved_at).slice(0,10)<=due)?onTime++:late++;}
   else if(e.status==='open'&&due<today)late++;
  }
  if(onTime+late)parts.issues={score:Math.round(onTime/(onTime+late)*100),detail:`按期处理 ${onTime} 个，超期 ${late} 个`};

  const paused=new Set();
  for(const e of mine.filter(e=>e.kind==='pause'&&e.status==='confirmed'))
   for(let d=e.data?.from;d&&d<=e.data.to;d=addDays(d,1))paused.add(d);
  const logged=new Set(mine.filter(e=>e.kind==='log').map(e=>String(e.on_date).slice(0,10)));
  let work=0,has=0;
  for(let d=sup.started_on;d&&d<end;d=addDays(d,1)){
   if(day(d).getUTCDay()===0||paused.has(d))continue;work++;if(logged.has(d))has++;
  }
  if(work)parts.logs={score:Math.round(has/work*100),detail:`${work} 个工作日交了 ${has} 天日志`};

  parts.owner=null;
  const used=Object.keys(parts).filter(k=>parts[k]);
  const sum=used.reduce((n,k)=>n+W[k],0);
  const total=Math.round(used.reduce((n,k)=>n+W[k]*parts[k].score,0)/sum);
  return {total,band:band(total),parts,weights:W};
 }
 const api={score,band,WEIGHTS:W};
 if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.RenoSiteScore=api;
})(typeof window!=='undefined'?window:globalThis);

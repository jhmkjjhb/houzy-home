'use strict';
// 监理工作计划：月历上看各工地的关键日子（开工、完工、到货、问题期限），自己排「哪天去哪个工地」，
// 系统检查有没有漏排、撞期、太久没去。当天在那个工地交了日志，这条安排就算去过。
window.RenoSiteCal = (() => {
  const E = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const COLORS = ['#2f6b52', '#c2410c', '#2c5fa8', '#8a5a00', '#7b3fa0', '#0f766e', '#b4235a', '#4d5d1c'];
  const SLOT = { am: '上午', pm: '下午', day: '全天' };
  const iso = d => d.toISOString().slice(0, 10), addD = (s, n) => { const d = new Date(s + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return iso(d); };
  const md = s => s ? Number(s.slice(5, 7)) + '/' + Number(s.slice(8, 10)) : '';
  let month = null, sel = null, plan = { visits: [], logs: [] }, loadedFor = '', busy = false, msg = '', ctx = null;

  const siteName = id => { const p = ctx.list.find(x => x.project_id === id); return p ? (p.address || p.contract_no) : '工地'; };
  const color = id => COLORS[Math.max(0, ctx.list.findIndex(x => x.project_id === id)) % COLORS.length];

  // 每个工地的关键日子（必须到场的）
  function keyEvents() {
    const out = [];
    for (const p of ctx.list) {
      const s = ctx.briefs[p.project_id]; if (!s) continue; const id = p.project_id;
      for (const st of ctx.stagesOf(s)) {
        if (st.fin) continue;
        if (st.start) out.push({ id, on: st.start, t: '开工：' + st.name, k: 'start' });
        if (st.end) out.push({ id, on: st.end, t: '完工 / 验收：' + st.name, k: 'end' });
      }
      for (const w of s.work_orders || []) {
        const d = [...new Set(w.items.filter(i => i.stage === 'ordered' && i.expected_on).map(i => String(i.expected_on).slice(0, 10)))];
        d.forEach(on => out.push({ id, on, t: '到货点收：' + w.group_name, k: 'arrival' }));
      }
      for (const e of s.entries || []) if (e.kind === 'issue' && e.status === 'open' && e.data?.due_on) out.push({ id, on: String(e.data.due_on).slice(0, 10), t: '问题期限：' + e.note, k: 'issue' });
      if (p.handover_on) out.push({ id, on: String(p.handover_on).slice(0, 10), t: '交房', k: 'handover' });
    }
    return out;
  }
  const visited = (id, on) => plan.logs.some(l => l.project_id === id && l.on_date === on);

  async function load(force) {
    const from = addD(month + '-01', -7), to = addD(month + '-01', 45), key = from + to;
    if (!force && loadedFor === key) return; loadedFor = key;
    const { data, error } = await ctx.sb.rpc('renovation_site_my_plan', { p_from: from, p_to: to });
    if (error) { msg = /function|schema cache/i.test(error.message) ? '工作计划要先在数据库开通（site_visit_plan_migration.sql）' : error.message; plan = { visits: [], logs: [] }; }
    else { plan = { visits: data.visits || [], logs: data.logs || [] }; if (/开通/.test(msg)) msg = ''; }
    ctx.rerender();
  }

  // 合理性检查：接下来 14 天
  function warnings(ev) {
    const t = ctx.today(), end = addD(t, 14), w = [];
    const near = ev.filter(e => e.on >= t && e.on <= end && e.k !== 'handover');
    const missed = near.filter(e => !plan.visits.some(v => v.project_id === e.id && v.on_date === e.on));
    if (missed.length) w.push({ c: 'bad', t: `接下来 14 天有 ${missed.length} 个关键日子还没安排去`, list: missed.slice(0, 6).map(e => `${md(e.on)} ${siteName(e.id)} · ${e.t}`) });
    const byDay = {}; plan.visits.filter(v => v.on_date >= t && v.on_date <= end).forEach(v => { (byDay[v.on_date] = byDay[v.on_date] || new Set()).add(v.project_id); });
    Object.entries(byDay).filter(([, s]) => s.size >= 3).forEach(([d, s]) => w.push({ c: 'warn', t: `${md(d)} 排了 ${s.size} 个工地，时间排得开吗？` }));
    const crowd = {}; near.filter(e => e.k === 'end' || e.k === 'arrival').forEach(e => { (crowd[e.on] = crowd[e.on] || new Set()).add(e.id); });
    const busyDays = Object.entries(crowd).filter(([, s]) => s.size >= 2);
    if (busyDays.length) w.push({ c: 'warn', t: `有 ${busyDays.length} 天好几个工地同时要验收 / 点收，要提前排好时间`, list: busyDays.slice(0, 6).map(([d, s]) => `${md(d)}：${[...s].map(siteName).join('、')}`) });
    for (const p of ctx.list) {
      if (p.state !== 'executing') continue;
      const last = [...plan.logs.filter(l => l.project_id === p.project_id).map(l => l.on_date)].sort().pop();
      const next = plan.visits.filter(v => v.project_id === p.project_id && v.on_date >= t).map(v => v.on_date).sort()[0];
      const gap = last ? Math.round((new Date(t) - new Date(last)) / 864e5) : null;
      if ((gap === null || gap > 7) && (!next || next > addD(t, 3))) w.push({ c: 'warn', t: `${siteName(p.project_id)} ${gap === null ? '最近没去过' : `已经 ${gap} 天没去`}，最近 3 天也没安排` });
    }
    return w;
  }

  function html(c) {
    ctx = c; if (!month) { month = ctx.today().slice(0, 7); sel = ctx.today(); load(); }
    const ev = keyEvents(), t = ctx.today(), first = new Date(month + '-01T00:00:00Z'), startDow = (first.getUTCDay() + 6) % 7;
    const days = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
    const cells = []; for (let i = 0; i < startDow; i++) cells.push('<span class="cal-d off"></span>');
    for (let d = 1; d <= days; d++) {
      const on = month + '-' + String(d).padStart(2, '0'), es = ev.filter(e => e.on === on), vs = plan.visits.filter(v => v.on_date === on);
      const ids = [...new Set(es.map(e => e.id))], miss = on >= t && es.some(e => e.k !== 'handover' && !vs.some(v => v.project_id === e.id));
      const vmark = vs.map(v => { const done = visited(v.project_id, on), late = on < t && !done; return `<i class="cal-v${done ? ' ok' : late ? ' bad' : ''}" style="background:${color(v.project_id)}">${done ? '✓' : late ? '!' : ''}</i>`; }).join('');
      cells.push(`<button type="button" class="cal-d${on === t ? ' today' : ''}${on === sel ? ' sel' : ''}${miss ? ' miss' : ''}" data-cal-day="${on}"><b>${d}</b><span class="cal-dots">${ids.map(id => `<em style="background:${color(id)}"></em>`).join('')}</span><span class="cal-vs">${vmark}</span></button>`);
    }
    const ws = warnings(ev);
    const dayEv = ev.filter(e => e.on === sel), dayV = plan.visits.filter(v => v.on_date === sel);
    const canAdd = sel >= t;
    return `<section class="site-card cal"><div class="cal-head"><h2>我的工作计划</h2><span><button type="button" class="cal-nav" data-cal-m="-1" aria-label="上个月">‹</button><b>${month.slice(0, 4)} 年 ${Number(month.slice(5))} 月</b><button type="button" class="cal-nav" data-cal-m="1" aria-label="下个月">›</button></span></div>
     ${msg ? `<p class="site-msg error">${E(msg)}</p>` : ''}
     ${ws.length ? `<div class="cal-warn">${ws.map(x => `<div class="${x.c}"><b>${x.c === 'bad' ? '⚠ ' : '· '}${E(x.t)}</b>${x.list ? `<small>${x.list.map(E).join('<br>')}</small>` : ''}</div>`).join('')}</div>` : (ctx.list.length ? '<p class="sx-sub" style="margin:0 0 8px">✓ 接下来 14 天的关键日子都安排好了</p>' : '')}
     <div class="cal-legend">${ctx.list.map(p => `<span><em style="background:${color(p.project_id)}"></em>${E(p.address || p.contract_no)}</span>`).join('')}</div>
     <div class="cal-grid">${['一', '二', '三', '四', '五', '六', '日'].map(x => `<span class="cal-w">${x}</span>`).join('')}${cells.join('')}</div>
     <p class="sx-sub" style="margin:6px 0 0">圆点 = 工地有关键日子；方块 = 你排了去（✓ 去过交了日志，! 排了没去）；红框 = 有关键日子还没安排</p>
     <div class="cal-day"><h3>${md(sel)}${sel === t ? '（今天）' : ''}</h3>
      ${dayEv.length ? `<ul>${dayEv.map(e => `<li><em style="background:${color(e.id)}"></em><span><b>${E(siteName(e.id))}</b> · ${E(e.t)}</span></li>`).join('')}</ul>` : '<p class="sx-sub" style="margin:0">这天各工地没有关键日子。</p>'}
      ${dayV.length ? `<h4>我的安排</h4><ul>${dayV.map(v => `<li><em style="background:${color(v.project_id)}"></em><span><b>${SLOT[v.slot]} · ${E(siteName(v.project_id))}</b>${v.note ? ' · ' + E(v.note) : ''}${visited(v.project_id, v.on_date) ? ' <span class="ok">✓ 去过</span>' : v.on_date < t ? ' <span class="bad">没交日志</span>' : ''}</span>${v.on_date >= t ? `<button type="button" class="cal-del" data-cal-del="${v.id}" aria-label="删掉这条安排">删</button>` : ''}</li>`).join('')}</ul>` : ''}
      ${canAdd && ctx.list.length ? `<div class="cal-add"><h4>安排去工地</h4><select data-cal-site>${ctx.list.map(p => `<option value="${p.project_id}"${dayEv[0]?.id === p.project_id ? ' selected' : ''}>${E(p.address || p.contract_no)}</option>`).join('')}</select>
       <div class="cal-slots">${Object.entries(SLOT).map(([k, n], i) => `<label><input type="radio" name="cal-slot" value="${k}"${i === 0 ? ' checked' : ''}> ${n}</label>`).join('')}</div>
       <input data-cal-note maxlength="200" placeholder="去做什么（选填），例如：看水电隐蔽验收"><button type="button" class="site-primary" data-cal-add ${busy ? 'disabled' : ''}>加入计划</button></div>` : ''}
     </div></section>`;
  }

  function bind(el) {
    el.addEventListener('click', async e => {
      const b = e.target.closest('button'); if (!b || !ctx) return;
      if (b.dataset.calDay) { sel = b.dataset.calDay; ctx.rerender(); return; }
      if (b.dataset.calM) { const d = new Date(month + '-01T00:00:00Z'); d.setUTCMonth(d.getUTCMonth() + Number(b.dataset.calM)); month = iso(d).slice(0, 7); sel = month === ctx.today().slice(0, 7) ? ctx.today() : month + '-01'; ctx.rerender(); load(); return; }
      if (b.dataset.calDel) { if (!confirm('删掉这条安排？')) return; const { error } = await ctx.sb.rpc('renovation_site_visit_delete', { p_id: b.dataset.calDel }); if (error) { msg = error.message; ctx.rerender(); return; } msg = ''; await load(true); return; }
      if ('calAdd' in b.dataset) {
        const box = b.closest('.cal-add'), pid = box.querySelector('[data-cal-site]').value, slot = box.querySelector('input[name="cal-slot"]:checked')?.value || 'day', note = box.querySelector('[data-cal-note]').value;
        busy = true; b.disabled = true;
        const { error } = await ctx.sb.rpc('renovation_site_visit_save', { p_project: pid, p_on: sel, p_slot: slot, p_note: note });
        busy = false; msg = error ? (/function|schema cache/i.test(error.message) ? '工作计划要先在数据库开通（site_visit_plan_migration.sql）' : error.message) : '';
        await load(true);
      }
    });
  }
  return { html, bind, reload: () => load(true) };
})();

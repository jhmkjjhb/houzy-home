'use strict';
// 我的资料与电子名片：员工自己填资料，名片按公司统一设计自动画出来（图片 + 通讯录文件）。
(() => {
 const sb = window.supabase.createClient('https://csabbxiijzghooppayae.supabase.co', 'sb_publishable__9KY2RRSxb1excfVxBTH_Q_5HtFWxmH');
 const $ = id => document.getElementById(id), esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
 const COMPANY = { zh: '合屋整装', en: 'HOUZY HOME', legal: 'HOUZY HOME SDN. BHD.', web: 'houzyhome.com', address: '141, Jalan Mutiara Emas 10/19, Taman Mount Austin, 81100 Johor Bahru, Johor' };
 const ROLE = { staff: '店员', store_manager: '店长', regional_manager: '区域经理', general_manager: '总经理', admin: '管理员', superadmin: '管理员', supervisor: '监理', finance: '财务', warehouse: '仓库' };
 const FIELDS = ['name_zh', 'name_en', 'title_zh', 'title_en', 'phone', 'whatsapp', 'email'];
 let me = null, people = [], current = null, isTop = false, photoImg = null, photoPath = '', newPhoto = null, logoImg = null;
 const say = (t, err) => { $('msg').textContent = t || ''; $('msg').className = 'msg' + (err ? ' err' : ''); };

 // 马来西亚号码转 WhatsApp 链接用的纯数字：012-3456789 → 60123456789
 function waDigits(v) { let d = String(v || '').replace(/\D/g, ''); if (!d) return ''; if (d.startsWith('0')) d = '6' + d; else if (d.length <= 10 && !d.startsWith('6')) d = '60' + d; return d; }
 function loadImg(src) { return new Promise(res => { if (!src) return res(null); const i = new Image(); i.crossOrigin = 'anonymous'; i.onload = () => res(i); i.onerror = () => res(null); i.src = src; }); }
 async function photoUrl(path) { if (!path) return ''; const { data } = await sb.storage.from('staff-photos').createSignedUrl(path, 3600); return data?.signedUrl || ''; }

 // 当前表单里的资料（加上门店、默认值）
 function cardData() {
  const v = Object.fromEntries(FIELDS.map(k => [k, $(k).value.trim()]));
  return { ...v, whatsapp: v.whatsapp || v.phone, store: current?.store_name || '', address: current?.store_address || COMPANY.address };
 }

 function qrCanvas(text) {
  if (!text || !window.QRCode) return null;
  const box = document.createElement('div'); new QRCode(box, { text, width: 300, height: 300, colorDark: '#153927', colorLight: '#ffffff', correctLevel: QRCode.CorrectLevel.M });
  return box.querySelector('canvas') || box.querySelector('img');
 }
 // 公司统一名片：左边深绿品牌区，右边资料 + WhatsApp 二维码。2100×1200（90×51mm 的 600dpi 左右），印刷也够清楚。
 function drawCard(cv, d) {
  const ctx = cv.getContext('2d'), W = cv.width, H = cv.height, L = 720;
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = '#fbf8f1'; ctx.fillRect(0, 0, W, H);
  const g = ctx.createLinearGradient(0, 0, L, H); g.addColorStop(0, '#1b4631'); g.addColorStop(1, '#0d2519'); ctx.fillStyle = g; ctx.fillRect(0, 0, L, H);
  ctx.strokeStyle = 'rgba(200,169,110,.55)'; ctx.lineWidth = 3; ctx.strokeRect(40, 40, L - 80, H - 80);
  if (logoImg) ctx.drawImage(logoImg, 110, 150, 200, 200);
  ctx.fillStyle = '#c8a96e'; ctx.textBaseline = 'alphabetic';
  ctx.font = '600 78px "Playfair Display","Songti SC",Georgia,serif'; ctx.fillText('HOUZY HOME', 110, 480);
  ctx.font = '500 58px "Songti SC","Noto Serif SC",serif'; ctx.fillText(COMPANY.zh, 110, 570);
  ctx.fillStyle = 'rgba(228,207,155,.85)'; ctx.font = '400 32px -apple-system,"PingFang SC",sans-serif';
  ctx.fillText('全屋整装 · 定制家具 · 软装', 110, 650); ctx.font = '400 27px -apple-system,sans-serif'; ctx.fillText('Renovation · Custom Cabinetry · Home', 110, 700, L - 200);
  ctx.fillStyle = '#e4cf9b'; ctx.font = '500 34px -apple-system,sans-serif'; ctx.fillText(COMPANY.web, 110, 1040);
  ctx.fillStyle = 'rgba(228,207,155,.7)'; ctx.font = '400 26px -apple-system,sans-serif'; ctx.fillText(COMPANY.legal, 110, 1090);
  // 右边
  const X = L + 110, R = W - 110;
  if (photoImg) { ctx.save(); ctx.beginPath(); ctx.arc(R - 150, 260, 150, 0, Math.PI * 2); ctx.clip(); const s = Math.min(photoImg.width, photoImg.height); ctx.drawImage(photoImg, (photoImg.width - s) / 2, (photoImg.height - s) / 2, s, s, R - 300, 110, 300, 300); ctx.restore(); ctx.strokeStyle = '#c8a96e'; ctx.lineWidth = 6; ctx.beginPath(); ctx.arc(R - 150, 260, 153, 0, Math.PI * 2); ctx.stroke(); }
  ctx.fillStyle = '#153927'; ctx.font = '600 104px "Songti SC","Noto Serif SC",Georgia,serif'; ctx.fillText(d.name_zh || '姓名', X, 260);
  ctx.fillStyle = '#245640'; ctx.font = '500 52px "Playfair Display",Georgia,serif'; if (d.name_en) ctx.fillText(d.name_en, X, 335);
  ctx.fillStyle = '#9a7a3f'; ctx.font = '500 40px -apple-system,"PingFang SC",sans-serif'; ctx.fillText([d.title_zh, d.title_en].filter(Boolean).join('  ·  ') || '职位', X, 410);
  ctx.strokeStyle = '#c8a96e'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(X, 465); ctx.lineTo(X + 360, 465); ctx.stroke();
  const rows = [['手机', d.phone], ['WhatsApp', d.whatsapp && d.whatsapp !== d.phone ? d.whatsapp : ''], ['邮箱', d.email], ['门店', d.store ? COMPANY.en + ' · ' + d.store : '']].filter(r => r[1]);
  let y = 560; const qrW = 300, textW = R - X - qrW - 60;
  for (const [k, v] of rows) { ctx.fillStyle = '#7c776e'; ctx.font = '500 30px -apple-system,"PingFang SC",sans-serif'; ctx.fillText(k, X, y); ctx.fillStyle = '#1a1a1a'; ctx.font = '500 42px -apple-system,"PingFang SC",sans-serif'; ctx.fillText(v, X + 190, y); y += 82; }
  ctx.fillStyle = '#7c776e'; ctx.font = '500 30px -apple-system,"PingFang SC",sans-serif'; ctx.fillText('地址', X, y);
  ctx.fillStyle = '#1a1a1a'; ctx.font = '400 34px -apple-system,"PingFang SC",sans-serif'; wrapText(ctx, d.address, X + 190, y, textW - 190, 46, 3);
  const wa = waDigits(d.whatsapp), q = qrCanvas(wa ? 'https://wa.me/' + wa : '');
  if (q) { ctx.fillStyle = '#fff'; ctx.fillRect(R - qrW - 16, H - qrW - 150, qrW + 32, qrW + 32); ctx.drawImage(q, R - qrW, H - qrW - 134, qrW, qrW); ctx.fillStyle = '#7c776e'; ctx.font = '500 26px -apple-system,"PingFang SC",sans-serif'; ctx.textAlign = 'center'; ctx.fillText('扫码 WhatsApp 联系我', R - qrW / 2, H - 80); ctx.textAlign = 'left'; }
 }
 function wrapText(ctx, text, x, y, maxW, lh, maxLines) {
  const words = String(text || '').split(/(\s+)/); let line = '', n = 0;
  for (const w of words) {
   if (ctx.measureText(line + w).width > maxW && line.trim()) { if (++n >= maxLines) { ctx.fillText(line.trim() + '…', x, y); return; } ctx.fillText(line.trim(), x, y); y += lh; line = w.trimStart(); }
   else line += w;
  }
  if (line.trim()) ctx.fillText(line.trim(), x, y);
 }
 const redraw = () => drawCard($('card'), cardData());

 // 通讯录文件（vCard 3.0），带照片
 async function vcard(d) {
  const e = s => String(s || '').replace(/([,;\\])/g, '\\$1').replace(/\n/g, '\\n');
  const [first, ...last] = (d.name_en || '').split(' ');
  let photo = '';
  if (photoImg) { const c = document.createElement('canvas'); c.width = c.height = 400; const s = Math.min(photoImg.width, photoImg.height); c.getContext('2d').drawImage(photoImg, (photoImg.width - s) / 2, (photoImg.height - s) / 2, s, s, 0, 0, 400, 400); photo = c.toDataURL('image/jpeg', .85).split(',')[1]; }
  const lines = ['BEGIN:VCARD', 'VERSION:3.0', `N:${e(last.join(' ') || d.name_zh)};${e(first || '')};;;`, `FN:${e([d.name_zh, d.name_en].filter(Boolean).join(' '))}`, `ORG:${e(COMPANY.legal)};${e(d.store || COMPANY.zh)}`,
   (d.title_zh || d.title_en) && `TITLE:${e([d.title_zh, d.title_en].filter(Boolean).join(' / '))}`, d.phone && `TEL;TYPE=CELL:${e(d.phone)}`, d.whatsapp && d.whatsapp !== d.phone && `TEL;TYPE=CELL;TYPE=WhatsApp:${e(d.whatsapp)}`,
   d.email && `EMAIL;TYPE=WORK:${e(d.email)}`, `ADR;TYPE=WORK:;;${e(d.address)};;;;Malaysia`, `URL:https://${COMPANY.web}`, photo && `PHOTO;ENCODING=b;TYPE=JPEG:${photo}`, 'END:VCARD'].filter(Boolean);
  return new File([lines.join('\r\n')], `${d.name_zh || d.name_en || 'HOUZY'}-HOUZY HOME.vcf`, { type: 'text/vcard' });
 }
 const pngFile = () => new Promise(res => $('card').toBlob(b => res(new File([b], `${cardData().name_zh || 'HOUZY'}-名片.png`, { type: 'image/png' })), 'image/png'));
 function download(file) { const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = file.name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 30000); }

 async function squarePhoto(file) {
  const img = await createImageBitmap(file); const s = Math.min(img.width, img.height), out = Math.min(800, s), c = document.createElement('canvas'); c.width = c.height = out;
  c.getContext('2d').drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, out, out);
  return await new Promise(r => c.toBlob(b => r(b), 'image/jpeg', .86));
 }

 async function open(person) {
  current = person; const c = person.card || {}, mine = person.profile_id === me.id;
  FIELDS.forEach(k => { $(k).value = c[k] ?? ''; });
  if (!c.name_zh) $('name_zh').value = person.name || '';
  if (!c.phone) $('phone').value = person.phone_profile || '';
  if (!c.email && mine) $('email').value = me.email || '';
  const editable = mine || isTop; FIELDS.forEach(k => { $(k).readOnly = !editable; }); $('photo').disabled = !editable; $('save').hidden = !editable;
  $('form-title').textContent = mine ? '我的资料' : `${person.name || ''} 的资料`;
  $('editing').hidden = mine; $('editing').textContent = mine ? '' : editable ? `你在帮 ${person.name} 填资料（总经理 / 管理员可以帮同事补）。` : `这是 ${person.name} 的名片，只能看和下载，资料要本人改。`;
  $('back-me').hidden = mine;
  $('store-line').textContent = `门店：${person.store_name || '公司'}${person.store_address ? ' · ' + person.store_address : ''}（门店由管理员在员工管理里设）`;
  photoPath = c.photo_path || ''; newPhoto = null; photoImg = await loadImg(await photoUrl(photoPath));
  $('av').style.backgroundImage = photoImg ? `url("${photoImg.src}")` : '';
  redraw(); say('');
 }

 function drawDir() {
  $('dir').innerHTML = people.filter(p => !p.me).map(p => { const c = p.card || {}, miss = !c.title_zh && !c.title_en; return `<div class="dir-row"><div class="av" data-av="${esc(c.photo_path || '')}"></div><div><b>${esc(c.name_zh || p.name || '')}${c.name_en ? ' · ' + esc(c.name_en) : ''}</b><small>${esc(ROLE[p.role] || p.role)}${p.store_name ? ' · ' + esc(p.store_name) : ''}${miss ? ' · <span class="miss">名片还没填</span>' : ''}</small></div><button type="button" class="btn sec" data-open="${esc(p.profile_id)}">${isTop ? '看 / 帮填' : '看名片'}</button></div>`; }).join('') || '<p class="hint">还没有其他同事。</p>';
  document.querySelectorAll('[data-av]').forEach(async el => { const u = await photoUrl(el.dataset.av); if (u) el.style.backgroundImage = `url("${u}")`; });
 }

 async function save() {
  const d = Object.fromEntries(FIELDS.map(k => [k, $(k).value.trim()]));
  if (!d.name_zh && !d.name_en) return say('请至少填中文名或英文名', true);
  if (!d.phone) return say('请填手机，客户要靠这个联系你', true);
  if (d.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(d.email)) return say('邮箱格式不对', true);
  $('save').disabled = true;
  try {
   if (newPhoto) { const path = `${current.profile_id}/photo-${Date.now()}.jpg`; const { error } = await sb.storage.from('staff-photos').upload(path, newPhoto, { contentType: 'image/jpeg', upsert: false }); if (error) throw new Error('照片上传失败：' + error.message); photoPath = path; newPhoto = null; }
   const row = { profile_id: current.profile_id, ...d, photo_path: photoPath };
   const { error } = await sb.from('staff_cards').upsert(row, { onConflict: 'profile_id' }); if (error) throw error;
   current.card = { ...(current.card || {}), ...row }; drawDir(); say('已保存。名片已更新，可以下载了。');
  } catch (e) { say(e.message || String(e), true); } finally { $('save').disabled = false; }
 }

 async function start() {
  const { data: { session } } = await sb.auth.getSession();
  if (!session) { location.replace('login.html?next=' + encodeURIComponent('/portal/me.html')); return; }
  me = session.user;
  logoImg = await loadImg('/favicon.svg');
  const { data, error } = await sb.rpc('staff_card_directory');
  if (error) { say(/staff_card_directory|schema cache|function/i.test(error.message) ? '名片功能还没开通：需要先在数据库运行 staff_cards_migration.sql' : error.message, true); return; }
  people = data || []; const mine = people.find(p => p.me);
  if (!mine) { say('只有公司员工能用这个页面', true); return; }
  isTop = ['general_manager', 'admin', 'superadmin'].includes(mine.role);
  if (mine.role === 'supervisor') { $('back').href = 'renovation-site.html'; }
  if (mine.role === 'finance') { $('back').href = 'finance.html'; }
  if (mine.role === 'warehouse') { $('back').href = 'warehouse.html'; }
  $('dir-hint').textContent = isTop ? '你是管理层：可以帮还没填的同事补资料。' : '点「看名片」可以下载同事的名片，转给客户。';
  await open(mine); drawDir();
  if (navigator.canShare && navigator.canShare({ files: [new File(['x'], 'x.png', { type: 'image/png' })] })) $('share').hidden = false;
 }

 // 我的工资单：批准后就列出来（数据库只给本人）；核对 → 手写签收，或写原因退回；工资功能没开通就不显示
 let slips = [], cur = null, strokes = [], busy = false;
 const rm = v => (Number(v) || 0).toLocaleString('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
 const PST = { sign: ['等你签收', 'wait'], disputed: ['已退回，等财务处理', 'bad'], signed: ['已签，等财务付款', ''], paid: ['已付', ''] };
 async function loadSlips() {
  const { data, error } = await sb.rpc('my_payslips'); if (error || !Array.isArray(data)) return;
  slips = data; $('payslips').hidden = !slips.length;
  const st = d => d.state || 'paid', wait = slips.filter(d => st(d) === 'sign');
  $('todo-sign').hidden = !wait.length;
  $('todo-sign').innerHTML = wait.map(d => `<div><b>📄 ${esc(d.month)} 工资单等你签收</b><small>${d.dispute_reply ? '财务已回复你提的问题。' : ''}核对数字，没问题就签名；签好财务才能付款。</small></div><button type="button" class="btn" data-sign="${slips.indexOf(d)}">核对并签收</button>`).join('');
  $('slips').innerHTML = slips.map((d, i) => `<div class="dir-row"><div><b>${esc(d.month)} <span class="tag ${PST[st(d)][1]}">${PST[st(d)][0]}</span></b><small>实发 RM ${rm(window.PayrollCalc.totals(d).net)}${d.paid_on ? ` · ${esc(d.paid_on)} 付` : ''}</small></div><button type="button" class="btn sec" data-${st(d) === 'sign' ? 'sign' : 'slip'}="${i}">${st(d) === 'sign' ? '核对并签收' : '看工资单'}</button></div>`).join('');
  if (location.hash === '#payslips' && !loadSlips.done && slips.length) $(wait.length ? 'todo-sign' : 'payslips').scrollIntoView({ block: 'center' });
  loadSlips.done = true;
 }
 function paint() {
  const c = $('sign-pad'); if (!c) return; const w = c.clientWidth, h = c.clientHeight, k = Math.min(devicePixelRatio || 1, 2), x = c.getContext('2d');
  c.width = Math.round(w * k); c.height = Math.round(h * k); x.scale(k, k); x.lineWidth = 2.4; x.lineCap = x.lineJoin = 'round'; x.strokeStyle = '#1f2d26';
  strokes.forEach(s => { if (s.length < 2) return; x.beginPath(); s.forEach((p, i) => i ? x.lineTo(p[0] * w, p[1] * h) : x.moveTo(p[0] * w, p[1] * h)); x.stroke(); });
 }
 // 签名图：固定大小，存档和打印都清楚
 function signPng() {
  const c = document.createElement('canvas'), r = $('sign-pad'), ratio = r.clientWidth / r.clientHeight; c.height = 200; c.width = Math.round(200 * ratio); const x = c.getContext('2d');
  x.lineWidth = 3; x.lineCap = x.lineJoin = 'round'; x.strokeStyle = '#1f2d26'; strokes.forEach(s => { if (s.length < 2) return; x.beginPath(); s.forEach((p, i) => i ? x.lineTo(p[0] * c.width, p[1] * c.height) : x.moveTo(p[0] * c.width, p[1] * c.height)); x.stroke(); });
  return c.toDataURL('image/png');
 }
 function openSign(d) {
  cur = d; strokes = []; const t = window.PayrollCalc.totals(d), l = (n, v, s = '') => Number(v) ? `<div class="ps-l"><span>${n}</span><span>${s}RM ${rm(v)}</span></div>` : '';
  const acct = String(d.bank_account || '');
  $('sign-body').innerHTML = `<h2>${esc(d.month)} 工资单</h2><p class="hint" style="margin:2px 0 0">${esc(d.staff_name)}${d.store_name ? ' · ' + esc(d.store_name) : ''} · ${esc(d.approved_name || '')} 已批准</p>
   ${d.dispute_reply ? `<p class="editing" style="margin:10px 0 0">你说：${esc(d.dispute_note)}<br><b>财务回复：${esc(d.dispute_reply)}</b></p>` : ''}
   <h3>收入</h3>${l('底薪', d.base)}${l('津贴', d.allowance)}${l('提成', d.commission)}${l('加班', d.ot)}${l('奖金', d.bonus)}${l('其他', d.other_add)}<div class="ps-l sum"><span>应发合计</span><span>RM ${rm(t.gross)}</span></div>
   <h3>扣款</h3>${l('公积金 EPF', d.epf_ee, '− ')}${l('社险 SOCSO', d.socso_ee, '− ')}${l('就业保险 EIS', d.eis_ee, '− ')}${l('预扣税 PCB', d.pcb, '− ')}${l(esc(d.deduction_note || '其他扣款'), d.deduction, '− ')}<div class="ps-l sum"><span>扣款合计</span><span>− RM ${rm(t.deductions)}</span></div>
   <div class="ps-net"><span>实发工资</span><b>RM ${rm(t.net)}</b></div>
   ${acct ? `<p class="hint">转到：${esc(d.bank_name || '银行')} 尾号 ${esc(acct.slice(-4))}。户口不对请先告诉财务。</p>` : ''}
   <div id="sign-step"><p style="margin:0 0 6px;font-weight:600">没问题的话，在下面手写签名</p><canvas id="sign-pad" aria-label="手写签名"></canvas>
    <div class="acts"><button type="button" class="btn" id="do-sign">确认金额无误，签收</button><button type="button" class="btn sec" id="re-sign">清除重签</button><button type="button" class="btn red" id="not-ok">金额不对</button></div></div>
   <div id="bad-step" hidden><label>哪里不对？（财务会看到）<textarea id="bad-note" maxlength="300" placeholder="例：11 月加班 6 小时没有算进去"></textarea></label><div class="acts"><button type="button" class="btn" id="do-bad">退回给财务</button><button type="button" class="btn sec" id="bad-back">返回</button></div></div>
   <p class="msg" id="sign-msg" role="status"></p><button type="button" class="btn sec" id="sign-close" style="width:100%">先关掉，晚点再签</button>`;
  $('sign-box').showModal(); $('sign-box').scrollTop = 0; paint();
  const c = $('sign-pad'); let id = null; const at = e => { const r = c.getBoundingClientRect(); return [Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)), Math.max(0, Math.min(1, (e.clientY - r.top) / r.height))]; };
  c.onpointerdown = e => { if (busy || id !== null || e.button) return; e.preventDefault(); c.setPointerCapture(e.pointerId); id = e.pointerId; strokes.push([at(e)]); };
  c.onpointermove = e => { if (e.pointerId !== id) return; e.preventDefault(); strokes.at(-1).push(at(e)); paint(); };
  c.onpointerup = c.onpointercancel = e => { if (e.pointerId === id) id = null; };
 }
 const sayS = (t, err) => { const m = $('sign-msg'); m.textContent = t || ''; m.className = 'msg' + (err ? ' err' : ''); };
 async function send(fn, args, done) {
  if (busy) return; busy = true; $('sign-body').querySelectorAll('button').forEach(b => { b.disabled = true; }); sayS('正在提交…');
  try { const { error } = await sb.rpc(fn, args); if (error) throw error; $('sign-box').close(); say(done); await loadSlips(); $('payslips').scrollIntoView({ block: 'center', behavior: 'smooth' }); }
  catch (e) { sayS(e.message || String(e), true); loadSlips().catch(() => {}); } finally { busy = false; $('sign-body').querySelectorAll('button').forEach(b => { b.disabled = false; }); }
 }
 $('sign-body').addEventListener('click', e => {
  const k = e.target.id; if (!k || busy) return;
  if (k === 'sign-close') $('sign-box').close();
  if (k === 're-sign') { strokes = []; paint(); sayS(''); }
  if (k === 'not-ok' || k === 'bad-back') { $('bad-step').hidden = k === 'bad-back'; $('sign-step').hidden = k === 'not-ok'; sayS(''); if (k === 'bad-back') paint(); else $('bad-note').focus(); }
  if (k === 'do-sign') { if (strokes.reduce((n, s) => n + s.length, 0) < 8) return sayS('请先在框里手写签名', true); return send('payroll_sign', { p_line: cur.id, p_fp: cur.fp, p_signature: signPng() }, '已签收，财务可以付款了。'); }
  if (k === 'do-bad') { const t = $('bad-note').value.trim(); if (!t) return sayS('请写哪里不对', true); return send('payroll_dispute', { p_line: cur.id, p_fp: cur.fp, p_note: t }, '已退回给财务，处理好会再请你签。'); }
 });
 document.addEventListener('click', e => {
  const g = e.target.closest('[data-sign]'); if (g) return openSign(slips[+g.dataset.sign]);
  const b = e.target.closest('[data-slip]'); if (!b) return; const w = window.open('', '_blank'); if (!w) return say('浏览器拦住了新窗口，请允许弹出窗口', true); w.document.write(window.PayrollCalc.slipHtml(slips[+b.dataset.slip])); w.document.close();
 });
 FIELDS.forEach(k => $(k).addEventListener('input', redraw));
 $('photo').addEventListener('change', async e => { const f = e.target.files[0]; if (!f) return; try { newPhoto = await squarePhoto(f); const u = URL.createObjectURL(newPhoto); photoImg = await loadImg(u); $('av').style.backgroundImage = `url("${u}")`; redraw(); say('照片已选好，点「保存资料」才会存上。'); } catch (err) { say('这张照片读不了，换一张试试', true); } e.target.value = ''; });
 $('save').onclick = save;
 $('back-me').onclick = () => open(people.find(p => p.me));
 $('dl-png').onclick = async () => { redraw(); download(await pngFile()); };
 $('dl-vcf').onclick = async () => download(await vcard(cardData()));
 $('share').onclick = async () => { try { redraw(); await navigator.share({ files: [await pngFile(), await vcard(cardData())], title: 'HOUZY HOME 名片' }); } catch (e) { if (e.name !== 'AbortError') { try { await navigator.share({ files: [await pngFile()] }); } catch (x) { if (x.name !== 'AbortError') say('这台手机不能直接分享，请先下载名片图片', true); } } } };
 document.addEventListener('click', e => { const b = e.target.closest('[data-open]'); if (b) { open(people.find(p => p.profile_id === b.dataset.open)); window.scrollTo({ top: 0, behavior: 'smooth' }); } });
 start().catch(e => say(e.message || String(e), true));
 loadSlips().catch(() => {});
})();

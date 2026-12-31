// 一键导出凭证（只有财务）：把系统里上传的单据、付款回单、总账凭证打包成 zip，附一张 Excel 清单，给外部记账的人。
// 文件只下载到财务自己的电脑，系统不会发给任何人；能看到什么由数据库权限决定，这里没有放宽。
'use strict';
window.VoucherExport = (() => {
const BUCKET = 'renovation-expenses', PART = 400 * 1024 * 1024; // 一个 zip 最多约 400MB，再多就分几包，免得手机内存不够
const LEDGER = { income: '营业收入', operating_expense: '经营费用', capital: '股东投入', shareholder_loan: '股东借款', owner_advance: '个人垫付', owner_repayment: '归还股东', intercompany: '公司间往来', transfer: '账户转账', fx_exchange: '币种兑换', opening_balance: '期初余额', unclassified: '待分类' };

// ---------- zip：照片和 PDF 本来就压缩过，直接装进去 ----------
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = u8 => { let c = 0xFFFFFFFF; for (let i = 0; i < u8.length; i++) c = CRC[(c ^ u8[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
function zip(files) { // files: [{name, body: Blob|Uint8Array, size, crc}]
  const enc = new TextEncoder(), parts = [], dir = [], d = new Date(Date.now() + 8 * 36e5);
  const time = (d.getUTCHours() << 11) | (d.getUTCMinutes() << 5) | (d.getUTCSeconds() >> 1), day = ((d.getUTCFullYear() - 1980) << 9) | ((d.getUTCMonth() + 1) << 5) | d.getUTCDate();
  let at = 0;
  const head = (sig, f, name, extra) => { const v = new DataView(new ArrayBuffer(extra ? 46 : 30)); let p = 0; const w16 = n => { v.setUint16(p, n, true); p += 2; }, w32 = n => { v.setUint32(p, n, true); p += 4; };
    w32(sig); if (extra) w16(20); w16(20); w16(0x0800); w16(0); w16(time); w16(day); w32(f.crc); w32(f.size); w32(f.size); w16(name.length); w16(0); // 0x0800 = 文件名是 UTF-8，中文不会乱码
    if (extra) { w16(0); w16(0); w16(0); w32(0); w32(extra.at); } return new Uint8Array(v.buffer); };
  for (const f of files) { const name = enc.encode(f.name); parts.push(head(0x04034b50, f, name), name, f.body); dir.push(head(0x02014b50, f, name, { at }), name); at += 30 + name.length + f.size; }
  const size = dir.reduce((n, x) => n + x.length, 0), v = new DataView(new ArrayBuffer(22));
  v.setUint32(0, 0x06054b50, true); v.setUint16(8, files.length, true); v.setUint16(10, files.length, true); v.setUint32(12, size, true); v.setUint32(16, at, true);
  return new Blob([...parts, ...dir, new Uint8Array(v.buffer)], { type: 'application/zip' });
}
// 看文件开头认格式：上传时一律叫 .jpg，实际可能是 PNG / HEIC
function sniff(u8) {
  const s = String.fromCharCode(...u8.slice(0, 12));
  return s.startsWith('%PDF') ? 'pdf' : u8[0] === 0xFF && u8[1] === 0xD8 ? 'jpg' : s.startsWith('\x89PNG') ? 'png' : s.startsWith('RIFF') && s.slice(8) === 'WEBP' ? 'webp' : /^ftyp(hei|hev|mif|msf)/.test(s.slice(4)) ? 'heic' : s.startsWith('GIF8') ? 'gif' : '';
}

// ---------- 读资料 ----------
// 一次最多拿 1000 笔，按编号一页一页拿到完，旧的不会漏
async function readAll(sb, table, filter = q => q) {
  const out = []; let last = '';
  for (;;) { let q = filter(sb.from(table).select('*')); if (last) q = q.gt('id', last); const { data, error } = await q.order('id').limit(1000); if (error) throw error; if (!data?.length) return out; out.push(...data); last = data[data.length - 1].id; }
}
async function load(c) {
  const [exp, led, named] = await Promise.all([
    readAll(c.sb, 'renovation_expenses', q => q.in('status', ['pending', 'approved', 'paid'])),
    readAll(c.sb, 'company_ledger_entries', q => q.neq('status', 'void')),
    c.rpc('renovation_expense_list', { p_scope: 'all' })]);
  const names = Object.fromEntries((named || []).map(x => [x.id, x])), store = Object.fromEntries((c.stores || []).map(s => [s.id, s.name]));
  // 名单只给最近 1000 笔；更旧的另外查单号，查不到就写清楚，不留空
  const old = exp.filter(x => !names[x.id]), refs = {};
  for (const [table, key, col] of [['orders', 'order_id', 'order_no'], ['renovation_projects', 'project_id', 'contract_no']]) {
    const ids = [...new Set(old.map(x => x[key]).filter(Boolean))];
    for (let i = 0; i < ids.length; i += 100) { const { data } = await c.sb.from(table).select('id,' + col).in('id', ids.slice(i, i + 100)); (data || []).forEach(r => { refs[r.id] = r[col]; }); }
  }
  const byLedger = {}; led.forEach(g => { if (g.expense_id) (byLedger[g.expense_id] ||= []).push(g); });
  const used = new Set(), seen = new Set(), rows = [];
  const no = (day, id) => { const d = String(day || '').replace(/-/g, '') || '00000000', h = String(id).replace(/-/g, '').toUpperCase(); let n = d + '-' + h.slice(0, 6); if (seen.has(n)) n = d + '-' + h.slice(0, 14); seen.add(n); return n; };
  for (const x of exp.filter(x => x.status !== 'pending').sort((a, b) => String(a.id).localeCompare(String(b.id)))) {
    const n = names[x.id] || {}, files = [], miss = [], add = (path, label) => { if (path && !files.some(f => f.path === path)) files.push({ path, label }); };
    (x.docs || []).forEach((d, i) => add(d, '单据' + (i + 1)));
    let k = 0; (byLedger[x.id] || []).forEach(g => { used.add(g.id); (g.docs || []).forEach(d => add(d, '总账凭证' + ++k)); });
    if (!files.length) miss.push(x.source === 'bank' ? '没有上传单据（从银行流水直接记的）' : x.source === 'ledger' ? '没有上传单据（从公司总账记的）' : '没有上传单据');
    add(x.paid_proof, '付款回单');
    if (x.status === 'paid' && !x.paid_proof && !['bank', 'ledger'].includes(x.source)) miss.push('没有付款回单');
    rows.push({ no: no(x.spent_on, x.id), kind: '支出', side: '付', day: x.spent_on, paid: x.paid_on, store: n.store_name || store[x.store_id] || '', where: x.project_id ? '整装单' : x.order_id ? '普通订单' : '门店开销',
      ref: x.project_id ? n.contract_no || refs[x.project_id] || '单号没读到' : x.order_id ? n.order_no || refs[x.order_id] || '单号没读到' : '', customer: n.customer_name || n.order_customer || '',
      cat: x.category === 'overhead' ? c.OTYPE[x.overhead_type] || c.CAT.overhead : c.CAT[x.category] || x.category, payee: x.payee, cur: x.currency || 'MYR', amount: Number(x.amount), sst: Number(x.sst) || 0,
      ocur: x.orig_currency || '', oamt: x.orig_currency ? Number(x.orig_amount) : '', doc: c.docName?.(x) || c.DOC[x.doc_type] || x.doc_type || '', docNo: x.doc_no || '', st: c.ST[x.status] || x.status, acct: x.paid_account || '', payRef: x.paid_ref || '', note: x.note || '', files, miss });
  }
  // 总账里没有连到请款的凭证（换汇、转账、股东投入等）；没传凭证的银行流水不列，只列标了「待补发票」的
  for (const g of led) {
    if (used.has(g.id) || !((g.docs || []).length || g.doc_due)) continue;
    rows.push({ no: no(g.entry_date, g.id), kind: '公司总账', side: g.direction === 'in' ? '收' : '付', day: g.entry_date, paid: g.entry_date, store: '', where: '公司总账', ref: g.pair_key || '', customer: '', cat: LEDGER[g.entry_kind] || g.entry_kind,
      payee: g.counterparty || '', cur: g.currency, amount: Number(g.amount), sst: 0, ocur: '', oamt: '', doc: '', docNo: g.voucher_ref || '', st: g.status === 'confirmed' ? '已确认' : '待复核', acct: g.account_name || '', payRef: '',
      note: [g.description, g.review_note].filter(Boolean).join(' · '), files: [...new Set(g.docs || [])].map((path, i) => ({ path, label: '总账凭证' + (i + 1) })), miss: (g.docs || []).length ? [] : ['还没补发票'] });
  }
  rows.sort((a, b) => String(a.day || '').localeCompare(String(b.day || '')) || a.no.localeCompare(b.no));
  return { rows, pending: exp.filter(x => x.status === 'pending') };
}
// 单据日期或付款日期有一个落在这段时间就算：上个月的单、这个月才付款，这个月也会带上付款回单
const hit = (r, from, to) => { const ok = d => d && (!from || d >= from) && (!to || d <= to); return (!from && !to) || ok(r.day) || ok(r.paid); };

// ---------- Excel 清单 ----------
const clean = s => String(s || '').normalize('NFC').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 20);
const HEAD = [['编号', 17], ['记录', 9], ['收/付', 6], ['单据日期', 11], ['付款日期', 11], ['门店', 14], ['归属', 10], ['单号', 18], ['客户', 14], ['类别', 14], ['收款人 / 对方', 22], ['币种', 6], ['金额', 12], ['其中SST', 9], ['原币', 6], ['原币金额', 12], ['单据类型', 11], ['单据号', 14], ['状态', 10], ['付款户口', 12], ['转账参考号', 16], ['备注', 30], ['凭证情况', 30]];
function sheet(rows, got, multi, from, to) {
  const n = Math.max(1, ...rows.map(r => r.files.length)), aoa = [[...HEAD.map(h => h[0]), ...Array.from({ length: n }, (_, i) => '文件' + (i + 1))]];
  rows.forEach(r => aoa.push([r.no, r.kind, r.side, r.day || '', r.paid || '', r.store, r.where, r.ref, r.customer, r.cat, r.payee, r.cur, r.amount, r.sst || '', r.ocur, r.oamt, r.doc, r.docNo, r.st, r.acct, r.payRef, r.note, state(r, got, from, to), ...r.files.map(f => { const g = got.get(f.path); return g?.name ? f.label + (multi ? `（第 ${g.part} 包）` : '') : f.label + '（没下载到）'; })]));
  const ws = XLSX.utils.aoa_to_sheet(aoa); ws['!cols'] = aoa[0].map((_, i) => ({ wch: HEAD[i]?.[1] || 14 })); ws['!autofilter'] = { ref: ws['!ref'] };
  rows.forEach((r, y) => { const cell = x => ws[XLSX.utils.encode_cell({ r: y + 1, c: x })]; [12, 13, 15].forEach(x => { const k = cell(x); if (k?.t === 'n') k.z = '#,##0.00'; });
    r.files.forEach((f, i) => { const g = got.get(f.path); if (g?.name) cell(HEAD.length + i).l = { Target: g.name, Tooltip: g.name }; }); });
  return ws;
}
const state = (r, got, from, to) => { const bad = r.files.filter(f => !got.get(f.path)?.name), odd = r.files.filter(f => got.get(f.path)?.name && !got.get(f.path).known), out = (from || to) && r.day && ((from && r.day < from) || (to && r.day > to));
  return [...r.miss, ...bad.map(f => `${f.label}没下载到：${got.get(f.path)?.err || '原因不明'}`), ...odd.map(f => f.label + '认不出格式，请打开看看')].join('；') + (out ? (r.miss.length || bad.length || odd.length ? '；' : '') + '单据是别的月份，付款在这段时间' : '') || '齐全'; };
const hasGap = (r, got) => r.miss.length || r.files.some(f => !got.get(f.path)?.known);

// ---------- 画面 ----------
let C = null, D = null, S = { mode: 'all', from: '', to: '' }, job = null, done = null, cache = new Map();
const month = off => { const d = new Date(C.today().slice(0, 7) + '-01T00:00:00Z'); d.setUTCMonth(d.getUTCMonth() + off); const a = d.toISOString().slice(0, 10); d.setUTCMonth(d.getUTCMonth() + 1); d.setUTCDate(0); return [a, d.toISOString().slice(0, 10)]; };
const range = () => S.mode === 'this' ? month(0) : S.mode === 'last' ? month(-1) : S.mode === 'pick' ? [S.from, S.to] : ['', ''];
const span = (a, b) => a || b ? `${a || '最早'} 到 ${b || '今天'}` : '全部时间';
const pick = () => { const [a, b] = range(); return D.rows.filter(r => hit(r, a, b)); };
const uniq = rows => [...new Set(rows.flatMap(r => r.files.map(f => f.path)))];
function draw() {
  const el = C.el(); if (!el) return; const { E, money } = C, [a, b] = range(), rows = pick(), files = uniq(rows), miss = rows.filter(r => r.miss.length), wait = D.pending.filter(x => hit({ day: x.spent_on }, a, b)).length;
  const bad = (S.mode === 'pick' && S.from && S.to && S.from > S.to) ? '开始日期比结束日期晚，请改一下。' : '';
  el.innerHTML = `<div class="card"><h2>一键导出凭证</h2><p class="hint">把系统里上传的单据、付款回单和公司总账凭证打包下载，附一张 Excel 清单。清单里的编号就是文件名开头，点文件名能直接打开。</p>
   <div class="rc-seg" role="group" aria-label="时间">${[['all', '全部'], ['this', '本月'], ['last', '上个月'], ['pick', '自己选日期']].map(([k, n]) => `<button type="button" data-ve-mode="${k}" class="${S.mode === k ? 'on' : ''}" ${job ? 'disabled' : ''}>${n}</button>`).join('')}</div>
   ${S.mode === 'pick' ? `<div class="row" style="margin-top:10px"><label>从<input type="date" data-ve-from value="${E(S.from)}" ${job ? 'disabled' : ''}></label><label>到<input type="date" data-ve-to value="${E(S.to)}" ${job ? 'disabled' : ''}></label></div>` : ''}
   <div class="tot" style="margin-top:12px"><div><small>${span(a, b)}</small><b>${rows.length} 笔</b></div><div><small>凭证文件</small><b>${files.length} 个</b></div><div><small>缺单据或回单</small><b>${miss.length} 笔</b></div></div>
   ${bad ? `<p class="msg err">${bad}</p>` : ''}
   <button type="button" class="btn" data-ve-go ${job || bad || !rows.length ? 'disabled' : ''} style="width:100%;max-width:420px">${job ? E(job.text) : `一键导出（${files.length} 个文件）`}</button>
   ${job ? `<progress data-ve-bar max="${job.max || 1}" value="${job.n || 0}" style="display:block;width:100%;max-width:420px;margin-top:10px"></progress><p class="hint">导出完之前请不要关掉这一页。</p>` : ''}
   ${done ? `<div data-ve-done style="margin-top:12px"><p class="msg${done.fail ? ' err' : ''}">${done.fail ? `有 ${done.fail} 个文件没下载到，清单里已经写明是哪几个。再按一次「一键导出」，只会重新下载这几个。` : `导出好了：${done.rows} 笔，${done.files} 个文件。`}</p>${done.zips.map(z => `<p style="margin:6px 0"><a class="link" href="${z.url}" download="${E(z.name)}">没有自动下载？点这里存：${E(z.name)}</a></p>`).join('')}</div>` : ''}
   <p class="hint" style="margin-top:12px">里面有收款人、金额和银行资料，只交给记账的人。只算已批准和已付的${wait ? `；还有 ${wait} 笔待批准，没有放进去` : ''}。客户付款的截图系统没有存档，所以不在里面。</p></div>
   ${miss.length ? `<div class="card"><h2>缺凭证的 ${miss.length} 笔</h2><p class="hint">照样会写进清单。可以先请提交的人补上，再导出。</p>${miss.slice(0, 50).map(r => `<div class="item"><div class="item-head"><b>${E(r.payee || r.cat)}</b><span class="money">${money(r.amount, r.cur)}</span></div><small>${E(r.day || '没有日期')} · ${E([r.where, r.ref, r.store].filter(Boolean).join(' · '))}</small><small style="color:var(--red)">${E(r.miss.join('；'))}</small></div>`).join('')}${miss.length > 50 ? `<p class="hint">这里只列前 50 笔，全部在 Excel 的「要补的」里。</p>` : ''}</div>` : ''}`;
}
const step = (text, n, max) => { job = { text, n, max }; const el = C.el(), b = el?.querySelector('[data-ve-go]'), p = el?.querySelector('[data-ve-bar]'); if (b && p) { b.textContent = text; p.max = max || 1; p.value = n || 0; } else draw(); };
async function grab(path) {
  if (cache.get(path)?.body) return; let err = '';
  for (let t = 0; t < 2; t++) {
    try { const { data, error } = await C.sb.storage.from(BUCKET).download(path); if (error) throw error; const u8 = new Uint8Array(await data.arrayBuffer()); if (!u8.length) { err = '文件是空的'; break; }
      const kind = sniff(u8); cache.set(path, { body: new Blob([u8]), size: u8.length, crc: crc32(u8), known: !!kind, ext: kind || (path.split('.').pop() || 'bin').toLowerCase().replace(/[^a-z0-9]/g, '') }); return;
    } catch (e) { const m = String(e?.message || ''); err = /not.?found|400|404/i.test(m + (e?.statusCode || e?.status || '')) ? '系统里找不到这个文件' : /fetch|network|timeout/i.test(m) ? '网络断了' : m && /[一-龥]/.test(m) ? m : '没有读到'; if (!t) await new Promise(r => setTimeout(r, 600)); }
  }
  cache.set(path, { err });
}
async function go() {
  if (job) return; const rows = pick(), [a, b] = range(), paths = uniq(rows); if (!rows.length) return;
  const drop = e => { e.preventDefault(); e.returnValue = ''; }; window.addEventListener('beforeunload', drop);
  done?.zips.forEach(z => URL.revokeObjectURL(z.url)); done = null; step('正在准备…', 0, 1); draw();
  try {
    await C.loadXLSX();
    let n = 0; const queue = [...paths]; step(`正在下载 0 / ${paths.length}`, 0, paths.length);
    await Promise.all(Array.from({ length: 4 }, async () => { while (queue.length) { await grab(queue.shift()); step(`正在下载 ${++n} / ${paths.length}`, n, paths.length); } }));
    step('正在打包…', paths.length, paths.length); await new Promise(r => setTimeout(r, 30));
    // 同一张单据挂在几笔上的，只放一份，几笔都指到它
    const got = new Map(), bins = [[]]; let size = 0;
    for (const r of rows) for (const f of r.files) { if (got.has(f.path)) continue; const g = cache.get(f.path); if (!g?.body) { got.set(f.path, { err: g?.err }); continue; }
      if (size && size + g.size > PART) { bins.push([]); size = 0; } size += g.size;
      const it = { ...g, part: bins.length, name: `${String(r.day || '').slice(0, 7) || '没有日期'}/${[r.no, clean(r.payee), r.cur + r.amount.toFixed(2), f.label].filter(Boolean).join('_')}.${g.ext}` }; got.set(f.path, it); bins[bins.length - 1].push(it); }
    const multi = bins.length > 1, wb = XLSX.utils.book_new(), gaps = rows.filter(r => hasGap(r, got)), fail = paths.filter(p => !got.get(p)?.name).length, packed = paths.length - fail;
    XLSX.utils.book_append_sheet(wb, sheet(rows, got, multi, a, b), '凭证清单'); XLSX.utils.book_append_sheet(wb, sheet(gaps, got, multi, a, b), '要补的');
    const wait = D.pending.filter(x => hit({ day: x.spent_on }, a, b)).length, info = XLSX.utils.aoa_to_sheet([['HOUZY 凭证清单'], ['时间', span(a, b)], ['导出日期', C.today()], ['笔数', rows.length], ['文件数', packed], ['没下载到的文件', fail], ['要补的笔数', gaps.length], ['待批准、没有放进来的', wait], [],
      ['怎么对'], ['每一笔有一个编号，文件名开头就是这个编号。先把 zip 解压，再打开这张清单，点「文件1、文件2…」能直接打开。'], [multi ? `文件太多，分成 ${bins.length} 包，请全部解压到同一个文件夹。` : '文件按单据日期的月份分文件夹。'], ['单据日期或付款日期有一个在这段时间里就会列出来，所以跨月的单可能在两个月的清单都有，编号一样就是同一笔。'], ['同一张单据挂在几笔上时，只放一个文件，几笔都指到它。'], ['只含已批准和已付的支出，以及公司总账里有凭证或待补发票的记录。客户付款的截图系统没有存档，不在里面。']]);
    info['!cols'] = [{ wch: 24 }, { wch: 28 }]; XLSX.utils.book_append_sheet(wb, info, '说明');
    const xl = new Uint8Array(XLSX.write(wb, { bookType: 'xlsx', type: 'array' })), list = { name: '凭证清单.xlsx', body: xl, size: xl.length, crc: crc32(xl) };
    const base = 'HOUZY凭证_' + (a || b ? `${a || '最早'}_${b || C.today()}` : `全部_${C.today()}`);
    const zips = bins.map((f, i) => ({ name: base + (multi ? `_第${i + 1}包共${bins.length}包` : '') + '.zip', url: URL.createObjectURL(zip([list, ...f])) }));
    done = { rows: rows.length, files: packed, fail, zips }; if (!fail) cache = new Map();
    for (const z of zips) { const l = document.createElement('a'); l.href = z.url; l.download = z.name; document.body.append(l); l.click(); l.remove(); if (multi) await new Promise(r => setTimeout(r, 800)); }
  } finally { job = null; window.removeEventListener('beforeunload', drop); draw(); }
}
// c：{ sb, rpc, el(), E, money, today, stores, CAT, DOC, ST, OTYPE, loadXLSX, guarded }
async function open(c) { C = c; if (!job) { D = await load(c); } draw(); }
document.addEventListener('click', e => { if (!C?.el()) return; const m = e.target.closest?.('[data-ve-mode]');
  if (m && !job) { S.mode = m.dataset.veMode; if (S.mode === 'pick' && !S.from) [S.from, S.to] = month(-1); done = null; draw(); } else if (e.target.closest?.('[data-ve-go]')) C.guarded(go); });
document.addEventListener('change', e => { if (!C?.el() || job) return; if (e.target.matches?.('[data-ve-from]')) S.from = e.target.value; else if (e.target.matches?.('[data-ve-to]')) S.to = e.target.value; else return; done = null; draw(); });
return { open };
})();

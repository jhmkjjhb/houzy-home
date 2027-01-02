'use strict';
// 提醒记录里点一条：在这里直接看这件事的完整内容（问题描述和照片、收款金额和参考号、请款明细、订单内容……），不用再跳页面找。
// 还有「提醒规则」：系统会在什么情况下、给谁、发什么提醒。由 push.js 调用。
window.HouzyPushDetail = (() => {
  const E = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const money = (n, cur) => (cur && cur !== 'MYR' ? cur + ' ' : 'RM ') + Number(n || 0).toLocaleString('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const day = s => s ? String(s).slice(0, 10) : '';
  const row = (k, v) => v === '' || v == null ? '' : `<div style="display:flex;gap:10px;padding:7px 0;border-bottom:1px solid #f1ede4"><span style="flex:0 0 84px;color:#6b7280;font-size:13px">${E(k)}</span><span style="flex:1;white-space:pre-wrap">${v}</span></div>`;
  const KIND = { log: '工地日志', arrival: '到货点收', start: '开工', finish: '完工', inspection: '验收', issue: '问题', delay: '延误', pause: '停工' };
  const REASON = { factory: '工厂', owner: '业主', weather: '天气', crew: '施工方', other: '其他' };
  const METHOD = { bank_transfer: '银行转账', ewallet: '电子钱包', card: '刷卡', cash: '现金' };
  const CAT = { material: '材料', labour: '人工', subcontract: '分包', transport: '运输', misc: '杂费', commission: '佣金', overhead: '门店开销' };
  const EXP = { pending: '待批准', approved: '已批准，待付款', paid: '已付款', rejected: '已驳回', void: '已作废' };
  const ISSUE = { open: '未处理', resolved: '已处理，等店长确认', confirmed: '已解决', rejected: '已驳回', done: '' };
  const isId = s => /^[0-9a-f-]{36}$/i.test(s || '');

  async function photos(sb, list, bucket) {
    const paths = (list || []).map(p => p.path).filter(p => p && !/\.pdf$/i.test(p)).slice(0, 12); if (!paths.length) return '';
    const { data } = await sb.storage.from(bucket).createSignedUrls(paths, 3600).catch(() => ({ data: [] }));
    const urls = (data || []).filter(x => x.signedUrl);
    return urls.length ? `<div style="display:flex;flex-wrap:wrap;gap:6px;margin:8px 0">${urls.map(x => `<a href="${E(x.signedUrl)}" target="_blank" rel="noopener"><img src="${E(x.signedUrl)}" alt="照片" style="width:92px;height:92px;object-fit:cover;border-radius:8px"></a>`).join('')}</div>` : '';
  }
  async function project(sb, id) { if (!isId(id)) return null; const { data } = await sb.from('renovation_projects').select('contract_no,customer_name,address').eq('id', id).maybeSingle(); return data; }

  async function entry(sb, e) {
    const p = await project(sb, e.project_id), d = e.data || {};
    let h = row('工地', E(p ? `${p.contract_no} · ${p.address || ''}` : '')) + row('类型', E(KIND[e.kind] || e.kind)) + row('日期', E(day(e.on_date))) + row('内容', E(e.note));
    if (e.kind === 'issue') h += row('处理人', E(d.responsible)) + row('期限', E(day(d.due_on))) + row('状态', E(ISSUE[e.status] || e.status)) + (d.closed ? row('关闭原因', E(d.closed.note)) : d.rejected ? row('退回原因', E(d.rejected.note)) : '');
    if (e.kind === 'delay') h += row('延误', E(`${d.days || ''} 天 · ${REASON[d.reason] || ''}`)) + row('状态', E(e.status === 'confirmed' ? '店长已确认' : e.status === 'rejected' ? '店长已驳回' : '等店长确认'));
    if (e.kind === 'pause') h += row('停工', E(`${day(d.from)} 至 ${day(d.to)}`)) + row('状态', E(e.status === 'confirmed' ? '店长已确认' : e.status === 'rejected' ? '店长已驳回' : '等店长确认'));
    if (e.kind === 'inspection') h += row('节点', E(d.milestone)) + row('结果', E(d.pass ? '通过' : '不合格')) + row('检查项', (d.checks || []).map(c => `${c.ok ? '✓' : '✗'} ${E(c.item)}`).join('<br>'));
    h += await photos(sb, e.photos, 'renovation-fulfillment');
    if (e.resolution) h += `<h4 style="margin:12px 0 4px">监理处理</h4>` + row('说明', E(e.resolution.note || '（没写）')) + await photos(sb, e.resolution.photos, 'renovation-fulfillment');
    return h;
  }

  // 按提醒的标记找到对应的那件事
  async function body(sb, n) {
    const tag = n.tag || '', m = tag.match(/^([a-z]+(?:-[a-z]+)?)-(.+)$/), kind = m?.[1], id = m?.[2];
    try {
      if ((kind === 'site' || kind === 'issue') && isId(id)) {
        const { data: e } = await sb.from('renovation_site_entries').select('*').eq('id', id).maybeSingle();
        return e ? entry(sb, e) : '';
      }
      if ((kind === 'issue-late' || kind === 'issue-wait') && isId(id)) {
        const p = await project(sb, id);
        const { data } = await sb.from('renovation_site_entries').select('*').eq('project_id', id).eq('kind', 'issue').in('status', kind === 'issue-wait' ? ['resolved'] : ['open']).order('created_at');
        return row('工地', E(p ? `${p.contract_no} · ${p.address || ''}` : '')) + (data || []).map(e => `<div style="margin-top:8px;padding:8px 10px;border:1px solid #eee;border-radius:10px">${row('问题', E(e.note))}${row('处理人', E(e.data?.responsible))}${row('期限', E(day(e.data?.due_on)))}${e.resolution ? row('监理处理', E(e.resolution.note || '（看照片）')) : ''}</div>`).join('');
      }
      if (kind === 'pay' && isId(id)) {
        const { data: x } = await sb.from('renovation_payments').select('*').eq('id', id).maybeSingle(); if (!x) return '';
        const p = await project(sb, x.project_id);
        return row('合同', E(p ? `${p.contract_no} · ${p.customer_name || ''}` : '')) + row('类型', E(x.kind === 'refund' ? '退款' : '收款')) + row('金额', `<b>${E(money(x.amount))}</b>`) + row('方式', E(METHOD[x.method] || x.method)) + row('日期', E(day(x.paid_on))) + row('参考号', E(x.reference)) + row('备注', E(x.note)) + row('对账', E(x.reconcile_status === 'ok' ? '已对账 ✓' : x.reconcile_status === 'problem' ? '有问题：' + (x.reconcile_note || '') : '待对账'));
      }
      if (kind === 'exp' && isId(id)) {
        const { data: x } = await sb.from('renovation_expenses').select('*').eq('id', id).maybeSingle(); if (!x) return '';
        const p = await project(sb, x.project_id);
        return row('金额', `<b>${E(money(x.amount, x.currency))}</b>`) + row('付给', E(x.payee)) + row('收款账户', E(x.payee_bank)) + row('费用类别', E(CAT[x.category] || x.category)) + row('工地', E(p ? `${p.contract_no} · ${p.address || ''}` : '')) + row('单据', E(`${({ invoice: '发票', receipt: '收据', voucher: '凭单' })[x.doc_type] || ''} ${x.doc_no || ''} · ${(x.docs || []).length} 张`)) + row('日期', E(day(x.spent_on))) + row('备注', E(x.note)) + row('状态', E(EXP[x.status] || x.status)) + await photos(sb, (x.docs || []).map(d => ({ path: typeof d === 'string' ? d : d.path })), 'renovation-expenses');
      }
      if (kind === 'order' && isId(id)) {
        const [{ data: o }, { data: items }] = await Promise.all([sb.from('orders').select('order_no,amount,status,description,created_at,customers(name,phone),stores(name)').eq('id', id).maybeSingle(), sb.from('order_items').select('product_name,model_spec,quantity,unit,unit_price').eq('order_id', id).limit(30)]);
        if (!o) return '';
        return row('单号', E(o.order_no)) + row('客户', E(`${o.customers?.name || ''} ${o.customers?.phone || ''}`)) + row('门店', E(o.stores?.name)) + row('金额', `<b>${E(money(o.amount))}</b>`) + row('内容', E(o.description)) + ((items || []).length ? row('商品', items.map(i => `${E(i.product_name)}${i.model_spec ? ' · ' + E(i.model_spec) : ''} × ${E(i.quantity)}${E(i.unit || '')}`).join('<br>')) : '');
      }
      if (kind === 'reno' && isId(id)) {
        const { data: x } = await sb.from('renovation_projects').select('contract_no,customer_name,address,state,current_total').eq('id', id).maybeSingle(); if (!x) return '';
        return row('合同号', E(x.contract_no)) + row('业主', E(x.customer_name)) + row('地址', E(x.address)) + row('金额', x.current_total != null ? `<b>${E(money(x.current_total))}</b>` : '');
      }
      if (kind === 'visit') {
        const { data } = await sb.from('renovation_site_visits').select('project_id,slot,note,renovation_projects(contract_no,address)').eq('on_date', id).order('slot');
        return (data || []).map(v => row(({ am: '上午', pm: '下午', day: '全天' })[v.slot] || '', E(`${v.renovation_projects?.address || v.renovation_projects?.contract_no || ''}${v.note ? ' · ' + v.note : ''}`))).join('');
      }
    } catch (e) { return `<p style="color:#b42318">读取详情失败：${E(e.message || e)}</p>`; }
    return '';
  }

  const RULES = [
    ['🛒 新订单', '门店开了新的商品订单', '本店店长、区域经理、总经理 / 管理员', '单号、金额、客户、门店、开单人、内容'],
    ['🏠 新整装订单', '建了新的整装订单', '本店店长、区域经理、总经理 / 管理员', '合同号、金额、业主、地址、门店、建单人'],
    ['💰 新收款待对账', '整装订单记了一笔收款 / 退款', '公司财务（主职位或兼任）', '金额、合同、业主、付款方式、日期、参考号、记录人'],
    ['🧾 新请款待批准', '有人提交请款', '能批这家门店的人（本店店长、区域经理、总经理及以上）', '金额、请款人、付给谁、费用类别、工地 / 门店、备注'],
    ['💸 请款已批准，待付款', '请款被批准', '公司财务', '同上，加批准人'],
    ['👍 请款已批准，等财务付款', '店长批准了请款', '请款人', '金额、付给谁、批准人'],
    ['🧾 昨天小额请款', '每天早上 9:00：汇总昨天 RM 500 以下、不用批的请款', '本店店长、区域经理、总经理 / 管理员', '几笔、合计、谁报了几笔'],
    ['🏦 该导 UOB 银行流水了', '每月 3 号起每天早上 9:00 检查：上个月的流水还没导就提醒，导了就停', '公司财务', '哪几个月还没导、去哪里导'],
    ['📒 公司总账还有 N 笔没归', '每天早上 9:00 检查（全部归完就不发）', '公司财务', '支出没归处、进账没来由、没分类、没写是谁、换汇 / 转账没配对各几笔'],
    ['🧾 N 笔换汇还没补发票', '每周一早上 9:00 检查（补完就不发）', '公司财务', '换汇已经入账、还没传发票或凭证的有几笔'],
    ['💳 已付款还有 N 笔没对清', '每天早上 9:00 检查', '公司财务', '已付款没选付款户口、付款超过 7 天还没对银行流水各几笔'],
    ['↩️ 请款被退回', '店长或财务退回请款', '请款人；已批准后被财务退回的，也发给批准人', '金额、付给谁、退回原因、退回人'],
    ['✅ 请款已付款', '财务登记了付款', '请款人', '金额、付给谁、付款日期、参考号、财务'],
    ['👥 工资条待你批准', '财务提交了工资条', '能批的人：本店店长、区域经理、总经理 / 管理员', '月份、几个人（不写金额）'],
    ['📄 工资单请你签收', '店长或上级批准了你的工资条', '员工本人', '月份（不写金额）'],
    ['❓ 员工说工资单不对 / 💬 财务回复', '员工退回工资单，或财务写了解释', '公司财务 / 员工本人', '月份、写的原因或解释'],
    ['✍️ 工资单都签好了', '这个月最后一个人签完', '公司财务', '月份，可以付款'],
    ['💰 工资已付', '财务标记已付', '员工本人', '月份、付款日期（不写金额）'],
    ['💵 现金收款待你核对', '店员记了一笔现金收款', '本店店长、区域经理、总经理 / 管理员', '金额、合同、业主、日期、收据号、记录人'],
    ['❗ 收款对账有问题', '财务对账时标了「有问题」', '本店店长、区域经理、总经理 / 管理员 + 记这笔收款的人', '合同、金额、日期、参考号、财务写的问题'],
    ['📅 施工计划改了', '监理（不是店长）保存了施工计划改动', '本店店长、区域经理、总经理 / 管理员', '工地、谁改的、改了几项、有没有工序因此延后'],
    ['⚠ 工地问题 / ⏳ 延误 / ⏸ 停工 / ❌ 验收不合格', '监理在工地记了这些', '本店店长、区域经理、总经理 / 管理员', '工地、监理、内容、处理人和期限 / 延误天数和原因 / 停工日期 / 不合格项'],
    ['✅ 问题已处理，请确认', '监理拍照点了「已处理」', '本店店长、区域经理、总经理 / 管理员', '问题、监理处理说明、照片张数'],
    ['↩️ 店长说问题没解决', '店长把问题退回', '负责的监理（内部账号）', '问题、退回原因、退回人'],
    ['⏰ 问题过期未处理', '每天早上 9:00 检查：过了期限，或没填期限满 3 天；竣工的工地不提醒', '现在的监理 + 店长', '几个问题过期、哪个工地'],
    ['🔔 问题等你确认', '每天早上 9:00 检查：监理处理了超过 1 天还没确认', '店长', '几个问题、哪个工地'],
    ['📅 今天要去 N 个工地', '每天早上 8:00', '监理本人', '上午 / 下午、去哪个工地、做什么'],
  ];
  const rules = () => `<p style="color:#6b7280;font-size:13px;margin:8px 0">系统会在下面这些情况自动提醒。每条都会存进「提醒记录」；开了手机提醒的人，手机也会响。</p>${RULES.map(([t, when, who, what]) => `<div style="padding:10px 0;border-bottom:1px solid #f1ede4"><b>${E(t)}</b>${row('什么时候', E(when))}${row('发给谁', E(who))}${row('写什么', E(what))}</div>`).join('')}`;
  return { body, rules };
})();

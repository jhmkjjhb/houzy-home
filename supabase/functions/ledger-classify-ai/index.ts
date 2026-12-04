// 公司总账「AI 建议归类」：把还没归的流水（描述、对方、金额、日期）和在做的整装单、门店、以前怎么归的交给模型，
// 给出每一笔的账务性质、归处 / 来由、类别、把握度和理由。结果只是建议，页面上财务勾选后才确认。
// 只给财务用（用用户自己的登录去读参考资料，不是财务就读不到）。模型：有 DeepSeek 密钥用 DeepSeek，否则用 OpenAI。
// 部署：supabase functions deploy ledger-classify-ai --no-verify-jwt
const origins = new Set(['https://houzyhome.com', 'https://www.houzyhome.com', 'http://localhost:8799', 'http://127.0.0.1:8799']);
const env = (k: string) => Deno.env.get(k) || '';
const MAX_ITEMS = 40;

const SCHEMA = {
  type: 'object', additionalProperties: false, required: ['items'],
  properties: {
    items: {
      type: 'array', items: {
        type: 'object', additionalProperties: false,
        required: ['id', 'kind', 'dest', 'contract_no', 'work_order', 'store', 'category', 'source_note', 'person', 'confidence', 'reason'],
        properties: {
          id: { type: 'string' },
          kind: { type: 'string', enum: ['operating_expense', 'income', 'capital', 'owner_advance', 'owner_repayment', 'shareholder_loan', 'fx_exchange', 'transfer', 'intercompany', 'unclassified'] },
          dest: { type: 'string', enum: ['project', 'store', 'asset', 'income_project', 'income_other', 'none'] },
          contract_no: { type: 'string' }, work_order: { type: 'string' }, store: { type: 'string' },
          category: { type: 'string', enum: ['material', 'labour', 'subcontract', 'transport', 'misc', 'commission', 'overhead', ''] },
          source_note: { type: 'string' }, person: { type: 'string' },
          confidence: { type: 'number' }, reason: { type: 'string' }
        }
      }
    }
  }
};

const SYSTEM = `你是马来西亚柔佛新山装修公司 HOUZY HOME SDN. BHD.（国内母公司「合屋整装」）的财务助理，帮财务给公司总账里还没归类的银行 / 现金流水做归类建议。
你会收到：待归类流水（id、日期、收 / 支、金额、币种、描述、对方、原表类别）、在做的整装单（合同号、业主、地址、子订单名）、门店和公司列表、以前已经怎么归的例子。
每一笔给出：
- kind：账务性质。经营花掉的钱 operating_expense；客户付的工程款 / 货款、利息 income；股东投资 capital；个人替公司垫钱进来 owner_advance；公司还钱给个人 owner_repayment；股东借给公司 shareholder_loan；换汇 fx_exchange；自己户口之间转账 transfer；和其他公司（如跨境贸易公司）往来 intercompany；实在判断不了 unclassified。
- dest：支出归处 project（某张整装单的子订单，填 contract_no 和 work_order，子订单名要和清单里的一致，判断不了子订单就 work_order 留空表示整单公共）、store（某家门店或国内公司的日常开销：租金、水电、秘书费、执照、手续费、话费、快递、礼品、差旅等，填 store 名称）、asset（门店装修、展厅样品、空调、车、电脑等用好几年的投入，填 store 名称）；进账来由 income_project（某张整装单的客户付款，填 contract_no）、income_other（写 source_note，如「银行利息」）；性质不是费用 / 收入（股东、垫付、换汇、转账、公司间）时 dest 填 none。
- category：dest=project 时选 material / labour / subcontract / transport / misc / commission；dest=store 填 overhead；其他填空字符串。
- person：股东投资、个人垫付、还垫付、股东借款、换汇、转账时，写是谁 / 对方（例如「谢庭」「Emily」）；其他填空字符串。
- confidence：0 到 1，你有多大把握。描述里明确写了工地门牌号 / 合同号 / 业主名、或和以前的例子完全一样，才给 0.85 以上；靠猜的给 0.5 以下。
- reason：一句简体中文理由，说清楚是根据哪个字眼判断的。
规则：只能从给你的整装单和门店里选，不要编造合同号或门店名；对方是公司老板（谢庭 / XIE TING）的转账，多半是垫付、备用金、报销或股东往来，不要当成经营费用；把握不大就如实给低分。每个 id 都要回一条。`;

Deno.serve(async (req: Request) => {
  const origin = req.headers.get('origin');
  const cors: Record<string, string> = { 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info', 'Vary': 'Origin', 'Cache-Control': 'no-store', 'Content-Type': 'application/json; charset=utf-8' };
  if (origin && origins.has(origin)) cors['Access-Control-Allow-Origin'] = origin;
  const reply = (status: number, data: unknown) => new Response(JSON.stringify(data), { status, headers: cors });
  if (origin && !origins.has(origin)) return reply(403, { error: '不允许的访问来源' });
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (req.method !== 'POST') return reply(405, { error: '仅接受 POST 请求' });

  const base = env('SUPABASE_URL'), anon = env('SUPABASE_ANON_KEY');
  const token = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  if (!base || !anon) return reply(503, { error: '服务未配置数据库' });
  if (!token || token === anon) return reply(401, { error: '请先登录' });
  // 用用户自己的登录读参考资料：不是财务就读不到
  const ctxRes = await fetch(new URL('/rest/v1/rpc/finance_classify_context', base), { method: 'POST', headers: { apikey: anon, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: '{}', signal: AbortSignal.timeout(15_000) }).catch(() => null);
  if (!ctxRes || !ctxRes.ok) return reply(403, { error: '只有财务能用 AI 归类（或数据库还没开通，请先运行 ledger_auto_classify_migration.sql）' });
  const ctx = await ctxRes.json().catch(() => null);

  const dsKey = env('DEEPSEEK_API_KEY'), openaiKey = env('OPENAI_API_KEY');
  if (!dsKey && !openaiKey) return reply(503, { error: 'AI 还没开通：请配置 AI 服务密钥' });

  const body = await req.json().catch(() => null);
  if (body?.mode === 'overhead') return reply(...await overhead(body, dsKey, openaiKey));
  const raw = Array.isArray(body?.items) ? body.items.slice(0, MAX_ITEMS) : [];
  if (!raw.length) return reply(400, { error: '没有要归类的流水' });
  const s = (v: unknown, n: number) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
  const items = raw.map((x: any) => ({ id: s(x.id, 40), date: s(x.date, 10), direction: x.direction === 'in' ? '收' : '支', amount: Number(x.amount) || 0, currency: s(x.currency, 3), description: s(x.description, 200), counterparty: s(x.counterparty, 80), category: s(x.category, 40) }));
  const projects = (ctx?.projects || []).slice(0, 120).map((p: any) => ({ contract_no: p.contract_no, customer: p.customer, address: s(p.address, 100), work_orders: (p.work_orders || []).map((w: any) => w.name) }));
  const stores = (ctx?.stores || []).map((x: any) => x.name);
  const history = (ctx?.history || []).slice(0, 150);
  const user = `待归类流水：\n${JSON.stringify(items)}\n\n在做的整装单：\n${JSON.stringify(projects)}\n\n门店和公司：\n${JSON.stringify(stores)}\n\n以前已经这样归过：\n${JSON.stringify(history)}\n\n按要求输出 JSON：{"items":[...]}`;
  const r = dsKey ? await deepseek(dsKey, user) : await openai(openaiKey, user);
  if (r[0] !== 200) return reply(...r);

  // 把模型给的名字换成系统里的 id；找不到的就不给归处（让人工选）
  const byNo = new Map((ctx?.projects || []).map((p: any) => [String(p.contract_no).toLowerCase(), p]));
  const byStore = new Map((ctx?.stores || []).map((x: any) => [String(x.name).toLowerCase(), x]));
  const ids = new Set(items.map((x: any) => x.id));
  const out = (Array.isArray(r[1]?.items) ? r[1].items : []).filter((x: any) => ids.has(String(x?.id))).map((x: any) => {
    const p: any = x.contract_no ? byNo.get(String(x.contract_no).toLowerCase()) : null;
    const st: any = x.store ? byStore.get(String(x.store).toLowerCase()) : null;
    const wo: any = p && x.work_order ? (p.work_orders || []).find((w: any) => w.name === x.work_order) : null;
    let dest = String(x.dest || 'none');
    if ((dest === 'project' || dest === 'income_project') && !p) dest = 'none';
    if ((dest === 'store' || dest === 'asset') && !st) dest = 'none';
    return {
      id: String(x.id), kind: String(x.kind || 'unclassified'), dest, project_id: p?.id || null, contract_no: p?.contract_no || '', work_order_id: wo?.id || null, work_order: wo?.name || '',
      store_id: st?.id || null, store: st?.name || '', category: String(x.category || ''), source_note: s(x.source_note, 100), person: s(x.person, 60),
      confidence: Math.max(0, Math.min(1, Number(x.confidence) || 0)), reason: s(x.reason, 200)
    };
  });
  return reply(200, { items: out, engine: r[1].engine });
});

async function openai(apiKey: string, user: string, system = SYSTEM, schema: any = SCHEMA, name = 'ledger_classify'): Promise<[number, any]> {
  let r: Response;
  try {
    r = await fetch('https://api.openai.com/v1/responses', {
      method: 'POST', signal: AbortSignal.timeout(120_000),
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: env('LEDGER_AI_OPENAI_MODEL') || env('EXPENSE_AI_OPENAI_MODEL') || env('QUOTE_PLAN_OPENAI_MODEL') || 'gpt-6.1-terra',
        reasoning: { effort: 'low' }, max_output_tokens: 12000, store: false,
        input: [{ role: 'system', content: system }, { role: 'user', content: user }],
        text: { format: { type: 'json_schema', name, schema, strict: true } }
      })
    });
  } catch (_) { return [504, { error: 'AI 超时，请少选几笔再试' }]; }
  if (r.status === 401) return [503, { error: 'OpenAI API Key 不对，请联系管理员' }];
  if (r.status === 429) return [429, { error: 'AI 服务繁忙或额度不足，请稍后再试' }];
  if (!r.ok) return [502, { error: 'AI 服务出错，请稍后再试' }];
  const res = await r.json().catch(() => null);
  const out = (res?.output || []).flatMap((x: any) => x.type === 'message' ? x.content || [] : []);
  try { return [200, { ...JSON.parse(out.filter((p: any) => p.type === 'output_text').map((p: any) => p.text).join('')), engine: 'AI（OpenAI）' }]; }
  catch (_) { return [500, { error: 'AI 返回的结果读不懂，请再试一次' }]; }
}

async function deepseek(apiKey: string, user: string, system = SYSTEM, schema: any = SCHEMA): Promise<[number, any]> {
  let r: Response;
  try {
    r = await fetch('https://api.deepseek.com/chat/completions', {
      method: 'POST', signal: AbortSignal.timeout(120_000),
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: 'deepseek-flash', stream: false, max_tokens: 12000, response_format: { type: 'json_object' },
        messages: [{ role: 'system', content: system + '\n只输出一个 JSON 对象 {"items":[...]}，每项字段：' + Object.keys(schema.properties.items.items.properties).join('、') + '。' }, { role: 'user', content: user }] })
    });
  } catch (_) { return [504, { error: 'AI 超时，请少选几笔再试' }]; }
  if (r.status === 401) return [503, { error: 'DeepSeek API Key 不对，请联系管理员' }];
  if (r.status === 402) return [503, { error: 'DeepSeek 账户余额不足，请充值' }];
  if (!r.ok) return [502, { error: 'AI 服务出错，请稍后再试' }];
  const j = await r.json().catch(() => null);
  try { return [200, { ...JSON.parse(String(j?.choices?.[0]?.message?.content || '').replace(/^```(?:json)?\s*|\s*```$/g, '')), engine: 'AI（DeepSeek）' }]; }
  catch (_) { return [500, { error: 'AI 返回的结果读不懂，请再试一次' }]; }
}

// ---------- 门店开销分小类（2026-12-04）：员工工资 / 社保 / 房租 / 水电网络 / 其他 ----------
const OT_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['items'],
  properties: { items: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['id', 'type', 'staff', 'confidence', 'reason'],
    properties: { id: { type: 'string' }, type: { type: 'string', enum: ['salary', 'statutory', 'rent', 'utility', 'other'] }, staff: { type: 'string' }, confidence: { type: 'number' }, reason: { type: 'string' } } } } }
};
const OT_SYSTEM = `你是马来西亚柔佛新山装修公司 HOUZY HOME 的财务助理。下面是已经归到「门店 / 公司日常开销」的支出，请给每一笔分小类：
- salary 员工工资：付给公司员工个人的工资、补贴、奖金、提成以外的固定薪水。收款人是个人名字、每月差不多同一天同一个人、金额整数，多半是工资。
- statutory 社保：EPF / KWSP、SOCSO / PERKESO、EIS、所得税 PCB 这类法定缴款。
- rent 房租：店铺、仓库、员工宿舍、公寓租金和押金。
- utility 水电网络：TNB 电费、水费、网络、电话费。
- other 其他日常开销：手续费、秘书费、执照、维修、清洁、文具、餐饮、快递、差旅、广告等。
staff：salary / statutory 时写员工名字（就是收款人或备注里的人名；社保全员一起交写「全员」）；其他写空字符串。
confidence：0 到 1。和以前已分好的例子同一个收款人、或备注明确写了工资 / 租金 / 电费，给 0.85 以上；只凭人名猜是工资，给 0.6 左右；看不出来给 0.4 以下并选 other。
reason：一句简体中文，说根据什么判断。不要编造。每个 id 都要回一条。`;
async function overhead(body: any, dsKey: string, openaiKey: string): Promise<[number, any]> {
  const s = (v: unknown, n: number) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
  const items = (Array.isArray(body.items) ? body.items.slice(0, MAX_ITEMS) : []).map((x: any) => ({ id: s(x.id, 40), date: s(x.date, 10), payee: s(x.payee, 120), note: s(x.note, 200), amount: Number(x.amount) || 0, currency: s(x.currency, 3), store: s(x.store, 60) }));
  if (!items.length) return [400, { error: '没有要分小类的支出' }];
  const examples = (Array.isArray(body.examples) ? body.examples.slice(0, 80) : []).map((x: any) => ({ payee: s(x.payee, 120), note: s(x.note, 120), type: s(x.type, 12), staff: s(x.staff, 60) }));
  const user = `要分小类的支出：\n${JSON.stringify(items)}\n\n以前已经分好的例子：\n${JSON.stringify(examples)}\n\n按要求输出 JSON：{"items":[...]}`;
  const r = dsKey ? await deepseek(dsKey, user, OT_SYSTEM, OT_SCHEMA) : await openai(openaiKey, user, OT_SYSTEM, OT_SCHEMA, 'overhead_type');
  if (r[0] !== 200) return r;
  const ids = new Set(items.map((x: any) => x.id)), T = ['salary', 'statutory', 'rent', 'utility', 'other'];
  const out = (Array.isArray(r[1]?.items) ? r[1].items : []).filter((x: any) => ids.has(String(x?.id)) && T.includes(String(x?.type))).map((x: any) => ({
    id: String(x.id), type: String(x.type), staff: ['salary', 'statutory'].includes(String(x.type)) ? s(x.staff, 80) : '', confidence: Math.max(0, Math.min(1, Number(x.confidence) || 0)), reason: s(x.reason, 200) }));
  return [200, { items: out, engine: r[1].engine }];
}

// 请款「AI 读单据」：员工拍的发票 / 收据 / 签收单交给视觉模型，读出收款人、单据号、日期、金额、SST、银行账号，
// 以及单据上能用来找订单的线索（单号、合同号、客户名、地址、电话）。结果只是建议，页面上要员工核对后才提交。
// 只给已登录、在职、不是厂家 / 物流 / 仓库的账号用（每次调用要花 API 费用）。模型：有 DeepSeek 密钥用 DeepSeek，否则用项目现有的 OpenAI 密钥。
// 收款也用它：body.kind='payment' 时读客户进款凭证（见 PAY_SCHEMA）。
// 部署：supabase functions deploy expense-receipt-ai --no-verify-jwt
const origins = new Set(['https://houzyhome.com', 'https://www.houzyhome.com', 'http://localhost:8799', 'http://127.0.0.1:8799']);
const env = (k: string) => Deno.env.get(k) || '';
const MAX_IMAGES = 3, MAX_B64 = 4_000_000;
const DENY = new Set(['supplier', 'logistics', 'customer', 'warehouse']);

const SCHEMA = {
  type: 'object', additionalProperties: false,
  required: ['payee', 'doc_type', 'doc_no', 'date', 'currency', 'total', 'sst', 'bank', 'summary', 'clues', 'notes'],
  properties: {
    payee: { type: 'string' },
    doc_type: { type: 'string', enum: ['invoice', 'receipt', 'voucher', 'unknown'] },
    doc_no: { type: 'string' },
    date: { anyOf: [{ type: 'string' }, { type: 'null' }] },
    currency: { type: 'string', enum: ['MYR', 'SGD', 'other'] },
    total: { anyOf: [{ type: 'number' }, { type: 'null' }] },
    sst: { anyOf: [{ type: 'number' }, { type: 'null' }] },
    bank: { type: 'string' },
    summary: { type: 'string' },
    clues: { type: 'array', items: { type: 'string' } },
    notes: { type: 'string' }
  }
};

const SYSTEM = `你是马来西亚柔佛新山一家装修公司（HOUZY HOME / 合屋）的财务助理，负责读员工拍的付款单据，帮员工填请款单。单据可能是英文、马来文或中文，可能是手写。
规则：
- payee：收这笔钱的一方（开单的店名 / 公司名 / 工人名字），不是 HOUZY 自己。读不出填空字符串。
- doc_type：正式发票（Invoice / Tax Invoice / e-Invoice）填 invoice；收据（Receipt / Cash Bill / Official Receipt）填 receipt；手写的「收到 HOUZY 金额、IC、签名」签收单填 voucher；看不出填 unknown。
- doc_no：发票号 / 收据号原文；没有填空字符串。
- date：单据日期，格式 YYYY-MM-DD（马来西亚常写 日/月/年）；读不出填 null。
- total：这张单据最终要付的总额（含税），数字；读不出填 null。sst：单独列出的 SST / Service Tax 金额，没有填 null。
- currency：RM / MYR 填 MYR；S$ / SGD 填 SGD；其他填 other；没写币种默认 MYR。
- bank：单据上印的收款银行和账号（如 "Maybank 5123 4567 8901"）；没有填空字符串。
- summary：一句简体中文，说明买了什么 / 做了什么（例：「瓷砖 60x60 共 40 箱」「二楼水电工钱」）。
- clues：单据上出现的、能用来找是哪个客户订单的文字，每条一项，原文照抄：订单号（如 001-20261105-0001）、合同号、客户名字、送货 / 工地地址、客户电话。不要把收款方自己的名字、地址、电话放进来。没有就给空数组。
- notes：一两句简体中文，说明看不清、可能读错、或金额对不上的地方；没有就空字符串。
- 绝不编造：看不清就留空或 null。`;

// 收款「AI 读进款单」（kind: 'payment'）：客户的转账截图 / 银行回单 / DuitNow / 支票照片，读出金额、日期、参考号、方式
const PAY_SCHEMA = {
  type: 'object', additionalProperties: false,
  required: ['payer', 'amount', 'date', 'currency', 'reference', 'method', 'bank', 'notes'],
  properties: {
    payer: { type: 'string' },
    amount: { anyOf: [{ type: 'number' }, { type: 'null' }] },
    date: { anyOf: [{ type: 'string' }, { type: 'null' }] },
    currency: { type: 'string', enum: ['MYR', 'SGD', 'other'] },
    reference: { type: 'string' },
    method: { type: 'string', enum: ['bank_transfer', 'ewallet', 'card', 'cash', 'unknown'] },
    bank: { type: 'string' },
    notes: { type: 'string' }
  }
};
const PAY_SYSTEM = `你是马来西亚柔佛新山一家装修公司（HOUZY HOME SDN. BHD. / 合屋）的财务助理。员工上传的是客户付给 HOUZY 的进款凭证：网银转账截图、银行回单、DuitNow / FPX 截图、电子钱包截图、支票或现金收据照片。可能是英文、马来文或中文。
规则：
- payer：付款人（客户）的名字或账户名；读不出填空字符串。不要填 HOUZY。
- amount：这笔实际转出 / 收到的金额，数字；读不出填 null。
- date：转账 / 到账日期，YYYY-MM-DD（马来西亚常写 日/月/年）；读不出填 null。
- currency：RM / MYR 填 MYR；S$ / SGD 填 SGD；其他填 other；没写默认 MYR。
- reference：交易参考号 / Reference No. / Transaction ID / 支票号 / 收据号，原文照抄；有多个就用空格隔开；没有填空字符串。
- method：网银转账、DuitNow、FPX、IBG、Instant Transfer、银行回单、支票 填 bank_transfer；Touch 'n Go / GrabPay / Boost 等电子钱包填 ewallet；刷卡单填 card；现金收据填 cash；看不出填 unknown。
- bank：付款银行名（如 Maybank、CIMB、Public Bank）；没有填空字符串。
- notes：一两句简体中文，说明看不清、可能读错、收款方好像不是 HOUZY、或交易状态不是成功的地方；没有就空字符串。
- 绝不编造：看不清就留空或 null。`;
function cleanPay(o: any) {
  const s = (v: unknown, n: number) => String(v ?? '').trim().slice(0, n);
  const num = (v: unknown) => typeof v === 'number' && isFinite(v) && v > 0 && v < 10_000_000 ? Math.round(v * 100) / 100 : null;
  return {
    payer: s(o?.payer, 120), amount: num(o?.amount), date: typeof o?.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(o.date) ? o.date : null,
    currency: ['MYR', 'SGD'].includes(o?.currency) ? o.currency : 'other', reference: s(o?.reference, 200),
    method: ['bank_transfer', 'ewallet', 'card', 'cash'].includes(o?.method) ? o.method : '', bank: s(o?.bank, 80), notes: s(o?.notes, 300), engine: o?.engine || 'AI'
  };
}

Deno.serve(async (req: Request) => {
  const origin = req.headers.get('origin');
  const cors: Record<string, string> = { 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info', 'Vary': 'Origin', 'Cache-Control': 'no-store', 'Content-Type': 'application/json' };
  if (origin && origins.has(origin)) cors['Access-Control-Allow-Origin'] = origin;
  const reply = (status: number, data: unknown) => new Response(JSON.stringify(data), { status, headers: cors });
  if (origin && !origins.has(origin)) return reply(403, { error: '不允许的访问来源' });
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (req.method !== 'POST') return reply(405, { error: '仅接受 POST 请求' });

  const base = env('SUPABASE_URL'), anon = env('SUPABASE_ANON_KEY');
  const token = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  if (!base || !anon) return reply(503, { error: '服务未配置数据库' });
  if (!token || token === anon) return reply(401, { error: '请先登录' });
  const me = await fetch(new URL('/rest/v1/rpc/get_my_profile', base), { method: 'POST', headers: { apikey: anon, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: '{}', signal: AbortSignal.timeout(10_000) })
    .then(r => r.ok ? r.json() : null).catch(() => null);
  if (!me || me.active === false || !me.role || DENY.has(me.role)) return reply(403, { error: '只有在职员工可以使用 AI 读单据，请重新登录' });

  const dsKey = env('DEEPSEEK_API_KEY'), openaiKey = env('OPENAI_API_KEY');
  if (!dsKey && !openaiKey) return reply(503, { error: 'AI 读单据还没开通：请配置 AI 服务密钥' });

  const body = await req.json().catch(() => null);
  const images = Array.isArray(body?.images) ? body.images : [];
  if (!images.length || images.length > MAX_IMAGES) return reply(400, { error: `请选 1–${MAX_IMAGES} 张单据照片` });
  const imgs: { mime: string, data: string }[] = [];
  for (const im of images) {
    const m = String(im || '').match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/);
    if (!m || m[2].length > MAX_B64) return reply(400, { error: '照片格式不对或太大' });
    imgs.push({ mime: m[1], data: m[2] });
  }
  const pay = body?.kind === 'payment';
  const spec = pay ? { system: PAY_SYSTEM, schema: PAY_SCHEMA, name: 'payment_slip', ask: '请读这张客户付款凭证，按要求输出 JSON。' } : null;
  const r = dsKey ? await deepseek(dsKey, imgs, spec) : await openai(openaiKey, imgs, spec);
  if (r[0] !== 200) return reply(...r);
  return reply(200, pay ? cleanPay(r[1]) : clean(r[1]));
});

// 按约定整理字段，避免模型多给、给错类型
function clean(o: any) {
  const s = (v: unknown, n: number) => String(v ?? '').trim().slice(0, n);
  const num = (v: unknown) => typeof v === 'number' && isFinite(v) && v >= 0 && v < 10_000_000 ? Math.round(v * 100) / 100 : null;
  const date = typeof o?.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(o.date) ? o.date : null;
  return {
    payee: s(o?.payee, 120), doc_type: ['invoice', 'receipt', 'voucher'].includes(o?.doc_type) ? o.doc_type : '', doc_no: s(o?.doc_no, 80), date,
    currency: ['MYR', 'SGD'].includes(o?.currency) ? o.currency : 'other', total: num(o?.total), sst: num(o?.sst), bank: s(o?.bank, 200),
    summary: s(o?.summary, 200), clues: (Array.isArray(o?.clues) ? o.clues : []).map((c: unknown) => s(c, 120)).filter((c: string) => c.length >= 2).slice(0, 8),
    notes: s(o?.notes, 300), engine: o?.engine || 'AI'
  };
}

type Spec = { system: string, schema: any, name: string, ask: string } | null;
async function openai(apiKey: string, imgs: { mime: string, data: string }[], spec: Spec = null): Promise<[number, any]> {
  let r: Response;
  try {
    r = await fetch('https://api.openai.com/v1/responses', {
      method: 'POST', signal: AbortSignal.timeout(90_000),
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: env('EXPENSE_AI_OPENAI_MODEL') || env('QUOTE_PLAN_OPENAI_MODEL') || 'gpt-6.1-terra',
        reasoning: { effort: 'low' }, max_output_tokens: 4000, store: false,
        input: [{ role: 'system', content: spec?.system || SYSTEM }, { role: 'user', content: [...imgs.map(i => ({ type: 'input_image', image_url: `data:${i.mime};base64,${i.data}`, detail: 'high' })), { type: 'input_text', text: spec?.ask || '请读这张付款单据。' }] }],
        text: { format: { type: 'json_schema', name: spec?.name || 'expense_receipt', schema: spec?.schema || SCHEMA, strict: true } }
      })
    });
  } catch (_) { return [504, { error: 'AI 读单据超时，请再试一次' }]; }
  if (r.status === 401) return [503, { error: 'OpenAI API Key 不对，请联系管理员' }];
  if (r.status === 429) return [429, { error: 'AI 服务繁忙或额度不足，请稍后再试' }];
  if (!r.ok) {
    const detail = await r.json().catch(() => null);
    if (String(detail?.error?.code || '') === 'insufficient_quota') return [503, { error: 'AI 账户额度不足，请联系管理员' }];
    return [502, { error: 'AI 服务出错，请稍后再试' }];
  }
  const res = await r.json().catch(() => null);
  const out = (res?.output || []).flatMap((x: any) => x.type === 'message' ? x.content || [] : []);
  if (out.some((p: any) => p.type === 'refusal')) return [422, { error: 'AI 没有处理这张照片，请换一张更清楚的' }];
  try { return [200, { ...JSON.parse(out.filter((p: any) => p.type === 'output_text').map((p: any) => p.text).join('')), engine: 'AI（OpenAI）' }]; }
  catch (_) { return [500, { error: 'AI 返回的结果读不懂，请再试一次' }]; }
}

async function deepseek(apiKey: string, imgs: { mime: string, data: string }[], spec: Spec = null): Promise<[number, any]> {
  const shape = `只输出一个 JSON 对象，不要其他文字，字段：${Object.keys((spec?.schema || SCHEMA).properties).join('、')}。`;
  let r: Response;
  try {
    r = await fetch('https://api.deepseek.com/chat/completions', {
      method: 'POST', signal: AbortSignal.timeout(90_000),
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: 'deepseek-flash', stream: false, max_tokens: 4000, response_format: { type: 'json_object' },
        messages: [{ role: 'system', content: (spec?.system || SYSTEM) + '\n' + shape }, { role: 'user', content: [...imgs.map(i => ({ type: 'image_url', image_url: { url: `data:${i.mime};base64,${i.data}` } })), { type: 'text', text: spec?.ask || '请读这张付款单据。' }] }]
      })
    });
  } catch (_) { return [504, { error: 'AI 读单据超时，请再试一次' }]; }
  if (r.status === 401) return [503, { error: 'DeepSeek API Key 不对，请联系管理员' }];
  if (r.status === 402) return [503, { error: 'DeepSeek 账户余额不足，请充值' }];
  if (r.status === 429) return [429, { error: 'AI 服务繁忙，请稍后再试' }];
  if (!r.ok) return [502, { error: 'AI 服务出错，请稍后再试' }];
  const j = await r.json().catch(() => null);
  try { return [200, { ...JSON.parse(String(j?.choices?.[0]?.message?.content || '').replace(/^```(?:json)?\s*|\s*```$/g, '')), engine: 'AI（DeepSeek）' }]; }
  catch (_) { return [500, { error: 'AI 返回的结果读不懂，请再试一次' }]; }
}

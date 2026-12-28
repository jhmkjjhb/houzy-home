// 员工首页的 AI 问候：每天写一次，按当天的日期、节日和马来西亚气象局的新山预报写六个时段的句子，全公司共用。
// 只把日期、天气、节日给 AI；员工姓名、订单、金额都不送。写完由程序核对，和事实对不上的句子丢掉。
// 写不成也没关系：页面有 120 句备用（portal/staff-greeting.js）。
// 部署：supabase functions deploy staff-greeting --no-verify-jwt
const origins = new Set(['https://houzyhome.com', 'https://www.houzyhome.com', 'http://localhost:8799', 'http://127.0.0.1:8799']);
const env = (name: string) => Deno.env.get(name) || '';
const HAN = /[\u3400-\u9fff]/;
const SLOTS: Record<string, [string, string]> = { '5': ['early morning 05:00-09:00', 'morning'], '9': ['morning 09:00-12:00', 'morning'], '12': ['midday 12:00-14:00', 'afternoon'],
  '14': ['afternoon 14:00-18:00', 'afternoon'], '18': ['evening 18:00-22:00', 'night'], '22': ['late night 22:00-05:00', 'night'] };
// 日期核对过两个来源；伊斯兰节日以官方公布为准。每年年底补下一年
const HOLIDAYS: [string, string][] = [
  ['2027-01-22', '大宝森节 Thaipusam'], ['2027-02-05', '农历除夕 Chinese New Year Eve'], ['2027-02-06', '农历新年 Chinese New Year'], ['2027-02-08', '斋戒月开始 Awal Ramadan'],
  ['2027-02-20', '元宵节 Chap Goh Meh'], ['2027-03-10', '开斋节 Hari Raya Aidilfitri'], ['2027-05-17', '哈芝节 Hari Raya Haji'], ['2027-05-20', '卫塞节 Wesak Day'],
  ['2027-06-06', '回历新年 Awal Muharram'], ['2027-06-09', '端午节 Dragon Boat Festival'], ['2027-09-15', '中秋节 Mid-Autumn Festival'], ['2027-10-28', '屠妖节 Deepavali']];
const YEARLY: [string, string][] = [['01-01', '元旦 New Year'], ['05-01', '劳动节 Labour Day'], ['08-31', '马来西亚国庆日 Merdeka Day'], ['09-16', '马来西亚日 Malaysia Day'], ['12-25', '圣诞节 Christmas']];
const FESTIVALS = /元旦|新年|跨年|除夕|春节|元宵|斋戒|开斋|哈芝|卫塞|端午|中秋|屠妖|大宝森|劳动节|国庆|独立日|马来西亚日|圣诞|冬至|清明|母亲节|父亲节|情人节/g;
const RAIN = /雨|雷|伞/, WEATHER = /雨|雷|伞|太阳|阳光|晴|阴天|炎热|闷热|很热|凉快|凉爽|气温|温度|天气|°|℃/;

const day = (d: string, n: number) => new Date(Date.parse(d + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
function facts(today: string, w: any) {
  const all = [...HOLIDAYS, ...[0, 1].flatMap(n => YEARLY.map(([d, name]): [string, string] => [`${Number(today.slice(0, 4)) + n}-${d}`, name]))];
  const near = all.map(([d, name]) => ({ name, days: Math.round((Date.parse(d) - Date.parse(today)) / 864e5) })).filter(h => h.days >= -1 && h.days <= 10).sort((a, b) => a.days - b.days)
    .map(h => `${h.name}: ${h.days < 0 ? 'was yesterday' : h.days === 0 ? 'is today' : h.days === 1 ? 'is tomorrow' : `in ${h.days} days`}`);
  const month = Number(today.slice(5, 7)), t = new Date(today + 'T00:00:00Z');
  if (today >= '2027-02-08' && today < '2027-03-10') near.push('斋戒月 Ramadan: ongoing, some colleagues are fasting');
  return { date: today, weekday: ['Sunday 星期日', 'Monday 星期一', 'Tuesday 星期二', 'Wednesday 星期三', 'Thursday 星期四', 'Friday 星期五', 'Saturday 星期六'][t.getUTCDay()],
    month_note: day(today, 1).slice(8) === '01' ? 'last day of the month' : today.slice(8) === '01' ? 'first day of the month' : Number(today.slice(8)) <= 10 ? 'early in the month' : Number(today.slice(8)) <= 20 ? 'middle of the month' : 'late in the month',
    season: month >= 11 || month <= 3 ? 'northeast monsoon season in Malaysia' : month >= 6 && month <= 9 ? 'southwest monsoon season, usually drier' : 'inter-monsoon period, afternoon storms are common',
    holidays: near, weather: w };
}
async function forecast(today: string) {
  try {
    const r = await fetch('https://api.data.gov.my/weather/forecast/?contains=Johor%20Bahru@location__location_name&limit=20', { signal: AbortSignal.timeout(8000) });
    const x = r.ok && (await r.json()).find((x: any) => x.date === today && x.location?.location_name === 'Johor Bahru');
    if (!x) return null;
    const say = (s: unknown) => /ribut petir/i.test(String(s)) ? '可能有雷雨 thunderstorms possible' : /tiada hujan/i.test(String(s)) ? '预计无雨 no rain expected' : /hujan/i.test(String(s)) ? '可能有雨 rain possible' : /jerebu/i.test(String(s)) ? '有烟霾 haze' : '';
    const w = { morning: say(x.morning_forecast), afternoon: say(x.afternoon_forecast), night: say(x.night_forecast), min_c: Number(x.min_temp), max_c: Number(x.max_temp) };
    return w.morning && w.afternoon && w.night && w.max_c > 15 && w.max_c < 45 ? w : null;
  } catch { return null; }
}
const text = { type: 'string' };
const schema = { type: 'object', additionalProperties: false, required: ['items'], properties: { items: { type: 'array', items: { type: 'object', additionalProperties: false,
  required: ['slot', 'zh', 'zh_tw', 'en', 'ms', 'th'], properties: { slot: { type: 'string', enum: Object.keys(SLOTS) }, zh: text, zh_tw: text, en: text, ms: text, th: text } } } } };
const instructions = `You write the short greeting line staff see when they open the internal system of HOUZY HOME, a home renovation and custom cabinetry company in Johor Bahru, Malaysia. Readers are showroom staff, warehouse, finance and site supervisors of different ethnicities and religions. The page already prints "Good morning, <name>" above your line, so do not greet or use names.
Input is JSON with today's facts and the time slots. Write exactly 6 lines for each slot. Return {"items":[{"slot","zh","zh_tw","en","ms","th"}]}: the same line in Simplified Chinese, Traditional Chinese, English, Bahasa Melayu and Thai.
Tone: warm, sincere, like a kind colleague; light humour is fine. Make people feel cared for, never managed. One or two short sentences, zh at most 32 characters. No emoji, no hashtags, no exclamation-mark hype, no proverbs quoted as if by a person.
Use the facts: in each slot, about half the lines should draw on today's weather for that part of the day, the weekday, the time of month, the season or a nearby holiday; the rest are gentle everyday care (rest, water, stretching, a kind word to a colleague, getting home safely). Vary the topics and the sentence shapes; no two lines alike.
Rules:
- Use only the facts given. Never invent events, news, statistics, company results, promises, bonuses, leave or working hours. Do not say whether today is a day off.
- Weather is a forecast: say it may rain, not that it is raining. If weather is null, do not mention weather at all. Only use the forecast of that slot's part of the day.
- Mention only holidays in the list. Wish people well without assuming anyone's religion. During Ramadan do not tell people to eat or drink in the daytime.
- Never urge overtime, sales targets or working faster. In the 18 and 22 slots encourage finishing up and resting.
- Slot 22 also covers after midnight, so there do not mention the date, weekday, today's holiday or tomorrow.
- No health, legal or money advice. en, ms and th must contain no Chinese characters.`;
async function ai(input: string): Promise<any[]> {
  if (env('OPENAI_API_KEY')) {
    const r = await fetch('https://api.openai.com/v1/responses', { method: 'POST', signal: AbortSignal.timeout(110000),
      headers: { Authorization: `Bearer ${env('OPENAI_API_KEY')}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: env('CLIENT_TRANSLATE_MODEL') || 'gpt-6.1-terra', reasoning: { effort: 'low' }, max_output_tokens: 14000, store: false,
        input: [{ role: 'system', content: instructions }, { role: 'user', content: input }], text: { format: { type: 'json_schema', name: 'staff_greetings', schema, strict: true } } }) });
    if (!r.ok) throw new Error('AI ' + r.status);
    const out = ((await r.json()).output || []).flatMap((x: any) => x.type === 'message' ? x.content || [] : []).filter((x: any) => x.type === 'output_text').map((x: any) => x.text).join('');
    return JSON.parse(out).items;
  }
  const r = await fetch('https://api.deepseek.com/chat/completions', { method: 'POST', signal: AbortSignal.timeout(110000),
    headers: { Authorization: `Bearer ${env('DEEPSEEK_API_KEY')}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: env('CLIENT_TRANSLATE_DEEPSEEK_MODEL') || 'deepseek-chat', response_format: { type: 'json_object' }, max_tokens: 8000,
      messages: [{ role: 'system', content: instructions }, { role: 'user', content: input }] }) });
  if (!r.ok) throw new Error('AI ' + r.status);
  return JSON.parse((await r.json()).choices?.[0]?.message?.content || '{}').items;
}
// 和事实对不上的不要：没预报却讲天气、预报无雨却叫人带伞、清单里没有的节日、编出来的数字
function check(items: any[], f: any) {
  const lines: Record<string, string[][]> = {}, seen = new Set<string>(), known = JSON.stringify(f), numbers = new Set<string>(known.match(/\d+/g)?.map((n: string) => String(Number(n))) || []);
  for (const x of Array.isArray(items) ? items : []) {
    const slot = SLOTS[x?.slot], v = [x?.zh, x?.zh_tw, x?.en, x?.ms, x?.th];
    if (!slot || v.some(s => typeof s !== 'string' || !s.trim() || s.length > 160 || /[<>{}\n]/.test(s))) continue;
    if (x.zh.length > 45 || !HAN.test(x.zh) || !HAN.test(x.zh_tw) || v.slice(2).some(s => HAN.test(s)) || seen.has(x.zh)) continue;
    if (v.some(s => (s.match(/\d+/g) || []).some((n: string) => !numbers.has(String(Number(n)))))) continue;
    if (!f.weather && WEATHER.test(x.zh) || f.weather && RAIN.test(x.zh) && !/雨/.test(f.weather[slot[1]].replace('无雨', ''))) continue;
    if ((x.zh.match(FESTIVALS) || []).some((h: string) => !f.holidays.join().includes(h)) || x.slot === '22' && /明天|星期|周[一二三四五六日]|礼拜/.test(x.zh)) continue;
    seen.add(x.zh); (lines[x.slot] ||= []).push(v.map(s => s.trim()));
  }
  return lines;
}

Deno.serve(async (req: Request) => {
  const origin = req.headers.get('origin');
  const headers: Record<string, string> = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', Vary: 'Origin',
    'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': 'content-type, apikey, authorization, x-client-info' };
  if (origin && origins.has(origin)) headers['Access-Control-Allow-Origin'] = origin;
  const reply = (status: number, data: unknown) => new Response(JSON.stringify(data), { status, headers });
  if (origin && !origins.has(origin)) return reply(403, { error: 'Origin not allowed' });
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers });
  if (req.method !== 'POST') return reply(405, { error: 'POST required' });
  const base = env('SUPABASE_URL'), service = env('SUPABASE_SERVICE_ROLE_KEY'), anon = env('SUPABASE_ANON_KEY');
  if (!base || !service || !anon || (!env('OPENAI_API_KEY') && !env('DEEPSEEK_API_KEY'))) return reply(503, { error: 'Unavailable' });
  const rpc = async (name: string, body: unknown, key: string, token: string) => {
    const r = await fetch(new URL('/rest/v1/rpc/' + name, base), { method: 'POST', signal: AbortSignal.timeout(10000), headers: { apikey: key, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    if (!r.ok) throw new Error(name + ' ' + r.status);
    const t = await r.text(); return t ? JSON.parse(t) : null;
  };
  // 要在职员工登录；用他自己的登录去问数据库
  const jwt = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  const mine = jwt ? await rpc('staff_greeting_today', {}, anon, jwt).catch(() => null) : null;
  if (!mine) return reply(403, { error: 'Staff login required' });
  if (!mine.make) return reply(200, { ok: true });
  const work = async () => {
    try {
      const today = await rpc('staff_greeting_reserve', {}, service, service);
      if (!today) return;
      const f = facts(today, await forecast(today));
      const lines = check(await ai(JSON.stringify({ facts: f, slots: Object.fromEntries(Object.entries(SLOTS).map(([k, [when, part]]) => [k, { when, weather: f.weather?.[part] ?? null }])) })), f);
      const short = Object.keys(SLOTS).filter(k => (lines[k] || []).length < 2);
      if (short.length > 2) throw new Error('too few usable lines: ' + short.join());
      await rpc('staff_greeting_save', { p_day: today, p_lines: lines, p_facts: f }, service, service);
    } catch (e) { console.error('[staff-greeting]', e); }
  };
  // 不让员工等：先回应，在后台写，下一次打开就有
  const run = (globalThis as any).EdgeRuntime;
  if (run?.waitUntil) run.waitUntil(work()); else await work();
  return reply(202, { ok: true });
});

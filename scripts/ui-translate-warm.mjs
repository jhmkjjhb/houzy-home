// 把 portal/ui-keys.json 里还没翻译的文字先翻一遍存进数据库（上线前跑一次；以后新加的字页面会自己补）。
// 用法：node scripts/ui-translate-warm.mjs [最多几批]
import { readFileSync } from 'node:fs';
const B = 'https://csabbxiijzghooppayae.supabase.co', H = { 'Content-Type': 'application/json', apikey: 'sb_publishable__9KY2RRSxb1excfVxBTH_Q_5HtFWxmH' };
const post = (p, b) => fetch(B + p, { method: 'POST', headers: H, body: JSON.stringify(b) });
const keys = JSON.parse(readFileSync(new URL('../portal/ui-keys.json', import.meta.url)));
const pack = await post('/rest/v1/rpc/ui_translation_pack', { p_lang: 'en', p_since: null }); if (!pack.ok) throw Error('读不到翻译表：' + pack.status + ' ' + await pack.text());
const have = (await pack.json()).rows, todo = keys.filter(k => !have[k]), batches = [[]]; let size = 0;
for (const k of todo) { if (batches.at(-1).length >= 20 || size + k.length > 900) { batches.push([]); size = 0; } batches.at(-1).push(k); size += k.length; }
const run = batches.filter(b => b.length).slice(0, Number(process.argv[2]) || 9999); let done = 0, fail = 0, stop = '';
console.log(`共 ${keys.length} 条，缺 ${todo.length} 条，这次 ${run.length} 批`);
await Promise.all([1, 2, 3, 4, 5, 6, 7, 8].map(async () => { for (let b; !stop && (b = run.shift());) {
  const r = await post('/functions/v1/ui-translate', { texts: b }).catch(() => null);
  if (r?.ok) { const n = Object.keys((await r.json()).rows).length; done += n; fail += b.length - n; } else { fail += b.length; if ([401, 404, 429, 503].includes(r?.status)) stop = String(r.status); }
} }));
console.log(`翻好 ${done}，没成功 ${fail}${stop ? '，停止原因 ' + stop : ''}`);

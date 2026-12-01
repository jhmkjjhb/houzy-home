// 手机推送提醒的发送端：数据库触发器（_push_send）带着暗号调用这里，查出这些员工登记过的设备，逐个发 Web Push。
// 设备已失效（404 / 410）的登记会自动删掉。只认数据库暗号，不接受浏览器直接调用。
// 部署：supabase functions deploy push-notify --no-verify-jwt --project-ref csabbxiijzghooppayae
// 需要的密钥（supabase secrets set）：VAPID_PUBLIC_KEY、VAPID_PRIVATE_KEY、VAPID_SUBJECT、PUSH_HOOK_SECRET
import webpush from 'npm:web-push@3.6.7';

const env = (k: string) => Deno.env.get(k) || '';
const json = (status: number, data: unknown) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });

Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') return json(405, { error: 'POST only' });
  const secret = env('PUSH_HOOK_SECRET');
  if (!secret || req.headers.get('x-push-secret') !== secret) return json(401, { error: 'unauthorized' });
  const pub = env('VAPID_PUBLIC_KEY'), priv = env('VAPID_PRIVATE_KEY'), base = env('SUPABASE_URL'), service = env('SUPABASE_SERVICE_ROLE_KEY');
  if (!pub || !priv || !base || !service) return json(503, { error: 'push not configured' });
  webpush.setVapidDetails(env('VAPID_SUBJECT') || 'https://houzyhome.com', pub, priv);

  const body = await req.json().catch(() => null);
  const ids: string[] = (Array.isArray(body?.user_ids) ? body.user_ids : []).filter((x: unknown) => typeof x === 'string' && /^[0-9a-f-]{36}$/i.test(x)).slice(0, 200);
  if (!ids.length) return json(200, { sent: 0 });
  const payload = JSON.stringify({
    title: String(body?.title || 'HOUZY HOME').slice(0, 120),
    body: String(body?.body || '').slice(0, 300),
    url: String(body?.url || '/portal/staff.html').startsWith('/') ? String(body.url).slice(0, 300) : '/portal/staff.html',
    tag: String(body?.tag || '').slice(0, 80)
  });

  const rest = (path: string, init: RequestInit = {}) => fetch(new URL('/rest/v1/' + path, base), { ...init, headers: { apikey: service, Authorization: `Bearer ${service}`, 'Content-Type': 'application/json', ...(init.headers || {}) } });
  const r = await rest(`push_subscriptions?select=endpoint,p256dh,auth&user_id=in.(${ids.join(',')})`);
  if (!r.ok) return json(502, { error: 'cannot read subscriptions' });
  const subs: { endpoint: string, p256dh: string, auth: string }[] = await r.json();

  let sent = 0; const gone: string[] = [], ok: string[] = [];
  await Promise.all(subs.map(async s => {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, { TTL: 86400, urgency: 'high' });
      sent++; ok.push(s.endpoint);
    } catch (e: any) {
      if (e?.statusCode === 404 || e?.statusCode === 410) gone.push(s.endpoint);
    }
  }));
  const list = (a: string[]) => a.map(x => '"' + x.replace(/"/g, '') + '"').join(',');
  if (gone.length) await rest(`push_subscriptions?endpoint=in.(${encodeURIComponent(list(gone))})`, { method: 'DELETE' }).catch(() => null);
  if (ok.length) await rest(`push_subscriptions?endpoint=in.(${encodeURIComponent(list(ok))})`, { method: 'PATCH', body: JSON.stringify({ last_ok_at: new Date().toISOString() }) }).catch(() => null);
  return json(200, { sent, removed: gone.length });
});

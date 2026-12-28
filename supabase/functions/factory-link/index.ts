// 工厂免登录链接的唯一入口：网页 /f/?<链接码> 只跟这里说话，看单、提交、传图、看图都走这里，
// 所以中国那边连不上 Supabase 时，只要中转这一个地址（见 cloudflare/factory-relay.js）。
// 能看什么、能做哪一步，全部由数据库 factory_link_* 函数判断；这里不带任何业务规则。
// 部署：supabase functions deploy factory-link --no-verify-jwt --use-api --project-ref csabbxiijzghooppayae
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'content-type, x-link, x-device', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS' };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
// 新文件放不公开的文件夹；旧文件夹只为读以前传过的
const BUCKET = 'factory-files', OLD_BUCKET = 'order-attachments', MAX = 15 * 1024 * 1024;
const TOKEN = /^[0-9a-f]{32}$/;
const CODES = ['LINK_INVALID', 'STEP_CHANGED', 'SHIP_BLOCKED', 'NAME_REQUIRED', 'SIGN_REQUIRED', 'FILES_REQUIRED', 'NOTE_REQUIRED', 'CARRIER_REQUIRED'];

// 看文件开头认类型，不信文件名
function sniff(b: Uint8Array): [string, string] | null {
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return ['jpg', 'image/jpeg'];
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return ['png', 'image/png'];
  if (b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[8] === 0x57 && b[9] === 0x45) return ['webp', 'image/webp'];
  if (b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46) return ['pdf', 'application/pdf'];
  return null;
}

// 图片地址带签名，1 小时后失效；地址里没有链接码，单独外传也用不久
const enc = new TextEncoder();
async function sign(key: string, path: string, exp: number) {
  const k = await crypto.subtle.importKey('raw', enc.encode('factory-file|' + key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return [...new Uint8Array(await crypto.subtle.sign('HMAC', k, enc.encode(`${path}|${exp}`)))].map((b) => b.toString(16).padStart(2, '0')).join('');
}
// 库里可能是内部路径，也可能是旧的公开地址；外部网盘链接原样返回
async function fileRef(key: string, p: string) {
  const old = /\/object\/public\/order-attachments\/(.+)$/.exec(p);
  if (!old && /^https?:/i.test(p)) return { url: p, name: p };
  const path = old ? decodeURIComponent(old[1]) : p;
  if (!/^(factory|drawings)\//.test(path) || path.includes('..')) return null;
  const exp = Math.floor(Date.now() / 1000) + 3600;
  return { q: `?a=file&p=${encodeURIComponent(path)}&e=${exp}&s=${await sign(key, path, exp)}`, name: path };
}
const refs = async (key: string, list: string[] | null) => (await Promise.all((list || []).map((p) => fileRef(key, p)))).filter(Boolean);

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  const base = Deno.env.get('SUPABASE_URL'), key = Deno.env.get('HOUZY_SUPABASE_SERVICE_KEY') || Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!base || !key) return json({ error: 'NOT_READY' }, 503);
  const auth = { apikey: key, Authorization: `Bearer ${key}` };
  const rpc = async (name: string, args: unknown) => {
    const r = await fetch(`${base}/rest/v1/rpc/${name}`, { method: 'POST', headers: { ...auth, 'Content-Type': 'application/json' }, body: JSON.stringify(args) });
    const d = await r.json().catch(() => null);
    if (!r.ok) throw new Error(d?.message || `rpc ${r.status}`);
    return d;
  };
  const url = new URL(req.url), action = url.searchParams.get('a') || '';
  try {
    // 看图：只认自己签过、没过期的地址
    if (req.method === 'GET') {
      const p = url.searchParams.get('p') || '', e = Number(url.searchParams.get('e')), sig = url.searchParams.get('s') || '';
      if (action !== 'file' || !p || p.length > 300 || !(e > Date.now() / 1000) || sig !== await sign(key, p, e)) return json({ error: 'LINK_INVALID' }, 404);
      const get = (b: string) => fetch(`${base}/storage/v1/object/${b}/${p.split('/').map(encodeURIComponent).join('/')}`, { headers: auth });
      let f = await get(BUCKET);
      if (!f.ok) f = await get(OLD_BUCKET);
      if (!f.ok) return json({ error: 'LINK_INVALID' }, 404);
      const type = f.headers.get('content-type') || '';
      const safe = /^(image\/(jpeg|png|webp|gif|heic|heif)|application\/pdf)/.test(type) ? type : 'application/octet-stream';
      return new Response(f.body, { headers: { ...cors, 'Content-Type': safe, 'X-Content-Type-Options': 'nosniff', 'Content-Disposition': 'inline', 'Cache-Control': 'private, max-age=3000' } });
    }
    if (req.method !== 'POST') return json({ error: 'LINK_INVALID' }, 405);
    // 顾客查单页看图纸：订单号 + 手机号，由 drawing_customer_list 校验
    if (action === 'customer') {
      const b = await req.json().catch(() => ({}));
      if (!/^[0-9a-f-]{36}$/i.test(b.order_id || '') || !b.phone || String(b.phone).length > 50) return json([]);
      const rows = await rpc('drawing_customer_list', { p_order_id: b.order_id, p_phone: String(b.phone) });
      return json(await Promise.all((rows || []).map(async (d: { supplier_id: string, files: string[] }) => ({ supplier_id: d.supplier_id, files: await refs(key, d.files) }))));
    }
    const token = req.headers.get('x-link') || '';
    // 客户签图纸（/d/ 页）：链接 + 手机后 4 位，数据库只给审核过的那一版
    if (action === 'sign_open' || action === 'sign_submit') {
      if (!TOKEN.test(token)) return json({ error: 'LINK_INVALID' }, 404);
      const raw = await req.text();
      if (raw.length > 500_000) return json({ error: 'SIGN_REQUIRED' }, 413);
      const b = JSON.parse(raw || '{}'), who = { p_token: token, p_code: String(b.code || '').slice(0, 8) };
      const d = action === 'sign_open' ? await rpc('drawing_sign_open', who)
        : await rpc('drawing_sign_submit', { ...who, p_version: Number(b.version) || 0, p_name: String(b.name || ''), p_sign: String(b.sign || '') });
      return json(d.files ? { ...d, files: await refs(key, d.files) } : d);
    }
    if (!TOKEN.test(token)) return json({ error: 'LINK_INVALID' }, 404);
    if (action === 'login') {
      const b = await req.json().catch(() => ({}));
      const d = await rpc('factory_link_login', { p_token: token, p_code: String(b.code || '').slice(0, 8) });
      return d ? json(d) : json({ error: 'LINK_INVALID' }, 404);
    }
    // 先把照片收完再判断：没收完就回答，大一点的照片会让网页一直卡着
    let bytes = new Uint8Array();
    if (action === 'upload') {
      if (Number(req.headers.get('content-length') || 0) > MAX) return json({ error: 'FILE_TOO_BIG' }, 413);
      bytes = new Uint8Array(await req.arrayBuffer());
    }
    // 没输过验证码的手机，什么都不给
    const gate = await rpc('factory_link_check', { p_token: token, p_device: (req.headers.get('x-device') || '').slice(0, 64) });
    if (gate !== 'ok') return json({ error: gate === 'locked' ? 'LOCKED' : gate === 'code' ? 'CODE' : 'LINK_INVALID' }, gate ? 401 : 404);
    const out = async (d: { drawing?: { files: string[] }, events?: { files: string[] }[] }) => json({ ...d,
      drawing: d.drawing && { ...d.drawing, files: await refs(key, d.drawing.files) },
      events: d.events && await Promise.all(d.events.map(async (e) => ({ ...e, files: await refs(key, e.files) }))) });

    if (action === 'upload') {
      const folder = await rpc('factory_link_folder', { p_token: token });
      if (!folder) return json({ error: 'STEP_CHANGED' }, 409);
      if (bytes.length > MAX) return json({ error: 'FILE_TOO_BIG' }, 413);
      const kind = sniff(bytes);
      if (!kind) return json({ error: 'FILE_TYPE' }, 415);
      const path = `${folder}${crypto.randomUUID()}.${kind[0]}`;
      const up = await fetch(`${base}/storage/v1/object/${BUCKET}/${path}`, { method: 'POST', headers: { ...auth, 'Content-Type': kind[1], 'x-upsert': 'false' }, body: bytes });
      if (!up.ok) throw new Error(`storage ${up.status} ${(await up.text()).slice(0, 200)}`);
      return json({ path });
    }
    if (action === 'view') {
      const d = await rpc('factory_link_view', { p_token: token });
      return d ? await out(d) : json({ error: 'LINK_INVALID' }, 404);
    }
    const body = await req.text();
    if (body.length > 200_000) return json({ error: 'SIGN_REQUIRED' }, 413);
    return await out(await rpc('factory_link_act', { p_token: token, p_action: action, p_data: JSON.parse(body || '{}') }));
  } catch (e) {
    const m = (e as Error).message || '';
    if (CODES.includes(m)) return json({ error: m }, 409);
    console.error('[factory-link]', action, m);
    return json({ error: 'SERVER' }, 500);
  }
});

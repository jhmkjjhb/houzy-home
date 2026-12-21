// 工厂免登录链接的唯一入口：网页 /f/?<链接码> 只跟这里说话，看单、提交、传图、看图都走这里，
// 所以中国那边连不上 Supabase 时，只要中转这一个地址（见 cloudflare/factory-relay.js）。
// 能看什么、能做哪一步，全部由数据库 factory_link_* 函数判断；这里不带任何业务规则。
// 部署：supabase functions deploy factory-link --no-verify-jwt --use-api --project-ref csabbxiijzghooppayae
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'content-type, x-link', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS' };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
const BUCKET = 'order-attachments', MAX = 15 * 1024 * 1024;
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
    // 看图：?a=file&t=链接码&p=路径
    if (req.method === 'GET') {
      const t = url.searchParams.get('t') || '', p = url.searchParams.get('p') || '';
      if (action !== 'file' || !TOKEN.test(t) || !p || p.length > 300 || p.includes('..')) return json({ error: 'LINK_INVALID' }, 404);
      if (await rpc('factory_link_file', { p_token: t, p_path: p }) !== true) return json({ error: 'LINK_INVALID' }, 404);
      const f = await fetch(`${base}/storage/v1/object/${BUCKET}/${p.split('/').map(encodeURIComponent).join('/')}`, { headers: auth });
      if (!f.ok) return json({ error: 'LINK_INVALID' }, 404);
      const type = f.headers.get('content-type') || '';
      const safe = /^(image\/(jpeg|png|webp|gif|heic)|application\/pdf)/.test(type) ? type : 'application/octet-stream';
      return new Response(f.body, { headers: { ...cors, 'Content-Type': safe, 'X-Content-Type-Options': 'nosniff', 'Content-Disposition': 'inline', 'Cache-Control': 'private, max-age=3600' } });
    }
    if (req.method !== 'POST') return json({ error: 'LINK_INVALID' }, 405);
    const token = req.headers.get('x-link') || '';
    if (!TOKEN.test(token)) return json({ error: 'LINK_INVALID' }, 404);

    if (action === 'upload') {
      if (Number(req.headers.get('content-length') || 0) > MAX) return json({ error: 'FILE_TOO_BIG' }, 413);
      const folder = await rpc('factory_link_folder', { p_token: token });
      if (!folder) return json({ error: 'STEP_CHANGED' }, 409);
      const bytes = new Uint8Array(await req.arrayBuffer());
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
      return d ? json(d) : json({ error: 'LINK_INVALID' }, 404);
    }
    const body = await req.text();
    if (body.length > 200_000) return json({ error: 'SIGN_REQUIRED' }, 413);
    return json(await rpc('factory_link_act', { p_token: token, p_action: action, p_data: JSON.parse(body || '{}') }));
  } catch (e) {
    const m = (e as Error).message || '';
    if (CODES.includes(m)) return json({ error: m }, 409);
    console.error('[factory-link]', action, m);
    return json({ error: 'SERVER' }, 500);
  }
});

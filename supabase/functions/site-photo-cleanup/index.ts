// 工地照片到期清理：数据库每天的定时任务带着暗号调用这里。
// 先问数据库今天到期的照片清单（renovation_photo_cleanup_plan），从存储里删掉这些文件，
// 再让数据库在每条记录上写「照片已清理」（renovation_photo_cleanup_mark）。文字记录不删。
// 带 {"dry_run":true} 只返回清单和张数，不删任何东西。
// 部署：supabase functions deploy site-photo-cleanup --no-verify-jwt --project-ref csabbxiijzghooppayae
// 用的密钥：PUSH_HOOK_SECRET（和手机提醒同一个暗号，已设置）
const env = (k: string) => Deno.env.get(k) || '';
const json = (status: number, data: unknown) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });
const BUCKET = 'renovation-fulfillment';
const MAX_PER_RUN = 2000;

Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') return json(405, { error: 'POST only' });
  const secret = env('PUSH_HOOK_SECRET');
  if (!secret || req.headers.get('x-push-secret') !== secret) return json(401, { error: 'unauthorized' });
  const base = env('SUPABASE_URL'), service = env('SUPABASE_SERVICE_ROLE_KEY');
  if (!base || !service) return json(503, { error: 'not configured' });
  const body = await req.json().catch(() => ({}));
  const dry = !!body?.dry_run;
  const headers = { apikey: service, Authorization: `Bearer ${service}`, 'Content-Type': 'application/json' };

  const r = await fetch(new URL('/rest/v1/rpc/renovation_photo_cleanup_plan', base), { method: 'POST', headers, body: JSON.stringify({}) });
  if (!r.ok) return json(502, { error: 'cannot read plan', detail: (await r.text()).slice(0, 300) });
  const plan: { entry_id: string, path: string, contract_no: string, kind: string }[] = await r.json();
  let rows = plan.slice(0, MAX_PER_RUN);
  // 超过上限时，最后一条记录可能只拿到一部分照片：整条留到明天
  if (plan.length > MAX_PER_RUN) { const last = rows[rows.length - 1].entry_id; rows = rows.filter(x => x.entry_id !== last); }
  // 路径只能是这个项目的工地照片目录（<项目>/site/...），别的一律不碰
  const safe = rows.filter(x => /^[0-9a-f-]{36}\/site\//i.test(x.path));
  const byProject: Record<string, number> = {};
  for (const x of safe) byProject[x.contract_no] = (byProject[x.contract_no] || 0) + 1;
  if (dry) return json(200, { dry_run: true, photos: safe.length, skipped: rows.length - safe.length, by_project: byProject });
  if (!safe.length) return json(200, { deleted: 0 });

  const done = new Set<string>(), bad = new Set<string>(rows.filter(x => !safe.includes(x)).map(x => x.entry_id)); let deleted = 0; const failed: string[] = [];
  for (let i = 0; i < safe.length; i += 100) {
    const chunk = safe.slice(i, i + 100);
    const d = await fetch(new URL(`/storage/v1/object/${BUCKET}`, base), { method: 'DELETE', headers, body: JSON.stringify({ prefixes: chunk.map(x => x.path) }) });
    if (d.ok) { deleted += chunk.length; chunk.forEach(x => done.add(x.entry_id)); } else { failed.push(`${d.status}`); chunk.forEach(x => bad.add(x.entry_id)); }
  }
  // 一条记录的照片全部删掉了才做记号（某批失败的，明天再试）
  const ids = [...done].filter(id => !bad.has(id));
  if (ids.length) {
    const m = await fetch(new URL('/rest/v1/rpc/renovation_photo_cleanup_mark', base), { method: 'POST', headers, body: JSON.stringify({ p_entries: ids }) });
    if (!m.ok) return json(502, { error: 'deleted files but could not mark entries', deleted });
  }
  return json(200, { deleted, entries: ids.length, failed, by_project: byProject });
});

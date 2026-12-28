// 官网图片：没登录、客户、厂家、停用的、没审核权的都不能公开图片；上传的人只看得到自己的；没有屋主同意不能送审
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const { PGlite } = await import(process.env.PGLITE_MODULE || '@electric-sql/pglite');
export const ID = Object.fromEntries(['boss', 'gm', 'des', 'des2', 'staff', 'sup', 'cust', 'fac', 'gone'].map((k, i) => [k, `${String(i + 1).repeat(8)}-1111-4111-8111-111111111111`]));
const ROLE = { boss: 'superadmin', gm: 'general_manager', des: 'staff', des2: 'staff', staff: 'staff', sup: 'supervisor', cust: 'customer', fac: 'supplier', gone: 'staff' };
export async function make() {
  const db = new PGlite();
  await db.exec(`
  CREATE ROLE authenticated; CREATE ROLE anon; CREATE SCHEMA auth; CREATE SCHEMA storage;
  GRANT USAGE ON SCHEMA auth, storage, public TO authenticated, anon;
  CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  CREATE TABLE public.profiles(id uuid PRIMARY KEY, name text NOT NULL DEFAULT '', role text NOT NULL DEFAULT 'customer'
    CONSTRAINT profiles_role_check CHECK (role IN ('customer','staff','store_manager','regional_manager','general_manager','superadmin','admin','supplier','logistics','warehouse','supervisor','finance')), active boolean DEFAULT true);
  ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
  CREATE TABLE public.told(users uuid[], title text, body text, url text);
  CREATE FUNCTION public._push_send(p_users uuid[],p_title text,p_body text,p_url text,p_tag text) RETURNS void LANGUAGE sql AS $$ INSERT INTO public.told VALUES(p_users,p_title,p_body,p_url) $$;
  CREATE TABLE storage.buckets(id text PRIMARY KEY, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
  CREATE TABLE storage.objects(bucket_id text, name text, UNIQUE(bucket_id,name));
  ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
  GRANT SELECT, INSERT, UPDATE, DELETE ON storage.objects TO authenticated, anon;`);
  for (const k in ID) await db.query('INSERT INTO profiles VALUES($1,$2,$3,$4)', [ID[k], k, ROLE[k], k !== 'gone']);
  const sql = await readFile(process.env.HP_SQL || new URL('../supabase/home_photos_migration.sql', import.meta.url), 'utf8');
  await db.exec(sql); await db.exec(sql); // 可重复执行
  await db.query(`UPDATE profiles SET role='designer' WHERE id IN ($1,$2)`, [ID.des, ID.des2]); // 新职位可以存
  const as = async (who, q, a = []) => { await db.exec(`RESET ROLE; SET request.jwt.claim.sub='${who ? ID[who] : ''}'; SET ROLE ${who ? 'authenticated' : 'anon'};`); try { return (await db.query(q, a)).rows; } finally { await db.exec('RESET ROLE'); } };
  return { db, as };
}
if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split('/').pop())) {
  const { db, as } = await make(); let n = 0;
  const ok = (v, m) => { assert.ok(v, m); n++; }, no = async (p, re, m) => { await assert.rejects(p, re, m); n++; }, eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };
  const RLS = /row-level security/, DENY = /permission denied/;
  const uid = i => `aaaaaaaa-0000-4000-8000-${String(i).padStart(12, '0')}`;
  const file = (who, i) => `${ID[who]}/${uid(i)}.jpg`, small = p => p.replace('.jpg', '-s.jpg');
  const put = (who, b, p) => as(who, 'INSERT INTO storage.objects VALUES($1,$2)', [b, p]);
  const up = async (who, i) => { const p = file(who, i); await put(who, 'home-photos', p); await put(who, 'home-photos', small(p)); return { path: p, w: 1600, h: 1200, room: 'living', note: '' }; };
  const rpc = async (who, f, ...a) => (await as(who, `SELECT public.${f}(${a.map((_, i) => '$' + (i + 1)).join(',')}) r`, a))[0].r;
  const J = JSON.stringify, SET = { kind: 'home', name: '测试的家', area: 'Mount Austin', house: 'terrace', designer: '小林', owner_ok: true };
  const pub = async () => rpc(null, 'home_photos_public'), told = async () => { const r = (await db.query('SELECT * FROM told')).rows; await db.exec('DELETE FROM told'); return r; };

  // 存放处
  const b = (await db.query('SELECT id,public FROM storage.buckets ORDER BY id')).rows; eq(b, [{ id: 'home-photos', public: false }, { id: 'home-photos-public', public: true }], '私有的要私有');
  // 谁能上传
  for (const who of [null, 'cust', 'fac', 'gone']) {
    const f = `${ID[who || 'cust']}/${uid(90)}.jpg`;
    await no(put(who, 'home-photos', f), /row-level security|permission denied/, who + ' 不能传文件');
    await no(put(who, 'home-photos-public', f), /row-level security|permission denied/, who + ' 不能放进公开区');
    await no(rpc(who, 'home_photos_submit', J(SET), J([{ path: f, w: 1, h: 1, room: 'living' }])), /请用员工|permission denied/, who + ' 不能送审');
  }
  eq(await rpc('cust', 'home_photos_mine'), { role: null }, '客户登录了也没有上传工具');
  await no(rpc(null, 'home_photos_mine'), DENY);
  for (const t of ['home_photos', 'home_photo_sets']) for (const who of [null, 'des', 'boss']) await no(as(who, `SELECT * FROM public.${t}`), DENY, '表不能直接读');
  await no(as('des', `INSERT INTO public.home_photos(set_id,path,w,h,room,status,uploaded_by) VALUES(gen_random_uuid(),'x',1,1,'living','public','${ID.des}')`), DENY, '不能自己塞一张已公开的');
  // 设计师上传
  const p1 = await up('des', 1), p2 = await up('des', 2);
  await no(put('des', 'home-photos', file('des2', 3)), RLS, '不能放进别人的文件夹');
  await no(put('des', 'home-photos', `${ID.des}/a.html`), RLS, '只收固定格式的文件名');
  await no(put('des', 'home-photos-public', p1.path), RLS, '设计师不能直接公开');
  await no(rpc('des', 'home_photos_submit', J({ ...SET, owner_ok: false }), J([p1])), /屋主同意/, '没勾屋主同意不能送审');
  await no(rpc('des', 'home_photos_submit', J({ ...SET, kind: 'site', owner_ok: false }), J([p1])), /屋主同意/);
  await no(rpc('des', 'home_photos_submit', J(SET), J([{ ...p1, path: file('des', 77) }])), /还没传好/, '文件没到不能登记');
  await no(rpc('des2', 'home_photos_submit', J(SET), J([p1])), /还没传好/, '不能拿别人的文件登记');
  const s1 = await rpc('des', 'home_photos_submit', J(SET), J([p1, { ...p2, room: 'kitchen', note: '岛台' }])); eq(s1.count, 2);
  let t = await told(); eq(t.length, 1); eq([...t[0].users].sort(), [ID.boss, ID.gm].sort(), '提醒发给老板'); eq(t[0].url, '/design.html#photos');
  eq(await pub(), [], '待审核的客户看不到');
  for (const who of ['des', 'des2', 'staff', 'sup', 'cust']) await no(put(who, 'home-photos-public', p1.path), RLS, who + ' 不能绕过老板把待审核的图放进公开区');
  const mine = async who => (await rpc(who, 'home_photos_mine')).sets, ids = async who => (await mine(who)).flatMap(s => s.photos.map(p => p.id));
  eq((await mine('des2')).length, 0, '看不到同事传的'); eq((await mine('boss')).length, 1, '老板看得到全部');
  const [a1, a2] = await ids('des');
  eq((await as('des2', `SELECT name FROM storage.objects WHERE bucket_id='home-photos'`)).length, 0, '拿不到同事的原图');
  eq((await as(null, `SELECT name FROM storage.objects`)).length, 0, '没登录列不出文件');
  eq((await as('boss', `SELECT name FROM storage.objects WHERE bucket_id='home-photos'`)).length, 4);
  // 审核
  for (const who of ['des', 'staff', 'sup', 'cust']) await no(rpc(who, 'home_photos_review', [a1], true, ''), /只有总经理/, who + ' 不能审核');
  await no(rpc(null, 'home_photos_review', [a1], true, ''), DENY);
  await no(rpc('boss', 'home_photos_review', [a1], true, ''), /还没放好/);
  for (const f of [p1.path, small(p1.path)]) await put('gm', 'home-photos-public', f);
  eq(await rpc('gm', 'home_photos_review', [a1], true, ''), 1); eq((await told())[0].users, [ID.des], '通过了告诉上传的人');
  let v = await pub(); eq(v.length, 1); eq(v[0].photos.map(p => p.path), [p1.path], '只公开点了可以的那张');
  eq(Object.keys(v[0]).sort(), ['area', 'designer', 'house', 'kind', 'name', 'photos'], '客户拿不到上传人和审核资料');
  eq(await rpc('boss', 'home_photos_review', [a2], false, '太暗，重拍'), 1); eq((await mine('des'))[0].photos[1], { id: a2, path: p2.path, w: 1600, h: 1200, room: 'kitchen', note: '岛台', status: 'back', reason: '太暗，重拍' });
  await told();
  // 改动
  await no(rpc('des2', 'home_photo_set_edit', s1.id, J({ name: 'x' })), /不是你传的/); await no(rpc('des2', 'home_photos_do', 'off', [a1]), /不是你传的/); await no(rpc('des2', 'home_photo_edit', a1, 'bed', ''), /不是你传的/);
  await no(rpc('des2', 'home_photos_submit', J({ id: s1.id }), J([await up('des2', 5)])), /不是你传的/, '不能加进别人的项目');
  eq((await as('des', `DELETE FROM storage.objects WHERE bucket_id='home-photos-public' RETURNING name`)).length, 0, '公开中的文件不能直接删');
  await no(rpc('des', 'home_photo_set_edit', s1.id, J({ owner_ok: false })), /先把照片撤下/);
  eq((await rpc('des', 'home_photo_edit', a1, 'living', '')).pull, [], '没改内容不用重审'); eq((await pub()).length, 1);
  eq((await rpc('des', 'home_photo_edit', a1, 'living', '新说明')).pull, [p1.path], '改了说明要重审'); eq(await pub(), []);
  eq((await as('des', `DELETE FROM storage.objects WHERE bucket_id='home-photos-public' RETURNING name`)).length, 2, '拿下来以后文件也能清掉');
  const again = async () => { for (const f of [p1.path, small(p1.path)]) await put('boss', 'home-photos-public', f); await rpc('boss', 'home_photos_review', [a1], true, ''); };
  await again(); eq((await rpc('boss', 'home_photo_edit', a1, 'living', '老板改的')).pull, []); eq((await pub())[0].photos[0].note, '老板改的', '老板改不用再审');
  eq((await rpc('des', 'home_photo_set_edit', s1.id, J({ name: '新名字' }))).pull, [p1.path]); eq(await pub(), []); await as('des', `DELETE FROM storage.objects WHERE bucket_id='home-photos-public'`); await again();
  // 撤下、再送、删除
  await no(rpc('des', 'home_photos_do', 'del', [a1]), /先撤下/); eq((await rpc('des', 'home_photos_do', 'off', [a1])).pull, [p1.path]); eq(await pub(), [], '撤下后马上看不到');
  await no(put('boss', 'home-photos-public', small(p1.path)).then(() => as('boss', `DELETE FROM storage.objects WHERE false`)), RLS, '撤下的不能再放进公开区');
  await as('des', `DELETE FROM storage.objects WHERE bucket_id='home-photos-public'`);
  await rpc('des', 'home_photos_do', 'send', [a1, a2]); eq((await mine('des'))[0].photos.map(p => p.status), ['pending', 'pending']);
  await rpc('des', 'home_photo_order', s1.id, [a2, a1]); eq(await ids('des'), [a2, a1], '顺序');
  eq((await as('des', `DELETE FROM storage.objects WHERE bucket_id='home-photos' RETURNING name`)).length, 0, '还登记着的原图不能删');
  eq((await rpc('des', 'home_photos_do', 'del', [a1, a2])).trash.length, 2); eq((await mine('des')).length, 0); eq((await as('des', `DELETE FROM storage.objects WHERE bucket_id='home-photos' RETURNING name`)).length, 4);
  // 效果图不用屋主同意；项目先后只有老板能排
  const r1 = await rpc('sup', 'home_photos_submit', J({ ...SET, kind: 'render', owner_ok: false }), J([await up('sup', 6)])), r2 = await rpc('staff', 'home_photos_submit', J(SET), J([await up('staff', 7)]));
  await no(rpc('des', 'home_photo_set_order', [r1.id, r2.id]), /只有老板/); await rpc('boss', 'home_photo_set_order', [r1.id, r2.id]); eq((await mine('boss')).map(s => s.id), [r1.id, r2.id]);
  await no(rpc('sup', 'home_photo_set_edit', r1.id, J({ kind: 'home' })), /屋主同意/, '不能把效果图偷偷改成实景');
  await no(rpc('des', 'home_photos_submit', J(SET), J([])), /1 到 20/);
  await db.query(`UPDATE profiles SET active=false WHERE id=$1`, [ID.sup]); await no(rpc('sup', 'home_photos_do', 'off', [(await ids('boss'))[0]]), /请用员工/, '停用后不能再动');
  console.log(`home photos db: ${n} checks passed`);
}

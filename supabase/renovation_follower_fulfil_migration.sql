-- 整装跟单员：① 看得到每期「已收 / 收了一部分 / 未收」，不给金额 ② 可以登记下单和施工排期。
-- 成交价、收款金额、合同照旧不给看。定制项仍要业主先签名才能下单。可以重复执行。
BEGIN;

CREATE OR REPLACE FUNCTION public._reno_is_follower(p_project uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT EXISTS(SELECT 1 FROM renovation_site_supervisors s JOIN profiles u ON u.id=s.profile_id
  WHERE s.project_id=p_project AND s.profile_id=auth.uid() AND s.active AND s.kind='internal' AND s.duty='follow' AND u.active IS NOT FALSE);
$$;

-- 只回状态。期数名称里万一写了金额也抹掉。
CREATE OR REPLACE FUNCTION public._reno_follow_payments(p_project uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT coalesce(jsonb_agg(jsonb_build_object('number',(x->>'number')::int,'is_addition',coalesce((x->>'is_addition')::boolean,false),
  'name',btrim(regexp_replace(coalesce(x->>'name',''),'(RM|MYR|SGD|S\$|¥|￥|\$)\s*[0-9][0-9,.]*|[0-9][0-9,]*\.[0-9]{2}\M|[0-9]{1,3}(,[0-9]{3})+|[0-9]{4,}','','gi')),
  'state',CASE WHEN (x->>'balance')::numeric<=0 THEN 'paid' WHEN (x->>'pending')::numeric>0 THEN 'review' WHEN (x->>'paid')::numeric>0 THEN 'partial' ELSE 'unpaid' END)
  ORDER BY (x->>'number')::int),'[]'::jsonb)
 FROM jsonb_array_elements(_reno_installment_view(p_project)) x
 WHERE NOT coalesce((x->>'cancelled')::boolean,false) AND NOT coalesce((x->>'pending_signature')::boolean,false) AND (x->>'amount')::numeric>0;
$$;
REVOKE ALL ON FUNCTION public._reno_is_follower(uuid),public._reno_follow_payments(uuid) FROM PUBLIC,anon,authenticated;

-- 照线上现版改两个函数，只换认得出的那几句；对不上就停，不硬改
DO $patch$
DECLARE d text;a text;b text;
BEGIN
 d:=pg_get_functiondef('public._reno_site_payload(uuid,uuid)'::regprocedure);
 IF position('_reno_follow_payments' IN d)=0 THEN
  a:=$a$'todos',_reno_project_todos(p.id)$a$;
  IF position(a IN d)=0 THEN RAISE EXCEPTION '工地资料函数跟预期不同，请先核对'; END IF;
  EXECUTE replace(d,a,a||$b$,'payments',_reno_follow_payments(p.id)$b$);
 END IF;
 d:=pg_get_functiondef('public.renovation_fulfillment_command(uuid,integer,text,jsonb)'::regprocedure);
 IF position('_reno_is_follower' IN d)=0 THEN
  a:=$a$IF p.id IS NULL OR NOT _reno_access(p.store_id,p.created_by) THEN$a$;b:=$b$ RETURN to_jsonb(p);$b$;
  IF position(a IN d)=0 OR position(b IN d)=0 THEN RAISE EXCEPTION '履约登记函数跟预期不同，请先核对'; END IF;
  d:=replace(d,a,$a$IF p.id IS NULL OR NOT (_reno_access(p.store_id,p.created_by) OR (p_action IN ('place_order','schedule') AND _reno_is_follower(p.id))) THEN$a$);
  -- 跟单员做完只回编号，不回整份项目（里面有成交价）
  d:=replace(d,b,$b$ RETURN CASE WHEN _reno_access(p.store_id,p.created_by) THEN to_jsonb(p) ELSE jsonb_build_object('id',p.id,'revision',p.revision) END;$b$);
  EXECUTE d;
 END IF;
END $patch$;

CREATE OR REPLACE FUNCTION public.renovation_follow_fulfil(p_project uuid,p_action text,p_data jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE v_rev integer;v_sup uuid;
BEGIN
 IF auth.uid() IS NULL OR NOT _reno_is_follower(p_project) THEN RAISE EXCEPTION '你不是这个项目的跟单员'; END IF;
 IF p_action IS NULL OR p_action NOT IN ('place_order','schedule') THEN RAISE EXCEPTION '不支持的操作'; END IF;
 SELECT revision INTO v_rev FROM renovation_projects WHERE id=p_project FOR UPDATE;
 PERFORM renovation_fulfillment_command(p_project,v_rev,p_action,p_data);
 SELECT id INTO v_sup FROM renovation_site_supervisors WHERE project_id=p_project AND profile_id=auth.uid() AND active AND duty='follow';
 RETURN jsonb_build_object('ok',true,'site',_reno_site_payload(p_project,v_sup));
END $$;
REVOKE ALL ON FUNCTION public.renovation_follow_fulfil(uuid,text,jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.renovation_follow_fulfil(uuid,text,jsonb) TO authenticated;
COMMIT;
NOTIFY pgrst, 'reload schema';

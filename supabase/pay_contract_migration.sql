-- 付款合同：跟供应商 / 师傅谈好的总价（例：油漆 · 阿明师傅 · RM 12,500），分几期请款
-- 每次请款挂到一条合同上，系统自动算 已付 / 已申请待付 / 还剩；超出总价要写原因（不卡提交）。
-- 店员、监理都能录（草稿，待店长确认）；店长及以上录的直接算确认；确认后的总价只有店长能改，改动记在 renovation_audit。
BEGIN;

CREATE TABLE IF NOT EXISTS public.renovation_pay_contracts (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 project_id uuid NOT NULL REFERENCES public.renovation_projects(id),
 store_id uuid NOT NULL REFERENCES public.stores(id),
 item text NOT NULL CHECK(length(btrim(item)) BETWEEN 1 AND 60),
 payee text NOT NULL CHECK(length(btrim(payee)) BETWEEN 1 AND 120),
 category text NOT NULL CHECK(category IN ('material','labour','subcontract','transport','misc','commission')),
 total numeric(14,2) NOT NULL CHECK(total>0 AND total<=10000000),
 note text NOT NULL DEFAULT '' CHECK(length(note)<=300),
 status text NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','confirmed','void')),
 created_by uuid NOT NULL REFERENCES public.profiles(id),
 created_at timestamptz NOT NULL DEFAULT now(),
 confirmed_by uuid REFERENCES public.profiles(id), confirmed_at timestamptz,
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS renovation_pay_contracts_project ON public.renovation_pay_contracts(project_id);
ALTER TABLE public.renovation_pay_contracts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.renovation_pay_contracts FROM anon,authenticated;

ALTER TABLE public.renovation_expenses ADD COLUMN IF NOT EXISTS contract_id uuid REFERENCES public.renovation_pay_contracts(id);
ALTER TABLE public.renovation_expenses ADD COLUMN IF NOT EXISTS over_reason text CHECK(over_reason IS NULL OR length(over_reason)<=300);
CREATE INDEX IF NOT EXISTS renovation_expenses_contract ON public.renovation_expenses(contract_id) WHERE contract_id IS NOT NULL;

-- 请款改到别的项目时，原来挂的付款合同自动脱钩
CREATE OR REPLACE FUNCTION public._expense_contract_unlink() RETURNS trigger LANGUAGE plpgsql SET search_path=public,pg_temp AS $$
BEGIN
 IF NEW.project_id IS DISTINCT FROM OLD.project_id THEN NEW.contract_id:=NULL; NEW.over_reason:=NULL; END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS expense_contract_unlink ON public.renovation_expenses;
CREATE TRIGGER expense_contract_unlink BEFORE UPDATE OF project_id ON public.renovation_expenses FOR EACH ROW EXECUTE FUNCTION public._expense_contract_unlink();

-- 一条合同的数字：已付、已申请还没付（待批 + 待付）、每一期
CREATE OR REPLACE FUNCTION public._pay_contract_json(p_id uuid) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT jsonb_build_object('id',c.id,'project_id',c.project_id,'item',c.item,'payee',c.payee,'category',c.category,'total',c.total,'note',c.note,'status',c.status,
  'creator',coalesce(nullif(pc.name,''),''),'confirmer',coalesce(nullif(pf.name,''),''),'confirmed_at',c.confirmed_at,
  'paid',coalesce((SELECT sum(e.amount) FROM renovation_expenses e WHERE e.contract_id=c.id AND e.status='paid'),0),
  'pending',coalesce((SELECT sum(e.amount) FROM renovation_expenses e WHERE e.contract_id=c.id AND e.status IN ('pending','approved')),0),
  'rows',coalesce((SELECT jsonb_agg(jsonb_build_object('id',e.id,'amount',e.amount,'status',e.status,'spent_on',e.spent_on,'paid_on',e.paid_on,'over_reason',e.over_reason) ORDER BY e.created_at)
    FROM renovation_expenses e WHERE e.contract_id=c.id AND e.status IN ('pending','approved','paid')),'[]'::jsonb))
 FROM renovation_pay_contracts c LEFT JOIN profiles pc ON pc.id=c.created_by LEFT JOIN profiles pf ON pf.id=c.confirmed_by WHERE c.id=p_id;
$$;
REVOKE ALL ON FUNCTION public._pay_contract_json(uuid) FROM PUBLIC,anon,authenticated;

-- 项目的付款合同列表（作废的不列）；店长 / 财务还拿到没挂合同的请款，用来补挂
CREATE OR REPLACE FUNCTION public.pay_contract_list(p_project uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE p renovation_projects%ROWTYPE; v_mgr boolean;
BEGIN
 SELECT * INTO p FROM renovation_projects WHERE id=p_project;
 IF p.id IS NULL OR NOT public._expense_project_ok(p.id) THEN RAISE EXCEPTION '你没有这个项目的权限' USING ERRCODE='42501'; END IF;
 v_mgr:=public._expense_manager(p.store_id) OR public._is_finance();
 RETURN jsonb_build_object('can_manage',v_mgr,
  'contracts',coalesce((SELECT jsonb_agg(public._pay_contract_json(c.id) ORDER BY c.created_at) FROM renovation_pay_contracts c WHERE c.project_id=p.id AND c.status<>'void'),'[]'::jsonb),
  'unlinked',CASE WHEN v_mgr THEN coalesce((SELECT jsonb_agg(jsonb_build_object('id',e.id,'payee',e.payee,'amount',e.amount,'status',e.status,'spent_on',e.spent_on,'category',e.category,'note',e.note) ORDER BY e.spent_on DESC)
    FROM renovation_expenses e WHERE e.project_id=p.id AND e.contract_id IS NULL AND e.status IN ('pending','approved','paid')),'[]'::jsonb) ELSE '[]'::jsonb END);
END $$;
REVOKE ALL ON FUNCTION public.pay_contract_list(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.pay_contract_list(uuid) TO authenticated;

-- 新建 / 修改。p_data: id(改时), project_id(新建时), item, payee, category, total, note
CREATE OR REPLACE FUNCTION public.pay_contract_save(p_data jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE c renovation_pay_contracts%ROWTYPE; p renovation_projects%ROWTYPE; v_mgr boolean; v_total numeric; v_cat text:=p_data->>'category';
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION '请先登录' USING ERRCODE='42501'; END IF;
 IF coalesce(p_data->>'id','')<>'' THEN
  SELECT * INTO c FROM renovation_pay_contracts WHERE id=(p_data->>'id')::uuid FOR UPDATE;
  IF c.id IS NULL OR c.status='void' THEN RAISE EXCEPTION '这条付款合同不存在或已作废'; END IF;
  SELECT * INTO p FROM renovation_projects WHERE id=c.project_id;
 ELSE
  SELECT * INTO p FROM renovation_projects WHERE id=nullif(p_data->>'project_id','')::uuid;
 END IF;
 IF p.id IS NULL OR NOT public._expense_project_ok(p.id) THEN RAISE EXCEPTION '你没有这个项目的权限，或合同还没确认' USING ERRCODE='42501'; END IF;
 v_mgr:=public._expense_manager(p.store_id);
 v_total:=round(nullif(regexp_replace(coalesce(p_data->>'total',''),'[,\s]','','g'),'')::numeric,2);
 IF v_total IS NULL OR v_total<=0 THEN RAISE EXCEPTION '请填谈好的总价'; END IF;
 IF v_cat IS NULL OR v_cat NOT IN ('material','labour','subcontract','transport','misc','commission') THEN RAISE EXCEPTION '请选类别'; END IF;
 IF btrim(coalesce(p_data->>'item',''))='' THEN RAISE EXCEPTION '请写做什么（例：油漆）'; END IF;
 IF btrim(coalesce(p_data->>'payee',''))='' THEN RAISE EXCEPTION '请写付给谁'; END IF;
 IF c.id IS NULL THEN
  INSERT INTO renovation_pay_contracts(project_id,store_id,item,payee,category,total,note,status,created_by,confirmed_by,confirmed_at)
  VALUES(p.id,p.store_id,left(btrim(p_data->>'item'),60),left(btrim(p_data->>'payee'),120),v_cat,v_total,left(btrim(coalesce(p_data->>'note','')),300),
   CASE WHEN v_mgr THEN 'confirmed' ELSE 'draft' END,auth.uid(),CASE WHEN v_mgr THEN auth.uid() END,CASE WHEN v_mgr THEN now() END)
  RETURNING * INTO c;
  INSERT INTO renovation_audit(project_id,actor,action,payload) VALUES(p.id,auth.uid(),'pay_contract_create',jsonb_build_object('id',c.id,'item',c.item,'payee',c.payee,'total',c.total));
 ELSE
  IF c.status='confirmed' AND NOT v_mgr THEN RAISE EXCEPTION '店长确认过的付款合同只有店长能改'; END IF;
  IF c.status='draft' AND NOT v_mgr AND c.created_by<>auth.uid() THEN RAISE EXCEPTION '只有录入的人或店长能改这条草稿'; END IF;
  INSERT INTO renovation_audit(project_id,actor,action,payload) VALUES(p.id,auth.uid(),'pay_contract_edit',
   jsonb_build_object('id',c.id,'old',jsonb_build_object('item',c.item,'payee',c.payee,'category',c.category,'total',c.total),
    'new',jsonb_build_object('item',btrim(p_data->>'item'),'payee',btrim(p_data->>'payee'),'category',v_cat,'total',v_total)));
  UPDATE renovation_pay_contracts SET item=left(btrim(p_data->>'item'),60),payee=left(btrim(p_data->>'payee'),120),category=v_cat,total=v_total,
   note=left(btrim(coalesce(p_data->>'note','')),300),updated_at=now() WHERE id=c.id RETURNING * INTO c;
 END IF;
 RETURN public._pay_contract_json(c.id);
END $$;
REVOKE ALL ON FUNCTION public.pay_contract_save(jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.pay_contract_save(jsonb) TO authenticated;

-- 店长确认 / 作废（作废前要先把挂着的请款移走）
CREATE OR REPLACE FUNCTION public.pay_contract_act(p_id uuid,p_act text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE c renovation_pay_contracts%ROWTYPE;
BEGIN
 SELECT * INTO c FROM renovation_pay_contracts WHERE id=p_id FOR UPDATE;
 IF c.id IS NULL OR c.status='void' THEN RAISE EXCEPTION '这条付款合同不存在或已作废'; END IF;
 IF NOT public._expense_manager(c.store_id) THEN RAISE EXCEPTION '只有店长及以上能确认或作废付款合同' USING ERRCODE='42501'; END IF;
 IF p_act='confirm' THEN
  UPDATE renovation_pay_contracts SET status='confirmed',confirmed_by=auth.uid(),confirmed_at=now(),updated_at=now() WHERE id=c.id;
 ELSIF p_act='void' THEN
  IF EXISTS(SELECT 1 FROM renovation_expenses e WHERE e.contract_id=c.id AND e.status IN ('pending','approved','paid')) THEN RAISE EXCEPTION '这条合同下还有请款，先把请款改挂到别的合同再作废'; END IF;
  UPDATE renovation_pay_contracts SET status='void',updated_at=now() WHERE id=c.id;
 ELSE RAISE EXCEPTION '操作不对'; END IF;
 INSERT INTO renovation_audit(project_id,actor,action,payload) VALUES(c.project_id,auth.uid(),'pay_contract_'||p_act,jsonb_build_object('id',c.id,'item',c.item,'total',c.total));
 RETURN public._pay_contract_json(c.id);
END $$;
REVOKE ALL ON FUNCTION public.pay_contract_act(uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.pay_contract_act(uuid,text) TO authenticated;

-- 把一笔请款挂到付款合同（p_contract 为空 = 取消挂）。超出总价必须写原因，但不拦。
-- 能挂的人：请款人本人（还没付的），或这家店的店长 / 财务（补挂旧账）。
CREATE OR REPLACE FUNCTION public.pay_contract_link(p_expense uuid,p_contract uuid,p_reason text DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE e renovation_expenses%ROWTYPE; c renovation_pay_contracts%ROWTYPE; v_used numeric; v_reason text:=nullif(left(btrim(coalesce(p_reason,'')),300),'');
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION '请先登录' USING ERRCODE='42501'; END IF;
 SELECT * INTO e FROM renovation_expenses WHERE id=p_expense FOR UPDATE;
 IF e.id IS NULL OR e.project_id IS NULL THEN RAISE EXCEPTION '只有整装单的请款能挂付款合同'; END IF;
 IF e.status NOT IN ('pending','approved','paid') THEN RAISE EXCEPTION '这笔请款已退回或作废'; END IF;
 IF NOT (public._expense_manager(e.store_id) OR public._is_finance() OR (e.created_by=auth.uid() AND e.status<>'paid')) THEN RAISE EXCEPTION '你不能改这笔请款挂哪条合同' USING ERRCODE='42501'; END IF;
 IF p_contract IS NULL THEN
  UPDATE renovation_expenses SET contract_id=NULL,over_reason=NULL WHERE id=e.id;
  RETURN jsonb_build_object('ok',true);
 END IF;
 SELECT * INTO c FROM renovation_pay_contracts WHERE id=p_contract FOR UPDATE;
 IF c.id IS NULL OR c.status='void' OR c.project_id<>e.project_id THEN RAISE EXCEPTION '付款合同不属于这一单，或已作废'; END IF;
 SELECT coalesce(sum(x.amount),0)+e.amount INTO v_used FROM renovation_expenses x
  WHERE x.contract_id=c.id AND x.id<>e.id AND x.status IN ('pending','approved','paid');
 IF v_used>c.total+0.004 AND v_reason IS NULL THEN RAISE EXCEPTION '超出谈好的总价 RM %，请写超出原因',to_char(v_used-c.total,'FM999,999,990.00'); END IF;
 UPDATE renovation_expenses SET contract_id=c.id,over_reason=CASE WHEN v_used>c.total+0.004 THEN v_reason END WHERE id=e.id;
 INSERT INTO renovation_audit(project_id,actor,action,payload) VALUES(e.project_id,auth.uid(),'pay_contract_link',jsonb_build_object('expense',e.id,'contract',c.id,'amount',e.amount,'over',v_used>c.total+0.004,'reason',v_reason));
 RETURN public._pay_contract_json(c.id);
END $$;
REVOKE ALL ON FUNCTION public.pay_contract_link(uuid,uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.pay_contract_link(uuid,uuid,text) TO authenticated;

-- 批量取几条合同的数字（审批 / 付款列表里用）：只返回自己看得到的
CREATE OR REPLACE FUNCTION public.pay_contract_brief(p_ids uuid[]) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT coalesce(jsonb_object_agg(c.id,public._pay_contract_json(c.id)),'{}'::jsonb)
 FROM renovation_pay_contracts c
 WHERE c.id=ANY(p_ids[1:200]) AND (public._expense_project_ok(c.project_id) OR public._expense_manager(c.store_id) OR public._is_finance()
  OR EXISTS(SELECT 1 FROM renovation_expenses e WHERE e.contract_id=c.id AND e.created_by=auth.uid()));
$$;
REVOKE ALL ON FUNCTION public.pay_contract_brief(uuid[]) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.pay_contract_brief(uuid[]) TO authenticated;

COMMIT;

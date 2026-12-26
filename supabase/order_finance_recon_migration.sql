-- order_finance_recon_migration.sql  (2026-12-26，用户确认)
-- 商品开单的收款进财务「收款对账」，和整装一样要财务核对；订单后来的变动自动同步给财务。
--   收款：任何地方记的收款（店长登记、开单时收首期、HitPay）都由触发器送进待对账。一笔钱抵两期的合并成一笔，才对得上银行流水。
--   退单 / 改低金额 / 删单：已收的钱超过应收，自动多一条「待处理退款」，财务填实际退了多少；不退的要写原因。订单恢复了就自动撤回。
--   改分期、改金额、补录、换客户、换门店、关闭、删收款：收过钱的单都记进「订单变动」，写明改前改后和谁改的。
-- 对账只是多一道核对，不影响收款计入、派工厂、发货。上线以前的旧收款不补进来。
-- 依赖：renovation_payment_reconcile、finance_boot、finance_notify_gaps、sales_summary、order_record_payment_actual 各迁移。可重复运行。
-- 运行：Supabase SQL Editor → 粘贴全部 → Run
BEGIN;

CREATE TABLE IF NOT EXISTS public.order_finance_items (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 order_id uuid REFERENCES public.orders(id) ON DELETE SET NULL,
 order_no text NOT NULL DEFAULT '', customer_name text NOT NULL DEFAULT '', store_id uuid, currency text NOT NULL DEFAULT 'MYR',
 kind text NOT NULL CHECK (kind IN ('receipt','refund')),
 amount numeric NOT NULL, method text, paid_on date NOT NULL, reference text, note text NOT NULL DEFAULT '',
 payment_ids uuid[] NOT NULL DEFAULT '{}', seqs integer[] NOT NULL DEFAULT '{}', verified boolean NOT NULL DEFAULT true,
 txid bigint NOT NULL DEFAULT txid_current(), created_by uuid, created_at timestamptz NOT NULL DEFAULT now(), voided_at timestamptz,
 reconcile_status text CHECK (reconcile_status IN ('ok','problem')), reconcile_note text NOT NULL DEFAULT '', reconciled_by uuid, reconciled_at timestamptz);
CREATE UNIQUE INDEX IF NOT EXISTS order_finance_items_tx ON public.order_finance_items(order_id, txid, coalesce(method,'')) WHERE kind = 'receipt';
CREATE INDEX IF NOT EXISTS order_finance_items_todo ON public.order_finance_items(created_at DESC) WHERE voided_at IS NULL AND reconcile_status IS DISTINCT FROM 'ok';
CREATE INDEX IF NOT EXISTS order_finance_items_pay ON public.order_finance_items USING gin(payment_ids);

CREATE TABLE IF NOT EXISTS public.order_finance_refunds (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 order_id uuid REFERENCES public.orders(id) ON DELETE SET NULL,
 order_no text NOT NULL DEFAULT '', customer_name text NOT NULL DEFAULT '', store_id uuid, currency text NOT NULL DEFAULT 'MYR',
 reason text NOT NULL CHECK (reason IN ('cancelled','overpaid','deleted')), due numeric NOT NULL,
 -- open 待处理；done 已处理；withdrawn 订单恢复了、不用退；reopened 处理过、但订单后来又启用（不退的钱重新算已收）
 status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','done','withdrawn','reopened')),
 refunded numeric NOT NULL DEFAULT 0, kept numeric NOT NULL DEFAULT 0, kept_reason text NOT NULL DEFAULT '', item_id uuid REFERENCES public.order_finance_items(id),
 created_by uuid, created_at timestamptz NOT NULL DEFAULT now(), handled_by uuid, handled_at timestamptz);
CREATE UNIQUE INDEX IF NOT EXISTS order_finance_refunds_open ON public.order_finance_refunds(order_id) WHERE status = 'open';

CREATE TABLE IF NOT EXISTS public.order_finance_changes (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 order_id uuid REFERENCES public.orders(id) ON DELETE SET NULL,
 order_no text NOT NULL DEFAULT '', customer_name text NOT NULL DEFAULT '', store_id uuid, currency text NOT NULL DEFAULT 'MYR',
 kind text NOT NULL CHECK (kind IN ('order','payment_deleted','order_deleted')), before jsonb NOT NULL, after jsonb NOT NULL,
 txid bigint NOT NULL DEFAULT txid_current(), created_by uuid, created_at timestamptz NOT NULL DEFAULT now(), seen_by uuid, seen_at timestamptz);
CREATE UNIQUE INDEX IF NOT EXISTS order_finance_changes_tx ON public.order_finance_changes(order_id, txid) WHERE kind = 'order';

-- 三张表都不给前端直接读写，只走下面的函数
ALTER TABLE public.order_finance_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_finance_refunds ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_finance_changes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.order_finance_items, public.order_finance_refunds, public.order_finance_changes FROM PUBLIC, anon, authenticated;

-- 各期金额：收过的按实收，没收的按比例 + 调整，最后一期收剩下的（和 _order_payment_quote 同一算法）
CREATE OR REPLACE FUNCTION public._order_finance_plan(o public.orders) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE s numeric[]; adj numeric[]; n int; base numeric; used numeric := 0; v numeric; r jsonb := '[]'; i int;
BEGIN
 IF jsonb_typeof(to_jsonb(o)->'pay_splits') = 'array' THEN SELECT array_agg(x::numeric ORDER BY k) INTO s FROM jsonb_array_elements_text(to_jsonb(o)->'pay_splits') WITH ORDINALITY z(x,k); END IF;
 IF s IS NULL THEN RETURN jsonb_build_array(o.amount); END IF;
 n := array_length(s,1);
 IF jsonb_typeof(o.pay_adjust) = 'array' AND jsonb_array_length(o.pay_adjust) = n THEN
  SELECT array_agg(x::numeric ORDER BY k) INTO adj FROM jsonb_array_elements_text(o.pay_adjust) WITH ORDINALITY z(x,k);
 ELSE adj := array_fill(0::numeric, ARRAY[n]); END IF;
 base := o.amount - (SELECT sum(x) FROM unnest(adj) x);
 FOR i IN 1..n LOOP
  SELECT p.amount INTO v FROM order_payments p WHERE p.order_id = o.id AND p.seq = i;
  IF v IS NULL THEN v := CASE WHEN i = n THEN o.amount - used ELSE round(base*s[i]/100,2) + adj[i] END; END IF;
  used := used + v; r := r || to_jsonb(round(v,2));
 END LOOP;
 RETURN r;
END $$;

CREATE OR REPLACE FUNCTION public._order_finance_snap(o public.orders) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
 SELECT jsonb_build_object('status', o.status, 'amount', round(o.amount,2), 'currency', upper(coalesce(nullif(o.currency,''),'MYR')),
  'plan', _order_finance_plan(o), 'stages', CASE WHEN jsonb_typeof(o.pay_stages) = 'array' THEN o.pay_stages ELSE '[]'::jsonb END,
  'customer', coalesce((SELECT name FROM customers WHERE id = o.customer_id),''), 'store', coalesce((SELECT name FROM stores WHERE id = o.store_id),''));
$$;

-- 已收 − 已退 − 不退 − 应收 > 0，就要财务处理。退单的应收是 0。
CREATE OR REPLACE FUNCTION public._order_finance_refund_sync(p_order uuid, p_legacy_paid numeric DEFAULT NULL) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE o orders%ROWTYPE; got numeric; v_due numeric;
BEGIN
 SELECT * INTO o FROM orders WHERE id = p_order; IF NOT FOUND THEN RETURN; END IF;
 -- 老订单只标了「已付清」、没有逐笔记录的，按订单金额算已收
 SELECT coalesce(sum(amount), CASE WHEN o.payment_status = 'paid' THEN p_legacy_paid END, 0) INTO got FROM order_payments WHERE order_id = p_order;
 v_due := got - coalesce((SELECT sum(amount) FROM order_finance_items WHERE order_id = p_order AND kind = 'refund' AND voided_at IS NULL),0)
  - coalesce((SELECT sum(kept) FROM order_finance_refunds WHERE order_id = p_order AND status = 'done'),0)
  - CASE WHEN o.status = 'cancelled' THEN 0 ELSE o.amount END;
 IF v_due >= 0.01 THEN
  INSERT INTO order_finance_refunds(order_id, order_no, customer_name, store_id, currency, reason, due, created_by)
  VALUES (o.id, coalesce(o.order_no,''), coalesce((SELECT name FROM customers WHERE id = o.customer_id),''), o.store_id, upper(coalesce(nullif(o.currency,''),'MYR')),
   CASE WHEN o.status = 'cancelled' THEN 'cancelled' ELSE 'overpaid' END, v_due, auth.uid())
  ON CONFLICT (order_id) WHERE status = 'open' DO UPDATE SET due = EXCLUDED.due, reason = EXCLUDED.reason, currency = EXCLUDED.currency;
 ELSE
  UPDATE order_finance_refunds SET status = 'withdrawn', handled_at = now() WHERE order_id = p_order AND status = 'open';
 END IF;
END $$;

-- 收款记录 → 待对账
CREATE OR REPLACE FUNCTION public._order_finance_on_payment() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE o orders%ROWTYPE; it order_finance_items%ROWTYPE; v_day date; v_ok boolean; amt numeric; ids uuid[]; sq int[]; what text := '';
BEGIN
 IF TG_OP = 'INSERT' THEN
  SELECT * INTO o FROM orders WHERE id = NEW.order_id;
  v_day := (coalesce(NEW.paid_at, now()) AT TIME ZONE 'Asia/Kuala_Lumpur')::date;
  v_ok := coalesce(NEW.method,'') <> 'cash' OR NEW.verified_at IS NOT NULL;
  INSERT INTO order_finance_items(order_id, order_no, customer_name, store_id, currency, kind, amount, method, paid_on, reference, payment_ids, seqs, verified, created_by)
  VALUES (o.id, coalesce(o.order_no,''), coalesce((SELECT name FROM customers WHERE id = o.customer_id),''), o.store_id, upper(coalesce(nullif(o.currency,''),'MYR')),
   'receipt', NEW.amount, NEW.method, v_day, NEW.reference, ARRAY[NEW.id], ARRAY[NEW.seq], v_ok, NEW.recorded_by)
  ON CONFLICT (order_id, txid, coalesce(method,'')) WHERE kind = 'receipt' DO UPDATE SET amount = order_finance_items.amount + EXCLUDED.amount,
   payment_ids = order_finance_items.payment_ids || EXCLUDED.payment_ids, seqs = order_finance_items.seqs || EXCLUDED.seqs, verified = order_finance_items.verified AND EXCLUDED.verified;
  PERFORM _order_finance_refund_sync(NEW.order_id);
  RETURN NULL;
 END IF;

 SELECT * INTO it FROM order_finance_items WHERE payment_ids @> ARRAY[OLD.id] AND kind = 'receipt' AND voided_at IS NULL FOR UPDATE;
 SELECT * INTO o FROM orders WHERE id = OLD.order_id;
 IF TG_OP = 'DELETE' THEN
  IF o.id IS NULL THEN RETURN NULL; END IF; -- 整张单被删：钱确实收过，待对账的保留；删单另外有记录
  IF it.id IS NOT NULL THEN
   UPDATE order_finance_items SET amount = amount - OLD.amount, payment_ids = array_remove(payment_ids, OLD.id), seqs = array_remove(seqs, OLD.seq),
    voided_at = CASE WHEN array_length(payment_ids,1) = 1 THEN now() END WHERE id = it.id;
  END IF;
  -- 开单没成功、系统自己撤回的不算变动
  IF it.reconcile_status IS NOT NULL OR o.created_at < now() - interval '10 minutes' THEN
   INSERT INTO order_finance_changes(order_id, order_no, customer_name, store_id, currency, kind, before, after, created_by)
   VALUES (o.id, coalesce(o.order_no,''), coalesce((SELECT name FROM customers WHERE id = o.customer_id),''), o.store_id, upper(coalesce(nullif(o.currency,''),'MYR')), 'payment_deleted',
    jsonb_build_object('amount', OLD.amount, 'seq', OLD.seq, 'method', OLD.method, 'reconciled', coalesce(it.reconcile_status = 'ok', false)), '{}', auth.uid());
  END IF;
  PERFORM _order_finance_refund_sync(OLD.order_id);
  RETURN NULL;
 END IF;

 IF it.id IS NOT NULL THEN
  SELECT sum(p.amount), bool_and(coalesce(p.method,'') <> 'cash' OR p.verified_at IS NOT NULL) INTO amt, v_ok FROM order_payments p WHERE p.id = ANY(it.payment_ids);
  v_day := (coalesce(NEW.paid_at, now()) AT TIME ZONE 'Asia/Kuala_Lumpur')::date;
  IF amt IS DISTINCT FROM it.amount THEN what := what || '，金额 ' || to_char(it.amount,'FM999,999,990.00') || ' → ' || to_char(amt,'FM999,999,990.00'); END IF;
  IF NEW.method IS DISTINCT FROM OLD.method THEN what := what || '，付款方式改了'; END IF;
  IF NEW.paid_at IS DISTINCT FROM OLD.paid_at AND v_day <> it.paid_on THEN what := what || '，日期 ' || it.paid_on || ' → ' || v_day; END IF;
  UPDATE order_finance_items SET amount = amt, verified = v_ok, method = NEW.method, reference = NEW.reference,
   paid_on = CASE WHEN NEW.paid_at IS DISTINCT FROM OLD.paid_at THEN v_day ELSE paid_on END,
   -- 对过账的收款又被改：退回待对账
   reconcile_status = CASE WHEN what <> '' AND it.reconcile_status = 'ok' THEN 'problem' ELSE reconcile_status END,
   reconcile_note = CASE WHEN what <> '' AND it.reconcile_status = 'ok' THEN '对账后这笔收款被改过：' || substr(what,2) ELSE reconcile_note END WHERE id = it.id;
 END IF;
 PERFORM _order_finance_refund_sync(NEW.order_id);
 RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS order_finance_on_payment ON public.order_payments;
CREATE TRIGGER order_finance_on_payment AFTER INSERT OR UPDATE OR DELETE ON public.order_payments FOR EACH ROW EXECUTE FUNCTION public._order_finance_on_payment();

-- 订单变动 → 财务（只管收过钱的单）
CREATE OR REPLACE FUNCTION public._order_finance_on_order() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE b jsonb; a jsonb; got numeric;
BEGIN
 IF NOT EXISTS (SELECT 1 FROM order_payments WHERE order_id = OLD.id) AND OLD.payment_status IS DISTINCT FROM 'paid' THEN RETURN coalesce(NEW, OLD); END IF;
 b := _order_finance_snap(OLD);
 IF TG_OP = 'DELETE' THEN
  SELECT coalesce(sum(amount), CASE WHEN OLD.payment_status = 'paid' THEN OLD.amount END, 0) INTO got FROM order_payments WHERE order_id = OLD.id;
  got := got - coalesce((SELECT sum(amount) FROM order_finance_items WHERE order_id = OLD.id AND kind = 'refund' AND voided_at IS NULL),0)
   - coalesce((SELECT sum(kept) FROM order_finance_refunds WHERE order_id = OLD.id AND status = 'done'),0);
  UPDATE order_finance_refunds SET status = 'withdrawn', handled_at = now() WHERE order_id = OLD.id AND status = 'open';
  IF got >= 0.01 THEN
   INSERT INTO order_finance_refunds(order_no, customer_name, store_id, currency, reason, due, created_by)
   VALUES (coalesce(OLD.order_no,''), b->>'customer', OLD.store_id, b->>'currency', 'deleted', got, auth.uid());
  END IF;
  INSERT INTO order_finance_changes(order_no, customer_name, store_id, currency, kind, before, after, created_by)
  VALUES (coalesce(OLD.order_no,''), b->>'customer', OLD.store_id, b->>'currency', 'order_deleted', b, '{}', auth.uid());
  RETURN OLD;
 END IF;

 a := _order_finance_snap(NEW);
 -- 平常的进度（生产、发货、安装…）财务不用看，只看退单、关闭、转草稿和从这些状态恢复
 IF NOT (OLD.status IN ('cancelled','closed','draft') OR NEW.status IN ('cancelled','closed','draft')) THEN b := b - 'status'; a := a - 'status'; END IF;
 -- 收款时少付 / 多付自动调整后面各期，是收款本身的一部分，不另外算变动
 IF b - 'plan' - 'stages' = a - 'plan' - 'stages' AND EXISTS (SELECT 1 FROM order_finance_items WHERE order_id = NEW.id AND kind = 'receipt' AND txid = txid_current()) THEN a := b; END IF;
 IF a <> b THEN
  INSERT INTO order_finance_changes(order_id, order_no, customer_name, store_id, currency, kind, before, after, created_by)
  VALUES (NEW.id, coalesce(NEW.order_no,''), a->>'customer', NEW.store_id, a->>'currency', 'order', b, a, auth.uid())
  ON CONFLICT (order_id, txid) WHERE kind = 'order' DO UPDATE SET before = EXCLUDED.before || order_finance_changes.before, after = order_finance_changes.after || EXCLUDED.after;
 END IF;
 IF OLD.status = 'cancelled' AND NEW.status <> 'cancelled' THEN
  UPDATE order_finance_refunds SET status = 'reopened' WHERE order_id = NEW.id AND status = 'done' AND reason = 'cancelled';
 END IF;
 IF NEW.amount IS DISTINCT FROM OLD.amount OR (NEW.status = 'cancelled') <> (OLD.status = 'cancelled') THEN
  PERFORM _order_finance_refund_sync(NEW.id, OLD.amount);
 END IF;
 UPDATE order_finance_items SET currency = a->>'currency' WHERE order_id = NEW.id AND currency <> a->>'currency' AND reconcile_status IS DISTINCT FROM 'ok';
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS order_finance_on_order_update ON public.orders;
CREATE TRIGGER order_finance_on_order_update AFTER UPDATE ON public.orders FOR EACH ROW
 WHEN ((OLD.status, OLD.amount, OLD.currency, OLD.installments, OLD.pay_splits, OLD.pay_adjust, OLD.pay_stages, OLD.customer_id, OLD.store_id)
  IS DISTINCT FROM (NEW.status, NEW.amount, NEW.currency, NEW.installments, NEW.pay_splits, NEW.pay_adjust, NEW.pay_stages, NEW.customer_id, NEW.store_id))
 EXECUTE FUNCTION public._order_finance_on_order();
DROP TRIGGER IF EXISTS order_finance_on_order_delete ON public.orders;
CREATE TRIGGER order_finance_on_order_delete BEFORE DELETE ON public.orders FOR EACH ROW EXECUTE FUNCTION public._order_finance_on_order();

-- 通知（等整个动作做完才发，拿到的是最后的金额；发不出去不影响收款）
CREATE OR REPLACE FUNCTION public._push_on_order_finance() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE i order_finance_items%ROWTYPE; r order_finance_refunds%ROWTYPE;
BEGIN
 IF TG_TABLE_NAME = 'order_finance_items' THEN
  SELECT * INTO i FROM order_finance_items WHERE id = NEW.id;
  IF i.id IS NULL OR i.voided_at IS NOT NULL THEN RETURN NULL; END IF;
  IF TG_OP = 'INSERT' THEN
   PERFORM _push_send(_push_finance(), CASE WHEN i.kind = 'refund' THEN '↩️ 新退款待对账 ' ELSE '💰 新收款待对账 ' END || _push_money(i.amount, i.currency),
    concat_ws(' · ', '商品单 ' || i.order_no, nullif(i.customer_name,''), CASE i.method WHEN 'transfer' THEN '银行转账' WHEN 'ewallet' THEN '电子钱包' WHEN 'card' THEN '刷卡' WHEN 'cash' THEN '现金' WHEN 'hitpay' THEN 'HitPay' ELSE i.method END,
     to_char(i.paid_on,'MM/DD'), '参考号 ' || nullif(i.reference,''), '记录：' || nullif(_push_who(i.created_by),'')), '/portal/finance.html?tab=recon', 'ofi-' || i.id);
  ELSIF i.reconcile_status = 'problem' AND (OLD.reconcile_status IS DISTINCT FROM 'problem' OR OLD.reconcile_note <> i.reconcile_note) THEN
   PERFORM _push_send(_push_managers(i.store_id) || ARRAY[i.created_by], '❗ 收款对账有问题 ' || i.order_no || ' · ' || _push_money(i.amount, i.currency),
    concat_ws(' · ', nullif(i.customer_name,''), to_char(i.paid_on,'MM/DD'), '财务说：' || left(i.reconcile_note,100)), '/portal/staff.html', 'ofi-' || i.id);
  END IF;
 ELSE
  SELECT * INTO r FROM order_finance_refunds WHERE id = NEW.id;
  IF TG_OP = 'INSERT' AND r.status = 'open' THEN
   PERFORM _push_send(_push_finance(), '↩️ ' || CASE r.reason WHEN 'cancelled' THEN '退单' WHEN 'deleted' THEN '订单被删除' ELSE '多收了钱' END || '，待处理退款 ' || _push_money(r.due, r.currency),
    concat_ws(' · ', '商品单 ' || r.order_no, nullif(r.customer_name,''), '操作：' || nullif(_push_who(r.created_by),'')), '/portal/finance.html?tab=recon', 'ofr-' || r.id);
  ELSIF TG_OP = 'UPDATE' AND OLD.status = 'open' AND r.status = 'withdrawn' THEN
   PERFORM _push_send(_push_finance(), '✋ 先不要退款 ' || r.order_no, concat_ws(' · ', nullif(r.customer_name,''), '订单已恢复或金额已改回，原本待退 ' || _push_money(r.due, r.currency)), '/portal/finance.html?tab=recon', 'ofr-' || r.id);
  ELSIF TG_OP = 'UPDATE' AND OLD.status = 'open' AND r.status = 'done' THEN
   PERFORM _push_send(_push_managers(r.store_id) || ARRAY[r.created_by], '↩️ 财务已处理退款 ' || r.order_no,
    concat_ws(' · ', nullif(r.customer_name,''), '退 ' || _push_money(r.refunded, r.currency), CASE WHEN r.kept > 0 THEN '不退 ' || _push_money(r.kept, r.currency) || '（' || r.kept_reason || '）' END), '/portal/staff.html', 'ofr-' || r.id);
  END IF;
 END IF;
 RETURN NULL;
EXCEPTION WHEN others THEN RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS push_on_order_finance_item ON public.order_finance_items;
CREATE CONSTRAINT TRIGGER push_on_order_finance_item AFTER INSERT OR UPDATE ON public.order_finance_items DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public._push_on_order_finance();
DROP TRIGGER IF EXISTS push_on_order_finance_refund ON public.order_finance_refunds;
CREATE CONSTRAINT TRIGGER push_on_order_finance_refund AFTER INSERT OR UPDATE ON public.order_finance_refunds DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public._push_on_order_finance();

-- 财务页一次拿：待对账 / 已对账的收退款、退款处理、订单变动
CREATE OR REPLACE FUNCTION public.order_finance_recon(p_scope text DEFAULT 'todo') RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE done boolean := p_scope = 'done';
BEGIN
 IF NOT _is_finance() THEN RAISE EXCEPTION '只有财务可以对账'; END IF;
 RETURN jsonb_build_object(
  'items', coalesce((SELECT jsonb_agg(x ORDER BY x->>'created_at' DESC) FROM (SELECT jsonb_build_object('source','order','id',i.id,'order_id',i.order_id,'contract_no',i.order_no,
    'customer_name',coalesce(c.name,i.customer_name),'store_id',coalesce(o.store_id,i.store_id),'store',s.name,'currency',i.currency,'kind',i.kind,'amount',i.amount,'method',i.method,'paid_on',i.paid_on,
    'reference',i.reference,'note',i.note,'verified',i.verified,'created_by',CASE WHEN i.created_by IS NULL THEN '系统' ELSE _push_who(i.created_by) END,'created_at',i.created_at,
    'reconcile_status',i.reconcile_status,'reconcile_note',i.reconcile_note,'reconciled_at',i.reconciled_at,'seqs',i.seqs,'order_status',coalesce(o.status,'deleted'),
    'order_amount',o.amount,'order_terms',jsonb_array_length(_order_finance_plan(o)),
    'order_received',(SELECT sum(p.amount) FROM order_payments p WHERE p.order_id=o.id)) x
   FROM order_finance_items i LEFT JOIN orders o ON o.id=i.order_id LEFT JOIN customers c ON c.id=o.customer_id LEFT JOIN stores s ON s.id=coalesce(o.store_id,i.store_id)
   WHERE i.voided_at IS NULL AND CASE WHEN done THEN i.reconcile_status='ok' AND i.reconciled_at>now()-interval '60 days' ELSE i.reconcile_status IS DISTINCT FROM 'ok' END
   ORDER BY i.created_at DESC LIMIT 300) q),'[]'),
  'refunds', coalesce((SELECT jsonb_agg(x ORDER BY x->>'created_at' DESC) FROM (SELECT jsonb_build_object('id',r.id,'order_id',r.order_id,'order_no',r.order_no,'customer_name',r.customer_name,'store_id',r.store_id,'store',s.name,
    'currency',r.currency,'reason',r.reason,'due',r.due,'status',r.status,'refunded',r.refunded,'kept',r.kept,'kept_reason',r.kept_reason,'created_by',_push_who(r.created_by),'created_at',r.created_at,'handled_at',r.handled_at,'handled_by',_push_who(r.handled_by),
    'why',CASE WHEN r.reason='cancelled' THEN (SELECT l.notes FROM order_logs l WHERE l.order_id=r.order_id AND l.status='cancelled' ORDER BY l.created_at DESC LIMIT 1) END) x
   FROM order_finance_refunds r LEFT JOIN stores s ON s.id=r.store_id WHERE CASE WHEN done THEN r.status IN ('done','reopened') AND r.handled_at>now()-interval '60 days' ELSE r.status='open' END
   ORDER BY r.created_at DESC LIMIT 200) q),'[]'),
  'changes', coalesce((SELECT jsonb_agg(x ORDER BY x->>'created_at' DESC) FROM (SELECT jsonb_build_object('id',h.id,'order_no',h.order_no,'customer_name',h.customer_name,'store',s.name,'currency',h.currency,'kind',h.kind,
    'before',h.before,'after',h.after,'created_by',CASE WHEN h.created_by IS NULL THEN '系统' ELSE _push_who(h.created_by) END,'created_at',h.created_at,'seen',h.seen_at IS NOT NULL) x
   FROM order_finance_changes h LEFT JOIN stores s ON s.id=h.store_id WHERE h.before<>h.after AND (h.seen_at IS NULL OR h.created_at>now()-interval '60 days')
   ORDER BY h.created_at DESC LIMIT 200) q),'[]'));
END $$;

CREATE OR REPLACE FUNCTION public.order_finance_reconcile(p_item uuid, p_status text, p_note text DEFAULT '') RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE i order_finance_items%ROWTYPE; me profiles%ROWTYPE;
BEGIN
 IF NOT _is_finance() THEN RAISE EXCEPTION '只有财务可以对账'; END IF;
 IF p_status IS NULL OR p_status NOT IN ('ok','problem') THEN RAISE EXCEPTION '状态不对'; END IF;
 IF p_status = 'problem' AND btrim(coalesce(p_note,'')) = '' THEN RAISE EXCEPTION '请写明哪里对不上'; END IF;
 SELECT * INTO i FROM order_finance_items WHERE id = p_item FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION '找不到这笔收款'; END IF;
 IF i.voided_at IS NOT NULL THEN RAISE EXCEPTION '这笔收款已被删除，请刷新'; END IF;
 UPDATE order_finance_items SET reconcile_status = p_status, reconcile_note = left(btrim(coalesce(p_note,'')),500), reconciled_at = now(), reconciled_by = auth.uid() WHERE id = p_item;
 IF i.order_id IS NOT NULL THEN
  SELECT * INTO me FROM profiles WHERE id = auth.uid();
  INSERT INTO order_logs(order_id, status, operator_id, operator_role, operator_name, notes) VALUES (i.order_id, '', me.id, me.role, me.name,
   '财务对账 ' || to_char(i.amount,'FM999999990.00') || CASE WHEN p_status = 'ok' THEN '：无误' ELSE '：有问题，' || left(btrim(p_note),300) END);
 END IF;
END $$;

-- 财务处理退款：实际退的记成一笔退款（再去和银行流水对账），剩下的写明为什么不退
CREATE OR REPLACE FUNCTION public.order_finance_refund_act(p_refund uuid, p_due numeric, p_amount numeric, p_method text DEFAULT NULL, p_paid_on date DEFAULT NULL, p_reference text DEFAULT NULL, p_kept_reason text DEFAULT NULL) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE r order_finance_refunds%ROWTYPE; me profiles%ROWTYPE; v_item uuid; v_why text := btrim(coalesce(p_kept_reason,'')); v_ref text := nullif(btrim(left(p_reference,200)),'');
BEGIN
 IF NOT _is_finance() THEN RAISE EXCEPTION '只有财务可以处理退款'; END IF;
 SELECT * INTO r FROM order_finance_refunds WHERE id = p_refund;
 PERFORM 1 FROM orders WHERE id = r.order_id FOR UPDATE;
 SELECT * INTO r FROM order_finance_refunds WHERE id = p_refund FOR UPDATE;
 IF r.id IS NULL OR r.status <> 'open' THEN RAISE EXCEPTION '这条退款已经处理过或已撤回，请刷新'; END IF;
 IF p_due IS DISTINCT FROM r.due THEN RAISE EXCEPTION '待退金额已经变成 %，请刷新再处理', to_char(r.due,'FM999999990.00'); END IF;
 IF p_amount IS NULL OR p_amount < 0 OR p_amount > r.due OR p_amount <> round(p_amount,2) THEN RAISE EXCEPTION '退款金额要在 0 到 % 之间', to_char(r.due,'FM999999990.00'); END IF;
 IF p_amount < r.due AND v_why = '' THEN RAISE EXCEPTION '没有全部退，请写明剩下的为什么不退'; END IF;
 IF p_amount > 0 THEN
  IF p_method IS NULL OR p_method NOT IN ('transfer','cash','card','ewallet','hitpay') THEN RAISE EXCEPTION '请选退款方式'; END IF;
  IF p_paid_on IS NULL OR p_paid_on > (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date THEN RAISE EXCEPTION '退款日期不对'; END IF;
  IF v_ref IS NULL AND p_method <> 'cash' THEN RAISE EXCEPTION '请填退款参考号'; END IF;
  INSERT INTO order_finance_items(order_id, order_no, customer_name, store_id, currency, kind, amount, method, paid_on, reference, created_by)
  VALUES (r.order_id, r.order_no, r.customer_name, r.store_id, r.currency, 'refund', p_amount, p_method, p_paid_on, v_ref, auth.uid()) RETURNING id INTO v_item;
 END IF;
 UPDATE order_finance_refunds SET status = 'done', refunded = p_amount, kept = r.due - p_amount, kept_reason = CASE WHEN p_amount < r.due THEN left(v_why,300) ELSE '' END,
  item_id = v_item, handled_by = auth.uid(), handled_at = now() WHERE id = r.id;
 IF r.order_id IS NOT NULL THEN
  SELECT * INTO me FROM profiles WHERE id = auth.uid();
  INSERT INTO order_logs(order_id, status, operator_id, operator_role, operator_name, notes) VALUES (r.order_id, '', me.id, me.role, me.name,
   '财务处理退款：退 ' || to_char(p_amount,'FM999999990.00') || CASE WHEN p_amount < r.due THEN '，不退 ' || to_char(r.due - p_amount,'FM999999990.00') || '（' || left(v_why,300) || '）' ELSE '' END || coalesce('；参考号 ' || v_ref,''));
 END IF;
END $$;

CREATE OR REPLACE FUNCTION public.order_finance_changes_seen(p_ids uuid[]) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
 IF NOT _is_finance() THEN RAISE EXCEPTION '只有财务可以操作'; END IF;
 UPDATE order_finance_changes SET seen_at = now(), seen_by = auth.uid() WHERE id = ANY(p_ids) AND seen_at IS NULL;
END $$;

-- 门店在订单「付款进度」看到财务对账和退款的结果
CREATE OR REPLACE FUNCTION public.order_finance_status(p_order uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
 IF auth_user_level() < 1 OR NOT _order_visible(p_order) THEN RAISE EXCEPTION '没有权限'; END IF;
 RETURN jsonb_build_object(
  'items', coalesce((SELECT jsonb_agg(jsonb_build_object('payment_ids',payment_ids,'status',reconcile_status,'note',reconcile_note)) FROM order_finance_items WHERE order_id = p_order AND kind = 'receipt' AND voided_at IS NULL),'[]'),
  'refunds', coalesce((SELECT jsonb_agg(jsonb_build_object('status',status,'due',due,'refunded',refunded,'kept',kept,'kept_reason',kept_reason) ORDER BY created_at) FROM order_finance_refunds WHERE order_id = p_order AND status IN ('open','done')),'[]'));
END $$;

REVOKE ALL ON FUNCTION public._order_finance_plan(public.orders), public._order_finance_snap(public.orders), public._order_finance_refund_sync(uuid,numeric),
 public._order_finance_on_payment(), public._order_finance_on_order(), public._push_on_order_finance() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.order_finance_recon(text), public.order_finance_reconcile(uuid,text,text), public.order_finance_refund_act(uuid,numeric,numeric,text,date,text,text),
 public.order_finance_changes_seen(uuid[]), public.order_finance_status(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.order_finance_recon(text), public.order_finance_reconcile(uuid,text,text), public.order_finance_refund_act(uuid,numeric,numeric,text,date,text,text),
 public.order_finance_changes_seen(uuid[]), public.order_finance_status(uuid) TO authenticated;

-- 待办数字：加上商品单
CREATE OR REPLACE FUNCTION public.finance_counts()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE fin boolean := public._is_finance(); admin boolean := EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role IN ('admin', 'superadmin'));
BEGIN
 RETURN jsonb_build_object(
  -- 待批准：能批这家门店的；自己提交的不算（管理员除外）
  'approve', (SELECT count(*) FROM renovation_expenses e WHERE e.status = 'pending' AND public._expense_manager(e.store_id) AND (admin OR e.created_by <> auth.uid())),
  'pay', CASE WHEN fin THEN (SELECT count(*) FROM renovation_expenses WHERE status = 'approved') ELSE 0 END,
  'bankout', CASE WHEN fin THEN (SELECT count(*) FROM renovation_expenses WHERE status = 'paid' AND bank_status IS DISTINCT FROM 'ok') ELSE 0 END,
  'recon', CASE WHEN fin THEN (SELECT count(*) FROM renovation_payments WHERE voided_at IS NULL AND reconcile_status IS DISTINCT FROM 'ok')
   + (SELECT count(*) FROM order_finance_items WHERE voided_at IS NULL AND reconcile_status IS DISTINCT FROM 'ok') + (SELECT count(*) FROM order_finance_refunds WHERE status = 'open') ELSE 0 END,
  'stmt', CASE WHEN fin THEN public.finance_statement_status() ELSE '{}'::jsonb END,
  'unattr', CASE WHEN fin THEN public.finance_unattributed_counts() ELSE '{}'::jsonb END);
END $function$;

-- 门店月账 / 利润：扣掉退款；退单按「收了多少、退了多少」算，没退的订金照样是收入
CREATE OR REPLACE FUNCTION public.renovation_finance_overview(p_from date DEFAULT NULL::date, p_to date DEFAULT NULL::date)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
 WITH vis AS (
  SELECT s.id FROM stores s WHERE public._is_finance() OR public._expense_manager(s.id)
 ), ex AS (
  SELECT e.* FROM renovation_expenses e WHERE e.store_id IN (SELECT id FROM vis) AND e.status IN ('pending','approved','paid')
 ), proj AS (
  SELECT p.* FROM renovation_projects p WHERE p.store_id IN (SELECT id FROM vis) AND p.state<>'draft'
 ), ord AS (
  -- 普通订单：有支出的，或最近 120 天建的（取消的不算）
  SELECT o.*,upper(coalesce(nullif(to_jsonb(o)->>'currency',''),'MYR')) cur FROM orders o
  WHERE o.store_id IN (SELECT id FROM vis) AND o.status<>'cancelled'
   AND (EXISTS(SELECT 1 FROM ex WHERE ex.order_id=o.id) OR o.created_at>now()-interval '120 days')
 ), allord AS (
  SELECT o.id,o.store_id,o.amount,o.payment_status,o.created_at,upper(coalesce(nullif(to_jsonb(o)->>'currency',''),'MYR')) cur FROM orders o
  WHERE o.store_id IN (SELECT id FROM vis) AND (o.status<>'cancelled' OR EXISTS(SELECT 1 FROM order_finance_refunds f WHERE f.order_id=o.id))
 ), opay AS (
  -- 普通订单收款：有分期收款记录按记录（现金未核实也算，作废的不算）；老订单只有「已付」标记的按订单金额
  SELECT o.id order_id,o.store_id,o.cur,(pp.paid_at AT TIME ZONE 'Asia/Kuala_Lumpur')::date AS d_on,pp.amount::numeric amount
   FROM allord o JOIN order_payments pp ON pp.order_id=o.id WHERE nullif(to_jsonb(pp)->>'voided_at','') IS NULL
  UNION ALL
  SELECT o.id,o.store_id,o.cur,(o.created_at AT TIME ZONE 'Asia/Kuala_Lumpur')::date,o.amount FROM allord o
   WHERE o.payment_status='paid' AND NOT EXISTS(SELECT 1 FROM order_payments pp WHERE pp.order_id=o.id)
  UNION ALL -- 财务退给客户的钱
  SELECT o.id,o.store_id,o.cur,i.paid_on,-i.amount FROM allord o JOIN order_finance_items i ON i.order_id=o.id WHERE i.kind='refund' AND i.voided_at IS NULL
 )
 SELECT jsonb_build_object(
  'projects',coalesce((SELECT jsonb_agg(jsonb_build_object(
    'id',p.id,'store_id',p.store_id,'contract_no',p.contract_no,'customer_name',p.customer_name,'state',p.state,'currency','MYR',
    'contract',coalesce(p.current_total,0),
    'received',coalesce((SELECT sum(CASE WHEN r.kind='receipt' THEN r.amount ELSE -r.amount END) FROM renovation_payments r WHERE r.project_id=p.id AND r.voided_at IS NULL),0),
    'committed',coalesce((SELECT sum(amount) FROM ex WHERE ex.project_id=p.id AND ex.status IN ('approved','paid')),0),
    'paid',coalesce((SELECT sum(amount) FROM ex WHERE ex.project_id=p.id AND ex.status='paid'),0),
    'pending',coalesce((SELECT sum(amount) FROM ex WHERE ex.project_id=p.id AND ex.status='pending'),0),
    'work_orders',coalesce((SELECT jsonb_agg(jsonb_build_object('id',w.id,'name',w.group_name,
       'contract',coalesce((SELECT sum(round((l->>'qty')::numeric*(l->>'rate')::numeric,2)) FROM jsonb_array_elements(p.snapshot->'lines') l WHERE w.line_ids ? (l->>'id')),0),
       'committed',coalesce((SELECT sum(amount) FROM ex WHERE ex.work_order_id=w.id AND ex.status IN ('approved','paid')),0),
       'paid',coalesce((SELECT sum(amount) FROM ex WHERE ex.work_order_id=w.id AND ex.status='paid'),0)) ORDER BY w.group_name)
      FROM renovation_work_orders w WHERE w.project_id=p.id AND w.cancelled_at IS NULL),'[]'::jsonb),
    'shared',coalesce((SELECT sum(amount) FROM ex WHERE ex.project_id=p.id AND ex.work_order_id IS NULL AND ex.status IN ('approved','paid')),0)
   ) ORDER BY p.created_at DESC) FROM proj p),'[]'::jsonb),
  'orders',coalesce((SELECT jsonb_agg(jsonb_build_object(
    'id',o.id,'store_id',o.store_id,'order_no',o.order_no,'customer_name',c.name,'status',o.status,'currency',o.cur,'supplier',sp.name,
    'contract',o.amount,
    'received',coalesce((SELECT sum(amount) FROM opay WHERE opay.order_id=o.id),0),
    'committed',coalesce((SELECT sum(amount) FROM ex WHERE ex.order_id=o.id AND ex.status IN ('approved','paid')),0),
    'paid',coalesce((SELECT sum(amount) FROM ex WHERE ex.order_id=o.id AND ex.status='paid'),0),
    'pending',coalesce((SELECT sum(amount) FROM ex WHERE ex.order_id=o.id AND ex.status='pending'),0),
    'by_category',coalesce((SELECT jsonb_object_agg(category,amt) FROM (SELECT category,sum(amount) amt FROM ex WHERE ex.order_id=o.id AND ex.status IN ('approved','paid') GROUP BY category) z),'{}'::jsonb)
   ) ORDER BY o.created_at DESC) FROM ord o LEFT JOIN customers c ON c.id=o.customer_id LEFT JOIN suppliers sp ON sp.id=o.supplier_id),'[]'::jsonb),
  'months',coalesce((SELECT jsonb_agg(m ORDER BY m->>'month' DESC,m->>'store_id',m->>'currency') FROM (
    SELECT jsonb_build_object('store_id',store_id,'month',mon,'currency',cur,'income',sum(income),'reno_income',sum(reno_income),'goods_income',sum(goods_income),
      'project_cost',sum(project_cost),'order_cost',sum(order_cost),'overhead',sum(overhead)) m FROM (
     SELECT p.store_id,to_char(r.paid_on,'YYYY-MM') AS mon,'MYR' AS cur,CASE WHEN r.kind='receipt' THEN r.amount ELSE -r.amount END income,
       CASE WHEN r.kind='receipt' THEN r.amount ELSE -r.amount END reno_income,0 goods_income,0 project_cost,0 order_cost,0 overhead
      FROM renovation_payments r JOIN renovation_projects p ON p.id=r.project_id
      WHERE r.voided_at IS NULL AND p.store_id IN (SELECT id FROM vis) AND (p_from IS NULL OR r.paid_on>=p_from) AND (p_to IS NULL OR r.paid_on<=p_to)
     UNION ALL
     SELECT store_id,to_char(d_on,'YYYY-MM'),cur,amount,0,amount,0,0,0 FROM opay WHERE (p_from IS NULL OR d_on>=p_from) AND (p_to IS NULL OR d_on<=p_to)
     UNION ALL
     SELECT store_id,to_char(spent_on,'YYYY-MM'),currency,0,0,0,
       CASE WHEN project_id IS NOT NULL THEN amount ELSE 0 END,CASE WHEN order_id IS NOT NULL THEN amount ELSE 0 END,CASE WHEN project_id IS NULL AND order_id IS NULL THEN amount ELSE 0 END
      FROM ex WHERE status IN ('approved','paid') AND (p_from IS NULL OR spent_on>=p_from) AND (p_to IS NULL OR spent_on<=p_to)
    ) t GROUP BY store_id,mon,cur) q),'[]'::jsonb));
$function$;

-- 首页业绩的已收款：扣掉退款（退掉的单本来就不算）
CREATE OR REPLACE FUNCTION public._sales_receipts(p_level integer, p_store uuid, p_region text)
 RETURNS TABLE(kind text, ref uuid, staff uuid, method text, on_day date, amount numeric)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
 SELECT 'goods',o.id,o.staff,lower(coalesce(e.method,'')),(e.paid_at AT TIME ZONE 'Asia/Kuala_Lumpur')::date,e.amount::numeric
 FROM _sales_orders(p_level,p_store,p_region) o JOIN order_payments e ON e.order_id=o.id
 WHERE o.currency='MYR' AND e.paid_at IS NOT NULL AND NOT (coalesce(e.method,'')='cash' AND e.verified_at IS NULL)
 UNION ALL -- 标了已付清、但没有逐笔收款记录的单
 SELECT 'goods',o.id,o.staff,'',o.created_day,o.amount FROM _sales_orders(p_level,p_store,p_region) o
 WHERE o.currency='MYR' AND o.payment_status='paid' AND NOT EXISTS(SELECT 1 FROM order_payments e WHERE e.order_id=o.id)
 UNION ALL -- 财务退给客户的钱
 SELECT 'goods',o.id,o.staff,lower(coalesce(i.method,'')),i.paid_on,-i.amount
 FROM _sales_orders(p_level,p_store,p_region) o JOIN order_finance_items i ON i.order_id=o.id
 WHERE i.kind='refund' AND i.voided_at IS NULL AND i.currency='MYR'
 UNION ALL
 SELECT 'reno',p.id,p.sales_by,lower(coalesce(e.method,'')),e.paid_on,CASE WHEN e.kind='refund' THEN -e.amount ELSE e.amount END
 FROM renovation_projects p JOIN stores s ON s.id=p.store_id JOIN renovation_payments e ON e.project_id=p.id
 WHERE (p_level>=4 OR (p_level IN (1,2) AND s.id=p_store) OR (p_level=3 AND s.region=p_region))
  AND p.state<>'draft' AND e.voided_at IS NULL AND e.verified_at IS NOT NULL;
$function$;
NOTIFY pgrst, 'reload schema';
COMMIT;

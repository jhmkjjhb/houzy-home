-- 业绩统计（2026-12-23，用户确认）
-- 成交额：商品单收到第一笔钱就算成交，按整张单金额，算在收第一笔钱的那天；整装按签约日和合同现在的总额。
-- 已收款：钱哪天到算哪天。还没收：所有成交的单到今天还欠多少，不分月份。
-- 不算：草稿、已取消、已关闭、没核对的现金、已作废的收款。2026-06-25 以前的商品单都是测试，也不算；订单本身不删。
-- 提成（get_staff_performance、payroll）不改，仍是全部付清才算。只统计马币，其他币种另外报数量。
-- 依赖：order_drafts、store_performance、renovation 各迁移。可重复运行。
BEGIN;
CREATE OR REPLACE FUNCTION public._sales_from() RETURNS date LANGUAGE sql IMMUTABLE AS $$SELECT date '2026-06-25'$$;

CREATE OR REPLACE FUNCTION public._sales_orders(p_level int,p_store uuid,p_region text)
RETURNS TABLE(id uuid,staff uuid,amount numeric,currency text,payment_status text,created_day date)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT o.id,o.staff_id,o.amount::numeric,coalesce(nullif(o.currency,''),'MYR'),o.payment_status,(o.created_at AT TIME ZONE 'Asia/Kuala_Lumpur')::date
 FROM orders o JOIN stores s ON s.id=o.store_id
 WHERE (p_level>=4 OR (p_level IN (1,2) AND s.id=p_store) OR (p_level=3 AND s.region=p_region))
  AND o.status NOT IN ('cancelled','closed','draft') AND NOT coalesce(o.draft_pending,false)
  AND (o.created_at AT TIME ZONE 'Asia/Kuala_Lumpur')::date>=_sales_from();
$$;

CREATE OR REPLACE FUNCTION public._sales_receipts(p_level int,p_store uuid,p_region text)
RETURNS TABLE(kind text,ref uuid,staff uuid,method text,on_day date,amount numeric)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT 'goods',o.id,o.staff,lower(coalesce(e.method,'')),(e.paid_at AT TIME ZONE 'Asia/Kuala_Lumpur')::date,e.amount::numeric
 FROM _sales_orders(p_level,p_store,p_region) o JOIN order_payments e ON e.order_id=o.id
 WHERE o.currency='MYR' AND e.paid_at IS NOT NULL AND NOT (coalesce(e.method,'')='cash' AND e.verified_at IS NULL)
 UNION ALL -- 标了已付清、但没有逐笔收款记录的单
 SELECT 'goods',o.id,o.staff,'',o.created_day,o.amount FROM _sales_orders(p_level,p_store,p_region) o
 WHERE o.currency='MYR' AND o.payment_status='paid' AND NOT EXISTS(SELECT 1 FROM order_payments e WHERE e.order_id=o.id)
 UNION ALL
 SELECT 'reno',p.id,p.sales_by,lower(coalesce(e.method,'')),e.paid_on,CASE WHEN e.kind='refund' THEN -e.amount ELSE e.amount END
 FROM renovation_projects p JOIN stores s ON s.id=p.store_id JOIN renovation_payments e ON e.project_id=p.id
 WHERE (p_level>=4 OR (p_level IN (1,2) AND s.id=p_store) OR (p_level=3 AND s.region=p_region))
  AND p.state<>'draft' AND e.voided_at IS NULL AND e.verified_at IS NOT NULL;
$$;

CREATE OR REPLACE FUNCTION public._sales_deals(p_level int,p_store uuid,p_region text)
RETURNS TABLE(kind text,ref uuid,staff uuid,on_day date,amount numeric)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT 'goods',o.id,o.staff,min(r.on_day),o.amount FROM _sales_orders(p_level,p_store,p_region) o
 JOIN _sales_receipts(p_level,p_store,p_region) r ON r.kind='goods' AND r.ref=o.id AND r.amount>0 GROUP BY o.id,o.staff,o.amount
 UNION ALL
 SELECT 'reno',p.id,p.sales_by,coalesce(CASE WHEN p.snapshot->>'signed_on' ~ '^\d{4}-\d{2}-\d{2}$' THEN (p.snapshot->>'signed_on')::date END,p.accepted_on,p.created_at::date),p.current_total::numeric
 FROM renovation_projects p JOIN stores s ON s.id=p.store_id
 WHERE (p_level>=4 OR (p_level IN (1,2) AND s.id=p_store) OR (p_level=3 AND s.region=p_region)) AND p.state<>'draft';
$$;

-- 首页「业绩」：店长看本店，区域看本区，总经理以上看全部。日期两头都含；空 = 不限
CREATE OR REPLACE FUNCTION public.get_sales_summary(p_start date DEFAULT NULL,p_end date DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE me profiles;lv int:=auth_user_level();a date:=coalesce(p_start,'-infinity');b date:=coalesce(p_end,'infinity');v jsonb;
BEGIN
 SELECT * INTO me FROM profiles WHERE id=auth.uid() AND active;
 IF me.id IS NULL OR coalesce(lv,0)<2 THEN RAISE EXCEPTION '业绩统计只给店长以上查看'; END IF;
 WITH d AS MATERIALIZED (SELECT * FROM _sales_deals(lv,me.store_id,me.region)),r AS MATERIALIZED (SELECT * FROM _sales_receipts(lv,me.store_id,me.region)),
 owe AS (SELECT d.kind,greatest(d.amount-coalesce((SELECT sum(r.amount) FROM r WHERE r.kind=d.kind AND r.ref=d.ref),0),0) x FROM d),
 dp AS (SELECT * FROM d WHERE on_day BETWEEN a AND b),rp AS (SELECT * FROM r WHERE on_day BETWEEN a AND b),
 st AS (SELECT staff,sum(deal) deal,sum(cnt) cnt,sum(got) got FROM (
  SELECT staff,sum(amount) deal,count(*) cnt,0::numeric got FROM dp GROUP BY 1 UNION ALL SELECT staff,0,0,sum(amount) FROM rp GROUP BY 1) x GROUP BY 1)
 SELECT jsonb_build_object(
  'deal_goods',coalesce((SELECT sum(amount) FROM dp WHERE kind='goods'),0),'deal_reno',coalesce((SELECT sum(amount) FROM dp WHERE kind='reno'),0),
  'cnt_goods',(SELECT count(*) FROM dp WHERE kind='goods'),'cnt_reno',(SELECT count(*) FROM dp WHERE kind='reno'),
  'got_goods',coalesce((SELECT sum(amount) FROM rp WHERE kind='goods'),0),'got_reno',coalesce((SELECT sum(amount) FROM rp WHERE kind='reno'),0),
  'owe_goods',coalesce((SELECT sum(x) FROM owe WHERE kind='goods'),0),'owe_reno',coalesce((SELECT sum(x) FROM owe WHERE kind='reno'),0),
  'other_currency',(SELECT count(*) FROM _sales_orders(lv,me.store_id,me.region) WHERE currency<>'MYR'),
  'staff',coalesce((SELECT jsonb_agg(jsonb_build_object('name',coalesce(p.name,'未填开单人'),'cnt',st.cnt,'deal',st.deal,'got',st.got) ORDER BY st.deal DESC,st.got DESC) FROM st LEFT JOIN profiles p ON p.id=st.staff),'[]'::jsonb)) INTO v;
 RETURN v;
END $$;

-- 以下两个照线上版本，只改统计口径
CREATE OR REPLACE FUNCTION public._dash_kpi_period(p_start date, p_end date, p_level integer, p_store uuid, p_region text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE v jsonb;
BEGIN
  WITH scoped_stores AS (
    SELECT s.id FROM stores s
    WHERE p_level >= 4
       OR (p_level IN (1,2) AND s.id = p_store)
       OR (p_level = 3 AND s.region = p_region)
  ),
  scoped_orders AS (
    SELECT o.id, o.amount, o.payment_status, o.staff_id, o.customer_id AS cust_id,
           regexp_replace(coalesce(c.phone,''), '\D', '', 'g') AS phone
    FROM orders o
    JOIN scoped_stores ss ON ss.id = o.store_id
    LEFT JOIN customers c ON c.id = o.customer_id
    WHERE o.created_at >= p_start AND o.created_at < p_end
      AND o.status NOT IN ('cancelled', 'closed', 'draft') AND NOT o.draft_pending
  ),
  reno_projects AS (
    SELECT p.id, p.sales_by AS created_by, p.current_total, p.state,
           regexp_replace(coalesce(p.customer_phone,''), '\D', '', 'g') AS phone,
           coalesce(CASE WHEN p.snapshot->>'signed_on' ~ '^\d{4}-\d{2}-\d{2}$'
                         THEN (p.snapshot->>'signed_on')::date END,
                    p.accepted_on, p.created_at::date) AS signed_on
    FROM renovation_projects p
    JOIN scoped_stores ss ON ss.id = p.store_id
  ),
  reno_signed AS (
    SELECT * FROM reno_projects
    WHERE state <> 'draft' AND signed_on >= p_start AND signed_on < p_end
  ),
  reno_pay AS (
    SELECT rp.id AS project_id, rp.created_by, lower(coalesce(e.method,'')) AS method,
           CASE WHEN e.kind = 'refund' THEN -e.amount ELSE e.amount END AS amount
    FROM reno_projects rp
    JOIN renovation_payments e ON e.project_id = rp.id
    WHERE e.voided_at IS NULL AND e.verified_at IS NOT NULL
      AND e.paid_on >= p_start AND e.paid_on < p_end
  ),
  -- 商品按实际到账算（以前只算整张付清的单，收了首期的都变成 0）
  goods_pay AS (
    SELECT staff, method, amount FROM _sales_receipts(p_level, p_store, p_region)
    WHERE kind = 'goods' AND on_day >= p_start AND on_day < p_end
  ),
  pay_by_method AS (
    SELECT method, sum(total) AS total FROM (
      SELECT method, amount AS total FROM goods_pay
      UNION ALL
      SELECT method, amount FROM reno_pay
    ) x GROUP BY 1
  ),
  -- 客户按手机号去重,商品和整装是同一个人只算一次;没有手机号的商品客户按 customer_id 算
  cust AS (
    SELECT DISTINCT CASE WHEN phone <> '' THEN 'p:'||phone ELSE 'c:'||cust_id::text END AS k,
           phone, cust_id
    FROM scoped_orders WHERE cust_id IS NOT NULL OR phone <> ''
    UNION
    SELECT DISTINCT 'p:'||phone, phone, NULL::uuid FROM reno_signed WHERE phone <> ''
  ),
  cust_keys AS (SELECT DISTINCT k, max(phone) AS phone, max(cust_id::text)::uuid AS cust_id FROM cust GROUP BY k),
  -- 新客:本期之前既没有客户档案、也没有更早签约的整装合同
  cust_new AS (
    SELECT ck.k,
      NOT EXISTS (
        SELECT 1 FROM customers c
        WHERE c.created_at < p_start
          AND (c.id = ck.cust_id OR (ck.phone <> '' AND regexp_replace(coalesce(c.phone,''), '\D', '', 'g') = ck.phone))
      ) AND NOT EXISTS (
        SELECT 1 FROM reno_projects rp
        WHERE ck.phone <> '' AND rp.phone = ck.phone AND rp.state <> 'draft' AND rp.signed_on < p_start
      ) AS is_new
    FROM cust_keys ck
  ),
  cat_break AS (
    SELECT CASE WHEN coalesce(oi.product_type,'') IN ('CG','WY','DZ','DB','MC')
                THEN oi.product_type ELSE 'QT' END AS cat,
           coalesce(sum(oi.quantity * oi.unit_price), 0) AS amt
    FROM scoped_orders so JOIN order_items oi ON oi.order_id = so.id
    GROUP BY 1
    UNION ALL
    SELECT 'ZZ', coalesce(sum(current_total), 0) FROM reno_signed HAVING count(*) > 0
  ),
  staff_perf AS (
    SELECT staff_id, sum(cnt) AS order_cnt, sum(gross) AS gross FROM (
      SELECT staff_id, count(*) AS cnt, 0::numeric AS gross
      FROM scoped_orders WHERE staff_id IS NOT NULL GROUP BY 1
      UNION ALL
      SELECT staff, 0, sum(amount) FROM goods_pay WHERE staff IS NOT NULL GROUP BY 1
      UNION ALL
      SELECT created_by, count(*), 0 FROM reno_signed WHERE created_by IS NOT NULL GROUP BY 1
      UNION ALL
      SELECT created_by, 0, sum(amount) FROM reno_pay WHERE created_by IS NOT NULL GROUP BY 1
    ) x GROUP BY 1
  ),
  totals AS (
    SELECT
      (SELECT coalesce(sum(amount), 0) FROM goods_pay) AS goods_rev,
      (SELECT coalesce(sum(amount), 0) FROM reno_pay) AS reno_rev,
      (SELECT count(*) FROM scoped_orders) AS goods_cnt,
      (SELECT count(*) FROM reno_signed) AS reno_cnt,
      (SELECT count(*) FROM cust_keys) AS cust_cnt
  )
  SELECT jsonb_build_object(
    'revenue_total', round((t.goods_rev + t.reno_rev)::numeric, 2),
    'goods_revenue', round(t.goods_rev::numeric, 2),
    'renovation_revenue', round(t.reno_rev::numeric, 2),
    'payment_breakdown', jsonb_build_object(
      'cash',     round(coalesce((SELECT sum(total) FROM pay_by_method WHERE method LIKE '%cash%'), 0)::numeric, 2),
      'tng',      round(coalesce((SELECT sum(total) FROM pay_by_method WHERE method LIKE '%tng%' OR method LIKE '%touch%'), 0)::numeric, 2),
      'fpx',      round(coalesce((SELECT sum(total) FROM pay_by_method WHERE method LIKE '%fpx%'), 0)::numeric, 2),
      'card',     round(coalesce((SELECT sum(total) FROM pay_by_method WHERE method LIKE '%card%' OR method LIKE '%credit%' OR method LIKE '%visa%'), 0)::numeric, 2),
      'transfer', round(coalesce((SELECT sum(total) FROM pay_by_method WHERE method LIKE '%transfer%'), 0)::numeric, 2),
      'other',    round(coalesce((SELECT sum(total) FROM pay_by_method WHERE method NOT LIKE '%cash%' AND method NOT LIKE '%tng%'
                    AND method NOT LIKE '%touch%' AND method NOT LIKE '%fpx%' AND method NOT LIKE '%card%' AND method NOT LIKE '%credit%'
                    AND method NOT LIKE '%visa%' AND method NOT LIKE '%transfer%'), 0)::numeric, 2)
    ),
    'order_cnt', t.goods_cnt + t.reno_cnt,
    'goods_order_cnt', t.goods_cnt,
    'renovation_cnt', t.reno_cnt,
    'customer_cnt', t.cust_cnt,
    'avg_order_value', coalesce((SELECT round(avg(amount), 2) FROM _sales_deals(p_level, p_store, p_region)
                          WHERE on_day >= p_start AND on_day < p_end), 0),
    'category_breakdown', coalesce((SELECT jsonb_object_agg(cat, round(amt::numeric, 2)) FROM cat_break), '{}'::jsonb),
    'new_customers',       (SELECT count(*) FROM cust_new WHERE is_new),
    'returning_customers', (SELECT count(*) FROM cust_new WHERE NOT is_new),
    'top_staff', coalesce((
      SELECT jsonb_agg(jsonb_build_object('staff_id', sp.staff_id, 'staff_name', coalesce(pr.name, 'unknown'),
                                          'order_cnt', sp.order_cnt, 'gross', round(sp.gross::numeric, 2))
                       ORDER BY sp.gross DESC)
      FROM (SELECT * FROM staff_perf ORDER BY gross DESC LIMIT 5) sp
      LEFT JOIN profiles pr ON pr.id = sp.staff_id), '[]'::jsonb)
  ) INTO v
  FROM totals t;
  RETURN v;
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_store_performance(p_start date DEFAULT NULL::date, p_end date DEFAULT NULL::date, p_store uuid DEFAULT NULL::uuid, p_include_legacy boolean DEFAULT true)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE a profiles%ROWTYPE;start_date date;end_date date;rows jsonb;
BEGIN
 SELECT * INTO a FROM profiles WHERE id=auth.uid() AND active=true;
 IF a.id IS NULL OR a.role NOT IN ('staff','store_manager','regional_manager','general_manager','admin','superadmin') THEN RAISE EXCEPTION '请使用门店或管理账号登录'; END IF;
 start_date:=coalesce(p_start,date_trunc('month',now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date);
 end_date:=coalesce(p_end,(now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date);
 IF end_date<start_date OR NOT isfinite(start_date) OR NOT isfinite(end_date) THEN RAISE EXCEPTION '统计日期范围无效'; END IF;
 IF p_store IS NOT NULL AND NOT EXISTS(SELECT 1 FROM stores s WHERE s.id=p_store AND
  (a.role IN ('general_manager','admin','superadmin') OR (a.role='regional_manager' AND s.region=a.region) OR (a.role IN ('staff','store_manager') AND s.id=a.store_id))) THEN RAISE EXCEPTION '无此门店业绩查看权限'; END IF;
 WITH allowed_stores AS (SELECT s.id,s.name FROM stores s WHERE (p_store IS NULL OR s.id=p_store) AND
  (a.role IN ('general_manager','admin','superadmin') OR (a.role='regional_manager' AND s.region=a.region) OR (a.role IN ('staff','store_manager') AND s.id=a.store_id))),
 merchandise AS (SELECT o.id,o.store_id,coalesce(nullif(to_jsonb(o)->>'currency',''),'MYR') currency,o.amount,o.created_at,o.payment_status,o.status='cancelled' cancelled FROM orders o JOIN allowed_stores s ON s.id=o.store_id WHERE (a.role<>'staff' OR o.staff_id=a.id)
  AND (o.created_at AT TIME ZONE 'Asia/Kuala_Lumpur')::date>=_sales_from() AND o.status<>'closed'),
 projects AS (SELECT p.id,p.store_id FROM renovation_projects p JOIN allowed_stores s ON s.id=p.store_id WHERE a.role<>'staff' OR p.sales_by=a.id),
 events AS (
  SELECT o.store_id,o.currency,'goods'::text source,e.amount::numeric amount,
   (coalesce(e.method,'')='cash' AND e.verified_at IS NULL) pending,false legacy,o.cancelled,o.id order_id
  FROM merchandise o JOIN order_payments e ON e.order_id=o.id
  WHERE (e.paid_at AT TIME ZONE 'Asia/Kuala_Lumpur')::date BETWEEN start_date AND end_date
   AND nullif(to_jsonb(e)->>'voided_at','') IS NULL
  UNION ALL
  SELECT o.store_id,o.currency,'goods',o.amount::numeric,false,true,o.cancelled,o.id FROM merchandise o
  WHERE coalesce(p_include_legacy,true) AND o.payment_status='paid'
   AND (o.created_at AT TIME ZONE 'Asia/Kuala_Lumpur')::date BETWEEN start_date AND end_date
   AND NOT EXISTS(SELECT 1 FROM order_payments e WHERE e.order_id=o.id)
  UNION ALL
  SELECT p.store_id,'MYR','renovation',CASE WHEN e.kind='refund' THEN -e.amount ELSE e.amount END,e.verified_at IS NULL,false,false,p.id
  FROM projects p JOIN renovation_payments e ON e.project_id=p.id
  WHERE e.voided_at IS NULL AND e.paid_on BETWEEN start_date AND end_date
 ), grouped AS (
  SELECT s.id store_id,s.name store_name,coalesce(e.currency,'MYR') currency,
   coalesce(sum(e.amount) FILTER(WHERE source='goods' AND NOT cancelled AND NOT pending AND NOT legacy AND amount>0),0) merchandise_received,
   -coalesce(sum(e.amount) FILTER(WHERE source='goods' AND NOT cancelled AND NOT pending AND NOT legacy AND amount<0),0) merchandise_refunded,
   coalesce(sum(e.amount) FILTER(WHERE source='goods' AND NOT cancelled AND legacy),0) merchandise_legacy_paid,
   count(*) FILTER(WHERE source='goods' AND NOT cancelled AND legacy) legacy_order_count,
   coalesce(sum(e.amount) FILTER(WHERE source='goods' AND NOT cancelled AND NOT pending),0) merchandise_net_received,
   coalesce(sum(e.amount) FILTER(WHERE source='goods' AND cancelled AND NOT pending),0) cancelled_order_received,
   count(DISTINCT order_id) FILTER(WHERE source='goods' AND cancelled AND NOT pending) cancelled_order_count,
   coalesce(sum(e.amount) FILTER(WHERE source='renovation' AND NOT pending AND amount>0),0) renovation_received,
   -coalesce(sum(e.amount) FILTER(WHERE source='renovation' AND NOT pending AND amount<0),0) renovation_refunded,
   coalesce(sum(e.amount) FILTER(WHERE source='renovation' AND NOT pending),0) renovation_net_received,
   coalesce(sum(e.amount) FILTER(WHERE NOT pending AND NOT cancelled),0) total_net_received,
   coalesce(sum(e.amount) FILTER(WHERE pending AND NOT cancelled AND amount>0),0) pending_cash,
   count(DISTINCT order_id) FILTER(WHERE source='renovation' AND NOT pending) renovation_projects
  FROM allowed_stores s LEFT JOIN events e ON e.store_id=s.id GROUP BY s.id,s.name,e.currency
 ) SELECT coalesce(jsonb_agg(to_jsonb(g) ORDER BY g.store_name,g.currency),'[]'::jsonb) INTO rows FROM grouped g;
 RETURN jsonb_build_object('ok',true,'data',rows,'range',jsonb_build_object('start',start_date,'end',end_date),'include_legacy',coalesce(p_include_legacy,true));
END;$function$;
REVOKE ALL ON FUNCTION public._sales_from(),public._sales_orders(int,uuid,text),public._sales_receipts(int,uuid,text),public._sales_deals(int,uuid,text),public.get_sales_summary(date,date) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.get_sales_summary(date,date) TO authenticated;
COMMIT;

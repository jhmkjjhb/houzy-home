-- 广告看板开放给店长和区域经理，只能看。改、删、登记、换密钥仍要 _ads_level() >= 4，那些权限没有动。
-- 只换两个函数，不碰数据；内容和 ads_dashboard_migration.sql 一样，可重复执行。
BEGIN;
CREATE OR REPLACE FUNCTION public._ads_level()
RETURNS integer LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT coalesce((SELECT CASE role WHEN 'store_manager' THEN 2 WHEN 'regional_manager' THEN 3 WHEN 'general_manager' THEN 4 WHEN 'admin' THEN 4 WHEN 'superadmin' THEN 5 ELSE 0 END
  FROM profiles WHERE id=auth.uid() AND active=true),0);
$$;
REVOKE ALL ON FUNCTION public._ads_level() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public._ads_level() TO authenticated;

CREATE OR REPLACE FUNCTION public.ads_report(p_from date,p_to date)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE p1 date:=p_from-(p_to-p_from+1); lvl integer:=public._ads_level(); boss boolean:=lvl>=4;
BEGIN
 IF lvl<2 THEN RAISE EXCEPTION '广告看板仅限店长以上查看'; END IF;
 IF p_from IS NULL OR p_to IS NULL OR p_to<p_from OR p_to-p_from>180 THEN RAISE EXCEPTION '日期范围无效'; END IF;
 RETURN jsonb_build_object('from',p_from,'to',p_to,'prev_from',p1,'can_edit',boss,
  'platforms',(SELECT jsonb_agg(jsonb_build_object('platform',platform,'currency',currency,'has_token',token_hash IS NOT NULL,'last_sync_at',last_sync_at,'last_status',last_status,'last_errors',last_errors,'last_day',last_day,'rule',rule,
    'first_day',(SELECT min(day) FROM ads_daily d WHERE d.platform=a.platform)) ORDER BY platform) FROM ads_platforms a),
  'daily',(SELECT coalesce(jsonb_agg(x ORDER BY x.day),'[]') FROM (SELECT platform,day,sum(impressions) impressions,sum(clicks) clicks,sum(cost) cost,sum(conversions) conversions
    FROM ads_daily WHERE level='campaign' AND day BETWEEN p1 AND p_to GROUP BY platform,day) x),
  'items',(SELECT coalesce(jsonb_agg(x),'[]') FROM (SELECT platform,level,key,
     (array_agg(campaign_id ORDER BY day DESC))[1] campaign_id,(array_agg(campaign ORDER BY day DESC))[1] campaign,(array_agg(adgroup_id ORDER BY day DESC))[1] adgroup_id,(array_agg(adgroup ORDER BY day DESC))[1] adgroup,
     (array_agg(name ORDER BY day DESC))[1] AS name,(array_agg(match ORDER BY day DESC))[1] AS match,(array_agg(status ORDER BY day DESC))[1] status,
     coalesce(sum(impressions) FILTER(WHERE day>=p_from),0) impressions,coalesce(sum(clicks) FILTER(WHERE day>=p_from),0) clicks,coalesce(sum(cost) FILTER(WHERE day>=p_from),0) cost,coalesce(sum(conversions) FILTER(WHERE day>=p_from),0) conversions,
     coalesce(sum(clicks) FILTER(WHERE day<p_from),0) p_clicks,coalesce(sum(cost) FILTER(WHERE day<p_from),0) p_cost,coalesce(sum(conversions) FILTER(WHERE day<p_from),0) p_conversions,
     (array_agg(extra->'budget' ORDER BY day DESC) FILTER(WHERE extra ? 'budget'))[1] budget,
     sum((extra->>'eligible')::numeric) FILTER(WHERE day>=p_from) eligible,
     sum((extra->>'eligible')::numeric*(extra->>'lost_budget')::numeric) FILTER(WHERE day>=p_from) lost_budget,
     sum((extra->>'eligible')::numeric*(extra->>'lost_rank')::numeric) FILTER(WHERE day>=p_from) lost_rank,
     sum(impressions) FILTER(WHERE day>=p_from AND extra ? 'eligible') share_impressions
    FROM ads_daily WHERE day BETWEEN p1 AND p_to GROUP BY platform,level,key) x),
  -- 分项：时段按「星期~小时」合计，其他按项目合计；span 是数据真正覆盖的日期
  'breakdown',(SELECT coalesce(jsonb_agg(x),'[]') FROM (SELECT platform,kind,campaign_id,CASE WHEN kind='hour' THEN extract(dow FROM day)::int||'~'||key ELSE key END AS key,
     sum(impressions) impressions,sum(clicks) clicks,sum(cost) cost,sum(conversions) conversions,(array_agg(extra ORDER BY day DESC))[1] extra
    FROM ads_breakdown WHERE kind IN ('quality','auction','negative') OR day BETWEEN p_from AND p_to GROUP BY 1,2,3,4) x),
  'spans',(SELECT coalesce(jsonb_object_agg(k,jsonb_build_object('from',f,'to',t)),'{}') FROM (SELECT platform||':'||kind k,CASE WHEN kind IN ('quality','auction','negative') THEN max(day)-30 ELSE min(day) END f,CASE WHEN kind IN ('quality','auction','negative') THEN max(day)-1 ELSE max(day) END t
    FROM ads_breakdown WHERE kind IN ('quality','auction','negative') OR day BETWEEN p_from AND p_to GROUP BY platform,kind) z),
  -- 最近 60 天每个广告组每天的数：算改动前后、预算进度和预算试算
  'history',(SELECT coalesce(jsonb_agg(x ORDER BY x.day),'[]') FROM (SELECT platform,day,campaign_id,campaign,adgroup_id,adgroup,sum(impressions) impressions,sum(clicks) clicks,sum(cost) cost,sum(conversions) conversions
    FROM ads_daily WHERE level='adgroup' AND day BETWEEN p_to-59 AND p_to GROUP BY 1,2,3,4,5,6) x),
  'todo',(SELECT coalesce(jsonb_agg(jsonb_build_object('key',key,'state',state,'until',until)),'[]') FROM ads_todo WHERE until>=current_date),
  'changes',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',id,'platform',platform,'day',day,'summary',summary,'campaign',campaign,'origin',origin) ORDER BY day DESC,created_at DESC),'[]') FROM ads_changes WHERE day BETWEEN least(p1,p_to-59) AND p_to),
  -- 店长和区域经理只拿到计数要用的部分：没有称呼、来源码、金额和备注
  'leads',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',CASE WHEN boss THEN l.id END,'day',l.day,'name',CASE WHEN boss THEN l.name END,'code',CASE WHEN boss THEN l.code WHEN l.code IS NOT NULL THEN 'x' END,'stage',l.stage,'amount',CASE WHEN boss THEN l.amount END,'currency',l.currency,'note',CASE WHEN boss THEN l.note END,
     'platform',coalesce(t.platform,l.platform),'campaign_id',t.campaign_id,'campaign',t.campaign,'adgroup_id',t.adgroup_id,'adgroup',t.adgroup,'keyword',t.keyword,'mapped',t.mapped_at IS NOT NULL) ORDER BY l.day DESC,l.created_at DESC),'[]')
     FROM ads_leads l LEFT JOIN ads_touches t ON t.code=l.code WHERE l.day BETWEEN least(p1,p_to-59) AND p_to),
  'touches',(SELECT jsonb_build_object('first',min(at)::date,'count',count(*) FILTER(WHERE (at AT TIME ZONE 'Asia/Kuala_Lumpur')::date BETWEEN p_from AND p_to),
     'mapped',count(*) FILTER(WHERE mapped_at IS NOT NULL AND (at AT TIME ZONE 'Asia/Kuala_Lumpur')::date BETWEEN p_from AND p_to)) FROM ads_touches WHERE kind='click'),
  'codes',(SELECT coalesce(jsonb_agg(jsonb_build_object('code',code,'platform',platform,'campaign',campaign,'ad',keyword) ORDER BY at DESC),'[]') FROM ads_touches WHERE kind='ad'));
END;$$;
REVOKE ALL ON FUNCTION public.ads_report(date,date) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.ads_report(date,date) TO authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;

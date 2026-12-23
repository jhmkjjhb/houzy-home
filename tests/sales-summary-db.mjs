// 为什么：老板看业绩时首页写「商品 RM 0」，其实客户付了首期——以前只算整张付清的单。
// 成交额、已收款、还没收三个数的口径由用户确认过；测试单、草稿、取消单混进来就会误导决定。
import fs from 'node:fs';import assert from 'node:assert/strict';
const {PGlite}=await import(process.env.RENO_PGLITE_MODULE||'@electric-sql/pglite');
const db=new PGlite();let n=0;const ok=(v,m)=>{assert(v,m);n++;},eq=(a,b,m)=>{assert.equal(Number(a),b,m);n++;};
const u=k=>`20000000-0000-4000-8000-0000000000${String(k).padStart(2,'0')}`;
const [A,B,boss,mgr,amy,ben]=[1,2,3,4,5,6].map(u);
await db.exec(fs.readFileSync('tests/fixtures/sales-schema.sql','utf8'));
await db.exec(`INSERT INTO stores VALUES('${A}','A店','JB'),('${B}','B店','SG');
INSERT INTO profiles(id,name,role,store_id,active) VALUES('${boss}','老板','superadmin',null,true),('${mgr}','店长','store_manager','${A}',true),('${amy}','Amy','staff','${A}',true),('${ben}','Ben','staff','${B}',true);`);
const order=(k,store,staff,amt,status,at,pays=[],x={})=>db.query('INSERT INTO orders(id,store_id,staff_id,amount,payment_status,status,currency,draft_pending,created_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)',[u(k),store,staff,amt,x.ps||'partial',status,x.cur||null,!!x.dp,at])
 .then(async()=>{for(const [m,a,d,v=1] of pays)await db.query('INSERT INTO order_payments(order_id,method,amount,paid_at,verified_at) VALUES($1,$2,$3,$4,$5)',[u(k),m,a,d,v?d:null]);});
await order(10,A,amy,1000,'paid','2026-11-28T04:00Z',[['transfer',200,'2026-12-02T04:00Z'],['transfer',300,'2027-01-05T04:00Z']]);        // 11 月开单、12 月首期
await order(11,B,ben,5000,'in_production','2026-12-10T04:00Z',[['hitpay',2500,'2026-12-10T04:00Z']]);
await order(12,A,amy,9000,'draft','2026-12-11T04:00Z');await order(13,A,amy,700,'cancelled','2026-12-11T04:00Z',[['transfer',700,'2026-12-11T04:00Z']],{ps:'paid'});
await order(14,A,amy,30000,'completed','2026-05-11T04:00Z',[['transfer',30000,'2026-05-11T04:00Z']],{ps:'paid'});                        // 分界日以前：测试
await order(15,A,amy,800,'pending_payment','2026-12-12T04:00Z',[['cash',800,'2026-12-12T04:00Z',0]]);                                  // 现金没核对
await order(16,A,amy,400,'pending_payment','2026-12-12T04:00Z',[],{ps:'unpaid'});await order(17,A,amy,99,'paid','2026-12-12T04:00Z',[['transfer',99,'2026-12-12T04:00Z']],{cur:'SGD'});
await order(18,A,amy,50,'closed','2026-12-12T04:00Z',[['transfer',50,'2026-12-12T04:00Z']],{ps:'paid'});
await order(19,A,amy,60,'paid','2026-11-30T17:00Z',[['transfer',60,'2026-11-30T17:00Z']],{ps:'paid'});                                 // 马来西亚已是 12-01
await db.exec(`INSERT INTO renovation_projects VALUES('${u(30)}','${A}','${amy}','','executing','{"signed_on":"2026-06-25"}',null,100000,'2026-10-28'),('${u(31)}','${B}','${ben}','','confirmed','{"signed_on":"2026-12-01"}',null,20000,'2026-12-01'),('${u(32)}','${A}','${amy}','','draft','{}',null,70000,'2026-12-02');
INSERT INTO renovation_payments VALUES('${u(30)}','receipt',10000,'bank_transfer','2026-12-09','2026-12-09',null),('${u(30)}','refund',1000,'bank_transfer','2026-12-10','2026-12-10',null),('${u(30)}','receipt',5000,'cash','2026-12-09',null,null),('${u(30)}','receipt',7000,'cash','2026-12-09','2026-12-09','2026-12-10'),('${u(31)}','receipt',2000,'bank_transfer','2026-12-01','2026-12-01',null);`);
const mig=fs.readFileSync('supabase/sales_summary_migration.sql','utf8');await db.exec(mig);await db.exec(mig);n++;
await db.exec('GRANT EXECUTE ON FUNCTION get_dashboard_kpis(date),get_store_performance(date,date,uuid,boolean) TO authenticated');
const as=w=>db.exec(`RESET ROLE;SET request.jwt.claim.sub='${w}';SET ROLE authenticated`),call=async(w,a,b)=>{await as(w);return (await db.query('SELECT get_sales_summary($1,$2) v',[a,b])).rows[0].v;};
const d=await call(boss,'2026-12-01','2026-12-31');
eq(d.deal_goods,6060,'首期在 12 月就算 12 月成交，按整单；草稿、取消、关闭、没付款、没核对现金、外币都不算');eq(d.cnt_goods,3,'3 张');eq(d.deal_reno,20000,'整装按签约月');eq(d.cnt_reno,1,'1 份');
eq(d.got_goods,2760,'付了首期就算收款，不再是 0');eq(d.got_reno,11000,'以前签的合同这个月收的钱也算；减退款，作废和没核对不算');
eq(d.owe_goods,500+2500,'还没收不分月份，明年收的也扣掉');eq(d.owe_reno,91000+18000,'整装欠款');eq(d.other_currency,1,'外币单要说出来');
const s=Object.fromEntries(d.staff.map(x=>[x.name,x]));eq(s.Ben.deal,25000,'员工成交');eq(s.Ben.got,4500,'员工已收');eq(s.Amy.deal,1060,'');eq(s.Amy.got,260+9000,'');
eq(d.staff.reduce((a,x)=>a+Number(x.deal),0),26060,'员工加起来等于总成交');eq(d.staff.reduce((a,x)=>a+Number(x.got),0),13760,'员工加起来等于总收款');
const all=await call(boss,null,null);eq(all.deal_goods,6060,'全部也不含 5 月测试单');eq(all.deal_reno,120000,'含分界日当天签的整装');eq(all.got_goods,3060,'');
eq((await call(boss,'2026-11-01','2026-11-30')).got_goods,0,'半夜的收款按马来西亚日期归月');
const mm=await call(mgr,null,null);eq(mm.deal_goods,1060,'店长只看本店');eq(mm.deal_reno,100000,'店长只看本店整装');
await as(amy);await assert.rejects(db.query('SELECT get_sales_summary(null,null)'),/店长以上/);n++;await db.exec('RESET ROLE');
for(const f of ['_sales_deals(int,uuid,text)','_sales_receipts(int,uuid,text)','_sales_orders(int,uuid,text)'])ok((await db.query(`SELECT has_function_privilege('authenticated','${f}','EXECUTE') v`)).rows[0].v===false,f+' 不能绕过权限直接叫');
ok((await db.query(`SELECT has_function_privilege('anon','get_sales_summary(date,date)','EXECUTE') v`)).rows[0].v===false,'未登录不能看');
await as(boss);const k=(await db.query(`SELECT get_dashboard_kpis('2026-12-15') v`)).rows[0].v.current;
eq(k.goods_revenue,2760,'仪表板同一口径');eq(k.revenue_total,13760,'仪表板总收款');eq(Object.values(k.payment_breakdown).reduce((a,x)=>a+Number(x),0),13760,'付款方式加起来等于总收款');eq(k.avg_order_value,6515,'客单价=成交额÷成交单数');
const p=(await db.query(`SELECT get_store_performance('2026-01-01','2027-12-31',null,true) v`)).rows[0].v.data.filter(x=>x.currency==='MYR');eq(p.reduce((a,x)=>a+Number(x.total_net_received),0),Number(all.got_goods)+Number(all.got_reno),'首页上面的净收款和业绩已收款一致');
console.log(`sales summary db: ${n} checks passed`);await db.close();

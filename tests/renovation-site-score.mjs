// 监理考核分（试行）：只罚监理能负责的事。工厂/业主/天气延误不扣分，店长确认的停工不算缺日志，
// 验收以第一次为准（返工后通过不算一次通过），抽查驳回算不通过，没到期的问题不算超期，没数据的项不计。
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const {score,band}=createRequire(import.meta.url)('../portal/renovation/site-score.js');
let checks=0;const eq=(a,b,m)=>{assert.equal(a,b,m);checks++;};
const sup={id:'s1',started_on:'2026-11-02'}; // 周一
const today='2026-11-09'; // 下周一 → 11-02..11-07 共 6 个工作日（周日 11-08 不算，今天不算）
const log=d=>({supervisor_id:'s1',kind:'log',on_date:d,status:'done',data:{}});

// 什么都没有时：只有工期一项（满分），不会因为缺数据被拉低
let r=score(sup,[],today);
eq(r.parts.schedule.score,100,'没有延误工期满分');
eq(r.parts.logs.score,0,'6 个工作日一篇日志都没交 = 0');
eq(r.parts.inspection,undefined,'没验收过不计');eq(r.parts.owner,null,'业主评价未接入');

// 日志：6 个工作日交 3 天 = 50；确认停工的 2 天不算工作日 → 3/4
const logs=['2026-11-02','2026-11-03','2026-11-04'].map(log);
eq(score(sup,logs,today).parts.logs.score,50,'缺日志按比例扣');
const pause={supervisor_id:'s1',kind:'pause',on_date:'2026-11-05',status:'confirmed',data:{from:'2026-11-05',to:'2026-11-06'}};
eq(score(sup,[...logs,pause],today).parts.logs.score,75,'店长确认的停工不算缺日志');
eq(score(sup,[...logs,{...pause,status:'open'}],today).parts.logs.score,50,'没确认的停工照算');

// 工期：只扣施工方原因；被驳回的延误也扣
const delay=(reason,status,days)=>({supervisor_id:'s1',kind:'delay',on_date:'2026-11-03',status,data:{reason,days}});
eq(score(sup,[delay('factory','confirmed',4),delay('weather','confirmed',2)],today).parts.schedule.score,100,'工厂/天气延误不扣');
eq(score(sup,[delay('crew','confirmed',3)],today).parts.schedule.score,85,'施工方延误每天扣 5 分');
eq(score(sup,[delay('owner','rejected',2)],today).parts.schedule.score,90,'驳回的延误算施工方');
eq(score(sup,[delay('crew','open',3)],today).parts.schedule.score,100,'店长没确认前不扣');
eq(score(sup,[delay('crew','confirmed',30)],today).parts.schedule.score,0,'最低 0 分');

// 验收：以每个节点第一次为准
const insp=(m,pass,at,status='done')=>({supervisor_id:'s1',kind:'inspection',on_date:at.slice(0,10),status,created_at:at,data:{milestone:m,pass}});
r=score(sup,[insp('水电',false,'2026-11-03T01:00'),insp('水电',true,'2026-11-04T01:00'),insp('泥水',true,'2026-11-05T01:00')],today);
eq(r.parts.inspection.score,50,'返工后通过不算一次通过');
eq(score(sup,[insp('泥水',true,'2026-11-05T01:00','rejected')],today).parts.inspection.score,0,'抽查驳回算不通过');

// 问题：按期处理；未到期不算；没期限按 7 天
const issue=(on,due,status,resolved)=>({supervisor_id:'s1',kind:'issue',on_date:on,status,resolved_at:resolved,data:due?{due_on:due}:{}});
r=score(sup,[issue('2026-11-02','2026-11-04','resolved','2026-11-04T09:00'),issue('2026-11-02','2026-11-04','resolved','2026-11-05T09:00'),issue('2026-11-02','2026-11-20','open')],today);
eq(r.parts.issues.score,50,'超期处理扣分、未到期不计');
r=score(sup,[issue('2026-11-02','2026-11-04','confirmed','2026-11-04T09:00'),issue('2026-11-02','2026-11-04','confirmed','2026-11-05T09:00')],today);
eq(r.parts.issues?.score,50,'店长确认后，按期和超期都照样计分，不能确认了反而没分');
eq(score(sup,[issue('2026-11-01','2026-11-02','confirmed',null)],today).parts.issues,undefined,'店长直接关闭的不算按期也不算超期');
eq(score(sup,[issue('2026-11-01',null,'open')],today).parts.issues.score,0,'没填期限 7 天后算超期');

// 别的监理的记录不算到这个人头上
eq(score(sup,[{...delay('crew','confirmed',5),supervisor_id:'s2'}],today).parts.schedule.score,100,'只算本人记录');

// 总分：没数据的项不计，按比重折算；档位
r=score(sup,[...['2026-11-02','2026-11-03','2026-11-04','2026-11-05','2026-11-06','2026-11-07'].map(log)],today);
eq(r.total,100,'工期 100 + 日志 100 → 100');
r=score(sup,logs,today); // 工期 100×30 + 日志 50×15 → 3750/45
eq(r.total,83,'按比重折算');
eq(band(95),100);eq(band(85),90);eq(band(72),75);eq(band(60),50);eq(band(59),30);
console.log(`PASS ${checks} supervisor score checks`);

// AI 问候函数：只有在职员工能触发；员工资料不会送给 AI；和天气、节日、数字对不上的句子不能存；AI 或气象局出错不影响页面。
import assert from 'node:assert/strict';import {readFile,writeFile,mkdtemp} from 'node:fs/promises';import os from 'node:os';import path from 'node:path';import {stripTypeScriptTypes} from 'node:module';
const src=stripTypeScriptTypes(await readFile(new URL('../supabase/functions/staff-greeting/index.ts',import.meta.url),'utf8'));
let handler;globalThis.Deno={env:{get:k=>({SUPABASE_URL:'https://db.test',SUPABASE_SERVICE_ROLE_KEY:'svc',SUPABASE_ANON_KEY:'anon',OPENAI_API_KEY:'k'})[k]},serve:f=>handler=f};
console.error=()=>{};let n=0;const ok=(v,m)=>{assert.ok(v,m);n++;};const J=(d,s=200)=>new Response(JSON.stringify(d),{status:s});
let make=true,today='2027-02-04',items=[],saved=null,sent=null,aiStatus=200,weather=[{date:'2027-02-04',location:{location_name:'Johor Bahru'},morning_forecast:'Tiada Hujan',afternoon_forecast:'Ribut petir di beberapa tempat',night_forecast:'Tiada Hujan',min_temp:24,max_temp:32}];
globalThis.fetch=async(u,o={})=>{u=String(u);
 if(u.includes('staff_greeting_today'))return o.headers.Authorization==='Bearer staff'?J({day:today,lines:null,make}):J(null);
 if(u.includes('staff_greeting_reserve')){assert.equal(o.headers.Authorization,'Bearer svc');return J(today);}
 if(u.includes('staff_greeting_save')){saved=JSON.parse(o.body);return new Response(null,{status:204});}
 if(u.includes('data.gov.my')){if(!weather)throw Error('down');return J(weather);}
 if(u.includes('openai')){sent=o.body;return aiStatus===200?J({output:[{type:'message',content:[{type:'output_text',text:JSON.stringify({items})}]}]}):J({},aiStatus);}
 throw Error('unexpected '+u);};
const f=path.join(await mkdtemp(path.join(os.tmpdir(),'sg-')),'f.mjs');await writeFile(f,src);await import(f);
const call=async(jwt='staff',origin='https://houzyhome.com')=>{saved=sent=null;return handler(new Request('https://x',{method:'POST',headers:{origin,authorization:'Bearer '+jwt},body:'{}'}));};
const L=(slot,zh,o={})=>({slot,zh,zh_tw:zh,en:'Take care today.',ms:'Jaga diri.',th:'ดูแลตัวเองนะ',...o});
const good=['5','9','12','14','18','22'].flatMap(s=>['慢慢来，今天也辛苦了','喝口水，歇一歇','谢谢你一直这么用心'].map(z=>L(s,z+s.replace(/\d+/g,x=>'甲乙丙丁戊己'[['5','9','12','14','18','22'].indexOf(x)]))));
const has=z=>Object.values(saved.p_lines).flat().some(r=>r[0]===z);
ok((await call('x')).status===403&&!sent,'没登录不能触发');ok((await call('staff','https://evil.com')).status===403,'别的网站不行');make=false;ok((await call()).status===200&&!sent,'已经写好就不再花钱');make=true;
items=[...good,L('14','下午可能有雷雨，出门记得带伞'),L('5','早上可能下雨，路上慢一点'),L('9','后天就是除夕，先祝大家团圆'),L('9','中秋快到了，记得看月亮'),L('12','今天最高 32 度，多喝水'),L('12','今天有 88 位客户等你'),L('18','收拾一下',{en:'收拾 now'}),L('22','明天又是新的一天'),L('9','<b>早</b>'),L('99','时段不对'),L('9','慢慢来，今天也辛苦了乙')];
ok((await call()).status===202&&saved,'写好就存');ok(saved.p_day===today&&saved.p_lines['14'][0].length===5,'五种语言');
ok(has('下午可能有雷雨，出门记得带伞'),'下午预报有雷雨，可以提醒带伞');ok(!has('早上可能下雨，路上慢一点'),'上午预报无雨，不能说下雨');
ok(has('后天就是除夕，先祝大家团圆'),'近的节日可以说');ok(!has('中秋快到了，记得看月亮'),'清单里没有的节日不能说');
ok(has('今天最高 32 度，多喝水')&&!has('今天有 88 位客户等你'),'数字只能来自事实');ok(!has('收拾一下')&&!has('<b>早</b>')&&!has('时段不对')&&!has('明天又是新的一天'),'坏的句子不要');
ok(saved.p_lines['9'].filter(r=>r[0]==='慢慢来，今天也辛苦了乙').length===1,'重复的只留一句');
const facts=JSON.parse(JSON.parse(sent).input[1].content).facts;ok(facts.weekday.startsWith('Thursday')&&facts.holidays.some(h=>h.includes('除夕')&&h.includes('is tomorrow'))&&facts.weather.afternoon.includes('雷雨'),JSON.stringify(facts));
ok(!/staff|Bearer|profile/.test(JSON.parse(sent).input[1].content),'不送登录和员工资料');
weather=null;await call();ok(saved&&!has('下午可能有雷雨，出门记得带伞')&&!has('今天最高 32 度，多喝水')&&saved.p_facts.weather===null,'拿不到预报就完全不谈天气');
today='2026-12-31';items=good;await call();ok(JSON.stringify(saved.p_facts.holidays).includes('元旦 New Year: is tomorrow')&&saved.p_facts.month_note==='last day of the month','跨年算得对');
items=good.slice(0,3);await call();ok(!saved,'太少就不存，留着下次再试');aiStatus=500;items=good;ok((await call()).status===202&&!saved,'AI 出错不影响员工');
console.log('PASS '+n+' staff greeting function checks');process.exit(0);

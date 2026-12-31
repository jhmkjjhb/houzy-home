// 一键导出凭证：全部是假资料。开真的 finance.html（jsdom），按按钮，解开下载的 zip 对清单。
// 跑法：NODE_PATH=<有 jsdom 和 xlsx@0.18.5 的 node_modules> node tests/voucher-export.cjs [存 zip 的文件夹]
const {JSDOM,VirtualConsole}=require('jsdom'),XLSX=require('xlsx'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),cp=require('node:child_process'),assert=require('node:assert/strict');
const ROOT=path.join(__dirname,'..','portal'),OUT=process.argv[2]||fs.mkdtempSync(path.join(os.tmpdir(),'ve-'));
let checks=0;const ok=(v,m)=>{assert(v,m);checks++;};
const NOW=new Date(Date.now()+8*36e5),ym=o=>{const d=new Date(Date.UTC(NOW.getUTCFullYear(),NOW.getUTCMonth()+o,1));return d.toISOString().slice(0,7);},M=ym(-1),P=ym(-2);
const uid=n=>`${n.toString(16).padStart(8,'0')}-0000-4000-8000-${String(n).padStart(12,'0')}`,h=n=>n.toString(16).padStart(8,'0').slice(0,6).toUpperCase();
const base=(n,o)=>({id:uid(n),status:'paid',category:'labour',payee:'测试水电师傅',amount:100,currency:'MYR',sst:0,doc_type:'invoice',doc_no:'',docs:[],spent_on:M+'-05',paid_on:M+'-08',paid_proof:null,paid_ref:'',paid_account:'UOB 马币',note:'',store_id:'s1',source:'request',...o});
// 编号前 6 位要不同，所以乘 256
const E=[
 base(256*1,{docs:['u/a1.jpg','u/a2.pdf'],paid_proof:'f/p1.jpg',amount:1250.5,project_id:'p1',note:'=1+1'}),
 base(256*2,{docs:['u/share.jpg'],paid_proof:'f/p2.jpg',order_id:'o1',payee:'假/厂:家*<b>'}),
 base(256*3,{docs:['u/share.jpg'],paid_proof:'f/p2.jpg',order_id:'o1',payee:'假厂家',doc_type:'voucher',note:'中国厂家没有发票，凭厂家单据付款'}),
 base(256*4,{docs:['u/gone.jpg'],paid_proof:'f/p4.jpg'}),
 base(256*5,{docs:['u/empty.jpg'],paid_proof:'f/p5.jpg'}),
 base(256*6,{docs:[],source:'bank',category:'overhead',overhead_type:'rent'}),
 base(256*7,{docs:[],source:'ledger',payee:'从总账来'}),
 base(256*8,{docs:['u/late.jpg'],paid_proof:'f/p8.jpg',spent_on:P+'-28',paid_on:M+'-02',payee:'跨月付款'}),
 base(256*9,{docs:['u/wait.jpg'],status:'pending',paid_on:null}),
 base(256*10,{docs:['u/appr.jpg'],status:'approved',paid_on:null}),
 base(256*11,{docs:['u/heic.jpg'],paid_proof:null,paid_ref:'只有参考号'}),
 base(256*12,{docs:['u/rej.jpg'],status:'rejected'}),
 base(256*13,{docs:['u/odd.jpg'],paid_proof:'f/p13.jpg'}),
 ...Array.from({length:1100},(_,i)=>base(256*(100+i),{docs:[`u/n${i}.jpg`],paid_proof:`f/n${i}.jpg`,spent_on:P+'-10',paid_on:P+'-11',payee:'旧单'+i,...(i===1099?{order_id:'o1'}:{})})),
];
const G=[{id:uid(256*5000),entry_date:M+'-05',currency:'MYR',direction:'out',entry_kind:'operating_expense',amount:100,status:'confirmed',docs:['f/ledger-1.jpg'],expense_id:uid(256*7),description:'已连到请款'},
 {id:uid(256*5001),entry_date:M+'-06',currency:'MYR',direction:'out',entry_kind:'fx_exchange',amount:1000,status:'confirmed',docs:['f/fx.pdf'],pair_key:'FX-1',counterparty:'国内银行'},
 {id:uid(256*5002),entry_date:M+'-06',currency:'CNY',direction:'in',entry_kind:'fx_exchange',amount:1570,status:'confirmed',docs:['f/fx.pdf'],pair_key:'FX-1',counterparty:'UOB 马币'},
 {id:uid(256*5003),entry_date:M+'-07',currency:'MYR',direction:'out',entry_kind:'fx_exchange',amount:500,status:'confirmed',docs:[],doc_due:true,counterparty:'国内银行'},
 {id:uid(256*5004),entry_date:M+'-07',currency:'MYR',direction:'in',entry_kind:'income',amount:900,status:'review',docs:[]},
 {id:uid(256*5005),entry_date:M+'-07',currency:'MYR',direction:'out',entry_kind:'transfer',amount:1,status:'void',docs:['f/void.jpg']}];
const tail=p=>Buffer.from('测试凭证 '+p),JPG=Buffer.from([255,216,255,224]);
const file=p=>p==='u/empty.jpg'?Buffer.alloc(0):p==='u/odd.jpg'?Buffer.from('not a picture'):p.endsWith('.pdf')?Buffer.concat([Buffer.from('%PDF-1.4\n'),tail(p)]):p==='u/heic.jpg'?Buffer.concat([Buffer.from([0,0,0,24]),Buffer.from('ftypheic'),tail(p)]):Buffer.concat([JPG,tail(p)]);
async function boot(role,fin){
 const errors=[],saves=[],blobs=new Map(),st={asked:[],gone:new Set(['u/gone.jpg']),writes:[]};
 const vc=new VirtualConsole();vc.on('jsdomError',e=>{if(!/Not implemented/.test(e.message))errors.push(e.message+' '+(e.detail?.stack||e.cause?.stack||''));});
 let html=fs.readFileSync(path.join(ROOT,'finance.html'),'utf8').replace(/<script[^>]*src="([^"?]+)[^"]*"[^>]*><\/script>/g,(m,s)=>['expense-types.js','voucher-export.js'].includes(s)?'<script>'+fs.readFileSync(path.join(ROOT,s),'utf8')+'</script>':'');
 const dom=new JSDOM(html,{url:'https://test.local/portal/finance.html?tab=vouchers',runScripts:'dangerously',pretendToBeVisual:true,virtualConsole:vc,beforeParse(w){
  w.TextEncoder=TextEncoder;w.XLSX=XLSX;w.scrollTo=()=>{};w.matchMedia=()=>({matches:false,addEventListener(){}});if(!w.crypto?.randomUUID)Object.defineProperty(w,'crypto',{value:globalThis.crypto});
  w.URL.createObjectURL=b=>{const k='blob:t/'+blobs.size;blobs.set(k,b);return k;};w.URL.revokeObjectURL=()=>{};
  w.HTMLAnchorElement.prototype.click=function(){saves.push({name:this.download,blob:blobs.get(this.href)});};
  const table=t=>{const q={f:[],n:1000,select(){return q},order(){return q},limit(n){q.n=Math.min(n,1000);return q},in(k,v){q.f.push(x=>v.includes(x[k]));return q},gt(k,v){q.f.push(x=>x[k]>v);return q},neq(k,v){q.f.push(x=>x[k]!==v);return q},eq(){return q},gte(){return q},is(){return q},maybeSingle:async()=>({data:null}),
   then(a,b){const src={renovation_expenses:E,company_ledger_entries:G,orders:[{id:'o1',order_no:'TEST-1'}]}[t]||[];return Promise.resolve({data:src.filter(x=>q.f.every(f=>f(x))).sort((x,y)=>x.id<y.id?-1:1).slice(0,q.n),error:null}).then(a,b)}};for(const k of ['insert','update','upsert','delete'])q[k]=()=>{st.writes.push(t+k);return q};return q;};
  w.supabase={createClient:()=>({auth:{getSession:async()=>({data:{session:{user:{id:'me'}}}})},from:table,channel(){const c={on(){return c},subscribe(){return c}};return c},removeChannel(){},functions:{invoke:async()=>({data:null})},
   storage:{from:b=>({download:async p=>{st.asked.push(b+':'+p);if(st.gone.has(p))return {data:null,error:{message:'Object not found',statusCode:'404'}};const f=file(p);return {data:{arrayBuffer:async()=>w.Uint8Array.from(f).buffer},error:null};}})},
   rpc:async n=>n==='finance_boot'?{data:{targets:{role,finance:fin,all_stores:[{id:'s1',name:'测试门店'}],stores:[],projects:[]},counts:{}}}:n==='renovation_expense_list'?{data:E.slice(0,1000).map(x=>({...x,store_name:'测试门店',contract_no:x.project_id&&'TEST-R1',customer_name:x.project_id&&'假客户'}))}:{data:null}})};
 }});
 const w=dom.window,$=s=>w.document.querySelector(s),text=()=>$('#view').textContent,wait=async(f,m)=>{for(let i=0;i<600;i++){if(f())return;await new Promise(r=>setTimeout(r,20));}throw new Error('等不到：'+m+'\n'+text().slice(0,300)+'\n'+errors.join('\n'));};
 return {w,$,text,wait,errors,saves,st};
}
// xlsx 0.18.5 读回链接时会把中文当成单字节，所以转回来（写出去的是对的）
async function unpack(s,name){const buf=Buffer.from(await new Promise((r,j)=>{const f=new s.w.FileReader();f.onload=()=>r(f.result);f.onerror=j;f.readAsArrayBuffer(s.saves.at(-1).blob);}));const z=path.join(OUT,name+'.zip'),d=path.join(OUT,name);fs.writeFileSync(z,buf);fs.rmSync(d,{recursive:true,force:true});
 cp.execFileSync('unzip',['-tq',z]);cp.execFileSync('python3',['-c','import zipfile,sys;z=zipfile.ZipFile(sys.argv[1]);assert z.testzip() is None;z.extractall(sys.argv[2])',z,d]);
 const wb=XLSX.readFile(path.join(d,'凭证清单.xlsx')),rows=XLSX.utils.sheet_to_json(wb.Sheets['凭证清单'],{defval:''}),all=[];(function walk(x){for(const f of fs.readdirSync(x,{withFileTypes:true})){const p=path.join(x,f.name);f.isDirectory()?walk(p):all.push(path.relative(d,p));}})(d);
 return {d,wb,rows,files:all.filter(f=>f!=='凭证清单.xlsx'),links:Object.values(wb.Sheets['凭证清单']).filter(c=>c?.l).map(c=>Buffer.from(c.l.Target,'latin1').toString('utf8'))};}
(async()=>{
 const s=await boot('finance',true);await s.wait(()=>s.$('[data-ve-go]'),'导出按钮');
 ok(/全部时间/.test(s.text())&&/1114 笔/.test(s.text()),'一千笔以上也全部读到：'+s.text().slice(0,260));
 s.$('[data-ve-mode="last"]').click();ok(/还有 1 笔待批准/.test(s.text())&&/没有上传单据/.test(s.text()),'上个月');
 s.$('[data-ve-go]').click();await s.wait(()=>s.$('[data-ve-done]'),'导出完成');
 ok(s.saves.length===1&&/^HOUZY凭证_\d{4}-\d\d-01_\d{4}-\d\d-\d\d\.zip$/.test(s.saves[0].name),'一个 zip：'+s.saves[0]?.name);
 let z=await unpack(s,'last');const by=n=>z.rows.find(r=>r['编号'].endsWith('-'+h(256*n)));
 ok(z.rows.length===14,'该有的每一笔都在：'+z.rows.length);
 ok(!by(9)&&!by(12)&&!by(5004)&&!by(5005),'待批准、退回、作废、没凭证的银行流水不列');
 ok(z.links.every(l=>fs.existsSync(path.join(z.d,l))),'清单上每个链接都有文件');ok(new Set(z.links).size===z.files.length,'每个文件清单上都有');
 ok(z.files.every(f=>f.split('/')[1].startsWith(z.rows.find(r=>f.includes(r['编号']))['编号'])),'文件名开头就是编号');
 for(const l of new Set(z.links)){const t=fs.readFileSync(path.join(z.d,l));ok(t.length>4,'文件有内容');}
 ok(by(1)['金额']===1250.5&&by(1)['单号']==='TEST-R1'&&by(1)['凭证情况']==='齐全'&&by(1)['备注']==='=1+1','金额、单号、备注照原样');
 ok(by(3)['单据类型']==='中国厂家单据（没有发票）'&&by(1)['单据类型']==='正式发票','没有发票的写明没有发票：'+by(3)['单据类型']);
 ok(z.files.some(f=>f.includes(h(256))&&f.endsWith('_单据2.pdf')),'PDF 还是 PDF');ok(!z.files.some(f=>/[\\:*?"<>|]/.test(f)),'文件名没有怪符号');
 ok(z.files.filter(f=>f.includes(h(512))).length===2&&!z.files.some(f=>f.includes(h(768)))&&by(3)['文件1']==='单据1','同一张单据只放一份，两笔都指到');
 ok(/单据1没下载到：系统里找不到这个文件/.test(by(4)['凭证情况'])&&/没下载到/.test(by(4)['文件1']),'找不到的文件写在清单里');ok(/文件是空的/.test(by(5)['凭证情况']),'空文件写在清单里');
 ok(/没有上传单据/.test(by(6)['凭证情况'])&&by(6)['归属']==='门店开销','银行流水记的写明没有单据');ok(by(7)['凭证情况']==='齐全'&&by(7)['文件1']==='总账凭证1'&&!by(5000),'总账凭证并到那笔支出，不重复列');
 ok(/别的月份/.test(by(8)['凭证情况']),'跨月付款也带上');ok(z.files.some(f=>f.includes(h(256*11))&&f.endsWith('.heic'))&&/没有付款回单/.test(by(11)['凭证情况']),'HEIC 用对的格式名');ok(/认不出格式/.test(by(13)['凭证情况']),'打不开的提醒');
 ok(by(5001)['文件1']&&by(5002)['文件1']&&by(5002)['币种']==='CNY'&&/还没补发票/.test(by(5003)['凭证情况']),'换汇两边和待补发票');
 const gap=XLSX.utils.sheet_to_json(z.wb.Sheets['要补的']);ok(gap.length===6,'要补的：'+gap.map(r=>r['编号']+r['凭证情况']).join(' | '));
 ok(/有 2 个文件没下载到/.test(s.text()),'画面说明没下载到几个');
 // 修好后再按一次：只重新下载缺的
 s.st.gone.clear();s.st.asked.length=0;s.$('[data-ve-go]').click();await s.wait(()=>s.saves.length===2&&s.$('[data-ve-done]'),'第二次');ok(s.st.asked.length===2,'只补下载缺的：'+s.st.asked);
 // 全部
 s.$('[data-ve-mode="all"]').click();s.$('[data-ve-go]').click();await s.wait(()=>s.saves.length===3&&s.$('[data-ve-done]'),'全部');z=await unpack(s,'all');ok(z.rows.length===1114&&z.files.length===new Set(z.links).size&&z.links.every(l=>fs.existsSync(path.join(z.d,l))),'全部：'+z.rows.length);ok(z.rows.find(r=>r['收款人 / 对方']==='旧单1099')['单号']==='TEST-1','名单只给一千笔，更旧的单号另外查到');
 ok(s.st.asked.every(a=>a.startsWith('renovation-expenses:'))&&!s.st.writes.length,'只读，不写任何资料');
 s.$('[data-ve-mode="pick"]').click();const f=s.$('[data-ve-from]');f.value='2030-01-01';f.dispatchEvent(new s.w.Event('change',{bubbles:true}));ok(s.$('[data-ve-go]').disabled&&/开始日期比结束日期晚/.test(s.text()),'日期倒过来不能按');
 ok(!s.errors.length,s.errors.join('\n'));
 // 不是财务：没有这一栏，直接开网址也进不去
 for(const [role] of [['store_manager'],['staff']]){const t=await boot(role,false);await t.wait(()=>t.$('#tabs button')&&!/正在读取/.test(t.text()),role);ok(!t.$('[data-ve-go]')&&!t.$('[data-tab="vouchers"]')&&!t.st.asked.length,role+' 看不到');t.w.close();}
 s.w.close();console.log('voucher export: '+checks+' checks passed · '+OUT);process.exit(0);
})().catch(e=>{console.error(e);process.exit(1);});

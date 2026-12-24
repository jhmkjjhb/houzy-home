// 云端翻译函数：不在清单里的字（客户资料）绝不能到 AI；存过的不再请求；空位不对的译文不能存。
import assert from 'node:assert/strict';import { readFile,writeFile,mkdtemp } from 'node:fs/promises';import os from 'node:os';import path from 'node:path';import { stripTypeScriptTypes } from 'node:module';
const src=stripTypeScriptTypes(await readFile(new URL('../supabase/functions/ui-translate/index.ts',import.meta.url),'utf8'));
let handler;const E={SUPABASE_URL:'https://db.test',SUPABASE_SERVICE_ROLE_KEY:'svc',SUPABASE_ANON_KEY:'anon',OPENAI_API_KEY:'k'};
globalThis.Deno={env:{get:k=>E[k]},serve:f=>handler=f};
const sent=[],store=new Map([['保存',{source:'保存',zh_tw:'儲存',en:'Save',ms:'Simpan',th:'บันทึก'}]]);let limit=true,wrong=null,pendingRows=['岩板餐桌'];const kinds=[];
globalThis.fetch=async(u,o={})=>{u=String(u);const J=(d,s=200)=>new Response(JSON.stringify(d),{status:s});
 if(u.includes('ui_translation_can_note'))return J(o.headers.Authorization==='Bearer staff');if(u.includes('private_words'))return J(['陈大文','百合花园 12 号'].filter(w=>JSON.parse(o.body).p_texts.some(t=>t.includes(w))));
 if(u.includes('ui-keys.json'))return J(['保存','取消','已收 {} 期，共 {}','坏的 {}','中文残留']);
 if(u.includes('ui_translation_find'))return J(JSON.parse(o.body).p_sources.filter(s=>store.has(s)).map(s=>store.get(s)));
 if(u.includes('reserve'))return J(limit);if(u.includes('pending'))return J(pendingRows);
 if(u.includes('/ui_translations')){for(const r of JSON.parse(o.body)){store.set(r.source,r);kinds.push(r.kind);}return new Response(null,{status:201});}
 if(u.includes('openai')){const items=JSON.parse(JSON.parse(o.body).input[1].content);sent.push(...items.map(i=>i.text));
  return J({output:[{type:'message',content:[{type:'output_text',text:JSON.stringify({items:items.map(i=>({n:i.n,zh_tw:'繁'+(i.text.match(/\{\d\}/g)||[]).join(''),en:i.text.startsWith('坏的')?'Bad':i.text==='中文残留'?'还有中文':'EN '+(i.text.match(/\{\d\}/g)||[]).reverse().join(' of '),ms:'MS'+(i.text.match(/\{\d\}/g)||[]).join(''),th:'TH'+(i.text.match(/\{\d\}/g)||[]).join('')}))})}]}]});}
 throw Error('unexpected '+u);};
const f=path.join(await mkdtemp(path.join(os.tmpdir(),'uit-')),'f.mjs');await writeFile(f,src);await import(f);
const call=(b,o='https://houzyhome.com')=>handler(new Request('https://x',{method:'POST',headers:{origin:o},body:JSON.stringify(b)}));let n=0;const ok=(v,m)=>{assert.ok(v,m);n++;};
let r=await(await call({texts:['保存','取消','已收 {} 期，共 {}','陈大文','请打 0123456789 给王太太','坏的 {}','中文残留']})).json();
ok(!sent.some(t=>/陈大文|王太太/.test(t)),'customer text never reaches the AI');ok(!sent.includes('保存'),'saved text is not translated again');
ok(sent.includes('已收 {1} 期，共 {2}'),'data slots are numbered');ok(r.rows['已收 {} 期，共 {}'].en==='EN {2} of {1}','slots may move');
ok(r.rows['保存'].en==='Save'&&r.rows['取消'],'old and new come back');ok(!r.rows['坏的 {}']&&!store.has('坏的 {}'),'lost slot is rejected');ok(!store.has('中文残留'),'leftover Chinese is rejected');
const k=sent.length;await call({texts:['取消']});ok(sent.length===k,'second request costs nothing');
await call({texts:['随便写的一句话']});ok(sent.length===k,'unknown text costs nothing');
ok((await(await call({products:true})).json()).saved===1&&kinds.at(-1)==='product','products come from the database only');
ok((await call({texts:['保存']},'https://evil.com')).status===403,'other sites refused');
pendingRows=['柜 680*390 共 2 片'];ok((await(await call({products:true})).json()).saved===0,'a translation that loses a size is not saved');
pendingRows=['甲'.repeat(300),'乙'.repeat(300),'丙'.repeat(300),'丁'.repeat(300),'戊'.repeat(300)];ok((await(await call({products:true})).json()).asked===4,'long texts are sent in smaller batches');
const notes=(texts,jwt='staff')=>handler(new Request('https://x',{method:'POST',headers:{origin:'https://houzyhome.com',authorization:'Bearer '+jwt},body:JSON.stringify({notes:true,texts})}));
const N='请陈大文确认，电话 012-345 6789，送到百合花园 12 号，共 3 片';ok((await notes([N],'factory')).status===403,'only staff can translate notes');
const before=sent.length;r=await(await notes([N])).json();const out=sent.slice(before).join();
ok(out&&!/陈大文|百合花园|6789/.test(out)&&/\{1\}/.test(out)&&out.includes('3 片'),'name, phone and address are masked before the AI '+out);
ok(!r.rows[N],'a note that loses its quantity is refused');
const N2='请联系陈大文，电话 0123456789';r=await(await notes([N2])).json();ok(/陈大文/.test(r.rows[N2].en)&&/0123456789/.test(r.rows[N2].en),'the hidden parts are put back '+JSON.stringify(r.rows));
ok(kinds.at(-1)==='note'&&![...store.keys()].some(k=>/陈大文|0123456789/.test(k)),'only the masked text is stored');
const again=sent.length;await notes([N2]);ok(sent.length===again,'the same note is not paid for twice');
ok((await notes(['好'.repeat(501)])).status===400,'too long');
limit=false;ok((await notes(['新的留言'])).status===429,'notes share the daily limit');store.delete('取消');ok((await call({texts:['取消']})).status===429,'daily limit');
console.log(n+' checks ok');process.exit(0);

// 客户链接中英文：界面句子要翻成英文；客户姓名、商品名等数据保持原样（只换整段完全一致的文字），
// 带数字/日期的句式按位置填回。没翻到的句子保持中文，不能变成乱码或空白。
import fs from 'node:fs';import vm from 'node:vm';import assert from 'node:assert/strict';
const w={location:{search:''},localStorage:{getItem:()=>null},URLSearchParams,MutationObserver:class{observe(){}takeRecords(){}},alert(){},confirm(){},
 document:{readyState:'loading',addEventListener(){},createElement:()=>({addEventListener(){},setAttribute(){},style:{}}),documentElement:{}}};w.window=w;
vm.runInNewContext(fs.readFileSync('portal/client-lang.js','utf8'),w);
const tr=w.HouzyClientLang.tr;let n=0;const eq=(a,b,m)=>{assert.equal(a,b,m);n++;};
eq(tr('确认并签名'),'Confirm and sign','签名按钮');
eq(tr('签署成功，谢谢！'),'Signed successfully. Thank you!','签署成功提示');
eq(tr('手机号后四位不正确，还可尝试 3 次。'),'The last four digits are incorrect. 3 attempt(s) remaining.','带数字的句式');
eq(tr('合同已于 2026-11-29 由 王小明 签署。'),'The contract was signed by 王小明 on 2026-11-29.','姓名原样、按位置填回');
eq(tr('第 2 期'),'Instalment 2','期数');
eq(tr('付款节点：签约定金'),'Payment milestone: Deposit on signing','填回的固定词也翻译');
eq(tr('王小明'),null,'客户姓名不翻');eq(tr('客厅沙发'),null,'商品名不翻');eq(tr('签署成功'),null,'不是整句不替换');
console.log(`PASS ${n} client language checks`);

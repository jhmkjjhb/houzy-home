'use strict';
// 门店开销小类：固定几种 + 财务 / 店长自己加的。财务页和公司总账共用。
// 自己加的小类，存的值就是名称。加好 / 删掉后在原位置发 et-added / et-removed 事件，由页面自己选中并重画。
window.ExpenseTypes = (() => {
 const BASE = { salary: '员工工资', statutory: '社保（EPF / SOCSO / EIS）', rent: '房租', utility: '水电网络', ads: '广告推广', other: '其他日常开销' };
 const all = { ...BASE }; let sb = null;
 const own = k => !!k && Object.hasOwn(all, k) && !Object.hasOwn(BASE, k);
 async function load(client) {
  sb = client || sb;
  const { data, error } = await sb.rpc('expense_custom_type_list'); if (error) return;
  Object.keys(all).forEach(k => { if (own(k)) delete all[k]; });
  (Array.isArray(data) ? data : []).forEach(n => { if (typeof n === 'string' && n && !/[<>"'&`\\]/.test(n)) all[n] = n; });
 }
 const addBtn = cls => `<button type="button" class="${cls || ''}" data-et-add style="border-style:dashed">＋ 自己加</button>`;
 const delBtn = k => own(k) ? `<button type="button" data-et-del="${k}" style="border:0;background:none;padding:6px 0;font:inherit;font-size:13px;text-decoration:underline;color:inherit;cursor:pointer">删掉「${k}」这个小类</button><span data-et-err style="display:block;color:#a8322a;font-size:13px"></span>` : '';
 const why = e => /expense_custom_type|schema cache/i.test(e.message || '') ? '自己加小类还没开通：需要先在数据库运行 SQL' : e.message || '没成功，请再试';
 async function add(box) {
  const inp = box.querySelector('input'), err = box.querySelector('[data-et-err]'), btn = box.querySelector('[data-et-ok]'), name = inp.value.trim();
  if (!name) { err.textContent = '请填小类名称'; return inp.focus(); }
  if (btn.disabled) return; btn.disabled = true; err.textContent = '';
  const { data, error } = await sb.rpc('expense_custom_type_add', { p_name: name });
  if (error) { btn.disabled = false; err.textContent = why(error); return; }
  all[data] = data; box.dispatchEvent(new CustomEvent('et-added', { bubbles: true, detail: data }));
 }
 document.addEventListener('click', async e => {
  const a = e.target.closest('[data-et-add]');
  if (a) {
   const box = document.createElement('div'); box.dataset.etBox = ''; box.style.cssText = 'display:flex;flex-wrap:wrap;gap:6px;align-items:center;flex:1 1 100%;grid-column:1/-1';
   box.innerHTML = `<input maxlength="20" placeholder="小类名称，例：维修保养" aria-label="小类名称" style="flex:1 1 150px;width:auto;min-width:0;margin:0;min-height:42px;padding:0 12px;border:1px solid #d0c8b8;border-radius:10px;font:inherit;font-size:16px;box-sizing:border-box"><button type="button" class="btn" data-et-ok style="flex:0 0 auto">加上</button><span data-et-err role="alert" style="flex:1 1 100%;color:#a8322a;font-size:13px"></span>`;
   a.replaceWith(box); return box.querySelector('input').focus();
  }
  const ok = e.target.closest('[data-et-ok]'); if (ok) return add(ok.closest('[data-et-box]'));
  const d = e.target.closest('[data-et-del]');
  if (d) {
   const k = d.dataset.etDel; d.disabled = true;
   const { error } = await sb.rpc('expense_custom_type_remove', { p_name: k });
   if (error) { d.disabled = false; d.nextElementSibling.textContent = why(error); return; }
   delete all[k]; d.dispatchEvent(new CustomEvent('et-removed', { bubbles: true, detail: k }));
  }
 });
 document.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing && e.target.closest?.('[data-et-box]')) { e.preventDefault(); add(e.target.closest('[data-et-box]')); } });
 return { BASE, all, load, addBtn, delBtn };
})();

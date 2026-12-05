const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const html = fs.readFileSync(path.join(__dirname, '../portal/staff.html'), 'utf8');
const start = html.indexOf('function draftDiscountInput()');
const end = html.indexOf('async function saveDraftDiscount(', start);
assert.ok(start >= 0 && end > start, 'draft discount functions exist');
const functions = html.slice(start, end);

function pricing(base, discount = 0) {
  const fields = {
    'draft-discount-rate': { value: '10' },
    'draft-discount-amount': { value: discount.toFixed(2), dataset: { base: String(base) } },
    'draft-discount-reason': { value: '经理批准' },
    'draft-price-preview': { textContent: '', style: {} },
  };
  const alerts = [];
  const context = { document: { getElementById: id => fields[id] }, alert: message => alerts.push(message) };
  vm.runInNewContext(functions, context);
  return { fields, alerts, context };
}

test('9折 calculates a cent-rounded discount and payable amount', () => {
  const { fields, context } = pricing(43707.76);
  fields['draft-discount-rate'].value = '9';
  context.updateDraftPricePreview(43707.76, 'rate');
  assert.equal(fields['draft-discount-amount'].value, '4370.78');
  assert.equal(fields['draft-price-preview'].textContent, 'RM 39336.98');
  assert.equal(context.draftDiscountInput().amount, 4370.78);
});

test('editing the discount amount updates the rate and payable amount', () => {
  const { fields, context } = pricing(100);
  fields['draft-discount-amount'].value = '25.00';
  context.updateDraftPricePreview(100, 'amount');
  assert.equal(fields['draft-discount-rate'].value, '7.5');
  assert.equal(fields['draft-price-preview'].textContent, 'RM 75.00');
});

test('invalid rates and discounts that reduce the total to zero cannot be saved', () => {
  const { fields, alerts, context } = pricing(100);
  fields['draft-discount-rate'].value = '0';
  context.updateDraftPricePreview(100, 'rate');
  assert.equal(fields['draft-price-preview'].textContent, '折扣无效');
  assert.equal(context.draftDiscountInput(), null);
  fields['draft-discount-rate'].value = '5';
  fields['draft-discount-amount'].value = '100.00';
  assert.equal(context.draftDiscountInput(), null);
  assert.equal(alerts.length, 2);
});

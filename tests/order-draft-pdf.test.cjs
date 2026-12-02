const { test } = require('node:test');
const assert = require('node:assert/strict');
const { render, snapshot } = require('../portal/order-pdf.js');

const company = {
  legalName: 'HOUZY HOME', registrationNumber: 'TEST', taxStatus: 'verified',
  bankName: 'Test Bank', accountName: 'HOUZY HOME', accountNumber: '123456', accountCurrency: 'MYR',
};
const base = {
  order_no: 'DRAFT-TEST', currency: 'MYR', payment_status: 'unpaid', amount: 900,
  order_discount_amount: 100, customers: { name: 'Customer', phone: '000' },
};
const items = [{ product_name: 'Cabinet', quantity: 1, unit_price: 1000, total_price: 1000 }];

test('draft PDF shows the discount without asking the customer to pay', () => {
  const order = { ...base, status: 'draft' };
  assert.equal(snapshot(order, []).stage, 'draft');
  const html = render(order, items, [], company);
  assert.match(html, /订单优惠 \/ Order Discount/);
  assert.match(html, /MYR -100\.00/);
  assert.match(html, /内部草稿，仅供核对内容与价格/);
  assert.doesNotMatch(html, /Company Payment Account/);
});

test('confirmed order PDF uses the discounted total as the amount due', () => {
  const order = { ...base, status: 'pending_payment' };
  assert.equal(snapshot(order, []).balance, 90000);
  const html = render(order, items, [], company);
  assert.match(html, /MYR 900\.00/);
  assert.match(html, /Company Payment Account/);
});

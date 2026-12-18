const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '../portal/renovation/additions.js'), 'utf8');

function render(entries) {
  const element = {
    innerHTML: '',
    querySelector: () => null,
    querySelectorAll: () => [],
  };
  const context = {
    window: {},
    document: { getElementById: () => element },
    crypto: { randomUUID: () => 'test-id' },
    RenoFinanceView: {
      esc: value => String(value ?? ''),
      money: value => `RM ${Number(value).toFixed(2)}`,
      discount: () => '',
    },
  };
  vm.runInNewContext(source, context);
  context.window.RenoAdditions.render({
    data: { original_total: 100, additions_total: 25, total: 125, entries },
    deductionsTotal: 0,
    project: { state: 'accepted' },
    actor: { role: 'admin' },
  });
  return element.innerHTML;
}

test('pending unsigned total includes only active unsigned additions', () => {
  const entry = (amount, signature_status, voided_at = null) => ({
    amount, signature_status, voided_at, category: 'work', name: 'Test',
    qty: 1, unit: '项', rate: amount, spec: '', payment_node: '确认后',
  });
  const html = render([
    entry(10.10, 'pending'), entry(3.25, 'pending'),
    entry(100, 'signed'), entry(50, 'pending', '2026-12-05'),
  ]);
  assert.match(html, /待客户签署<br><b>RM 13\.35<\/b>/);
  assert.match(html, /项目当前应收总额<br><b>RM 125\.00<\/b>/);
});

test('pending unsigned total is zero when there are no pending additions', () => {
  assert.match(render([]), /待客户签署<br><b>RM 0\.00<\/b>/);
});

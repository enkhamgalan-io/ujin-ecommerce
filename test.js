const assert = require('assert');
const { validateOrder } = require('./server.js');
const { calcTotals } = globalThis.SHOP;

// shipping rule: 7000 below 50,000, free from 50,000
assert.deepStrictEqual([calcTotals([{ id: 'tree-mini', qty: 1 }]).shipping, calcTotals([{ id: 'tree-mini', qty: 1 }]).total], [7000, 22000]);
assert.strictEqual(calcTotals([{ id: 'wreath-red', qty: 1 }, { id: 'tree-star', qty: 1 }]).shipping, 0); // 50,000 exactly
assert.strictEqual(calcTotals([{ id: 'tree-snow', qty: 2 }, { id: 'wreath-mini', qty: 1 }]).shipping, 7000); // 48,000
assert.strictEqual(calcTotals([]).total, 0);

const ok = { name: 'Бат', phone: '9911 2233', address: 'БЗД, 26-р хороо, 5-р байр, 12 тоот', items: [{ id: 'tree-mini', qty: 2 }] };
assert.strictEqual(validateOrder(ok).phone, '99112233');
assert.strictEqual(validateOrder({ ...ok, items: [{ id: 'tree-mini', qty: 2, price: 1 }] }).subtotal, 30000); // client price ignored
for (const bad of [{ phone: '123' }, { address: 'УБ' }, { name: '' }, { items: [] }, { items: [{ id: 'nope', qty: 1 }] }, { items: [{ id: 'tree-mini', qty: 0 }] }, { items: [{ id: 'tree-mini', qty: 1000 }] }]) {
  assert.throws(() => validateOrder({ ...ok, ...bad }), JSON.stringify(bad));
}
console.log('✓ all tests passed');

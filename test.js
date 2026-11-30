const assert = require('assert');
const { validateOrder, validateProduct, validateCategory, validateComment, validateSpecs, adjustStock, orderMessage, isPaid, shapeOf, findCustomerOrder, customerView, isExpired, sameSecret, safeLink, normalizeInvoice, STATUSES, SEED_CATEGORIES: CATS } = require('./server.js');
const { calcTotals, PRODUCTS, esc } = globalThis.SHOP;

// shipping rule: 7000 below 50,000, free from 50,000
assert.deepStrictEqual([calcTotals([{ id: 'tree-mini', qty: 1 }]).shipping, calcTotals([{ id: 'tree-mini', qty: 1 }]).total], [7000, 22000]);
assert.strictEqual(calcTotals([{ id: 'wreath-red', qty: 1 }, { id: 'tree-star', qty: 1 }]).shipping, 0); // 50,000 exactly
assert.strictEqual(calcTotals([{ id: 'tree-snow', qty: 2 }, { id: 'wreath-mini', qty: 1 }]).shipping, 7000); // 48,000
assert.strictEqual(calcTotals([]).total, 0);

const ok = { name: 'Бат', phone: '9911 2233', address: 'БЗД, 26-р хороо, 5-р байр, 12 тоот', items: [{ id: 'tree-mini', qty: 2 }] };
assert.strictEqual(validateOrder(ok, PRODUCTS).phone, '99112233');
assert.strictEqual(validateOrder({ ...ok, items: [{ id: 'tree-mini', qty: 2, price: 1 }] }, PRODUCTS).subtotal, 30000); // client price ignored
for (const bad of [{ phone: '123' }, { address: 'УБ' }, { name: '' }, { items: [] }, { items: [{ id: 'nope', qty: 1 }] }, { items: [{ id: 'tree-mini', qty: 0 }] }, { items: [{ id: 'tree-mini', qty: 1000 }] }]) {
  assert.throws(() => validateOrder({ ...ok, ...bad }, PRODUCTS), JSON.stringify(bad));
}
// orders only accept products from the list the server passes (e.g. hidden ones are excluded)
assert.throws(() => validateOrder(ok, PRODUCTS.filter((p) => p.id !== 'tree-mini')));

// product validation from the admin
const prod = validateProduct({ name: ' Шинэ гацуур ', price: 25000, desc: 'x', category: 'tree', star: true }, null, CATS);
assert.deepStrictEqual([prod.name, prod.price, prod.active, prod.model.type, prod.model.star], ['Шинэ гацуур', 25000, true, 'tree', true]);
assert.strictEqual(validateProduct({ name: 'Хэлхээ', price: 9000, category: 'wreath', star: true }, null, CATS).model.star, false);
const kept = validateProduct({ name: 'a', price: 1000, category: 'tree' }, { model: { type: 'tree', snow: 0.75 } }, CATS);
assert.strictEqual(kept.model.snow, 0.75); // editing keeps the existing 3D look
for (const bad of [{ name: '' }, { price: 12.5 }, { price: 50 }, { images: ['javascript:alert(1)'] }, { images: ['../server.js'] }, { images: Array(9).fill('uploads/a.jpg') }, { stock: -1 }, { stock: 1.5 }, { stock: 'many' }, { desc: 'x'.repeat(301) }, { category: 'nope' }, { category: undefined }]) {
  assert.throws(() => validateProduct({ name: 'a', price: 1000, category: 'tree', ...bad }, null, CATS), JSON.stringify(bad));
}
const withPics = validateProduct({ name: 'a', price: 1000, category: 'tree', images: ['uploads/abc-12.jpg', 'uploads/d-3.webp'], stock: 4 }, null, CATS);
assert.deepStrictEqual([withPics.images, withPics.stock], [['uploads/abc-12.jpg', 'uploads/d-3.webp'], 4]);
assert.strictEqual(validateProduct({ name: 'a', price: 1000, category: 'tree', stock: '' }, null, CATS).stock, null); // empty = not tracked
assert.strictEqual(validateProduct({ name: 'a', price: 1000, category: 'tree', stock: 0 }, null, CATS).stock, 0);
// photo-only categories carry no 3D model; switching a tree into one drops it
const card = validateProduct({ name: 'Карт', price: 3000, category: 'card', star: true }, { model: { type: 'tree' } }, CATS);
assert.deepStrictEqual([card.category, card.model], ['card', undefined]);

// categories
assert.deepStrictEqual(validateCategory({ name: ' Тоглоом ', model: 'wreath' }, CATS), { name: 'Тоглоом', model: 'wreath' });
assert.strictEqual(validateCategory({ name: 'Шинэ', model: 'castle' }, CATS).model, null);
assert.throws(() => validateCategory({ name: '' }, CATS));
assert.throws(() => validateCategory({ name: 'лааны тавиур' }, CATS)); // duplicate, case-insensitive
assert.strictEqual(validateCategory({ name: 'Лааны тавиур' }, CATS, 'candle').name, 'Лааны тавиур'); // renaming to itself is fine
assert.deepStrictEqual(STATUSES, ['new', 'confirmed', 'shipping', 'delivered', 'cancelled']);
assert.strictEqual(esc('<img src=x onerror="a">&'), '&#60;img src=x onerror=&#34;a&#34;&#62;&#38;');

// stock: lines for the same product add up; a shortfall changes nothing; returning adds back; untracked is ignored
const shelf = () => [{ id: 'a', name: 'A', stock: 3 }, { id: 'b', name: 'B', stock: null }];
let s1 = adjustStock(shelf(), [{ id: 'a', qty: 2 }, { id: 'b', qty: 50 }], -1);
assert.deepStrictEqual(s1.map((p) => p.stock), [1, null]);
const s2 = shelf();
assert.throws(() => adjustStock(s2, [{ id: 'a', qty: 2 }, { id: 'a', qty: 2 }], -1), /3 ширхэг/);
assert.strictEqual(s2[0].stock, 3);
assert.throws(() => adjustStock([{ id: 'a', name: 'A', stock: 0 }], [{ id: 'a', qty: 1 }], -1), /дууссан/);
assert.strictEqual(adjustStock(s1, [{ id: 'a', qty: 2 }], 1)[0].stock, 3);
assert.doesNotThrow(() => adjustStock(shelf(), [{ id: 'gone', qty: 1 }], -1)); // deleted product

// comments
assert.deepStrictEqual(validateComment({ name: ' Сараа ', text: ' Маш гоё! ' }), { name: 'Сараа', text: 'Маш гоё!' });
for (const bad of [{ name: '', text: 'ok ok' }, { name: 'a', text: 'x' }, { name: 'a', text: 'x'.repeat(501) }, { name: 'a', text: 'hello', website: 'spam.com' }]) {
  assert.throws(() => validateComment(bad), JSON.stringify(bad));
}

// specs
assert.deepStrictEqual(validateSpecs({ height: '25', width: 15.04, weight: '', makeTime: ' 3 цаг ', extra: [{ label: 'Материал', value: 'эсгий' }, { label: '', value: '' }] }),
  { height: 25, width: 15, weight: null, makeTime: '3 цаг', extra: [{ label: 'Материал', value: 'эсгий' }] });
assert.deepStrictEqual(validateSpecs({}), { height: null, width: null, weight: null, makeTime: '', extra: [] });
for (const bad of [{ height: -1 }, { width: 'wide' }, { weight: 200000 }, { makeTime: 'x'.repeat(41) }, { extra: [{ label: 'Материал', value: '' }] }, { extra: Array(11).fill({ label: 'a', value: 'b' }) }]) {
  assert.throws(() => validateSpecs(bad), JSON.stringify(bad));
}
assert.strictEqual(validateProduct({ name: 'a', price: 1000, category: 'tree', specs: { height: 30 } }, null, CATS).specs.height, 30);

// Telegram message: customer text is escaped for Telegram's HTML mode
const msg = orderMessage({ id: 'AB1', name: '<b>Бат</b>', phone: '99112233', address: 'A & B', note: '', lines: [{ name: 'Гацуур', qty: 2, sum: 30000 }], shipping: 7000, total: 37000 }, 'https://shop.mn/');
assert.ok(msg.includes('&lt;b&gt;Бат&lt;/b&gt;') && msg.includes('A &amp; B'));
assert.ok(msg.includes('Гацуур × 2 — 30,000₮') && msg.includes('Нийт: 37,000₮'));
assert.ok(msg.includes('href="https://shop.mn/admin.html#orders"'));
assert.ok(!msg.includes('📝')); // no note line when the note is empty

// QPay helpers
assert.strictEqual(isPaid({ rows: [{ payment_status: 'PAID' }] }), true);
assert.strictEqual(isPaid({ rows: [{ payment_status: 'NEW' }] }), false);
assert.strictEqual(isPaid({}), false);
assert.strictEqual(isPaid(null), false);
// other shapes the real API may use
for (const r of [{ payments: [{ status: 'PAID' }] }, { data: { rows: [{ payment_status: 'paid' }] } }, { invoice_status: 'PAID' }, { status: 'SUCCESS' }, { paid: true }, { data: [{ status: 'COMPLETED' }] }]) {
  assert.strictEqual(isPaid(r), true, JSON.stringify(r));
}
for (const r of [{ invoice_status: 'OPEN' }, { rows: [] }, { status: 'NEW' }, { paid: 'yes' }, { error: 'x' }]) assert.strictEqual(isPaid(r), false, JSON.stringify(r));
assert.strictEqual(shapeOf({ count: 1, rows: [{ payment_status: 'NEW' }] }), 'fields=count,rows rows=1 statuses=NEW');
assert.strictEqual(sameSecret('whsec_abc', 'whsec_abc'), true);
assert.strictEqual(sameSecret('whsec_abd', 'whsec_abc'), false);
assert.strictEqual(sameSecret('', ''), false); // no secret configured = reject everything
assert.strictEqual(sameSecret(undefined, 'whsec_abc'), false);
assert.deepStrictEqual(['khanbank://q?x=1', 'qpaywallet:q?x=1', 'https://qpay.mn/x', 'javascript://alert(1)', 'JavaScript:alert(1)', 'data:text/html,x', 'nope'].map(safeLink), [true, true, true, false, false, false, false]);
// invoice responses: documented shape, a data:-prefixed image, and QPay v2 field names all normalise the same way
assert.deepStrictEqual(normalizeInvoice({ invoice_id: 'i1', qr_image: 'iVBOR+/=', qr_text: '0002', urls: [{ name: 'Хаан', logo: 'l', link: 'khanbank://q' }, { name: 'x', link: 'javascript:alert(1)' }] }),
  { invoiceId: 'i1', qr_image: 'iVBOR+/=', qr_text: '0002', urls: [{ name: 'Хаан', logo: 'l', link: 'khanbank://q' }] });
assert.strictEqual(normalizeInvoice({ invoice_id: 'i1', qr_image: 'data:image/png;base64,iVBOR' }).qr_image, 'iVBOR');
const v2 = normalizeInvoice({ invoice_id: 'i2', qPay_QRimage: 'abc', qPay_QRcode: 'qrtext', qPay_deeplink: [{ name: 'Голомт', link: 'golomtbank://q' }] });
assert.deepStrictEqual([v2.qr_image, v2.qr_text, v2.urls[0].name], ['abc', 'qrtext', 'Голомт']);
assert.strictEqual(normalizeInvoice({ invoice_id: 'i3', qr_image: '<svg onload=x>' }).qr_image, ''); // not base64 → dropped
const H = 3600e3, t0 = Date.parse('2026-12-01T10:00:00Z');
const unpaid = { status: 'new', createdAt: '2026-12-01T10:00:00Z', payment: { status: 'pending' } };
assert.strictEqual(isExpired(unpaid, t0 + 1.9 * H, 2 * H), false);
assert.strictEqual(isExpired(unpaid, t0 + 2.1 * H, 2 * H), true);
assert.strictEqual(isExpired({ ...unpaid, payment: { status: 'paid' } }, t0 + 5 * H, 2 * H), false);
assert.strictEqual(isExpired({ ...unpaid, payment: { status: 'error' } }, t0 + 5 * H, 2 * H), false); // no invoice to wait for
assert.strictEqual(isExpired({ ...unpaid, status: 'cancelled' }, t0 + 5 * H, 2 * H), false);
assert.strictEqual(isExpired({ ...unpaid, payment: undefined }, t0 + 5 * H, 2 * H), false); // not a QPay order
// a retried invoice counts its window from payment.since, not from when the order was placed
assert.strictEqual(isExpired({ ...unpaid, payment: { status: 'pending', since: '2026-12-01T13:00:00Z' } }, t0 + 4 * H, 2 * H), false);
assert.strictEqual(isExpired({ ...unpaid, payment: { status: 'pending', since: '2026-12-01T13:00:00Z' } }, t0 + 5.5 * H, 2 * H), true);
const paidMsg = orderMessage({ id: 'A', name: 'a', phone: '1', address: 'x', lines: [], shipping: 0, total: 1, payment: { method: 'qpay', status: 'pending' } });
assert.ok(paidMsg.includes('Төлбөр: QPay — хүлээгдэж байна'));

// pickup: no shipping fee, no address needed; delivery still needs an address
assert.strictEqual(calcTotals([{ id: 'tree-mini', qty: 1 }], PRODUCTS, 'pickup').shipping, 0);
assert.strictEqual(calcTotals([{ id: 'tree-mini', qty: 1 }], PRODUCTS, 'delivery').shipping, 7000);
const pick = validateOrder({ name: 'Бат', phone: '99112233', delivery: 'pickup', address: 'ignored', items: [{ id: 'tree-mini', qty: 1 }] }, PRODUCTS);
assert.deepStrictEqual([pick.delivery, pick.address, pick.shipping, pick.total], ['pickup', '', 0, 15000]);
assert.throws(() => validateOrder({ name: 'Бат', phone: '99112233', delivery: 'delivery', address: '', items: [{ id: 'tree-mini', qty: 1 }] }, PRODUCTS), /хаяг/);
assert.strictEqual(validateOrder({ ...ok, delivery: 'drone' }, PRODUCTS).delivery, 'delivery'); // unknown → delivery
const pickMsg = orderMessage({ ...pick, id: 'P1', lines: pick.lines });
assert.ok(pickMsg.includes('Өөрөө ирж авна') && !pickMsg.includes('Хүргэлт:'));

// customer order lookup: needs the matching phone; id is case-insensitive and may start with #
const book = [{ id: 'MX3B417E', phone: '99112233', name: 'Бат', status: 'new', createdAt: '2026-12-01T10:00:00Z', lines: [{ id: 'a', name: 'Гацуур', price: 1, qty: 2, sum: 2 }], subtotal: 2, shipping: 0, total: 2, payment: { method: 'qpay', status: 'paid', invoiceId: 'secret-inv', qr: { qr_image: 'x' } } }];
assert.strictEqual(findCustomerOrder(book, '#mx3b417e', '9911 2233')?.id, 'MX3B417E');
assert.strictEqual(findCustomerOrder(book, 'MX3B417E', '99112234'), null);
assert.strictEqual(findCustomerOrder(book, 'MX3B417E', ''), null);
assert.strictEqual(findCustomerOrder(book, '', '99112233'), null);
const view = customerView(book[0]);
assert.deepStrictEqual(view.payment, { method: 'qpay', status: 'paid', deadline: undefined }); // no invoice id / QR blob
assert.ok(!('phone' in view) && !('name' in view) && !('price' in view.lines[0]));

// New Year countdown
const { daysToNewYear } = globalThis.SHOP;
assert.strictEqual(daysToNewYear(new Date(2026, 10, 15, 23, 59)), 47);
assert.strictEqual(daysToNewYear(new Date(2026, 11, 31, 8)), 1);
assert.strictEqual(daysToNewYear(new Date(2027, 0, 1, 12)), 0);
assert.strictEqual(daysToNewYear(new Date(2027, 0, 2)), 364);
assert.strictEqual(daysToNewYear(new Date(2028, 0, 2)), 365); // leap year 2028
console.log('✓ all tests passed');

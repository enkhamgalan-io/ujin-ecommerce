// Zero-dependency shop server: serves public/, the shop API, and the admin API.
// Data lives in JSON files next to this script: products.json (seeded from shop.js) and orders.json.
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
require('./public/shop.js');

// Settings come from .env next to this file (copy .env.example). Variables already set in the environment win.
const ENV_FILE = path.join(__dirname, '.env');
if (fs.existsSync(ENV_FILE)) process.loadEnvFile(ENV_FILE);
const { calcTotals, PRODUCTS: SEED } = globalThis.SHOP;

const PORT = process.env.PORT || 3000;
const ADMIN_KEY = process.env.ADMIN_KEY || 'shine-jil';
const PUBLIC = path.join(__dirname, 'public');
const UPLOADS = path.join(PUBLIC, 'uploads');
const ORDERS = path.join(__dirname, 'orders.json');
const PRODUCTS = path.join(__dirname, 'products.json');
const CATEGORIES = path.join(__dirname, 'categories.json');
const COMMENTS = path.join(__dirname, 'comments.json');
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.glb': 'model/gltf-binary', '.gltf': 'model/gltf+json', '.bin': 'application/octet-stream' };
const STATUSES = ['new', 'confirmed', 'shipping', 'delivered', 'cancelled'];

const readJSON = (file, fallback) => (fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : fallback);
function writeJSON(file, data) {
  fs.writeFileSync(file + '.tmp', JSON.stringify(data, null, 2));
  fs.renameSync(file + '.tmp', file); // atomic replace so a crash can't corrupt saved data
}
const readOrders = () => readJSON(ORDERS, []).map((o) => ({ status: 'new', ...o })); // orders from before statuses existed
// Categories pick the 3D look: 'tree' / 'wreath', or null for photo-only products.
const SEED_CATEGORIES = [
  { id: 'tree', name: 'Ширээний гацуур', model: 'tree' },
  { id: 'wreath', name: 'Хаалганы чимэглэл', model: 'wreath' },
  { id: 'ornament', name: 'Гацуурын чимэглэл', model: null },
  { id: 'candle', name: 'Лааны тавиур', model: null },
  { id: 'card', name: 'Мэндчилгээний карт', model: null },
  { id: 'gift-set', name: 'Бэлгийн багц', model: null },
  { id: 'hair', name: 'Үсний даруулга', model: null },
];
function readCategories() {
  if (!fs.existsSync(CATEGORIES)) writeJSON(CATEGORIES, SEED_CATEGORIES);
  return readJSON(CATEGORIES, []);
}
function readProducts() {
  if (!fs.existsSync(PRODUCTS)) writeJSON(PRODUCTS, SEED.map((p) => ({ ...p, active: true })));
  // Older files: no category (map from the 3D type), a single `img` instead of `images`, no stock (= not tracked).
  return readJSON(PRODUCTS, []).map(({ img, ...p }) => ({
    ...p,
    category: p.category || p.model?.type || 'tree',
    images: p.images || (img ? [img] : []),
    stock: p.stock ?? null,
    specs: p.specs || { height: null, width: null, weight: null, makeTime: '', extra: [] },
  }));
}

// Takes (-1) or returns (+1) stock for order lines. Products with stock null are not tracked;
// deleted products are skipped. Checks everything before changing anything.
function adjustStock(products, lines, sign) {
  const need = new Map();
  for (const l of lines) need.set(l.id, (need.get(l.id) || 0) + l.qty);
  const tracked = [...need].map(([id, qty]) => [products.find((p) => p.id === id), qty]).filter(([p]) => p && p.stock !== null);
  if (sign < 0) for (const [p, qty] of tracked) {
    if (p.stock < qty) throw new Error(p.stock ? `"${p.name}" ${p.stock} ширхэг л үлдсэн байна` : `"${p.name}" дууссан байна`);
  }
  for (const [p, qty] of tracked) p.stock += sign * qty;
  return products;
}

const send = (res, code, data) => { res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' }); res.end(JSON.stringify(data)); };
function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (c) => { raw += c; if (raw.length > limit) { reject(new Error('Хэт том хүсэлт')); req.destroy(); } });
    req.on('end', () => { try { resolve(JSON.parse(raw || '{}')); } catch { reject(new Error('Буруу хүсэлт')); } });
  });
}
function isAdmin(req) {
  const a = Buffer.from(String(req.headers['x-admin-key'] || '')), b = Buffer.from(ADMIN_KEY);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function validateOrder(body, products) {
  const name = String(body.name || '').trim();
  const phone = String(body.phone || '').replace(/[\s-]/g, '');
  const delivery = body.delivery === 'pickup' ? 'pickup' : 'delivery';
  const address = String(body.address || '').trim();
  const note = String(body.note || '').trim().slice(0, 500);
  if (!name || name.length > 100) throw new Error('Нэрээ оруулна уу');
  if (!/^\d{8}$/.test(phone)) throw new Error('Утасны дугаар 8 оронтой байх ёстой');
  if (delivery === 'delivery' && address.length < 10) throw new Error('Хүргэлтийн хаягаа дэлгэрэнгүй оруулна уу');
  if (address.length > 500) throw new Error('Хаяг 500 тэмдэгтээс ихгүй байна');
  if (!Array.isArray(body.items) || !body.items.length || body.items.length > 50) throw new Error('Сагс хоосон байна');
  return { name, phone, delivery, address: delivery === 'pickup' ? '' : address, note, ...calcTotals(body.items, products, delivery) };
}

const DEFAULT_MODEL = { tree: { snow: 0.2, colors: ['#c8102e', '#ffd166'] }, wreath: { snow: 0.15, cones: 4 } };
function validateProduct(body, existing, categories) {
  const name = String(body.name || '').trim();
  const price = Number(body.price);
  const desc = String(body.desc || '').trim();
  const images = Array.isArray(body.images) ? body.images.map(String) : [];
  const stock = body.stock === '' || body.stock == null ? null : Number(body.stock);
  const cat = categories.find((c) => c.id === body.category);
  if (!cat) throw new Error('Төрлөө сонгоно уу');
  if (!name || name.length > 80) throw new Error('Нэр 1–80 тэмдэгт байх ёстой');
  if (!Number.isInteger(price) || price < 100 || price > 10000000) throw new Error('Үнэ 100₮–10,000,000₮ хооронд бүхэл тоо байх ёстой');
  if (desc.length > 300) throw new Error('Тайлбар 300 тэмдэгтээс ихгүй байна');
  if (images.length > 8) throw new Error('Хамгийн ихдээ 8 зураг');
  if (images.some((i) => !/^uploads\/[\w-]+\.(jpg|png|webp)$/.test(i))) throw new Error('Зургийн хаяг буруу'); // only our own uploads
  if (stock !== null && (!Number.isInteger(stock) || stock < 0 || stock > 100000)) throw new Error('Үлдэгдэл 0 эсвэл түүнээс их бүхэл тоо байх ёстой');
  const specs = validateSpecs(body.specs || {});
  const type = cat.model;
  let model; // photo-only categories have no 3D model
  if (type) {
    const base = existing?.model?.type === type ? existing.model : { type, ...DEFAULT_MODEL[type] };
    model = { ...base, star: type === 'tree' && !!body.star };
  }
  return { name, price, desc, category: cat.id, images, stock, specs, active: body.active !== false, model };
}

// Product specs: height/width in cm, weight in grams (all optional), free-text make time ("3 цаг"),
// plus up to 10 custom label/value rows ("Материал: эсгий").
function validateSpecs(raw) {
  const num = (v, max, label) => {
    if (v === '' || v == null) return null;
    const n = Math.round(Number(v) * 10) / 10; // one decimal is plenty for a handmade item
    if (!Number.isFinite(n) || n <= 0 || n > max) throw new Error(`${label} 0-ээс их, ${max}-аас бага тоо байна`);
    return n;
  };
  const makeTime = String(raw.makeTime || '').trim();
  if (makeTime.length > 40) throw new Error('Хийсэн хугацаа 40 тэмдэгтээс ихгүй');
  const extra = (Array.isArray(raw.extra) ? raw.extra : [])
    .map((r) => ({ label: String(r?.label || '').trim(), value: String(r?.value || '').trim() }))
    .filter((r) => r.label || r.value);
  if (extra.length > 10) throw new Error('Нэмэлт үзүүлэлт 10 хүртэл');
  if (extra.some((r) => !r.label || !r.value || r.label.length > 30 || r.value.length > 60)) throw new Error('Нэмэлт үзүүлэлт бүр нэр (30 хүртэл), утга (60 хүртэл)-тай байна');
  return { height: num(raw.height, 1000, 'Өндөр'), width: num(raw.width, 1000, 'Өргөн'), weight: num(raw.weight, 100000, 'Жин'), makeTime, extra };
}

// ---------- Telegram: message the shop owner about each new order ----------
// .env: TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_IDS (comma-separated), optional SITE_URL for the admin link.
const tgEsc = (v) => String(v).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
function orderMessage(o, siteUrl = '') {
  const money = (n) => n.toLocaleString('en-US') + '₮';
  return [
    `🎄 <b>Шинэ захиалга #${tgEsc(o.id)}</b>`,
    '',
    `👤 ${tgEsc(o.name)} · ${tgEsc(o.phone)}`,
    o.delivery === 'pickup' ? '🏠 Өөрөө ирж авна' : `📍 ${tgEsc(o.address)}`,
    o.note ? `📝 ${tgEsc(o.note)}` : null,
    '',
    ...o.lines.map((l) => `• ${tgEsc(l.name)} × ${l.qty} — ${money(l.sum)}`),
    o.delivery === 'pickup' ? null : `Хүргэлт: ${o.shipping ? money(o.shipping) : 'үнэгүй'}`,
    o.payment?.method === 'qpay' ? `Төлбөр: QPay — ${o.payment.status === 'paid' ? 'төлсөн' : 'хүлээгдэж байна'}` : null,
    `<b>Нийт: ${money(o.total)}</b>`,
    siteUrl ? `\n<a href="${tgEsc(siteUrl.replace(/\/$/, ''))}/admin.html#orders">Админ дээр харах</a>` : null,
  ].filter((x) => x !== null).join('\n');
}
function notifyTelegram(order) {
  sendTelegram(orderMessage(order, process.env.SITE_URL));
}
function sendTelegram(text) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chats = String(process.env.TELEGRAM_CHAT_IDS || '').split(',').map((c) => c.trim()).filter(Boolean);
  if (!token || !chats.length) return;
  for (const chat_id of chats) {
    fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id, text, parse_mode: 'HTML', disable_web_page_preview: true }),
      signal: AbortSignal.timeout(10000),
    })
      .then(async (r) => { if (!r.ok) console.error('Telegram:', r.status, await r.text()); })
      .catch((e) => console.error('Telegram:', e.message)); // never let a notification failure affect the order
  }
}

// ---------- QPay (per the merchant's QPay developer pack) ----------
// .env: QPAY_API_KEY, QPAY_WEBHOOK_SECRET, optional QPAY_BASE_URL. SITE_URL builds the webhook address.
// Flow: create an invoice per order → customer pays by QR/bank app → QPay calls our webhook →
// we re-check the payment with /payments/check (never trust the webhook alone) → order marked paid.
const qpayOn = () => !!(process.env.QPAY_API_KEY && process.env.SITE_URL);
// Unpaid QPay orders are cancelled after this long (stock goes back, invoice is cancelled).
const expireMs = () => Math.max(1, Number(process.env.QPAY_EXPIRE_MINUTES) || 120) * 60 * 1000;
const payStart = (o) => Date.parse(o.payment?.since || o.createdAt); // a retried invoice gets a fresh payment window
const payDeadline = (o) => new Date(payStart(o) + expireMs()).toISOString();
const isExpired = (o, now = Date.now(), limit = expireMs()) =>
  o.status !== 'cancelled' && o.payment?.status === 'pending' && now - payStart(o) > limit;
async function qpay(method, pathname, body) {
  const base = (process.env.QPAY_BASE_URL || 'https://qpay-dashboard-production.up.railway.app').replace(/\/$/, '');
  const res = await fetch(base + pathname, {
    method,
    headers: { 'x-api-key': process.env.QPAY_API_KEY, 'Content-Type': 'application/json' },
    body: body && JSON.stringify(body),
    signal: AbortSignal.timeout(15000),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`QPay ${res.status}: ${data.error || data.message || 'алдаа'}`);
  return data;
}
// Reads "paid" from a payments/check or invoice response. The developer pack shows rows[].payment_status,
// but the real API may differ, so accept the common shapes: a list of payments, or a status on the object itself.
const PAID = /^(PAID|SUCCESS|SUCCEEDED|COMPLETED)$/i;
function isPaid(r) {
  if (!r || typeof r !== 'object') return false;
  const rows = [r.rows, r.payments, r.data?.rows, r.data].find(Array.isArray) || [];
  return rows.some((x) => PAID.test(String(x?.payment_status ?? x?.status ?? '')))
    || PAID.test(String(r.payment_status ?? r.invoice_status ?? r.status ?? r.data?.status ?? ''))
    || r.paid === true || r.is_paid === true;
}
// Shape of a response for the log: field names and any status values, never amounts' owners or keys.
function shapeOf(r) {
  if (!r || typeof r !== 'object') return String(r);
  const rows = [r.rows, r.payments, r.data?.rows, r.data].find(Array.isArray) || [];
  const statuses = [...new Set([r.payment_status, r.invoice_status, r.status, ...rows.map((x) => x?.payment_status ?? x?.status)].filter(Boolean))];
  return `fields=${Object.keys(r).join(',')} rows=${rows.length} statuses=${statuses.join('|') || '-'}`;
}
function sameSecret(given, expected) {
  const a = Buffer.from(String(given || '')), b = Buffer.from(String(expected || ''));
  return b.length > 0 && a.length === b.length && crypto.timingSafeEqual(a, b);
}
// Only deep links / web links QPay returns for bank apps; never javascript: or data:.
// Bank-app deep links ("khanbank://q?...", "qpaywallet:q?...") and web links; never script-capable schemes.
const safeLink = (u) => /^[a-z][a-z0-9+.-]*:/i.test(String(u)) && !/^(javascript|data|vbscript|file|blob):/i.test(String(u));

// The invoice response may name fields differently from the developer pack (or come from QPay v2 directly),
// so read the known variants and return one shape. qr_image is raw base64 (no data: prefix).
function normalizeInvoice(inv = {}) {
  const img = String(inv.qr_image || inv.qPay_QRimage || inv.qr_image_base64 || '').replace(/^data:image\/\w+;base64,/, '');
  const rawUrls = inv.urls || inv.deeplinks || inv.qPay_deeplink || inv.bank_urls || [];
  const urls = (Array.isArray(rawUrls) ? rawUrls : [])
    .map((u) => ({ name: String(u.name || u.description || 'Банк'), logo: String(u.logo || ''), link: String(u.link || u.url || u.deeplink || '') }))
    .filter((u) => safeLink(u.link));
  return { invoiceId: inv.invoice_id || inv.id, qr_image: /^[A-Za-z0-9+/=]+$/.test(img) ? img : '', qr_text: String(inv.qr_text || inv.qPay_QRcode || ''), urls };
}

// Re-checks an order's invoice with QPay and records the payment. Safe to call repeatedly.
const lastLogged = new Map(); // order id -> time of the last status log line
const lastCheck = new Map(); // order id -> time of the last check, to avoid hammering QPay while the customer waits
async function refreshPayment(orderId, { force = false } = {}) {
  let o = readJSON(ORDERS, []).find((x) => x.id === orderId);
  if (!o?.payment?.invoiceId || o.payment.status !== 'pending' || !qpayOn()) return o;
  if (!force && Date.now() - (lastCheck.get(orderId) || 0) < 4000) return o;
  lastCheck.set(orderId, Date.now());
  const inv = encodeURIComponent(o.payment.invoiceId);
  const check = await qpay('GET', `/api/v1/payments/check?invoice_id=${inv}`);
  let paid = isPaid(check), seen = `check ${shapeOf(check)}`;
  if (!paid) { // second opinion: the invoice's own status
    const detail = await qpay('GET', `/api/v1/invoices/${inv}`).catch((e) => ({ error: e.message }));
    paid = isPaid(detail);
    seen += ` | invoice ${shapeOf(detail)}`;
  }
  if (force || paid || Date.now() - (lastLogged.get(orderId) || 0) > 60000) { // log on webhook/button, on payment, else once a minute
    console.log('QPay status', orderId, paid ? 'PAID' : 'not paid', '·', seen);
    lastLogged.set(orderId, Date.now());
  }
  if (!paid) return o;
  const orders = readJSON(ORDERS, []); // re-read: another request may have written meanwhile
  o = orders.find((x) => x.id === orderId);
  if (o.payment.status === 'paid') return o;
  o.payment = { ...o.payment, status: 'paid', paidAt: new Date().toISOString() };
  writeJSON(ORDERS, orders);
  lastCheck.delete(orderId);
  sendTelegram(`💳 <b>Төлбөр төлөгдлөө #${tgEsc(o.id)}</b>\n${tgEsc(o.name)} · ${o.total.toLocaleString('en-US')}₮ (QPay)`);
  return o;
}

// Creates (or, after a failure, re-creates) the QPay invoice for an order and saves the result on the order.
// Returns what the checkout needs to show the QR, or null if QPay failed (payment.status becomes 'error').
const lastRetry = new Map(); // order id -> time of the last "Дахин оролдох"
async function createInvoice(order) {
  let pay = null;
  try {
    const inv = await qpay('POST', '/api/v1/invoices', {
      sender_invoice_no: order.id,
      amount: order.total,
      invoice_description: `Шинэ жилийн гар урлал · захиалга #${order.id}`,
      callback_url: `${process.env.SITE_URL.replace(/\/$/, '')}/api/qpay/webhook?order=${encodeURIComponent(order.id)}`,
    });
    const n = normalizeInvoice(inv);
    // One line per invoice shows what QPay actually returned (field names only, no values)
    console.log('QPay invoice', order.id, 'fields:', Object.keys(inv).join(','), `| qr_image:${n.qr_image.length} qr_text:${n.qr_text.length} banks:${n.urls.length}`);
    if (!n.invoiceId) throw new Error('invoice_id алга');
    order.payment = { method: 'qpay', invoiceId: n.invoiceId, status: 'pending', since: new Date().toISOString() };
    pay = { qr_image: n.qr_image, qr_text: n.qr_text, urls: n.urls, deadline: payDeadline(order) };
    order.payment.qr = pay; // kept so the customer can reopen the QR
  } catch (e) {
    console.error('QPay invoice:', order.id, e.message); // the order stands; the customer or admin can retry
    order.payment = { method: 'qpay', status: 'error', error: String(e.message).slice(0, 200) };
  }
  const orders = readJSON(ORDERS, []);
  Object.assign(orders.find((x) => x.id === order.id), { payment: order.payment });
  writeJSON(ORDERS, orders);
  return pay;
}

// Cancels unpaid QPay orders past the deadline. Each is re-checked with QPay first: it may have been paid at the last minute.
async function expireUnpaid() {
  if (!qpayOn()) return;
  for (const { id } of readJSON(ORDERS, []).filter((o) => isExpired(o))) {
    try {
      const checked = await refreshPayment(id, { force: true });
      if (checked?.payment?.status !== 'pending') continue;
      const orders = readJSON(ORDERS, []);
      const o = orders.find((x) => x.id === id);
      if (!isExpired(o)) continue;
      const products = readProducts();
      adjustStock(products, o.lines, 1);
      writeJSON(PRODUCTS, products);
      Object.assign(o, { status: 'cancelled', statusAt: new Date().toISOString(), payment: { ...o.payment, status: 'expired' } });
      writeJSON(ORDERS, orders);
      qpay('DELETE', `/api/v1/invoices/${encodeURIComponent(o.payment.invoiceId)}`).catch((e) => console.error('QPay cancel:', e.message));
      sendTelegram(`⌛ <b>Төлбөр ирээгүй тул цуцлагдлаа #${tgEsc(o.id)}</b>\n${tgEsc(o.name)} · ${o.total.toLocaleString('en-US')}₮`);
    } catch (e) {
      console.error('Expire order', id, e.message); // try again on the next sweep
    }
  }
}

// Customer comments are held for approval before they show. `website` is a hidden honeypot field bots fill in.
function validateComment(body) {
  if (body.website) throw new Error('Илгээж чадсангүй');
  const name = String(body.name || '').trim();
  const text = String(body.text || '').trim();
  if (!name || name.length > 40) throw new Error('Нэрээ оруулна уу (40 тэмдэгт хүртэл)');
  if (text.length < 2 || text.length > 500) throw new Error('Сэтгэгдэл 2–500 тэмдэгт байна');
  return { name, text };
}
const recentComments = new Map(), recentLookups = new Map(); // ip -> timestamps
function rateLimit(ip, max = 3, windowMs = 10 * 60 * 1000, hits = recentComments, message = 'Хэт олон сэтгэгдэл илгээлээ. Түр хүлээгээд дахин оролдоно уу.') {
  const now = Date.now();
  if (hits.size > 500) for (const [k, v] of hits) if (now - v[v.length - 1] > windowMs) hits.delete(k);
  const list = (hits.get(ip) || []).filter((t) => now - t < windowMs);
  if (list.length >= max) throw new Error(message);
  hits.set(ip, [...list, now]);
}

// Customer order lookup. Order numbers are time-based and guessable, so the phone number used on the
// order is required too; both must match, and the error never says which one was wrong.
function findCustomerOrder(orders, id, phone) {
  const wantId = String(id || '').trim().toUpperCase().replace(/^#/, '');
  const wantPhone = String(phone || '').replace(/\D/g, '');
  if (!wantId || wantPhone.length !== 8) return null;
  return orders.find((o) => o.id === wantId && o.phone === wantPhone) || null;
}
// What the customer sees: their own order, without internal payment details.
const customerView = (o) => ({
  id: o.id, createdAt: o.createdAt, status: o.status, delivery: o.delivery || 'delivery', address: o.address,
  lines: o.lines.map(({ name, qty, sum }) => ({ name, qty, sum })), subtotal: o.subtotal, shipping: o.shipping, total: o.total,
  payment: o.payment ? { method: o.payment.method, status: o.payment.status, deadline: o.payment.status === 'pending' ? payDeadline(o) : undefined } : null,
});

// The 3D look is fixed when a category is created; later edits only rename it.
function validateCategory(body, categories, id) {
  const name = String(body.name || '').trim();
  if (!name || name.length > 40) throw new Error('Төрлийн нэр 1–40 тэмдэгт байх ёстой');
  if (categories.some((c) => c.id !== id && c.name.toLowerCase() === name.toLowerCase())) throw new Error('Ийм нэртэй төрөл байна');
  return { name, model: ['tree', 'wreath'].includes(body.model) ? body.model : null };
}

const IMAGE = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
function saveUpload(dataUrl) {
  const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl));
  if (!m) throw new Error('Зөвхөн JPG, PNG, WEBP зураг');
  const buf = Buffer.from(m[2], 'base64');
  if (buf.length > 3 * 1024 * 1024) throw new Error('Зураг 3MB-аас бага байх ёстой');
  fs.mkdirSync(UPLOADS, { recursive: true });
  const name = `${Date.now().toString(36)}-${crypto.randomBytes(4).toString('hex')}.${IMAGE[m[1]]}`;
  fs.writeFileSync(path.join(UPLOADS, name), buf);
  return `uploads/${name}`;
}

async function api(req, res, url) {
  const { pathname } = url, method = req.method;

  if (method === 'GET' && pathname === '/api/products') return send(res, 200, readProducts().filter((p) => p.active));
  if (method === 'GET' && pathname === '/api/categories') return send(res, 200, readCategories());

  if (method === 'POST' && pathname === '/api/orders') {
    const body = await readBody(req, 20000);
    const now = new Date().toISOString();
    const products = readProducts();
    const order = { id: Date.now().toString(36).toUpperCase(), createdAt: now, status: 'new', statusAt: now, ...validateOrder(body, products.filter((p) => p.active)) };
    adjustStock(products, order.lines, -1);
    writeJSON(PRODUCTS, products); // stock first: a crash in between can only under-sell, never over-sell
    writeJSON(ORDERS, [...readJSON(ORDERS, []), order]);

    const pay = qpayOn() ? await createInvoice(order) : null;
    notifyTelegram(order);
    return send(res, 201, { id: order.id, total: order.total, qpay: pay, qpayError: qpayOn() && !pay });
  }

  const iv = /^\/api\/orders\/([\w-]+)\/invoice$/.exec(pathname);
  if (iv && method === 'POST') { // "Дахин оролдох": re-create the invoice after QPay failed (customer or admin)
    if (!qpayOn()) return send(res, 400, { error: 'QPay тохируулаагүй байна' });
    const o = readJSON(ORDERS, []).find((x) => x.id === iv[1]);
    if (!o) return send(res, 404, { error: 'Захиалга олдсонгүй' });
    if (o.status === 'cancelled' || o.payment?.status !== 'error') return send(res, 409, { error: 'Энэ захиалгад шинэ нэхэмжлэх үүсгэх шаардлагагүй' });
    if (Date.now() - (lastRetry.get(o.id) || 0) < 5000) return send(res, 429, { error: 'Түр хүлээгээд дахин оролдоно уу' });
    lastRetry.set(o.id, Date.now());
    const pay = await createInvoice(o);
    if (!pay) return send(res, 502, { error: 'QPay-тэй холбогдож чадсангүй. Түр хүлээгээд дахин оролдоно уу.' });
    return send(res, 200, { id: o.id, total: o.total, qpay: pay });
  }

  const pm = /^\/api\/orders\/([\w-]+)\/payment$/.exec(pathname);
  if (pm && method === 'GET') { // the checkout polls this while the QR is on screen
    const o = await refreshPayment(pm[1]).catch((e) => { console.error('QPay check:', e.message); return readJSON(ORDERS, []).find((x) => x.id === pm[1]); });
    if (!o) return send(res, 404, { error: 'Захиалга олдсонгүй' });
    const status = o.payment?.status || 'none';
    // The QR itself only while it can still be paid (lets the customer reopen it after closing the page)
    return send(res, 200, { status, total: o.total, ...(status === 'pending' && url.searchParams.has('qr') ? { qpay: o.payment.qr } : {}) });
  }

  if (method === 'GET' && pathname === '/api/config') return send(res, 200, { qpay: qpayOn(), payMinutes: expireMs() / 60000, pickup: process.env.PICKUP_ADDRESS || '' });

  if (method === 'POST' && pathname === '/api/qpay/webhook') {
    // The webhook only *triggers* a check: an order becomes paid only when QPay's API confirms it.
    // So even a webhook with a wrong secret starts a (rate-limited) check; that keeps payments landing
    // if the secret is misconfigured, while a forged webhook still cannot mark anything paid.
    const secretOk = sameSecret(req.headers['x-webhook-secret'], process.env.QPAY_WEBHOOK_SECRET);
    const body = await readBody(req, 5000).catch(() => ({}));
    const invoiceId = body.invoice_id || body.object_id || body.invoice?.id;
    const orders = readJSON(ORDERS, []);
    const o = orders.find((x) => invoiceId && x.payment?.invoiceId === invoiceId) || orders.find((x) => x.id === url.searchParams.get('order'));
    console.log('QPay webhook', `secret=${secretOk ? 'ok' : 'MISMATCH'}`, `invoice=${invoiceId || '-'}`, `order=${o?.id || 'not found'}`, `body=${Object.keys(body).join(',')}`);
    if (o) await refreshPayment(o.id, { force: secretOk }).catch((e) => console.error('QPay check:', e.message));
    if (!secretOk) return send(res, 403, { error: 'invalid secret' });
    return send(res, o ? 200 : 404, o ? { ok: true } : { error: 'unknown invoice' });
  }

  if (method === 'POST' && pathname === '/api/orders/lookup') {
    rateLimit(req.headers['x-real-ip'] || req.socket.remoteAddress, 10, 10 * 60 * 1000, recentLookups, 'Хэт олон оролдлого. 10 минутын дараа дахин оролдоно уу.');
    const { id, phone } = await readBody(req, 500);
    const o = findCustomerOrder(readOrders(), id, phone);
    if (!o) return send(res, 404, { error: 'Захиалга олдсонгүй. Захиалгын дугаар, утасны дугаараа шалгана уу.' });
    return send(res, 200, customerView(o));
  }

  const cm = /^\/api\/products\/([\w-]+)\/comments$/.exec(pathname);
  if (cm && method === 'GET') {
    const list = readJSON(COMMENTS, []).filter((c) => c.productId === cm[1] && c.status === 'approved');
    return send(res, 200, list.reverse().map(({ id, name, text, createdAt }) => ({ id, name, text, createdAt })));
  }
  if (cm && method === 'POST') {
    const v = validateComment(await readBody(req, 4000));
    if (!readProducts().some((p) => p.id === cm[1] && p.active)) return send(res, 404, { error: 'Бүтээгдэхүүн олдсонгүй' });
    rateLimit(req.headers['x-real-ip'] || req.socket.remoteAddress); // nginx sets X-Real-IP; Node listens on 127.0.0.1 behind it
    writeJSON(COMMENTS, [...readJSON(COMMENTS, []), { id: 'cm-' + Date.now().toString(36), productId: cm[1], ...v, createdAt: new Date().toISOString(), status: 'pending' }]);
    return send(res, 201, { ok: true });
  }

  if (!pathname.startsWith('/api/admin/')) return send(res, 404, { error: 'Олдсонгүй' });
  if (!isAdmin(req)) return send(res, 401, { error: 'Нууц үг буруу' });
  const [, , , kind, id, action] = pathname.split('/'); // /api/admin/<kind>/<id>/<action>

  if (kind === 'orders' && method === 'GET' && !id) return send(res, 200, readOrders().reverse().map((o) => (o.payment?.qr ? { ...o, payment: { ...o.payment, qr: undefined } } : o)));
  if (kind === 'orders' && method === 'POST' && id && action === 'check-payment') {
    const o = await refreshPayment(id, { force: true });
    if (!o) return send(res, 404, { error: 'Захиалга олдсонгүй' });
    return send(res, 200, o);
  }
  if (kind === 'orders' && method === 'PATCH' && id) {
    const { status } = await readBody(req, 1000);
    if (!STATUSES.includes(status)) throw new Error('Төлөв буруу');
    const orders = readJSON(ORDERS, []);
    const o = orders.find((x) => x.id === id);
    if (!o) return send(res, 404, { error: 'Захиалга олдсонгүй' });
    const wasCancelled = o.status === 'cancelled', nowCancelled = status === 'cancelled';
    if (wasCancelled !== nowCancelled) { // cancelling returns stock; un-cancelling takes it again
      const products = readProducts();
      adjustStock(products, o.lines, nowCancelled ? 1 : -1);
      writeJSON(PRODUCTS, products);
    }
    const cancelInvoice = nowCancelled && o.payment?.status === 'pending' && o.payment.invoiceId;
    if (cancelInvoice) o.payment = { ...o.payment, status: 'cancelled' }; // the QR can no longer be paid
    Object.assign(o, { status, statusAt: new Date().toISOString() });
    writeJSON(ORDERS, orders);
    if (cancelInvoice && qpayOn()) {
      qpay('DELETE', `/api/v1/invoices/${encodeURIComponent(o.payment.invoiceId)}`).catch((e) => console.error('QPay cancel:', e.message));
    }
    return send(res, 200, o);
  }

  if (kind === 'products' && method === 'GET' && !id) return send(res, 200, readProducts());
  if (kind === 'products' && method === 'POST' && !id) {
    const products = readProducts();
    const p = { id: 'p-' + Date.now().toString(36), ...validateProduct(await readBody(req, 10000), null, readCategories()) };
    writeJSON(PRODUCTS, [...products, p]);
    return send(res, 201, p);
  }
  if (kind === 'products' && id && (method === 'PUT' || method === 'DELETE')) {
    const products = readProducts();
    const i = products.findIndex((x) => x.id === id);
    if (i < 0) return send(res, 404, { error: 'Бүтээгдэхүүн олдсонгүй' });
    if (method === 'DELETE') products.splice(i, 1); // past orders keep their own copy of name and price
    else products[i] = { id, ...validateProduct(await readBody(req, 10000), products[i], readCategories()) };
    writeJSON(PRODUCTS, products);
    return send(res, 200, method === 'DELETE' ? { ok: true } : products[i]);
  }

  if (kind === 'categories' && method === 'POST' && !id) {
    const cats = readCategories();
    const c = { id: 'c-' + Date.now().toString(36), ...validateCategory(await readBody(req, 2000), cats) };
    writeJSON(CATEGORIES, [...cats, c]);
    return send(res, 201, c);
  }
  if (kind === 'categories' && id && (method === 'PUT' || method === 'DELETE')) {
    const cats = readCategories();
    const c = cats.find((x) => x.id === id);
    if (!c) return send(res, 404, { error: 'Төрөл олдсонгүй' });
    if (method === 'PUT') c.name = validateCategory(await readBody(req, 2000), cats, id).name;
    else {
      const used = readProducts().filter((p) => p.category === id).length;
      if (used) throw new Error(`Энэ төрөлд ${used} бүтээгдэхүүн байна. Эхлээд тэдгээрийг өөр төрөлд шилжүүлнэ үү.`);
      cats.splice(cats.indexOf(c), 1);
    }
    writeJSON(CATEGORIES, cats);
    return send(res, 200, method === 'DELETE' ? { ok: true } : c);
  }

  if (kind === 'comments' && method === 'GET' && !id) {
    const names = new Map(readProducts().map((p) => [p.id, p.name]));
    return send(res, 200, readJSON(COMMENTS, []).reverse().map((c) => ({ ...c, productName: names.get(c.productId) || 'Устгагдсан бүтээгдэхүүн' })));
  }
  if (kind === 'comments' && id && (method === 'PATCH' || method === 'DELETE')) {
    const list = readJSON(COMMENTS, []);
    const c = list.find((x) => x.id === id);
    if (!c) return send(res, 404, { error: 'Сэтгэгдэл олдсонгүй' });
    if (method === 'DELETE') list.splice(list.indexOf(c), 1);
    else {
      const { status } = await readBody(req, 500);
      if (!['approved', 'pending'].includes(status)) throw new Error('Төлөв буруу');
      c.status = status;
    }
    writeJSON(COMMENTS, list);
    return send(res, 200, method === 'DELETE' ? { ok: true } : c);
  }

  if (kind === 'upload' && method === 'POST') return send(res, 201, { img: saveUpload((await readBody(req, 4.5 * 1024 * 1024)).dataUrl) });

  return send(res, 404, { error: 'Олдсонгүй' });
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname.startsWith('/api/')) {
    return api(req, res, url).catch((e) => send(res, 400, { error: e.message || 'Алдаа гарлаа' }));
  }
  const file = path.join(PUBLIC, url.pathname === '/' ? 'index.html' : path.normalize(decodeURIComponent(url.pathname)));
  if (!file.startsWith(PUBLIC + path.sep)) { res.writeHead(403); return res.end(); }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); return res.end('Not found'); }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' });
    res.end(data);
  });
});

// HOST=127.0.0.1 in production keeps the port private behind nginx; unset = all interfaces.
if (require.main === module) {
  // Sweep for expired unpaid orders a few times per payment window (at least every 5 minutes).
  const every = Math.max(1000, Math.min(5 * 60 * 1000, expireMs() / 4));
  setInterval(() => expireUnpaid().catch((e) => console.error('Expire sweep:', e.message)), every).unref();
  expireUnpaid().catch((e) => console.error('Expire sweep:', e.message));
}
if (require.main === module) server.listen(PORT, process.env.HOST, () => console.log(`🎄 http://localhost:${PORT}  (админ: /admin.html)`));
module.exports = { validateOrder, validateProduct, validateCategory, validateComment, validateSpecs, adjustStock, orderMessage, isPaid, shapeOf, findCustomerOrder, customerView, isExpired, sameSecret, safeLink, normalizeInvoice, STATUSES, SEED_CATEGORIES };

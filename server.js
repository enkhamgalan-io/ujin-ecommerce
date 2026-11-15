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
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.glb': 'model/gltf-binary', '.gltf': 'model/gltf+json', '.bin': 'application/octet-stream' };
const STATUSES = ['new', 'confirmed', 'shipping', 'delivered', 'cancelled'];

const readJSON = (file, fallback) => (fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : fallback);
function writeJSON(file, data) {
  fs.writeFileSync(file + '.tmp', JSON.stringify(data, null, 2));
  fs.renameSync(file + '.tmp', file); // atomic replace so a crash can't corrupt saved data
}
const readOrders = () => readJSON(ORDERS, []).map((o) => ({ status: 'new', ...o })); // orders from before statuses existed
function readProducts() {
  if (!fs.existsSync(PRODUCTS)) writeJSON(PRODUCTS, SEED.map((p) => ({ ...p, active: true })));
  return readJSON(PRODUCTS, []);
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
  const address = String(body.address || '').trim();
  const note = String(body.note || '').trim().slice(0, 500);
  if (!name || name.length > 100) throw new Error('Нэрээ оруулна уу');
  if (!/^\d{8}$/.test(phone)) throw new Error('Утасны дугаар 8 оронтой байх ёстой');
  if (address.length < 10 || address.length > 500) throw new Error('Хүргэлтийн хаягаа дэлгэрэнгүй оруулна уу');
  if (!Array.isArray(body.items) || !body.items.length || body.items.length > 50) throw new Error('Сагс хоосон байна');
  return { name, phone, address, note, ...calcTotals(body.items, products) };
}

const DEFAULT_MODEL = { tree: { snow: 0.2, colors: ['#c8102e', '#ffd166'] }, wreath: { snow: 0.15, cones: 4 } };
function validateProduct(body, existing) {
  const name = String(body.name || '').trim();
  const price = Number(body.price);
  const desc = String(body.desc || '').trim();
  const type = body.type === 'wreath' ? 'wreath' : 'tree';
  const img = String(body.img || '');
  if (!name || name.length > 80) throw new Error('Нэр 1–80 тэмдэгт байх ёстой');
  if (!Number.isInteger(price) || price < 100 || price > 10000000) throw new Error('Үнэ 100₮–10,000,000₮ хооронд бүхэл тоо байх ёстой');
  if (desc.length > 300) throw new Error('Тайлбар 300 тэмдэгтээс ихгүй байна');
  if (img && !/^uploads\/[\w-]+\.(jpg|png|webp)$/.test(img)) throw new Error('Зургийн хаяг буруу'); // only our own uploads
  const base = existing && existing.model.type === type ? existing.model : { type, ...DEFAULT_MODEL[type] };
  return { name, price, desc, img: img || undefined, active: body.active !== false, model: { ...base, star: type === 'tree' && !!body.star } };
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

  if (method === 'POST' && pathname === '/api/orders') {
    const now = new Date().toISOString();
    const order = { id: Date.now().toString(36).toUpperCase(), createdAt: now, status: 'new', statusAt: now, ...validateOrder(await readBody(req, 20000), readProducts().filter((p) => p.active)) };
    writeJSON(ORDERS, [...readJSON(ORDERS, []), order]);
    return send(res, 201, { id: order.id, total: order.total });
  }

  if (!pathname.startsWith('/api/admin/')) return send(res, 404, { error: 'Олдсонгүй' });
  if (!isAdmin(req)) return send(res, 401, { error: 'Нууц үг буруу' });
  const [, , , kind, id] = pathname.split('/'); // /api/admin/<kind>/<id>

  if (kind === 'orders' && method === 'GET' && !id) return send(res, 200, readOrders().reverse());
  if (kind === 'orders' && method === 'PATCH' && id) {
    const { status } = await readBody(req, 1000);
    if (!STATUSES.includes(status)) throw new Error('Төлөв буруу');
    const orders = readJSON(ORDERS, []);
    const o = orders.find((x) => x.id === id);
    if (!o) return send(res, 404, { error: 'Захиалга олдсонгүй' });
    Object.assign(o, { status, statusAt: new Date().toISOString() });
    writeJSON(ORDERS, orders);
    return send(res, 200, o);
  }

  if (kind === 'products' && method === 'GET' && !id) return send(res, 200, readProducts());
  if (kind === 'products' && method === 'POST' && !id) {
    const products = readProducts();
    const p = { id: 'p-' + Date.now().toString(36), ...validateProduct(await readBody(req, 10000)) };
    writeJSON(PRODUCTS, [...products, p]);
    return send(res, 201, p);
  }
  if (kind === 'products' && id && (method === 'PUT' || method === 'DELETE')) {
    const products = readProducts();
    const i = products.findIndex((x) => x.id === id);
    if (i < 0) return send(res, 404, { error: 'Бүтээгдэхүүн олдсонгүй' });
    if (method === 'DELETE') products.splice(i, 1); // past orders keep their own copy of name and price
    else products[i] = { id, ...validateProduct(await readBody(req, 10000), products[i]) };
    writeJSON(PRODUCTS, products);
    return send(res, 200, method === 'DELETE' ? { ok: true } : products[i]);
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
if (require.main === module) server.listen(PORT, process.env.HOST, () => console.log(`🎄 http://localhost:${PORT}  (админ: /admin.html)`));
module.exports = { validateOrder, validateProduct, STATUSES };

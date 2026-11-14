// Zero-dependency shop server: serves public/ and stores orders in orders.json.
const http = require('http');
const fs = require('fs');
const path = require('path');
require('./public/shop.js');
const { calcTotals } = globalThis.SHOP;

const PORT = process.env.PORT || 3000;
const ADMIN_KEY = process.env.ADMIN_KEY || 'shine-jil';
const PUBLIC = path.join(__dirname, 'public');
const ORDERS = path.join(__dirname, 'orders.json');
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.glb': 'model/gltf-binary', '.gltf': 'model/gltf+json', '.bin': 'application/octet-stream' };

const readOrders = () => (fs.existsSync(ORDERS) ? JSON.parse(fs.readFileSync(ORDERS, 'utf8')) : []);
const send = (res, code, data) => { res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' }); res.end(JSON.stringify(data)); };

function validateOrder(body) {
  const name = String(body.name || '').trim();
  const phone = String(body.phone || '').replace(/[\s-]/g, '');
  const address = String(body.address || '').trim();
  const note = String(body.note || '').trim().slice(0, 500);
  if (!name || name.length > 100) throw new Error('Нэрээ оруулна уу');
  if (!/^\d{8}$/.test(phone)) throw new Error('Утасны дугаар 8 оронтой байх ёстой');
  if (address.length < 10 || address.length > 500) throw new Error('Хүргэлтийн хаягаа дэлгэрэнгүй оруулна уу');
  if (!Array.isArray(body.items) || !body.items.length || body.items.length > 50) throw new Error('Сагс хоосон байна');
  return { name, phone, address, note, ...calcTotals(body.items) };
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');

  if (req.method === 'POST' && url.pathname === '/api/orders') {
    let raw = '';
    req.on('data', (c) => { raw += c; if (raw.length > 20000) req.destroy(); });
    req.on('end', () => {
      try {
        const order = { id: Date.now().toString(36).toUpperCase(), createdAt: new Date().toISOString(), ...validateOrder(JSON.parse(raw)) };
        const orders = readOrders();
        orders.push(order);
        fs.writeFileSync(ORDERS + '.tmp', JSON.stringify(orders, null, 2));
        fs.renameSync(ORDERS + '.tmp', ORDERS); // atomic replace so a crash can't corrupt saved orders
        send(res, 201, { id: order.id, total: order.total });
      } catch (e) {
        send(res, 400, { error: e instanceof SyntaxError ? 'Буруу хүсэлт' : e.message });
      }
    });
    return;
  }

  if (req.method === 'GET' && url.pathname === '/api/orders') {
    if (req.headers['x-admin-key'] !== ADMIN_KEY) return send(res, 401, { error: 'Нууц үг буруу' });
    return send(res, 200, readOrders().reverse());
  }

  const file = path.join(PUBLIC, url.pathname === '/' ? 'index.html' : path.normalize(decodeURIComponent(url.pathname)));
  if (!file.startsWith(PUBLIC + path.sep)) { res.writeHead(403); return res.end(); }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); return res.end('Not found'); }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' });
    res.end(data);
  });
});

if (require.main === module) server.listen(PORT, () => console.log(`🎄 http://localhost:${PORT}  (захиалга: /admin.html)`));
module.exports = { validateOrder };

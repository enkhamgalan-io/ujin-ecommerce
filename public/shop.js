// Shared by browser and server: the server recomputes totals from this list, never trusting client prices.
(function (root) {
  const SHIPPING_FEE = 7000;
  const FREE_SHIPPING_FROM = 50000;

  // Edit this list to add/change products.
  // `model` draws the 3D version (and the card picture). Optional: `img: 'img/photo.jpg'` for a real photo,
  // `glb: 'models/scan.glb'` for a phone 3D scan shown in the viewer.
  const PRODUCTS = [
    { id: 'tree-mini', name: 'Бяцхан ширээний гацуур', price: 15000, desc: '15 см, гараар хийсэн, цасан чимэглэлтэй',
      model: { type: 'tree', snow: 0.2, colors: ['#c8102e', '#ffd166'], lights: false } },
    { id: 'tree-star', name: 'Одтой ширээний гацуур', price: 22000, desc: '25 см, алтан одтой, бөмбөлөг чимэглэлтэй',
      model: { type: 'tree', snow: 0.1, star: true, colors: ['#c8102e', '#ffd166', '#e9eef5'] } },
    { id: 'tree-snow', name: 'Цастай гацуур', price: 18000, desc: '20 см, цагаан цас хаялсан',
      model: { type: 'tree', snow: 0.75, colors: ['#e9eef5', '#c8102e'], pot: '#f1ece4', lights: false } },
    { id: 'wreath-red', name: 'Улаан туузтай хаалганы чимэглэл', price: 28000, desc: '30 см, улаан тууз, нарсны боргоцой',
      model: { type: 'wreath', snow: 0.15, cones: 5 } },
    { id: 'wreath-bell', name: 'Хонхтой хаалганы чимэглэл', price: 32000, desc: '35 см, алтан хонх, улаан жимс',
      model: { type: 'wreath', snow: 0.1, bell: true, berries: 10, cones: 2, lights: true } },
    { id: 'wreath-mini', name: 'Бяцхан хаалганы чимэглэл', price: 12000, desc: '18 см, цонх, хаалганд тохиромжтой',
      model: { type: 'wreath', snow: 0.5, cones: 0, berries: 5, colors: ['#ffd166', '#c8102e'] } },
  ];
  // Fallback picture until the 3D thumbnail renders (or if WebGL is unavailable).
  // First uploaded photo, else the 3D thumbnail rendered in the browser (p.img), else a placeholder.
  const picture = (p) => p.images?.[0] || p.img || (p.model ? `img/${p.model.type}.svg` : 'img/gift.svg');

  // `products` defaults to PRODUCTS: the browser fills it from /api/products, the server passes its own list.
  // delivery: 'delivery' (shipping fee rules apply) or 'pickup' (customer collects; no fee).
  function calcTotals(items, products = PRODUCTS, delivery = 'delivery') {
    const lines = [];
    for (const { id, qty } of items) {
      const p = products.find((x) => x.id === id);
      const q = Math.floor(Number(qty));
      if (!p || !(q >= 1 && q <= 99)) throw new Error('Буруу бүтээгдэхүүн эсвэл тоо ширхэг');
      lines.push({ id, name: p.name, price: p.price, qty: q, sum: p.price * q });
    }
    const subtotal = lines.reduce((s, l) => s + l.sum, 0);
    const shipping = delivery === 'pickup' || subtotal === 0 || subtotal >= FREE_SHIPPING_FROM ? 0 : SHIPPING_FEE;
    return { lines, subtotal, shipping, total: subtotal + shipping };
  }

  const money = (n) => n.toLocaleString('en-US') + '₮';
  // Admin-entered text goes into innerHTML templates, so escape it.
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

  // Whole days from `d` (local time) until 1 January; 0 on New Year's Day itself.
  function daysToNewYear(d = new Date()) {
    if (d.getMonth() === 0 && d.getDate() === 1) return 0;
    const today = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    return Math.round((new Date(d.getFullYear() + 1, 0, 1) - today) / 864e5);
  }

  root.SHOP = { PRODUCTS, SHIPPING_FEE, FREE_SHIPPING_FROM, calcTotals, money, esc, picture, daysToNewYear, CATEGORIES: [] };
})(typeof window !== 'undefined' ? window : globalThis);

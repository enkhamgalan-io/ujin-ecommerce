// Shared by browser and server: the server recomputes totals from this list, never trusting client prices.
(function (root) {
  const SHIPPING_FEE = 7000;
  const FREE_SHIPPING_FROM = 50000;

  // Edit this list to add/change products. Put photos in public/img/ and set `img`.
  const PRODUCTS = [
    { id: 'tree-mini', name: 'Бяцхан ширээний гацуур', price: 15000, img: 'img/tree.svg', desc: '15 см, гараар хийсэн, цасан чимэглэлтэй' },
    { id: 'tree-star', name: 'Одтой ширээний гацуур', price: 22000, img: 'img/tree.svg', desc: '25 см, алтан одтой, бөмбөлөг чимэглэлтэй' },
    { id: 'tree-snow', name: 'Цастай гацуур', price: 18000, img: 'img/tree.svg', desc: '20 см, цагаан цас хаялсан' },
    { id: 'wreath-red', name: 'Улаан туузтай хаалганы чимэглэл', price: 28000, img: 'img/wreath.svg', desc: '30 см, улаан тууз, нарсны боргоцой' },
    { id: 'wreath-bell', name: 'Хонхтой хаалганы чимэглэл', price: 32000, img: 'img/wreath.svg', desc: '35 см, алтан хонх, улаан жимс' },
    { id: 'wreath-mini', name: 'Бяцхан хаалганы чимэглэл', price: 12000, img: 'img/wreath.svg', desc: '18 см, цонх, хаалганд тохиромжтой' },
  ];

  function calcTotals(items) {
    const lines = [];
    for (const { id, qty } of items) {
      const p = PRODUCTS.find((x) => x.id === id);
      const q = Math.floor(Number(qty));
      if (!p || !(q >= 1 && q <= 99)) throw new Error('Буруу бүтээгдэхүүн эсвэл тоо ширхэг');
      lines.push({ id, name: p.name, price: p.price, qty: q, sum: p.price * q });
    }
    const subtotal = lines.reduce((s, l) => s + l.sum, 0);
    const shipping = subtotal === 0 || subtotal >= FREE_SHIPPING_FROM ? 0 : SHIPPING_FEE;
    return { lines, subtotal, shipping, total: subtotal + shipping };
  }

  const money = (n) => n.toLocaleString('en-US') + '₮';

  root.SHOP = { PRODUCTS, SHIPPING_FEE, FREE_SHIPPING_FROM, calcTotals, money };
})(typeof window !== 'undefined' ? window : globalThis);

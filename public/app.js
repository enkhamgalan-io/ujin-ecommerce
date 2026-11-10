const { PRODUCTS, FREE_SHIPPING_FROM, calcTotals, money } = window.SHOP;
const $ = (id) => document.getElementById(id);

// ---------- Decorations ----------
const COLORS = ['#ff3b3b', '#ffd166', '#3ddc6e', '#4dabff', '#ff7ad9'];
const lights = document.querySelector('.lights');
for (let i = 0; i < 24; i++) {
  const li = document.createElement('li');
  li.style.setProperty('--c', COLORS[i % COLORS.length]);
  lights.append(li);
}
const snow = document.querySelector('.snow');
for (let i = 0; i < 40; i++) {
  const f = document.createElement('i');
  f.textContent = i % 3 ? '•' : '❄';
  f.style.left = Math.random() * 100 + 'vw';
  f.style.fontSize = 8 + Math.random() * 16 + 'px';
  f.style.opacity = 0.5 + Math.random() * 0.5;
  f.style.setProperty('--drift', (Math.random() * 80 - 40) + 'px');
  f.style.animationDuration = 6 + Math.random() * 10 + 's';
  f.style.animationDelay = -Math.random() * 15 + 's';
  snow.append(f);
}

// ---------- Cart state (saved in the browser) ----------
let cart = [];
try { cart = JSON.parse(localStorage.getItem('cart')) || []; calcTotals(cart); } catch { cart = []; } // drop carts with removed products
const save = () => localStorage.setItem('cart', JSON.stringify(cart));

function add(id) {
  const line = cart.find((l) => l.id === id);
  if (line) line.qty = Math.min(99, line.qty + 1); else cart.push({ id, qty: 1 });
  save(); render();
  const fab = $('openCart');
  fab.classList.remove('bump'); void fab.offsetWidth; fab.classList.add('bump');
}
function change(id, d) {
  const line = cart.find((l) => l.id === id);
  line.qty = Math.min(99, line.qty + d);
  if (line.qty < 1) cart = cart.filter((l) => l !== line);
  save(); render();
}

// ---------- Render ----------
$('grid').innerHTML = PRODUCTS.map((p) => `
  <article class="card">
    <div class="pic"><img src="${p.img}" alt="${p.name}"></div>
    <div class="body">
      <h3>${p.name}</h3>
      <p>${p.desc}</p>
      <div class="row">
        <span class="price">${money(p.price)}</span>
        <button class="btn" data-add="${p.id}">Сагслах 🎁</button>
      </div>
    </div>
  </article>`).join('');
$('grid').addEventListener('click', (e) => { const b = e.target.closest('[data-add]'); if (b) add(b.dataset.add); });

function render() {
  const t = calcTotals(cart);
  $('cartCount').textContent = cart.reduce((s, l) => s + l.qty, 0);
  $('cartItems').innerHTML = t.lines.map((l) => `
    <li>
      <img src="${PRODUCTS.find((p) => p.id === l.id).img}" alt="">
      <div><div class="nm">${l.name}</div><div class="sm">${money(l.sum)}</div></div>
      <div class="qty">
        <button data-q="${l.id}" data-d="-1" aria-label="Хасах">−</button>
        <span>${l.qty}</span>
        <button data-q="${l.id}" data-d="1" aria-label="Нэмэх">+</button>
      </div>
    </li>`).join('');
  const empty = cart.length === 0;
  $('cartEmpty').hidden = !empty;
  $('checkout').hidden = empty;
  $('freeBar').hidden = empty;
  const left = FREE_SHIPPING_FROM - t.subtotal;
  $('freeText').innerHTML = left > 0
    ? `Дахиад <b>${money(left)}</b>-н бараа нэмбэл хүргэлт <b>ҮНЭГҮЙ</b> 🎅`
    : '🎉 Танд хүргэлт <b>ҮНЭГҮЙ</b>!';
  $('freeFill').style.width = Math.min(100, (t.subtotal / FREE_SHIPPING_FROM) * 100) + '%';
  $('subtotal').textContent = money(t.subtotal);
  $('shipping').textContent = t.shipping ? money(t.shipping) : (empty ? '0₮' : 'Үнэгүй 🎁');
  $('total').textContent = money(t.total);
}
$('cartItems').addEventListener('click', (e) => { const b = e.target.closest('[data-q]'); if (b) change(b.dataset.q, Number(b.dataset.d)); });

// ---------- Dialog + checkout ----------
const dlg = $('cart');
$('openCart').onclick = () => { $('done').hidden = true; $('cartBody').hidden = false; dlg.showModal(); };
$('closeCart').onclick = () => dlg.close();
$('doneBtn').onclick = () => dlg.close();
dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });

$('checkout').addEventListener('submit', async (e) => {
  e.preventDefault();
  const btn = $('submitBtn');
  $('error').textContent = '';
  btn.disabled = true;
  try {
    const res = await fetch('/api/orders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...Object.fromEntries(new FormData(e.target)), items: cart }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error);
    cart = []; save(); render(); e.target.reset();
    $('orderId').textContent = data.id;
    $('cartBody').hidden = true;
    $('done').hidden = false;
  } catch (err) {
    $('error').textContent = err.message || 'Алдаа гарлаа, дахин оролдоно уу';
  } finally {
    btn.disabled = false;
  }
});

render();

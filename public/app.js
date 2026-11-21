const { PRODUCTS, CATEGORIES, FREE_SHIPPING_FROM, calcTotals, money, esc, picture, daysToNewYear } = window.SHOP;
const $ = (id) => document.getElementById(id);
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---------- Decorations ----------
const COLORS = ['#ff3b3b', '#ffd166', '#3ddc6e', '#4dabff', '#ff7ad9'];
const lights = document.querySelector('.lights');
for (let i = 0; i < 24; i++) {
  const li = document.createElement('li');
  li.style.setProperty('--c', COLORS[i % COLORS.length]);
  li.style.animationDelay = i * 70 + (i % 2) * 800 + 'ms'; // switch on left to right, then alternate
  lights.append(li);
}
const snow = document.querySelector('.snow');
for (let i = 0, n = matchMedia('(pointer: coarse)').matches ? 14 : 40; i < n; i++) { // fewer CSS flakes on phones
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

// ---------- New Year countdown ----------
const days = daysToNewYear();
$('countdown').innerHTML = days ? `Шинэ жил болоход <b>${days}</b> өдөр үлдлээ` : '<b>Шинэ оны мэнд хүргэе!</b>';

// ---------- Bell sound when adding to the cart (synthesised, no audio file) ----------
let audio;
const soundOn = () => localStorage.getItem('sound') !== 'off';
function bell() {
  if (!soundOn()) return;
  audio ||= new AudioContext();
  const now = audio.currentTime;
  // two quick jingle-bell strikes; inharmonic partials give the metallic ring
  for (const [at, base] of [[0, 1568], [0.11, 2093]]) {
    for (const [ratio, level] of [[1, 0.3], [2.76, 0.14], [5.4, 0.07], [8.93, 0.04]]) {
      const osc = audio.createOscillator(), gain = audio.createGain();
      osc.frequency.value = base * ratio;
      gain.gain.setValueAtTime(0, now + at);
      gain.gain.linearRampToValueAtTime(level, now + at + 0.005);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + at + 0.9 / ratio ** 0.3);
      osc.connect(gain).connect(audio.destination);
      osc.start(now + at);
      osc.stop(now + at + 1);
    }
  }
}
const soundBtn = $('soundBtn');
const showSound = () => soundBtn.setAttribute('aria-pressed', String(soundOn()));
soundBtn.onclick = () => { localStorage.setItem('sound', soundOn() ? 'off' : 'on'); showSound(); bell(); };
showSound();

// ---------- Cart state (saved in the browser) ----------
let cart = [];
try { cart = JSON.parse(localStorage.getItem('cart')); } catch {}
if (!Array.isArray(cart)) cart = [];
const save = () => localStorage.setItem('cart', JSON.stringify(cart));

function add(id) {
  const line = cart.find((l) => l.id === id);
  if (line) line.qty = Math.min(99, line.qty + 1); else cart.push({ id, qty: 1 });
  save(); render();
  bell();
  const fab = $('openCart');
  fab.classList.remove('bump'); void fab.offsetWidth; fab.classList.add('bump');
}
function change(id, d) {
  const line = cart.find((l) => l.id === id);
  line.qty = Math.min(99, line.qty + d);
  if (line.qty < 1) cart = cart.filter((l) => l !== line);
  save(); render();
}

// The product picture arcs into the cart button, so it's clear where it went.
function fly(img) {
  if (reduced || !img) return Promise.resolve();
  const a = img.getBoundingClientRect(), b = $('openCart').getBoundingClientRect();
  const ghost = img.cloneNode();
  Object.assign(ghost.style, { position: 'fixed', left: a.left + 'px', top: a.top + 'px', width: a.width + 'px', height: a.height + 'px', zIndex: 70, pointerEvents: 'none', objectFit: 'contain', margin: 0 });
  document.body.append(ghost);
  const dx = b.left + b.width / 2 - (a.left + a.width / 2), dy = b.top + b.height / 2 - (a.top + a.height / 2);
  return ghost.animate([
    { transform: 'none' },
    { transform: `translate(${dx * 0.45}px, ${dy * 0.45 - 140}px) scale(.55)`, offset: 0.45 },
    { transform: `translate(${dx}px, ${dy}px) scale(.1)`, opacity: 0.5 },
  ], { duration: 650, easing: 'cubic-bezier(.45, 0, .55, 1)' }).finished.then(() => ghost.remove());
}

// ---------- Render ----------
let category = 'all';
// Filter chips only for categories that currently have products.
function renderFilters() {
  const used = CATEGORIES.filter((c) => PRODUCTS.some((p) => p.category === c.id));
  $('filters').hidden = used.length < 2;
  $('filters').innerHTML = [{ id: 'all', name: 'Бүгд' }, ...used].map((c) =>
    `<button data-cat="${esc(c.id)}" aria-pressed="${c.id === category}">${esc(c.name)}</button>`).join('');
}
$('filters').addEventListener('click', (e) => {
  const b = e.target.closest('[data-cat]');
  if (!b) return;
  category = b.dataset.cat;
  renderFilters();
  renderGrid();
});

const renderGrid = () => {
  const shown = PRODUCTS.filter((p) => category === 'all' || p.category === category);
  $('grid').innerHTML = shown.length ? shown.map((p) => `
  <article class="card">
    <div class="pic">
      <img src="${esc(picture(p))}" alt="${esc(p.name)}" data-thumb="${esc(p.id)}">
      ${p.model ? `<button class="view3d" data-view="${esc(p.id)}" aria-label="${esc(p.name)} — 3D-р харах"><svg class="icon"><use href="#i-cube"/></svg> 3D</button>` : ''}
    </div>
    <div class="body">
      <h3>${esc(p.name)}</h3>
      <p>${esc(p.desc)}</p>
      <div class="row">
        <span class="price">${money(p.price)}</span>
        <button class="btn" data-add="${esc(p.id)}">Сагслах</button>
      </div>
    </div>
  </article>`).join('') : '<p class="sub">Удахгүй шинэ бүтээгдэхүүн нэмэгдэнэ.</p>';
};

document.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-add]');
  if (!b) return;
  const id = b.dataset.add;
  const viewer = b.closest('dialog');
  if (viewer) viewer.close(); // fly from the card, since the open dialog covers the cart button
  await fly(document.querySelector(`img[data-thumb="${id}"]`));
  add(id);
});

function render() {
  const t = calcTotals(cart);
  $('cartCount').textContent = cart.reduce((s, l) => s + l.qty, 0);
  $('cartItems').innerHTML = t.lines.map((l) => `
    <li>
      <img src="${esc(picture(PRODUCTS.find((p) => p.id === l.id)))}" alt="">
      <div><div class="nm">${esc(l.name)}</div><div class="sm">${money(l.sum)}</div></div>
      <div class="qty">
        <button data-q="${esc(l.id)}" data-d="-1" aria-label="Хасах">−</button>
        <span>${l.qty}</span>
        <button data-q="${esc(l.id)}" data-d="1" aria-label="Нэмэх">+</button>
      </div>
    </li>`).join('');
  const empty = cart.length === 0;
  $('cartEmpty').hidden = !empty;
  $('checkout').hidden = empty;
  $('freeBar').hidden = empty;
  const left = FREE_SHIPPING_FROM - t.subtotal;
  $('freeText').innerHTML = left > 0
    ? `Дахиад <b>${money(left)}</b>-н бараа нэмбэл хүргэлт <b>үнэгүй</b>`
    : 'Танд хүргэлт <b>үнэгүй</b>!';
  $('freeFill').style.transform = `scaleX(${Math.min(1, t.subtotal / FREE_SHIPPING_FROM)})`;
  $('subtotal').textContent = money(t.subtotal);
  $('shipping').textContent = t.shipping ? money(t.shipping) : (empty ? '0₮' : 'Үнэгүй');
  $('total').textContent = money(t.total);
}
$('cartItems').addEventListener('click', (e) => { const b = e.target.closest('[data-q]'); if (b) change(b.dataset.q, Number(b.dataset.d)); });
document.addEventListener('thumbs', render); // 3D thumbnails are ready

// ---------- Dialogs + checkout ----------
const dlg = $('cart');
$('openCart').onclick = () => { $('done').hidden = true; $('cartBody').hidden = false; dlg.showModal(); };
for (const d of document.querySelectorAll('dialog')) {
  d.addEventListener('click', (e) => { if (e.target === d || e.target.closest('[data-close]')) d.close(); });
}

$('checkout').addEventListener('submit', async (e) => {
  e.preventDefault();
  const btn = $('submitBtn');
  $('error').textContent = '';
  btn.disabled = true;
  btn.textContent = 'Илгээж байна…';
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
    btn.textContent = 'Захиалах';
  }
});

// Products are managed in the admin and served by /api/products; the list in shop.js is only a fallback.
const getJSON = (url) => fetch(url).then((r) => (r.ok ? r.json() : Promise.reject(new Error(r.status))));
window.SHOP.ready = Promise.all([getJSON('/api/products'), getJSON('/api/categories')])
  .then(([list, cats]) => {
    PRODUCTS.splice(0, PRODUCTS.length, ...list); // same array, so three-scene.js sees the update
    CATEGORIES.splice(0, CATEGORIES.length, ...cats);
  })
  .catch(() => {});
window.SHOP.ready.then(() => {
  cart = cart.filter((l) => PRODUCTS.some((p) => p.id === l.id)); // drop products removed since the visit
  save();
  renderFilters();
  renderGrid();
  render();
});

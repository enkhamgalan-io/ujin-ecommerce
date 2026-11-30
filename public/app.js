const { PRODUCTS, CATEGORIES, FREE_SHIPPING_FROM, calcTotals, money, esc, picture, daysToNewYear } = window.SHOP;
const $ = (id) => document.getElementById(id);
const getJSON = (url) => fetch(url).then((r) => (r.ok ? r.json() : Promise.reject(new Error(r.status))));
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

// Stock: null = not tracked. `room` = how many more of this product fit in the cart.
const inCart = (id) => cart.find((l) => l.id === id)?.qty || 0;
const room = (p) => (p.stock == null ? 99 : p.stock) - inCart(p.id);
const stockText = (p) => p.stock == null ? '' : p.stock === 0 ? 'Дууссан' : p.stock <= 3 ? `Сүүлийн ${p.stock} ширхэг` : `Үлдэгдэл: ${p.stock}`;
let toastTimer;
function toast(text) {
  $('toast').textContent = text;
  $('toast').classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $('toast').classList.remove('show'), 2600);
}
const noRoomText = (p) => (p.stock ? `${p.stock} ширхэг л үлдсэн байна` : 'Дууссан байна');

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
  const p = PRODUCTS.find((x) => x.id === id);
  if (d > 0 && p && room(p) <= 0) return toast(noRoomText(p));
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
      <button class="pic-open" data-open="${esc(p.id)}" aria-label="${esc(p.name)} — дэлгэрэнгүй"><img src="${esc(picture(p))}" alt="${esc(p.name)}" data-thumb="${esc(p.id)}"></button>
      ${p.stock != null && p.stock <= 3 ? `<span class="stock-badge ${p.stock ? '' : 'out'}">${stockText(p)}</span>` : ''}
      ${p.model ? `<button class="view3d" data-view="${esc(p.id)}" aria-label="${esc(p.name)} — 3D-р харах"><svg class="icon"><use href="#i-cube"/></svg> 3D</button>` : ''}
    </div>
    <div class="body">
      <h3><button class="name-open" data-open="${esc(p.id)}">${esc(p.name)}</button></h3>
      <p>${esc(p.desc)}</p>
      <div class="row">
        <span class="price">${money(p.price)}</span>
        ${p.stock === 0 ? '<button class="btn" disabled>Дууссан</button>' : `<button class="btn" data-add="${esc(p.id)}">Сагслах</button>`}
      </div>
    </div>
  </article>`).join('') : '<p class="sub">Удахгүй шинэ бүтээгдэхүүн нэмэгдэнэ.</p>';
};

document.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-add]');
  if (!b) return;
  const id = b.dataset.add;
  const p = PRODUCTS.find((x) => x.id === id);
  if (p && room(p) <= 0) return toast(noRoomText(p));
  const viewer = b.closest('dialog');
  if (viewer) viewer.close(); // fly from the card, since the open dialog covers the cart button
  await fly(document.querySelector(`img[data-thumb="${id}"]`));
  add(id);
});

// 'delivery' or 'pickup' — the radio choice in the checkout form
const deliveryChoice = () => $('checkout').elements.delivery.value || 'delivery';
$('checkout').addEventListener('change', (e) => { if (e.target.name === 'delivery') render(); });

function render() {
  const pickup = deliveryChoice() === 'pickup';
  const t = calcTotals(cart, PRODUCTS, deliveryChoice());
  $('addressField').hidden = pickup;
  $('checkout').elements.address.required = !pickup; // hidden fields must not block submitting
  $('pickupNote').hidden = !pickup;
  $('pickupNote').textContent = config.pickup ? `Авах газар: ${config.pickup}` : 'Авах газар, цагийг бид утсаар тохирно.';
  $('cartCount').textContent = cart.reduce((s, l) => s + l.qty, 0);
  $('cartItems').innerHTML = t.lines.map((l) => `
    <li>
      <img src="${esc(picture(PRODUCTS.find((p) => p.id === l.id)))}" alt="">
      <div><div class="nm">${esc(l.name)}</div><div class="sm">${money(l.sum)}</div></div>
      <div class="qty">
        <button data-q="${esc(l.id)}" data-d="-1" aria-label="Хасах">−</button>
        <span>${l.qty}</span>
        <button data-q="${esc(l.id)}" data-d="1" aria-label="Нэмэх" ${room(PRODUCTS.find((p) => p.id === l.id)) <= 0 ? 'disabled' : ''}>+</button>
      </div>
    </li>`).join('');
  const empty = cart.length === 0;
  $('cartEmpty').hidden = !empty;
  $('checkout').hidden = empty;
  $('freeBar').hidden = empty || pickup;
  const left = FREE_SHIPPING_FROM - t.subtotal;
  $('freeText').innerHTML = left > 0
    ? `Дахиад <b>${money(left)}</b>-н бараа нэмбэл хүргэлт <b>үнэгүй</b>`
    : 'Танд хүргэлт <b>үнэгүй</b>!';
  $('freeFill').style.transform = `scaleX(${Math.min(1, t.subtotal / FREE_SHIPPING_FROM)})`;
  $('subtotal').textContent = money(t.subtotal);
  $('shipping').textContent = pickup ? 'Өөрөө авна' : t.shipping ? money(t.shipping) : (empty ? '0₮' : 'Үнэгүй');
  $('total').textContent = money(t.total);
  if (!$('submitBtn').disabled) $('submitBtn').textContent = submitLabel();
  $('payNote').hidden = !config.qpay;
  $('payNote').textContent = `QR код эсвэл банкны аппаар төлнө. ${payWindow()} дотор төлөөгүй захиалга автоматаар цуцлагдана.`;
}
$('cartItems').addEventListener('click', (e) => { const b = e.target.closest('[data-q]'); if (b) change(b.dataset.q, Number(b.dataset.d)); });
document.addEventListener('thumbs', render); // 3D thumbnails are ready

// ---------- Product detail: photos, stock, comments ----------
const fmtDay = (iso) => new Date(iso).toLocaleDateString('mn-MN', { year: 'numeric', month: '2-digit', day: '2-digit' });
let detailId = null;
function showPhoto(src) {
  $('pdMain').src = src;
  for (const t of $('pdThumbs').children) t.setAttribute('aria-pressed', String(t.dataset.src === src));
}
async function openDetail(id) {
  const p = PRODUCTS.find((x) => x.id === id);
  if (!p) return;
  detailId = id;
  const photos = p.images?.length ? p.images : [picture(p)];
  $('pdThumbs').innerHTML = photos.length > 1 ? photos.map((src, i) =>
    `<button data-src="${esc(src)}" aria-label="Зураг ${i + 1}"><img src="${esc(src)}" alt=""></button>`).join('') : '';
  showPhoto(photos[0]);
  $('pdMain').alt = p.name;
  $('pdCat').textContent = CATEGORIES.find((c) => c.id === p.category)?.name || '';
  $('pdName').textContent = p.name;
  $('pdDesc').textContent = p.desc;
  const sp = p.specs || {};
  const rows = [
    ['Өндөр', sp.height && `${sp.height} см`], ['Өргөн', sp.width && `${sp.width} см`],
    ['Жин', sp.weight && (sp.weight >= 1000 ? `${+(sp.weight / 1000).toFixed(2)} кг` : `${sp.weight} г`)],
    ['Хийсэн хугацаа', sp.makeTime], ...(sp.extra || []).map((r) => [r.label, r.value]),
  ].filter(([, v]) => v);
  $('pdSpecs').innerHTML = rows.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('');
  $('pdSpecs').hidden = !rows.length;
  $('pdStock').textContent = stockText(p);
  $('pdStock').className = 'stock' + (p.stock === 0 ? ' out' : '');
  $('pdPrice').textContent = money(p.price);
  $('pdAdd').dataset.add = p.id;
  $('pdAdd').disabled = p.stock === 0;
  $('pdAdd').textContent = p.stock === 0 ? 'Дууссан' : 'Сагслах';
  $('pd3d').hidden = !p.model; // also hidden by CSS until three-scene.js has loaded
  $('pd3d').dataset.view = p.id;
  $('commentMsg').textContent = '';
  $('pdComments').innerHTML = '<li class="cm-empty">Ачаалж байна…</li>';
  $('product').showModal();
  try {
    const list = await getJSON(`/api/products/${encodeURIComponent(id)}/comments`);
    if (detailId !== id) return;
    $('pdComments').innerHTML = list.length ? list.map((c) =>
      `<li><div class="cm-head"><b>${esc(c.name)}</b><time>${fmtDay(c.createdAt)}</time></div><p>${esc(c.text)}</p></li>`).join('')
      : '<li class="cm-empty">Одоогоор сэтгэгдэл алга. Эхнийх нь болоорой!</li>';
  } catch {
    $('pdComments').innerHTML = '<li class="cm-empty">Сэтгэгдлийг ачаалж чадсангүй.</li>';
  }
}
document.addEventListener('click', (e) => {
  const o = e.target.closest('[data-open]');
  if (o) openDetail(o.dataset.open);
});
$('pdThumbs').addEventListener('click', (e) => { const t = e.target.closest('[data-src]'); if (t) showPhoto(t.dataset.src); });
$('commentForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const btn = e.target.querySelector('.btn');
  btn.disabled = true;
  try {
    const res = await fetch(`/api/products/${encodeURIComponent(detailId)}/comments`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(Object.fromEntries(new FormData(e.target))),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Илгээж чадсангүй');
    e.target.reset();
    $('commentMsg').textContent = 'Баярлалаа! Сэтгэгдэл тань шалгагдсаны дараа харагдана.';
  } catch (err) {
    $('commentMsg').textContent = err.message;
  } finally {
    btn.disabled = false;
  }
});

// ---------- Dialogs + checkout ----------
const dlg = $('cart');
$('openCart').onclick = () => { $('done').hidden = true; $('cartBody').hidden = false; dlg.showModal(); };
for (const d of document.querySelectorAll('dialog')) {
  d.addEventListener('click', (e) => { if (e.target === d || e.target.closest('[data-close]')) d.close(); });
}

// ---------- QPay: QR + bank app links, then poll until the server confirms payment ----------
const config = { qpay: false, payMinutes: 120, pickup: '' };
getJSON('/api/config').then((c) => { Object.assign(config, c); window.SHOP.ready.then(render); }).catch(() => {}); // render only once products are known
const fmtTime = (iso) => new Date(iso).toLocaleTimeString('mn-MN', { hour: '2-digit', minute: '2-digit', hour12: false });
const payWindow = () => (config.payMinutes % 60 ? `${config.payMinutes} минутын` : `${config.payMinutes / 60} цагийн`);
const submitLabel = () => (config.qpay ? `Захиалаад QPay-ээр төлөх · ${money(calcTotals(cart, PRODUCTS, deliveryChoice()).total)}` : 'Захиалах');
const PAY_END = {
  expired: 'Төлбөрийн хугацаа дууссан тул захиалга цуцлагдлаа.',
  cancelled: 'Захиалга цуцлагдсан тул төлбөр авах боломжгүй.',
};

// The unpaid order id is remembered so the customer can reopen its QR after closing the page.
function rememberPayment(id) {
  if (id) localStorage.setItem('payOrder', id); else localStorage.removeItem('payOrder');
  $('payFab').hidden = !id;
}
let payTimer;
function showPayment(order) {
  clearInterval(payTimer);
  if (order.qpayError) return showPaymentError(order);
  $('payRetry').hidden = true;
  const q = order.qpay;
  $('payBox').hidden = !q;
  $('doneNote').textContent = q
    ? 'Төлбөр төлөгдсөний дараа бид тантай холбогдож хүргэлтээ тохирно.'
    : 'Бид удахгүй тантай утсаар холбогдож баталгаажуулна.';
  if (!q) return rememberPayment(null);
  rememberPayment(order.id);
  $('payAmount').textContent = money(order.total);
  $('payDeadline').textContent = q.deadline ? `${fmtTime(q.deadline)} хүртэл төлнө үү` : '';
  // Phones: bank-app buttons first (they open the bank app with the payment filled in); the QR is for paying
  // from another phone, so it is folded away. Desktop: QR first, banks below.
  const phone = matchMedia('(pointer: coarse)').matches && innerWidth < 900;
  const banks = q.urls || [];
  $('payBox').classList.toggle('phone', phone);
  $('payBanks').innerHTML = banks.map((u) =>
    `<a class="bank" href="${esc(u.link)}">${u.logo ? `<img src="${esc(u.logo)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : ''}<span>${esc(u.name)}</span></a>`).join('');
  $('payBanks').querySelectorAll('img').forEach((i) => { i.onerror = () => i.remove(); }); // a missing logo shows just the bank name
  $('banksTitle').hidden = $('payBanks').hidden = !banks.length;
  $('banksTitle').textContent = phone ? 'Банкаа сонгоно уу — апп нь шууд нээгдэнэ' : 'Эсвэл утасныхаа банкны аппыг сонгоно уу';
  const foldQr = phone && banks.length > 0;
  $('payQrWrap').hidden = foldQr;
  $('showQr').hidden = !foldQr;
  setQr(q);
  $('payStatus').textContent = 'Төлбөр хүлээгдэж байна…';
  $('payStatus').className = 'pay-status';
  payOrderId = order.id;
  $('payCheck').hidden = false;
  payTimer = setInterval(() => checkPayment().catch(() => { /* network hiccup: keep polling */ }), 3000);
}
$('cart').addEventListener('close', () => clearInterval(payTimer));

// QPay could not create the invoice: say so plainly and offer "Дахин оролдох" instead of a QR.
function showPaymentError(order, message) {
  payOrderId = order.id;
  rememberPayment(order.id); // the "Төлбөр төлөх" button brings the customer back here to retry
  $('payBox').hidden = false;
  $('payAmount').textContent = money(order.total);
  $('payDeadline').textContent = '';
  $('banksTitle').hidden = $('payBanks').hidden = true;
  $('payQrWrap').hidden = $('showQr').hidden = $('payCheck').hidden = true;
  $('payRetry').hidden = false;
  $('payStatus').textContent = message || 'Төлбөрийн QR үүсгэж чадсангүй. Хэсэг хүлээгээд "Дахин оролдох" дарна уу.';
  $('payStatus').className = 'pay-status bad';
  $('doneNote').textContent = 'Захиалга тань хадгалагдсан. Төлбөр болохгүй бол бид тантай холбогдоно.';
}
$('payRetry').onclick = async () => {
  const b = $('payRetry');
  b.disabled = true;
  b.textContent = 'Оролдож байна…';
  try {
    const res = await fetch(`/api/orders/${encodeURIComponent(payOrderId)}/invoice`, { method: 'POST' });
    const data = await res.json().catch(() => ({}));
    if (res.ok) return showPayment(data); // QR and bank buttons appear
    if (res.status === 409) { await checkPayment().catch(() => {}); return; } // already sorted out (paid / cancelled / has a QR)
    $('payStatus').textContent = data.error || 'Дахин амжилтгүй боллоо. Хэсэг хүлээгээд дахин оролдоно уу.';
  } catch {
    $('payStatus').textContent = 'Холбогдож чадсангүй, дахин оролдоно уу.';
  } finally {
    b.textContent = 'Дахин оролдох';
    setTimeout(() => (b.disabled = false), 5000); // the server allows one retry per order every 5 seconds
  }
};
$('showQr').onclick = () => { $('payQrWrap').hidden = false; $('showQr').hidden = true; };

// Asks the server for the order's payment status (the server re-checks with QPay) and updates the screen.
// Returns the status. Used by the 3-second poll and by the "Төлбөр шалгах" button.
let payOrderId = null;
async function checkPayment() {
  const { status } = await getJSON(`/api/orders/${encodeURIComponent(payOrderId)}/payment`);
  if (status === 'pending') return status;
  clearInterval(payTimer);
  rememberPayment(null);
  $('payBanks').innerHTML = '';
  $('banksTitle').hidden = true;
  $('payDeadline').textContent = '';
  $('payCheck').hidden = true;
  if (status === 'paid') {
    $('payStatus').textContent = 'Төлбөр амжилттай төлөгдлөө. Баярлалаа!';
    $('payStatus').className = 'pay-status ok';
    bell();
  } else {
    $('payQrWrap').hidden = true;
    $('showQr').hidden = true;
    $('payStatus').textContent = PAY_END[status] || 'Төлбөрийн талаар бид тантай холбогдоно.';
    $('payStatus').className = 'pay-status bad';
  }
  return status;
}
$('payCheck').onclick = async () => {
  const b = $('payCheck');
  b.disabled = true;
  b.textContent = 'Шалгаж байна…';
  try {
    if (await checkPayment() === 'pending') {
      $('payStatus').textContent = 'Төлбөр хараахан орж ирээгүй байна. Төлсөн бол хэдэн секундын дараа дахин шалгана уу.';
      $('payStatus').className = 'pay-status';
    }
  } catch {
    $('payStatus').textContent = 'Холбогдож чадсангүй, дахин оролдоно уу.';
  } finally {
    b.textContent = 'Төлбөр шалгах';
    setTimeout(() => (b.disabled = false), 4000); // the server checks QPay at most every 4 seconds per order
  }
};

// QR image from QPay; if it is missing or broken, draw it in the browser from qr_text.
function loadQrLib() {
  if (window.qrcode) return Promise.resolve();
  return new Promise((ok, fail) => {
    const s = document.createElement('script');
    s.src = 'https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.js';
    s.onload = ok;
    s.onerror = fail;
    document.head.append(s);
  });
}
function setQr(q) {
  const img = $('payQr');
  const fallback = () => {
    img.onerror = null;
    if (!q.qr_text) return void (img.closest('.pay-qr').classList.add('no-qr'));
    loadQrLib().then(() => {
      const code = window.qrcode(0, 'M');
      code.addData(q.qr_text);
      code.make();
      img.src = code.createDataURL(6, 2);
    }).catch(() => img.closest('.pay-qr').classList.add('no-qr'));
  };
  img.closest('.pay-qr').classList.remove('no-qr');
  img.onerror = fallback;
  if (q.qr_image) img.src = `data:image/png;base64,${q.qr_image}`;
  else fallback();
}

// Returns the remembered order with its QR if it can still be paid; forgets it otherwise.
async function pendingPayment() {
  const id = localStorage.getItem('payOrder');
  if (!id) return null;
  const p = await getJSON(`/api/orders/${encodeURIComponent(id)}/payment?qr=1`);
  if (p.status === 'error') return { id, total: p.total, qpayError: true }; // QPay failed earlier: offer a retry
  if (p.status !== 'pending' || !p.qpay) { rememberPayment(null); return null; }
  return { id, total: p.total, qpay: p.qpay };
}
$('payFab').onclick = async () => {
  try {
    const o = await pendingPayment();
    if (!o) return toast('Төлбөр төлөгдсөн эсвэл захиалга цуцлагдсан байна');
    $('orderId').textContent = o.id;
    $('cartBody').hidden = true;
    $('done').hidden = false;
    $('cart').showModal();
    showPayment(o);
  } catch { toast('Холбогдож чадсангүй, дахин оролдоно уу'); }
};
pendingPayment().then((o) => o && rememberPayment(o.id)).catch(() => {}); // on load: offer the button only if still unpaid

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
    localStorage.setItem('lastOrder', JSON.stringify({ id: data.id, phone: new FormData(e.target).get('phone') })); // pre-fills "Захиалгаа шалгах"
    cart = []; save(); render(); e.target.reset();
    loadProducts().then(() => { renderGrid(); render(); }); // stock changed
    $('orderId').textContent = data.id;
    showPayment(data);
    $('cartBody').hidden = true;
    $('done').hidden = false;
  } catch (err) {
    $('error').textContent = err.message || 'Алдаа гарлаа, дахин оролдоно уу';
  } finally {
    btn.disabled = false;
    btn.textContent = submitLabel();
  }
});

// ---------- Order lookup: order number + phone -> items, payment, progress ----------
const STEP = { new: 'Хүлээн авсан', confirmed: 'Баталгаажсан', shipping: 'Хүргэлтэнд', delivered: 'Хүргэгдсэн' };
const PICKUP_STEP = { ...STEP, shipping: 'Авахад бэлэн', delivered: 'Хүлээлгэн өгсөн' };
const CUSTOMER_PAY = {
  paid: ['Төлбөр төлөгдсөн', 'ok'], pending: ['Төлбөр хүлээгдэж байна', 'wait'], error: ['Төлбөр хийгдээгүй', 'wait'],
  expired: ['Төлбөрийн хугацаа дууссан', 'bad'], cancelled: ['Төлбөр цуцлагдсан', 'bad'],
};
// 2026.11.30 21:50 — not every browser has Mongolian date formats, so build it by hand
const fmtStamp = (iso) => { const d = new Date(iso), p = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}.${p(d.getMonth() + 1)}.${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`; };
function renderTrack(o) {
  const steps = o.delivery === 'pickup' ? PICKUP_STEP : STEP;
  const order = Object.keys(STEP);
  const at = order.indexOf(o.status);
  const [payLabel, payCls] = o.payment ? CUSTOMER_PAY[o.payment.status] || CUSTOMER_PAY.pending : [];
  const canPay = o.status !== 'cancelled' && ['pending', 'error'].includes(o.payment?.status);
  $('trackResult').innerHTML = `
    <article class="track-card">
      <div class="track-head">
        <div><b>#${esc(o.id)}</b><time>${fmtStamp(o.createdAt)}</time></div>
        ${payLabel ? `<span class="track-pay ${payCls}">${payLabel}</span>` : ''}
      </div>
      ${o.status === 'cancelled'
        ? `<p class="track-cancel">Захиалга цуцлагдсан${o.payment?.status === 'expired' ? ' — төлбөр хугацаандаа ороогүй' : ''}.</p>`
        : `<ol class="steps">${order.map((k, i) => `<li class="${i < at ? 'done' : i === at ? 'now' : ''}">${steps[k]}</li>`).join('')}</ol>`}
      <ul class="track-items">${o.lines.map((l) => `<li><span>${esc(l.name)} × ${l.qty}</span><b>${money(l.sum)}</b></li>`).join('')}</ul>
      <dl class="track-sum">
        <dt>${o.delivery === 'pickup' ? 'Өөрөө ирж авна' : 'Хүргэлт'}</dt><dd>${o.delivery === 'pickup' ? '—' : o.shipping ? money(o.shipping) : 'Үнэгүй'}</dd>
        <dt class="grand">Нийт</dt><dd class="grand">${money(o.total)}</dd>
      </dl>
      ${o.delivery !== 'pickup' && o.address ? `<p class="track-addr">${esc(o.address)}</p>` : ''}
      ${canPay ? `<button class="btn wide" id="trackPay">Төлбөр төлөх</button>` : ''}
    </article>`;
  if (canPay) $('trackPay').onclick = () => { localStorage.setItem('payOrder', o.id); $('payFab').onclick(); };
}
$('trackForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const btn = e.target.querySelector('.btn');
  $('trackError').textContent = '';
  btn.disabled = true;
  try {
    const res = await fetch('/api/orders/lookup', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(Object.fromEntries(new FormData(e.target))),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Шалгаж чадсангүй');
    renderTrack(data);
  } catch (err) {
    $('trackResult').innerHTML = '';
    $('trackError').textContent = err.message;
  } finally {
    btn.disabled = false;
  }
});
try { // pre-fill with the order placed on this device
  const last = JSON.parse(localStorage.getItem('lastOrder'));
  if (last?.id) { $('trackForm').elements.id.value = last.id; $('trackForm').elements.phone.value = last.phone || ''; }
} catch {}

// Products are managed in the admin and served by /api/products; the list in shop.js is only a fallback.
function loadProducts() {
  return Promise.all([getJSON('/api/products'), getJSON('/api/categories')]).then(([list, cats]) => {
    const rendered = new Map(PRODUCTS.map((p) => [p.id, p.img])); // keep 3D thumbnails already drawn in this tab
    PRODUCTS.splice(0, PRODUCTS.length, ...list.map((p) => ({ ...p, img: rendered.get(p.id) }))); // same array, so three-scene.js sees it
    CATEGORIES.splice(0, CATEGORIES.length, ...cats);
  });
}
window.SHOP.ready = loadProducts().catch(() => {});
window.SHOP.ready.then(() => {
  cart = cart.filter((l) => PRODUCTS.some((p) => p.id === l.id)); // drop products removed since the visit
  save();
  renderFilters();
  renderGrid();
  render();
});

const { money, esc, picture } = window.SHOP;
const $ = (id) => document.getElementById(id);

const STATUS = {
  new: 'Шинэ',
  confirmed: 'Баталгаажсан',
  shipping: 'Хүргэлтэнд',
  delivered: 'Хүргэгдсэн',
  cancelled: 'Цуцалсан',
};
const state = { orders: [], products: [], categories: [], comments: [], filter: 'all', cmFilter: 'pending', query: '', days: 0 };

// ---------- API ----------
const key = () => sessionStorage.getItem('adminKey') || '';
async function api(path, { method = 'GET', body } = {}) {
  const res = await fetch(path, { method, headers: { 'Content-Type': 'application/json', 'x-admin-key': key() }, body: body && JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401) { logout(); throw new Error(data.error || 'Нууц үг буруу'); }
  if (!res.ok) throw new Error(data.error || 'Алдаа гарлаа');
  return data;
}
let toastTimer;
function toast(text, bad) {
  const t = $('toast');
  t.textContent = text;
  t.className = 'toast show' + (bad ? ' bad' : '');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (t.className = 'toast'), 2600);
}
const fmtDate = (iso) => new Date(iso).toLocaleString('mn-MN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false });

// ---------- Login ----------
async function load() {
  [state.orders, state.products, state.categories, state.comments] = await Promise.all([api('/api/admin/orders'), api('/api/admin/products'), api('/api/categories'), api('/api/admin/comments')]);
  renderAll();
}
$('loginForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  sessionStorage.setItem('adminKey', $('key').value);
  try {
    await load();
    showApp();
  } catch (err) {
    $('loginError').textContent = err.message;
  }
});
function showApp() {
  $('login').hidden = true;
  $('app').hidden = false;
  showTab();
}
function logout() {
  sessionStorage.removeItem('adminKey');
  $('app').hidden = true;
  $('login').hidden = false;
  $('key').value = '';
}
$('logout').onclick = logout;
$('refresh').onclick = () => load().then(() => toast('Шинэчиллээ')).catch((e) => toast(e.message, true));

// ---------- Tabs (hash routing, so a refresh stays on the same tab) ----------
function showTab() {
  const tab = ['dashboard', 'orders', 'products', 'comments'].includes(location.hash.slice(1)) ? location.hash.slice(1) : 'dashboard';
  for (const a of document.querySelectorAll('[data-tab]')) a.setAttribute('aria-selected', String(a.dataset.tab === tab));
  for (const v of document.querySelectorAll('.view')) v.hidden = v.id !== 'view-' + tab;
}
addEventListener('hashchange', showTab);

function renderAll() {
  renderDashboard();
  renderOrders();
  renderProducts();
  renderComments();
  const n = state.orders.filter((o) => o.status === 'new').length;
  $('newBadge').hidden = !n;
  $('newBadge').textContent = n;
}

// ---------- Comments (held for approval) ----------
$('cmFilter').addEventListener('click', (e) => {
  const b = e.target.closest('[data-cm-filter]');
  if (b) { state.cmFilter = b.dataset.cmFilter; renderComments(); }
});
function renderComments() {
  const pending = state.comments.filter((c) => c.status === 'pending').length;
  $('cmBadge').hidden = !pending;
  $('cmBadge').textContent = pending;
  const count = (k) => state.comments.filter((c) => k === 'all' || c.status === k).length;
  $('cmFilter').innerHTML = [['pending', 'Хүлээгдэж буй'], ['approved', 'Нийтлэгдсэн'], ['all', 'Бүгд']].map(([k, l]) =>
    `<button data-cm-filter="${k}" aria-pressed="${state.cmFilter === k}">${l} <span>${count(k)}</span></button>`).join('');
  const list = state.comments.filter((c) => state.cmFilter === 'all' || c.status === state.cmFilter);
  $('cmList').innerHTML = list.length ? list.map((c) => `
    <article class="comment">
      <div class="o-id"><b>${esc(c.name)}</b><time>${fmtDate(c.createdAt)}</time></div>
      <div class="cm-body"><span class="p-cat">${esc(c.productName)}</span><p>${esc(c.text)}</p></div>
      <span class="badge ${c.status === 'approved' ? 's-delivered' : 's-new'}">${c.status === 'approved' ? 'Нийтлэгдсэн' : 'Хүлээгдэж буй'}</span>
      <div class="p-actions">
        ${c.status === 'approved' ? `<button class="ghost" data-cm="${esc(c.id)}" data-to="pending">Нуух</button>` : `<button class="btn" data-cm="${esc(c.id)}" data-to="approved">Зөвшөөрөх</button>`}
        <button class="ghost danger" data-cm-del="${esc(c.id)}">Устгах</button>
      </div>
    </article>`).join('') : '<p class="empty">Энд сэтгэгдэл алга.</p>';
}
$('cmList').addEventListener('click', async (e) => {
  const set = e.target.closest('[data-cm]'), del = e.target.closest('[data-cm-del]');
  const id = set?.dataset.cm || del?.dataset.cmDel;
  if (!id) return;
  try {
    if (set) {
      const saved = await api(`/api/admin/comments/${encodeURIComponent(id)}`, { method: 'PATCH', body: { status: set.dataset.to } });
      state.comments = state.comments.map((c) => (c.id === id ? { ...c, status: saved.status } : c));
      toast(saved.status === 'approved' ? 'Дэлгүүрт нийтлэгдлээ' : 'Нууллаа');
    } else {
      if (!confirm('Энэ сэтгэгдлийг устгах уу?')) return;
      await api(`/api/admin/comments/${encodeURIComponent(id)}`, { method: 'DELETE' });
      state.comments = state.comments.filter((c) => c.id !== id);
      toast('Устгалаа');
    }
    renderComments();
  } catch (err) { toast(err.message, true); }
});

// ---------- Dashboard ----------
$('period').addEventListener('click', (e) => {
  const b = e.target.closest('[data-days]');
  if (!b) return;
  state.days = Number(b.dataset.days);
  for (const x of $('period').children) x.setAttribute('aria-checked', String(x === b));
  renderDashboard();
});
const dayKey = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

function renderDashboard() {
  const since = state.days ? Date.now() - state.days * 864e5 : 0;
  const inPeriod = state.orders.filter((o) => new Date(o.createdAt) >= since);
  const live = inPeriod.filter((o) => o.status !== 'cancelled'); // cancelled orders don't count as sales
  const revenue = live.reduce((s, o) => s + o.total, 0);
  const cancelled = inPeriod.length - live.length;
  $('tOrders').textContent = live.length;
  $('tOrdersSub').textContent = cancelled ? `${cancelled} цуцалсан тооцоонд ороогүй` : 'Цуцалсан захиалга алга';
  $('tRevenue').textContent = money(revenue);
  $('tAvg').textContent = money(live.length ? Math.round(revenue / live.length) : 0);
  $('tPending').textContent = state.orders.filter((o) => o.status === 'new').length;

  $('statusList').innerHTML = Object.entries(STATUS).map(([k, label]) => {
    const n = inPeriod.filter((o) => o.status === k).length;
    return `<li><span class="badge s-${k}">${label}</span><b>${n}</b></li>`;
  }).join('');

  const byProduct = new Map();
  for (const o of live) for (const l of o.lines) {
    const t = byProduct.get(l.name) || { qty: 0, sum: 0 };
    byProduct.set(l.name, { qty: t.qty + l.qty, sum: t.sum + l.sum });
  }
  const top = [...byProduct].sort((a, b) => b[1].sum - a[1].sum).slice(0, 5);
  const max = top[0]?.[1].sum || 1;
  $('topList').innerHTML = top.length ? top.map(([name, t]) => `
    <li><div class="top-row"><span>${esc(name)}</span><b>${money(t.sum)}</b></div>
      <div class="top-bar"><i style="width:${(t.sum / max) * 100}%"></i></div><small>${t.qty} ширхэг</small></li>`).join('')
    : '<li class="empty">Борлуулалт хараахан алга</li>';

  const low = state.products.filter((p) => p.stock !== null && p.stock <= 2).sort((a, b) => a.stock - b.stock);
  $('lowStock').innerHTML = low.length ? low.map((p) =>
    `<li><span>${esc(p.name)}</span><b class="${p.stock ? '' : 'out'}">${p.stock ? p.stock + ' үлдсэн' : 'Дууссан'}</b></li>`).join('')
    : '<li class="empty">Бүх бараа хангалттай байна</li>';

  renderChart();
}

// 14-day revenue bars: one series, so no legend; each bar has a hover tooltip and the table below repeats the numbers.
function renderChart() {
  const days = [];
  for (let i = 13; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    days.push({ key: dayKey(d), label: `${d.getMonth() + 1}/${d.getDate()}`, sum: 0, count: 0 });
  }
  const idx = new Map(days.map((d, i) => [d.key, i]));
  for (const o of state.orders) {
    if (o.status === 'cancelled') continue;
    const i = idx.get(dayKey(new Date(o.createdAt)));
    if (i !== undefined) { days[i].sum += o.total; days[i].count++; }
  }
  const W = 700, H = 220, L = 56, B = 26, T = 10;
  const max = Math.max(...days.map((d) => d.sum), 1);
  const step = niceStep(max / 3);
  const top = Math.ceil(max / step) * step;
  const y = (v) => T + (H - T - B) * (1 - v / top);
  const bw = (W - L) / days.length;
  let svg = '';
  for (let v = 0; v <= top; v += step) {
    svg += `<line x1="${L}" x2="${W}" y1="${y(v)}" y2="${y(v)}" class="grid"/><text x="${L - 8}" y="${y(v) + 4}" class="axis" text-anchor="end">${short(v)}</text>`;
  }
  days.forEach((d, i) => {
    const x = L + i * bw + 3, w = bw - 6, h = y(0) - y(d.sum);
    if (d.sum) svg += `<path class="bar" d="M${x},${y(0)} V${y(d.sum) + 4} q0,-4 4,-4 h${w - 8} q4,0 4,4 V${y(0)} Z"/>`;
    // hit target is the full column, larger than the bar
    svg += `<rect class="hit" x="${L + i * bw}" y="${T}" width="${bw}" height="${H - T - B}" data-i="${i}"/>`;
    if (i % 2 === 0 || days.length <= 7) svg += `<text x="${L + i * bw + bw / 2}" y="${H - 8}" class="axis" text-anchor="middle">${d.label}</text>`;
  });
  $('chart').innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Сүүлийн 14 хоногийн өдөр тутмын борлуулалт">${svg}</svg>`;
  $('chartTable').innerHTML = '<tr><th>Өдөр</th><th>Захиалга</th><th>Борлуулалт</th></tr>' + days.map((d) => `<tr><td>${d.label}</td><td>${d.count}</td><td>${money(d.sum)}</td></tr>`).join('');
  const tip = $('tooltip');
  $('chart').onmousemove = (e) => {
    const r = e.target.closest('.hit');
    if (!r) { tip.hidden = true; return; }
    const d = days[r.dataset.i];
    tip.innerHTML = `<b>${d.label}</b><br>${money(d.sum)} · ${d.count} захиалга`;
    tip.hidden = false;
    tip.style.left = e.clientX + 12 + 'px';
    tip.style.top = e.clientY - 40 + 'px';
  };
  $('chart').onmouseleave = () => (tip.hidden = true);
}
function niceStep(raw) {
  const p = 10 ** Math.floor(Math.log10(raw || 1));
  return [1, 2, 5, 10].map((m) => m * p).find((s) => s >= raw);
}
const short = (v) => (v >= 1e6 ? +(v / 1e6).toFixed(1) + 'сая' : v >= 1e3 ? +(v / 1e3).toFixed(0) + 'мян' : String(v));

// ---------- Orders ----------
$('search').addEventListener('input', (e) => { state.query = e.target.value.trim().toLowerCase(); renderOrders(); });
$('statusFilter').addEventListener('click', (e) => {
  const b = e.target.closest('[data-filter]');
  if (b) { state.filter = b.dataset.filter; renderOrders(); }
});
document.addEventListener('click', (e) => {
  const a = e.target.closest('[data-goto-status]');
  if (a) { state.filter = a.dataset.gotoStatus; renderOrders(); }
});

const PAY = { paid: ['Төлсөн', 's-delivered'], pending: ['Төлбөр хүлээгдэж буй', 's-confirmed'], error: ['QPay алдаа', 's-new'], cancelled: ['Нэхэмжлэх цуцлагдсан', 's-cancelled'], expired: ['Хугацаа дууссан', 's-cancelled'] };
function payBadge(o) {
  if (o.payment?.method !== 'qpay') return '';
  const [label, cls] = PAY[o.payment.status] || PAY.pending;
  const check = o.payment.status === 'pending' ? `<button class="ghost small" data-check="${esc(o.id)}">Төлбөр шалгах</button>`
    : o.payment.status === 'error' && o.status !== 'cancelled' ? `<button class="ghost small" data-retry="${esc(o.id)}" title="${esc(o.payment.error || '')}">QPay дахин үүсгэх</button>` : '';
  return `<span class="badge ${cls} pay-badge">${label}</span>${check}`;
}
$('orderList').addEventListener('click', async (e) => {
  const r = e.target.closest('[data-retry]');
  if (!r) return;
  r.disabled = true;
  try {
    const res = await fetch(`/api/orders/${encodeURIComponent(r.dataset.retry)}/invoice`, { method: 'POST' });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Амжилтгүй');
    toast('QPay нэхэмжлэх үүслээ. Хэрэглэгч "Төлбөр төлөх"-өөр төлж болно.');
    await load();
  } catch (err) { toast(err.message, true); r.disabled = false; }
});
$('orderList').addEventListener('click', async (e) => {
  const b = e.target.closest('[data-check]');
  if (!b) return;
  b.disabled = true;
  try {
    const o = await api(`/api/admin/orders/${encodeURIComponent(b.dataset.check)}/check-payment`, { method: 'POST' });
    state.orders = state.orders.map((x) => (x.id === o.id ? { ...x, ...o } : x));
    toast(o.payment?.status === 'paid' ? 'Төлбөр төлөгдсөн байна' : 'Төлбөр хараахан ирээгүй');
    renderAll();
  } catch (err) { toast(err.message, true); b.disabled = false; }
});

function renderOrders() {
  const count = (k) => state.orders.filter((o) => k === 'all' || o.status === k).length;
  $('statusFilter').innerHTML = [['all', 'Бүгд'], ...Object.entries(STATUS)].map(([k, label]) =>
    `<button data-filter="${k}" aria-pressed="${state.filter === k}">${label} <span>${count(k)}</span></button>`).join('');
  const q = state.query;
  const list = state.orders.filter((o) => (state.filter === 'all' || o.status === state.filter)
    && (!q || [o.id, o.name, o.phone].some((v) => String(v).toLowerCase().includes(q))));
  $('orderList').innerHTML = list.length ? list.map((o) => `
    <article class="order s-line-${o.status}">
      <div class="o-id"><b>#${esc(o.id)}</b><time>${fmtDate(o.createdAt)}</time></div>
      <div class="o-cust"><b>${esc(o.name)}</b> · <a href="tel:${esc(o.phone)}">${esc(o.phone)}</a>${o.delivery === 'pickup' ? '<p><span class="p-cat">Өөрөө ирж авна</span></p>' : `<p>${esc(o.address)}</p>`}${o.note ? `<p class="note">${esc(o.note)}</p>` : ''}</div>
      <ul class="o-items">${o.lines.map((l) => `<li>${esc(l.name)} <span>× ${l.qty}</span></li>`).join('')}</ul>
      <div class="o-total"><b>${money(o.total)}</b><small>${o.delivery === 'pickup' ? 'өөрөө авна' : o.shipping ? 'хүргэлт ' + money(o.shipping) : 'хүргэлт үнэгүй'}</small>${payBadge(o)}</div>
      <label class="o-status"><span class="sr">Төлөв</span>
        <select data-order="${esc(o.id)}" class="badge s-${o.status}">${Object.entries(STATUS).map(([k, l]) => `<option value="${k}" ${k === o.status ? 'selected' : ''}>${l}</option>`).join('')}</select>
      </label>
    </article>`).join('') : '<p class="empty">Энд захиалга алга.</p>';
}
$('orderList').addEventListener('change', async (e) => {
  const sel = e.target.closest('[data-order]');
  if (!sel) return;
  const o = state.orders.find((x) => x.id === sel.dataset.order);
  const prev = o.status;
  sel.disabled = true;
  try {
    Object.assign(o, await api(`/api/admin/orders/${encodeURIComponent(o.id)}`, { method: 'PATCH', body: { status: sel.value } }));
    toast(`#${o.id}: ${STATUS[o.status]}`);
  } catch (err) {
    o.status = prev;
    toast(err.message, true);
  }
  renderAll();
});

// ---------- Products ----------
const catOf = (id) => state.categories.find((c) => c.id === id);
const LOOK = { tree: '3D гацуур', wreath: '3D хэлхээ' };

function renderCategories() {
  $('catList').innerHTML = state.categories.map((c) => {
    const n = state.products.filter((p) => p.category === c.id).length;
    return `<li><b>${esc(c.name)}</b><small>${LOOK[c.model] || 'Зургаар'} · ${n} бүтээгдэхүүн</small>
      <span><button class="ghost" data-cat-rename="${esc(c.id)}">Нэр солих</button><button class="ghost danger" data-cat-del="${esc(c.id)}" ${n ? 'disabled title="Бүтээгдэхүүнтэй төрлийг устгах боломжгүй"' : ''}>Устгах</button></span></li>`;
  }).join('');
}
$('catForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.target.elements;
  try {
    state.categories.push(await api('/api/admin/categories', { method: 'POST', body: { name: f.catName.value, model: f.catModel.value } }));
    e.target.reset();
    renderCategories();
    toast('Төрөл нэмлээ');
  } catch (err) { toast(err.message, true); }
});
$('catList').addEventListener('click', async (e) => {
  const rn = e.target.closest('[data-cat-rename]'), del = e.target.closest('[data-cat-del]');
  const c = catOf((rn || del)?.dataset.catRename || (rn || del)?.dataset.catDel);
  if (!c) return;
  try {
    if (rn) {
      const name = prompt('Төрлийн шинэ нэр', c.name);
      if (!name || name === c.name) return;
      Object.assign(c, await api(`/api/admin/categories/${encodeURIComponent(c.id)}`, { method: 'PUT', body: { name } }));
      toast('Нэр солигдлоо');
    } else {
      if (!confirm(`"${c.name}" төрлийг устгах уу?`)) return;
      await api(`/api/admin/categories/${encodeURIComponent(c.id)}`, { method: 'DELETE' });
      state.categories = state.categories.filter((x) => x !== c);
      toast('Устгалаа');
    }
    renderCategories();
    renderProducts();
  } catch (err) { toast(err.message, true); }
});

function renderProducts() {
  renderCategories();
  $('productList').innerHTML = state.products.length ? state.products.map((p) => `
    <article class="prod ${p.active ? '' : 'off'}">
      <img src="${esc(picture(p))}" alt="">
      <div class="p-main"><b>${esc(p.name)}</b><span class="p-cat">${esc(catOf(p.category)?.name || 'Төрөлгүй')}</span><small>${esc(p.desc)}</small></div>
      <span class="p-price">${money(p.price)}<small class="${p.stock === 0 ? 'out' : ''}">${p.stock == null ? 'Тоолохгүй' : p.stock === 0 ? 'Дууссан' : `Үлдэгдэл ${p.stock}`}</small></span>
      <label class="switch"><input type="checkbox" data-active="${esc(p.id)}" ${p.active ? 'checked' : ''}> ${p.active ? 'Харагдаж байна' : 'Нуусан'}</label>
      <div class="p-actions"><button class="ghost" data-edit="${esc(p.id)}">Засах</button><button class="ghost danger" data-del="${esc(p.id)}">Устгах</button></div>
    </article>`).join('') : '<p class="empty">Бүтээгдэхүүн алга. Шинээр нэмнэ үү.</p>';
}
const payload = (p, patch = {}) => ({ name: p.name, price: p.price, desc: p.desc, category: p.category, star: !!p.model?.star, images: p.images || [], stock: p.stock, specs: p.specs, active: p.active, ...patch });
async function saveProduct(id, body) {
  const saved = await api(id ? `/api/admin/products/${encodeURIComponent(id)}` : '/api/admin/products', { method: id ? 'PUT' : 'POST', body });
  if (id) state.products = state.products.map((p) => (p.id === id ? saved : p));
  else state.products.push(saved);
  renderProducts();
  return saved;
}
$('productList').addEventListener('change', async (e) => {
  const box = e.target.closest('[data-active]');
  if (!box) return;
  const p = state.products.find((x) => x.id === box.dataset.active);
  try {
    await saveProduct(p.id, payload(p, { active: box.checked }));
    toast(box.checked ? 'Дэлгүүрт харагдана' : 'Дэлгүүрээс нуулаа');
  } catch (err) { toast(err.message, true); renderProducts(); }
});
$('productList').addEventListener('click', async (e) => {
  const ed = e.target.closest('[data-edit]'), del = e.target.closest('[data-del]');
  if (ed) openProduct(state.products.find((p) => p.id === ed.dataset.edit));
  if (del) {
    const p = state.products.find((x) => x.id === del.dataset.del);
    if (!confirm(`"${p.name}"-г устгах уу? Өмнөх захиалгууд хэвээр үлдэнэ.`)) return;
    try {
      await api(`/api/admin/products/${encodeURIComponent(p.id)}`, { method: 'DELETE' });
      state.products = state.products.filter((x) => x !== p);
      renderProducts();
      toast('Устгалаа');
    } catch (err) { toast(err.message, true); }
  }
});

// product dialog
const dlg = $('productDialog'), form = $('productForm'), F = form.elements; // not F.name: that is the form's own name attribute
// Photos in the form: saved ones have a `path`, new ones a `file` that uploads on save. First = main photo.
let editing = null, pics = [];
function renderPics() {
  $('pics').innerHTML = pics.map((p, i) => `
    <figure class="${i === 0 ? 'main' : ''}">
      <img src="${esc(p.src)}" alt="">
      <figcaption>${i === 0 ? 'Гол зураг' : `<button type="button" class="ghost" data-pic-main="${i}">Гол болгох</button>`}
        <button type="button" class="ghost danger" data-pic-del="${i}" aria-label="Зураг хасах">Хасах</button></figcaption>
    </figure>`).join('');
  $('photoHint').hidden = pics.length > 0;
  $('photoInput').disabled = pics.length >= 8;
}
$('pics').addEventListener('click', (e) => {
  const main = e.target.closest('[data-pic-main]'), del = e.target.closest('[data-pic-del]');
  if (main) pics.unshift(...pics.splice(+main.dataset.picMain, 1));
  if (del) pics.splice(+del.dataset.picDel, 1);
  renderPics();
});
function openProduct(p) {
  editing = p || null;
  $('pTitle').textContent = p ? 'Бүтээгдэхүүн засах' : 'Шинэ бүтээгдэхүүн';
  form.reset();
  F.name.value = p?.name || '';
  F.price.value = p?.price || '';
  F.desc.value = p?.desc || '';
  F.category.innerHTML = state.categories.map((c) => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('');
  F.category.value = p?.category || state.categories[0]?.id || '';
  F.star.checked = !!p?.model?.star;
  F.active.checked = p ? p.active : true;
  F.stock.value = p?.stock ?? '';
  const sp = p?.specs || {};
  F.height.value = sp.height ?? '';
  F.width.value = sp.width ?? '';
  F.weight.value = sp.weight ?? '';
  F.makeTime.value = sp.makeTime || '';
  $('extraSpecs').innerHTML = '';
  (sp.extra || []).forEach((r) => addSpecRow(r.label, r.value));
  pics = (p?.images || []).map((path) => ({ path, src: path }));
  renderPics();
  showLook();
  $('productError').textContent = '';
  dlg.showModal();
}
$('addProduct').onclick = () => openProduct();
$('productCancel').onclick = () => dlg.close();
// The category decides the look: 3D tree/wreath, or the product photo.
function showLook() {
  const model = catOf(F.category.value)?.model;
  $('starField').hidden = model !== 'tree';
  $('catHint').textContent = model ? `${LOOK[model]} дүрстэй. Зураг оруулбал картан дээр эхний зураг нь харагдана.` : 'Энэ төрөл зургаар харагдана — зураг оруулна уу.';
}
F.category.onchange = showLook;
// Custom spec rows, e.g. "Материал: эсгий"
function addSpecRow(label = '', value = '') {
  if ($('extraSpecs').children.length >= 10) return toast('Нэмэлт үзүүлэлт 10 хүртэл', true);
  const row = document.createElement('div');
  row.className = 'spec-row';
  row.innerHTML = `<input aria-label="Үзүүлэлтийн нэр" placeholder="Нэр (Материал)" maxlength="30" value="${esc(label)}">
    <input aria-label="Утга" placeholder="Утга (эсгий)" maxlength="60" value="${esc(value)}">
    <button type="button" class="ghost danger" aria-label="Мөр хасах">Хасах</button>`;
  row.querySelector('button').onclick = () => row.remove();
  $('extraSpecs').append(row);
}
$('addSpec').onclick = () => addSpecRow();
const readSpecs = () => ({
  height: F.height.value, width: F.width.value, weight: F.weight.value, makeTime: F.makeTime.value,
  extra: [...$('extraSpecs').children].map((r) => { const [l, v] = r.querySelectorAll('input'); return { label: l.value, value: v.value }; }),
});

$('photoInput').onchange = (e) => {
  const files = [...e.target.files].slice(0, 8 - pics.length);
  if (e.target.files.length > files.length) toast('Хамгийн ихдээ 8 зураг', true);
  pics.push(...files.map((file) => ({ file, src: URL.createObjectURL(file) })));
  e.target.value = '';
  renderPics();
};

// Phone photos are often 5–10MB: shrink to 1400px JPEG in the browser before uploading.
function shrink(file, max = 1400) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * k);
      c.height = Math.round(img.height * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(img.src);
      resolve(c.toDataURL('image/jpeg', 0.85));
    };
    img.onerror = () => reject(new Error('Зургийг уншиж чадсангүй. JPG эсвэл PNG зураг сонгоно уу.'));
    img.src = URL.createObjectURL(file);
  });
}
form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const btn = $('productSave');
  btn.disabled = true;
  btn.textContent = 'Хадгалж байна…';
  $('productError').textContent = '';
  try {
    for (const p of pics) if (!p.path) p.path = (await api('/api/admin/upload', { method: 'POST', body: { dataUrl: await shrink(p.file) } })).img;
    await saveProduct(editing?.id, {
      name: F.name.value, price: Number(F.price.value), desc: F.desc.value,
      category: F.category.value, star: F.star.checked, active: F.active.checked,
      images: pics.map((p) => p.path), stock: F.stock.value === '' ? null : Number(F.stock.value), specs: readSpecs(),
    });
    dlg.close();
    toast('Хадгаллаа');
  } catch (err) {
    $('productError').textContent = err.message;
  } finally {
    btn.disabled = false;
    btn.textContent = 'Хадгалах';
  }
});

// stay signed in for this browser tab
if (key()) load().then(showApp).catch(() => {});

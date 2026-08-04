// ===== Telegram WebApp init =====
const tg = window.Telegram?.WebApp;
if (tg) {
  tg.ready();
  tg.expand();
  tg.setHeaderColor?.('#121212');
  tg.setBackgroundColor?.('#121212');
}

function haptic(type = "light") {
  tg?.HapticFeedback?.impactOccurred?.(type);
}

// Заголовок для авторизации админ-запросов на backend
const authHeaders = {
  "Content-Type": "application/json",
  "X-Telegram-Init-Data": tg?.initData || ""
};

let currentTab = "products";
let productsCache = [];
let editingImages = [];   // массив base64-строк, до 4 шт.
const MAX_IMAGES = 4;

const BADGE_LABELS = { hit: "🔥 Хит", stock: "🛡 В наличии", sale: "⚡ Скидка" };

// ===== Tabs =====
document.querySelectorAll(".admin-tab").forEach(btn => {
  btn.addEventListener("click", () => {
    haptic("light");
    document.querySelectorAll(".admin-tab").forEach(b => b.classList.remove("active-tab"));
    btn.classList.add("active-tab");
    currentTab = btn.dataset.tab;
    document.getElementById("tab-products").classList.toggle("hidden", currentTab !== "products");
    document.getElementById("tab-orders").classList.toggle("hidden", currentTab !== "orders");
    document.getElementById("tab-promo").classList.toggle("hidden", currentTab !== "promo");
    document.getElementById("tab-analytics").classList.toggle("hidden", currentTab !== "analytics");
    if (currentTab === "orders") loadOrders();
    if (currentTab === "promo") loadPromoCodes();
    if (currentTab === "analytics") loadStats();
  });
});

// ===== Load products (all categories, admin view) =====
async function loadProducts() {
  const [knives, axes, swords] = await Promise.all([
    fetch("/api/products?category=knives").then(r => r.json()),
    fetch("/api/products?category=axes").then(r => r.json()),
    fetch("/api/products?category=swords").then(r => r.json())
  ]);
  productsCache = [...knives, ...axes, ...swords];
  renderProductList();
}

const CATEGORY_LABELS = { knives: "Ножи", axes: "Топоры", swords: "Мечи" };

function renderProductList() {
  const list = document.getElementById("adminProductList");
  if (productsCache.length === 0) {
    list.innerHTML = `<p class="text-center text-gray-500 text-sm py-10">Товаров пока нет</p>`;
    return;
  }
  list.innerHTML = productsCache.map(p => `
    <div class="product-card flex gap-3 p-3 items-center cursor-pointer" data-id="${p.id}">
      <div class="w-16 h-16 rounded-lg overflow-hidden flex-shrink-0 bg-black/30 flex items-center justify-center relative">
        ${p.image_base64 ? `<img src="${p.image_base64}" class="w-full h-full object-cover" />` : `<span class="opacity-30">🗡️</span>`}
        ${p.images && p.images.length > 1 ? `<span class="absolute bottom-0.5 right-0.5 bg-black/60 text-white text-[9px] px-1 rounded">+${p.images.length - 1}</span>` : ""}
      </div>
      <div class="flex-1 min-w-0">
        <p class="text-sm font-semibold truncate">${p.title}</p>
        <p class="text-xs text-gray-400">${CATEGORY_LABELS[p.category] || p.category}${p.badge && BADGE_LABELS[p.badge] ? " · " + BADGE_LABELS[p.badge] : ""}</p>
        <p class="price-badge text-sm mt-1">${p.price.toLocaleString("ru-RU")} ₽</p>
      </div>
    </div>
  `).join("");

  list.querySelectorAll("[data-id]").forEach(el => {
    el.addEventListener("click", () => openProductForm(Number(el.dataset.id)));
  });
}

// ===== Product form sheet =====
const pfSheet = document.getElementById("productFormSheet");
const pfOverlay = document.getElementById("productFormOverlay");

function renderImagesGrid() {
  const grid = document.getElementById("pfImagesGrid");
  grid.innerHTML = editingImages.map((src, i) => `
    <div class="relative w-full aspect-square rounded-lg overflow-hidden border border-white/10">
      <img src="${src}" class="w-full h-full object-cover" />
      ${i === 0 ? `<span class="absolute top-0.5 left-0.5 bg-gold text-bg text-[9px] font-bold px-1 rounded">Главное</span>` : ""}
      <button type="button" data-idx="${i}" class="pf-img-remove absolute top-0.5 right-0.5 w-5 h-5 rounded-full bg-black/60 text-white text-[11px] flex items-center justify-center">✕</button>
    </div>
  `).join("");

  grid.querySelectorAll(".pf-img-remove").forEach(btn => {
    btn.addEventListener("click", () => {
      editingImages.splice(Number(btn.dataset.idx), 1);
      renderImagesGrid();
    });
  });
}

function openProductForm(id = null) {
  haptic("medium");
  const product = id ? productsCache.find(p => p.id === id) : null;
  editingImages = product?.images && product.images.length
    ? [...product.images]
    : (product?.image_base64 ? [product.image_base64] : []);

  document.getElementById("formTitle").textContent = product ? "Редактировать товар" : "Новый товар";
  document.getElementById("pfId").value = product?.id || "";
  document.getElementById("pfTitle").value = product?.title || "";
  document.getElementById("pfCategory").value = product?.category || "knives";
  document.getElementById("pfSubtitle").value = product?.subtitle || "";
  document.getElementById("pfDescription").value = product?.description || "";
  document.getElementById("pfIncludedItems").value = product?.included_items || "";
  document.getElementById("pfPrice").value = product?.price || "";
  document.getElementById("pfOldPrice").value = product?.old_price || "";
  document.getElementById("pfBadge").value = product?.badge || "";
  document.getElementById("pfImageInput").value = "";

  renderImagesGrid();

  document.getElementById("pfDeleteBtn").classList.toggle("hidden", !product);

  pfSheet.classList.remove("hidden");
  requestAnimationFrame(() => pfSheet.classList.add("open"));
}

function closeProductForm() {
  pfSheet.classList.remove("open");
  setTimeout(() => pfSheet.classList.add("hidden"), 300);
}

document.getElementById("newProductBtn").addEventListener("click", () => openProductForm(null));
pfOverlay.addEventListener("click", closeProductForm);
document.getElementById("pfCancelBtn").addEventListener("click", closeProductForm);

// Конвертация загруженных фото в Base64 (для хранения без внешнего S3), до 4 шт. суммарно
document.getElementById("pfImageInput").addEventListener("change", (e) => {
  const files = Array.from(e.target.files || []);
  if (!files.length) return;

  const freeSlots = MAX_IMAGES - editingImages.length;
  if (freeSlots <= 0) {
    tg?.showAlert ? tg.showAlert(`Максимум ${MAX_IMAGES} фото на товар`) : alert(`Максимум ${MAX_IMAGES} фото на товар`);
    e.target.value = "";
    return;
  }

  const toRead = files.slice(0, freeSlots);
  let loaded = 0;
  toRead.forEach(file => {
    const reader = new FileReader();
    reader.onload = () => {
      editingImages.push(reader.result); // data:image/...;base64,...
      loaded++;
      if (loaded === toRead.length) {
        renderImagesGrid();
        e.target.value = "";
      }
    };
    reader.readAsDataURL(file);
  });
});

document.getElementById("pfSaveBtn").addEventListener("click", async () => {
  const id = document.getElementById("pfId").value;
  const payload = {
    title: document.getElementById("pfTitle").value.trim(),
    category: document.getElementById("pfCategory").value,
    subtitle: document.getElementById("pfSubtitle").value.trim(),
    description: document.getElementById("pfDescription").value.trim(),
    included_items: document.getElementById("pfIncludedItems").value.trim(),
    price: parseFloat(document.getElementById("pfPrice").value) || 0,
    old_price: document.getElementById("pfOldPrice").value
      ? parseFloat(document.getElementById("pfOldPrice").value)
      : null,
    images: editingImages.slice(0, MAX_IMAGES),
    badge: document.getElementById("pfBadge").value
  };

  if (!payload.title || !payload.price) {
    tg?.showAlert ? tg.showAlert("Укажите название и цену") : alert("Укажите название и цену");
    return;
  }

  const url = id ? `/api/products/${id}` : "/api/products";
  const method = id ? "PUT" : "POST";

  try {
    const res = await fetch(url, { method, headers: authHeaders, body: JSON.stringify(payload) });
    if (!res.ok) throw new Error("Save failed");
    haptic("heavy");
    closeProductForm();
    await loadProducts();
  } catch (e) {
    console.error(e);
    tg?.showAlert ? tg.showAlert("Ошибка сохранения товара") : alert("Ошибка сохранения товара");
  }
});

document.getElementById("pfDeleteBtn").addEventListener("click", async () => {
  const id = document.getElementById("pfId").value;
  if (!id) return;
  try {
    await fetch(`/api/products/${id}`, { method: "DELETE", headers: authHeaders });
    haptic("heavy");
    closeProductForm();
    await loadProducts();
  } catch (e) {
    console.error(e);
  }
});

// ===== Orders =====
const STATUS_LABELS = { new: "Новый", processing: "В обработке", shipped: "Отправлен", done: "Завершён", cancelled: "Отменён" };

async function loadOrders() {
  const list = document.getElementById("ordersList");
  list.innerHTML = `<p class="text-center text-gray-500 text-sm py-10">Загрузка...</p>`;
  try {
    const res = await fetch("/api/orders", { headers: authHeaders });
    const orders = await res.json();
    renderOrders(orders);
  } catch (e) {
    list.innerHTML = `<p class="text-center text-gray-500 text-sm py-10">Ошибка загрузки заказов</p>`;
  }
}

function renderOrders(orders) {
  const list = document.getElementById("ordersList");
  if (orders.length === 0) {
    list.innerHTML = `<p class="text-center text-gray-500 text-sm py-10">Заказов пока нет</p>`;
    return;
  }
  list.innerHTML = orders.map(o => `
    <div class="product-card p-4">
      <div class="flex justify-between items-start mb-2">
        <div>
          <p class="text-sm font-semibold">Заказ #${o.id}</p>
          <p class="text-xs text-gray-500">${new Date(o.created_at).toLocaleString("ru-RU")}</p>
        </div>
        <span class="order-status ${o.status}">${STATUS_LABELS[o.status]}</span>
      </div>
      <p class="text-sm">👤 ${o.customer_name}</p>
      <p class="text-sm text-gray-400">📞 ${o.phone}</p>
      <p class="text-sm text-gray-400">💬 @${o.tg_username || "—"}</p>
      <div class="text-xs text-gray-400 mt-2 space-y-0.5">
        ${o.items.map(i => `<div>${i.title} × ${i.qty} — ${(i.price * i.qty).toLocaleString("ru-RU")} ₽</div>`).join("")}
      </div>
      ${o.promo_code ? `<p class="text-xs text-green-400 mt-1">Промокод ${o.promo_code}: −${o.discount.toLocaleString("ru-RU")} ₽</p>` : ""}
      ${o.comment ? `<p class="text-xs text-gray-300 mt-2 bg-white/5 rounded-lg p-2">📝 ${o.comment}</p>` : ""}
      <p class="price-badge text-sm mt-2">Итого: ${o.total.toLocaleString("ru-RU")} ₽</p>

      ${o.status !== "cancelled" ? `
      <div class="flex gap-2 mt-3 flex-wrap">
        <button data-order="${o.id}" data-status="processing" class="status-btn flex-1 py-2 rounded-lg bg-white/5 border border-white/10 text-xs">В обработку</button>
        <button data-order="${o.id}" data-status="shipped" class="status-btn flex-1 py-2 rounded-lg bg-white/5 border border-white/10 text-xs">Отправлен</button>
        <button data-order="${o.id}" data-status="done" class="status-btn flex-1 py-2 rounded-lg bg-white/5 border border-white/10 text-xs">Завершить</button>
      </div>` : ""}
    </div>
  `).join("");

  list.querySelectorAll(".status-btn").forEach(btn => {
    btn.addEventListener("click", async () => {
      haptic("medium");
      await fetch(`/api/orders/${btn.dataset.order}/status`, {
        method: "PATCH",
        headers: authHeaders,
        body: JSON.stringify({ status: btn.dataset.status })
      });
      loadOrders();
    });
  });
}

// ===== Promo codes =====
async function loadPromoCodes() {
  const list = document.getElementById("promoList");
  list.innerHTML = `<p class="text-center text-gray-500 text-sm py-10">Загрузка...</p>`;
  try {
    const res = await fetch("/api/promo", { headers: authHeaders });
    const promos = await res.json();
    renderPromoList(promos);
  } catch (e) {
    list.innerHTML = `<p class="text-center text-gray-500 text-sm py-10">Ошибка загрузки промокодов</p>`;
  }
}

function renderPromoList(promos) {
  const list = document.getElementById("promoList");
  if (promos.length === 0) {
    list.innerHTML = `<p class="text-center text-gray-500 text-sm py-10">Промокодов пока нет</p>`;
    return;
  }
  list.innerHTML = promos.map(p => `
    <div class="product-card flex items-center gap-3 p-4">
      <div class="flex-1 min-w-0">
        <p class="text-sm font-semibold">${p.code}</p>
        <p class="text-xs text-gray-400 mt-0.5">
          ${p.discount_type === "percent" ? `Скидка ${p.discount_value}%` : `Скидка ${p.discount_value.toLocaleString("ru-RU")} ₽`}
        </p>
      </div>
      <button data-id="${p.id}" class="promo-delete-btn w-9 h-9 flex items-center justify-center text-lg">🗑</button>
    </div>
  `).join("");

  list.querySelectorAll(".promo-delete-btn").forEach(btn => {
    btn.addEventListener("click", async () => {
      haptic("medium");
      await fetch(`/api/promo/${btn.dataset.id}`, { method: "DELETE", headers: authHeaders });
      loadPromoCodes();
    });
  });
}

document.getElementById("promoCreateBtn").addEventListener("click", async () => {
  const code = document.getElementById("promoCodeInput").value.trim();
  const discount_type = document.getElementById("promoTypeInput").value;
  const discount_value = parseFloat(document.getElementById("promoValueInput").value);

  if (!code || !discount_value) {
    tg?.showAlert ? tg.showAlert("Укажите код и значение скидки") : alert("Укажите код и значение скидки");
    return;
  }

  try {
    const res = await fetch("/api/promo", {
      method: "POST",
      headers: authHeaders,
      body: JSON.stringify({ code, discount_type, discount_value, is_active: true })
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.detail || "Save failed");
    }
    haptic("heavy");
    document.getElementById("promoCodeInput").value = "";
    document.getElementById("promoValueInput").value = "";
    loadPromoCodes();
  } catch (e) {
    console.error(e);
    tg?.showAlert ? tg.showAlert(e.message || "Ошибка создания промокода") : alert(e.message || "Ошибка создания промокода");
  }
});

// ===== Analytics =====
async function loadStats() {
  const container = document.getElementById("statsCards");
  container.innerHTML = `<p class="col-span-2 text-center text-gray-500 text-sm py-10">Загрузка...</p>`;
  try {
    const res = await fetch("/api/admin/stats", { headers: authHeaders });
    if (!res.ok) throw new Error("Stats failed");
    const stats = await res.json();
    renderStats(stats);
  } catch (e) {
    console.error(e);
    container.innerHTML = `<p class="col-span-2 text-center text-gray-500 text-sm py-10">Ошибка загрузки аналитики</p>`;
  }
}

function renderStats(stats) {
  const container = document.getElementById("statsCards");
  container.innerHTML = `
    <div class="stat-card wide">
      <p class="stat-label">Общая выручка (завершённые заказы)</p>
      <p class="stat-value">${Number(stats.total_revenue || 0).toLocaleString("ru-RU")} ₽</p>
    </div>
    <div class="stat-card">
      <p class="stat-label">Всего заказов</p>
      <p class="stat-value">${stats.total_orders || 0}</p>
    </div>
    <div class="stat-card">
      <p class="stat-label">Новых заказов</p>
      <p class="stat-value">${stats.new_orders || 0}</p>
    </div>
    <div class="stat-card wide">
      <p class="stat-label">Самый продаваемый товар</p>
      <p class="stat-value" style="font-size:1.25rem;">${stats.best_selling_product ? stats.best_selling_product : "—"}</p>
      ${stats.best_selling_product ? `<p class="text-xs text-gray-500 mt-1">Продано: ${stats.best_selling_qty} шт.</p>` : ""}
    </div>
  `;
}

// ===== Access check =====
// Реальная проверка прав выполняется на backend (см. security.py).
// Если initData отсутствует (открыто не из Telegram) — сразу показываем заглушку.
if (!tg?.initData) {
  document.getElementById("accessDenied").classList.remove("hidden");
  document.getElementById("adminContent").classList.add("hidden");
} else {
  loadProducts();
}

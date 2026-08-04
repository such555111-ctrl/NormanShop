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
function hapticNotify(type = "success") {
  tg?.HapticFeedback?.notificationOccurred?.(type);
}

const tgUser = tg?.initDataUnsafe?.user || {};
const tgUserId = String(tgUser.id || "");

// Юзернейм менеджера для кнопки "Задать вопрос" (замените на реальный)
const MANAGER_USERNAME = "rusaxe";
// Ссылка на канал мастеров
const CHANNEL_URL = "https://t.me/rusaxe";

// ===== State =====
let products = [];              // все товары каталога, с бэкенда
let productCache = {};          // { id: product } — все когда-либо загруженные товары
let cart = loadFromStorage("norman_cart", {});          // { productId: qty }
let wishlist = loadFromStorage("norman_wishlist", []);  // [productId, ...]
let pendingCheckout = null;     // { items: [...], total, type: 'quick'|'cart', promo_code, discount }
let appliedPromo = null;        // { code, discount, new_total }

function loadFromStorage(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch (e) {
    return fallback;
  }
}
function saveCart() { localStorage.setItem("norman_cart", JSON.stringify(cart)); }
function saveWishlist() { localStorage.setItem("norman_wishlist", JSON.stringify(wishlist)); }

function formatMoney(n) {
  return Number(n || 0).toLocaleString("ru-RU");
}

// ===== Custom toast (тёмно-золотые уведомления) =====
function showToast(message, type = "success") {
  const container = document.getElementById("toastContainer");
  if (!container) return;

  const toast = document.createElement("div");
  toast.className = `custom-toast${type === "error" ? " error" : ""}`;
  toast.textContent = message;
  container.appendChild(toast);

  // выезжает сверху
  requestAnimationFrame(() => {
    requestAnimationFrame(() => toast.classList.add("show"));
  });

  // висит 2.5с и плавно исчезает
  setTimeout(() => {
    toast.classList.remove("show");
    toast.addEventListener("transitionend", () => toast.remove(), { once: true });
    // на случай если transitionend не сработает
    setTimeout(() => toast.remove(), 500);
  }, 2500);
}

// ===== Badges =====
const BADGE_META = {
  hit:   { label: "🔥 Хит",       cls: "hit" },
  stock: { label: "🛡 В наличии", cls: "stock" },
  sale:  { label: "⚡ Скидка",    cls: "sale" }
};
function renderBadge(p) {
  const meta = BADGE_META[p?.badge];
  if (!meta) return "";
  return `<span class="prod-badge ${meta.cls}">${meta.label}</span>`;
}

// ===== Carousel (слайдер фото) =====
function getProductImages(p) {
  if (p?.images && p.images.length) return p.images;
  if (p?.image_base64) return [p.image_base64];
  return [];
}

function buildCarouselHTML(images, id) {
  if (!images || images.length === 0) {
    return `<div class="w-full h-full flex items-center justify-center"><span class="text-3xl opacity-30">🗡️</span></div>`;
  }
  const slides = images.map(src => `<img src="${src}" class="carousel-slide" />`).join("");
  const dots = images.length > 1
    ? `<div class="carousel-dots">${images.map((_, i) => `<span class="carousel-dot ${i === 0 ? "active" : ""}" data-idx="${i}"></span>`).join("")}</div>`
    : "";
  const arrows = images.length > 1
    ? `<button type="button" class="carousel-arrow prev" data-dir="-1">‹</button><button type="button" class="carousel-arrow next" data-dir="1">›</button>`
    : "";
  return `<div class="carousel" id="${id}"><div class="carousel-track no-scrollbar">${slides}</div>${arrows}${dots}</div>`;
}

function initCarousel(rootEl, onSlideClick) {
  if (!rootEl) return;
  const track = rootEl.querySelector(".carousel-track");
  const dots = rootEl.querySelectorAll(".carousel-dot");
  const slides = rootEl.querySelectorAll(".carousel-slide");
  if (!track || slides.length === 0) return;

  function goTo(idx) {
    idx = Math.max(0, Math.min(slides.length - 1, idx));
    track.scrollTo({ left: track.clientWidth * idx, behavior: "smooth" });
  }

  rootEl.querySelectorAll(".carousel-arrow").forEach(btn => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      haptic("light");
      const current = Math.round(track.scrollLeft / (track.clientWidth || 1));
      goTo(current + Number(btn.dataset.dir));
    });
  });

  dots.forEach(dot => {
    dot.addEventListener("click", (e) => {
      e.stopPropagation();
      haptic("light");
      goTo(Number(dot.dataset.idx));
    });
  });

  let scrollTimeout;
  track.addEventListener("scroll", () => {
    clearTimeout(scrollTimeout);
    scrollTimeout = setTimeout(() => {
      const idx = Math.round(track.scrollLeft / (track.clientWidth || 1));
      dots.forEach((d, i) => d.classList.toggle("active", i === idx));
    }, 80);
  });

  if (onSlideClick) {
    slides.forEach((img, i) => {
      img.addEventListener("click", (e) => {
        e.stopPropagation();
        onSlideClick(i);
      });
    });
  }
}

// ===== Fetch products from backend =====
async function fetchProducts() {
  try {
    const res = await fetch(`/api/products`);
    products = await res.json();
    products.forEach(p => productCache[p.id] = p);
  } catch (e) {
    console.error("Failed to load products", e);
    products = [];
  }
  renderProducts();
}

async function getProduct(id) {
  if (productCache[id]) return productCache[id];
  try {
    const res = await fetch(`/api/products/${id}`);
    const p = await res.json();
    if (p && p.id) productCache[p.id] = p;
    return p;
  } catch (e) {
    return null;
  }
}

// ===== Lightbox (полноэкранный просмотр фото) =====
const lightbox = document.getElementById("lightbox");
const lightboxImg = document.getElementById("lightboxImg");

function openLightbox(url) {
  if (!url) return;
  haptic("light");
  lightboxImg.src = url;
  lightbox.classList.remove("hidden");
  lightbox.classList.add("flex");
}
function closeLightbox() {
  lightbox.classList.add("hidden");
  lightbox.classList.remove("flex");
  lightboxImg.src = "";
}
document.getElementById("lightboxClose").addEventListener("click", closeLightbox);
lightbox.addEventListener("click", (e) => {
  // клик в любую область экрана закрывает лайтбокс
  closeLightbox();
});

// ===== Render product grid =====
function renderProducts() {
  const grid = document.getElementById("productGrid");
  grid.innerHTML = "";

  if (products.length === 0) {
    grid.innerHTML = `<p class="col-span-2 text-center text-gray-500 text-sm py-10">Товаров в этой категории пока нет</p>`;
    return;
  }

  products.forEach(p => {
    const images = getProductImages(p);
    const card = document.createElement("div");
    card.className = "product-card cursor-pointer relative";
    card.innerHTML = `
      <button class="wish-heart absolute top-2 right-2 z-10 w-8 h-8 rounded-full bg-black/40 backdrop-blur flex items-center justify-center text-base" data-id="${p.id}">
        ${isWishlisted(p.id) ? "❤️" : "🤍"}
      </button>
      ${renderBadge(p)}
      <div class="img-wrap relative overflow-hidden">
        ${buildCarouselHTML(images, `grid-car-${p.id}`)}
      </div>
      <div class="p-3">
        <h3 class="text-sm font-semibold leading-tight">${p.title}</h3>
        <p class="text-xs text-gray-400 mt-1 line-clamp-2">${p.subtitle || ""}</p>
        <div class="flex items-center gap-2 mt-2">
          <p class="price-badge text-sm">${formatMoney(p.price)} ₽</p>
          ${p.old_price ? `<p class="text-xs text-gray-500 line-through">${formatMoney(p.old_price)} ₽</p>` : ""}
        </div>
      </div>
    `;

    initCarousel(card.querySelector(".carousel"), (idx) => {
      haptic("light");
      openLightbox(images[idx]);
    });

    card.querySelector(".wish-heart").addEventListener("click", (e) => {
      e.stopPropagation();
      toggleWishlist(p.id);
      const nowWishlisted = isWishlisted(p.id);
      e.currentTarget.textContent = nowWishlisted ? "❤️" : "🤍";
      if (nowWishlisted) showToast("Добавлено в избранное ❤️", "success");
    });

    card.addEventListener("click", () => openProductSheet(p));
    grid.appendChild(card);
  });
}

// ===== Channel banner =====
document.getElementById("channelSubBtn").addEventListener("click", () => {
  haptic("light");
  if (tg?.openLink) {
    tg.openLink(CHANNEL_URL);
  } else {
    window.open(CHANNEL_URL, "_blank");
  }
});

// ===== Product detail sheet =====
const sheet = document.getElementById("productSheet");
const sheetContent = document.getElementById("sheetContent");
const sheetOverlay = document.getElementById("sheetOverlay");

function openProductSheet(product) {
  haptic("medium");
  const images = getProductImages(product);
  sheetContent.innerHTML = `
    <div class="sheet-handle"></div>
    <div class="p-5">
      <div class="img-wrap rounded-2xl mb-4 overflow-hidden relative" style="aspect-ratio:16/10;">
        ${buildCarouselHTML(images, "detail-car")}
        ${renderBadge(product)}
        <button id="sheetWishBtn" class="absolute top-3 right-3 z-10 w-9 h-9 rounded-full bg-black/40 backdrop-blur flex items-center justify-center text-lg">
          ${isWishlisted(product.id) ? "❤️" : "🤍"}
        </button>
      </div>
      <h2 class="font-display text-2xl font-semibold text-gold">${product.title}</h2>
      <p class="text-gray-400 text-sm mt-1">${product.subtitle || ""}</p>
      <p class="text-gray-300 text-sm mt-3 leading-relaxed">${product.description || ""}</p>

      ${product.included_items ? `
      <div class="included-items-block mt-4">
        <p class="text-sm font-semibold text-gold flex items-center gap-1.5">🎁 В комплект входит:</p>
        <ul class="mt-2 space-y-1 text-sm text-gray-300">
          ${product.included_items.split(/\n|,/).map(i => i.trim()).filter(Boolean).map(i =>
            `<li class="flex items-start gap-2"><span class="text-gold mt-0.5">•</span><span>${i}</span></li>`
          ).join("")}
        </ul>
      </div>` : ""}

      <div class="flex items-center gap-2 mt-4">
        <p class="price-badge text-xl">${formatMoney(product.price)} ₽</p>
        ${product.old_price ? `<p class="text-sm text-gray-500 line-through">${formatMoney(product.old_price)} ₽</p>` : ""}
      </div>

      <div class="flex items-center gap-3 mt-5">
        <button id="qtyMinus" class="w-10 h-10 rounded-full bg-white/5 border border-white/10 text-lg">−</button>
        <span id="qtyValue" class="text-lg font-medium w-6 text-center">1</span>
        <button id="qtyPlus" class="w-10 h-10 rounded-full bg-white/5 border border-white/10 text-lg">+</button>
      </div>

      <button id="buyNowBtn" class="w-full mt-6 py-3 rounded-xl bg-gradient-to-r from-gold to-gold-dark text-bg font-semibold active:scale-[0.98] transition">
        Купить в 1 клик
      </button>
      <button id="addToCartBtn" class="btn-glow w-full mt-3 py-3 rounded-xl bg-white/5 border border-gold/30 text-gold font-medium active:scale-[0.98] transition">
        В корзину
      </button>
      <button id="askMasterBtn" class="w-full mt-3 mb-4 py-3 rounded-xl bg-white/5 border border-white/10 text-sm text-gray-300 active:scale-[0.98] transition">
        💬 Задать вопрос по этой модели
      </button>
    </div>
  `;

  let qty = 1;
  const qtyValue = sheetContent.querySelector("#qtyValue");
  sheetContent.querySelector("#qtyMinus").addEventListener("click", () => {
    if (qty > 1) { qty--; qtyValue.textContent = qty; haptic("light"); }
  });
  sheetContent.querySelector("#qtyPlus").addEventListener("click", () => {
    qty++; qtyValue.textContent = qty; haptic("light");
  });

  initCarousel(sheetContent.querySelector("#detail-car"), (idx) => {
    haptic("light");
    openLightbox(images[idx]);
  });

  sheetContent.querySelector("#sheetWishBtn").addEventListener("click", (e) => {
    toggleWishlist(product.id);
    const nowWishlisted = isWishlisted(product.id);
    e.currentTarget.textContent = nowWishlisted ? "❤️" : "🤍";
    if (nowWishlisted) showToast("Добавлено в избранное ❤️", "success");
  });

  sheetContent.querySelector("#addToCartBtn").addEventListener("click", () => {
    cart[product.id] = (cart[product.id] || 0) + qty;
    saveCart();
    updateCartUI();
    haptic("medium");
    closeSheet();
    showToast("Товар добавлен в корзину 🛒", "success");
  });

  sheetContent.querySelector("#buyNowBtn").addEventListener("click", () => {
    haptic("heavy");
    pendingCheckout = {
      type: "quick",
      items: [{ product_id: product.id, title: product.title, price: product.price, qty }],
      total: product.price * qty,
      promo_code: "",
      discount: 0
    };
    closeSheet();
    setTimeout(openCheckoutSheet, 250);
  });

  sheetContent.querySelector("#askMasterBtn").addEventListener("click", () => {
    haptic("light");
    const text = `Здравствуйте! Хочу уточнить детали по модели: ${product.title} (Цена: ${formatMoney(product.price)} руб.)`;
    const url = `https://t.me/${MANAGER_USERNAME}?text=${encodeURIComponent(text)}`;
    if (tg?.openTelegramLink) {
      tg.openTelegramLink(url);
    } else {
      window.open(url, "_blank");
    }
  });

  sheet.classList.remove("hidden");
  requestAnimationFrame(() => sheet.classList.add("open"));
  syncMainButton();
}

function closeSheet() {
  sheet.classList.remove("open");
  setTimeout(() => sheet.classList.add("hidden"), 300);
  syncMainButton();
}
sheetOverlay.addEventListener("click", closeSheet);

// ===== Wishlist =====
function isWishlisted(id) {
  return wishlist.includes(id);
}
function toggleWishlist(id) {
  haptic("medium");
  if (wishlist.includes(id)) {
    wishlist = wishlist.filter(x => x !== id);
  } else {
    wishlist.push(id);
  }
  saveWishlist();
  updateWishlistUI();
}
function updateWishlistUI() {
  const countEl = document.getElementById("wishlistCount");
  if (wishlist.length > 0) {
    countEl.textContent = wishlist.length;
    countEl.classList.remove("hidden");
  } else {
    countEl.classList.add("hidden");
  }
}

const wishlistSheet = document.getElementById("wishlistSheet");
const wishlistOverlay = document.getElementById("wishlistOverlay");

async function openWishlistSheet() {
  haptic("medium");
  const listEl = document.getElementById("wishlistItemsList");
  const emptyEl = document.getElementById("wishlistEmptyState");

  if (wishlist.length === 0) {
    listEl.innerHTML = "";
    listEl.classList.add("hidden");
    emptyEl.classList.remove("hidden");
  } else {
    emptyEl.classList.add("hidden");
    listEl.classList.remove("hidden");
    listEl.innerHTML = `<p class="text-center text-gray-500 text-sm py-6">Загрузка...</p>`;

    const items = await Promise.all(wishlist.map(id => getProduct(id)));
    listEl.innerHTML = items.filter(Boolean).map(p => `
      <div class="flex items-center gap-3 bg-white/5 rounded-xl p-3">
        <div class="w-14 h-14 rounded-lg overflow-hidden flex-shrink-0 bg-black/30 flex items-center justify-center">
          ${p.image_base64 ? `<img src="${p.image_base64}" class="w-full h-full object-cover" />` : `<span class="opacity-30">🗡️</span>`}
        </div>
        <div class="flex-1 min-w-0">
          <p class="text-sm font-semibold truncate">${p.title}</p>
          <p class="price-badge text-sm">${formatMoney(p.price)} ₽</p>
        </div>
        <button data-id="${p.id}" class="wl-add-cart btn-glow px-3 py-2 rounded-lg bg-gold/15 text-gold text-xs font-medium">В корзину</button>
        <button data-id="${p.id}" class="wl-remove w-8 h-8 flex items-center justify-center text-lg">🗑</button>
      </div>
    `).join("");

    listEl.querySelectorAll(".wl-add-cart").forEach(btn => {
      btn.addEventListener("click", () => {
        const id = Number(btn.dataset.id);
        cart[id] = (cart[id] || 0) + 1;
        saveCart();
        updateCartUI();
        haptic("medium");
        showToast("Товар добавлен в корзину 🛒", "success");
      });
    });
    listEl.querySelectorAll(".wl-remove").forEach(btn => {
      btn.addEventListener("click", () => {
        toggleWishlist(Number(btn.dataset.id));
        openWishlistSheet();
      });
    });
  }

  wishlistSheet.classList.remove("hidden");
  requestAnimationFrame(() => wishlistSheet.classList.add("open"));
  syncMainButton();
}
function closeWishlistSheet() {
  wishlistSheet.classList.remove("open");
  setTimeout(() => wishlistSheet.classList.add("hidden"), 300);
  syncMainButton();
}
document.getElementById("wishlistBtn").addEventListener("click", openWishlistSheet);
wishlistOverlay.addEventListener("click", closeWishlistSheet);

// ===== Cart UI + MainButton =====
function cartTotal() {
  return Object.entries(cart).reduce((sum, [id, qty]) => {
    const p = productCache[id] || products.find(x => x.id === Number(id));
    return sum + (p ? p.price * qty : 0);
  }, 0);
}
function cartCount() {
  return Object.values(cart).reduce((a, b) => a + b, 0);
}

function updateCartUI() {
  const countEl = document.getElementById("cartCount");
  const totalQty = cartCount();

  if (totalQty > 0) {
    countEl.textContent = totalQty;
    countEl.classList.remove("hidden");
  } else {
    countEl.classList.add("hidden");
  }

  syncMainButton();
}

// ===== Нативная MainButton Telegram =====
// Кнопка видна ТОЛЬКО когда открыта шторка Корзины и в ней есть товары.
// В каталоге, Личном кабинете, Избранном и на карточке товара — скрыта.
function isSheetOpen(el) {
  return !!el && !el.classList.contains("hidden") && el.classList.contains("open");
}

function handleMainButtonClick() {
  haptic("heavy");
  document.getElementById("goToCheckoutBtn")?.click();
}

function syncMainButton() {
  if (!tg?.MainButton) return;

  const cartIsOpen = isSheetOpen(document.getElementById("cartSheet"));
  const totalQty = cartCount();

  if (cartIsOpen && totalQty > 0) {
    const total = appliedPromo ? appliedPromo.new_total : cartTotal();
    tg.MainButton.setParams({
      text: `Оформить заказ • ${formatMoney(total)} ₽`,
      color: "#D4AF37",
      text_color: "#121212",
      is_active: true,
      is_visible: true
    });
    tg.MainButton.offClick(handleMainButtonClick);
    tg.MainButton.onClick(handleMainButtonClick);
  } else {
    tg.MainButton.hide();
  }
}

// Кнопка корзины в шапке -> открывает шторку корзины
document.getElementById("cartBtn").addEventListener("click", () => {
  haptic("light");
  openCartSheet();
});

// ===== Cart modal =====
const cartSheet = document.getElementById("cartSheet");
const cartOverlay = document.getElementById("cartOverlay");

async function openCartSheet() {
  haptic("medium");
  await renderCartSheet();
  cartSheet.classList.remove("hidden");
  requestAnimationFrame(() => {
    cartSheet.classList.add("open");
    syncMainButton();
  });
}
function closeCartSheet() {
  cartSheet.classList.remove("open");
  setTimeout(() => cartSheet.classList.add("hidden"), 300);
  syncMainButton();
}
cartOverlay.addEventListener("click", closeCartSheet);
document.getElementById("backToCatalogBtn").addEventListener("click", closeCartSheet);

async function renderCartSheet() {
  const listEl = document.getElementById("cartItemsList");
  const emptyEl = document.getElementById("cartEmptyState");
  const footerEl = document.getElementById("cartFooter");
  const ids = Object.keys(cart);

  if (ids.length === 0) {
    listEl.innerHTML = "";
    listEl.classList.add("hidden");
    footerEl.classList.add("hidden");
    emptyEl.classList.remove("hidden");
    return;
  }

  emptyEl.classList.add("hidden");
  listEl.classList.remove("hidden");
  footerEl.classList.remove("hidden");

  const entries = await Promise.all(ids.map(async id => [id, await getProduct(Number(id))]));

  listEl.innerHTML = entries.filter(([, p]) => p).map(([id, p]) => `
    <div class="flex items-center gap-3 bg-white/5 rounded-xl p-3" data-row="${id}">
      <div class="w-14 h-14 rounded-lg overflow-hidden flex-shrink-0 bg-black/30 flex items-center justify-center">
        ${p.image_base64 ? `<img src="${p.image_base64}" class="w-full h-full object-cover" />` : `<span class="opacity-30">🗡️</span>`}
      </div>
      <div class="flex-1 min-w-0">
        <p class="text-sm font-semibold truncate">${p.title}</p>
        <p class="price-badge text-sm">${formatMoney(p.price)} ₽</p>
      </div>
      <div class="flex items-center gap-2">
        <button data-id="${id}" class="cart-minus w-7 h-7 rounded-full bg-white/10 text-sm">−</button>
        <span class="text-sm w-4 text-center">${cart[id]}</span>
        <button data-id="${id}" class="cart-plus w-7 h-7 rounded-full bg-white/10 text-sm">+</button>
      </div>
      <button data-id="${id}" class="cart-remove w-8 h-8 flex items-center justify-center text-lg">🗑</button>
    </div>
  `).join("");

  listEl.querySelectorAll(".cart-minus").forEach(btn => {
    btn.addEventListener("click", () => changeCartQty(btn.dataset.id, -1));
  });
  listEl.querySelectorAll(".cart-plus").forEach(btn => {
    btn.addEventListener("click", () => changeCartQty(btn.dataset.id, 1));
  });
  listEl.querySelectorAll(".cart-remove").forEach(btn => {
    btn.addEventListener("click", () => {
      haptic("medium");
      delete cart[btn.dataset.id];
      saveCart();
      appliedPromo = null;
      updateCartUI();
      renderCartSheet();
    });
  });

  renderCartSummary();
}

function changeCartQty(id, delta) {
  haptic("light");
  const newQty = (cart[id] || 0) + delta;
  if (newQty <= 0) {
    delete cart[id];
  } else {
    cart[id] = newQty;
  }
  saveCart();
  appliedPromo = null;
  document.getElementById("promoMessage").classList.add("hidden");
  updateCartUI();
  renderCartSheet();
}

function renderCartSummary() {
  const raw = cartTotal();
  const summaryEl = document.getElementById("cartSummary");
  let html = `<div class="flex justify-between"><span>Сумма товаров</span><span>${formatMoney(raw)} ₽</span></div>`;

  if (appliedPromo && appliedPromo.discount > 0) {
    html += `<div class="flex justify-between text-green-400"><span>Скидка (${appliedPromo.code})</span><span>−${formatMoney(appliedPromo.discount)} ₽</span></div>`;
  }

  const finalTotal = appliedPromo ? appliedPromo.new_total : raw;
  html += `<div class="flex justify-between font-semibold text-gold pt-2 border-t border-white/10 mt-2">
    <span>Итого</span><span>${formatMoney(finalTotal)} ₽</span></div>`;

  summaryEl.innerHTML = html;
}

document.getElementById("promoApplyBtn").addEventListener("click", async () => {
  const input = document.getElementById("promoInput");
  const code = input.value.trim();
  const msgEl = document.getElementById("promoMessage");
  if (!code) return;

  haptic("light");
  try {
    const res = await fetch("/api/promo/apply", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code, total: cartTotal() })
    });
    const data = await res.json();
    msgEl.classList.remove("hidden");
    if (data.valid) {
      appliedPromo = { code: code.toUpperCase(), discount: data.discount, new_total: data.new_total };
      msgEl.textContent = data.message;
      msgEl.className = "text-xs mt-2 text-green-400";
      hapticNotify("success");
      showToast(data.message || "Промокод применён ✅", "success");
    } else {
      appliedPromo = null;
      msgEl.textContent = data.message || "Промокод недействителен";
      msgEl.className = "text-xs mt-2 text-red-400";
      haptic("rigid");
    }
    renderCartSummary();
    syncMainButton();
  } catch (e) {
    console.error(e);
  }
});

document.getElementById("goToCheckoutBtn").addEventListener("click", () => {
  haptic("heavy");
  const items = Object.entries(cart).map(([id, qty]) => {
    const p = productCache[id];
    return { product_id: Number(id), title: p?.title || "Товар", price: p?.price || 0, qty };
  });
  const raw = cartTotal();
  pendingCheckout = {
    type: "cart",
    items,
    total: appliedPromo ? appliedPromo.new_total : raw,
    promo_code: appliedPromo ? appliedPromo.code : "",
    discount: appliedPromo ? appliedPromo.discount : 0
  };
  closeCartSheet();
  setTimeout(openCheckoutSheet, 250);
});

// ===== Checkout sheet =====
const checkoutSheet = document.getElementById("checkoutSheet");
const checkoutContent = document.getElementById("checkoutContent");
const checkoutOverlay = document.getElementById("checkoutOverlay");

function openCheckoutSheet() {
  const summaryEl = document.getElementById("checkoutSummary");
  let html = pendingCheckout.items.map(i =>
    `<div class="flex justify-between"><span>${i.title} × ${i.qty}</span><span>${formatMoney(i.price * i.qty)} ₽</span></div>`
  ).join("");

  if (pendingCheckout.discount > 0) {
    html += `<div class="flex justify-between text-green-400"><span>Скидка (${pendingCheckout.promo_code})</span><span>−${formatMoney(pendingCheckout.discount)} ₽</span></div>`;
  }

  html += `<div class="flex justify-between font-semibold text-gold pt-2 border-t border-white/10 mt-2">
      <span>Итого</span><span>${formatMoney(pendingCheckout.total)} ₽</span></div>`;
  summaryEl.innerHTML = html;

  document.getElementById("inputName").value = tgUser.first_name
    ? `${tgUser.first_name}${tgUser.last_name ? " " + tgUser.last_name : ""}`
    : "";
  document.getElementById("inputComment").value = "";

  checkoutSheet.classList.remove("hidden");
  requestAnimationFrame(() => checkoutSheet.classList.add("open"));
  syncMainButton();
}

function closeCheckoutSheet() {
  checkoutSheet.classList.remove("open");
  setTimeout(() => checkoutSheet.classList.add("hidden"), 300);
  if (Object.keys(cart).length > 0) updateCartUI();
  syncMainButton();
}
checkoutOverlay.addEventListener("click", closeCheckoutSheet);
document.getElementById("cancelCheckoutBtn").addEventListener("click", closeCheckoutSheet);

document.getElementById("submitOrderBtn").addEventListener("click", async () => {
  const name = document.getElementById("inputName").value.trim();
  const phone = document.getElementById("inputPhone").value.trim();
  const comment = document.getElementById("inputComment").value.trim();

  if (!name || !phone) {
    haptic("rigid");
    tg?.showAlert ? tg.showAlert("Заполните имя и телефон") : alert("Заполните имя и телефон");
    return;
  }

  const payload = {
    customer_name: name,
    phone,
    user_id: tgUserId,
    tg_user_id: tgUserId,
    tg_username: tgUser.username || "",
    items: pendingCheckout.items,
    total: pendingCheckout.total,
    promo_code: pendingCheckout.promo_code || "",
    discount: pendingCheckout.discount || 0,
    order_type: pendingCheckout.type,
    comment
  };

  try {
    const res = await fetch("/api/orders", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });
    if (!res.ok) throw new Error("Order failed");

    hapticNotify("success");
    closeCheckoutSheet();

    if (pendingCheckout.type === "cart") {
      cart = {};
      appliedPromo = null;
      saveCart();
      updateCartUI();
    }
    pendingCheckout = null;

    showOrderToast();
  } catch (e) {
    console.error(e);
    haptic("rigid");
    tg?.showAlert ? tg.showAlert("Не удалось оформить заказ. Попробуйте ещё раз.") : alert("Ошибка оформления заказа");
  }
});

function showOrderToast() {
  const toast = document.getElementById("orderToast");
  toast.classList.remove("hidden");
  setTimeout(() => toast.classList.add("hidden"), 3500);
}

// ===== Profile / "Мои заказы" =====
const STATUS_LABELS = { new: "Новый", processing: "В обработке", shipped: "Отправлен", done: "Завершён", cancelled: "Отменён" };
const STATUS_CLASSES = { new: "blue", processing: "yellow", shipped: "purple", done: "green", cancelled: "red" };

const profileSheet = document.getElementById("profileSheet");
const profileOverlay = document.getElementById("profileOverlay");

async function openProfileSheet() {
  haptic("medium");
  document.getElementById("profileUserName").textContent = tgUser.first_name
    ? `${tgUser.first_name}${tgUser.last_name ? " " + tgUser.last_name : ""}`
    : "Гость";

  const listEl = document.getElementById("profileOrdersList");
  const emptyEl = document.getElementById("profileEmptyState");
  listEl.innerHTML = `<p class="text-center text-gray-500 text-sm py-6">Загрузка...</p>`;
  emptyEl.classList.add("hidden");

  profileSheet.classList.remove("hidden");
  requestAnimationFrame(() => {
    profileSheet.classList.add("open");
    syncMainButton();
  });

  if (!tgUserId) {
    listEl.innerHTML = "";
    emptyEl.classList.remove("hidden");
    return;
  }

  try {
    const res = await fetch(`/api/orders/my?user_id=${encodeURIComponent(tgUserId)}`);
    const orders = await res.json();
    renderProfileOrders(orders);
  } catch (e) {
    listEl.innerHTML = `<p class="text-center text-gray-500 text-sm py-10">Не удалось загрузить заказы</p>`;
  }
}

function renderProfileOrders(orders) {
  const listEl = document.getElementById("profileOrdersList");
  const emptyEl = document.getElementById("profileEmptyState");

  if (!orders || orders.length === 0) {
    listEl.innerHTML = "";
    emptyEl.classList.remove("hidden");
    return;
  }
  emptyEl.classList.add("hidden");

  listEl.innerHTML = orders.map(o => `
    <div class="product-card p-4">
      <div class="flex justify-between items-start mb-2">
        <div>
          <p class="text-sm font-semibold">Заказ #${o.id}</p>
          <p class="text-xs text-gray-500">${new Date(o.created_at).toLocaleString("ru-RU")}</p>
        </div>
        <span class="status-badge ${STATUS_CLASSES[o.status] || "blue"}">${STATUS_LABELS[o.status] || o.status}</span>
      </div>
      <div class="text-xs text-gray-400 mt-2 space-y-0.5">
        ${o.items.map(i => `<div>${i.title} × ${i.qty} — ${formatMoney(i.price * i.qty)} ₽</div>`).join("")}
      </div>
      ${o.comment ? `<p class="text-xs text-gray-300 mt-2 bg-white/5 rounded-lg p-2">📝 ${o.comment}</p>` : ""}
      <p class="price-badge text-sm mt-2">Итого: ${formatMoney(o.total)} ₽</p>
      ${o.status === "new" ? `<button data-order="${o.id}" class="cancel-order-btn w-full mt-3 py-2 rounded-lg bg-red-500/10 border border-red-500/30 text-red-400 text-xs font-medium">Отменить заказ</button>` : ""}
    </div>
  `).join("");

  listEl.querySelectorAll(".cancel-order-btn").forEach(btn => {
    btn.addEventListener("click", async () => {
      haptic("medium");
      try {
        const res = await fetch("/api/orders/cancel", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ order_id: Number(btn.dataset.order), user_id: tgUserId })
        });
        if (!res.ok) throw new Error("Cancel failed");
        haptic("heavy");
        showToast("Заказ отменён", "success");
        openProfileSheet();
      } catch (e) {
        console.error(e);
        tg?.showAlert ? tg.showAlert("Не удалось отменить заказ") : alert("Не удалось отменить заказ");
      }
    });
  });
}

function closeProfileSheet() {
  profileSheet.classList.remove("open");
  setTimeout(() => profileSheet.classList.add("hidden"), 300);
  syncMainButton();
}
document.getElementById("profileBtn").addEventListener("click", openProfileSheet);
profileOverlay.addEventListener("click", closeProfileSheet);

// ===== Init =====
updateWishlistUI();
updateCartUI();
fetchProducts();

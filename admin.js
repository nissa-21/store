// ========================================================
// NISSA ADMIN - LÓGICA DE CONTROL DE CATÁLOGO Y PRECIOS
// 100% Compatible con GitHub Pages (Costo $0)
// ========================================================
const DEFAULT_ADMIN_EMAIL = "ignacio.german.sosa.465@gmail.com";
let firebaseQuotesMod = null;
let firebaseQuotesLoadPromise = null;

async function getFirebaseQuotesModule() {
  if (firebaseQuotesMod) return firebaseQuotesMod;
  if (!firebaseQuotesLoadPromise) {
    firebaseQuotesLoadPromise = import("./src/firebaseQuotes.ts")
      .then((mod) => {
        firebaseQuotesMod = mod;
        return mod;
      })
      .catch((err) => {
        firebaseQuotesLoadPromise = null;
        throw err;
      });
  }
  return firebaseQuotesLoadPromise;
}

function getMqAdminEmail() {
  return (firebaseQuotesMod && firebaseQuotesMod.ADMIN_EMAIL) || DEFAULT_ADMIN_EMAIL;
}

const DEFAULT_PASS = "nissa21";

function safeLocalGet(key) {
  try { return window.localStorage.getItem(key); } catch (e) { return null; }
}
function safeLocalSet(key, val) {
  try { window.localStorage.setItem(key, val); } catch (e) {}
}
function safeLocalRemove(key) {
  try { window.localStorage.removeItem(key); } catch (e) {}
}
function safeSessionRemove(key) {
  try { window.sessionStorage.removeItem(key); } catch (e) {}
}

// Limpieza automática única y forzar clave nissa21
(function checkAndPurgeOldTokenOnce() {
  safeLocalSet("nissa_admin_pass", "nissa21");
})();

// Normalizador seguro de tokens de GitHub (elimina espacios, comillas accidentales y prefijos)
function sanitizeGithubToken(rawToken) {
  if (!rawToken) return "";
  let t = String(rawToken).trim();
  t = t.replace(/^["'`]|["'`]$/g, "").trim();
  t = t.replace(/^(token|Bearer)\s+/i, "").trim();
  return t;
}

let currentProducts = [];
let originalProductsBackup = [];
let editingProductId = null;
let activeSearchTerm = "";
let activeCategoryFilter = "todos";
let activeSortFilter = "default";

// Estado del Presupuestador de Reparaciones
let currentCotizador = null;
let originalCotizadorBackup = null;
let activeAdminSection = "products";
let activeCotizadorCategory = "celulares";
let activeCelularBrand = "todos"; // Por defecto mostrar todos los modelos
let cotizadorSearchTerm = "";
let autoSaveCotizadorTimeout = null;
const expandedCotizadorModels = new Set();

// Estado de Estética y Diseño de la Tienda
let currentSiteConfig = null;
let originalSiteConfigBackup = null;
let activeEsteticaSubtab = "orden";
let pendingBannerFileState = { dataUrl: "", filename: "" };

// Estado de Presupuestos a Mano (Firebase Firestore + Google Auth)
let mqAuthUser = null;
let mqAuthReady = false;
let mqAuthUnsubscribe = null;
let mqQuotesUnsubscribe = null;
let manualQuotesList = [];
const quoteSubmissionsCache = new Map();
let lastGeneratedQuoteId = null;
let lastGeneratedQuoteObj = null;
let manualQuoteSearchTerm = "";
let manualQuoteStatusFilter = "todos";
const expandedManualQuotes = new Set();
const revealedQuotePins = new Set();
const pendingDeleteQuoteIds = new Set();
let mqSubmitting = false;
let mqAuthBusy = false;
let mqAuthError = "";
let mqFormDraft = {
  deviceBrand: "",
  deviceModel: "",
  repairTitle: "",
  diagnosis: "",
  estimatedPrice: "",
  currency: "ARS",
  warrantyText: "30 días de garantía",
  estimatedTime: "",
  notesForClient: "",
  requireDeviceAccess: true,
};

// ========================================================
// Runtime authentication state (in-memory only).
// Resets to false on every page visit, reload, or link navigation.
// This strictly enforces the password prompt whenever the admin URL is opened.
let isSessionAuthenticated = false;

function getStoredPassword() {
  return "nissa21";
}

function isAuthenticated() {
  return isSessionAuthenticated;
}

function handleLogin(e) {
  if (e && typeof e.preventDefault === "function") e.preventDefault();
  const input = document.getElementById("admin-pass");
  const errorMsg = document.getElementById("login-error");
  if (!input) return;

  const entered = String(input.value || "").trim();

  if (entered === "nissa21" || entered === DEFAULT_PASS) {
    isSessionAuthenticated = true;
    safeSessionRemove("nissa_admin_auth");
    if (errorMsg) errorMsg.style.display = "none";
    input.value = ""; // Clear password from DOM
    showAdminApp();
  } else {
    isSessionAuthenticated = false;
    if (errorMsg) {
      errorMsg.style.display = "block";
      errorMsg.textContent = "⚠️ Contraseña incorrecta. Por favor volvé a intentarlo (la clave es nissa21).";
    }
    input.value = "";
    input.focus();
  }
}

function handleLogout() {
  if (confirm("¿Estás seguro de que deseás cerrar la sesión del panel?")) {
    isSessionAuthenticated = false;
    safeSessionRemove("nissa_admin_auth");
    stopManualQuotesSubscription();
    const input = document.getElementById("admin-pass");
    if (input) input.value = "";
    showLoginScreen();
  }
}

function togglePassVisibility(inputId) {
  const el = document.getElementById(inputId);
  if (!el) return;
  el.type = el.type === "password" ? "text" : "password";
}

if (typeof window !== "undefined") {
  window.handleLogin = handleLogin;
  window.togglePassVisibility = togglePassVisibility;
}

function openPassChangeModal() {
  const modal = document.getElementById("pass-modal");
  const err = document.getElementById("pass-error");
  if (err) err.style.display = "none";
  if (modal) modal.style.display = "flex";
}

function closePassModal() {
  const modal = document.getElementById("pass-modal");
  if (modal) modal.style.display = "none";
}

function saveNewPass(e) {
  if (e) e.preventDefault();
  const newPass = document.getElementById("new-pass").value;
  const confirmPass = document.getElementById("confirm-pass").value;
  const err = document.getElementById("pass-error");

  if (!newPass || newPass.length < 4) {
    if (err) {
      err.style.display = "block";
      err.textContent = "La contraseña debe tener al menos 4 caracteres.";
    }
    return;
  }
  if (newPass !== confirmPass) {
    if (err) {
      err.style.display = "block";
      err.textContent = "Las contraseñas no coinciden.";
    }
    return;
  }

  safeLocalSet("nissa_admin_pass", newPass);
  closePassModal();
  showAlert("✓ Contraseña actualizada correctamente.");
}

// ========================================================
// 2. INICIALIZACIÓN DE LA APLICACIÓN
// ========================================================
function initAdminOnLoad() {
  // Asegurar siempre cierre de cualquier sesión previa y exigir contraseña obligatoria
  safeSessionRemove("nissa_admin_auth");
  if (isSessionAuthenticated) return;
  showLoginScreen();

  const input = document.getElementById("admin-pass");
  if (input && document.activeElement !== input && !input.value) {
    setTimeout(() => {
      if (!isSessionAuthenticated && document.activeElement !== input) {
        input.focus();
      }
    }, 120);
  }
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initAdminOnLoad);
} else {
  initAdminOnLoad();
}

function showLoginScreen() {
  const login = document.getElementById("login-screen");
  const app = document.getElementById("admin-app");
  if (login) login.style.display = "flex";
  if (app) app.style.display = "none";
}

function showAdminApp() {
  if (!isSessionAuthenticated) {
    showLoginScreen();
    return;
  }
  const login = document.getElementById("login-screen");
  const app = document.getElementById("admin-app");
  if (login) login.style.display = "none";
  if (app) app.style.display = "flex";

  try { loadInitialProducts(); } catch (e) { console.error("Error cargando productos:", e); }
  try { loadAllCachedImages(); } catch (e) { console.error("Error cargando imágenes:", e); }
  try { loadInitialCotizador(); } catch (e) { console.error("Error cargando cotizador:", e); }
  try { loadInitialSiteConfig(); } catch (e) { console.error("Error cargando estética:", e); }
  try { loadInitialManualQuotes(); } catch (e) { console.error("Error cargando presupuestos:", e); }
  try { renderCategoryFilter(); } catch (e) {}
  try { renderProductsList(); } catch (e) {}
  try { renderCotizadorDynamicActions(); } catch (e) {}
  try { checkDraftStatus(); } catch (e) {}
  try { updateCountsBadge(); } catch (e) {}
  try { setupDropzoneAndPasteEvents(); } catch (e) {}
}

function loadInitialProducts() {
  // Tomar copia de respaldo de los productos originales cargados desde products.js
  if (typeof window.products !== "undefined" && Array.isArray(window.products)) {
    originalProductsBackup = JSON.parse(JSON.stringify(window.products));
  }

  // Verificar si hay borrador local
  const draft = localStorage.getItem("nissa_catalog_draft");
  if (draft) {
    try {
      const parsed = JSON.parse(draft);
      if (Array.isArray(parsed) && parsed.length > 0) {
        currentProducts = parsed;
        return;
      }
    } catch (e) {
      console.error("Error al cargar borrador:", e);
    }
  }

  currentProducts = JSON.parse(JSON.stringify(originalProductsBackup));
}

function checkDraftStatus() {
  const catDraft = localStorage.getItem("nissa_catalog_draft");
  const cotDraft = localStorage.getItem("nissa_cotizador_draft");
  const siteDraft = localStorage.getItem("nissa_site_config_draft");
  const hasPending = Boolean(catDraft || cotDraft || siteDraft);
  const badge = document.getElementById("draft-indicator");
  if (badge) {
    if (hasPending) {
      badge.style.display = "inline-block";
      badge.textContent = "Cambios pendientes";
    } else {
      badge.style.display = "none";
    }
  }
  const masterBtn = document.getElementById("btn-apply-all-modifications");
  if (masterBtn) {
    masterBtn.classList.toggle("has-pending-changes", hasPending);
  }
}

function updateCountsBadge() {
  const badge = document.getElementById("product-count-badge");
  if (badge) {
    const prodCount = currentProducts ? currentProducts.length : 0;
    const repCount = getCotizadorTotalRepairsCount();
    badge.textContent = `${prodCount} Productos · ${repCount} Tarifas Cotizador`;
  }
}

function saveDraft() {
  try {
    localStorage.setItem("nissa_catalog_draft", JSON.stringify(currentProducts));
  } catch (err) {
    console.warn("No se pudo guardar en localStorage (cuota de almacenamiento excedida?):", err);
  }
  checkDraftStatus();
  updateCountsBadge();
}

function applyAndSaveCatalogChanges() {
  saveDraft();
  if (typeof window !== "undefined") {
    window.products = currentProducts;
  }
  renderProductsList();
  renderCategoryFilter();

  const cfg = getGithubConfig();
  if (!cfg.token) {
    alert("⚠️ Para guardar y publicar los cambios en la tienda en línea, necesitás configurar tu clave de conexión.\n\nPresioná Aceptar para ingresarla ahora.");
    openGithubModal();
    return;
  }

  // Guardar y publicar inmediatamente en la tienda en línea
  publishDirectlyToGithub();
}

function resetToOriginalCatalog() {
  if (confirm("¿Deseás restaurar el catálogo al archivo products.js original y descartar todos los borradores no publicados?")) {
    localStorage.removeItem("nissa_catalog_draft");
    loadInitialProducts();
    renderCategoryFilter();
    renderProductsList();
    checkDraftStatus();
    showAlert("✓ Catálogo restaurado a la versión original de products.js.");
  }
}

// ========================================================
// ALMACENAMIENTO PERSISTENTE DE IMÁGENES (IndexedDB + Memoria)
// Evita cuotas de 5MB en localStorage y asegura que las fotos cargadas se vean siempre
// ========================================================
window.NISSA_IMAGE_CACHE = window.NISSA_IMAGE_CACHE || {};

const NISSA_IDB_NAME = "nissa_images_db";
const NISSA_IDB_STORE = "product_images";

function openNissaImageDB() {
  return new Promise((resolve) => {
    if (typeof window === "undefined" || !window.indexedDB) return resolve(null);
    try {
      const req = indexedDB.open(NISSA_IDB_NAME, 1);
      req.onupgradeneeded = (e) => {
        const db = e.target.result;
        if (!db.objectStoreNames.contains(NISSA_IDB_STORE)) {
          db.createObjectStore(NISSA_IDB_STORE, { keyPath: "filename" });
        }
      };
      req.onsuccess = (e) => resolve(e.target.result);
      req.onerror = () => resolve(null);
    } catch (err) {
      resolve(null);
    }
  });
}

async function persistImageInDB(filename, dataUrl) {
  if (!filename || !dataUrl) return;
  window.NISSA_IMAGE_CACHE[filename] = dataUrl;
  try {
    const db = await openNissaImageDB();
    if (!db) return;
    const tx = db.transaction(NISSA_IDB_STORE, "readwrite");
    tx.objectStore(NISSA_IDB_STORE).put({
      filename: filename,
      dataUrl: dataUrl,
      updatedAt: Date.now()
    });
  } catch (e) {
    console.warn("No se pudo guardar imagen en IndexedDB:", e);
  }
}

async function loadAllCachedImages() {
  try {
    const db = await openNissaImageDB();
    if (!db) return;
    const tx = db.transaction(NISSA_IDB_STORE, "readonly");
    const req = tx.objectStore(NISSA_IDB_STORE).getAll();
    req.onsuccess = () => {
      if (Array.isArray(req.result)) {
        req.result.forEach(item => {
          if (item && item.filename && item.dataUrl) {
            window.NISSA_IMAGE_CACHE[item.filename] = item.dataUrl;
            if (typeof customUploadedPhotos !== "undefined" && !customUploadedPhotos.some(p => p.filename === item.filename)) {
              customUploadedPhotos.unshift({
                filename: item.filename,
                dataUrl: item.dataUrl,
                source: "Almacén local"
              });
            }
          }
        });
        if (typeof renderProductsList === "function") {
          renderProductsList();
        }
      }
    };
  } catch (e) {
    console.warn("No se pudo cargar imágenes de IndexedDB:", e);
  }
}

// ========================================================
// 3. RENDERIZADO DEL CATÁLOGO DE PRODUCTOS
// ========================================================
function formatPrice(num) {
  return "$" + Number(num || 0).toLocaleString("es-AR");
}

function resolveAdminPhoto(img, prod) {
  if (!img) return "";
  let clean = String(img).trim();
  if (clean.startsWith("http://") || clean.startsWith("https://") || clean.startsWith("data:") || clean.startsWith("//")) {
    return clean;
  }
  // Limpiar cualquier prefijo de ruta para no duplicar fotos/
  clean = clean.replace(/^(\.\/|\/)+/, "");
  while (clean.startsWith("fotos/")) {
    clean = clean.substring("fotos/".length);
  }

  // 1. Verificar si está en memoria o caché persistente de IndexedDB
  if (window.NISSA_IMAGE_CACHE && window.NISSA_IMAGE_CACHE[clean]) {
    return window.NISSA_IMAGE_CACHE[clean];
  }
  const custom = (typeof customUploadedPhotos !== "undefined" && Array.isArray(customUploadedPhotos))
    ? customUploadedPhotos.find(p => p.filename === clean)
    : null;
  if (custom && custom.dataUrl) {
    return custom.dataUrl;
  }

  return "./fotos/" + clean;
}

function updateProductCount() {
  const badge = document.getElementById("product-count-badge");
  if (badge) {
    badge.textContent = `${currentProducts.length} productos en catálogo`;
  }
}

function renderCategoryFilter() {
  const select = document.getElementById("category-filter");
  if (!select) return;

  const cats = new Set();
  currentProducts.forEach(p => {
    if (p.category) cats.add(p.category);
  });

  const currentVal = select.value || "todos";
  select.innerHTML = '<option value="todos">Todas las categorías</option>';
  cats.forEach(c => {
    const opt = document.createElement("option");
    opt.value = c;
    opt.textContent = c.toUpperCase();
    select.appendChild(opt);
  });
  select.value = currentVal;
}

function handleAdminCardImgError(img, origImg) {
  if (!img) return;
  const rawSrc = origImg || img.getAttribute("src") || "";
  let clean = rawSrc.replace(/^(\.\/|\/)+/, "");
  while (clean.startsWith("fotos/")) {
    clean = clean.substring("fotos/".length);
  }
  const filename = clean.split("/").pop() || "";

  // 1. Revisar caché persistente de IndexedDB o memoria
  if (filename && window.NISSA_IMAGE_CACHE && window.NISSA_IMAGE_CACHE[filename]) {
    img.onerror = null;
    img.src = window.NISSA_IMAGE_CACHE[filename];
    img.style.display = "block";
    if (img.nextElementSibling) img.nextElementSibling.style.display = "none";
    return;
  }

  // 2. Intentar cargar desde GitHub raw si el archivo fue subido pero GitHub Pages aún no actualizó
  const cfg = typeof getGithubConfig === "function" ? getGithubConfig() : null;
  if (cfg && cfg.owner && cfg.repo && filename && !img.dataset.triedGithubRaw) {
    img.dataset.triedGithubRaw = "1";
    img.src = `https://raw.githubusercontent.com/${cfg.owner}/${cfg.repo}/${cfg.branch}/fotos/${filename}`;
    return;
  }

  // Fallback final a emoji
  img.onerror = null;
  img.src = "";
  img.style.display = "none";
  if (img.nextElementSibling) {
    img.nextElementSibling.style.display = "block";
  }
}

function renderProductsList() {
  const container = document.getElementById("admin-products-list");
  const emptyMsg = document.getElementById("no-products-msg");
  if (!container) return;

  updateProductCount();

  let list = [...currentProducts];

  // Filtro por búsqueda
  if (activeSearchTerm) {
    const term = activeSearchTerm.toLowerCase();
    list = list.filter(p => 
      (p.name && p.name.toLowerCase().includes(term)) ||
      (p.category && p.category.toLowerCase().includes(term)) ||
      (p.id && String(p.id).includes(term)) ||
      (p.tag && p.tag.toLowerCase().includes(term)) ||
      (p.description && p.description.toLowerCase().includes(term))
    );
  }

  // Filtro por categoría
  if (activeCategoryFilter !== "todos") {
    list = list.filter(p => p.category === activeCategoryFilter);
  }

  // Ordenamiento
  if (activeSortFilter === "price-asc") {
    list.sort((a, b) => (a.price || 0) - (b.price || 0));
  } else if (activeSortFilter === "price-desc") {
    list.sort((a, b) => (b.price || 0) - (a.price || 0));
  } else if (activeSortFilter === "name-asc") {
    list.sort((a, b) => (a.name || "").localeCompare(b.name || ""));
  }

  if (list.length === 0) {
    container.innerHTML = "";
    if (emptyMsg) emptyMsg.style.display = "block";
    return;
  }

  if (emptyMsg) emptyMsg.style.display = "none";
  container.innerHTML = "";

  list.forEach((p, idx) => {
    const card = document.createElement("div");
    card.className = "admin-product-card";
    card.id = `prod-card-${p.id}`;

    const mainImg = resolveAdminPhoto(p.image, p);
    const photosCount = Array.isArray(p.images) ? p.images.length : (p.image ? 1 : 0);
    const featuresCount = Array.isArray(p.features) ? p.features.length : 0;

    const disc3 = p.price && p.price3 ? Math.round(((p.price - p.price3) / p.price) * 100) : 0;
    const disc5 = p.price && p.price5 ? Math.round(((p.price - p.price5) / p.price) * 100) : 0;
    const disc20 = p.price && p.price20 ? Math.round(((p.price - p.price20) / p.price) * 100) : 0;

    card.innerHTML = `
      <div class="card-top-image">
        ${p.tag ? `<span class="card-tag-badge">${escapeHtml(p.tag)}</span>` : ""}
        <span class="card-id-badge">#${p.id}</span>
        ${mainImg ? `
          <img src="${escapeHtml(mainImg)}" alt="${escapeHtml(p.name)}" class="card-thumb-img" onerror="handleAdminCardImgError(this, '${escapeHtml(p.image || '')}')">
          <span style="display:none; font-size:42px;">📦</span>
        ` : `<span style="font-size:42px;">📦</span>`}
      </div>

      <div class="card-body">
        <div class="card-category-row">
          <span class="card-category">${escapeHtml(p.category || "General")}</span>
          <span class="card-photos-count">📷 ${photosCount} ${photosCount === 1 ? 'foto' : 'fotos'}</span>
        </div>

        <h3 class="card-title" title="${escapeHtml(p.name)}">${escapeHtml(p.name)}</h3>

        <div class="card-price-matrix">
          <div class="c-price-item">
            <span class="c-price-label">1 u. (Lista)</span>
            <span class="c-price-val main">${formatPrice(p.price)}</span>
          </div>
          <div class="c-price-item">
            <span class="c-price-label">Desde 3 u.</span>
            <span class="c-price-val">${formatPrice(p.price3 || p.price)} ${disc3 > 0 ? `<small style="color:var(--primary);">(-${disc3}%)</small>` : ''}</span>
          </div>
          <div class="c-price-item">
            <span class="c-price-label">Desde 5 u.</span>
            <span class="c-price-val">${formatPrice(p.price5 || p.price)} ${disc5 > 0 ? `<small style="color:var(--primary);">(-${disc5}%)</small>` : ''}</span>
          </div>
          <div class="c-price-item">
            <span class="c-price-label">+20 Mayor</span>
            <span class="c-price-val wholesale">${formatPrice(p.price20 || p.price)} ${disc20 > 0 ? `<small style="color:var(--success);">(-${disc20}%)</small>` : ''}</span>
          </div>
        </div>

        <div style="font-size:11.5px; color:var(--text-muted); margin-bottom:12px;">
          ✨ ${featuresCount} características · 🛡️ ${escapeHtml((p.specs && p.specs["Garantía"]) || "Garantía estándar")}
        </div>

        <div class="card-footer-actions">
          <button type="button" class="btn btn-primary btn-sm" onclick="editProduct(${p.id})">
            ✏️ Editar
          </button>
          <button type="button" class="btn btn-secondary btn-sm" onclick="duplicateProduct(${p.id})" title="Crear copia">
            📑
          </button>
          <button type="button" class="btn btn-secondary btn-sm" onclick="moveProductOrder(${p.id}, -1)" title="Subir posición">
            ⬆️
          </button>
          <button type="button" class="btn btn-secondary btn-sm" onclick="moveProductOrder(${p.id}, 1)" title="Bajar posición">
            ⬇️
          </button>
          <button type="button" class="btn btn-danger-ghost btn-sm" onclick="deleteProduct(${p.id})" title="Eliminar producto">
            🗑️
          </button>
        </div>
      </div>
    `;

    container.appendChild(card);
  });
}

function handleSearch(val) {
  activeSearchTerm = (val || "").trim();
  const clearBtn = document.getElementById("clear-search-btn");
  if (clearBtn) clearBtn.style.display = activeSearchTerm ? "block" : "none";
  renderProductsList();
}

function clearSearch() {
  const input = document.getElementById("admin-search-input");
  if (input) input.value = "";
  handleSearch("");
}

function handleCategoryFilter(val) {
  activeCategoryFilter = val || "todos";
  renderProductsList();
}

function handleSort(val) {
  activeSortFilter = val || "default";
  renderProductsList();
}

// ========================================================
// 4. MODAL DE EDICIÓN Y CREACIÓN DE PRODUCTOS
// ========================================================
function openProductModal(productId = null) {
  editingProductId = productId;
  const modal = document.getElementById("product-modal");
  const title = document.getElementById("modal-product-title");
  const form = document.getElementById("product-form");
  if (!modal || !form) return;

  form.reset();
  switchProductTab("tab-general");

  const galleryList = document.getElementById("gallery-inputs-list");
  const featuresList = document.getElementById("features-inputs-list");
  const specsList = document.getElementById("specs-inputs-list");
  if (galleryList) galleryList.innerHTML = "";
  if (featuresList) featuresList.innerHTML = "";
  if (specsList) specsList.innerHTML = "";

  if (productId) {
    const p = currentProducts.find(item => Number(item.id) === Number(productId));
    if (!p) return;
    if (title) title.textContent = `Editar Producto #${p.id}`;

    document.getElementById("prod-id").value = p.id;
    document.getElementById("prod-name").value = p.name || "";
    document.getElementById("prod-category").value = p.category || "";
    document.getElementById("prod-tag").value = p.tag || "";
    document.getElementById("prod-price").value = p.price || "";
    document.getElementById("prod-price3").value = p.price3 || "";
    document.getElementById("prod-price5").value = p.price5 || "";
    document.getElementById("prod-price20").value = p.price20 || "";

    document.getElementById("prod-main-image").value = p.image || "";
    initMainImageState(p.image || "");

    const descVal = p.description || "";
    const descEl1 = document.getElementById("prod-desc");
    if (descEl1) descEl1.value = descVal;
    const descEl3 = document.getElementById("prod-desc-tab3");
    if (descEl3) descEl3.value = descVal;

    // Garantía y stock desde specs
    if (p.specs) {
      document.getElementById("prod-spec-garantia").value = p.specs["Garantía"] || "";
      document.getElementById("prod-spec-stock").value = p.specs["Disponibilidad"] || "";
    }

    // Galería adicional para el carrusel (excluyendo la portada para no duplicarla)
    if (Array.isArray(p.images)) {
      const extraImages = p.images.filter(img => img && img !== p.image);
      extraImages.forEach(img => addGalleryImageInput(img));
    }

    // Características
    if (Array.isArray(p.features)) {
      p.features.forEach(f => addFeatureInput(f));
    }

    // Especificaciones
    if (p.specs && typeof p.specs === "object") {
      Object.entries(p.specs).forEach(([k, v]) => {
        if (k !== "Garantía" && k !== "Disponibilidad") {
          addSpecInput(k, v);
        }
      });
    }

  } else {
    if (title) title.textContent = "Agregar Nuevo Producto";
    document.getElementById("prod-id").value = "";
    const descEl1 = document.getElementById("prod-desc");
    if (descEl1) descEl1.value = "";
    const descEl3 = document.getElementById("prod-desc-tab3");
    if (descEl3) descEl3.value = "";
    document.getElementById("prod-spec-garantia").value = "90 días oficial escrita NISSA";
    document.getElementById("prod-spec-stock").value = "Stock inmediato para entrega o retiro";
    addGalleryImageInput();
    addFeatureInput();
    initMainImageState("");
  }

  calculateDiscounts();
  modal.style.display = "flex";
}

function syncDescToTab3(val) {
  const el = document.getElementById("prod-desc-tab3");
  if (el && el.value !== val) el.value = val;
}

function syncDescFromTab3(val) {
  const el = document.getElementById("prod-desc");
  if (el && el.value !== val) el.value = val;
}

function closeProductModal() {
  const modal = document.getElementById("product-modal");
  if (modal) modal.style.display = "none";
  editingProductId = null;
}

function switchProductTab(tabId) {
  document.querySelectorAll(".modal-tab").forEach(tab => {
    tab.classList.toggle("active", tab.dataset.tab === tabId);
  });
  document.querySelectorAll(".tab-content").forEach(content => {
    content.classList.toggle("active", content.id === tabId);
  });
}

function calculateDiscounts() {
  const price = Number(document.getElementById("prod-price").value) || 0;
  const price3 = Number(document.getElementById("prod-price3").value) || 0;
  const price5 = Number(document.getElementById("prod-price5").value) || 0;
  const price20 = Number(document.getElementById("prod-price20").value) || 0;

  const tag3 = document.getElementById("disc-tag-3");
  const tag5 = document.getElementById("disc-tag-5");
  const tag20 = document.getElementById("disc-tag-20");

  if (tag3) {
    const d3 = price > 0 && price3 > 0 ? Math.round(((price - price3) / price) * 100) : 0;
    tag3.textContent = d3 > 0 ? `-${d3}% de ahorro` : "Sin descuento";
  }
  if (tag5) {
    const d5 = price > 0 && price5 > 0 ? Math.round(((price - price5) / price) * 100) : 0;
    tag5.textContent = d5 > 0 ? `-${d5}% de ahorro` : "Sin descuento";
  }
  if (tag20) {
    const d20 = price > 0 && price20 > 0 ? Math.round(((price - price20) / price) * 100) : 0;
    tag20.textContent = d20 > 0 ? `-${d20}% mayorista` : "Sin descuento";
  }
}

// ========================================================
// GESTIÓN AVANZADA DE IMÁGENES: CARGA, COMPRESIÓN, GALERÍA Y SELECCIÓN
// ========================================================
const KNOWN_FOTOS = [
  "pack-apple-original-certificado-20w.jpg",
  "pack-apple-caja.jpg",
  "pack-apple-cable-detalle.jpg",
  "pack-apple.jpg",
  "pack-apple-original-certificado-20w.png",
  "cargador-rapido-usb-c-25w-samsung-super-fast.jpg",
  "cargador-samsung-detalle.jpg",
  "cargador-samsung.jpg",
  "cable-usb-c-a-lightning-1m-trenzado-reforzado.jpg",
  "cable-iphone-conectores.jpg",
  "cable-iphone.jpg",
  "vidrio-templado-9d-full-cover-antigolpe.jpg",
  "vidrio-templado-aplicado.jpg",
  "vidrio-templado.jpg",
  "funda-case-magnetica-silicona-suave-magsafe.jpg",
  "funda-magsafe-interior.jpg",
  "funda-magsafe.jpg",
  "auriculares-bluetooth-in-ear-true-wireless-hifi.jpg",
  "auriculares-bluetooth-detalle.jpg",
  "auriculares-bluetooth.jpg",
  "mando-dualsense-ps5-inalambrico-original.jpg",
  "mando-ps5-gatillos.jpg",
  "mando-ps5.jpg",
  "mando-dualshock-4-ps4-inalambrico.jpg",
  "mando-ps4-trasera.jpg",
  "mando-ps4.jpg"
];

let currentMainImageState = {
  dataUrl: "",
  filename: "",
  mode: "base64", // "base64" | "fotos" | "url"
  width: 0,
  height: 0,
  sizeKb: 0
};

let galleryModalTarget = "main"; // 'main' o 'gallery'
let activeGalleryCategory = "todos";
let activeGallerySearch = "";
let customUploadedPhotos = []; // Fotos subidas en esta sesión para la biblioteca

// Optimización client-side con Canvas (reduce fotos pesadas de celulares a JPEG ligero y nítido para catálogo web)
function processImageFile(file, maxWidth = 650, quality = 0.72) {
  return new Promise((resolve, reject) => {
    if (!file) {
      return reject(new Error("No se seleccionó ningún archivo"));
    }
    const isImage = (file.type && file.type.startsWith("image/")) || /\.(jpe?g|png|webp|gif|bmp|svg|avif|heic)$/i.test(file.name || "");
    if (!isImage) {
      return reject(new Error("El archivo seleccionado no es una imagen válida"));
    }

    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        let width = img.width;
        let height = img.height;

        if (width > maxWidth) {
          height = Math.round((height * maxWidth) / width);
          width = maxWidth;
        }

        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, width, height);

        const dataUrl = canvas.toDataURL("image/jpeg", quality);
        const head = "data:image/jpeg;base64,";
        const base64Len = dataUrl.length - head.length;
        const sizeKb = Math.round((base64Len * 3 / 4) / 1024);

        let cleanName = (file.name || "producto.jpg")
          .toLowerCase()
          .normalize("NFD")
          .replace(/[\u0300-\u036f]/g, "")
          .replace(/[^a-z0-9.]+/g, "-")
          .replace(/-+/g, "-")
          .replace(/^-+|-+$/g, "");
        if (!/\.(jpe?g|png|webp)$/i.test(cleanName)) {
          cleanName += ".jpg";
        }

        resolve({
          dataUrl,
          width,
          height,
          sizeKb,
          filename: cleanName,
          originalName: file.name
        });
      };
      img.onerror = () => reject(new Error("No se pudo interpretar el archivo como imagen"));
      img.src = e.target.result;
    };
    reader.onerror = () => reject(new Error("Error al abrir archivo"));
    reader.readAsDataURL(file);
  });
}

function initMainImageState(val = "") {
  const dropzone = document.getElementById("main-image-dropzone");
  const previewCard = document.getElementById("main-image-preview-card");
  const input = document.getElementById("prod-main-image");

  if (!val) {
    currentMainImageState = { dataUrl: "", filename: "", mode: "base64", width: 0, height: 0, sizeKb: 0 };
    if (input) input.value = "";
    if (previewCard) previewCard.style.display = "none";
    if (dropzone) dropzone.style.display = "block";
    return;
  }

  const isData = val.startsWith("data:");
  const isUrl = val.startsWith("http://") || val.startsWith("https://");

  currentMainImageState = {
    dataUrl: isData ? val : "",
    filename: (!isData && !isUrl) ? val.replace(/^\.\/fotos\//, "").replace(/^\/fotos\//, "") : "producto.jpg",
    mode: isData ? "base64" : (isUrl ? "url" : "fotos"),
    width: 0,
    height: 0,
    sizeKb: 0
  };

  if (input) input.value = val;
  updateMainImagePreviewUI(val);
}

function updateMainImagePreviewUI(overrideSrc = null) {
  const dropzone = document.getElementById("main-image-dropzone");
  const previewCard = document.getElementById("main-image-preview-card");
  const imgEl = document.getElementById("main-image-preview");
  const placeholder = document.getElementById("main-image-placeholder");
  const badge = document.getElementById("main-image-badge");
  const stats = document.getElementById("main-image-stats");
  const title = document.getElementById("main-image-display-name");
  const btnBase64 = document.getElementById("btn-mode-base64");
  const btnFotos = document.getElementById("btn-mode-fotos");
  const fileOptions = document.getElementById("file-storage-options");
  const fnInput = document.getElementById("prod-filename-input");

  const quickImg = document.getElementById("quick-image-preview");
  const quickPlaceholder = document.getElementById("quick-image-placeholder");
  const quickBadge = document.getElementById("quick-image-badge");
  const quickName = document.getElementById("quick-image-name");
  const quickHint = document.getElementById("quick-image-hint");

  const inputVal = (document.getElementById("prod-main-image") || {}).value || "";
  const rawTarget = overrideSrc || currentMainImageState.dataUrl || inputVal;
  const displaySrc = resolveAdminPhoto(rawTarget);

  if (!displaySrc) {
    if (previewCard) previewCard.style.display = "none";
    if (dropzone) dropzone.style.display = "block";
    if (quickImg) {
      quickImg.style.display = "none";
      quickImg.removeAttribute("src");
    }
    if (quickPlaceholder) quickPlaceholder.style.display = "flex";
    if (quickBadge) {
      quickBadge.className = "img-type-badge";
      quickBadge.textContent = "Sin imagen";
    }
    if (quickName) quickName.textContent = "Ninguna foto asignada";
    if (quickHint) quickHint.textContent = "Hacé clic en \"📁 Importar Imagen\" para elegir una foto de tu PC o celular (JPG, PNG, WebP).";
    return;
  }

  if (previewCard) previewCard.style.display = "flex";
  if (dropzone) dropzone.style.display = "none";
  if (imgEl) {
    imgEl.src = displaySrc;
    imgEl.style.display = "block";
  }
  if (placeholder) placeholder.style.display = "none";

  if (quickImg) {
    quickImg.src = displaySrc;
    quickImg.style.display = "block";
  }
  if (quickPlaceholder) quickPlaceholder.style.display = "none";

  // Badges y datos
  if (currentMainImageState.mode === "base64") {
    if (badge) {
      badge.className = "img-type-badge import-badge";
      badge.textContent = "✨ Imagen importada (nueva)";
    }
    if (btnBase64) btnBase64.classList.add("active");
    if (btnFotos) btnFotos.classList.remove("active");
    if (fileOptions) fileOptions.style.display = "none";
    if (title) title.textContent = currentMainImageState.filename || "Imagen importada";
    if (quickBadge) {
      quickBadge.className = "img-type-badge import-badge";
      quickBadge.textContent = "✨ Imagen importada (nueva)";
    }
    if (quickName) quickName.textContent = currentMainImageState.filename || "nueva-imagen.jpg";
    if (quickHint) quickHint.textContent = "✓ Foto importada y optimizada. Al presionar '💾 Guardar cambios', se subirá y publicará en la tienda.";
  } else if (currentMainImageState.mode === "fotos") {
    if (badge) {
      badge.className = "img-type-badge fotos-badge";
      badge.textContent = `📁 Archivo en fotos/`;
    }
    if (btnBase64) btnBase64.classList.remove("active");
    if (btnFotos) btnFotos.classList.add("active");
    if (fileOptions) fileOptions.style.display = "flex";
    if (fnInput) fnInput.value = currentMainImageState.filename;
    if (title) title.textContent = `fotos/${currentMainImageState.filename}`;
    if (quickBadge) {
      quickBadge.className = "img-type-badge fotos-badge";
      quickBadge.textContent = "📁 fotos/";
    }
    if (quickName) quickName.textContent = currentMainImageState.filename;
    if (quickHint) quickHint.textContent = `Foto asignada desde fotos/${currentMainImageState.filename}. Podés reemplazarla importando una nueva.`;
  } else {
    if (badge) {
      badge.className = "img-type-badge url-badge";
      badge.textContent = "🌐 Enlace Web";
    }
    if (btnBase64) btnBase64.classList.remove("active");
    if (btnFotos) btnFotos.classList.remove("active");
    if (fileOptions) fileOptions.style.display = "none";
    if (title) title.textContent = inputVal;
    if (quickBadge) {
      quickBadge.className = "img-type-badge url-badge";
      quickBadge.textContent = "🌐 Enlace Web";
    }
    if (quickName) quickName.textContent = inputVal.substring(0, 32) + "...";
    if (quickHint) quickHint.textContent = "Foto cargada desde enlace web externo.";
  }

  if (stats) {
    if (currentMainImageState.width && currentMainImageState.height) {
      stats.textContent = `${currentMainImageState.width} × ${currentMainImageState.height} px · ~${currentMainImageState.sizeKb} KB`;
    } else {
      stats.textContent = "Listo para publicar";
    }
  }
}

function setMainImageStorageMode(mode) {
  currentMainImageState.mode = mode;
  const mainInput = document.getElementById("prod-main-image");
  if (!mainInput) return;

  if (mode === "base64") {
    if (currentMainImageState.dataUrl) {
      mainInput.value = currentMainImageState.dataUrl;
    }
  } else if (mode === "fotos") {
    const filename = currentMainImageState.filename || "producto.jpg";
    mainInput.value = filename;
  }
  updateMainImagePreviewUI();
}

function updateFilenameFromInput(val) {
  const clean = val.trim();
  if (clean) {
    currentMainImageState.filename = clean;
    if (currentMainImageState.mode === "fotos") {
      const mainInput = document.getElementById("prod-main-image");
      if (mainInput) mainInput.value = clean;
    }
  }
}

function triggerMainImageUpload() {
  const quickInput = document.getElementById("quick-image-file-input");
  const mainInput = document.getElementById("main-image-file-input");
  const fileInput = quickInput || mainInput;
  if (fileInput) {
    fileInput.value = "";
    fileInput.click();
  }
}

async function handleMainFileInput(input) {
  if (!input || !input.files || input.files.length === 0) return;
  const file = input.files[0];
  try {
    const processed = await processImageFile(file);
    applyProcessedMainImage(processed);
    showAlert(`✓ Imagen "${processed.filename}" cargada y optimizada (${processed.width}×${processed.height}px, ${processed.sizeKb} KB).`);
  } catch (err) {
    console.error("Error al cargar la imagen:", err);
    alert("Error al cargar la imagen: " + (err.message || err));
  }
}

function applyProcessedMainImage(processed) {
  currentMainImageState = {
    dataUrl: processed.dataUrl,
    filename: processed.filename,
    mode: "base64",
    width: processed.width,
    height: processed.height,
    sizeKb: processed.sizeKb
  };

  // Guardar inmediatamente en caché global de memoria e IndexedDB
  window.NISSA_IMAGE_CACHE = window.NISSA_IMAGE_CACHE || {};
  window.NISSA_IMAGE_CACHE[processed.filename] = processed.dataUrl;
  persistImageInDB(processed.filename, processed.dataUrl);

  // Guardar en fotos de sesión para biblioteca
  if (!customUploadedPhotos.some(p => p.filename === processed.filename)) {
    customUploadedPhotos.unshift({
      filename: processed.filename,
      dataUrl: processed.dataUrl,
      source: "Subida reciente"
    });
  }

  const mainInput = document.getElementById("prod-main-image");
  if (mainInput) mainInput.value = processed.dataUrl;

  const fnInput = document.getElementById("prod-filename-input");
  if (fnInput) fnInput.value = processed.filename;

  updateMainImagePreviewUI(processed.dataUrl);
}

function removeMainImage() {
  initMainImageState("");
  showAlert("Foto de portada removida.");
}

function toggleAdvancedImageField() {
  const row = document.getElementById("advanced-image-row");
  if (row) {
    row.style.display = row.style.display === "none" ? "block" : "none";
  }
}

function handleManualImageInput(val) {
  const trimmed = (val || "").trim();
  if (trimmed) {
    initMainImageState(trimmed);
  } else {
    initMainImageState("");
  }
}

function downloadMainImageFile() {
  const src = currentMainImageState.dataUrl || resolveAdminPhoto(currentMainImageState.filename);
  if (!src) {
    alert("No hay imagen disponible para descargar.");
    return;
  }
  const filename = currentMainImageState.filename || "producto.jpg";

  const a = document.createElement("a");
  a.href = src;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);

  showAlert(`✓ Imagen descargada como "${filename}". Ya podés moverla a tu carpeta 'fotos/' en GitHub.`);
}

async function uploadMainImageToGithub() {
  const cfg = getGithubConfig();
  if (!cfg.owner || !cfg.repo || !cfg.token) {
    if (confirm("Para subir imágenes directo a GitHub necesitás configurar tu Usuario, Repositorio y Token en el panel. ¿Deseás configurarlo ahora?")) {
      openGithubModal();
    }
    return;
  }

  const filename = currentMainImageState.filename || "producto.jpg";
  const dataUrl = currentMainImageState.dataUrl;

  if (!dataUrl || !dataUrl.startsWith("data:")) {
    alert("Esta opción requiere una imagen cargada desde tu equipo. Hacé clic en 'Subir desde mi equipo'.");
    return;
  }

  const btn = document.getElementById("btn-upload-github-main");
  if (btn) {
    btn.disabled = true;
    btn.textContent = "⏳ Subiendo a GitHub...";
  }

  try {
    const base64Data = dataUrl.split(",")[1];
    const filePath = `fotos/${filename}`;
    const url = `https://api.github.com/repos/${cfg.owner}/${cfg.repo}/contents/${filePath}?ref=${cfg.branch}&t=${Date.now()}`;

    // Obtener SHA si ya existe usando callGithubApi unificado
    let sha = null;
    const checkRes = await callGithubApi(url, { token: cfg.token });
    if (checkRes.ok && checkRes.data && checkRes.data.sha) {
      sha = checkRes.data.sha;
    }

    const putUrl = `https://api.github.com/repos/${cfg.owner}/${cfg.repo}/contents/${filePath}`;
    const putRes = await callGithubApi(putUrl, {
      method: "PUT",
      token: cfg.token,
      body: {
        message: `Subir imagen de producto ${filePath} desde Admin NISSA`,
        content: base64Data,
        branch: cfg.branch,
        sha: sha || undefined
      }
    });

    if (putRes.ok) {
      showAlert(`✓ ¡Éxito! La imagen fotos/${filename} se subió directamente a tu GitHub en la rama ${cfg.branch}.`);
    } else {
      const err = putRes.data?.message || putRes.statusText || "Error al subir imagen";
      alert("Error al subir a GitHub: " + err);
    }
  } catch (err) {
    alert("Error de conexión con GitHub: " + err.message);
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = "🚀 Subir a fotos/ en GitHub";
    }
  }
}

// --------------------------------------------------------
// GESTIÓN DE FOTOS ADICIONALES (CARRUSEL)
// --------------------------------------------------------
function triggerGalleryMultiUpload() {
  const input = document.getElementById("gallery-multi-file-input");
  if (input) {
    input.value = "";
    input.click();
  }
}

async function handleGalleryMultiFileInput(input) {
  if (!input || !input.files || input.files.length === 0) return;
  const files = Array.from(input.files);
  let count = 0;

  for (const file of files) {
    try {
      const processed = await processImageFile(file);
      addGalleryImageInput(processed.dataUrl, processed.filename);
      count++;
    } catch (e) {
      console.error("Error al procesar foto de carrusel:", e);
    }
  }

  showAlert(`✓ ${count} foto(s) agregada(s) a la galería del carrusel.`);
}

function addGalleryImageInput(val = "", suggestedName = "") {
  const container = document.getElementById("gallery-inputs-list");
  if (!container) return;

  const isData = val.startsWith("data:");
  const isUrl = val.startsWith("http://") || val.startsWith("https://");
  const typeLabel = isData ? "Embebida (Base64)" : (isUrl ? "URL Web" : "fotos/");
  const badgeClass = isData ? "" : (isUrl ? "url-badge" : "fotos-badge");
  const resolved = resolveAdminPhoto(val);

  const row = document.createElement("div");
  row.className = "gallery-card-row";
  row.innerHTML = `
    <div class="gallery-card-thumb-wrap">
      ${resolved ? `
        <img src="${escapeHtml(resolved)}" alt="Preview" onerror="this.onerror=null; this.src=''; this.style.display='none'; this.nextElementSibling.style.display='block';">
        <span style="display:none; font-size:20px;">📦</span>
      ` : `<span style="font-size:20px;">📷</span>`}
    </div>
    <div class="gallery-card-input-wrap">
      <div class="gallery-card-badge-row">
        <span class="img-type-badge ${badgeClass}">${typeLabel}</span>
        ${suggestedName ? `<span style="font-size:11px; color:var(--text-muted);">${escapeHtml(suggestedName)}</span>` : ""}
      </div>
      <input type="text" class="gallery-input" placeholder="Nombre en fotos/ (ej: caja-detalle.jpg) o URL..." value="${escapeHtml(val)}" oninput="handleGalleryItemInputChange(this)">
    </div>
    <div class="gallery-card-actions">
      <button type="button" class="btn-icon-action" onclick="moveGalleryItem(this, -1)" title="Subir orden">⬆️</button>
      <button type="button" class="btn-icon-action" onclick="moveGalleryItem(this, 1)" title="Bajar orden">⬇️</button>
      <button type="button" class="btn-icon-action danger" onclick="removeGalleryItem(this)" title="Eliminar foto">✕</button>
    </div>
  `;
  container.appendChild(row);
}

function handleGalleryItemInputChange(input) {
  const row = input.closest(".gallery-card-row");
  if (!row) return;
  const val = input.value.trim();
  const imgEl = row.querySelector(".gallery-card-thumb-wrap img");
  const badge = row.querySelector(".img-type-badge");

  const resolved = resolveAdminPhoto(val);
  if (imgEl && resolved) {
    imgEl.src = resolved;
    imgEl.style.display = "block";
  }

  if (badge) {
    if (val.startsWith("data:")) {
      badge.className = "img-type-badge";
      badge.textContent = "Embebida (Base64)";
    } else if (val.startsWith("http")) {
      badge.className = "img-type-badge url-badge";
      badge.textContent = "URL Web";
    } else {
      badge.className = "img-type-badge fotos-badge";
      badge.textContent = "fotos/";
    }
  }
}

function moveGalleryItem(btn, direction) {
  const row = btn.closest(".gallery-card-row");
  if (!row) return;
  if (direction === -1 && row.previousElementSibling) {
    row.parentElement.insertBefore(row, row.previousElementSibling);
  } else if (direction === 1 && row.nextElementSibling) {
    row.parentElement.insertBefore(row.nextElementSibling, row);
  }
}

function removeGalleryItem(btn) {
  const row = btn.closest(".gallery-card-row");
  if (row) row.remove();
}

// --------------------------------------------------------
// MODAL DE BIBLIOTECA DE FOTOS (fotos/ Y CATÁLOGO)
// --------------------------------------------------------
function openImageGalleryModal(target = "main") {
  galleryModalTarget = target;
  const modal = document.getElementById("modal-image-gallery");
  const hint = document.getElementById("gallery-target-hint");
  if (hint) {
    hint.textContent = target === "main" ? "🎯 Seleccionando imagen para Portada del producto" : "🎯 Seleccionando para agregar a la galería del carrusel";
  }
  activeGalleryCategory = "todos";
  activeGallerySearch = "";

  const searchInput = document.getElementById("gallery-search-input");
  if (searchInput) searchInput.value = "";

  document.querySelectorAll(".gallery-cat-pill").forEach(pill => {
    pill.classList.toggle("active", pill.dataset.cat === "todos");
  });

  renderImageGalleryGrid();
  if (modal) modal.style.display = "flex";
}

function closeImageGalleryModal() {
  const modal = document.getElementById("modal-image-gallery");
  if (modal) modal.style.display = "none";
}

function setGalleryFilter(cat) {
  activeGalleryCategory = cat;
  document.querySelectorAll(".gallery-cat-pill").forEach(pill => {
    pill.classList.toggle("active", pill.dataset.cat === cat);
  });
  renderImageGalleryGrid();
}

function filterImageGallery(query) {
  activeGallerySearch = (query || "").toLowerCase().trim();
  const clearBtn = document.getElementById("clear-gallery-search");
  if (clearBtn) clearBtn.style.display = activeGallerySearch ? "block" : "none";
  renderImageGalleryGrid();
}

function clearGallerySearch() {
  const input = document.getElementById("gallery-search-input");
  if (input) input.value = "";
  filterImageGallery("");
}

function getAllAvailableImages() {
  const map = new Map();

  // 1. Fotos subidas durante la sesión
  customUploadedPhotos.forEach(p => {
    map.set(p.filename, {
      filename: p.filename,
      src: p.dataUrl,
      source: "Subida reciente",
      isDataUrl: true,
      dataUrl: p.dataUrl
    });
  });

  // 2. Fotos conocidas de la carpeta fotos/
  KNOWN_FOTOS.forEach(name => {
    if (!map.has(name)) {
      map.set(name, {
        filename: name,
        src: `./fotos/${name}`,
        source: "fotos/",
        isDataUrl: false,
        dataUrl: ""
      });
    }
  });

  // 3. Fotos usadas en el catálogo actual
  currentProducts.forEach(p => {
    if (p.image && !map.has(p.image)) {
      map.set(p.image, {
        filename: p.image.startsWith("data:") ? `Foto producto #${p.id}` : p.image,
        src: resolveAdminPhoto(p.image),
        source: `Producto: ${p.name.substring(0, 24)}...`,
        isDataUrl: p.image.startsWith("data:"),
        dataUrl: p.image.startsWith("data:") ? p.image : ""
      });
    }
    if (Array.isArray(p.images)) {
      p.images.forEach(img => {
        if (img && !map.has(img)) {
          map.set(img, {
            filename: img.startsWith("data:") ? `Foto carrusel #${p.id}` : img,
            src: resolveAdminPhoto(img),
            source: `Carrusel: ${p.name.substring(0, 24)}...`,
            isDataUrl: img.startsWith("data:"),
            dataUrl: img.startsWith("data:") ? img : ""
          });
        }
      });
    }
  });

  return Array.from(map.values());
}

let currentGalleryModalItems = [];

function renderImageGalleryGrid() {
  const grid = document.getElementById("gallery-modal-grid");
  const empty = document.getElementById("gallery-modal-empty");
  if (!grid) return;

  let items = getAllAvailableImages();

  // Filtrado por categoría
  if (activeGalleryCategory !== "todos") {
    items = items.filter(item => {
      const lower = item.filename.toLowerCase();
      if (activeGalleryCategory === "apple") return lower.includes("apple") || lower.includes("iphone");
      if (activeGalleryCategory === "samsung") return lower.includes("samsung");
      if (activeGalleryCategory === "mando") return lower.includes("mando") || lower.includes("ps4") || lower.includes("ps5");
      if (activeGalleryCategory === "cable") return lower.includes("cable") || lower.includes("cargador");
      if (activeGalleryCategory === "funda") return lower.includes("funda") || lower.includes("vidrio") || lower.includes("magsafe");
      return true;
    });
  }

  // Filtrado por búsqueda
  if (activeGallerySearch) {
    items = items.filter(item => item.filename.toLowerCase().includes(activeGallerySearch));
  }

  currentGalleryModalItems = items;

  if (items.length === 0) {
    grid.innerHTML = "";
    if (empty) empty.style.display = "block";
    return;
  }

  if (empty) empty.style.display = "none";
  grid.innerHTML = "";

  items.forEach((item, idx) => {
    const card = document.createElement("div");
    card.className = "gallery-modal-item";
    card.innerHTML = `
      <div class="gallery-modal-thumb">
        <img src="${escapeHtml(item.src)}" alt="${escapeHtml(item.filename)}" onerror="this.onerror=null; this.src=''; this.style.display='none'; this.nextElementSibling.style.display='block';">
        <span style="display:none; font-size:32px;">📦</span>
      </div>
      <div class="gallery-modal-info">
        <span class="gallery-modal-filename" title="${escapeHtml(item.filename)}">${escapeHtml(item.filename)}</span>
        <span class="gallery-modal-source">${escapeHtml(item.source)}</span>
      </div>
      <button type="button" class="btn-select-gallery-item" data-idx="${idx}">
        ${galleryModalTarget === "main" ? "✓ Elegir como Portada" : "➕ Agregar al carrusel"}
      </button>
    `;

    const btn = card.querySelector(".btn-select-gallery-item");
    if (btn) {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        selectGalleryItemByIndex(idx);
      });
    }

    card.addEventListener("click", () => {
      selectGalleryItemByIndex(idx);
    });

    grid.appendChild(card);
  });
}

function selectGalleryItemByIndex(idx) {
  const item = currentGalleryModalItems[idx];
  if (!item) return;

  if (galleryModalTarget === "main") {
    if (item.isDataUrl && item.dataUrl) {
      applyProcessedMainImage({
        dataUrl: item.dataUrl,
        filename: item.filename.endsWith(".jpg") ? item.filename : (item.filename + ".jpg"),
        width: 0,
        height: 0,
        sizeKb: Math.round((item.dataUrl.length * 3 / 4) / 1024)
      });
    } else {
      initMainImageState(item.filename);
    }
    showAlert(`✓ Foto de portada seleccionada: ${item.filename}`);
  } else {
    addGalleryImageInput(item.isDataUrl && item.dataUrl ? item.dataUrl : item.filename, item.filename);
    showAlert(`✓ Foto agregada al carrusel: ${item.filename}`);
  }
  closeImageGalleryModal();
}

function selectImageFromGallery(filename, isDataUrl = false, dataUrl = "") {
  const idx = currentGalleryModalItems.findIndex(i => i.filename === filename);
  if (idx !== -1) {
    selectGalleryItemByIndex(idx);
  }
}

function triggerGalleryModalUpload() {
  const input = document.getElementById("gallery-modal-file-input");
  if (input) {
    input.value = "";
    input.click();
  }
}

async function handleGalleryModalUpload(input) {
  if (!input || !input.files || input.files.length === 0) return;
  const file = input.files[0];
  try {
    const processed = await processImageFile(file);
    customUploadedPhotos.unshift({
      filename: processed.filename,
      dataUrl: processed.dataUrl,
      source: "Subida a biblioteca"
    });
    renderImageGalleryGrid();
    showAlert(`✓ Imagen "${processed.filename}" agregada a la biblioteca de fotos.`);
  } catch (err) {
    alert("Error al subir foto: " + err.message);
  }
}

// --------------------------------------------------------
// EVENTOS DE DRAG & DROP Y CLIPBOARD PASTE (CTRL+V)
// --------------------------------------------------------
function setupDropzoneAndPasteEvents() {
  const dropzones = [
    document.getElementById("main-image-dropzone"),
    document.getElementById("quick-image-card"),
    document.getElementById("quick-image-drop-area")
  ].filter(Boolean);

  dropzones.forEach(dz => {
    ["dragenter", "dragover"].forEach(eventName => {
      dz.addEventListener(eventName, (e) => {
        e.preventDefault();
        e.stopPropagation();
        dz.classList.add("dragover");
      }, false);
    });

    ["dragleave", "drop"].forEach(eventName => {
      dz.addEventListener(eventName, (e) => {
        e.preventDefault();
        e.stopPropagation();
        dz.classList.remove("dragover");
      }, false);
    });

    dz.addEventListener("drop", async (e) => {
      const dt = e.dataTransfer;
      if (dt && dt.files && dt.files.length > 0) {
        try {
          const processed = await processImageFile(dt.files[0]);
          applyProcessedMainImage(processed);
          showAlert(`✓ Imagen "${processed.filename}" arrastrada y optimizada (${processed.width}×${processed.height}px, ${processed.sizeKb} KB).`);
        } catch (err) {
          console.error("Error al procesar archivo arrastrado:", err);
          alert("Error al procesar archivo: " + (err.message || err));
        }
      }
    });
  });

  // Pegar con Ctrl+V en cualquier momento cuando el modal esté abierto (en cualquier pestaña)
  window.addEventListener("paste", async (e) => {
    const modal = document.getElementById("product-modal");
    if (!modal || modal.style.display !== "flex") return;

    // Ignorar si el usuario está escribiendo texto en un textarea o input de texto
    const targetTag = (e.target && e.target.tagName) ? e.target.tagName.toLowerCase() : "";
    if (targetTag === "textarea" || (targetTag === "input" && e.target.type === "text" && e.target.id !== "prod-main-image")) {
      const text = e.clipboardData?.getData("text");
      if (text) return;
    }

    const items = (e.clipboardData || (e.originalEvent && e.originalEvent.clipboardData))?.items;
    if (!items) return;

    for (let i = 0; i < items.length; i++) {
      if (items[i].type && items[i].type.indexOf("image") !== -1) {
        const file = items[i].getAsFile();
        if (file) {
          e.preventDefault();
          try {
            const processed = await processImageFile(file);
            applyProcessedMainImage(processed);
            showAlert(`✓ Imagen pegada desde el portapapeles y optimizada (${processed.width}×${processed.height}px, ${processed.sizeKb} KB).`);
          } catch (err) {
            console.error("Error al procesar imagen pegada:", err);
            alert("Error al procesar imagen pegada: " + (err.message || err));
          }
          break;
        }
      }
    }
  });
}

function previewMainImage(val) {
  initMainImageState(val);
}

function handlePreviewError(img) {
  if (!img) return;
  const rawSrc = img.getAttribute("src") || "";
  if (!rawSrc) {
    img.style.display = "none";
    return;
  }
  let clean = rawSrc.replace(/^(\.\/|\/)+/, "");
  while (clean.startsWith("fotos/")) {
    clean = clean.substring("fotos/".length);
  }
  const filename = clean.split("/").pop() || "";

  // 1. Revisar caché persistente de IndexedDB o memoria
  if (filename && window.NISSA_IMAGE_CACHE && window.NISSA_IMAGE_CACHE[filename]) {
    img.src = window.NISSA_IMAGE_CACHE[filename];
    img.style.display = "block";
    const qp = document.getElementById("quick-image-placeholder");
    if (qp) qp.style.display = "none";
    const mp = document.getElementById("main-image-placeholder");
    if (mp) mp.style.display = "none";
    return;
  }

  // 2. Intentar cargar desde GitHub raw si el archivo fue subido pero GitHub Pages aún no actualizó
  const cfg = typeof getGithubConfig === "function" ? getGithubConfig() : null;
  if (cfg && cfg.owner && cfg.repo && filename && !img.dataset.triedGithubRaw) {
    img.dataset.triedGithubRaw = "1";
    img.src = `https://raw.githubusercontent.com/${cfg.owner}/${cfg.repo}/${cfg.branch}/fotos/${filename}`;
    return;
  }

  img.style.display = "none";
  if (img.id === "quick-image-preview") {
    const qp = document.getElementById("quick-image-placeholder");
    if (qp) {
      qp.style.display = "flex";
      qp.innerHTML = `<span style="font-size:32px;">📸</span><span style="font-size:10px; color:var(--text-muted); margin-top:4px;">Elegir foto</span>`;
    }
  } else {
    const placeholder = document.getElementById("main-image-placeholder");
    if (placeholder) {
      placeholder.style.display = "block";
      placeholder.textContent = "⚠️ Imagen no encontrada";
    }
  }
}

function chooseImageSuggestion() {
  openImageGalleryModal("main");
}

// GESTIÓN DINÁMICA DE CARACTERÍSTICAS
function addFeatureInput(val = "") {
  const container = document.getElementById("features-inputs-list");
  if (!container) return;

  const item = document.createElement("div");
  item.className = "feature-input-item";
  item.innerHTML = `
    <input type="text" class="feature-input" placeholder="Ej: Carga ultrarrápida 20W Power Delivery real..." value="${escapeHtml(val)}">
    <button type="button" class="btn-remove-item" onclick="this.parentElement.remove()" title="Eliminar viñeta">✕</button>
  `;
  container.appendChild(item);
}

// GESTIÓN DINÁMICA DE SPECS
function addSpecInput(k = "", v = "") {
  const container = document.getElementById("specs-inputs-list");
  if (!container) return;

  const item = document.createElement("div");
  item.className = "spec-input-item";
  item.innerHTML = `
    <input type="text" class="spec-key-input" style="flex:1;" placeholder="Ej: Compatibilidad" value="${escapeHtml(k)}">
    <input type="text" class="spec-val-input" style="flex:2;" placeholder="Ej: iPhone 8 hasta iPhone 14 Pro Max" value="${escapeHtml(v)}">
    <button type="button" class="btn-remove-item" onclick="this.parentElement.remove()" title="Eliminar spec">✕</button>
  `;
  container.appendChild(item);
}

// ========================================================
// 5. GUARDAR PRODUCTO EN EL CATÁLOGO LOCAL
// ========================================================
// SINCRONIZACIÓN LOCAL Y SERVIDOR (DISCO + MEMORIA + INDEXEDDB)
// ========================================================

// Guardar mapa rápido en localStorage para sincronización síncrona inmediata con script.js
function saveRecentImageInLocalStorage(filename, dataUrl) {
  try {
    if (!filename || !dataUrl) return;
    let map = {};
    const existing = localStorage.getItem("nissa_image_map");
    if (existing) {
      try { map = JSON.parse(existing) || {}; } catch (e) {}
    }
    if (dataUrl.length < 2500000) {
      map[filename] = dataUrl;
      const keys = Object.keys(map);
      if (keys.length > 12) {
        delete map[keys[0]];
      }
      localStorage.setItem("nissa_image_map", JSON.stringify(map));
    }
  } catch (err) {
    console.warn("No se pudo guardar en nissa_image_map de localStorage:", err);
  }
}

// Guardar archivo físico en fotos/ del servidor local
async function saveImageFileToServer(filename, dataUrl) {
  if (!filename || !dataUrl) return null;
  try {
    const res = await fetch("/api/save-image", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ filename, dataUrl })
    });
    if (res.ok) {
      const data = await res.json();
      return data;
    }
  } catch (err) {
    console.warn("Servidor no disponible para /api/save-image:", err);
  }
  return null;
}

// Guardar archivo products.js en el disco del servidor
async function saveProductsFileToServer(code) {
  if (!code) return false;
  try {
    const res = await fetch("/api/save-products", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code })
    });
    return Boolean(res && res.ok);
  } catch (err) {
    console.warn("Servidor no disponible para /api/save-products:", err);
    return false;
  }
}

// Guardar archivo cotizador-data.js en el disco del servidor
async function saveCotizadorFileToServer(code) {
  if (!code) return false;
  try {
    const res = await fetch("/api/save-cotizador", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code })
    });
    return Boolean(res && res.ok);
  } catch (err) {
    console.warn("Servidor no disponible para /api/save-cotizador:", err);
    return false;
  }
}

// Wrapper universal para llamadas a la API de GitHub
async function callGithubApi(url, { method = "GET", token = "", body = null } = {}) {
  const cleanToken = sanitizeGithubToken(token);

  // 1. Si estamos en desarrollo local o servidor con Node/Vite, probar el proxy
  const isLocalServer = typeof window !== "undefined" && (window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1" || window.location.hostname.endsWith(".run.app"));
  if (isLocalServer) {
    try {
      const proxyRes = await fetch("/api/github-proxy", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          url,
          method,
          headers: {
            "Authorization": `Bearer ${cleanToken}`,
            "Accept": "application/vnd.github+json",
            "X-GitHub-Api-Version": "2022-11-28"
          },
          body
        })
      });
      if (proxyRes.ok) {
        const resJson = await proxyRes.json();
        return resJson;
      }
    } catch (proxyErr) {
      console.warn("Proxy local /api/github-proxy no disponible, intentando fetch directo:", proxyErr);
    }
  }

  // 2. Llamada directa a GitHub API (funciona 100% en GitHub Pages vía CORS oficial de GitHub)
  const directHeaders = {
    "Authorization": `Bearer ${cleanToken}`,
    "Accept": "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28"
  };
  const directOptions = {
    method,
    headers: directHeaders
  };
  if (body && (method === "POST" || method === "PUT" || method === "PATCH")) {
    directHeaders["Content-Type"] = "application/json";
    directOptions.body = typeof body === "string" ? body : JSON.stringify(body);
  }

  const directRes = await fetch(url, directOptions);
  const data = await directRes.json().catch(() => ({}));
  return {
    ok: directRes.ok,
    status: directRes.status,
    statusText: directRes.statusText,
    data
  };
}

// ========================================================
// SUBIDA DE FOTO DIRECTA A LA CARPETA fotos/ EN GITHUB
// ========================================================
async function uploadSinglePhotoToGithub(filename, dataUrl, cfg) {
  if (!filename || !dataUrl || !dataUrl.startsWith("data:")) {
    return { ok: false, error: "Datos de imagen vacíos o inválidos" };
  }
  let clean = filename.replace(/^(\.\/|\/)+/, "").replace(/^fotos\//, "").replace(/[^a-zA-Z0-9._-]/g, "_");
  if (!/\.(jpe?g|png|webp|gif)$/i.test(clean)) {
    clean += ".jpg";
  }

  const base64Data = dataUrl.replace(/^data:image\/[a-zA-Z+]+;base64,/, "").trim();
  // Se guarda en la carpeta fotos/ del repositorio de GitHub
  const filePath = `fotos/${clean}`;
  const getUrl = `https://api.github.com/repos/${cfg.owner}/${cfg.repo}/contents/${filePath}?ref=${cfg.branch}&t=${Date.now()}`;

  let sha = null;
  const checkRes = await callGithubApi(getUrl, { token: cfg.token });
  if (!checkRes.ok && checkRes.status === 401) {
    return checkRes;
  }
  if (checkRes.ok && checkRes.data && checkRes.data.sha) {
    sha = checkRes.data.sha;
  }

  const putUrl = `https://api.github.com/repos/${cfg.owner}/${cfg.repo}/contents/${filePath}`;
  let putRes = await callGithubApi(putUrl, {
    method: "PUT",
    token: cfg.token,
    body: {
      message: `Subir imagen ${filePath} al catálogo NISSA`,
      content: base64Data,
      branch: cfg.branch,
      sha: sha || undefined
    }
  });

  // Si hubo conflicto de SHA (409), reintentar con el SHA fresco del servidor
  if (putRes.status === 409) {
    const reCheck = await callGithubApi(getUrl, { token: cfg.token });
    if (reCheck.ok && reCheck.data && reCheck.data.sha) {
      putRes = await callGithubApi(putUrl, {
        method: "PUT",
        token: cfg.token,
        body: {
          message: `Actualizar imagen ${filePath} al catálogo NISSA`,
          content: base64Data,
          branch: cfg.branch,
          sha: reCheck.data.sha
        }
      });
    }
  }

  return putRes;
}

// ========================================================
// 5. GUARDAR Y PUBLICAR PRODUCTO EN EL CATÁLOGO
// ========================================================
function saveProduct(e) {
  // Siempre publica directamente en GitHub para que toda persona del mundo vea los cambios
  return saveAndPublishProductToGithub(e);
}

// ========================================================
// 5.1 GUARDAR Y PUBLICAR PRODUCTO DIRECTO A GITHUB (1 CLIC)
// ========================================================
async function saveAndPublishProductToGithub(e) {
  if (e) e.preventDefault();

  const idVal = document.getElementById("prod-id").value;
  const name = document.getElementById("prod-name").value.trim();
  const category = document.getElementById("prod-category").value.trim().toLowerCase();
  const tag = document.getElementById("prod-tag").value.trim();

  const price = Number(document.getElementById("prod-price").value) || 0;
  const price3 = Number(document.getElementById("prod-price3").value) || price;
  const price5 = Number(document.getElementById("prod-price5").value) || price;
  const price20 = Number(document.getElementById("prod-price20").value) || price;

  if (!name) {
    switchProductTab("tab-general");
    document.getElementById("prod-name")?.focus();
    alert("Por favor ingresá el nombre del producto.");
    return;
  }
  if (price <= 0) {
    switchProductTab("tab-general");
    document.getElementById("prod-price")?.focus();
    alert("Por favor ingresá un precio válido para el producto.");
    return;
  }

  let finalMainImage = (document.getElementById("prod-main-image")?.value || "").trim();
  let dataUrlToUpload = currentMainImageState.dataUrl || "";
  let imgFilename = currentMainImageState.filename || "";

  if (!dataUrlToUpload && imgFilename && window.NISSA_IMAGE_CACHE && window.NISSA_IMAGE_CACHE[imgFilename] && window.NISSA_IMAGE_CACHE[imgFilename].startsWith("data:")) {
    dataUrlToUpload = window.NISSA_IMAGE_CACHE[imgFilename];
  }
  if (!dataUrlToUpload && finalMainImage && window.NISSA_IMAGE_CACHE && window.NISSA_IMAGE_CACHE[finalMainImage] && window.NISSA_IMAGE_CACHE[finalMainImage].startsWith("data:")) {
    dataUrlToUpload = window.NISSA_IMAGE_CACHE[finalMainImage];
    if (!imgFilename) imgFilename = finalMainImage;
  }

  if (dataUrlToUpload && dataUrlToUpload.startsWith("data:")) {
    let cleanFilename = imgFilename || "producto.jpg";
    cleanFilename = cleanFilename.replace(/^(\.\/|\/)+/, "").replace(/^fotos\//, "").replace(/[^a-zA-Z0-9._-]/g, "_");
    if (!cleanFilename || cleanFilename === "producto.jpg" || /^(image|img|foto|screenshot|captura|whatsapp|descarga)/i.test(cleanFilename)) {
      const slug = name.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
      cleanFilename = `${slug || "producto"}.jpg`;
    }
    if (!/\.(jpe?g|png|webp|gif)$/i.test(cleanFilename)) {
      cleanFilename += ".jpg";
    }

    finalMainImage = cleanFilename;
    currentMainImageState.filename = cleanFilename;

    window.NISSA_IMAGE_CACHE = window.NISSA_IMAGE_CACHE || {};
    window.NISSA_IMAGE_CACHE[cleanFilename] = dataUrlToUpload;
    persistImageInDB(cleanFilename, dataUrlToUpload);
    saveRecentImageInLocalStorage(cleanFilename, dataUrlToUpload);
    saveImageFileToServer(cleanFilename, dataUrlToUpload);
  } else if (finalMainImage) {
    finalMainImage = finalMainImage.replace(/^(\.\/|\/)+/, "").replace(/^fotos\//, "");
  }

  const descInput = document.getElementById("prod-desc") || document.getElementById("prod-desc-tab3");
  const description = descInput ? descInput.value.trim() : "";

  const galleryInputs = document.querySelectorAll(".gallery-input");
  const images = [];
  if (finalMainImage) images.push(finalMainImage);
  galleryInputs.forEach(inp => {
    let v = inp.value.trim().replace(/^(\.\/|\/)+/, "").replace(/^fotos\//, "");
    if (v && !images.includes(v)) images.push(v);
  });

  const featureInputs = document.querySelectorAll(".feature-input");
  const features = [];
  featureInputs.forEach(inp => {
    const v = inp.value.trim();
    if (v) features.push(v);
  });

  const specs = {};
  const garantia = document.getElementById("prod-spec-garantia")?.value.trim() || "";
  const stock = document.getElementById("prod-spec-stock")?.value.trim() || "";
  if (garantia) specs["Garantía"] = garantia;
  if (stock) specs["Disponibilidad"] = stock;

  const specKeyInputs = document.querySelectorAll(".spec-key-input");
  const specValInputs = document.querySelectorAll(".spec-val-input");
  for (let i = 0; i < specKeyInputs.length; i++) {
    const k = specKeyInputs[i].value.trim();
    const v = specValInputs[i].value.trim();
    if (k && v) specs[k] = v;
  }

  let finalId;
  if (idVal) {
    finalId = Number(idVal);
    const existingIndex = currentProducts.findIndex(item => Number(item.id) === finalId);
    if (existingIndex !== -1) {
      currentProducts[existingIndex] = {
        id: finalId,
        name,
        category,
        tag: tag || undefined,
        price,
        price3,
        price5,
        price20,
        image: finalMainImage,
        images: images.length > 0 ? images : [finalMainImage],
        description,
        features,
        specs
      };
    }
  } else {
    const maxId = currentProducts.reduce((max, item) => Math.max(max, Number(item.id) || 0), 0);
    finalId = maxId + 1;
    currentProducts.push({
      id: finalId,
      name,
      category,
      tag: tag || undefined,
      price,
      price3,
      price5,
      price20,
      image: finalMainImage,
      images: images.length > 0 ? images : [finalMainImage],
      description,
      features,
      specs
    });
  }

  if (typeof window !== "undefined") {
    window.products = currentProducts;
  }

  saveDraft();
  closeProductModal();
  renderCategoryFilter();
  renderProductsList();
  showAlert(`✓ Producto "${name}" preparado. Presioná "✓ Aplicar modificaciones" arriba cuando termines de editar.`);
}

function editProduct(id) {
  openProductModal(id);
}

function duplicateProduct(id) {
  const p = currentProducts.find(item => Number(item.id) === Number(id));
  if (!p) return;

  const maxId = currentProducts.reduce((max, item) => Math.max(max, Number(item.id) || 0), 0);
  const cloned = JSON.parse(JSON.stringify(p));
  cloned.id = maxId + 1;
  cloned.name = `${cloned.name} (Copia)`;

  currentProducts.push(cloned);
  saveDraft();
  renderProductsList();
  showAlert(`✓ Producto duplicado (#${cloned.id}). Presioná "✓ Aplicar modificaciones" arriba cuando termines.`);
}

function moveProductOrder(id, direction) {
  const index = currentProducts.findIndex(item => Number(item.id) === Number(id));
  if (index === -1) return;

  const targetIndex = index + direction;
  if (targetIndex < 0 || targetIndex >= currentProducts.length) return;

  const temp = currentProducts[index];
  currentProducts[index] = currentProducts[targetIndex];
  currentProducts[targetIndex] = temp;

  saveDraft();
  renderProductsList();
  showAlert(`✓ Orden actualizado. Presioná "✓ Aplicar modificaciones" arriba cuando termines.`);
}

function deleteProduct(id) {
  const p = currentProducts.find(item => Number(item.id) === Number(id));
  if (!p) return;

  if (confirm(`¿Estás seguro de que deseás eliminar el producto "${p.name}" (#${p.id}) de la tienda?`)) {
    currentProducts = currentProducts.filter(item => Number(item.id) !== Number(id));
    if (typeof window !== "undefined") {
      window.products = currentProducts;
    }
    saveDraft();
    renderCategoryFilter();
    renderProductsList();
    showAlert(`✓ Producto #${id} quitado del borrador. Presioná "✓ Aplicar modificaciones" para aplicar en la tienda.`);
  }
}

// ========================================================
// 6. GENERACIÓN DE CÓDIGO JS Y DESCARGA DE PRODUCTS.JS
// ========================================================
function generateProductsJsCode() {
  const dateStr = new Date().toLocaleString("es-AR");
  const productsJson = JSON.stringify(currentProducts, null, 2);

  return `// Catálogo oficial de productos NISSA
// Generado automáticamente desde el Panel de Administración NISSA
// Actualizado: ${dateStr}
// 100% Compatible con GitHub Pages (Costo $0)

var products = ${productsJson};

// Exponer en window para compatibilidad global
if (typeof window !== "undefined") {
  window.products = products;
}
`;
}

function downloadProductsJs() {
  const code = generateProductsJsCode();
  const blob = new Blob([code], { type: "application/javascript;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "products.js";
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);

  showAlert("✓ Archivo products.js descargado. Ya podés reemplazarlo en tu repositorio de GitHub para que GitHub Pages se actualice gratis.");
}

function openCodePreviewModal() {
  const modal = document.getElementById("code-modal");
  const textarea = document.getElementById("code-output");
  if (!modal || !textarea) return;

  textarea.value = generateProductsJsCode();
  modal.style.display = "flex";
}

function closeCodeModal() {
  const modal = document.getElementById("code-modal");
  if (modal) modal.style.display = "none";
}

function copyGeneratedCode() {
  const code = generateProductsJsCode();
  if (navigator.clipboard && window.isSecureContext) {
    navigator.clipboard.writeText(code).then(() => {
      showAlert("✓ Código copiado al portapapeles. Ya podés pegarlo en GitHub.");
      closeCodeModal();
    });
  } else {
    const textarea = document.getElementById("code-output");
    if (textarea) {
      textarea.select();
      document.execCommand("copy");
      showAlert("✓ Código copiado al portapapeles.");
      closeCodeModal();
    }
  }
}

// ========================================================
// 7. PUBLICACIÓN DIRECTA A GITHUB (API GRATUITA GITHUB REST)
// ========================================================
const DEFAULT_GH_CONFIG = {
  owner: "nissa-21",
  repo: "store",
  branch: "main",
  path: "products.js",
  token: ""
};

function cleanRepoName(rawRepo) {
  if (!rawRepo) return DEFAULT_GH_CONFIG.repo;
  let r = String(rawRepo).trim();
  // Limpiar si el usuario pegó la URL de GitHub Pages (ej: nissa-21.github.io/store) o la URL de github.com (github.com/nissa-21/store)
  r = r.replace(/^(https?:\/\/)?(github\.com|[\w-]+\.github\.io)\/?/i, "");
  r = r.replace(/\/+$/, "");
  if (r.includes("/")) {
    r = r.split("/").pop();
  }
  return r || DEFAULT_GH_CONFIG.repo;
}

function cleanOwnerName(rawOwner) {
  if (!rawOwner) return DEFAULT_GH_CONFIG.owner;
  let o = String(rawOwner).trim();
  o = o.replace(/^(https?:\/\/)?github\.com\/?/i, "");
  o = o.replace(/\.github\.io.*$/i, "");
  if (o.includes("/")) {
    o = o.split("/")[0];
  }
  return o || DEFAULT_GH_CONFIG.owner;
}

function getGithubConfig() {
  const storedOwner = localStorage.getItem("gh_owner");
  const storedRepo = localStorage.getItem("gh_repo");
  const storedToken = sanitizeGithubToken(localStorage.getItem("gh_token") || "");

  const owner = cleanOwnerName(storedOwner) || DEFAULT_GH_CONFIG.owner;
  const repo = cleanRepoName(storedRepo) || DEFAULT_GH_CONFIG.repo;
  const branch = (localStorage.getItem("gh_branch") || DEFAULT_GH_CONFIG.branch).trim();
  const path = (localStorage.getItem("gh_path") || DEFAULT_GH_CONFIG.path).trim();

  // Guardar siempre valores canónicos y normalizados
  localStorage.setItem("gh_owner", owner);
  localStorage.setItem("gh_repo", repo);
  localStorage.setItem("gh_branch", branch);
  localStorage.setItem("gh_path", path);

  return {
    owner,
    repo,
    branch,
    path,
    token: storedToken
  };
}

function updateGithubTokenIndicator() {
  const statusEl = document.getElementById("gh-token-stored-status");
  if (!statusEl) return;
  const stored = sanitizeGithubToken(localStorage.getItem("gh_token") || "");
  if (stored) {
    const masked = stored.length > 8 ? (stored.substring(0, 4) + "••••••••" + stored.substring(stored.length - 4)) : "••••••••";
    statusEl.style.color = "#059669";
    statusEl.innerHTML = `✓ <strong>Token activo en este navegador:</strong> <code>${escapeHtml(masked)}</code>. Si querés cambiarlo, pegá el nuevo abajo.`;
  } else {
    statusEl.style.color = "#d97706";
    statusEl.innerHTML = "⚠️ <strong>Sin token guardado:</strong> Pegá tu Personal Access Token (PAT) abajo y presioná <em>\"💾 Guardar Configuración\"</em>.";
  }
}

function clearStoredToken() {
  localStorage.removeItem("gh_token");
  const tokenInput = document.getElementById("gh-token");
  if (tokenInput) tokenInput.value = "";
  const status = document.getElementById("gh-test-status");
  if (status) {
    status.className = "status-msg";
    status.style.display = "block";
    status.textContent = "Token eliminado de este navegador. Podés pegar uno nuevo cuando quieras.";
  }
  updateGithubTokenIndicator();
  showAlert("Token de GitHub eliminado de este navegador.");
}

function openGithubModal() {
  const modal = document.getElementById("github-modal");
  const status = document.getElementById("gh-test-status");
  if (status) status.style.display = "none";

  const cfg = getGithubConfig();
  document.getElementById("gh-owner").value = cfg.owner;
  document.getElementById("gh-repo").value = cfg.repo;
  document.getElementById("gh-branch").value = cfg.branch;
  document.getElementById("gh-path").value = cfg.path;
  
  // El campo del token SIEMPRE se presenta limpio y vacío para pegar el nuevo sin auto-completados viejos
  const tokenInput = document.getElementById("gh-token");
  if (tokenInput) {
    tokenInput.value = "";
    tokenInput.placeholder = cfg.token ? "Pegá tu nuevo token aquí si deseás cambiarlo..." : "Pegá tu nuevo token (ghp_... o github_pat_...)";
  }

  updateGithubTokenIndicator();

  if (modal) modal.style.display = "flex";
}

function closeGithubModal() {
  const modal = document.getElementById("github-modal");
  if (modal) modal.style.display = "none";
}

function saveGithubConfig(e) {
  if (e) e.preventDefault();
  const owner = cleanOwnerName(document.getElementById("gh-owner").value);
  const repo = cleanRepoName(document.getElementById("gh-repo").value);
  const branch = (document.getElementById("gh-branch").value || "").trim() || DEFAULT_GH_CONFIG.branch;
  const path = (document.getElementById("gh-path").value || "").trim() || DEFAULT_GH_CONFIG.path;
  
  const tokenInput = document.getElementById("gh-token");
  const enteredToken = sanitizeGithubToken(tokenInput ? tokenInput.value : "");

  localStorage.setItem("gh_owner", owner);
  localStorage.setItem("gh_repo", repo);
  localStorage.setItem("gh_branch", branch);
  localStorage.setItem("gh_path", path);

  if (enteredToken) {
    localStorage.setItem("gh_token", enteredToken);
    showAlert("✓ Configuración y nuevo Token de GitHub guardados correctamente en este navegador.");
  } else if (!localStorage.getItem("gh_token")) {
    showAlert("✓ Configuración de repositorio guardada. Recordá ingresar tu Token para publicar cambios.");
  } else {
    showAlert("✓ Configuración guardada (se conserva el token ya almacenado).");
  }

  closeGithubModal();
}

async function testGithubConnection() {
  const owner = cleanOwnerName(document.getElementById("gh-owner").value);
  const repo = cleanRepoName(document.getElementById("gh-repo").value);
  const branch = (document.getElementById("gh-branch").value || "").trim() || DEFAULT_GH_CONFIG.branch;
  const path = (document.getElementById("gh-path").value || "").trim() || DEFAULT_GH_CONFIG.path;
  
  const tokenInput = document.getElementById("gh-token");
  const enteredToken = sanitizeGithubToken(tokenInput ? tokenInput.value : "");
  const token = enteredToken || sanitizeGithubToken(localStorage.getItem("gh_token") || "");
  const status = document.getElementById("gh-test-status");

  // Corregir de inmediato los campos en la vista por si tenían URLs
  document.getElementById("gh-owner").value = owner;
  document.getElementById("gh-repo").value = repo;

  if (status) {
    status.className = "status-msg";
    status.style.display = "block";
    status.textContent = `Probando conexión con GitHub (${owner}/${repo})...`;
  }

  if (!token) {
    if (status) {
      status.className = "status-msg error";
      status.textContent = "⚠️ Ingresá tu Personal Access Token en el campo de arriba para probar la conexión.";
    }
    return;
  }

  try {
    const url = `https://api.github.com/repos/${owner}/${repo}/contents/${path}?ref=${branch}&t=${Date.now()}`;
    const res = await callGithubApi(url, { token });

    if (res.ok) {
      if (enteredToken) {
        localStorage.setItem("gh_token", enteredToken);
        updateGithubTokenIndicator();
      }
      status.className = "status-msg success";
      status.innerHTML = `✓ <strong>¡Conexión 100% exitosa con GitHub!</strong> El repositorio "${escapeHtml(owner)}/${escapeHtml(repo)}" y el token tienen permisos válidos.`;
    } else if (res.status === 404) {
      if (enteredToken) {
        localStorage.setItem("gh_token", enteredToken);
        updateGithubTokenIndicator();
      }
      status.className = "status-msg success";
      status.innerHTML = `✓ <strong>Conexión con el repositorio "${escapeHtml(owner)}/${escapeHtml(repo)}" correcta.</strong> El archivo ${escapeHtml(path)} será creado en el primer guardado.`;
    } else if (res.status === 401 || (res.data && res.data.message && res.data.message.includes("Bad credentials"))) {
      status.className = "status-msg error";
      status.innerHTML = `⚠️ <strong>Error 401 (Bad credentials):</strong> El token no fue aceptado por GitHub. Asegurate de que no haya vencido y tenga tildado el permiso <strong>repo</strong>.`;
    } else if (res.status === 403) {
      status.className = "status-msg error";
      status.textContent = `⚠️ Error 403: Permisos insuficientes o límite de peticiones de GitHub: ${res.data?.message || res.statusText}`;
    } else {
      const msg = res.data?.message || res.statusText || "Verificá el token y el nombre del repositorio.";
      status.className = "status-msg error";
      status.textContent = `Error (${res.status}): ${msg}`;
    }
  } catch (err) {
    if (status) {
      status.className = "status-msg error";
      status.textContent = "Error de conexión: " + (err.message || err);
    }
  }
}

// Convertir texto UTF-8 a Base64 de forma segura
function utf8ToBase64(str) {
  try {
    const bytes = new TextEncoder().encode(str);
    let binary = "";
    const len = bytes.byteLength;
    const chunk = 8192;
    for (let i = 0; i < len; i += chunk) {
      binary += String.fromCharCode.apply(null, bytes.subarray(i, Math.min(i + chunk, len)));
    }
    return window.btoa(binary);
  } catch (e) {
    return window.btoa(unescape(encodeURIComponent(str)));
  }
}

async function publishDirectlyToGithub() {
  const cfg = getGithubConfig();
  if (!cfg.owner || !cfg.repo || !cfg.token) {
    alert("⚠️ Para guardar y publicar los cambios en la tienda en línea, primero ingresá tu clave de conexión.\n\nPresioná Aceptar para configurarla.");
    openGithubModal();
    return;
  }

  const publishBtn = document.getElementById("btn-publish-github");
  const originalBtnText = publishBtn ? publishBtn.innerHTML : "";
  if (publishBtn) {
    publishBtn.disabled = true;
    publishBtn.innerHTML = "⏳ Guardando cambios...";
  }

  try {
    // 1. Revisar si hay imágenes pendientes de subir a fotos/
    let photosUploaded = 0;
    for (let i = 0; i < currentProducts.length; i++) {
      const p = currentProducts[i];
      let img = p.image ? String(p.image).trim() : "";

      if (img.startsWith("data:")) {
        const slug = (p.name || `producto-${p.id}`).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
        const cleanFilename = `${slug || `producto-${p.id}`}.jpg`;
        if (publishBtn) {
          publishBtn.innerHTML = `⏳ Subiendo foto (${cleanFilename})...`;
        }
        const upRes = await uploadSinglePhotoToGithub(cleanFilename, img, cfg);
        if (upRes.ok) {
          p.image = cleanFilename;
          if (Array.isArray(p.images)) {
            p.images = p.images.map(item => item === img ? cleanFilename : item);
          }
          photosUploaded++;
        }
      } else if (img && window.NISSA_IMAGE_CACHE && window.NISSA_IMAGE_CACHE[img] && window.NISSA_IMAGE_CACHE[img].startsWith("data:")) {
        const dataUrl = window.NISSA_IMAGE_CACHE[img];
        const cleanFilename = img.replace(/^(\.\/|\/)+/, "").replace(/^fotos\//, "");
        if (publishBtn) {
          publishBtn.innerHTML = `⏳ Guardando foto (${cleanFilename})...`;
        }
        const upRes = await uploadSinglePhotoToGithub(cleanFilename, dataUrl, cfg);
        if (upRes.ok) {
          photosUploaded++;
        }
      }
    }

    // 2. Guardar archivo products.js en el disco del servidor local si está disponible
    const newContent = generateProductsJsCode();
    saveProductsFileToServer(newContent);

    if (publishBtn) {
      publishBtn.innerHTML = "⏳ Guardando cambios...";
    }

    // 3. Obtener el SHA actual del archivo (si existe)
    const getUrl = `https://api.github.com/repos/${cfg.owner}/${cfg.repo}/contents/${cfg.path}?ref=${cfg.branch}&t=${Date.now()}`;
    let currentSha = null;
    const getRes = await callGithubApi(getUrl, { token: cfg.token });
    if (getRes.ok && getRes.data && getRes.data.sha) {
      currentSha = getRes.data.sha;
    }

    // 4. Guardar actualización mediante PUT
    const base64Content = utf8ToBase64(newContent);
    const putUrl = `https://api.github.com/repos/${cfg.owner}/${cfg.repo}/contents/${cfg.path}`;
    const payload = {
      message: `Actualización de catálogo NISSA (${currentProducts.length} productos) [Admin Panel]`,
      content: base64Content,
      branch: cfg.branch
    };
    if (currentSha) {
      payload.sha = currentSha;
    }

    let putRes = await callGithubApi(putUrl, {
      method: "PUT",
      token: cfg.token,
      body: payload
    });

    if (putRes.status === 409) {
      const freshGet = await callGithubApi(getUrl, { token: cfg.token });
      if (freshGet.ok && freshGet.data && freshGet.data.sha) {
        payload.sha = freshGet.data.sha;
        putRes = await callGithubApi(putUrl, {
          method: "PUT",
          token: cfg.token,
          body: payload
        });
      }
    }

    if (putRes.ok) {
      localStorage.removeItem("nissa_catalog_draft");
      checkDraftStatus();
      renderProductsList();

      const photoMsg = photosUploaded > 0 ? ` (${photosUploaded} foto(s) actualizada(s))` : "";
      showAlert(`✓ ¡Cambios guardados y publicados correctamente${photoMsg}! La tienda se actualizará en línea en unos instantes.`, true);
    } else {
      const msg = putRes.data?.message || putRes.statusText || "";
      if (putRes.status === 401 || msg.includes("Bad credentials")) {
        alert("⚠️ La clave de conexión expiró o no es válida. Por favor ingresala nuevamente en ⚙️ Conexión.");
        openGithubModal();
      } else {
        alert(`No se pudieron guardar los cambios (${putRes.status}): ${msg}`);
      }
    }

  } catch (err) {
    alert("Error de conexión al guardar cambios: " + (err.message || err));
  } finally {
    if (publishBtn) {
      publishBtn.disabled = false;
      publishBtn.innerHTML = originalBtnText;
    }
  }
}

// ========================================================
// 8. ALERTAS Y UTILIDADES
// ========================================================
let alertTimer = null;
function showAlert(msg, isHtml = false) {
  const el = document.getElementById("admin-alert");
  const txt = document.getElementById("admin-alert-text");
  if (!el || !txt) return;

  if (isHtml) {
    txt.innerHTML = msg;
  } else {
    txt.textContent = msg;
  }
  el.style.display = "flex";

  if (alertTimer) clearTimeout(alertTimer);
  alertTimer = setTimeout(() => {
    el.style.display = "none";
  }, 10000);
}

function closeAdminAlert() {
  const el = document.getElementById("admin-alert");
  if (el) el.style.display = "none";
}

function escapeHtml(str) {
  if (str === null || str === undefined) return "";
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

// ========================================================
// 9. GESTOR COMPLETO DEL PRESUPUESTADOR DE REPARACIONES
// ========================================================

function loadInitialCotizador() {
  if (typeof window.PRECIOS_WIDGET !== "undefined" && typeof window.PRECIOS_WIDGET === "object") {
    originalCotizadorBackup = JSON.parse(JSON.stringify(window.PRECIOS_WIDGET));
  }

  const draft = localStorage.getItem("nissa_cotizador_draft");
  if (draft) {
    try {
      const parsed = JSON.parse(draft);
      // Si el borrador previo contenía modelos agrupados con barra (/), descartarlo para usar la nueva lista individualizada
      const hasOldSharedModels = Array.isArray(parsed?.celulares) && parsed.celulares.some(b => 
        (b.brand === "Samsung" || b.brand === "Motorola") && (b.models || []).some(m => m.name && m.name.includes(" / "))
      );
      if (hasOldSharedModels) {
        localStorage.removeItem("nissa_cotizador_draft");
      } else if (parsed && typeof parsed === "object" && Array.isArray(parsed?.celulares) && parsed.celulares.length > 0) {
        currentCotizador = parsed;
        ensureWarrantyDefaults(currentCotizador);
        return;
      }
    } catch (e) {
      console.error("Error al cargar borrador de cotizador:", e);
    }
  }

  if (originalCotizadorBackup && originalCotizadorBackup.celulares && originalCotizadorBackup.celulares.length > 0) {
    currentCotizador = JSON.parse(JSON.stringify(originalCotizadorBackup));
  } else if (typeof window.PRECIOS_WIDGET !== "undefined" && window.PRECIOS_WIDGET.celulares) {
    currentCotizador = JSON.parse(JSON.stringify(window.PRECIOS_WIDGET));
    originalCotizadorBackup = JSON.parse(JSON.stringify(window.PRECIOS_WIDGET));
  } else {
    currentCotizador = {
      whatsapp: "5491136620653",
      businessName: "NISSA",
      showTerms: true,
      termsText: "Los valores informados son de referencia y están sujetos a revisión técnica final en el local.",
      warrantyAdjustments: { basic: -20, estandar: 0, ultra: 30 },
      celulares: [],
      consolas: [],
      joysticks: [],
      computadoras: []
    };
  }
  ensureWarrantyDefaults(currentCotizador);
}

function ensureWarrantyDefaults(cot) {
  if (!cot || typeof cot !== "object") return;
  if (!cot.warrantyAdjustments || typeof cot.warrantyAdjustments !== "object") {
    cot.warrantyAdjustments = { basic: -20, estandar: 0, ultra: 30 };
  }
  if (!cot.warrantyLabels || typeof cot.warrantyLabels !== "object") {
    cot.warrantyLabels = {};
  }
  const defaults = {
    basic: { name: "Sin garantía", duracionText: "Sin cobertura de garantía" },
    estandar: { name: "Estándar", duracionText: "30 días de garantía" },
    ultra: { name: "Extendida", duracionText: "90 días de garantía" }
  };
  ["basic", "estandar", "ultra"].forEach(k => {
    if (!cot.warrantyLabels[k] || typeof cot.warrantyLabels[k] !== "object") {
      cot.warrantyLabels[k] = { ...defaults[k] };
    } else {
      if (!cot.warrantyLabels[k].name) cot.warrantyLabels[k].name = defaults[k].name;
      if (!cot.warrantyLabels[k].duracionText) cot.warrantyLabels[k].duracionText = defaults[k].duracionText;
    }
  });
}

function saveCotizadorDraft() {
  if (!currentCotizador) return;
  try {
    localStorage.setItem("nissa_cotizador_draft", JSON.stringify(currentCotizador));
  } catch (e) {
    console.warn("Error al guardar borrador de cotizador:", e);
  }
  if (typeof window !== "undefined") {
    window.PRECIOS_WIDGET = currentCotizador;
  }
  checkDraftStatus();
  updateCountsBadge();
}

function applyAndSaveCotizadorChanges() {
  saveCotizadorDraft();
  if (typeof window !== "undefined") {
    window.PRECIOS_WIDGET = currentCotizador;
  }
  renderCotizador();
  publishCotizadorDirectlyToGithub();
}

function debouncedAutoSaveCotizador() {
  if (autoSaveCotizadorTimeout) clearTimeout(autoSaveCotizadorTimeout);
  autoSaveCotizadorTimeout = setTimeout(() => {
    saveCotizadorDraft();
  }, 400);
}

function getCotizadorTotalRepairsCount() {
  if (!currentCotizador) return 0;
  let count = 0;
  if (Array.isArray(currentCotizador.celulares)) {
    currentCotizador.celulares.forEach(b => {
      if (Array.isArray(b.models)) {
        b.models.forEach(m => {
          if (Array.isArray(m.repairs)) count += m.repairs.length;
        });
      }
    });
  }
  if (Array.isArray(currentCotizador.consolas)) {
    currentCotizador.consolas.forEach(c => {
      if (Array.isArray(c.repairs)) count += c.repairs.length;
    });
  }
  if (Array.isArray(currentCotizador.joysticks)) {
    currentCotizador.joysticks.forEach(j => {
      if (Array.isArray(j.repairs)) count += j.repairs.length;
    });
  }
  if (Array.isArray(currentCotizador.computadoras)) {
    count += currentCotizador.computadoras.length;
  }
  return count;
}

function switchAdminSection(section) {
  activeAdminSection = section;
  const btnProducts = document.getElementById("btn-nav-products");
  const btnCotizador = document.getElementById("btn-nav-cotizador");
  const btnEstetica = document.getElementById("btn-nav-estetica");
  const btnPresupuestos = document.getElementById("btn-nav-presupuestos");
  const secProducts = document.getElementById("section-products");
  const secCotizador = document.getElementById("section-cotizador");
  const secEstetica = document.getElementById("section-estetica");
  const secPresupuestos = document.getElementById("section-presupuestos");

  if (btnProducts) btnProducts.classList.toggle("active", section === "products");
  if (btnCotizador) btnCotizador.classList.toggle("active", section === "cotizador");
  if (btnEstetica) btnEstetica.classList.toggle("active", section === "estetica");
  if (btnPresupuestos) btnPresupuestos.classList.toggle("active", section === "presupuestos");

  if (secProducts) secProducts.style.display = section === "products" ? "block" : "none";
  if (secCotizador) secCotizador.style.display = section === "cotizador" ? "block" : "none";
  if (secEstetica) secEstetica.style.display = section === "estetica" ? "block" : "none";
  if (secPresupuestos) secPresupuestos.style.display = section === "presupuestos" ? "block" : "none";

  if (section === "products") {
    renderProductsList();
  } else if (section === "cotizador") {
    renderCotizador();
  } else if (section === "estetica") {
    renderEstetica();
  } else if (section === "presupuestos") {
    loadInitialManualQuotes();
    renderPresupuestosSection();
  }
}

function switchCotizadorSubtab(subtab) {
  activeCotizadorCategory = subtab;
  const subtabs = ["celulares", "consolas", "joysticks", "computadoras", "garantias", "general"];
  subtabs.forEach(s => {
    const btn = document.getElementById(`subtab-${s}`);
    if (btn) {
      if (s === subtab) btn.classList.add("active");
      else btn.classList.remove("active");
    }
  });

  const brandPillsWrap = document.getElementById("cotizador-brand-pills-wrap");
  if (brandPillsWrap) {
    brandPillsWrap.style.display = subtab === "celulares" ? "flex" : "none";
  }

  renderCotizadorDynamicActions();
  renderCotizador();
}

function renderCotizadorDynamicActions() {
  const container = document.getElementById("cotizador-action-buttons");
  if (!container) return;

  if (activeCotizadorCategory === "celulares") {
    container.innerHTML = `
      <button type="button" class="btn btn-success btn-sm" onclick="openAddCelularModelModal()">
        ➕ Agregar Equipo / Modelo
      </button>
      <button type="button" class="btn btn-secondary btn-sm" onclick="openNewBrandModal()">
        ➕ Nueva Marca
      </button>
      <button type="button" class="btn btn-warning btn-sm" onclick="openMassAdjustModal()">
        ⚡ Ajuste Masivo (%)
      </button>
      <button type="button" class="btn btn-outline btn-sm" onclick="setAllCotizadorAccordions(false)" title="Contraer todos los modelos">
        ▴ Contraer todo
      </button>
      <button type="button" class="btn btn-danger-ghost btn-sm" onclick="deleteCelularBrand()" title="Eliminar marca actual">
        🗑️ Quitar Marca
      </button>
    `;
  } else if (activeCotizadorCategory === "consolas") {
    container.innerHTML = `
      <button type="button" class="btn btn-success btn-sm" onclick="openNewDeviceModal('consolas')">
        ➕ Nueva Consola
      </button>
      <button type="button" class="btn btn-warning btn-sm" onclick="openMassAdjustModal()">
        ⚡ Ajuste Masivo (%)
      </button>
      <button type="button" class="btn btn-outline btn-sm" onclick="setAllCotizadorAccordions(false)" title="Contraer todas las consolas">
        ▴ Contraer todo
      </button>
    `;
  } else if (activeCotizadorCategory === "joysticks") {
    container.innerHTML = `
      <button type="button" class="btn btn-success btn-sm" onclick="openNewDeviceModal('joysticks')">
        ➕ Nuevo Joystick
      </button>
      <button type="button" class="btn btn-warning btn-sm" onclick="openMassAdjustModal()">
        ⚡ Ajuste Masivo (%)
      </button>
      <button type="button" class="btn btn-outline btn-sm" onclick="setAllCotizadorAccordions(false)" title="Contraer todos los joysticks">
        ▴ Contraer todo
      </button>
    `;
  } else if (activeCotizadorCategory === "computadoras") {
    container.innerHTML = `
      <button type="button" class="btn btn-success btn-sm" onclick="openAddRepairModal('computadoras')">
        ➕ Nuevo Servicio PC
      </button>
    `;
  } else {
    container.innerHTML = "";
  }
}

function renderCotizador() {
  renderCotizadorDynamicActions();
  if (activeCotizadorCategory === "celulares") {
    renderBrandPills();
    renderCelularesSection();
  } else if (activeCotizadorCategory === "consolas") {
    renderConsolasSection();
  } else if (activeCotizadorCategory === "joysticks") {
    renderJoysticksSection();
  } else if (activeCotizadorCategory === "computadoras") {
    renderComputadorasSection();
  } else if (activeCotizadorCategory === "garantias") {
    renderGarantiasSettingsSection();
  } else if (activeCotizadorCategory === "general") {
    renderGeneralSettingsSection();
  }
}

// --------------------------------------------------------
// 9.1 CELULARES Y MODELOS
// --------------------------------------------------------
function renderBrandPills() {
  const container = document.getElementById("cotizador-brand-pills-wrap");
  if (!container || !currentCotizador || !currentCotizador.celulares) return;

  const brands = currentCotizador.celulares;
  if (brands.length === 0) {
    container.innerHTML = "<span style='font-size:13px; color:#64748b;'>No hay marcas cargadas. Presioná '➕ Nueva Marca' para comenzar.</span>";
    return;
  }

  let totalModels = 0;
  brands.forEach(b => {
    if (Array.isArray(b.models)) totalModels += b.models.length;
  });

  const isAll = activeCelularBrand === "todos";
  let html = `
    <button type="button" class="brand-pill ${isAll ? "active" : ""}" onclick="selectCelularBrand('todos')">
      <span>🌟 Todos los Equipos</span>
      <span class="brand-pill-count">${totalModels}</span>
    </button>
  `;

  html += brands.map(b => {
    const isActive = !isAll && b.brand.toLowerCase() === activeCelularBrand.toLowerCase();
    const count = (b.models || []).length;
    let icon = "📱";
    if (b.brand.toLowerCase().includes("apple") || b.brand.toLowerCase().includes("iphone")) icon = "🍏";
    else if (b.brand.toLowerCase().includes("samsung")) icon = "📱";
    else if (b.brand.toLowerCase().includes("motorola")) icon = "⚡";
    else if (b.brand.toLowerCase().includes("xiaomi")) icon = "🟠";

    return `
      <button type="button" class="brand-pill ${isActive ? "active" : ""}" onclick="selectCelularBrand('${escapeHtml(b.brand)}')">
        <span>${icon} ${escapeHtml(b.brand)}</span>
        <span class="brand-pill-count">${count}</span>
      </button>
    `;
  }).join("");

  container.innerHTML = html;
}

function selectCelularBrand(brandName) {
  activeCelularBrand = brandName;
  renderBrandPills();
  renderCelularesSection();
}

function getAdminWarrantyAdjustments() {
  const custom = (currentCotizador && currentCotizador.warrantyAdjustments) || {};
  const toNum = (v, def) => {
    const n = Number(v);
    return isNaN(n) ? def : n;
  };
  return {
    basic: toNum(custom.basic, -20),
    estandar: toNum(custom.estandar, 0),
    ultra: toNum(custom.ultra, 30)
  };
}

function getAdminWarrantyLabels() {
  const custom = (currentCotizador && currentCotizador.warrantyLabels) || {};
  return {
    basic: {
      name: (custom.basic && custom.basic.name) ? custom.basic.name : "Sin garantía",
      duracionText: (custom.basic && custom.basic.duracionText) ? custom.basic.duracionText : "Sin cobertura de garantía"
    },
    estandar: {
      name: (custom.estandar && custom.estandar.name) ? custom.estandar.name : "Estándar",
      duracionText: (custom.estandar && custom.estandar.duracionText) ? custom.estandar.duracionText : "30 días de garantía"
    },
    ultra: {
      name: (custom.ultra && custom.ultra.name) ? custom.ultra.name : "Extendida",
      duracionText: (custom.ultra && custom.ultra.duracionText) ? custom.ultra.duracionText : "90 días de garantía",
      giftText: (custom.ultra && custom.ultra.giftText) ? custom.ultra.giftText : ""
    }
  };
}

function getAdminTierDiscount(rep, warrantyKey) {
  if (!rep || typeof rep !== "object") return 0;
  const field = warrantyKey === "basic" ? "discountBasic" : (warrantyKey === "ultra" ? "discountUltra" : "discountEstandar");
  const specific = rep[field];
  if (specific !== undefined && specific !== null && String(specific).trim() !== "") {
    const n = Number(specific);
    return (!isNaN(n) && n > 0) ? Math.min(95, n) : 0;
  }
  const fallback = Number(rep.discountPercent);
  return (!isNaN(fallback) && fallback > 0) ? Math.min(95, fallback) : 0;
}

function parseAdminPriceMeta(rawPrice) {
  if (rawPrice === undefined || rawPrice === null) return { valid: false, isUsd: false, num: NaN, str: "" };
  const str = String(rawPrice).trim();
  const lower = str.toLowerCase();
  if (!str || lower.includes("consultar") || lower.includes("no realizamos") || lower === "no") {
    return { valid: false, isUsd: false, num: NaN, str };
  }
  if (lower.includes("usd")) {
    const num = parseFloat(str.replace(/[^0-9.,]/g, "").replace(",", "."));
    return { valid: !isNaN(num) && num > 0, isUsd: true, num, str };
  }
  const num = Number(str.replace(/\$/g, "").replace(/\./g, "").replace(/,/g, "").trim());
  return { valid: !isNaN(num) && num > 0, isUsd: false, num, str };
}

function normalizeAdminPriceInput(val) {
  const trimmed = String(val ?? "").trim();
  if (!trimmed) return "";
  const lower = trimmed.toLowerCase();
  const num = Number(trimmed.replace(/\$/g, "").replace(/\./g, "").trim());
  if (!isNaN(num) && !lower.includes("usd") && !lower.includes("consultar") && !lower.includes("no")) {
    return num;
  }
  return trimmed;
}

function computeAdminDisplayPrice(rep, warrantyKey) {
  const adj = getAdminWarrantyAdjustments();
  let baseRaw = rep?.price;
  let pct = 0;

  if (warrantyKey === "basic") {
    if (rep?.priceBasic !== undefined && rep?.priceBasic !== null && String(rep.priceBasic).trim() !== "") {
      baseRaw = rep.priceBasic;
    } else {
      pct = adj.basic;
    }
  } else if (warrantyKey === "ultra") {
    if (rep?.priceUltra !== undefined && rep?.priceUltra !== null && String(rep.priceUltra).trim() !== "") {
      baseRaw = rep.priceUltra;
    } else {
      pct = adj.ultra;
    }
  } else {
    pct = adj.estandar;
  }

  const meta = parseAdminPriceMeta(baseRaw);
  if (!meta.valid) {
    return { text: meta.str || "Consultar", numeric: NaN, isUsd: false };
  }

  let val = Math.round(meta.num * Math.max(0, 1 + pct / 100));
  const disc = getAdminTierDiscount(rep, warrantyKey);
  if (disc > 0) {
    val = Math.round(val * Math.max(0, 1 - disc / 100));
  }

  return {
    text: meta.isUsd ? `${val} USD` : `$${val.toLocaleString("es-AR")}`,
    numeric: val,
    isUsd: meta.isUsd
  };
}

function formatAdminWarrantyBreakdown(repairOrRaw) {
  const rep = (repairOrRaw && typeof repairOrRaw === "object") ? repairOrRaw : { price: repairOrRaw };
  const baseMeta = parseAdminPriceMeta(rep.price);
  const hasAnyManual = (rep.priceBasic !== undefined && String(rep.priceBasic).trim() !== "") ||
                       (rep.priceUltra !== undefined && String(rep.priceUltra).trim() !== "");

  if (!baseMeta.valid && !hasAnyManual) {
    return '<span class="w-pill w-muted">Sin cálculo automático</span>';
  }

  const lbls = getAdminWarrantyLabels();
  const dSin = computeAdminDisplayPrice(rep, "basic");
  const d30 = computeAdminDisplayPrice(rep, "estandar");
  const d90 = computeAdminDisplayPrice(rep, "ultra");
  const db = getAdminTierDiscount(rep, "basic");
  const de = getAdminTierDiscount(rep, "estandar");
  const du = getAdminTierDiscount(rep, "ultra");
  const tSin = (rep.timeBasic && String(rep.timeBasic).trim()) || lbls.basic.name;
  const t30 = (rep.timeEstandar && String(rep.timeEstandar).trim()) || lbls.estandar.duracionText;
  const t90 = (rep.timeUltra && String(rep.timeUltra).trim()) || lbls.ultra.duracionText;
  const gift = (rep.giftTextUltra && String(rep.giftTextUltra).trim()) || "";

  return `
    <span class="w-pill w-none" title="${escapeHtml(tSin)}">⚡ ${escapeHtml(tSin)}: <strong>${escapeHtml(dSin.text)}</strong>${db > 0 ? ` (-${db}%)` : ""}</span>
    <span class="w-pill w-std" title="${escapeHtml(t30)}">🛡️ ${escapeHtml(t30)}: <strong>${escapeHtml(d30.text)}</strong>${de > 0 ? ` (-${de}%)` : ""}</span>
    <span class="w-pill w-ext" title="${escapeHtml(t90)}">👑 ${escapeHtml(t90)}: <strong>${escapeHtml(d90.text)}</strong>${du > 0 ? ` (-${du}%)` : ""}</span>
    ${gift ? `<span class="w-pill w-muted" title="Texto 3.ª garantía">${escapeHtml(gift)}</span>` : ""}
  `;
}

function getRepairTargetObject(targetType, idx1, idx2, idx3) {
  if (!currentCotizador) return null;
  if (targetType === "celulares") {
    return currentCotizador.celulares?.[idx1]?.models?.[idx2]?.repairs?.[idx3] || null;
  } else if (targetType === "consolas") {
    return currentCotizador.consolas?.[idx1]?.repairs?.[idx3] || null;
  } else if (targetType === "joysticks") {
    return currentCotizador.joysticks?.[idx1]?.repairs?.[idx3] || null;
  } else if (targetType === "computadoras") {
    return currentCotizador.computadoras?.[idx1] || null;
  }
  return null;
}

function renderRepairPriceEditorHtml(targetType, idx1, idx2, idx3, r) {
  const adj = getAdminWarrantyAdjustments();
  const lbls = getAdminWarrantyLabels();
  const baseMeta = parseAdminPriceMeta(r.price);
  const autoBasicPh = baseMeta.valid
    ? (baseMeta.isUsd ? `Auto: ${Math.round(baseMeta.num * Math.max(0, 1 + adj.basic / 100))} USD` : `Auto: $${Math.round(baseMeta.num * Math.max(0, 1 + adj.basic / 100)).toLocaleString("es-AR")}`)
    : "Auto / Opcional";
  const autoUltraPh = baseMeta.valid
    ? (baseMeta.isUsd ? `Auto: ${Math.round(baseMeta.num * Math.max(0, 1 + adj.ultra / 100))} USD` : `Auto: $${Math.round(baseMeta.num * Math.max(0, 1 + adj.ultra / 100)).toLocaleString("es-AR")}`)
    : "Auto / Opcional";

  const valBasic = r.priceBasic !== undefined && r.priceBasic !== null ? r.priceBasic : "";
  const valStd = r.price !== undefined && r.price !== null ? r.price : "";
  const valUltra = r.priceUltra !== undefined && r.priceUltra !== null ? r.priceUltra : "";

  const valTimeBasic = r.timeBasic !== undefined && r.timeBasic !== null ? r.timeBasic : "";
  const valTimeStd = r.timeEstandar !== undefined && r.timeEstandar !== null ? r.timeEstandar : "";
  const valTimeUltra = r.timeUltra !== undefined && r.timeUltra !== null ? r.timeUltra : "";

  const dBasic = getAdminTierDiscount(r, "basic");
  const dStd = getAdminTierDiscount(r, "estandar");
  const dUltra = getAdminTierDiscount(r, "ultra");
  const valGiftUltra = r.giftTextUltra !== undefined && r.giftTextUltra !== null ? r.giftTextUltra : "";

  return `
    <div class="repair-prices-grid">
      <div class="repair-price-field">
        <label>⚡ ${escapeHtml(lbls.basic.name)}</label>
        <input type="text" class="repair-inline-input" data-field="priceBasic" value="${escapeHtml(valBasic)}"
          placeholder="${escapeHtml(autoBasicPh)}"
          onchange="updateRepairPriceAndDiscount('${targetType}', ${idx1}, ${idx2}, ${idx3}, 'priceBasic', this.value, this)"
          oninput="updateRepairPriceAndDiscount('${targetType}', ${idx1}, ${idx2}, ${idx3}, 'priceBasic', this.value, this)">
        <span class="repair-subinput-label">Tiempo:</span>
        <input type="text" class="repair-inline-input repair-time-input" data-field="timeBasic" value="${escapeHtml(valTimeBasic)}"
          placeholder="${escapeHtml(lbls.basic.duracionText)}"
          onchange="updateRepairPriceAndDiscount('${targetType}', ${idx1}, ${idx2}, ${idx3}, 'timeBasic', this.value, this)"
          oninput="updateRepairPriceAndDiscount('${targetType}', ${idx1}, ${idx2}, ${idx3}, 'timeBasic', this.value, this)">
        <div class="repair-tier-disc-wrap">
          <span class="repair-subinput-label" style="margin-top:0;">Desc. %</span>
          <input type="number" min="0" max="95" step="1" class="repair-inline-input repair-tier-disc-input" data-field="discountBasic"
            value="${dBasic > 0 ? dBasic : ""}" placeholder="0"
            onchange="updateRepairPriceAndDiscount('${targetType}', ${idx1}, ${idx2}, ${idx3}, 'discountBasic', this.value, this)"
            oninput="updateRepairPriceAndDiscount('${targetType}', ${idx1}, ${idx2}, ${idx3}, 'discountBasic', this.value, this)">
        </div>
      </div>

      <div class="repair-price-field">
        <label>🛡️ ${escapeHtml(lbls.estandar.name)}</label>
        <input type="text" class="repair-inline-input repair-price-input" data-field="price" value="${escapeHtml(valStd)}"
          placeholder="Ej: 80000"
          onchange="updateRepairPriceAndDiscount('${targetType}', ${idx1}, ${idx2}, ${idx3}, 'price', this.value, this)"
          oninput="updateRepairPriceAndDiscount('${targetType}', ${idx1}, ${idx2}, ${idx3}, 'price', this.value, this)">
        <span class="repair-subinput-label">Tiempo:</span>
        <input type="text" class="repair-inline-input repair-time-input" data-field="timeEstandar" value="${escapeHtml(valTimeStd)}"
          placeholder="${escapeHtml(lbls.estandar.duracionText)}"
          onchange="updateRepairPriceAndDiscount('${targetType}', ${idx1}, ${idx2}, ${idx3}, 'timeEstandar', this.value, this)"
          oninput="updateRepairPriceAndDiscount('${targetType}', ${idx1}, ${idx2}, ${idx3}, 'timeEstandar', this.value, this)">
        <div class="repair-tier-disc-wrap">
          <span class="repair-subinput-label" style="margin-top:0;">Desc. %</span>
          <input type="number" min="0" max="95" step="1" class="repair-inline-input repair-tier-disc-input" data-field="discountEstandar"
            value="${dStd > 0 ? dStd : ""}" placeholder="0"
            onchange="updateRepairPriceAndDiscount('${targetType}', ${idx1}, ${idx2}, ${idx3}, 'discountEstandar', this.value, this)"
            oninput="updateRepairPriceAndDiscount('${targetType}', ${idx1}, ${idx2}, ${idx3}, 'discountEstandar', this.value, this)">
        </div>
      </div>

      <div class="repair-price-field">
        <label>👑 ${escapeHtml(lbls.ultra.name)}</label>
        <input type="text" class="repair-inline-input" data-field="priceUltra" value="${escapeHtml(valUltra)}"
          placeholder="${escapeHtml(autoUltraPh)}"
          onchange="updateRepairPriceAndDiscount('${targetType}', ${idx1}, ${idx2}, ${idx3}, 'priceUltra', this.value, this)"
          oninput="updateRepairPriceAndDiscount('${targetType}', ${idx1}, ${idx2}, ${idx3}, 'priceUltra', this.value, this)">
        <span class="repair-subinput-label">Tiempo:</span>
        <input type="text" class="repair-inline-input repair-time-input" data-field="timeUltra" value="${escapeHtml(valTimeUltra)}"
          placeholder="${escapeHtml(lbls.ultra.duracionText)}"
          onchange="updateRepairPriceAndDiscount('${targetType}', ${idx1}, ${idx2}, ${idx3}, 'timeUltra', this.value, this)"
          oninput="updateRepairPriceAndDiscount('${targetType}', ${idx1}, ${idx2}, ${idx3}, 'timeUltra', this.value, this)">
        <div class="repair-tier-disc-wrap">
          <span class="repair-subinput-label" style="margin-top:0;">Desc. %</span>
          <input type="number" min="0" max="95" step="1" class="repair-inline-input repair-tier-disc-input" data-field="discountUltra"
            value="${dUltra > 0 ? dUltra : ""}" placeholder="0"
            onchange="updateRepairPriceAndDiscount('${targetType}', ${idx1}, ${idx2}, ${idx3}, 'discountUltra', this.value, this)"
            oninput="updateRepairPriceAndDiscount('${targetType}', ${idx1}, ${idx2}, ${idx3}, 'discountUltra', this.value, this)">
        </div>
      </div>
    </div>
    <div class="repair-gift-row">
      <input type="text" class="repair-inline-input repair-gift-input" data-field="giftTextUltra"
        value="${escapeHtml(valGiftUltra)}" placeholder="Texto opcional para la 3.ª garantía..."
        onchange="updateRepairPriceAndDiscount('${targetType}', ${idx1}, ${idx2}, ${idx3}, 'giftTextUltra', this.value, this)"
        oninput="updateRepairPriceAndDiscount('${targetType}', ${idx1}, ${idx2}, ${idx3}, 'giftTextUltra', this.value, this)">
    </div>
    <div class="warranty-preview-line">${formatAdminWarrantyBreakdown(r)}</div>
  `;
}

function updateRepairPriceAndDiscount(targetType, idx1, idx2, idx3, field, val, inputEl) {
  const rep = getRepairTargetObject(targetType, idx1, idx2, idx3);
  if (!rep) return;

  if (field === "discountBasic" || field === "discountEstandar" || field === "discountUltra") {
    if (rep.discountPercent !== undefined) {
      const legacy = Number(rep.discountPercent);
      if (!isNaN(legacy) && legacy > 0) {
        ["discountBasic", "discountEstandar", "discountUltra"].forEach(k => {
          if (k !== field && rep[k] === undefined) rep[k] = Math.min(95, legacy);
        });
      }
      delete rep.discountPercent;
    }
    const n = Number(val);
    if (!val || isNaN(n) || n <= 0) {
      delete rep[field];
    } else {
      rep[field] = Math.min(95, Math.max(0, n));
    }
  } else if (field === "discountPercent") {
    const n = Number(val);
    if (!val || isNaN(n) || n <= 0) {
      delete rep.discountPercent;
    } else {
      rep.discountPercent = Math.min(95, Math.max(0, n));
    }
  } else if (field === "timeBasic" || field === "timeEstandar" || field === "timeUltra" || field === "giftTextUltra") {
    const rawStr = String(val ?? "");
    if (rawStr.trim() === "") {
      delete rep[field];
    } else {
      rep[field] = rawStr;
    }
  } else if (field === "priceBasic" || field === "priceUltra") {
    const normalized = normalizeAdminPriceInput(val);
    if (normalized === "") {
      delete rep[field];
    } else {
      rep[field] = normalized;
    }
  } else {
    rep.price = normalizeAdminPriceInput(val);
  }

  debouncedAutoSaveCotizador();

  if (inputEl) {
    const td = inputEl.closest("td");
    if (td) {
      const previewEl = td.querySelector(".warranty-preview-line");
      if (previewEl) {
        previewEl.innerHTML = formatAdminWarrantyBreakdown(rep);
      }
      if (field === "price") {
        const adj = getAdminWarrantyAdjustments();
        const baseMeta = parseAdminPriceMeta(rep.price);
        const basicInp = td.querySelector('input[data-field="priceBasic"]');
        const ultraInp = td.querySelector('input[data-field="priceUltra"]');
        if (basicInp) {
          basicInp.placeholder = baseMeta.valid
            ? (baseMeta.isUsd ? `Auto: ${Math.round(baseMeta.num * Math.max(0, 1 + adj.basic / 100))} USD` : `Auto: $${Math.round(baseMeta.num * Math.max(0, 1 + adj.basic / 100)).toLocaleString("es-AR")}`)
            : "Auto / Opcional";
        }
        if (ultraInp) {
          ultraInp.placeholder = baseMeta.valid
            ? (baseMeta.isUsd ? `Auto: ${Math.round(baseMeta.num * Math.max(0, 1 + adj.ultra / 100))} USD` : `Auto: $${Math.round(baseMeta.num * Math.max(0, 1 + adj.ultra / 100)).toLocaleString("es-AR")}`)
            : "Auto / Opcional";
        }
      }
    }
  }
}

function updateWarrantyPreviewCell(inputEl) {
  if (!inputEl) return;
  const td = inputEl.closest("td") || inputEl.parentElement;
  const previewEl = td ? td.querySelector(".warranty-preview-line") : null;
  if (previewEl) {
    previewEl.innerHTML = formatAdminWarrantyBreakdown(inputEl.value);
  }
}

function toggleModelAccordion(modelKey, cardEl) {
  if (!modelKey) return;
  const isCurrentlyExpanded = expandedCotizadorModels.has(modelKey);
  if (isCurrentlyExpanded) {
    expandedCotizadorModels.delete(modelKey);
  } else {
    expandedCotizadorModels.add(modelKey);
  }
  const el = cardEl || document.querySelector(`.model-accordion[data-accordion-key="${modelKey}"]`);
  if (el) {
    el.classList.toggle("is-collapsed", isCurrentlyExpanded);
  }
}

function setAllCotizadorAccordions(expand) {
  const cards = document.querySelectorAll("#cotizador-content-area .model-accordion");
  cards.forEach(card => {
    const key = card.getAttribute("data-accordion-key");
    if (!key) return;
    if (expand) {
      expandedCotizadorModels.add(key);
      card.classList.remove("is-collapsed");
    } else {
      expandedCotizadorModels.delete(key);
      card.classList.add("is-collapsed");
    }
  });
}

function renderCelularesSection() {
  const container = document.getElementById("cotizador-content-area");
  if (!container || !currentCotizador || !currentCotizador.celulares) return;

  // Recopilar todos los modelos según el filtro de marca activo
  let items = [];
  currentCotizador.celulares.forEach((b, bIdx) => {
    if (activeCelularBrand !== "todos" && b.brand.toLowerCase() !== activeCelularBrand.toLowerCase()) {
      return;
    }
    (b.models || []).forEach((m, mIdx) => {
      items.push({
        brand: b.brand,
        brandIndex: bIdx,
        model: m,
        modelIndex: mIdx
      });
    });
  });

  if (cotizadorSearchTerm) {
    const q = cotizadorSearchTerm.toLowerCase();
    items = items.filter(it => {
      const matchBrand = it.brand.toLowerCase().includes(q);
      const matchName = it.model.name && it.model.name.toLowerCase().includes(q);
      const matchRepair = it.model.repairs && it.model.repairs.some(r => 
        (r.name && r.name.toLowerCase().includes(q)) || 
        (r.note && r.note.toLowerCase().includes(q)) ||
        (String(r.price).toLowerCase().includes(q))
      );
      return matchBrand || matchName || matchRepair;
    });
  }

  if (items.length === 0) {
    container.innerHTML = `
      <div class="empty-state" style="background: #ffffff; border: 1px solid var(--border); border-radius: var(--radius-md); padding: 40px 20px;">
        <div class="empty-icon">📱</div>
        <h3>No se encontraron equipos</h3>
        <p>${cotizadorSearchTerm ? `No hay resultados para "${escapeHtml(cotizadorSearchTerm)}".` : "No hay modelos en esta marca o categoría."}</p>
        <button type="button" class="btn btn-primary" onclick="openAddCelularModelModal()">
          ➕ Agregar Nuevo Equipo / Modelo
        </button>
      </div>
    `;
    return;
  }

  container.innerHTML = items.map(item => {
    const bIdx = item.brandIndex;
    const mIdx = item.modelIndex;
    const model = item.model;
    const repairs = model.repairs || [];
    const accKey = `cel-${bIdx}-${mIdx}`;
    const isExpanded = expandedCotizadorModels.has(accKey);

    const rowsHtml = repairs.map((r, rIdx) => {
      return `
        <tr>
          <td style="width: 25%;">
            <input type="text" class="repair-inline-input" value="${escapeHtml(r.name)}" 
              placeholder="Nombre del servicio"
              onchange="updateCelularRepairName(${bIdx}, ${mIdx}, ${rIdx}, this.value)"
              oninput="debouncedAutoSaveCotizador()">
          </td>
          <td style="width: 43%;">
            ${renderRepairPriceEditorHtml('celulares', bIdx, mIdx, rIdx, r)}
          </td>
          <td style="width: 25%;">
            <input type="text" class="repair-inline-input" value="${escapeHtml(r.note || '')}" 
              placeholder="Aclaración, garantía o detalle..."
              onchange="updateCelularRepairNote(${bIdx}, ${mIdx}, ${rIdx}, this.value)"
              oninput="debouncedAutoSaveCotizador()">
          </td>
          <td style="width: 7%; text-align: center;">
            <button type="button" class="repair-del-btn" onclick="deleteCelularRepair(${bIdx}, ${mIdx}, ${rIdx})" title="Eliminar tarifa">
              ✕
            </button>
          </td>
        </tr>
      `;
    }).join("");

    return `
      <div class="model-card model-accordion ${isExpanded ? "" : "is-collapsed"}" id="card-model-${bIdx}-${mIdx}" data-accordion-key="${accKey}">
        <div class="model-card-header" onclick="toggleModelAccordion('${accKey}', this.closest('.model-card'))">
          <div class="model-title-wrap">
            <span class="model-accordion-chevron" aria-hidden="true">▸</span>
            <span class="model-brand-pill ${item.brand.toLowerCase()}">${escapeHtml(item.brand)}</span>
            <span class="model-name-text">${escapeHtml(model.name)}</span>
            <span class="model-count-pill">${repairs.length} reparaciones</span>
          </div>
          <div class="model-actions" onclick="event.stopPropagation()">
            <button type="button" class="btn btn-sm btn-outline" onclick="renameCelularModel(${bIdx}, ${mIdx})">
              ✏️ Renombrar
            </button>
            <button type="button" class="btn btn-sm btn-secondary" onclick="duplicateCelularModel(${bIdx}, ${mIdx})" title="Duplicar este equipo con todas sus tarifas">
              📑 Duplicar
            </button>
            <button type="button" class="btn btn-sm btn-success" onclick="expandedCotizadorModels.add('${accKey}'); openAddRepairModal('celulares', '${escapeHtml(item.brand)}', ${mIdx})">
              ➕ Reparación
            </button>
            <button type="button" class="btn btn-sm btn-danger-ghost" onclick="deleteCelularModel(${bIdx}, ${mIdx})" title="Quitar equipo">
              🗑️
            </button>
          </div>
        </div>

        <div class="table-responsive-wrap">
          <table class="model-repairs-table">
            <thead>
              <tr>
                <th>Reparación / Servicio</th>
                <th>Tarifa / Precio</th>
                <th>Aclaración / Garantía</th>
                <th style="text-align: center;">Borrar</th>
              </tr>
            </thead>
            <tbody>
              ${rowsHtml}
            </tbody>
          </table>
        </div>

        <div class="model-card-footer">
          <span class="quick-save-indicator">✓ Modificado en borrador</span>
          <button type="button" class="btn btn-sm btn-outline" onclick="expandedCotizadorModels.add('${accKey}'); openAddRepairModal('celulares', '${escapeHtml(item.brand)}', ${mIdx})">
            ➕ Agregar otra reparación a este modelo
          </button>
        </div>
      </div>
    `;
  }).join("");
}

function duplicateCelularModel(bIdx, mIdx) {
  const model = currentCotizador.celulares[bIdx]?.models[mIdx];
  if (!model) return;

  const newName = prompt(`Nombre para el nuevo equipo duplicado a partir de "${model.name}":`, `${model.name} (Copia)`);
  if (!newName || !newName.trim()) return;

  const clonedRepairs = JSON.parse(JSON.stringify(model.repairs || []));
  clonedRepairs.forEach(r => {
    r.id = `rep_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
  });

  const duplicatedModel = {
    name: newName.trim(),
    repairs: clonedRepairs
  };

  currentCotizador.celulares[bIdx].models.splice(mIdx + 1, 0, duplicatedModel);
  saveCotizadorDraft();
  renderBrandPills();
  renderCelularesSection();
  showAlert(`✓ Equipo "${duplicatedModel.name}" duplicado con éxito.`);
}

// Actualizaciones de celdas inline para Celulares
function updateCelularRepairPrice(bIdx, mIdx, rIdx, val) {
  if (!currentCotizador.celulares[bIdx] || !currentCotizador.celulares[bIdx].models[mIdx]) return;
  const rep = currentCotizador.celulares[bIdx].models[mIdx].repairs[rIdx];
  if (!rep) return;

  const trimmed = String(val).trim();
  // Si es un número puro, guardarlo como número
  const num = Number(trimmed.replace(/\$/g, "").replace(/\./g, "").trim());
  if (!isNaN(num) && trimmed !== "" && !trimmed.toLowerCase().includes("usd") && !trimmed.toLowerCase().includes("consultar") && !trimmed.toLowerCase().includes("no")) {
    rep.price = num;
  } else {
    rep.price = trimmed;
  }
  saveCotizadorDraft();
}

function updateCelularRepairNote(bIdx, mIdx, rIdx, val) {
  if (!currentCotizador.celulares[bIdx] || !currentCotizador.celulares[bIdx].models[mIdx]) return;
  const rep = currentCotizador.celulares[bIdx].models[mIdx].repairs[rIdx];
  if (rep) {
    rep.note = String(val).trim();
    saveCotizadorDraft();
  }
}

function updateCelularRepairName(bIdx, mIdx, rIdx, val) {
  if (!currentCotizador.celulares[bIdx] || !currentCotizador.celulares[bIdx].models[mIdx]) return;
  const rep = currentCotizador.celulares[bIdx].models[mIdx].repairs[rIdx];
  if (rep) {
    rep.name = String(val).trim();
    saveCotizadorDraft();
  }
}

function deleteCelularRepair(bIdx, mIdx, rIdx) {
  const model = currentCotizador.celulares[bIdx]?.models[mIdx];
  if (!model || !model.repairs[rIdx]) return;
  const repName = model.repairs[rIdx].name;

  if (confirm(`¿Eliminar la tarifa "${repName}" de ${model.name}?`)) {
    model.repairs.splice(rIdx, 1);
    saveCotizadorDraft();
    renderCelularesSection();
  }
}

function renameCelularModel(bIdx, mIdx) {
  const model = currentCotizador.celulares[bIdx]?.models[mIdx];
  if (!model) return;

  const newName = prompt(`Renombrar modelo "${model.name}":`, model.name);
  if (newName && newName.trim() && newName.trim() !== model.name) {
    model.name = newName.trim();
    saveCotizadorDraft();
    renderCelularesSection();
    showAlert(`✓ Modelo renombrado a "${model.name}".`);
  }
}

function deleteCelularModel(bIdx, mIdx) {
  const model = currentCotizador.celulares[bIdx]?.models[mIdx];
  if (!model) return;

  if (confirm(`¿Estás seguro de que deseás eliminar el modelo "${model.name}" con todas sus reparaciones?`)) {
    currentCotizador.celulares[bIdx].models.splice(mIdx, 1);
    saveCotizadorDraft();
    renderBrandPills();
    renderCelularesSection();
    showAlert(`✓ Modelo "${model.name}" eliminado del presupuestador.`);
  }
}

// --------------------------------------------------------
// 9.2 CONSOLAS
// --------------------------------------------------------
function renderConsolasSection() {
  const container = document.getElementById("cotizador-content-area");
  if (!container || !currentCotizador || !currentCotizador.consolas) return;

  let consolas = currentCotizador.consolas;
  if (cotizadorSearchTerm) {
    const q = cotizadorSearchTerm.toLowerCase();
    consolas = consolas.filter(c => {
      const matchName = c.name && c.name.toLowerCase().includes(q);
      const matchRep = c.repairs && c.repairs.some(r => r.name && r.name.toLowerCase().includes(q));
      return matchName || matchRep;
    });
  }

  if (consolas.length === 0) {
    container.innerHTML = `
      <div class="empty-state" style="background:#fff; border:1px solid var(--border); padding:40px 20px; border-radius:var(--radius-md);">
        <div class="empty-icon">🎮</div>
        <h3>No se encontraron consolas</h3>
        <p>Presioná "➕ Nueva Consola" para agregar una consola al presupuestador.</p>
        <button type="button" class="btn btn-primary" onclick="openNewDeviceModal('consolas')">
          ➕ Agregar Nueva Consola
        </button>
      </div>
    `;
    return;
  }

  container.innerHTML = consolas.map((c) => {
    const devIdx = currentCotizador.consolas.indexOf(c);
    const repairs = c.repairs || [];
    const accKey = `con-${devIdx}`;
    const isExpanded = expandedCotizadorModels.has(accKey);

    const rowsHtml = repairs.map((r, rIdx) => {
      return `
        <tr>
          <td style="width: 25%;">
            <input type="text" class="repair-inline-input" value="${escapeHtml(r.name)}" 
              placeholder="Servicio / Reparación"
              onchange="updateDeviceRepairName('consolas', ${devIdx}, ${rIdx}, this.value)"
              oninput="debouncedAutoSaveCotizador()">
          </td>
          <td style="width: 43%;">
            ${renderRepairPriceEditorHtml('consolas', devIdx, 0, rIdx, r)}
          </td>
          <td style="width: 25%;">
            <input type="text" class="repair-inline-input" value="${escapeHtml(r.note || '')}" 
              placeholder="Aclaración, garantía o descripción..."
              onchange="updateDeviceRepairNote('consolas', ${devIdx}, ${rIdx}, this.value)"
              oninput="debouncedAutoSaveCotizador()">
          </td>
          <td style="width: 7%; text-align: center;">
            <button type="button" class="repair-del-btn" onclick="deleteDeviceRepair('consolas', ${devIdx}, ${rIdx})" title="Eliminar servicio">
              ✕
            </button>
          </td>
        </tr>
      `;
    }).join("");

    return `
      <div class="model-card model-accordion ${isExpanded ? "" : "is-collapsed"}" data-accordion-key="${accKey}">
        <div class="model-card-header" onclick="toggleModelAccordion('${accKey}', this.closest('.model-card'))">
          <div class="model-title-wrap">
            <span class="model-accordion-chevron" aria-hidden="true">▸</span>
            <span class="model-name-text">🎮 ${escapeHtml(c.name)}</span>
            <span class="model-count-pill">${repairs.length} servicios</span>
          </div>
          <div class="model-actions" onclick="event.stopPropagation()">
            <button type="button" class="btn btn-sm btn-outline" onclick="renameDevice('consolas', ${devIdx})">
              ✏️ Renombrar
            </button>
            <button type="button" class="btn btn-sm btn-success" onclick="expandedCotizadorModels.add('${accKey}'); openAddRepairModal('consolas', null, null, '${escapeHtml(c.id)}')">
              ➕ Servicio
            </button>
            <button type="button" class="btn btn-sm btn-danger-ghost" onclick="deleteDevice('consolas', ${devIdx})" title="Eliminar consola">
              🗑️
            </button>
          </div>
        </div>

        <div class="table-responsive-wrap">
          <table class="model-repairs-table">
            <thead>
              <tr>
                <th>Servicio / Reparación</th>
                <th>Tarifa / Precio</th>
                <th>Detalle / Nota</th>
                <th style="text-align: center;">Borrar</th>
              </tr>
            </thead>
            <tbody>
              ${rowsHtml}
            </tbody>
          </table>
        </div>

        <div class="model-card-footer">
          <span class="quick-save-indicator">✓ Modificado en borrador</span>
          <button type="button" class="btn btn-sm btn-outline" onclick="expandedCotizadorModels.add('${accKey}'); openAddRepairModal('consolas', null, null, '${escapeHtml(c.id)}')">
            ➕ Agregar otro servicio a esta consola
          </button>
        </div>
      </div>
    `;
  }).join("");
}

// --------------------------------------------------------
// 9.3 JOYSTICKS
// --------------------------------------------------------
function renderJoysticksSection() {
  const container = document.getElementById("cotizador-content-area");
  if (!container || !currentCotizador || !currentCotizador.joysticks) return;

  let joysticks = currentCotizador.joysticks;
  if (cotizadorSearchTerm) {
    const q = cotizadorSearchTerm.toLowerCase();
    joysticks = joysticks.filter(j => {
      const matchName = j.name && j.name.toLowerCase().includes(q);
      const matchRep = j.repairs && j.repairs.some(r => r.name && r.name.toLowerCase().includes(q));
      return matchName || matchRep;
    });
  }

  if (joysticks.length === 0) {
    container.innerHTML = `
      <div class="empty-state" style="background:#fff; border:1px solid var(--border); padding:40px 20px; border-radius:var(--radius-md);">
        <div class="empty-icon">🕹️</div>
        <h3>No se encontraron mandos / joysticks</h3>
        <p>Presioná "➕ Nuevo Joystick" para agregar uno al presupuestador.</p>
        <button type="button" class="btn btn-primary" onclick="openNewDeviceModal('joysticks')">
          ➕ Agregar Nuevo Joystick
        </button>
      </div>
    `;
    return;
  }

  container.innerHTML = joysticks.map((j) => {
    const devIdx = currentCotizador.joysticks.indexOf(j);
    const repairs = j.repairs || [];
    const accKey = `joy-${devIdx}`;
    const isExpanded = expandedCotizadorModels.has(accKey);

    const rowsHtml = repairs.map((r, rIdx) => {
      return `
        <tr>
          <td style="width: 25%;">
            <input type="text" class="repair-inline-input" value="${escapeHtml(r.name)}" 
              placeholder="Servicio de Mando"
              onchange="updateDeviceRepairName('joysticks', ${devIdx}, ${rIdx}, this.value)"
              oninput="debouncedAutoSaveCotizador()">
          </td>
          <td style="width: 43%;">
            ${renderRepairPriceEditorHtml('joysticks', devIdx, 0, rIdx, r)}
          </td>
          <td style="width: 25%;">
            <input type="text" class="repair-inline-input" value="${escapeHtml(r.note || '')}" 
              placeholder="Garantía, repuesto o nota..."
              onchange="updateDeviceRepairNote('joysticks', ${devIdx}, ${rIdx}, this.value)"
              oninput="debouncedAutoSaveCotizador()">
          </td>
          <td style="width: 7%; text-align: center;">
            <button type="button" class="repair-del-btn" onclick="deleteDeviceRepair('joysticks', ${devIdx}, ${rIdx})" title="Eliminar servicio">
              ✕
            </button>
          </td>
        </tr>
      `;
    }).join("");

    return `
      <div class="model-card model-accordion ${isExpanded ? "" : "is-collapsed"}" data-accordion-key="${accKey}">
        <div class="model-card-header" onclick="toggleModelAccordion('${accKey}', this.closest('.model-card'))">
          <div class="model-title-wrap">
            <span class="model-accordion-chevron" aria-hidden="true">▸</span>
            <span class="model-name-text">🕹️ Mando ${escapeHtml(j.name)}</span>
            <span class="model-count-pill">${repairs.length} servicios</span>
          </div>
          <div class="model-actions" onclick="event.stopPropagation()">
            <button type="button" class="btn btn-sm btn-outline" onclick="renameDevice('joysticks', ${devIdx})">
              ✏️ Renombrar
            </button>
            <button type="button" class="btn btn-sm btn-success" onclick="expandedCotizadorModels.add('${accKey}'); openAddRepairModal('joysticks', null, null, '${escapeHtml(j.id)}')">
              ➕ Servicio
            </button>
            <button type="button" class="btn btn-sm btn-danger-ghost" onclick="deleteDevice('joysticks', ${devIdx})" title="Eliminar mando">
              🗑️
            </button>
          </div>
        </div>

        <div class="table-responsive-wrap">
          <table class="model-repairs-table">
            <thead>
              <tr>
                <th>Servicio de Joystick</th>
                <th>Tarifa / Precio</th>
                <th>Detalle / Nota</th>
                <th style="text-align: center;">Borrar</th>
              </tr>
            </thead>
            <tbody>
              ${rowsHtml}
            </tbody>
          </table>
        </div>

        <div class="model-card-footer">
          <span class="quick-save-indicator">✓ Modificado en borrador</span>
          <button type="button" class="btn btn-sm btn-outline" onclick="expandedCotizadorModels.add('${accKey}'); openAddRepairModal('joysticks', null, null, '${escapeHtml(j.id)}')">
            ➕ Agregar otro servicio a este mando
          </button>
        </div>
      </div>
    `;
  }).join("");
}

// --------------------------------------------------------
// 9.4 COMPUTADORAS & NOTEBOOKS
// --------------------------------------------------------
function renderComputadorasSection() {
  const container = document.getElementById("cotizador-content-area");
  if (!container || !currentCotizador || !currentCotizador.computadoras) return;

  let servicios = currentCotizador.computadoras;
  if (cotizadorSearchTerm) {
    const q = cotizadorSearchTerm.toLowerCase();
    servicios = servicios.filter(s => {
      const matchName = s.name && s.name.toLowerCase().includes(q);
      const matchNote = s.note && s.note.toLowerCase().includes(q);
      return matchName || matchNote;
    });
  }

  const rowsHtml = servicios.map((s) => {
    const realIdx = currentCotizador.computadoras.indexOf(s);
    return `
      <tr>
        <td style="width: 25%;">
          <input type="text" class="repair-inline-input" value="${escapeHtml(s.name)}" 
            placeholder="Nombre del servicio"
            onchange="updatePcRepairName(${realIdx}, this.value)"
            oninput="debouncedAutoSaveCotizador()">
        </td>
        <td style="width: 43%;">
          ${renderRepairPriceEditorHtml('computadoras', realIdx, 0, 0, s)}
        </td>
        <td style="width: 25%;">
          <input type="text" class="repair-inline-input" value="${escapeHtml(s.note || '')}" 
            placeholder="Descripción del servicio..."
            onchange="updatePcRepairNote(${realIdx}, this.value)"
            oninput="debouncedAutoSaveCotizador()">
        </td>
        <td style="width: 7%; text-align: center;">
          <button type="button" class="repair-del-btn" onclick="deletePcRepair(${realIdx})" title="Eliminar servicio">
            ✕
          </button>
        </td>
      </tr>
    `;
  }).join("");

  container.innerHTML = `
    <div class="model-card">
      <div class="model-card-header">
        <div class="model-title-wrap">
          <span class="model-name-text">💻 Servicios para Computadoras y Notebooks</span>
          <span class="model-count-pill">${servicios.length} servicios configurados</span>
        </div>
        <div class="model-actions">
          <button type="button" class="btn btn-sm btn-success" onclick="openAddRepairModal('computadoras')">
            ➕ Nuevo Servicio PC
          </button>
        </div>
      </div>

      <div class="table-responsive-wrap">
        <table class="model-repairs-table">
          <thead>
            <tr>
              <th>Servicio Informático</th>
              <th>Tarifa / Precio</th>
              <th>Descripción del Trabajo</th>
              <th style="text-align: center;">Borrar</th>
            </tr>
          </thead>
          <tbody>
            ${rowsHtml}
          </tbody>
        </table>
      </div>

      <div class="model-card-footer">
        <span class="quick-save-indicator">✓ Los cambios se guardan automáticamente</span>
        <button type="button" class="btn btn-sm btn-outline" onclick="openAddRepairModal('computadoras')">
          ➕ Agregar otro servicio informático
        </button>
      </div>
    </div>
  `;
}

function updatePcRepairPrice(idx, val) {
  if (!currentCotizador.computadoras || !currentCotizador.computadoras[idx]) return;
  const trimmed = String(val).trim();
  const num = Number(trimmed.replace(/\$/g, "").replace(/\./g, "").trim());
  if (!isNaN(num) && trimmed !== "" && !trimmed.toLowerCase().includes("usd") && !trimmed.toLowerCase().includes("consultar")) {
    currentCotizador.computadoras[idx].price = num;
  } else {
    currentCotizador.computadoras[idx].price = trimmed;
  }
  saveCotizadorDraft();
}

function updatePcRepairNote(idx, val) {
  if (!currentCotizador.computadoras || !currentCotizador.computadoras[idx]) return;
  currentCotizador.computadoras[idx].note = String(val).trim();
  saveCotizadorDraft();
}

function updatePcRepairName(idx, val) {
  if (!currentCotizador.computadoras || !currentCotizador.computadoras[idx]) return;
  currentCotizador.computadoras[idx].name = String(val).trim();
  saveCotizadorDraft();
}

function deletePcRepair(idx) {
  if (!currentCotizador.computadoras || !currentCotizador.computadoras[idx]) return;
  const s = currentCotizador.computadoras[idx];
  if (confirm(`¿Eliminar el servicio "${s.name}"?`)) {
    currentCotizador.computadoras.splice(idx, 1);
    saveCotizadorDraft();
    renderComputadorasSection();
  }
}

// Actualizaciones inline para Dispositivos (Consolas y Joysticks)
function updateDeviceRepairPrice(type, devIdx, rIdx, val) {
  const dev = currentCotizador[type]?.[devIdx];
  if (!dev || !dev.repairs[rIdx]) return;
  const trimmed = String(val).trim();
  const num = Number(trimmed.replace(/\$/g, "").replace(/\./g, "").trim());
  if (!isNaN(num) && trimmed !== "" && !trimmed.toLowerCase().includes("usd") && !trimmed.toLowerCase().includes("consultar")) {
    dev.repairs[rIdx].price = num;
  } else {
    dev.repairs[rIdx].price = trimmed;
  }
  saveCotizadorDraft();
}

function updateDeviceRepairNote(type, devIdx, rIdx, val) {
  const dev = currentCotizador[type]?.[devIdx];
  if (dev && dev.repairs[rIdx]) {
    dev.repairs[rIdx].note = String(val).trim();
    saveCotizadorDraft();
  }
}

function updateDeviceRepairName(type, devIdx, rIdx, val) {
  const dev = currentCotizador[type]?.[devIdx];
  if (dev && dev.repairs[rIdx]) {
    dev.repairs[rIdx].name = String(val).trim();
    saveCotizadorDraft();
  }
}

function deleteDeviceRepair(type, devIdx, rIdx) {
  const dev = currentCotizador[type]?.[devIdx];
  if (!dev || !dev.repairs[rIdx]) return;
  const rName = dev.repairs[rIdx].name;
  if (confirm(`¿Eliminar la tarifa "${rName}" de ${dev.name}?`)) {
    dev.repairs.splice(rIdx, 1);
    saveCotizadorDraft();
    if (type === "consolas") renderConsolasSection();
    else renderJoysticksSection();
  }
}

function renameDevice(type, devIdx) {
  const dev = currentCotizador[type]?.[devIdx];
  if (!dev) return;
  const newName = prompt(`Renombrar dispositivo "${dev.name}":`, dev.name);
  if (newName && newName.trim() && newName.trim() !== dev.name) {
    dev.name = newName.trim();
    saveCotizadorDraft();
    if (type === "consolas") renderConsolasSection();
    else renderJoysticksSection();
    showAlert(`✓ Dispositivo renombrado a "${dev.name}".`);
  }
}

function deleteDevice(type, devIdx) {
  const dev = currentCotizador[type]?.[devIdx];
  if (!dev) return;
  if (confirm(`¿Estás seguro de que deseás eliminar "${dev.name}" con todas sus reparaciones del presupuestador?`)) {
    currentCotizador[type].splice(devIdx, 1);
    saveCotizadorDraft();
    if (type === "consolas") renderConsolasSection();
    else renderJoysticksSection();
    showAlert(`✓ Dispositivo eliminado.`);
  }
}

// --------------------------------------------------------
// 9.5 CONFIGURACIÓN GENERAL Y TÉRMINOS
// --------------------------------------------------------
function describeWarrantyPctLabel(pct) {
  const n = Number(pct);
  if (isNaN(n) || n === 0) return "Precio base oficial (0%)";
  if (n < 0) return `Descuento del ${Math.abs(n)}%`;
  return `Recargo del +${n}%`;
}

function updateWarrantyPercentInput(key, val, previewId) {
  if (!currentCotizador) return;
  currentCotizador.warrantyAdjustments = getAdminWarrantyAdjustments();
  const n = Number(val);
  if (!isNaN(n)) {
    currentCotizador.warrantyAdjustments[key] = n;
    const prev = document.getElementById(previewId);
    if (prev) prev.textContent = describeWarrantyPctLabel(n);
    const exEl = document.getElementById("garantias-live-example");
    if (exEl) {
      const adj = currentCotizador.warrantyAdjustments;
      const calcEx = (p) => `$${Math.round(100000 * Math.max(0, 1 + p / 100)).toLocaleString("es-AR")}`;
      exEl.innerHTML = `Ejemplo sobre un arreglo de <strong>$100.000</strong>: ⚡ Sin garantía: <strong>${calcEx(adj.basic)}</strong> · 🛡️ 30 días: <strong>${calcEx(adj.estandar)}</strong> · 👑 90 días: <strong>${calcEx(adj.ultra)}</strong>`;
    }
    saveCotizadorDraft();
  }
}

function updateWarrantyLabelInput(tierKey, prop, val) {
  if (!currentCotizador) return;
  ensureWarrantyDefaults(currentCotizador);
  if (!currentCotizador.warrantyLabels[tierKey]) {
    currentCotizador.warrantyLabels[tierKey] = {};
  }
  const strVal = String(val ?? "");
  if (prop === "giftText" && strVal.trim() === "") {
    delete currentCotizador.warrantyLabels[tierKey].giftText;
  } else {
    currentCotizador.warrantyLabels[tierKey][prop] = strVal;
  }
  saveCotizadorDraft();
}

function renderGarantiasSettingsSection() {
  const container = document.getElementById("cotizador-content-area");
  if (!container || !currentCotizador) return;
  ensureWarrantyDefaults(currentCotizador);
  const adj = getAdminWarrantyAdjustments();
  const lbls = getAdminWarrantyLabels();
  const calcEx = (p) => `$${Math.round(100000 * Math.max(0, 1 + p / 100)).toLocaleString("es-AR")}`;

  container.innerHTML = `
    <div class="cotizador-settings-card">
      <h2 style="font-size:20px; font-weight:800; margin-bottom:8px;">🛡️ Garantías, Tiempos y Porcentajes</h2>
      <p class="settings-help" style="margin-bottom:18px;">Configurá por separado el nombre, el texto de tiempo de garantía y el porcentaje automático de cada opción (ej: <code>-20</code> resta 20%, <code>30</code> suma 30%). En cada reparación individual también podés personalizar el precio, el tiempo exacto, su propio % de descuento y un texto libre para la 3.ª opción.</p>

      <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(230px, 1fr)); gap:14px; margin-bottom:18px;">
        <div style="background:#f8fafc; border:1px solid #cbd5e1; border-radius:12px; padding:14px; display:flex; flex-direction:column; gap:8px;">
          <label style="font-size:13px; font-weight:800;">⚡ Opción 1 (Sin garantía)</label>
          <div>
            <small style="display:block; font-size:11px; font-weight:700; color:#475569; margin-bottom:3px;">Título de la opción:</small>
            <input type="text" id="gar-label-name-basic" class="repair-inline-input" value="${escapeHtml(lbls.basic.name)}" oninput="updateWarrantyLabelInput('basic', 'name', this.value)">
          </div>
          <div>
            <small style="display:block; font-size:11px; font-weight:700; color:#475569; margin-bottom:3px;">Texto de tiempo de garantía:</small>
            <input type="text" id="gar-label-dur-basic" class="repair-inline-input" value="${escapeHtml(lbls.basic.duracionText)}" placeholder="Ej: Sin cobertura de garantía" oninput="updateWarrantyLabelInput('basic', 'duracionText', this.value)">
          </div>
          <div>
            <small style="display:block; font-size:11px; font-weight:700; color:#475569; margin-bottom:3px;">Porcentaje automático (%):</small>
            <div style="display:flex; align-items:center; gap:8px;">
              <input type="number" id="gar-warranty-basic" step="1" min="-95" max="500" class="repair-inline-input" style="max-width:110px; font-weight:800; font-size:15px;" value="${adj.basic}" oninput="updateWarrantyPercentInput('basic', this.value, 'gar-preview-basic')">
              <span style="font-weight:800; color:#475569;">%</span>
            </div>
            <small id="gar-preview-basic" style="display:block; margin-top:6px; font-size:11.5px; font-weight:700; color:#0284c7;">${describeWarrantyPctLabel(adj.basic)}</small>
          </div>
        </div>

        <div style="background:#f8fafc; border:1px solid #cbd5e1; border-radius:12px; padding:14px; display:flex; flex-direction:column; gap:8px;">
          <label style="font-size:13px; font-weight:800;">🛡️ Opción 2 (30 días / Estándar)</label>
          <div>
            <small style="display:block; font-size:11px; font-weight:700; color:#475569; margin-bottom:3px;">Título de la opción:</small>
            <input type="text" id="gar-label-name-estandar" class="repair-inline-input" value="${escapeHtml(lbls.estandar.name)}" oninput="updateWarrantyLabelInput('estandar', 'name', this.value)">
          </div>
          <div>
            <small style="display:block; font-size:11px; font-weight:700; color:#475569; margin-bottom:3px;">Texto de tiempo de garantía:</small>
            <input type="text" id="gar-label-dur-estandar" class="repair-inline-input" value="${escapeHtml(lbls.estandar.duracionText)}" placeholder="Ej: 30 días de garantía" oninput="updateWarrantyLabelInput('estandar', 'duracionText', this.value)">
          </div>
          <div>
            <small style="display:block; font-size:11px; font-weight:700; color:#475569; margin-bottom:3px;">Porcentaje automático (%):</small>
            <div style="display:flex; align-items:center; gap:8px;">
              <input type="number" id="gar-warranty-estandar" step="1" min="-95" max="500" class="repair-inline-input" style="max-width:110px; font-weight:800; font-size:15px;" value="${adj.estandar}" oninput="updateWarrantyPercentInput('estandar', this.value, 'gar-preview-estandar')">
              <span style="font-weight:800; color:#475569;">%</span>
            </div>
            <small id="gar-preview-estandar" style="display:block; margin-top:6px; font-size:11.5px; font-weight:700; color:#0284c7;">${describeWarrantyPctLabel(adj.estandar)}</small>
          </div>
        </div>

        <div style="background:#f8fafc; border:1px solid #cbd5e1; border-radius:12px; padding:14px; display:flex; flex-direction:column; gap:8px;">
          <label style="font-size:13px; font-weight:800;">👑 Opción 3 (90 días / 3 meses)</label>
          <div>
            <small style="display:block; font-size:11px; font-weight:700; color:#475569; margin-bottom:3px;">Título de la opción:</small>
            <input type="text" id="gar-label-name-ultra" class="repair-inline-input" value="${escapeHtml(lbls.ultra.name)}" oninput="updateWarrantyLabelInput('ultra', 'name', this.value)">
          </div>
          <div>
            <small style="display:block; font-size:11px; font-weight:700; color:#475569; margin-bottom:3px;">Texto de tiempo de garantía:</small>
            <input type="text" id="gar-label-dur-ultra" class="repair-inline-input" value="${escapeHtml(lbls.ultra.duracionText)}" placeholder="Ej: 90 días de garantía" oninput="updateWarrantyLabelInput('ultra', 'duracionText', this.value)">
          </div>
          <div>
            <small style="display:block; font-size:11px; font-weight:700; color:#475569; margin-bottom:3px;">Porcentaje automático (%):</small>
            <div style="display:flex; align-items:center; gap:8px;">
              <input type="number" id="gar-warranty-ultra" step="1" min="-95" max="500" class="repair-inline-input" style="max-width:110px; font-weight:800; font-size:15px;" value="${adj.ultra}" oninput="updateWarrantyPercentInput('ultra', this.value, 'gar-preview-ultra')">
              <span style="font-weight:800; color:#475569;">%</span>
            </div>
            <small id="gar-preview-ultra" style="display:block; margin-top:6px; font-size:11.5px; font-weight:700; color:#0284c7;">${describeWarrantyPctLabel(adj.ultra)}</small>
          </div>
          <div>
            <small style="display:block; font-size:11px; font-weight:700; color:#475569; margin-bottom:3px;">Texto adicional general (opcional):</small>
            <input type="text" id="gar-label-gift-ultra" class="repair-inline-input" value="${escapeHtml(lbls.ultra.giftText || "")}" placeholder="Escribí un texto opcional..." oninput="updateWarrantyLabelInput('ultra', 'giftText', this.value)">
          </div>
        </div>
      </div>

      <div id="garantias-live-example" style="background:#eff6ff; border:1px solid #bfdbfe; color:#1e3a8a; border-radius:10px; padding:12px 14px; font-size:13px;">
        Ejemplo sobre un arreglo de <strong>$100.000</strong>: ⚡ Sin garantía: <strong>${calcEx(adj.basic)}</strong> · 🛡️ 30 días: <strong>${calcEx(adj.estandar)}</strong> · 👑 90 días: <strong>${calcEx(adj.ultra)}</strong>
      </div>
    </div>
  `;
}

function saveWarrantyAdjustmentsSettings() {
  ensureWarrantyDefaults(currentCotizador);
  const wb = document.getElementById("gar-warranty-basic");
  const we = document.getElementById("gar-warranty-estandar");
  const wu = document.getElementById("gar-warranty-ultra");
  const adj = getAdminWarrantyAdjustments();
  if (wb && !isNaN(Number(wb.value))) adj.basic = Number(wb.value);
  if (we && !isNaN(Number(we.value))) adj.estandar = Number(we.value);
  if (wu && !isNaN(Number(wu.value))) adj.ultra = Number(wu.value);
  currentCotizador.warrantyAdjustments = adj;

  ["basic", "estandar", "ultra"].forEach(k => {
    const nEl = document.getElementById(`gar-label-name-${k}`);
    const dEl = document.getElementById(`gar-label-dur-${k}`);
    if (nEl && nEl.value.trim()) currentCotizador.warrantyLabels[k].name = nEl.value.trim();
    if (dEl && dEl.value.trim()) currentCotizador.warrantyLabels[k].duracionText = dEl.value.trim();
  });
  const gEl = document.getElementById("gar-label-gift-ultra");
  if (gEl) {
    if (gEl.value.trim()) currentCotizador.warrantyLabels.ultra.giftText = gEl.value.trim();
    else delete currentCotizador.warrantyLabels.ultra.giftText;
  }

  saveCotizadorDraft();
}

function updateGeneralSettingField(field, val) {
  if (!currentCotizador) return;
  if (field === "showTerms") {
    currentCotizador.showTerms = Boolean(val);
  } else {
    currentCotizador[field] = String(val ?? "").trim();
  }
  saveCotizadorDraft();
}

function renderGeneralSettingsSection() {
  const container = document.getElementById("cotizador-content-area");
  if (!container || !currentCotizador) return;
  const adj = getAdminWarrantyAdjustments();

  container.innerHTML = `
    <div class="cotizador-settings-card">
      <h2 style="font-size:20px; font-weight:800; margin-bottom:18px;">⚙️ Ajustes Generales del Presupuestador</h2>
      
      <div class="settings-group" style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:14px; padding:16px; margin-bottom:20px;">
        <label style="display:block; font-size:14px; font-weight:800; margin-bottom:6px;">📊 Porcentajes de Garantía (Sumar o Restar %)</label>
        <p class="settings-help" style="margin-bottom:14px;">Usá valores <strong>negativos</strong> para hacer descuento (ej: <code>-20</code> resta 20%) o <strong>positivos</strong> para sumar recargo (ej: <code>30</code> suma 30%). Poné <code>0</code> para mantener el precio base.</p>
        <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(200px, 1fr)); gap:12px;">
          <div style="background:#fff; border:1px solid #cbd5e1; border-radius:10px; padding:12px;">
            <label for="set-warranty-basic" style="font-size:12.5px; font-weight:800; display:block; margin-bottom:6px;">⚡ Sin garantía (0 días)</label>
            <div style="display:flex; align-items:center; gap:6px;">
              <input type="number" id="set-warranty-basic" step="1" min="-95" max="500" class="repair-inline-input" style="max-width:110px;" value="${adj.basic}" oninput="updateWarrantyPercentInput('basic', this.value, 'preview-w-basic')">
              <span style="font-weight:800; color:#475569;">%</span>
            </div>
            <small id="preview-w-basic" style="display:block; margin-top:6px; font-size:11.5px; font-weight:700; color:#0284c7;">${describeWarrantyPctLabel(adj.basic)}</small>
          </div>

          <div style="background:#fff; border:1px solid #cbd5e1; border-radius:10px; padding:12px;">
            <label for="set-warranty-estandar" style="font-size:12.5px; font-weight:800; display:block; margin-bottom:6px;">🛡️ Garantía 30 días</label>
            <div style="display:flex; align-items:center; gap:6px;">
              <input type="number" id="set-warranty-estandar" step="1" min="-95" max="500" class="repair-inline-input" style="max-width:110px;" value="${adj.estandar}" oninput="updateWarrantyPercentInput('estandar', this.value, 'preview-w-estandar')">
              <span style="font-weight:800; color:#475569;">%</span>
            </div>
            <small id="preview-w-estandar" style="display:block; margin-top:6px; font-size:11.5px; font-weight:700; color:#0284c7;">${describeWarrantyPctLabel(adj.estandar)}</small>
          </div>

          <div style="background:#fff; border:1px solid #cbd5e1; border-radius:10px; padding:12px;">
            <label for="set-warranty-ultra" style="font-size:12.5px; font-weight:800; display:block; margin-bottom:6px;">👑 Garantía 90 días</label>
            <div style="display:flex; align-items:center; gap:6px;">
              <input type="number" id="set-warranty-ultra" step="1" min="-95" max="500" class="repair-inline-input" style="max-width:110px;" value="${adj.ultra}" oninput="updateWarrantyPercentInput('ultra', this.value, 'preview-w-ultra')">
              <span style="font-weight:800; color:#475569;">%</span>
            </div>
            <small id="preview-w-ultra" style="display:block; margin-top:6px; font-size:11.5px; font-weight:700; color:#0284c7;">${describeWarrantyPctLabel(adj.ultra)}</small>
          </div>
        </div>
      </div>

      <div class="settings-group">
        <label for="set-cot-whatsapp">Número de WhatsApp receptor:</label>
        <input type="text" id="set-cot-whatsapp" class="repair-inline-input" value="${escapeHtml(currentCotizador.whatsapp || '5491136620653')}" oninput="updateGeneralSettingField('whatsapp', this.value)">
        <p class="settings-help">Número con código de país y área sin espacios ni signos + (Ej: 5491136620653 para Argentina).</p>
      </div>

      <div class="settings-group">
        <label for="set-cot-business">Nombre Comercial:</label>
        <input type="text" id="set-cot-business" class="repair-inline-input" value="${escapeHtml(currentCotizador.businessName || 'NISSA')}" oninput="updateGeneralSettingField('businessName', this.value)">
        <p class="settings-help">Nombre que aparecerá en los encabezados y presupuestos generados.</p>
      </div>

      <div class="settings-group">
        <label class="checkbox-label">
          <input type="checkbox" id="set-cot-showterms" ${currentCotizador.showTerms ? "checked" : ""} onchange="updateGeneralSettingField('showTerms', this.checked)">
          <span>Mostrar términos y condiciones legales en el pie del cotizador</span>
        </label>
      </div>

      <div class="settings-group" style="margin-bottom:0;">
        <label for="set-cot-terms">Texto de Términos Legales y Póliza de Garantía:</label>
        <textarea id="set-cot-terms" class="repair-inline-input" style="min-height:100px; resize:vertical;" oninput="updateGeneralSettingField('termsText', this.value)">${escapeHtml(currentCotizador.termsText || "")}</textarea>
        <p class="settings-help">Aclaración visible para los clientes que solicitan presupuestos.</p>
      </div>
    </div>
  `;
}

function saveGeneralSettings() {
  const wa = document.getElementById("set-cot-whatsapp");
  const bn = document.getElementById("set-cot-business");
  const st = document.getElementById("set-cot-showterms");
  const tt = document.getElementById("set-cot-terms");
  const wb = document.getElementById("set-warranty-basic");
  const we = document.getElementById("set-warranty-estandar");
  const wu = document.getElementById("set-warranty-ultra");

  const adj = getAdminWarrantyAdjustments();
  if (wb && !isNaN(Number(wb.value))) adj.basic = Number(wb.value);
  if (we && !isNaN(Number(we.value))) adj.estandar = Number(we.value);
  if (wu && !isNaN(Number(wu.value))) adj.ultra = Number(wu.value);
  currentCotizador.warrantyAdjustments = adj;

  if (wa) currentCotizador.whatsapp = wa.value.trim();
  if (bn) currentCotizador.businessName = bn.value.trim();
  if (st) currentCotizador.showTerms = Boolean(st.checked);
  if (tt) currentCotizador.termsText = tt.value.trim();

  saveCotizadorDraft();
}

// --------------------------------------------------------
// 9.6 MODALES DE CREACIÓN Y EDICIÓN DEL PRESUPUESTADOR
// --------------------------------------------------------

// Modal Nueva Marca
function openNewBrandModal() {
  const modal = document.getElementById("modal-new-brand");
  const input = document.getElementById("new-brand-name");
  if (input) input.value = "";
  if (modal) modal.style.display = "flex";
}

function closeNewBrandModal() {
  const modal = document.getElementById("modal-new-brand");
  if (modal) modal.style.display = "none";
}

function handleCreateBrand(e) {
  if (e) e.preventDefault();
  const input = document.getElementById("new-brand-name");
  if (!input) return;
  const name = input.value.trim();
  if (!name) return;

  if (currentCotizador.celulares.some(b => b.brand.toLowerCase() === name.toLowerCase())) {
    alert("Ya existe una marca con ese nombre.");
    return;
  }

  currentCotizador.celulares.push({
    brand: name,
    models: []
  });

  activeCelularBrand = name;
  saveCotizadorDraft();
  closeNewBrandModal();
  renderBrandPills();
  renderCelularesSection();
  showAlert(`✓ Marca "${name}" agregada.`);
}

function deleteCelularBrand() {
  if (!currentCotizador.celulares || currentCotizador.celulares.length <= 1) {
    alert("Debe quedar al menos una marca en el cotizador.");
    return;
  }

  if (confirm(`¿Estás seguro de que deseás eliminar por completo la marca "${activeCelularBrand}" y TODOS sus modelos? Esta acción es irreversible.`)) {
    currentCotizador.celulares = currentCotizador.celulares.filter(b => b.brand.toLowerCase() !== activeCelularBrand.toLowerCase());
    activeCelularBrand = currentCotizador.celulares[0].brand;
    saveCotizadorDraft();
    renderBrandPills();
    renderCelularesSection();
    showAlert(`✓ Marca eliminada.`);
  }
}

// Modal Agregar Modelo Celular
function openAddCelularModelModal() {
  const modal = document.getElementById("modal-add-celular-model");
  const brandSelect = document.getElementById("new-model-brand");
  const nameInput = document.getElementById("new-model-name");
  const customBrandGroup = document.getElementById("custom-brand-group");
  const customBrandInput = document.getElementById("new-custom-brand-name");

  if (brandSelect && currentCotizador.celulares) {
    let opts = currentCotizador.celulares.map(b => `
      <option value="${escapeHtml(b.brand)}" ${b.brand.toLowerCase() === activeCelularBrand.toLowerCase() ? "selected" : ""}>
        ${escapeHtml(b.brand)}
      </option>
    `).join("");

    opts += `<option value="__new_brand__">➕ Crear otra marca nueva...</option>`;
    brandSelect.innerHTML = opts;
  }

  if (customBrandGroup) customBrandGroup.style.display = "none";
  if (customBrandInput) customBrandInput.value = "";
  if (nameInput) nameInput.value = "";
  if (modal) modal.style.display = "flex";
}

function toggleCustomBrandInput(val) {
  const customGroup = document.getElementById("custom-brand-group");
  const customInput = document.getElementById("new-custom-brand-name");
  if (customGroup) {
    customGroup.style.display = val === "__new_brand__" ? "block" : "none";
    if (val === "__new_brand__" && customInput) {
      setTimeout(() => customInput.focus(), 50);
    }
  }
}

function closeAddCelularModelModal() {
  const modal = document.getElementById("modal-add-celular-model");
  if (modal) modal.style.display = "none";
}

function handleCreateCelularModel(e) {
  if (e) e.preventDefault();
  const brandSelect = document.getElementById("new-model-brand");
  const nameInput = document.getElementById("new-model-name");
  const customBrandInput = document.getElementById("new-custom-brand-name");
  const prefillCheck = document.getElementById("prefill-standard-repairs");

  if (!brandSelect || !nameInput) return;
  let brandName = brandSelect.value;
  if (brandName === "__new_brand__") {
    brandName = customBrandInput ? customBrandInput.value.trim() : "";
    if (!brandName) {
      alert("Por favor ingresá el nombre de la nueva marca.");
      return;
    }
  }

  const modelName = nameInput.value.trim();
  if (!modelName) return;

  // Si la marca no existe, crearla
  let brandObj = currentCotizador.celulares.find(b => b.brand.toLowerCase() === brandName.toLowerCase());
  if (!brandObj) {
    brandObj = { brand: brandName, models: [] };
    currentCotizador.celulares.push(brandObj);
  }

  if (brandObj.models.some(m => m.name.toLowerCase() === modelName.toLowerCase())) {
    alert(`El modelo "${modelName}" ya existe en ${brandName}.`);
    return;
  }

  const newModel = {
    name: modelName,
    repairs: []
  };

  if (prefillCheck && prefillCheck.checked) {
    const slug = modelName.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 8);
    newModel.repairs = [
      { id: `cel_${slug}_1`, name: "📱 Pantalla / Módulo", price: "Consultar", note: "Seleccioná la calidad deseada debajo" },
      { id: `cel_${slug}_2`, name: "🔋 Batería", price: "Consultar", note: "Condición al 100% con garantía oficial" },
      { id: `cel_${slug}_3`, name: "🔌 Pin de carga", price: "Consultar", note: "Reemplazo de conector y flex de carga" },
      { id: `cel_${slug}_4`, name: "📸 Cámara Selfie (Frontal)", price: "Consultar", note: "Módulo de cámara frontal" },
      { id: `cel_${slug}_5`, name: "📷 Cámara Principal (Trasera)", price: "Consultar", note: "Módulo de cámara trasera original" },
      { id: `cel_${slug}_6`, name: "📱 Tapa Trasera / Cristal", price: "Consultar", note: "Cambio de tapa o cristal trasero" },
      { id: `cel_${slug}_7`, name: "🔓 Desbloqueo (Cuenta Google / iCloud / PIN)", price: "NO REALIZAMOS", note: "NO REALIZAMOS ESTE SERVICIO" },
      { id: `cel_${slug}_8`, name: "📶 Liberación de Compañía / Banda", price: "NO REALIZAMOS", note: "NO REALIZAMOS ESTE SERVICIO" }
    ];
  }

  brandObj.models.push(newModel);
  saveCotizadorDraft();
  closeAddCelularModelModal();
  renderBrandPills();
  renderCelularesSection();
  showAlert(`✓ Equipo "${modelName}" (${brandName}) agregado con éxito.`);
}

// Modal Agregar Reparación
function openAddRepairModal(targetType, brandName = null, modelIdx = null, deviceId = null) {
  const modal = document.getElementById("modal-add-repair");
  const typeInput = document.getElementById("repair-target-type");
  const brandInput = document.getElementById("repair-target-brand");
  const modelIdxInput = document.getElementById("repair-target-model-idx");
  const deviceIdInput = document.getElementById("repair-target-device-id");
  const title = document.getElementById("modal-repair-title");
  const subtitle = document.getElementById("modal-repair-subtitle");

  if (!modal) return;
  typeInput.value = targetType;
  brandInput.value = brandName || "";
  modelIdxInput.value = modelIdx !== null ? modelIdx : "";
  deviceIdInput.value = deviceId || "";

  document.getElementById("new-repair-name").value = "";
  document.getElementById("new-repair-price").value = "";
  [
    "new-repair-price-basic",
    "new-repair-price-ultra",
    "new-repair-time-basic",
    "new-repair-time-estandar",
    "new-repair-time-ultra",
    "new-repair-discount-basic",
    "new-repair-discount-estandar",
    "new-repair-discount-ultra",
    "new-repair-gift-ultra"
  ].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.value = "";
  });
  document.getElementById("new-repair-note").value = "";

  if (targetType === "celulares") {
    const brandObj = currentCotizador.celulares.find(b => b.brand.toLowerCase() === brandName.toLowerCase());
    const modelObj = brandObj?.models[modelIdx];
    title.textContent = `➕ Nueva Reparación para ${modelObj ? modelObj.name : "Celular"}`;
    subtitle.textContent = `${brandName} · Agregá una tarifa específica a este modelo`;
  } else if (targetType === "consolas") {
    const dev = currentCotizador.consolas.find(c => c.id === deviceId);
    title.textContent = `➕ Nuevo Servicio para ${dev ? dev.name : "Consola"}`;
    subtitle.textContent = "Agregá un servicio o reparación a esta consola";
  } else if (targetType === "joysticks") {
    const dev = currentCotizador.joysticks.find(j => j.id === deviceId);
    title.textContent = `➕ Nuevo Servicio para ${dev ? dev.name : "Mando"}`;
    subtitle.textContent = "Agregá un servicio a este joystick";
  } else if (targetType === "computadoras") {
    title.textContent = "➕ Nuevo Servicio de Computadoras";
    subtitle.textContent = "Agregá un servicio informático al cotizador";
  }

  modal.style.display = "flex";
}

function closeAddRepairModal() {
  const modal = document.getElementById("modal-add-repair");
  if (modal) modal.style.display = "none";
}

function handleSaveNewRepair(e) {
  if (e) e.preventDefault();
  const type = document.getElementById("repair-target-type").value;
  const brandName = document.getElementById("repair-target-brand").value;
  const modelIdx = Number(document.getElementById("repair-target-model-idx").value);
  const deviceId = document.getElementById("repair-target-device-id").value;

  const name = document.getElementById("new-repair-name").value.trim();
  const rawPrice = document.getElementById("new-repair-price").value.trim();
  const rawBasic = (document.getElementById("new-repair-price-basic")?.value || "").trim();
  const rawUltra = (document.getElementById("new-repair-price-ultra")?.value || "").trim();
  const timeBasic = (document.getElementById("new-repair-time-basic")?.value || "").trim();
  const timeEstandar = (document.getElementById("new-repair-time-estandar")?.value || "").trim();
  const timeUltra = (document.getElementById("new-repair-time-ultra")?.value || "").trim();
  const discBasic = Number(document.getElementById("new-repair-discount-basic")?.value || 0);
  const discEstandar = Number(document.getElementById("new-repair-discount-estandar")?.value || 0);
  const discUltra = Number(document.getElementById("new-repair-discount-ultra")?.value || 0);
  const giftUltra = (document.getElementById("new-repair-gift-ultra")?.value || "").trim();
  const note = document.getElementById("new-repair-note").value.trim();

  if (!name || !rawPrice) return;

  const finalPrice = normalizeAdminPriceInput(rawPrice);

  const newId = `rep_${Date.now()}`;
  const repairObj = {
    id: newId,
    name: name,
    price: finalPrice,
    note: note
  };
  if (rawBasic !== "") repairObj.priceBasic = normalizeAdminPriceInput(rawBasic);
  if (rawUltra !== "") repairObj.priceUltra = normalizeAdminPriceInput(rawUltra);
  if (timeBasic !== "") repairObj.timeBasic = timeBasic;
  if (timeEstandar !== "") repairObj.timeEstandar = timeEstandar;
  if (timeUltra !== "") repairObj.timeUltra = timeUltra;
  if (!isNaN(discBasic) && discBasic > 0) repairObj.discountBasic = Math.min(95, discBasic);
  if (!isNaN(discEstandar) && discEstandar > 0) repairObj.discountEstandar = Math.min(95, discEstandar);
  if (!isNaN(discUltra) && discUltra > 0) repairObj.discountUltra = Math.min(95, discUltra);
  if (giftUltra !== "") repairObj.giftTextUltra = giftUltra;

  if (type === "celulares") {
    const brandObj = currentCotizador.celulares.find(b => b.brand.toLowerCase() === brandName.toLowerCase());
    if (brandObj && brandObj.models[modelIdx]) {
      brandObj.models[modelIdx].repairs.push(repairObj);
    }
    renderCelularesSection();
  } else if (type === "consolas") {
    const dev = currentCotizador.consolas.find(c => c.id === deviceId);
    if (dev) dev.repairs.push(repairObj);
    renderConsolasSection();
  } else if (type === "joysticks") {
    const dev = currentCotizador.joysticks.find(j => j.id === deviceId);
    if (dev) dev.repairs.push(repairObj);
    renderJoysticksSection();
  } else if (type === "computadoras") {
    currentCotizador.computadoras.push(repairObj);
    renderComputadorasSection();
  }

  saveCotizadorDraft();
  closeAddRepairModal();
  showAlert(`✓ Servicio "${name}" agregado.`);
}

// Modal Nuevo Dispositivo (Consola o Joystick)
function openNewDeviceModal(type) {
  const modal = document.getElementById("modal-new-device");
  const typeInput = document.getElementById("new-device-type");
  const nameInput = document.getElementById("new-device-name");
  const title = document.getElementById("modal-new-device-title");

  if (!modal) return;
  typeInput.value = type;
  if (nameInput) nameInput.value = "";

  if (type === "consolas") {
    title.textContent = "➕ Nueva Consola de Juegos";
    nameInput.placeholder = "Ej: Xbox Series X, Nintendo Switch OLED...";
  } else {
    title.textContent = "➕ Nuevo Joystick / Mando";
    nameInput.placeholder = "Ej: Xbox Wireless Controller, DualSense Edge...";
  }

  modal.style.display = "flex";
}

function closeNewDeviceModal() {
  const modal = document.getElementById("modal-new-device");
  if (modal) modal.style.display = "none";
}

function handleCreateDevice(e) {
  if (e) e.preventDefault();
  const type = document.getElementById("new-device-type").value;
  const nameInput = document.getElementById("new-device-name");
  if (!nameInput) return;
  const name = nameInput.value.trim();
  if (!name) return;

  const id = `${type}_${Date.now()}`;
  const newDev = {
    id: id,
    name: name,
    repairs: [
      { id: `${id}_1`, name: "Mantenimiento General y Cambio de Pasta Térmica", price: "Consultar", note: "Limpieza profunda y pasta de alta conductividad" }
    ]
  };

  currentCotizador[type].push(newDev);
  saveCotizadorDraft();
  closeNewDeviceModal();
  if (type === "consolas") renderConsolasSection();
  else renderJoysticksSection();
  showAlert(`✓ Dispositivo "${name}" agregado.`);
}

// Modal Ajuste Masivo (%)
function openMassAdjustModal() {
  const modal = document.getElementById("modal-mass-adjust");
  const scopeSelect = document.getElementById("mass-scope");
  if (scopeSelect) {
    scopeSelect.innerHTML = `
      <option value="current_brand">Marca actual (${escapeHtml(activeCelularBrand)})</option>
      <option value="all_celulares">Todos los celulares (todas las marcas)</option>
      <option value="consolas">Todas las consolas</option>
      <option value="joysticks">Todos los joysticks</option>
    `;
  }
  if (modal) modal.style.display = "flex";
}

function closeMassAdjustModal() {
  const modal = document.getElementById("modal-mass-adjust");
  if (modal) modal.style.display = "none";
}

function handleApplyMassAdjust(e) {
  if (e) e.preventDefault();
  const scope = document.getElementById("mass-scope").value;
  const filter = document.getElementById("mass-repair-filter").value;
  const target = document.getElementById("mass-price-target")?.value || "estandar";
  const op = document.getElementById("mass-operation").value;
  const val = Number(document.getElementById("mass-value").value);

  const isDiscountTarget = target.startsWith("discount_");
  if (isNaN(val) || (!isDiscountTarget && val <= 0) || (isDiscountTarget && val < 0)) {
    alert(isDiscountTarget ? "Ingresá un porcentaje de descuento válido (0 o mayor)." : "Por favor ingresá un valor mayor a cero.");
    return;
  }

  const applyOperation = (num) => {
    if (op === "percent_increase") return Math.round(num * (1 + val / 100));
    if (op === "percent_decrease") return Math.max(0, Math.round(num * (1 - val / 100)));
    if (op === "fixed_increase") return Math.round(num + val);
    if (op === "fixed_decrease") return Math.max(0, Math.round(num - val));
    return num;
  };

  let count = 0;
  const adj = getAdminWarrantyAdjustments();

  const applyToRepair = (r) => {
    if (filter !== "all") {
      const n = (r.name || "").toLowerCase();
      if (!n.includes(filter)) return;
    }

    if (isDiscountTarget) {
      delete r.discountPercent;
      const clamped = Math.min(95, val);
      const setDisc = (key) => {
        if (val <= 0) delete r[key];
        else r[key] = clamped;
      };
      if (target === "discount_field") {
        setDisc("discountBasic");
        setDisc("discountEstandar");
        setDisc("discountUltra");
      } else if (target === "discount_basic") {
        setDisc("discountBasic");
      } else if (target === "discount_estandar") {
        setDisc("discountEstandar");
      } else if (target === "discount_ultra") {
        setDisc("discountUltra");
      }
      count++;
      return;
    }

    const stdNumeric = (typeof r.price === "number" && !isNaN(r.price)) ? r.price : NaN;

    if (target === "estandar") {
      if (isNaN(stdNumeric)) return;
      r.price = applyOperation(stdNumeric);
      count++;
    } else if (target === "basic") {
      const curBasic = (typeof r.priceBasic === "number" && !isNaN(r.priceBasic))
        ? r.priceBasic
        : (!isNaN(stdNumeric) ? Math.round(stdNumeric * Math.max(0, 1 + adj.basic / 100)) : NaN);
      if (isNaN(curBasic)) return;
      r.priceBasic = applyOperation(curBasic);
      count++;
    } else if (target === "ultra") {
      const curUltra = (typeof r.priceUltra === "number" && !isNaN(r.priceUltra))
        ? r.priceUltra
        : (!isNaN(stdNumeric) ? Math.round(stdNumeric * Math.max(0, 1 + adj.ultra / 100)) : NaN);
      if (isNaN(curUltra)) return;
      r.priceUltra = applyOperation(curUltra);
      count++;
    } else if (target === "all_warranties") {
      let touched = false;
      if (!isNaN(stdNumeric)) {
        r.price = applyOperation(stdNumeric);
        touched = true;
      }
      if (typeof r.priceBasic === "number" && !isNaN(r.priceBasic)) {
        r.priceBasic = applyOperation(r.priceBasic);
        touched = true;
      }
      if (typeof r.priceUltra === "number" && !isNaN(r.priceUltra)) {
        r.priceUltra = applyOperation(r.priceUltra);
        touched = true;
      }
      if (touched) count++;
    }
  };

  if (scope === "current_brand") {
    const brand = currentCotizador.celulares.find(b => b.brand.toLowerCase() === activeCelularBrand.toLowerCase());
    if (brand && brand.models) {
      brand.models.forEach(m => (m.repairs || []).forEach(applyToRepair));
    }
  } else if (scope === "all_celulares") {
    currentCotizador.celulares.forEach(b => {
      (b.models || []).forEach(m => (m.repairs || []).forEach(applyToRepair));
    });
  } else if (scope === "consolas") {
    currentCotizador.consolas.forEach(c => (c.repairs || []).forEach(applyToRepair));
  } else if (scope === "joysticks") {
    currentCotizador.joysticks.forEach(j => (j.repairs || []).forEach(applyToRepair));
  }

  saveCotizadorDraft();
  closeMassAdjustModal();
  renderCotizador();
  showAlert(`🎉 Ajuste masivo aplicado: se actualizaron ${count} tarifas.`);
}

// Búsqueda del Cotizador
function handleCotizadorSearch(val) {
  cotizadorSearchTerm = (val || "").trim();
  const clearBtn = document.getElementById("clear-cotizador-search-btn");
  if (clearBtn) clearBtn.style.display = cotizadorSearchTerm ? "block" : "none";
  renderCotizador();
}

function clearCotizadorSearch() {
  const input = document.getElementById("cotizador-search-input");
  if (input) input.value = "";
  handleCotizadorSearch("");
}

// --------------------------------------------------------
// 9.7 GENERACIÓN DE ARCHIVO, DESCARGA Y GITHUB
// --------------------------------------------------------
function generateCotizadorJsCode() {
  const jsonStr = JSON.stringify(currentCotizador, null, 2);
  const dateStr = new Date().toLocaleString("es-AR");

  return `// ========================================================
// Tarifas y modelos exactos del presupuestador NISSA
// Generado automáticamente desde el Panel de Administración NISSA
// Fecha de actualización: ${dateStr}
// 100% Compatible con GitHub Pages (Costo $0)
// ========================================================

var PRECIOS_WIDGET = ${jsonStr};

if (typeof window !== "undefined") {
  window.PRECIOS_WIDGET = PRECIOS_WIDGET;
}
`;
}

function downloadCotizadorJs() {
  const code = generateCotizadorJsCode();
  const blob = new Blob([code], { type: "application/javascript;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "cotizador-data.js";
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);

  showAlert("✓ Archivo cotizador-data.js descargado.");
}

function openCotizadorCodeModal() {
  const modal = document.getElementById("modal-cotizador-code");
  const textarea = document.getElementById("cotizador-code-output");
  if (!modal || !textarea) return;

  textarea.value = generateCotizadorJsCode();
  modal.style.display = "flex";
}

function closeCotizadorCodeModal() {
  const modal = document.getElementById("modal-cotizador-code");
  if (modal) modal.style.display = "none";
}

function copyCotizadorGeneratedCode() {
  const code = generateCotizadorJsCode();
  if (navigator.clipboard && window.isSecureContext) {
    navigator.clipboard.writeText(code).then(() => {
      showAlert("✓ Código copiado al portapapeles.");
      closeCotizadorCodeModal();
    });
  } else {
    const textarea = document.getElementById("cotizador-code-output");
    if (textarea) {
      textarea.select();
      document.execCommand("copy");
      showAlert("✓ Código copiado al portapapeles.");
      closeCotizadorCodeModal();
    }
  }
}

async function publishCotizadorDirectlyToGithub() {
  const cfg = getGithubConfig();
  if (!cfg.owner || !cfg.repo || !cfg.token) {
    alert("⚠️ Para guardar y publicar los cambios en la tienda en línea, primero ingresá tu clave de conexión.\n\nPresioná Aceptar para configurarla.");
    openGithubModal();
    return;
  }

  const publishBtn = document.getElementById("btn-publish-cotizador-github");
  const originalText = publishBtn ? publishBtn.innerHTML : "";
  if (publishBtn) {
    publishBtn.disabled = true;
    publishBtn.innerHTML = "⏳ Guardando cambios...";
  }

  // Guardar archivo cotizador-data.js en el disco del servidor local si está disponible
  const newCode = generateCotizadorJsCode();
  saveCotizadorFileToServer(newCode);

  try {
    const path = "cotizador-data.js";
    const getUrl = `https://api.github.com/repos/${cfg.owner}/${cfg.repo}/contents/${path}?ref=${cfg.branch}&t=${Date.now()}`;
    let sha = null;
    const getRes = await callGithubApi(getUrl, { token: cfg.token });
    if (getRes.ok && getRes.data && getRes.data.sha) {
      sha = getRes.data.sha;
    }

    const payload = {
      message: `Actualización de tarifas del presupuestador (${new Date().toLocaleDateString("es-AR")})`,
      content: utf8ToBase64(newCode),
      branch: cfg.branch
    };
    if (sha) payload.sha = sha;

    const putUrl = `https://api.github.com/repos/${cfg.owner}/${cfg.repo}/contents/${path}`;
    let putRes = await callGithubApi(putUrl, {
      method: "PUT",
      token: cfg.token,
      body: payload
    });

    if (putRes.status === 409) {
      const freshGet = await callGithubApi(getUrl, { token: cfg.token });
      if (freshGet.ok && freshGet.data && freshGet.data.sha) {
        payload.sha = freshGet.data.sha;
        putRes = await callGithubApi(putUrl, {
          method: "PUT",
          token: cfg.token,
          body: payload
        });
      }
    }

    if (putRes.ok) {
      localStorage.removeItem("nissa_cotizador_draft");
      checkDraftStatus();
      showAlert("✓ ¡Tarifas del presupuestador guardadas y publicadas! La tienda se actualizará en línea en unos instantes.");
    } else {
      const msg = putRes.data?.message || putRes.statusText || "";
      if (putRes.status === 401 || msg.includes("Bad credentials")) {
        alert("⚠️ La clave de conexión expiró o no es válida. Por favor ingresala nuevamente en ⚙️ Conexión.");
        openGithubModal();
      } else {
        alert(`No se pudieron guardar los cambios (${putRes.status}): ${msg}`);
      }
    }
  } catch (err) {
    alert("Error de conexión al guardar cambios: " + (err.message || err));
  } finally {
    if (publishBtn) {
      publishBtn.disabled = false;
      publishBtn.innerHTML = originalText;
    }
  }
}

function resetToOriginalCotizador() {
  if (!confirm("¿Estás seguro de que deseás descartar todas las modificaciones no publicadas y volver a las tarifas originales del presupuestador?")) {
    return;
  }
  localStorage.removeItem("nissa_cotizador_draft");
  if (originalCotizadorBackup) {
    currentCotizador = JSON.parse(JSON.stringify(originalCotizadorBackup));
  }
  if (typeof window !== "undefined") {
    window.PRECIOS_WIDGET = currentCotizador;
  }
  checkDraftStatus();
  updateCountsBadge();
  renderCotizador();
  showAlert("✓ Se restauraron las tarifas originales del presupuestador.");
}

// ========================================================
// 10. GESTOR COMPLETO DE ESTÉTICA Y DISEÑO DE LA TIENDA
// ========================================================
function getDefaultSiteConfig() {
  return {
    brand: {
      pageTitle: "NISSA - Tienda Online y Servicio Técnico",
      metaDescription: "Tienda online de accesorios y tecnología NISSA con cotizador de reparaciones y calificaciones de Google.",
      headerLogo: "NISSA",
      footerBrand: "NISSA",
      footerSubtitle: "Tu tecnología en buenas manos. Servicio técnico y accesorios oficiales.",
      footerCopyright: "NISSA. Todos los derechos reservados.",
      whatsappNumber: "541136620653"
    },
    theme: {
      primaryColor: "#2563eb",
      accentColor: "#0ea5e9",
      bgColor: "#f8fafc",
      headerBg: "#ffffff",
      footerBg: "#0f172a",
      textColor: "#0f172a",
      bannerOverlayOpacity: ""
    },
    sectionOrder: [
      { id: "inicio", label: "Banner de Bienvenida", visible: true },
      { id: "cotizador", label: "Presupuestador", visible: true },
      { id: "productos", label: "Tienda Online", visible: true },
      { id: "informacion", label: "Información y Garantía", visible: true },
      { id: "resenas", label: "Reseñas de Google", visible: true }
    ],
    navTabs: [
      { id: "nav-cotizador", href: "#cotizador", label: "Presupuestar", visible: true, isTerms: false },
      { id: "nav-productos", href: "#productos", label: "Tienda", visible: true, isTerms: false },
      { id: "nav-informacion", href: "#informacion", label: "Información", visible: true, isTerms: false },
      { id: "nav-resenas", href: "#resenas", label: "Opiniones Google", visible: true, isTerms: false },
      { id: "nav-terminos", href: "/terminos-y-condiciones", label: "Términos y condiciones", visible: true, isTerms: true }
    ],
    banner: {
      image: "./banner-nissa.jpg",
      badge: "✦ BIENVENIDO A NISSA",
      title: "REPARAMOS TU EQUIPO",
      subtitle: "Servicio técnico profesional de celulares, consolas, mandos y notebooks con hasta 90 días de garantía de laboratorio.",
      primaryBtnText: "Cotizar reparación ahora ➔",
      primaryBtnHref: "#cotizador",
      primaryBtnVisible: true,
      secondaryBtnText: "Explorar tienda online",
      secondaryBtnHref: "#productos",
      secondaryBtnVisible: true
    },
    cotizadorSection: {
      badge: "⚡ SERVICIO TÉCNICO DE CONFIANZA",
      title: "COTIZÁ TU REPARACIÓN",
      subtitle: "Conocé el precio estimado de tu reparación en segundos y pedí tu turno.",
      step1Label: "1. ¿Qué equipo querés reparar?"
    },
    tiendaSection: {
      title: "Tienda Online",
      subtitle: "Precios por unidad y con descuento especial a partir de 3 unidades.",
      dividerTag: "CATÁLOGO",
      dividerTitle: "Explorá por categoría",
      searchPlaceholder: "Buscar productos en la tienda..."
    },
    infoSection: {
      tag: "INFORMACIÓN",
      title: "Todo lo que necesitás saber",
      cards: []
    },
    reviewsSection: {
      headerTag: "Calificaciones de NISSA.COM.AR",
      title: "Nuestros clientes nos recomiendan",
      subtitle: "Opiniones 100% verídicas que garantizan nuestro compromiso y servicio.",
      score: "5.0",
      scoreLabel: "Excelente",
      basedOnText: "reseñas de Google",
      items: []
    }
  };
}

function loadInitialSiteConfig() {
  const base = (typeof window.NISSA_SITE_CONFIG !== "undefined" && window.NISSA_SITE_CONFIG)
    ? JSON.parse(JSON.stringify(window.NISSA_SITE_CONFIG))
    : getDefaultSiteConfig();

  originalSiteConfigBackup = JSON.parse(JSON.stringify(base));

  const draft = localStorage.getItem("nissa_site_config_draft");
  if (draft) {
    try {
      const parsed = JSON.parse(draft);
      if (parsed && typeof parsed === "object" && parsed.brand && parsed.banner) {
        currentSiteConfig = parsed;
        return;
      }
    } catch (e) {
      console.warn("Error al leer borrador de estética:", e);
    }
  }
  currentSiteConfig = base;
}

function saveEsteticaDraft() {
  if (!currentSiteConfig) return;
  try {
    localStorage.setItem("nissa_site_config_draft", JSON.stringify(currentSiteConfig));
  } catch (e) {
    console.warn("No se pudo guardar borrador estético:", e);
  }
  if (typeof window !== "undefined") {
    window.NISSA_SITE_CONFIG = currentSiteConfig;
  }
  checkDraftStatus();
}

function switchEsteticaSubtab(subtab) {
  activeEsteticaSubtab = subtab;
  const tabs = ["orden", "banner", "textos", "info", "resenas", "colores"];
  tabs.forEach(t => {
    const btn = document.getElementById(`est-tab-${t}`);
    if (btn) btn.classList.toggle("active", t === subtab);
  });
  renderEstetica();
}

function setEsteticaField(path, value) {
  if (!currentSiteConfig) loadInitialSiteConfig();
  const keys = path.split(".");
  let target = currentSiteConfig;
  for (let i = 0; i < keys.length - 1; i++) {
    if (!target[keys[i]] || typeof target[keys[i]] !== "object") {
      target[keys[i]] = {};
    }
    target = target[keys[i]];
  }
  target[keys[keys.length - 1]] = value;
  saveEsteticaDraft();
}

function moveSectionOrder(index, dir) {
  if (!currentSiteConfig || !Array.isArray(currentSiteConfig.sectionOrder)) return;
  const target = index + dir;
  if (target < 0 || target >= currentSiteConfig.sectionOrder.length) return;
  const arr = currentSiteConfig.sectionOrder;
  const tmp = arr[index];
  arr[index] = arr[target];
  arr[target] = tmp;
  saveEsteticaDraft();
  renderEstetica();
}

function toggleSectionVisible(index, checked) {
  if (!currentSiteConfig || !currentSiteConfig.sectionOrder[index]) return;
  currentSiteConfig.sectionOrder[index].visible = Boolean(checked);
  saveEsteticaDraft();
}

function updateNavTabField(index, field, val) {
  if (!currentSiteConfig || !currentSiteConfig.navTabs[index]) return;
  currentSiteConfig.navTabs[index][field] = val;
  saveEsteticaDraft();
}

function moveNavTabOrder(index, dir) {
  if (!currentSiteConfig || !Array.isArray(currentSiteConfig.navTabs)) return;
  const target = index + dir;
  if (target < 0 || target >= currentSiteConfig.navTabs.length) return;
  const arr = currentSiteConfig.navTabs;
  const tmp = arr[index];
  arr[index] = arr[target];
  arr[target] = tmp;
  saveEsteticaDraft();
  renderEstetica();
}

function addCustomNavTab() {
  if (!currentSiteConfig) loadInitialSiteConfig();
  currentSiteConfig.navTabs = currentSiteConfig.navTabs || [];
  currentSiteConfig.navTabs.push({
    id: `nav-custom-${Date.now()}`,
    href: "#productos",
    label: "Nueva Pestaña",
    visible: true,
    isTerms: false
  });
  saveEsteticaDraft();
  renderEstetica();
}

function removeNavTab(index) {
  if (!currentSiteConfig || !Array.isArray(currentSiteConfig.navTabs)) return;
  if (currentSiteConfig.navTabs.length <= 1) {
    alert("Debe quedar al menos una pestaña en el menú.");
    return;
  }
  if (confirm(`¿Eliminar la pestaña "${currentSiteConfig.navTabs[index].label}" del menú?`)) {
    currentSiteConfig.navTabs.splice(index, 1);
    saveEsteticaDraft();
    renderEstetica();
  }
}

async function handleBannerImageUpload(input) {
  if (!input || !input.files || input.files.length === 0) return;
  const file = input.files[0];
  try {
    const processed = await processImageFile(file, 1400, 0.82);
    pendingBannerFileState = {
      dataUrl: processed.dataUrl,
      filename: `banner-${Date.now()}.jpg`
    };
    currentSiteConfig.banner.image = processed.dataUrl;
    saveEsteticaDraft();
    renderEstetica();
    showAlert(`✓ Imagen de banner cargada (${processed.width}×${processed.height}px, ${processed.sizeKb} KB). Presioná "💾 Guardar cambios" para aplicarla en la tienda.`);
  } catch (err) {
    alert("Error al cargar imagen de banner: " + (err.message || err));
  }
}

function updateBannerPreviewLive() {
  const b = currentSiteConfig?.banner || {};
  const badgeEl = document.getElementById("est-preview-badge");
  const titleEl = document.getElementById("est-preview-title");
  const subEl = document.getElementById("est-preview-subtitle");
  if (badgeEl) badgeEl.textContent = b.badge || "";
  if (titleEl) titleEl.textContent = b.title || "";
  if (subEl) subEl.textContent = b.subtitle || "";
}

function updateInfoCardField(index, field, val) {
  if (!currentSiteConfig?.infoSection?.cards?.[index]) return;
  currentSiteConfig.infoSection.cards[index][field] = val;
  saveEsteticaDraft();
}

function moveInfoCardOrder(index, dir) {
  const cards = currentSiteConfig?.infoSection?.cards;
  if (!Array.isArray(cards)) return;
  const target = index + dir;
  if (target < 0 || target >= cards.length) return;
  const tmp = cards[index];
  cards[index] = cards[target];
  cards[target] = tmp;
  saveEsteticaDraft();
  renderEstetica();
}

function addInfoCard() {
  if (!currentSiteConfig) loadInitialSiteConfig();
  currentSiteConfig.infoSection = currentSiteConfig.infoSection || { tag: "INFORMACIÓN", title: "Todo lo que necesitás saber", cards: [] };
  currentSiteConfig.infoSection.cards.push({
    icon: "✨",
    title: "Nuevo bloque informativo",
    text: "Escribí aquí la información que querés mostrar a tus clientes."
  });
  saveEsteticaDraft();
  renderEstetica();
}

function removeInfoCard(index) {
  const cards = currentSiteConfig?.infoSection?.cards;
  if (!Array.isArray(cards)) return;
  if (confirm(`¿Eliminar la tarjeta "${cards[index]?.title || ""}"?`)) {
    cards.splice(index, 1);
    saveEsteticaDraft();
    renderEstetica();
  }
}

function updateReviewField(index, field, val) {
  const rev = currentSiteConfig?.reviewsSection?.items?.[index];
  if (!rev) return;
  rev[field] = field === "stars" ? Number(val) || 5 : val;
  if (field === "author") {
    const parts = String(val || "").trim().split(/\s+/).filter(Boolean);
    if (parts.length >= 2) {
      rev.initials = (parts[0][0] + parts[1][0]).toUpperCase();
    } else if (parts.length === 1) {
      rev.initials = parts[0].substring(0, 2).toUpperCase();
    }
  }
  saveEsteticaDraft();
}

function moveReviewOrder(index, dir) {
  const items = currentSiteConfig?.reviewsSection?.items;
  if (!Array.isArray(items)) return;
  const target = index + dir;
  if (target < 0 || target >= items.length) return;
  const tmp = items[index];
  items[index] = items[target];
  items[target] = tmp;
  saveEsteticaDraft();
  renderEstetica();
}

function addReviewItem() {
  if (!currentSiteConfig) loadInitialSiteConfig();
  currentSiteConfig.reviewsSection = currentSiteConfig.reviewsSection || { items: [] };
  currentSiteConfig.reviewsSection.items = currentSiteConfig.reviewsSection.items || [];
  currentSiteConfig.reviewsSection.items.push({
    author: "Nuevo Cliente",
    initials: "NC",
    avatarBg: "#e0f2fe",
    avatarColor: "#0369a1",
    badge: "Cliente",
    date: "Hace unos días",
    stars: 5,
    text: "Excelente atención y servicio técnico."
  });
  saveEsteticaDraft();
  renderEstetica();
}

function removeReviewItem(index) {
  const items = currentSiteConfig?.reviewsSection?.items;
  if (!Array.isArray(items)) return;
  if (confirm(`¿Eliminar la reseña de "${items[index]?.author || "este cliente"}"?`)) {
    items.splice(index, 1);
    saveEsteticaDraft();
    renderEstetica();
  }
}

function updateThemeColorField(key, val, syncInputId) {
  setEsteticaField(`theme.${key}`, val);
  if (syncInputId) {
    const el = document.getElementById(syncInputId);
    if (el && el.value !== val) el.value = val;
  }
}

function resetDefaultThemeColors() {
  if (!currentSiteConfig) loadInitialSiteConfig();
  currentSiteConfig.theme = JSON.parse(JSON.stringify(getDefaultSiteConfig().theme));
  saveEsteticaDraft();
  renderEstetica();
  showAlert("✓ Colores restaurados a la paleta original.");
}

function renderEstetica() {
  const container = document.getElementById("estetica-content-area");
  if (!container) return;
  if (!currentSiteConfig) loadInitialSiteConfig();
  const cfg = currentSiteConfig;

  if (activeEsteticaSubtab === "orden") {
    const sections = Array.isArray(cfg.sectionOrder) ? cfg.sectionOrder : [];
    const navTabs = Array.isArray(cfg.navTabs) ? cfg.navTabs : [];
    const brand = cfg.brand || {};

    container.innerHTML = `
      <div class="estetica-card">
        <div class="estetica-card-header">
          <div>
            <h3>🏷️ Identidad, Título de Página y Contacto</h3>
            <p>Configurá el título de la pestaña del navegador, logo, pie de página y número de WhatsApp.</p>
          </div>
        </div>
        <div class="form-row">
          <div class="form-group flex-2">
            <label>Título de la página (pestaña del navegador):</label>
            <input type="text" value="${escapeHtml(brand.pageTitle || '')}" oninput="setEsteticaField('brand.pageTitle', this.value)">
          </div>
          <div class="form-group flex-1">
            <label>Logo / Nombre en cabecera:</label>
            <input type="text" value="${escapeHtml(brand.headerLogo || '')}" oninput="setEsteticaField('brand.headerLogo', this.value)">
          </div>
          <div class="form-group flex-1">
            <label>WhatsApp de la tienda (botón flotante y pedidos):</label>
            <input type="text" value="${escapeHtml(brand.whatsappNumber || '')}" placeholder="541136620653" oninput="setEsteticaField('brand.whatsappNumber', this.value)">
          </div>
        </div>
        <div class="form-group">
          <label>Descripción general (SEO):</label>
          <input type="text" value="${escapeHtml(brand.metaDescription || '')}" oninput="setEsteticaField('brand.metaDescription', this.value)">
        </div>
        <div class="form-row">
          <div class="form-group flex-1">
            <label>Nombre en pie de página:</label>
            <input type="text" value="${escapeHtml(brand.footerBrand || '')}" oninput="setEsteticaField('brand.footerBrand', this.value)">
          </div>
          <div class="form-group flex-2">
            <label>Texto descriptivo del pie de página:</label>
            <input type="text" value="${escapeHtml(brand.footerSubtitle || '')}" oninput="setEsteticaField('brand.footerSubtitle', this.value)">
          </div>
          <div class="form-group flex-1">
            <label>Copyright:</label>
            <input type="text" value="${escapeHtml(brand.footerCopyright || '')}" oninput="setEsteticaField('brand.footerCopyright', this.value)">
          </div>
        </div>
      </div>

      <div class="estetica-grid-2">
        <div class="estetica-card">
          <div class="estetica-card-header">
            <div>
              <h3>📐 Orden de Secciones de la Tienda</h3>
              <p>Elegí el orden vertical en que aparecen los bloques y si querés mostrar u ocultar alguno.</p>
            </div>
          </div>
          <div class="estetica-order-list">
            ${sections.map((s, idx) => `
              <div class="estetica-order-row">
                <div class="estetica-order-info">
                  <span class="estetica-order-num">${idx + 1}</span>
                  <strong>${escapeHtml(s.label || s.id)}</strong>
                </div>
                <div class="estetica-order-actions">
                  <label class="checkbox-label" style="font-size:12px;">
                    <input type="checkbox" ${s.visible !== false ? "checked" : ""} onchange="toggleSectionVisible(${idx}, this.checked)">
                    <span>Visible</span>
                  </label>
                  <button type="button" class="btn-icon-action" onclick="moveSectionOrder(${idx}, -1)" ${idx === 0 ? "disabled" : ""} title="Subir">⬆️</button>
                  <button type="button" class="btn-icon-action" onclick="moveSectionOrder(${idx}, 1)" ${idx === sections.length - 1 ? "disabled" : ""} title="Bajar">⬇️</button>
                </div>
              </div>
            `).join("")}
          </div>
        </div>

        <div class="estetica-card">
          <div class="estetica-card-header">
            <div>
              <h3>🧭 Pestañas del Menú Superior</h3>
              <p>Renombrá, reordená, ocultá o agregá pestañas de navegación.</p>
            </div>
            <button type="button" class="btn btn-sm btn-outline" onclick="addCustomNavTab()">➕ Agregar Pestaña</button>
          </div>
          <div class="estetica-order-list">
            ${navTabs.map((t, idx) => `
              <div class="estetica-order-row">
                <div style="display:flex; gap:8px; flex:1; flex-wrap:wrap; min-width:200px;">
                  <input type="text" value="${escapeHtml(t.label || '')}" placeholder="Texto de pestaña" style="flex:1; min-width:120px; padding:6px 10px; font-size:13px;" oninput="updateNavTabField(${idx}, 'label', this.value)">
                  <input type="text" value="${escapeHtml(t.href || '')}" placeholder="#seccion" style="width:120px; padding:6px 10px; font-size:12px; color:#64748b;" ${t.isTerms ? "readonly" : ""} oninput="updateNavTabField(${idx}, 'href', this.value)">
                </div>
                <div class="estetica-order-actions">
                  <label class="checkbox-label" style="font-size:12px;">
                    <input type="checkbox" ${t.visible !== false ? "checked" : ""} onchange="updateNavTabField(${idx}, 'visible', this.checked)">
                    <span>Visible</span>
                  </label>
                  <button type="button" class="btn-icon-action" onclick="moveNavTabOrder(${idx}, -1)" ${idx === 0 ? "disabled" : ""} title="Subir">⬆️</button>
                  <button type="button" class="btn-icon-action" onclick="moveNavTabOrder(${idx}, 1)" ${idx === navTabs.length - 1 ? "disabled" : ""} title="Bajar">⬇️</button>
                  ${!t.isTerms ? `<button type="button" class="btn-icon-action danger" onclick="removeNavTab(${idx})" title="Eliminar pestaña">✕</button>` : ""}
                </div>
              </div>
            `).join("")}
          </div>
        </div>
      </div>
    `;
  } else if (activeEsteticaSubtab === "banner") {
    const b = cfg.banner || {};
    const imgRaw = b.image || "./banner-nissa.jpg";
    const imgSrc = imgRaw.startsWith("data:") || imgRaw.startsWith("http") || imgRaw.startsWith("./") || imgRaw.startsWith("/") ? imgRaw : `./fotos/${imgRaw}`;

    container.innerHTML = `
      <div class="estetica-card">
        <div class="estetica-card-header">
          <div>
            <h3>🖼️ Banner Principal de Bienvenida</h3>
            <p>Editá la fotografía de portada, los títulos y los botones principales.</p>
          </div>
          <label for="estetica-banner-file" class="btn btn-primary btn-sm" style="cursor:pointer;">
            📁 Cambiar Imagen del Banner
          </label>
          <input type="file" id="estetica-banner-file" accept="image/*" class="sr-only-input" onchange="handleBannerImageUpload(this)">
        </div>

        <div class="estetica-banner-preview">
          <img src="${escapeHtml(imgSrc)}" alt="Vista previa del banner">
          <div class="estetica-banner-preview-overlay">
            <div id="est-preview-badge" style="font-size:11px; font-weight:800; color:#38bdf8; margin-bottom:6px;">${escapeHtml(b.badge || '')}</div>
            <div id="est-preview-title" style="font-size:24px; font-weight:900; letter-spacing:-0.02em; margin-bottom:6px;">${escapeHtml(b.title || '')}</div>
            <div id="est-preview-subtitle" style="font-size:13px; color:#e2e8f0; max-width:560px;">${escapeHtml(b.subtitle || '')}</div>
          </div>
        </div>

        <div class="form-row">
          <div class="form-group flex-1">
            <label>Insignia superior:</label>
            <input type="text" value="${escapeHtml(b.badge || '')}" oninput="setEsteticaField('banner.badge', this.value); updateBannerPreviewLive()">
          </div>
          <div class="form-group flex-2">
            <label>Título principal:</label>
            <input type="text" value="${escapeHtml(b.title || '')}" oninput="setEsteticaField('banner.title', this.value); updateBannerPreviewLive()">
          </div>
        </div>

        <div class="form-group">
          <label>Subtítulo descriptivo:</label>
          <textarea rows="2" oninput="setEsteticaField('banner.subtitle', this.value); updateBannerPreviewLive()">${escapeHtml(b.subtitle || '')}</textarea>
        </div>

        <div class="form-group">
          <label>Ruta o enlace de imagen actual:</label>
          <input type="text" value="${escapeHtml(b.image && b.image.startsWith('data:') ? 'Nueva imagen cargada lista para guardar' : (b.image || './banner-nissa.jpg'))}" ${b.image && b.image.startsWith('data:') ? 'readonly' : ''} oninput="setEsteticaField('banner.image', this.value)">
          <span class="form-hint">Podés subir cualquier foto con el botón "📁 Cambiar Imagen del Banner" o escribir una ruta (ej: ./banner-nissa.jpg).</span>
        </div>

        <div class="estetica-grid-2" style="margin-top:16px;">
          <div class="estetica-item-card">
            <div class="estetica-item-top">
              <strong>Botón Principal</strong>
              <label class="checkbox-label" style="font-size:12px;">
                <input type="checkbox" ${b.primaryBtnVisible !== false ? "checked" : ""} onchange="setEsteticaField('banner.primaryBtnVisible', this.checked)">
                <span>Mostrar botón</span>
              </label>
            </div>
            <div class="form-group">
              <label>Texto del botón:</label>
              <input type="text" value="${escapeHtml(b.primaryBtnText || '')}" oninput="setEsteticaField('banner.primaryBtnText', this.value)">
            </div>
            <div class="form-group" style="margin-bottom:0;">
              <label>Destino (sección o enlace):</label>
              <input type="text" value="${escapeHtml(b.primaryBtnHref || '#cotizador')}" oninput="setEsteticaField('banner.primaryBtnHref', this.value)">
            </div>
          </div>

          <div class="estetica-item-card">
            <div class="estetica-item-top">
              <strong>Botón Secundario</strong>
              <label class="checkbox-label" style="font-size:12px;">
                <input type="checkbox" ${b.secondaryBtnVisible !== false ? "checked" : ""} onchange="setEsteticaField('banner.secondaryBtnVisible', this.checked)">
                <span>Mostrar botón</span>
              </label>
            </div>
            <div class="form-group">
              <label>Texto del botón:</label>
              <input type="text" value="${escapeHtml(b.secondaryBtnText || '')}" oninput="setEsteticaField('banner.secondaryBtnText', this.value)">
            </div>
            <div class="form-group" style="margin-bottom:0;">
              <label>Destino (sección o enlace):</label>
              <input type="text" value="${escapeHtml(b.secondaryBtnHref || '#productos')}" oninput="setEsteticaField('banner.secondaryBtnHref', this.value)">
            </div>
          </div>
        </div>
      </div>
    `;
  } else if (activeEsteticaSubtab === "textos") {
    const cot = cfg.cotizadorSection || {};
    const tnd = cfg.tiendaSection || {};

    container.innerHTML = `
      <div class="estetica-grid-2">
        <div class="estetica-card">
          <div class="estetica-card-header">
            <div>
              <h3>🛠️ Encabezado del Presupuestador</h3>
              <p>Textos visibles arriba del cotizador de reparaciones.</p>
            </div>
          </div>
          <div class="form-group">
            <label>Insignia superior:</label>
            <input type="text" value="${escapeHtml(cot.badge || '')}" oninput="setEsteticaField('cotizadorSection.badge', this.value)">
          </div>
          <div class="form-group">
            <label>Título principal:</label>
            <input type="text" value="${escapeHtml(cot.title || '')}" oninput="setEsteticaField('cotizadorSection.title', this.value)">
          </div>
          <div class="form-group">
            <label>Subtítulo:</label>
            <textarea rows="2" oninput="setEsteticaField('cotizadorSection.subtitle', this.value)">${escapeHtml(cot.subtitle || '')}</textarea>
          </div>
          <div class="form-group" style="margin-bottom:0;">
            <label>Pregunta Paso 1:</label>
            <input type="text" value="${escapeHtml(cot.step1Label || '')}" oninput="setEsteticaField('cotizadorSection.step1Label', this.value)">
          </div>
        </div>

        <div class="estetica-card">
          <div class="estetica-card-header">
            <div>
              <h3>🛍️ Encabezado de la Tienda Online</h3>
              <p>Títulos y textos de búsqueda del catálogo de productos.</p>
            </div>
          </div>
          <div class="form-group">
            <label>Título de la tienda:</label>
            <input type="text" value="${escapeHtml(tnd.title || '')}" oninput="setEsteticaField('tiendaSection.title', this.value)">
          </div>
          <div class="form-group">
            <label>Subtítulo:</label>
            <textarea rows="2" oninput="setEsteticaField('tiendaSection.subtitle', this.value)">${escapeHtml(tnd.subtitle || '')}</textarea>
          </div>
          <div class="form-row">
            <div class="form-group flex-1">
              <label>Etiqueta divisora:</label>
              <input type="text" value="${escapeHtml(tnd.dividerTag || '')}" oninput="setEsteticaField('tiendaSection.dividerTag', this.value)">
            </div>
            <div class="form-group flex-2">
              <label>Título del divisor:</label>
              <input type="text" value="${escapeHtml(tnd.dividerTitle || '')}" oninput="setEsteticaField('tiendaSection.dividerTitle', this.value)">
            </div>
          </div>
          <div class="form-group" style="margin-bottom:0;">
            <label>Texto del buscador:</label>
            <input type="text" value="${escapeHtml(tnd.searchPlaceholder || '')}" oninput="setEsteticaField('tiendaSection.searchPlaceholder', this.value)">
          </div>
        </div>
      </div>
    `;
  } else if (activeEsteticaSubtab === "info") {
    const info = cfg.infoSection || {};
    const cards = Array.isArray(info.cards) ? info.cards : [];

    container.innerHTML = `
      <div class="estetica-card">
        <div class="estetica-card-header">
          <div>
            <h3>ℹ️ Sección de Información y Garantía</h3>
            <p>Editá el encabezado y cada tarjeta informativa de la tienda.</p>
          </div>
          <button type="button" class="btn btn-success btn-sm" onclick="addInfoCard()">➕ Agregar Tarjeta</button>
        </div>

        <div class="form-row">
          <div class="form-group flex-1">
            <label>Etiqueta superior:</label>
            <input type="text" value="${escapeHtml(info.tag || '')}" oninput="setEsteticaField('infoSection.tag', this.value)">
          </div>
          <div class="form-group flex-2">
            <label>Título de la sección:</label>
            <input type="text" value="${escapeHtml(info.title || '')}" oninput="setEsteticaField('infoSection.title', this.value)">
          </div>
        </div>

        <div style="margin-top:12px;">
          ${cards.map((c, idx) => `
            <div class="estetica-item-card">
              <div class="estetica-item-top">
                <strong>Tarjeta #${idx + 1}</strong>
                <div class="estetica-order-actions">
                  <button type="button" class="btn-icon-action" onclick="moveInfoCardOrder(${idx}, -1)" ${idx === 0 ? "disabled" : ""} title="Subir">⬆️</button>
                  <button type="button" class="btn-icon-action" onclick="moveInfoCardOrder(${idx}, 1)" ${idx === cards.length - 1 ? "disabled" : ""} title="Bajar">⬇️</button>
                  <button type="button" class="btn-icon-action danger" onclick="removeInfoCard(${idx})" title="Eliminar tarjeta">✕</button>
                </div>
              </div>
              <div class="form-row">
                <div class="form-group" style="width:90px;">
                  <label>Ícono:</label>
                  <input type="text" value="${escapeHtml(c.icon || '')}" style="text-align:center; font-size:18px;" oninput="updateInfoCardField(${idx}, 'icon', this.value)">
                </div>
                <div class="form-group flex-2">
                  <label>Título:</label>
                  <input type="text" value="${escapeHtml(c.title || '')}" oninput="updateInfoCardField(${idx}, 'title', this.value)">
                </div>
              </div>
              <div class="form-group" style="margin-bottom:0;">
                <label>Descripción:</label>
                <textarea rows="2" oninput="updateInfoCardField(${idx}, 'text', this.value)">${escapeHtml(c.text || '')}</textarea>
              </div>
            </div>
          `).join("")}
        </div>
      </div>
    `;
  } else if (activeEsteticaSubtab === "resenas") {
    const revSec = cfg.reviewsSection || {};
    const items = Array.isArray(revSec.items) ? revSec.items : [];

    container.innerHTML = `
      <div class="estetica-card">
        <div class="estetica-card-header">
          <div>
            <h3>⭐ Sección de Reseñas y Calificaciones</h3>
            <p>Personalizá el puntaje mostrado, los textos y las opiniones individuales de clientes.</p>
          </div>
          <button type="button" class="btn btn-success btn-sm" onclick="addReviewItem()">➕ Agregar Reseña</button>
        </div>

        <div class="form-row">
          <div class="form-group flex-1">
            <label>Etiqueta superior:</label>
            <input type="text" value="${escapeHtml(revSec.headerTag || '')}" oninput="setEsteticaField('reviewsSection.headerTag', this.value)">
          </div>
          <div class="form-group flex-2">
            <label>Título principal:</label>
            <input type="text" value="${escapeHtml(revSec.title || '')}" oninput="setEsteticaField('reviewsSection.title', this.value)">
          </div>
        </div>

        <div class="form-group">
          <label>Subtítulo:</label>
          <input type="text" value="${escapeHtml(revSec.subtitle || '')}" oninput="setEsteticaField('reviewsSection.subtitle', this.value)">
        </div>

        <div class="form-row" style="margin-bottom:16px;">
          <div class="form-group flex-1">
            <label>Puntaje (ej: 5.0):</label>
            <input type="text" value="${escapeHtml(revSec.score || '5.0')}" oninput="setEsteticaField('reviewsSection.score', this.value)">
          </div>
          <div class="form-group flex-1">
            <label>Calificación (ej: Excelente):</label>
            <input type="text" value="${escapeHtml(revSec.scoreLabel || 'Excelente')}" oninput="setEsteticaField('reviewsSection.scoreLabel', this.value)">
          </div>
          <div class="form-group flex-2">
            <label>Texto inferior (ej: reseñas de Google):</label>
            <input type="text" value="${escapeHtml(revSec.basedOnText || 'reseñas de Google')}" oninput="setEsteticaField('reviewsSection.basedOnText', this.value)">
          </div>
        </div>

        <div>
          ${items.map((rev, idx) => `
            <div class="estetica-item-card">
              <div class="estetica-item-top">
                <strong>Reseña #${idx + 1} · ${escapeHtml(rev.author || 'Cliente')}</strong>
                <div class="estetica-order-actions">
                  <button type="button" class="btn-icon-action" onclick="moveReviewOrder(${idx}, -1)" ${idx === 0 ? "disabled" : ""} title="Subir">⬆️</button>
                  <button type="button" class="btn-icon-action" onclick="moveReviewOrder(${idx}, 1)" ${idx === items.length - 1 ? "disabled" : ""} title="Bajar">⬇️</button>
                  <button type="button" class="btn-icon-action danger" onclick="removeReviewItem(${idx})" title="Eliminar reseña">✕</button>
                </div>
              </div>
              <div class="form-row">
                <div class="form-group flex-2">
                  <label>Nombre del cliente:</label>
                  <input type="text" value="${escapeHtml(rev.author || '')}" oninput="updateReviewField(${idx}, 'author', this.value)">
                </div>
                <div class="form-group flex-1">
                  <label>Etiqueta (ej: Cliente / Local Guide):</label>
                  <input type="text" value="${escapeHtml(rev.badge || 'Cliente')}" oninput="updateReviewField(${idx}, 'badge', this.value)">
                </div>
                <div class="form-group flex-1">
                  <label>Fecha:</label>
                  <input type="text" value="${escapeHtml(rev.date || '')}" oninput="updateReviewField(${idx}, 'date', this.value)">
                </div>
                <div class="form-group" style="width:110px;">
                  <label>Estrellas:</label>
                  <select onchange="updateReviewField(${idx}, 'stars', this.value)">
                    <option value="5" ${Number(rev.stars) === 5 ? "selected" : ""}>5 ★★★★★</option>
                    <option value="4" ${Number(rev.stars) === 4 ? "selected" : ""}>4 ★★★★</option>
                    <option value="3" ${Number(rev.stars) === 3 ? "selected" : ""}>3 ★★★</option>
                    <option value="2" ${Number(rev.stars) === 2 ? "selected" : ""}>2 ★★</option>
                    <option value="1" ${Number(rev.stars) === 1 ? "selected" : ""}>1 ★</option>
                  </select>
                </div>
              </div>
              <div class="form-group" style="margin-bottom:0;">
                <label>Lo que dice la reseña:</label>
                <textarea rows="2" oninput="updateReviewField(${idx}, 'text', this.value)">${escapeHtml(rev.text || '')}</textarea>
              </div>
            </div>
          `).join("")}
        </div>
      </div>
    `;
  } else if (activeEsteticaSubtab === "colores") {
    const th = cfg.theme || {};
    const colorDefs = [
      { key: "primaryColor", label: "Color Principal (Botones y detalles)", def: "#2563eb" },
      { key: "accentColor", label: "Color Acento (Etiquetas e insignias)", def: "#0ea5e9" },
      { key: "bgColor", label: "Fondo General de la Página", def: "#f8fafc" },
      { key: "headerBg", label: "Fondo de la Barra Superior", def: "#ffffff" },
      { key: "footerBg", label: "Fondo del Pie de Página", def: "#0f172a" },
      { key: "textColor", label: "Color Principal de Textos", def: "#0f172a" }
    ];

    container.innerHTML = `
      <div class="estetica-card">
        <div class="estetica-card-header">
          <div>
            <h3>🎨 Paleta de Colores y Estilo Visual</h3>
            <p>Personalizá los colores de la tienda o volvé a la paleta original cuando quieras.</p>
          </div>
          <button type="button" class="btn btn-outline btn-sm" onclick="resetDefaultThemeColors()">↺ Restaurar colores originales</button>
        </div>

        <div class="estetica-color-grid">
          ${colorDefs.map(c => {
            const val = th[c.key] || c.def;
            return `
              <div class="estetica-color-box">
                <label style="font-size:12.5px; font-weight:800;">${c.label}</label>
                <div class="estetica-color-row">
                  <input type="color" id="est-cp-${c.key}" value="${escapeHtml(val)}" oninput="updateThemeColorField('${c.key}', this.value, 'est-tx-${c.key}')">
                  <input type="text" id="est-tx-${c.key}" value="${escapeHtml(val)}" oninput="updateThemeColorField('${c.key}', this.value, 'est-cp-${c.key}')">
                </div>
              </div>
            `;
          }).join("")}
        </div>

        <div class="estetica-color-box" style="margin-top:16px; max-width:460px;">
          <div style="display:flex; justify-content:space-between; align-items:center; gap:10px; margin-bottom:6px;">
            <label style="font-size:12.5px; font-weight:800;">Degradé sobre la imagen del banner (${th.bannerOverlayOpacity && th.bannerOverlayOpacity !== "0.72" ? Math.round(parseFloat(th.bannerOverlayOpacity) * 100) + "%" : "Original"})</label>
            <button type="button" class="btn btn-xs btn-outline" onclick="setEsteticaField('theme.bannerOverlayOpacity', ''); renderEstetica();">↺ Degradé original</button>
          </div>
          <input type="range" min="0.2" max="0.96" step="0.04" value="${escapeHtml(th.bannerOverlayOpacity && th.bannerOverlayOpacity !== "0.72" ? th.bannerOverlayOpacity : "0.96")}" oninput="setEsteticaField('theme.bannerOverlayOpacity', this.value); this.previousElementSibling.querySelector('label').textContent = 'Degradé sobre la imagen del banner (' + Math.round(parseFloat(this.value) * 100) + '%)';">
        </div>
      </div>
    `;
  }
}

async function saveSiteConfigFileToServer(code) {
  if (!code) return false;
  try {
    const res = await fetch("/api/save-site-config", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code })
    });
    return Boolean(res && res.ok);
  } catch (err) {
    console.warn("Servidor no disponible para /api/save-site-config:", err);
    return false;
  }
}

function generateSiteConfigJsCode() {
  const cfgJson = JSON.stringify(currentSiteConfig || getDefaultSiteConfig(), null, 2);
  const applierSource = typeof window.applyNissaSiteConfig === "function"
    ? window.applyNissaSiteConfig.toString()
    : `function applyNissaSiteConfig() {}`;

  return `// Configuración estética y de contenido oficial de la tienda NISSA
// Generado y gestionado desde el Panel de Administración NISSA
// Actualizado: ${new Date().toLocaleString("es-AR")}

var NISSA_SITE_CONFIG = ${cfgJson};

${applierSource}

if (typeof window !== "undefined") {
  window.NISSA_SITE_CONFIG = NISSA_SITE_CONFIG;
  window.applyNissaSiteConfig = applyNissaSiteConfig;
  if (document.readyState !== "loading") {
    applyNissaSiteConfig();
  } else {
    document.addEventListener("DOMContentLoaded", applyNissaSiteConfig);
  }
}
`;
}

async function saveAndPublishEstetica() {
  if (!currentSiteConfig) loadInitialSiteConfig();
  saveEsteticaDraft();

  const cfg = getGithubConfig();
  if (!cfg.owner || !cfg.repo || !cfg.token) {
    alert("⚠️ Para guardar y publicar los cambios en la tienda en línea, primero ingresá tu clave de conexión.\n\nPresioná Aceptar para configurarla.");
    openGithubModal();
    return;
  }

  const btn = document.getElementById("btn-publish-estetica");
  const originalText = btn ? btn.innerHTML : "";
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = "⏳ Guardando cambios...";
  }

  try {
    // 1. Si se cargó una imagen nueva para el banner (dataURL), subirla primero a fotos/
    if (currentSiteConfig.banner && typeof currentSiteConfig.banner.image === "string" && currentSiteConfig.banner.image.startsWith("data:")) {
      const filename = (pendingBannerFileState && pendingBannerFileState.filename)
        ? pendingBannerFileState.filename
        : `banner-nissa-${Date.now()}.jpg`;

      if (btn) btn.innerHTML = "⏳ Subiendo imagen del banner...";
      saveImageFileToServer(filename, currentSiteConfig.banner.image);

      const upRes = await uploadSinglePhotoToGithub(filename, currentSiteConfig.banner.image, cfg);
      if (!upRes.ok) {
        const errMsg = upRes.data?.message || upRes.statusText || "";
        if (upRes.status === 401 || errMsg.includes("Bad credentials")) {
          alert("⚠️ La clave de conexión expiró o no es válida. Por favor ingresala nuevamente en ⚙️ Conexión.");
          openGithubModal();
          return;
        }
      }
      currentSiteConfig.banner.image = `./fotos/${filename}`;
      pendingBannerFileState = { dataUrl: "", filename: "" };
    }

    if (btn) btn.innerHTML = "⏳ Guardando cambios...";

    const newCode = generateSiteConfigJsCode();
    saveSiteConfigFileToServer(newCode);

    const path = "site-config.js";
    const getUrl = `https://api.github.com/repos/${cfg.owner}/${cfg.repo}/contents/${path}?ref=${cfg.branch}&t=${Date.now()}`;
    let sha = null;
    const getRes = await callGithubApi(getUrl, { token: cfg.token });
    if (getRes.ok && getRes.data && getRes.data.sha) {
      sha = getRes.data.sha;
    }

    const payload = {
      message: `Actualización de estética y diseño NISSA [Admin Panel]`,
      content: utf8ToBase64(newCode),
      branch: cfg.branch
    };
    if (sha) payload.sha = sha;

    const putUrl = `https://api.github.com/repos/${cfg.owner}/${cfg.repo}/contents/${path}`;
    let putRes = await callGithubApi(putUrl, {
      method: "PUT",
      token: cfg.token,
      body: payload
    });

    if (putRes.status === 409) {
      const freshGet = await callGithubApi(getUrl, { token: cfg.token });
      if (freshGet.ok && freshGet.data && freshGet.data.sha) {
        payload.sha = freshGet.data.sha;
        putRes = await callGithubApi(putUrl, {
          method: "PUT",
          token: cfg.token,
          body: payload
        });
      }
    }

    if (putRes.ok) {
      localStorage.removeItem("nissa_site_config_draft");
      checkDraftStatus();
      renderEstetica();
      showAlert("✓ ¡Estética y diseño guardados y publicados! La tienda se actualizará en línea en unos instantes.");
    } else {
      const msg = putRes.data?.message || putRes.statusText || "";
      if (putRes.status === 401 || msg.includes("Bad credentials")) {
        alert("⚠️ La clave de conexión expiró o no es válida. Por favor ingresala nuevamente en ⚙️ Conexión.");
        openGithubModal();
      } else {
        alert(`No se pudieron guardar los cambios (${putRes.status}): ${msg}`);
      }
    }
  } catch (err) {
    alert("Error de conexión al guardar cambios: " + (err.message || err));
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = originalText;
    }
  }
}

async function saveVersionFileToServer(version) {
  if (!version) return false;
  try {
    const res = await fetch("/api/save-version", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ version })
    });
    return Boolean(res && res.ok);
  } catch (err) {
    console.warn("Servidor no disponible para /api/save-version:", err);
    return false;
  }
}

async function upsertFileToGithub(cfg, filePath, utf8Content, commitMessage) {
  const getUrl = `https://api.github.com/repos/${cfg.owner}/${cfg.repo}/contents/${filePath}?ref=${cfg.branch}&t=${Date.now()}`;
  let sha = null;
  const getRes = await callGithubApi(getUrl, { token: cfg.token });
  if (getRes.ok && getRes.data && getRes.data.sha) {
    sha = getRes.data.sha;
  } else if (getRes.status === 401) {
    return getRes;
  }

  const payload = {
    message: commitMessage,
    content: utf8ToBase64(utf8Content),
    branch: cfg.branch
  };
  if (sha) payload.sha = sha;

  const putUrl = `https://api.github.com/repos/${cfg.owner}/${cfg.repo}/contents/${filePath}`;
  let putRes = await callGithubApi(putUrl, {
    method: "PUT",
    token: cfg.token,
    body: payload
  });

  if (putRes.status === 409) {
    const freshGet = await callGithubApi(getUrl, { token: cfg.token });
    if (freshGet.ok && freshGet.data && freshGet.data.sha) {
      payload.sha = freshGet.data.sha;
      putRes = await callGithubApi(putUrl, {
        method: "PUT",
        token: cfg.token,
        body: payload
      });
    }
  }
  return putRes;
}

// ========================================================
// BOTÓN ÚNICO UNIFICADO: APLICAR TODAS LAS MODIFICACIONES
// ========================================================
async function applyAllModifications() {
  if (!currentProducts || !currentProducts.length) loadInitialProducts();
  if (!currentCotizador) loadInitialCotizador();
  if (!currentSiteConfig) loadInitialSiteConfig();

  // Sincronizar campos visibles si el usuario está dentro de Garantías o General
  if (activeAdminSection === "cotizador" && activeCotizadorCategory === "garantias") {
    saveWarrantyAdjustmentsSettings();
  } else if (activeAdminSection === "cotizador" && activeCotizadorCategory === "general") {
    saveGeneralSettings();
  }

  const isLocalServer = typeof window !== "undefined" && (
    window.location.hostname === "localhost" ||
    window.location.hostname === "127.0.0.1" ||
    window.location.hostname.endsWith(".run.app")
  );

  const cfg = getGithubConfig();
  const hasGithubConfig = Boolean(cfg.owner && cfg.repo && cfg.token);

  if (!hasGithubConfig && !isLocalServer) {
    openGithubModal();
    const ghStatus = document.getElementById("gh-test-status");
    if (ghStatus) {
      ghStatus.className = "status-msg error";
      ghStatus.style.display = "block";
      ghStatus.textContent = "⚠️ Ingresá tu Token de conexión para publicar todas las modificaciones en la tienda en línea.";
    }
    showAlert("⚠️ Configurá tu Token en ⚙️ Conexión para aplicar y publicar las modificaciones en línea.");
    return;
  }

  const masterBtn = document.getElementById("btn-apply-all-modifications");
  const originalBtnHtml = masterBtn ? masterBtn.innerHTML : "✓ Aplicar modificaciones";
  if (masterBtn) {
    masterBtn.disabled = true;
    masterBtn.innerHTML = "⏳ Aplicando modificaciones...";
  }

  const hasCatalogDraft = Boolean(localStorage.getItem("nissa_catalog_draft"));
  const hasCotizadorDraft = Boolean(localStorage.getItem("nissa_cotizador_draft"));
  const hasSiteDraft = Boolean(localStorage.getItem("nissa_site_config_draft"));
  const publishAllFallback = !hasCatalogDraft && !hasCotizadorDraft && !hasSiteDraft;

  try {
    let photosUploaded = 0;

    // 1. Subir/guardar imágenes pendientes de Productos (portadas, galería y dataUrls)
    for (let i = 0; i < currentProducts.length; i++) {
      const p = currentProducts[i];
      let img = p.image ? String(p.image).trim() : "";

      if (img.startsWith("data:")) {
        const slug = (p.name || `producto-${p.id}`).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
        const cleanFilename = `${slug || `producto-${p.id}`}.jpg`;
        if (masterBtn) masterBtn.innerHTML = `⏳ Guardando foto (${cleanFilename})...`;
        const localImgRes = isLocalServer ? await saveImageFileToServer(cleanFilename, img) : null;
        let ghImgOk = false;
        if (hasGithubConfig) {
          const upRes = await uploadSinglePhotoToGithub(cleanFilename, img, cfg);
          if (upRes.status === 401) throw new Error("UNAUTHORIZED_GITHUB");
          ghImgOk = Boolean(upRes.ok);
        }
        if (ghImgOk || (localImgRes && localImgRes.ok)) {
          p.image = cleanFilename;
          if (Array.isArray(p.images)) {
            p.images = p.images.map(item => item === img ? cleanFilename : item);
          }
          photosUploaded++;
        }
      } else if (img && window.NISSA_IMAGE_CACHE && window.NISSA_IMAGE_CACHE[img] && window.NISSA_IMAGE_CACHE[img].startsWith("data:")) {
        const dataUrl = window.NISSA_IMAGE_CACHE[img];
        const cleanFilename = img.replace(/^(\.\/|\/)+/, "").replace(/^fotos\//, "");
        if (masterBtn) masterBtn.innerHTML = `⏳ Guardando foto (${cleanFilename})...`;
        const localImgRes = isLocalServer ? await saveImageFileToServer(cleanFilename, dataUrl) : null;
        let ghImgOk = false;
        if (hasGithubConfig) {
          const upRes = await uploadSinglePhotoToGithub(cleanFilename, dataUrl, cfg);
          if (upRes.status === 401) throw new Error("UNAUTHORIZED_GITHUB");
          ghImgOk = Boolean(upRes.ok);
        }
        if (ghImgOk || (localImgRes && localImgRes.ok)) photosUploaded++;
      }

      if (Array.isArray(p.images)) {
        for (let gIdx = 0; gIdx < p.images.length; gIdx++) {
          const gImg = String(p.images[gIdx] || "").trim();
          if (gImg.startsWith("data:")) {
            const slug = (p.name || `producto-${p.id}`).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
            const cleanG = `${slug || `producto-${p.id}`}-gal-${gIdx + 1}.jpg`;
            if (masterBtn) masterBtn.innerHTML = `⏳ Guardando galería (${cleanG})...`;
            const localGRes = isLocalServer ? await saveImageFileToServer(cleanG, gImg) : null;
            let ghGOk = false;
            if (hasGithubConfig) {
              const upG = await uploadSinglePhotoToGithub(cleanG, gImg, cfg);
              if (upG.status === 401) throw new Error("UNAUTHORIZED_GITHUB");
              ghGOk = Boolean(upG.ok);
            }
            if (ghGOk || (localGRes && localGRes.ok)) {
              p.images[gIdx] = cleanG;
              photosUploaded++;
            }
          } else if (gImg && gImg !== img && window.NISSA_IMAGE_CACHE && window.NISSA_IMAGE_CACHE[gImg] && window.NISSA_IMAGE_CACHE[gImg].startsWith("data:")) {
            const cleanG = gImg.replace(/^(\.\/|\/)+/, "").replace(/^fotos\//, "");
            if (masterBtn) masterBtn.innerHTML = `⏳ Guardando galería (${cleanG})...`;
            const localGRes = isLocalServer ? await saveImageFileToServer(cleanG, window.NISSA_IMAGE_CACHE[gImg]) : null;
            let ghGOk = false;
            if (hasGithubConfig) {
              const upG = await uploadSinglePhotoToGithub(cleanG, window.NISSA_IMAGE_CACHE[gImg], cfg);
              if (upG.status === 401) throw new Error("UNAUTHORIZED_GITHUB");
              ghGOk = Boolean(upG.ok);
            }
            if (ghGOk || (localGRes && localGRes.ok)) photosUploaded++;
          }
        }
      }
    }

    // 2. Subir/guardar imagen de Banner si fue cargada nueva en Estética
    if (currentSiteConfig && currentSiteConfig.banner && typeof currentSiteConfig.banner.image === "string" && currentSiteConfig.banner.image.startsWith("data:")) {
      const filename = (pendingBannerFileState && pendingBannerFileState.filename)
        ? pendingBannerFileState.filename
        : `banner-nissa-${Date.now()}.jpg`;

      if (masterBtn) masterBtn.innerHTML = "⏳ Guardando imagen del banner...";
      const localBannerRes = isLocalServer ? await saveImageFileToServer(filename, currentSiteConfig.banner.image) : null;
      let ghBannerOk = false;
      if (hasGithubConfig) {
        const upBanner = await uploadSinglePhotoToGithub(filename, currentSiteConfig.banner.image, cfg);
        if (upBanner.status === 401) throw new Error("UNAUTHORIZED_GITHUB");
        ghBannerOk = Boolean(upBanner.ok);
      }
      if (ghBannerOk || (localBannerRes && localBannerRes.ok)) {
        currentSiteConfig.banner.image = `./fotos/${filename}`;
        pendingBannerFileState = { dataUrl: "", filename: "" };
        photosUploaded++;
      }
    }

    if (masterBtn) masterBtn.innerHTML = hasGithubConfig ? "⏳ Publicando cambios..." : "⏳ Guardando cambios...";

    const updatedSections = [];
    const publishVersion = String(Date.now());
    let anyLocalSaved = false;
    let anyGithubSaved = false;

    // 3. Guardar/Publicar Productos (products.js) si cambió o si se re-aplica todo
    if (hasCatalogDraft || publishAllFallback || photosUploaded > 0) {
      const productsJsCode = generateProductsJsCode();
      const localProdOk = isLocalServer ? await saveProductsFileToServer(productsJsCode) : false;
      if (localProdOk) anyLocalSaved = true;

      let ghProdOk = false;
      if (hasGithubConfig) {
        const putProd = await upsertFileToGithub(
          cfg,
          cfg.path || "products.js",
          productsJsCode,
          `Aplicar modificaciones catálogo NISSA (${currentProducts.length} productos)`
        );
        if (putProd.status === 401) throw new Error("UNAUTHORIZED_GITHUB");
        if (!putProd.ok) throw new Error(`Error al guardar ${cfg.path || "products.js"} (${putProd.status}): ${putProd.data?.message || putProd.statusText || ""}`);
        ghProdOk = true;
        anyGithubSaved = true;
      }

      if (ghProdOk || localProdOk) {
        localStorage.removeItem("nissa_catalog_draft");
        originalProductsBackup = JSON.parse(JSON.stringify(currentProducts));
        updatedSections.push("Productos");
      }
    }

    // 4. Guardar/Publicar Presupuestador (cotizador-data.js)
    if (hasCotizadorDraft || publishAllFallback) {
      const cotCode = generateCotizadorJsCode();
      const localCotOk = isLocalServer ? await saveCotizadorFileToServer(cotCode) : false;
      if (localCotOk) anyLocalSaved = true;

      let ghCotOk = false;
      if (hasGithubConfig) {
        const putCot = await upsertFileToGithub(
          cfg,
          "cotizador-data.js",
          cotCode,
          `Aplicar modificaciones presupuestador NISSA (${new Date().toLocaleDateString("es-AR")})`
        );
        if (putCot.status === 401) throw new Error("UNAUTHORIZED_GITHUB");
        if (!putCot.ok) throw new Error(`Error al guardar cotizador-data.js (${putCot.status}): ${putCot.data?.message || putCot.statusText || ""}`);
        ghCotOk = true;
        anyGithubSaved = true;
      }

      if (ghCotOk || localCotOk) {
        localStorage.removeItem("nissa_cotizador_draft");
        originalCotizadorBackup = JSON.parse(JSON.stringify(currentCotizador));
        updatedSections.push("Presupuestador");
      }
    }

    // 5. Guardar/Publicar Estética (site-config.js)
    if (hasSiteDraft || publishAllFallback) {
      const siteCode = generateSiteConfigJsCode();
      const localSiteOk = isLocalServer ? await saveSiteConfigFileToServer(siteCode) : false;
      if (localSiteOk) anyLocalSaved = true;

      let ghSiteOk = false;
      if (hasGithubConfig) {
        const putSite = await upsertFileToGithub(
          cfg,
          "site-config.js",
          siteCode,
          `Aplicar modificaciones estética y diseño NISSA`
        );
        if (putSite.status === 401) throw new Error("UNAUTHORIZED_GITHUB");
        if (!putSite.ok) throw new Error(`Error al guardar site-config.js (${putSite.status}): ${putSite.data?.message || putSite.statusText || ""}`);
        ghSiteOk = true;
        anyGithubSaved = true;
      }

      if (ghSiteOk || localSiteOk) {
        localStorage.removeItem("nissa_site_config_draft");
        originalSiteConfigBackup = JSON.parse(JSON.stringify(currentSiteConfig));
        updatedSections.push("Estética");
      }
    }

    // 6. Actualizar version.json para invalidar caché en celulares inmediatamente
    const versionJsonContent = JSON.stringify({ version: publishVersion }, null, 2) + "\n";
    if (isLocalServer) {
      const localVerOk = await saveVersionFileToServer(publishVersion);
      if (localVerOk) anyLocalSaved = true;
    }
    if (hasGithubConfig) {
      await upsertFileToGithub(
        cfg,
        "version.json",
        versionJsonContent,
        `Actualizar versión de caché móvil (${publishVersion})`
      );
    }

    if (!anyGithubSaved && !anyLocalSaved) {
      if (!hasGithubConfig) {
        openGithubModal();
        const ghStatus = document.getElementById("gh-test-status");
        if (ghStatus) {
          ghStatus.className = "status-msg error";
          ghStatus.style.display = "block";
          ghStatus.textContent = "⚠️ Ingresá tu Token de conexión para aplicar y publicar las modificaciones en la tienda.";
        }
        showAlert("⚠️ Configurá tu Token en ⚙️ Conexión para publicar las modificaciones.");
        return;
      }
      throw new Error("No se pudo guardar en el servidor ni en GitHub. Verificá tu conexión.");
    }

    if (typeof window !== "undefined") {
      window.products = currentProducts;
      window.PRECIOS_WIDGET = currentCotizador;
      window.NISSA_SITE_CONFIG = currentSiteConfig;
    }

    checkDraftStatus();
    updateCountsBadge();
    if (activeAdminSection === "products") renderProductsList();
    else if (activeAdminSection === "cotizador") renderCotizador();
    else if (activeAdminSection === "estetica") renderEstetica();
    else if (activeAdminSection === "presupuestos") renderPresupuestosSection();

    const photoNote = photosUploaded > 0 ? ` · ${photosUploaded} foto(s)` : "";
    const detailNote = updatedSections.length > 0 ? ` (${updatedSections.join(", ")}${photoNote})` : "";
    if (anyGithubSaved) {
      showAlert(`✓ ¡Modificaciones aplicadas y publicadas${detailNote}! Ya se reflejarán en celulares y PC sin caché viejo.`);
    } else {
      showAlert(`✓ ¡Modificaciones aplicadas en la tienda${detailNote}! (Para publicar también en GitHub Pages, cargá tu token en ⚙️ Conexión.)`);
    }
  } catch (err) {
    if (err && err.message === "UNAUTHORIZED_GITHUB") {
      openGithubModal();
      const ghStatus = document.getElementById("gh-test-status");
      if (ghStatus) {
        ghStatus.className = "status-msg error";
        ghStatus.style.display = "block";
        ghStatus.textContent = "⚠️ La clave de conexión expiró o no es válida. Ingresala nuevamente abajo.";
      }
      showAlert("⚠️ La clave de conexión expiró o no es válida. Actualizala en ⚙️ Conexión.");
    } else {
      showAlert("⚠️ No se pudieron aplicar algunas modificaciones: " + (err && err.message ? err.message : err));
    }
  } finally {
    if (masterBtn) {
      masterBtn.disabled = false;
      masterBtn.innerHTML = originalBtnHtml;
    }
    checkDraftStatus();
  }
}

// ========================================================
// ASIGNACIÓN GLOBAL A WINDOW PARA INVOCACIONES INLINE
// ========================================================
window.handleLogin = handleLogin;
window.handleLogout = handleLogout;
window.togglePassVisibility = togglePassVisibility;
window.openPassChangeModal = openPassChangeModal;
window.closePassModal = closePassModal;
window.saveNewPass = saveNewPass;
window.applyAllModifications = applyAllModifications;

// Tienda y Productos
window.switchAdminSection = switchAdminSection;
window.openProductModal = openProductModal;
window.closeProductModal = closeProductModal;
window.switchProductTab = switchProductTab;
window.editProduct = editProduct;
window.duplicateProduct = duplicateProduct;
window.moveProductOrder = moveProductOrder;
window.deleteProduct = deleteProduct;
window.saveProduct = saveProduct;
window.saveAndPublishProductToGithub = saveAndPublishProductToGithub;
window.calculateDiscounts = calculateDiscounts;
window.previewMainImage = previewMainImage;
window.chooseImageSuggestion = chooseImageSuggestion;
window.handlePreviewError = handlePreviewError;
window.addGalleryImageInput = addGalleryImageInput;
window.initMainImageState = initMainImageState;
window.setMainImageStorageMode = setMainImageStorageMode;
window.updateFilenameFromInput = updateFilenameFromInput;
window.triggerMainImageUpload = triggerMainImageUpload;
window.handleMainFileInput = handleMainFileInput;
window.removeMainImage = removeMainImage;
window.toggleAdvancedImageField = toggleAdvancedImageField;
window.handleManualImageInput = handleManualImageInput;
window.downloadMainImageFile = downloadMainImageFile;
window.uploadMainImageToGithub = uploadMainImageToGithub;
window.triggerGalleryMultiUpload = triggerGalleryMultiUpload;
window.handleGalleryMultiFileInput = handleGalleryMultiFileInput;
window.moveGalleryItem = moveGalleryItem;
window.removeGalleryItem = removeGalleryItem;
window.handleGalleryItemInputChange = handleGalleryItemInputChange;
window.openImageGalleryModal = openImageGalleryModal;
window.closeImageGalleryModal = closeImageGalleryModal;
window.setGalleryFilter = setGalleryFilter;
window.filterImageGallery = filterImageGallery;
window.clearGallerySearch = clearGallerySearch;
window.selectImageFromGallery = selectImageFromGallery;
window.selectGalleryItemByIndex = selectGalleryItemByIndex;
window.applyAndSaveCatalogChanges = applyAndSaveCatalogChanges;
window.applyAndSaveCotizadorChanges = applyAndSaveCotizadorChanges;
window.triggerGalleryModalUpload = triggerGalleryModalUpload;
window.handleGalleryModalUpload = handleGalleryModalUpload;
window.addFeatureInput = addFeatureInput;
window.addSpecInput = addSpecInput;
window.downloadProductsJs = downloadProductsJs;
window.openCodePreviewModal = openCodePreviewModal;
window.closeCodeModal = closeCodeModal;
window.copyGeneratedCode = copyGeneratedCode;
window.openGithubModal = openGithubModal;
window.closeGithubModal = closeGithubModal;
window.saveGithubConfig = saveGithubConfig;
window.testGithubConnection = testGithubConnection;
window.publishDirectlyToGithub = publishDirectlyToGithub;
window.resetToOriginalCatalog = resetToOriginalCatalog;
window.handleSearch = handleSearch;
window.clearSearch = clearSearch;
window.handleCategoryFilter = handleCategoryFilter;
window.handleSort = handleSort;
window.closeAdminAlert = closeAdminAlert;

// Presupuestador de Reparaciones
window.switchCotizadorSubtab = switchCotizadorSubtab;
window.renderCotizador = renderCotizador;
window.toggleModelAccordion = toggleModelAccordion;
window.setAllCotizadorAccordions = setAllCotizadorAccordions;
window.selectCelularBrand = selectCelularBrand;
window.openNewBrandModal = openNewBrandModal;
window.closeNewBrandModal = closeNewBrandModal;
window.handleCreateBrand = handleCreateBrand;
window.deleteCelularBrand = deleteCelularBrand;
window.openAddCelularModelModal = openAddCelularModelModal;
window.closeAddCelularModelModal = closeAddCelularModelModal;
window.handleCreateCelularModel = handleCreateCelularModel;
window.renameCelularModel = renameCelularModel;
window.deleteCelularModel = deleteCelularModel;
window.updateCelularRepairPrice = updateCelularRepairPrice;
window.updateCelularRepairNote = updateCelularRepairNote;
window.updateCelularRepairName = updateCelularRepairName;
window.deleteCelularRepair = deleteCelularRepair;
window.openAddRepairModal = openAddRepairModal;
window.closeAddRepairModal = closeAddRepairModal;
window.handleSaveNewRepair = handleSaveNewRepair;
window.openNewDeviceModal = openNewDeviceModal;
window.closeNewDeviceModal = closeNewDeviceModal;
window.handleCreateDevice = handleCreateDevice;
window.renameDevice = renameDevice;
window.deleteDevice = deleteDevice;
window.updateDeviceRepairPrice = updateDeviceRepairPrice;
window.updateDeviceRepairNote = updateDeviceRepairNote;
window.updateDeviceRepairName = updateDeviceRepairName;
window.deleteDeviceRepair = deleteDeviceRepair;
window.updatePcRepairPrice = updatePcRepairPrice;
window.updatePcRepairNote = updatePcRepairNote;
window.updatePcRepairName = updatePcRepairName;
window.deletePcRepair = deletePcRepair;
window.saveGeneralSettings = saveGeneralSettings;
window.updateGeneralSettingField = updateGeneralSettingField;
window.openMassAdjustModal = openMassAdjustModal;
window.closeMassAdjustModal = closeMassAdjustModal;
window.handleApplyMassAdjust = handleApplyMassAdjust;
window.handleCotizadorSearch = handleCotizadorSearch;
window.clearCotizadorSearch = clearCotizadorSearch;
window.downloadCotizadorJs = downloadCotizadorJs;
window.openCotizadorCodeModal = openCotizadorCodeModal;
window.closeCotizadorCodeModal = closeCotizadorCodeModal;
window.copyCotizadorGeneratedCode = copyCotizadorGeneratedCode;
window.publishCotizadorDirectlyToGithub = publishCotizadorDirectlyToGithub;
window.resetToOriginalCotizador = resetToOriginalCotizador;
window.debouncedAutoSaveCotizador = debouncedAutoSaveCotizador;
window.duplicateCelularModel = duplicateCelularModel;
window.toggleCustomBrandInput = toggleCustomBrandInput;
window.updateWarrantyPreviewCell = updateWarrantyPreviewCell;

// Estética y Diseño de la Tienda
window.switchEsteticaSubtab = switchEsteticaSubtab;
window.renderEstetica = renderEstetica;
window.setEsteticaField = setEsteticaField;
window.moveSectionOrder = moveSectionOrder;
window.toggleSectionVisible = toggleSectionVisible;
window.updateNavTabField = updateNavTabField;
window.moveNavTabOrder = moveNavTabOrder;
window.addCustomNavTab = addCustomNavTab;
window.removeNavTab = removeNavTab;
window.handleBannerImageUpload = handleBannerImageUpload;
window.updateBannerPreviewLive = updateBannerPreviewLive;
window.updateInfoCardField = updateInfoCardField;
window.moveInfoCardOrder = moveInfoCardOrder;
window.addInfoCard = addInfoCard;
window.removeInfoCard = removeInfoCard;
window.updateReviewField = updateReviewField;
window.moveReviewOrder = moveReviewOrder;
window.addReviewItem = addReviewItem;
window.removeReviewItem = removeReviewItem;
window.updateThemeColorField = updateThemeColorField;
window.resetDefaultThemeColors = resetDefaultThemeColors;
window.saveAndPublishEstetica = saveAndPublishEstetica;
window.syncDescToTab3 = syncDescToTab3;
window.syncDescFromTab3 = syncDescFromTab3;
window.clearStoredToken = clearStoredToken;
window.updateWarrantyPercentInput = updateWarrantyPercentInput;
window.updateWarrantyLabelInput = updateWarrantyLabelInput;
window.saveWarrantyAdjustmentsSettings = saveWarrantyAdjustmentsSettings;
window.updateRepairPriceAndDiscount = updateRepairPriceAndDiscount;

// ========================================================
// 11. PRESUPUESTOS A MANO & ÓRDENES DE CELULARES (FIREBASE)
// ========================================================
const MQ_PUBLIC_ORIGIN_KEY = "nissa_public_quote_origin";

function getSavedPublicQuoteOrigin() {
  try {
    return typeof window !== "undefined" && window.localStorage
      ? String(window.localStorage.getItem(MQ_PUBLIC_ORIGIN_KEY) || "").trim()
      : "";
  } catch (e) {
    return "";
  }
}

function getPublicStoreBaseUrl(useCurrentOrigin = false) {
  if (typeof window === "undefined") {
    return "https://nissa.tienda/";
  }
  const savedCustom = !useCurrentOrigin ? getSavedPublicQuoteOrigin() : "";
  let origin = window.location.origin;
  let basePath = (window.location.pathname || "/").replace(/\/admin(?:\.html)?$/i, "/");
  if (!basePath.endsWith("/")) basePath += "/";

  if (savedCustom) {
    const withProto = /^https?:\/\//i.test(savedCustom) ? savedCustom : `https://${savedCustom}`;
    try {
      const parsed = new URL(withProto);
      origin = parsed.origin;
      const customPath = parsed.pathname && parsed.pathname !== "/" ? parsed.pathname : "";
      basePath = customPath ? (customPath.endsWith("/") ? customPath : `${customPath}/`) : "/";
    } catch (e) {}
  } else if (!useCurrentOrigin) {
    origin = origin.replace(/^(https?:\/\/)ais-dev-/i, "$1ais-pre-");
  }

  return `${origin}${basePath}`;
}

function buildManualQuoteShareUrl(quoteId) {
  return `${getPublicStoreBaseUrl(false)}?q=${encodeURIComponent(quoteId)}`;
}

function buildManualQuotePreviewUrl(quoteId) {
  return `${getPublicStoreBaseUrl(true)}?q=${encodeURIComponent(quoteId)}`;
}

function savePublicQuoteOrigin() {
  const input = document.getElementById("mq-custom-origin");
  if (!input) return;
  const raw = String(input.value || "").trim();
  if (!raw) {
    resetPublicQuoteOrigin();
    return;
  }
  const withProto = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
  try {
    const parsed = new URL(withProto);
    const normalized = `${parsed.origin}${parsed.pathname && parsed.pathname !== "/" ? parsed.pathname.replace(/\/+$/, "") : ""}`;
    window.localStorage.setItem(MQ_PUBLIC_ORIGIN_KEY, normalized);
    renderPresupuestosSection();
    showAlert(`✓ Dominio público guardado: ${normalized}`);
  } catch (e) {
    showAlert("⚠️ Ingresá un dominio o URL válida (ej: https://nissa.com.ar).");
  }
}

function resetPublicQuoteOrigin() {
  try {
    window.localStorage.removeItem(MQ_PUBLIC_ORIGIN_KEY);
  } catch (e) {}
  renderPresupuestosSection();
  showAlert("✓ Se restauró el link público automático.");
}

function formatQuotePrice(amount, currency = "ARS") {
  const num = Number(amount) || 0;
  const formatted = num.toLocaleString("es-AR");
  return currency === "USD" ? `USD ${formatted}` : `$${formatted}`;
}

function formatFirestoreDate(ts) {
  if (!ts) return "";
  try {
    if (typeof ts.toDate === "function") {
      return ts.toDate().toLocaleDateString("es-AR");
    }
    if (typeof ts === "object" && typeof ts.seconds === "number") {
      return new Date(ts.seconds * 1000).toLocaleDateString("es-AR");
    }
    const d = new Date(ts);
    return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString("es-AR");
  } catch (e) {
    return "";
  }
}

function formatFirestoreDateTime(ts) {
  if (!ts) return "";
  try {
    const d = typeof ts.toDate === "function"
      ? ts.toDate()
      : (typeof ts === "object" && typeof ts.seconds === "number" ? new Date(ts.seconds * 1000) : new Date(ts));
    if (Number.isNaN(d.getTime())) return "";
    return d.toLocaleString("es-AR", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch (e) {
    return "";
  }
}

function getManualQuoteStatusInfo(status) {
  switch (status) {
    case "aceptado":
      return { label: "Aceptado", icon: "✓", cls: "st-aceptado" };
    case "en_reparacion":
      return { label: "En reparación", icon: "🔧", cls: "st-en_reparacion" };
    case "listo":
      return { label: "Listo para retirar", icon: "✅", cls: "st-listo" };
    case "cancelado":
      return { label: "Cancelado", icon: "✕", cls: "st-cancelado" };
    default:
      return { label: "Pendiente", icon: "⏳", cls: "st-pendiente" };
  }
}

function getQuoteWhatsAppHref(q) {
  if (!q) return "#";
  const link = buildManualQuoteShareUrl(q.id);
  const businessName = (currentSiteConfig && currentSiteConfig.brand && currentSiteConfig.brand.name)
    || (currentCotizador && currentCotizador.businessName)
    || "NISSA";
  const fullModel = [q.deviceBrand, q.deviceModel].filter(Boolean).join(" ");
  const subEntry = quoteSubmissionsCache.get(String(q.id));
  const sub = subEntry && subEntry.data ? subEntry.data : null;

  const text = `Hola! Te envío el presupuesto ${q.quoteNumber || ""} de *${businessName}* para tu *${fullModel}*:\n` +
    `• Trabajo: ${q.repairTitle}\n` +
    `• Total: ${formatQuotePrice(q.estimatedPrice, q.currency)}\n` +
    (q.warrantyText ? `• Garantía: ${q.warrantyText}\n` : "") +
    (q.estimatedTime ? `• Demora estimada: ${q.estimatedTime}\n` : "") +
    `\nIngresá a este link para ver el detalle, aceptar el presupuesto y completar tus datos${q.requireDeviceAccess !== false ? " (y clave/PIN o patrón si hace falta para probarlo)" : ""}:\n${link}`;

  const cleanPhone = sub && sub.customerPhone ? String(sub.customerPhone).replace(/\D/g, "") : "";
  return cleanPhone
    ? `https://wa.me/${cleanPhone}?text=${encodeURIComponent(text)}`
    : `https://wa.me/?text=${encodeURIComponent(text)}`;
}

function getClientReplyWhatsAppHref(sub, q) {
  if (!sub || !sub.customerPhone) return "";
  const cleanPhone = String(sub.customerPhone).replace(/\D/g, "");
  if (!cleanPhone) return "";
  const fullModel = [q.deviceBrand, q.deviceModel].filter(Boolean).join(" ");
  const msg = `Hola ${sub.customerName || ""}! Te escribimos desde NISSA por tu ${fullModel} (${q.quoteNumber || ""}).`;
  return `https://wa.me/${cleanPhone}?text=${encodeURIComponent(msg)}`;
}

function stopManualQuotesSubscription() {
  if (typeof mqQuotesUnsubscribe === "function") {
    try {
      mqQuotesUnsubscribe();
    } catch (e) {}
    mqQuotesUnsubscribe = null;
  }
}

function loadQuoteSubmissionIfNeeded(quoteId, force = false) {
  const key = String(quoteId);
  const current = quoteSubmissionsCache.get(key);
  if (!force && current && (current.loading || current.loaded)) return;

  quoteSubmissionsCache.set(key, {
    loading: true,
    loaded: false,
    data: current ? current.data : null,
    error: "",
  });

  getFirebaseQuotesModule()
    .then((fq) => fq.getQuoteSubmission(key))
    .then((data) => {
      quoteSubmissionsCache.set(key, {
        loading: false,
        loaded: true,
        data,
        error: "",
      });
      if (activeAdminSection === "presupuestos") {
        updateManualQuotesListDomOnly();
      }
    })
    .catch(() => {
      quoteSubmissionsCache.set(key, {
        loading: false,
        loaded: true,
        data: null,
        error: "No se pudieron cargar los datos del cliente.",
      });
      if (activeAdminSection === "presupuestos") {
        updateManualQuotesListDomOnly();
      }
    });
}

async function startManualQuotesSubscription() {
  if (mqQuotesUnsubscribe || !mqAuthUser) return;
  try {
    const fq = await getFirebaseQuotesModule();
    if (mqQuotesUnsubscribe || !mqAuthUser) return;
    mqQuotesUnsubscribe = fq.subscribeManualQuotes(
      (items) => {
        manualQuotesList = Array.isArray(items) ? items : [];
        manualQuotesList.forEach((q) => {
          if (q.status !== "pendiente" || expandedManualQuotes.has(String(q.id))) {
            loadQuoteSubmissionIfNeeded(q.id);
          }
        });
        if (activeAdminSection === "presupuestos") {
          updateManualQuotesListDomOnly();
        }
      },
      (err) => {
        const msg = err && err.message ? err.message : "No se pudieron sincronizar los presupuestos.";
        if (!msg.startsWith("{")) {
          showAlert(`⚠️ ${msg}`);
        }
      }
    );
  } catch (err) {
    console.warn("No se pudo iniciar suscripción de presupuestos:", err);
  }
}

function loadInitialManualQuotes() {
  if (!mqAuthUnsubscribe) {
    getFirebaseQuotesModule()
      .then((fq) => {
        if (mqAuthUnsubscribe) return;
        mqAuthUnsubscribe = fq.subscribeAdminAuth((user) => {
          mqAuthReady = true;
          mqAuthUser = fq.isAuthorizedAdminUser(user) ? user : null;
          if (mqAuthUser) {
            mqAuthError = "";
            startManualQuotesSubscription();
          } else {
            stopManualQuotesSubscription();
            manualQuotesList = [];
            quoteSubmissionsCache.clear();
          }
          if (activeAdminSection === "presupuestos") {
            renderPresupuestosSection();
          }
        });
      })
      .catch((err) => {
        mqAuthReady = true;
        mqAuthUser = null;
        mqAuthError = err instanceof Error ? err.message : "No se pudo conectar con la base de datos en la nube.";
        if (activeAdminSection === "presupuestos") {
          renderPresupuestosSection();
        }
      });
  } else if (mqAuthUser && !mqQuotesUnsubscribe) {
    startManualQuotesSubscription();
  }
}

async function handleMqGoogleSignIn() {
  if (mqAuthBusy) return;
  mqAuthBusy = true;
  mqAuthError = "";
  renderPresupuestosSection();
  try {
    const fq = await getFirebaseQuotesModule();
    const user = await fq.signInAdminWithGoogle();
    mqAuthUser = user;
    startManualQuotesSubscription();
    showAlert("✓ Cuenta Google conectada para presupuestos a mano.");
  } catch (err) {
    mqAuthError = err instanceof Error ? err.message : "No se pudo iniciar sesión con Google.";
    showAlert(`⚠️ ${mqAuthError}`);
  } finally {
    mqAuthBusy = false;
    renderPresupuestosSection();
  }
}

async function handleMqGoogleSignOut() {
  try {
    stopManualQuotesSubscription();
    const fq = await getFirebaseQuotesModule();
    await fq.signOutAdminGoogle();
    mqAuthUser = null;
    manualQuotesList = [];
    quoteSubmissionsCache.clear();
    lastGeneratedQuoteId = null;
    lastGeneratedQuoteObj = null;
    renderPresupuestosSection();
    showAlert("Sesión de Google cerrada.");
  } catch (err) {
    showAlert("⚠️ No se pudo cerrar la sesión de Google.");
  }
}

function syncManualQuoteFormDraft() {
  const brandEl = document.getElementById("mq-brand");
  const modelEl = document.getElementById("mq-model");
  const workEl = document.getElementById("mq-work");
  const diagEl = document.getElementById("mq-diagnosis");
  const priceEl = document.getElementById("mq-price");
  const currEl = document.getElementById("mq-currency");
  const warrEl = document.getElementById("mq-warranty");
  const timeEl = document.getElementById("mq-time");
  const notesEl = document.getElementById("mq-notes");
  const accessEl = document.getElementById("mq-require-access");

  if (!modelEl) return;
  mqFormDraft = {
    deviceBrand: brandEl ? brandEl.value : mqFormDraft.deviceBrand,
    deviceModel: modelEl.value,
    repairTitle: workEl ? workEl.value : mqFormDraft.repairTitle,
    diagnosis: diagEl ? diagEl.value : mqFormDraft.diagnosis,
    estimatedPrice: priceEl ? priceEl.value : mqFormDraft.estimatedPrice,
    currency: currEl ? currEl.value : mqFormDraft.currency,
    warrantyText: warrEl ? warrEl.value : mqFormDraft.warrantyText,
    estimatedTime: timeEl ? timeEl.value : mqFormDraft.estimatedTime,
    notesForClient: notesEl ? notesEl.value : mqFormDraft.notesForClient,
    requireDeviceAccess: accessEl ? Boolean(accessEl.checked) : mqFormDraft.requireDeviceAccess,
  };
}

function renderPatternSvgMarkup(pattern) {
  if (!Array.isArray(pattern) || pattern.length === 0) return "";
  // Indices 0..8 matching src/presupuestoPage.ts
  const coords = {
    0: [20, 20], 1: [54, 20], 2: [88, 20],
    3: [20, 54], 4: [54, 54], 5: [88, 54],
    6: [20, 88], 7: [54, 88], 8: [88, 88],
  };

  const normalized = pattern.map((n) => Number(n)).filter((n) => Number.isInteger(n) && n >= 0 && n <= 8);
  if (normalized.length === 0) return "";

  const lines = [];
  for (let i = 0; i < normalized.length - 1; i++) {
    const a = coords[normalized[i]];
    const b = coords[normalized[i + 1]];
    if (a && b) {
      lines.push(`<line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" stroke="#0284c7" stroke-width="3.5" stroke-linecap="round" />`);
    }
  }

  const first = normalized[0];
  const last = normalized[normalized.length - 1];

  let dotsSvg = "";
  for (let d = 0; d <= 8; d++) {
    const [cx, cy] = coords[d];
    const orderIdx = normalized.indexOf(d);
    const active = orderIdx !== -1;
    const isStart = d === first;
    const isEnd = d === last && normalized.length > 1;
    const fill = isStart ? "#16a34a" : (isEnd ? "#0f172a" : (active ? "#0284c7" : "#cbd5e1"));
    const r = active ? 8 : 4;
    dotsSvg += `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${fill}" />`;
    if (isStart) {
      dotsSvg += `<circle cx="${cx}" cy="${cy}" r="12" fill="none" stroke="#16a34a" stroke-width="1.8" opacity="0.55" />`;
    }
    if (active) {
      dotsSvg += `<text x="${cx}" y="${cy + 3.5}" text-anchor="middle" font-size="9" font-weight="800" fill="#ffffff">${orderIdx + 1}</text>`;
    }
  }

  const humanSeq = normalized.map((n) => n + 1).join(" → ");
  return `
    <svg class="mq-pattern-svg" viewBox="0 0 108 108" aria-label="Patrón de desbloqueo ${escapeHtml(humanSeq)}">
      ${lines.join("")}
      ${dotsSvg}
    </svg>
  `;
}

function startNewManualQuote() {
  mqFormDraft = {
    deviceBrand: "",
    deviceModel: "",
    repairTitle: "",
    diagnosis: "",
    estimatedPrice: "",
    currency: "ARS",
    warrantyText: "30 días de garantía",
    estimatedTime: "",
    notesForClient: "",
    requireDeviceAccess: true,
  };
  renderPresupuestosSection();
  const input = document.getElementById("mq-brand") || document.getElementById("mq-model");
  if (input) input.focus();
}

async function handleSaveManualQuote(e) {
  if (e) e.preventDefault();
  if (mqSubmitting) return;
  syncManualQuoteFormDraft();

  const deviceBrand = String(mqFormDraft.deviceBrand || "").trim();
  const deviceModel = String(mqFormDraft.deviceModel || "").trim();
  const repairTitle = String(mqFormDraft.repairTitle || "").trim();
  const diagnosis = String(mqFormDraft.diagnosis || "").trim();
  const priceNum = Number(mqFormDraft.estimatedPrice);
  const currency = mqFormDraft.currency === "USD" ? "USD" : "ARS";
  const warrantyText = String(mqFormDraft.warrantyText || "").trim();
  const estimatedTime = String(mqFormDraft.estimatedTime || "").trim();
  const notesForClient = String(mqFormDraft.notesForClient || "").trim();
  const requireDeviceAccess = Boolean(mqFormDraft.requireDeviceAccess);

  if (!deviceModel || !repairTitle || Number.isNaN(priceNum) || priceNum <= 0) {
    showAlert("⚠️ Completá modelo del celular, trabajo a realizar y un precio válido.");
    return;
  }

  mqSubmitting = true;
  renderPresupuestosSection();

  try {
    const fq = await getFirebaseQuotesModule();
    const created = await fq.createManualQuote({
      deviceBrand,
      deviceModel,
      repairTitle,
      diagnosis,
      estimatedPrice: priceNum,
      currency,
      warrantyText,
      estimatedTime,
      notesForClient,
      requireDeviceAccess,
    });

    lastGeneratedQuoteId = created.id;
    lastGeneratedQuoteObj = created;
    expandedManualQuotes.add(String(created.id));
    mqFormDraft = {
      deviceBrand: "",
      deviceModel: "",
      repairTitle: "",
      diagnosis: "",
      estimatedPrice: "",
      currency: "ARS",
      warrantyText: "30 días de garantía",
      estimatedTime: "",
      notesForClient: "",
      requireDeviceAccess: true,
    };
    showAlert(`✓ Presupuesto ${created.quoteNumber} creado. Copiá el link o envialo por WhatsApp.`);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "No se pudo guardar el presupuesto.";
    showAlert(`⚠️ ${msg.startsWith("{") ? "Error de permisos al guardar el presupuesto." : msg}`);
  } finally {
    mqSubmitting = false;
    renderPresupuestosSection();
  }
}

function copyManualQuoteLink(id) {
  const link = buildManualQuoteShareUrl(id);
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(link).then(() => {
      showAlert("✓ Link del presupuesto copiado al portapapeles.");
    }).catch(() => {
      showAlert("Link generado: " + link);
    });
  } else {
    showAlert("Link generado: " + link);
  }
}

function copyQuotePin(val) {
  if (!val) return;
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(String(val)).then(() => {
      showAlert("✓ Clave / PIN copiado al portapapeles.");
    }).catch(() => {});
  }
}

async function handleManualQuoteStatusChange(id, newStatus) {
  try {
    const fq = await getFirebaseQuotesModule();
    await fq.updateManualQuoteStatus(id, newStatus);
    const info = getManualQuoteStatusInfo(newStatus);
    showAlert(`✓ Estado actualizado a "${info.label}".`);
  } catch (err) {
    showAlert("⚠️ No se pudo actualizar el estado del presupuesto.");
  }
}

function requestDeleteManualQuote(id) {
  pendingDeleteQuoteIds.add(String(id));
  updateManualQuotesListDomOnly();
}

function cancelDeleteManualQuote(id) {
  pendingDeleteQuoteIds.delete(String(id));
  updateManualQuotesListDomOnly();
}

async function confirmDeleteManualQuote(id) {
  pendingDeleteQuoteIds.delete(String(id));
  try {
    const fq = await getFirebaseQuotesModule();
    await fq.deleteManualQuote(id);
    if (lastGeneratedQuoteId === id) {
      lastGeneratedQuoteId = null;
      lastGeneratedQuoteObj = null;
    }
    quoteSubmissionsCache.delete(String(id));
    showAlert("✓ Presupuesto eliminado.");
  } catch (err) {
    showAlert("⚠️ No se pudo eliminar el presupuesto.");
  }
}

function toggleManualQuoteAccordion(id, cardEl) {
  const key = String(id);
  if (expandedManualQuotes.has(key)) {
    expandedManualQuotes.delete(key);
    if (cardEl) cardEl.classList.add("is-collapsed");
  } else {
    expandedManualQuotes.add(key);
    if (cardEl) cardEl.classList.remove("is-collapsed");
    loadQuoteSubmissionIfNeeded(key);
  }
}

function toggleQuotePinReveal(id) {
  const key = String(id);
  if (revealedQuotePins.has(key)) revealedQuotePins.delete(key);
  else revealedQuotePins.add(key);
  updateManualQuotesListDomOnly();
}

function setManualQuoteStatusFilter(status) {
  manualQuoteStatusFilter = status;
  updateManualQuotesListDomOnly();
}

function handleManualQuoteSearch(val) {
  manualQuoteSearchTerm = String(val || "").trim().toLowerCase();
  updateManualQuotesListDomOnly();
}

function buildQuotesListMarkup() {
  const filtered = manualQuotesList.filter((q) => {
    if (manualQuoteStatusFilter !== "todos" && q.status !== manualQuoteStatusFilter) return false;
    if (!manualQuoteSearchTerm) return true;
    const subEntry = quoteSubmissionsCache.get(String(q.id));
    const sub = subEntry && subEntry.data ? subEntry.data : null;
    const hay = `${q.quoteNumber || ""} ${q.deviceBrand || ""} ${q.deviceModel || ""} ${q.repairTitle || ""} ${sub?.customerName || ""} ${sub?.customerPhone || ""}`.toLowerCase();
    return hay.includes(manualQuoteSearchTerm);
  });

  if (filtered.length === 0) {
    return {
      count: 0,
      html: `<div class="empty-state" style="padding: 28px 16px; margin: 10px 0;">
        <h3>${manualQuotesList.length === 0 ? "Todavía no creaste presupuestos a mano" : "Sin coincidencias"}</h3>
        <p>${manualQuotesList.length === 0 ? "Completá el formulario de la izquierda para generar tu primer link compartible." : "Probá cambiando el filtro o el texto de búsqueda."}</p>
      </div>`,
    };
  }

  const cardsHtml = filtered.map((q) => {
    const id = String(q.id);
    const isExpanded = expandedManualQuotes.has(id);
    const st = getManualQuoteStatusInfo(q.status);
    const fullModel = [q.deviceBrand, q.deviceModel].filter(Boolean).join(" ");
    const dateStr = formatFirestoreDate(q.createdAt);
    const qLink = buildManualQuotePreviewUrl(id);
    const qWa = getQuoteWhatsAppHref(q);
    const pinRevealed = revealedQuotePins.has(id);
    const isConfirmingDelete = pendingDeleteQuoteIds.has(id);

    const subEntry = quoteSubmissionsCache.get(id);
    const sub = subEntry && subEntry.data ? subEntry.data : null;
    const subLoading = Boolean(subEntry && subEntry.loading);

    let clientBlockHtml = `<p style="font-size:12.5px; color:#64748b; margin:0;">El cliente aún no aceptó el presupuesto ni cargó sus datos.</p>`;
    if (subLoading && !sub) {
      clientBlockHtml = `<p style="font-size:12.5px; color:#64748b; margin:0;">Cargando datos del cliente...</p>`;
    } else if (sub) {
      let lockDetailHtml = `<span style="font-size:12.5px; color:#475569;">Sin clave / equipo desbloqueado</span>`;
      if (sub.unlockMethod === "pattern" && Array.isArray(sub.unlockPattern) && sub.unlockPattern.length > 0) {
        const humanSeq = sub.unlockPattern.map((n) => Number(n) + 1).join(" → ");
        lockDetailHtml = `
          <div>
            <div style="font-size:12.5px; font-weight:800; color:#0f172a; font-variant-numeric:tabular-nums;">Patrón: ${escapeHtml(humanSeq)}</div>
            <div class="mq-pattern-preview-wrap">
              ${renderPatternSvgMarkup(sub.unlockPattern)}
              <span style="font-size:11.5px; color:#64748b; line-height:1.4;">Círculo verde = punto 1 (inicio).<br>Seguí los números en orden.</span>
            </div>
          </div>
        `;
      } else if ((sub.unlockMethod === "pin" || sub.unlockMethod === "password") && sub.unlockCode) {
        const safeCode = escapeHtml(sub.unlockCode);
        const masked = "•".repeat(Math.min(Math.max(String(sub.unlockCode).length, 4), 10));
        lockDetailHtml = `
          <div class="mq-pin-code-box">
            <span style="font-size:11.5px; font-weight:700; color:#475569;">${sub.unlockMethod === "pin" ? "PIN:" : "Clave:"}</span>
            <span class="mq-pin-value">${pinRevealed ? safeCode : masked}</span>
            <button type="button" class="btn btn-xs btn-outline" onclick="toggleQuotePinReveal('${escapeHtml(id)}')">${pinRevealed ? "Ocultar" : "Ver"}</button>
            <button type="button" class="btn btn-xs btn-secondary" onclick="copyQuotePin('${safeCode}')">📋 Copiar</button>
          </div>
        `;
      }

      const replyWa = getClientReplyWhatsAppHref(sub, q);
      const submittedAtStr = formatFirestoreDateTime(sub.submittedAt);

      clientBlockHtml = `
        <div class="mq-kv"><span>Cliente</span><strong>${escapeHtml(sub.customerName || "-")}</strong></div>
        <div class="mq-kv">
          <span>Teléfono</span>
          <strong>
            ${replyWa
              ? `<a href="${escapeHtml(replyWa)}" target="_blank" rel="noopener noreferrer" style="color:#0369a1; text-decoration:underline;">${escapeHtml(sub.customerPhone)}</a>`
              : escapeHtml(sub.customerPhone || "-")}
          </strong>
        </div>
        ${sub.customerDni ? `<div class="mq-kv"><span>DNI</span><strong>${escapeHtml(sub.customerDni)}</strong></div>` : ""}
        ${sub.deviceColorOrImei ? `<div class="mq-kv"><span>Color / Detalle</span><strong>${escapeHtml(sub.deviceColorOrImei)}</strong></div>` : ""}
        ${sub.customerNotes ? `<div class="mq-kv"><span>Notas</span><strong>${escapeHtml(sub.customerNotes)}</strong></div>` : ""}
        ${submittedAtStr ? `<div class="mq-kv"><span>Confirmado</span><strong>${escapeHtml(submittedAtStr)}</strong></div>` : ""}
        <div class="mq-unlock-box">
          <div style="font-size:11.5px; font-weight:700; color:#475569; margin-bottom:4px;">Desbloqueo del equipo:</div>
          ${lockDetailHtml}
        </div>
      `;
    }

    return `
      <div class="model-card model-accordion ${isExpanded ? "" : "is-collapsed"}" data-mq-id="${escapeHtml(id)}">
        <div class="model-card-header" onclick="toggleManualQuoteAccordion('${escapeHtml(id)}', this.parentElement)">
          <div>
            <div class="model-title">
              <span class="model-accordion-chevron" aria-hidden="true">▸</span>
              <span>${escapeHtml(q.quoteNumber || id)} · ${escapeHtml(fullModel)}</span>
            </div>
            <div class="mq-card-header-meta">
              <span class="mq-status-text ${st.cls}">${st.icon} ${escapeHtml(st.label)}</span>
              <span aria-hidden="true">·</span>
              <strong>${escapeHtml(formatQuotePrice(q.estimatedPrice, q.currency))}</strong>
              ${sub && sub.customerName ? `<span aria-hidden="true">·</span><span>${escapeHtml(sub.customerName)}</span>` : ""}
              ${dateStr ? `<span aria-hidden="true">·</span><span>${escapeHtml(dateStr)}</span>` : ""}
            </div>
          </div>
          <div class="model-actions" onclick="event.stopPropagation()">
            <button type="button" class="btn btn-xs btn-outline" onclick="copyManualQuoteLink('${escapeHtml(id)}')">📋 Link</button>
            <a href="${escapeHtml(qWa)}" target="_blank" rel="noopener noreferrer" class="btn btn-xs btn-success" style="text-decoration:none;">💬 WhatsApp</a>
          </div>
        </div>

        <div class="model-accordion-body">
          <div class="mq-detail-grid">
            <div class="mq-detail-block">
              <h4>Detalle técnico</h4>
              <div class="mq-kv"><span>Equipo</span><strong>${escapeHtml(fullModel)}</strong></div>
              <div class="mq-kv"><span>Trabajo</span><strong>${escapeHtml(q.repairTitle)}</strong></div>
              ${q.diagnosis ? `<div class="mq-kv"><span>Diagnóstico</span><strong>${escapeHtml(q.diagnosis)}</strong></div>` : ""}
              <div class="mq-kv"><span>Precio</span><strong>${escapeHtml(formatQuotePrice(q.estimatedPrice, q.currency))}</strong></div>
              ${q.warrantyText ? `<div class="mq-kv"><span>Garantía</span><strong>${escapeHtml(q.warrantyText)}</strong></div>` : ""}
              ${q.estimatedTime ? `<div class="mq-kv"><span>Demora</span><strong>${escapeHtml(q.estimatedTime)}</strong></div>` : ""}
              ${q.notesForClient ? `<div class="mq-kv"><span>Obs. taller</span><strong>${escapeHtml(q.notesForClient)}</strong></div>` : ""}
              <div class="mq-kv"><span>Pide clave/patrón</span><strong>${q.requireDeviceAccess !== false ? "Sí" : "No"}</strong></div>
            </div>

            <div class="mq-detail-block">
              <h4>Datos del cliente y desbloqueo</h4>
              ${clientBlockHtml}
            </div>
          </div>

          <div class="mq-card-footer-actions">
            <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
              <label style="font-size:12px; font-weight:700; color:#475569;">Estado:</label>
              <select style="width:auto; padding:5px 10px; font-size:12.5px;" onchange="handleManualQuoteStatusChange('${escapeHtml(id)}', this.value)">
                <option value="pendiente" ${q.status === "pendiente" ? "selected" : ""}>⏳ Pendiente</option>
                <option value="aceptado" ${q.status === "aceptado" ? "selected" : ""}>✓ Aceptado</option>
                <option value="en_reparacion" ${q.status === "en_reparacion" ? "selected" : ""}>🔧 En reparación</option>
                <option value="listo" ${q.status === "listo" ? "selected" : ""}>✅ Listo para retirar</option>
                <option value="cancelado" ${q.status === "cancelado" ? "selected" : ""}>✕ Cancelado</option>
              </select>
            </div>
            <div style="display:flex; gap:8px; flex-wrap:wrap; align-items:center;">
              <a href="${escapeHtml(qLink)}" target="_blank" rel="noopener noreferrer" class="btn btn-xs btn-secondary" style="text-decoration:none;">👁️ Vista cliente</a>
              ${isConfirmingDelete
                ? `<span style="font-size:12px; font-weight:700; color:#dc2626;">¿Eliminar?</span>
                   <button type="button" class="btn btn-xs btn-danger" onclick="confirmDeleteManualQuote('${escapeHtml(id)}')">Sí, borrar</button>
                   <button type="button" class="btn btn-xs btn-secondary" onclick="cancelDeleteManualQuote('${escapeHtml(id)}')">No</button>`
                : `<button type="button" class="btn btn-xs btn-danger-ghost" onclick="requestDeleteManualQuote('${escapeHtml(id)}')">🗑️ Eliminar</button>`}
            </div>
          </div>
        </div>
      </div>
    `;
  }).join("");

  return { count: filtered.length, html: cardsHtml };
}

function updateManualQuotesListDomOnly() {
  const countEl = document.getElementById("mq-list-count-title");
  const listEl = document.getElementById("mq-quotes-list");
  const tabsEl = document.getElementById("mq-status-tabs");
  if (!listEl) {
    renderPresupuestosSection();
    return;
  }

  const { count, html } = buildQuotesListMarkup();
  if (countEl) countEl.textContent = `Presupuestos guardados (${count})`;
  listEl.innerHTML = html;

  if (tabsEl) {
    const buttons = tabsEl.querySelectorAll(".mq-status-tab");
    buttons.forEach((btn) => {
      const st = btn.getAttribute("data-status");
      btn.classList.toggle("active", st === manualQuoteStatusFilter);
    });
  }
}

function renderPresupuestosSection() {
  const container = document.getElementById("presupuestos-content-area");
  if (!container) return;

  if (!mqAuthReady) {
    container.innerHTML = `
      <div class="mq-auth-gate">
        <h3>Verificando conexión...</h3>
        <p>Cargando el sistema seguro de presupuestos en la nube.</p>
      </div>
    `;
    return;
  }

  if (!mqAuthUser) {
    container.innerHTML = `
      <div class="mq-auth-gate">
        <h3>🔐 Conectá tu cuenta Google de administrador</h3>
        <p>
          Los datos de los clientes, claves PIN y patrones de desbloqueo se guardan cifrados en la nube para que los recibas al instante en cualquier dispositivo.<br><br>
          Iniciá sesión con <strong>${escapeHtml(getMqAdminEmail())}</strong> para crear y ver presupuestos a mano.
        </p>
        ${mqAuthError ? `<div class="error-msg" style="margin-bottom:14px;">⚠️ ${escapeHtml(mqAuthError)}</div>` : ""}
        <button type="button" class="btn btn-primary" onclick="handleMqGoogleSignIn()" ${mqAuthBusy ? "disabled" : ""}>
          ${mqAuthBusy ? "Conectando con Google..." : "🔑 Conectar con Google"}
        </button>
      </div>
    `;
    return;
  }

  const activeShareQuote = lastGeneratedQuoteId
    ? (manualQuotesList.find((q) => String(q.id) === String(lastGeneratedQuoteId)) || lastGeneratedQuoteObj)
    : null;
  const shareUrl = activeShareQuote ? buildManualQuoteShareUrl(activeShareQuote.id) : "";
  const previewUrl = activeShareQuote ? buildManualQuotePreviewUrl(activeShareQuote.id) : "";
  const savedCustomOrigin = getSavedPublicQuoteOrigin();
  const waHref = activeShareQuote ? getQuoteWhatsAppHref(activeShareQuote) : "#";
  const { count, html: listHtml } = buildQuotesListMarkup();

  container.innerHTML = `
    <div class="mq-auth-bar">
      <div class="mq-auth-user">
        <span style="color:#16a34a; font-weight:800;">● Sincronización activa</span>
        <span>·</span>
        <span>${escapeHtml(mqAuthUser.email || getMqAdminEmail())}</span>
      </div>
      <button type="button" class="btn btn-xs btn-outline" onclick="handleMqGoogleSignOut()">
        Desconectar Google
      </button>
    </div>

    <div class="mq-layout">
      <div class="mq-panel">
        <h3 class="mq-panel-title">Crear presupuesto a mano</h3>
        <p class="mq-panel-sub">Completá los datos del celular a reparar para generar el link único de aceptación.</p>

        <form id="mq-form" onsubmit="handleSaveManualQuote(event)">
          <div class="mq-grid-2">
            <div class="form-group">
              <label for="mq-brand">Marca</label>
              <input type="text" id="mq-brand" list="mq-brands-list" placeholder="Ej: Apple, Samsung, Motorola" value="${escapeHtml(mqFormDraft.deviceBrand)}" oninput="syncManualQuoteFormDraft()">
              <datalist id="mq-brands-list">
                <option value="Apple">
                <option value="Samsung">
                <option value="Motorola">
                <option value="Xiaomi">
                <option value="Huawei">
                <option value="Realme">
                <option value="LG">
              </datalist>
            </div>
            <div class="form-group">
              <label for="mq-model">Modelo <span class="req">*</span></label>
              <input type="text" id="mq-model" required placeholder="Ej: iPhone 13 Pro / Galaxy A54" value="${escapeHtml(mqFormDraft.deviceModel)}" oninput="syncManualQuoteFormDraft()">
            </div>
          </div>

          <div class="form-group">
            <label for="mq-work">Trabajo / Reparación <span class="req">*</span></label>
            <input type="text" id="mq-work" required placeholder="Ej: Cambio de módulo OLED original + sellado" value="${escapeHtml(mqFormDraft.repairTitle)}" oninput="syncManualQuoteFormDraft()">
          </div>

          <div class="mq-grid-2">
            <div class="form-group">
              <label for="mq-price">Precio estimado <span class="req">*</span></label>
              <input type="number" id="mq-price" required min="1" step="100" placeholder="95000" value="${escapeHtml(mqFormDraft.estimatedPrice)}" oninput="syncManualQuoteFormDraft()">
            </div>
            <div class="form-group">
              <label for="mq-currency">Moneda</label>
              <select id="mq-currency" onchange="syncManualQuoteFormDraft()">
                <option value="ARS" ${mqFormDraft.currency === "ARS" ? "selected" : ""}>Pesos ($ ARS)</option>
                <option value="USD" ${mqFormDraft.currency === "USD" ? "selected" : ""}>Dólares (USD)</option>
              </select>
            </div>
          </div>

          <div class="mq-grid-2">
            <div class="form-group">
              <label for="mq-warranty">Garantía</label>
              <input type="text" id="mq-warranty" placeholder="Ej: 30 días de garantía" value="${escapeHtml(mqFormDraft.warrantyText)}" oninput="syncManualQuoteFormDraft()">
            </div>
            <div class="form-group">
              <label for="mq-time">Demora estimada</label>
              <input type="text" id="mq-time" placeholder="Ej: En el día (2 a 3 hs)" value="${escapeHtml(mqFormDraft.estimatedTime)}" oninput="syncManualQuoteFormDraft()">
            </div>
          </div>

          <div class="form-group">
            <label for="mq-diagnosis">Diagnóstico / falla observada</label>
            <input type="text" id="mq-diagnosis" placeholder="Ej: Pantalla trizada sin imagen, táctil sin respuesta" value="${escapeHtml(mqFormDraft.diagnosis)}" oninput="syncManualQuoteFormDraft()">
          </div>

          <div class="form-group">
            <label for="mq-notes">Observaciones para el cliente</label>
            <textarea id="mq-notes" rows="2" placeholder="Ej: Sujeto a verificación de placa. Se requiere clave o patrón para testeo posterior." oninput="syncManualQuoteFormDraft()">${escapeHtml(mqFormDraft.notesForClient)}</textarea>
          </div>

          <label class="mq-checkbox-box">
            <input type="checkbox" id="mq-require-access" ${mqFormDraft.requireDeviceAccess ? "checked" : ""} onchange="syncManualQuoteFormDraft()">
            <span>Solicitar clave, PIN o patrón de desbloqueo al cliente cuando acepte</span>
          </label>

          <button type="submit" class="btn btn-primary btn-block" ${mqSubmitting ? "disabled" : ""}>
            ${mqSubmitting ? "Guardando presupuesto..." : "✨ Crear presupuesto y generar link"}
          </button>
        </form>

        ${activeShareQuote ? `
          <div class="mq-share-box" id="mq-created-link-box">
            <div style="font-size:12.5px; font-weight:800; color:#0f172a;">Link corto listo para enviar (${escapeHtml(activeShareQuote.quoteNumber || activeShareQuote.id)})</div>
            <div class="mq-share-url-row">
              <input type="text" readonly value="${escapeHtml(shareUrl)}" onclick="this.select()">
            </div>
            <div class="mq-share-actions">
              <button type="button" class="btn btn-sm btn-primary" onclick="copyManualQuoteLink('${escapeHtml(activeShareQuote.id)}')">📋 Copiar link</button>
              <a href="${escapeHtml(waHref)}" target="_blank" rel="noopener noreferrer" class="btn btn-sm btn-success" style="text-decoration:none;">💬 Enviar por WhatsApp</a>
              <a href="${escapeHtml(previewUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-sm btn-secondary" style="text-decoration:none;">👁️ Ver como cliente</a>
            </div>
            <details style="margin-top:10px; font-size:12px; color:#475569;">
              <summary style="cursor:pointer; font-weight:700; color:#334155;">🌐 Dominio propio más corto (opcional)</summary>
              <div style="display:flex; gap:6px; margin-top:6px; align-items:center; flex-wrap:wrap;">
                <input type="text" id="mq-custom-origin" placeholder="Ej: https://nissa.com.ar" value="${escapeHtml(savedCustomOrigin)}" style="flex:1; min-width:180px; font-size:12px; padding:6px 8px;">
                <button type="button" class="btn btn-xs btn-primary" onclick="savePublicQuoteOrigin()">Guardar</button>
                ${savedCustomOrigin ? `<button type="button" class="btn btn-xs btn-secondary" onclick="resetPublicQuoteOrigin()">Auto</button>` : ""}
              </div>
            </details>
          </div>
        ` : ""}
      </div>

      <div class="mq-panel">
        <div class="mq-list-toolbar">
          <div>
            <h3 class="mq-panel-title" id="mq-list-count-title" style="margin:0;">Presupuestos guardados (${count})</h3>
          </div>
          <div class="mq-status-tabs" id="mq-status-tabs">
            <button type="button" class="mq-status-tab ${manualQuoteStatusFilter === "todos" ? "active" : ""}" data-status="todos" onclick="setManualQuoteStatusFilter('todos')">Todos</button>
            <button type="button" class="mq-status-tab ${manualQuoteStatusFilter === "pendiente" ? "active" : ""}" data-status="pendiente" onclick="setManualQuoteStatusFilter('pendiente')">Pendientes</button>
            <button type="button" class="mq-status-tab ${manualQuoteStatusFilter === "aceptado" ? "active" : ""}" data-status="aceptado" onclick="setManualQuoteStatusFilter('aceptado')">Aceptados</button>
            <button type="button" class="mq-status-tab ${manualQuoteStatusFilter === "en_reparacion" ? "active" : ""}" data-status="en_reparacion" onclick="setManualQuoteStatusFilter('en_reparacion')">En reparación</button>
            <button type="button" class="mq-status-tab ${manualQuoteStatusFilter === "listo" ? "active" : ""}" data-status="listo" onclick="setManualQuoteStatusFilter('listo')">Listos</button>
            <button type="button" class="mq-status-tab ${manualQuoteStatusFilter === "cancelado" ? "active" : ""}" data-status="cancelado" onclick="setManualQuoteStatusFilter('cancelado')">Cancelados</button>
          </div>
        </div>

        <div class="search-wrap" style="margin-bottom: 14px; max-width: 100%;">
          <span class="search-icon">🔍</span>
          <input type="text" placeholder="Buscar por código, marca, modelo, trabajo o cliente..." value="${escapeHtml(manualQuoteSearchTerm)}" oninput="handleManualQuoteSearch(this.value)">
        </div>

        <div class="mq-quotes-list" id="mq-quotes-list">
          ${listHtml}
        </div>
      </div>
    </div>
  `;
}

// Exports de Presupuestos a mano
window.renderPresupuestosSection = renderPresupuestosSection;
window.startNewManualQuote = startNewManualQuote;
window.handleSaveManualQuote = handleSaveManualQuote;
window.copyManualQuoteLink = copyManualQuoteLink;
window.copyQuotePin = copyQuotePin;
window.handleManualQuoteStatusChange = handleManualQuoteStatusChange;
window.requestDeleteManualQuote = requestDeleteManualQuote;
window.cancelDeleteManualQuote = cancelDeleteManualQuote;
window.confirmDeleteManualQuote = confirmDeleteManualQuote;
window.toggleManualQuoteAccordion = toggleManualQuoteAccordion;
window.toggleQuotePinReveal = toggleQuotePinReveal;
window.setManualQuoteStatusFilter = setManualQuoteStatusFilter;
window.handleManualQuoteSearch = handleManualQuoteSearch;
window.handleMqGoogleSignIn = handleMqGoogleSignIn;
window.handleMqGoogleSignOut = handleMqGoogleSignOut;
window.syncManualQuoteFormDraft = syncManualQuoteFormDraft;
window.savePublicQuoteOrigin = savePublicQuoteOrigin;
window.resetPublicQuoteOrigin = resetPublicQuoteOrigin;






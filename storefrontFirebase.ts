import {
  GoogleAuthProvider,
  createUserWithEmailAndPassword,
  getRedirectResult,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type User,
} from 'firebase/auth';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import {
  applyRememberDevicePersistence,
  auth,
  checkAndEnforceSessionExpiry,
  clearRememberDeviceExpiry,
  db,
  formatFirebaseAuthError,
  getRememberDevicePreference,
  isConfiguredAdminEmail,
  testFirestoreConnection,
} from './firebaseClient';
import {
  claimQuoteForUser,
  fetchClientSavedQuotes,
  getPublicQuoteUrl,
  getStatusMeta,
  type PublicQuoteView,
} from './firebaseQuotes';
import {
  fetchCatalogFromFirestore,
  fetchCotizadorFromFirestore,
  fetchSiteConfigFromFirestore,
} from './firebaseStore';

const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

let portalUser: User | null = null;
let portalMode: 'login' | 'register' | 'reset' = 'login';
let portalTab: 'repairs' | 'rewards' = 'repairs';
let portalQuotes: PublicQuoteView[] = [];
let portalLoading = false;
let portalMessage = '';
let portalError = '';

const CLUB_TIERS = [
  {
    id: 'inicial',
    name: 'Inicial',
    minPts: 0,
    perk: 'Seguimiento en vivo e historial completo de tus equipos.',
    shortPerk: 'Historial y seguimiento',
  },
  {
    id: 'frecuente',
    name: 'Frecuente',
    minPts: 200,
    perk: '5% OFF exclusivo en mano de obra o accesorios de la tienda.',
    shortPerk: '5% OFF exclusivo',
  },
  {
    id: 'pro',
    name: 'Pro',
    minPts: 500,
    perk: '10% OFF exclusivo y prioridad de ingreso en taller.',
    shortPerk: '10% OFF + Prioridad',
  },
  {
    id: 'vip',
    name: 'VIP',
    minPts: 1000,
    perk: '15% OFF exclusivo y limpieza preventiva sin costo.',
    shortPerk: '15% OFF + Limpieza gratis',
  },
] as const;

const ACCEPTED_OR_ACTIVE_STATUSES = new Set([
  'aceptado',
  'equipo_recibido',
  'en_diagnostico',
  'en_revision',
  'esperando_autorizacion',
  'esperando_repuesto',
  'en_reparacion',
  'en_pruebas',
  'reparacion_finalizada',
  'listo',
  'entregado',
]);

function ensureStylesLoaded() {
  if (typeof document === 'undefined') return;
  const hasCss = Array.from(document.querySelectorAll('link[rel="stylesheet"]')).some((el) => {
    const href = el.getAttribute('href') || '';
    return href.includes('presupuesto');
  });
  if (!hasCss) {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = '/presupuesto.css';
    document.head.appendChild(link);
  }
}

function esc(str: unknown): string {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function iconSvg(name: string, size = 16): string {
  const attrs = `width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" class="pq-svg-icon"`;
  switch (name) {
    case 'close':
      return `<svg ${attrs}><path d="M18 6 6 18M6 6l12 12"/></svg>`;
    case 'wrench':
      return `<svg ${attrs}><path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/></svg>`;
    case 'award':
      return `<svg ${attrs}><circle cx="12" cy="8" r="6"/><path d="M15.477 12.89 17 22l-5-3-5 3 1.523-9.11"/></svg>`;
    case 'link':
      return `<svg ${attrs}><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>`;
    case 'arrow-up-right':
      return `<svg ${attrs}><path d="M7 17 17 7M7 7h10v10"/></svg>`;
    case 'refresh':
      return `<svg ${attrs}><path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/></svg>`;
    case 'logout':
      return `<svg ${attrs}><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>`;
    case 'check':
      return `<svg ${attrs}><polyline points="20 6 9 17 4 12"/></svg>`;
    case 'shield':
      return `<svg ${attrs}><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>`;
    case 'clock':
      return `<svg ${attrs}><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>`;
    case 'smartphone':
      return `<svg ${attrs}><rect x="5" y="2" width="14" height="20" rx="2" ry="2"/><line x1="12" y1="18" x2="12.01" y2="18"/></svg>`;
    case 'message':
      return `<svg ${attrs}><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/></svg>`;
    case 'user':
      return `<svg ${attrs}><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>`;
    case 'gift':
      return `<svg ${attrs}><polyline points="20 12 20 22 4 22 4 12"/><rect x="2" y="7" width="20" height="5"/><line x1="12" y1="22" x2="12" y2="7"/><path d="M12 7H7.5a2.5 2.5 0 0 1 0-5C11 2 12 7 12 7z"/><path d="M12 7h4.5a2.5 2.5 0 0 0 0-5C13 2 12 7 12 7z"/></svg>`;
    case 'alert':
      return `<svg ${attrs}><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>`;
    default:
      return '';
  }
}

function fmtPrice(val: number, currency = 'ARS'): string {
  const num = Number(val) || 0;
  return currency === 'USD'
    ? `USD ${num.toLocaleString('es-AR')}`
    : `$ ${num.toLocaleString('es-AR')}`;
}

function fmtShortDate(val: unknown): string {
  if (!val) return '';
  try {
    const d = new Date(val as string | number);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleDateString('es-AR', { day: '2-digit', month: 'short', year: 'numeric' });
  } catch {
    return '';
  }
}

function getWhatsappNumber(): string {
  const cfg = (
    window as unknown as { NISSA_SITE_CONFIG?: { brand?: { whatsappNumber?: string } } }
  ).NISSA_SITE_CONFIG;
  return String(cfg?.brand?.whatsappNumber || '541136620653').replace(/\D/g, '') || '541136620653';
}

function extractShareToken(raw: string): string {
  const s = String(raw || '').trim();
  const match = s.match(/[?&](?:q|id)=([a-zA-Z0-9_-]{20,64})/);
  if (match) return match[1];
  const pathMatch = s.match(/\/(?:p|presupuesto)\/([a-zA-Z0-9_-]{8,64})/i);
  if (pathMatch) return pathMatch[1];
  if (/^[a-zA-Z0-9_-]{8,64}$/.test(s)) return s;
  return '';
}

function computeLoyaltyStats(quotes: PublicQuoteView[]) {
  let points = 0;
  let completedCount = 0;
  let activeCount = 0;

  quotes.forEach((q) => {
    if (q.status === 'entregado') {
      points += 250;
      completedCount += 1;
    } else if (ACCEPTED_OR_ACTIVE_STATUSES.has(q.status)) {
      points += 100;
      activeCount += 1;
    }
  });

  let currentTierIndex = 0;
  for (let i = CLUB_TIERS.length - 1; i >= 0; i--) {
    if (points >= CLUB_TIERS[i].minPts) {
      currentTierIndex = i;
      break;
    }
  }
  const currentTier = CLUB_TIERS[currentTierIndex];
  const nextTier = CLUB_TIERS[currentTierIndex + 1] || null;
  const progressPct = nextTier
    ? Math.min(
        100,
        Math.max(
          0,
          Math.round(((points - currentTier.minPts) / (nextTier.minPts - currentTier.minPts)) * 100)
        )
      )
    : 100;
  const ptsToNext = nextTier ? Math.max(0, nextTier.minPts - points) : 0;

  return {
    points,
    completedCount,
    activeCount,
    totalCount: quotes.length,
    currentTier,
    nextTier,
    progressPct,
    ptsToNext,
  };
}

async function ensureUserProfileDoc(user: User, fallbackName = '') {
  try {
    const ref = doc(db, 'users', user.uid);
    await setDoc(
      ref,
      {
        uid: user.uid,
        email: user.email || '',
        displayName: (user.displayName || fallbackName || '').slice(0, 120),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
  } catch {
    // Best-effort profile sync
  }
}

async function hydrateStorefrontFromFirestore() {
  try {
    const [siteCfg, catalog, cotizador] = await Promise.all([
      fetchSiteConfigFromFirestore(),
      fetchCatalogFromFirestore(),
      fetchCotizadorFromFirestore(),
    ]);

    const win = window as unknown as Record<string, unknown>;
    if (siteCfg) {
      win.NISSA_SITE_CONFIG = siteCfg;
      if (typeof win.applyNissaSiteConfig === 'function') {
        (win.applyNissaSiteConfig as () => void)();
      }
    }

    if (Array.isArray(catalog)) {
      win.products = catalog;
      if (typeof win.renderProducts === 'function') {
        (win.renderProducts as () => void)();
      }
      if (typeof win.renderCategories === 'function') {
        (win.renderCategories as () => void)();
      }
      if (typeof win.renderProductModalContent === 'function' && win.currentModalProduct) {
        (win.renderProductModalContent as () => void)();
      }
    }

    if (cotizador) {
      win.PRECIOS_WIDGET = {
        ...((win.PRECIOS_WIDGET as Record<string, unknown>) || {}),
        ...cotizador,
      };
      if (typeof win.refreshCotizadorWithFreshData === 'function') {
        (win.refreshCotizadorWithFreshData as () => void)();
      } else if (typeof win.renderWarrantyCards === 'function') {
        (win.renderWarrantyCards as () => void)();
      }
    }
  } catch (err) {
    console.warn('Se mantiene la versión local mientras se conecta Firestore:', err);
  }
}

function ensurePortalModal(): HTMLElement {
  let modal = document.getElementById('nissa-client-portal-modal');
  if (!modal) {
    modal = document.createElement('div');
    modal.id = 'nissa-client-portal-modal';
    modal.className = 'nissa-portal-backdrop';
    modal.style.display = 'none';
    modal.addEventListener('click', (e) => {
      if (e.target === modal) closePortalModal();
    });
    document.body.appendChild(modal);
  }
  return modal;
}

function updateHeaderButton() {
  const btn = document.getElementById('nissa-account-btn');
  if (!btn) return;
  if (portalUser) {
    const label = portalUser.displayName?.split(/\s+/)[0] || 'Mi cuenta';
    btn.textContent = label === 'Mi cuenta' ? 'Mi cuenta' : `Hola, ${label}`;
    btn.setAttribute('title', `Sesión iniciada: ${portalUser.email || ''}`);
    btn.classList.add('is-signed-in');
  } else {
    btn.textContent = 'Mi cuenta';
    btn.setAttribute('title', 'Ingresar con Google o correo para ver tus reparaciones y beneficios');
    btn.classList.remove('is-signed-in');
  }
}

async function refreshPortalQuotes() {
  if (!portalUser) return;
  portalLoading = true;
  renderPortalModal();
  try {
    portalQuotes = await fetchClientSavedQuotes(portalUser.uid);
    if (portalError && portalError.includes('firestore.rules')) {
      portalError = '';
    }
  } catch (err) {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code || '')
        : '';
    const msg = err instanceof Error ? err.message : '';
    if (
      code === 'permission-denied' ||
      msg.toLowerCase().includes('firestore.rules') ||
      msg.toLowerCase().includes('insufficient permissions')
    ) {
      portalError =
        'No tenés permisos en Firestore todavía. Publicá las reglas de firestore.rules en Firebase Console (Firestore Database → Reglas).';
    } else {
      portalError = 'No pudimos cargar tus reparaciones. Intentá nuevamente.';
    }
  } finally {
    portalLoading = false;
    renderPortalModal();
  }
}

function getGoogleSvg(): string {
  return `<svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" style="flex-shrink:0;">
    <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
    <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
    <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/>
    <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
  </svg>`;
}

function getInitials(user: User): string {
  const source = (user.displayName || user.email || 'N').trim();
  const parts = source.split(/[\s@.]+/).filter(Boolean);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return source.slice(0, 2).toUpperCase();
}

function renderSignedOutView(feedbackHtml: string): string {
  const title =
    portalMode === 'register'
      ? 'Crear tu cuenta'
      : portalMode === 'reset'
        ? 'Recuperar contraseña'
        : 'Club NISSA';
  const subtitle =
    portalMode === 'register'
      ? 'Guardá tus reparaciones, seguí tu equipo en vivo y sumá beneficios exclusivos.'
      : portalMode === 'reset'
        ? 'Te enviamos un enlace a tu correo para restablecer tu clave.'
        : 'Ingresá en un segundo con Google o tu correo para ver tus reparaciones y descuentos.';

  return `
    <div class="nissa-portal-card nissa-portal-card-auth" role="dialog" aria-modal="true" aria-label="${esc(title)}">
      <div class="nissa-portal-handle" aria-hidden="true"></div>
      <div class="nissa-portal-head">
        <div>
          <div class="nissa-portal-kicker">Club NISSA · Clientes</div>
          <h2 class="nissa-portal-title">${esc(title)}</h2>
          <p class="nissa-portal-sub">${esc(subtitle)}</p>
        </div>
        <button type="button" class="nissa-portal-close" id="np-close-btn" aria-label="Cerrar">${iconSvg('close', 18)}</button>
      </div>

      ${feedbackHtml}

      ${
        portalMode !== 'reset'
          ? `
        <button type="button" class="nissa-portal-google-btn" id="np-google-btn">
          ${getGoogleSvg()}
          <span id="np-google-btn-text">Continuar con Google</span>
        </button>

        <label class="nissa-remember-row">
          <input type="checkbox" id="np-remember-30d" ${getRememberDevicePreference() ? 'checked' : ''}>
          <span>Recordar este dispositivo por 30 días</span>
        </label>

        <div class="nissa-portal-perks-grid">
          <div class="nissa-portal-perk-item">
            <span class="nissa-perk-icon">${iconSvg('clock', 15)}</span>
            <span>Seguimiento en vivo</span>
          </div>
          <div class="nissa-portal-perk-item">
            <span class="nissa-perk-icon">${iconSvg('wrench', 15)}</span>
            <span>Historial de equipos</span>
          </div>
          <div class="nissa-portal-perk-item">
            <span class="nissa-perk-icon">${iconSvg('award', 15)}</span>
            <span>Hasta 15% OFF</span>
          </div>
        </div>

        <div class="nissa-portal-divider"><span>o con tu correo</span></div>
      `
          : ''
      }

      <form id="np-auth-form" class="nissa-portal-form">
        ${
          portalMode === 'register'
            ? `<div class="nissa-portal-field">
                 <label for="np-name">Nombre y apellido</label>
                 <input type="text" id="np-name" required maxlength="120" placeholder="Ej: Lucas Gómez" autocomplete="name">
               </div>`
            : ''
        }
        <div class="nissa-portal-field">
          <label for="np-email">Correo electrónico</label>
          <input type="email" id="np-email" required placeholder="tu@correo.com" autocomplete="email">
        </div>
        ${
          portalMode !== 'reset'
            ? `<div class="nissa-portal-field">
                 <label for="np-password">Contraseña</label>
                 <input type="password" id="np-password" required minlength="6" placeholder="Mínimo 6 caracteres" autocomplete="${portalMode === 'register' ? 'new-password' : 'current-password'}">
               </div>`
            : ''
        }
        <button type="submit" class="nissa-portal-submit" id="np-submit-btn">
          ${
            portalMode === 'register'
              ? 'Crear cuenta'
              : portalMode === 'reset'
                ? 'Enviar enlace de recuperación'
                : 'Iniciar sesión'
          }
        </button>
      </form>

      <div class="nissa-portal-links">
        ${
          portalMode === 'login'
            ? `<button type="button" data-np-mode="register">Crear cuenta nueva</button>
               <button type="button" data-np-mode="reset">Olvidé mi contraseña</button>`
            : `<button type="button" data-np-mode="login">Volver a iniciar sesión</button>`
        }
      </div>
    </div>
  `;
}

function renderSignedInView(user: User, feedbackHtml: string): string {
  const stats = computeLoyaltyStats(portalQuotes);
  const displayName = user.displayName || user.email?.split('@')[0] || 'Cliente NISSA';
  const avatarHtml = user.photoURL
    ? `<img src="${esc(user.photoURL)}" alt="${esc(displayName)}" class="nissa-portal-avatar-img" referrerpolicy="no-referrer">`
    : `<span class="nissa-portal-avatar-fallback">${esc(getInitials(user))}</span>`;

  const adminUnverifiedBanner =
    isConfiguredAdminEmail(user) && !user.emailVerified
      ? `<div class="nissa-portal-alert is-error">
           <div class="nissa-alert-line">${iconSvg('alert', 16)}<span>Tu correo administrador aún no está verificado. Verificalo o ingresá con Google en el panel admin.</span></div>
           <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px;">
             <button type="button" class="nissa-portal-btn-sm" id="np-send-verify-btn">Enviar verificación</button>
             <button type="button" class="nissa-portal-btn-outline" id="np-reload-verify-btn">Ya lo verifiqué</button>
           </div>
         </div>`
      : '';

  const repairsListHtml = portalLoading
    ? `<div class="nissa-portal-skeleton-wrap">
         <div class="nissa-portal-skeleton"></div>
         <div class="nissa-portal-skeleton"></div>
         <div class="nissa-portal-skeleton"></div>
       </div>`
    : portalQuotes.length === 0
      ? `<div class="nissa-portal-empty">
           <div class="nissa-empty-icon">${iconSvg('smartphone', 22)}</div>
           <strong>Todavía no vinculaste reparaciones</strong>
           <p>Pegá el enlace que te enviamos por WhatsApp arriba para seguir tu equipo en vivo y sumar puntos Club NISSA.</p>
         </div>`
      : portalQuotes
          .map((q) => {
            const st = getStatusMeta(q.status);
            const model = [q.deviceBrand, q.deviceModel].filter(Boolean).join(' ') || 'Equipo';
            const link = getPublicQuoteUrl(q.shareToken);
            const dateStr = fmtShortDate(q.updatedAt || q.createdAt);
            const earnedPts =
              q.status === 'entregado'
                ? '+250 pts'
                : ACCEPTED_OR_ACTIVE_STATUSES.has(q.status)
                  ? '+100 pts'
                  : '';
            const statusTone =
              q.status === 'entregado' || q.status === 'listo' || q.status === 'aceptado' || q.status === 'reparacion_finalizada'
                ? 'is-ok'
                : q.status === 'rechazado' || q.status === 'cancelado'
                  ? 'is-bad'
                  : q.status === 'en_reparacion' || q.status === 'en_pruebas'
                    ? 'is-accent'
                    : '';
            return `
              <a class="nissa-portal-quote-item" href="${esc(link)}">
                <div class="nissa-portal-quote-top">
                  <span class="nissa-portal-quote-meta">
                    <span class="nissa-portal-quote-num">${esc(q.quoteNumber)}</span>
                    ${dateStr ? `<span aria-hidden="true">·</span><span>${esc(dateStr)}</span>` : ''}
                  </span>
                  <span class="nissa-portal-quote-status ${statusTone}">${esc(st.shortLabel)}</span>
                </div>
                <div class="nissa-portal-quote-model-row">
                  <div class="nissa-portal-quote-model">${esc(model)}</div>
                  <span class="nissa-quote-open-icon">${iconSvg('arrow-up-right', 15)}</span>
                </div>
                <div class="nissa-portal-quote-bottom">
                  <span class="nissa-portal-quote-repair">${esc(q.repairTitle)}</span>
                  <span class="nissa-portal-quote-right">
                    ${earnedPts ? `<em class="nissa-portal-pts-earned">${earnedPts}</em>` : ''}
                    <strong>${esc(fmtPrice(q.estimatedPrice, q.currency))}</strong>
                  </span>
                </div>
              </a>
            `;
          })
          .join('');

  const waRedeemMsg = encodeURIComponent(
    `¡Hola NISSA! Soy ${displayName} (${user.email || ''}). Tengo ${stats.points} puntos en Club NISSA (nivel ${stats.currentTier.name}: ${stats.currentTier.shortPerk}) y quiero consultar cómo aplicar mi beneficio en mi próxima reparación o compra.`
  );
  const waRedeemHref = `https://wa.me/${getWhatsappNumber()}?text=${waRedeemMsg}`;

  const tiersHtml = CLUB_TIERS.map((t) => {
    const unlocked = stats.points >= t.minPts;
    const isCurrent = t.id === stats.currentTier.id;
    return `
      <div class="nissa-tier-row ${unlocked ? 'is-unlocked' : ''} ${isCurrent ? 'is-current' : ''}">
        <div class="nissa-tier-icon-wrap">
          ${unlocked ? iconSvg(isCurrent ? 'award' : 'check', 16) : iconSvg('shield', 16)}
        </div>
        <div class="nissa-tier-left">
          <div class="nissa-tier-name-line">
            <strong>${esc(t.name)}</strong>
            <span class="nissa-tier-pts">${t.minPts === 0 ? 'Inicio' : `${t.minPts} pts`}</span>
          </div>
          <p class="nissa-tier-perk">${esc(t.perk)}</p>
        </div>
        <span class="nissa-tier-state">${isCurrent ? 'Actual' : unlocked ? 'Activo' : 'Próximo'}</span>
      </div>
    `;
  }).join('');

  return `
    <div class="nissa-portal-card nissa-portal-card-dashboard" role="dialog" aria-modal="true" aria-label="Mi cuenta NISSA">
      <div class="nissa-portal-handle" aria-hidden="true"></div>

      <div class="nissa-portal-drawer-header">
        <div class="nissa-portal-user-info">
          <div class="nissa-portal-avatar">${avatarHtml}</div>
          <div class="nissa-portal-user-text">
            <span class="nissa-portal-user-kicker">Club NISSA</span>
            <h2>${esc(displayName)}</h2>
            <p>${esc(user.email || '')}</p>
          </div>
        </div>
        <button type="button" class="nissa-portal-close" id="np-close-btn" aria-label="Cerrar">${iconSvg('close', 18)}</button>
      </div>

      <div class="nissa-portal-drawer-body">
        ${adminUnverifiedBanner}
        ${feedbackHtml}

        <div class="nissa-loyalty-card">
          <div class="nissa-loyalty-top">
            <div>
              <div class="nissa-loyalty-kicker">
                ${iconSvg('award', 14)}
                <span>Nivel ${esc(stats.currentTier.name)}</span>
              </div>
              <div class="nissa-loyalty-points">${stats.points} <span>puntos</span></div>
            </div>
            <div class="nissa-loyalty-perk-summary">
              <span>Beneficio activo</span>
              <strong>${esc(stats.currentTier.shortPerk)}</strong>
            </div>
          </div>

          <div class="nissa-loyalty-bar" role="progressbar" aria-valuenow="${stats.progressPct}" aria-valuemin="0" aria-valuemax="100">
            <div class="nissa-loyalty-bar-fill" style="width: ${stats.progressPct}%"></div>
          </div>

          <div class="nissa-loyalty-foot">
            ${
              stats.nextTier
                ? `Te faltan <strong>${stats.ptsToNext} pts</strong> para nivel ${esc(stats.nextTier.name)} (${esc(stats.nextTier.shortPerk)})`
                : `Alcanzaste el nivel máximo · ${esc(stats.currentTier.shortPerk)}`
            }
          </div>

          <div class="nissa-loyalty-stats-grid">
            <div class="nissa-stat-cell">
              <strong>${stats.totalCount}</strong>
              <span>Órdenes</span>
            </div>
            <div class="nissa-stat-cell">
              <strong>${stats.activeCount}</strong>
              <span>En curso</span>
            </div>
            <div class="nissa-stat-cell">
              <strong>${stats.completedCount}</strong>
              <span>Finalizadas</span>
            </div>
          </div>
        </div>

        <div class="nissa-portal-tabs" role="tablist">
          <button type="button" role="tab" aria-selected="${portalTab === 'repairs'}" class="nissa-portal-tab ${portalTab === 'repairs' ? 'is-active' : ''}" data-np-tab="repairs">
            ${iconSvg('wrench', 15)}
            <span>Reparaciones (${stats.totalCount})</span>
          </button>
          <button type="button" role="tab" aria-selected="${portalTab === 'rewards'}" class="nissa-portal-tab ${portalTab === 'rewards' ? 'is-active' : ''}" data-np-tab="rewards">
            ${iconSvg('gift', 15)}
            <span>Beneficios</span>
          </button>
        </div>

        ${
          portalTab === 'repairs'
            ? `
          <form id="np-claim-form" class="nissa-portal-claim-row">
            <div class="nissa-claim-input-wrap">
              <span class="nissa-claim-icon">${iconSvg('link', 15)}</span>
              <input type="text" id="np-claim-input" placeholder="Pegá tu enlace o código de presupuesto" required>
            </div>
            <button type="submit" class="nissa-portal-btn-sm">Vincular</button>
          </form>
          <div class="nissa-portal-quotes-list">${repairsListHtml}</div>
        `
            : `
          <div class="nissa-tiers-list">${tiersHtml}</div>
          <div class="nissa-rewards-how">
            <div class="nissa-rewards-how-title">${iconSvg('shield', 15)}<span>Cómo sumás puntos</span></div>
            <p>+100 pts por cada presupuesto aceptado en taller · +150 pts adicionales al retirar tu equipo terminado.</p>
          </div>
          <a href="${esc(waRedeemHref)}" target="_blank" rel="noopener" class="nissa-portal-wa-btn">
            ${iconSvg('message', 16)}
            <span>Consultar o canjear por WhatsApp</span>
          </a>
        `
        }
      </div>

      <div class="nissa-portal-footer">
        <button type="button" class="nissa-portal-btn-outline" id="np-refresh-btn">
          ${iconSvg('refresh', 14)}
          <span>Actualizar</span>
        </button>
        <button type="button" class="nissa-portal-btn-outline is-danger" id="np-logout-btn">
          ${iconSvg('logout', 14)}
          <span>Cerrar sesión</span>
        </button>
      </div>
    </div>
  `;
}

function renderPortalModal() {
  ensureStylesLoaded();
  const modal = ensurePortalModal();
  const feedbackHtml = `
    ${portalError ? `<div class="nissa-portal-alert is-error"><div class="nissa-alert-line">${iconSvg('alert', 16)}<span>${esc(portalError)}</span></div></div>` : ''}
    ${portalMessage ? `<div class="nissa-portal-alert is-success"><div class="nissa-alert-line">${iconSvg('check', 16)}<span>${esc(portalMessage)}</span></div></div>` : ''}
  `;

  modal.innerHTML = portalUser
    ? renderSignedInView(portalUser, feedbackHtml)
    : renderSignedOutView(feedbackHtml);

  document.getElementById('np-close-btn')?.addEventListener('click', closePortalModal);

  modal.querySelectorAll('[data-np-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      portalMode = (btn.getAttribute('data-np-mode') || 'login') as typeof portalMode;
      portalError = '';
      portalMessage = '';
      renderPortalModal();
    });
  });

  modal.querySelectorAll('[data-np-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      portalTab = (btn.getAttribute('data-np-tab') || 'repairs') as typeof portalTab;
      renderPortalModal();
    });
  });

  document.getElementById('np-google-btn')?.addEventListener('click', async () => {
    portalError = '';
    portalMessage = '';
    const rememberEl = document.getElementById('np-remember-30d') as HTMLInputElement | null;
    const remember = rememberEl ? rememberEl.checked : getRememberDevicePreference();
    const btn = document.getElementById('np-google-btn') as HTMLButtonElement | null;
    const text = document.getElementById('np-google-btn-text');
    if (btn) btn.disabled = true;
    if (text) text.textContent = 'Conectando con Google...';
    try {
      await applyRememberDevicePersistence(remember);
      const cred = await signInWithPopup(auth, googleProvider);
      await ensureUserProfileDoc(cred.user);
      if (isConfiguredAdminEmail(cred.user)) {
        window.location.href = '/admin';
        return;
      }
      portalUser = cred.user;
      portalTab = 'repairs';
      updateHeaderButton();
      await refreshPortalQuotes();
    } catch (err) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code || '')
          : '';
      if (code === 'auth/popup-blocked') {
        await signInWithRedirect(auth, googleProvider);
        return;
      }
      portalError = formatFirebaseAuthError(err);
      renderPortalModal();
    }
  });

  document.getElementById('np-auth-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    portalError = '';
    portalMessage = '';
    const email = (document.getElementById('np-email') as HTMLInputElement | null)?.value.trim() || '';
    const password = (document.getElementById('np-password') as HTMLInputElement | null)?.value || '';
    const displayName = (document.getElementById('np-name') as HTMLInputElement | null)?.value.trim() || '';
    const btn = document.getElementById('np-submit-btn') as HTMLButtonElement | null;
    if (btn) btn.disabled = true;

    try {
      if (portalMode === 'register') {
        const cred = await createUserWithEmailAndPassword(auth, email, password);
        await ensureUserProfileDoc(cred.user, displayName);
        sendEmailVerification(cred.user).catch(() => {});
        portalMessage = 'Cuenta creada. Te enviamos un correo de verificación.';
      } else if (portalMode === 'reset') {
        await sendPasswordResetEmail(auth, email);
        portalMessage = 'Revisá tu correo para restablecer tu contraseña.';
        portalMode = 'login';
      } else {
        const rememberEl = document.getElementById('np-remember-30d') as HTMLInputElement | null;
        await applyRememberDevicePersistence(
          rememberEl ? rememberEl.checked : getRememberDevicePreference()
        );
        const cred = await signInWithEmailAndPassword(auth, email, password);
        await ensureUserProfileDoc(cred.user);
        if (isConfiguredAdminEmail(cred.user)) {
          window.location.href = '/admin';
          return;
        }
      }
      renderPortalModal();
    } catch (err) {
      portalError = formatFirebaseAuthError(err);
      renderPortalModal();
    }
  });

  document.getElementById('np-claim-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    portalError = '';
    portalMessage = '';
    const raw = (document.getElementById('np-claim-input') as HTMLInputElement | null)?.value || '';
    const token = extractShareToken(raw);
    if (!token) {
      portalError = 'No reconocimos un enlace o código de presupuesto válido.';
      renderPortalModal();
      return;
    }
    try {
      const found = await claimQuoteForUser(token);
      if (!found) {
        portalError = 'No encontramos ningún presupuesto activo con ese enlace.';
      } else {
        portalMessage = `Orden ${found.quoteNumber} vinculada a tu cuenta.`;
      }
      await refreshPortalQuotes();
    } catch {
      portalError = 'No se pudo vincular el presupuesto. Verificá el enlace e intentá nuevamente.';
      renderPortalModal();
    }
  });

  document.getElementById('np-send-verify-btn')?.addEventListener('click', async () => {
    if (!portalUser) return;
    portalError = '';
    portalMessage = '';
    try {
      await sendEmailVerification(portalUser);
      portalMessage = 'Te enviamos el enlace de verificación a tu correo.';
    } catch (err) {
      portalError = formatFirebaseAuthError(err);
    }
    renderPortalModal();
  });

  document.getElementById('np-reload-verify-btn')?.addEventListener('click', async () => {
    if (!portalUser) return;
    portalError = '';
    portalMessage = '';
    try {
      await portalUser.reload();
      portalUser = auth.currentUser;
      await portalUser?.getIdToken(true);
      if (portalUser?.emailVerified) {
        portalMessage = 'Correo verificado correctamente.';
        await refreshPortalQuotes();
        return;
      }
      portalError = 'Todavía figura sin verificar. Abrí el enlace del correo e intentá nuevamente.';
    } catch {
      portalError = 'No se pudo comprobar la verificación.';
    }
    renderPortalModal();
  });

  document.getElementById('np-refresh-btn')?.addEventListener('click', () => {
    refreshPortalQuotes();
  });

  document.getElementById('np-logout-btn')?.addEventListener('click', async () => {
    clearRememberDeviceExpiry();
    await signOut(auth);
    portalQuotes = [];
    portalError = '';
    portalMessage = '';
    portalMode = 'login';
    portalTab = 'repairs';
    renderPortalModal();
  });
}

export function openPortalModal() {
  if (portalUser && isConfiguredAdminEmail(portalUser)) {
    window.location.href = '/admin';
    return;
  }
  ensureStylesLoaded();
  portalError = '';
  portalMessage = '';
  const modal = ensurePortalModal();
  modal.style.display = 'flex';
  modal.classList.add('is-open');
  document.body.style.overflow = 'hidden';
  renderPortalModal();
  if (portalUser) refreshPortalQuotes();
}

export function closePortalModal() {
  const modal = document.getElementById('nissa-client-portal-modal');
  if (modal) {
    modal.style.display = 'none';
    modal.classList.remove('is-open');
  }
  document.body.style.overflow = '';
}

function initStorefrontFirebase() {
  if (typeof window === 'undefined') return;
  ensureStylesLoaded();
  testFirestoreConnection().catch(() => {});
  hydrateStorefrontFromFirestore();
  checkAndEnforceSessionExpiry().catch(() => {});

  getRedirectResult(auth)
    .then(async (cred) => {
      if (cred?.user) {
        await ensureUserProfileDoc(cred.user);
        if (isConfiguredAdminEmail(cred.user)) {
          window.location.href = '/admin';
        }
      }
    })
    .catch(() => {});

  onAuthStateChanged(auth, (user) => {
    portalUser = user;
    updateHeaderButton();
    const modal = document.getElementById('nissa-client-portal-modal');
    if (modal && modal.style.display !== 'none') {
      renderPortalModal();
      if (user) refreshPortalQuotes();
    }
  });

  const btn = document.getElementById('nissa-account-btn');
  btn?.addEventListener('click', openPortalModal);

  if (window.location.hash === '#mi-cuenta') {
    openPortalModal();
  }
}

if (typeof window !== 'undefined') {
  (window as unknown as { openNissaClientPortal?: typeof openPortalModal }).openNissaClientPortal =
    openPortalModal;
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initStorefrontFirebase);
  } else {
    initStorefrontFirebase();
  }
}

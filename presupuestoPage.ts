import { onAuthStateChanged, type User } from 'firebase/auth';
import { auth, testFirestoreConnection } from './firebaseClient';
import {
  DEVICE_CATEGORY_LABELS,
  QUOTE_STATUS_LIST,
  claimQuoteForUser,
  getStatusMeta,
  normalizeDeviceCategory,
  submitPublicQuoteAcceptance,
  submitPublicQuoteRejection,
  subscribePublicQuoteByToken,
  type PublicQuoteView,
  type QuoteStatus,
  type StatusHistoryEntry,
  type UnlockMethod,
  type WarrantyTierKey,
} from './firebaseQuotes';

interface PatternController {
  getPattern: () => number[];
  clear: () => void;
}

let activeToken: string | null = null;
let activeQuoteSnapshot: PublicQuoteView | null = null;
let activeUnsubscribe: (() => void) | null = null;
let currentAuthUser: User | null = null;
let quoteClaimedMessage = '';
let selectedWarrantyTier: WarrantyTierKey = 'estandar';

function getEnabledWarrantyOptions(quote: PublicQuoteView) {
  if (!quote.enableWarrantySelector || !quote.warrantyOptions) return [];
  const order: WarrantyTierKey[] = ['basic', 'estandar', 'ultra'];
  return order
    .map((k) => quote.warrantyOptions?.[k])
    .filter((o): o is NonNullable<typeof o> => Boolean(o && o.enabled !== false));
}

function getDisplayedQuotePrice(quote: PublicQuoteView): number {
  if (typeof quote.finalAcceptedPrice === 'number' && Number.isFinite(quote.finalAcceptedPrice)) {
    return quote.finalAcceptedPrice;
  }
  const opts = getEnabledWarrantyOptions(quote);
  if (opts.length > 0 && quote.status === 'pendiente') {
    const found = opts.find((o) => o.key === selectedWarrantyTier) || opts[0];
    if (found) return found.price;
  }
  return quote.estimatedPrice;
}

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

function stopLiveSubscription() {
  if (activeUnsubscribe) {
    try {
      activeUnsubscribe();
    } catch {
      // ignore
    }
    activeUnsubscribe = null;
  }
}

function escapeHtml(str: unknown): string {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function svgIcon(name: string, size = 16): string {
  const attrs = `width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" class="pq-svg-icon"`;
  switch (name) {
    case 'check':
      return `<svg ${attrs}><polyline points="20 6 9 17 4 12"/></svg>`;
    case 'check-circle':
      return `<svg ${attrs}><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>`;
    case 'clock':
      return `<svg ${attrs}><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>`;
    case 'wrench':
      return `<svg ${attrs}><path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/></svg>`;
    case 'shield':
      return `<svg ${attrs}><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>`;
    case 'download':
      return `<svg ${attrs}><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>`;
    case 'bookmark':
      return `<svg ${attrs}><path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/></svg>`;
    case 'award':
      return `<svg ${attrs}><circle cx="12" cy="8" r="6"/><path d="M15.477 12.89 17 22l-5-3-5 3 1.523-9.11"/></svg>`;
    case 'message':
      return `<svg ${attrs}><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/></svg>`;
    case 'eye':
      return `<svg ${attrs}><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>`;
    case 'search':
      return `<svg ${attrs}><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>`;
    case 'package':
      return `<svg ${attrs}><line x1="16.5" y1="9.4" x2="7.5" y2="4.21"/><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><polyline points="3.27 6.96 12 12.01 20.73 6.96"/><line x1="12" y1="22.08" x2="12" y2="12"/></svg>`;
    case 'activity':
      return `<svg ${attrs}><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/></svg>`;
    case 'alert':
      return `<svg ${attrs}><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>`;
    case 'x-circle':
      return `<svg ${attrs}><circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/></svg>`;
    case 'smartphone':
      return `<svg ${attrs}><rect x="5" y="2" width="14" height="20" rx="2" ry="2"/><line x1="12" y1="18" x2="12.01" y2="18"/></svg>`;
    case 'arrow-left':
      return `<svg ${attrs}><line x1="19" y1="12" x2="5" y2="12"/><polyline points="12 19 5 12 12 5"/></svg>`;
    case 'file-text':
      return `<svg ${attrs}><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg>`;
    default:
      return `<svg ${attrs}><circle cx="12" cy="12" r="4"/></svg>`;
  }
}

function getStatusIconSvg(status: QuoteStatus, size = 16): string {
  switch (status) {
    case 'pendiente':
      return svgIcon('clock', size);
    case 'aceptado':
      return svgIcon('check-circle', size);
    case 'equipo_recibido':
      return svgIcon('package', size);
    case 'en_diagnostico':
    case 'en_revision':
      return svgIcon('search', size);
    case 'esperando_autorizacion':
    case 'esperando_repuesto':
      return svgIcon('alert', size);
    case 'en_reparacion':
      return svgIcon('wrench', size);
    case 'en_pruebas':
      return svgIcon('activity', size);
    case 'reparacion_finalizada':
    case 'listo':
      return svgIcon('shield', size);
    case 'entregado':
      return svgIcon('check', size);
    case 'rechazado':
    case 'cancelado':
      return svgIcon('x-circle', size);
    default:
      return svgIcon('clock', size);
  }
}

function formatPrice(val: number, currency = 'ARS'): string {
  const num = Number(val) || 0;
  const formatted = num.toLocaleString('es-AR');
  return currency === 'USD' ? `USD ${formatted}` : `$ ${formatted}`;
}

function formatTimestamp(ts: unknown): string {
  if (!ts) return '';
  try {
    const d = new Date(ts as string | number);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleString('es-AR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

function getBrandInfo() {
  const cfg = (
    window as unknown as {
      NISSA_SITE_CONFIG?: { brand?: { headerLogo?: string; name?: string; whatsappNumber?: string } };
    }
  ).NISSA_SITE_CONFIG;
  return {
    name: cfg?.brand?.headerLogo || cfg?.brand?.name || 'NISSA',
    whatsapp: (cfg?.brand?.whatsappNumber || '541136620653').replace(/\D/g, '') || '541136620653',
  };
}

function quoteSnapshotSignature(q: PublicQuoteView): string {
  return JSON.stringify([
    q.status,
    q.updatedAt,
    q.notesForClient,
    q.estimatedPrice,
    q.repairTitle,
    q.workToPerform,
    q.diagnosis,
    q.warrantyText,
    q.estimatedTime,
    q.discountType,
    q.discountValue,
    q.enableWarrantySelector,
    q.selectedWarrantyKey,
    q.finalAcceptedPrice,
    q.statusHistory?.length || 0,
  ]);
}

function getBuildTimelineSteps(quote: PublicQuoteView) {
  const normalizedStatus: QuoteStatus =
    quote.status === 'en_revision' ? 'en_diagnostico' : quote.status;
  const historyStatuses = new Set(
    (quote.statusHistory || []).map((h) => (h.status === 'en_revision' ? 'en_diagnostico' : h.status))
  );

  const coreKeys: QuoteStatus[] = [
    'pendiente',
    'aceptado',
    'equipo_recibido',
    'en_diagnostico',
    ...(normalizedStatus === 'esperando_autorizacion' || historyStatuses.has('esperando_autorizacion')
      ? (['esperando_autorizacion'] as QuoteStatus[])
      : []),
    ...(normalizedStatus === 'esperando_repuesto' || historyStatuses.has('esperando_repuesto')
      ? (['esperando_repuesto'] as QuoteStatus[])
      : []),
    'en_reparacion',
    'en_pruebas',
    'reparacion_finalizada',
    'listo',
    'entregado',
  ];

  const steps = coreKeys
    .map((k) => QUOTE_STATUS_LIST.find((s) => s.key === k))
    .filter((s): s is NonNullable<typeof s> => Boolean(s));

  const currentIdx = steps.findIndex((s) => s.key === normalizedStatus);
  return { steps, currentIdx, normalizedStatus };
}

function renderStatusHistoryBlock(quote: PublicQuoteView): string {
  const entries: StatusHistoryEntry[] = Array.isArray(quote.statusHistory) ? [...quote.statusHistory] : [];
  if (entries.length === 0) return '';

  const sorted = entries.sort((a, b) => (b.timestamp || '').localeCompare(a.timestamp || ''));
  return `
    <div class="pq-history-wrap">
      <div class="pq-history-title">Historial de estado y novedades</div>
      <div class="pq-history-list">
        ${sorted
          .map((item) => {
            const meta = getStatusMeta(item.status);
            const dateStr = formatTimestamp(item.timestamp);
            const transitionText =
              item.previousLabel && item.previousLabel !== (item.label || meta.label)
                ? `${item.previousLabel} → ${item.label || meta.label}`
                : '';
            return `
              <div class="pq-history-row">
                <div class="pq-history-dot" aria-hidden="true">${getStatusIconSvg(item.status, 14)}</div>
                <div class="pq-history-content">
                  <div class="pq-history-head">
                    <strong>${escapeHtml(item.label || meta.label)}</strong>
                    ${dateStr ? `<span>${escapeHtml(dateStr)}</span>` : ''}
                  </div>
                  ${
                    transitionText
                      ? `<div class="pq-history-transition">${escapeHtml(transitionText)}</div>`
                      : ''
                  }
                  ${item.note ? `<div class="pq-history-note">${escapeHtml(item.note)}</div>` : ''}
                </div>
              </div>
            `;
          })
          .join('')}
      </div>
    </div>
  `;
}

function renderTimelineTracker(quote: PublicQuoteView): string {
  const status = quote.status;
  const st = getStatusMeta(status);
  const isTerminalNegative = status === 'cancelado' || status === 'rechazado';

  if (isTerminalNegative) {
    return `
      <div class="pq-tracker-card">
        <div class="pq-tracker-header">
          <div class="pq-tracker-title">
            ${svgIcon('activity', 17)}
            <span>Seguimiento de tu orden</span>
          </div>
          <span class="pq-live-chip">En vivo</span>
        </div>
        <div class="pq-status-banner-box st-cancelado" style="margin-top: 0;">
          <div class="pq-status-banner-icon">${getStatusIconSvg(status, 20)}</div>
          <div class="pq-status-banner-text">
            <h3>${escapeHtml(st.label)}</h3>
            <p>${escapeHtml(st.clientExplanation)}</p>
            ${
              status === 'rechazado' && quote.rejectionReason
                ? `<p style="margin-top: 8px;"><strong>Motivo indicado:</strong> ${escapeHtml(quote.rejectionReason)}</p>`
                : ''
            }
          </div>
        </div>
        ${renderStatusHistoryBlock(quote)}
      </div>
    `;
  }

  const { steps, currentIdx } = getBuildTimelineSteps(quote);
  const total = steps.length;
  const safeIdx = currentIdx >= 0 ? currentIdx : 0;
  const progressPct = total > 1 ? Math.round((safeIdx / (total - 1)) * 100) : 100;

  const stepsHtml = steps
    .map((s, idx) => {
      const isCompleted = currentIdx > -1 && idx < currentIdx;
      const isCurrent = idx === currentIdx;
      const itemClass = isCurrent ? 'is-current' : isCompleted ? 'is-completed' : '';
      const iconContent = isCompleted ? svgIcon('check', 14) : getStatusIconSvg(s.key, 14);

      return `
        <div class="pq-step-item ${itemClass}">
          <div class="pq-step-icon-wrap" aria-hidden="true">${iconContent}</div>
          <div class="pq-step-title">${escapeHtml(s.shortLabel)}</div>
          <div class="pq-step-desc">${isCurrent ? 'Actual' : isCompleted ? 'Listo' : 'Pendiente'}</div>
        </div>
      `;
    })
    .join('');

  return `
    <div class="pq-tracker-card">
      <div class="pq-tracker-header">
        <div class="pq-tracker-title">
          ${svgIcon('activity', 17)}
          <span>Seguimiento en vivo</span>
        </div>
        <div class="pq-tracker-meta-right">
          <span class="pq-step-counter">Paso ${safeIdx + 1} de ${total}</span>
          <span class="pq-live-chip">En vivo</span>
        </div>
      </div>

      <div class="pq-progress-rail" role="progressbar" aria-valuenow="${progressPct}" aria-valuemin="0" aria-valuemax="100">
        <div class="pq-progress-fill" style="width: ${progressPct}%"></div>
      </div>

      <div class="pq-timeline-steps pq-timeline-multi">
        ${stepsHtml}
      </div>

      <div class="pq-status-banner-box ${st.cssClass}">
        <div class="pq-status-banner-icon">${getStatusIconSvg(status, 20)}</div>
        <div class="pq-status-banner-text">
          <h3>${escapeHtml(st.label)}</h3>
          <p>${escapeHtml(st.clientExplanation)}</p>
        </div>
      </div>

      ${renderStatusHistoryBlock(quote)}
    </div>
  `;
}

function initPatternPad(
  svgEl: SVGSVGElement,
  countEl: HTMLElement,
  onChange?: (pts: number[]) => void
): PatternController {
  const coords = [
    { x: 45, y: 45 },
    { x: 120, y: 45 },
    { x: 195, y: 45 },
    { x: 45, y: 120 },
    { x: 120, y: 120 },
    { x: 195, y: 120 },
    { x: 45, y: 195 },
    { x: 120, y: 195 },
    { x: 195, y: 195 },
  ];

  let pattern: number[] = [];
  let isDrawing = false;
  let pointerPos: { x: number; y: number } | null = null;

  function render() {
    const lines: string[] = [];
    for (let i = 0; i < pattern.length - 1; i++) {
      const a = coords[pattern[i]];
      const b = coords[pattern[i + 1]];
      lines.push(
        `<line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" stroke="#0a0a0b" stroke-width="5" stroke-linecap="round" />`
      );
    }
    if (isDrawing && pointerPos && pattern.length > 0) {
      const last = coords[pattern[pattern.length - 1]];
      lines.push(
        `<line x1="${last.x}" y1="${last.y}" x2="${pointerPos.x}" y2="${pointerPos.y}" stroke="#d71921" stroke-width="4" stroke-dasharray="6 4" stroke-linecap="round" />`
      );
    }

    const dots = coords
      .map((c, idx) => {
        const order = pattern.indexOf(idx);
        const active = order !== -1;
        return `
          <g>
            <circle cx="${c.x}" cy="${c.y}" r="${active ? 22 : 18}" fill="${active ? '#fef2f2' : '#ffffff'}" stroke="${active ? '#d71921' : '#cbd5e1'}" stroke-width="${active ? 3 : 2}" />
            <circle cx="${c.x}" cy="${c.y}" r="${active ? 8 : 6}" fill="${active ? '#d71921' : '#94a3b8'}" />
            ${
              active
                ? `<text x="${c.x}" y="${c.y - 24}" text-anchor="middle" font-size="11" font-weight="800" fill="#d71921">${order + 1}</text>`
                : ''
            }
          </g>
        `;
      })
      .join('');

    svgEl.innerHTML = `${lines.join('')}${dots}`;
    countEl.textContent =
      pattern.length === 0
        ? 'Deslizá tu dedo uniendo al menos 4 puntos (opcional)'
        : `Patrón marcado: ${pattern.length} puntos (${pattern.map((i) => i + 1).join(' → ')})`;
    if (onChange) onChange(pattern);
  }

  function getSvgPoint(clientX: number, clientY: number) {
    const rect = svgEl.getBoundingClientRect();
    const scaleX = 240 / (rect.width || 240);
    const scaleY = 240 / (rect.height || 240);
    return { x: (clientX - rect.left) * scaleX, y: (clientY - rect.top) * scaleY };
  }

  function hitTestDot(x: number, y: number): number {
    for (let i = 0; i < coords.length; i++) {
      if (Math.hypot(x - coords[i].x, y - coords[i].y) <= 26) return i;
    }
    return -1;
  }

  function addIntermediateIfSkipped(prev: number, next: number) {
    const r1 = Math.floor(prev / 3);
    const c1 = prev % 3;
    const r2 = Math.floor(next / 3);
    const c2 = next % 3;
    if ((r1 + r2) % 2 === 0 && (c1 + c2) % 2 === 0) {
      const mid = ((r1 + r2) / 2) * 3 + (c1 + c2) / 2;
      if (mid !== prev && mid !== next && !pattern.includes(mid)) pattern.push(mid);
    }
  }

  function handlePoint(clientX: number, clientY: number) {
    const pt = getSvgPoint(clientX, clientY);
    pointerPos = pt;
    const hit = hitTestDot(pt.x, pt.y);
    if (hit !== -1 && !pattern.includes(hit)) {
      if (pattern.length > 0) addIntermediateIfSkipped(pattern[pattern.length - 1], hit);
      pattern.push(hit);
    }
    render();
  }

  svgEl.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    try {
      svgEl.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    pattern = [];
    isDrawing = true;
    handlePoint(e.clientX, e.clientY);
  });
  svgEl.addEventListener('pointermove', (e) => {
    if (!isDrawing) return;
    e.preventDefault();
    handlePoint(e.clientX, e.clientY);
  });
  const endDraw = () => {
    if (!isDrawing) return;
    isDrawing = false;
    pointerPos = null;
    render();
  };
  svgEl.addEventListener('pointerup', endDraw);
  svgEl.addEventListener('pointercancel', endDraw);
  render();

  return {
    getPattern: () => [...pattern],
    clear: () => {
      pattern = [];
      isDrawing = false;
      pointerPos = null;
      render();
    },
  };
}

function wrapMountedContent(root: HTMLElement, innerHtml: string) {
  const needsHeader = root.id !== 'pq-root';
  const brand = getBrandInfo();
  if (!needsHeader) {
    root.innerHTML = innerHtml;
    return;
  }
  root.innerHTML = `
    <div class="pq-shell">
      <header class="pq-header">
        <div class="pq-header-inner">
          <a href="/" class="pq-brand">${escapeHtml(brand.name)}</a>
          <a href="/" class="pq-header-link">${svgIcon('arrow-left', 14)}<span>Volver a la tienda</span></a>
        </div>
      </header>
      <div class="pq-container">
        ${innerHtml}
      </div>
    </div>
  `;
}

function renderNotFound(root: HTMLElement, message: string) {
  stopLiveSubscription();
  wrapMountedContent(
    root,
    `
      <div class="pq-card pq-center-card">
        <div class="pq-empty-icon-lg">${svgIcon('file-text', 26)}</div>
        <div class="pq-kicker">NISSA · SERVICIO TÉCNICO</div>
        <h1 class="pq-title">Presupuesto no disponible</h1>
        <p style="color: #5c5c66; font-size: 14.5px; margin: 0 0 22px;">${escapeHtml(message)}</p>
        <a href="/" class="pq-btn-submit" style="display: inline-flex; align-items: center; justify-content: center; gap: 8px; text-decoration: none; max-width: 240px;">
          ${svgIcon('arrow-left', 16)}
          <span>Ir a la tienda</span>
        </a>
      </div>
    `
  );
}

function renderQuoteSummaryCard(quote: PublicQuoteView): string {
  const cat = normalizeDeviceCategory(quote.deviceCategory);
  const catInfo = DEVICE_CATEGORY_LABELS[cat];
  const fullModel = [quote.deviceBrand, quote.deviceModel].filter(Boolean).join(' ') || 'Equipo';
  const createdStr = formatTimestamp(quote.createdAt);

  const enabledWarranties = getEnabledWarrantyOptions(quote);
  const activePrice = getDisplayedQuotePrice(quote);
  const hasDiscount =
    quote.discountType && quote.discountType !== 'none' && Number(quote.discountValue) > 0;
  const discountLabel =
    quote.discountType === 'percent'
      ? `-${Number(quote.discountValue)}%`
      : `-${formatPrice(Number(quote.discountValue) || 0, quote.currency)}`;

  const warrantySelectorHtml =
    quote.status === 'pendiente' && enabledWarranties.length > 0
      ? `<div class="pq-warranty-picker">
           <div class="pq-warranty-picker-title">${svgIcon('shield', 14)}<span>Elegí tu cobertura de garantía</span></div>
           <div class="pq-warranty-options-grid">
             ${enabledWarranties
               .map(
                 (opt) => `
               <button type="button" class="pq-warranty-option ${opt.key === selectedWarrantyTier ? 'is-selected' : ''}" data-pq-warranty="${opt.key}">
                 <span class="pq-wopt-top">
                   <strong>${escapeHtml(opt.days)} días</strong>
                   <span class="pq-wopt-tag">${escapeHtml(opt.label)}</span>
                 </span>
                 <span class="pq-wopt-price">${escapeHtml(formatPrice(opt.price, quote.currency))}</span>
                 ${opt.description ? `<span class="pq-wopt-desc">${escapeHtml(opt.description)}</span>` : ''}
               </button>`
               )
               .join('')}
           </div>
         </div>`
      : '';

  return `
    <section class="pq-card pq-receipt-card">
      <div class="pq-kicker-row">
        <div class="pq-kicker">${escapeHtml(quote.quoteNumber)}</div>
        <span class="pq-meta-line">${svgIcon('smartphone', 13)}<span>${escapeHtml(catInfo.label)}</span></span>
      </div>
      <h1 class="pq-title">${escapeHtml(fullModel)}</h1>
      ${createdStr ? `<div class="pq-date-sub">Emitido el ${escapeHtml(createdStr)}</div>` : ''}

      <div class="pq-price-box">
        <div>
          <span class="pq-price-label">${quote.status === 'pendiente' && enabledWarranties.length > 0 ? 'Total según garantía elegida' : 'Total presupuestado'}</span>
          ${quote.estimatedTime ? `<span class="pq-price-meta">${escapeHtml(quote.estimatedTime)}</span>` : ''}
          ${hasDiscount ? `<span class="pq-discount-note">Descuento aplicado ${escapeHtml(discountLabel)}${quote.discountNote ? ` · ${escapeHtml(quote.discountNote)}` : ''}</span>` : ''}
        </div>
        <span class="pq-price-value" id="pq-live-total-price">${escapeHtml(formatPrice(activePrice, quote.currency))}</span>
      </div>

      ${warrantySelectorHtml}

      <div class="pq-detail-list">
        <div class="pq-detail-row">
          <span class="pq-detail-label">Reparación solicitada</span>
          <span class="pq-detail-text pq-detail-strong">${escapeHtml(quote.repairTitle)}</span>
        </div>
        ${
          quote.workToPerform
            ? `<div class="pq-detail-row">
                 <span class="pq-detail-label">Trabajo que se realizará</span>
                 <span class="pq-detail-text">${escapeHtml(quote.workToPerform)}</span>
               </div>`
            : ''
        }
        ${
          quote.diagnosis
            ? `<div class="pq-detail-row">
                 <span class="pq-detail-label">Diagnóstico técnico</span>
                 <span class="pq-detail-text">${escapeHtml(quote.diagnosis)}</span>
               </div>`
            : ''
        }
        <div class="pq-detail-grid-2">
          ${
            quote.warrantyText
              ? `<div class="pq-detail-row">
                   <span class="pq-detail-label">${svgIcon('shield', 12)} Garantía oficial</span>
                   <span class="pq-detail-text">${escapeHtml(quote.warrantyText)}</span>
                 </div>`
              : ''
          }
          ${
            quote.estimatedTime
              ? `<div class="pq-detail-row">
                   <span class="pq-detail-label">${svgIcon('clock', 12)} Tiempo estimado</span>
                   <span class="pq-detail-text">${escapeHtml(quote.estimatedTime)}</span>
                 </div>`
              : ''
          }
        </div>
        ${
          quote.deviceSerialOrImei
            ? `<div class="pq-detail-row">
                 <span class="pq-detail-label">Serie / IMEI</span>
                 <span class="pq-detail-text pq-mono-text">${escapeHtml(quote.deviceSerialOrImei)}</span>
               </div>`
            : ''
        }
        ${
          quote.deviceReceptionState
            ? `<div class="pq-detail-row">
                 <span class="pq-detail-label">Estado de recepción</span>
                 <span class="pq-detail-text">${escapeHtml(quote.deviceReceptionState)}</span>
               </div>`
            : ''
        }
        ${
          quote.notesForClient
            ? `<div class="pq-detail-row pq-notes-callout">
                 <span class="pq-detail-label">Observaciones para el cliente</span>
                 <span class="pq-detail-text">${escapeHtml(quote.notesForClient)}</span>
               </div>`
            : ''
        }
      </div>

      <div class="pq-summary-actions">
        <button type="button" class="pq-btn-clear" id="pq-download-png-btn">
          ${svgIcon('download', 15)}
          <span>Descargar comprobante</span>
        </button>
        ${
          currentAuthUser
            ? `<button type="button" class="pq-btn-clear" id="pq-claim-account-btn">
                 ${svgIcon('bookmark', 15)}
                 <span>Guardar en mi cuenta</span>
               </button>`
            : ''
        }
      </div>
      ${
        !currentAuthUser
          ? `<div class="pq-club-banner">
               <div class="pq-club-banner-icon">${svgIcon('award', 18)}</div>
               <div class="pq-club-banner-text">
                 <div class="pq-club-banner-kicker">Club NISSA</div>
                 <div class="pq-club-banner-title">Ingresá con Google para guardar esta orden y sumar hasta 250 pts</div>
               </div>
               <a href="/#mi-cuenta" class="pq-club-banner-link">Entrar</a>
             </div>`
          : ''
      }
      ${
        quoteClaimedMessage
          ? `<div class="pq-claim-note">${escapeHtml(quoteClaimedMessage)}</div>`
          : ''
      }
    </section>
  `;
}

function downloadQuoteCardPng(quote: PublicQuoteView) {
  const canvas = document.createElement('canvas');
  const w = 1080;
  const h = 1350;
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const brand = getBrandInfo();
  const st = getStatusMeta(quote.status);
  const fullModel = [quote.deviceBrand, quote.deviceModel].filter(Boolean).join(' ') || 'Equipo';

  ctx.fillStyle = '#f4f4f6';
  ctx.fillRect(0, 0, w, h);

  ctx.fillStyle = 'rgba(10,10,11,0.06)';
  for (let x = 28; x < w; x += 36) {
    for (let y = 28; y < h; y += 36) {
      ctx.beginPath();
      ctx.arc(x, y, 1.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.roundRect(64, 64, w - 128, h - 128, 42);
  ctx.fill();
  ctx.strokeStyle = 'rgba(10,10,11,0.12)';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = '#d71921';
  ctx.fillRect(120, 128, 16, 16);
  ctx.fillStyle = '#0a0a0b';
  ctx.font = '800 36px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(brand.name, 150, 148);

  ctx.fillStyle = '#6e6e75';
  ctx.font = '700 20px "Space Mono", monospace';
  ctx.fillText(quote.quoteNumber, w - 120 - ctx.measureText(quote.quoteNumber).width, 145);

  ctx.strokeStyle = 'rgba(10,10,11,0.09)';
  ctx.beginPath();
  ctx.moveTo(120, 188);
  ctx.lineTo(w - 120, 188);
  ctx.stroke();

  ctx.fillStyle = '#d71921';
  ctx.font = '700 22px "Space Mono", monospace';
  ctx.fillText(st.label.toUpperCase(), 120, 244);

  ctx.fillStyle = '#0a0a0b';
  ctx.font = '800 54px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(fullModel.slice(0, 28), 120, 314);

  ctx.fillStyle = '#f4f4f6';
  ctx.beginPath();
  ctx.roundRect(120, 356, w - 240, 132, 24);
  ctx.fill();
  ctx.fillStyle = '#6e6e75';
  ctx.font = '700 20px "Space Mono", monospace';
  ctx.fillText('TOTAL PRESUPUESTADO', 156, 408);
  ctx.fillStyle = '#0a0a0b';
  ctx.font = '800 56px "Space Mono", monospace';
  ctx.fillText(formatPrice(quote.estimatedPrice, quote.currency), 156, 464);

  let cursorY = 556;
  const writeRow = (label: string, text?: string) => {
    if (!text || cursorY > h - 220) return;
    ctx.fillStyle = '#8e8e95';
    ctx.font = '700 18px "Space Mono", monospace';
    ctx.fillText(label.toUpperCase(), 120, cursorY);
    cursorY += 34;

    ctx.fillStyle = '#0a0a0b';
    ctx.font = '500 26px "Plus Jakarta Sans", sans-serif';
    const words = text.split(/\s+/);
    let line = '';
    const maxW = w - 240;
    for (const word of words) {
      const test = line ? `${line} ${word}` : word;
      if (ctx.measureText(test).width > maxW) {
        ctx.fillText(line, 120, cursorY);
        cursorY += 34;
        line = word;
        if (cursorY > h - 210) break;
      } else {
        line = test;
      }
    }
    if (line && cursorY <= h - 200) {
      ctx.fillText(line, 120, cursorY);
      cursorY += 46;
    }
  };

  writeRow('Reparación solicitada', quote.repairTitle);
  writeRow('Trabajo a realizar', quote.workToPerform);
  writeRow('Diagnóstico', quote.diagnosis);
  writeRow('Garantía oficial', quote.warrantyText);
  writeRow('Tiempo estimado', quote.estimatedTime);
  writeRow('Observaciones', quote.notesForClient);

  ctx.fillStyle = '#6e6e75';
  ctx.font = '600 20px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(`${brand.name} · Servicio Técnico Oficial`, 120, h - 114);

  const link = document.createElement('a');
  link.download = `${quote.quoteNumber || 'presupuesto-nissa'}.png`;
  link.href = canvas.toDataURL('image/png');
  link.click();
}

function renderAcceptedCard(quote: PublicQuoteView): string {
  const brand = getBrandInfo();
  const fullModel = [quote.deviceBrand, quote.deviceModel].filter(Boolean).join(' ');
  const waMsg = encodeURIComponent(
    `Hola ${brand.name}! Te escribo por el presupuesto ${quote.quoteNumber} para ${fullModel} (${quote.repairTitle}).`
  );
  const acceptedStr = formatTimestamp(quote.acceptedAt);
  const rejectedStr = formatTimestamp(quote.rejectedAt);
  const isRejected = quote.status === 'rechazado';
  const isCancelled = quote.status === 'cancelado';

  return `
    <section class="pq-card">
      <div class="pq-kicker">${isRejected ? 'ORDEN CERRADA' : isCancelled ? 'ORDEN CANCELADA' : 'ORDEN CONFIRMADA'}</div>
      <h2 class="pq-section-title">${
        isRejected
          ? 'Presupuesto rechazado'
          : isCancelled
            ? 'Presupuesto cancelado'
            : 'Estado de tu orden en NISSA'
      }</h2>
      <p class="pq-section-sub">
        ${
          isRejected
            ? `Registramos tu rechazo${rejectedStr ? ` el ${escapeHtml(rejectedStr)}` : ''}. Este presupuesto ya fue cerrado.`
            : 'Tu confirmación quedó registrada. Este enlace se actualiza automáticamente en tiempo real con cada novedad del laboratorio.'
        }
      </p>
      ${
        acceptedStr && !isRejected && !isCancelled
          ? `<div class="pq-confirm-stamp">${svgIcon('check-circle', 16)}<span>Aceptado digitalmente el ${escapeHtml(acceptedStr)}${
              quote.acceptedCustomerFirstName ? ` · ${escapeHtml(quote.acceptedCustomerFirstName)}` : ''
            }</span></div>`
          : ''
      }
      <div class="pq-taller-info-box">
        <strong>Laboratorio técnico NISSA</strong>
        <p>Ante cualquier novedad importante o cuando tu equipo esté listo para retirar te avisaremos por WhatsApp.</p>
      </div>
      <a href="https://wa.me/${brand.whatsapp}?text=${waMsg}" target="_blank" rel="noopener noreferrer" class="pq-btn-whatsapp">
        ${svgIcon('message', 17)}
        <span>Consultar por WhatsApp</span>
      </a>
    </section>
  `;
}

function attachSummaryActions(quote: PublicQuoteView) {
  const dlBtn = document.getElementById('pq-download-png-btn');
  dlBtn?.addEventListener('click', () => downloadQuoteCardPng(quote));

  const claimBtn = document.getElementById('pq-claim-account-btn') as HTMLButtonElement | null;
  claimBtn?.addEventListener('click', async () => {
    claimBtn.disabled = true;
    claimBtn.textContent = 'Guardando...';
    try {
      await claimQuoteForUser(quote.shareToken);
      quoteClaimedMessage = 'Guardado en tu cuenta. Podés verlo desde Club NISSA.';
      const note = document.createElement('div');
      note.className = 'pq-claim-note';
      note.textContent = quoteClaimedMessage;
      claimBtn.parentElement?.after(note);
      claimBtn.innerHTML = `${svgIcon('check', 15)}<span>Guardado</span>`;
    } catch (err) {
      claimBtn.disabled = false;
      claimBtn.innerHTML = `${svgIcon('bookmark', 15)}<span>Guardar en mi cuenta</span>`;
      console.error(err);
    }
  });
}

function renderAcceptancePage(root: HTMLElement, quote: PublicQuoteView) {
  ensureStylesLoaded();
  activeQuoteSnapshot = quote;
  const enabledWarranties = getEnabledWarrantyOptions(quote);
  if (quote.selectedWarrantyKey) {
    selectedWarrantyTier = quote.selectedWarrantyKey;
  } else if (enabledWarranties.length > 0 && !enabledWarranties.some((o) => o.key === selectedWarrantyTier)) {
    selectedWarrantyTier =
      enabledWarranties.find((o) => o.key === 'estandar')?.key || enabledWarranties[0].key;
  }
  const isPending = quote.status === 'pendiente';

  if (!isPending) {
    wrapMountedContent(
      root,
      `
        ${renderTimelineTracker(quote)}
        <div class="pq-grid">
          ${renderQuoteSummaryCard(quote)}
          ${renderAcceptedCard(quote)}
        </div>
      `
    );
    attachSummaryActions(quote);
    return;
  }

  let activeUnlockMethod: UnlockMethod = 'none';
  let isSubmitting = false;

  wrapMountedContent(
    root,
    `
      <div id="pq-update-banner" class="pq-update-toast" style="display: none;">
        <span>Hay una actualización reciente en este presupuesto.</span>
        <button type="button" class="pq-refresh-btn" id="pq-banner-refresh-btn">Ver actualización</button>
      </div>
      ${renderTimelineTracker(quote)}
      <div class="pq-grid">
        ${renderQuoteSummaryCard(quote)}

        <section class="pq-card">
          <div class="pq-kicker">CONFIRMACIÓN DIGITAL</div>
          <h2 class="pq-section-title">Aceptar o rechazar presupuesto</h2>
          <p class="pq-section-sub">Completá tus datos para autorizar la reparación y seguir el avance en tiempo real desde este mismo enlace.</p>

          <div id="pq-form-error" class="pq-error-box" style="display: none;"></div>

          <form id="pq-accept-form" novalidate>
            <div class="pq-field-row">
              <div class="pq-field">
                <label class="pq-label" for="pq-first-name">Nombre <span class="pq-req">*</span></label>
                <input class="pq-input" type="text" id="pq-first-name" required maxlength="80" placeholder="Ej: Lucas" autocomplete="given-name">
              </div>
              <div class="pq-field">
                <label class="pq-label" for="pq-last-name">Apellido <span class="pq-req">*</span></label>
                <input class="pq-input" type="text" id="pq-last-name" required maxlength="80" placeholder="Ej: Gómez" autocomplete="family-name">
              </div>
            </div>

            <div class="pq-field-row">
              <div class="pq-field">
                <label class="pq-label" for="pq-dni">DNI <span class="pq-req">*</span></label>
                <input class="pq-input" type="text" id="pq-dni" required maxlength="40" placeholder="Ej: 38.456.789">
              </div>
              <div class="pq-field">
                <label class="pq-label" for="pq-phone">Teléfono / WhatsApp <span class="pq-req">*</span></label>
                <input class="pq-input" type="tel" id="pq-phone" required maxlength="50" placeholder="Ej: 11 5555-4444" autocomplete="tel">
              </div>
            </div>

            <div class="pq-field-row">
              <div class="pq-field">
                <label class="pq-label" for="pq-email">Correo electrónico <span class="pq-req">*</span></label>
                <input class="pq-input" type="email" id="pq-email" required maxlength="160" placeholder="Ej: lucas@correo.com" autocomplete="email" value="${escapeHtml(currentAuthUser?.email || '')}">
              </div>
              <div class="pq-field">
                <label class="pq-label" for="pq-address">Dirección (opcional)</label>
                <input class="pq-input" type="text" id="pq-address" maxlength="240" placeholder="Opcional" autocomplete="street-address">
              </div>
            </div>

            <div class="pq-field">
              <label class="pq-label" for="pq-imei">Color, serie o detalle físico (opcional)</label>
              <input class="pq-input" type="text" id="pq-imei" maxlength="160" placeholder="Ej: Negro con funda / detalle en borde" value="${escapeHtml(quote.deviceSerialOrImei || '')}">
            </div>

            ${
              quote.requireDeviceAccess !== false
                ? `
                  <div class="pq-field" style="margin-top: 6px;">
                    <label class="pq-label">Clave de desbloqueo del dispositivo (opcional — solo visible para el taller)</label>
                    <div class="pq-segmented" id="pq-unlock-tabs">
                      <button type="button" class="pq-seg-btn active" data-method="none">Sin clave</button>
                      <button type="button" class="pq-seg-btn" data-method="pin">PIN numérico</button>
                      <button type="button" class="pq-seg-btn" data-method="password">Contraseña</button>
                      <button type="button" class="pq-seg-btn" data-method="pattern">Patrón</button>
                    </div>

                    <div id="pq-panel-none" class="pq-panel-info">
                      Sin clave o dispositivo desbloqueado para realizar las pruebas técnicas.
                    </div>

                    <div id="pq-panel-pin" style="display: none;">
                      <div class="pq-pass-wrap">
                        <input class="pq-input" type="password" inputmode="numeric" id="pq-pin-input" maxlength="32" placeholder="PIN numérico (opcional)">
                        <button type="button" class="pq-eye-btn" id="pq-toggle-pin" aria-label="Ver PIN">${svgIcon('eye', 17)}</button>
                      </div>
                    </div>

                    <div id="pq-panel-password" style="display: none;">
                      <div class="pq-pass-wrap">
                        <input class="pq-input" type="password" id="pq-pass-input" maxlength="64" placeholder="Contraseña del dispositivo (opcional)">
                        <button type="button" class="pq-eye-btn" id="pq-toggle-pass" aria-label="Ver contraseña">${svgIcon('eye', 17)}</button>
                      </div>
                    </div>

                    <div id="pq-panel-pattern" class="pq-pattern-wrap" style="display: none;">
                      <svg id="pq-pattern-svg" class="pq-pattern-svg" viewBox="0 0 240 240" aria-label="Dibujar patrón de desbloqueo"></svg>
                      <div class="pq-pattern-actions">
                        <span id="pq-pattern-count">Deslizá tu dedo uniendo al menos 4 puntos (opcional)</span>
                        <button type="button" class="pq-btn-clear" id="pq-pattern-clear">Borrar</button>
                      </div>
                    </div>

                    <input class="pq-input" type="text" id="pq-unlock-notes" maxlength="400" style="margin-top: 8px;" placeholder="Observación sobre acceso o desbloqueo (opcional)">
                  </div>
                `
                : ''
            }

            <div class="pq-field" style="margin-top: 8px;">
              <label class="pq-label" for="pq-notes">Observaciones adicionales (opcional)</label>
              <textarea class="pq-textarea" id="pq-notes" maxlength="1000" placeholder="Ej: No formatear, detalle adicional del equipo, horario de entrega..."></textarea>
            </div>

            <label class="pq-checkbox-row">
              <input type="checkbox" id="pq-terms" required>
              <span>
                Acepto el presupuesto y autorizo la reparación conforme a los
                <a href="/terminos-y-condiciones.html" target="_blank" rel="noopener noreferrer" style="color: #d71921; font-weight: 700;">términos y condiciones</a>. <span class="pq-req">*</span>
              </span>
            </label>

            <button type="submit" class="pq-btn-submit" id="pq-submit-btn">
              ${svgIcon('check', 16)}
              <span>Aceptar presupuesto y autorizar reparación</span>
            </button>
          </form>

          <div class="pq-reject-zone">
            <button type="button" class="pq-btn-reject-toggle" id="pq-reject-open-btn">
              No deseo reparar · Rechazar presupuesto
            </button>

            <div id="pq-reject-panel" class="pq-reject-panel" style="display: none;">
              <label class="pq-label" for="pq-reject-reason">¿Querés indicarnos el motivo del rechazo? (opcional)</label>
              <textarea class="pq-textarea" id="pq-reject-reason" maxlength="600" placeholder="Ej: Lo voy a pensar, demora, presupuesto elevado..."></textarea>
              <div class="pq-reject-actions">
                <button type="button" class="pq-btn-reject-confirm" id="pq-reject-confirm-btn">Confirmar rechazo</button>
                <button type="button" class="pq-btn-clear" id="pq-reject-cancel-btn">Cancelar</button>
              </div>
            </div>
          </div>
        </section>
      </div>
    `
  );

  attachSummaryActions(quote);

  const warrantyButtons = document.querySelectorAll<HTMLButtonElement>('[data-pq-warranty]');
  const liveTotalEl = document.getElementById('pq-live-total-price');
  if (warrantyButtons.length > 0 && enabledWarranties.length > 0) {
    warrantyButtons.forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = (btn.getAttribute('data-pq-warranty') || 'estandar') as WarrantyTierKey;
        const found = enabledWarranties.find((o) => o.key === key);
        if (!found) return;
        selectedWarrantyTier = key;
        warrantyButtons.forEach((b) =>
          b.classList.toggle('is-selected', b.getAttribute('data-pq-warranty') === key)
        );
        if (liveTotalEl) {
          liveTotalEl.textContent = formatPrice(found.price, quote.currency);
        }
      });
    });
  }

  let patternCtrl: PatternController | null = null;
  if (quote.requireDeviceAccess !== false) {
    const svgEl = document.getElementById('pq-pattern-svg') as unknown as SVGSVGElement | null;
    const countEl = document.getElementById('pq-pattern-count');
    const clearBtn = document.getElementById('pq-pattern-clear');
    if (svgEl && countEl) {
      patternCtrl = initPatternPad(svgEl, countEl);
      clearBtn?.addEventListener('click', () => patternCtrl?.clear());
    }

    const tabs = document.querySelectorAll('#pq-unlock-tabs .pq-seg-btn');
    const panels: Record<UnlockMethod, HTMLElement | null> = {
      none: document.getElementById('pq-panel-none'),
      pin: document.getElementById('pq-panel-pin'),
      password: document.getElementById('pq-panel-password'),
      pattern: document.getElementById('pq-panel-pattern'),
    };

    tabs.forEach((btn) => {
      btn.addEventListener('click', () => {
        const method = (btn.getAttribute('data-method') || 'none') as UnlockMethod;
        activeUnlockMethod = method;
        tabs.forEach((t) => t.classList.remove('active'));
        btn.classList.add('active');
        (Object.keys(panels) as UnlockMethod[]).forEach((k) => {
          const el = panels[k];
          if (el) el.style.display = k === method ? (k === 'pattern' ? 'flex' : 'block') : 'none';
        });
      });
    });

    const togglePinBtn = document.getElementById('pq-toggle-pin');
    const pinInput = document.getElementById('pq-pin-input') as HTMLInputElement | null;
    togglePinBtn?.addEventListener('click', () => {
      if (!pinInput) return;
      pinInput.type = pinInput.type === 'password' ? 'text' : 'password';
    });

    const togglePassBtn = document.getElementById('pq-toggle-pass');
    const passInput = document.getElementById('pq-pass-input') as HTMLInputElement | null;
    togglePassBtn?.addEventListener('click', () => {
      if (!passInput) return;
      passInput.type = passInput.type === 'password' ? 'text' : 'password';
    });
  }

  const form = document.getElementById('pq-accept-form') as HTMLFormElement | null;
  const errorBox = document.getElementById('pq-form-error');
  const submitBtn = document.getElementById('pq-submit-btn') as HTMLButtonElement | null;

  function showError(msg: string) {
    if (!errorBox) return;
    errorBox.textContent = msg;
    errorBox.style.display = 'block';
    errorBox.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  form?.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (isSubmitting) return;
    if (errorBox) errorBox.style.display = 'none';

    const customerFirstName = (document.getElementById('pq-first-name') as HTMLInputElement | null)?.value.trim() || '';
    const customerLastName = (document.getElementById('pq-last-name') as HTMLInputElement | null)?.value.trim() || '';
    const customerDni = (document.getElementById('pq-dni') as HTMLInputElement | null)?.value.trim() || '';
    const customerPhone = (document.getElementById('pq-phone') as HTMLInputElement | null)?.value.trim() || '';
    const customerEmail = (document.getElementById('pq-email') as HTMLInputElement | null)?.value.trim() || '';
    const customerAddress = (document.getElementById('pq-address') as HTMLInputElement | null)?.value.trim() || '';
    const deviceColorOrImei = (document.getElementById('pq-imei') as HTMLInputElement | null)?.value.trim() || '';
    const unlockNotes = (document.getElementById('pq-unlock-notes') as HTMLInputElement | null)?.value.trim() || '';
    const customerNotes = (document.getElementById('pq-notes') as HTMLTextAreaElement | null)?.value.trim() || '';
    const acceptedTerms = Boolean((document.getElementById('pq-terms') as HTMLInputElement | null)?.checked);

    if (customerFirstName.length < 2) {
      showError('Por favor ingresá tu nombre.');
      return;
    }
    if (customerLastName.length < 2) {
      showError('Por favor ingresá tu apellido.');
      return;
    }
    if (customerDni.replace(/\D/g, '').length < 5 && customerDni.length < 5) {
      showError('Por favor ingresá tu DNI.');
      return;
    }
    if (customerPhone.length < 6) {
      showError('Por favor ingresá un número de teléfono o WhatsApp válido.');
      return;
    }
    if (!customerEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customerEmail)) {
      showError('Por favor ingresá un correo electrónico válido.');
      return;
    }

    let unlockCode = '';
    let unlockPattern: number[] = [];
    if (quote.requireDeviceAccess !== false) {
      if (activeUnlockMethod === 'pin') {
        unlockCode = (document.getElementById('pq-pin-input') as HTMLInputElement | null)?.value.trim() || '';
      } else if (activeUnlockMethod === 'password') {
        unlockCode = (document.getElementById('pq-pass-input') as HTMLInputElement | null)?.value.trim() || '';
      } else if (activeUnlockMethod === 'pattern') {
        unlockPattern = patternCtrl ? patternCtrl.getPattern() : [];
        if (unlockPattern.length > 0 && unlockPattern.length < 4) {
          showError('Si dibujás un patrón de desbloqueo, uní al menos 4 puntos (o elegí Sin clave).');
          return;
        }
      }
    }

    if (!acceptedTerms) {
      showError('Tenés que aceptar los términos y condiciones para continuar.');
      return;
    }

    isSubmitting = true;
    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.textContent = 'Registrando confirmación...';
    }

    try {
      const enabledWarranties = getEnabledWarrantyOptions(quote);
      const chosenWarranty =
        enabledWarranties.find((o) => o.key === selectedWarrantyTier) || enabledWarranties[0];
      const updated = await submitPublicQuoteAcceptance(quote, {
        customerFirstName,
        customerLastName,
        customerDni,
        customerPhone,
        customerEmail,
        customerAddress,
        deviceColorOrImei,
        unlockMethod: activeUnlockMethod,
        unlockCode,
        unlockPattern,
        unlockNotes,
        customerNotes,
        acceptedTerms,
        ...(chosenWarranty
          ? {
              selectedWarrantyKey: chosenWarranty.key,
              selectedWarrantyPrice: chosenWarranty.price,
            }
          : {}),
      });
      if (currentAuthUser) {
        claimQuoteForUser(quote.shareToken).catch(() => {});
      }
      renderAcceptancePage(root, updated);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      isSubmitting = false;
      console.error(err);
      showError('No se pudo registrar tu confirmación. Verificá tu conexión e intentá nuevamente.');
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.innerHTML = `${svgIcon('check', 16)}<span>Aceptar presupuesto y autorizar reparación</span>`;
      }
    }
  });

  const rejectOpenBtn = document.getElementById('pq-reject-open-btn');
  const rejectPanel = document.getElementById('pq-reject-panel');
  const rejectConfirmBtn = document.getElementById('pq-reject-confirm-btn') as HTMLButtonElement | null;
  const rejectCancelBtn = document.getElementById('pq-reject-cancel-btn');

  rejectOpenBtn?.addEventListener('click', () => {
    if (rejectPanel) rejectPanel.style.display = 'block';
    rejectOpenBtn.setAttribute('style', 'display: none;');
  });
  rejectCancelBtn?.addEventListener('click', () => {
    if (rejectPanel) rejectPanel.style.display = 'none';
    rejectOpenBtn?.removeAttribute('style');
  });
  rejectConfirmBtn?.addEventListener('click', async () => {
    if (isSubmitting) return;
    const reason = (document.getElementById('pq-reject-reason') as HTMLTextAreaElement | null)?.value.trim() || '';
    isSubmitting = true;
    if (rejectConfirmBtn) {
      rejectConfirmBtn.disabled = true;
      rejectConfirmBtn.textContent = 'Registrando rechazo...';
    }
    if (submitBtn) submitBtn.disabled = true;
    try {
      const updated = await submitPublicQuoteRejection(quote, reason);
      renderAcceptancePage(root, updated);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      isSubmitting = false;
      console.error(err);
      showError('No se pudo registrar el rechazo. Intentá nuevamente.');
      if (rejectConfirmBtn) {
        rejectConfirmBtn.disabled = false;
        rejectConfirmBtn.textContent = 'Confirmar rechazo';
      }
      if (submitBtn) submitBtn.disabled = false;
    }
  });
}

export function initPresupuestoApp(rootEl?: HTMLElement | null) {
  ensureStylesLoaded();
  const params = new URLSearchParams(window.location.search);
  const pathParts = window.location.pathname.match(/\/(?:p|presupuesto)\/([a-zA-Z0-9_-]+)/i);
  const token = (params.get('q') || params.get('id') || (pathParts ? pathParts[1] : '') || '').trim();

  const pqRoot = document.getElementById('pq-root');
  const embeddedContainer = document.getElementById('presupuesto-cliente-container');
  const root = rootEl || pqRoot || embeddedContainer || document.getElementById('presupuesto-app-root');
  if (!root) return;
  if (!token && root === embeddedContainer && !pqRoot) return;

  if (!token || !/^[a-zA-Z0-9_-]{8,64}$/.test(token)) {
    renderNotFound(root, 'El enlace del presupuesto no es válido o está incompleto.');
    return;
  }

  activeToken = token;
  stopLiveSubscription();
  testFirestoreConnection().catch(() => {});

  onAuthStateChanged(auth, (user) => {
    currentAuthUser = user;
  });

  wrapMountedContent(
    root,
    `
      <div class="pq-card pq-center-card">
        <div class="pq-skeleton" style="width: 40%; margin: 0 auto 16px;"></div>
        <div class="pq-skeleton" style="width: 75%; height: 32px; margin: 0 auto 16px;"></div>
        <div class="pq-skeleton" style="width: 60%; margin: 0 auto;"></div>
        <p style="color: #5c5c66; font-size: 13.5px; margin-top: 18px;">Cargando presupuesto en tiempo real...</p>
      </div>
    `
  );

  activeUnsubscribe = subscribePublicQuoteByToken(
    token,
    (quote) => {
      if (activeToken !== token) return;
      if (!quote) {
        renderNotFound(root, 'Este presupuesto no existe o ya no está disponible.');
        return;
      }

      if (
        activeQuoteSnapshot &&
        quoteSnapshotSignature(quote) === quoteSnapshotSignature(activeQuoteSnapshot)
      ) {
        return;
      }

      const activeForm = document.getElementById('pq-accept-form');
      if (activeForm && quote.status === 'pendiente' && activeQuoteSnapshot) {
        const banner = document.getElementById('pq-update-banner');
        const applyBtn = document.getElementById('pq-banner-refresh-btn');
        if (banner) {
          banner.style.display = 'flex';
          applyBtn?.addEventListener('click', () => renderAcceptancePage(root, quote), { once: true });
        }
        return;
      }

      renderAcceptancePage(root, quote);
    },
    () => {
      renderNotFound(root, 'No pudimos conectar con el servicio de presupuestos. Revisá tu conexión e intentá nuevamente.');
    }
  );
}

if (typeof window !== 'undefined') {
  (window as unknown as { initPresupuestoApp?: typeof initPresupuestoApp }).initPresupuestoApp =
    initPresupuestoApp;
  const run = () => {
    ensureStylesLoaded();
    const pqRoot = document.getElementById('pq-root');
    const embedded = document.getElementById('presupuesto-cliente-container');
    const params = new URLSearchParams(window.location.search);
    if (pqRoot || (embedded && (params.has('q') || params.has('id')))) {
      initPresupuestoApp(pqRoot || embedded);
    }
  };
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', run);
  } else {
    run();
  }
}

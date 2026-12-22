import {
  collection,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
  limit,
  orderBy,
  type Unsubscribe,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType, timestampToIso } from './firebaseClient';

export type DeviceCategory = 'celulares' | 'notebooks' | 'consolas_ps' | 'mandos' | 'otros';

export const DEVICE_CATEGORY_LABELS: Record<DeviceCategory, { label: string; icon: string }> = {
  celulares: { label: 'Celulares', icon: '📱' },
  notebooks: { label: 'Notebooks', icon: '💻' },
  consolas_ps: { label: 'Consolas PlayStation', icon: '🎮' },
  mandos: { label: 'Mandos y joysticks', icon: '🕹️' },
  otros: { label: 'Otros dispositivos', icon: '🔧' },
};

export type QuoteStatus =
  | 'pendiente'
  | 'aceptado'
  | 'equipo_recibido'
  | 'en_diagnostico'
  | 'en_revision'
  | 'esperando_autorizacion'
  | 'esperando_repuesto'
  | 'en_reparacion'
  | 'en_pruebas'
  | 'reparacion_finalizada'
  | 'listo'
  | 'entregado'
  | 'cancelado'
  | 'rechazado';

export interface QuoteStatusMeta {
  key: QuoteStatus;
  label: string;
  shortLabel: string;
  icon: string;
  cssClass: string;
  stepIndex: number;
  clientExplanation: string;
}

export const QUOTE_STATUS_LIST: QuoteStatusMeta[] = [
  {
    key: 'pendiente',
    label: 'Presupuesto pendiente',
    shortLabel: 'Pendiente',
    icon: '⏳',
    cssClass: 'st-pendiente',
    stepIndex: 0,
    clientExplanation:
      'Revisá el diagnóstico, el trabajo propuesto y el importe total. Podés aceptar o rechazar este presupuesto desde esta misma página.',
  },
  {
    key: 'aceptado',
    label: 'Presupuesto aceptado',
    shortLabel: 'Aceptado',
    icon: '✓',
    cssClass: 'st-aceptado',
    stepIndex: 1,
    clientExplanation:
      'Tu confirmación quedó registrada correctamente. Ya podés acercar o coordinar la entrega de tu equipo al laboratorio técnico de NISSA.',
  },
  {
    key: 'equipo_recibido',
    label: 'Equipo recibido',
    shortLabel: 'Recibido',
    icon: '📥',
    cssClass: 'st-equipo_recibido',
    stepIndex: 2,
    clientExplanation:
      'Recibimos tu dispositivo en nuestro laboratorio técnico y registramos su ingreso.',
  },
  {
    key: 'en_diagnostico',
    label: 'En diagnóstico',
    shortLabel: 'En diagnóstico',
    icon: '🔍',
    cssClass: 'st-en_diagnostico',
    stepIndex: 3,
    clientExplanation:
      'Nuestro equipo técnico está evaluando y verificando el estado general y la falla del dispositivo.',
  },
  {
    key: 'esperando_autorizacion',
    label: 'Esperando autorización',
    shortLabel: 'Esp. autorización',
    icon: '📝',
    cssClass: 'st-esperando_autorizacion',
    stepIndex: 4,
    clientExplanation:
      'Necesitamos tu confirmación adicional antes de avanzar. Revisá las observaciones o escribinos por WhatsApp.',
  },
  {
    key: 'esperando_repuesto',
    label: 'Esperando repuesto',
    shortLabel: 'Esp. repuesto',
    icon: '📦',
    cssClass: 'st-esperando_repuesto',
    stepIndex: 5,
    clientExplanation:
      'Estamos aguardando la llegada o validación del repuesto específico requerido para tu equipo.',
  },
  {
    key: 'en_reparacion',
    label: 'En reparación',
    shortLabel: 'En reparación',
    icon: '🔧',
    cssClass: 'st-en_reparacion',
    stepIndex: 6,
    clientExplanation:
      'Tu dispositivo se encuentra actualmente en mesa de trabajo realizando la reparación presupuestada.',
  },
  {
    key: 'en_pruebas',
    label: 'En pruebas y control de calidad',
    shortLabel: 'En pruebas',
    icon: '🧪',
    cssClass: 'st-en_pruebas',
    stepIndex: 7,
    clientExplanation:
      'La intervención principal finalizó. Estamos realizando pruebas funcionales y control de calidad antes de cerrar la orden.',
  },
  {
    key: 'reparacion_finalizada',
    label: 'Reparación finalizada',
    shortLabel: 'Finalizada',
    icon: '🛠️',
    cssClass: 'st-reparacion_finalizada',
    stepIndex: 8,
    clientExplanation:
      'La reparación concluyó satisfactoriamente. Estamos preparando tu equipo para la entrega.',
  },
  {
    key: 'listo',
    label: 'Listo para retirar',
    shortLabel: 'Listo p/ retirar',
    icon: '✅',
    cssClass: 'st-listo',
    stepIndex: 9,
    clientExplanation:
      '¡Tu equipo ya está terminado y listo para retirar! Escribinos por WhatsApp para coordinar el horario.',
  },
  {
    key: 'entregado',
    label: 'Entregado',
    shortLabel: 'Entregado',
    icon: '🤝',
    cssClass: 'st-entregado',
    stepIndex: 10,
    clientExplanation:
      '¡Gracias por confiar en NISSA! Este servicio ya fue entregado y cuenta con la garantía detallada en tu presupuesto.',
  },
  {
    key: 'cancelado',
    label: 'Cancelado',
    shortLabel: 'Cancelado',
    icon: '✕',
    cssClass: 'st-cancelado',
    stepIndex: -1,
    clientExplanation:
      'Esta orden fue cancelada. Si necesitás asistencia o un nuevo presupuesto, escribinos por WhatsApp.',
  },
];

export function getStatusMeta(status: string): QuoteStatusMeta {
  if (status === 'en_revision') {
    return QUOTE_STATUS_LIST.find((s) => s.key === 'en_diagnostico') || QUOTE_STATUS_LIST[3];
  }
  if (status === 'rechazado') {
    return {
      key: 'rechazado',
      label: 'Presupuesto rechazado',
      shortLabel: 'Rechazado',
      icon: '✕',
      cssClass: 'st-rechazado',
      stepIndex: -1,
      clientExplanation:
        'Indicaste el rechazo de este presupuesto. Si cambiás de opinión o querés consultarnos otra alternativa, escribinos por WhatsApp.',
    };
  }
  return QUOTE_STATUS_LIST.find((s) => s.key === status) || QUOTE_STATUS_LIST[0];
}

export type InspectionComponentStatus =
  | 'funciona'
  | 'no_funciona'
  | 'con_fallas'
  | 'no_probado'
  | 'no_corresponde';

export const INSPECTION_STATUS_OPTIONS: Array<{
  value: InspectionComponentStatus;
  label: string;
  shortLabel: string;
}> = [
  { value: 'funciona', label: 'Funciona correctamente', shortLabel: 'Funciona' },
  { value: 'no_funciona', label: 'No funciona', shortLabel: 'No funciona' },
  { value: 'con_fallas', label: 'Presenta fallas', shortLabel: 'Con fallas' },
  { value: 'no_probado', label: 'No probado', shortLabel: 'No probado' },
  { value: 'no_corresponde', label: 'No corresponde', shortLabel: 'N/C' },
];

export const INSPECTION_PRESETS: Record<DeviceCategory, string[]> = {
  celulares: [
    'Pantalla y táctil',
    'Cámaras frontal y trasera',
    'Micrófono',
    'Parlantes',
    'Auricular',
    'Botones',
    'Conector de carga',
    'Batería',
    'Wi-Fi',
    'Bluetooth',
    'Señal',
    'Sensores',
    'Face ID o huella',
    'Estado físico',
  ],
  consolas_ps: [
    'Encendido',
    'HDMI',
    'USB',
    'Wi-Fi',
    'Bluetooth',
    'Lector',
    'Ventilación',
    'Temperatura',
    'Almacenamiento',
    'Estado físico',
  ],
  mandos: [
    'Joysticks y drift',
    'Gatillos L2/R2',
    'Botones',
    'Cruceta',
    'Vibración',
    'Bluetooth',
    'Conector de carga',
    'Batería',
    'Touchpad (cuando corresponda)',
  ],
  notebooks: [
    'Pantalla',
    'Teclado',
    'Touchpad',
    'Batería',
    'Cargador',
    'Puertos USB',
    'HDMI',
    'Wi-Fi',
    'Bluetooth',
    'Cámara',
    'Micrófono',
    'Parlantes',
    'Temperatura',
    'Estado físico',
  ],
  otros: [
    'Encendido',
    'Alimentación / Carga',
    'Conectividad',
    'Audio / Video',
    'Botones / Controles',
    'Estado físico',
  ],
};

export type UnlockMethod = 'none' | 'pin' | 'password' | 'pattern';

export interface StatusHistoryEntry {
  status: QuoteStatus;
  previousStatus?: QuoteStatus | '';
  label: string;
  previousLabel?: string;
  note?: string;
  timestamp: string;
  actor?: 'admin' | 'cliente';
}

export interface InspectionItem {
  id: string;
  label: string;
  status: InspectionComponentStatus;
  note?: string;
  isCustom?: boolean;
}

export interface InspectionSheet {
  items: InspectionItem[];
  generalNote?: string;
  updatedAt?: string;
}

export interface InterventionEntry {
  id: string;
  timestamp: string;
  description: string;
  author?: string;
}

export type WarrantyTierKey = 'basic' | 'estandar' | 'ultra';
export type DiscountType = 'none' | 'percent' | 'fixed';

export interface WarrantyOptionItem {
  key: WarrantyTierKey;
  label: string;
  days: number;
  adjustmentPct: number;
  price: number;
  enabled: boolean;
  description?: string;
}

export type WarrantyOptionsMap = Partial<Record<WarrantyTierKey, WarrantyOptionItem>>;

export interface ClientAcceptancePayload {
  customerFirstName: string;
  customerLastName: string;
  customerDni: string;
  customerPhone: string;
  customerEmail: string;
  customerAddress?: string;
  deviceColorOrImei?: string;
  unlockMethod: UnlockMethod;
  unlockCode?: string;
  unlockPattern?: number[];
  unlockNotes?: string;
  customerNotes?: string;
  acceptedTerms: boolean;
  selectedWarrantyKey?: WarrantyTierKey;
  selectedWarrantyPrice?: number;
}

export interface ClientSubmissionRecord extends ClientAcceptancePayload {
  action: 'aceptar' | 'rechazar';
  rejectionReason?: string;
  submittedByUid?: string;
  createdAt: string;
}

export interface PublicQuoteView {
  id: string;
  shareToken: string;
  quoteId: string;
  quoteNumber: string;
  status: QuoteStatus;
  deviceCategory: DeviceCategory;
  deviceBrand: string;
  deviceModel: string;
  deviceSerialOrImei?: string;
  deviceReceptionState?: string;
  repairTitle: string;
  diagnosis?: string;
  workToPerform?: string;
  estimatedPrice: number;
  currency: 'ARS' | 'USD';
  warrantyText?: string;
  discountType?: DiscountType;
  discountValue?: number;
  discountNote?: string;
  enableWarrantySelector?: boolean;
  warrantyOptions?: WarrantyOptionsMap | null;
  selectedWarrantyKey?: WarrantyTierKey;
  finalAcceptedPrice?: number;
  estimatedTime?: string;
  notesForClient?: string;
  requireDeviceAccess: boolean;
  clientUid?: string;
  acceptedCustomerFirstName?: string;
  acceptedCustomerName?: string;
  rejectionReason?: string;
  statusHistory: StatusHistoryEntry[];
  acceptedAt?: string;
  rejectedAt?: string;
  createdAt: string;
  updatedAt: string;
  // Optional fields hydrated for admin view only
  clientFirstName?: string;
  clientLastName?: string;
  clientName?: string;
  clientDni?: string;
  clientPhone?: string;
  clientWhatsapp?: string;
  clientEmail?: string;
  clientAddress?: string;
}

export interface ManualQuoteRecord extends PublicQuoteView {
  privateNotes?: string;
  interventions: InterventionEntry[];
  entryInspection: InspectionSheet | null;
  deliveryInspection: InspectionSheet | null;
  clientSubmission: ClientSubmissionRecord | null;
}

export interface CreateQuoteInput {
  deviceCategory?: DeviceCategory | string;
  deviceBrand?: string;
  deviceModel?: string;
  deviceSerialOrImei?: string;
  deviceReceptionState?: string;
  clientFirstName?: string;
  clientLastName?: string;
  clientName?: string;
  clientDni?: string;
  clientPhone?: string;
  clientWhatsapp?: string;
  clientEmail?: string;
  clientAddress?: string;
  repairTitle: string;
  diagnosis?: string;
  workToPerform?: string;
  estimatedPrice: number | string;
  currency?: 'ARS' | 'USD';
  warrantyText?: string;
  discountType?: DiscountType;
  discountValue?: number | string;
  discountNote?: string;
  enableWarrantySelector?: boolean;
  warrantyOptions?: WarrantyOptionsMap | null;
  estimatedTime?: string;
  notesForClient?: string;
  privateNotes?: string;
  requireDeviceAccess?: boolean;
}

export function normalizeDeviceCategory(raw: unknown): DeviceCategory {
  const s = String(raw || '').trim().toLowerCase();
  if (s.includes('cel') || s.includes('phone') || s.includes('iphone') || s.includes('tel')) {
    return 'celulares';
  }
  if (s.includes('note') || s.includes('pc') || s.includes('comp') || s.includes('lap')) {
    return 'notebooks';
  }
  if (s.includes('consol') || s.includes('ps4') || s.includes('ps5') || s.includes('play')) {
    return 'consolas_ps';
  }
  if (s.includes('mando') || s.includes('joy') || s.includes('control') || s.includes('dualsense')) {
    return 'mandos';
  }
  return 'otros';
}

export function generateShareToken(length = 8): string {
  const alphabet = 'abcdefghjkmnpqrstuvwxyz23456789';
  const chars: string[] = [];
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const buf = new Uint8Array(length);
    crypto.getRandomValues(buf);
    for (let i = 0; i < length; i++) {
      chars.push(alphabet[buf[i] % alphabet.length]);
    }
    return chars.join('');
  }
  for (let i = 0; i < length; i++) {
    chars.push(alphabet[Math.floor(Math.random() * alphabet.length)]);
  }
  return chars.join('');
}

export function applyQuoteDiscount(
  basePrice: number,
  discountType: DiscountType = 'none',
  discountValue = 0
): number {
  const base = Math.max(0, Number(basePrice) || 0);
  const val = Math.max(0, Number(discountValue) || 0);
  if (discountType === 'percent') {
    const clampedPct = Math.min(100, val);
    return Math.max(0, Math.round(base * (1 - clampedPct / 100)));
  }
  if (discountType === 'fixed') {
    return Math.max(0, Math.round(base - val));
  }
  return Math.round(base);
}

export function buildWarrantyOptionsFromBase(
  basePrice: number,
  adjustments?: Partial<Record<WarrantyTierKey, number>>,
  discountType: DiscountType = 'none',
  discountValue = 0,
  overrides?: Partial<Record<WarrantyTierKey, number | null>>,
  enabledMap?: Partial<Record<WarrantyTierKey, boolean>>
): WarrantyOptionsMap {
  const adjBasic = Number.isFinite(Number(adjustments?.basic)) ? Number(adjustments?.basic) : -20;
  const adjStd = Number.isFinite(Number(adjustments?.estandar)) ? Number(adjustments?.estandar) : 0;
  const adjUltra = Number.isFinite(Number(adjustments?.ultra)) ? Number(adjustments?.ultra) : 30;
  const roundTo = (v: number) => Math.max(0, Math.round(v));

  const calc = (pct: number, overrideVal?: number | null) => {
    if (overrideVal !== undefined && overrideVal !== null && Number.isFinite(Number(overrideVal))) {
      return roundTo(Number(overrideVal));
    }
    const tierBeforeDiscount = basePrice * (1 + pct / 100);
    return applyQuoteDiscount(tierBeforeDiscount, discountType, discountValue);
  };

  return {
    basic: {
      key: 'basic',
      label: 'Sin garantía',
      days: 0,
      adjustmentPct: adjBasic,
      price: calc(adjBasic, overrides?.basic),
      enabled: enabledMap?.basic !== false,
      description: 'Sin cobertura posterior al retiro',
    },
    estandar: {
      key: 'estandar',
      label: 'Estándar',
      days: 30,
      adjustmentPct: adjStd,
      price: calc(adjStd, overrides?.estandar),
      enabled: enabledMap?.estandar !== false,
      description: '30 días de cobertura oficial',
    },
    ultra: {
      key: 'ultra',
      label: 'Extendida',
      days: 90,
      adjustmentPct: adjUltra,
      price: calc(adjUltra, overrides?.ultra),
      enabled: enabledMap?.ultra !== false,
      description: '90 días de cobertura total',
    },
  };
}

export function generateQuoteId(): string {
  const rand = generateShareToken(8).toLowerCase();
  return `q_${Date.now()}_${rand}`;
}

export function generateQuoteNumber(): string {
  const d = new Date();
  const y = String(d.getFullYear()).slice(-2);
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const rnd = Math.floor(100 + Math.random() * 900);
  return `NIS-${y}${m}${day}-${rnd}`;
}

export function parseNumericPrice(raw: unknown): number {
  if (typeof raw === 'number') return Number.isFinite(raw) ? Math.max(0, raw) : 0;
  const cleaned = String(raw || '')
    .trim()
    .replace(/[^\d.,]/g, '');
  if (!cleaned) return 0;
  const normalized =
    cleaned.includes('.') && !cleaned.includes(',') && cleaned.split('.').pop()?.length === 3
      ? cleaned.replace(/\./g, '')
      : cleaned.replace(/\./g, '').replace(',', '.');
  const n = Number(normalized);
  return Number.isFinite(n) ? Math.max(0, Math.round(n * 100) / 100) : 0;
}

export function getPublicQuoteUrl(shareToken: string, customOrigin = ''): string {
  const cleanToken = String(shareToken || '').trim();
  const savedOrigin = (customOrigin || '').trim().replace(/\/+$/, '');
  if (savedOrigin) {
    return `${savedOrigin}/p/${encodeURIComponent(cleanToken)}`;
  }
  if (typeof window === 'undefined') {
    return `/p/${encodeURIComponent(cleanToken)}`;
  }
  const url = new URL(window.location.href);
  return `${url.origin}/p/${encodeURIComponent(cleanToken)}`;
}

export function buildDefaultInspection(category: DeviceCategory): InspectionSheet {
  const preset = INSPECTION_PRESETS[category] || INSPECTION_PRESETS.otros;
  return {
    items: preset.map((label, idx) => ({
      id: `item_${idx + 1}`,
      label,
      status: 'no_probado',
      note: '',
      isCustom: false,
    })),
    generalNote: '',
    updatedAt: new Date().toISOString(),
  };
}

function clampStr(val: unknown, maxLen: number): string {
  return String(val ?? '').trim().slice(0, maxLen);
}

function stripUndefinedDeep<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefinedDeep(item)) as unknown as T;
  }
  if (
    value !== null &&
    typeof value === 'object' &&
    Object.getPrototypeOf(value) === Object.prototype
  ) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefinedDeep(v);
      }
    }
    return out as T;
  }
  return value;
}

function cleanPublicQuoteProjection(
  record: ManualQuoteRecord,
  includeTimestamps: 'keep' | 'server'
): Record<string, unknown> {
  const base: Record<string, unknown> = {
    shareToken: record.shareToken,
    quoteId: record.id,
    quoteNumber: clampStr(record.quoteNumber, 40),
    status: record.status,
    deviceCategory: record.deviceCategory,
    deviceBrand: clampStr(record.deviceBrand, 100),
    deviceModel: clampStr(record.deviceModel, 160),
    deviceSerialOrImei: clampStr(record.deviceSerialOrImei, 160),
    deviceReceptionState: clampStr(record.deviceReceptionState, 500),
    repairTitle: clampStr(record.repairTitle, 240) || 'Reparación técnica',
    diagnosis: clampStr(record.diagnosis, 2000),
    workToPerform: clampStr(record.workToPerform, 2000),
    estimatedPrice: Math.max(0, Number(record.estimatedPrice) || 0),
    currency: record.currency === 'USD' ? 'USD' : 'ARS',
    warrantyText: clampStr(record.warrantyText, 240),
    discountType:
      record.discountType === 'percent' || record.discountType === 'fixed'
        ? record.discountType
        : 'none',
    discountValue: Math.max(0, Number(record.discountValue) || 0),
    discountNote: clampStr(record.discountNote, 160),
    enableWarrantySelector: record.enableWarrantySelector !== false,
    warrantyOptions: record.warrantyOptions ? stripUndefinedDeep(record.warrantyOptions) : null,
    estimatedTime: clampStr(record.estimatedTime, 160),
    notesForClient: clampStr(record.notesForClient, 2000),
    requireDeviceAccess: record.requireDeviceAccess !== false,
    statusHistory: Array.isArray(record.statusHistory)
      ? stripUndefinedDeep(record.statusHistory.slice(-100))
      : [],
    rejectionReason: clampStr(record.rejectionReason, 600),
  };
  if (record.selectedWarrantyKey) {
    base.selectedWarrantyKey = record.selectedWarrantyKey;
  }
  if (typeof record.finalAcceptedPrice === 'number' && Number.isFinite(record.finalAcceptedPrice)) {
    base.finalAcceptedPrice = Math.max(0, record.finalAcceptedPrice);
  }
  if (record.clientUid) {
    base.clientUid = clampStr(record.clientUid, 128);
  }
  const acceptedFirst =
    record.acceptedCustomerFirstName || record.clientSubmission?.customerFirstName || '';
  if (acceptedFirst) {
    base.acceptedCustomerFirstName = clampStr(acceptedFirst, 80);
  }
  if (record.acceptedAt) base.acceptedAt = record.acceptedAt;
  if (record.rejectedAt) base.rejectedAt = record.rejectedAt;
  if (includeTimestamps === 'server') {
    base.createdAt = serverTimestamp();
    base.updatedAt = serverTimestamp();
  } else {
    base.updatedAt = serverTimestamp();
  }
  return base;
}

function hydratePublicQuote(data: Record<string, unknown>, docId: string): PublicQuoteView {
  const status = (String(data.status || 'pendiente') as QuoteStatus) || 'pendiente';
  const acceptedFirst = String(data.acceptedCustomerFirstName || '');
  return {
    id: String(data.shareToken || docId),
    shareToken: String(data.shareToken || docId),
    quoteId: String(data.quoteId || docId),
    quoteNumber: String(data.quoteNumber || docId),
    status,
    deviceCategory: normalizeDeviceCategory(data.deviceCategory),
    deviceBrand: String(data.deviceBrand || ''),
    deviceModel: String(data.deviceModel || ''),
    deviceSerialOrImei: String(data.deviceSerialOrImei || ''),
    deviceReceptionState: String(data.deviceReceptionState || ''),
    repairTitle: String(data.repairTitle || ''),
    diagnosis: String(data.diagnosis || ''),
    workToPerform: String(data.workToPerform || ''),
    estimatedPrice: Number(data.estimatedPrice) || 0,
    currency: data.currency === 'USD' ? 'USD' : 'ARS',
    warrantyText: String(data.warrantyText || ''),
    discountType:
      data.discountType === 'percent' || data.discountType === 'fixed'
        ? (data.discountType as DiscountType)
        : 'none',
    discountValue: Number(data.discountValue) || 0,
    discountNote: String(data.discountNote || ''),
    enableWarrantySelector: data.enableWarrantySelector === true,
    warrantyOptions:
      data.warrantyOptions && typeof data.warrantyOptions === 'object'
        ? (data.warrantyOptions as WarrantyOptionsMap)
        : null,
    selectedWarrantyKey:
      data.selectedWarrantyKey === 'basic' ||
      data.selectedWarrantyKey === 'estandar' ||
      data.selectedWarrantyKey === 'ultra'
        ? (data.selectedWarrantyKey as WarrantyTierKey)
        : undefined,
    finalAcceptedPrice:
      typeof data.finalAcceptedPrice === 'number' ? data.finalAcceptedPrice : undefined,
    estimatedTime: String(data.estimatedTime || ''),
    notesForClient: String(data.notesForClient || ''),
    requireDeviceAccess: data.requireDeviceAccess !== false,
    clientUid: data.clientUid ? String(data.clientUid) : undefined,
    acceptedCustomerFirstName: acceptedFirst || undefined,
    acceptedCustomerName: acceptedFirst || undefined,
    rejectionReason: String(data.rejectionReason || ''),
    statusHistory: Array.isArray(data.statusHistory)
      ? (data.statusHistory as StatusHistoryEntry[])
      : [],
    acceptedAt: timestampToIso(data.acceptedAt) || undefined,
    rejectedAt: timestampToIso(data.rejectedAt) || undefined,
    createdAt: timestampToIso(data.createdAt),
    updatedAt: timestampToIso(data.updatedAt),
  };
}

function hydratePrivateQuote(data: Record<string, unknown>, docId: string): ManualQuoteRecord {
  const first = String(data.clientFirstName || '');
  const last = String(data.clientLastName || '');
  const fullName = String(data.clientName || [first, last].filter(Boolean).join(' ')).trim();
  const sub = (data.clientSubmission || null) as ClientSubmissionRecord | null;
  return {
    id: String(data.id || docId),
    quoteId: String(data.id || docId),
    shareToken: String(data.shareToken || docId),
    quoteNumber: String(data.quoteNumber || docId),
    status: (String(data.status || 'pendiente') as QuoteStatus) || 'pendiente',
    deviceCategory: normalizeDeviceCategory(data.deviceCategory),
    deviceBrand: String(data.deviceBrand || ''),
    deviceModel: String(data.deviceModel || ''),
    deviceSerialOrImei: String(data.deviceSerialOrImei || ''),
    deviceReceptionState: String(data.deviceReceptionState || ''),
    clientUid: data.clientUid ? String(data.clientUid) : undefined,
    clientFirstName: first,
    clientLastName: last,
    clientName: fullName,
    clientDni: String(data.clientDni || ''),
    clientPhone: String(data.clientPhone || ''),
    clientWhatsapp: String(data.clientWhatsapp || ''),
    clientEmail: String(data.clientEmail || ''),
    clientAddress: String(data.clientAddress || ''),
    repairTitle: String(data.repairTitle || ''),
    diagnosis: String(data.diagnosis || ''),
    workToPerform: String(data.workToPerform || ''),
    estimatedPrice: Number(data.estimatedPrice) || 0,
    currency: data.currency === 'USD' ? 'USD' : 'ARS',
    warrantyText: String(data.warrantyText || ''),
    discountType:
      data.discountType === 'percent' || data.discountType === 'fixed'
        ? (data.discountType as DiscountType)
        : 'none',
    discountValue: Number(data.discountValue) || 0,
    discountNote: String(data.discountNote || ''),
    enableWarrantySelector: data.enableWarrantySelector === true,
    warrantyOptions:
      data.warrantyOptions && typeof data.warrantyOptions === 'object'
        ? (data.warrantyOptions as WarrantyOptionsMap)
        : null,
    selectedWarrantyKey:
      data.selectedWarrantyKey === 'basic' ||
      data.selectedWarrantyKey === 'estandar' ||
      data.selectedWarrantyKey === 'ultra'
        ? (data.selectedWarrantyKey as WarrantyTierKey)
        : undefined,
    finalAcceptedPrice:
      typeof data.finalAcceptedPrice === 'number' ? data.finalAcceptedPrice : undefined,
    estimatedTime: String(data.estimatedTime || ''),
    notesForClient: String(data.notesForClient || ''),
    privateNotes: String(data.privateNotes || ''),
    requireDeviceAccess: data.requireDeviceAccess !== false,
    statusHistory: Array.isArray(data.statusHistory)
      ? (data.statusHistory as StatusHistoryEntry[])
      : [],
    interventions: Array.isArray(data.interventions)
      ? (data.interventions as InterventionEntry[])
      : [],
    entryInspection: (data.entryInspection as InspectionSheet | null) || null,
    deliveryInspection: (data.deliveryInspection as InspectionSheet | null) || null,
    clientSubmission: sub,
    acceptedCustomerFirstName: sub?.customerFirstName || first || undefined,
    acceptedCustomerName:
      sub?.customerFirstName
        ? [sub.customerFirstName, sub.customerLastName].filter(Boolean).join(' ')
        : fullName || undefined,
    rejectionReason: String(data.rejectionReason || sub?.rejectionReason || ''),
    acceptedAt: timestampToIso(data.acceptedAt) || undefined,
    rejectedAt: timestampToIso(data.rejectedAt) || undefined,
    createdAt: timestampToIso(data.createdAt),
    updatedAt: timestampToIso(data.updatedAt),
  };
}

// ---------- Public Private-Link Access (NO LOGIN REQUIRED) ----------
export async function fetchPublicQuoteByToken(shareToken: string): Promise<PublicQuoteView | null> {
  const token = String(shareToken || '').trim();
  if (!/^[a-zA-Z0-9_-]{8,64}$/.test(token)) return null;
  const path = `publicQuotes/${token}`;
  try {
    const snap = await getDoc(doc(db, 'publicQuotes', token));
    if (!snap.exists()) return null;
    return hydratePublicQuote(snap.data() as Record<string, unknown>, snap.id);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export function subscribePublicQuoteByToken(
  shareToken: string,
  onUpdate: (quote: PublicQuoteView | null) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const token = String(shareToken || '').trim();
  if (!/^[a-zA-Z0-9_-]{8,64}$/.test(token)) {
    onUpdate(null);
    return () => {};
  }
  const path = `publicQuotes/${token}`;
  return onSnapshot(
    doc(db, 'publicQuotes', token),
    (snap) => {
      if (!snap.exists()) {
        onUpdate(null);
        return;
      }
      onUpdate(hydratePublicQuote(snap.data() as Record<string, unknown>, snap.id));
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.GET, path);
      } catch (wrapped) {
        if (onError) onError(wrapped as Error);
      }
    }
  );
}

export async function submitPublicQuoteAcceptance(
  quote: PublicQuoteView,
  payload: ClientAcceptancePayload
): Promise<PublicQuoteView> {
  const token = quote.shareToken;
  const nowIso = new Date().toISOString();
  const nextHistory: StatusHistoryEntry[] = [
    ...(Array.isArray(quote.statusHistory) ? quote.statusHistory.slice(-98) : []),
    {
      status: 'aceptado',
      previousStatus: 'pendiente',
      label: getStatusMeta('aceptado').label,
      previousLabel: getStatusMeta('pendiente').label,
      note: 'Aceptado digitalmente por el cliente.',
      timestamp: nowIso,
      actor: 'cliente',
    },
  ];

  const responseDoc: Record<string, unknown> = {
    shareToken: token,
    quoteId: quote.quoteId,
    action: 'aceptar',
    customerFirstName: clampStr(payload.customerFirstName, 80),
    customerLastName: clampStr(payload.customerLastName, 80),
    customerDni: clampStr(payload.customerDni, 40),
    customerPhone: clampStr(payload.customerPhone, 50),
    customerEmail: clampStr(payload.customerEmail, 160),
    customerAddress: clampStr(payload.customerAddress, 240),
    deviceColorOrImei: clampStr(payload.deviceColorOrImei, 160),
    unlockMethod: payload.unlockMethod || 'none',
    unlockCode: clampStr(payload.unlockCode, 80),
    unlockPattern: Array.isArray(payload.unlockPattern) ? payload.unlockPattern.slice(0, 9) : [],
    unlockNotes: clampStr(payload.unlockNotes, 400),
    customerNotes: clampStr(payload.customerNotes, 1000),
    acceptedTerms: true,
    createdAt: serverTimestamp(),
  };
  if (payload.selectedWarrantyKey) {
    responseDoc.selectedWarrantyKey = payload.selectedWarrantyKey;
  }
  if (typeof payload.selectedWarrantyPrice === 'number' && Number.isFinite(payload.selectedWarrantyPrice)) {
    responseDoc.selectedWarrantyPrice = Math.max(0, payload.selectedWarrantyPrice);
  }
  if (auth.currentUser?.uid) {
    responseDoc.submittedByUid = auth.currentUser.uid;
  }

  const chosenOption =
    payload.selectedWarrantyKey && quote.warrantyOptions
      ? quote.warrantyOptions[payload.selectedWarrantyKey]
      : undefined;
  const chosenWarrantyText = chosenOption
    ? `${chosenOption.label} (${chosenOption.days} días de garantía)`
    : quote.warrantyText || '';

  const publicPatch: Record<string, unknown> = {
    status: 'aceptado',
    acceptedAt: nowIso,
    acceptedCustomerFirstName: clampStr(payload.customerFirstName, 80),
    statusHistory: nextHistory,
    updatedAt: serverTimestamp(),
  };
  if (payload.selectedWarrantyKey) {
    publicPatch.selectedWarrantyKey = payload.selectedWarrantyKey;
  }
  if (typeof payload.selectedWarrantyPrice === 'number' && Number.isFinite(payload.selectedWarrantyPrice)) {
    publicPatch.finalAcceptedPrice = Math.max(0, payload.selectedWarrantyPrice);
  }
  if (chosenOption) {
    publicPatch.warrantyText = clampStr(chosenWarrantyText, 240);
  }

  const batch = writeBatch(db);
  batch.set(doc(db, 'quoteResponses', token), responseDoc);
  batch.update(doc(db, 'publicQuotes', token), publicPatch);

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `publicQuotes/${token}`);
  }

  return {
    ...quote,
    status: 'aceptado',
    acceptedAt: nowIso,
    acceptedCustomerFirstName: payload.customerFirstName,
    acceptedCustomerName: payload.customerFirstName,
    selectedWarrantyKey: payload.selectedWarrantyKey || quote.selectedWarrantyKey,
    finalAcceptedPrice:
      typeof payload.selectedWarrantyPrice === 'number'
        ? payload.selectedWarrantyPrice
        : quote.finalAcceptedPrice,
    warrantyText: chosenWarrantyText,
    statusHistory: nextHistory,
    updatedAt: nowIso,
  };
}

export async function submitPublicQuoteRejection(
  quote: PublicQuoteView,
  reason: string
): Promise<PublicQuoteView> {
  const token = quote.shareToken;
  const cleanReason = clampStr(reason, 600);
  const nowIso = new Date().toISOString();
  const nextHistory: StatusHistoryEntry[] = [
    ...(Array.isArray(quote.statusHistory) ? quote.statusHistory.slice(-98) : []),
    {
      status: 'rechazado',
      previousStatus: 'pendiente',
      label: getStatusMeta('rechazado').label,
      previousLabel: getStatusMeta('pendiente').label,
      note: cleanReason || 'Rechazado por el cliente.',
      timestamp: nowIso,
      actor: 'cliente',
    },
  ];

  const responseDoc: Record<string, unknown> = {
    shareToken: token,
    quoteId: quote.quoteId,
    action: 'rechazar',
    rejectionReason: cleanReason,
    createdAt: serverTimestamp(),
  };
  if (auth.currentUser?.uid) {
    responseDoc.submittedByUid = auth.currentUser.uid;
  }

  const batch = writeBatch(db);
  batch.set(doc(db, 'quoteResponses', token), responseDoc);
  batch.update(doc(db, 'publicQuotes', token), {
    status: 'rechazado',
    rejectedAt: nowIso,
    rejectionReason: cleanReason,
    statusHistory: nextHistory,
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `publicQuotes/${token}`);
  }

  return {
    ...quote,
    status: 'rechazado',
    rejectedAt: nowIso,
    rejectionReason: cleanReason,
    statusHistory: nextHistory,
    updatedAt: nowIso,
  };
}

// ---------- Client Portal (Signed-in Customers) ----------
export async function claimQuoteForUser(shareToken: string): Promise<PublicQuoteView | null> {
  const user = auth.currentUser;
  if (!user) throw new Error('Iniciá sesión para guardar este presupuesto en tu cuenta.');
  const token = String(shareToken || '').trim();
  const quote = await fetchPublicQuoteByToken(token);
  if (!quote) return null;

  const refPath = `users/${user.uid}/quotes/${token}`;
  try {
    await setDoc(doc(db, 'users', user.uid, 'quotes', token), {
      shareToken: token,
      ownerUid: user.uid,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, refPath);
  }
  return quote;
}

export async function fetchClientSavedQuotes(uid: string): Promise<PublicQuoteView[]> {
  if (!uid) return [];
  const path = `users/${uid}/quotes`;
  try {
    const snap = await getDocs(query(collection(db, 'users', uid, 'quotes'), limit(50)));
    const tokens = snap.docs.map((d) => String(d.data().shareToken || d.id));
    const results = await Promise.all(tokens.map((t) => fetchPublicQuoteByToken(t).catch(() => null)));
    return results
      .filter((q): q is PublicQuoteView => q !== null)
      .sort((a, b) => (b.updatedAt || b.createdAt || '').localeCompare(a.updatedAt || a.createdAt || ''));
  } catch (err) {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code || '')
        : '';
    const msg = err instanceof Error ? err.message : String(err);
    if (code === 'permission-denied' || msg.toLowerCase().includes('missing or insufficient permissions')) {
      const cleanErr = new Error(
        'Faltan publicar las reglas de seguridad en Firebase Console (Firestore Database → Reglas) con el contenido de firestore.rules.'
      ) as Error & { code?: string };
      cleanErr.code = 'permission-denied';
      throw cleanErr;
    }
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

// ---------- Admin Operations (Atomic Private + Public Sync) ----------
export async function createManualQuote(input: CreateQuoteInput): Promise<ManualQuoteRecord> {
  const id = generateQuoteId();
  const shareToken = generateShareToken(8);
  const quoteNumber = generateQuoteNumber();
  const nowIso = new Date().toISOString();
  const cat = normalizeDeviceCategory(input.deviceCategory);
  const first = clampStr(input.clientFirstName, 80);
  const last = clampStr(input.clientLastName, 80);
  const fullName = clampStr(input.clientName || [first, last].filter(Boolean).join(' '), 160);
  const price = parseNumericPrice(input.estimatedPrice);
  const currency = input.currency === 'USD' ? 'USD' : 'ARS';

  const initialHistory: StatusHistoryEntry[] = [
    {
      status: 'pendiente',
      label: getStatusMeta('pendiente').label,
      note: 'Presupuesto emitido por laboratorio técnico NISSA.',
      timestamp: nowIso,
      actor: 'admin',
    },
  ];

  const record: ManualQuoteRecord = {
    id,
    quoteId: id,
    shareToken,
    quoteNumber,
    status: 'pendiente',
    deviceCategory: cat,
    deviceBrand: clampStr(input.deviceBrand, 100),
    deviceModel: clampStr(input.deviceModel, 160),
    deviceSerialOrImei: clampStr(input.deviceSerialOrImei, 160),
    deviceReceptionState: clampStr(input.deviceReceptionState, 500),
    clientFirstName: first,
    clientLastName: last,
    clientName: fullName,
    clientDni: clampStr(input.clientDni, 40),
    clientPhone: clampStr(input.clientPhone, 50),
    clientWhatsapp: clampStr(input.clientWhatsapp || input.clientPhone, 50),
    clientEmail: clampStr(input.clientEmail, 160),
    clientAddress: clampStr(input.clientAddress, 240),
    repairTitle: clampStr(input.repairTitle, 240) || 'Reparación técnica',
    diagnosis: clampStr(input.diagnosis, 2000),
    workToPerform: clampStr(input.workToPerform, 2000),
    estimatedPrice: price,
    currency,
    warrantyText: clampStr(input.warrantyText, 240),
    discountType:
      input.discountType === 'percent' || input.discountType === 'fixed'
        ? input.discountType
        : 'none',
    discountValue: Math.max(0, Number(input.discountValue) || 0),
    discountNote: clampStr(input.discountNote, 160),
    enableWarrantySelector: input.enableWarrantySelector === true,
    warrantyOptions: input.warrantyOptions ? stripUndefinedDeep(input.warrantyOptions) : null,
    estimatedTime: clampStr(input.estimatedTime, 160),
    notesForClient: clampStr(input.notesForClient, 2000),
    privateNotes: clampStr(input.privateNotes, 4000),
    requireDeviceAccess: input.requireDeviceAccess !== false,
    statusHistory: initialHistory,
    interventions: [],
    entryInspection: buildDefaultInspection(cat),
    deliveryInspection: buildDefaultInspection(cat),
    clientSubmission: null,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  const privateDoc: Record<string, unknown> = {
    id: record.id,
    shareToken: record.shareToken,
    quoteNumber: record.quoteNumber,
    status: record.status,
    deviceCategory: record.deviceCategory,
    deviceBrand: record.deviceBrand,
    deviceModel: record.deviceModel,
    deviceSerialOrImei: record.deviceSerialOrImei,
    deviceReceptionState: record.deviceReceptionState,
    clientFirstName: record.clientFirstName,
    clientLastName: record.clientLastName,
    clientName: record.clientName,
    clientDni: record.clientDni,
    clientPhone: record.clientPhone,
    clientWhatsapp: record.clientWhatsapp,
    clientEmail: record.clientEmail,
    clientAddress: record.clientAddress,
    repairTitle: record.repairTitle,
    diagnosis: record.diagnosis,
    workToPerform: record.workToPerform,
    estimatedPrice: record.estimatedPrice,
    currency: record.currency,
    warrantyText: record.warrantyText,
    discountType: record.discountType,
    discountValue: record.discountValue,
    discountNote: record.discountNote,
    enableWarrantySelector: record.enableWarrantySelector,
    warrantyOptions: record.warrantyOptions,
    estimatedTime: record.estimatedTime,
    notesForClient: record.notesForClient,
    privateNotes: record.privateNotes,
    requireDeviceAccess: record.requireDeviceAccess,
    statusHistory: record.statusHistory,
    interventions: record.interventions,
    entryInspection: record.entryInspection,
    deliveryInspection: record.deliveryInspection,
    clientSubmission: null,
    rejectionReason: '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  const batch = writeBatch(db);
  batch.set(doc(db, 'quotes', record.id), privateDoc);
  batch.set(doc(db, 'publicQuotes', record.shareToken), cleanPublicQuoteProjection(record, 'server'));

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `quotes/${record.id}`);
  }
  return record;
}

export async function listAllQuotesForAdmin(): Promise<ManualQuoteRecord[]> {
  try {
    const [quotesSnap, responsesSnap] = await Promise.all([
      getDocs(query(collection(db, 'quotes'), orderBy('createdAt', 'desc'), limit(200))),
      getDocs(query(collection(db, 'quoteResponses'), limit(200))),
    ]);

    const responseMap = new Map<string, ClientSubmissionRecord>();
    responsesSnap.docs.forEach((d) => {
      const r = d.data() as Record<string, unknown>;
      responseMap.set(d.id, {
        action: r.action === 'rechazar' ? 'rechazar' : 'aceptar',
        customerFirstName: String(r.customerFirstName || ''),
        customerLastName: String(r.customerLastName || ''),
        customerDni: String(r.customerDni || ''),
        customerPhone: String(r.customerPhone || ''),
        customerEmail: String(r.customerEmail || ''),
        customerAddress: String(r.customerAddress || ''),
        deviceColorOrImei: String(r.deviceColorOrImei || ''),
        unlockMethod: (String(r.unlockMethod || 'none') as UnlockMethod) || 'none',
        unlockCode: String(r.unlockCode || ''),
        unlockPattern: Array.isArray(r.unlockPattern) ? (r.unlockPattern as number[]) : [],
        unlockNotes: String(r.unlockNotes || ''),
        customerNotes: String(r.customerNotes || ''),
        rejectionReason: String(r.rejectionReason || ''),
        acceptedTerms: Boolean(r.acceptedTerms),
        ...(r.selectedWarrantyKey ? { selectedWarrantyKey: r.selectedWarrantyKey as WarrantyTierKey } : {}),
        ...(typeof r.selectedWarrantyPrice === 'number'
          ? { selectedWarrantyPrice: r.selectedWarrantyPrice }
          : {}),
        ...(r.submittedByUid ? { submittedByUid: String(r.submittedByUid) } : {}),
        createdAt: timestampToIso(r.createdAt),
      });
    });

    const synced: ManualQuoteRecord[] = [];
    for (const d of quotesSnap.docs) {
      const rec = hydratePrivateQuote(d.data() as Record<string, unknown>, d.id);
      const resp = responseMap.get(rec.shareToken);
      if (resp && !rec.clientSubmission) {
        rec.clientSubmission = resp;
        if (resp.action === 'aceptar' && rec.status === 'pendiente') {
          rec.status = 'aceptado';
          rec.acceptedAt = resp.createdAt || new Date().toISOString();
          rec.acceptedCustomerFirstName = resp.customerFirstName;
          rec.acceptedCustomerName = [resp.customerFirstName, resp.customerLastName]
            .filter(Boolean)
            .join(' ');
          if (resp.selectedWarrantyKey) {
            rec.selectedWarrantyKey = resp.selectedWarrantyKey;
            const chosenOpt = rec.warrantyOptions?.[resp.selectedWarrantyKey];
            if (chosenOpt) {
              rec.warrantyText = `${chosenOpt.label} (${chosenOpt.days} días de garantía)`;
            }
          }
          if (typeof resp.selectedWarrantyPrice === 'number') {
            rec.finalAcceptedPrice = resp.selectedWarrantyPrice;
          }
        } else if (resp.action === 'rechazar' && rec.status === 'pendiente') {
          rec.status = 'rechazado';
          rec.rejectedAt = resp.createdAt || new Date().toISOString();
          rec.rejectionReason = resp.rejectionReason || '';
        }
        // Persist merged client response back into admin quote doc silently
        const mergePatch: Record<string, unknown> = {
          status: rec.status,
          clientSubmission: stripUndefinedDeep(resp),
          acceptedAt: rec.acceptedAt || null,
          rejectedAt: rec.rejectedAt || null,
          rejectionReason: rec.rejectionReason || '',
          updatedAt: serverTimestamp(),
        };
        if (rec.selectedWarrantyKey) mergePatch.selectedWarrantyKey = rec.selectedWarrantyKey;
        if (typeof rec.finalAcceptedPrice === 'number') mergePatch.finalAcceptedPrice = rec.finalAcceptedPrice;
        if (rec.warrantyText) mergePatch.warrantyText = rec.warrantyText;
        updateDoc(doc(db, 'quotes', rec.id), mergePatch).catch(() => {});
      }
      synced.push(rec);
    }
    return synced;
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'quotes');
  }
}

export function subscribeAllQuotesForAdmin(
  onUpdate: (quotes: ManualQuoteRecord[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const unsubQuotes = onSnapshot(
    query(collection(db, 'quotes'), orderBy('createdAt', 'desc'), limit(200)),
    () => {
      listAllQuotesForAdmin().then(onUpdate).catch((err) => {
        if (onError) onError(err);
      });
    },
    (err) => {
      if (onError) onError(err);
    }
  );
  const unsubResponses = onSnapshot(
    query(collection(db, 'quoteResponses'), limit(200)),
    () => {
      listAllQuotesForAdmin().then(onUpdate).catch((err) => {
        if (onError) onError(err);
      });
    },
    () => {}
  );
  return () => {
    unsubQuotes();
    unsubResponses();
  };
}

export async function updateManualQuote(
  quote: ManualQuoteRecord,
  patch: Partial<CreateQuoteInput>
): Promise<ManualQuoteRecord> {
  const nowIso = new Date().toISOString();
  const nextFirst = patch.clientFirstName !== undefined ? clampStr(patch.clientFirstName, 80) : quote.clientFirstName || '';
  const nextLast = patch.clientLastName !== undefined ? clampStr(patch.clientLastName, 80) : quote.clientLastName || '';
  const next: ManualQuoteRecord = {
    ...quote,
    deviceCategory:
      patch.deviceCategory !== undefined ? normalizeDeviceCategory(patch.deviceCategory) : quote.deviceCategory,
    deviceBrand: patch.deviceBrand !== undefined ? clampStr(patch.deviceBrand, 100) : quote.deviceBrand,
    deviceModel: patch.deviceModel !== undefined ? clampStr(patch.deviceModel, 160) : quote.deviceModel,
    deviceSerialOrImei:
      patch.deviceSerialOrImei !== undefined
        ? clampStr(patch.deviceSerialOrImei, 160)
        : quote.deviceSerialOrImei || '',
    deviceReceptionState:
      patch.deviceReceptionState !== undefined
        ? clampStr(patch.deviceReceptionState, 500)
        : quote.deviceReceptionState || '',
    clientFirstName: nextFirst,
    clientLastName: nextLast,
    clientName:
      patch.clientName !== undefined
        ? clampStr(patch.clientName, 160)
        : [nextFirst, nextLast].filter(Boolean).join(' ') || quote.clientName || '',
    clientDni: patch.clientDni !== undefined ? clampStr(patch.clientDni, 40) : quote.clientDni || '',
    clientPhone: patch.clientPhone !== undefined ? clampStr(patch.clientPhone, 50) : quote.clientPhone || '',
    clientWhatsapp:
      patch.clientWhatsapp !== undefined ? clampStr(patch.clientWhatsapp, 50) : quote.clientWhatsapp || '',
    clientEmail: patch.clientEmail !== undefined ? clampStr(patch.clientEmail, 160) : quote.clientEmail || '',
    clientAddress:
      patch.clientAddress !== undefined ? clampStr(patch.clientAddress, 240) : quote.clientAddress || '',
    repairTitle: patch.repairTitle !== undefined ? clampStr(patch.repairTitle, 240) : quote.repairTitle,
    diagnosis: patch.diagnosis !== undefined ? clampStr(patch.diagnosis, 2000) : quote.diagnosis || '',
    workToPerform:
      patch.workToPerform !== undefined ? clampStr(patch.workToPerform, 2000) : quote.workToPerform || '',
    estimatedPrice:
      patch.estimatedPrice !== undefined ? parseNumericPrice(patch.estimatedPrice) : quote.estimatedPrice,
    currency: patch.currency === 'USD' ? 'USD' : patch.currency === 'ARS' ? 'ARS' : quote.currency,
    warrantyText:
      patch.warrantyText !== undefined ? clampStr(patch.warrantyText, 240) : quote.warrantyText || '',
    discountType:
      patch.discountType !== undefined
        ? patch.discountType
        : quote.discountType || 'none',
    discountValue:
      patch.discountValue !== undefined
        ? Math.max(0, Number(patch.discountValue) || 0)
        : quote.discountValue || 0,
    discountNote:
      patch.discountNote !== undefined ? clampStr(patch.discountNote, 160) : quote.discountNote || '',
    enableWarrantySelector:
      patch.enableWarrantySelector !== undefined
        ? patch.enableWarrantySelector
        : quote.enableWarrantySelector === true,
    warrantyOptions:
      patch.warrantyOptions !== undefined
        ? patch.warrantyOptions
          ? stripUndefinedDeep(patch.warrantyOptions)
          : null
        : quote.warrantyOptions || null,
    estimatedTime:
      patch.estimatedTime !== undefined ? clampStr(patch.estimatedTime, 160) : quote.estimatedTime || '',
    notesForClient:
      patch.notesForClient !== undefined ? clampStr(patch.notesForClient, 2000) : quote.notesForClient || '',
    privateNotes:
      patch.privateNotes !== undefined ? clampStr(patch.privateNotes, 4000) : quote.privateNotes || '',
    requireDeviceAccess:
      patch.requireDeviceAccess !== undefined ? patch.requireDeviceAccess : quote.requireDeviceAccess,
    updatedAt: nowIso,
  };

  const batch = writeBatch(db);
  batch.update(doc(db, 'quotes', next.id), {
    deviceCategory: next.deviceCategory,
    deviceBrand: next.deviceBrand,
    deviceModel: next.deviceModel,
    deviceSerialOrImei: next.deviceSerialOrImei,
    deviceReceptionState: next.deviceReceptionState,
    clientFirstName: next.clientFirstName,
    clientLastName: next.clientLastName,
    clientName: next.clientName,
    clientDni: next.clientDni,
    clientPhone: next.clientPhone,
    clientWhatsapp: next.clientWhatsapp,
    clientEmail: next.clientEmail,
    clientAddress: next.clientAddress,
    repairTitle: next.repairTitle,
    diagnosis: next.diagnosis,
    workToPerform: next.workToPerform,
    estimatedPrice: next.estimatedPrice,
    currency: next.currency,
    warrantyText: next.warrantyText,
    discountType: next.discountType,
    discountValue: next.discountValue,
    discountNote: next.discountNote,
    enableWarrantySelector: next.enableWarrantySelector,
    warrantyOptions: next.warrantyOptions,
    estimatedTime: next.estimatedTime,
    notesForClient: next.notesForClient,
    privateNotes: next.privateNotes,
    requireDeviceAccess: next.requireDeviceAccess,
    updatedAt: serverTimestamp(),
  });
  batch.update(doc(db, 'publicQuotes', next.shareToken), cleanPublicQuoteProjection(next, 'keep'));

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `quotes/${next.id}`);
  }
  return next;
}

export async function changeManualQuoteStatus(
  quote: ManualQuoteRecord,
  newStatus: QuoteStatus,
  note = ''
): Promise<ManualQuoteRecord> {
  const nowIso = new Date().toISOString();
  const prevMeta = getStatusMeta(quote.status);
  const nextMeta = getStatusMeta(newStatus);
  const cleanNote = clampStr(note, 1000);
  const entry: StatusHistoryEntry = {
    status: newStatus,
    previousStatus: quote.status,
    label: nextMeta.label,
    previousLabel: prevMeta.label,
    ...(cleanNote ? { note: cleanNote } : {}),
    timestamp: nowIso,
    actor: 'admin',
  };
  const nextHistory = stripUndefinedDeep([...(quote.statusHistory || []).slice(-98), entry]);
  const next: ManualQuoteRecord = {
    ...quote,
    status: newStatus,
    statusHistory: nextHistory,
    updatedAt: nowIso,
  };

  const batch = writeBatch(db);
  batch.update(doc(db, 'quotes', next.id), {
    status: newStatus,
    statusHistory: nextHistory,
    updatedAt: serverTimestamp(),
  });
  batch.update(doc(db, 'publicQuotes', next.shareToken), {
    status: newStatus,
    statusHistory: nextHistory,
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `quotes/${next.id}`);
  }
  return next;
}

export async function saveManualQuoteNotes(
  quote: ManualQuoteRecord,
  notes: { privateNotes?: string; notesForClient?: string }
): Promise<ManualQuoteRecord> {
  const nowIso = new Date().toISOString();
  const next: ManualQuoteRecord = {
    ...quote,
    privateNotes:
      notes.privateNotes !== undefined ? clampStr(notes.privateNotes, 4000) : quote.privateNotes || '',
    notesForClient:
      notes.notesForClient !== undefined ? clampStr(notes.notesForClient, 2000) : quote.notesForClient || '',
    updatedAt: nowIso,
  };
  const batch = writeBatch(db);
  batch.update(doc(db, 'quotes', next.id), {
    privateNotes: next.privateNotes,
    notesForClient: next.notesForClient,
    updatedAt: serverTimestamp(),
  });
  if (notes.notesForClient !== undefined) {
    batch.update(doc(db, 'publicQuotes', next.shareToken), {
      notesForClient: next.notesForClient,
      updatedAt: serverTimestamp(),
    });
  }
  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `quotes/${next.id}`);
  }
  return next;
}

export async function saveManualQuoteInspection(
  quote: ManualQuoteRecord,
  kind: 'entry' | 'delivery',
  sheet: InspectionSheet
): Promise<ManualQuoteRecord> {
  const updatedSheet: InspectionSheet = {
    ...sheet,
    updatedAt: new Date().toISOString(),
  };
  const field = kind === 'entry' ? 'entryInspection' : 'deliveryInspection';
  try {
    await updateDoc(doc(db, 'quotes', quote.id), {
      [field]: updatedSheet,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `quotes/${quote.id}`);
  }
  return { ...quote, [field]: updatedSheet, updatedAt: updatedSheet.updatedAt || quote.updatedAt };
}

export async function addManualQuoteIntervention(
  quote: ManualQuoteRecord,
  description: string
): Promise<ManualQuoteRecord> {
  const cleanDesc = clampStr(description, 1000);
  if (!cleanDesc) return quote;
  const entry: InterventionEntry = {
    id: `int_${Date.now()}`,
    timestamp: new Date().toISOString(),
    description: cleanDesc,
    author: auth.currentUser?.email || 'admin',
  };
  const nextList = [...(quote.interventions || []).slice(-98), entry];
  try {
    await updateDoc(doc(db, 'quotes', quote.id), {
      interventions: nextList,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `quotes/${quote.id}`);
  }
  return { ...quote, interventions: nextList, updatedAt: entry.timestamp };
}

export async function deleteManualQuote(quote: ManualQuoteRecord): Promise<void> {
  const batch = writeBatch(db);
  batch.delete(doc(db, 'quotes', quote.id));
  batch.delete(doc(db, 'publicQuotes', quote.shareToken));
  batch.delete(doc(db, 'quoteResponses', quote.shareToken));
  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `quotes/${quote.id}`);
  }
}

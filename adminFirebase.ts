import {
  GoogleAuthProvider,
  getRedirectResult,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type User,
} from 'firebase/auth';
import {
  ADMIN_EMAIL,
  applyRememberDevicePersistence,
  auth,
  checkAndEnforceSessionExpiry,
  checkIsAdminUser,
  clearRememberDeviceExpiry,
  formatFirebaseAuthError,
  formatFirestoreErrorForUser,
  getRememberDevicePreference,
  isConfiguredAdminEmail,
  testFirestoreConnection,
} from './firebaseClient';
import {
  DEVICE_CATEGORY_LABELS,
  INSPECTION_PRESETS,
  INSPECTION_STATUS_OPTIONS,
  QUOTE_STATUS_LIST,
  addManualQuoteIntervention,
  applyQuoteDiscount,
  buildDefaultInspection,
  buildWarrantyOptionsFromBase,
  changeManualQuoteStatus,
  createManualQuote,
  deleteManualQuote,
  getPublicQuoteUrl,
  getStatusMeta,
  listAllQuotesForAdmin,
  normalizeDeviceCategory,
  parseNumericPrice,
  saveManualQuoteInspection,
  saveManualQuoteNotes,
  subscribeAllQuotesForAdmin,
  updateManualQuote,
} from './firebaseQuotes';
import {
  fetchCatalogFromFirestore,
  fetchCotizadorFromFirestore,
  fetchSiteConfigFromFirestore,
  importAllCurrentDataToFirestore,
  saveCatalogProductsToFirestore,
  saveCotizadorToFirestore,
  saveSiteConfigToFirestore,
} from './firebaseStore';
import {
  getCachedFirestoreImage,
  hydrateCatalogImagesFromFirestore,
  isFirestoreImageRef,
  uploadCatalogImageToFirestore,
} from './firebaseImages';

const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

async function validateAuthorizedAdmin(user: User) {
  const isAdminEmail = isConfiguredAdminEmail(user);
  const isAdmin = await checkIsAdminUser(user);
  if (!isAdmin && !isAdminEmail) {
    const emailLabel = user.email || 'seleccionada';
    await signOut(auth);
    throw new Error(
      `La cuenta ${emailLabel} no tiene permisos de administrador. Iniciá sesión con ${ADMIN_EMAIL}.`
    );
  }
  return { user, isVerified: user.emailVerified, isAdmin: isAdmin || (isAdminEmail && user.emailVerified) };
}

const bridge = {
  ADMIN_EMAIL,
  DEVICE_CATEGORY_LABELS,
  INSPECTION_PRESETS,
  INSPECTION_STATUS_OPTIONS,
  QUOTE_STATUS_LIST,
  getStatusMeta,
  normalizeDeviceCategory,
  parseNumericPrice,
  getPublicQuoteUrl,
  applyQuoteDiscount,
  buildWarrantyOptionsFromBase,
  buildDefaultInspection,
  formatAuthError: formatFirebaseAuthError,
  formatFirestoreError: formatFirestoreErrorForUser,
  isConfiguredAdminEmail,
  checkIsAdminUser,
  getCurrentUser: (): User | null => auth.currentUser,
  onAuthStateChanged: (cb: (user: User | null) => void) => onAuthStateChanged(auth, cb),
  getRememberDevicePreference,
  checkAndEnforceSessionExpiry,
  signInWithGoogle: async (remember = true) => {
    await applyRememberDevicePersistence(Boolean(remember));
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      const res = await validateAuthorizedAdmin(cred.user);
      return { ...res, redirecting: false };
    } catch (err) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code || '')
          : '';
      if (code === 'auth/popup-blocked') {
        try {
          sessionStorage.setItem('nissa_admin_redirect_pending', '1');
        } catch {
          // ignore
        }
        await signInWithRedirect(auth, googleProvider);
        return { user: null, isVerified: false, isAdmin: false, redirecting: true };
      }
      throw err;
    }
  },
  consumeRedirectResult: async () => {
    const cred = await getRedirectResult(auth);
    if (!cred?.user) return null;
    return validateAuthorizedAdmin(cred.user);
  },
  resolveExistingSession: async () => {
    const expired = await checkAndEnforceSessionExpiry();
    let redirectPending = false;
    try {
      redirectPending = sessionStorage.getItem('nissa_admin_redirect_pending') === '1';
      sessionStorage.removeItem('nissa_admin_redirect_pending');
    } catch {
      redirectPending = false;
    }
    if (expired) {
      return { user: null, isVerified: false, isAdmin: false, redirectPending: false, expired: true };
    }
    // Wait briefly for Firebase auth state to hydrate from IndexedDB/local persistence
    const user = await new Promise<User | null>((resolve) => {
      if (auth.currentUser) {
        resolve(auth.currentUser);
        return;
      }
      let settled = false;
      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          unsub();
          resolve(auth.currentUser);
        }
      }, 1800);
      const unsub = onAuthStateChanged(auth, (u) => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          unsub();
          resolve(u);
        }
      });
    });
    if (!user) {
      return { user: null, isVerified: false, isAdmin: false, redirectPending, expired: false };
    }
    if (isConfiguredAdminEmail(user) || (await checkIsAdminUser(user))) {
      const isAdmin = await checkIsAdminUser(user);
      return {
        user,
        isVerified: user.emailVerified,
        isAdmin: isAdmin || (isConfiguredAdminEmail(user) && user.emailVerified),
        redirectPending,
        expired: false,
      };
    }
    return { user: null, isVerified: false, isAdmin: false, redirectPending, expired: false };
  },
  reloadUser: async () => {
    if (!auth.currentUser) return null;
    await auth.currentUser.reload();
    await auth.currentUser.getIdToken(true);
    return auth.currentUser;
  },
  signOut: async () => {
    clearRememberDeviceExpiry();
    await signOut(auth);
  },

  // Quotes CRUD + real-time sync
  listManualQuotes: async (_cfg?: unknown) => listAllQuotesForAdmin(),
  getManualQuoteById: async (id: string, _cfg?: unknown) => {
    const all = await listAllQuotesForAdmin();
    return all.find((q) => String(q.id) === String(id)) || null;
  },
  subscribeManualQuotes: subscribeAllQuotesForAdmin,
  createManualQuote: async (input: Parameters<typeof createManualQuote>[0], _cfg?: unknown) =>
    createManualQuote(input),
  updateManualQuote: async (
    idOrQuote: string | Parameters<typeof updateManualQuote>[0],
    patch: Parameters<typeof updateManualQuote>[1],
    _cfg?: unknown
  ) => {
    const q =
      typeof idOrQuote === 'string'
        ? (await listAllQuotesForAdmin()).find((x) => String(x.id) === String(idOrQuote))
        : idOrQuote;
    if (!q) throw new Error('Presupuesto no encontrado en Firestore.');
    return updateManualQuote(q, patch);
  },
  updateManualQuoteStatus: async (
    id: string,
    newStatus: Parameters<typeof changeManualQuoteStatus>[1],
    note = '',
    _cfg?: unknown
  ) => {
    const q = (await listAllQuotesForAdmin()).find((x) => String(x.id) === String(id));
    if (!q) throw new Error('Presupuesto no encontrado en Firestore.');
    return changeManualQuoteStatus(q, newStatus, note);
  },
  changeManualQuoteStatus,
  saveManualQuoteNotes,
  saveManualQuoteInspection,
  saveQuoteInspection: async (
    id: string,
    mode: 'entry' | 'delivery',
    payload: { notes?: string; items?: Record<string, string>; itemNotes?: Record<string, string> },
    customComponents: string[] = [],
    hiddenDefaultComponents: string[] = [],
    _cfg?: unknown
  ) => {
    const q = (await listAllQuotesForAdmin()).find((x) => String(x.id) === String(id));
    if (!q) throw new Error('Presupuesto no encontrado en Firestore.');
    const itemsMap = payload.items || {};
    const notesMap = payload.itemNotes || {};
    const items = Object.keys(itemsMap).map((label, idx) => ({
      id: `item_${idx + 1}`,
      label,
      status: (itemsMap[label] || 'no_probado') as
        | 'funciona'
        | 'no_funciona'
        | 'con_fallas'
        | 'no_probado'
        | 'no_corresponde',
      note: String(notesMap[label] || ''),
      isCustom: customComponents.includes(label),
    }));
    const sheet = {
      items,
      generalNote: String(payload.notes || ''),
      customComponents,
      hiddenDefaultComponents,
      updatedAt: new Date().toISOString(),
    };
    return saveManualQuoteInspection(q, mode, sheet);
  },
  saveQuotePrivateNotes: async (id: string, text: string, _cfg?: unknown) => {
    const q = (await listAllQuotesForAdmin()).find((x) => String(x.id) === String(id));
    if (!q) throw new Error('Presupuesto no encontrado en Firestore.');
    return saveManualQuoteNotes(q, { privateNotes: text });
  },
  updateQuoteClientNotesOnly: async (id: string, text: string, _cfg?: unknown) => {
    const q = (await listAllQuotesForAdmin()).find((x) => String(x.id) === String(id));
    if (!q) throw new Error('Presupuesto no encontrado en Firestore.');
    return saveManualQuoteNotes(q, { notesForClient: text });
  },
  addQuoteIntervention: async (id: string, message: string, _category = 'tech', _cfg?: unknown) => {
    const q = (await listAllQuotesForAdmin()).find((x) => String(x.id) === String(id));
    if (!q) throw new Error('Presupuesto no encontrado en Firestore.');
    return addManualQuoteIntervention(q, message);
  },
  addManualQuoteIntervention,
  deleteManualQuote: async (
    idOrQuote: string | Parameters<typeof deleteManualQuote>[0],
    _cfg?: unknown
  ) => {
    const q =
      typeof idOrQuote === 'string'
        ? (await listAllQuotesForAdmin()).find((x) => String(x.id) === String(idOrQuote))
        : idOrQuote;
    if (!q) return;
    await deleteManualQuote(q);
  },
  extractInternalQuoteData: (rec: Record<string, unknown> | null) => {
    if (!rec) return null;
    const toLegacyInspection = (sheet: unknown) => {
      if (!sheet || typeof sheet !== 'object') return { notes: '', items: {}, itemNotes: {} };
      const s = sheet as {
        generalNote?: string;
        notes?: string;
        items?: Array<{ label: string; status: string; note?: string }> | Record<string, string>;
        customComponents?: string[];
        hiddenDefaultComponents?: string[];
      };
      if (Array.isArray(s.items)) {
        const items: Record<string, string> = {};
        const itemNotes: Record<string, string> = {};
        s.items.forEach((it) => {
          items[it.label] = it.status;
          if (it.note) itemNotes[it.label] = it.note;
        });
        return {
          notes: s.generalNote || s.notes || '',
          items,
          itemNotes,
          customComponents: s.customComponents || [],
          hiddenDefaultComponents: s.hiddenDefaultComponents || [],
        };
      }
      return { notes: s.notes || s.generalNote || '', items: s.items || {}, itemNotes: {} };
    };
    return {
      privateNotes: String(rec.privateNotes || ''),
      entryInspection: toLegacyInspection(rec.entryInspection),
      deliveryInspection: toLegacyInspection(rec.deliveryInspection),
      interventions: Array.isArray(rec.interventions) ? rec.interventions : [],
      statusHistory: Array.isArray(rec.statusHistory) ? rec.statusHistory : [],
    };
  },

  // Store catalog, compressed images, cotizador & site config CRUD
  fetchCatalogProducts: fetchCatalogFromFirestore,
  fetchCotizador: fetchCotizadorFromFirestore,
  fetchSiteConfig: fetchSiteConfigFromFirestore,
  saveCatalogProducts: saveCatalogProductsToFirestore,
  saveCotizador: saveCotizadorToFirestore,
  saveSiteConfig: saveSiteConfigToFirestore,
  importAllCurrentData: importAllCurrentDataToFirestore,
  uploadCatalogImage: uploadCatalogImageToFirestore,
  hydrateCatalogImages: hydrateCatalogImagesFromFirestore,
  isFirestoreImageRef,
  getCachedFirestoreImage,
};

if (typeof window !== 'undefined') {
  testFirestoreConnection().catch(() => {});
  (window as unknown as { NissaAdminFirebase?: typeof bridge }).NissaAdminFirebase = bridge;
  window.dispatchEvent(new CustomEvent('nissa-admin-firebase-ready', { detail: bridge }));
}

export default bridge;

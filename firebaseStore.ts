import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  writeBatch,
  deleteDoc,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebaseClient';
import {
  hydrateCatalogImagesFromFirestore,
  isFirestoreImageRef,
  uploadCatalogImageToFirestore,
} from './firebaseImages';

export type CatalogProduct = {
  id: number;
  name: string;
  category: string;
  tag?: string;
  price: number;
  price3?: number;
  price5?: number;
  price20?: number;
  image?: string;
  images?: string[];
  description?: string;
  features?: string[];
  specs?: Record<string, string>;
};

export type CotizadorData = {
  whatsapp?: string;
  businessName?: string;
  showTerms?: boolean;
  termsText?: string;
  warrantyAdjustments?: Record<string, number>;
  multiRepairDiscounts?: Record<string, number>;
  warrantyLabels?: Record<string, { name?: string; duracionText?: string }>;
  celulares?: Array<{ brand: string; models: unknown[] }>;
  consolas?: unknown[];
  joysticks?: unknown[];
  computadoras?: unknown[];
  [key: string]: unknown;
};

function sanitizeDocId(raw: string): string {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 100) || 'item';
}

// ---------- Catalog ----------
export async function fetchCatalogFromFirestore(): Promise<CatalogProduct[] | null> {
  try {
    const snap = await getDocs(query(collection(db, 'catalog'), limit(500)));
    if (snap.empty) return [];
    const list: CatalogProduct[] = snap.docs.map((d) => {
      const data = d.data() as Record<string, unknown>;
      return {
        id: Number(data.id) || Number(d.id) || 0,
        name: String(data.name || ''),
        category: String(data.category || 'accesorios'),
        tag: data.tag ? String(data.tag) : undefined,
        price: Number(data.price) || 0,
        price3: data.price3 !== undefined ? Number(data.price3) : undefined,
        price5: data.price5 !== undefined ? Number(data.price5) : undefined,
        price20: data.price20 !== undefined ? Number(data.price20) : undefined,
        image: data.image ? String(data.image) : undefined,
        images: Array.isArray(data.images) ? (data.images as string[]) : undefined,
        description: data.description ? String(data.description) : undefined,
        features: Array.isArray(data.features) ? (data.features as string[]) : undefined,
        specs:
          data.specs && typeof data.specs === 'object'
            ? (data.specs as Record<string, string>)
            : undefined,
      };
    });
    await hydrateCatalogImagesFromFirestore(list);
    return list.sort((a, b) => a.id - b.id);
  } catch (err) {
    console.warn('No se pudo leer el catálogo desde Firestore:', err);
    return null;
  }
}

export async function saveCatalogProductsToFirestore(
  products: CatalogProduct[],
  onProgress?: (label: string) => void
): Promise<number> {
  const existingSnap = await getDocs(query(collection(db, 'catalog'), limit(500))).catch(() => null);
  const nextIds = new Set<string>();
  const ops: Array<{ type: 'set' | 'delete'; ref: ReturnType<typeof doc>; data?: Record<string, unknown> }> = [];
  const globalCache =
    typeof window !== 'undefined'
      ? ((window as unknown as { NISSA_IMAGE_CACHE?: Record<string, string> }).NISSA_IMAGE_CACHE || {})
      : {};

  for (const p of products) {
    const idNum = Number(p.id) || 0;
    const docId = String(idNum || sanitizeDocId(p.name));
    nextIds.add(docId);

    // Upload main image if it's a new data URL or cached local upload
    let mainImage = String(p.image || '').trim();
    if (mainImage.startsWith('data:image/')) {
      onProgress?.(`Subiendo foto de "${p.name || 'producto'}"...`);
      const uploaded = await uploadCatalogImageToFirestore(mainImage, p.name || `prod_${idNum}`);
      mainImage = uploaded.ref;
      p.image = uploaded.ref;
    } else if (
      mainImage &&
      !isFirestoreImageRef(mainImage) &&
      typeof globalCache[mainImage] === 'string' &&
      globalCache[mainImage].startsWith('data:image/')
    ) {
      onProgress?.(`Subiendo foto de "${p.name || 'producto'}"...`);
      const uploaded = await uploadCatalogImageToFirestore(globalCache[mainImage], p.name || `prod_${idNum}`);
      mainImage = uploaded.ref;
      p.image = uploaded.ref;
    }

    // Upload gallery images if any are new data URLs
    const normalizedGallery: string[] = [];
    if (Array.isArray(p.images)) {
      for (let gIdx = 0; gIdx < p.images.length && normalizedGallery.length < 20; gIdx++) {
        const rawItem = String(p.images[gIdx] || '').trim();
        if (!rawItem) continue;
        if (rawItem.startsWith('data:image/')) {
          if (rawItem === String(p.image)) {
            normalizedGallery.push(mainImage);
          } else {
            onProgress?.(`Subiendo galería (${gIdx + 1}) de "${p.name || 'producto'}"...`);
            const uploaded = await uploadCatalogImageToFirestore(rawItem, `${p.name || `prod_${idNum}`}_g${gIdx + 1}`);
            normalizedGallery.push(uploaded.ref);
            p.images[gIdx] = uploaded.ref;
          }
        } else if (
          !isFirestoreImageRef(rawItem) &&
          typeof globalCache[rawItem] === 'string' &&
          globalCache[rawItem].startsWith('data:image/')
        ) {
          onProgress?.(`Subiendo galería (${gIdx + 1}) de "${p.name || 'producto'}"...`);
          const uploaded = await uploadCatalogImageToFirestore(globalCache[rawItem], `${p.name || `prod_${idNum}`}_g${gIdx + 1}`);
          normalizedGallery.push(uploaded.ref);
          p.images[gIdx] = uploaded.ref;
        } else if (rawItem.length <= 400) {
          normalizedGallery.push(rawItem);
        }
      }
    }
    if (mainImage && !normalizedGallery.includes(mainImage)) {
      normalizedGallery.unshift(mainImage);
    }
    p.images = normalizedGallery;

    const payload: Record<string, unknown> = {
      id: idNum,
      name: String(p.name || 'Producto').slice(0, 200),
      category: String(p.category || 'accesorios').slice(0, 80),
      tag: String(p.tag || '').slice(0, 80),
      price: Math.max(0, Number(p.price) || 0),
      image: mainImage.slice(0, 400),
      images: normalizedGallery.slice(0, 20),
      description: String(p.description || '').slice(0, 4000),
      features: Array.isArray(p.features) ? p.features.slice(0, 40) : [],
      specs: p.specs && typeof p.specs === 'object' ? p.specs : {},
      updatedAt: serverTimestamp(),
    };
    if (p.price3 !== undefined && !Number.isNaN(Number(p.price3))) payload.price3 = Math.max(0, Number(p.price3));
    if (p.price5 !== undefined && !Number.isNaN(Number(p.price5))) payload.price5 = Math.max(0, Number(p.price5));
    if (p.price20 !== undefined && !Number.isNaN(Number(p.price20))) payload.price20 = Math.max(0, Number(p.price20));
    ops.push({ type: 'set', ref: doc(db, 'catalog', docId), data: payload });
  }

  if (existingSnap) {
    existingSnap.docs.forEach((d) => {
      if (!nextIds.has(d.id)) {
        ops.push({ type: 'delete', ref: d.ref });
      }
    });
  }

  try {
    for (let i = 0; i < ops.length; i += 400) {
      const batch = writeBatch(db);
      ops.slice(i, i + 400).forEach((op) => {
        if (op.type === 'set' && op.data) batch.set(op.ref, op.data);
        else batch.delete(op.ref);
      });
      await batch.commit();
    }
    return products.length;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'catalog');
  }
}

export async function deleteCatalogProductFromFirestore(productId: number | string): Promise<void> {
  const id = String(productId);
  try {
    await deleteDoc(doc(db, 'catalog', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `catalog/${id}`);
  }
}

// ---------- Site Config ----------
export async function fetchSiteConfigFromFirestore(): Promise<Record<string, unknown> | null> {
  try {
    const snap = await getDoc(doc(db, 'config', 'site'));
    if (!snap.exists()) return null;
    const data = snap.data() as Record<string, unknown>;
    delete data.updatedAt;
    const banner = data.banner as { image?: string } | undefined;
    if (banner && typeof banner.image === 'string') {
      if (!banner.image.trim() || /auricular/i.test(banner.image)) {
        banner.image = './banner-nissa.jpg';
      } else if (isFirestoreImageRef(banner.image)) {
        await hydrateCatalogImagesFromFirestore([], banner.image);
      }
    } else if (banner) {
      banner.image = './banner-nissa.jpg';
    }
    return data;
  } catch (err) {
    console.warn('No se pudo leer site-config desde Firestore:', err);
    return null;
  }
}

export async function saveSiteConfigToFirestore(cfg: Record<string, unknown>): Promise<void> {
  const bannerRaw = cfg.banner as Record<string, unknown> | undefined;
  if (bannerRaw) {
    if (typeof bannerRaw.image === 'string' && bannerRaw.image.startsWith('data:image/')) {
      const uploaded = await uploadCatalogImageToFirestore(bannerRaw.image, 'banner_nissa');
      bannerRaw.image = uploaded.ref;
    } else if (typeof bannerRaw.image !== 'string' || !bannerRaw.image.trim() || /auricular/i.test(bannerRaw.image)) {
      bannerRaw.image = './banner-nissa.jpg';
    }
  }

  const allowedKeys = [
    'brand',
    'theme',
    'sectionOrder',
    'navTabs',
    'banner',
    'cotizadorSection',
    'tiendaSection',
    'infoSection',
    'reviewsSection',
  ];
  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
  for (const key of allowedKeys) {
    if (cfg[key] !== undefined) {
      payload[key] = cfg[key];
    }
  }
  try {
    await setDoc(doc(db, 'config', 'site'), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'config/site');
  }
}

// ---------- Cotizador (Split by Category/Brand to respect 1 MB doc limit) ----------
export async function fetchCotizadorFromFirestore(): Promise<CotizadorData | null> {
  try {
    const [cfgSnap, brandsSnap] = await Promise.all([
      getDoc(doc(db, 'config', 'cotizador')),
      getDocs(query(collection(db, 'cotizadorBrands'), limit(200))),
    ]);
    if (!cfgSnap.exists() && brandsSnap.empty) return null;

    const merged: CotizadorData = {};
    if (cfgSnap.exists()) {
      const cfgData = cfgSnap.data() as Record<string, unknown>;
      delete cfgData.updatedAt;
      Object.assign(merged, cfgData);
    }

    const celulares: Array<{ order: number; data: { brand: string; models: unknown[] } }> = [];
    const consolas: Array<{ order: number; data: unknown[] }> = [];
    const joysticks: Array<{ order: number; data: unknown[] }> = [];
    const computadoras: Array<{ order: number; data: unknown[] }> = [];

    brandsSnap.docs.forEach((d) => {
      const row = d.data() as Record<string, unknown>;
      const section = String(row.section || '');
      const order = Number(row.order) || 0;
      const payload = (row.payload || {}) as Record<string, unknown>;
      if (section === 'celulares') {
        celulares.push({
          order,
          data: {
            brand: String(row.brand || payload.brand || 'Marca'),
            models: Array.isArray(payload.models) ? payload.models : [],
          },
        });
      } else if (section === 'consolas' && Array.isArray(payload.items)) {
        consolas.push({ order, data: payload.items });
      } else if (section === 'joysticks' && Array.isArray(payload.items)) {
        joysticks.push({ order, data: payload.items });
      } else if (section === 'computadoras' && Array.isArray(payload.items)) {
        computadoras.push({ order, data: payload.items });
      }
    });

    if (celulares.length) {
      merged.celulares = celulares.sort((a, b) => a.order - b.order).map((x) => x.data);
    }
    if (consolas.length) {
      merged.consolas = consolas.sort((a, b) => a.order - b.order).flatMap((x) => x.data);
    }
    if (joysticks.length) {
      merged.joysticks = joysticks.sort((a, b) => a.order - b.order).flatMap((x) => x.data);
    }
    if (computadoras.length) {
      merged.computadoras = computadoras.sort((a, b) => a.order - b.order).flatMap((x) => x.data);
    }
    return merged;
  } catch (err) {
    console.warn('No se pudo leer el cotizador desde Firestore:', err);
    return null;
  }
}

export async function saveCotizadorToFirestore(data: CotizadorData): Promise<void> {
  const cfgPayload: Record<string, unknown> = {
    whatsapp: String(data.whatsapp || '5491136620653').slice(0, 40),
    businessName: String(data.businessName || 'NISSA').slice(0, 120),
    showTerms: data.showTerms !== false,
    termsText: String(data.termsText || '').slice(0, 2000),
    warrantyAdjustments: data.warrantyAdjustments || { basic: -20, estandar: 0, ultra: 30 },
    multiRepairDiscounts: data.multiRepairDiscounts || { '2': 0, '3': 0, '4': 0 },
    warrantyLabels: data.warrantyLabels || {},
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'config', 'cotizador'), cfgPayload);

    const existingSnap = await getDocs(query(collection(db, 'cotizadorBrands'), limit(200))).catch(() => null);
    const keepIds = new Set<string>();
    const writes: Array<{ ref: ReturnType<typeof doc>; payload: Record<string, unknown> }> = [];

    if (Array.isArray(data.celulares)) {
      data.celulares.forEach((brandObj, idx) => {
        const brandName = String(brandObj?.brand || `Marca ${idx + 1}`).slice(0, 120);
        const docId = `cel_${sanitizeDocId(brandName)}_${idx}`;
        keepIds.add(docId);
        writes.push({
          ref: doc(db, 'cotizadorBrands', docId),
          payload: {
            section: 'celulares',
            brand: brandName,
            order: idx,
            payload: { brand: brandName, models: Array.isArray(brandObj.models) ? brandObj.models : [] },
            updatedAt: serverTimestamp(),
          },
        });
      });
    }

    if (Array.isArray(data.consolas)) {
      const docId = 'consolas_0';
      keepIds.add(docId);
      writes.push({
        ref: doc(db, 'cotizadorBrands', docId),
        payload: {
          section: 'consolas',
          brand: 'Consolas',
          order: 0,
          payload: { items: data.consolas },
          updatedAt: serverTimestamp(),
        },
      });
    }

    if (Array.isArray(data.joysticks)) {
      const docId = 'joysticks_0';
      keepIds.add(docId);
      writes.push({
        ref: doc(db, 'cotizadorBrands', docId),
        payload: {
          section: 'joysticks',
          brand: 'Joysticks',
          order: 0,
          payload: { items: data.joysticks },
          updatedAt: serverTimestamp(),
        },
      });
    }

    if (Array.isArray(data.computadoras)) {
      const docId = 'computadoras_0';
      keepIds.add(docId);
      writes.push({
        ref: doc(db, 'cotizadorBrands', docId),
        payload: {
          section: 'computadoras',
          brand: 'Computadoras',
          order: 0,
          payload: { items: data.computadoras },
          updatedAt: serverTimestamp(),
        },
      });
    }

    // Commit in small batches (10 docs per batch) to keep payloads snappy even for large brands like Samsung
    for (let i = 0; i < writes.length; i += 10) {
      const batch = writeBatch(db);
      writes.slice(i, i + 10).forEach((w) => batch.set(w.ref, w.payload));
      await batch.commit();
    }

    if (existingSnap) {
      const deletes = existingSnap.docs.filter((d) => !keepIds.has(d.id));
      for (let i = 0; i < deletes.length; i += 100) {
        const batch = writeBatch(db);
        deletes.slice(i, i + 100).forEach((d) => batch.delete(d.ref));
        await batch.commit();
      }
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'cotizadorBrands');
  }
}

export async function importAllCurrentDataToFirestore(input: {
  products: CatalogProduct[];
  cotizador: CotizadorData | null;
  siteConfig: Record<string, unknown> | null;
}): Promise<{ products: number; cotizador: boolean; siteConfig: boolean }> {
  const count = await saveCatalogProductsToFirestore(input.products || []);
  let cotiOk = false;
  let siteOk = false;
  if (input.cotizador) {
    await saveCotizadorToFirestore(input.cotizador);
    cotiOk = true;
  }
  if (input.siteConfig) {
    await saveSiteConfigToFirestore(input.siteConfig);
    siteOk = true;
  }
  return { products: count, cotizador: cotiOk, siteConfig: siteOk };
}

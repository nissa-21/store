import {
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  deleteDoc,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebaseClient';

export const FIRESTORE_IMG_PREFIX = 'firestore-img://';
const MAX_DIMENSION = 1080;
const MAX_DATA_URL_BYTES = 720 * 1024; // Safety margin below Firestore's 1 MiB document limit

// In-memory cache of resolved imageId -> dataUrl
const imageMemoryCache = new Map<string, string>();
const inflightRequests = new Map<string, Promise<string | null>>();

function getGlobalCache(): Record<string, string> {
  if (typeof window === 'undefined') return {};
  const win = window as unknown as { NISSA_FIRESTORE_IMAGES?: Record<string, string> };
  if (!win.NISSA_FIRESTORE_IMAGES) {
    win.NISSA_FIRESTORE_IMAGES = {};
  }
  return win.NISSA_FIRESTORE_IMAGES;
}

export function isFirestoreImageRef(val: unknown): val is string {
  return typeof val === 'string' && val.startsWith(FIRESTORE_IMG_PREFIX);
}

export function extractFirestoreImageId(ref: string): string {
  return ref
    .slice(FIRESTORE_IMG_PREFIX.length)
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, 120);
}

export function makeFirestoreImageRef(imageId: string): string {
  return `${FIRESTORE_IMG_PREFIX}${imageId}`;
}

export function getCachedFirestoreImage(refOrId: string): string {
  const id = isFirestoreImageRef(refOrId) ? extractFirestoreImageId(refOrId) : refOrId;
  if (!id) return '';
  return imageMemoryCache.get(id) || getGlobalCache()[id] || '';
}

function setCachedFirestoreImage(id: string, dataUrl: string) {
  imageMemoryCache.set(id, dataUrl);
  getGlobalCache()[id] = dataUrl;
}

function makeCleanImageId(hint = 'img'): string {
  const slug = String(hint || 'img')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48);
  const rand = Math.random().toString(36).slice(2, 8);
  const ts = Date.now().toString(36);
  return `${slug || 'img'}_${ts}_${rand}`;
}

export interface CompressedImageResult {
  dataUrl: string;
  mimeType: string;
  width: number;
  height: number;
  bytes: number;
}

/**
 * Compresses any data URL image in the browser using <canvas>
 * so it fits comfortably inside a single Firestore document (< 720 KB).
 */
export async function compressImageDataUrl(rawDataUrl: string): Promise<CompressedImageResult> {
  if (typeof document === 'undefined') {
    throw new Error('La compresión de imágenes requiere navegador.');
  }

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('No se pudo procesar la imagen seleccionada.'));
    el.src = rawDataUrl;
  });

  const srcW = img.naturalWidth || img.width || 800;
  const srcH = img.naturalHeight || img.height || 800;

  let scale = Math.min(1, MAX_DIMENSION / Math.max(srcW, srcH));
  let quality = 0.8;
  let mimeType = 'image/webp';
  let resultUrl = '';
  let outW = Math.max(1, Math.round(srcW * scale));
  let outH = Math.max(1, Math.round(srcH * scale));

  // Verify WebP support once
  const testCanvas = document.createElement('canvas');
  testCanvas.width = 4;
  testCanvas.height = 4;
  if (!testCanvas.toDataURL('image/webp').startsWith('data:image/webp')) {
    mimeType = 'image/jpeg';
  }

  for (let attempt = 0; attempt < 6; attempt++) {
    outW = Math.max(1, Math.round(srcW * scale));
    outH = Math.max(1, Math.round(srcH * scale));
    const canvas = document.createElement('canvas');
    canvas.width = outW;
    canvas.height = outH;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('No se pudo inicializar el compresor de imagen.');
    if (mimeType === 'image/jpeg') {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, outW, outH);
    }
    ctx.drawImage(img, 0, 0, outW, outH);
    resultUrl = canvas.toDataURL(mimeType, quality);

    if (resultUrl.length <= MAX_DATA_URL_BYTES) {
      break;
    }
    quality = Math.max(0.45, quality - 0.1);
    scale = Math.max(0.35, scale * 0.82);
  }

  if (resultUrl.length > MAX_DATA_URL_BYTES) {
    // Final JPEG aggressive pass
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(srcW * 0.45));
    canvas.height = Math.max(1, Math.round(srcH * 0.45));
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      mimeType = 'image/jpeg';
      outW = canvas.width;
      outH = canvas.height;
      resultUrl = canvas.toDataURL('image/jpeg', 0.55);
    }
  }

  if (resultUrl.length > MAX_DATA_URL_BYTES) {
    throw new Error('La imagen sigue siendo demasiado pesada para Firestore. Usá una foto más liviana.');
  }

  return {
    dataUrl: resultUrl,
    mimeType,
    width: outW,
    height: outH,
    bytes: resultUrl.length,
  };
}

/**
 * Compresses and saves an image inside Firestore collection `catalogImages/{imageId}`
 * and returns its stable reference `firestore-img://{imageId}`.
 */
export async function uploadCatalogImageToFirestore(
  dataUrl: string,
  hintName = 'producto'
): Promise<{ ref: string; imageId: string; bytes: number }> {
  const compressed = await compressImageDataUrl(dataUrl);
  const imageId = makeCleanImageId(hintName);
  try {
    await setDoc(doc(db, 'catalogImages', imageId), {
      id: imageId,
      dataUrl: compressed.dataUrl,
      mimeType: compressed.mimeType,
      width: compressed.width,
      height: compressed.height,
      bytes: compressed.bytes,
      updatedAt: serverTimestamp(),
    });
    setCachedFirestoreImage(imageId, compressed.dataUrl);
    return {
      ref: makeFirestoreImageRef(imageId),
      imageId,
      bytes: compressed.bytes,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `catalogImages/${imageId}`);
  }
}

export async function fetchFirestoreImageById(imageId: string): Promise<string | null> {
  const cleanId = extractFirestoreImageId(
    isFirestoreImageRef(imageId) ? imageId : `${FIRESTORE_IMG_PREFIX}${imageId}`
  );
  if (!cleanId) return null;

  const cached = getCachedFirestoreImage(cleanId);
  if (cached) return cached;

  const existing = inflightRequests.get(cleanId);
  if (existing) return existing;

  const req = (async () => {
    try {
      const snap = await getDoc(doc(db, 'catalogImages', cleanId));
      if (!snap.exists()) return null;
      const data = snap.data() as { dataUrl?: unknown };
      if (typeof data.dataUrl === 'string' && data.dataUrl.startsWith('data:image/')) {
        setCachedFirestoreImage(cleanId, data.dataUrl);
        return data.dataUrl;
      }
      return null;
    } catch {
      return null;
    } finally {
      inflightRequests.delete(cleanId);
    }
  })();

  inflightRequests.set(cleanId, req);
  return req;
}

export async function resolveFirestoreImageRef(refOrUrl: string): Promise<string> {
  if (!isFirestoreImageRef(refOrUrl)) return refOrUrl;
  const resolved = await fetchFirestoreImageById(refOrUrl);
  return resolved || '';
}

export async function deleteFirestoreImageByRef(refOrId: string): Promise<void> {
  const id = isFirestoreImageRef(refOrId) ? extractFirestoreImageId(refOrId) : refOrId;
  if (!id) return;
  try {
    await deleteDoc(doc(db, 'catalogImages', id));
    imageMemoryCache.delete(id);
    delete getGlobalCache()[id];
  } catch {
    // Non-fatal cleanup
  }
}

/**
 * Resolves all `firestore-img://` references across an array of products and/or banner config.
 */
export async function hydrateCatalogImagesFromFirestore(
  products: Array<{ image?: string; images?: string[] }> = [],
  bannerImage?: string
): Promise<Record<string, string>> {
  const ids = new Set<string>();

  for (const p of products) {
    if (isFirestoreImageRef(p.image)) {
      ids.add(extractFirestoreImageId(p.image));
    }
    if (Array.isArray(p.images)) {
      for (const img of p.images) {
        if (isFirestoreImageRef(img)) {
          ids.add(extractFirestoreImageId(img));
        }
      }
    }
  }

  if (isFirestoreImageRef(bannerImage)) {
    ids.add(extractFirestoreImageId(bannerImage));
  }

  const missing = Array.from(ids).filter((id) => id && !getCachedFirestoreImage(id));
  // Load in gentle parallel batches so storefront renders smoothly
  for (let i = 0; i < missing.length; i += 8) {
    await Promise.all(missing.slice(i, i + 8).map((id) => fetchFirestoreImageById(id)));
  }

  return { ...getGlobalCache() };
}

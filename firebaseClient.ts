import { initializeApp, getApps, getApp, type FirebaseApp } from 'firebase/app';
import {
  browserLocalPersistence,
  browserSessionPersistence,
  getAuth,
  setPersistence,
  signOut,
  type Auth,
  type User,
} from 'firebase/auth';
import { getFirestore, doc, getDoc, getDocFromServer, type Firestore } from 'firebase/firestore';

export const FIREBASE_CONFIG = {
  apiKey: 'AIzaSyDfDGr0CywJitpVdU8kpoJ9-US1nWUGn-Q',
  authDomain: 'nissa-store-f4c91.firebaseapp.com',
  projectId: 'nissa-store-f4c91',
  storageBucket: 'nissa-store-f4c91.firebasestorage.app',
  messagingSenderId: '187660118148',
  appId: '1:187660118148:web:4dca6be4fcae699db3bad1',
};

export const ADMIN_EMAIL = 'org.nissa@gmail.com';
export const REMEMBER_DAYS = 30;
const REMEMBER_UNTIL_KEY = 'nissa_session_remember_until';
const REMEMBER_PREF_KEY = 'nissa_session_remember_pref';

export const app: FirebaseApp = getApps().length ? getApp() : initializeApp(FIREBASE_CONFIG);
export const auth: Auth = getAuth(app);
export const db: Firestore = getFirestore(app);

export function getRememberDevicePreference(): boolean {
  try {
    const raw = window.localStorage.getItem(REMEMBER_PREF_KEY);
    if (raw === '0') return false;
    return true;
  } catch {
    return true;
  }
}

export async function applyRememberDevicePersistence(remember: boolean): Promise<void> {
  try {
    window.localStorage.setItem(REMEMBER_PREF_KEY, remember ? '1' : '0');
    if (remember) {
      const expiresAt = Date.now() + REMEMBER_DAYS * 24 * 60 * 60 * 1000;
      window.localStorage.setItem(REMEMBER_UNTIL_KEY, String(expiresAt));
    } else {
      window.localStorage.removeItem(REMEMBER_UNTIL_KEY);
    }
  } catch {
    // ignore storage limits
  }
  await setPersistence(auth, remember ? browserLocalPersistence : browserSessionPersistence).catch(
    () => {}
  );
}

export function clearRememberDeviceExpiry(): void {
  try {
    window.localStorage.removeItem(REMEMBER_UNTIL_KEY);
  } catch {
    // ignore
  }
}

export async function checkAndEnforceSessionExpiry(): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  try {
    const raw = window.localStorage.getItem(REMEMBER_UNTIL_KEY);
    if (!raw) return false;
    const expiresAt = Number(raw);
    if (!Number.isFinite(expiresAt) || Date.now() > expiresAt) {
      window.localStorage.removeItem(REMEMBER_UNTIL_KEY);
      if (auth.currentUser) {
        await signOut(auth).catch(() => {});
      }
      return true;
    }
  } catch {
    // ignore
  }
  return false;
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const user = auth.currentUser;
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: user?.uid ?? null,
      email: user?.email ?? null,
      emailVerified: user?.emailVerified ?? null,
      isAnonymous: user?.isAnonymous ?? null,
      tenantId: user?.tenantId ?? null,
      providerInfo:
        user?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testFirestoreConnection(): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  try {
    await getDocFromServer(doc(db, 'config', 'site'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.toLowerCase().includes('offline')) {
      console.error('No hay conexión con Firebase Firestore. Verificá tu configuración de red.');
    }
    return false;
  }
}

export function formatFirebaseAuthError(error: unknown): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code || '')
      : '';
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Correo o contraseña incorrectos. Verificá tus datos e intentá nuevamente.';
    case 'auth/invalid-email':
      return 'El correo electrónico ingresado no tiene un formato válido.';
    case 'auth/email-already-in-use':
      return 'Ya existe una cuenta registrada con ese correo electrónico.';
    case 'auth/weak-password':
      return 'La contraseña debe tener al menos 6 caracteres.';
    case 'auth/too-many-requests':
      return 'Demasiados intentos fallidos. Esperá unos minutos e intentá nuevamente.';
    case 'auth/operation-not-allowed':
      return 'Este método de inicio de sesión todavía no está habilitado en Firebase Console (Authentication → Sign-in method).';
    case 'auth/popup-blocked':
      return 'El navegador bloqueó la ventana de Google. Permití las ventanas emergentes o intentá nuevamente.';
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return 'Se cerró la ventana de Google antes de completar el ingreso.';
    case 'auth/account-exists-with-different-credential':
      return 'Ese correo ya está registrado con otro método de inicio de sesión.';
    case 'auth/unauthorized-domain':
      return 'Este dominio aún no está autorizado en Firebase Console (Authentication → Settings → Authorized domains).';
    case 'auth/network-request-failed':
      return 'No pudimos conectar con Firebase. Revisá tu conexión a internet.';
    case 'auth/user-disabled':
      return 'Esta cuenta fue deshabilitada. Contactá al soporte de NISSA.';
    default:
      return error instanceof Error
        ? error.message
        : 'Ocurrió un error al autenticar. Intentá nuevamente.';
  }
}

export function formatFirestoreErrorForUser(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error ?? '');
  const lower = raw.toLowerCase();
  if (lower.includes('missing or insufficient permissions') || lower.includes('permission-denied')) {
    const user = auth.currentUser;
    if (user && isConfiguredAdminEmail(user) && !user.emailVerified) {
      return `Tu correo administrador (${ADMIN_EMAIL}) aún no está verificado. Verificalo desde el aviso superior y asegurate de haber publicado firestore.rules en Firebase Console (Firestore Database → Reglas).`;
    }
    return 'Sin permisos en Firestore. Publicá el archivo firestore.rules en Firebase Console (Firestore Database → Reglas) y volvé a intentar.';
  }
  return raw || 'Ocurrió un error al comunicarse con Firebase Firestore.';
}

export async function checkIsAdminUser(user: User | null): Promise<boolean> {
  if (!user) return false;
  const normalizedEmail = (user.email || '').trim().toLowerCase();
  if (normalizedEmail === ADMIN_EMAIL) {
    // Allow entry when user is the configured admin email; Firestore rules still verify email_verified or /admins/{uid}
    if (user.emailVerified) return true;
  }
  try {
    const adminSnap = await getDoc(doc(db, 'admins', user.uid));
    if (adminSnap.exists()) return true;
  } catch {
    // Not in admins collection or rules denied
  }
  return false;
}

export function isConfiguredAdminEmail(user: User | null): boolean {
  if (!user || !user.email) return false;
  return user.email.trim().toLowerCase() === ADMIN_EMAIL;
}

export function timestampToIso(val: unknown): string {
  if (!val) return '';
  if (typeof val === 'string') return val;
  if (typeof val === 'number') {
    const d = new Date(val);
    return Number.isNaN(d.getTime()) ? '' : d.toISOString();
  }
  if (typeof val === 'object' && val !== null) {
    const maybeTs = val as { toDate?: () => Date; seconds?: number };
    if (typeof maybeTs.toDate === 'function') {
      try {
        return maybeTs.toDate().toISOString();
      } catch {
        return '';
      }
    }
    if (typeof maybeTs.seconds === 'number') {
      return new Date(maybeTs.seconds * 1000).toISOString();
    }
  }
  return '';
}

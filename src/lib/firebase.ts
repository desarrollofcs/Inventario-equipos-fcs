import { initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import { getFirestore, doc, getDocFromServer } from 'firebase/firestore';
import { getStorage } from 'firebase/storage';
import {
  initializeAppCheck,
  CustomProvider,
  getToken,
  type AppCheck
} from 'firebase/app-check';
import firebaseConfig from '../../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
auth.languageCode = 'es';
export const storage = getStorage(app);

let appCheckInstance: AppCheck | null = null;

export function initAppCheck(): AppCheck | null {
  if (appCheckInstance) return appCheckInstance;
  if (typeof window === 'undefined') return null;

  try {
    (self as any).FIREBASE_APPCHECK_DEBUG_TOKEN = true;
    appCheckInstance = initializeAppCheck(app, {
      provider: new CustomProvider({
        getToken: async () => {
          return {
            token: "appcheck-fallback-token",
            expireTimeMillis: Date.now() + 60 * 60 * 1000,
          };
        }
      }),
      isTokenAutoRefreshEnabled: true,
    });
  } catch (err) {
    console.warn("[AppCheck] Inicialización omitida:", err);
  }

  return appCheckInstance;
}

// Inicialización temprana
export const appCheck = initAppCheck();

/**
 * Obtiene un token vigente de App Check para adjuntarlo en encabezados HTTP
 */
export async function getAppCheckToken(forceRefresh: boolean = false): Promise<string | null> {
  if (!appCheckInstance) {
    appCheckInstance = initAppCheck();
  }
  if (!appCheckInstance) return null;

  try {
    const result = await getToken(appCheckInstance, forceRefresh);
    return result?.token || null;
  } catch (err) {
    console.debug("[AppCheck] No se pudo obtener App Check Token:", err);
    return null;
  }
}

// Connectivity check
async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    // Silently handle connectivity issues during init to avoid confusing users
    console.debug("Initial connectivity check results:", error);
  }
}
testConnection();


import fs from "fs";
import path from "path";
import {
  initializeApp as initAdminApp,
  getApps as getAdminApps,
  App as AdminApp,
  applicationDefault
} from "firebase-admin/app";
import { getAuth as getAdminAuth, Auth as AdminAuth } from "firebase-admin/auth";
import { getFirestore as getAdminFirestore, Firestore as AdminFirestore } from "firebase-admin/firestore";
import { getAppCheck as getAdminAppCheck, AppCheck as AdminAppCheck } from "firebase-admin/app-check";
import { getStorage as getAdminStorage, Storage as AdminStorage } from "firebase-admin/storage";

let adminAppInstance: AdminApp | null = null;

export function getFirebaseAdminApp(): AdminApp {
  if (getAdminApps().length > 0) {
    return getAdminApps()[0]!;
  }
  if (!adminAppInstance) {
    let firebaseConfig: any = {};
    try {
      const configPath = path.join(process.cwd(), "firebase-applet-config.json");
      if (fs.existsSync(configPath)) {
        firebaseConfig = JSON.parse(fs.readFileSync(configPath, "utf8"));
      }
    } catch (e) {
      console.debug("Could not parse firebase-applet-config.json:", e);
    }

    const projectId =
      process.env.GOOGLE_CLOUD_PROJECT ||
      process.env.GCLOUD_PROJECT ||
      firebaseConfig.projectId ||
      "inventario-de-equipo-fcs";

    try {
      adminAppInstance = initAdminApp({
        credential: applicationDefault(),
        projectId,
        storageBucket: firebaseConfig.storageBucket || `${projectId}.appspot.com`
      });
    } catch (appDefaultErr) {
      adminAppInstance = initAdminApp({
        projectId,
        storageBucket: firebaseConfig.storageBucket || `${projectId}.appspot.com`
      });
    }
  }
  return adminAppInstance;
}

export function getFirebaseAdminAuth(): AdminAuth {
  const app = getFirebaseAdminApp();
  return getAdminAuth(app);
}

export function getFirebaseAdminDb(): AdminFirestore {
  const app = getFirebaseAdminApp();
  let dbId: string | undefined = undefined;
  try {
    const configPath = path.join(process.cwd(), "firebase-applet-config.json");
    if (fs.existsSync(configPath)) {
      const parsed = JSON.parse(fs.readFileSync(configPath, "utf8"));
      dbId = parsed.firestoreDatabaseId;
    }
  } catch {}
  return dbId ? getAdminFirestore(app, dbId) : getAdminFirestore(app);
}

export function getFirebaseAdminAppCheck(): AdminAppCheck {
  const app = getFirebaseAdminApp();
  return getAdminAppCheck(app);
}

export function getFirebaseAdminStorage(): AdminStorage {
  const app = getFirebaseAdminApp();
  return getAdminStorage(app);
}

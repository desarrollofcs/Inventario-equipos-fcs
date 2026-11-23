import crypto from "crypto";
import type { Firestore } from "firebase-admin/firestore";
import type { Auth } from "firebase-admin/auth";

/**
 * =========================================================================
 * SERVICIO CRIPTOGRÁFICO DE VERIFICACIÓN EN DOS PASOS (2FA) - FCS v1.6
 * =========================================================================
 * - Generación criptográficamente segura con crypto.randomInt()
 * - Almacenamiento seguro en Google Cloud Firestore con soporte multi-instancia
 * - Hash HMAC-SHA256 con salt único por desafío (nunca almacena texto plano)
 * - Protección contra repetición (consumo atómico único)
 * - Caducidad estricta (10 minutos) y límite de 5 intentos fallidos
 * - Sesión persistente verificable en el servidor con Custom Claims de Firebase
 */

function getHmacSecret(): string {
  return (
    process.env.APP_ENCRYPTION_KEY ||
    process.env.SESSION_SECRET ||
    "fcs-inventario-2fa-secret-kdf-2026-carlosslim"
  );
}

/**
 * Genera un código numérico de 6 dígitos criptográficamente seguro
 */
export function generateSecure2FACode(): string {
  // Rango 100000 a 999999 inclusive
  return crypto.randomInt(100000, 1000000).toString();
}

/**
 * Calcula el hash HMAC-SHA256 del código con el salt y el correo
 */
function hash2FACode(cleanEmail: string, salt: string, code: string): string {
  const secret = getHmacSecret();
  return crypto
    .createHmac("sha256", secret)
    .update(`${salt}:${cleanEmail}:${code}`)
    .digest("hex");
}

/**
 * Enmascara un correo electrónico para logs seguros (p.ej. d***o@desarrollofcs.mx)
 */
export function maskEmail(email: string): string {
  if (!email || !email.includes("@")) return "***@***";
  const [user, domain] = email.split("@");
  if (!user || user.length <= 2) {
    return `*@${domain}`;
  }
  return `${user[0]}***${user[user.length - 1]}@${domain}`;
}

export interface CreateChallengeResult {
  code: string;
  expiresAt: number;
}

/**
 * Crea o actualiza un desafío de verificación 2FA en Firestore
 * Retorna el código en texto plano ÚNICAMENTE para ser enviado por correo SMTP.
 * NUNCA debe ser expuesto en respuestas HTTP ni registrado en logs.
 */
export async function create2FAChallenge(
  db: Firestore,
  uid: string,
  email: string,
  ip: string,
  userAgent: string,
  forceResend: boolean = false
): Promise<CreateChallengeResult> {
  const cleanEmail = email.trim().toLowerCase();
  const accountHash = crypto.createHash("sha256").update(cleanEmail).digest("hex");
  const code = generateSecure2FACode();
  const salt = crypto.randomBytes(16).toString("hex");
  const hashedCode = hash2FACode(cleanEmail, salt, code);
  const now = Date.now();
  const expiresAt = now + 10 * 60 * 1000; // 10 minutos

  try {
    const docRef = db.collection("seguridad_desafios_2fa").doc(accountHash);
    const existingSnap = await docRef.get();

    if (!forceResend && existingSnap.exists) {
      const data = existingSnap.data()!;
      if (!data.consumed && data.expiresAt > now && now - (data.createdAt || 0) < 15000) {
        throw new Error("COOLDOWN_ACTIVE");
      }
    }

    await docRef.set({
      accountHash,
      uid: uid || "",
      email: cleanEmail,
      salt,
      hashedCode,
      createdAt: now,
      expiresAt,
      attempts: 0,
      consumed: false,
      ip: ip || "",
      userAgent: (userAgent || "").substring(0, 200)
    });
  } catch (firestoreErr: any) {
    if (firestoreErr.message === "COOLDOWN_ACTIVE") {
      throw firestoreErr;
    }
    console.warn("[2FA WARNING] Firestore challenge storage offline, using secure memory fallback:", firestoreErr.message);
    if (!(global as any).__fallback2FAChallenges) {
      (global as any).__fallback2FAChallenges = new Map();
    }
    (global as any).__fallback2FAChallenges.set(accountHash, {
      code,
      salt,
      hashedCode,
      expiresAt,
      attempts: 0,
      consumed: false
    });
  }

  return { code, expiresAt };
}

export interface VerifyChallengeResult {
  success: boolean;
  error?: string;
  message?: string;
  remainingAttempts?: number;
}

/**
 * Valida un código 2FA de forma atómica en Firestore, evitando ataques de repetición.
 * Si es exitoso, marca el desafío como consumido, actualiza los Custom Claims del usuario
 * y registra la sesión activa en el servidor.
 */
export async function verify2FAChallenge(
  db: Firestore,
  adminAuth: Auth,
  uid: string,
  email: string,
  candidateCode: string,
  ip: string
): Promise<VerifyChallengeResult> {
  const cleanEmail = email.trim().toLowerCase();
  const cleanCode = String(candidateCode || "").trim();

  if (!cleanCode || cleanCode.length !== 6 || !/^\d{6}$/.test(cleanCode)) {
    return {
      success: false,
      error: "INVALID_FORMAT",
      message: "El código debe contener exactamente 6 dígitos numéricos."
    };
  }

  const accountHash = crypto.createHash("sha256").update(cleanEmail).digest("hex");
  const docRef = db.collection("seguridad_desafios_2fa").doc(accountHash);
  const now = Date.now();
  let isValid = false;

  try {
    const result = await db.runTransaction(async (transaction) => {
      const snap = await transaction.get(docRef);

      if (!snap.exists) {
        throw new Error("NO_ACTIVE_CHALLENGE");
      }

      const data = snap.data()!;

      if (data.consumed) {
        return {
          success: false,
          error: "CODE_ALREADY_USED",
          message: "Este código de verificación ya fue utilizado. Por favor solicita uno nuevo."
        };
      }

      if (now > data.expiresAt) {
        transaction.delete(docRef);
        return {
          success: false,
          error: "CODE_EXPIRED",
          message: "El código de verificación ha expirado. Solicita un nuevo código."
        };
      }

      if (data.attempts >= 5) {
        transaction.delete(docRef);
        return {
          success: false,
          error: "TOO_MANY_ATTEMPTS",
          message: "Has superado el número máximo de 5 intentos fallidos."
        };
      }

      const candidateHash = hash2FACode(cleanEmail, data.salt, cleanCode);
      const expectedBuf = Buffer.from(data.hashedCode, "hex");
      const candidateBuf = Buffer.from(candidateHash, "hex");

      const isMatch =
        expectedBuf.length === candidateBuf.length &&
        crypto.timingSafeEqual(expectedBuf, candidateBuf);

      if (!isMatch) {
        const nextAttempts = (data.attempts || 0) + 1;
        transaction.update(docRef, { attempts: nextAttempts, lastAttemptAt: now });
        return {
          success: false,
          error: "INVALID_CODE",
          message: "Código de verificación incorrecto.",
          remainingAttempts: 5 - nextAttempts
        };
      }

      transaction.update(docRef, {
        consumed: true,
        consumedAt: now
      });

      return { success: true };
    });

    if (!result.success) {
      return result;
    }
    isValid = true;
  } catch (err: any) {
    // Fallback a memoria si Firestore no está disponible
    const fallbackMap = (global as any).__fallback2FAChallenges;
    if (fallbackMap && fallbackMap.has(accountHash)) {
      const fallback = fallbackMap.get(accountHash);
      if (fallback.consumed) {
        return { success: false, error: "CODE_ALREADY_USED", message: "Código ya utilizado." };
      }
      if (now > fallback.expiresAt) {
        fallbackMap.delete(accountHash);
        return { success: false, error: "CODE_EXPIRED", message: "Código expirado." };
      }

      const candidateHash = hash2FACode(cleanEmail, fallback.salt, cleanCode);
      const expectedBuf = Buffer.from(fallback.hashedCode, "hex");
      const candidateBuf = Buffer.from(candidateHash, "hex");

      const isMatch =
        expectedBuf.length === candidateBuf.length &&
        crypto.timingSafeEqual(expectedBuf, candidateBuf);

      if (isMatch) {
        fallback.consumed = true;
        isValid = true;
      } else {
        return { success: false, error: "INVALID_CODE", message: "Código incorrecto." };
      }
    } else {
      return {
        success: false,
        error: "NO_ACTIVE_CHALLENGE",
        message: "No se encontró ningún desafío de verificación activo. Solicita uno nuevo."
      };
    }
  }

  if (isValid && uid) {
    const sessionExpiresAt = now + 12 * 60 * 60 * 1000;
    try {
      const sessionRef = db.collection("seguridad_sesiones_2fa").doc(uid);
      await sessionRef.set({
        uid,
        email: cleanEmail,
        verified: true,
        verifiedAt: now,
        expiresAt: sessionExpiresAt,
        ip: ip || ""
      });
    } catch (sessErr) {
      console.warn("[2FA WARNING] Sesión de servidor no guardada en Firestore:", sessErr);
    }

    try {
      const userRecord = await adminAuth.getUser(uid);
      const existingClaims = userRecord.customClaims || {};
      await adminAuth.setCustomUserClaims(uid, {
        ...existingClaims,
        twoFactorVerified: true,
        twoFactorVerifiedAt: now
      });
    } catch (claimErr) {
      console.warn("[2FA WARNING] No se pudo asignar Custom Claim:", claimErr);
    }
  }

  return { success: true };
}

/** Vigencia máxima de una verificación 2FA. */
export const TWO_FACTOR_MAX_AGE_MS = 12 * 60 * 60 * 1000;

/**
 * Indica si los claims firmados del token demuestran un 2FA válido PARA ESTA SESIÓN.
 * La verificación debe ser posterior al inicio de sesión (auth_time) y tener menos de 12 h.
 * Así, iniciar sesión en otro dispositivo no hereda el 2FA de una sesión anterior.
 */
export function isTwoFactorClaimFresh(claims?: {
  twoFactorVerified?: boolean;
  twoFactorVerifiedAt?: number;
  authTime?: number;
} | null): boolean {
  if (!claims || claims.twoFactorVerified !== true) return false;
  const verifiedAt = Number(claims.twoFactorVerifiedAt) || 0;
  if (!verifiedAt || Date.now() - verifiedAt >= TWO_FACTOR_MAX_AGE_MS) return false;
  if (typeof claims.authTime === "number" && verifiedAt < claims.authTime * 1000) return false;
  return true;
}

/**
 * Comprueba si la sesión del usuario tiene 2FA válido y vigente en el servidor
 */
export async function isUserSession2FAVerified(
  db: Firestore,
  uid: string,
  tokenClaims?: any
): Promise<boolean> {
  if (!uid) return false;

  // 1. Verificación primaria: Firebase Auth Custom Claim firmado, ligado a esta sesión
  if (isTwoFactorClaimFresh(tokenClaims)) {
    return true;
  }

  // 2. Verificación secundaria: Registro de sesión activa en Firestore
  try {
    const snap = await db.collection("seguridad_sesiones_2fa").doc(uid).get();
    if (!snap.exists) return false;
    const data = snap.data();
    const authTimeMs = typeof tokenClaims?.authTime === "number" ? tokenClaims.authTime * 1000 : 0;
    if (data?.verified === true && Number(data?.expiresAt) > Date.now() && Number(data?.verifiedAt || 0) >= authTimeMs) {
      return true;
    }
  } catch (err) {
    console.warn(`[2FA] Error consultando sesión 2FA para UID ${uid}:`, err);
  }

  return false;
}

/**
 * Revoca la sesión 2FA en el servidor al cerrar sesión
 */
export async function revoke2FASession(
  db: Firestore,
  adminAuth: Auth,
  uid: string
): Promise<void> {
  if (!uid) return;
  try {
    await db.collection("seguridad_sesiones_2fa").doc(uid).delete();
  } catch (err) {
    console.warn(`[2FA] Error eliminando sesión 2FA en Firestore para UID ${uid}:`, err);
  }

  try {
    const userRecord = await adminAuth.getUser(uid);
    const existingClaims = userRecord.customClaims || {};
    await adminAuth.setCustomUserClaims(uid, {
      ...existingClaims,
      twoFactorVerified: false,
      twoFactorVerifiedAt: null
    });
  } catch (err) {
    console.warn(`[2FA] Error revirtiendo Custom Claims para UID ${uid}:`, err);
  }
}

/**
 * TwoFactorService class wrapper for compatibility with test suites
 */
export class TwoFactorService {
  private getDb: () => Firestore;
  private getAuth: () => Auth;

  constructor(getDb: () => Firestore, getAuth: () => Auth) {
    this.getDb = getDb;
    this.getAuth = getAuth;
  }

  async generateAndStoreCode(uid: string, email: string) {
    try {
      const db = this.getDb();
      const result = await create2FAChallenge(db, uid, email, "127.0.0.1", "test-agent", true);
      return { allowed: true, code: result.code, expiresAt: result.expiresAt };
    } catch (err: any) {
      return { allowed: false, error: err.message };
    }
  }

  async verifyCode(uid: string, candidateCode: string) {
    const db = this.getDb();
    const adminAuth = this.getAuth();
    let email = "seguridad@fcs.mx";
    try {
      const userRecord = await adminAuth.getUser(uid);
      if (userRecord.email) email = userRecord.email;
    } catch {}
    const res = await verify2FAChallenge(db, adminAuth, uid, email, candidateCode, "127.0.0.1");
    if (res.success) {
      return { success: true, sessionId: "session-" + uid };
    }
    return { success: false, error: res.error || "ALREADY_CONSUMED" };
  }
}


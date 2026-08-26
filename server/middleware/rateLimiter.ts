import rateLimit from "express-rate-limit";
import type { Request, Response, NextFunction } from "express";
import crypto from "crypto";
import type { Firestore } from "firebase-admin/firestore";

/**
 * =========================================================================
 * MEJORA DE SEGURIDAD #11: RATE LIMITING Y PROTECCIÓN CONTRA FUERZA BRUTA
 * =========================================================================
 * Proporciona limitación por IP (express-rate-limit) y limitación distribuida
 * por cuenta en Firestore (para persistencia entre múltiples instancias Cloud Run).
 */

/**
 * Helper para generar respuesta uniforme HTTP 429 Too Many Requests
 */
function createRateLimitHandler(message: string) {
  return (req: Request, res: Response) => {
    res.status(429).json({
      error: "TOO_MANY_REQUESTS",
      message: message || "Demasiados intentos de acceso. Por favor espera unos minutos antes de reintentar.",
      retryAfter: res.getHeader("Retry-After") || 60
    });
  };
}

/**
 * 1. Rate Limiter por IP para Intentos de Autenticación / Bypass Check
 * Límite: 10 peticiones cada 15 minutos por IP
 */
export const authIpRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutos
  max: 10, // máximo 10 peticiones por ventana
  standardHeaders: true, // Devuelve cabeceras RateLimit-* (RFC 6585)
  legacyHeaders: false, // Deshabilita X-RateLimit-* obsoletas
  handler: createRateLimitHandler("Demasiados intentos de autenticación desde esta red. Intenta nuevamente en 15 minutos."),
  skipSuccessfulRequests: false
});

/**
 * 2. Rate Limiter para Solicitud de Restablecimiento de Contraseña
 * Límite: 5 peticiones cada 15 minutos por IP
 */
export const passwordResetRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutos
  max: 5, // máximo 5 solicitudes
  standardHeaders: true,
  legacyHeaders: false,
  handler: createRateLimitHandler("Has solicitado restablecer contraseña demasiadas veces. Por seguridad, espera 15 minutos."),
  skipSuccessfulRequests: false
});

/**
 * 3. Rate Limiter para Envío de Códigos 2FA OTP
 * Límite: 6 envíos cada 10 minutos por IP
 */
export const twoFactorSendRateLimiter = rateLimit({
  windowMs: 10 * 60 * 1000, // 10 minutos
  max: 6, // máximo 6 solicitudes de código
  standardHeaders: true,
  legacyHeaders: false,
  handler: createRateLimitHandler("Límite de envío de códigos 2FA alcanzado. Espera unos minutos antes de solicitar otro código."),
  skipSuccessfulRequests: false
});

/**
 * 4. Rate Limiter para Validación de Códigos 2FA OTP
 * Límite: 10 intentos de verificación cada 10 minutos por IP
 */
export const twoFactorVerifyRateLimiter = rateLimit({
  windowMs: 10 * 60 * 1000, // 10 minutos
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  handler: createRateLimitHandler("Demasiados intentos de verificación de código 2FA. Espera unos minutos."),
  skipSuccessfulRequests: false
});

/**
 * 5. Rate Limiter para Invitación y Creación Administrativa de Usuarios
 * Límite: 25 invitaciones cada 15 minutos por IP
 */
export const userInviteRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutos
  max: 25,
  standardHeaders: true,
  legacyHeaders: false,
  handler: createRateLimitHandler("Límite de invitaciones de usuario alcanzado. Intenta de nuevo en 15 minutos."),
  skipSuccessfulRequests: false
});

/**
 * 6. Control Distribuido por Cuenta en Firestore (Cross-Instance Cloud Run)
 * Protege cuentas específicas contra ataques de fuerza bruta distribuidos
 * desde múltiples direcciones IP.
 */
export class DistributedAccountLockout {
  private getDb: () => Firestore;
  private maxAttempts: number = 5;
  private lockDurationMs: number = 10 * 60 * 1000; // 10 minutos de bloqueo temporal

  constructor(getDb: () => Firestore) {
    this.getDb = getDb;
  }

  private getAccountHash(email: string): string {
    const cleanEmail = String(email).trim().toLowerCase();
    return crypto.createHash("sha256").update(cleanEmail).digest("hex");
  }

  /**
   * Verifica si la cuenta se encuentra temporalmente bloqueada por exceso de fallos
   */
  async isAccountLocked(email: string): Promise<{ locked: boolean; remainingSeconds: number }> {
    if (!email) return { locked: false, remainingSeconds: 0 };
    try {
      const db = this.getDb();
      const accountHash = this.getAccountHash(email);
      const docRef = db.collection("seguridad_intentos_acceso").doc(accountHash);
      const snap = await docRef.get();

      if (!snap.exists) {
        return { locked: false, remainingSeconds: 0 };
      }

      const data = snap.data();
      const now = Date.now();
      const blockedUntil = data?.blockedUntil ? Number(data.blockedUntil) : 0;

      if (blockedUntil > now) {
        const remainingSeconds = Math.ceil((blockedUntil - now) / 1000);
        return { locked: true, remainingSeconds };
      }

      return { locked: false, remainingSeconds: 0 };
    } catch (err) {
      console.warn("No se pudo verificar bloqueo distribuido de cuenta en Firestore (fail-open seguro):", err);
      return { locked: false, remainingSeconds: 0 };
    }
  }

  /**
   * Registra un fallo de autenticación para la cuenta y aplica bloqueo progresivo si supera el umbral
   */
  async recordFailedAttempt(email: string): Promise<{ locked: boolean; attemptCount: number }> {
    if (!email) return { locked: false, attemptCount: 0 };
    try {
      const db = this.getDb();
      const accountHash = this.getAccountHash(email);
      const docRef = db.collection("seguridad_intentos_acceso").doc(accountHash);
      const snap = await docRef.get();
      const now = Date.now();

      let attemptCount = 1;
      let windowStart = now;
      let blockedUntil = 0;

      if (snap.exists) {
        const data = snap.data();
        const prevWindowStart = Number(data?.windowStart) || 0;
        const prevCount = Number(data?.attemptCount) || 0;

        // Si la ventana de 15 minutos sigue vigente, acumular intento
        if (now - prevWindowStart < 15 * 60 * 1000) {
          attemptCount = prevCount + 1;
          windowStart = prevWindowStart;
        } else {
          // Ventana expirada: reiniciar contador
          attemptCount = 1;
          windowStart = now;
        }
      }

      // Si supera el umbral de intentos fallidos, aplicar bloqueo temporal progresivo
      if (attemptCount >= this.maxAttempts) {
        // 5 intentos = 10 min, 10 intentos = 30 min
        const lockMultiplier = attemptCount >= 10 ? 3 : 1;
        blockedUntil = now + (this.lockDurationMs * lockMultiplier);
      }

      await docRef.set({
        accountHash,
        attemptCount,
        windowStart,
        blockedUntil,
        lastAttemptAt: now
      }, { merge: true });

      return {
        locked: blockedUntil > now,
        attemptCount
      };
    } catch (err) {
      console.warn("No se pudo registrar intento fallido en Firestore:", err);
      return { locked: false, attemptCount: 1 };
    }
  }

  /**
   * Reinicia los intentos fallidos de la cuenta tras un inicio de sesión exitoso
   */
  async clearAccountAttempts(email: string): Promise<void> {
    if (!email) return;
    try {
      const db = this.getDb();
      const accountHash = this.getAccountHash(email);
      const docRef = db.collection("seguridad_intentos_acceso").doc(accountHash);
      await docRef.delete();
    } catch (err) {
      console.warn("No se pudo limpiar intentos de acceso en Firestore:", err);
    }
  }
}

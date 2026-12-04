import type { Request, Response } from "express";
import type { SaludInteligenteResult } from "../services/saludInteligenteAuth";

/**
 * POST /api/auth/salud-inteligente
 *
 * Inicio de sesión con la cuenta institucional de Salud Inteligente (mismo servicio
 * que SIIL). Valida correo y contraseña contra la API oficial y, si son correctos,
 * emite un Firebase Custom Token para ese usuario. Con él el cliente abre la sesión
 * de Firebase, así que las reglas de Firestore, los roles de /usuarios/{uid} y el
 * 2FA por correo siguen aplicando igual.
 *
 * - La contraseña nunca se guarda ni se escribe en logs.
 * - Sólo las credenciales inválidas cuentan para el bloqueo por intentos; si Salud
 *   Inteligente no responde, se devuelve 503 sin penalizar a nadie.
 * - Una cuenta nueva queda como solicitud pendiente (Consulta / inactivo) hasta que
 *   un Administrador la active. Aquí nunca se cambian rol ni estado.
 *
 * Las dependencias se inyectan para poder probar el handler sin Firebase real.
 */

interface LockoutLike {
  isAccountLocked(email: string): Promise<{ locked: boolean; remainingSeconds: number }>;
  recordFailedAttempt(email: string): Promise<unknown>;
  clearAccountAttempts(email: string): Promise<void>;
}

interface UserRecordLike {
  uid: string;
  disabled?: boolean;
}

interface AdminAuthLike {
  getUserByEmail(email: string): Promise<UserRecordLike>;
  createUser(props: { email: string; emailVerified: boolean; displayName: string }): Promise<UserRecordLike>;
  createCustomToken(uid: string): Promise<string>;
}

interface DocRefLike {
  get(): Promise<{ exists: boolean; data(): Record<string, any> | undefined }>;
  set(data: Record<string, any>, options?: { merge: boolean }): Promise<unknown>;
}

interface DbLike {
  collection(name: string): { doc(id: string): DocRefLike };
}

export interface SaludInteligenteLoginDeps {
  verify: (email: string, password: string) => Promise<SaludInteligenteResult>;
  lockout: LockoutLike;
  getAuth: () => AdminAuthLike;
  getDb: () => DbLike;
  serverTimestamp: () => unknown;
  maskEmail: (email: string) => string;
  logger?: Pick<Console, "log" | "warn" | "error">;
}

export function createSaludInteligenteLoginHandler(deps: SaludInteligenteLoginDeps) {
  const logger = deps.logger || console;

  return async function saludInteligenteLogin(req: Request, res: Response) {
    const { email, password } = req.body || {};
    if (
      typeof email !== "string" || typeof password !== "string" ||
      !email.trim() || !password ||
      email.length > 254 || password.length > 256
    ) {
      return res.status(400).json({ success: false, message: "Correo y contraseña son requeridos." });
    }
    const cleanEmail = email.trim().toLowerCase();

    try {
      const lockout = await deps.lockout.isAccountLocked(cleanEmail);
      if (lockout.locked) {
        res.setHeader("Retry-After", String(lockout.remainingSeconds));
        return res.status(429).json({
          success: false,
          error: "ACCOUNT_TEMPORARILY_LOCKED",
          message: "Cuenta bloqueada temporalmente por intentos fallidos. Intenta más tarde.",
          remainingSeconds: lockout.remainingSeconds
        });
      }

      // A Salud Inteligente se le envía el correo tal como lo escribió el usuario
      // (igual que su propio sitio): su API puede distinguir mayúsculas. Para todo lo
      // demás (bloqueo, cuenta de Firebase, perfil) se usa en minúsculas.
      const result = await deps.verify(email.trim(), password);
      if (!("identity" in result)) {
        if (result.reason === "invalid") {
          await deps.lockout.recordFailedAttempt(cleanEmail);
          return res.status(401).json({ success: false, message: "Correo o contraseña de Salud Inteligente incorrectos." });
        }
        logger.warn("[SALUD INTELIGENTE] Servicio de autenticación no disponible");
        return res.status(503).json({
          success: false,
          message: "No fue posible comunicarse con Salud Inteligente. Intenta de nuevo en unos minutos."
        });
      }
      await deps.lockout.clearAccountAttempts(cleanEmail);

      // El perfil se vincula al ID de Salud Inteligente, no sólo al correo: si dos
      // cuentas de Salud Inteligente difieren sólo en mayúsculas, la segunda no
      // puede abrir la sesión de la primera.
      const externalUserId = String(result.identity.externalUserId || "").trim();
      if (!externalUserId) {
        logger.warn("[SALUD INTELIGENTE] La respuesta no incluyó el ID de usuario");
        return res.status(503).json({
          success: false,
          message: "No fue posible comunicarse con Salud Inteligente. Intenta de nuevo en unos minutos."
        });
      }

      // Cuenta de Firebase: se reutiliza la existente por correo (invitaciones,
      // administrador inicial) para conservar su UID y su perfil.
      const adminAuth = deps.getAuth();
      let userRecord: UserRecordLike;
      try {
        userRecord = await adminAuth.getUserByEmail(cleanEmail);
      } catch (lookupErr: any) {
        if (lookupErr?.code !== "auth/user-not-found") throw lookupErr;
        userRecord = await adminAuth.createUser({
          email: cleanEmail,
          emailVerified: true,
          displayName: result.identity.fullName,
        });
      }
      if (userRecord.disabled) {
        return res.status(403).json({ success: false, message: "Esta cuenta está deshabilitada. Contacta al Administrador." });
      }

      const userRef = deps.getDb().collection("usuarios").doc(userRecord.uid);
      const profileSnap = await userRef.get();
      if (!profileSnap.exists) {
        await userRef.set({
          nombreCompleto: result.identity.fullName,
          correo: cleanEmail,
          rol: "Consulta",
          estado: "inactivo",
          area: "",
          puesto: "Colaborador",
          fotoPerfil: result.identity.photoUrl || "",
          origenCuenta: "Salud Inteligente",
          idSaludInteligente: externalUserId,
          fechaCreacion: deps.serverTimestamp(),
          ultimoAcceso: deps.serverTimestamp()
        });
      } else {
        const current = profileSnap.data() || {};
        if (current.idSaludInteligente && String(current.idSaludInteligente) !== externalUserId) {
          logger.warn(`[SALUD INTELIGENTE] ID no coincide con el perfil vinculado de ${deps.maskEmail(cleanEmail)}`);
          return res.status(403).json({
            success: false,
            message: "Esta cuenta está vinculada a otro usuario de Salud Inteligente. Contacta al Administrador."
          });
        }
        const updates: Record<string, any> = { ultimoAcceso: deps.serverTimestamp() };
        if (!current.idSaludInteligente) updates.idSaludInteligente = externalUserId;
        if (!current.nombreCompleto || current.nombreCompleto === "Usuario Invitado") {
          updates.nombreCompleto = result.identity.fullName;
        }
        if (!current.fotoPerfil && result.identity.photoUrl) {
          updates.fotoPerfil = result.identity.photoUrl;
        }
        await userRef.set(updates, { merge: true });
      }

      const customToken = await adminAuth.createCustomToken(userRecord.uid);
      logger.log(`[SALUD INTELIGENTE] Inicio de sesión válido para ${deps.maskEmail(cleanEmail)}`);
      return res.json({ success: true, customToken });
    } catch (error: any) {
      logger.error("[SALUD INTELIGENTE] Error al iniciar sesión:", error?.code || error?.message || "desconocido");
      return res.status(500).json({ success: false, message: "Error interno al iniciar sesión." });
    }
  };
}

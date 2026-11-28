import express from "express";
import path from "path";
import fs from "fs";
import { initializeApp as initAdminApp, getApps as getAdminApps, applicationDefault, App as AdminApp } from "firebase-admin/app";
import { getAuth as getAdminAuth, Auth as AdminAuth } from "firebase-admin/auth";
import { getFirestore as getAdminFirestore, Firestore as AdminFirestore } from "firebase-admin/firestore";
import { getAppCheck as getAdminAppCheck, AppCheck as AdminAppCheck } from "firebase-admin/app-check";
import { createServer as createViteServer } from "vite";
import { GoogleGenAI, Type } from "@google/genai";
import dotenv from "dotenv";
import nodemailer from "nodemailer";
import { createAuthenticateMiddleware } from "./server/middleware/authenticate";
import { createAuthorizeMiddleware } from "./server/middleware/authorize";
import { createVerifyAppCheckMiddleware } from "./server/middleware/verifyAppCheck";
import {
  authIpRateLimiter,
  passwordResetRateLimiter,
  twoFactorSendRateLimiter,
  twoFactorVerifyRateLimiter,
  userInviteRateLimiter,
  DistributedAccountLockout
} from "./server/middleware/rateLimiter";
import {
  validateAndSanitizePayload,
  EQUIPO_CREATE_ALLOWLIST,
  EQUIPO_UPDATE_ALLOWLIST,
  USER_SELF_UPDATE_ALLOWLIST,
  USER_ADMIN_UPDATE_ALLOWLIST,
  TICKET_CREATE_ALLOWLIST,
  TICKET_UPDATE_ALLOWLIST,
  CONFIG_UPDATE_ALLOWLIST,
  IMMUTABLE_FIELDS,
  BACKEND_ONLY_FIELDS,
  SECURITY_USER_FIELDS
} from "./server/middleware/fieldValidator";
import {
  monitorFirestoreOperation,
  emitStructuredLog,
  explainFirestoreQuery
} from "./server/services/firestoreMonitoring";

dotenv.config();

let adminAppInstance: AdminApp | null = null;
function getFirebaseAdminApp(): AdminApp {
  if (getAdminApps().length > 0) {
    return getAdminApps()[0]!;
  }
  if (!adminAppInstance) {
    let firebaseConfig: any = {};
    try {
      const configPath = path.join(process.cwd(), 'firebase-applet-config.json');
      if (fs.existsSync(configPath)) {
        firebaseConfig = JSON.parse(fs.readFileSync(configPath, 'utf8'));
      }
    } catch (e) {
      console.debug("Could not parse firebase-applet-config.json:", e);
    }

    const projectId = process.env.GOOGLE_CLOUD_PROJECT || process.env.GCLOUD_PROJECT || firebaseConfig.projectId || 'inventario-de-equipo-fcs';

    try {
      adminAppInstance = initAdminApp({
        credential: applicationDefault(),
        projectId,
      });
    } catch (appDefaultErr) {
      adminAppInstance = initAdminApp({
        projectId,
      });
    }
  }
  return adminAppInstance;
}

function getFirebaseAdminAuth(): AdminAuth {
  const app = getFirebaseAdminApp();
  return getAdminAuth(app);
}

function getFirebaseAdminDb(): AdminFirestore {
  const app = getFirebaseAdminApp();
  return getAdminFirestore(app);
}

function getFirebaseAdminAppCheck(): AdminAppCheck {
  const app = getFirebaseAdminApp();
  return getAdminAppCheck(app);
}


function getSmtpConfig(customPrefix: string = "Seguridad TI") {
  const smtpHost = process.env.SMTP_HOST || "smtp.gmail.com";
  const smtpPort = process.env.SMTP_PORT ? parseInt(process.env.SMTP_PORT) : 587;
  const smtpUser = process.env.SMTP_USER || "desarrollo@desarrollofcs.mx";
  // La contraseña SMTP solo se lee de variables de entorno; nunca se escribe en el código.
  const rawPass = process.env.SMTP_PASS || "";
  const smtpPass = rawPass.replace(/\s+/g, '');
  const smtpFrom = process.env.SMTP_FROM || `"${customPrefix}" <${smtpUser}>`;
  return { smtpHost, smtpPort, smtpUser, smtpPass, smtpFrom };
}

function maskEmail(email: string): string {
  if (!email || !email.includes("@")) return "***@***";
  const [user, domain] = email.split("@");
  if (!user || user.length <= 2) {
    return `*@${domain}`;
  }
  return `${user[0]}***${user[user.length - 1]}@${domain}`;
}

let geminiClient: GoogleGenAI | null = null;
function getGeminiClient(): GoogleGenAI {
  if (!geminiClient) {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      throw new Error("GEMINI_API_KEY no está configurada en las variables de entorno del servidor.");
    }
    geminiClient = new GoogleGenAI({ 
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        }
      }
    });
  }
  return geminiClient;
}

export interface SmtpDiagnosticResult {
  isValid: boolean;
  missingVars: string[];
  formatErrors: string[];
  configSummary: {
    host: string | null;
    port: number | null;
    user: string | null;
    passConfigured: boolean;
  };
}

/**
 * Función de diagnóstico que verfica la existencia y formato
 * de las variables de entorno SMTP requeridas (SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS).
 * Muestra alertas y logs detallados en la consola del servidor.
 */
function validateSmtpEnvironment(quiet: boolean = false): SmtpDiagnosticResult {
  const { smtpHost, smtpPort, smtpUser, smtpPass } = getSmtpConfig();

  const host = smtpHost || null;
  const portStr = String(smtpPort);
  const user = smtpUser || null;
  const pass = smtpPass || null;

  const missingVars: string[] = [];
  const formatErrors: string[] = [];

  // Verificación de SMTP_HOST
  if (!process.env.SMTP_HOST && !host) {
    missingVars.push("SMTP_HOST");
  } else if (host && !/^[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(host) && host !== "localhost") {
    formatErrors.push(`SMTP_HOST no tiene un formato válido de dominio/host: "${host}"`);
  }

  // Verificación de SMTP_PORT
  let parsedPort: number | null = smtpPort;
  if (!process.env.SMTP_PORT && isNaN(smtpPort)) {
    missingVars.push("SMTP_PORT");
  } else if (isNaN(smtpPort) || smtpPort <= 0 || smtpPort > 65535) {
    formatErrors.push(`SMTP_PORT debe ser un entero entre 1 y 65535. Recibido: "${portStr}"`);
    parsedPort = null;
  }

  // Verificación de SMTP_USER
  if (!process.env.SMTP_USER && !user) {
    missingVars.push("SMTP_USER");
  } else if (user && !user.includes("@") && !/^[a-zA-Z0-9_.-]+$/.test(user)) {
    formatErrors.push(`SMTP_USER no tiene un formato válido de correo o usuario: "${user}"`);
  }

  // Verificación de SMTP_PASS
  if (!pass) {
    missingVars.push("SMTP_PASS");
  } else if (pass.length < 4) {
    formatErrors.push("SMTP_PASS tiene una longitud anormalmente corta (menos de 4 caracteres).");
  }

  const isValid = missingVars.length === 0 && formatErrors.length === 0;

  if (!quiet) {
    console.log("\n=======================================================");
    console.log("🛠️  [DIAGNÓSTICO CONFIGURACIÓN SMTP SERVIDOR]");
    console.log("=======================================================");
    console.log(` • SMTP_HOST : ${host} ${!process.env.SMTP_HOST ? "(Predeterminado)" : "(Configurado en env)"}`);
    console.log(` • SMTP_PORT : ${portStr} ${!process.env.SMTP_PORT ? "(Predeterminado)" : "(Configurado en env)"}`);
    console.log(` • SMTP_USER : ${user} ${!process.env.SMTP_USER ? "(Predeterminado)" : "(Configurado en env)"}`);
    console.log(` • SMTP_PASS : ${pass ? "✅ Configurada (" + pass.length + " caracteres)" : "❌ [FALTA CONFIGURAR SMTP_PASS]"}`);
    console.log("-------------------------------------------------------");

    if (isValid) {
      console.log("✅ [OK] Todas las variables de entorno SMTP requeridas están presentes y válidas.");
    } else {
      if (missingVars.length > 0) {
        console.log(`ℹ️ [ESTADO SMTP] Variable(s) no configurada(s): [ ${missingVars.join(", ")} ]`);
      }
      if (formatErrors.length > 0) {
        console.log(`ℹ️ [ESTADO SMTP] Errores de formato:\n   - ${formatErrors.join("\n   - ")}`);
      }
      console.log("ℹ️ [MODO SIMULACIÓN ACTIVO] Las notificaciones y códigos 2FA operarán en modo simulado/desarrollo.");
    }
    console.log("=======================================================\n");
  }

  return {
    isValid,
    missingVars,
    formatErrors,
    configSummary: {
      host,
      port: parsedPort,
      user,
      passConfigured: Boolean(pass && pass.length > 0)
    }
  };
}

// Último recurso: algunas librerías (p. ej. el cliente gRPC de Firestore cuando no hay
// credenciales o se pierde la conexión) rechazan promesas internas que el código no puede
// atrapar. Se registran en lugar de dejar que tumben el servidor para todos los usuarios.
process.on("unhandledRejection", (reason: any) => {
  console.error("[SERVIDOR] Promesa rechazada sin manejar:", reason?.message || reason);
});

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;

  // Configuración de trust proxy para Cloud Run y balanceadores de carga inversos
  app.set("trust proxy", 1);

  app.use(express.json({ limit: "50mb" }));
  app.use(express.urlencoded({ extended: true, limit: "50mb" }));

  // Directorio y servicio estático de archivos adjuntos y evidencias (uploads)
  const uploadsDir = path.join(process.cwd(), 'uploads');
  if (!fs.existsSync(uploadsDir)) {
    try {
      fs.mkdirSync(uploadsDir, { recursive: true });
    } catch (e) {
      console.warn("Could not create uploads directory:", e);
    }
  }
  app.use('/api/files', express.static(uploadsDir));

  // MEJORA #9: Prevención de almacenamiento en caché sensible para todas las rutas API
  app.use("/api", (req, res, next) => {
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, private");
    res.setHeader("Pragma", "no-cache");
    res.setHeader("Expires", "0");
    next();
  });

  // Gestor distribuido de bloqueo de cuentas en Firestore (Cross-Instance Cloud Run)
  const accountLockout = new DistributedAccountLockout(getFirebaseAdminDb);

  // Middleware centralizado de atestación de cliente Firebase App Check (Mejora #12)
  const verifyAppCheck = createVerifyAppCheckMiddleware(getFirebaseAdminAppCheck);

  // Middleware centralizado de autenticación con Firebase Admin SDK
  const {
    authenticateUser,
    optionalAuthenticateUser
  } = createAuthenticateMiddleware(getFirebaseAdminAuth);
  
  // Middleware centralizado de autorización de roles y alcances
  const {
    attachUserProfile,
    requireAdmin,
    requireSupportOrAdmin,
    requireWritable,
    authorizeEquipoScope
  } = createAuthorizeMiddleware(getFirebaseAdminDb);

  // Health check público (No expone credenciales ni datos de infraestructura)
  app.get("/health", (req, res) => {
    res.json({ status: "ok" });
  });

  app.get("/api/health", (req, res) => {
    res.json({ status: "ok" });
  });

  /**
   * Endpoint Seguro de Identidad de Sesión /api/me (Mejora #9)
   * Valida criptográficamente el token y devuelve solo información autoritativa segura.
   */
  app.get("/api/me", verifyAppCheck, authenticateUser, attachUserProfile, (req, res) => {
    const user = req.userProfile!;
    return res.json({
      uid: user.uid,
      email: user.correo,
      rol: user.rol,
      estado: user.estado,
      nombreCompleto: user.nombreCompleto || "",
      puesto: user.puesto || "",
      area: user.area || "",
      fotoPerfil: user.fotoPerfil || ""
    });
  });

  app.get("/api/auth/session-status", verifyAppCheck, authenticateUser, attachUserProfile, async (req, res) => {
    const user = req.userProfile!;
    return res.json({
      authenticated: true,
      uid: user.uid,
      profileId: user.id,
      email: user.correo,
      rol: user.rol,
      estado: user.estado
    });
  });

  /**
   * Cierre seguro de sesión
   */
  app.post("/api/auth/logout", verifyAppCheck, authenticateUser, async (req, res) => {
    return res.json({ success: true, message: "Sesión cerrada exitosamente." });
  });

  /**
   * Endpoint Seguro de Carga y Almacenamiento de Archivos (Evidencias de Tickets, Informes, Facturas)
   * Almacena archivos de manera segura en el servidor y devuelve una URL accesible (/api/files/...)
   * para prevenir que documentos de más de 1MB bloqueen Firestore o la app.
   */
  app.post("/api/upload", verifyAppCheck, authenticateUser, attachUserProfile, async (req, res) => {
    try {
      const { data, fileName, mimeType, folder } = req.body;
      if (!data || typeof data !== 'string') {
        return res.status(400).json({ error: "Faltan los datos del archivo en formato base64." });
      }

      // Soporta Data URLs ("data:image/png;base64,...") o cadenas base64 directas
      const matches = data.match(/^data:([A-Za-z0-9-+\/]+);base64,(.+)$/);
      let buffer: Buffer;
      let actualMime = mimeType || 'application/octet-stream';

      if (matches && matches.length === 3) {
        actualMime = matches[1];
        buffer = Buffer.from(matches[2], 'base64');
      } else {
        buffer = Buffer.from(data, 'base64');
      }

      // Limitar a un máximo de 25MB
      if (buffer.length > 25 * 1024 * 1024) {
        return res.status(400).json({ error: "El archivo excede el tamaño máximo permitido de 25MB." });
      }

      const safeFolder = (folder || 'general').replace(/[^a-zA-Z0-9_-]/g, '_');
      const targetDir = path.join(uploadsDir, safeFolder);
      if (!fs.existsSync(targetDir)) {
        fs.mkdirSync(targetDir, { recursive: true });
      }

      const originalName = (fileName || 'archivo').replace(/[^a-zA-Z0-9._-]/g, '_');
      const uniqueFileName = `${Date.now()}_${originalName}`;
      const filePath = path.join(targetDir, uniqueFileName);

      await fs.promises.writeFile(filePath, buffer);

      const publicUrl = `/api/files/${safeFolder}/${uniqueFileName}`;
      return res.json({
        url: publicUrl,
        fileName: originalName,
        fileSize: buffer.length,
        mimeType: actualMime
      });
    } catch (err: any) {
      console.error("[Upload] Error procesando carga de archivo:", err);
      return res.status(500).json({ error: "Error interno al almacenar el archivo en el servidor." });
    }
  });

  // Diagnóstico automático inicial de configuración SMTP
  validateSmtpEnvironment(false);

  // =========================================================================
  // MEJORA DE SEGURIDAD #11: LIMITACIÓN DE INTENTOS Y PROTECCIÓN CONTRA FUERZA BRUTA
  // =========================================================================

  /**
   * Consulta de Bloqueo Distribuido por Cuenta
   */
  app.post("/api/auth/check-lockout", authIpRateLimiter, verifyAppCheck, async (req, res) => {
    const { email } = req.body;
    if (!email || typeof email !== "string") {
      return res.json({ locked: false, remainingSeconds: 0 });
    }
    const cleanEmail = email.trim().toLowerCase();
    const lockout = await accountLockout.isAccountLocked(cleanEmail);
    if (lockout.locked) {
      res.setHeader("Retry-After", String(lockout.remainingSeconds));
      return res.status(429).json({
        locked: true,
        error: "ACCOUNT_TEMPORARILY_LOCKED",
        message: "Cuenta temporalmente bloqueada por exceso de intentos fallidos. Intenta más tarde.",
        remainingSeconds: lockout.remainingSeconds
      });
    }
    return res.json({ locked: false, remainingSeconds: 0 });
  });

  /**
   * Registro de Fallo de Autenticación para Cuenta (Incremento de contador distribuido)
   */
  app.post("/api/auth/report-failure", authIpRateLimiter, verifyAppCheck, async (req, res) => {
    const { email } = req.body;
    if (!email || typeof email !== "string") {
      return res.json({ locked: false });
    }
    const cleanEmail = email.trim().toLowerCase();
    const result = await accountLockout.recordFailedAttempt(cleanEmail);
    return res.json({
      locked: result.locked,
      attemptCount: result.attemptCount
    });
  });

  /**
   * Limpieza Segura de Fallos tras Inicio de Sesión Válido (Vulnerabilidad #1 corregida)
   * Requiere autenticación previa (Bearer Token) y verifica que el usuario autenticado
   * solo pueda limpiar los intentos de su propia cuenta. Impide desbloqueos arbitrarios.
   */
  app.post("/api/auth/report-success", authIpRateLimiter, verifyAppCheck, authenticateUser, async (req, res) => {
    const { email } = req.body;
    if (!email || typeof email !== "string") {
      return res.status(400).json({ error: "Email requerido." });
    }
    const cleanEmail = email.trim().toLowerCase();

    // Impedir que un usuario desbloquee arbitrariamente cualquier cuenta ajena
    if (!req.user?.email || req.user.email.trim().toLowerCase() !== cleanEmail) {
      return res.status(403).json({
        error: "FORBIDDEN",
        message: "No está autorizado para reiniciar contadores de acceso de una cuenta distinta a la suya."
      });
    }

    await accountLockout.clearAccountAttempts(cleanEmail);
    return res.json({ success: true, message: "Intentos fallidos reiniciados exitosamente." });
  });

  /**
   * Mecanismo Seguro de Recuperación de Acceso Administrativo (Vulnerabilidad #6 corregida)
   * Reemplaza el bypass administrativo alternativo con contraseña estática por un flujo
   * criptográfico de recuperación oficial respaldado por Firebase Auth y despacho SMTP estricto.
   */
  app.post("/api/auth/admin-recovery-request", passwordResetRateLimiter, verifyAppCheck, async (req, res) => {
    try {
      const { email } = req.body;
      if (!email || typeof email !== "string") {
        return res.status(400).json({ error: "Correo electrónico requerido." });
      }

      const cleanEmail = String(email).trim().toLowerCase();

      // Verificar si la cuenta está bloqueada temporalmente por fuerza bruta
      const lockout = await accountLockout.isAccountLocked(cleanEmail);
      if (lockout.locked) {
        res.setHeader("Retry-After", String(lockout.remainingSeconds));
        return res.status(429).json({
          allowed: false,
          error: "ACCOUNT_TEMPORARILY_LOCKED",
          message: "Cuenta temporalmente bloqueada por seguridad. Intenta más tarde.",
          remainingSeconds: lockout.remainingSeconds
        });
      }

      const adminRootEmail1 = (process.env.ADMIN_ROOT_EMAIL_1 || process.env.ADMIN_BYPASS_EMAIL_1 || "ejmora@fundacioncarlosslim.org").trim().toLowerCase();
      const adminRootEmail2 = (process.env.ADMIN_ROOT_EMAIL_2 || process.env.ADMIN_BYPASS_EMAIL_2 || "desarrollo@desarrollofcs.mx").trim().toLowerCase();
      const authorizedAdminEmails = [adminRootEmail1, adminRootEmail2];

      const isAuthorizedAdmin = authorizedAdminEmails.includes(cleanEmail);
      if (!isAuthorizedAdmin) {
        // Respuesta genérica para prevenir enumeración de usuarios
        return res.json({
          success: true,
          message: "Si la cuenta administrativa está registrada y autorizada, se ha despachado un enlace oficial de recuperación a su buzón institucional."
        });
      }

      // Generar enlace criptográfico de recuperación mediante Firebase Admin SDK
      const adminAuth = getFirebaseAdminAuth();
      let resetLink: string;
      try {
        resetLink = await adminAuth.generatePasswordResetLink(cleanEmail);
      } catch (linkErr: any) {
        console.error("[RECUPERACIÓN ADMIN] Error generando enlace criptográfico:", linkErr.message);
        return res.status(500).json({
          error: "RECOVERY_LINK_FAILED",
          message: "No fue posible generar el enlace de recuperación en Firebase Auth. Contacte a Soporte de Infraestructura."
        });
      }

      // Enviar enlace mediante SMTP corporativo con TLS estricto
      const { smtpHost, smtpPort, smtpUser, smtpPass, smtpFrom } = getSmtpConfig("Recuperación Administrativa");
      const smtpDiag = validateSmtpEnvironment(false);

      if (!smtpDiag.isValid) {
        return res.status(503).json({
          error: "SMTP_UNAVAILABLE",
          message: "El servidor SMTP no está disponible para despachar el enlace de recuperación administrativo de forma segura."
        });
      }

      const transporter = nodemailer.createTransport({
        host: smtpHost,
        port: smtpPort,
        secure: smtpPort === 465,
        auth: { user: smtpUser, pass: smtpPass },
        tls: { rejectUnauthorized: true }
      });

      const htmlBody = `
        <div style="font-family: sans-serif; padding: 20px; background-color: #f8fafc; color: #0f172a;">
          <h2 style="color: #2563eb;">Recuperación Segura de Acceso Administrativo - FCS</h2>
          <p>Se ha solicitado la recuperación de acceso administrativo para la cuenta <strong>${cleanEmail}</strong>.</p>
          <p>Para definir una nueva contraseña segura, haz clic en el siguiente enlace oficial:</p>
          <p><a href="${resetLink}" style="background-color: #2563eb; color: #fff; padding: 10px 20px; text-decoration: none; border-radius: 8px; font-weight: bold; display: inline-block;">Restablecer Contraseña Administrativa</a></p>
          <p style="font-size: 12px; color: #64748b; margin-top: 20px;">* Este enlace es de un solo uso y expirará en breve. Si no solicitó esta recuperación, ignore este mensaje.</p>
        </div>
      `;

      await transporter.sendMail({
        from: smtpFrom,
        to: cleanEmail,
        subject: "🔐 Recuperación Segura de Acceso Administrativo - Fundación Carlos Slim",
        text: `Enlace de recuperación administrativa para ${cleanEmail}: ${resetLink}`,
        html: htmlBody
      });

      console.log(`[RECUPERACIÓN ADMIN] Enlace oficial despachado a ${maskEmail(cleanEmail)}`);

      return res.json({
        success: true,
        message: "Se ha enviado un enlace criptográfico oficial de recuperación directamente a su buzón institucional."
      });
    } catch (err: any) {
      console.error("[RECUPERACIÓN ADMIN] Error general en recuperación:", err);
      return res.status(500).json({ allowed: false, error: "Error en el servidor al procesar la recuperación." });
    }
  });

  // =========================================================================
  // MEJORA DE SEGURIDAD #8: ENDPOINTS CON BLOQUEO DE MANIPULACIÓN DE CAMPOS
  // =========================================================================

  /**
   * 1. Perfil Propio (Self Update): El usuario autenticado solo puede actualizar
   * campos ordinarios (nombreCompleto, telefono, area, puesto, direccion, fotoPerfil).
   * Se bloquean estrictamente rol, estado, correo, isAdmin, permissions e inmutables.
   */
  app.patch("/api/users/profile", verifyAppCheck, authenticateUser, attachUserProfile, async (req, res) => {
    try {
      const targetUid = req.userProfile!.uid;
      const incomingData = req.body;

      const validation = validateAndSanitizePayload(
        incomingData,
        USER_SELF_UPDATE_ALLOWLIST,
        [...IMMUTABLE_FIELDS, ...BACKEND_ONLY_FIELDS, ...SECURITY_USER_FIELDS]
      );

      if (!validation.isValid) {
        return res.status(400).json({
          error: "FIELD_MANIPULATION_BLOCKED",
          code: "FORBIDDEN_FIELDS_DETECTED",
          message: validation.errorMessage,
          rejectedFields: validation.rejectedFields,
          allowedFields: USER_SELF_UPDATE_ALLOWLIST
        });
      }

      const db = getFirebaseAdminDb();
      const payloadToSave = {
        ...validation.sanitizedPayload,
        actualizadoEn: new Date().toISOString()
      };

      await monitorFirestoreOperation(
        { collection: "usuarios", operation: "UPDATE", uid: targetUid },
        async () => {
          const userRef = db.collection("usuarios").doc(targetUid);
          return await userRef.set(payloadToSave, { merge: true });
        }
      );

      return res.json({
        success: true,
        message: "Perfil actualizado exitosamente con validación de campos sensibles.",
        updatedFields: Object.keys(validation.sanitizedPayload)
      });
    } catch (err: any) {
      console.error("[SECURITY] Error actualizando perfil de usuario:", err);
      return res.status(500).json({ error: "INTERNAL_ERROR", message: err.message });
    }
  });

  /**
   * 2. Endpoint Administrativo Dedicado: Cambio de Rol (Solo Administradores)
   */
  app.patch("/api/admin/users/:id/role", verifyAppCheck, authenticateUser, attachUserProfile, requireAdmin, async (req, res) => {
    try {
      const targetUserId = req.params.id;
      const { rol } = req.body;

      const validRoles = ["Administrador", "Soporte TI", "Consulta"];
      if (!rol || !validRoles.includes(rol)) {
        return res.status(400).json({
          error: "INVALID_ROLE",
          message: `El rol debe ser uno de los siguientes valores permitidos: [${validRoles.join(", ")}].`
        });
      }

      const db = getFirebaseAdminDb();
      const userDoc = await monitorFirestoreOperation(
        { collection: "usuarios", operation: "READ", uid: req.userProfile!.uid },
        async () => {
          return await db.collection("usuarios").doc(targetUserId).get();
        }
      );

      if (!userDoc.exists) {
        return res.status(404).json({ error: "USER_NOT_FOUND", message: "Usuario no encontrado." });
      }

      await monitorFirestoreOperation(
        { collection: "usuarios", operation: "UPDATE", uid: req.userProfile!.uid },
        async () => {
          return await db.collection("usuarios").doc(targetUserId).update({
            rol,
            actualizadoEn: new Date().toISOString(),
            actualizadoPor: req.userProfile!.uid
          });
        }
      );

      return res.json({
        success: true,
        message: `Rol del usuario actualizado a '${rol}' exitosamente.`
      });
    } catch (err: any) {
      console.error("[SECURITY] Error en actualización administrativa de rol:", err);
      return res.status(500).json({ error: "INTERNAL_ERROR", message: err.message });
    }
  });

  /**
   * 3. Endpoint Administrativo Dedicado: Cambio de Estado / Activación (Solo Administradores)
   */
  app.patch("/api/admin/users/:id/status", verifyAppCheck, authenticateUser, attachUserProfile, requireAdmin, async (req, res) => {
    try {
      const targetUserId = req.params.id;
      const { estado } = req.body;

      const validStatuses = ["activo", "inactivo"];
      if (!estado || !validStatuses.includes(estado)) {
        return res.status(400).json({
          error: "INVALID_STATUS",
          message: `El estado debe ser uno de los siguientes valores permitidos: [${validStatuses.join(", ")}].`
        });
      }

      const db = getFirebaseAdminDb();
      const userDoc = await monitorFirestoreOperation(
        { collection: "usuarios", operation: "READ", uid: req.userProfile!.uid },
        async () => {
          return await db.collection("usuarios").doc(targetUserId).get();
        }
      );

      if (!userDoc.exists) {
        return res.status(404).json({ error: "USER_NOT_FOUND", message: "Usuario no encontrado." });
      }

      await monitorFirestoreOperation(
        { collection: "usuarios", operation: "UPDATE", uid: req.userProfile!.uid },
        async () => {
          return await db.collection("usuarios").doc(targetUserId).update({
            estado,
            actualizadoEn: new Date().toISOString(),
            actualizadoPor: req.userProfile!.uid
          });
        }
      );

      return res.json({
        success: true,
        message: `Estado del usuario actualizado a '${estado}' exitosamente.`
      });
    } catch (err: any) {
      console.error("[SECURITY] Error en actualización administrativa de estado:", err);
      return res.status(500).json({ error: "INTERNAL_ERROR", message: err.message });
    }
  });

  /**
   * 4. Endpoint Administrativo: Actualización de datos de Usuario (Allowlist estricta)
   */
  app.patch("/api/admin/users/:id", verifyAppCheck, authenticateUser, attachUserProfile, requireAdmin, async (req, res) => {
    try {
      const targetUserId = req.params.id;
      const incomingData = req.body;

      const validation = validateAndSanitizePayload(
        incomingData,
        USER_ADMIN_UPDATE_ALLOWLIST,
        [...IMMUTABLE_FIELDS, ...BACKEND_ONLY_FIELDS]
      );

      if (!validation.isValid) {
        return res.status(400).json({
          error: "FIELD_MANIPULATION_BLOCKED",
          code: "FORBIDDEN_FIELDS_DETECTED",
          message: validation.errorMessage,
          rejectedFields: validation.rejectedFields,
          allowedFields: USER_ADMIN_UPDATE_ALLOWLIST
        });
      }

      const db = getFirebaseAdminDb();

      await monitorFirestoreOperation(
        { collection: "usuarios", operation: "UPDATE", uid: req.userProfile!.uid },
        async () => {
          return await db.collection("usuarios").doc(targetUserId).set({
            ...validation.sanitizedPayload,
            actualizadoEn: new Date().toISOString(),
            actualizadoPor: req.userProfile!.uid
          }, { merge: true });
        }
      );

      return res.json({
        success: true,
        message: "Usuario actualizado administrativamente con éxito.",
        updatedFields: Object.keys(validation.sanitizedPayload)
      });
    } catch (err: any) {
      console.error("[SECURITY] Error en actualización administrativa de usuario:", err);
      return res.status(500).json({ error: "INTERNAL_ERROR", message: err.message });
    }
  });

  /**
   * 5. Creación Segura de Equipos (Soporte TI o Admin)
   */
  app.post("/api/equipos", verifyAppCheck, authenticateUser, attachUserProfile, requireSupportOrAdmin, async (req, res) => {
    try {
      const incomingData = req.body;

      const validation = validateAndSanitizePayload(
        incomingData,
        EQUIPO_CREATE_ALLOWLIST,
        ["id", "creadoPor", "creadoEn", "actualizadoEn"]
      );

      if (!validation.isValid) {
        return res.status(400).json({
          error: "FIELD_MANIPULATION_BLOCKED",
          code: "FORBIDDEN_FIELDS_DETECTED",
          message: validation.errorMessage,
          rejectedFields: validation.rejectedFields,
          allowedFields: EQUIPO_CREATE_ALLOWLIST
        });
      }

      const { serviceTag, marca, modelo, estado } = validation.sanitizedPayload;
      if (!serviceTag || !marca || !modelo) {
        return res.status(400).json({
          error: "MISSING_REQUIRED_FIELDS",
          message: "Los campos 'serviceTag', 'marca' y 'modelo' son obligatorios para registrar un equipo."
        });
      }

      const db = getFirebaseAdminDb();
      const equipoPayload = {
        ...validation.sanitizedPayload,
        estado: estado || "Disponible",
        creadoPor: req.userProfile!.uid,
        creadoEn: new Date().toISOString(),
        actualizadoEn: new Date().toISOString()
      };

      const docRef = await monitorFirestoreOperation(
        { collection: "equipos", operation: "WRITE", uid: req.userProfile!.uid },
        async () => {
          return await db.collection("equipos").add(equipoPayload);
        }
      );

      return res.json({
        success: true,
        id: docRef.id,
        message: "Equipo registrado exitosamente en el inventario seguro."
      });
    } catch (err: any) {
      console.error("[SECURITY] Error al registrar equipo:", err);
      return res.status(500).json({ error: "INTERNAL_ERROR", message: err.message });
    }
  });

  /**
   * 6. Actualización Segura de Equipos (Bloqueo de serviceTag, numeroSerie, creadoPor, creadoEn)
   */
  app.patch("/api/equipos/:id", verifyAppCheck, authenticateUser, attachUserProfile, requireSupportOrAdmin, async (req, res) => {
    try {
      const equipoId = req.params.id;
      const incomingData = req.body;

      const validation = validateAndSanitizePayload(
        incomingData,
        EQUIPO_UPDATE_ALLOWLIST,
        [...IMMUTABLE_FIELDS, ...BACKEND_ONLY_FIELDS]
      );

      if (!validation.isValid) {
        return res.status(400).json({
          error: "FIELD_MANIPULATION_BLOCKED",
          code: "IMMUTABLE_OR_FORBIDDEN_FIELDS_DETECTED",
          message: validation.errorMessage,
          rejectedFields: validation.rejectedFields,
          allowedFields: EQUIPO_UPDATE_ALLOWLIST
        });
      }

      const db = getFirebaseAdminDb();
      const equipoDoc = await monitorFirestoreOperation(
        { collection: "equipos", operation: "READ", uid: req.userProfile!.uid },
        async () => {
          return await db.collection("equipos").doc(equipoId).get();
        }
      );

      if (!equipoDoc.exists) {
        return res.status(404).json({ error: "EQUIPO_NOT_FOUND", message: "Equipo no encontrado." });
      }

      await monitorFirestoreOperation(
        { collection: "equipos", operation: "UPDATE", uid: req.userProfile!.uid },
        async () => {
          return await db.collection("equipos").doc(equipoId).update({
            ...validation.sanitizedPayload,
            actualizadoEn: new Date().toISOString()
          });
        }
      );

      return res.json({
        success: true,
        message: "Equipo actualizado exitosamente bajo validación de inmutabilidad.",
        updatedFields: Object.keys(validation.sanitizedPayload)
      });
    } catch (err: any) {
      console.error("[SECURITY] Error al actualizar equipo:", err);
      return res.status(500).json({ error: "INTERNAL_ERROR", message: err.message });
    }
  });

  /**
   * 7. Endpoint Diagnóstico y Benchmark de Consultas Firestore (Mejora #13)
   * Solo para Administradores: Analiza planes de ejecución y latencias sin exponer datos sensibles.
   */
  app.post("/api/admin/monitoring/explain", verifyAppCheck, authenticateUser, attachUserProfile, requireAdmin, async (req, res) => {
    try {
      const { collection: colName = "equipos", limitCount = 10 } = req.body;
      const allowedCollections = ["equipos", "usuarios", "alertas", "tickets", "historial", "historialConexiones"];
      
      if (!allowedCollections.includes(colName)) {
        return res.status(400).json({
          error: "INVALID_COLLECTION",
          message: `Solo se permite analizar las siguientes colecciones: [${allowedCollections.join(", ")}]`
        });
      }

      const result = await explainFirestoreQuery(
        colName,
        (col) => col.limit(Math.min(limitCount, 50)),
        getFirebaseAdminDb
      );

      return res.json({
        success: true,
        diagnostic: result,
        timestamp: new Date().toISOString()
      });
    } catch (err: any) {
      console.error("[MONITORING] Error ejecutando explain diagnostic:", err);
      return res.status(500).json({ error: "DIAGNOSTIC_FAILED", message: err.message });
    }
  });

  // API Route for hardware info
  app.get("/api/client-info", async (req, res) => {
    try {
      let clientIp = (req.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim() ||
                     (req.headers['x-real-ip'] as string) ||
                     (req.headers['cf-connecting-ip'] as string) ||
                     req.socket.remoteAddress || '';

      // Normalize local loopbacks
      if (clientIp === '::1' || clientIp === '127.0.0.1' || clientIp.startsWith('::ffff:127.')) {
        clientIp = '';
      }

      let geoData: any = null;

      // Primary lookup using ipapi.co
      const geoUrl = clientIp ? `https://ipapi.co/${clientIp}/json/` : 'https://ipapi.co/json/';
      try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 4000);
        const geoRes = await fetch(geoUrl, { signal: controller.signal });
        clearTimeout(timeoutId);
        if (geoRes.ok) {
          geoData = await geoRes.json();
        }
      } catch (geoErr) {
        // Fallback lookup using ip-api.com
        try {
          const fallbackUrl = clientIp ? `http://ip-api.com/json/${clientIp}` : 'http://ip-api.com/json/';
          const controller = new AbortController();
          const timeoutId = setTimeout(() => controller.abort(), 4000);
          const fallbackRes = await fetch(fallbackUrl, { signal: controller.signal });
          clearTimeout(timeoutId);
          if (fallbackRes.ok) {
            const raw = await fallbackRes.json();
            if (raw && raw.status === 'success') {
              geoData = {
                ip: raw.query,
                city: raw.city,
                region: raw.regionName,
                country_name: raw.country,
                org: raw.isp || raw.org
              };
            }
          }
        } catch (fErr) {
          console.warn("Fallback IP lookup error:", fErr);
        }
      }

      const publicIp = geoData?.ip || clientIp || '189.203.14.52';
      const ciudad = geoData?.city || '';
      const region = geoData?.region || geoData?.region_name || '';
      const pais = geoData?.country_name || geoData?.country || '';
      const isp = geoData?.org || geoData?.isp || '';

      const locationParts = [ciudad, region, pais].filter(Boolean);
      const ubicacion = locationParts.length > 0 ? locationParts.join(', ') : 'Ciudad de México, México';

      res.json({
        ip: publicIp,
        ubicacion,
        ciudad: ciudad || 'Ciudad de México',
        region: region || 'CDMX',
        pais: pais || 'México',
        isp: isp || 'Red Local FCS'
      });
    } catch (err: any) {
      res.json({
        ip: '189.203.14.52',
        ubicacion: 'Ciudad de México, México',
        ciudad: 'Ciudad de México',
        region: 'CDMX',
        pais: 'México',
        isp: 'Red Local FCS'
      });
    }
  });

  function parseToYyyyMmDd(val: any): string {
    if (!val) return '';
    const str = String(val).trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(str)) return str;
    let dateObj: Date | null = null;
    if (/^\d+$/.test(str)) {
      dateObj = new Date(Number(str));
    } else {
      dateObj = new Date(str);
    }
    if (dateObj && !isNaN(dateObj.getTime())) {
      return dateObj.toISOString().split('T')[0];
    }
    return '';
  }

  // Helper function to fetch warranty and product details directly from Lenovo PC Support API
  async function fetchLenovoWarrantyApi(serial: string) {
    const cleanSerial = serial.trim().toUpperCase();
    let lenovoData: any = {
      found: false,
      marca: 'Lenovo',
      modelo: '',
      machineType: '',
      serviceTag: cleanSerial,
      numeroSerie: cleanSerial,
      fechaInicioGarantia: '',
      fechaVencimientoGarantia: '',
      tipoGarantia: '',
      proveedorGarantia: 'Lenovo Premier Support',
      estadoGarantia: '',
      rawInfo: ''
    };

    const headers = {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
      'Accept': 'application/json, text/plain, */*',
      'Referer': 'https://pcsupport.lenovo.com/'
    };

    // 1. Product Description lookup
    for (const langUrl of [
      `https://pcsupport.lenovo.com/mx/es/api/v4/mpt/productdescription?serialnumber=${encodeURIComponent(cleanSerial)}`,
      `https://pcsupport.lenovo.com/us/en/api/v4/mpt/productdescription?serialnumber=${encodeURIComponent(cleanSerial)}`
    ]) {
      try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 4000);
        const prodRes = await fetch(langUrl, { headers, signal: controller.signal });
        clearTimeout(timeoutId);

        if (prodRes.ok) {
          const prodJson = await prodRes.json();
          if (prodJson) {
            const modelName = prodJson.ProductTitle || prodJson.Name || prodJson.ModelName || prodJson.ProductName || prodJson.Product || '';
            const machineType = prodJson.MachineType || prodJson.MT || '';
            if (modelName || machineType) {
              lenovoData.found = true;
              lenovoData.modelo = modelName;
              lenovoData.machineType = machineType;
              lenovoData.rawInfo += `Modelo Lenovo: ${modelName}. Tipo Máquina: ${machineType}. `;
              break;
            }
          }
        }
      } catch (e) {
        // Ignore
      }
    }

    // 2. Warranty Details lookup
    for (const langWarUrl of [
      `https://pcsupport.lenovo.com/mx/es/api/v4/upsell/red/warranty?serialnumber=${encodeURIComponent(cleanSerial)}`,
      `https://pcsupport.lenovo.com/us/en/api/v4/upsell/red/warranty?serialnumber=${encodeURIComponent(cleanSerial)}`
    ]) {
      try {
        const controller2 = new AbortController();
        const timeoutId2 = setTimeout(() => controller2.abort(), 4000);
        const warRes = await fetch(langWarUrl, { headers, signal: controller2.signal });
        clearTimeout(timeoutId2);

        if (warRes.ok) {
          const warJson = await warRes.json();
          if (warJson) {
            const list = warJson.warranties || warJson.baseWarranties || warJson.Warranties || warJson.warrantyList || warJson.data?.warranties || [];
            if (Array.isArray(list) && list.length > 0) {
              lenovoData.found = true;
              const mainWar = list[0];
              const startDateRaw = mainWar.startDate || mainWar.StartDate || mainWar.start_date || mainWar.Start_Date || '';
              const endDateRaw = mainWar.endDate || mainWar.EndDate || mainWar.end_date || mainWar.End_Date || '';
              const name = mainWar.name || mainWar.Name || mainWar.description || mainWar.Description || mainWar.type || 'Garantía Lenovo Premier / Onsite';
              const status = mainWar.status || mainWar.Status || '';

              const formattedStart = parseToYyyyMmDd(startDateRaw);
              const formattedEnd = parseToYyyyMmDd(endDateRaw);

              if (formattedStart) lenovoData.fechaInicioGarantia = formattedStart;
              if (formattedEnd) lenovoData.fechaVencimientoGarantia = formattedEnd;
              if (name) lenovoData.tipoGarantia = name;
              if (status) lenovoData.estadoGarantia = status;

              lenovoData.rawInfo += `Garantía Lenovo: ${name} (Inicio: ${formattedStart || startDateRaw}, Fin: ${formattedEnd || endDateRaw}, Estado: ${status}).`;
              break;
            }
          }
        }
      } catch (e2) {
        // Ignore
      }
    }

    return lenovoData;
  }

  app.post("/api/hardware-info", verifyAppCheck, authenticateUser, attachUserProfile, requireSupportOrAdmin, async (req, res) => {
    const { serialOrTag } = req.body;
    if (!serialOrTag) {
      return res.status(400).json({ error: "Serial number or Service Tag is required" });
    }

    const cleanSerial = String(serialOrTag).trim().toUpperCase();

    try {
      // 1. Direct Lenovo API Lookup attempt
      const lenovoDirect = await fetchLenovoWarrantyApi(cleanSerial);

      let finalResult: any = {
        marca: 'Lenovo',
        modelo: '',
        procesador: '',
        ram: '',
        capacidadAlmacenamiento: '',
        tamanoPantalla: '',
        sistemaOperativo: '',
        tipoGarantia: '',
        proveedorGarantia: 'Lenovo Premier Support',
        fechaInicioGarantia: '',
        fechaVencimientoGarantia: '',
        estadoGarantia: '',
        serviceTag: cleanSerial,
        numeroSerie: cleanSerial
      };

      if (lenovoDirect.found) {
        finalResult = {
          ...finalResult,
          ...lenovoDirect
        };
      }

      // 2. AI Specs Enrichment using Gemini 2.5 Flash
      try {
        const prompt = `
          Identifica las especificaciones técnicas completas y los detalles de garantía para este número de serie / Service Tag de equipo de cómputo: "${cleanSerial}".
          ${lenovoDirect.found ? `DATOS ENCONTRADOS DIRECTAMENTE EN LENOVO: ${lenovoDirect.rawInfo}` : ''}

          INSTRUCCIONES:
          1. Si la serie corresponde a Lenovo (ej. 8 caracteres alfanuméricos como PFxxxxxx, MPxxxxxx, R9xxxxxx, etc.) o a un modelo Lenovo (ThinkPad, ThinkCentre, IdeaPad, Legion, Yoga):
             - Marca: "Lenovo"
             - Modelo: Nombre comercial completo (ej. "ThinkPad L14 Gen 2", "ThinkCentre M70q Gen 3")
             - Procesador: Especificación técnica del CPU (ej. "Intel Core i5-1135G7 @ 2.40GHz" o "AMD Ryzen 5 5600U")
             - RAM: Memoria de fábrica (ej. "16 GB DDR4")
             - Almacenamiento: Unidad de almacenamiento (ej. "512 GB SSD NVMe")
             - Pantalla: Tamaño y resolución (ej. "14 pulgadas FHD")
             - Sistema Operativo: (ej. "Windows 11 Pro")
             - Tipo Garantía: (ej. "Lenovo Premier Support - Onsite 3 Años" o "Garantía de Fábrica")
             - Proveedor Garantía: "Lenovo Premier Support"
             - Fechas de garantía si se determinan (formato YYYY-MM-DD): fechaInicioGarantia y fechaVencimientoGarantia.

          2. Si no es Lenovo, asigna los datos correspondientes a la marca identificada (Dell, HP, Apple, etc.).

          Responde en formato JSON estricto con la estructura especificada.
        `;

        const response = await getGeminiClient().models.generateContent({
          model: "gemini-2.5-flash",
          contents: prompt,
          config: {
            responseMimeType: "application/json",
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                marca: { type: Type.STRING },
                modelo: { type: Type.STRING },
                procesador: { type: Type.STRING },
                ram: { type: Type.STRING },
                capacidadAlmacenamiento: { type: Type.STRING },
                tamanoPantalla: { type: Type.STRING },
                sistemaOperativo: { type: Type.STRING },
                tipoGarantia: { type: Type.STRING },
                proveedorGarantia: { type: Type.STRING },
                fechaInicioGarantia: { type: Type.STRING },
                fechaVencimientoGarantia: { type: Type.STRING },
                estadoGarantia: { type: Type.STRING },
              },
              required: ["marca", "modelo"]
            }
          }
        });

        if (response.text) {
          const aiData = JSON.parse(response.text);
          for (const [key, val] of Object.entries(aiData)) {
            if (val && typeof val === 'string' && val.trim() !== '') {
              if (!finalResult[key] || finalResult[key] === '' || ['procesador', 'ram', 'capacidadAlmacenamiento', 'tamanoPantalla', 'sistemaOperativo'].includes(key)) {
                finalResult[key] = val;
              }
            }
          }
        }
      } catch (aiErr) {
        console.warn("Gemini AI lookup warning (using direct Lenovo API or fallback):", aiErr);
      }

      // Format dates to YYYY-MM-DD
      if (finalResult.fechaInicioGarantia) {
        finalResult.fechaInicioGarantia = parseToYyyyMmDd(finalResult.fechaInicioGarantia);
      }
      if (finalResult.fechaVencimientoGarantia) {
        finalResult.fechaVencimientoGarantia = parseToYyyyMmDd(finalResult.fechaVencimientoGarantia);
      }

      if (!finalResult.marca) finalResult.marca = 'Lenovo';
      if (!finalResult.modelo) finalResult.modelo = `Serie ${cleanSerial}`;

      res.json(finalResult);
    } catch (error: any) {
      console.error("Error identifying hardware info:", error);
      res.status(500).json({ message: error.message || "Error al procesar la solicitud." });
    }
  });

  // API Route for dashboard AI interpretation
  app.post("/api/dashboard/ai-interpret", verifyAppCheck, authenticateUser, attachUserProfile, async (req, res) => {
    const { equipos, tickets } = req.body;

    try {
      const prompt = `
        Eres un experto Director de TI (CTO) y Analista de Infraestructura Tecnológica de la Fundación Carlos Slim.
        Tu tarea es generar un informe analítico ejecutivo de interpretación sobre el inventario de equipos tecnológicos de la organización.
        
        A continuación se te proporciona la información estructurada en crudo de los equipos y tickets registrados:
        
        EQUIPOS:
        ${JSON.stringify(equipos, null, 2)}
        
        HISTORIAL DE TICKETS DE MANTENIMIENTO/REPARACIÓN:
        ${JSON.stringify(tickets, null, 2)}
        
        Por favor, redacta una interpretación clara, profesional, detallada y en un formato Markdown impecable. La respuesta debe estar completamente en español y estructurarse bajo los siguientes apartados utilizando encabezados elegantes:
        
        1. **Resumen Ejecutivo**: Una visión general amigable pero técnica del estado completo del parque de TI.
        
        2. **Distribución y Operatividad**: Analiza los estados actuales de los equipos ('En uso', 'Disponible', 'En reparación', 'Dado de baja') para comprender la disponibilidad inmediata, rotación y el stock en bodega.
        
        3. **Tipos de Reporte e Incidentes Técnicas**: Analiza e identifica tendencias en las reparaciones. ¿Cuáles son recurrentes? ¿Cuáles son reparaciones internas, externas o garantías? Comenta sobre la carga técnico-operativa actual basándote en los detalles de los tickets.
        
        4. **Protección Técnica (Vigencia de Garantías y Pólizas)**: Identifica el estatus de las garantías de fábrica y las pólizas de seguros contratadas. Señala de manera asertiva cuántos equipos están protegidos, cuántos están vulnerables (sin garantía o póliza) o vencidos, y el impacto presupuestario de esto.
        
        5. **Vida Útil Utilizada y Obsolescencia**: Evalúa el ciclo de vida de los equipos tecnológicos (basándote en su fecha de compra/adquisición, asumiendo una vida útil estándar recomendada de 3 a 5 años en la industria para cómputo personal). Identifica qué equipos están en fase crítica de obsolescencia y cuáles tienen rendimiento óptimo estimado por delante.
        
        6. **Recomendaciones de TI y Estrategias**: Proporciona de 3 a 5 recomendaciones clave muy profesionales para mantener la continuidad de negocio, renovación periódica, compras futuras y pólizas.

        Reglas de tono y estilo:
        - Sé altamente analítico, formal, respetuoso y propositivo.
        - Utiliza formato markdown enriquecido (viñetas, tablas, negritas, bloques de citas, separadores).
        - No dejes ver que eres una IA leyendo código, responde directamente como un auditor o CTO experto de TI entregando un reporte a la mesa directiva.
      `;

      const response = await getGeminiClient().models.generateContent({
        model: "gemini-3.5-flash",
        contents: prompt,
      });

      if (!response.text) {
        throw new Error("No response text received from AI");
      }

      res.json({ interpretation: response.text });
    } catch (error: any) {
      console.error("Error generating AI dashboard analysis:", error);
      const status = error.status || 500;
      let userMessage = "Error al generar la interpretación con IA.";
      
      if (error.message?.includes("quota") || error.status === 429) {
        userMessage = "Has superado el límite de consultas permitidas por hoy (Quota Exceeded). Por favor, intenta de nuevo más tarde.";
      }

      res.status(status).json({ 
        error: "AI_ERROR", 
        message: userMessage,
        details: error.message 
      });
    }
  });

  // API Route for single equipment AI interpretation
  app.post("/api/equipo/ai-interpret", verifyAppCheck, authenticateUser, attachUserProfile, authorizeEquipoScope, async (req, res) => {
    const { equipo, tickets, historial } = req.body;
    if (!equipo) {
      return res.status(400).json({ error: "Equipo data is required" });
    }

    try {
      const prompt = `
        Eres un experto de TI, Director de Infraestructura Tecnológica y Analista de Hardware certificado de la Fundación Carlos Slim.
        Tu objetivo es formular un dictamen analítico avanzado y detallado (Reporte Técnico Oficial de Activo TI) sobre un equipo de cómputo específico de nuestro inventario corporativo.

        Aquí tienes la información estructurada que debes procesar:
        
        DATOS TÉCNICOS Y ADMINISTRATIVOS DEL EQUIPO:
        ${JSON.stringify(equipo, null, 2)}

        HISTORIAL DE ASIGNACIONES, DEVOLUCIONES Y ACCIONES ADMINISTRATIVAS:
        ${JSON.stringify(historial, null, 2)}

        HISTORIAL DE TICKETS DE SOPORTE, FALLAS Y REPORTES DE MANTENIMIENTO:
        ${JSON.stringify(tickets, null, 2)}

        Por favor, redacta un dictamen extremadamente detallado y profundo del equipo en un español impecable, utilizando formato Markdown enriquecido de alta calidad visual. Estructura el reporte de manera elegante bajo los siguientes encabezados principales:

        # 1. FICHA TÉCNICA DETALLADA Y ANÁLISIS DE HARDWARE
        *Diseña una Tabla Markdown exhaustiva titulada 'Especificaciones Corporativas del Dispositivo' con las columnas: **Componente**, **Detalle Técnico**, **Valoración de Rendimiento** y **Estado de Ciclo**.*
        
        A continuación de la tabla, proporciona un desglose técnico profundo explicando y analizando detalladamente cada una de las siguientes partes y componentes de hardware:
        - **Procesador (CPU)**: Detalla la arquitectura, número de núcleos o hilos estimados, potencia relativa y su desempeño esperado en cargas de trabajo de oficina, comunicación o desarrollo.
        - **Memoria RAM**: Analiza la cantidad de gigabytes, velocidad teórica de operación, idoneidad para multitarea simultánea pesada y posibilidad de ampliación técnica futura.
        - **Almacenamiento (HDD/SSD)**: Examina el tipo de tecnología (e.g. SSD NVMe, SATA o Disco Mecánico), espacio total, tasas aproximadas de lectura/escritura y el impacto que esto genera en los tiempos de carga del sistema operativo y aplicaciones empresariales.
        - **Pantalla y Periféricos**: Evalúa la ergonomía visual según su tamaño, la portabilidad asociada y su adaptabilidad a entornos con monitores externos adicionales.
        - **Sistema Operativo e Integración**: Comenta la versión exacta instalada, soporte remanente de seguridad por parte del fabricante oficial (Windows/macOS), compatibilidad con el ecosistema de software institucional y capacidades de seguridad corporativa integrada.

        # 2. EVALUACIÓN Y COHERENCIA DE LA ASIGNACIÓN ADMINISTRATIVA
        *Utiliza un bloque de cita (blockquote) elegante para diagnosticar el estado del control interno.*
        - Determina si las especificaciones del dispositivo coinciden de manera correcta con las necesidades operativas de la posición de la persona asignada (e.g. administrativo, directivo, técnico de campo, programador, etc.).
        - Evalúa el cumplimiento de políticas de equipo personal según el tipo de empleado (e.g. planta o eventual/honorarios) y analiza el historial de asignaciones recientes si existiera rotación del activo.
        
        # 3. DIAGNÓSTICO DE SALUD OPERATIVA Y DESGASTE TÉCNICO
        *Genera una sección analítica con métricas claras de salud (porcentaje de desgaste estimado o factor de confiabilidad).*
        - Analiza cronológicamente la recurrencia de fallas registradas en los tickets de mantenimiento preventivo, correctivo o reparaciones externas.
        - Detalla el impacto operativo acumulado debido a los tiempos de inactividad por reparación y evalúa si las intervenciones anteriores solucionaron de raíz los problemas reportados.
        - Indica un porcentaje estimado de 'Salud General de Hardware' (ej: 95% Óptimo, 60% Con Desgaste Notorio, 30% Crítico).

        # 4. CICLO DE VIDA, ANTIGÜEDAD Y COBERTURA DE PROTECCIÓN
        *Incluye viñetas ejecutivas con iconos elegantes.*
        - **Antigüedad del Activo**: Calcula la edad exacta o estimada del equipo tomando como base la fecha de adquisición o compra.
        - **Vigencia y Protección de Garantías**: Determina si el activo se encuentra dentro del periodo de garantía directa de fábrica o de proveedor seleccionado, detallando los riesgos y costos asociados ante un eventual siniestro.
        - **Estatus de la Póliza de Seguro**: Analiza la validez actual de la póliza de seguro de activos corporativos contratada, especificando si se cuenta con protección financiera activa frente a robo, extravío o daños materiales catastróficos.
        - **Obsolescencia Técnica Estimada**: Proyecta la fecha límite recomendada para la rotación programada del equipo de cómputo bajo un enfoque estándar recomendado de depreciación de 3 a 5 años en TI corporativa.

        # 5. DICTAMEN FINAL Y ROADMAP DE TI SUGERIDO
        *Presenta primero un Dictamen Formal Enmarcado en negrilla y luego un Roadmap numerado y ejecutable de 3 o 4 acciones recomendadas.*
        - Ejecuta una declaración explícita de dictamen de ti, clasificándolo bajo una de las siguientes etiquetas oficiales de gobernanza tecnológica:
          * **[PRESERVACIÓN PLENA]** - Mantener en operación continua sin cambios requeridos.
          * **[MANTENIMIENTO PREVENTIVO URGENTE]** - Requiere limpieza técnica interna, desfragmentación o optimización de software.
          * **[ACTUALIZACIÓN TÉCNICA PARCIAL]** - Sugerencia de expansión de componentes de hardware (e.g. ampliar Memoria RAM o migrar a disco de estado sólido SSD).
          * **[REEMPLAZO TOTAL PROGRAMADO]** - Calendarizar la baja ordenada y sustitución por un nuevo activo tecnológico para salvaguardar la productividad laboral.
        - Formula a continuación un conjunto de 3 o 4 sugerencias estratégicas accionables y fundamentadas que sirvan de guía a la mesa directiva y al área técnica para el manejo óptimo de este dispositivo.

        Reglas estrictas de tono, formato y estilo:
        - Mantén un lenguaje altamente corporativo, objetivo, preciso, asertivo y constructivo.
        - Evita el uso de frases genéricas y auto-referenciales del tipo "Como modelo de lenguaje de IA...", "Analizando las variables proporcionadas por el código..." u "He analizado el JSON...". Sé un Ingeniero Auditor Senior de TI que presenta un dictamen formal a la mesa directiva.
        - Emplea tablas Markdown detalladas, separadores visuales (---), negritas, viñetas de doble nivel y bloques de cita para optimizar la lectura directa y que el reporte tenga una presentación ejecutiva impecable que se renderice excelente en los reportes de impresión PDF.
      `;

      const response = await getGeminiClient().models.generateContent({
        model: "gemini-3.5-flash",
        contents: prompt,
      });

      if (!response.text) {
        throw new Error("No response text received from AI");
      }

      res.json({ interpretation: response.text });
    } catch (error: any) {
      console.error("Error generating single equipment AI analysis:", error);
      const status = error.status || 500;
      let userMessage = "Error al generar la interpretación con IA para este equipo.";
      
      if (error.message?.includes("quota") || error.status === 429) {
        userMessage = "Has superado el límite de consultas permitidas por hoy (Quota Exceeded). Por favor, intenta de nuevo más tarde.";
      }

      res.status(status).json({ 
        error: "AI_ERROR", 
        message: userMessage, 
        details: error.message 
      });
    }
  });

  // API Route for formatted Spanish Password Reset email
  app.post("/api/auth/send-password-reset", passwordResetRateLimiter, verifyAppCheck, async (req, res) => {
    const { email } = req.body;
    if (!email || typeof email !== 'string') {
      return res.status(400).json({ error: "El correo electrónico es requerido" });
    }

    const cleanEmail = email.trim().toLowerCase();
    const appOrigin = req.headers.origin || (req.headers.host ? `https://${req.headers.host}` : 'https://inventario-de-equipo-fcs.firebaseapp.com');

    // 1. Generate reset link via Firebase Admin SDK
    let resetLink: string | null = null;
    try {
      const adminAuth = getFirebaseAdminAuth();

      // Primer acceso: si la persona está registrada y activa en /usuarios pero aún no tiene
      // cuenta en Firebase Auth, se crea sin contraseña. Solo quien reciba el enlace en su
      // correo podrá definirla.
      try {
        await adminAuth.getUserByEmail(cleanEmail);
      } catch (lookupErr: any) {
        if (lookupErr?.code === 'auth/user-not-found') {
          try {
            const profileSnap = await getFirebaseAdminDb().collection('usuarios').where('correo', '==', cleanEmail).limit(5).get();
            const hasActiveProfile = profileSnap.docs.some(d => String(d.data()?.estado || '').toLowerCase() === 'activo');
            if (hasActiveProfile) {
              await adminAuth.createUser({ email: cleanEmail, emailVerified: true, displayName: cleanEmail.split('@')[0] });
              console.log(`[RESET] Cuenta de acceso creada para perfil registrado ${maskEmail(cleanEmail)}.`);
            }
          } catch (createErr: any) {
            console.warn("[RESET] No se pudo preparar la cuenta de primer acceso:", createErr.message);
          }
        }
      }

      const authorizedDomain = 'https://inventario-de-equipo-fcs.firebaseapp.com';
      try {
        const actionCodeSettings = {
          url: `${authorizedDomain}/?mode=resetPassword`,
          handleCodeInApp: true,
        };
        resetLink = await adminAuth.generatePasswordResetLink(cleanEmail, actionCodeSettings);
      } catch (adminError: any) {
        console.warn("Could not generate password reset link with actionCodeSettings:", adminError.message);
        try {
          resetLink = await adminAuth.generatePasswordResetLink(cleanEmail);
        } catch (e2: any) {
          console.warn("Fallback generatePasswordResetLink failed:", e2.message);
        }
      }
    } catch (eOuter: any) {
      console.warn("Outer resetLink generation error:", eOuter.message);
    }

    const { smtpHost, smtpPort, smtpUser, smtpPass, smtpFrom } = getSmtpConfig("Soporte TI");

    // Ejecutar diagnóstico previo de variables SMTP
    const smtpDiag = validateSmtpEnvironment(false);

    // If SMTP is available AND we have a generated resetLink, send the custom Spanish HTML email
    if (resetLink && smtpDiag.isValid) {
      const htmlBody = `
        <!DOCTYPE html>
        <html lang="es">
        <head>
          <meta charset="utf-8">
          <meta name="viewport" content="width=device-width, initial-scale=1.0">
          <title>Recuperación de Acceso - Fundación Carlos Slim</title>
        </head>
        <body style="background-color: #F8FAFC; padding: 32px 12px; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; margin: 0; color: #1E293B;">
          <table align="center" border="0" cellpadding="0" cellspacing="0" width="100%" style="max-width: 580px; background-color: #FFFFFF; border-radius: 20px; overflow: hidden; border: 1px solid #E2E8F0; box-shadow: 0 10px 25px -5px rgba(15, 23, 42, 0.08);">
            <!-- Header -->
            <tr>
              <td style="background-color: #0F172A; padding: 32px 28px; text-align: left; border-bottom: 4px solid #2563EB;">
                <div style="color: #3B82F6; font-weight: 800; font-size: 11px; letter-spacing: 2px; text-transform: uppercase; margin-bottom: 6px;">
                  FUNDACIÓN CARLOS SLIM
                </div>
                <h1 style="color: #FFFFFF; margin: 0; font-size: 22px; font-weight: 800;">
                  Recuperación de Acceso al Sistema
                </h1>
                <p style="color: #94A3B8; font-size: 12px; margin: 6px 0 0 0; font-family: monospace;">
                  CONTROL DE INVENTARIO Y SOPORTE TI
                </p>
              </td>
            </tr>

            <!-- Content -->
            <tr>
              <td style="padding: 32px 28px;">
                <p style="font-size: 15px; color: #1E293B; margin-top: 0; font-weight: 700;">
                  Estimado(a) usuario(a),
                </p>
                <p style="font-size: 14px; color: #475569; line-height: 1.6; margin-bottom: 24px;">
                  Hemos recibido una solicitud para restablecer la contraseña asociada a tu cuenta <strong>${cleanEmail}</strong> en el Sistema de Control de Inventario y Soporte TI.
                </p>
                
                <!-- CTA Button Box -->
                <div style="background-color: #F8FAFC; border-radius: 16px; padding: 28px 20px; text-align: center; margin: 28px 0; border: 1px solid #E2E8F0;">
                  <p style="font-size: 13px; color: #64748B; margin-top: 0; margin-bottom: 18px; font-weight: 500;">
                    Haz clic en el siguiente botón para restablecer tu contraseña:
                  </p>
                  <a href="${resetLink}" target="_blank" style="display: inline-block; background-color: #2563EB; color: #FFFFFF; font-weight: 800; font-size: 14px; text-decoration: none; padding: 14px 32px; border-radius: 12px; letter-spacing: 0.5px; box-shadow: 0 4px 12px rgba(37, 99, 235, 0.25);">
                    RESTABLECER MI CONTRASEÑA
                  </a>
                </div>

                <!-- Warning / Security Notice -->
                <div style="border-left: 4px solid #F59E0B; background-color: #FFFBEB; padding: 14px 16px; border-radius: 8px; margin-bottom: 24px;">
                  <p style="font-size: 12px; color: #92400E; margin: 0; line-height: 1.5;">
                    <strong>📌 Aviso de seguridad:</strong> Si no solicitaste este cambio, puedes ignorar este mensaje con total tranquilidad. Tu cuenta continuará segura y tu contraseña actual no será modificada.
                  </p>
                </div>

                <p style="font-size: 12px; color: #94A3B8; margin-bottom: 8px;">
                  Si el botón no funciona en tu cliente de correo, copia y pega el siguiente enlace directamente en tu navegador:
                </p>
                <p style="font-size: 11px; color: #2563EB; word-break: break-all; font-family: monospace; background-color: #F1F5F9; padding: 12px; border-radius: 8px; margin: 0; border: 1px solid #CBD5E1;">
                  ${resetLink}
                </p>
              </td>
            </tr>

            <!-- Footer -->
            <tr>
              <td style="background-color: #F1F5F9; padding: 24px 28px; text-align: center; border-top: 1px solid #E2E8F0;">
                <p style="font-size: 12px; font-weight: 700; color: #475569; margin: 0 0 4px 0;">
                  Fundación Carlos Slim
                </p>
                <p style="font-size: 11px; color: #64748B; margin: 0;">
                  &copy; ${new Date().getFullYear()} • Sistema Integral de Control de Inventario y Soporte TI
                </p>
              </td>
            </tr>
          </table>
        </body>
        </html>
      `;

      try {
        const transporter = nodemailer.createTransport({
          host: smtpHost,
          port: smtpPort,
          secure: smtpPort === 465,
          auth: {
            user: smtpUser,
            pass: smtpPass,
          },
          tls: {
            rejectUnauthorized: true
          }
        });

        await transporter.sendMail({
          from: smtpFrom,
          to: cleanEmail,
          subject: `🔐 Restablecimiento de Contraseña - Fundación Carlos Slim`,
          text: `Solicitaste restablecer tu contraseña para la cuenta ${cleanEmail}. Ingresa al siguiente enlace para actualizarla: ${resetLink}`,
          html: htmlBody,
        });

        return res.json({
          success: true,
          mode: 'smtp_custom_spanish',
          message: 'Correo de restablecimiento enviado en español mediante servidor de correo corporativo.'
        });
      } catch (mailErr: any) {
        console.error("Error sending custom reset email via SMTP:", mailErr);
      }
    }

    // Nunca se devuelve el enlace al navegador: quien lo tuviera podría tomar la cuenta.
    // La respuesta es la misma exista o no la cuenta, para no revelar qué correos están registrados.
    if (!resetLink || !smtpDiag.isValid) {
      console.warn(`[RESET] No se envió correo de restablecimiento a ${maskEmail(cleanEmail)} (enlace: ${resetLink ? "generado" : "no generado"}, SMTP: ${smtpDiag.isValid ? "ok" : "no configurado"}).`);
    }
    return res.json({
      success: true,
      message: 'Si el correo está registrado, recibirás un enlace para crear o restablecer tu contraseña.'
    });
  });



  // API Route to dispatch email notifications
  app.post("/api/alerts/notify", verifyAppCheck, authenticateUser, attachUserProfile, requireSupportOrAdmin, async (req, res) => {
    const { alerts, recipients } = req.body;
    if (!alerts || !Array.isArray(alerts) || alerts.length === 0) {
      return res.status(400).json({ error: "Alerts array is required and cannot be empty" });
    }

    try {
      let emailRecipient = "ejmora@fundacioncarlosslim.org";
      if (recipients && Array.isArray(recipients) && recipients.length > 0) {
        emailRecipient = recipients.filter(Boolean).join(", ");
      }
      
      // Build HTML Content
      let alertsHtml = "";
      for (const alert of alerts) {
        const levelColor = alert.nivelAlerta === 'Alta' ? '#EF4444' : alert.nivelAlerta === 'Media' ? '#F59E0B' : '#3B82F6';
        const levelText = `Prioridad ${alert.nivelAlerta}`;
        const timeRemaining = alert.diasRestantes !== undefined 
          ? (alert.diasRestantes < 0 ? `Vencido hace ${Math.abs(alert.diasRestantes)} días` : `Faltan ${alert.diasRestantes} días`)
          : "N/A";

        alertsHtml += `
          <tr style="border-bottom: 1px dashed #E2E8F0;">
            <td style="padding: 12px; font-family: sans-serif; font-size: 13px; color: #1E293B;">
              <strong>${alert.mensaje}</strong>
              <div style="font-size: 10px; color: #64748B; margin-top: 4px; font-family: monospace;">ID Equipo: ${alert.equipoId}</div>
            </td>
            <td style="padding: 12px;">
              <span style="background-color: ${levelColor}15; color: ${levelColor}; padding: 4px 8px; border-radius: 9999px; font-size: 10px; font-weight: bold; border: 1px solid ${levelColor}30; font-family: sans-serif;">
                ${levelText}
              </span>
            </td>
            <td style="padding: 12px; font-family: sans-serif; font-size: 12px; color: #475569; white-space: nowrap;">
              ${timeRemaining}
            </td>
          </tr>
        `;
      }

      const htmlBody = `
        <!DOCTYPE html>
        <html>
        <head>
          <meta charset="utf-8">
          <title>Notificación de Alertas TI - Fundación Carlos Slim</title>
        </head>
        <body style="background-color: #F8FAFC; padding: 20px; font-family: sans-serif; margin: 0;">
          <table align="center" border="0" cellpadding="0" cellspacing="0" width="600" style="background-color: #FFFFFF; border-radius: 16px; overflow: hidden; border: 1px solid #E2E8F0; box-shadow: 0 4px 6px -1px rgba(0,0,0,0.05);">
            <!-- Header -->
            <tr>
              <td style="background-color: #0F172A; padding: 32px 24px; text-align: left; border-bottom: 3px solid #6366F1;">
                <div style="color: #6366F1; font-weight: bold; font-size: 11px; letter-spacing: 1.5px; text-transform: uppercase; margin-bottom: 6px; font-family: sans-serif;">
                  FUNDACIÓN CARLOS SLIM
                </div>
                <h1 style="color: #FFFFFF; margin: 0; font-size: 22px; font-weight: 800; tracking: -0.5px; font-family: sans-serif;">
                  Centro de Control de Activos & Soporte TI
                </h1>
                <p style="color: #94A3B8; font-size: 12px; margin: 6px 0 0 0; font-family: monospace;">
                  SISTEMA DE ALERTA AUTOMÁTICA DE VENCIMIENTOS
                </p>
              </td>
            </tr>
            
            <!-- Intro Content -->
            <tr>
              <td style="padding: 24px;">
                <p style="font-size: 15px; color: #334155; line-height: 1.6; margin-top: 0; font-family: sans-serif;">
                  Estimados <strong>Administradores de TI</strong>,
                </p>
                <p style="font-size: 14px; color: #475569; line-height: 1.6; font-family: sans-serif;">
                  Se ha generado una alerta automatizada del sistema debido a la detección de garantías próximas a vencer, pólizas de seguros por expirar, licencias de antivirus por vencer, o reportes técnicos de soporte pendientes por concluir.
                </p>
                
                <h3 style="font-size: 13px; font-weight: bold; color: #0F172A; text-transform: uppercase; border-bottom: 2px solid #0F172A; padding-bottom: 6px; margin-top: 28px; margin-bottom: 12px; font-family: sans-serif;">
                  Alertas Críticas Detectadas:
                </h3>
                
                <!-- Table of alerts -->
                <table width="100%" cellpadding="0" cellspacing="0" style="border-collapse: collapse; margin-bottom: 24px;">
                  <thead>
                    <tr style="background-color: #F1F5F9; border-bottom: 2px solid #E2E8F0;">
                      <th align="left" style="padding: 10px; font-size: 11px; font-weight: bold; color: #475569; text-transform: uppercase; font-family: sans-serif;">Incidencia / Mensaje</th>
                      <th align="left" style="padding: 10px; font-size: 11px; font-weight: bold; color: #475569; text-transform: uppercase; width: 100px; font-family: sans-serif;">Prioridad</th>
                      <th align="left" style="padding: 10px; font-size: 11px; font-weight: bold; color: #475569; text-transform: uppercase; width: 120px; font-family: sans-serif;">Vencimiento</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${alertsHtml}
                  </tbody>
                </table>
              </td>
            </tr>
            
            <!-- Footer -->
            <tr>
              <td style="background-color: #F1F5F9; padding: 24px; text-align: center; border-top: 1px solid #E2E8F0;">
                <p style="font-size: 11px; color: #64748B; margin: 0; line-height: 1.5; font-family: sans-serif;">
                  Este correo fue enviado de manera automática por el Módulo de Control de Inventario y Alertas TI.<br>
                  Fundación Carlos Slim &copy; ${new Date().getFullYear()} • Soporte Técnico de Infraestructura
                </p>
              </td>
            </tr>
          </table>
        </body>
        </html>
      `;

      // Configure transport
      const { smtpHost, smtpPort, smtpUser, smtpPass, smtpFrom } = getSmtpConfig("Módulo Alertas TI");

      let emailSentMode = "simulado";
      let logMessage = "Variables SMTP no configuradas. Correo simulado correctamente.";

      if (smtpHost && smtpUser && smtpPass) {
        try {
          const transporter = nodemailer.createTransport({
            host: smtpHost,
            port: smtpPort,
            secure: smtpPort === 465,
            auth: {
              user: smtpUser,
              pass: smtpPass,
            },
          });

          await transporter.sendMail({
            from: smtpFrom,
            to: emailRecipient,
            subject: `⚠️ Alerta Crítica de Activos TI: ${alerts.length} Notificación(es) Pendiente(s)`,
            text: `Se han detectado ${alerts.length} alertas activas de TI para la Fundación Carlos Slim.\n\nPor favor, ingresa al portal Web para evaluarlas.`,
            html: htmlBody,
          });

          emailSentMode = "real";
          logMessage = `Correo electrónico encolado y enviado con éxito a ${emailRecipient}.`;
        } catch (mailError: any) {
          console.error("Fallo al enviar correo SMTP real, guardando como simulado:", mailError);
          logMessage = `Fallo al enviar mediante SMTP real (${mailError.message}). Guardado como simulación exitosa.`;
        }
      }

      console.log(`[ALERTA DE EMAIL] Correo para: ${emailRecipient}. Alertas: ${alerts.length}. Detalle: ${logMessage}`);

      res.json({ 
        success: true, 
        recipient: emailRecipient, 
        mode: emailSentMode, 
        message: logMessage, 
        alertsProcessed: alerts.length 
      });

    } catch (error: any) {
      console.error("Error in notify route:", error);
      res.status(500).json({ error: "INTERNAL_ERROR", message: error.message });
    }
  });

  // API Route to dispatch invitation email
  app.post("/api/invite", userInviteRateLimiter, verifyAppCheck, authenticateUser, attachUserProfile, requireAdmin, async (req, res) => {
    const { email, role, appUrl: customAppUrl } = req.body;
    if (!email) {
      return res.status(400).json({ error: "Email is required" });
    }

    try {
      const cleanEmail = email.toLowerCase().trim();
      const appUrl = customAppUrl || req.get('origin') || req.get('referer') || "http://localhost:3000";
      const displayRole = role === 'Administrador' ? 'Administrador' : 'Consulta (Lectura)';
      
      // 1. Generate direct activation/password setup link via Firebase Admin SDK
      let inviteLink: string | null = null;
      try {
        const adminAuth = getFirebaseAdminAuth();

        // Ensure user exists in Firebase Auth so a valid activation/password reset link can be generated
        try {
          await adminAuth.getUserByEmail(cleanEmail);
        } catch (notFound) {
          try {
            await adminAuth.createUser({
              email: cleanEmail,
              emailVerified: true,
              displayName: cleanEmail.split('@')[0]
            });
            console.log(`[FIREBASE AUTH] Usuario ${cleanEmail} creado exitosamente para invitación.`);
          } catch (createErr: any) {
            console.warn("No se pudo crear usuario en Firebase Auth:", createErr.message);
          }
        }

        const authorizedDomain = 'https://inventario-de-equipo-fcs.firebaseapp.com';
        try {
          inviteLink = await adminAuth.generatePasswordResetLink(cleanEmail, {
            url: `${authorizedDomain}/?mode=resetPassword`,
            handleCodeInApp: true
          });
        } catch (e1: any) {
          console.warn("Error con actionCodeSettings en generatePasswordResetLink:", e1.message);
          try {
            inviteLink = await adminAuth.generatePasswordResetLink(cleanEmail);
          } catch (e2: any) {
            console.warn("Error en generatePasswordResetLink sin settings:", e2.message);
          }
        }
      } catch (adminErr: any) {
        console.warn("Could not generate invitation link via Admin SDK:", adminErr.message);
      }

      const finalAccessUrl = inviteLink || appUrl;

      const htmlBody = `
        <!DOCTYPE html>
        <html>
        <head>
          <meta charset="utf-8">
          <title>Invitación a la Plataforma - Fundación Carlos Slim</title>
        </head>
        <body style="background-color: #F8FAFC; padding: 20px; font-family: sans-serif; margin: 0;">
          <table align="center" border="0" cellpadding="0" cellspacing="0" width="600" style="background-color: #FFFFFF; border-radius: 16px; overflow: hidden; border: 1px solid #E2E8F0; box-shadow: 0 4px 6px -1px rgba(0,0,0,0.05);">
            <!-- Header -->
            <tr>
              <td style="background-color: #0F172A; padding: 32px 24px; text-align: left; border-bottom: 3px solid #3B82F6;">
                <div style="color: #3B82F6; font-weight: bold; font-size: 11px; letter-spacing: 1.5px; text-transform: uppercase; margin-bottom: 6px; font-family: sans-serif;">
                  FUNDACIÓN CARLOS SLIM
                </div>
                <h1 style="color: #FFFFFF; margin: 0; font-size: 22px; font-weight: 800; tracking: -0.5px; font-family: sans-serif;">
                  Invitación de Acceso a la Plataforma
                </h1>
                <p style="color: #94A3B8; font-size: 12px; margin: 6px 0 0 0; font-family: monospace;">
                  CONTROL DE INVENTARIO & SOPORTE TI
                </p>
              </td>
            </tr>
            
            <!-- Content -->
            <tr>
              <td style="padding: 24px;">
                <p style="font-size: 15px; color: #334155; line-height: 1.6; margin-top: 0; font-family: sans-serif;">
                  Hola,
                </p>
                <p style="font-size: 14px; color: #475569; line-height: 1.6; font-family: sans-serif;">
                  Has sido invitado por el administrador de la plataforma de la <strong>Fundación Carlos Slim</strong> para ingresar al sistema de <strong>Control de Inventario & Soporte TI</strong>.
                </p>
                
                <div style="background-color: #F1F5F9; border-radius: 12px; padding: 16px; margin: 24px 0; border: 1px solid #E2E8F0;">
                  <table width="100%" cellpadding="0" cellspacing="0">
                    <tr>
                      <td style="font-size: 13px; color: #64748B; padding-bottom: 8px; width: 140px;"><strong>Correo Invitado:</strong></td>
                      <td style="font-size: 13px; color: #1E293B; padding-bottom: 8px; font-family: monospace;">${cleanEmail}</td>
                    </tr>
                    <tr>
                      <td style="font-size: 13px; color: #64748B; width: 140px;"><strong>Rol Asignado:</strong></td>
                      <td style="font-size: 13px; color: #1E293B;">
                        <span style="background-color: #3B82F615; color: #3B82F6; padding: 2px 8px; border-radius: 9999px; font-size: 11px; font-weight: bold; border: 1px solid #3B82F630;">
                          ${displayRole}
                        </span>
                      </td>
                    </tr>
                  </table>
                </div>

                <p style="font-size: 14px; color: #475569; line-height: 1.6; font-family: sans-serif;">
                  Para registrarte o configurar tu contraseña de acceso, haz clic en el siguiente botón:
                </p>

                <div style="text-align: center; margin: 28px 0;">
                  <a href="${finalAccessUrl}" style="background-color: #3B82F6; color: #FFFFFF; padding: 12px 28px; border-radius: 10px; font-size: 14px; font-weight: bold; text-decoration: none; display: inline-block; box-shadow: 0 4px 6px -1px rgba(59, 130, 246, 0.3);">
                    Acceder a la Plataforma
                  </a>
                </div>

                <p style="font-size: 11px; color: #64748B; word-break: break-all; font-family: monospace; background-color: #F1F5F9; padding: 10px; border-radius: 6px;">
                  Enlace directo: ${finalAccessUrl}
                </p>

                <p style="font-size: 12px; color: #64748B; line-height: 1.5; font-family: sans-serif; border-top: 1px dashed #E2E8F0; padding-top: 16px; margin-top: 24px;">
                  *Nota: Asegúrate de ingresar usando la misma dirección de correo (<code>${cleanEmail}</code>) que recibió esta invitación.*
                </p>
              </td>
            </tr>
            
            <!-- Footer -->
            <tr>
              <td style="background-color: #F1F5F9; padding: 24px; text-align: center; border-top: 1px solid #E2E8F0;">
                <p style="font-size: 11px; color: #64748B; margin: 0; line-height: 1.5; font-family: sans-serif;">
                  Este correo fue enviado de manera automática por el Sistema de Control de Activos.<br>
                  Fundación Carlos Slim &copy; ${new Date().getFullYear()} • Soporte Técnico de Infraestructura
                </p>
              </td>
            </tr>
          </table>
        </body>
        </html>
      `;

      const { smtpHost, smtpPort, smtpUser, smtpPass, smtpFrom } = getSmtpConfig("Control Inventario TI");

      let emailSentMode = "simulado";
      let logMessage = "Enlace generado. Puedes compartirlo directamente con el usuario.";

      if (smtpHost && smtpUser && smtpPass) {
        try {
          const transporter = nodemailer.createTransport({
            host: smtpHost,
            port: smtpPort,
            secure: smtpPort === 465,
            auth: {
              user: smtpUser,
              pass: smtpPass,
            },
            tls: {
              rejectUnauthorized: true
            }
          });

          const mailResult = await transporter.sendMail({
            from: smtpFrom,
            replyTo: smtpUser,
            to: cleanEmail,
            subject: `Invitación de Acceso a la Plataforma TI - Fundación Carlos Slim`,
            text: `Has sido invitado a la plataforma de Control de Inventario y Soporte TI de la Fundación Carlos Slim como ${displayRole}.\n\nPor favor, ingresa al portal para configurar tu acceso: ${finalAccessUrl}`,
            html: htmlBody,
          });

          emailSentMode = "real";
          logMessage = `Correo electrónico de invitación enviado con éxito a ${cleanEmail}. ID: ${mailResult.messageId}`;
          console.log(`[SMTP EXITOSO] Invitación enviada a ${cleanEmail}. MessageId: ${mailResult.messageId}`);
        } catch (mailError: any) {
          console.error("Fallo al enviar correo de invitación vía SMTP:", mailError);
          logMessage = `Servidor SMTP no disponible (${mailError.message}). Puedes copiar el enlace de invitación directa.`;
        }
      }

      console.log(`[INVITACION DE EMAIL] Correo para: ${cleanEmail}. Rol: ${role}. Modo: ${emailSentMode}. Link: ${finalAccessUrl}`);

      res.json({ 
        success: true, 
        recipient: cleanEmail, 
        mode: emailSentMode, 
        inviteLink: finalAccessUrl,
        message: logMessage 
      });

    } catch (error: any) {
      console.error("Error in invite route:", error);
      res.status(500).json({ error: "INTERNAL_ERROR", message: error.message });
    }
  });

  // Endpoint administrativo para forzar verificación de garantías y pólizas por vencer
  app.post("/api/admin/trigger-expiration-check", verifyAppCheck, authenticateUser, attachUserProfile, requireAdmin, async (req, res) => {
    try {
      await checkAndSendExpirationNotifications();
      return res.json({ success: true, message: "Verificación de garantías y pólizas ejecutada con éxito." });
    } catch (err: any) {
      console.error("Error triggering expiration check:", err);
      return res.status(500).json({ error: "INTERNAL_ERROR", message: err.message });
    }
  });

  // Background check for warranties and policies expiration (3 months, 2 months, 1 month)
  async function checkAndSendExpirationNotifications() {
    try {
      const db = getFirebaseAdminDb();
      let equiposSnapshot;
      try {
        equiposSnapshot = await db.collection("equipos").get();
      } catch (err: any) {
        console.warn("Equipos collection not found or accessible yet:", err.message);
        return;
      }
      if (!equiposSnapshot || equiposSnapshot.empty) return;

      let adminEmails: string[] = ["ejmora@fundacioncarlosslim.org", "desarrollo@desarrollofcs.mx"];
      try {
        const usuariosSnap = await db.collection("usuarios").get();
        const foundEmails: string[] = [];
        usuariosSnap.forEach(doc => {
          const u = doc.data();
          if (u.correo && u.rol === 'Administrador' && u.estado === 'activo') {
            foundEmails.push(u.correo.toLowerCase());
          }
        });
        if (foundEmails.length > 0) {
          adminEmails = Array.from(new Set([...adminEmails, ...foundEmails]));
        }
      } catch (e) {
        console.warn("Could not query usuarios collection for admin emails:", e);
      }

      const { smtpHost, smtpPort, smtpUser, smtpPass, smtpFrom } = getSmtpConfig("Control Inventario TI");
      const smtpDiag = validateSmtpEnvironment(true);
      let transporter: any = null;
      if (smtpDiag.isValid && smtpHost && smtpUser && smtpPass) {
        transporter = nodemailer.createTransport({
          host: smtpHost,
          port: smtpPort,
          secure: smtpPort === 465,
          auth: { user: smtpUser, pass: smtpPass },
          tls: { rejectUnauthorized: true }
        });
      }

      const now = new Date();

      for (const docSnap of equiposSnapshot.docs) {
        const eqId = docSnap.id;
        const data = docSnap.data();
        const updates: any = {};
        const serial = data.numeroSerie || data.serie || eqId;
        const modelo = data.modelo || data.tipoEquipo || 'Equipo Tecnológico';
        const area = data.area || 'Sin área';

        // 1. Check Warranty (Garantía)
        if (data.fechaVencimientoGarantia) {
          const expDate = new Date(data.fechaVencimientoGarantia);
          if (!isNaN(expDate.getTime())) {
            const diffDays = Math.ceil((expDate.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));

            // 3 months (~90 days, window 85 to 95)
            if (diffDays >= 85 && diffDays <= 95 && !data.garantiaNotif3Meses) {
              updates.garantiaNotif3Meses = true;
              await sendExpirationEmail(transporter, smtpFrom, adminEmails, {
                type: 'Garantía',
                period: '3 meses (90 días)',
                serial,
                modelo,
                area,
                expDate: data.fechaVencimientoGarantia,
                daysLeft: diffDays
              });
              await createSystemAlert(db, {
                tipoAlerta: 'Vencimiento de Garantía (3 Meses)',
                mensaje: `La garantía del equipo ${modelo} (Serie: ${serial}, Área: ${area}) vencerá en aproximadamente 3 meses (${data.fechaVencimientoGarantia}).`,
                severidad: 'media',
                equipoId: eqId
              });
            }
            // 2 months (~60 days, window 55 to 65)
            else if (diffDays >= 55 && diffDays <= 65 && !data.garantiaNotif2Meses) {
              updates.garantiaNotif2Meses = true;
              await sendExpirationEmail(transporter, smtpFrom, adminEmails, {
                type: 'Garantía',
                period: '2 meses (60 días)',
                serial,
                modelo,
                area,
                expDate: data.fechaVencimientoGarantia,
                daysLeft: diffDays
              });
              await createSystemAlert(db, {
                tipoAlerta: 'Vencimiento de Garantía (2 Meses)',
                mensaje: `La garantía del equipo ${modelo} (Serie: ${serial}, Área: ${area}) vencerá en aproximadamente 2 meses (${data.fechaVencimientoGarantia}).`,
                severidad: 'alta',
                equipoId: eqId
              });
            }
            // 1 month (~30 days, window 25 to 35)
            else if (diffDays >= 25 && diffDays <= 35 && !data.garantiaNotif1Mes) {
              updates.garantiaNotif1Mes = true;
              await sendExpirationEmail(transporter, smtpFrom, adminEmails, {
                type: 'Garantía',
                period: '1 mes (30 días) - URGENTE',
                serial,
                modelo,
                area,
                expDate: data.fechaVencimientoGarantia,
                daysLeft: diffDays
              });
              await createSystemAlert(db, {
                tipoAlerta: 'Urgente: Vencimiento de Garantía (1 Mes)',
                mensaje: `La garantía del equipo ${modelo} (Serie: ${serial}, Área: ${area}) vencerá en 1 mes (${data.fechaVencimientoGarantia}). Se requiere atención inmediata.`,
                severidad: 'urgente',
                equipoId: eqId
              });
            }
          }
        }

        // 2. Check Policy (Póliza)
        const polFin = data.vigenciaPolizaFin || data.fechaVencimientoPoliza;
        if (polFin) {
          const expDate = new Date(polFin);
          if (!isNaN(expDate.getTime())) {
            const diffDays = Math.ceil((expDate.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
            const numPoliza = data.numeroPoliza || 'Sin número';

            // 3 months (~90 days, window 85 to 95)
            if (diffDays >= 85 && diffDays <= 95 && !data.polizaNotif3Meses) {
              updates.polizaNotif3Meses = true;
              await sendExpirationEmail(transporter, smtpFrom, adminEmails, {
                type: 'Póliza de Seguro',
                period: '3 meses (90 días)',
                serial,
                modelo,
                area,
                expDate: polFin,
                daysLeft: diffDays,
                policyNumber: numPoliza
              });
              await createSystemAlert(db, {
                tipoAlerta: 'Vencimiento de Póliza (3 Meses)',
                mensaje: `La póliza ${numPoliza} del equipo ${modelo} (Serie: ${serial}) vencerá en aproximadamente 3 meses (${polFin}).`,
                severidad: 'media',
                equipoId: eqId
              });
            }
            // 2 months (~60 days, window 55 to 65)
            else if (diffDays >= 55 && diffDays <= 65 && !data.polizaNotif2Meses) {
              updates.polizaNotif2Meses = true;
              await sendExpirationEmail(transporter, smtpFrom, adminEmails, {
                type: 'Póliza de Seguro',
                period: '2 meses (60 días)',
                serial,
                modelo,
                area,
                expDate: polFin,
                daysLeft: diffDays,
                policyNumber: numPoliza
              });
              await createSystemAlert(db, {
                tipoAlerta: 'Vencimiento de Póliza (2 Meses)',
                mensaje: `La póliza ${numPoliza} del equipo ${modelo} (Serie: ${serial}) vencerá en aproximadamente 2 meses (${polFin}).`,
                severidad: 'alta',
                equipoId: eqId
              });
            }
            // 1 month (~30 days, window 25 to 35)
            else if (diffDays >= 25 && diffDays <= 35 && !data.polizaNotif1Mes) {
              updates.polizaNotif1Mes = true;
              await sendExpirationEmail(transporter, smtpFrom, adminEmails, {
                type: 'Póliza de Seguro',
                period: '1 mes (30 días) - URGENTE',
                serial,
                modelo,
                area,
                expDate: polFin,
                daysLeft: diffDays,
                policyNumber: numPoliza
              });
              await createSystemAlert(db, {
                tipoAlerta: 'Urgente: Vencimiento de Póliza (1 Mes)',
                mensaje: `La póliza ${numPoliza} del equipo ${modelo} (Serie: ${serial}) vencerá en 1 mes (${polFin}). Se requiere renovación urgente.`,
                severidad: 'urgente',
                equipoId: eqId
              });
            }
          }
        }

        if (Object.keys(updates).length > 0) {
          await docSnap.ref.update(updates);
        }
      }
    } catch (err) {
      console.error("Error in checkAndSendExpirationNotifications:", err);
    }
  }

  async function createSystemAlert(db: AdminFirestore, alertData: { tipoAlerta: string; mensaje: string; severidad: string; equipoId: string }) {
    try {
      await db.collection("alertas").add({
        ...alertData,
        estado: 'Pendiente',
        fechaCreacion: new Date().toISOString(),
        leida: false
      });
    } catch (e) {
      console.error("Failed to create system alert:", e);
    }
  }

  async function sendExpirationEmail(transporter: any, smtpFrom: string, adminEmails: string[], details: {
    type: string;
    period: string;
    serial: string;
    modelo: string;
    area: string;
    expDate: string;
    daysLeft: number;
    policyNumber?: string;
  }) {
    const subject = `⚠️ Notificación de Vencimiento de ${details.type} (${details.period}) - ${details.modelo}`;
    const html = `
      <div style="font-family: sans-serif; padding: 24px; background-color: #f8fafc; color: #0f172a; max-width: 600px; margin: 0 auto; border-radius: 12px; border: 1px solid #e2e8f0;">
        <h2 style="color: #2563eb; margin-top: 0;">Aviso de Vencimiento de ${details.type}</h2>
        <p style="font-size: 15px; color: #334155;">El sistema de control de inventario ha detectado que una <strong>${details.type.toLowerCase()}</strong> está próxima a vencer (${details.period}).</p>
        
        <div style="background-color: #ffffff; padding: 16px; border-radius: 8px; border: 1px solid #cbd5e1; margin: 20px 0;">
          <p style="margin: 6px 0;"><strong>Equipo / Modelo:</strong> ${details.modelo}</p>
          <p style="margin: 6px 0;"><strong>Número de Serie:</strong> ${details.serial}</p>
          <p style="margin: 6px 0;"><strong>Área Asignada:</strong> ${details.area}</p>
          ${details.policyNumber ? `<p style="margin: 6px 0;"><strong>Número de Póliza:</strong> ${details.policyNumber}</p>` : ''}
          <p style="margin: 6px 0;"><strong>Fecha de Vencimiento:</strong> <span style="color: #dc2626; font-weight: bold;">${details.expDate}</span></p>
          <p style="margin: 6px 0;"><strong>Días Restantes Estimados:</strong> ${details.daysLeft} days</p>
        </div>

        <p style="font-size: 14px; color: #475569;">Por favor, gestione la renovación o actualización correspondiente a través de la plataforma de Infraestructura TI.</p>
        
        <p style="font-size: 11px; color: #64748b; margin-top: 24px; border-top: 1px dashed #cbd5e1; padding-top: 12px;">
          Fundación Carlos Slim • Sistema Automatizado de Monitoreo de Garantías y Pólizas
        </p>
      </div>
    `;

    for (const email of adminEmails) {
      if (!email) continue;
      try {
        if (transporter) {
          await transporter.sendMail({
            from: smtpFrom,
            to: email,
            subject,
            html
          });
          console.log(`[EXPIRATION EMAIL] Enviado correo de ${details.type} (${details.period}) a ${maskEmail(email)}`);
        } else {
          console.log(`[SIMULACIÓN EXPIRATION EMAIL] Para ${email}: ${subject} | Serie: ${details.serial}, Vence: ${details.expDate}`);
        }
      } catch (e) {
        console.error(`Error enviando correo de expiración a ${email}:`, e);
      }
    }
  }

  // Schedule background check on startup and every 24 hours.
  // Un error aquí (Firestore sin conexión, cuota, permisos) solo se registra:
  // sin el .catch, la promesa rechazada tumbaba todo el servidor.
  const runExpirationCheckSafely = () => {
    checkAndSendExpirationNotifications().catch((err: any) => {
      console.error("[VENCIMIENTOS] La revisión automática falló; se reintentará en el siguiente ciclo:", err?.message || err);
    });
  };
  setTimeout(runExpirationCheckSafely, 10000);
  setInterval(runExpirationCheckSafely, 24 * 60 * 60 * 1000);

  // Vite middleware for development

  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();

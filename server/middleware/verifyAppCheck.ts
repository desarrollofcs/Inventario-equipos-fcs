import type { Request, Response, NextFunction } from "express";
import type { AppCheck as AdminAppCheck, DecodedAppCheckToken } from "firebase-admin/app-check";

/**
 * =========================================================================
 * MEJORA DE SEGURIDAD #12: MIDDLEWARE CENTRALIZADO DE FIREBASE APP CHECK
 * =========================================================================
 * 
 * Valida que las peticiones entrantes provengan de una instancia legítima
 * de la aplicación web atestiguada por reCAPTCHA Enterprise / Firebase App Check.
 * 
 * Soporta modo 'MONITORING' (por defecto durante fase de despliegue) y 
 * modo 'ENFORCEMENT' (bloqueo estricto cuando se activa en producción).
 */

export interface AppCheckState {
  valid: boolean;
  status: "VALID" | "MISSING" | "INVALID" | "EXPIRED" | "SKIPPED";
  appId?: string;
  token?: DecodedAppCheckToken;
  error?: string;
}

declare global {
  namespace Express {
    interface Request {
      appCheck?: AppCheckState;
    }
  }
}

export interface VerifyAppCheckOptions {
  enforce?: boolean;
  consumeLimitedUseToken?: boolean;
}

export function createVerifyAppCheckMiddleware(
  getAdminAppCheck: () => AdminAppCheck,
  defaultOptions: VerifyAppCheckOptions = {}
) {
  return async (req: Request, res: Response, next: NextFunction) => {
    // Modo de ejecución: configurado por variable de entorno o por opción de ruta
    const envEnforce = process.env.APP_CHECK_ENFORCEMENT === "true";
    const isEnforced = defaultOptions.enforce !== undefined ? defaultOptions.enforce : envEnforce;

    // Extraer token del header estándar oficial de Firebase App Check
    const appCheckToken = (req.header("X-Firebase-AppCheck") || req.headers["x-firebase-appcheck"]) as string | undefined;

    if (!appCheckToken) {
      req.appCheck = {
        valid: false,
        status: "MISSING",
        error: "App Check token missing"
      };

      if (isEnforced) {
        // En modo Enforcement, rechazar inmediatamente
        return res.status(401).json({
          error: "UNAUTHORIZED_APP",
          message: "Acceso denegado: Se requiere atestación válida de la aplicación (App Check)."
        });
      }

      // En modo Monitoring, registrar métrica sin bloquear
      console.debug(`[APP_CHECK_MONITOR] Missing token on ${req.method} ${req.path}`);
      return next();
    }

    try {
      const appCheck = getAdminAppCheck();
      const verifyResponse = await appCheck.verifyToken(appCheckToken, {
        consume: defaultOptions.consumeLimitedUseToken || false
      });

      req.appCheck = {
        valid: true,
        status: "VALID",
        appId: verifyResponse.appId,
        token: verifyResponse.token
      };

      return next();
    } catch (err: any) {
      const errorCode = err?.code || "app-check/unknown-error";
      const isExpired = errorCode === "app-check/token-expired" || err?.message?.includes("expired");

      req.appCheck = {
        valid: false,
        status: isExpired ? "EXPIRED" : "INVALID",
        error: errorCode
      };

      if (isEnforced) {
        return res.status(401).json({
          error: "INVALID_APP_ATTESTATION",
          message: isExpired
            ? "El token de validación de la aplicación ha expirado. Por favor recarga la aplicación."
            : "Atestación de aplicación inválida o no reconocida."
        });
      }

      // En modo Monitoring, loguear para análisis de métricas
      console.warn(`[APP_CHECK_MONITOR] Token validation failed on ${req.method} ${req.path}: ${errorCode}`);
      return next();
    }
  };
}

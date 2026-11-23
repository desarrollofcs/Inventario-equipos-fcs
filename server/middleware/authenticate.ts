import { Request, Response, NextFunction } from "express";
import { Auth as AdminAuth } from "firebase-admin/auth";
import { isTwoFactorClaimFresh } from "../services/twoFactorService";

export interface AuthenticatedUser {
  uid: string;
  email?: string;
  role?: string;
  emailVerified?: boolean;
  twoFactorVerified?: boolean;
  twoFactorVerifiedAt?: number;
  /** Momento (segundos epoch) en que el usuario inició esta sesión con su contraseña. */
  authTime?: number;
  mfaVerified?: boolean;
}


declare global {
  namespace Express {
    interface Request {
      user?: AuthenticatedUser;
    }
  }
}

/**
 * Enterprise Authentication Middleware for Express / Cloud Run
 * 
 * Enforces Firebase Authentication by verifying ID Tokens via Firebase Admin SDK.
 * 
 * Rules:
 * 1. Checks for Authorization: Bearer <ID_TOKEN>
 * 2. Verifies cryptographic signature, expiration, and project ID using Admin Auth
 * 3. Injects sanitized AuthenticatedUser (uid, email, role, twoFactorVerified) into req.user
 * 4. Rejects missing, invalid, or expired tokens with HTTP 401 Unauthorized
 * 5. NEVER trusts client-supplied uid, email, or role in request body
 */
export function createAuthenticateMiddleware(getAdminAuth: () => AdminAuth) {
  async function authenticateUser(req: Request, res: Response, next: NextFunction) {
    // 1. Prohibir estrictamente el envío de tokens por query string o URL parameters (Regla #25 & #26)
    const forbiddenQueryParams = ["token", "idToken", "access_token", "authToken", "session", "sessionId"];
    for (const param of forbiddenQueryParams) {
      if (req.query && req.query[param]) {
        return res.status(400).json({
          error: "TOKEN_IN_QUERY_FORBIDDEN",
          message: `Por motivos de seguridad, los tokens de autenticación no deben enviarse en la URL (query parameter '${param}'). Utilice el encabezado HTTP 'Authorization: Bearer <token>'.`
        });
      }
    }

    // 2. Verificar encabezado Authorization: Bearer
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      return res.status(401).json({
        error: "AUTHENTICATION_REQUIRED",
        message: "Se requiere un token de autenticación válido (Authorization: Bearer <token>)."
      });
    }

    const idToken = authHeader.substring(7).trim();

    if (!idToken) {
      return res.status(401).json({
        error: "INVALID_TOKEN_FORMAT",
        message: "El formato del token de autorización es inválido."
      });
    }

    try {
      const adminAuth = getAdminAuth();
      const decodedToken = await adminAuth.verifyIdToken(idToken);

      req.user = {
        uid: decodedToken.uid,
        email: decodedToken.email,
        role: (decodedToken.role as string) || (decodedToken.rol as string) || undefined,
        emailVerified: decodedToken.email_verified,
        twoFactorVerified: Boolean(decodedToken.twoFactorVerified),
        twoFactorVerifiedAt: typeof decodedToken.twoFactorVerifiedAt === "number" ? decodedToken.twoFactorVerifiedAt : undefined,
        authTime: typeof decodedToken.auth_time === "number" ? decodedToken.auth_time : undefined
      };

      next();
    } catch (error: any) {
      // Avoid logging full tokens or raw cryptographic data
      console.warn(`[AUTH] Verificación de token fallida en ${req.method} ${req.path}:`, error.code || error.message);

      return res.status(401).json({
        error: "INVALID_OR_EXPIRED_TOKEN",
        message: "El token de autenticación es inválido o ha expirado. Por favor, renueva la sesión."
      });
    }
  }

  /**
   * Intenta autenticar al usuario si el encabezado Authorization está presente, pero no bloquea si falta.
   */
  async function optionalAuthenticateUser(req: Request, res: Response, next: NextFunction) {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      return next();
    }

    const idToken = authHeader.substring(7).trim();
    if (!idToken) {
      return next();
    }

    try {
      const adminAuth = getAdminAuth();
      const decodedToken = await adminAuth.verifyIdToken(idToken);
      req.user = {
        uid: decodedToken.uid,
        email: decodedToken.email,
        role: (decodedToken.role as string) || (decodedToken.rol as string) || undefined,
        emailVerified: decodedToken.email_verified,
        twoFactorVerified: Boolean(decodedToken.twoFactorVerified),
        twoFactorVerifiedAt: typeof decodedToken.twoFactorVerifiedAt === "number" ? decodedToken.twoFactorVerifiedAt : undefined,
        authTime: typeof decodedToken.auth_time === "number" ? decodedToken.auth_time : undefined
      };
    } catch (err: any) {
      console.debug("[AUTH] Token opcional no válido:", err.message);
    }

    next();
  }

  /**
   * Exige que el usuario haya completado satisfactoriamente el segundo factor (2FA)
   */
  function requireTwoFactor(req: Request, res: Response, next: NextFunction) {
    if (!req.user) {
      return res.status(401).json({
        error: "AUTHENTICATION_REQUIRED",
        message: "Se requiere autenticación previa."
      });
    }

    if (!isTwoFactorClaimFresh(req.user)) {
      return res.status(403).json({
        error: "TWO_FACTOR_REQUIRED",
        message: "Esta acción requiere validación del segundo factor de autenticación (2FA)."
      });
    }

    next();
  }

  return {
    authenticateUser,
    optionalAuthenticateUser,
    requireTwoFactor
  };
}

export function createRequireMfaMiddleware(getDb?: any) {
  return async function requireMfaMiddleware(req: Request, res: Response, next: NextFunction) {
    if (!req.user) {
      return res.status(401).json({
        error: "AUTHENTICATION_REQUIRED",
        message: "Se requiere autenticación previa."
      });
    }

    const hasMfaClaim = req.user.twoFactorVerified === true || req.user.mfaVerified === true;
    const mfaHeader = req.headers["x-mfa-session"] as string;

    if (!hasMfaClaim && !mfaHeader) {
      return res.status(403).json({
        error: "MFA_REQUIRED",
        message: "Esta acción requiere validación del segundo factor de autenticación (2FA)."
      });
    }

    if (mfaHeader && getDb) {
      try {
        const db = getDb();
        const snap = await db.collection("_mfa_sessions").doc(mfaHeader).get();
        if (!snap.exists) {
          return res.status(403).json({ error: "MFA_SESSION_EXPIRED", message: "Sesión MFA no encontrada." });
        }
        const data = snap.data();
        if (data?.revoked === true) {
          return res.status(403).json({ error: "MFA_SESSION_REVOKED", message: "Sesión MFA revocada." });
        }
        if (Number(data?.expiresAt) <= Date.now()) {
          return res.status(403).json({ error: "MFA_SESSION_EXPIRED", message: "Sesión MFA expirada." });
        }
        if (data?.uid !== req.user.uid) {
          return res.status(403).json({ error: "MFA_SESSION_INVALID_USER", message: "Sesión MFA no corresponde al usuario." });
        }
      } catch (err: any) {
        return res.status(403).json({ error: "MFA_SESSION_ERROR", message: err.message });
      }
    }

    next();
  };
}



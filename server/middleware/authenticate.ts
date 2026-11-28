import { Request, Response, NextFunction } from "express";
import { Auth as AdminAuth } from "firebase-admin/auth";

export interface AuthenticatedUser {
  uid: string;
  email?: string;
  role?: string;
  emailVerified?: boolean;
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
 * 3. Injects sanitized AuthenticatedUser (uid, email, role) into req.user
 * 4. Rejects missing, invalid, or expired tokens with HTTP 401 Unauthorized
 * 5. NEVER trusts client-supplied uid, email, or role in request body
 */
export function createAuthenticateMiddleware(getAdminAuth: () => AdminAuth) {
  async function authenticateUser(req: Request, res: Response, next: NextFunction) {
    const forbiddenQueryParams = ["token", "idToken", "access_token", "authToken", "session", "sessionId"];
    for (const param of forbiddenQueryParams) {
      if (req.query && req.query[param]) {
        return res.status(400).json({
          error: "TOKEN_IN_QUERY_FORBIDDEN",
          message: `Por motivos de seguridad, los tokens de autenticación no deben enviarse en la URL (query parameter '${param}'). Utilice el encabezado HTTP 'Authorization: Bearer <token>'.`
        });
      }
    }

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
        emailVerified: decodedToken.email_verified
      };

      next();
    } catch (error: any) {
      console.warn(`[AUTH] Verificación de token fallida en ${req.method} ${req.path}:`, error.code || error.message);

      return res.status(401).json({
        error: "INVALID_OR_EXPIRED_TOKEN",
        message: "El token de autenticación es inválido o ha expirado. Por favor, renueva la sesión."
      });
    }
  }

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
        emailVerified: decodedToken.email_verified
      };
    } catch (err: any) {
      console.debug("[AUTH] Token opcional no válido:", err.message);
    }

    next();
  }

  return {
    authenticateUser,
    optionalAuthenticateUser
  };
}

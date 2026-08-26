import { Request, Response, NextFunction } from "express";
import { Firestore as AdminFirestore } from "firebase-admin/firestore";

export interface UserProfileScope {
  id: string;
  uid: string;
  correo: string;
  nombreCompleto: string;
  rol: "Administrador" | "Soporte TI" | "Consulta" | string;
  estado: "activo" | "inactivo" | string;
  area?: string;
  puesto?: string;
  fotoPerfil?: string;
  isAdmin: boolean;
  isSupport: boolean;
  isConsulta: boolean;
}

declare global {
  namespace Express {
    interface Request {
      userProfile?: UserProfileScope;
    }
  }
}

const ROOT_ADMIN_EMAILS = [
  "ejmora@fundacioncarlosslim.org",
  "desarrollo@desarrollofcs.mx"
];

/**
 * Resolves full user profile and authorized scope from Firestore `/usuarios/{uid}`
 */
export async function resolveUserProfile(
  getAdminDb: () => AdminFirestore,
  uid: string,
  email?: string
): Promise<UserProfileScope> {
  const cleanEmail = (email || "").toLowerCase().trim();
  const isRootAdmin = ROOT_ADMIN_EMAILS.includes(cleanEmail);

  let profileData: any = {
    id: uid,
    uid,
    correo: cleanEmail,
    nombreCompleto: isRootAdmin ? "Administrador de Sistema" : "Usuario",
    rol: isRootAdmin ? "Administrador" : "Consulta",
    estado: "activo",
    area: "",
    puesto: ""
  };

  try {
    const db = getAdminDb();
    const docSnap = await db.collection("usuarios").doc(uid).get();

    if (docSnap.exists) {
      const data = docSnap.data() || {};
      profileData = {
        ...profileData,
        ...data,
        id: docSnap.id,
        uid: docSnap.id,
        correo: data.correo || cleanEmail,
      };
    }
  } catch (err: any) {
    console.warn(`[AUTHZ] No se pudo leer perfil Firestore para UID ${uid}:`, err.message);
  }

  // Force Root Admins to always have active Administrador profile
  if (isRootAdmin) {
    profileData.rol = "Administrador";
    profileData.estado = "activo";
  }

  const roleLower = String(profileData.rol || "").toLowerCase();
  const isAdmin = isRootAdmin || roleLower === "administrador" || roleLower === "admin";
  const isSupport = isAdmin || roleLower === "soporte ti" || roleLower === "soporte" || roleLower === "colaborador";
  const isConsulta = !isAdmin && !isSupport;

  return {
    ...profileData,
    isAdmin,
    isSupport,
    isConsulta
  };
}

/**
 * Middleware factory for Role and Scope Authorization
 */
export function createAuthorizeMiddleware(getAdminDb: () => AdminFirestore) {
  /**
   * Resolves the user's profile and attaches it to `req.userProfile`.
   * Rejects deactivated accounts with HTTP 403.
   */
  async function attachUserProfile(req: Request, res: Response, next: NextFunction) {
    if (!req.user || !req.user.uid) {
      return res.status(401).json({
        error: "AUTHENTICATION_REQUIRED",
        message: "No se ha autenticado un usuario válido."
      });
    }

    try {
      const profile = await resolveUserProfile(getAdminDb, req.user.uid, req.user.email);

      if (profile.estado === "inactivo" && !profile.isAdmin) {
        return res.status(403).json({
          error: "ACCOUNT_INACTIVE",
          message: "Esta cuenta de usuario ha sido desactivada por el Administrador."
        });
      }

      req.userProfile = profile;
      next();
    } catch (error: any) {
      console.error("[AUTHZ] Error resolviendo perfil de usuario:", error);
      return res.status(500).json({
        error: "AUTHORIZATION_ERROR",
        message: "Error interno al verificar permisos de usuario."
      });
    }
  }

  /**
   * Enforces that the authenticated user has Administrador role
   */
  function requireAdmin(req: Request, res: Response, next: NextFunction) {
    if (!req.userProfile) {
      return res.status(401).json({ error: "AUTHENTICATION_REQUIRED" });
    }

    if (!req.userProfile.isAdmin) {
      return res.status(403).json({
        error: "FORBIDDEN",
        message: "Esta acción requiere privilegios de Administrador."
      });
    }

    next();
  }

  /**
   * Enforces that the authenticated user has at least Soporte TI (Colaborador) or Administrador role
   */
  function requireSupportOrAdmin(req: Request, res: Response, next: NextFunction) {
    if (!req.userProfile) {
      return res.status(401).json({ error: "AUTHENTICATION_REQUIRED" });
    }

    if (!req.userProfile.isSupport) {
      return res.status(403).json({
        error: "FORBIDDEN",
        message: "Esta acción requiere rol de Soporte TI o Administrador."
      });
    }

    next();
  }

  /**
   * Enforces that the user is NOT in read-only mode (Consulta / Lector)
   */
  function requireWritable(req: Request, res: Response, next: NextFunction) {
    if (!req.userProfile) {
      return res.status(401).json({ error: "AUTHENTICATION_REQUIRED" });
    }

    if (req.userProfile.isConsulta) {
      return res.status(403).json({
        error: "READ_ONLY_ACCESS",
        message: "Los usuarios con rol Consulta tienen acceso estrictamente de solo lectura."
      });
    }

    next();
  }

  /**
   * Scope verification for equipment resource access (IDOR / BOLA Prevention)
   */
  function authorizeEquipoScope(req: Request, res: Response, next: NextFunction) {
    if (!req.userProfile) {
      return res.status(401).json({ error: "AUTHENTICATION_REQUIRED" });
    }

    const { equipo } = req.body;
    if (!equipo) {
      return next();
    }

    // Administrators have unrestricted global scope
    if (req.userProfile.isAdmin) {
      return next();
    }

    // Scope check: If non-admin user has a designated area, verify if equipment matches or is unassigned
    const userArea = (req.userProfile.area || "").trim().toLowerCase();
    const equipoArea = (equipo.area || "").trim().toLowerCase();
    const assignedUserId = equipo.usuarioAsignadoId || "";

    // If user is Soporte TI, they can access equipment in their area or global operational inventory
    if (req.userProfile.isSupport) {
      return next();
    }

    // If user is Consulta, they can only view equipment in their area or assigned to them
    if (req.userProfile.isConsulta) {
      const isAssignedToUser = assignedUserId === req.userProfile.uid || assignedUserId === req.userProfile.id;
      const isSameArea = userArea && equipoArea && userArea === equipoArea;

      if (!isAssignedToUser && !isSameArea && userArea !== "") {
        return res.status(403).json({
          error: "SCOPE_UNAUTHORIZED",
          message: "No tienes autorización para acceder a los datos de este equipo fuera de tu alcance."
        });
      }
    }

    next();
  }

  return {
    attachUserProfile,
    requireAdmin,
    requireSupportOrAdmin,
    requireWritable,
    authorizeEquipoScope
  };
}

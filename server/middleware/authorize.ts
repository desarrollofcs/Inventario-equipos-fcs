import { Request, Response, NextFunction } from "express";
import { Firestore as AdminFirestore } from "firebase-admin/firestore";

export interface UserProfileScope {
  id: string;
  uid: string;
  correo: string;
  nombreCompleto: string;
  rol: "Administrador" | "Soporte TI" | "Consulta" | string;
  estado: "activo" | "inactivo" | "pendiente_aprobacion" | string;
  area?: string;
  puesto?: string;
  fotoPerfil?: string;
  isAdmin: boolean;
  isSupport: boolean;
  isConsulta: boolean;
  exists: boolean;
}

declare global {
  namespace Express {
    interface Request {
      userProfile?: UserProfileScope;
    }
  }
}

/**
 * Resolves full user profile and authorized scope strictly from Firestore `/usuarios/{uid}`
 * and cryptographically verified claims.
 * 
 * Security rules:
 * 1. NEVER defaults to "activo" if document is missing or on database error (Fail-Closed).
 * 2. Rejects authorization if document does not exist.
 * 3. Does NOT elevate to Administrador simply based on unverified email strings.
 * 4. Strictly checks claims and verified Firestore role.
 */
export async function resolveUserProfile(
  getAdminDb: () => AdminFirestore,
  uid: string,
  email?: string,
  tokenRole?: string,
  emailVerified?: boolean
): Promise<UserProfileScope> {
  const cleanEmail = (email || "").toLowerCase().trim();
  const db = getAdminDb();

  // Read actual profile document from Firestore
  let docSnap = await db.collection("usuarios").doc(uid).get();

  // Perfiles creados antes del inicio de sesión con Firebase tienen un ID propio.
  // Se ligan a la cuenta mediante /cuentas/{uid} sin cambiar su ID (las asignaciones lo usan).
  if (!docSnap.exists) {
    const linkedId = await resolveLinkedProfileId(db, uid, cleanEmail, emailVerified === true);
    if (linkedId) {
      docSnap = await db.collection("usuarios").doc(linkedId).get();
    }
  }

  if (!docSnap.exists) {
    return {
      id: uid,
      uid,
      correo: cleanEmail,
      nombreCompleto: "",
      rol: "Consulta",
      estado: "inactivo",
      area: "",
      puesto: "",
      isAdmin: false,
      isSupport: false,
      isConsulta: true,
      exists: false
    };
  }

  const data = docSnap.data() || {};
  const storedRol = String(data.rol || tokenRole || "Consulta").trim();
  const storedEstado = String(data.estado || "inactivo").trim().toLowerCase();

  const roleLower = storedRol.toLowerCase();
  const claimRoleLower = String(tokenRole || "").toLowerCase();

  const isAdmin = roleLower === "administrador" || roleLower === "admin" || claimRoleLower === "admin" || claimRoleLower === "administrador";
  const isSupport = isAdmin || roleLower === "soporte ti" || roleLower === "soporte" || roleLower === "colaborador" || claimRoleLower === "soporte";
  const isConsulta = !isAdmin && !isSupport;

  return {
    id: docSnap.id,
    uid: docSnap.id,
    correo: data.correo || cleanEmail,
    nombreCompleto: data.nombreCompleto || "Usuario",
    rol: storedRol,
    estado: storedEstado,
    area: data.area || "",
    puesto: data.puesto || "",
    fotoPerfil: data.fotoPerfil || "",
    isAdmin,
    isSupport,
    isConsulta,
    exists: true
  };
}

/**
 * Busca el perfil de /usuarios ligado a una cuenta de Firebase Auth.
 *
 * 1. Si ya existe /cuentas/{uid}, usa ese enlace (solo si el correo sigue coincidiendo).
 * 2. Si no, y SOLO si el correo de la cuenta está verificado, busca un perfil con ese
 *    correo y guarda el enlace. Un correo sin verificar nunca se liga (evita suplantación).
 * Ante cualquier error devuelve null (fail-closed).
 */
export async function resolveLinkedProfileId(
  db: AdminFirestore,
  uid: string,
  cleanEmail: string,
  emailVerified: boolean
): Promise<string | null> {
  try {
    const linkSnap = await db.collection("cuentas").doc(uid).get();
    if (linkSnap.exists) {
      const link = linkSnap.data() || {};
      if (link.usuarioId && String(link.correo || "").toLowerCase() === cleanEmail) {
        return String(link.usuarioId);
      }
      return null;
    }

    if (!emailVerified || !cleanEmail) return null;

    const matches = await db.collection("usuarios").where("correo", "==", cleanEmail).limit(5).get();
    if (matches.empty) return null;

    let candidates = matches.docs;
    if (candidates.length > 1) {
      // Si hay duplicados, solo se liga automáticamente cuando exactamente uno está activo
      candidates = candidates.filter(d => String(d.data()?.estado || "").toLowerCase() === "activo");
      if (candidates.length !== 1) {
        console.warn(`[AUTH] Varios perfiles con el mismo correo; se requiere revisión manual (uid ${uid}).`);
        return null;
      }
    }

    const usuarioId = candidates[0].id;
    await db.collection("cuentas").doc(uid).set({
      usuarioId,
      correo: cleanEmail,
      vinculadoEn: new Date().toISOString()
    });
    return usuarioId;
  } catch (err) {
    console.warn(`[AUTH] No se pudo resolver el enlace de perfil para uid ${uid}:`, err);
    return null;
  }
}

/**
 * Middleware factory for Role and Scope Authorization
 */
export function createAuthorizeMiddleware(getAdminDb: () => AdminFirestore) {
  /**
   * Resolves the user's profile and attaches it to `req.userProfile`.
   * Rejects missing accounts, unverified states, and deactivated accounts (INCLUDING administrators) with HTTP 403.
   */
  async function attachUserProfile(req: Request, res: Response, next: NextFunction) {
    if (!req.user || !req.user.uid) {
      return res.status(401).json({
        error: "AUTHENTICATION_REQUIRED",
        message: "No se ha autenticado un usuario válido."
      });
    }

    try {
      const profile = await resolveUserProfile(getAdminDb, req.user.uid, req.user.email, req.user.role, req.user.emailVerified);

      if (!profile.exists) {
        return res.status(403).json({
          error: "ACCOUNT_NOT_FOUND",
          message: "No existe un perfil de usuario registrado o aprobado para esta cuenta. Solicita una invitación al Administrador."
        });
      }

      // Block all inactive accounts WITHOUT EXCEPTION, even if claiming admin status
      if (profile.estado !== "activo") {
        return res.status(403).json({
          error: "ACCOUNT_INACTIVE",
          message: "Esta cuenta se encuentra inactiva o pendiente de aprobación por el Administrador de TI."
        });
      }

      // Block unverified email accounts (Item 4)
      if (req.user.emailVerified !== true) {
        return res.status(403).json({
          error: "EMAIL_NOT_VERIFIED",
          message: "Tu correo electrónico no ha sido verificado en Firebase Auth. Por favor verifica tu cuenta para acceder al sistema."
        });
      }

      req.userProfile = profile;
      next();
    } catch (error: any) {
      console.error("[AUTHZ] Error comprobando autorización de usuario (Fail-Closed):", error.message);
      return res.status(500).json({
        error: "AUTHORIZATION_VERIFICATION_FAILED",
        message: "No se pudieron comprobar los permisos de usuario debido a un error de servidor. Acceso denegado."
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
        message: "Esta acción requiere privilegios de Administrador con cuenta activa."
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
   * Validates against the REAL record stored in Firestore, NEVER trusting client-supplied bodies.
   */
  async function authorizeEquipoScope(req: Request, res: Response, next: NextFunction) {
    if (!req.userProfile) {
      return res.status(401).json({ error: "AUTHENTICATION_REQUIRED" });
    }

    // Administrators and global Support TI have access across the fleet
    if (req.userProfile.isAdmin || req.userProfile.isSupport) {
      return next();
    }

    const equipoId = req.params.id || req.body?.id || req.body?.equipoId;
    if (!equipoId) {
      return next();
    }

    try {
      const db = getAdminDb();
      const snap = await db.collection("equipos").doc(equipoId).get();
      if (!snap.exists) {
        return res.status(404).json({
          error: "EQUIPO_NOT_FOUND",
          message: "El equipo solicitado no existe."
        });
      }

      const realData = snap.data() || {};
      const userArea = (req.userProfile.area || "").trim().toLowerCase();
      const realEquipoArea = (realData.area || "").trim().toLowerCase();
      const realAssignedUserId = realData.usuarioAsignadoId || "";

      const isAssignedToUser = realAssignedUserId === req.userProfile.uid || realAssignedUserId === req.userProfile.id;
      const isSameArea = userArea && realEquipoArea && userArea === realEquipoArea;

      if (!isAssignedToUser && !isSameArea && userArea !== "") {
        return res.status(403).json({
          error: "SCOPE_UNAUTHORIZED",
          message: "No tienes autorización para acceder a los datos de este equipo fuera de tu alcance asignado."
        });
      }

      next();
    } catch (err: any) {
      console.error("[AUTHZ] Error en authorizeEquipoScope:", err.message);
      return res.status(500).json({
        error: "SCOPE_CHECK_ERROR",
        message: "Error al verificar el alcance del equipo."
      });
    }
  }

  return {
    attachUserProfile,
    requireAdmin,
    requireSupportOrAdmin,
    requireWritable,
    authorizeEquipoScope
  };
}

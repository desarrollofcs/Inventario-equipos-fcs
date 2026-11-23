import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithEmailAndPassword, signOut, User } from 'firebase/auth';
import { doc, onSnapshot } from 'firebase/firestore';
import { Usuario } from '../types';
import { isLightColor } from '../lib/utils';
import { auth, db } from '../lib/firebase';
import { apiFetch } from '../services/apiClient';

/**
 * Etapas del inicio de sesión:
 * - loading: se está validando la sesión con el servidor
 * - signed-out: no hay sesión
 * - needs-2fa: contraseña correcta, falta el código enviado por correo
 * - pending: cuenta registrada pero inactiva (espera aprobación del Administrador)
 * - ready: sesión completa (contraseña + 2FA) con perfil activo
 */
export type AuthStage = 'loading' | 'signed-out' | 'needs-2fa' | 'pending' | 'ready';

export interface AuthContextType {
  /** Usuario de Firebase Auth. Solo está presente cuando la sesión está lista o pendiente de aprobación. */
  user: User | null;
  userData: Usuario | null;
  appConfig: {
    logoApp?: string;
    accentColor?: string;
    sidebarColor?: string;
  } | null;
  loading: boolean;
  stage: AuthStage;
  /** Correo que espera el código 2FA. */
  pendingEmail: string | null;
  authError: string | null;
  isAdmin: boolean;
  isSupport: boolean;
  isConsulta: boolean;
  canModify: boolean;
  canDelete: boolean;
  canExport: boolean;
  is2FAVerified: boolean;
  login: (email: string, password: string) => Promise<void>;
  sendTwoFactorCode: (forceResend?: boolean) => Promise<void>;
  verifyTwoFactorCode: (code: string) => Promise<void>;
  requestPasswordReset: (email: string) => Promise<string>;
  /** Vuelve a consultar el estado de la cuenta en el servidor. Devuelve el estado del perfil. */
  refreshSession: () => Promise<string | null>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

// Claves de la sesión anterior (solo navegador). Ya no se usan; se borran al cargar.
const LEGACY_STORAGE_KEYS = ['inventory_user_session', 'inventory_user_data', 'localUserSession', '2fa_verified', 'mfaSessionId'];

function firebaseErrorMessage(err: any): string {
  const code = err?.code || '';
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
    case 'auth/invalid-email':
      return 'Correo o contraseña incorrectos. Si es tu primer acceso, usa "Crear o restablecer contraseña".';
    case 'auth/too-many-requests':
      return 'Demasiados intentos. Espera unos minutos o restablece tu contraseña.';
    case 'auth/user-disabled':
      return 'Esta cuenta está deshabilitada. Contacta al Administrador de TI.';
    case 'auth/network-request-failed':
      return 'No hay conexión con el servidor de autenticación. Revisa tu red.';
    default:
      return err?.message || 'No fue posible iniciar sesión.';
  }
}

async function readJson(res: Response): Promise<any> {
  try {
    return await res.json();
  } catch {
    return {};
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [userData, setUserData] = useState<Usuario | null>(null);
  const [stage, setStage] = useState<AuthStage>('loading');
  const [authError, setAuthError] = useState<string | null>(null);
  const [appConfig, setAppConfig] = useState<AuthContextType['appConfig']>(null);

  const profileUnsubRef = useRef<(() => void) | null>(null);
  const codeSentForUidRef = useRef<string | null>(null);

  const stopProfileListener = () => {
    if (profileUnsubRef.current) {
      profileUnsubRef.current();
      profileUnsubRef.current = null;
    }
  };

  // Limpieza de la sesión antigua guardada en el navegador
  useEffect(() => {
    LEGACY_STORAGE_KEYS.forEach(key => {
      try {
        localStorage.removeItem(key);
        sessionStorage.removeItem(key);
      } catch {
        // almacenamiento no disponible
      }
    });
  }, []);

  // Variables CSS de la configuración institucional
  useEffect(() => {
    if (appConfig?.accentColor) {
      document.documentElement.style.setProperty('--accent-color', appConfig.accentColor);
      const isAccentLight = isLightColor(appConfig.accentColor);
      document.documentElement.style.setProperty(
        '--accent-text-color',
        isAccentLight ? '#0f172a' : '#ffffff'
      );
    } else {
      document.documentElement.style.removeProperty('--accent-color');
      document.documentElement.style.removeProperty('--accent-text-color');
    }

    if (appConfig?.sidebarColor) {
      document.documentElement.style.setProperty('--sidebar-color', appConfig.sidebarColor);
      const isSidebarLight = isLightColor(appConfig.sidebarColor);
      document.documentElement.style.setProperty(
        '--sidebar-text-color',
        isSidebarLight ? '#334155' : '#94a3b8'
      );
      document.documentElement.style.setProperty(
        '--sidebar-text-active-color',
        isSidebarLight ? '#0f172a' : '#ffffff'
      );
    } else {
      document.documentElement.style.removeProperty('--sidebar-color');
      document.documentElement.style.removeProperty('--sidebar-text-color');
      document.documentElement.style.removeProperty('--sidebar-text-active-color');
    }
  }, [appConfig]);

  // Configuración general (logo y colores); legible también antes de iniciar sesión
  useEffect(() => {
    const unsubscribeConfig = onSnapshot(doc(db, 'configuracion', 'general'), (docSnap) => {
      if (docSnap.exists()) {
        setAppConfig(docSnap.data() as AuthContextType['appConfig']);
      }
    }, (err) => {
      console.warn('Notice: Config stream restricted or unavailable:', err.message);
    });
    return () => unsubscribeConfig();
  }, []);

  const resetToSignedOut = useCallback(async (message: string | null) => {
    stopProfileListener();
    codeSentForUidRef.current = null;
    setUserData(null);
    setFirebaseUser(null);
    setAuthError(message);
    setStage('signed-out');
    if (auth.currentUser) {
      try {
        await signOut(auth);
      } catch {
        // ignorar
      }
    }
  }, []);

  const sendTwoFactorCode = useCallback(async (forceResend: boolean = false) => {
    const current = auth.currentUser;
    if (!current?.email) throw new Error('No hay una sesión iniciada.');
    const res = await apiFetch('/api/auth/send-code', {
      method: 'POST',
      body: JSON.stringify({ email: current.email, forceResend })
    });
    const data = await readJson(res);
    if (!res.ok || data.success === false) {
      throw new Error(data.message || data.error || 'No fue posible enviar el código de verificación.');
    }
    codeSentForUidRef.current = current.uid;
  }, []);

  /**
   * Valida la sesión de Firebase contra el servidor, que es la única fuente de verdad
   * sobre el perfil, el rol, el estado y el segundo factor.
   */
  const evaluateSession = useCallback(async (current: User): Promise<string | null> => {
    let res: Response;
    try {
      res = await apiFetch('/api/auth/session-status');
    } catch {
      await resetToSignedOut('No hay conexión con el servidor. Intenta de nuevo.');
      return null;
    }
    const data = await readJson(res);

    if (res.status === 403 && data.error === 'ACCOUNT_INACTIVE') {
      stopProfileListener();
      setFirebaseUser(current);
      setUserData({
        id: '',
        nombreCompleto: current.displayName || current.email || 'Usuario',
        correo: current.email || '',
        rol: 'Consulta',
        estado: 'inactivo'
      } as Usuario);
      setAuthError(null);
      setStage('pending');
      return 'inactivo';
    }

    if (!res.ok) {
      await resetToSignedOut(
        data.message || 'Tu cuenta no está registrada en el sistema. Solicita una invitación al Administrador de TI.'
      );
      return null;
    }

    if (!data.twoFactorVerified) {
      stopProfileListener();
      setFirebaseUser(null);
      setUserData(null);
      setAuthError(null);
      setStage('needs-2fa');
      if (codeSentForUidRef.current !== current.uid) {
        sendTwoFactorCode(false).catch(err => setAuthError(err.message));
      }
      return data.estado || null;
    }

    // Sesión completa: cargar perfil
    const profileId: string = data.profileId || data.uid;
    try {
      const meRes = await apiFetch('/api/me');
      const me = await readJson(meRes);
      if (meRes.ok) {
        setUserData({
          id: profileId,
          nombreCompleto: me.nombreCompleto || current.displayName || current.email || 'Usuario',
          correo: me.email || current.email || '',
          rol: me.rol,
          estado: me.estado,
          area: me.area || '',
          puesto: me.puesto || '',
          fotoPerfil: me.fotoPerfil || ''
        } as Usuario);
      }
    } catch {
      // el listener de Firestore completará el perfil
    }

    // Actualizaciones en vivo del perfil (rol, estado, foto, etc.)
    stopProfileListener();
    profileUnsubRef.current = onSnapshot(doc(db, 'usuarios', profileId), (snap) => {
      if (!snap.exists()) return;
      const profile = { id: snap.id, ...(snap.data() as Omit<Usuario, 'id'>) } as Usuario;
      setUserData(profile);
      if (profile.estado !== 'activo') {
        setStage('pending');
      }
    }, (err) => {
      console.warn('No se pudo escuchar el perfil en tiempo real:', err.message);
    });

    setFirebaseUser(current);
    setAuthError(null);
    setStage(data.estado === 'activo' ? 'ready' : 'pending');
    return data.estado || null;
  }, [resetToSignedOut, sendTwoFactorCode]);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (current) => {
      if (!current) {
        stopProfileListener();
        setFirebaseUser(null);
        setUserData(null);
        setStage('signed-out');
        return;
      }
      setStage('loading');
      await evaluateSession(current);
    });
    return () => {
      unsubscribe();
      stopProfileListener();
    };
  }, [evaluateSession]);

  const login = useCallback(async (email: string, password: string) => {
    const cleanEmail = email.trim().toLowerCase();
    setAuthError(null);

    // Bloqueo por intentos fallidos (lo administra el servidor)
    try {
      const lockRes = await apiFetch('/api/auth/check-lockout', {
        method: 'POST',
        body: JSON.stringify({ email: cleanEmail })
      });
      if (lockRes.status === 429) {
        const lock = await readJson(lockRes);
        const minutes = Math.max(1, Math.ceil((lock.remainingSeconds || 60) / 60));
        throw new Error(`Cuenta bloqueada temporalmente por intentos fallidos. Intenta en ${minutes} min.`);
      }
    } catch (err: any) {
      if (err?.message?.startsWith('Cuenta bloqueada')) throw err;
      // Si el servidor no responde, Firebase Auth mantiene su propio límite de intentos
    }

    try {
      await signInWithEmailAndPassword(auth, cleanEmail, password);
    } catch (err: any) {
      if (['auth/invalid-credential', 'auth/wrong-password', 'auth/user-not-found'].includes(err?.code)) {
        apiFetch('/api/auth/report-failure', {
          method: 'POST',
          body: JSON.stringify({ email: cleanEmail })
        }).catch(() => undefined);
      }
      throw new Error(firebaseErrorMessage(err));
    }
    // onAuthStateChanged continúa el flujo (validación en servidor y 2FA)
  }, []);

  const verifyTwoFactorCode = useCallback(async (code: string) => {
    const current = auth.currentUser;
    if (!current?.email) throw new Error('La sesión expiró. Inicia sesión de nuevo.');

    const res = await apiFetch('/api/auth/verify-code', {
      method: 'POST',
      body: JSON.stringify({ email: current.email, code: code.trim() })
    });
    const data = await readJson(res);
    if (!res.ok || !data.success) {
      throw new Error(data.message || 'El código no es válido o ya expiró.');
    }

    // Obtener un token nuevo con la marca firmada de 2FA
    await current.getIdToken(true);
    apiFetch('/api/auth/report-success', {
      method: 'POST',
      body: JSON.stringify({ email: current.email })
    }).catch(() => undefined);

    setStage('loading');
    await evaluateSession(current);
  }, [evaluateSession]);

  const requestPasswordReset = useCallback(async (email: string) => {
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail) throw new Error('Escribe tu correo para enviarte el enlace.');
    const res = await apiFetch('/api/auth/send-password-reset', {
      method: 'POST',
      body: JSON.stringify({ email: cleanEmail })
    });
    const data = await readJson(res);
    if (res.status === 429) {
      throw new Error(data.message || 'Ya se solicitaron varios enlaces. Espera unos minutos.');
    }
    if (!res.ok) {
      throw new Error(data.message || data.error || 'No fue posible enviar el enlace.');
    }
    return data.message || 'Si el correo está registrado, recibirás un enlace para crear o restablecer tu contraseña.';
  }, []);

  const refreshSession = useCallback(async () => {
    const current = auth.currentUser;
    if (!current) return null;
    return evaluateSession(current);
  }, [evaluateSession]);

  const logout = useCallback(async () => {
    try {
      if (auth.currentUser) {
        await apiFetch('/api/auth/logout', { method: 'POST' });
      }
    } catch {
      // se cierra la sesión local de todas formas
    }
    await resetToSignedOut(null);
  }, [resetToSignedOut]);

  const isActive = userData?.estado === 'activo';
  const isAdmin = isActive && userData?.rol === 'Administrador';
  const isSupport = isActive && (isAdmin || userData?.rol === 'Soporte TI');
  const isConsulta = isActive && userData?.rol === 'Consulta';
  const canModify = isSupport;
  const canDelete = isAdmin;
  const canExport = isActive;

  const exposeUser = stage === 'ready' || stage === 'pending';

  return (
    <AuthContext.Provider value={{
      user: exposeUser ? firebaseUser : null,
      userData: exposeUser ? userData : null,
      appConfig,
      loading: stage === 'loading',
      stage,
      pendingEmail: stage === 'needs-2fa' ? (auth.currentUser?.email || null) : null,
      authError,
      isAdmin: Boolean(isAdmin),
      isSupport: Boolean(isSupport),
      isConsulta: Boolean(isConsulta),
      canModify: Boolean(canModify),
      canDelete: Boolean(canDelete),
      canExport: Boolean(canExport),
      is2FAVerified: stage === 'ready',
      login,
      sendTwoFactorCode,
      verifyTwoFactorCode,
      requestPasswordReset,
      refreshSession,
      logout
    }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}

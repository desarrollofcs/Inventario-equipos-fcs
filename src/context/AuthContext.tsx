import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { onAuthStateChanged, signInWithCustomToken, signOut, type User } from 'firebase/auth';
import { doc, onSnapshot, setDoc, serverTimestamp } from 'firebase/firestore';
import { Usuario } from '../types';
import { isLightColor } from '../lib/utils';
import { auth, db } from '../lib/firebase';
import { apiFetch } from '../services/apiClient';

/**
 * Sesión basada en Firebase Authentication con la cuenta de Salud Inteligente.
 *
 *   1. signIn(email, password) -> el servidor valida la cuenta con Salud Inteligente
 *      (/api/auth/salud-inteligente) y devuelve un Firebase Custom Token.
 *   2. Con ese token se abre la sesión de Firebase (request.auth en las reglas).
 *   3. El perfil se lee de /usuarios/{uid}; rol y estado salen de ahí, nunca del
 *      navegador, así que nada guardado en el cliente puede elevar privilegios.
 */

export interface AuthContextType {
  user: User | null;
  userData: Usuario | null;
  appConfig: {
    logoApp?: string;
    accentColor?: string;
    sidebarColor?: string;
  } | null;
  loading: boolean;
  isAdmin: boolean;
  isSupport: boolean;
  isConsulta: boolean;
  canModify: boolean;
  canDelete: boolean;
  canExport: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

async function readJson(res: Response): Promise<any> {
  try {
    return await res.json();
  } catch {
    return {};
  }
}

function friendlyAuthError(code: string | undefined): string {
  switch (code) {
    case 'auth/invalid-custom-token':
    case 'auth/custom-token-mismatch':
      return 'La sesión no pudo abrirse. Vuelve a iniciar sesión.';
    case 'auth/user-disabled':
      return 'Esta cuenta está deshabilitada. Contacta al Administrador.';
    case 'auth/too-many-requests':
      return 'Demasiados intentos. Espera unos minutos e inténtalo de nuevo.';
    case 'auth/network-request-failed':
      return 'Sin conexión con el servidor de autenticación. Verifica tu red.';
    default:
      return 'No fue posible iniciar sesión. Inténtalo de nuevo.';
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [userData, setUserData] = useState<Usuario | null>(null);
  const [authResolved, setAuthResolved] = useState(false);
  const [profileResolved, setProfileResolved] = useState(false);
  const [appConfig, setAppConfig] = useState<AuthContextType['appConfig']>(null);

  // Limpieza de la sesión antigua, que guardaba el perfil (y el rol) en localStorage
  useEffect(() => {
    try {
      localStorage.removeItem('inventory_user_session');
      localStorage.removeItem('inventory_user_data');
    } catch {
      /* almacenamiento no disponible */
    }
  }, []);

  // Variables CSS de marca configurables desde la app
  useEffect(() => {
    const root = document.documentElement;
    if (appConfig?.accentColor) {
      root.style.setProperty('--accent-color', appConfig.accentColor);
      root.style.setProperty('--accent-text-color', isLightColor(appConfig.accentColor) ? '#0f172a' : '#ffffff');
    } else {
      root.style.removeProperty('--accent-color');
      root.style.removeProperty('--accent-text-color');
    }

    if (appConfig?.sidebarColor) {
      const light = isLightColor(appConfig.sidebarColor);
      root.style.setProperty('--sidebar-color', appConfig.sidebarColor);
      root.style.setProperty('--sidebar-text-color', light ? '#334155' : '#b4c5df');
      root.style.setProperty('--sidebar-text-active-color', light ? '#0f172a' : '#ffffff');
    } else {
      root.style.removeProperty('--sidebar-color');
      root.style.removeProperty('--sidebar-text-color');
      root.style.removeProperty('--sidebar-text-active-color');
    }
  }, [appConfig]);

  // Configuración general (pública: logo y colores)
  useEffect(() => {
    const unsubscribe = onSnapshot(
      doc(db, 'configuracion', 'general'),
      (snap) => {
        if (snap.exists()) setAppConfig(snap.data() as AuthContextType['appConfig']);
      },
      (err) => console.warn('Configuración general no disponible:', err.message)
    );
    return () => unsubscribe();
  }, []);

  // Estado de Firebase Auth
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      if (!firebaseUser) {
        setUserData(null);
        setProfileResolved(true);
      }
      setAuthResolved(true);
    });
    return () => unsubscribe();
  }, []);

  // Perfil autoritativo en /usuarios/{uid}
  useEffect(() => {
    if (!user) return;
    setProfileResolved(false);

    const profileRef = doc(db, 'usuarios', user.uid);
    const unsubscribe = onSnapshot(
      profileRef,
      async (snap) => {
        if (snap.exists()) {
          setUserData({ id: snap.id, ...(snap.data() as Omit<Usuario, 'id'>) });
          setProfileResolved(true);
          return;
        }

        // Respaldo: el servidor crea el perfil al iniciar sesión. Si aun así no existe,
        // se registra como solicitud pendiente (Consulta / inactivo), lo único que
        // permiten las reglas; un Administrador debe activarla.
        const email = (user.email || '').toLowerCase().trim();
        try {
          await setDoc(profileRef, {
            nombreCompleto: user.displayName || email.split('@')[0],
            correo: email,
            rol: 'Consulta',
            estado: 'inactivo',
            area: '',
            puesto: 'Colaborador',
            fechaCreacion: serverTimestamp(),
            ultimoAcceso: serverTimestamp()
          });
        } catch (err) {
          console.error('No se pudo registrar la solicitud de acceso:', err);
          setUserData(null);
          setProfileResolved(true);
        }
      },
      (err) => {
        console.error('No se pudo leer el perfil del usuario:', err);
        setUserData(null);
        setProfileResolved(true);
      }
    );

    return () => unsubscribe();
  }, [user]);

  const signIn = useCallback(async (email: string, password: string) => {
    let loginRes: Response;
    try {
      loginRes = await apiFetch('/api/auth/salud-inteligente', {
        method: 'POST',
        body: JSON.stringify({ email: email.trim(), password })
      });
    } catch {
      throw new Error('Sin conexión con el servidor. Verifica tu red e inténtalo de nuevo.');
    }
    const data = await readJson(loginRes);
    if (!loginRes.ok || typeof data.customToken !== 'string') {
      throw new Error(data.message || 'No fue posible iniciar sesión. Inténtalo de nuevo.');
    }

    try {
      await signInWithCustomToken(auth, data.customToken);
    } catch (err: any) {
      throw new Error(friendlyAuthError(err?.code));
    }
  }, []);

  const logout = useCallback(async () => {
    try {
      if (auth.currentUser) {
        await apiFetch('/api/auth/logout', { method: 'POST' }).catch(() => undefined);
      }
    } finally {
      await signOut(auth);
    }
  }, []);

  const loading = !authResolved || (Boolean(user) && !profileResolved);
  const active = userData?.estado === 'activo';
  const isAdmin = active && userData?.rol === 'Administrador';
  const isSupport = active && (isAdmin || userData?.rol === 'Soporte TI');
  const isConsulta = active && userData?.rol === 'Consulta';

  return (
    <AuthContext.Provider
      value={{
        user,
        userData,
        appConfig,
        loading,
        isAdmin,
        isSupport,
        isConsulta,
        canModify: isSupport,
        canDelete: isAdmin,
        canExport: active,
        signIn,
        logout
      }}
    >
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

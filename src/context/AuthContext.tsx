import React, { createContext, useContext, useEffect, useState } from 'react';
import { Usuario, UserRole } from '../types';
import { isLightColor } from '../lib/utils';
import { doc, onSnapshot, collection, query, where, limit, getDocs, addDoc, serverTimestamp } from 'firebase/firestore';
import { db } from '../lib/firebase';

export interface AuthContextType {
  user: any;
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
  is2FAVerified: boolean;
  loginAsUser: (usuario: Partial<Usuario>) => Promise<void>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<any | null>(() => {
    try {
      const saved = localStorage.getItem('inventory_user_session');
      if (saved) return JSON.parse(saved);
    } catch (e) {
      console.warn("Error reading user session from localStorage:", e);
    }
    return null;
  });

  const [userData, setUserData] = useState<Usuario | null>(() => {
    try {
      const saved = localStorage.getItem('inventory_user_data');
      if (saved) return JSON.parse(saved);
    } catch (e) {
      console.warn("Error reading user data from localStorage:", e);
    }
    return null;
  });

  const [appConfig, setAppConfig] = useState<{ 
    logoApp?: string;
    accentColor?: string;
    sidebarColor?: string;
  } | null>(null);
  const [loading, setLoading] = useState(false);

  // Set CSS variables in document root when appConfig changes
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

  // Load app general configuration
  useEffect(() => {
    const configDocRef = doc(db, 'configuracion', 'general');
    const unsubscribeConfig = onSnapshot(configDocRef, (docSnap) => {
      if (docSnap.exists()) {
        const data = docSnap.data() as { 
          logoApp?: string;
          accentColor?: string;
          sidebarColor?: string;
        };
        setAppConfig(data);
      }
    }, (err) => {
      console.warn("Notice: Config stream restricted or unavailable:", err.message);
    });

    return () => unsubscribeConfig();
  }, []);

  const loginAsUser = async (usuario: Partial<Usuario>) => {
    const cleanEmail = (usuario.correo || '').toLowerCase().trim();
    const isAdminEmail = cleanEmail === 'ejmora@fundacioncarlosslim.org' || cleanEmail === 'desarrollo@desarrollofcs.mx';

    try {
      const q = query(collection(db, 'usuarios'), where('correo', '==', cleanEmail), limit(1));
      const snap = await getDocs(q);
      
      let fullUser: Usuario;
      if (!snap.empty) {
        const docSnap = snap.docs[0];
        const data = docSnap.data() as Usuario;
        fullUser = {
          id: docSnap.id,
          ...data,
          estado: isAdminEmail ? 'activo' : (data.estado || 'inactivo')
        };
      } else {
        const newUserData: Omit<Usuario, 'id'> = {
          nombreCompleto: usuario.nombreCompleto || cleanEmail.split('@')[0],
          correo: cleanEmail,
          rol: isAdminEmail ? 'Administrador' : 'Consulta',
          estado: isAdminEmail ? 'activo' : 'inactivo',
          area: usuario.area || 'Tecnología de la Información',
          puesto: usuario.puesto || 'Colaborador',
          fechaCreacion: serverTimestamp(),
          ultimoAcceso: serverTimestamp()
        };
        const docRef = await addDoc(collection(db, 'usuarios'), newUserData);
        fullUser = {
          id: docRef.id,
          ...newUserData
        };
      }

      setUser({ uid: fullUser.id, email: fullUser.correo, displayName: fullUser.nombreCompleto });
      setUserData(fullUser);
      localStorage.setItem('inventory_user_session', JSON.stringify({ uid: fullUser.id, email: fullUser.correo, displayName: fullUser.nombreCompleto }));
      localStorage.setItem('inventory_user_data', JSON.stringify(fullUser));
    } catch (err) {
      console.error("Error fetching/creating user profile in Firestore:", err);
      const fallbackUser: Usuario = {
        id: 'usr-' + Math.random().toString(36).substring(2, 9),
        nombreCompleto: usuario.nombreCompleto || cleanEmail.split('@')[0],
        correo: cleanEmail,
        rol: isAdminEmail ? 'Administrador' : 'Consulta',
        estado: isAdminEmail ? 'activo' : 'inactivo',
        area: usuario.area || 'Tecnología de la Información',
        puesto: usuario.puesto || 'Colaborador'
      };
      setUser({ uid: fallbackUser.id, email: fallbackUser.correo, displayName: fallbackUser.nombreCompleto });
      setUserData(fallbackUser);
      localStorage.setItem('inventory_user_session', JSON.stringify({ uid: fallbackUser.id, email: fallbackUser.correo, displayName: fallbackUser.nombreCompleto }));
      localStorage.setItem('inventory_user_data', JSON.stringify(fallbackUser));
    }
  };

  const logout = () => {
    setUser(null);
    setUserData(null);
    try {
      localStorage.removeItem('inventory_user_session');
      localStorage.removeItem('inventory_user_data');
    } catch (e) {
      console.warn("Failed to clear session from localStorage:", e);
    }
  };

  const isAdmin = userData?.rol === 'Administrador' && userData?.estado === 'activo';
  const isSupport = (isAdmin || userData?.rol === 'Soporte TI') && userData?.estado === 'activo';
  const isConsulta = userData?.rol === 'Consulta' && userData?.estado === 'activo';
  const canModify = (isAdmin || isSupport) && userData?.estado === 'activo';
  const canDelete = isAdmin && userData?.estado === 'activo';
  const canExport = userData?.estado === 'activo';

  return (
    <AuthContext.Provider value={{
      user,
      userData,
      appConfig,
      loading,
      isAdmin: Boolean(isAdmin),
      isSupport: Boolean(isSupport),
      isConsulta: Boolean(isConsulta),
      canModify: Boolean(canModify),
      canDelete: Boolean(canDelete),
      canExport: Boolean(canExport),
      is2FAVerified: true,
      loginAsUser,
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

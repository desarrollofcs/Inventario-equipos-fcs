import React, { createContext, useContext, useEffect, useState } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import { doc, getDoc, setDoc, serverTimestamp, onSnapshot } from 'firebase/firestore';
import { auth, db } from '../lib/firebase';
import { Usuario } from '../types';
import { isLightColor } from '../lib/utils';
import { registrarConexionUsuario } from '../services/connectionLogService';


interface AuthContextType {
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
  is2FAVerified: boolean;
  verify2FA: () => void;
  logout2FA: () => void;
  loginLocally: (email: string, displayName: string, rol: any, puesto: string, area: string, customUid?: string) => void;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [userData, setUserData] = useState<Usuario | null>(null);
  const [appConfig, setAppConfig] = useState<{ 
    logoApp?: string;
    accentColor?: string;
    sidebarColor?: string;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [is2FAVerified, setIs2FAVerified] = useState<boolean>(() => {
    return sessionStorage.getItem('2fa_verified') === 'true';
  });

  const verify2FA = () => {
    sessionStorage.setItem('2fa_verified', 'true');
    setIs2FAVerified(true);
  };

  const logout2FA = () => {
    sessionStorage.removeItem('2fa_verified');
    setIs2FAVerified(false);
  };

  // Set the CSS variables in the document root when appConfig changes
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

  useEffect(() => {
    if (!user) {
      setAppConfig(null);
      return;
    }

    const bypassEmail1 = import.meta.env.VITE_ADMIN_BYPASS_EMAIL_1 || 'ejmora@fundacioncarlosslim.org';
    const bypassEmail2 = import.meta.env.VITE_ADMIN_BYPASS_EMAIL_2 || 'desarrollo@desarrollofcs.mx';
    const adminEmails = [bypassEmail1.toLowerCase(), bypassEmail2.toLowerCase()];

    // Fetch general config in real-time only when user is authenticated
    const unsubscribeConfig = onSnapshot(doc(db, 'configuracion', 'general'), (docSnap) => {
      if (docSnap.exists()) {
        const data = docSnap.data() as { 
          logoApp?: string;
          accentColor?: string;
          sidebarColor?: string;
        };
        // If the current saved logo in Firestore is the old URL, missing, or is not the requested Google Drive link, update it
        const newLogoUrl = "https://lh3.googleusercontent.com/d/1UyHWGEVBQOuAgmt9cKMi4h02RVngjD11";
        if (!data.logoApp || !data.logoApp.includes("1UyHWGEVBQOuAgmt9cKMi4h02RVngjD11")) {
          const isAdminUser = adminEmails.includes(user.email?.toLowerCase() || '');
          if (isAdminUser) {
            setDoc(doc(db, 'configuracion', 'general'), {
              logoApp: newLogoUrl
            }, { merge: true }).catch(err => console.warn("Failed to auto-update logo in Firestore configuration:", err));
          }
          data.logoApp = newLogoUrl;
        }
        setAppConfig(data);
      } else {
        const isAdminUser = adminEmails.includes(user.email?.toLowerCase() || '');
        if (isAdminUser) {
          // Create initial config with our new Google Drive logo
          setDoc(doc(db, 'configuracion', 'general'), {
            logoApp: "https://lh3.googleusercontent.com/d/1UyHWGEVBQOuAgmt9cKMi4h02RVngjD11",
            accentColor: "#2563eb",
            sidebarColor: "#0f172a"
          }).catch(err => console.warn("Failed to create general configuration:", err));
        }
      }
    }, (err) => {
      console.error("Error loading app config:", err);
    });

    return () => unsubscribeConfig();
  }, [user]);

  useEffect(() => {
    const bypassEmail1 = import.meta.env.VITE_ADMIN_BYPASS_EMAIL_1 || 'ejmora@fundacioncarlosslim.org';
    const bypassEmail2 = import.meta.env.VITE_ADMIN_BYPASS_EMAIL_2 || 'desarrollo@desarrollofcs.mx';
    const adminEmails = [bypassEmail1.toLowerCase(), bypassEmail2.toLowerCase()];

    let unsubscribeUser: (() => void) | null = null;

    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      if (unsubscribeUser) {
        unsubscribeUser();
        unsubscribeUser = null;
      }
      
      if (currentUser) {
        setUser(currentUser);
        // Fetch or create user in Firestore
        const userDocRef = doc(db, 'usuarios', currentUser.uid);
        const userDoc = await getDoc(userDocRef);
        const isAdminEmail = adminEmails.includes(currentUser.email?.toLowerCase() || '');
        
        // Dynamically trigger seedDatabase once an administrator is authenticated
        if (isAdminEmail) {
          try {
            const { seedDatabase } = await import('../lib/seed');
            seedDatabase().catch(err => console.warn("Failed to seed database:", err));
          } catch (err) {
            console.error("Failed to load seed module:", err);
          }
        }

        if (userDoc.exists()) {
          const data = userDoc.data() as Usuario;
          
          if (isAdminEmail && data.rol !== 'Administrador') {
            await setDoc(userDocRef, { ...data, rol: 'Administrador', estado: 'activo' }, { merge: true });
          } else if (data.estado === 'inactivo' && !isAdminEmail) {
            // Block inactive invited users
            console.warn(`Blocked inactive user: ${currentUser.email}`);
            await auth.signOut();
            setUser(null);
            setUserData(null);
            setLoading(false);
            return;
          }
        } else {
          // Check if a user with this email was already invited (has record in usuarios with email)
          const { query, collection, where, limit, getDocs, deleteDoc } = await import('firebase/firestore');
          const q = query(collection(db, 'usuarios'), where('correo', '==', currentUser.email?.toLowerCase().trim()), limit(1));
          const querySnapshot = await getDocs(q);
          
          if (!querySnapshot.empty) {
            const existingDoc = querySnapshot.docs[0];
            const existingData = existingDoc.data() as Usuario;
            
            if (existingData.estado === 'inactivo' && !isAdminEmail) {
              console.warn(`Blocked inactive invited user during linking: ${currentUser.email}`);
              await auth.signOut();
              setUser(null);
              setUserData(null);
              setLoading(false);
              return;
            }

            // Link this UID to the existing record by creating a new doc with UID
            await setDoc(userDocRef, {
              ...existingData,
              ultimoAcceso: serverTimestamp()
            });
            // Delete the old auto-ID document to avoid duplicates!
            try {
              await deleteDoc(doc(db, 'usuarios', existingDoc.id));
            } catch (delErr) {
              console.warn("Failed to delete old auto-ID user document:", delErr);
            }
          } else if (isAdminEmail) {
            // New admin user registration (automatically allowed and active)
            const newUser: Partial<Usuario> = {
              nombreCompleto: currentUser.displayName || 'Administrador',
              correo: currentUser.email?.toLowerCase().trim() || '',
              rol: 'Administrador',
              estado: 'activo',
              fechaCreacion: serverTimestamp(),
              ultimoAcceso: serverTimestamp(),
            };
            await setDoc(userDocRef, newUser);
          } else {
            // Uninvited user - block them!
            console.warn(`Blocked uninvited user: ${currentUser.email}`);
            await auth.signOut();
            setUser(null);
            setUserData(null);
            setLoading(false);
            return;
          }
        }

        // Automatically record connection history
        registrarConexionUsuario(
          currentUser.uid,
          currentUser.displayName || currentUser.email || 'Usuario',
          currentUser.email || '',
          isAdminEmail ? 'Administrador' : 'Consulta'
        );

        // Subscribe to user doc updates in real-time
        unsubscribeUser = onSnapshot(userDocRef, (snap) => {
          if (snap.exists()) {
            const data = snap.data() as Usuario;
            if (data.estado === 'inactivo' && !isAdminEmail) {
              auth.signOut();
              setUser(null);
              setUserData(null);
              return;
            }
            if (adminEmails.includes(currentUser.email?.toLowerCase() || '') && data.rol !== 'Administrador') {
              setUserData({ ...data, id: snap.id, rol: 'Administrador', estado: 'activo' });
            } else {
              setUserData({ id: snap.id, ...data } as Usuario);
            }
          }
        });
      } else {
        // Check for local user bypass session
        const localUserSessionStr = sessionStorage.getItem('localUserSession') || localStorage.getItem('localUserSession');
        if (localUserSessionStr) {
          try {
            const localSessionData = JSON.parse(localUserSessionStr);
            const uid = localSessionData.uid || 'admin-ejmora-uid';

            // Try fetching latest profile directly from Firestore first
            const userDocRef = doc(db, 'usuarios', uid);
            let activeProfileData = { ...localSessionData };
            try {
              const snap = await getDoc(userDocRef);
              if (snap.exists()) {
                const data = snap.data();
                activeProfileData = {
                  ...localSessionData,
                  displayName: data.nombreCompleto || localSessionData.displayName,
                  puesto: data.puesto || localSessionData.puesto,
                  area: data.area || localSessionData.area,
                  telefono: data.telefono !== undefined ? data.telefono : localSessionData.telefono,
                  fotoPerfil: data.fotoPerfil !== undefined ? data.fotoPerfil : localSessionData.fotoPerfil
                };
              }
            } catch (err) {
              console.warn("Could not load Firestore profile on restore:", err);
            }

            const mockUser = {
              uid,
              email: activeProfileData.email,
              displayName: activeProfileData.displayName || 'Usuario Local',
              emailVerified: true,
            } as unknown as User;
            
            setUser(mockUser);
            
            const initialUserData: Usuario = {
              id: uid,
              nombreCompleto: activeProfileData.displayName || 'Usuario Local',
              correo: activeProfileData.email,
              rol: activeProfileData.rol || 'Administrador',
              estado: 'activo',
              puesto: activeProfileData.puesto || 'Administrador de Sistema',
              area: activeProfileData.area || 'Tecnología de la Información',
              telefono: activeProfileData.telefono || '',
              fotoPerfil: activeProfileData.fotoPerfil || ''
            };
            
            setUserData(initialUserData);

            // Subscribe to user doc updates in Firestore for local sessions as well
            unsubscribeUser = onSnapshot(userDocRef, (snap) => {
              if (snap.exists()) {
                const data = snap.data() as Usuario;
                const updatedUserData: Usuario = { id: snap.id, ...data };
                setUserData(updatedUserData);

                // Keep localSession in sync with updated Firestore profile
                const syncedSession = {
                  uid,
                  email: data.correo || activeProfileData.email,
                  displayName: data.nombreCompleto || activeProfileData.displayName,
                  rol: data.rol || activeProfileData.rol,
                  puesto: data.puesto || activeProfileData.puesto,
                  area: data.area || activeProfileData.area,
                  telefono: data.telefono !== undefined ? data.telefono : '',
                  fotoPerfil: data.fotoPerfil !== undefined ? data.fotoPerfil : ''
                };
                sessionStorage.setItem('localUserSession', JSON.stringify(syncedSession));
                localStorage.setItem('localUserSession', JSON.stringify(syncedSession));
              } else {
                // Save initial doc in Firestore if missing
                setDoc(userDocRef, initialUserData, { merge: true }).catch(err => console.warn("Failed to create initial local user doc in Firestore:", err));
              }
            }, (err) => {
              console.warn("Snapshot error for local user doc:", err);
            });
            
            // Trigger database seeding if local user is admin
            if (localSessionData.rol === 'Administrador') {
              try {
                const { seedDatabase } = await import('../lib/seed');
                seedDatabase().catch(err => console.warn("Failed to seed database locally:", err));
              } catch (err) {
                console.error("Failed to load seed module:", err);
              }
            }
            
            setLoading(false);
            return;
          } catch (e) {
            console.error("Failed to restore local session", e);
          }
        }

        setUser(null);
        setUserData(null);
        logout2FA();
      }
      setLoading(false);
    });

    return () => {
      unsubscribe();
      if (unsubscribeUser) unsubscribeUser();
    };
  }, []);

  const isAdmin = userData?.rol === 'Administrador';
  const isSupport = isAdmin || userData?.rol === 'Soporte TI';
  const isConsulta = userData?.rol === 'Consulta';
  const canModify = isAdmin || userData?.rol === 'Soporte TI';
  const canDelete = isAdmin;
  const canExport = userData?.rol !== 'Consulta';

  const loginLocally = async (email: string, displayName: string, rol: any, puesto: string, area: string, customUid?: string) => {
    const bypassEmail1 = import.meta.env.VITE_ADMIN_BYPASS_EMAIL_1 || 'ejmora@fundacioncarlosslim.org';
    const uid = customUid || (email === bypassEmail1 ? 'admin-ejmora-uid' : 'admin-desarrollo-uid');
    
    let telefono = '';
    let fotoPerfil = '';
    let userDisplayName = displayName;
    let userPuesto = puesto;
    let userArea = area;

    // Check if user document already exists in Firestore
    try {
      const userDocRef = doc(db, 'usuarios', uid);
      const snap = await getDoc(userDocRef);
      if (snap.exists()) {
        const data = snap.data();
        if (data.telefono !== undefined) telefono = data.telefono;
        if (data.fotoPerfil !== undefined) fotoPerfil = data.fotoPerfil;
        if (data.nombreCompleto) userDisplayName = data.nombreCompleto;
        if (data.puesto) userPuesto = data.puesto;
        if (data.area) userArea = data.area;
      } else {
        await setDoc(userDocRef, {
          nombreCompleto: displayName,
          correo: email,
          rol,
          puesto,
          area,
          estado: 'activo',
          telefono: '',
          fotoPerfil: '',
          fechaCreacion: serverTimestamp(),
          ultimoAcceso: serverTimestamp()
        }, { merge: true });
      }
    } catch (err) {
      console.warn("Could not check/create Firestore user doc in loginLocally:", err);
    }

    const localSessionData = {
      uid,
      email,
      displayName: userDisplayName,
      rol,
      puesto: userPuesto,
      area: userArea,
      telefono,
      fotoPerfil
    };
    sessionStorage.setItem('localUserSession', JSON.stringify(localSessionData));
    localStorage.setItem('localUserSession', JSON.stringify(localSessionData));
    
    const mockUser = {
      uid,
      email,
      displayName: userDisplayName,
      emailVerified: true,
    } as unknown as User;
    
    setUser(mockUser);
    
    const mockUserData: Usuario = {
      id: uid,
      nombreCompleto: userDisplayName,
      correo: email,
      rol: rol,
      estado: 'activo',
      puesto: userPuesto,
      area: userArea,
      telefono,
      fotoPerfil
    };
    setUserData(mockUserData);
    
    registrarConexionUsuario(
      uid,
      userDisplayName,
      email,
      rol
    );
    
    if (rol === 'Administrador') {
      import('../lib/seed').then(({ seedDatabase }) => {
        seedDatabase().catch(err => console.warn("Failed to seed database locally:", err));
      }).catch(err => console.error("Failed to load seed database module:", err));
    }
  };

  return (
    <AuthContext.Provider value={{ user, userData, appConfig, loading, isAdmin, isSupport, isConsulta, canModify, canDelete, canExport, is2FAVerified, verify2FA, logout2FA, loginLocally }}>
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

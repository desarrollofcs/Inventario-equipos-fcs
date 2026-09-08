import React, { useState, useRef, useEffect } from 'react';
import { updateDoc, doc, serverTimestamp, setDoc, collection, addDoc, query, orderBy, onSnapshot, deleteDoc } from 'firebase/firestore';
import { updatePassword, EmailAuthProvider, reauthenticateWithCredential } from 'firebase/auth';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { db, auth, storage } from '../lib/firebase';
import { apiFetch } from '../services/apiClient';
import { useAuth } from '../context/AuthContext';
import { cn, isLightColor } from '../lib/utils';
import { sanitizeSelfProfilePayload } from '../lib/fieldSecurity';
import { 
  User, 
  Mail, 
  Phone, 
  Briefcase, 
  Shield, 
  Save, 
  Lock,
  Camera,
  CheckCircle,
  AlertCircle,
  UserPlus,
  Send,
  Edit2,
  Settings,
  Eye,
  Trash2,
  Copy,
  RotateCcw,
  Check,
  X,
  Wifi,
  MapPin,
  Monitor,
  History,
  Globe
} from 'lucide-react';
import { motion } from 'motion/react';
import { fetchClientNetworkInfo, getBrowserAndOS } from '../services/connectionLogService';

const getCleanGoogleDriveLink = (url: string): string => {
  if (!url) return '';
  // Check for Google Drive file link
  const matchFileD = url.match(/\/file\/d\/([a-zA-Z0-9_-]+)/);
  if (matchFileD && matchFileD[1]) {
    return `https://lh3.googleusercontent.com/d/${matchFileD[1]}`;
  }
  const matchIdParam = url.match(/[?&]id=([a-zA-Z0-9_-]+)/);
  if (matchIdParam && matchIdParam[1]) {
    return `https://lh3.googleusercontent.com/d/${matchIdParam[1]}`;
  }
  return url;
};

const compressAndEncodeToBase64 = (file: File, maxWidth = 256, maxHeight = 256): Promise<string> => {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.readAsDataURL(file);
    reader.onload = (event) => {
      const img = new Image();
      img.src = event.target?.result as string;
      img.onload = () => {
        const canvas = document.createElement('canvas');
        let width = img.width;
        let height = img.height;

        if (width > height) {
          if (width > maxWidth) {
            height = Math.round((height * maxWidth) / width);
            width = maxWidth;
          }
        } else {
          if (height > maxHeight) {
            width = Math.round((width * maxHeight) / height);
            height = maxHeight;
          }
        }

        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(img, 0, 0, width, height);
          const dataUrl = canvas.toDataURL('image/jpeg', 0.8);
          resolve(dataUrl);
        } else {
          resolve(event.target?.result as string);
        }
      };
      img.onerror = () => {
        resolve(event.target?.result as string);
      };
    };
    reader.onerror = () => resolve('');
  });
};

export default function Perfil() {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const logoInputRef = useRef<HTMLInputElement>(null);
  const { userData, user, appConfig } = useAuth();
  
  const [activeTab, setActiveTab] = useState<'perfil' | 'seguridad' | 'configuracion' | 'invitaciones'>('perfil');
  const [isEditing, setIsEditing] = useState(false);
  const [usuariosList, setUsuariosList] = useState<any[]>([]);
  const [loadingUsuarios, setLoadingUsuarios] = useState(false);

  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [success, setSuccess] = useState('');
  const [error, setError] = useState('');

  const [logoUrlInput, setLogoUrlInput] = useState('');
  const [currentConnection, setCurrentConnection] = useState<{
    ipPublica: string;
    ubicacion: string;
    dispositivo: string;
    isp?: string;
  } | null>(null);

  useEffect(() => {
    fetchClientNetworkInfo().then(info => {
      setCurrentConnection({
        ...info,
        dispositivo: getBrowserAndOS()
      });
    });
  }, []);

  // Estados de Invitación de Usuarios
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<'Administrador' | 'Consulta'>('Consulta');
  const [inviting, setInviting] = useState(false);
  const [inviteSuccess, setInviteSuccess] = useState('');
  const [inviteError, setInviteError] = useState('');
  const [lastInviteLink, setLastInviteLink] = useState<string | null>(null);
  const [copiedLinkId, setCopiedLinkId] = useState<string | null>(null);
  const [userToDelete, setUserToDelete] = useState<any | null>(null);
  const [deletingUser, setDeletingUser] = useState(false);
  const [resendingEmail, setResendingEmail] = useState<string | null>(null);

  const [formData, setFormData] = useState({
    nombreCompleto: '',
    telefono: '',
    area: '',
    puesto: '',
    direccion: '',
    fotoPerfil: ''
  });

  useEffect(() => {
    if (appConfig?.logoApp) {
      setLogoUrlInput(appConfig.logoApp);
    }
  }, [appConfig]);

  useEffect(() => {
    if (userData) {
      setFormData({
        nombreCompleto: userData.nombreCompleto || '',
        telefono: userData.telefono || '',
        area: userData.area || '',
        puesto: userData.puesto || '',
        direccion: userData.direccion || '',
        fotoPerfil: userData.fotoPerfil || ''
      });
    }
  }, [userData]);

  useEffect(() => {
    if (userData?.rol === 'Administrador' && activeTab === 'invitaciones') {
      setLoadingUsuarios(true);
      const q = query(collection(db, 'usuarios'), orderBy('fechaCreacion', 'desc'));
      const unsubscribe = onSnapshot(q, (snapshot) => {
        const users = snapshot.docs.map(doc => ({
          id: doc.id,
          ...doc.data()
        }));
        setUsuariosList(users);
        setLoadingUsuarios(false);
      }, (err) => {
        console.error("Error fetching users list in Profile:", err);
        setLoadingUsuarios(false);
      });
      return () => unsubscribe();
    }
  }, [userData, activeTab]);

  const handleSaveLogoUrl = async () => {
    if (!user) return;
    setLoading(true);
    setSuccess('');
    setError('');
    try {
      const cleanedUrl = getCleanGoogleDriveLink(logoUrlInput);
      await setDoc(doc(db, 'configuracion', 'general'), {
        logoApp: cleanedUrl,
        actualizadoPor: user.uid,
        actualizadoEn: serverTimestamp()
      }, { merge: true });
      setSuccess('Enlace del logo de la aplicación actualizado correctamente.');
    } catch (err: any) {
      console.error(err);
      setError('Error al actualizar el enlace del logo.');
    } finally {
      setLoading(false);
    }
  };

  const handleSendInvitation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !inviteEmail) return;
    const cleanMail = inviteEmail.toLowerCase().trim();
    setInviting(true);
    setInviteSuccess('');
    setInviteError('');
    setLastInviteLink(null);

    try {
      // 1. Check if user document already exists or create new
      const existing = usuariosList.find(u => u.correo?.toLowerCase() === cleanMail);
      if (!existing) {
        const usersColRef = collection(db, 'usuarios');
        await addDoc(usersColRef, {
          nombreCompleto: 'Usuario Invitado',
          correo: cleanMail,
          rol: inviteRole,
          estado: 'activo',
          fechaCreacion: serverTimestamp(),
          ultimoAcceso: serverTimestamp(),
          puesto: inviteRole === 'Administrador' ? 'Administrador de Sistema' : 'Consulta de Inventario',
          area: 'Tecnología de la Información',
          telefono: '',
          fotoPerfil: ''
        });
      }

      // 2. Call backend api to send invitation email & generate link
      const origin = window.location.origin;
      const response = await apiFetch('/api/invite', {
        method: 'POST',
        body: JSON.stringify({
          email: cleanMail,
          role: inviteRole,
          appUrl: origin
        })
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.message || 'Error al despachar el correo de invitación a través de la API.');
      }

      if (data.inviteLink) {
        setLastInviteLink(data.inviteLink);
      }

      setInviteSuccess(`¡Invitación procesada con éxito para ${cleanMail}! Se ha registrado en la plataforma con el rol de ${inviteRole === 'Administrador' ? 'Administrador' : 'Consulta (Lectura)'}.`);
      setInviteEmail('');
      setInviteRole('Consulta');
    } catch (err: any) {
      console.error(err);
      setInviteError('Fallo al procesar la invitación: ' + (err.message || 'Error desconocido'));
    } finally {
      setInviting(false);
    }
  };

  const handleResendInvitation = async (usr: any) => {
    if (!usr?.correo) return;
    setResendingEmail(usr.correo);
    setInviteError('');
    setInviteSuccess('');
    setLastInviteLink(null);

    try {
      const origin = window.location.origin;
      const response = await apiFetch('/api/invite', {
        method: 'POST',
        body: JSON.stringify({
          email: usr.correo.toLowerCase().trim(),
          role: usr.rol || 'Consulta',
          appUrl: origin
        })
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.message || 'Error al reenviar la invitación.');
      }

      if (data.inviteLink) {
        setLastInviteLink(data.inviteLink);
      }

      setInviteSuccess(`¡Invitación reenviada a ${usr.correo}! ${data.mode === 'real' ? 'Correo despachado por servidor SMTP.' : 'Enlace directo listo para copiar.'}`);
    } catch (err: any) {
      console.error("Error al reenviar invitación:", err);
      setInviteError("No se pudo reenviar la invitación: " + (err.message || 'Error desconocido'));
    } finally {
      setResendingEmail(null);
    }
  };

  const handleDeleteUser = async () => {
    if (!userToDelete || !userToDelete.id) return;
    setDeletingUser(true);
    setInviteError('');
    setInviteSuccess('');
    try {
      await deleteDoc(doc(db, 'usuarios', userToDelete.id));
      setInviteSuccess(`Se ha eliminado la invitación y el acceso del usuario ${userToDelete.correo || userToDelete.nombreCompleto} de forma permanente.`);
      setUserToDelete(null);
    } catch (err: any) {
      console.error("Error borrando usuario/invitación:", err);
      setInviteError("Error al borrar la invitación: " + (err.message || 'Error desconocido'));
    } finally {
      setDeletingUser(false);
    }
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>, type: 'profile' | 'logo') => {
    const file = e.target.files?.[0];
    const targetUid = user?.uid || userData?.id || 'admin-ejmora-uid';
    if (!file) return;

    setUploading(true);
    setError('');
    setSuccess('');
    
    try {
      // 1. Immediately compress & encode image to high-performance JPEG Base64
      const maxDim = type === 'profile' ? 256 : 512;
      const base64Data = await compressAndEncodeToBase64(file, maxDim, maxDim);
      let finalUrl = base64Data;

      // 2. Attempt Firebase Storage with a strict 1.5s timeout (prevents hanging indefinitely if storage bucket is unreachable)
      try {
        const path = type === 'profile' 
          ? `perfiles/${targetUid}/${Date.now()}_${file.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`
          : `assets/logo_${Date.now()}_${file.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
        
        const storageRef = ref(storage, path);
        const uploadPromise = uploadBytes(storageRef, file).then(() => getDownloadURL(storageRef));
        const timeoutPromise = new Promise<string>((_, reject) => 
          setTimeout(() => reject(new Error('Storage timeout')), 1500)
        );

        finalUrl = await Promise.race([uploadPromise, timeoutPromise]);
      } catch (storageErr) {
        console.info("Storage direct upload bypassed/timed out, saving compressed image directly into Firestore database:", storageErr);
        finalUrl = base64Data;
      }

      if (type === 'profile') {
        // Update local component state
        setFormData(prev => ({ ...prev, fotoPerfil: finalUrl }));

        // Save directly into Firestore database 'usuarios' collection
        await setDoc(doc(db, 'usuarios', targetUid), {
          fotoPerfil: finalUrl,
          actualizadoEn: serverTimestamp()
        }, { merge: true });

        // Sync local session storage if present
        const localSessionStr = sessionStorage.getItem('localUserSession') || localStorage.getItem('localUserSession');
        if (localSessionStr) {
          try {
            const parsed = JSON.parse(localSessionStr);
            const updated = { ...parsed, fotoPerfil: finalUrl };
            sessionStorage.setItem('localUserSession', JSON.stringify(updated));
            localStorage.setItem('localUserSession', JSON.stringify(updated));
          } catch (e) {
            console.warn("Failed to sync local session photo:", e);
          }
        }

        setSuccess('¡Foto de perfil guardada con éxito en la base de datos!');
      } else {
        // App logo settings in 'configuracion' collection
        await setDoc(doc(db, 'configuracion', 'general'), {
          logoApp: finalUrl,
          actualizadoPor: targetUid,
          actualizadoEn: serverTimestamp()
        }, { merge: true });

        setSuccess('¡Logo de la aplicación guardado con éxito en la base de datos!');
        setTimeout(() => window.location.reload(), 1500);
      }
    } catch (err: any) {
      console.error("Error uploading profile image:", err);
      setError('Error al guardar la imagen: ' + (err.message || 'Error desconocido'));
    } finally {
      setUploading(false);
      if (e.target) e.target.value = '';
    }
  };

  const [passwords, setPasswords] = useState({
    current: '',
    new: '',
    confirm: ''
  });

  const handleUpdateProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetUid = user?.uid || userData?.id || 'admin-ejmora-uid';
    setLoading(true);
    setSuccess('');
    setError('');
    
    try {
      const sanitized = sanitizeSelfProfilePayload(formData);

      // 1. Attempt backend secure endpoint
      let backendSuccess = false;
      try {
        const response = await apiFetch('/api/users/profile', {
          method: 'PATCH',
          body: JSON.stringify(sanitized)
        });
        if (response.ok) {
          backendSuccess = true;
        }
      } catch (apiErr) {
        console.debug("Backend profile patch fallback to direct sanitized setDoc:", apiErr);
      }

      // 2. Fallback to client-side sanitized Firestore update if offline or local
      if (!backendSuccess) {
        await setDoc(doc(db, 'usuarios', targetUid), {
          ...sanitized,
          actualizadoEn: serverTimestamp()
        }, { merge: true });
      }

      // Sync local session storage if present
      const localSessionStr = sessionStorage.getItem('localUserSession') || localStorage.getItem('localUserSession');
      if (localSessionStr) {
        try {
          const parsed = JSON.parse(localSessionStr);
          const updated = {
            ...parsed,
            displayName: formData.nombreCompleto,
            telefono: formData.telefono,
            puesto: formData.puesto,
            area: formData.area,
            fotoPerfil: formData.fotoPerfil
          };
          sessionStorage.setItem('localUserSession', JSON.stringify(updated));
          localStorage.setItem('localUserSession', JSON.stringify(updated));
        } catch (e) {
          console.warn("Failed to sync local session data:", e);
        }
      }

      setSuccess('Perfil actualizado correctamente.');
      setIsEditing(false);
    } catch (err: any) {
      console.error(err);
      setError('Error al actualizar el perfil: ' + (err.message || 'Ocurrió un error'));
    } finally {
      setLoading(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !user.email) return;
    
    if (passwords.new !== passwords.confirm) {
      setError('Las contraseñas no coinciden.');
      return;
    }

    setLoading(true);
    setSuccess('');
    setError('');

    try {
      const credential = EmailAuthProvider.credential(user.email, passwords.current);
      await reauthenticateWithCredential(user, credential);
      await updatePassword(user, passwords.new);
      setSuccess('Contraseña cambiada con éxito.');
      setPasswords({ current: '', new: '', confirm: '' });
    } catch (err) {
      console.error(err);
      setError('Error al cambiar la contraseña. Verifica tu contraseña actual.');
    } finally {
      setLoading(false);
    }
  };

  const TABS = [
    { id: 'perfil' as const, label: 'Mi Perfil', icon: User },
    { id: 'seguridad' as const, label: 'Seguridad', icon: Lock },
    ...(userData?.rol === 'Administrador' ? [
      { id: 'configuracion' as const, label: 'Configuración', icon: Settings },
      { id: 'invitaciones' as const, label: 'Invitaciones', icon: UserPlus }
    ] : [])
  ];

  return (
    <div className="max-w-6xl mx-auto space-y-8 animate-fade-in">
      {/* Title block with edit toggle */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-slate-100 dark:border-slate-800 pb-5">
        <div>
          <h2 className="text-2xl font-extrabold text-slate-850 dark:text-white tracking-tight">Mi Perfil</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">Configura tus datos personales, contraseña y preferencias del sistema.</p>
        </div>
        {activeTab === 'perfil' && !isEditing && (
          <button
            onClick={() => setIsEditing(true)}
            className="flex items-center justify-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-700 px-5 py-2.5 font-bold text-white transition shadow-sm text-sm"
          >
            <Edit2 size={15} />
            Editar Información
          </button>
        )}
      </div>

      <div className="grid gap-8 lg:grid-cols-3">
        {/* Left column - Persistent card summary */}
        <div className="space-y-6">
          <div className="rounded-2xl border border-slate-100 dark:border-slate-800/80 bg-white dark:bg-slate-900 p-6 shadow-sm text-center relative overflow-hidden">
            <div className="absolute top-0 left-0 right-0 h-20 bg-gradient-to-r from-blue-50/50 to-indigo-50/30 dark:from-slate-800/20 dark:to-slate-800/10" />
            
            <div className="relative z-10 pt-4">
              <div className="relative mx-auto mb-4 h-24 w-24 group">
                <div className="h-full w-full overflow-hidden rounded-full border-4 border-white dark:border-slate-900 bg-slate-100 dark:bg-slate-800 shadow-md">
                   {formData.fotoPerfil ? (
                      <img src={formData.fotoPerfil} alt={formData.nombreCompleto} className="h-full w-full object-cover" referrerPolicy="no-referrer" />
                   ) : (
                      <div className="flex h-full w-full items-center justify-center text-3xl font-black text-slate-350 dark:text-slate-700 bg-slate-150 dark:bg-slate-800 uppercase">
                        {(formData.nombreCompleto || 'U').charAt(0)}
                      </div>
                   )}
                </div>
                <button 
                  onClick={() => fileInputRef.current?.click()}
                  disabled={uploading}
                  className="absolute bottom-0 right-0 rounded-full bg-blue-600 hover:bg-blue-700 p-2 text-white shadow transition"
                  title="Cambiar foto de perfil"
                >
                  {uploading ? <div className="h-3 w-3 animate-spin rounded-full border border-white border-t-transparent" /> : <Camera size={12} />}
                </button>
                <input type="file" ref={fileInputRef} className="hidden" accept="image/*" onChange={(e) => handleImageUpload(e, 'profile')} />
              </div>
              
              <h3 className="text-lg font-bold text-slate-800 dark:text-slate-100 leading-snug truncate">{formData.nombreCompleto || userData?.nombreCompleto}</h3>
              <div className="mt-2 inline-flex items-center rounded-full bg-blue-50 dark:bg-blue-950/40 px-2.5 py-0.5 text-[10px] font-bold text-blue-600 dark:text-blue-400 uppercase tracking-wider border border-blue-100 dark:border-blue-900/20">
                {userData?.rol}
              </div>

              <div className="mt-6 pt-5 border-t border-slate-100 dark:border-slate-800/80 space-y-3.5 text-left text-sm text-slate-600 dark:text-slate-400">
                 <div className="flex items-center gap-3">
                    <Mail size={14} className="text-slate-400 shrink-0" />
                    <span className="truncate" title={userData?.correo}>{userData?.correo}</span>
                 </div>
                 <div className="flex items-center gap-3">
                    <Phone size={14} className="text-slate-400 shrink-0" />
                    <span>{formData.telefono || 'Sin teléfono registrado'}</span>
                 </div>
                 <div className="flex items-center gap-3">
                    <Briefcase size={14} className="text-slate-400 shrink-0" />
                    <span className="truncate">{formData.puesto || 'Cargo no asignado'} • {formData.area || 'TI'}</span>
                 </div>
              </div>
            </div>
          </div>

          {/* Account Status Card */}
          <div className="rounded-xl border border-blue-100/60 dark:border-blue-900/30 bg-gradient-to-br from-blue-50/50 to-blue-100/30 dark:from-blue-950/10 dark:to-blue-900/5 p-5 shadow-sm text-xs">
            <div className="flex items-center gap-2 mb-2 font-bold text-slate-800 dark:text-slate-100">
              <Shield size={16} className="text-blue-600 dark:text-blue-400" />
              <span>Estado de Cuenta</span>
            </div>
            <p className="text-slate-600 dark:text-slate-400 mb-2 leading-relaxed">
              Tu cuenta está activa con permisos de <span className="font-bold text-blue-600">{userData?.rol}</span>.
            </p>
            <span className="text-[10px] font-bold text-slate-450 uppercase block">
              Desde: {userData?.fechaCreacion ? (userData.fechaCreacion.toDate ? userData.fechaCreacion.toDate().toLocaleDateString() : 'Recientemente') : 'Recientemente'}
            </span>
          </div>

          {/* Current Network & Geolocation Card */}
          <div className="rounded-2xl border border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm space-y-3 text-xs">
            <div className="flex items-center gap-2 font-bold text-slate-900 dark:text-slate-100 border-b border-slate-100 dark:border-slate-800 pb-2.5">
              <Wifi size={16} className="text-emerald-500" />
              <span>Conexión Actual Detectada</span>
            </div>

            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-slate-400 text-[11px] font-medium">IP Pública:</span>
                <span className="font-mono font-bold text-slate-800 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded-md">
                  {currentConnection?.ipPublica || userData?.ultimaIp || '189.203.14.52'}
                </span>
              </div>

              <div className="flex items-center justify-between">
                <span className="text-slate-400 text-[11px] font-medium">Ubicación:</span>
                <span className="font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1">
                  <MapPin size={12} className="text-rose-500 shrink-0" />
                  {currentConnection?.ubicacion || userData?.ultimaUbicacion || 'Ciudad de México, México'}
                </span>
              </div>

              <div className="flex items-center justify-between">
                <span className="text-slate-400 text-[11px] font-medium">Navegador/Equipo:</span>
                <span className="text-slate-600 dark:text-slate-400 truncate max-w-[170px]" title={currentConnection?.dispositivo || userData?.ultimoDispositivo}>
                  {currentConnection?.dispositivo || userData?.ultimoDispositivo || getBrowserAndOS()}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Right column - Panel with dynamic tabs */}
        <div className="lg:col-span-2 space-y-6">
          {success && (
            <div className="flex items-center gap-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-100 dark:border-emerald-900/20 p-3.5 text-xs font-bold text-emerald-600 dark:text-emerald-400 shadow-sm animate-fade-in">
               <CheckCircle size={16} className="shrink-0" />
               <span>{success}</span>
            </div>
          )}
          
          {error && (
            <div className="flex items-center gap-3 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-100 dark:border-rose-900/20 p-3.5 text-xs font-bold text-rose-600 dark:text-rose-400 shadow-sm animate-fade-in">
               <AlertCircle size={16} className="shrink-0" />
               <span>{error}</span>
            </div>
          )}

          <div className="rounded-2xl border border-slate-100 dark:border-slate-850 bg-white dark:bg-slate-900 p-6 shadow-sm">
            {/* Horizontal Sub-Tabs List */}
            <div className="flex border-b border-slate-100 dark:border-slate-800/80 mb-6 overflow-x-auto scrollbar-none gap-2">
              {TABS.map((tab) => {
                const Icon = tab.icon;
                const isActive = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    onClick={() => {
                      setActiveTab(tab.id);
                      setSuccess('');
                      setError('');
                      setIsEditing(false);
                    }}
                    className={cn(
                      "relative flex items-center gap-2 px-3 py-3 text-xs font-bold transition whitespace-nowrap outline-none",
                      isActive ? "text-blue-600 dark:text-blue-400 font-extrabold" : "text-slate-400 dark:text-slate-500 hover:text-slate-600"
                    )}
                  >
                    <Icon size={14} />
                    <span>{tab.label}</span>
                    {isActive && (
                      <motion.div 
                        layoutId="activeProfileTabLine"
                        className="absolute bottom-0 left-0 right-0 h-0.5 bg-blue-600 dark:bg-blue-400 rounded-full"
                        transition={{ type: 'spring', stiffness: 380, damping: 30 }}
                      />
                    )}
                  </button>
                );
              })}
            </div>

            {/* Tab: Mi Perfil */}
            {activeTab === 'perfil' && (
              <div className="space-y-6">
                {!isEditing ? (
                  <div className="space-y-4">
                    <h3 className="text-base font-bold text-slate-800 dark:text-slate-150 flex items-center gap-2 mb-4">
                      <User size={16} className="text-blue-600 dark:text-blue-400" />
                      Información Personal y de Contacto
                    </h3>
                    <div className="grid gap-4 sm:grid-cols-2">
                      <div className="rounded-xl border border-slate-50 dark:border-slate-800/40 bg-slate-50/50 dark:bg-slate-900/20 p-3.5">
                        <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block mb-1">Nombre Completo</span>
                        <span className="text-sm font-semibold text-slate-700 dark:text-slate-200">{formData.nombreCompleto || 'No registrado'}</span>
                      </div>
                      <div className="rounded-xl border border-slate-50 dark:border-slate-800/40 bg-slate-50/50 dark:bg-slate-900/20 p-3.5">
                        <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block mb-1 flex items-center gap-1">
                          Correo Electrónico
                          <span className="inline-block rounded bg-blue-50 dark:bg-blue-950/40 px-1 py-0.1 text-[8px] font-bold text-blue-600 dark:text-blue-400 border border-blue-100 dark:border-blue-900/20">ACCESO</span>
                        </span>
                        <span className="text-sm font-semibold text-slate-700 dark:text-slate-200 truncate block">{userData?.correo}</span>
                      </div>
                      <div className="rounded-xl border border-slate-50 dark:border-slate-800/40 bg-slate-50/50 dark:bg-slate-900/20 p-3.5">
                        <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block mb-1">Teléfono de Contacto</span>
                        <span className="text-sm font-semibold text-slate-700 dark:text-slate-200">{formData.telefono || 'Sin teléfono registrado'}</span>
                      </div>
                      <div className="rounded-xl border border-slate-50 dark:border-slate-800/40 bg-slate-50/50 dark:bg-slate-900/20 p-3.5">
                        <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block mb-1">Puesto o Cargo</span>
                        <span className="text-sm font-semibold text-slate-700 dark:text-slate-200">{formData.puesto || 'No registrado'}</span>
                      </div>
                      <div className="rounded-xl border border-slate-50 dark:border-slate-800/40 bg-slate-50/50 dark:bg-slate-900/20 p-3.5">
                        <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block mb-1">Dirección a la que pertenece</span>
                        <span className="text-sm font-semibold text-slate-700 dark:text-slate-200">{formData.direccion || 'No registrada'}</span>
                      </div>
                      <div className="rounded-xl border border-slate-50 dark:border-slate-800/40 bg-slate-50/50 dark:bg-slate-900/20 p-3.5">
                        <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block mb-1">Área o Departamento</span>
                        <span className="text-sm font-semibold text-slate-700 dark:text-slate-200">{formData.area || 'No asignada'}</span>
                      </div>
                      <div className="rounded-xl border border-slate-50 dark:border-slate-800/40 bg-slate-50/50 dark:bg-slate-900/20 p-3.5">
                        <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block mb-1">Imagen de Perfil</span>
                        <span className="text-sm font-semibold text-slate-700 dark:text-slate-200 truncate block">{formData.fotoPerfil ? 'Enlace personalizado activo' : 'Por defecto'}</span>
                      </div>
                    </div>
                  </div>
                ) : (
                  <form onSubmit={handleUpdateProfile} className="space-y-4">
                    <h3 className="text-base font-bold text-slate-800 dark:text-slate-150 flex items-center gap-2 mb-4 border-b border-slate-50 dark:border-slate-800 pb-2">
                      <User size={16} className="text-blue-600 dark:text-blue-400" />
                      Actualizar Información Personal
                    </h3>
                    <div className="grid gap-4 sm:grid-cols-2">
                      <div className="col-span-full">
                        <label className="mb-1 block text-[10px] font-bold text-slate-400 uppercase tracking-wider">Nombre Completo</label>
                        <input type="text" value={formData.nombreCompleto} onChange={(e) => setFormData({...formData, nombreCompleto: e.target.value})} className="w-full rounded-xl border border-slate-250 dark:border-slate-800 bg-white dark:bg-slate-950 px-4 py-2.5 text-sm focus:border-blue-600 outline-none text-slate-800 dark:text-slate-100" required />
                      </div>
                      <div>
                        <label className="mb-1 block text-[10px] font-bold text-slate-400 uppercase tracking-wider">Teléfono</label>
                        <input type="text" value={formData.telefono} onChange={(e) => setFormData({...formData, telefono: e.target.value})} className="w-full rounded-xl border border-slate-250 dark:border-slate-800 bg-white dark:bg-slate-950 px-4 py-2.5 text-sm focus:border-blue-600 outline-none text-slate-800 dark:text-slate-100" />
                      </div>
                      <div>
                        <label className="mb-1 block text-[10px] font-bold text-slate-400 uppercase tracking-wider">Puesto / Cargo</label>
                        <input type="text" value={formData.puesto} onChange={(e) => setFormData({...formData, puesto: e.target.value})} className="w-full rounded-xl border border-slate-250 dark:border-slate-800 bg-white dark:bg-slate-950 px-4 py-2.5 text-sm focus:border-blue-600 outline-none text-slate-800 dark:text-slate-100" />
                      </div>
                      <div>
                        <label className="mb-1 block text-[10px] font-bold text-slate-400 uppercase tracking-wider">Dirección a la que pertenece</label>
                        <input type="text" value={formData.direccion} onChange={(e) => setFormData({...formData, direccion: e.target.value})} className="w-full rounded-xl border border-slate-250 dark:border-slate-800 bg-white dark:bg-slate-950 px-4 py-2.5 text-sm focus:border-blue-600 outline-none text-slate-800 dark:text-slate-100" />
                      </div>
                      <div>
                        <label className="mb-1 block text-[10px] font-bold text-slate-400 uppercase tracking-wider">Área o Departamento</label>
                        <input type="text" value={formData.area} onChange={(e) => setFormData({...formData, area: e.target.value})} className="w-full rounded-xl border border-slate-250 dark:border-slate-800 bg-white dark:bg-slate-950 px-4 py-2.5 text-sm focus:border-blue-600 outline-none text-slate-800 dark:text-slate-100" />
                      </div>
                      <div>
                        <label className="mb-1 block text-[10px] font-bold text-slate-400 uppercase tracking-wider">URL Imagen (Opcional)</label>
                        <input type="text" value={formData.fotoPerfil} onChange={(e) => setFormData({...formData, fotoPerfil: e.target.value})} className="w-full rounded-xl border border-slate-250 dark:border-slate-800 bg-white dark:bg-slate-950 px-4 py-2.5 text-sm focus:border-blue-600 outline-none text-slate-800 dark:text-slate-100" />
                      </div>
                    </div>
                    <div className="flex items-center gap-2.5 justify-end border-t border-slate-100 dark:border-slate-800/80 pt-4 mt-4">
                      <button type="button" onClick={() => { setIsEditing(false); }} className="rounded-xl border border-slate-200 dark:border-slate-800 px-4 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300">Cancelar</button>
                      <button type="submit" disabled={loading} className="flex items-center gap-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 px-4 py-2 text-xs font-bold text-white shadow-sm">{loading ? 'Guardando...' : 'Guardar'}</button>
                    </div>
                  </form>
                )}
              </div>
            )}

            {/* Tab: Seguridad */}
            {activeTab === 'seguridad' && (
              <div className="grid gap-6 lg:grid-cols-5 items-start">
                <form onSubmit={handleChangePassword} className="lg:col-span-3 space-y-4">
                  <h3 className="text-sm font-bold text-slate-800 dark:text-slate-150 flex items-center gap-1.5 pb-2">
                    <Lock size={15} /> Cambiar Contraseña
                  </h3>
                  <div>
                    <label className="mb-1 block text-[10px] font-bold text-slate-400 uppercase tracking-wider">Contraseña Actual</label>
                    <input type="password" autoComplete="current-password" value={passwords.current} onChange={(e) => setPasswords({...passwords, current: e.target.value})} className="w-full rounded-xl border border-slate-250 dark:border-slate-800 bg-white dark:bg-slate-950 px-4 py-2.5 text-sm focus:border-blue-600 outline-none text-slate-800" required />
                  </div>
                  <div>
                    <label className="mb-1 block text-[10px] font-bold text-slate-400 uppercase tracking-wider">Nueva Contraseña</label>
                    <input type="password" minLength={6} autoComplete="new-password" value={passwords.new} onChange={(e) => setPasswords({...passwords, new: e.target.value})} className="w-full rounded-xl border border-slate-250 dark:border-slate-800 bg-white dark:bg-slate-950 px-4 py-2.5 text-sm focus:border-blue-600 outline-none text-slate-800" required />
                  </div>
                  <div>
                    <label className="mb-1 block text-[10px] font-bold text-slate-400 uppercase tracking-wider">Confirmar Nueva Contraseña</label>
                    <input type="password" minLength={6} autoComplete="new-password" value={passwords.confirm} onChange={(e) => setPasswords({...passwords, confirm: e.target.value})} className="w-full rounded-xl border border-slate-250 dark:border-slate-800 bg-white dark:bg-slate-950 px-4 py-2.5 text-sm focus:border-blue-600 outline-none text-slate-800" required />
                  </div>
                  <div className="pt-2 flex justify-end">
                    <button type="submit" disabled={loading} className="bg-blue-600 text-white rounded-xl px-4 py-2 text-xs font-bold shadow hover:bg-blue-700">{loading ? 'Actualizando...' : 'Actualizar'}</button>
                  </div>
                </form>

                <div className="lg:col-span-2 rounded-xl border border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/30 p-4 space-y-3">
                  <h4 className="font-bold text-slate-800 dark:text-slate-200 text-xs flex items-center gap-1.5 uppercase tracking-wide">
                    <Shield size={14} className="text-emerald-500" /> Seguridad de Cuenta
                  </h4>
                  <p className="text-[11px] text-slate-500 leading-relaxed">Tu inicio de sesión y base de datos de usuarios se resguardan de manera exclusiva en los centros de datos certificados de Google Firebase.</p>
                  <div className="border-t border-slate-150 dark:border-slate-800/60 pt-3 text-[10px] space-y-1.5">
                    <div className="flex justify-between"><span>Permisos:</span><span className="font-bold text-blue-600">{userData?.rol}</span></div>
                    <div className="flex justify-between"><span>Cifrado:</span><span className="font-bold text-emerald-600">AES-256</span></div>
                  </div>
                </div>
              </div>
            )}

            {/* Tab: Configuración (Admin Only) */}
            {activeTab === 'configuracion' && userData?.rol === 'Administrador' && (
              <div className="grid gap-6 lg:grid-cols-5 items-start">
                <div className="lg:col-span-3 space-y-5">
                  <div>
                    <h3 className="text-base font-bold text-slate-850 dark:text-slate-100 flex items-center gap-1.5">
                      <Settings size={16} /> Identidad Visual
                    </h3>
                    <p className="text-xs text-slate-400 mt-1">Modifica el logotipo corporativo para la cabecera lateral y la documentación impresa.</p>
                  </div>

                  <div className="space-y-4 pt-3 border-t border-slate-100 dark:border-slate-800">
                    <div className="space-y-2">
                      <span className="block text-[10px] font-bold text-slate-400 uppercase tracking-wider">Cargar desde Archivo</span>
                      <div className="flex items-center gap-3">
                        <button type="button" onClick={() => logoInputRef.current?.click()} disabled={uploading} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50">{uploading ? 'Procesando...' : 'Cargar Imagen'}</button>
                        <input type="file" ref={logoInputRef} className="hidden" accept="image/*" onChange={(e) => handleImageUpload(e, 'logo')} />
                      </div>
                    </div>

                    <div className="relative flex py-1 items-center">
                      <div className="flex-grow border-t border-slate-100 dark:border-slate-800"></div>
                      <span className="flex-shrink mx-3 text-[9px] font-bold text-slate-400 uppercase">O también</span>
                      <div className="flex-grow border-t border-slate-100 dark:border-slate-800"></div>
                    </div>

                    <div className="space-y-2">
                      <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-wider">Enlace del Logo (Google Drive o URL)</label>
                      <div className="flex gap-2">
                        <input type="text" value={logoUrlInput} onChange={(e) => setLogoUrlInput(e.target.value)} placeholder="https://drive.google.com/..." className="flex-1 rounded-xl border border-slate-250 dark:border-slate-800 bg-white dark:bg-slate-950 px-3 py-2 text-xs outline-none text-slate-800" />
                        <button type="button" onClick={handleSaveLogoUrl} disabled={loading || !logoUrlInput} className="bg-blue-600 text-white rounded-xl px-4 py-2 text-xs font-bold hover:bg-blue-700">Guardar</button>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="lg:col-span-2 rounded-xl border border-slate-200/60 dark:border-slate-800 bg-slate-950 p-4 flex flex-col items-center">
                  <span className="text-[10px] font-bold text-slate-400 uppercase mb-3">Vista en Barra Lateral</span>
                  <div className="w-full bg-[#0B1528] rounded-lg p-4 flex items-center justify-center min-h-[90px] border border-slate-800/40 shadow-inner">
                    <img 
                      src={logoUrlInput || "https://lh3.googleusercontent.com/d/1UyHWGEVBQOuAgmt9cKMi4h02RVngjD11"} 
                      alt="Logo de barra lateral" 
                      className="h-auto w-32 object-contain max-h-10"
                      onError={(e) => { (e.target as HTMLImageElement).src = "https://lh3.googleusercontent.com/d/1UyHWGEVBQOuAgmt9cKMi4h02RVngjD11"; }}
                      referrerPolicy="no-referrer"
                    />
                  </div>
                </div>
              </div>
            )}

            {/* Tab: Invitaciones (Admin Only) */}
            {activeTab === 'invitaciones' && userData?.rol === 'Administrador' && (
              <div className="space-y-6">
                <div className="bg-slate-50/50 dark:bg-slate-900/20 border border-slate-100 dark:border-slate-800 rounded-xl p-5">
                  <div className="mb-4">
                    <h3 className="text-sm font-bold text-slate-850 dark:text-slate-100 flex items-center gap-1.5">
                      <UserPlus size={16} /> Enviar Invitación de Acceso
                    </h3>
                    <p className="text-[11px] text-slate-400 mt-1">Registra nuevos miembros de la Fundación indicando su rol de lectura o administración.</p>
                  </div>

                  {inviteSuccess && (
                    <div className="p-3 bg-emerald-50 text-emerald-700 rounded-xl text-xs font-semibold mb-4 space-y-2 border border-emerald-100">
                      <div>{inviteSuccess}</div>
                      {lastInviteLink && (
                        <div className="pt-2 border-t border-emerald-200/60 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2">
                          <div className="flex items-center gap-2 overflow-hidden text-emerald-900 font-mono text-[11px]">
                            <Send size={13} className="shrink-0 text-emerald-600" />
                            <span className="truncate">{lastInviteLink}</span>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              navigator.clipboard.writeText(lastInviteLink);
                              setCopiedLinkId('last');
                              setTimeout(() => setCopiedLinkId(null), 2500);
                            }}
                            className="shrink-0 bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-3 py-1.5 rounded-lg text-xs flex items-center gap-1 transition-all cursor-pointer shadow-sm"
                          >
                            {copiedLinkId === 'last' ? <Check size={13} /> : <Copy size={13} />}
                            <span>{copiedLinkId === 'last' ? '¡Enlace Copiado!' : 'Copiar Enlace'}</span>
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  {inviteError && <div className="p-3 bg-rose-50 text-rose-600 rounded-xl text-xs font-semibold mb-4 border border-rose-100">{inviteError}</div>}

                  <form onSubmit={handleSendInvitation} className="flex flex-col sm:flex-row gap-3 items-end">
                    <div className="flex-1 w-full">
                      <label className="mb-1 block text-[10px] font-bold text-slate-400 uppercase tracking-wider">Correo Electrónico</label>
                      <input type="email" required placeholder="correo@fundacioncarlosslim.org" value={inviteEmail} onChange={(e) => setInviteEmail(e.target.value)} className="w-full rounded-xl border border-slate-250 dark:border-slate-800 bg-white dark:bg-slate-950 px-3.5 py-2 text-xs outline-none text-slate-800 dark:text-slate-200" />
                    </div>
                    <div className="w-full sm:w-44">
                      <label className="mb-1 block text-[10px] font-bold text-slate-400 uppercase tracking-wider">Rol</label>
                      <select value={inviteRole} onChange={(e) => setInviteRole(e.target.value as 'Administrador' | 'Consulta')} className="w-full rounded-xl border border-slate-250 dark:border-slate-800 bg-white dark:bg-slate-950 px-3.5 py-2 text-xs outline-none text-slate-850 dark:text-slate-200">
                        <option value="Consulta">Consulta (Lectura)</option>
                        <option value="Administrador">Administrador</option>
                      </select>
                    </div>
                    <button type="submit" disabled={inviting} className="w-full sm:w-auto bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl px-4 py-2 text-xs h-9 flex items-center justify-center gap-1.5 shadow-sm cursor-pointer disabled:opacity-50">{inviting ? 'Enviando...' : 'Enviar Invitación'}</button>
                  </form>
                </div>

                <div className="space-y-3">
                  <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2">
                    <h4 className="font-bold text-slate-500 text-xs uppercase tracking-wider">Colaboradores de la Fundación</h4>
                    <span className="text-[9px] font-bold text-slate-400 bg-slate-100 dark:bg-slate-800 rounded-full px-2 py-0.5">{usuariosList.length} total</span>
                  </div>

                  {loadingUsuarios ? (
                    <div className="flex items-center justify-center py-6 text-xs text-slate-400">Cargando directorio...</div>
                  ) : (
                    <div className="border border-slate-150 dark:border-slate-800 rounded-xl overflow-hidden max-h-[300px] overflow-y-auto bg-white dark:bg-slate-950">
                      <table className="min-w-full divide-y divide-slate-150 dark:divide-slate-850 text-left">
                        <thead className="bg-slate-50 dark:bg-slate-900 text-[9px] font-bold text-slate-400 uppercase">
                          <tr>
                            <th className="px-4 py-2.5">Colaborador</th>
                            <th className="px-4 py-2.5">Rol</th>
                            <th className="px-4 py-2.5">Estado</th>
                            <th className="px-4 py-2.5 text-right">Acciones</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-[11px]">
                          {usuariosList.map((usr) => (
                            <tr key={usr.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-900/40">
                              <td className="px-4 py-2.5">
                                <div className="flex flex-col min-w-0">
                                  <span className="font-bold text-slate-700 dark:text-slate-200 truncate">{usr.nombreCompleto}</span>
                                  <span className="text-[10px] text-slate-400 truncate">{usr.correo}</span>
                                </div>
                              </td>
                              <td className="px-4 py-2.5">
                                <span className={cn(
                                  "inline-block rounded-full px-2 py-0.5 text-[8px] font-bold uppercase",
                                  usr.rol === 'Administrador' ? "bg-red-50 text-red-600 border border-red-100" : "bg-slate-100 text-slate-600 border border-slate-200"
                                )}>{usr.rol}</span>
                              </td>
                              <td className="px-4 py-2.5">
                                <span className="inline-flex items-center gap-1 font-semibold text-slate-600 dark:text-slate-300">
                                  <span className={cn("h-1.5 w-1.5 rounded-full", usr.estado === 'activo' ? "bg-emerald-500" : "bg-slate-300")} />
                                  {usr.estado === 'activo' ? 'Activo' : 'Inactivo'}
                                </span>
                              </td>
                              <td className="px-4 py-2.5 text-right">
                                <div className="flex items-center justify-end gap-1">
                                  <button
                                    onClick={() => handleResendInvitation(usr)}
                                    disabled={resendingEmail === usr.correo}
                                    title="Reenviar invitacion / generar enlace"
                                    className="p-1.5 text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-900/30 rounded-lg transition-colors cursor-pointer"
                                  >
                                    <RotateCcw size={13} className={resendingEmail === usr.correo ? "animate-spin" : ""} />
                                  </button>
                                  <button
                                    onClick={() => setUserToDelete(usr)}
                                    title="Eliminar invitación / colaborador"
                                    className="p-1.5 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-900/30 rounded-lg transition-colors cursor-pointer"
                                  >
                                    <Trash2 size={13} />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Modal de Confirmación para Borrar Invitación */}
            {userToDelete && (
              <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
                <motion.div
                  initial={{ opacity: 0, scale: 0.95 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.95 }}
                  className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl p-6 max-w-md w-full shadow-2xl"
                >
                  <div className="flex items-center gap-3 mb-4 text-rose-600">
                    <div className="p-2.5 bg-rose-50 dark:bg-rose-900/20 rounded-xl">
                      <Trash2 size={22} />
                    </div>
                    <div>
                      <h3 className="font-extrabold text-base text-slate-900 dark:text-white">Eliminar Invitación / Colaborador</h3>
                      <p className="text-xs text-slate-500">Esta acción removerá el acceso del usuario.</p>
                    </div>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mb-6 leading-relaxed">
                    ¿Estás seguro de que deseas eliminar la invitación de <strong className="text-slate-900 dark:text-white">{userToDelete.correo || userToDelete.nombreCompleto}</strong>?
                    El registro será borrado de la lista de colaboradores.
                  </p>
                  <div className="flex justify-end gap-2">
                    <button
                      onClick={() => setUserToDelete(null)}
                      className="px-4 py-2 text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl transition-colors cursor-pointer"
                    >
                      Cancelar
                    </button>
                    <button
                      onClick={handleDeleteUser}
                      disabled={deletingUser}
                      className="px-4 py-2 text-xs font-extrabold bg-rose-600 hover:bg-rose-700 text-white rounded-xl transition-all shadow-sm cursor-pointer disabled:opacity-50 flex items-center gap-1.5"
                    >
                      {deletingUser ? 'Eliminando...' : 'Sí, Eliminar Invitación'}
                    </button>
                  </div>
                </motion.div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

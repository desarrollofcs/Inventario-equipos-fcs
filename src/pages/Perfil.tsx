import React, { useState, useRef, useEffect } from 'react';
import { updateDoc, doc, serverTimestamp, setDoc, collection, query, onSnapshot } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { apiFetch } from '../services/apiClient';
import { useAuth } from '../context/AuthContext';
import { sanitizeSelfProfilePayload } from '../lib/fieldSecurity';
import { 
  User, 
  Mail, 
  Phone, 
  Briefcase, 
  Shield, 
  Camera, 
  CheckCircle, 
  AlertCircle, 
  Edit2, 
  Wifi, 
  MapPin,
  Laptop 
} from 'lucide-react';
import { fetchClientNetworkInfo, getBrowserAndOS } from '../services/connectionLogService';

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
  const { userData, user } = useAuth();
  
  const [isEditing, setIsEditing] = useState(false);
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [success, setSuccess] = useState('');
  const [error, setError] = useState('');

  const [assignedEquipos, setAssignedEquipos] = useState<any[]>([]);
  const [loadingEquipos, setLoadingEquipos] = useState(true);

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

  const [formData, setFormData] = useState({
    nombreCompleto: '',
    telefono: '',
    area: '',
    puesto: '',
    direccion: '',
    fotoPerfil: ''
  });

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
    if (!userData) {
      setLoadingEquipos(false);
      return;
    }
    const q = query(collection(db, 'equipos'));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const list: any[] = [];
      snapshot.docs.forEach((docSnap) => {
        const data = docSnap.data();
        const userName = (userData.nombreCompleto || '').trim().toLowerCase();
        const userEmail = (userData.correo || '').trim().toLowerCase();
        const assignedName = (data.usuarioAsignadoNombre || '').trim().toLowerCase();
        const assignedEmail = (data.usuarioAsignadoCorreo || '').trim().toLowerCase();
        
        if (
          (userName && assignedName && assignedName === userName) ||
          (userEmail && assignedEmail && assignedEmail === userEmail) ||
          (user && data.usuarioAsignadoId === user.uid)
        ) {
          list.push({ id: docSnap.id, ...data });
        }
      });
      setAssignedEquipos(list);
      setLoadingEquipos(false);
    }, (err) => {
      console.warn("Error fetching assigned equipos for profile:", err);
      setLoadingEquipos(false);
    });

    return () => unsubscribe();
  }, [userData, user]);

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !user) return;
    setUploading(true);
    setSuccess('');
    setError('');
    try {
      const base64 = await compressAndEncodeToBase64(file);
      await updateDoc(doc(db, 'usuarios', user.uid), {
        fotoPerfil: base64,
        actualizadoEn: serverTimestamp()
      });
      setFormData(prev => ({ ...prev, fotoPerfil: base64 }));
      setSuccess('Foto de perfil actualizada con éxito.');
    } catch (err: any) {
      console.error(err);
      setError('Error al subir la imagen.');
    } finally {
      setUploading(false);
    }
  };

  const handleUpdateProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetUid = user?.uid || userData?.id || 'admin-ejmora-uid';
    setLoading(true);
    setSuccess('');
    setError('');
    
    try {
      const sanitized = sanitizeSelfProfilePayload(formData);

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

      if (!backendSuccess) {
        await setDoc(doc(db, 'usuarios', targetUid), {
          ...sanitized,
          actualizadoEn: serverTimestamp()
        }, { merge: true });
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

  return (
    <div className="max-w-6xl mx-auto space-y-8 animate-fade-in">
      {/* Title block with edit toggle */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-slate-100 dark:border-slate-800 pb-5">
        <div>
          <h2 className="text-2xl font-extrabold text-slate-850 dark:text-white tracking-tight">Mi Perfil</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">Configura tus datos personales y consulta tu equipo asignado.</p>
        </div>
        {!isEditing && (
          <button
            onClick={() => setIsEditing(true)}
            className="flex items-center justify-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-700 px-5 py-2.5 font-bold text-white transition shadow-sm text-sm cursor-pointer"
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
                  className="absolute bottom-0 right-0 rounded-full bg-blue-600 hover:bg-blue-700 p-2 text-white shadow transition cursor-pointer"
                  title="Cambiar foto de perfil"
                >
                  {uploading ? <div className="h-3 w-3 animate-spin rounded-full border border-white border-t-transparent" /> : <Camera size={12} />}
                </button>
                <input type="file" ref={fileInputRef} className="hidden" accept="image/*" onChange={handleImageUpload} />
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

        {/* Right column - Panel with Profile info & Assigned Equipment */}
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

          <div className="rounded-2xl border border-slate-100 dark:border-slate-850 bg-white dark:bg-slate-900 p-6 sm:p-7 shadow-sm space-y-6">
            {!isEditing ? (
              <div className="space-y-6">
                <h3 className="text-base font-bold text-slate-800 dark:text-slate-150 flex items-center gap-2 pb-4 border-b border-slate-100 dark:border-slate-800">
                  <User size={18} className="text-blue-600 dark:text-blue-400" />
                  Información Personal y de Contacto
                </h3>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="rounded-xl border border-slate-100 dark:border-slate-800/60 bg-slate-50/50 dark:bg-slate-900/30 p-4">
                    <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block mb-1">Nombre Completo</span>
                    <span className="text-sm font-semibold text-slate-800 dark:text-slate-200">{formData.nombreCompleto || 'No registrado'}</span>
                  </div>
                  <div className="rounded-xl border border-slate-100 dark:border-slate-800/60 bg-slate-50/50 dark:bg-slate-900/30 p-4">
                    <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block mb-1 flex items-center gap-1">
                      Correo Electrónico
                      <span className="inline-block rounded bg-blue-50 dark:bg-blue-950/40 px-1 py-0.1 text-[8px] font-bold text-blue-600 dark:text-blue-400 border border-blue-100 dark:border-blue-900/20">ACCESO</span>
                    </span>
                    <span className="text-sm font-semibold text-slate-800 dark:text-slate-200 truncate block">{userData?.correo}</span>
                  </div>
                  <div className="rounded-xl border border-slate-100 dark:border-slate-800/60 bg-slate-50/50 dark:bg-slate-900/30 p-4">
                    <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block mb-1">Teléfono de Contacto</span>
                    <span className="text-sm font-semibold text-slate-800 dark:text-slate-200">{formData.telefono || 'Sin teléfono registrado'}</span>
                  </div>
                  <div className="rounded-xl border border-slate-100 dark:border-slate-800/60 bg-slate-50/50 dark:bg-slate-900/30 p-4">
                    <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block mb-1">Puesto o Cargo</span>
                    <span className="text-sm font-semibold text-slate-800 dark:text-slate-200">{formData.puesto || 'No registrado'}</span>
                  </div>
                  <div className="rounded-xl border border-slate-100 dark:border-slate-800/60 bg-slate-50/50 dark:bg-slate-900/30 p-4">
                    <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block mb-1">Dirección a la que pertenece</span>
                    <span className="text-sm font-semibold text-slate-800 dark:text-slate-200">{formData.direccion || 'No registrada'}</span>
                  </div>
                  <div className="rounded-xl border border-slate-100 dark:border-slate-800/60 bg-slate-50/50 dark:bg-slate-900/30 p-4">
                    <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block mb-1">Área o Departamento</span>
                    <span className="text-sm font-semibold text-slate-800 dark:text-slate-200">{formData.area || 'No asignada'}</span>
                  </div>
                </div>

                {/* Equipo Asignado a mi Custodia (Brief Details) */}
                <div className="space-y-4 pt-6 border-t border-slate-100 dark:border-slate-800">
                  <h3 className="text-base font-bold text-slate-800 dark:text-slate-150 flex items-center gap-2">
                    <Laptop size={18} className="text-blue-600 dark:text-blue-400" />
                    Equipo Asignado a mi Custodia
                  </h3>
                  {loadingEquipos ? (
                    <div className="text-xs text-slate-400 py-4">Buscando equipo asignado...</div>
                  ) : assignedEquipos.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 p-6 text-center text-xs text-slate-500">
                      No tienes ningún equipo tecnológico asignado actualmente en el inventario.
                    </div>
                  ) : (
                    <div className="grid gap-4">
                      {assignedEquipos.map((eq) => (
                        <div key={eq.id} className="rounded-2xl border border-blue-100 dark:border-blue-900/40 bg-gradient-to-br from-blue-50/40 via-white to-indigo-50/20 dark:from-slate-900 dark:to-blue-950/20 p-5 space-y-4 shadow-xs">
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-blue-100/60 dark:border-blue-900/40 pb-3">
                            <div>
                              <span className="text-[10px] font-extrabold uppercase tracking-widest text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/40 px-2.5 py-0.5 rounded-md">
                                {eq.tipoEquipo || 'Equipo Tecnológico'}
                              </span>
                              <h4 className="text-lg font-black text-slate-900 dark:text-white mt-1">
                                {eq.marca} {eq.modelo}
                              </h4>
                            </div>
                            <span className="text-xs font-mono font-bold text-slate-600 dark:text-slate-300 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-3 py-1 rounded-xl shadow-2xs">
                              S/N: {eq.numeroSerie || eq.serviceTag || 'Sin serie'}
                            </span>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                            <div className="bg-white/80 dark:bg-slate-900/80 border border-slate-100 dark:border-slate-800 p-3 rounded-xl">
                              <span className="text-[10px] text-slate-400 font-semibold block uppercase">Garantía</span>
                              <span className="font-bold text-slate-800 dark:text-slate-200 mt-0.5 block">
                                {eq.fechaVencimientoGarantia ? `Vence: ${eq.fechaVencimientoGarantia}` : 'Sin garantía registrada'}
                              </span>
                            </div>
                            <div className="bg-white/80 dark:bg-slate-900/80 border border-slate-100 dark:border-slate-800 p-3 rounded-xl">
                              <span className="text-[10px] text-slate-400 font-semibold block uppercase">Póliza / Robo</span>
                              <span className="font-bold text-slate-800 dark:text-slate-200 mt-0.5 block truncate" title={eq.numeroPoliza ? `${eq.numeroPoliza} (${eq.aseguradora || 'Aseguradora'})` : 'Sin póliza'}>
                                {eq.numeroPoliza ? `${eq.numeroPoliza} (${eq.aseguradora || 'Aseguradora'})` : 'Sin póliza registrada'}
                              </span>
                            </div>
                            <div className="bg-white/80 dark:bg-slate-900/80 border border-slate-100 dark:border-slate-800 p-3 rounded-xl">
                              <span className="text-[10px] text-slate-400 font-semibold block uppercase">Estado Operativo</span>
                              <span className="font-bold text-emerald-600 dark:text-emerald-400 mt-0.5 block">
                                {eq.estado || 'En uso'} • {eq.operatividad || 'Operativo'}
                              </span>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <form onSubmit={handleUpdateProfile} className="space-y-5">
                <h3 className="text-base font-bold text-slate-800 dark:text-slate-150 flex items-center gap-2 mb-4 border-b border-slate-100 dark:border-slate-800 pb-3">
                  <User size={18} className="text-blue-600 dark:text-blue-400" />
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
                  <div className="col-span-full">
                    <label className="mb-1 block text-[10px] font-bold text-slate-400 uppercase tracking-wider">URL Imagen de Perfil (Opcional)</label>
                    <input type="text" value={formData.fotoPerfil} onChange={(e) => setFormData({...formData, fotoPerfil: e.target.value})} className="w-full rounded-xl border border-slate-250 dark:border-slate-800 bg-white dark:bg-slate-950 px-4 py-2.5 text-sm focus:border-blue-600 outline-none text-slate-800 dark:text-slate-100" />
                  </div>
                </div>
                <div className="flex items-center gap-2.5 justify-end border-t border-slate-100 dark:border-slate-800 pt-4 mt-4">
                  <button type="button" onClick={() => { setIsEditing(false); }} className="rounded-xl border border-slate-200 dark:border-slate-800 px-4 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300 cursor-pointer">Cancelar</button>
                  <button type="submit" disabled={loading} className="flex items-center gap-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 px-5 py-2 text-xs font-bold text-white shadow-sm cursor-pointer">{loading ? 'Guardando...' : 'Guardar Cambios'}</button>
                </div>
              </form>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

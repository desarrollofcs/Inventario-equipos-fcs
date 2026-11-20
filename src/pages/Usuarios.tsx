import React, { useState, useEffect } from 'react';
import { 
  collection, 
  onSnapshot, 
  addDoc, 
  updateDoc, 
  doc, 
  deleteDoc,
  serverTimestamp,
  query,
  orderBy
} from 'firebase/firestore';
import { db } from '../lib/firebase';
import { apiFetch } from '../services/apiClient';
import { useAuth } from '../context/AuthContext';
import { useConfirm } from '../context/ConfirmContext';
import { 
  Plus, 
  Edit2, 
  Search, 
  UserPlus,
  X,
  User as UserIcon,
  Mail,
  Phone,
  Briefcase,
  Trash2,
  Users,
  UserCheck,
  Shield,
  Filter,
  ChevronLeft,
  ChevronRight,
  MoreVertical,
  Check,
  RefreshCw,
  Loader2,
  Laptop,
  Eye,
  Calendar,
  Clock,
  Send,
  Copy,
  CheckCircle,
  AlertCircle,
  Globe,
  MapPin,
  Wifi,
  Monitor,
  History,
  Activity
} from 'lucide-react';
import { Usuario, UserRole, Equipo, HistorialConexion } from '../types';
import { registrarConexionUsuario } from '../services/connectionLogService';
import { sanitizeAdminUserPayload } from '../lib/fieldSecurity';
import { cn } from '../lib/utils';
import { motion, AnimatePresence } from 'motion/react';

const compressAndEncodeToBase64 = (file: File, maxWidth = 192, maxHeight = 192): Promise<string> => {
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

const parseDateValue = (val: any): Date | null => {
  if (!val) return null;
  if (val.toDate && typeof val.toDate === 'function') return val.toDate();
  if (val instanceof Date) return val;
  if (typeof val === 'number') return new Date(val);
  if (val.seconds) return new Date(val.seconds * 1000);
  const parsed = new Date(val);
  if (isNaN(parsed.getTime())) return null;
  return parsed;
};

const formatTime = (d: Date) => {
  let hours = d.getHours();
  const minutes = String(d.getMinutes()).padStart(2, '0');
  const ampm = hours >= 12 ? 'PM' : 'AM';
  hours = hours % 12;
  hours = hours ? hours : 12; // the hour '0' should be '12'
  const hoursStr = String(hours).padStart(2, '0');
  return `${hoursStr}:${minutes} ${ampm}`;
};

const formatUltimoAcceso = (val: any) => {
  const d = parseDateValue(val);
  if (!d) return 'Sin acceso registrado';
  
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  
  const isSameDay = (d1: Date, d2: Date) => 
    d1.getDate() === d2.getDate() && 
    d1.getMonth() === d2.getMonth() && 
    d1.getFullYear() === d2.getFullYear();
    
  const timeStr = formatTime(d);
  
  if (isSameDay(d, today)) {
    return `Hoy, ${timeStr}`;
  } else if (isSameDay(d, yesterday)) {
    return `Ayer, ${timeStr}`;
  } else {
    const day = String(d.getDate()).padStart(2, '0');
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const year = d.getFullYear();
    return `${day}/${month}/${year} ${timeStr}`;
  }
};

export default function Usuarios() {
  const { isSupport, isAdmin, isConsulta, canModify, canDelete, canExport, userData } = useAuth();
  const confirm = useConfirm();
  const [usuarios, setUsuarios] = useState<Usuario[]>([]);
  const [equipos, setEquipos] = useState<Equipo[]>([]);
  const [selectedUserForDrawer, setSelectedUserForDrawer] = useState<Usuario | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingUsuario, setEditingUsuario] = useState<Usuario | null>(null);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [uploadingPhoto, setUploadingPhoto] = useState(false);

  // Estados para filtros avanzados y paginación
  const [filterEstado, setFilterEstado] = useState('Todos');
  const [filterRol, setFilterRol] = useState('Todos');
  const [filterArea, setFilterArea] = useState('Todos');
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(10);

  // Custom delete confirmation modal state
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [usuarioToDelete, setUsuarioToDelete] = useState<Usuario | null>(null);
  const [confirmCheckbox, setConfirmCheckbox] = useState(false);

  // Estado de pestañas e Historial de Conexiones
  const [activeTab, setActiveTab] = useState<'usuarios' | 'historial'>('usuarios');
  const [historialConexiones, setHistorialConexiones] = useState<HistorialConexion[]>([]);
  const [loadingHistorial, setLoadingHistorial] = useState(true);
  const [searchTermHistorial, setSearchTermHistorial] = useState('');
  const [filterUserHistorial, setFilterUserHistorial] = useState('Todos');
  const [currentPageHistorial, setCurrentPageHistorial] = useState(1);
  const [itemsPerPageHistorial, setItemsPerPageHistorial] = useState(10);
  const [registeringLog, setRegisteringLog] = useState(false);

  // Estados para retroalimentación de invitaciones
  const [inviteFeedback, setInviteFeedback] = useState<{
    type: 'success' | 'error' | 'warning';
    message: string;
    inviteLink?: string;
  } | null>(null);
  const [resendingEmail, setResendingEmail] = useState<string | null>(null);
  const [copiedEmail, setCopiedEmail] = useState<string | null>(null);

  const handleResendInvite = async (usuario: Usuario) => {
    if (!usuario.correo) return;
    setResendingEmail(usuario.correo);
    setInviteFeedback(null);

    try {
      const origin = window.location.origin;
      const res = await apiFetch('/api/invite', {
        method: 'POST',
        body: JSON.stringify({
          email: usuario.correo.toLowerCase().trim(),
          role: usuario.rol || 'Consulta',
          appUrl: origin
        })
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.message || 'Error al enviar invitación');
      }

      const isRealSMTP = data.mode === 'real';
      setInviteFeedback({
        type: isRealSMTP ? 'success' : 'warning',
        message: isRealSMTP 
          ? `¡Invitación reenviada con éxito a ${usuario.correo} por correo SMTP! (Recomienda revisar la bandeja de Entrada y la carpeta de Correo no deseado / Spam).`
          : `Invitación generada para ${usuario.correo}. ${data.message}`,
        inviteLink: data.inviteLink
      });
    } catch (err: any) {
      console.error("Error reenviando invitación:", err);
      setInviteFeedback({
        type: 'error',
        message: `No se pudo entregar el correo a ${usuario.correo}: ${err.message || 'Error desconocido'}`
      });
    } finally {
      setResendingEmail(null);
    }
  };

  const handleCopyInviteLink = (link: string, email: string) => {
    navigator.clipboard.writeText(link);
    setCopiedEmail(email);
    setTimeout(() => setCopiedEmail(null), 3000);
  };

  const [formData, setFormData] = useState<Partial<Usuario>>({
    nombreCompleto: '',
    correo: '',
    telefono: '',
    area: '',
    puesto: '',
    direccion: '',
    rol: 'Consulta',
    estado: 'activo',
    fotoPerfil: '',
  });

  useEffect(() => {
    const q = query(collection(db, 'usuarios'), orderBy('nombreCompleto', 'asc'));
    const unsubscribe = onSnapshot(q, (snap) => {
      setUsuarios(snap.docs.map(doc => ({ id: doc.id, ...doc.data() } as Usuario)));
      setLoading(false);
    });

    const qEquipos = collection(db, 'equipos');
    const unsubscribeEquipos = onSnapshot(qEquipos, (snap) => {
      setEquipos(snap.docs.map(doc => ({ id: doc.id, ...doc.data() } as Equipo)));
    });

    let fallbackHistorialUnsub: (() => void) | null = null;
    const qHistorial = query(collection(db, 'historialConexiones'), orderBy('fecha', 'desc'));
    const unsubscribeHistorial = onSnapshot(qHistorial, (snap) => {
      setHistorialConexiones(snap.docs.map(doc => ({ id: doc.id, ...doc.data() } as HistorialConexion)));
      setLoadingHistorial(false);
    }, (err) => {
      console.warn("Error snapshot historialConexiones con orderBy:", err);
      fallbackHistorialUnsub = onSnapshot(collection(db, 'historialConexiones'), (snap) => {
        const list = snap.docs.map(doc => ({ id: doc.id, ...doc.data() } as HistorialConexion));
        list.sort((a, b) => {
          const dA = parseDateValue(a.fecha)?.getTime() || 0;
          const dB = parseDateValue(b.fecha)?.getTime() || 0;
          return dB - dA;
        });
        setHistorialConexiones(list);
        setLoadingHistorial(false);
      });
    });

    return () => {
      unsubscribe();
      unsubscribeEquipos();
      unsubscribeHistorial();
      if (fallbackHistorialUnsub) {
        fallbackHistorialUnsub();
      }
    };
  }, []);

  const handleTriggerDelete = async (usuario: Usuario) => {
    if (!isAdmin) {
      alert("Solo administradores pueden eliminar usuarios.");
      return;
    }

    const isSelf = userData?.correo === usuario.correo;
    const warningText = isSelf 
      ? '⚠️ Atención: Estás intentando eliminar tu propia cuenta de usuario activa.' 
      : undefined;

    const confirmed = await confirm({
      title: 'Confirmar Eliminación de Colaborador',
      message: '¿Estás seguro de que deseas eliminar permanentemente a este usuario? Esta acción revocará todos sus accesos al sistema de manera irreversible.',
      variant: 'danger',
      confirmText: 'Eliminar Colaborador',
      cancelText: 'Cancelar',
      requireCheckbox: true,
      checkboxLabel: `Confirmo que deseo eliminar permanentemente al colaborador ${usuario.nombreCompleto} de la base de datos.`,
      warningNotice: warningText,
      itemDetails: {
        title: usuario.nombreCompleto,
        subtitle: `${usuario.correo} ${usuario.puesto ? '• ' + usuario.puesto : ''} ${usuario.direccion ? '• ' + usuario.direccion : ''}`,
        badge: usuario.rol,
        image: usuario.fotoPerfil || undefined,
        type: 'user'
      }
    });

    if (confirmed) {
      try {
        await deleteDoc(doc(db, 'usuarios', usuario.id));
      } catch (error) {
        console.error("Error al eliminar usuario:", error);
        alert("Error al eliminar el usuario. Por favor intenta de nuevo.");
      }
    }
  };

  const handleOpenModal = (usuario: Usuario | null = null) => {
    if (usuario) {
      setEditingUsuario(usuario);
      setFormData({
        ...usuario,
        fotoPerfil: usuario.fotoPerfil || '',
        direccion: usuario.direccion || ''
      });
    } else {
      setEditingUsuario(null);
      setFormData({
        nombreCompleto: '',
        correo: '',
        telefono: '',
        area: '',
        puesto: '',
        direccion: '',
        rol: 'Consulta',
        estado: 'activo',
        fotoPerfil: '',
      });
    }
    setIsModalOpen(true);
  };

  const handleModalPhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploadingPhoto(true);
    try {
      const base64Data = await compressAndEncodeToBase64(file, 192, 192);
      setFormData(prev => ({ ...prev, fotoPerfil: base64Data }));
    } catch (err) {
      console.error("Error al procesar foto:", err);
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canModify) {
       alert("Solo administradores y personal de Soporte de TI pueden gestionar o agregar usuarios.");
       return;
    }

    try {
      const sanitized = sanitizeAdminUserPayload(formData);
      if (editingUsuario) {
        await updateDoc(doc(db, 'usuarios', editingUsuario.id), {
          ...sanitized,
          actualizadoEn: serverTimestamp()
        });
      } else {
        await addDoc(collection(db, 'usuarios'), {
          ...sanitized,
          correo: formData.correo?.toLowerCase().trim() || '',
          fechaCreacion: serverTimestamp(),
          ultimoAcceso: serverTimestamp()
        });

        // Enviar correo de invitación al nuevo usuario creado
        if (formData.correo) {
          try {
            const origin = window.location.origin;
            const res = await apiFetch('/api/invite', {
              method: 'POST',
              body: JSON.stringify({
                email: formData.correo.toLowerCase().trim(),
                role: formData.rol || 'Consulta',
                area: formData.area || 'Tecnología de la Información',
                appUrl: origin
              })
            });

            const data = await res.json();
            const isRealSMTP = data.mode === 'real';
            setInviteFeedback({
              type: isRealSMTP ? 'success' : 'warning',
              message: isRealSMTP 
                ? `¡Colaborador registrado e invitación despachada a ${formData.correo}! (Indica al usuario revisar la bandeja de Entrada y Correo No Deseado / Spam).`
                : `Colaborador registrado. ${data.message}`,
              inviteLink: data.inviteLink
            });
          } catch (mailErr: any) {
            console.error("Error al enviar email de invitación:", mailErr);
            setInviteFeedback({
              type: 'warning',
              message: `Colaborador guardado. No se pudo despachar el correo: ${mailErr.message}`
            });
          }
        }
      }
      setIsModalOpen(false);
    } catch (error) {
      console.error(error);
      alert("Error al guardar usuario.");
    }
  };

  // Obtener valores únicos de áreas para el filtro de Área
  const uniqueAreas = Array.from(new Set(usuarios.map(u => u.area).filter(Boolean))).sort() as string[];

  // Filtrado avanzado
  const filteredUsuarios = usuarios.filter(u => {
    const matchesSearch = !searchTerm ? true : (
      u.nombreCompleto?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      u.correo?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      u.area?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      u.puesto?.toLowerCase().includes(searchTerm.toLowerCase())
    );

    const matchesEstado = filterEstado === 'Todos' ? true : (
      filterEstado === 'Activo' ? u.estado === 'activo' : u.estado === 'inactivo'
    );

    const matchesRol = filterRol === 'Todos' ? true : (
      filterRol === 'Administrador' ? u.rol === 'Administrador' :
      filterRol === 'Soporte TI' ? u.rol === 'Soporte TI' : u.rol === 'Consulta'
    );

    const matchesArea = filterArea === 'Todos' ? true : u.area === filterArea;

    return matchesSearch && matchesEstado && matchesRol && matchesArea;
  });

  // Métricas
  const metricTotal = usuarios.length;
  const metricActivos = usuarios.filter(u => u.estado === 'activo').length;
  const metricPendientes = usuarios.filter(u => u.estado === 'inactivo').length;
  const uniqueRoles = Array.from(new Set(usuarios.map(u => u.rol).filter(Boolean)));
  const metricRoles = uniqueRoles.length || 3;

  // Paginación
  const totalPages = Math.ceil(filteredUsuarios.length / itemsPerPage);
  const safeCurrentPage = Math.min(currentPage, Math.max(1, totalPages));
  const indexOfLastItem = safeCurrentPage * itemsPerPage;
  const indexOfFirstItem = indexOfLastItem - itemsPerPage;
  const currentItems = filteredUsuarios.slice(indexOfFirstItem, indexOfLastItem);

  // Iniciales del usuario
  const getInitials = (name: string) => {
    if (!name) return 'U';
    const parts = name.trim().split(/\s+/);
    if (parts.length >= 2) {
      return (parts[0].charAt(0) + parts[1].charAt(0)).toUpperCase();
    }
    return parts[0].substring(0, 2).toUpperCase();
  };

  // Colores de Avatar
  const getAvatarStyles = (name: string) => {
    const letter = name.trim().charAt(0).toUpperCase();
    const colors: Record<string, string> = {
      A: 'bg-indigo-50 text-indigo-700 border-indigo-100 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800',
      B: 'bg-blue-50 text-blue-700 border-blue-100 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-800',
      C: 'bg-cyan-50 text-cyan-700 border-cyan-100 dark:bg-cyan-950/60 dark:text-cyan-300 dark:border-cyan-800',
      D: 'bg-emerald-50 text-emerald-700 border-emerald-100 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800',
      E: 'bg-teal-50 text-teal-700 border-teal-100 dark:bg-teal-950/60 dark:text-teal-300 dark:border-teal-800',
      F: 'bg-orange-50 text-orange-700 border-orange-100 dark:bg-orange-950/60 dark:text-orange-300 dark:border-orange-800',
      G: 'bg-pink-50 text-pink-700 border-pink-100 dark:bg-pink-950/60 dark:text-pink-300 dark:border-pink-800',
      H: 'bg-rose-50 text-rose-700 border-rose-100 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800',
      I: 'bg-violet-50 text-violet-700 border-violet-100 dark:bg-violet-950/60 dark:text-violet-300 dark:border-violet-800',
      J: 'bg-blue-50 text-blue-700 border-blue-100 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-800',
      K: 'bg-indigo-50 text-indigo-700 border-indigo-100 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800',
      L: 'bg-fuchsia-50 text-fuchsia-700 border-fuchsia-100 dark:bg-fuchsia-950/60 dark:text-fuchsia-300 dark:border-fuchsia-800',
      M: 'bg-pink-50 text-pink-700 border-pink-100 dark:bg-pink-950/60 dark:text-pink-300 dark:border-pink-800',
      N: 'bg-purple-50 text-purple-700 border-purple-100 dark:bg-purple-950/60 dark:text-purple-300 dark:border-purple-800',
      O: 'bg-sky-50 text-sky-700 border-sky-100 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800',
      P: 'bg-amber-50 text-amber-700 border-amber-100 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800',
      Q: 'bg-yellow-50 text-yellow-700 border-yellow-100 dark:bg-yellow-950/60 dark:text-yellow-300 dark:border-yellow-800',
      R: 'bg-rose-50 text-rose-700 border-rose-100 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800',
      S: 'bg-emerald-50 text-emerald-700 border-emerald-100 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800',
      T: 'bg-teal-50 text-teal-700 border-teal-100 dark:bg-teal-950/60 dark:text-teal-300 dark:border-teal-800',
      U: 'bg-violet-50 text-violet-700 border-violet-100 dark:bg-violet-950/60 dark:text-violet-300 dark:border-violet-800',
      V: 'bg-cyan-50 text-cyan-700 border-cyan-100 dark:bg-cyan-950/60 dark:text-cyan-300 dark:border-cyan-800',
      W: 'bg-blue-50 text-blue-700 border-blue-100 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-800',
      X: 'bg-indigo-50 text-indigo-700 border-indigo-100 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800',
      Y: 'bg-purple-50 text-purple-700 border-purple-100 dark:bg-purple-950/60 dark:text-purple-300 dark:border-purple-800',
      Z: 'bg-fuchsia-50 text-fuchsia-700 border-fuchsia-100 dark:bg-fuchsia-950/60 dark:text-fuchsia-300 dark:border-fuchsia-800',
    };
    return colors[letter] || 'bg-slate-50 text-slate-700 border-slate-100 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700';
  };

  // Cálculos para Historial de Conexiones
  const filteredHistorial = historialConexiones.filter(h => {
    const matchesSearch = !searchTermHistorial ? true : (
      h.usuarioNombre?.toLowerCase().includes(searchTermHistorial.toLowerCase()) ||
      h.usuarioCorreo?.toLowerCase().includes(searchTermHistorial.toLowerCase()) ||
      h.ipPublica?.toLowerCase().includes(searchTermHistorial.toLowerCase()) ||
      h.ubicacion?.toLowerCase().includes(searchTermHistorial.toLowerCase()) ||
      h.dispositivo?.toLowerCase().includes(searchTermHistorial.toLowerCase())
    );

    const matchesUser = filterUserHistorial === 'Todos' ? true : (
      h.usuarioCorreo === filterUserHistorial || h.usuarioId === filterUserHistorial
    );

    return matchesSearch && matchesUser;
  });

  const uniqueIpsCount = new Set(historialConexiones.map(h => h.ipPublica).filter(Boolean)).size;
  const uniqueUbicacionesCount = new Set(historialConexiones.map(h => h.ubicacion).filter(Boolean)).size;
  const todayCount = historialConexiones.filter(h => {
    const d = parseDateValue(h.fecha);
    if (!d) return false;
    const now = new Date();
    return d.getDate() === now.getDate() && d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear();
  }).length;

  const totalPagesHistorial = Math.ceil(filteredHistorial.length / itemsPerPageHistorial) || 1;
  const safePageHistorial = Math.min(currentPageHistorial, Math.max(1, totalPagesHistorial));
  const indexOfLastItemHistorial = safePageHistorial * itemsPerPageHistorial;
  const indexOfFirstItemHistorial = indexOfLastItemHistorial - itemsPerPageHistorial;
  const currentItemsHistorial = filteredHistorial.slice(indexOfFirstItemHistorial, indexOfLastItemHistorial);

  const handleManualRegisterConnection = async () => {
    if (!userData) return;
    setRegisteringLog(true);
    try {
      sessionStorage.removeItem(`connection_logged_${userData.id}`);
      await registrarConexionUsuario(userData.id, userData.nombreCompleto, userData.correo, userData.rol);
    } catch (err) {
      console.error(err);
    } finally {
      setRegisteringLog(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Page Title & Actions Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-slate-900 dark:text-white tracking-tight">Gestión de Usuarios</h2>
          <p className="mt-1 text-slate-500 dark:text-slate-400 text-sm">Invita nuevos colaboradores y administra sus permisos en el sistema.</p>
        </div>
        
        {isAdmin && (
          <button 
            onClick={() => handleOpenModal()}
            className="flex items-center justify-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-500 px-4 py-2.5 text-xs font-bold text-white shadow-sm transition-all cursor-pointer"
          >
            <UserPlus size={15} />
            Invitar Colaborador
          </button>
        )}
      </div>

      {/* Tabs Selector: Colaboradores vs Historial de Conexiones */}
      <div className="flex items-center gap-2 border-b border-slate-200 dark:border-slate-800">
        <button
          onClick={() => setActiveTab('usuarios')}
          className={cn(
            "flex items-center gap-2 px-4 py-3 font-bold text-xs tracking-wide transition-all border-b-2 cursor-pointer",
            activeTab === 'usuarios'
              ? "border-blue-600 text-blue-600 dark:text-blue-400 bg-blue-50/40 dark:bg-blue-950/30 rounded-t-xl"
              : "border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/40 rounded-t-xl"
          )}
        >
          <Users size={16} />
          <span>Colaboradores</span>
          <span className="ml-1 px-2 py-0.5 rounded-full text-[10px] bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-mono font-bold">
            {usuarios.length}
          </span>
        </button>

        <button
          onClick={() => setActiveTab('historial')}
          className={cn(
            "flex items-center gap-2 px-4 py-3 font-bold text-xs tracking-wide transition-all border-b-2 cursor-pointer",
            activeTab === 'historial'
              ? "border-blue-600 text-blue-600 dark:text-blue-400 bg-blue-50/40 dark:bg-blue-950/30 rounded-t-xl"
              : "border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/40 rounded-t-xl"
          )}
        >
          <History size={16} />
          <span>Historial de Conexiones</span>
          <span className="ml-1 px-2 py-0.5 rounded-full text-[10px] bg-blue-100 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 font-mono font-bold">
            {historialConexiones.length}
          </span>
        </button>
      </div>

      {activeTab === 'usuarios' && (
        <div className="space-y-6">
          {/* Invitation Feedback Toast / Banner */}
      {inviteFeedback && (
        <motion.div 
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          className={cn(
            "rounded-2xl p-4 border flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs",
            inviteFeedback.type === 'success' ? 'bg-emerald-50/90 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200' :
            inviteFeedback.type === 'warning' ? 'bg-amber-50/90 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200' :
            'bg-rose-50/90 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-900 dark:text-rose-200'
          )}
        >
          <div className="flex items-start gap-3">
            {inviteFeedback.type === 'success' ? (
              <CheckCircle size={20} className="text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
            ) : inviteFeedback.type === 'warning' ? (
              <AlertCircle size={20} className="text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            ) : (
              <AlertCircle size={20} className="text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
            )}
            <div>
              <p className="text-xs font-bold leading-relaxed">{inviteFeedback.message}</p>
              <p className="text-[11px] opacity-80 mt-0.5">Si el destinatario no lo ubica en su bandeja de entrada, pídela revisar la carpeta de <strong>Correo no deseado / Spam</strong>.</p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0 self-end sm:self-auto">
            {inviteFeedback.inviteLink && (
              <button
                onClick={() => handleCopyInviteLink(inviteFeedback.inviteLink!, 'feedback')}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 shadow-2xs hover:bg-slate-50 dark:hover:bg-slate-700 transition-all cursor-pointer"
              >
                {copiedEmail === 'feedback' ? (
                  <>
                    <Check size={13} className="text-emerald-600 dark:text-emerald-400" />
                    <span>¡Enlace copiado!</span>
                  </>
                ) : (
                  <>
                    <Copy size={13} className="text-slate-500 dark:text-slate-400" />
                    <span>Copiar Enlace Directo</span>
                  </>
                )}
              </button>
            )}
            <button 
              onClick={() => setInviteFeedback(null)}
              className="p-1 rounded-lg text-slate-400 dark:text-slate-500 hover:text-slate-600 dark:hover:text-slate-300 transition-colors"
            >
              <X size={16} />
            </button>
          </div>
        </motion.div>
      )}

      {/* Summary Metrics Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Total usuarios */}
        <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm flex items-center gap-4">
          <div className="h-12 w-12 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
            <Users size={22} />
          </div>
          <div>
            <div className="text-2xl font-extrabold text-slate-800 dark:text-white leading-none">{metricTotal}</div>
            <div className="text-xs font-bold text-slate-500 dark:text-slate-400 mt-1">Total usuarios</div>
            <div className="text-[10px] text-slate-400 dark:text-slate-500 font-medium mt-0.5">Usuarios registrados</div>
          </div>
        </div>

        {/* Activos */}
        <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm flex items-center gap-4">
          <div className="h-12 w-12 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
            <UserCheck size={22} />
          </div>
          <div>
            <div className="text-2xl font-extrabold text-slate-800 dark:text-white leading-none">{metricActivos}</div>
            <div className="text-xs font-bold text-slate-500 dark:text-slate-400 mt-1">Activos</div>
            <div className="text-[10px] text-slate-400 dark:text-slate-500 font-medium mt-0.5">Usuarios activos</div>
          </div>
        </div>

        {/* Invitaciones pendientes */}
        <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm flex items-center gap-4">
          <div className="h-12 w-12 rounded-xl bg-orange-50 dark:bg-orange-950/60 text-orange-600 dark:text-orange-400 flex items-center justify-center shrink-0">
            <UserPlus size={22} />
          </div>
          <div>
            <div className="text-2xl font-extrabold text-slate-800 dark:text-white leading-none">{metricPendientes}</div>
            <div className="text-xs font-bold text-slate-500 dark:text-slate-400 mt-1">Invitaciones pendientes</div>
            <div className="text-[10px] text-slate-400 dark:text-slate-500 font-medium mt-0.5">Pendientes de aceptar</div>
          </div>
        </div>

        {/* Roles */}
        <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm flex items-center gap-4">
          <div className="h-12 w-12 rounded-xl bg-purple-50 dark:bg-purple-950/60 text-purple-600 dark:text-purple-400 flex items-center justify-center shrink-0">
            <Shield size={22} />
          </div>
          <div>
            <div className="text-2xl font-extrabold text-slate-800 dark:text-white leading-none">{metricRoles}</div>
            <div className="text-xs font-bold text-slate-500 dark:text-slate-400 mt-1">Roles</div>
            <div className="text-[10px] text-slate-400 dark:text-slate-500 font-medium mt-0.5">Roles configurados</div>
          </div>
        </div>
      </div>

      {/* Advanced Filters Controls */}
      <div className="flex flex-col xl:flex-row gap-4 items-end bg-white dark:bg-slate-900 p-5 rounded-2xl shadow-sm border border-slate-100 dark:border-slate-800 w-full">
        {/* Search */}
        <div className="relative flex-1 w-full min-w-[250px]">
          <label className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider mb-1.5 block px-1">Buscar</label>
          <div className="relative">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 dark:text-slate-500" size={16} />
            <input 
              type="text" 
              placeholder="Buscar por nombre, correo o área..."
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 pl-10 pr-4 py-2 text-sm focus:ring-2 focus:ring-blue-500 focus:bg-white dark:focus:bg-slate-800 focus:border-blue-500 transition-all text-slate-800 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 outline-none"
              value={searchTerm}
              onChange={(e) => {
                setSearchTerm(e.target.value);
                setCurrentPage(1);
              }}
            />
          </div>
        </div>
        
        {/* Filters Controls */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 w-full xl:w-auto shrink-0 items-end">
          {/* Estado */}
          <div className="flex flex-col min-w-[130px]">
            <label className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider mb-1.5 block px-1">Estado</label>
            <select
              value={filterEstado}
              onChange={(e) => {
                setFilterEstado(e.target.value);
                setCurrentPage(1);
              }}
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 focus:ring-2 focus:ring-blue-500 focus:bg-white dark:focus:bg-slate-800 focus:border-blue-500 transition-all cursor-pointer outline-none"
            >
              <option value="Todos">Todos</option>
              <option value="Activo">Activos</option>
              <option value="Inactivo">Inactivos</option>
            </select>
          </div>

          {/* Rol */}
          <div className="flex flex-col min-w-[130px]">
            <label className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider mb-1.5 block px-1">Rol</label>
            <select
              value={filterRol}
              onChange={(e) => {
                setFilterRol(e.target.value);
                setCurrentPage(1);
              }}
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 focus:ring-2 focus:ring-blue-500 focus:bg-white dark:focus:bg-slate-800 focus:border-blue-500 transition-all cursor-pointer outline-none"
            >
              <option value="Todos">Todos</option>
              <option value="Administrador">Administrador</option>
              <option value="Soporte TI">Soporte TI</option>
              <option value="Consulta">Consulta</option>
            </select>
          </div>

          {/* Área */}
          <div className="flex flex-col min-w-[130px]">
            <label className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider mb-1.5 block px-1">Área</label>
            <select
              value={filterArea}
              onChange={(e) => {
                setFilterArea(e.target.value);
                setCurrentPage(1);
              }}
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 focus:ring-2 focus:ring-blue-500 focus:bg-white dark:focus:bg-slate-800 focus:border-blue-500 transition-all cursor-pointer outline-none"
            >
              <option value="Todos">Todas las áreas</option>
              {uniqueAreas.map(area => (
                <option key={area} value={area}>{area}</option>
              ))}
            </select>
          </div>
        </div>

        {/* Clear Filters Button */}
        {(searchTerm || filterEstado !== 'Todos' || filterRol !== 'Todos' || filterArea !== 'Todos') && (
          <button
            onClick={() => {
              setSearchTerm('');
              setFilterEstado('Todos');
              setFilterRol('Todos');
              setFilterArea('Todos');
              setCurrentPage(1);
            }}
            className="flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 px-4 py-2 text-xs font-bold text-slate-600 dark:text-slate-300 transition-all shadow-sm w-full xl:w-auto shrink-0 h-[38px] cursor-pointer"
          >
            <X size={14} className="text-slate-400 dark:text-slate-500" />
            <span>Limpiar</span>
          </button>
        )}
      </div>

      {/* List / Table Card */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm overflow-hidden">
        {loading ? (
          <div className="py-24 text-center font-bold text-slate-300 dark:text-slate-600 italic flex flex-col items-center justify-center gap-3">
            <Loader2 className="animate-spin text-blue-500" size={32} />
            <span>Cargando colaboradores...</span>
          </div>
        ) : filteredUsuarios.length === 0 ? (
          <div className="py-24 text-center text-slate-400 dark:text-slate-500 font-medium font-sans">
            No se encontraron usuarios que coincidan con la búsqueda o filtros aplicados.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[900px] border-collapse text-left">
              <thead>
                <tr className="border-b border-slate-100 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/60 text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-400">
                  <th className="pl-6 pr-4 py-3.5">Usuario</th>
                  <th className="px-4 py-3.5">Correo</th>
                  <th className="px-4 py-3.5">Área</th>
                  <th className="px-4 py-3.5">Rol</th>
                  <th className="px-4 py-3.5">Estado</th>
                  <th className="px-4 py-3.5">Último acceso</th>
                  {isAdmin && <th className="pr-6 pl-4 py-3.5 text-right">Acciones</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {currentItems.map((usuario) => {
                  const isCurrentUser = userData?.correo === usuario.correo;
                  return (
                    <motion.tr 
                      layout
                      key={usuario.id}
                      onClick={() => setSelectedUserForDrawer(usuario)}
                      className="hover:bg-slate-50/60 dark:hover:bg-slate-800/40 transition-all group cursor-pointer duration-200"
                    >
                      {/* 1. Usuario (Avatar + Nombre) */}
                      <td className="pl-6 pr-4 py-4">
                        <div className="flex items-center gap-3">
                           {/* Avatar Circle */}
                          <div className="h-9 w-9 rounded-full overflow-hidden shrink-0 border border-slate-100 dark:border-slate-700 shadow-sm flex items-center justify-center">
                            {usuario.fotoPerfil ? (
                              <img 
                                src={usuario.fotoPerfil} 
                                alt={usuario.nombreCompleto} 
                                className="h-full w-full object-cover hover:scale-105 transition-transform"
                                referrerPolicy="no-referrer"
                              />
                            ) : (
                              <div className={cn(
                                "h-full w-full font-bold text-xs flex items-center justify-center border shadow-sm",
                                getAvatarStyles(usuario.nombreCompleto)
                              )}>
                                {getInitials(usuario.nombreCompleto)}
                              </div>
                            )}
                          </div>
                          
                          {/* Nombre completo */}
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-slate-800 dark:text-slate-100 text-xs tracking-tight leading-snug">
                              {usuario.nombreCompleto}
                            </span>
                            {isCurrentUser && (
                              <span className="inline-flex items-center rounded-md bg-blue-50 dark:bg-blue-900/40 px-1.5 py-0.5 text-[10px] font-bold text-blue-700 dark:text-blue-300 border border-blue-100/50 dark:border-blue-800/50">
                                Tú
                              </span>
                            )}
                          </div>
                        </div>
                      </td>

                      {/* 2. Correo */}
                      <td className="px-4 py-4">
                        <span className="text-xs text-slate-500 dark:text-slate-400 font-medium font-mono">
                          {usuario.correo}
                        </span>
                      </td>

                      {/* 3. Área */}
                      <td className="px-4 py-4">
                        {usuario.area ? (
                          <span className="text-xs text-slate-600 dark:text-slate-300 font-medium">
                            {usuario.area}
                          </span>
                        ) : (
                          <span className="text-xs text-slate-400 dark:text-slate-500 font-medium italic">
                            Sin área asignada
                          </span>
                        )}
                      </td>

                      {/* 4. Rol */}
                      <td className="px-4 py-4">
                        <span className={cn(
                          "inline-flex items-center rounded-lg px-2 py-0.5 text-[10px] font-bold border",
                          usuario.rol === 'Administrador' ? 'bg-blue-50 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 border-blue-100 dark:border-blue-800/50' :
                          usuario.rol === 'Soporte TI' ? 'bg-emerald-50 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-300 border-emerald-100 dark:border-emerald-800/50' :
                          'bg-indigo-50 dark:bg-indigo-900/30 text-indigo-700 dark:text-indigo-300 border-indigo-100 dark:border-indigo-800/50' // Consulta / Usuario
                        )}>
                          {usuario.rol}
                        </span>
                      </td>

                      {/* 5. Estado */}
                      <td className="px-4 py-4">
                        <div className="flex items-center gap-1.5">
                          <span className={cn(
                            "h-1.5 w-1.5 rounded-full shrink-0",
                            usuario.estado === 'activo' ? 'bg-emerald-500' : 'bg-rose-500'
                          )} />
                          <span className={cn(
                            "text-xs font-bold capitalize",
                            usuario.estado === 'activo' ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'
                          )}>
                            {usuario.estado === 'activo' ? 'Activo' : 'Inactivo'}
                          </span>
                        </div>
                      </td>

                      {/* 6. Último acceso */}
                      <td className="px-4 py-4">
                        <span className="text-xs text-slate-500 dark:text-slate-400 font-medium">
                          {formatUltimoAcceso(usuario.ultimoAcceso)}
                        </span>
                      </td>

                      {/* 7. Acciones */}
                      {isAdmin && (
                        <td className="pr-6 pl-4 py-4 text-right">
                          <div className="flex items-center justify-end gap-1 opacity-70 group-hover:opacity-100 transition-opacity">
                            <button 
                              onClick={(e) => { e.stopPropagation(); handleResendInvite(usuario); }}
                              disabled={resendingEmail === usuario.correo}
                              title="Reenviar correo de invitación"
                              className="rounded-lg p-1.5 text-slate-400 hover:bg-emerald-50 dark:hover:bg-emerald-900/30 hover:text-emerald-700 dark:hover:text-emerald-300 transition-colors cursor-pointer disabled:opacity-50"
                            >
                              {resendingEmail === usuario.correo ? (
                                <Loader2 size={13} className="animate-spin text-emerald-600 dark:text-emerald-400" />
                              ) : (
                                <Send size={13} />
                              )}
                            </button>
                            <button 
                              onClick={(e) => { e.stopPropagation(); handleOpenModal(usuario); }}
                              title="Editar colaborador"
                              className="rounded-lg p-1.5 text-slate-400 hover:bg-blue-50 dark:hover:bg-blue-900/30 hover:text-blue-700 dark:hover:text-blue-300 transition-colors cursor-pointer"
                            >
                              <Edit2 size={13} />
                            </button>
                            <button 
                              onClick={(e) => { e.stopPropagation(); handleTriggerDelete(usuario); }}
                              title="Eliminar colaborador"
                              className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 dark:hover:bg-rose-900/30 hover:text-rose-700 dark:hover:text-rose-300 transition-colors cursor-pointer"
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        </td>
                      )}
                    </motion.tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination Row */}
        {filteredUsuarios.length > 0 && (
          <div className="border-t border-slate-100 dark:border-slate-800 px-6 py-4 flex flex-col sm:flex-row items-center justify-between gap-4 bg-slate-50/50 dark:bg-slate-900/80">
            <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Mostrando <span className="font-bold text-slate-700 dark:text-slate-200">{indexOfFirstItem + 1}</span> a{' '}
              <span className="font-bold text-slate-700 dark:text-slate-200">
                {Math.min(indexOfLastItem, filteredUsuarios.length)}
              </span>{' '}
              de <span className="font-bold text-slate-700 dark:text-slate-200">{filteredUsuarios.length}</span> usuarios
            </div>

            <div className="flex items-center gap-4">
              {/* Items per page selector */}
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Por página</span>
                <select
                  value={itemsPerPage}
                  onChange={(e) => {
                    setItemsPerPage(Number(e.target.value));
                    setCurrentPage(1);
                  }}
                  className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer outline-none focus:ring-1 focus:ring-blue-500"
                >
                  <option value={5}>5</option>
                  <option value={10}>10</option>
                  <option value={25}>25</option>
                  <option value={50}>50</option>
                </select>
              </div>

              {/* Navigation controls */}
              <div className="flex items-center gap-1.5">
                <button
                  onClick={() => setCurrentPage(prev => Math.max(1, prev - 1))}
                  disabled={safeCurrentPage === 1}
                  className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-1.5 text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-700 hover:text-slate-700 dark:hover:text-slate-200 disabled:opacity-40 disabled:hover:bg-white dark:disabled:hover:bg-slate-800 disabled:hover:text-slate-500 transition-colors cursor-pointer"
                >
                  <ChevronLeft size={16} />
                </button>
                
                {Array.from({ length: totalPages }, (_, i) => i + 1).map((pageNum) => {
                  if (
                    pageNum === 1 || 
                    pageNum === totalPages || 
                    Math.abs(pageNum - safeCurrentPage) <= 1
                  ) {
                    return (
                      <button
                        key={pageNum}
                        onClick={() => setCurrentPage(pageNum)}
                        className={cn(
                          "h-8 w-8 rounded-lg text-xs font-bold transition-all cursor-pointer",
                          safeCurrentPage === pageNum
                            ? "bg-blue-600 text-white shadow-sm shadow-blue-500/10"
                            : "border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 hover:text-slate-800 dark:hover:text-white"
                        )}
                      >
                        {pageNum}
                      </button>
                    );
                  } else if (
                    pageNum === 2 || 
                    pageNum === totalPages - 1
                  ) {
                    return <span key={pageNum} className="text-slate-400 dark:text-slate-500 text-xs px-0.5">...</span>;
                  }
                  return null;
                })}

                <button
                  onClick={() => setCurrentPage(prev => Math.min(totalPages, prev + 1))}
                  disabled={safeCurrentPage === totalPages}
                  className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-1.5 text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-700 hover:text-slate-700 dark:hover:text-slate-200 disabled:opacity-40 disabled:hover:bg-white dark:disabled:hover:bg-slate-800 disabled:hover:text-slate-500 transition-colors cursor-pointer"
                >
                  <ChevronRight size={16} />
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  )}

      {/* Historial de Conexiones Tab View */}
      {activeTab === 'historial' && (
        <div className="space-y-6">
          {/* Tarjetas resumen de Conexiones */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm flex items-center gap-4">
              <div className="h-12 w-12 rounded-xl bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
                <History size={22} />
              </div>
              <div>
                <div className="text-2xl font-extrabold text-slate-800 dark:text-white leading-none">{historialConexiones.length}</div>
                <div className="text-xs font-bold text-slate-500 dark:text-slate-400 mt-1">Total Registros</div>
                <div className="text-[10px] text-slate-400 dark:text-slate-500 font-medium mt-0.5">Histórico de conexiones</div>
              </div>
            </div>

            <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm flex items-center gap-4">
              <div className="h-12 w-12 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                <Wifi size={22} />
              </div>
              <div>
                <div className="text-2xl font-extrabold text-slate-800 dark:text-white leading-none">{uniqueIpsCount}</div>
                <div className="text-xs font-bold text-slate-500 dark:text-slate-400 mt-1">IPs Públicas Únicas</div>
                <div className="text-[10px] text-slate-400 dark:text-slate-500 font-medium mt-0.5">Direcciones detectadas</div>
              </div>
            </div>

            <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm flex items-center gap-4">
              <div className="h-12 w-12 rounded-xl bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
                <MapPin size={22} />
              </div>
              <div>
                <div className="text-2xl font-extrabold text-slate-800 dark:text-white leading-none">{uniqueUbicacionesCount}</div>
                <div className="text-xs font-bold text-slate-500 dark:text-slate-400 mt-1">Ubicaciones</div>
                <div className="text-[10px] text-slate-400 dark:text-slate-500 font-medium mt-0.5">Ciudades / Regiones</div>
              </div>
            </div>

            <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm flex items-center gap-4">
              <div className="h-12 w-12 rounded-xl bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                <Activity size={22} />
              </div>
              <div>
                <div className="text-2xl font-extrabold text-slate-800 dark:text-white leading-none">{todayCount}</div>
                <div className="text-xs font-bold text-slate-500 dark:text-slate-400 mt-1">Conexiones Hoy</div>
                <div className="text-[10px] text-slate-400 dark:text-slate-500 font-medium mt-0.5">Ingresos del día</div>
              </div>
            </div>
          </div>

          {/* Filtros e Historial Header */}
          <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex-1 flex flex-col sm:flex-row items-center gap-3">
              {/* Buscador */}
              <div className="relative w-full sm:w-80">
                <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 dark:text-slate-500" />
                <input
                  type="text"
                  placeholder="Buscar por usuario, IP, ciudad o navegador..."
                  value={searchTermHistorial}
                  onChange={(e) => {
                    setSearchTermHistorial(e.target.value);
                    setCurrentPageHistorial(1);
                  }}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-800 pl-10 pr-4 py-2 text-xs text-slate-800 dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-500 focus:border-blue-500 focus:bg-white dark:focus:bg-slate-800 focus:outline-hidden transition-all"
                />
              </div>

              {/* Filtro por usuario */}
              <div className="w-full sm:w-56">
                <select
                  value={filterUserHistorial}
                  onChange={(e) => {
                    setFilterUserHistorial(e.target.value);
                    setCurrentPageHistorial(1);
                  }}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-800 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 focus:border-blue-500 focus:bg-white dark:focus:bg-slate-800 focus:outline-hidden transition-all"
                >
                  <option value="Todos">Todos los Usuarios</option>
                  {usuarios.map(u => (
                    <option key={u.id} value={u.correo} className="bg-white dark:bg-slate-900">
                      {u.nombreCompleto} ({u.correo})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={handleManualRegisterConnection}
                disabled={registeringLog}
                className="flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2 text-xs font-bold text-slate-700 dark:text-slate-200 shadow-2xs hover:bg-slate-50 dark:hover:bg-slate-700 hover:text-blue-600 dark:hover:text-blue-400 transition-all cursor-pointer disabled:opacity-50"
              >
                <RefreshCw size={14} className={cn(registeringLog && "animate-spin")} />
                <span>Registrar Mi Conexión Actual</span>
              </button>
            </div>
          </div>

          {/* Tabla de Historial de Conexiones */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm overflow-hidden">
            {loadingHistorial ? (
              <div className="p-12 text-center space-y-3">
                <Loader2 size={24} className="animate-spin text-blue-600 mx-auto" />
                <p className="text-xs text-slate-500 dark:text-slate-400 font-medium">Cargando historial de conexiones...</p>
              </div>
            ) : filteredHistorial.length === 0 ? (
              <div className="p-12 text-center space-y-3">
                <History size={36} className="text-slate-300 dark:text-slate-600 mx-auto stroke-1" />
                <h4 className="text-sm font-bold text-slate-700 dark:text-slate-200">Sin registros de conexión</h4>
                <p className="text-xs text-slate-400 dark:text-slate-500 max-w-sm mx-auto">
                  No se encontraron accesos registrados con los filtros seleccionados.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/70 text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-400">
                      <th className="py-3 px-4">Usuario</th>
                      <th className="py-3 px-4">IP Pública</th>
                      <th className="py-3 px-4">Ubicación (Geolocalización)</th>
                      <th className="py-3 px-4">Dispositivo / Navegador</th>
                      <th className="py-3 px-4">Fecha y Hora</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-medium text-slate-700 dark:text-slate-300">
                    {currentItemsHistorial.map((log) => (
                      <tr key={log.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/50 transition-colors">
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-3">
                            <div className={cn(
                              "h-8 w-8 rounded-full font-bold text-xs flex items-center justify-center shrink-0 border shadow-3xs",
                              getAvatarStyles(log.usuarioNombre || log.usuarioCorreo || 'U')
                            )}>
                              {getInitials(log.usuarioNombre || log.usuarioCorreo || 'U')}
                            </div>
                            <div>
                              <div className="font-bold text-slate-900 dark:text-white font-sans">{log.usuarioNombre}</div>
                              <div className="text-[11px] text-slate-400 font-mono">{log.usuarioCorreo}</div>
                            </div>
                          </div>
                        </td>

                        <td className="py-3 px-4">
                          <div className="flex items-center gap-2">
                            <span className="font-mono font-bold text-slate-900 dark:text-slate-200 bg-slate-100/90 dark:bg-slate-800 border border-slate-200/60 dark:border-slate-700 px-2.5 py-1 rounded-lg text-xs flex items-center gap-1.5 shadow-3xs">
                              <Wifi size={13} className="text-blue-600 dark:text-blue-400 shrink-0" />
                              {log.ipPublica || 'N/A'}
                            </span>
                            {log.isp && (
                              <span className="text-[10px] text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-800/80 border border-slate-100 dark:border-slate-700 px-2 py-0.5 rounded-md truncate max-w-[140px]" title={log.isp}>
                                {log.isp}
                              </span>
                            )}
                          </div>
                        </td>

                        <td className="py-3 px-4">
                          <div className="flex items-center gap-1.5 text-slate-800 dark:text-slate-200 font-semibold">
                            <MapPin size={14} className="text-rose-500 shrink-0" />
                            <span>{log.ubicacion || 'Ubicación no disponible'}</span>
                          </div>
                        </td>

                        <td className="py-3 px-4">
                          <div className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
                            <Monitor size={14} className="text-slate-400 shrink-0" />
                            <span className="text-xs">{log.dispositivo || 'Navegador Web'}</span>
                          </div>
                        </td>

                        <td className="py-3 px-4">
                          <div className="text-slate-600 dark:text-slate-400 font-mono text-xs flex items-center gap-1.5">
                            <Clock size={13} className="text-slate-400 shrink-0" />
                            <span>{formatUltimoAcceso(log.fecha)}</span>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {/* Pagination for Connection History */}
            {filteredHistorial.length > 0 && (
              <div className="p-4 border-t border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/80 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500 dark:text-slate-400">
                <div>
                  Mostrando <span className="font-bold text-slate-800 dark:text-slate-200">{indexOfFirstItemHistorial + 1}</span> a <span className="font-bold text-slate-800 dark:text-slate-200">{Math.min(indexOfLastItemHistorial, filteredHistorial.length)}</span> de <span className="font-bold text-slate-800 dark:text-slate-200">{filteredHistorial.length}</span> conexiones
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    onClick={() => setCurrentPageHistorial(p => Math.max(1, p - 1))}
                    disabled={safePageHistorial === 1}
                    className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-40 transition-colors cursor-pointer"
                  >
                    <ChevronLeft size={16} />
                  </button>
                  <span className="px-3 font-semibold text-slate-700 dark:text-slate-300">
                    Página {safePageHistorial} de {totalPagesHistorial}
                  </span>
                  <button
                    onClick={() => setCurrentPageHistorial(p => Math.min(totalPagesHistorial, p + 1))}
                    disabled={safePageHistorial === totalPagesHistorial}
                    className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-40 transition-colors cursor-pointer"
                  >
                    <ChevronRight size={16} />
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      <AnimatePresence>
        {/* Animated Slideover Drawer for User Details */}
        {selectedUserForDrawer && (
          <>
            {/* Backdrop */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 0.5 }}
              exit={{ opacity: 0 }}
              onClick={() => setSelectedUserForDrawer(null)}
              className="fixed inset-0 bg-slate-900/80 z-50 pointer-events-auto"
            />

            {/* Slideover Sheet */}
            <motion.div
              initial={{ x: '100%' }}
              animate={{ x: 0 }}
              exit={{ x: '100%' }}
              transition={{ type: 'spring', damping: 24, stiffness: 180 }}
              className="fixed inset-y-0 right-0 w-full max-w-md bg-white dark:bg-slate-900 border-l border-slate-100 dark:border-slate-800 shadow-2xl z-50 flex flex-col pointer-events-auto"
            >
              {/* Drawer Header */}
              <div className="p-6 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="h-8 w-8 rounded-lg bg-blue-50 dark:bg-blue-950/50 border border-blue-100 dark:border-blue-800 text-blue-600 dark:text-blue-400 flex items-center justify-center shadow-xs">
                    <UserIcon size={16} className="stroke-[2.2]" />
                  </div>
                  <h3 className="font-black text-slate-900 dark:text-white text-sm tracking-tight">Expediente de Colaborador</h3>
                </div>
                <button 
                  onClick={() => setSelectedUserForDrawer(null)}
                  className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800 hover:text-slate-600 dark:hover:text-slate-300 transition-all cursor-pointer"
                >
                  <X size={18} />
                </button>
              </div>

              {/* Drawer Content */}
              <div className="flex-1 overflow-y-auto p-6 space-y-6">
                
                {/* Profile Card */}
                <div className="bg-slate-50/70 dark:bg-slate-800/50 border border-slate-100/80 dark:border-slate-800 rounded-2xl p-5 space-y-4 shadow-3xs flex flex-col items-center text-center">
                  <div className="h-20 w-20 rounded-full overflow-hidden shrink-0 border border-slate-200/55 dark:border-slate-700 shadow-sm flex items-center justify-center bg-white dark:bg-slate-800">
                    {selectedUserForDrawer.fotoPerfil ? (
                      <img 
                        src={selectedUserForDrawer.fotoPerfil} 
                        alt={selectedUserForDrawer.nombreCompleto} 
                        className="h-full w-full object-cover"
                        referrerPolicy="no-referrer"
                      />
                    ) : (
                      <div className={cn(
                        "h-full w-full font-bold text-2xl flex items-center justify-center shadow-sm",
                        getAvatarStyles(selectedUserForDrawer.nombreCompleto)
                      )}>
                        {getInitials(selectedUserForDrawer.nombreCompleto)}
                      </div>
                    )}
                  </div>

                  <div>
                    <h4 className="text-base font-black text-slate-900 dark:text-white tracking-tight font-sans">{selectedUserForDrawer.nombreCompleto}</h4>
                    <p className="text-xs text-slate-500 dark:text-slate-400 font-medium mt-0.5">{selectedUserForDrawer.puesto || 'Puesto no especificado'}</p>
                    {selectedUserForDrawer.direccion && (
                      <p className="text-xs text-blue-600 dark:text-blue-400 font-medium mt-0.5">{selectedUserForDrawer.direccion}</p>
                    )}
                    <p className="text-[11px] text-slate-400 dark:text-slate-500 font-bold uppercase mt-1 tracking-wider">{selectedUserForDrawer.area || 'Área no asignada'}</p>
                  </div>

                  <div className="flex items-center gap-2 pt-1">
                    <span className={cn(
                      "inline-flex items-center rounded-full px-2.5 py-0.5 text-[9px] font-black uppercase tracking-widest border shadow-3xs",
                      selectedUserForDrawer.rol === 'Administrador' ? 'bg-blue-50 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800' :
                      selectedUserForDrawer.rol === 'Soporte TI' ? 'bg-emerald-50 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800' :
                      'bg-indigo-50 dark:bg-indigo-900/40 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800'
                    )}>
                      {selectedUserForDrawer.rol}
                    </span>

                    <span className={cn(
                      "inline-flex items-center rounded-full px-2.5 py-0.5 text-[9px] font-black uppercase tracking-widest border shadow-3xs",
                      selectedUserForDrawer.estado === 'activo'
                        ? "bg-emerald-50 dark:bg-emerald-900/40 border-emerald-200 dark:border-emerald-800 text-emerald-600 dark:text-emerald-400"
                        : "bg-red-50 dark:bg-red-900/40 border-red-200 dark:border-red-800 text-red-600 dark:text-red-400"
                    )}>
                      {selectedUserForDrawer.estado === 'activo' ? 'Activo' : 'Inactivo'}
                    </span>
                  </div>
                </div>

                {/* Personal Details list */}
                <div className="space-y-3">
                  <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest block">Información de Contacto</span>
                  
                  <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl p-4 shadow-3xs space-y-3 text-xs">
                    <div className="flex items-center gap-3">
                      <div className="h-7 w-7 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-100 dark:border-slate-700 flex items-center justify-center text-slate-400">
                        <Mail size={14} />
                      </div>
                      <div className="min-w-0 flex-1">
                        <span className="text-[9px] font-bold text-slate-400 uppercase block leading-none font-sans">CORREO ELECTRÓNICO</span>
                        <span className="font-extrabold text-slate-700 dark:text-slate-200 block mt-1 truncate font-mono">{selectedUserForDrawer.correo}</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-3">
                      <div className="h-7 w-7 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-100 dark:border-slate-700 flex items-center justify-center text-slate-400">
                        <Phone size={14} />
                      </div>
                      <div>
                        <span className="text-[9px] font-bold text-slate-400 uppercase block leading-none font-sans">TELÉFONO</span>
                        <span className="font-extrabold text-slate-700 dark:text-slate-200 block mt-1">{selectedUserForDrawer.telefono || 'No registrado'}</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-3 border-t border-slate-50 dark:border-slate-800 pt-3">
                      <div className="h-7 w-7 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-100 dark:border-slate-700 flex items-center justify-center text-slate-400">
                        <Calendar size={14} />
                      </div>
                      <div>
                        <span className="text-[9px] font-bold text-slate-400 uppercase block leading-none font-sans">FECHA DE REGISTRO</span>
                        <span className="font-extrabold text-slate-700 dark:text-slate-200 block mt-1">
                          {selectedUserForDrawer.fechaCreacion ? formatUltimoAcceso(selectedUserForDrawer.fechaCreacion) : 'N/A'}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-3">
                      <div className="h-7 w-7 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-100 dark:border-slate-700 flex items-center justify-center text-slate-400">
                        <Clock size={14} />
                      </div>
                      <div>
                        <span className="text-[9px] font-bold text-slate-400 uppercase block leading-none font-sans">ÚLTIMO ACCESO</span>
                        <span className="font-extrabold text-slate-700 dark:text-slate-200 block mt-1">
                          {formatUltimoAcceso(selectedUserForDrawer.ultimoAcceso)}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Connection History Section inside Drawer */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest block">Historial Reciente de Conexiones</span>
                    <span className="text-[10px] font-mono font-bold text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/50 px-2 py-0.5 rounded-full border border-blue-100 dark:border-blue-900">
                      {historialConexiones.filter(h => h.usuarioId === selectedUserForDrawer.id || h.usuarioCorreo === selectedUserForDrawer.correo).length} registros
                    </span>
                  </div>

                  <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl p-4 shadow-3xs space-y-3 text-xs">
                    {(() => {
                      const userLogs = historialConexiones.filter(h => h.usuarioId === selectedUserForDrawer.id || h.usuarioCorreo === selectedUserForDrawer.correo).slice(0, 5);
                      if (userLogs.length === 0) {
                        return (
                          <p className="text-slate-400 italic text-xs py-2 text-center">
                            No hay accesos recientes registrados para este usuario.
                          </p>
                        );
                      }
                      return (
                        <div className="space-y-3 divide-y divide-slate-100 dark:divide-slate-800">
                          {userLogs.map((log) => (
                            <div key={log.id} className="pt-2.5 first:pt-0 space-y-1">
                              <div className="flex items-center justify-between text-xs">
                                <span className="font-mono font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                                  <Wifi size={12} className="text-blue-500 shrink-0" />
                                  {log.ipPublica || 'IP Desconocida'}
                                </span>
                                <span className="text-[10px] font-medium text-slate-400">
                                  {formatUltimoAcceso(log.fecha)}
                                </span>
                              </div>
                              <div className="flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400 font-medium">
                                <span className="flex items-center gap-1 text-slate-600 dark:text-slate-300 truncate">
                                  <MapPin size={11} className="text-rose-500 shrink-0" />
                                  {log.ubicacion || 'Ubicación no disponible'}
                                </span>
                              </div>
                              {log.dispositivo && (
                                <div className="text-[10px] text-slate-400 flex items-center gap-1">
                                  <Monitor size={10} className="text-slate-400 shrink-0" />
                                  <span>{log.dispositivo}</span>
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      );
                    })()}
                  </div>
                </div>

                {/* Acciones de Invitación */}
                {isAdmin && (
                  <div className="space-y-3">
                    <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest block">Gestión de Invitación</span>
                    
                    <div className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200/60 dark:border-slate-700/60 rounded-2xl p-4 space-y-3">
                      <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed font-sans">
                        Reenvía el correo de invitación con el enlace de acceso e instrucciones de configuración.
                      </p>

                      <button
                        onClick={() => handleResendInvite(selectedUserForDrawer)}
                        disabled={resendingEmail === selectedUserForDrawer.correo}
                        className="w-full flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-xs font-bold text-white shadow-xs hover:bg-blue-700 transition-all cursor-pointer disabled:opacity-50"
                      >
                        {resendingEmail === selectedUserForDrawer.correo ? (
                          <>
                            <Loader2 size={14} className="animate-spin" />
                            <span>Enviando por SMTP...</span>
                          </>
                        ) : (
                          <>
                            <Send size={14} />
                            <span>Reenviar Correo de Invitación</span>
                          </>
                        )}
                      </button>

                      <p className="text-[10px] text-slate-400 leading-tight">
                        *Nota: Si el destinatario no ubica el correo en su Bandeja de Entrada, pídela revisar su carpeta de <strong>Correo no deseado / Spam</strong>.
                      </p>
                    </div>
                  </div>
                )}

                {/* Assigned Hardware Section */}
                <div className="space-y-3">
                  <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest block font-sans">Equipamiento TI Asignado</span>
                  
                  <div className="space-y-2.5">
                    {equipos.filter(e => e.usuarioAsignadoId === selectedUserForDrawer.id || (e.usuarioAsignadoNombre && e.usuarioAsignadoNombre === selectedUserForDrawer.nombreCompleto)).length > 0 ? (
                      equipos.filter(e => e.usuarioAsignadoId === selectedUserForDrawer.id || (e.usuarioAsignadoNombre && e.usuarioAsignadoNombre === selectedUserForDrawer.nombreCompleto)).map(equipo => (
                        <div key={equipo.id} className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 p-4 rounded-2xl shadow-3xs flex items-center justify-between gap-4">
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="h-9 w-9 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-100 dark:border-slate-700 flex items-center justify-center text-slate-500 dark:text-slate-400 shrink-0">
                              <Laptop size={18} />
                            </div>
                            <div className="min-w-0 leading-tight">
                              <span className="font-black text-xs text-slate-800 dark:text-slate-100 block truncate">{equipo.marca} {equipo.modelo}</span>
                              <span className="text-[10px] font-bold text-slate-400 block font-mono mt-0.5">S/N: {equipo.numeroSerie || equipo.serviceTag || 'N/A'}</span>
                            </div>
                          </div>
                          
                          <span className={cn(
                            "rounded-full px-2 py-0.5 text-[8px] font-black uppercase tracking-wider border shadow-3xs shrink-0",
                            equipo.estado === 'En uso' ? 'bg-blue-50 dark:bg-blue-900/40 border-blue-200 dark:border-blue-800 text-blue-600 dark:text-blue-300' :
                            equipo.estado === 'Disponible' ? 'bg-emerald-50 dark:bg-emerald-900/40 border-emerald-200 dark:border-emerald-800 text-emerald-600 dark:text-emerald-300' :
                            'bg-amber-50 dark:bg-amber-900/40 border-amber-200 dark:border-amber-800 text-amber-600 dark:text-amber-300'
                          )}>
                            {equipo.estado}
                          </span>
                        </div>
                      ))
                    ) : (
                      <div className="text-center py-8 bg-slate-50/50 dark:bg-slate-800/40 rounded-2xl border border-dashed border-slate-200 dark:border-slate-700 px-4">
                        <div className="h-10 w-10 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-400 flex items-center justify-center mx-auto mb-2">
                          <Laptop size={16} />
                        </div>
                        <span className="text-xs font-extrabold text-slate-700 dark:text-slate-300 block">Sin equipos asignados</span>
                        <p className="text-[10px] text-slate-400 mt-1 max-w-[200px] mx-auto leading-relaxed">
                          Este colaborador no cuenta con equipos de TI asignados en el inventario actual.
                        </p>
                      </div>
                    )}
                  </div>
                </div>

              </div>

              {/* Drawer Footer Actions */}
              <div className="p-6 border-t border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/80 flex gap-3 shrink-0">
                <button 
                  onClick={() => setSelectedUserForDrawer(null)}
                  className="flex-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 py-3 font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 transition-all font-sans cursor-pointer text-center text-sm"
                >
                  Cerrar
                </button>
                {isAdmin && (
                  <>
                    <button 
                      onClick={() => {
                        const u = selectedUserForDrawer;
                        setSelectedUserForDrawer(null);
                        handleOpenModal(u);
                      }}
                      className="flex-1 rounded-xl bg-blue-600 py-3 font-bold text-white hover:bg-blue-700 shadow-md shadow-blue-500/10 transition-all font-sans cursor-pointer text-center text-sm"
                    >
                      Editar Perfil
                    </button>
                    <button 
                      onClick={() => {
                        const u = selectedUserForDrawer;
                        setSelectedUserForDrawer(null);
                        handleTriggerDelete(u);
                      }}
                      className="rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200/80 dark:border-rose-900 px-4 py-3 font-bold text-rose-600 dark:text-rose-400 hover:bg-rose-100 dark:hover:bg-rose-900/60 transition-all font-sans cursor-pointer text-center text-sm flex items-center gap-1.5"
                      title="Eliminar colaborador"
                    >
                      <Trash2 size={16} />
                      <span className="hidden sm:inline">Eliminar</span>
                    </button>
                  </>
                )}
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {isModalOpen && (
          <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
             <motion.div 
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="absolute inset-0 bg-gray-900/60 backdrop-blur-sm"
                onClick={() => setIsModalOpen(false)}
             />
             <motion.div 
                initial={{ scale: 0.95, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0.95, opacity: 0 }}
                className="relative w-full max-w-lg rounded-3xl bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 p-8 shadow-2xl"
             >
                <div className="mb-6 flex items-center justify-between">
                   <h3 className="text-xl font-bold text-gray-900 dark:text-white">
                     {editingUsuario ? 'Editar Colaborador' : 'Invitar Colaborador'}
                   </h3>
                   <button onClick={() => setIsModalOpen(false)} className="rounded-lg p-2 hover:bg-gray-100 dark:hover:bg-slate-800 text-gray-500 dark:text-slate-400">
                     <X size={24} />
                   </button>
                </div>

                <form onSubmit={handleSubmit} className="space-y-6">
                   <div className="grid gap-4 sm:grid-cols-2">
                       <div className="col-span-full">
                          {/* Foto de Perfil */}
                           <div className="col-span-full flex flex-col items-center gap-3 bg-slate-50 dark:bg-slate-800/60 p-4 rounded-xl border border-slate-100 dark:border-slate-750 mb-2">
                              <div className="relative h-20 w-20 rounded-full overflow-hidden bg-gray-100 dark:bg-slate-700 border-2 border-white dark:border-slate-600 shadow">
                                 {formData.fotoPerfil ? (
                                    <img src={formData.fotoPerfil} alt="Previsualización" className="h-full w-full object-cover" />
                                 ) : (
                                    <div className="flex h-full w-full items-center justify-center text-gray-300 dark:text-slate-500">
                                       <UserIcon size={32} />
                                    </div>
                                 )}
                              </div>
                              <label className="cursor-pointer text-xs font-bold text-blue-600 dark:text-blue-400 hover:text-blue-700 uppercase tracking-wider transition-colors">
                                 {uploadingPhoto ? 'Procesando...' : 'Cambiar Foto de Perfil'}
                                 <input 
                                    type="file" 
                                    accept="image/*" 
                                    className="hidden" 
                                    onChange={handleModalPhotoUpload}
                                    disabled={uploadingPhoto}
                                 />
                              </label>
                           </div>

                           <label className="mb-2 block text-sm font-bold text-gray-700 dark:text-slate-300">Nombre Completo *</label>
                          <input 
                            type="text" required
                            value={formData.nombreCompleto}
                            onChange={(e) => setFormData({ ...formData, nombreCompleto: e.target.value })}
                            className="w-full rounded-xl border border-gray-200 dark:border-slate-700 bg-gray-50 dark:bg-slate-800 px-4 py-3 text-sm text-slate-900 dark:text-white focus:border-blue-600"
                          />
                       </div>
                       <div>
                          <label className="mb-2 block text-sm font-bold text-gray-700 dark:text-slate-300">Correo *</label>
                          <input 
                            type="email" required
                            value={formData.correo}
                            onChange={(e) => setFormData({ ...formData, correo: e.target.value })}
                            className="w-full rounded-xl border border-gray-200 dark:border-slate-700 bg-gray-50 dark:bg-slate-800 px-4 py-3 text-sm text-slate-900 dark:text-white focus:border-blue-600"
                          />
                       </div>
                       <div>
                          <label className="mb-2 block text-sm font-bold text-gray-700 dark:text-slate-300">Teléfono</label>
                          <input 
                            type="text"
                            value={formData.telefono}
                            onChange={(e) => setFormData({ ...formData, telefono: e.target.value })}
                            className="w-full rounded-xl border border-gray-200 dark:border-slate-700 bg-gray-50 dark:bg-slate-800 px-4 py-3 text-sm text-slate-900 dark:text-white focus:border-blue-600"
                          />
                       </div>
                       <div>
                          <label className="mb-2 block text-sm font-bold text-gray-700 dark:text-slate-300">Puesto / Cargo</label>
                          <input 
                            type="text"
                            placeholder="Ej: Administrador de Bases de Datos"
                            value={formData.puesto}
                            onChange={(e) => setFormData({ ...formData, puesto: e.target.value })}
                            className="w-full rounded-xl border border-gray-200 dark:border-slate-700 bg-gray-50 dark:bg-slate-800 px-4 py-3 text-sm text-slate-900 dark:text-white focus:border-blue-600 font-medium"
                          />
                       </div>
                       <div>
                          <label className="mb-2 block text-sm font-bold text-gray-700 dark:text-slate-300">Dirección a la que pertenece</label>
                          <input 
                            type="text"
                            placeholder="Ej: Dirección de Tecnologías de la Información"
                            value={formData.direccion || ''}
                            onChange={(e) => setFormData({ ...formData, direccion: e.target.value })}
                            className="w-full rounded-xl border border-gray-200 dark:border-slate-700 bg-gray-50 dark:bg-slate-800 px-4 py-3 text-sm text-slate-900 dark:text-white focus:border-blue-600 font-medium"
                          />
                       </div>
                       <div>
                          <label className="mb-2 block text-sm font-bold text-gray-700 dark:text-slate-300">Área / Departamento</label>
                          <input 
                            type="text"
                            placeholder="Ej: Infraestructura TI / Soporte Técnico"
                            value={formData.area}
                            onChange={(e) => setFormData({ ...formData, area: e.target.value })}
                            className="w-full rounded-xl border border-gray-200 dark:border-slate-700 bg-gray-50 dark:bg-slate-800 px-4 py-3 text-sm text-slate-900 dark:text-white focus:border-blue-600 font-medium"
                          />
                       </div>
                       <div>
                          <label className="mb-2 block text-sm font-bold text-gray-700 dark:text-slate-300">Rol *</label>
                          <select 
                            value={formData.rol}
                            onChange={(e) => setFormData({ ...formData, rol: e.target.value as UserRole })}
                            className="w-full rounded-xl border border-gray-200 dark:border-slate-700 bg-gray-50 dark:bg-slate-800 px-4 py-3 text-sm text-slate-900 dark:text-white focus:border-blue-600 font-medium"
                          >
                            <option value="Consulta" className="bg-white dark:bg-slate-900">Consulta (Solo lectura sin descargas ni modificaciones)</option>
                            <option value="Soporte TI" className="bg-white dark:bg-slate-900">Soporte TI (Crear/Agregar y Editar, sin permiso de eliminar)</option>
                            <option value="Administrador" className="bg-white dark:bg-slate-900">Administrador (Control Total del Portal)</option>
                          </select>
                          <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400 leading-normal font-normal">
                            {formData.rol === 'Consulta' && '• Solo lectura: Podrá ver información del sistema. No podrá descargar reportes/archivos ni modificar datos.'}
                            {formData.rol === 'Soporte TI' && '• Soporte TI: Podrá crear y modificar registros. No podrá eliminar equipos, usuarios ni configuraciones.'}
                            {formData.rol === 'Administrador' && '• Administrador: Acceso y control total del portal, incluyendo eliminación y gestión avanzada.'}
                          </p>
                       </div>
                       <div>
                          <label className="mb-2 block text-sm font-bold text-gray-700 dark:text-slate-300">Estado</label>
                          <select 
                            value={formData.estado}
                            onChange={(e) => setFormData({ ...formData, estado: e.target.value as 'activo' | 'inactivo' })}
                            className="w-full rounded-xl border border-gray-200 dark:border-slate-700 bg-gray-50 dark:bg-slate-800 px-4 py-3 text-sm text-slate-900 dark:text-white focus:border-blue-600"
                          >
                            <option value="activo" className="bg-white dark:bg-slate-900">Activo</option>
                            <option value="inactivo" className="bg-white dark:bg-slate-900">Inactivo</option>
                          </select>
                       </div>
                   </div>

                   <button 
                    type="submit"
                    className="w-full rounded-xl bg-blue-600 py-4 font-bold text-white shadow-lg shadow-blue-500/20 hover:bg-blue-700 focus:outline-none transition-all font-sans cursor-pointer"
                   >
                     {editingUsuario ? 'Actualizar Colaborador' : 'Enviar Invitación'}
                   </button>
                </form>
             </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}

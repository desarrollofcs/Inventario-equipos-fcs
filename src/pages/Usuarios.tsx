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
  Activity,
  BarChart3
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  Legend,
  CartesianGrid
} from 'recharts';
import { Usuario, UserRole, Equipo, HistorialConexion } from '../types';
import { registrarConexionUsuario } from '../services/connectionLogService';
import { sanitizeAdminUserPayload } from '../lib/fieldSecurity';
import { cn } from '../lib/utils';
import { PageHeader, Panel, PanelTitle, Segmented, Chip, EmptyState, Avatar, btnPrimary, btnSmall, iconBtn, inputBase, thClass, tdClass } from '../components/ui';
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
  const [activeTab, setActiveTab] = useState<'usuarios' | 'historial' | 'estadisticas'>('usuarios');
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
      } else if (!formData.correo) {
        // Personal sin correo: registro de directorio sin acceso al sistema.
        await addDoc(collection(db, 'usuarios'), {
          ...sanitized,
          correo: '',
          fechaCreacion: serverTimestamp(),
          ultimoAcceso: serverTimestamp()
        });
      } else {
        // Con correo: el servidor crea la cuenta de Firebase y el perfil en
        // /usuarios/{uid}, que es el que usan el inicio de sesión y las reglas.
        {
          try {
            const origin = window.location.origin;
            const res = await apiFetch('/api/invite', {
              method: 'POST',
              body: JSON.stringify({
                email: formData.correo.toLowerCase().trim(),
                role: formData.rol || 'Consulta',
                appUrl: origin,
                profile: {
                  ...sanitized,
                  area: formData.area || 'Tecnología de la Información'
                }
              })
            });

            const data = await res.json();
            if (!res.ok) {
              throw new Error(data.message || data.error || 'No se pudo registrar al colaborador.');
            }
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

  // Solicitudes de acceso pendientes y aprobación rápida
  const DOMINIOS_INSTITUCIONALES = ['fundacioncarlosslim.org', 'desarrollofcs.mx'];
  const esCorreoInstitucional = (correo?: string) =>
    DOMINIOS_INSTITUCIONALES.includes((correo || '').toLowerCase().trim().split('@')[1] || '');
  const pendientes = usuarios
    .filter((u) => u.estado === 'inactivo')
    .sort((a, b) => (parseDateValue(b.fechaCreacion)?.getTime() || 0) - (parseDateValue(a.fechaCreacion)?.getTime() || 0));
  const [rolAprobacion, setRolAprobacion] = useState<Record<string, UserRole>>({});
  const [aprobando, setAprobando] = useState<string | null>(null);
  const handleAprobarAcceso = async (usuario: Usuario, rol: UserRole) => {
    if (!canModify) return;
    if (rol === 'Administrador' && !isAdmin) return;
    const ok = await confirm({
      title: `¿Dar acceso a ${usuario.nombreCompleto}?`,
      message: `${usuario.correo} podrá entrar al inventario con el rol ${rol}.${esCorreoInstitucional(usuario.correo) ? '' : ' Este correo no es del dominio institucional.'}`,
      confirmText: 'Aprobar acceso',
      cancelText: 'Cancelar',
      variant: esCorreoInstitucional(usuario.correo) ? 'info' : 'warning'
    });
    if (!ok) return;
    try {
      setAprobando(usuario.id);
      await updateDoc(doc(db, 'usuarios', usuario.id), {
        ...sanitizeAdminUserPayload({ estado: 'activo', rol }),
        actualizadoEn: serverTimestamp()
      });
    } catch (err) {
      console.error('Error al aprobar acceso:', err);
      alert('No se pudo aprobar el acceso. Intenta de nuevo.');
    } finally {
      setAprobando(null);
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
    <div className="space-y-6 pb-16">
      <PageHeader
        title="Usuarios"
        subtitle={`${metricActivos} ${metricActivos === 1 ? 'persona' : 'personas'} con acceso al inventario`}
        actions={
          isAdmin ? (
            <button type="button" onClick={() => handleOpenModal()} className={btnPrimary}>
              <UserPlus size={16} />
              Invitar usuario
            </button>
          ) : undefined
        }
      />

      <Segmented
        label="Sección de usuarios"
        value={activeTab}
        onChange={(v) => setActiveTab(v)}
        options={[
          { value: 'usuarios', label: 'Personas', count: usuarios.length },
          { value: 'historial', label: 'Historial de conexiones', count: historialConexiones.length },
          { value: 'estadisticas', label: 'Estadísticas de Acceso', count: metricPendientes },
        ]}
      />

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

      {/* Solicitudes de acceso por revisar */}
      {canModify && (
        <section aria-labelledby="solicitudes-titulo" className="rounded-3xl border border-blue-200/70 bg-blue-50 p-5 sm:p-6 dark:border-blue-900/60 dark:bg-blue-950/40">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="solicitudes-titulo" className="text-xl font-bold text-fcs-navy dark:text-blue-100 text-display-soft">
              {pendientes.length === 0
                ? 'Solicitudes de acceso'
                : pendientes.length === 1 ? '1 solicitud de acceso por revisar' : `${pendientes.length} solicitudes de acceso por revisar`}
            </h2>
            <span className="text-[13px] text-blue-800 dark:text-blue-300">Revisa que el correo sea institucional antes de aprobar</span>
          </div>
          {pendientes.length === 0 ? (
            <p className="mt-2 text-sm text-blue-800 dark:text-blue-300">No hay solicitudes por revisar. Las nuevas aparecerán aquí.</p>
          ) : (
            <ul className="mt-4 flex flex-col gap-2.5">
              {pendientes.map((u) => {
                const sospechoso = !esCorreoInstitucional(u.correo);
                const rolElegido = rolAprobacion[u.id] || 'Consulta';
                return (
                  <li key={u.id} className="flex flex-wrap items-center gap-x-5 gap-y-3 rounded-2xl border border-blue-100 bg-white px-4 py-3.5 dark:border-blue-900/50 dark:bg-slate-900">
                    <Avatar name={u.nombreCompleto} src={u.fotoPerfil} size={40} />
                    <span className="flex min-w-[200px] flex-1 flex-col">
                      <span className="text-sm font-semibold text-slate-900 dark:text-white">{u.nombreCompleto}</span>
                      <span className={cn('text-[13px]', sospechoso ? 'font-semibold text-amber-800 dark:text-amber-300' : 'text-slate-500 dark:text-slate-400')}>{u.correo}</span>
                    </span>
                    <span className="min-w-[150px] flex-1 text-[13px] text-slate-500 dark:text-slate-400">
                      {u.fechaCreacion ? `Se registró ${formatUltimoAcceso(u.fechaCreacion).toLowerCase()}` : 'Sin fecha de registro'}
                    </span>
                    {sospechoso && <Chip tone="amber">Dominio distinto al institucional</Chip>}
                    <label className="flex h-10 items-center gap-2 rounded-[10px] border border-slate-200 px-3 text-[13px] text-slate-500 dark:border-slate-700 dark:text-slate-400">
                      Rol
                      <select
                        value={rolElegido}
                        onChange={(e) => setRolAprobacion((prev) => ({ ...prev, [u.id]: e.target.value as UserRole }))}
                        className="bg-transparent text-sm font-semibold text-slate-900 outline-none cursor-pointer dark:text-white"
                      >
                        <option value="Consulta">Consulta</option>
                        <option value="Soporte TI">Soporte TI</option>
                        {isAdmin && <option value="Administrador">Administrador</option>}
                      </select>
                    </label>
                    <span className="flex gap-2">
                      {isAdmin && (
                        <button type="button" onClick={() => handleTriggerDelete(u)} className={cn(btnSmall, 'h-10 text-red-700 dark:text-red-400')}>
                          Rechazar
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleAprobarAcceso(u, rolElegido)}
                        disabled={aprobando === u.id}
                        className={cn(btnSmall, 'h-10 border-0 bg-fcs-navy px-4 text-white hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 disabled:opacity-60')}
                      >
                        {aprobando === u.id ? <Loader2 size={14} className="animate-spin" /> : null}
                        Aprobar acceso
                      </button>
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      )}

      {/* Directorio */}
      <Panel aria-labelledby="directorio-titulo" className="overflow-hidden">
        <div className="flex flex-col gap-4 p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <PanelTitle id="directorio-titulo">Directorio</PanelTitle>
            <Segmented
              label="Filtrar por rol"
              size="sm"
              value={filterRol}
              onChange={(v) => { setFilterRol(v); setCurrentPage(1); }}
              options={[
                { value: 'Todos', label: 'Todos', count: usuarios.length },
                { value: 'Administrador', label: 'Administradores', count: usuarios.filter((u) => u.rol === 'Administrador').length },
                { value: 'Soporte TI', label: 'Soporte TI', count: usuarios.filter((u) => u.rol === 'Soporte TI').length },
                { value: 'Consulta', label: 'Consulta', count: usuarios.filter((u) => u.rol === 'Consulta').length },
              ]}
            />
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative min-w-[240px] flex-1">
              <Search size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                aria-label="Buscar usuarios"
                value={searchTerm}
                onChange={(e) => { setSearchTerm(e.target.value); setCurrentPage(1); }}
                placeholder="Buscar por nombre, correo o área"
                className={cn(inputBase, 'w-full pl-10 pr-4')}
              />
            </div>
            <label className="flex h-11 items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 text-[13px] text-slate-500 dark:text-slate-400">
              Estado
              <select value={filterEstado} onChange={(e) => { setFilterEstado(e.target.value); setCurrentPage(1); }} className="bg-transparent text-sm font-semibold text-slate-900 dark:text-white outline-none cursor-pointer">
                <option value="Todos">Todos</option>
                <option value="activo">Activos</option>
                <option value="inactivo">Inactivos</option>
              </select>
            </label>
            <label className="flex h-11 items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 text-[13px] text-slate-500 dark:text-slate-400">
              Área
              <select value={filterArea} onChange={(e) => { setFilterArea(e.target.value); setCurrentPage(1); }} className="bg-transparent text-sm font-semibold text-slate-900 dark:text-white outline-none cursor-pointer">
                <option value="Todos">Todas</option>
                {uniqueAreas.map((a) => <option key={a} value={a}>{a}</option>)}
              </select>
            </label>
          </div>
        </div>

        {loading ? (
          <div className="flex items-center justify-center gap-3 border-t border-slate-100 dark:border-slate-800 py-14 text-sm text-slate-500">
            <Loader2 size={18} className="animate-spin text-blue-600" />
            Cargando usuarios
          </div>
        ) : filteredUsuarios.length === 0 ? (
          <div className="border-t border-slate-100 dark:border-slate-800">
            <EmptyState title="No hay personas con este filtro" icon={<Users size={22} />}>
              Cambia el rol, el estado o borra la búsqueda.
            </EmptyState>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[900px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-y border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-850/60">
                  <th scope="col" className={cn(thClass, 'pl-6')}>Persona</th>
                  <th scope="col" className={thClass}>Área y puesto</th>
                  <th scope="col" className={thClass}>Rol</th>
                  <th scope="col" className={cn(thClass, 'text-right')}>Equipos</th>
                  <th scope="col" className={thClass}>Último acceso</th>
                  <th scope="col" className={thClass}>Estado</th>
                  <th scope="col" className={cn(thClass, 'relative pr-6')}><span className="sr-only">Acciones</span></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {currentItems.map((usuario) => {
                  const activo = usuario.estado === 'activo';
                  const nEquipos = equipos.filter((e) => e.usuarioAsignadoId === usuario.id || (!!e.usuarioAsignadoNombre && e.usuarioAsignadoNombre === usuario.nombreCompleto)).length;
                  return (
                    <tr key={usuario.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors">
                      <td className={cn(tdClass, 'pl-6')}>
                        <button type="button" onClick={() => setSelectedUserForDrawer(usuario)} className="group flex items-center gap-3 text-left cursor-pointer">
                          <Avatar name={usuario.nombreCompleto} src={usuario.fotoPerfil} muted={!activo} />
                          <span className="flex min-w-0 flex-col">
                            <span className="font-semibold text-slate-900 dark:text-white group-hover:text-blue-700 dark:group-hover:text-blue-300">{usuario.nombreCompleto}</span>
                            <span className="text-xs text-slate-500 dark:text-slate-400">{usuario.correo}</span>
                          </span>
                        </button>
                      </td>
                      <td className={tdClass}>
                        <span className="flex flex-col">
                          <span className="text-slate-700 dark:text-slate-200">{usuario.area || 'Sin área'}</span>
                          {usuario.puesto && <span className="text-xs text-slate-500 dark:text-slate-400">{usuario.puesto}</span>}
                        </span>
                      </td>
                      <td className={tdClass}>
                        <Chip tone={usuario.rol === 'Administrador' ? 'navy' : usuario.rol === 'Soporte TI' ? 'blue' : 'gray'}>{usuario.rol}</Chip>
                      </td>
                      <td className={cn(tdClass, 'text-right font-semibold tabular-nums text-slate-900 dark:text-white')}>{nEquipos}</td>
                      <td className={tdClass}>
                        <span className="flex flex-col">
                          <span className="text-slate-700 dark:text-slate-300">{formatUltimoAcceso(usuario.ultimoAcceso)}</span>
                          {usuario.ultimaUbicacion && <span className="text-xs text-slate-500 dark:text-slate-400">{usuario.ultimaUbicacion}</span>}
                        </span>
                      </td>
                      <td className={cn(tdClass, 'whitespace-nowrap')}>
                        <span className="inline-flex items-center gap-2 text-slate-700 dark:text-slate-300">
                          <span className={cn('h-2 w-2 rounded-full', activo ? 'bg-emerald-500' : 'bg-slate-350 dark:bg-slate-600')} />
                          {activo ? 'Activo' : 'Inactivo'}
                        </span>
                      </td>
                      <td className={cn(tdClass, 'pr-6')}>
                        <div className="flex items-center justify-end gap-1">
                          {isAdmin && (
                            <button
                              type="button"
                              onClick={() => handleResendInvite(usuario)}
                              disabled={resendingEmail === usuario.correo}
                              className={iconBtn}
                              aria-label={`Reenviar invitación a ${usuario.nombreCompleto}`}
                              title="Reenviar invitación"
                            >
                              {resendingEmail === usuario.correo ? <Loader2 size={15} className="animate-spin" /> : <Send size={15} />}
                            </button>
                          )}
                          {isAdmin && (
                            <button type="button" onClick={() => handleOpenModal(usuario)} className={iconBtn} aria-label={`Editar a ${usuario.nombreCompleto}`} title="Editar">
                              <Edit2 size={15} />
                            </button>
                          )}
                          {isAdmin && (
                            <button
                              type="button"
                              onClick={() => handleTriggerDelete(usuario)}
                              className={cn(iconBtn, 'hover:text-red-600 dark:hover:text-red-400')}
                              aria-label={`Eliminar a ${usuario.nombreCompleto}`}
                              title="Eliminar"
                            >
                              <Trash2 size={15} />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 dark:border-slate-800 px-6 py-3.5 text-[13px] text-slate-500 dark:text-slate-400">
              <span>Mostrando {indexOfFirstItem + 1} a {Math.min(indexOfLastItem, filteredUsuarios.length)} de {filteredUsuarios.length}</span>
              <span className="flex gap-2">
                <button type="button" disabled={safeCurrentPage <= 1} onClick={() => setCurrentPage(safeCurrentPage - 1)} className={cn(btnSmall, 'disabled:opacity-50 disabled:cursor-not-allowed')}>Anterior</button>
                <button type="button" disabled={safeCurrentPage >= totalPages} onClick={() => setCurrentPage(safeCurrentPage + 1)} className={cn(btnSmall, 'disabled:opacity-50 disabled:cursor-not-allowed')}>Siguiente</button>
              </span>
            </div>
          </div>
        )}
      </Panel>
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

      {activeTab === 'estadisticas' && (() => {
        const getLast7DaysData = () => {
          const days = [];
          for (let i = 6; i >= 0; i--) {
            const d = new Date();
            d.setDate(d.getDate() - i);
            d.setHours(0, 0, 0, 0);
            
            const nextD = new Date(d);
            nextD.setDate(nextD.getDate() + 1);

            const dayNames = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
            const label = `${dayNames[d.getDay()]} ${d.getDate()}/${d.getMonth() + 1}`;

            const exitosos = historialConexiones.filter(h => {
              const hDate = parseDateValue(h.fecha);
              return hDate && hDate >= d && hDate < nextD;
            }).length;

            const pendientesDia = usuarios.filter(u => {
              if (u.estado !== 'inactivo') return false;
              const uDate = parseDateValue(u.fechaCreacion);
              return uDate && uDate >= d && uDate < nextD;
            }).length;

            days.push({
              date: label,
              exitosos,
              pendientes: pendientesDia
            });
          }
          return days;
        };

        const weeklyChartData = getLast7DaysData();
        const totalExitososSemana = weeklyChartData.reduce((acc, curr) => acc + curr.exitosos, 0);

        return (
          <div className="space-y-6">
            {/* Summary metrics */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm flex items-center gap-4">
                <div className="h-12 w-12 rounded-xl bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
                  <Activity size={22} />
                </div>
                <div>
                  <div className="text-2xl font-extrabold text-slate-800 dark:text-white leading-none">
                    {totalExitososSemana}
                  </div>
                  <div className="text-xs font-bold text-slate-500 dark:text-slate-400 mt-1">Accesos Exitosos (7 Días)</div>
                </div>
              </div>

              <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm flex items-center gap-4">
                <div className="h-12 w-12 rounded-xl bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                  <Clock size={22} />
                </div>
                <div>
                  <div className="text-2xl font-extrabold text-slate-800 dark:text-white leading-none">
                    {metricPendientes}
                  </div>
                  <div className="text-xs font-bold text-slate-500 dark:text-slate-400 mt-1">Intentos Pendientes Actuales</div>
                </div>
              </div>

              <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm flex items-center gap-4">
                <div className="h-12 w-12 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                  <UserCheck size={22} />
                </div>
                <div>
                  <div className="text-2xl font-extrabold text-slate-800 dark:text-white leading-none">
                    {metricActivos}
                  </div>
                  <div className="text-xs font-bold text-slate-500 dark:text-slate-400 mt-1">Usuarios Activos</div>
                </div>
              </div>

              <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm flex items-center gap-4">
                <div className="h-12 w-12 rounded-xl bg-purple-50 dark:bg-purple-950/50 text-purple-600 dark:text-purple-400 flex items-center justify-center shrink-0">
                  <BarChart3 size={22} />
                </div>
                <div>
                  <div className="text-2xl font-extrabold text-slate-800 dark:text-white leading-none">
                    {Math.round(totalExitososSemana / 7)}
                  </div>
                  <div className="text-xs font-bold text-slate-500 dark:text-slate-400 mt-1">Promedio Diario Exitosos</div>
                </div>
              </div>
            </div>

            {/* Main Bar Chart Panel */}
            <Panel className="p-6">
              <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
                <div>
                  <h3 className="text-lg font-bold text-slate-900 dark:text-white">Distribución de Accesos vs. Intentos Pendientes</h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">Comparativa diaria de accesos exitosos registrados frente a solicitudes pendientes de aprobación durante los últimos 7 días</p>
                </div>
                <div className="flex items-center gap-4">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
                    <span className="w-3 h-3 rounded-md bg-blue-600 inline-block"></span> Accesos Exitosos
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
                    <span className="w-3 h-3 rounded-md bg-amber-500 inline-block"></span> Intentos Pendientes
                  </span>
                </div>
              </div>

              <div className="h-[380px] w-full pt-4">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={weeklyChartData} margin={{ top: 10, right: 30, left: 0, bottom: 25 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" opacity={0.6} />
                    <XAxis dataKey="date" stroke="#64748b" fontSize={12} tickLine={false} />
                    <YAxis stroke="#64748b" fontSize={12} tickLine={false} allowDecimals={false} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0f172a',
                        border: 'none',
                        borderRadius: '12px',
                        color: '#fff',
                        fontSize: '12px',
                        boxShadow: '0 10px 15px -3px rgba(0,0,0,0.2)'
                      }}
                      formatter={(value: any, name: any) => [
                        value,
                        name === 'exitosos' ? 'Accesos Exitosos' : 'Intentos Pendientes'
                      ]}
                      labelStyle={{ fontWeight: 'bold', marginBottom: '4px', color: '#93c5fd' }}
                    />
                    <Bar dataKey="exitosos" name="exitosos" fill="#2563eb" radius={[6, 6, 0, 0]} maxBarSize={48} />
                    <Bar dataKey="pendientes" name="pendientes" fill="#f59e0b" radius={[6, 6, 0, 0]} maxBarSize={48} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Panel>
          </div>
        );
      })()}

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

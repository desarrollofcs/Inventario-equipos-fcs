import React, { useState, useEffect, useMemo } from 'react';
import { 
  Shield, 
  ShieldCheck, 
  ShieldAlert, 
  AlertTriangle, 
  Clock, 
  Calendar, 
  Search, 
  Filter, 
  Download, 
  ExternalLink, 
  Edit3, 
  CheckCircle2, 
  XCircle, 
  Info, 
  Laptop, 
  Monitor, 
  Building2, 
  User, 
  FileText, 
  RefreshCw, 
  HelpCircle, 
  ChevronRight, 
  ChevronDown, 
  SlidersHorizontal, 
  Eye, 
  Copy, 
  Check, 
  Sparkles, 
  ArrowUpRight,
  Plus,
  BookOpen,
  PhoneCall,
  Globe,
  Layers,
  Award,
  AlertCircle
} from 'lucide-react';
import { collection, getDocs, doc, updateDoc, addDoc, serverTimestamp, query, orderBy, onSnapshot } from 'firebase/firestore';
import { useSearchParams } from 'react-router-dom';
import { db } from '../lib/firebase';
import { syncAlerts } from '../lib/alerts';
import { useAuth } from '../context/AuthContext';
import { useConfirm } from '../context/ConfirmContext';
import { Equipo } from '../types';
import { formatDate, getDaysRemaining, cn } from '../lib/utils';
import { createAndDownloadXlsx, safeExportDate } from '../lib/exportUtils';
import { motion, AnimatePresence } from 'motion/react';
import DeviceQuickConnections from '../components/DeviceQuickConnections';

// Tipos para el estado de garantía
type WarrantyStatus = 'vigente' | 'proximo_90' | 'urgente_30' | 'vencida' | 'sin_garantia';

interface WarrantyCalculatedInfo {
  status: WarrantyStatus;
  statusLabel: string;
  statusColor: string;
  badgeBg: string;
  daysRemaining: number;
  progressPercent: number;
  isExpired: boolean;
  hasWarranty: boolean;
}

export default function Garantias() {
  const { user, isAdmin, isSupport } = useAuth();
  const confirm = useConfirm();
  const [searchParams, setSearchParams] = useSearchParams();

  const [equipos, setEquipos] = useState<Equipo[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Filtros y búsqueda
  const [searchQuery, setSearchQuery] = useState(searchParams.get('search') || '');
  const [statusFilter, setStatusFilter] = useState<string>('todos');
  const [brandFilter, setBrandFilter] = useState<string>('todas');
  const [typeFilter, setTypeFilter] = useState<string>('todos');
  const [viewMode, setViewMode] = useState<'table' | 'cards'>('table');

  // Sincronizar búsqueda si cambia el query param en la URL
  useEffect(() => {
    const urlSearch = searchParams.get('search');
    if (urlSearch !== null && urlSearch !== searchQuery) {
      setSearchQuery(urlSearch);
    }
  }, [searchParams]);

  // Sección activa en la explicación
  const [activeGuideTab, setActiveGuideTab] = useState<'coberturas' | 'comparativa' | 'semaforo' | 'protocolo'>('coberturas');
  const [isGuideOpen, setIsGuideOpen] = useState(true);

  // Modal de edición de garantía
  const [editingEquipo, setEditingEquipo] = useState<Equipo | null>(null);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [savingWarranty, setSavingWarranty] = useState(false);
  const [warrantyForm, setWarrantyForm] = useState({
    fechaInicioGarantia: '',
    fechaVencimientoGarantia: '',
    tipoGarantia: 'Estándar de Fabricante',
    proveedorGarantia: '',
    numeroPoliza: '',
    aseguradora: '',
    vigenciaPolizaInicio: '',
    vigenciaPolizaFin: '',
    observaciones: ''
  });

  // Modal de consulta oficial de fabricante
  const [lookupEquipo, setLookupEquipo] = useState<Equipo | null>(null);
  const [isLookupModalOpen, setIsLookupModalOpen] = useState(false);

  // Copiado al portapapeles
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Modal de detalle rápido
  const [viewingEquipo, setViewingEquipo] = useState<Equipo | null>(null);

  // Cargar equipos en tiempo real
  useEffect(() => {
    setLoading(true);
    const q = query(collection(db, 'equipos'), orderBy('creadoEn', 'desc'));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const data: Equipo[] = [];
      snapshot.forEach((docSnap) => {
        data.push({ id: docSnap.id, ...docSnap.data() } as Equipo);
      });
      setEquipos(data);
      setLoading(false);
      setRefreshing(false);
    }, (error) => {
      console.error('Error al suscribir equipos en Garantías:', error);
      setLoading(false);
      setRefreshing(false);
    });

    return () => unsubscribe();
  }, []);

  const fetchEquipos = () => {
    setRefreshing(true);
    setTimeout(() => setRefreshing(false), 500);
  };

  // Función de cálculo de estado de garantía
  const calculateWarrantyInfo = (e: Equipo): WarrantyCalculatedInfo => {
    if (!e.fechaVencimientoGarantia && !e.fechaInicioGarantia) {
      return {
        status: 'sin_garantia',
        statusLabel: 'Sin Garantía Registrada',
        statusColor: 'text-slate-400',
        badgeBg: 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700',
        daysRemaining: 0,
        progressPercent: 0,
        isExpired: false,
        hasWarranty: false
      };
    }

    const days = getDaysRemaining(e.fechaVencimientoGarantia);
    
    // Cálculo de porcentaje consumido
    let progress = 100;
    if (e.fechaInicioGarantia && e.fechaVencimientoGarantia) {
      try {
        const start = new Date(e.fechaInicioGarantia).getTime();
        const end = new Date(e.fechaVencimientoGarantia).getTime();
        const now = new Date().getTime();
        if (end > start) {
          const totalDuration = end - start;
          const elapsed = now - start;
          const pct = Math.min(Math.max((elapsed / totalDuration) * 100, 0), 100);
          progress = Math.round(100 - pct); // % restante
        }
      } catch {
        progress = days > 0 ? 50 : 0;
      }
    }

    if (days < 0) {
      return {
        status: 'vencida',
        statusLabel: `Vencida (${Math.abs(days)} días)`,
        statusColor: 'text-rose-600',
        badgeBg: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-400 dark:border-rose-800',
        daysRemaining: days,
        progressPercent: 0,
        isExpired: true,
        hasWarranty: true
      };
    }

    if (days <= 30) {
      return {
        status: 'urgente_30',
        statusLabel: `Vence en ${days} días`,
        statusColor: 'text-amber-600',
        badgeBg: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-400 dark:border-amber-800',
        daysRemaining: days,
        progressPercent: progress,
        isExpired: false,
        hasWarranty: true
      };
    }

    if (days <= 90) {
      return {
        status: 'proximo_90',
        statusLabel: `Por vencer (${days} días)`,
        statusColor: 'text-yellow-600',
        badgeBg: 'bg-yellow-50 text-yellow-700 border-yellow-200 dark:bg-yellow-950/40 dark:text-yellow-400 dark:border-yellow-800',
        daysRemaining: days,
        progressPercent: progress,
        isExpired: false,
        hasWarranty: true
      };
    }

    return {
      status: 'vigente',
      statusLabel: `Vigente (${days} días)`,
      statusColor: 'text-emerald-600',
      badgeBg: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-400 dark:border-emerald-800',
      daysRemaining: days,
      progressPercent: progress,
      isExpired: false,
      hasWarranty: true
    };
  };

  // Métricas generales
  const stats = useMemo(() => {
    let vigentes = 0;
    let proximos90 = 0;
    let urgentes30 = 0;
    let vencidas = 0;
    let sinGarantia = 0;
    let conPoliza = 0;

    equipos.forEach((eq) => {
      const info = calculateWarrantyInfo(eq);
      if (info.status === 'vigente') vigentes++;
      else if (info.status === 'proximo_90') proximos90++;
      else if (info.status === 'urgente_30') urgentes30++;
      else if (info.status === 'vencida') vencidas++;
      else if (info.status === 'sin_garantia') sinGarantia++;

      if (eq.numeroPoliza || eq.vigenciaPolizaFin) {
        conPoliza++;
      }
    });

    const totalConGarantia = vigentes + proximos90 + urgentes30 + vencidas;
    const totalVigentesTotal = vigentes + proximos90 + urgentes30;
    const porcentajeCobertura = totalConGarantia > 0 
      ? Math.round((totalVigentesTotal / totalConGarantia) * 100) 
      : 0;

    return {
      total: equipos.length,
      vigentes,
      proximos90,
      urgentes30,
      vencidas,
      sinGarantia,
      conPoliza,
      totalVigentesTotal,
      porcentajeCobertura
    };
  }, [equipos]);

  // Lista única de marcas
  const uniqueBrands = useMemo(() => {
    const brands = new Set<string>();
    equipos.forEach((e) => {
      if (e.marca && e.marca.trim() !== '') {
        brands.add(e.marca.trim());
      }
    });
    return Array.from(brands).sort();
  }, [equipos]);

  // Lista filtrada
  const filteredEquipos = useMemo(() => {
    return equipos.filter((e) => {
      const info = calculateWarrantyInfo(e);

      // Filtro de estado
      if (statusFilter === 'vigentes' && (info.status !== 'vigente' && info.status !== 'proximo_90' && info.status !== 'urgente_30')) return false;
      if (statusFilter === 'proximo_90' && info.status !== 'proximo_90') return false;
      if (statusFilter === 'urgente_30' && info.status !== 'urgente_30') return false;
      if (statusFilter === 'vencidas' && info.status !== 'vencida') return false;
      if (statusFilter === 'sin_garantia' && info.status !== 'sin_garantia') return false;
      if (statusFilter === 'con_poliza' && !e.numeroPoliza && !e.vigenciaPolizaFin) return false;

      // Filtro de marca
      if (brandFilter !== 'todas' && e.marca?.toLowerCase() !== brandFilter.toLowerCase()) return false;

      // Filtro de tipo de garantía
      if (typeFilter !== 'todos') {
        if (typeFilter === 'Premier Support' && !e.tipoGarantia?.toLowerCase().includes('premier')) return false;
        if (typeFilter === 'On-Site' && !e.tipoGarantia?.toLowerCase().includes('site')) return false;
        if (typeFilter === 'Estándar' && !e.tipoGarantia?.toLowerCase().includes('estándar') && !e.tipoGarantia?.toLowerCase().includes('depot')) return false;
      }

      // Buscador
      if (searchQuery.trim() !== '') {
        const queryLower = searchQuery.toLowerCase();
        const matchSerial = (e.numeroSerie || e.serviceTag || '').toLowerCase().includes(queryLower);
        const matchName = (e.nombreEquipo || '').toLowerCase().includes(queryLower);
        const matchModel = (e.modelo || '').toLowerCase().includes(queryLower);
        const matchBrand = (e.marca || '').toLowerCase().includes(queryLower);
        const matchUser = (e.usuarioAsignadoNombre || '').toLowerCase().includes(queryLower);
        const matchArea = (e.area || '').toLowerCase().includes(queryLower);
        const matchPoliza = (e.numeroPoliza || '').toLowerCase().includes(queryLower);
        const matchProvider = (e.proveedorGarantia || e.proveedor || '').toLowerCase().includes(queryLower);

        return matchSerial || matchName || matchModel || matchBrand || matchUser || matchArea || matchPoliza || matchProvider;
      }

      return true;
    });
  }, [equipos, statusFilter, brandFilter, typeFilter, searchQuery]);

  // Exportar reporte de garantías
  const handleExportWarrantyReport = () => {
    const dataToExport = filteredEquipos.map((e) => {
      const info = calculateWarrantyInfo(e);
      return {
        'Hostname / Nombre': e.nombreEquipo || 'N/A',
        'Número de Serie / Service Tag': e.numeroSerie || e.serviceTag || 'N/A',
        'Marca': e.marca || 'N/A',
        'Modelo': e.modelo || 'N/A',
        'Estado Físico': e.estado || 'N/A',
        'Usuario Asignado': e.usuarioAsignadoNombre || 'No asignado',
        'Área': e.area || 'N/A',
        'Ubicación': e.ubicacion || 'N/A',
        'Estado de Garantía': info.statusLabel,
        'Días Restantes': info.daysRemaining,
        'Tipo de Garantía': e.tipoGarantia || 'No especificada',
        'Proveedor de Garantía': e.proveedorGarantia || e.marca || 'N/A',
        'Fecha Inicio Garantía': safeExportDate(e.fechaInicioGarantia),
        'Fecha Fin Garantía': safeExportDate(e.fechaVencimientoGarantia),
        'Fecha de Compra': safeExportDate(e.fechaCompra),
        'Número de Póliza de Seguro': e.numeroPoliza || 'Sin póliza',
        'Aseguradora': e.aseguradora || 'N/A',
        'Vigencia Póliza Fin': safeExportDate(e.vigenciaPolizaFin || e.fechaVencimientoPoliza)
      };
    });

    const dateStr = new Date().toISOString().split('T')[0];
    createAndDownloadXlsx(dataToExport, 'Garantías FCS', `Reporte_Garantias_FCS_${dateStr}.xlsx`);
  };

  // Abrir modal de edición
  const handleOpenEditModal = (eq: Equipo) => {
    setEditingEquipo(eq);
    setWarrantyForm({
      fechaInicioGarantia: eq.fechaInicioGarantia || '',
      fechaVencimientoGarantia: eq.fechaVencimientoGarantia || '',
      tipoGarantia: eq.tipoGarantia || 'Garantía Estándar de Fabricante',
      proveedorGarantia: eq.proveedorGarantia || eq.marca || '',
      numeroPoliza: eq.numeroPoliza || '',
      aseguradora: eq.aseguradora || '',
      vigenciaPolizaInicio: eq.vigenciaPolizaInicio || '',
      vigenciaPolizaFin: eq.vigenciaPolizaFin || '',
      observaciones: eq.observaciones || ''
    });
    setIsEditModalOpen(true);
  };

  // Guardar cambios de garantía
  const handleSaveWarranty = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingEquipo) return;

    try {
      setSavingWarranty(true);
      const equipoRef = doc(db, 'equipos', editingEquipo.id);

      const updateData = {
        fechaInicioGarantia: warrantyForm.fechaInicioGarantia,
        fechaVencimientoGarantia: warrantyForm.fechaVencimientoGarantia,
        tipoGarantia: warrantyForm.tipoGarantia,
        proveedorGarantia: warrantyForm.proveedorGarantia,
        numeroPoliza: warrantyForm.numeroPoliza,
        aseguradora: warrantyForm.aseguradora,
        vigenciaPolizaInicio: warrantyForm.vigenciaPolizaInicio,
        vigenciaPolizaFin: warrantyForm.vigenciaPolizaFin,
        actualizadoEn: serverTimestamp()
      };

      await updateDoc(equipoRef, updateData);

      // Sincronizar alertas globales en segundo plano
      syncAlerts(false, true).catch((err) => console.warn('Error sincronizando alertas tras editar garantía:', err));

      // Registrar en el historial de auditoría
      try {
        await addDoc(collection(db, 'historial'), {
          equipoId: editingEquipo.id,
          accion: 'Edición de Garantía',
          descripcion: `Se actualizaron datos de garantía y póliza (${warrantyForm.tipoGarantia || 'Garantía'}). Vencimiento: ${warrantyForm.fechaVencimientoGarantia || 'N/A'}.`,
          usuarioResponsable: user?.displayName || user?.email || 'Administrador',
          fecha: serverTimestamp()
        });
      } catch (histErr) {
        console.warn('No se pudo escribir en historial:', histErr);
      }

      // Actualizar estado local
      setEquipos((prev) =>
        prev.map((eq) =>
          eq.id === editingEquipo.id
            ? { ...eq, ...updateData }
            : eq
        )
      );

      setIsEditModalOpen(false);
      setEditingEquipo(null);
    } catch (error) {
      console.error('Error al guardar garantía:', error);
      alert('Ocurrió un error al actualizar los datos de la garantía.');
    } finally {
      setSavingWarranty(false);
    }
  };

  // Copiar serial
  const handleCopySerial = (serial: string, id: string) => {
    navigator.clipboard.writeText(serial);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  // Generar URL de consulta oficial según marca
  const getWarrantyLookupUrl = (marca?: string, serial?: string) => {
    const s = encodeURIComponent((serial || '').trim());
    const m = (marca || '').toLowerCase();

    if (m.includes('lenovo')) {
      return `https://pcsupport.lenovo.com/mx/es/warrantylookup#/${s}`;
    }
    if (m.includes('dell')) {
      return `https://www.dell.com/support/home/es-mx/product-support/servicetag/${s}/overview`;
    }
    if (m.includes('hp')) {
      return `https://support.hp.com/mx-es/check-warranty`;
    }
    if (m.includes('apple')) {
      return `https://checkcoverage.apple.com/`;
    }
    if (m.includes('asus')) {
      return `https://www.asus.com/latin/support/warranty-status-inquiry/`;
    }
    return `https://www.google.com/search?q=${encodeURIComponent(`warranty check ${marca} ${serial}`)}`;
  };

  return (
    <div className="space-y-8 pb-16">
      {/* Header Principal */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-gradient-to-r from-blue-900 via-indigo-900 to-slate-900 rounded-3xl p-8 text-white shadow-xl relative overflow-hidden">
        <div className="relative z-10 space-y-2">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 backdrop-blur-md text-xs font-bold text-blue-200 border border-white/15">
            <Award size={14} className="text-blue-300" />
            <span>Gestión de Ciclo de Vida y Protección Patrimonial</span>
          </div>
          <h1 className="text-3xl font-extrabold tracking-tight">Centro de Garantías y Pólizas</h1>
          <p className="text-slate-300 text-sm max-w-2xl leading-relaxed">
            Control integral de vigencias de fabricante, pólizas de seguro institucional, niveles de servicio y protocolos de soporte oficial para el parque informático de Fundación Carlos Slim.
          </p>
        </div>

        <div className="relative z-10 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={fetchEquipos}
            disabled={refreshing}
            className="inline-flex items-center gap-2 bg-white/10 hover:bg-white/20 text-white px-4 py-2.5 rounded-xl text-xs font-bold transition-colors backdrop-blur-sm border border-white/10 cursor-pointer disabled:opacity-50"
            title="Recargar datos"
          >
            <RefreshCw size={15} className={cn(refreshing && 'animate-spin')} />
            <span>Actualizar</span>
          </button>

          <button
            type="button"
            onClick={handleExportWarrantyReport}
            className="inline-flex items-center gap-2 bg-emerald-600 hover:bg-emerald-500 text-white px-4 py-2.5 rounded-xl text-xs font-bold transition-all shadow-md hover:shadow-emerald-600/30 cursor-pointer"
          >
            <Download size={15} />
            <span>Exportar Excel</span>
          </button>
        </div>

        {/* Efecto decorativo */}
        <div className="absolute -right-16 -bottom-16 w-80 h-80 bg-blue-500/10 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute right-1/3 -top-20 w-60 h-60 bg-indigo-500/10 rounded-full blur-2xl pointer-events-none" />
      </div>

      {/* Tarjetas de Métricas / KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        {/* Vigentes */}
        <div 
          onClick={() => setStatusFilter(statusFilter === 'vigentes' ? 'todos' : 'vigentes')}
          className={cn(
            "bg-white dark:bg-slate-900 border rounded-2xl p-5 shadow-xs transition-all cursor-pointer hover:shadow-md",
            statusFilter === 'vigentes' 
              ? "border-emerald-500 ring-2 ring-emerald-500/20 bg-emerald-50/20 dark:bg-emerald-950/20" 
              : "border-slate-200 dark:border-slate-800"
          )}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">Vigentes</span>
            <div className="p-2 rounded-xl bg-emerald-100 dark:bg-emerald-950 text-emerald-600 dark:text-emerald-400">
              <ShieldCheck size={18} />
            </div>
          </div>
          <div className="mt-4 flex items-baseline gap-2">
            <span className="text-2xl font-black text-slate-900 dark:text-white">{stats.vigentes}</span>
            <span className="text-xs font-bold text-emerald-600">&gt; 90 días</span>
          </div>
          <p className="text-[11px] text-slate-400 mt-1">Equipos con cobertura óptima</p>
        </div>

        {/* Próximas a vencer (31-90 días) */}
        <div 
          onClick={() => setStatusFilter(statusFilter === 'proximo_90' ? 'todos' : 'proximo_90')}
          className={cn(
            "bg-white dark:bg-slate-900 border rounded-2xl p-5 shadow-xs transition-all cursor-pointer hover:shadow-md",
            statusFilter === 'proximo_90' 
              ? "border-yellow-500 ring-2 ring-yellow-500/20 bg-yellow-50/20 dark:bg-yellow-950/20" 
              : "border-slate-200 dark:border-slate-800"
          )}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">Por Vencer</span>
            <div className="p-2 rounded-xl bg-yellow-100 dark:bg-yellow-950 text-yellow-600 dark:text-yellow-400">
              <Clock size={18} />
            </div>
          </div>
          <div className="mt-4 flex items-baseline gap-2">
            <span className="text-2xl font-black text-slate-900 dark:text-white">{stats.proximos90}</span>
            <span className="text-xs font-bold text-yellow-600">31 - 90 días</span>
          </div>
          <p className="text-[11px] text-slate-400 mt-1">Revisión para extensión</p>
        </div>

        {/* Urgentes (<30 días) */}
        <div 
          onClick={() => setStatusFilter(statusFilter === 'urgente_30' ? 'todos' : 'urgente_30')}
          className={cn(
            "bg-white dark:bg-slate-900 border rounded-2xl p-5 shadow-xs transition-all cursor-pointer hover:shadow-md",
            statusFilter === 'urgente_30' 
              ? "border-amber-500 ring-2 ring-amber-500/20 bg-amber-50/20 dark:bg-amber-950/20" 
              : "border-slate-200 dark:border-slate-800"
          )}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">Urgentes</span>
            <div className="p-2 rounded-xl bg-amber-100 dark:bg-amber-950 text-amber-600 dark:text-amber-400">
              <AlertTriangle size={18} />
            </div>
          </div>
          <div className="mt-4 flex items-baseline gap-2">
            <span className="text-2xl font-black text-slate-900 dark:text-white">{stats.urgentes30}</span>
            <span className="text-xs font-bold text-amber-600">&le; 30 días</span>
          </div>
          <p className="text-[11px] text-slate-400 mt-1">Vencimiento inminente</p>
        </div>

        {/* Vencidas */}
        <div 
          onClick={() => setStatusFilter(statusFilter === 'vencidas' ? 'todos' : 'vencidas')}
          className={cn(
            "bg-white dark:bg-slate-900 border rounded-2xl p-5 shadow-xs transition-all cursor-pointer hover:shadow-md",
            statusFilter === 'vencidas' 
              ? "border-rose-500 ring-2 ring-rose-500/20 bg-rose-50/20 dark:bg-rose-950/20" 
              : "border-slate-200 dark:border-slate-800"
          )}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">Vencidas</span>
            <div className="p-2 rounded-xl bg-rose-100 dark:bg-rose-950 text-rose-600 dark:text-rose-400">
              <XCircle size={18} />
            </div>
          </div>
          <div className="mt-4 flex items-baseline gap-2">
            <span className="text-2xl font-black text-slate-900 dark:text-white">{stats.vencidas}</span>
            <span className="text-xs font-bold text-rose-600">Expiradas</span>
          </div>
          <p className="text-[11px] text-slate-400 mt-1">Requieren póliza / reemplazo</p>
        </div>

        {/* Pólizas de Seguro Activas */}
        <div 
          onClick={() => setStatusFilter(statusFilter === 'con_poliza' ? 'todos' : 'con_poliza')}
          className={cn(
            "bg-white dark:bg-slate-900 border rounded-2xl p-5 shadow-xs transition-all cursor-pointer hover:shadow-md",
            statusFilter === 'con_poliza' 
              ? "border-indigo-500 ring-2 ring-indigo-500/20 bg-indigo-50/20 dark:bg-indigo-950/20" 
              : "border-slate-200 dark:border-slate-800"
          )}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">Pólizas Seguros</span>
            <div className="p-2 rounded-xl bg-indigo-100 dark:bg-indigo-950 text-indigo-600 dark:text-indigo-400">
              <ShieldAlert size={18} />
            </div>
          </div>
          <div className="mt-4 flex items-baseline gap-2">
            <span className="text-2xl font-black text-slate-900 dark:text-white">{stats.conPoliza}</span>
            <span className="text-xs font-bold text-indigo-600">Patrimonial</span>
          </div>
          <p className="text-[11px] text-slate-400 mt-1">Cobertura de robo / siniestro</p>
        </div>
      </div>

      {/* SECCIÓN DIDÁCTICA: GUÍA Y EXPLICACIÓN INTEGRAL DE GARANTÍAS */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl shadow-sm overflow-hidden">
        <div 
          onClick={() => setIsGuideOpen(!isGuideOpen)}
          className="p-6 flex items-center justify-between cursor-pointer border-b border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30 hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors"
        >
          <div className="flex items-center gap-3.5">
            <div className="p-2.5 rounded-2xl bg-blue-100 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400">
              <BookOpen size={22} />
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
                Centro de Conocimiento: Explicación de Garantías y Pólizas
                <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-blue-100 dark:bg-blue-900 text-blue-700 dark:text-blue-300">
                  Guía Institucional FCS
                </span>
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Consulta los tipos de cobertura, diferencias clave con pólizas de seguro, semáforos de vigencia y canales oficiales de atención.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold text-blue-600 dark:text-blue-400 hidden sm:inline">
              {isGuideOpen ? 'Ocultar Guía' : 'Mostrar Guía'}
            </span>
            <div className="p-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
              {isGuideOpen ? <ChevronDown size={18} /> : <ChevronRight size={18} />}
            </div>
          </div>
        </div>

        {isGuideOpen && (
          <div className="p-6 md:p-8 space-y-6">
            {/* Pestañas de la Guía */}
            <div className="flex flex-wrap gap-2 border-b border-slate-100 dark:border-slate-800 pb-4">
              <button
                type="button"
                onClick={() => setActiveGuideTab('coberturas')}
                className={cn(
                  "px-4 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-2",
                  activeGuideTab === 'coberturas'
                    ? "bg-blue-600 text-white shadow-sm"
                    : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700"
                )}
              >
                <Layers size={14} />
                <span>1. Tipos de Cobertura y SLA</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveGuideTab('comparativa')}
                className={cn(
                  "px-4 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-2",
                  activeGuideTab === 'comparativa'
                    ? "bg-blue-600 text-white shadow-sm"
                    : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700"
                )}
              >
                <ShieldAlert size={14} />
                <span>2. Garantía vs Póliza de Seguro</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveGuideTab('semaforo')}
                className={cn(
                  "px-4 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-2",
                  activeGuideTab === 'semaforo'
                    ? "bg-blue-600 text-white shadow-sm"
                    : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700"
                )}
              >
                <Clock size={14} />
                <span>3. Semáforos de Vigencia</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveGuideTab('protocolo')}
                className={cn(
                  "px-4 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-2",
                  activeGuideTab === 'protocolo'
                    ? "bg-blue-600 text-white shadow-sm"
                    : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700"
                )}
              >
                <PhoneCall size={14} />
                <span>4. Protocolo Oficial de Reporte</span>
              </button>
            </div>

            {/* Contenido de la Guía */}
            <div className="text-sm">
              {activeGuideTab === 'coberturas' && (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                  <div className="bg-slate-50 dark:bg-slate-800/60 rounded-2xl p-5 border border-slate-200/80 dark:border-slate-700/80 space-y-3">
                    <div className="flex items-center gap-2">
                      <span className="p-2 rounded-xl bg-blue-100 dark:bg-blue-900/60 text-blue-600 dark:text-blue-400 font-bold text-xs">
                        DEPOT
                      </span>
                      <h4 className="font-extrabold text-slate-900 dark:text-white text-sm">Garantía Estándar (Carry-In)</h4>
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                      El equipo debe enviarse o llevarse al centro de servicio autorizado del fabricante. Aplica para fallas mecánicas y defectos de componentes de fábrica.
                    </p>
                    <div className="pt-2 border-t border-slate-200 dark:border-slate-700 text-[11px] text-slate-500">
                      <strong>Tiempo de resolución estimado:</strong> 5 a 10 días hábiles.
                    </div>
                  </div>

                  <div className="bg-slate-50 dark:bg-slate-800/60 rounded-2xl p-5 border border-slate-200/80 dark:border-slate-700/80 space-y-3">
                    <div className="flex items-center gap-2">
                      <span className="p-2 rounded-xl bg-emerald-100 dark:bg-emerald-900/60 text-emerald-600 dark:text-emerald-400 font-bold text-xs">
                        ON-SITE
                      </span>
                      <h4 className="font-extrabold text-slate-900 dark:text-white text-sm">Garantía en Sitio (On-Site NBD)</h4>
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                      Un ingeniero certificado acude a las oficinas de Fundación Carlos Slim con refacciones originales para reparar el equipo sin necesidad de retirarlo.
                    </p>
                    <div className="pt-2 border-t border-slate-200 dark:border-slate-700 text-[11px] text-slate-500">
                      <strong>SLA de Atención:</strong> Siguiente día hábil (Next Business Day).
                    </div>
                  </div>

                  <div className="bg-slate-50 dark:bg-slate-800/60 rounded-2xl p-5 border border-slate-200/80 dark:border-slate-700/80 space-y-3">
                    <div className="flex items-center gap-2">
                      <span className="p-2 rounded-xl bg-purple-100 dark:bg-purple-900/60 text-purple-600 dark:text-purple-400 font-bold text-xs">
                        PREMIER
                      </span>
                      <h4 className="font-extrabold text-slate-900 dark:text-white text-sm">Premier Support / ProSupport Plus</h4>
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                      Soporte técnico VIP 24/7 con ingenieros especializados de nivel 2/3, cobertura de Daño Accidental (ADP) y retención de disco duro (Keep Your Hard Drive).
                    </p>
                    <div className="pt-2 border-t border-slate-200 dark:border-slate-700 text-[11px] text-slate-500">
                      <strong>Nivel de Servicio:</strong> Máxima prioridad corporativa.
                    </div>
                  </div>

                  <div className="bg-slate-50 dark:bg-slate-800/60 rounded-2xl p-5 border border-slate-200/80 dark:border-slate-700/80 space-y-3">
                    <div className="flex items-center gap-2">
                      <span className="p-2 rounded-xl bg-teal-100 dark:bg-teal-900/60 text-teal-600 dark:text-teal-400 font-bold text-xs">
                        APPLE
                      </span>
                      <h4 className="font-extrabold text-slate-900 dark:text-white text-sm">AppleCare+ for Enterprise</h4>
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                      Cobertura integral para dispositivos Mac / iPad con reemplazo prioritario de unidad, soporte telefónico global y cobertura de incidentes de daño accidental.
                    </p>
                    <div className="pt-2 border-t border-slate-200 dark:border-slate-700 text-[11px] text-slate-500">
                      <strong>Disponibilidad:</strong> Soporte global directo con Apple.
                    </div>
                  </div>
                </div>
              )}

              {activeGuideTab === 'comparativa' && (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-400 uppercase tracking-wider">
                        <th className="py-3 px-4">Concepto</th>
                        <th className="py-3 px-4 text-blue-600 dark:text-blue-400">Garantía de Fabricante (Hardware)</th>
                        <th className="py-3 px-4 text-indigo-600 dark:text-indigo-400">Póliza de Seguro Patrimonial (Aseguradora)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                      <tr>
                        <td className="py-3.5 px-4 font-bold text-slate-900 dark:text-white">Finalidad Principal</td>
                        <td className="py-3.5 px-4 text-slate-600 dark:text-slate-300">Garantizar el correcto funcionamiento operativo y sustitución de piezas defectuosas.</td>
                        <td className="py-3.5 px-4 text-slate-600 dark:text-slate-300">Proteger el valor financiero del activo ante pérdida total, robo o desastre.</td>
                      </tr>
                      <tr>
                        <td className="py-3.5 px-4 font-bold text-slate-900 dark:text-white">¿Qué Cubre?</td>
                        <td className="py-3.5 px-4 text-slate-600 dark:text-slate-300">Fallas de tarjeta madre, batería (1er año o sellada), pantalla con líneas, disco SSD con sectores dañados, teclado.</td>
                        <td className="py-3.5 px-4 text-slate-600 dark:text-slate-300">Robo con violencia, asalto, incendio, inundación, daño catastrófico durante traslado o en sede.</td>
                      </tr>
                      <tr>
                        <td className="py-3.5 px-4 font-bold text-slate-900 dark:text-white">¿Qué NO Cubre?</td>
                        <td className="py-3.5 px-4 text-slate-600 dark:text-slate-300">Robo, extravío, derrame de líquidos (a menos que tenga póliza ADP), desgaste estético natural.</td>
                        <td className="py-3.5 px-4 text-slate-600 dark:text-slate-300">Fallas normales de software, desgaste normal de batería o mantenimiento preventivo.</td>
                      </tr>
                      <tr>
                        <td className="py-3.5 px-4 font-bold text-slate-900 dark:text-white">Responsable de Gestión</td>
                        <td className="py-3.5 px-4 text-slate-600 dark:text-slate-300">Centro de Servicio Autorizado de Lenovo, Dell, HP o Apple vía Service Tag.</td>
                        <td className="py-3.5 px-4 text-slate-600 dark:text-slate-300">Departamento Jurídico / Administrativo con el ajustador de la Aseguradora (Axa, etc.).</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              )}

              {activeGuideTab === 'semaforo' && (
                <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                  <div className="p-4 rounded-2xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 space-y-2">
                    <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-400 font-extrabold text-sm">
                      <span className="h-3 w-3 rounded-full bg-emerald-500" />
                      Vigente (&gt; 90 días)
                    </div>
                    <p className="text-xs text-emerald-900 dark:text-emerald-200/90 leading-relaxed">
                      El equipo se encuentra completamente respaldado por el fabricante. No se requieren acciones administrativas inmediatas.
                    </p>
                  </div>

                  <div className="p-4 rounded-2xl bg-yellow-50 dark:bg-yellow-950/30 border border-yellow-200 dark:border-yellow-800 space-y-2">
                    <div className="flex items-center gap-2 text-yellow-700 dark:text-yellow-400 font-extrabold text-sm">
                      <span className="h-3 w-3 rounded-full bg-yellow-500" />
                      Preventivo (31 a 90 días)
                    </div>
                    <p className="text-xs text-yellow-900 dark:text-yellow-200/90 leading-relaxed">
                      Periodo idóneo para cotizar la extensión de garantía institucional o planear la renovación tecnológica del equipo.
                    </p>
                  </div>

                  <div className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 space-y-2">
                    <div className="flex items-center gap-2 text-amber-700 dark:text-amber-400 font-extrabold text-sm">
                      <span className="h-3 w-3 rounded-full bg-amber-500" />
                      Urgente (&le; 30 días)
                    </div>
                    <p className="text-xs text-amber-900 dark:text-amber-200/90 leading-relaxed">
                      Riesgo inminente de quedar sin cobertura de fábrica. Tramitar extensión o verificar póliza patrimonial sustituta.
                    </p>
                  </div>

                  <div className="p-4 rounded-2xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 space-y-2">
                    <div className="flex items-center gap-2 text-rose-700 dark:text-rose-400 font-extrabold text-sm">
                      <span className="h-3 w-3 rounded-full bg-rose-500" />
                      Vencida (0 días / Expirada)
                    </div>
                    <p className="text-xs text-rose-900 dark:text-rose-200/90 leading-relaxed">
                      El equipo no cuenta con soporte del fabricante. Cualquier reparación se realiza con refacciones y costo directo de TI.
                    </p>
                  </div>
                </div>
              )}

              {activeGuideTab === 'protocolo' && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-2">
                      <div className="flex items-center gap-2 text-blue-600 dark:text-blue-400 font-bold text-xs">
                        <span className="h-6 w-6 rounded-full bg-blue-100 dark:bg-blue-900 flex items-center justify-center font-black">1</span>
                        Identificación del Activo
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-300">
                        Ten a la mano el <strong>Número de Serie</strong> o <strong>Service Tag</strong>, Modelo exacto y copia de la factura de compra de la sección Adquisición.
                      </p>
                    </div>

                    <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-2">
                      <div className="flex items-center gap-2 text-blue-600 dark:text-blue-400 font-bold text-xs">
                        <span className="h-6 w-6 rounded-full bg-blue-100 dark:bg-blue-900 flex items-center justify-center font-black">2</span>
                        Diagnóstico Previo de Hardware
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-300">
                        Ejecuta la prueba de hardware del fabricante (tecla F12 en Lenovo/Dell o Diagnostic Tool de Apple) y anota el código de error resultante.
                      </p>
                    </div>

                    <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-2">
                      <div className="flex items-center gap-2 text-blue-600 dark:text-blue-400 font-bold text-xs">
                        <span className="h-6 w-6 rounded-full bg-blue-100 dark:bg-blue-900 flex items-center justify-center font-black">3</span>
                        Levantamiento de Ticket
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-300">
                        Ingresa al portal del fabricante o llama a la línea corporativa. Solicita servicio <strong>On-Site</strong> indicando la dirección de sede FCS.
                      </p>
                    </div>
                  </div>

                  {/* Teléfonos y portales */}
                  <div className="p-4 rounded-2xl bg-blue-50/60 dark:bg-blue-950/40 border border-blue-100 dark:border-blue-900/50 flex flex-wrap items-center justify-between gap-4 text-xs">
                    <div className="flex items-center gap-3">
                      <Globe size={18} className="text-blue-600" />
                      <span className="text-slate-700 dark:text-slate-300 font-medium">
                        <strong>Portales Oficiales de Consulta:</strong> Lenovo Premier: 800-083-4916 · Dell ProSupport: 800-062-1110 · HP Care: 800-474-6836 · Apple Enterprise: 800-275-2273
                      </span>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* BARRA DE BÚSQUEDA Y FILTROS */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 shadow-xs space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          {/* Buscador */}
          <div className="relative flex-1">
            <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
            <input
              type="text"
              placeholder="Buscar por Serie, Tag, Modelo, Marca, Usuario, Póliza o Proveedor..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-11 pr-4 py-3 rounded-2xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-sm focus:ring-2 focus:ring-blue-500 focus:outline-none transition-all dark:text-white"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 text-xs font-bold"
              >
                Limpiar
              </button>
            )}
          </div>

          {/* Filtros rápidos de estado */}
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-3.5 py-3 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 focus:ring-2 focus:ring-blue-500 focus:outline-none cursor-pointer"
            >
              <option value="todos">Todos los Estados ({equipos.length})</option>
              <option value="vigentes">Vigentes ({stats.vigentes + stats.proximos90 + stats.urgentes30})</option>
              <option value="proximo_90">Por Vencer &lt;90d ({stats.proximos90})</option>
              <option value="urgente_30">Urgentes &le;30d ({stats.urgentes30})</option>
              <option value="vencidas">Vencidas ({stats.vencidas})</option>
              <option value="sin_garantia">Sin Garantía ({stats.sinGarantia})</option>
              <option value="con_poliza">Con Póliza de Seguro ({stats.conPoliza})</option>
            </select>

            <select
              value={brandFilter}
              onChange={(e) => setBrandFilter(e.target.value)}
              className="px-3.5 py-3 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 focus:ring-2 focus:ring-blue-500 focus:outline-none cursor-pointer"
            >
              <option value="todas">Todas las Marcas</option>
              {uniqueBrands.map((b) => (
                <option key={b} value={b}>{b}</option>
              ))}
            </select>

            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              className="px-3.5 py-3 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 focus:ring-2 focus:ring-blue-500 focus:outline-none cursor-pointer"
            >
              <option value="todos">Tipo de Cobertura (Todos)</option>
              <option value="Premier Support">Premier Support</option>
              <option value="On-Site">On-Site (En Sitio)</option>
              <option value="Estándar">Estándar / Carry-In</option>
            </select>

            {/* Alternar vista tabla / tarjetas */}
            <div className="flex items-center bg-slate-100 dark:bg-slate-800 p-1 rounded-2xl border border-slate-200 dark:border-slate-700">
              <button
                type="button"
                onClick={() => setViewMode('table')}
                className={cn(
                  "px-3 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer",
                  viewMode === 'table'
                    ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs"
                    : "text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                )}
                title="Vista de Tabla"
              >
                Tabla
              </button>
              <button
                type="button"
                onClick={() => setViewMode('cards')}
                className={cn(
                  "px-3 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer",
                  viewMode === 'cards'
                    ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs"
                    : "text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                )}
                title="Vista de Tarjetas"
              >
                Tarjetas
              </button>
            </div>
          </div>
        </div>

        {/* Resumen del filtro */}
        <div className="flex items-center justify-between text-xs text-slate-500 pt-2 border-t border-slate-100 dark:border-slate-800">
          <span>
            Mostrando <strong>{filteredEquipos.length}</strong> de <strong>{equipos.length}</strong> equipos registrados.
          </span>
          {(statusFilter !== 'todos' || brandFilter !== 'todas' || typeFilter !== 'todos' || searchQuery) && (
            <button
              type="button"
              onClick={() => {
                setStatusFilter('todos');
                setBrandFilter('todas');
                setTypeFilter('todos');
                setSearchQuery('');
              }}
              className="text-blue-600 dark:text-blue-400 font-bold hover:underline cursor-pointer"
            >
              Restablecer filtros
            </button>
          )}
        </div>
      </div>

      {/* LISTA DE EQUIPOS */}
      {loading ? (
        <div className="bg-white dark:bg-slate-900 rounded-3xl p-16 border border-slate-200 dark:border-slate-800 text-center space-y-4">
          <RefreshCw size={32} className="animate-spin text-blue-600 mx-auto" />
          <p className="text-sm font-bold text-slate-600 dark:text-slate-300">Cargando inventario de garantías...</p>
        </div>
      ) : filteredEquipos.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 rounded-3xl p-16 border border-slate-200 dark:border-slate-800 text-center space-y-4">
          <ShieldAlert size={40} className="text-slate-400 mx-auto" />
          <h3 className="text-base font-bold text-slate-800 dark:text-white">No se encontraron equipos</h3>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            No hay equipos que coincidan con los filtros seleccionados o el término de búsqueda ingresado.
          </p>
        </div>
      ) : viewMode === 'table' ? (
        /* VISTA TABLA DETALLADA */
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                  <th className="py-4 px-6">Equipo / Hardware</th>
                  <th className="py-4 px-6">Usuario / Ubicación</th>
                  <th className="py-4 px-6">Tipo Cobertura</th>
                  <th className="py-4 px-6">Vigencia Garantía</th>
                  <th className="py-4 px-6">Estatus</th>
                  <th className="py-4 px-6">Póliza Seguro</th>
                  <th className="py-4 px-6 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                {filteredEquipos.map((e) => {
                  const info = calculateWarrantyInfo(e);
                  const serial = e.numeroSerie || e.serviceTag || 'S/N';
                  const isPolizaVigente = e.vigenciaPolizaFin ? getDaysRemaining(e.vigenciaPolizaFin) > 0 : false;

                  return (
                    <tr key={e.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/50 transition-colors group">
                      {/* Equipo / Hardware */}
                      <td className="py-4 px-6">
                        <div className="space-y-1">
                          <div className="flex items-center gap-2">
                            <span className="font-extrabold text-slate-900 dark:text-white group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors">
                              {e.nombreEquipo || `${e.marca} ${e.modelo || ''}`}
                            </span>
                            <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                              {e.marca}
                            </span>
                          </div>
                          <div className="flex items-center gap-2 text-xs text-slate-500 font-mono">
                            <span>S/N: {serial}</span>
                            <button
                              type="button"
                              onClick={() => handleCopySerial(serial, e.id)}
                              className="text-slate-400 hover:text-blue-600 transition-colors cursor-pointer"
                              title="Copiar número de serie"
                            >
                              {copiedId === e.id ? <Check size={12} className="text-emerald-600" /> : <Copy size={12} />}
                            </button>
                            {e.modelo && (
                              <>
                                <span className="text-slate-300 dark:text-slate-700">·</span>
                                <span className="font-sans text-[11px] text-slate-500 truncate max-w-[140px]">{e.modelo}</span>
                              </>
                            )}
                          </div>
                          {/* Enlaces de Conexión Rápida */}
                          <div className="pt-1">
                            <DeviceQuickConnections equipo={e} excludeModule="garantias" />
                          </div>
                        </div>
                      </td>

                      {/* Usuario / Ubicación */}
                      <td className="py-4 px-6">
                        <div className="space-y-0.5">
                          <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-slate-200">
                            <User size={13} className="text-slate-400 shrink-0" />
                            <span className="truncate max-w-[160px]">{e.usuarioAsignadoNombre || 'Disponible / Sin asignar'}</span>
                          </div>
                          <div className="text-[11px] text-slate-400 flex items-center gap-1">
                            <Building2 size={11} className="shrink-0" />
                            <span className="truncate max-w-[160px]">{e.area || e.ubicacion || 'Sede Central'}</span>
                          </div>
                        </div>
                      </td>

                      {/* Tipo Cobertura */}
                      <td className="py-4 px-6">
                        <div className="space-y-1">
                          <span className="inline-block text-xs font-bold text-slate-800 dark:text-slate-200">
                            {e.tipoGarantia || 'Garantía Estándar'}
                          </span>
                          <p className="text-[11px] text-slate-400 truncate max-w-[140px]">
                            {e.proveedorGarantia || e.marca || 'Fabricante'}
                          </p>
                        </div>
                      </td>

                      {/* Vigencia Garantía */}
                      <td className="py-4 px-6">
                        <div className="space-y-1 min-w-[130px]">
                          <div className="flex items-center justify-between text-xs font-semibold text-slate-700 dark:text-slate-300">
                            <span>{e.fechaVencimientoGarantia ? formatDate(e.fechaVencimientoGarantia) : 'No registrada'}</span>
                          </div>
                          {/* Barra de progreso de garantía */}
                          {info.hasWarranty && (
                            <div className="w-full bg-slate-100 dark:bg-slate-800 h-1.5 rounded-full overflow-hidden">
                              <div
                                className={cn(
                                  "h-full rounded-full transition-all",
                                  info.status === 'vigente' && "bg-emerald-500",
                                  info.status === 'proximo_90' && "bg-yellow-500",
                                  info.status === 'urgente_30' && "bg-amber-500",
                                  info.status === 'vencida' && "bg-rose-500"
                                )}
                                style={{ width: `${info.progressPercent}%` }}
                              />
                            </div>
                          )}
                          <p className="text-[10px] text-slate-400">
                            {e.fechaInicioGarantia ? `Desde: ${formatDate(e.fechaInicioGarantia)}` : 'Sin fecha de inicio'}
                          </p>
                        </div>
                      </td>

                      {/* Estatus */}
                      <td className="py-4 px-6">
                        <span className={cn("inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border", info.badgeBg)}>
                          {info.status === 'vigente' && <ShieldCheck size={13} />}
                          {info.status === 'proximo_90' && <Clock size={13} />}
                          {info.status === 'urgente_30' && <AlertTriangle size={13} />}
                          {info.status === 'vencida' && <XCircle size={13} />}
                          {info.status === 'sin_garantia' && <HelpCircle size={13} />}
                          <span>{info.statusLabel}</span>
                        </span>
                      </td>

                      {/* Póliza Seguro */}
                      <td className="py-4 px-6">
                        {e.numeroPoliza ? (
                          <div className="space-y-0.5">
                            <div className="flex items-center gap-1.5 font-mono text-xs font-bold text-indigo-600 dark:text-indigo-400">
                              <ShieldAlert size={13} />
                              <span>{e.numeroPoliza}</span>
                            </div>
                            <span className={cn(
                              "text-[10px] font-bold px-2 py-0.2 rounded uppercase",
                              isPolizaVigente 
                                ? "text-emerald-700 bg-emerald-50 dark:bg-emerald-950/50" 
                                : "text-rose-700 bg-rose-50 dark:bg-rose-950/50"
                            )}>
                              {isPolizaVigente ? "Protegido" : "Póliza Vencida"}
                            </span>
                          </div>
                        ) : (
                          <span className="text-xs text-slate-400 italic">Sin póliza</span>
                        )}
                      </td>

                      {/* Acciones */}
                      <td className="py-4 px-6 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          {/* Consultar en Fabricante */}
                          <a
                            href={getWarrantyLookupUrl(e.marca, e.numeroSerie || e.serviceTag)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="p-2 rounded-xl text-slate-400 hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/50 transition-colors"
                            title={`Consultar garantía oficial en ${e.marca || 'portal oficial'}`}
                          >
                            <ExternalLink size={16} />
                          </a>

                          {/* Ver Detalle */}
                          <button
                            type="button"
                            onClick={() => setViewingEquipo(e)}
                            className="p-2 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                            title="Ver expediente del equipo"
                          >
                            <Eye size={16} />
                          </button>

                          {/* Editar Garantía */}
                          {isSupport && (
                            <button
                              type="button"
                              onClick={() => handleOpenEditModal(e)}
                              className="p-2 rounded-xl text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 transition-colors cursor-pointer"
                              title="Editar datos de garantía"
                            >
                              <Edit3 size={16} />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        /* VISTA DE TARJETAS / BENTO GRID */
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filteredEquipos.map((e) => {
            const info = calculateWarrantyInfo(e);
            const serial = e.numeroSerie || e.serviceTag || 'S/N';
            const isPolizaVigente = e.vigenciaPolizaFin ? getDaysRemaining(e.vigenciaPolizaFin) > 0 : false;

            return (
              <div
                key={e.id}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 shadow-xs hover:shadow-md transition-all space-y-5 flex flex-col justify-between"
              >
                <div className="space-y-4">
                  {/* Encabezado de la Tarjeta */}
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 border border-blue-100 dark:border-blue-800 uppercase tracking-wide">
                          {e.marca}
                        </span>
                        <span className="text-xs text-slate-400">{e.modelo || 'Equipo'}</span>
                      </div>
                      <h3 className="text-base font-extrabold text-slate-900 dark:text-white mt-1">
                        {e.nombreEquipo || `${e.marca} ${e.modelo || ''}`}
                      </h3>
                    </div>

                    <span className={cn("px-3 py-1 rounded-full text-[11px] font-bold border shrink-0", info.badgeBg)}>
                      {info.statusLabel}
                    </span>
                  </div>

                  {/* Serial y Copiado */}
                  <div className="flex items-center justify-between p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-700/60 text-xs">
                    <span className="text-slate-400 font-medium">No. Serie:</span>
                    <div className="flex items-center gap-2 font-mono font-bold text-slate-800 dark:text-slate-200">
                      <span>{serial}</span>
                      <button
                        type="button"
                        onClick={() => handleCopySerial(serial, e.id)}
                        className="text-slate-400 hover:text-blue-600 transition-colors cursor-pointer"
                        title="Copiar serial"
                      >
                        {copiedId === e.id ? <Check size={13} className="text-emerald-600" /> : <Copy size={13} />}
                      </button>
                    </div>
                  </div>

                  {/* Datos de Cobertura */}
                  <div className="space-y-3 text-xs">
                    <div className="flex justify-between items-center text-slate-600 dark:text-slate-300">
                      <span className="text-slate-400">Tipo de Cobertura:</span>
                      <span className="font-bold">{e.tipoGarantia || 'Garantía Estándar'}</span>
                    </div>

                    <div className="flex justify-between items-center text-slate-600 dark:text-slate-300">
                      <span className="text-slate-400">Proveedor / Canal:</span>
                      <span className="font-semibold">{e.proveedorGarantia || e.marca || 'Fabricante'}</span>
                    </div>

                    <div className="flex justify-between items-center text-slate-600 dark:text-slate-300">
                      <span className="text-slate-400">Vencimiento:</span>
                      <span className="font-bold text-slate-900 dark:text-white">
                        {e.fechaVencimientoGarantia ? formatDate(e.fechaVencimientoGarantia) : 'No registrada'}
                      </span>
                    </div>

                    {/* Barra de progreso */}
                    {info.hasWarranty && (
                      <div className="space-y-1 pt-1">
                        <div className="flex justify-between text-[10px] text-slate-400 font-semibold">
                          <span>Vida de Garantía</span>
                          <span>{info.daysRemaining > 0 ? `${info.daysRemaining} días restantes` : 'Expirada'}</span>
                        </div>
                        <div className="w-full bg-slate-100 dark:bg-slate-800 h-2 rounded-full overflow-hidden">
                          <div
                            className={cn(
                              "h-full rounded-full transition-all",
                              info.status === 'vigente' && "bg-emerald-500",
                              info.status === 'proximo_90' && "bg-yellow-500",
                              info.status === 'urgente_30' && "bg-amber-500",
                              info.status === 'vencida' && "bg-rose-500"
                            )}
                            style={{ width: `${info.progressPercent}%` }}
                          />
                        </div>
                      </div>
                    )}

                    {/* Póliza */}
                    {e.numeroPoliza && (
                      <div className="p-3 rounded-2xl bg-indigo-50/60 dark:bg-indigo-950/30 border border-indigo-100 dark:border-indigo-900/50 flex items-center justify-between text-[11px]">
                        <div className="flex items-center gap-1.5 text-indigo-700 dark:text-indigo-300 font-bold">
                          <ShieldAlert size={14} />
                          <span>Póliza: {e.numeroPoliza}</span>
                        </div>
                        <span className="text-slate-500 text-[10px]">
                          {e.vigenciaPolizaFin ? `Hasta: ${formatDate(e.vigenciaPolizaFin)}` : 'Asegurado'}
                        </span>
                      </div>
                    )}

                    {/* Usuario asignado */}
                    <div className="flex items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-[11px] text-slate-500">
                      <User size={13} className="text-slate-400" />
                      <span className="truncate">{e.usuarioAsignadoNombre || 'Sin usuario asignado'}</span>
                      <span className="text-slate-300">·</span>
                      <span className="truncate">{e.area || 'Sede'}</span>
                    </div>

                    {/* Enlaces de Conexión entre Secciones */}
                    <div className="pt-2">
                      <DeviceQuickConnections equipo={e} excludeModule="garantias" />
                    </div>
                  </div>
                </div>

                {/* Acciones de Tarjeta */}
                <div className="flex items-center justify-between gap-2 pt-4 border-t border-slate-100 dark:border-slate-800">
                  <a
                    href={getWarrantyLookupUrl(e.marca, e.numeroSerie || e.serviceTag)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-xs font-bold text-blue-600 dark:text-blue-400 hover:text-blue-700 hover:underline"
                  >
                    <span>Portal Fabricante</span>
                    <ExternalLink size={13} />
                  </a>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setViewingEquipo(e)}
                      className="p-2 rounded-xl text-slate-500 hover:text-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-bold transition-colors cursor-pointer"
                      title="Ver detalle"
                    >
                      <Eye size={15} />
                    </button>
                    {isSupport && (
                      <button
                        type="button"
                        onClick={() => handleOpenEditModal(e)}
                        className="p-2 rounded-xl text-indigo-600 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 text-xs font-bold transition-colors cursor-pointer"
                        title="Editar garantía"
                      >
                        <Edit3 size={15} />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* MODAL DE EDICIÓN RÁPIDA DE GARANTÍA Y PÓLIZA */}
      {isEditModalOpen && editingEquipo && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm overflow-y-auto">
          <div className="bg-white dark:bg-slate-900 rounded-3xl max-w-2xl w-full p-8 shadow-2xl border border-slate-200 dark:border-slate-800 space-y-6 my-8 animate-in fade-in zoom-in-95 duration-200">
            {/* Header Modal */}
            <div className="flex items-start justify-between pb-4 border-b border-slate-100 dark:border-slate-800">
              <div>
                <div className="inline-flex items-center gap-2 text-xs font-bold text-blue-600 dark:text-blue-400 uppercase tracking-wider mb-1">
                  <ShieldCheck size={16} />
                  <span>Actualizar Cobertura y Póliza</span>
                </div>
                <h3 className="text-xl font-black text-slate-900 dark:text-white">
                  {editingEquipo.nombreEquipo || `${editingEquipo.marca} ${editingEquipo.modelo || ''}`}
                </h3>
                <p className="text-xs text-slate-400 font-mono mt-0.5">
                  S/N: {editingEquipo.numeroSerie || editingEquipo.serviceTag || 'S/N'} · Marca: {editingEquipo.marca}
                </p>
              </div>

              <button
                type="button"
                onClick={() => setIsEditModalOpen(false)}
                className="p-2 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <XCircle size={20} />
              </button>
            </div>

            {/* Formulario */}
            <form onSubmit={handleSaveWarranty} className="space-y-6">
              {/* Sección Garantía Fabricante */}
              <div className="space-y-4">
                <h4 className="text-xs font-bold text-slate-400 uppercase tracking-wider flex items-center gap-2">
                  <Shield size={14} className="text-blue-500" />
                  Garantía de Fabricante
                </h4>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                      Tipo de Garantía
                    </label>
                    <select
                      value={warrantyForm.tipoGarantia}
                      onChange={(e) => setWarrantyForm({ ...warrantyForm, tipoGarantia: e.target.value })}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-medium focus:ring-2 focus:ring-blue-500 focus:outline-none dark:text-white"
                    >
                      <option value="Garantía Estándar de Fabricante">Garantía Estándar (Depot / Carry-in)</option>
                      <option value="On-Site NBD (En Sitio)">On-Site NBD (En Sitio Siguiente Día)</option>
                      <option value="Premier Support (Lenovo)">Premier Support (Lenovo VIP 24/7)</option>
                      <option value="ProSupport Plus (Dell)">ProSupport Plus (Dell con ADP)</option>
                      <option value="AppleCare+ for Enterprise">AppleCare+ for Enterprise</option>
                      <option value="Care Pack HP">HP Care Pack On-Site</option>
                      <option value="Extensión de Garantía Especial">Extensión de Garantía Especial</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                      Proveedor / Distribuidor
                    </label>
                    <input
                      type="text"
                      placeholder="Ej. Lenovo México, Dell Technologies..."
                      value={warrantyForm.proveedorGarantia}
                      onChange={(e) => setWarrantyForm({ ...warrantyForm, proveedorGarantia: e.target.value })}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-medium focus:ring-2 focus:ring-blue-500 focus:outline-none dark:text-white"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                      Fecha Inicio de Garantía
                    </label>
                    <input
                      type="date"
                      value={warrantyForm.fechaInicioGarantia}
                      onChange={(e) => setWarrantyForm({ ...warrantyForm, fechaInicioGarantia: e.target.value })}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-medium focus:ring-2 focus:ring-blue-500 focus:outline-none dark:text-white"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                      Fecha de Vencimiento
                    </label>
                    <input
                      type="date"
                      value={warrantyForm.fechaVencimientoGarantia}
                      onChange={(e) => setWarrantyForm({ ...warrantyForm, fechaVencimientoGarantia: e.target.value })}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-medium focus:ring-2 focus:ring-blue-500 focus:outline-none dark:text-white"
                    />
                  </div>
                </div>
              </div>

              {/* Sección Póliza de Seguro */}
              <div className="space-y-4 pt-4 border-t border-slate-100 dark:border-slate-800">
                <h4 className="text-xs font-bold text-slate-400 uppercase tracking-wider flex items-center gap-2">
                  <ShieldAlert size={14} className="text-indigo-500" />
                  Póliza de Seguro Patrimonial (Robo / Siniestro)
                </h4>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                      Número de Póliza
                    </label>
                    <input
                      type="text"
                      placeholder="Ej. ENA910900700"
                      value={warrantyForm.numeroPoliza}
                      onChange={(e) => setWarrantyForm({ ...warrantyForm, numeroPoliza: e.target.value })}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-medium focus:ring-2 focus:ring-blue-500 focus:outline-none dark:text-white font-mono"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                      Aseguradora
                    </label>
                    <input
                      type="text"
                      placeholder="Ej. Axa Seguros, GNP, Seguros Monterrey..."
                      value={warrantyForm.aseguradora}
                      onChange={(e) => setWarrantyForm({ ...warrantyForm, aseguradora: e.target.value })}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-medium focus:ring-2 focus:ring-blue-500 focus:outline-none dark:text-white"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                      Inicio Vigencia Póliza
                    </label>
                    <input
                      type="date"
                      value={warrantyForm.vigenciaPolizaInicio}
                      onChange={(e) => setWarrantyForm({ ...warrantyForm, vigenciaPolizaInicio: e.target.value })}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-medium focus:ring-2 focus:ring-blue-500 focus:outline-none dark:text-white"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                      Fin Vigencia Póliza
                    </label>
                    <input
                      type="date"
                      value={warrantyForm.vigenciaPolizaFin}
                      onChange={(e) => setWarrantyForm({ ...warrantyForm, vigenciaPolizaFin: e.target.value })}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-medium focus:ring-2 focus:ring-blue-500 focus:outline-none dark:text-white"
                    />
                  </div>
                </div>
              </div>

              {/* Botones de acción */}
              <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsEditModalOpen(false)}
                  className="px-5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingWarranty}
                  className="px-6 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold shadow-md hover:shadow-blue-600/30 transition-all cursor-pointer disabled:opacity-50 flex items-center gap-2"
                >
                  {savingWarranty ? (
                    <>
                      <RefreshCw size={14} className="animate-spin" />
                      <span>Guardando...</span>
                    </>
                  ) : (
                    <>
                      <CheckCircle2 size={14} />
                      <span>Guardar Cambios</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL DE VISTA RÁPIDA DE EXPEDIENTE */}
      {viewingEquipo && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm overflow-y-auto">
          <div className="bg-white dark:bg-slate-900 rounded-3xl max-w-xl w-full p-8 shadow-2xl border border-slate-200 dark:border-slate-800 space-y-6 my-8">
            <div className="flex items-start justify-between pb-4 border-b border-slate-100 dark:border-slate-800">
              <div>
                <span className="text-xs font-bold text-blue-600 uppercase tracking-wider">Expediente de Garantía</span>
                <h3 className="text-xl font-extrabold text-slate-900 dark:text-white mt-0.5">
                  {viewingEquipo.nombreEquipo || `${viewingEquipo.marca} ${viewingEquipo.modelo || ''}`}
                </h3>
                <p className="text-xs text-slate-400 font-mono">S/N: {viewingEquipo.numeroSerie || viewingEquipo.serviceTag || 'S/N'}</p>
              </div>
              <button
                type="button"
                onClick={() => setViewingEquipo(null)}
                className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
              >
                <XCircle size={20} />
              </button>
            </div>

            <div className="space-y-4 text-xs">
              <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-2">
                <div className="flex justify-between">
                  <span className="text-slate-400">Usuario Asignado:</span>
                  <span className="font-bold text-slate-900 dark:text-white">{viewingEquipo.usuarioAsignadoNombre || 'Sin asignar'}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Área / Sede:</span>
                  <span className="font-semibold text-slate-700 dark:text-slate-300">{viewingEquipo.area || viewingEquipo.ubicacion || 'Central'}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Procesador / RAM:</span>
                  <span className="font-semibold text-slate-700 dark:text-slate-300">{viewingEquipo.procesador || 'N/A'} · {viewingEquipo.ram || 'N/A'}</span>
                </div>
              </div>

              <div className="p-4 rounded-2xl bg-blue-50/60 dark:bg-blue-950/40 border border-blue-100 dark:border-blue-900/50 space-y-2">
                <div className="flex justify-between">
                  <span className="text-blue-900 dark:text-blue-300 font-bold">Tipo de Garantía:</span>
                  <span className="font-bold text-blue-900 dark:text-blue-200">{viewingEquipo.tipoGarantia || 'Estándar'}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-blue-800 dark:text-blue-400">Vencimiento Garantía:</span>
                  <span className="font-bold text-blue-900 dark:text-blue-200">{viewingEquipo.fechaVencimientoGarantia ? formatDate(viewingEquipo.fechaVencimientoGarantia) : 'No registrada'}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-blue-800 dark:text-blue-400">Días Restantes:</span>
                  <span className="font-bold text-blue-900 dark:text-blue-200">{getDaysRemaining(viewingEquipo.fechaVencimientoGarantia)} días</span>
                </div>
              </div>

              {viewingEquipo.numeroPoliza && (
                <div className="p-4 rounded-2xl bg-indigo-50/60 dark:bg-indigo-950/40 border border-indigo-100 dark:border-indigo-900/50 space-y-2">
                  <div className="flex justify-between">
                    <span className="text-indigo-900 dark:text-indigo-300 font-bold">Póliza de Seguro:</span>
                    <span className="font-mono font-bold text-indigo-900 dark:text-indigo-200">{viewingEquipo.numeroPoliza}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-indigo-800 dark:text-indigo-400">Aseguradora:</span>
                    <span className="font-semibold text-indigo-900 dark:text-indigo-200">{viewingEquipo.aseguradora || 'Axa Seguros'}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-indigo-800 dark:text-indigo-400">Vigencia Fin:</span>
                    <span className="font-bold text-indigo-900 dark:text-indigo-200">{viewingEquipo.vigenciaPolizaFin ? formatDate(viewingEquipo.vigenciaPolizaFin) : 'N/A'}</span>
                  </div>
                </div>
              )}

              {/* Acceso Rápido a Otros Módulos del Ecosistema */}
              <DeviceQuickConnections 
                equipo={viewingEquipo} 
                variant="banner" 
                excludeModule="garantias" 
              />
            </div>

            <div className="flex items-center justify-between pt-4 border-t border-slate-100 dark:border-slate-800">
              <a
                href={getWarrantyLookupUrl(viewingEquipo.marca, viewingEquipo.numeroSerie || viewingEquipo.serviceTag)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-xs font-bold text-blue-600 hover:underline"
              >
                <span>Consultar en Portal {viewingEquipo.marca || 'Oficial'}</span>
                <ExternalLink size={13} />
              </a>

              <button
                type="button"
                onClick={() => setViewingEquipo(null)}
                className="px-5 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 transition-colors"
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

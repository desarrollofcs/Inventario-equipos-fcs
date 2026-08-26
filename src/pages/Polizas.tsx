import React, { useState, useEffect, useMemo } from 'react';
import { 
  ShieldAlert, 
  ShieldCheck, 
  Shield, 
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
  AlertCircle,
  FileSpreadsheet,
  DollarSign,
  FileCheck,
  CheckSquare,
  Square,
  Building,
  Briefcase
} from 'lucide-react';
import { collection, getDocs, doc, updateDoc, addDoc, serverTimestamp, query, orderBy, writeBatch, onSnapshot } from 'firebase/firestore';
import { useSearchParams } from 'react-router-dom';
import { db } from '../lib/firebase';
import { syncAlerts } from '../lib/alerts';
import { useAuth } from '../context/AuthContext';
import { useConfirm } from '../context/ConfirmContext';
import { Equipo, HistorialPoliza } from '../types';
import { formatDate, getDaysRemaining, cn } from '../lib/utils';
import { createAndDownloadXlsx, safeExportDate } from '../lib/exportUtils';
import { motion, AnimatePresence } from 'motion/react';
import DeviceQuickConnections from '../components/DeviceQuickConnections';

// Tipos para el estado de póliza
type PolicyStatus = 'vigente' | 'proximo_90' | 'urgente_30' | 'vencida' | 'sin_poliza';

interface PolicyCalculatedInfo {
  status: PolicyStatus;
  statusLabel: string;
  statusColor: string;
  badgeBg: string;
  daysRemaining: number;
  progressPercent: number;
  isExpired: boolean;
  hasPolicy: boolean;
}

export default function Polizas() {
  const { user, isAdmin, isSupport } = useAuth();
  const confirm = useConfirm();
  const [searchParams, setSearchParams] = useSearchParams();

  const [equipos, setEquipos] = useState<Equipo[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Filtros y búsqueda
  const [searchQuery, setSearchQuery] = useState(searchParams.get('search') || '');
  const [statusFilter, setStatusFilter] = useState<string>('todos');
  const [insurerFilter, setInsurerFilter] = useState<string>('todas');
  const [areaFilter, setAreaFilter] = useState<string>('todas');
  const [viewMode, setViewMode] = useState<'table' | 'cards'>('table');

  // Sincronizar búsqueda si cambia el query param en la URL
  useEffect(() => {
    const urlSearch = searchParams.get('search');
    if (urlSearch !== null && urlSearch !== searchQuery) {
      setSearchQuery(urlSearch);
    }
  }, [searchParams]);

  // Sección activa en la explicación
  const [activeGuideTab, setActiveGuideTab] = useState<'coberturas' | 'comparativa' | 'siniestros' | 'aseguradoras'>('coberturas');
  const [isGuideOpen, setIsGuideOpen] = useState(true);

  // Modal de edición individual de póliza
  const [editingEquipo, setEditingEquipo] = useState<Equipo | null>(null);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [savingPolicy, setSavingPolicy] = useState(false);
  const [policyForm, setPolicyForm] = useState({
    numeroPoliza: '',
    aseguradora: 'Seguros Inbursa',
    vigenciaPolizaInicio: '',
    vigenciaPolizaFin: '',
    observaciones: ''
  });

  // Selección múltiple para asignación masiva de póliza
  const [selectedEquipoIds, setSelectedEquipoIds] = useState<string[]>([]);
  const [isBulkModalOpen, setIsBulkModalOpen] = useState(false);
  const [savingBulkPolicy, setSavingBulkPolicy] = useState(false);
  const [bulkPolicyForm, setBulkPolicyForm] = useState({
    numeroPoliza: '',
    aseguradora: 'Seguros Inbursa',
    vigenciaPolizaInicio: '',
    vigenciaPolizaFin: '',
    observaciones: ''
  });

  // Modal de detalle rápido / expediente de póliza
  const [viewingEquipo, setViewingEquipo] = useState<Equipo | null>(null);

  // Copiado al portapapeles
  const [copiedId, setCopiedId] = useState<string | null>(null);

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
      console.error('Error al suscribir equipos en Pólizas:', error);
      setLoading(false);
      setRefreshing(false);
    });

    return () => unsubscribe();
  }, []);

  const fetchEquipos = () => {
    setRefreshing(true);
    setTimeout(() => setRefreshing(false), 500);
  };

  // Función de cálculo de estado de póliza
  const calculatePolicyInfo = (e: Equipo): PolicyCalculatedInfo => {
    const finDate = e.vigenciaPolizaFin || e.fechaVencimientoPoliza;
    const iniDate = e.vigenciaPolizaInicio;

    if (!e.numeroPoliza && !finDate) {
      return {
        status: 'sin_poliza',
        statusLabel: 'Sin Póliza Registrada',
        statusColor: 'text-slate-400',
        badgeBg: 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700',
        daysRemaining: 0,
        progressPercent: 0,
        isExpired: false,
        hasPolicy: false
      };
    }

    if (!finDate) {
      return {
        status: 'vigente',
        statusLabel: 'Póliza Registrada (Sin vigencia fin)',
        statusColor: 'text-indigo-600',
        badgeBg: 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/40 dark:text-indigo-400 dark:border-indigo-800',
        daysRemaining: 999,
        progressPercent: 100,
        isExpired: false,
        hasPolicy: true
      };
    }

    const days = getDaysRemaining(finDate);
    
    // Cálculo de porcentaje consumido
    let progress = 100;
    if (iniDate && finDate) {
      try {
        const start = new Date(iniDate).getTime();
        const end = new Date(finDate).getTime();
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
        hasPolicy: true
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
        hasPolicy: true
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
        hasPolicy: true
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
      hasPolicy: true
    };
  };

  // Métricas generales
  const stats = useMemo(() => {
    let vigentes = 0;
    let proximos90 = 0;
    let urgentes30 = 0;
    let vencidas = 0;
    let sinPoliza = 0;
    let sumaValorAsegurado = 0;

    equipos.forEach((eq) => {
      const info = calculatePolicyInfo(eq);
      if (info.status === 'vigente') vigentes++;
      else if (info.status === 'proximo_90') proximos90++;
      else if (info.status === 'urgente_30') urgentes30++;
      else if (info.status === 'vencida') vencidas++;
      else if (info.status === 'sin_poliza') sinPoliza++;

      if (info.hasPolicy && !info.isExpired && eq.costo) {
        sumaValorAsegurado += Number(eq.costo) || 0;
      }
    });

    const totalConPoliza = vigentes + proximos90 + urgentes30 + vencidas;
    const totalVigentesTotal = vigentes + proximos90 + urgentes30;
    const porcentajeCobertura = equipos.length > 0 
      ? Math.round((totalVigentesTotal / equipos.length) * 100) 
      : 0;

    return {
      total: equipos.length,
      vigentes,
      proximos90,
      urgentes30,
      vencidas,
      sinPoliza,
      totalConPoliza,
      totalVigentesTotal,
      porcentajeCobertura,
      sumaValorAsegurado
    };
  }, [equipos]);

  // Lista única de aseguradoras
  const uniqueInsurers = useMemo(() => {
    const insurers = new Set<string>();
    equipos.forEach((e) => {
      if (e.aseguradora && e.aseguradora.trim() !== '') {
        insurers.add(e.aseguradora.trim());
      }
    });
    return Array.from(insurers).sort();
  }, [equipos]);

  // Lista única de áreas
  const uniqueAreas = useMemo(() => {
    const areas = new Set<string>();
    equipos.forEach((e) => {
      if (e.area && e.area.trim() !== '') {
        areas.add(e.area.trim());
      }
    });
    return Array.from(areas).sort();
  }, [equipos]);

  // Lista filtrada
  const filteredEquipos = useMemo(() => {
    return equipos.filter((e) => {
      const info = calculatePolicyInfo(e);

      // Filtro de estado
      if (statusFilter === 'vigentes' && (info.status !== 'vigente' && info.status !== 'proximo_90' && info.status !== 'urgente_30')) return false;
      if (statusFilter === 'proximo_90' && info.status !== 'proximo_90') return false;
      if (statusFilter === 'urgente_30' && info.status !== 'urgente_30') return false;
      if (statusFilter === 'vencidas' && info.status !== 'vencida') return false;
      if (statusFilter === 'sin_poliza' && info.status !== 'sin_poliza') return false;
      if (statusFilter === 'con_poliza' && !info.hasPolicy) return false;

      // Filtro de aseguradora
      if (insurerFilter !== 'todas' && e.aseguradora?.toLowerCase() !== insurerFilter.toLowerCase()) return false;

      // Filtro de área
      if (areaFilter !== 'todas' && e.area?.toLowerCase() !== areaFilter.toLowerCase()) return false;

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
        const matchInsurer = (e.aseguradora || '').toLowerCase().includes(queryLower);

        return matchSerial || matchName || matchModel || matchBrand || matchUser || matchArea || matchPoliza || matchInsurer;
      }

      return true;
    });
  }, [equipos, statusFilter, insurerFilter, areaFilter, searchQuery]);

  // Exportar reporte a Excel
  const handleExportPolicyReport = () => {
    const dataToExport = filteredEquipos.map((e) => {
      const info = calculatePolicyInfo(e);
      return {
        'Hostname / Nombre': e.nombreEquipo || 'N/A',
        'Número de Serie': e.numeroSerie || 'N/A',
        'Service Tag': e.serviceTag || 'N/A',
        'Marca': e.marca || 'N/A',
        'Modelo': e.modelo || 'N/A',
        'Estado': e.estado || 'N/A',
        'Usuario Asignado': e.usuarioAsignadoNombre || 'No asignado',
        'Área': e.area || 'N/A',
        'Ubicación': e.ubicacion || 'N/A',
        'Número de Póliza': e.numeroPoliza || 'Sin póliza',
        'Aseguradora': e.aseguradora || 'N/A',
        'Estatus de Póliza': info.statusLabel,
        'Días Restantes': info.daysRemaining === 999 ? 'Indefinido' : info.daysRemaining,
        'Vigencia Inicio': safeExportDate(e.vigenciaPolizaInicio),
        'Vigencia Fin': safeExportDate(e.vigenciaPolizaFin || e.fechaVencimientoPoliza),
        'Costo Equipo ($ MXN)': e.costo || 0,
        'Número de Factura': e.numeroFactura || 'N/A',
        'Fecha de Compra': safeExportDate(e.fechaCompra),
        'Garantía de Fabricante': e.tipoGarantia || 'N/A',
        'Vencimiento Garantía': safeExportDate(e.fechaVencimientoGarantia)
      };
    });

    const dateStr = new Date().toISOString().split('T')[0];
    createAndDownloadXlsx(dataToExport, 'Pólizas Seguros FCS', `Reporte_Polizas_Seguros_FCS_${dateStr}.xlsx`);
  };

  // Abrir modal de edición individual
  const handleOpenEditModal = (eq: Equipo) => {
    setEditingEquipo(eq);
    setPolicyForm({
      numeroPoliza: eq.numeroPoliza || '',
      aseguradora: eq.aseguradora || 'Seguros Inbursa',
      vigenciaPolizaInicio: eq.vigenciaPolizaInicio || '',
      vigenciaPolizaFin: eq.vigenciaPolizaFin || eq.fechaVencimientoPoliza || '',
      observaciones: eq.observaciones || ''
    });
    setIsEditModalOpen(true);
  };

  // Guardar cambios de póliza individual
  const handleSavePolicy = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingEquipo) return;

    try {
      setSavingPolicy(true);
      const equipoRef = doc(db, 'equipos', editingEquipo.id);

      // Si existía una póliza anterior y cambió el número o vigencia, archivarlo en historialPolizas
      let nuevoHistorial: HistorialPoliza[] = editingEquipo.historialPolizas ? [...editingEquipo.historialPolizas] : [];
      if (editingEquipo.numeroPoliza && (editingEquipo.numeroPoliza !== policyForm.numeroPoliza || editingEquipo.vigenciaPolizaFin !== policyForm.vigenciaPolizaFin)) {
        nuevoHistorial.unshift({
          id: `pol_${Date.now()}`,
          numeroPoliza: editingEquipo.numeroPoliza,
          aseguradora: editingEquipo.aseguradora || 'No especificada',
          vigenciaPolizaInicio: editingEquipo.vigenciaPolizaInicio || '',
          vigenciaPolizaFin: editingEquipo.vigenciaPolizaFin || editingEquipo.fechaVencimientoPoliza || '',
          observaciones: `Póliza anterior reemplazada el ${new Date().toLocaleDateString('es-MX')}`,
          creadoEn: new Date().toISOString()
        });
      }

      const updateData = {
        numeroPoliza: policyForm.numeroPoliza,
        aseguradora: policyForm.aseguradora,
        vigenciaPolizaInicio: policyForm.vigenciaPolizaInicio,
        vigenciaPolizaFin: policyForm.vigenciaPolizaFin,
        fechaVencimientoPoliza: policyForm.vigenciaPolizaFin,
        historialPolizas: nuevoHistorial,
        actualizadoEn: serverTimestamp()
      };

      await updateDoc(equipoRef, updateData);

      // Sincronizar alertas globales en tiempo real
      syncAlerts(false, true).catch((err) => console.warn('Error sincronizando alertas tras editar póliza:', err));

      // Registrar en auditoría
      try {
        await addDoc(collection(db, 'historial'), {
          equipoId: editingEquipo.id,
          accion: 'Edición de Póliza de Seguro',
          descripcion: `Se actualizó la póliza de seguro patrimonial (${policyForm.aseguradora} - No. ${policyForm.numeroPoliza || 'Sin número'}). Vigencia: ${policyForm.vigenciaPolizaFin || 'N/A'}.`,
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
      console.error('Error al guardar póliza:', error);
      alert('Ocurrió un error al actualizar los datos de la póliza.');
    } finally {
      setSavingPolicy(false);
    }
  };

  // Toggle selección de equipo para asignación masiva
  const handleToggleSelectEquipo = (id: string) => {
    setSelectedEquipoIds((prev) => 
      prev.includes(id) ? prev.filter((i) => i !== id) : [...prev, id]
    );
  };

  // Seleccionar / Deseleccionar todos los equipos filtrados
  const handleToggleSelectAll = () => {
    if (selectedEquipoIds.length === filteredEquipos.length) {
      setSelectedEquipoIds([]);
    } else {
      setSelectedEquipoIds(filteredEquipos.map((e) => e.id));
    }
  };

  // Guardar asignación masiva de póliza
  const handleSaveBulkPolicy = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedEquipoIds.length === 0) return;

    try {
      setSavingBulkPolicy(true);
      const batch = writeBatch(db);

      selectedEquipoIds.forEach((id) => {
        const eqRef = doc(db, 'equipos', id);
        batch.update(eqRef, {
          numeroPoliza: bulkPolicyForm.numeroPoliza,
          aseguradora: bulkPolicyForm.aseguradora,
          vigenciaPolizaInicio: bulkPolicyForm.vigenciaPolizaInicio,
          vigenciaPolizaFin: bulkPolicyForm.vigenciaPolizaFin,
          fechaVencimientoPoliza: bulkPolicyForm.vigenciaPolizaFin,
          actualizadoEn: serverTimestamp()
        });
      });

      await batch.commit();

      // Sincronizar alertas globales en tiempo real
      syncAlerts(false, true).catch((err) => console.warn('Error sincronizando alertas tras póliza masiva:', err));

      // Registro de auditoría masivo
      try {
        await addDoc(collection(db, 'historial'), {
          accion: 'Asignación Masiva de Póliza',
          descripcion: `Se asignó la póliza ${bulkPolicyForm.aseguradora} (No. ${bulkPolicyForm.numeroPoliza}) a ${selectedEquipoIds.length} equipos simultáneamente.`,
          usuarioResponsable: user?.displayName || user?.email || 'Administrador',
          fecha: serverTimestamp()
        });
      } catch (histErr) {
        console.warn('Error al registrar auditoría masiva:', histErr);
      }

      // Actualizar estado local
      setEquipos((prev) =>
        prev.map((eq) =>
          selectedEquipoIds.includes(eq.id)
            ? {
                ...eq,
                numeroPoliza: bulkPolicyForm.numeroPoliza,
                aseguradora: bulkPolicyForm.aseguradora,
                vigenciaPolizaInicio: bulkPolicyForm.vigenciaPolizaInicio,
                vigenciaPolizaFin: bulkPolicyForm.vigenciaPolizaFin,
                fechaVencimientoPoliza: bulkPolicyForm.vigenciaPolizaFin
              }
            : eq
        )
      );

      setIsBulkModalOpen(false);
      setSelectedEquipoIds([]);
    } catch (error) {
      console.error('Error al guardar pólizas masivas:', error);
      alert('Ocurrió un error al aplicar la póliza en lote.');
    } finally {
      setSavingBulkPolicy(false);
    }
  };

  // Copiar dato al portapapeles
  const handleCopy = (text: string, id: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  return (
    <div className="space-y-8 pb-16">
      {/* Header Principal */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-gradient-to-r from-slate-900 via-indigo-950 to-blue-950 rounded-3xl p-8 text-white shadow-xl relative overflow-hidden">
        <div className="relative z-10 space-y-2">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 backdrop-blur-md text-xs font-bold text-indigo-200 border border-white/15">
            <ShieldAlert size={14} className="text-indigo-300" />
            <span>Protección de Activos y Cobertura Patrimonial</span>
          </div>
          <h1 className="text-3xl font-extrabold tracking-tight">Centro de Pólizas de Seguro</h1>
          <p className="text-slate-300 text-sm max-w-2xl leading-relaxed">
            Administración institucional de pólizas de seguro de equipos de cómputo, cobertura de siniestros, robo con violencia, desastres naturales y control de aseguradoras en Fundación Carlos Slim.
          </p>
        </div>

        <div className="relative z-10 flex flex-wrap items-center gap-3">
          {isAdmin && (
            <button
              type="button"
              onClick={() => {
                if (selectedEquipoIds.length === 0) {
                  alert('Por favor selecciona al menos un equipo en la tabla para asignarle una póliza en lote.');
                  return;
                }
                setIsBulkModalOpen(true);
              }}
              className={cn(
                "inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold transition-all shadow-md cursor-pointer",
                selectedEquipoIds.length > 0
                  ? "bg-indigo-600 hover:bg-indigo-500 text-white shadow-indigo-600/30 ring-2 ring-white/30 animate-pulse"
                  : "bg-white/10 hover:bg-white/20 text-slate-200 border border-white/10"
              )}
            >
              <Plus size={15} />
              <span>Asignar Póliza Lote {selectedEquipoIds.length > 0 ? `(${selectedEquipoIds.length})` : ''}</span>
            </button>
          )}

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
            onClick={handleExportPolicyReport}
            className="inline-flex items-center gap-2 bg-emerald-600 hover:bg-emerald-500 text-white px-4 py-2.5 rounded-xl text-xs font-bold transition-all shadow-md hover:shadow-emerald-600/30 cursor-pointer"
          >
            <Download size={15} />
            <span>Exportar Excel</span>
          </button>
        </div>

        {/* Efecto decorativo */}
        <div className="absolute -right-16 -bottom-16 w-80 h-80 bg-indigo-500/10 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute right-1/3 -top-20 w-60 h-60 bg-blue-500/10 rounded-full blur-2xl pointer-events-none" />
      </div>

      {/* Tarjetas de Métricas / KPIs de Pólizas */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        {/* Pólizas Vigentes */}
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
            <span className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">Asegurados</span>
            <div className="p-2 rounded-xl bg-emerald-100 dark:bg-emerald-950 text-emerald-600 dark:text-emerald-400">
              <ShieldCheck size={18} />
            </div>
          </div>
          <div className="mt-4 flex items-baseline gap-2">
            <span className="text-2xl font-black text-slate-900 dark:text-white">{stats.vigentes}</span>
            <span className="text-xs font-bold text-emerald-600">Póliza Activa</span>
          </div>
          <p className="text-[11px] text-slate-400 mt-1">{stats.porcentajeCobertura}% del parque total</p>
        </div>

        {/* Por Vencer (31-90 días) */}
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
          <p className="text-[11px] text-slate-400 mt-1">Renovación institucional</p>
        </div>

        {/* Urgentes (<=30 días) */}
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
          <p className="text-[11px] text-slate-400 mt-1">Alerta de desprotección</p>
        </div>

        {/* Pólizas Vencidas */}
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
            <span className="text-xs font-bold text-rose-600">Sin vigencia</span>
          </div>
          <p className="text-[11px] text-slate-400 mt-1">Requieren endoso / renovación</p>
        </div>

        {/* Suma de Valor Asegurado */}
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
            <span className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">Valor Asegurado</span>
            <div className="p-2 rounded-xl bg-indigo-100 dark:bg-indigo-950 text-indigo-600 dark:text-indigo-400">
              <DollarSign size={18} />
            </div>
          </div>
          <div className="mt-4 flex items-baseline gap-2">
            <span className="text-xl font-black text-slate-900 dark:text-white">
              ${stats.sumaValorAsegurado.toLocaleString('es-MX')}
            </span>
          </div>
          <p className="text-[11px] text-slate-400 mt-1">Patrimonio en riesgo cubierto</p>
        </div>
      </div>

      {/* SECCIÓN DIDÁCTICA: GUÍA Y EXPLICACIÓN INTEGRAL DE PÓLIZAS DE SEGURO */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl shadow-sm overflow-hidden">
        <div 
          onClick={() => setIsGuideOpen(!isGuideOpen)}
          className="p-6 flex items-center justify-between cursor-pointer border-b border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30 hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors"
        >
          <div className="flex items-center gap-3.5">
            <div className="p-2.5 rounded-2xl bg-indigo-100 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400">
              <ShieldAlert size={22} />
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
                Centro de Conocimiento: Pólizas de Seguro y Cobertura Patrimonial
                <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-indigo-100 dark:bg-indigo-900 text-indigo-700 dark:text-indigo-300">
                  Normativa Institucional FCS
                </span>
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Aprende sobre las coberturas ante siniestros, protocolos de denuncia ministerial, aseguradoras autorizadas y trámites de indemnización.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold text-indigo-600 dark:text-indigo-400 hidden sm:inline">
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
                    ? "bg-indigo-600 text-white shadow-sm"
                    : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700"
                )}
              >
                <Layers size={14} />
                <span>1. Tipos de Siniestro Cubiertos</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveGuideTab('comparativa')}
                className={cn(
                  "px-4 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-2",
                  activeGuideTab === 'comparativa'
                    ? "bg-indigo-600 text-white shadow-sm"
                    : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700"
                )}
              >
                <BookOpen size={14} />
                <span>2. Póliza de Seguro vs Garantía de Fábrica</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveGuideTab('siniestros')}
                className={cn(
                  "px-4 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-2",
                  activeGuideTab === 'siniestros'
                    ? "bg-indigo-600 text-white shadow-sm"
                    : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700"
                )}
              >
                <FileCheck size={14} />
                <span>3. Protocolo de Reclamación / Robo</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveGuideTab('aseguradoras')}
                className={cn(
                  "px-4 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-2",
                  activeGuideTab === 'aseguradoras'
                    ? "bg-indigo-600 text-white shadow-sm"
                    : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700"
                )}
              >
                <Building size={14} />
                <span>4. Aseguradoras y Cabinas de Atención</span>
              </button>
            </div>

            {/* Contenido de la Guía */}
            <div className="text-sm">
              {activeGuideTab === 'coberturas' && (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                  <div className="bg-slate-50 dark:bg-slate-800/60 rounded-2xl p-5 border border-slate-200/80 dark:border-slate-700/80 space-y-3">
                    <div className="flex items-center gap-2">
                      <span className="p-2 rounded-xl bg-rose-100 dark:bg-rose-900/60 text-rose-600 dark:text-rose-400 font-bold text-xs">
                        ROBO
                      </span>
                      <h4 className="font-extrabold text-slate-900 dark:text-white text-sm">Robo con Violencia / Asalto</h4>
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                      Cubre el despojo del equipo fuera o dentro de instalaciones institucionales siempre que exista violencia física o moral respaldada por acta ministerial.
                    </p>
                    <div className="pt-2 border-t border-slate-200 dark:border-slate-700 text-[11px] text-slate-500">
                      <strong>Requisito Indispensable:</strong> Denuncia ante Fiscalía (MP) y Carta Responsiva firmada.
                    </div>
                  </div>

                  <div className="bg-slate-50 dark:bg-slate-800/60 rounded-2xl p-5 border border-slate-200/80 dark:border-slate-700/80 space-y-3">
                    <div className="flex items-center gap-2">
                      <span className="p-2 rounded-xl bg-amber-100 dark:bg-amber-900/60 text-amber-600 dark:text-amber-400 font-bold text-xs">
                        DAÑOS
                      </span>
                      <h4 className="font-extrabold text-slate-900 dark:text-white text-sm">Daños Materiales e Impacto</h4>
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                      Pérdida parcial o total provocada por colisiones durante traslados de trabajo, caídas severas, explosión o derrumbes en sedes de la fundación.
                    </p>
                    <div className="pt-2 border-t border-slate-200 dark:border-slate-700 text-[11px] text-slate-500">
                      <strong>Dictamen:</strong> Inspección física y fotografías del estado del activo.
                    </div>
                  </div>

                  <div className="bg-slate-50 dark:bg-slate-800/60 rounded-2xl p-5 border border-slate-200/80 dark:border-slate-700/80 space-y-3">
                    <div className="flex items-center gap-2">
                      <span className="p-2 rounded-xl bg-blue-100 dark:bg-blue-900/60 text-blue-600 dark:text-blue-400 font-bold text-xs">
                        HIDRO
                      </span>
                      <h4 className="font-extrabold text-slate-900 dark:text-white text-sm">Fenómenos Hidrometeorológicos</h4>
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                      Afectaciones derivadas de inundaciones, huracanes, filtraciones imprevistas de agua en centros de trabajo o sismos de magnitud.
                    </p>
                    <div className="pt-2 border-t border-slate-200 dark:border-slate-700 text-[11px] text-slate-500">
                      <strong>Cobertura:</strong> Protección integral de activos fijos en sitio.
                    </div>
                  </div>

                  <div className="bg-slate-50 dark:bg-slate-800/60 rounded-2xl p-5 border border-slate-200/80 dark:border-slate-700/80 space-y-3">
                    <div className="flex items-center gap-2">
                      <span className="p-2 rounded-xl bg-purple-100 dark:bg-purple-900/60 text-purple-600 dark:text-purple-400 font-bold text-xs">
                        ELÉCTRICO
                      </span>
                      <h4 className="font-extrabold text-slate-900 dark:text-white text-sm">Variaciones de Voltaje y Rayos</h4>
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                      Quemaduras de tarjeta lógica, cargadores o fuentes por descargas eléctricas imprevistas en la red general no atribuibles a mal uso.
                    </p>
                    <div className="pt-2 border-t border-slate-200 dark:border-slate-700 text-[11px] text-slate-500">
                      <strong>Dictamen Técnico:</strong> Reporte de soporte TI acreditando sobretensión.
                    </div>
                  </div>
                </div>
              )}

              {activeGuideTab === 'comparativa' && (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-400 uppercase tracking-wider">
                        <th className="py-3 px-4">Criterio</th>
                        <th className="py-3 px-4 text-indigo-600 dark:text-indigo-400">Póliza de Seguro Patrimonial (Aseguradora)</th>
                        <th className="py-3 px-4 text-blue-600 dark:text-blue-400">Garantía de Fabricante (Lenovo/Dell/HP/Apple)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                      <tr>
                        <td className="py-3.5 px-4 font-bold text-slate-900 dark:text-white">Objetivo</td>
                        <td className="py-3.5 px-4 text-slate-600 dark:text-slate-300">Indemnizar económicamente o reponer el valor monetario del equipo por pérdida total o robo.</td>
                        <td className="py-3.5 px-4 text-slate-600 dark:text-slate-300">Reparar componentes o sustituir refacciones defectuosas para que el equipo continúe funcionando.</td>
                      </tr>
                      <tr>
                        <td className="py-3.5 px-4 font-bold text-slate-900 dark:text-white">¿A quién se reporta?</td>
                        <td className="py-3.5 px-4 text-slate-600 dark:text-slate-300">A la Aseguradora (Seguros Inbursa / AXA / GNP) y Área de Administración / Jurídico FCS.</td>
                        <td className="py-3.5 px-4 text-slate-600 dark:text-slate-300">Al soporte técnico oficial del fabricante vía Service Tag / Serial.</td>
                      </tr>
                      <tr>
                        <td className="py-3.5 px-4 font-bold text-slate-900 dark:text-white">Costo de Deducible</td>
                        <td className="py-3.5 px-4 text-slate-600 dark:text-slate-300">Aplica deducible institucional según contrato de póliza (usualmente 10% a 20% del valor comercial).</td>
                        <td className="py-3.5 px-4 text-slate-600 dark:text-slate-300">Sin costo durante el periodo de vigencia de fábrica (mano de obra y piezas incluidas).</td>
                      </tr>
                      <tr>
                        <td className="py-3.5 px-4 font-bold text-slate-900 dark:text-white">Documentos Clave</td>
                        <td className="py-3.5 px-4 text-slate-600 dark:text-slate-300">Factura de compra, Carta Responsiva firmada, Acta de MP, Identificación del usuario.</td>
                        <td className="py-3.5 px-4 text-slate-600 dark:text-slate-300">Número de Serie, Service Tag y código de error de diagnóstico.</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              )}

              {activeGuideTab === 'siniestros' && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                    <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-2">
                      <div className="flex items-center gap-2 text-indigo-600 dark:text-indigo-400 font-bold text-xs">
                        <span className="h-6 w-6 rounded-full bg-indigo-100 dark:bg-indigo-900 flex items-center justify-center font-black">1</span>
                        Notificación Inmediata
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-300">
                        El colaborador debe notificar a Soporte TI en un plazo máximo de <strong>24 horas</strong> para bloqueo de credenciales y borrado remoto de datos corporativos.
                      </p>
                    </div>

                    <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-2">
                      <div className="flex items-center gap-2 text-indigo-600 dark:text-indigo-400 font-bold text-xs">
                        <span className="h-6 w-6 rounded-full bg-indigo-100 dark:bg-indigo-900 flex items-center justify-center font-black">2</span>
                        Denuncia ante Ministerio Público
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-300">
                        En caso de robo o asalto, acudir al MP o levantar acta digital especificando marca, modelo y número de serie exacto del equipo sustraído.
                      </p>
                    </div>

                    <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-2">
                      <div className="flex items-center gap-2 text-indigo-600 dark:text-indigo-400 font-bold text-xs">
                        <span className="h-6 w-6 rounded-full bg-indigo-100 dark:bg-indigo-900 flex items-center justify-center font-black">3</span>
                        Integración del Expediente
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-300">
                        Se recopila la Factura XML/PDF, Carta Responsiva del usuario, número de póliza vigente y copia certificada de la denuncia ministerial.
                      </p>
                    </div>

                    <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-2">
                      <div className="flex items-center gap-2 text-indigo-600 dark:text-indigo-400 font-bold text-xs">
                        <span className="h-6 w-6 rounded-full bg-indigo-100 dark:bg-indigo-900 flex items-center justify-center font-black">4</span>
                        Resolución e Indemnización
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-300">
                        La aseguradora dictamina el siniestro y emite el pago de indemnización o reposición del equipo tras la deducción pactada.
                      </p>
                    </div>
                  </div>

                  <div className="p-4 rounded-2xl bg-amber-50/80 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/50 flex items-center gap-3 text-xs text-amber-900 dark:text-amber-200">
                    <AlertCircle size={18} className="text-amber-600 shrink-0" />
                    <span>
                      <strong>Importante:</strong> El extravío o descuido simple no se considera robo con violencia ante la mayoría de las pólizas de seguro de acuerdo con las condiciones generales de la aseguradora.
                    </span>
                  </div>
                </div>
              )}

              {activeGuideTab === 'aseguradoras' && (
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div className="p-5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="font-extrabold text-slate-900 dark:text-white text-sm">Seguros Inbursa</span>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-100 text-indigo-700 dark:bg-indigo-900 dark:text-indigo-300">
                        Principal FCS
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-300">
                      Póliza institucional de activos fijos y equipo móvil de Fundación Carlos Slim.
                    </p>
                    <div className="text-xs space-y-1 text-slate-500 pt-2 border-t border-slate-200 dark:border-slate-700">
                      <p><strong>Cabina de Siniestros:</strong> 800-909-0000 / 55-5447-8000</p>
                      <p><strong>Cobertura:</strong> República Mexicana y Extranjero</p>
                    </div>
                  </div>

                  <div className="p-5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="font-extrabold text-slate-900 dark:text-white text-sm">AXA Seguros México</span>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-100 text-blue-700 dark:bg-blue-900 dark:text-blue-300">
                        Patrimonial
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-300">
                      Pólizas de equipo electrónico empresarial y transporte de carga tecnológica.
                    </p>
                    <div className="text-xs space-y-1 text-slate-500 pt-2 border-t border-slate-200 dark:border-slate-700">
                      <p><strong>Atención Telefónica:</strong> 800-900-1292</p>
                      <p><strong>Reporte de Siniestro:</strong> Cabina Nacional 24 Horas</p>
                    </div>
                  </div>

                  <div className="p-5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="font-extrabold text-slate-900 dark:text-white text-sm">GNP Seguros</span>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                        Empresarial
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-300">
                      Seguro de daños a bienes corporativos y equipo móvil de campo.
                    </p>
                    <div className="text-xs space-y-1 text-slate-500 pt-2 border-t border-slate-200 dark:border-slate-700">
                      <p><strong>Línea GNP Línea Directa:</strong> 55-5227-9000</p>
                      <p><strong>Atención:</strong> Lunes a Domingo 24/7</p>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* BARRA DE BÚSQUEDA, FILTROS Y ACCIÓN MASIVA */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 shadow-xs space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          {/* Buscador */}
          <div className="relative flex-1">
            <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
            <input
              type="text"
              placeholder="Buscar por Póliza, Serie, Service Tag, Modelo, Marca, Usuario o Área..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-11 pr-4 py-3 rounded-2xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-sm focus:ring-2 focus:ring-indigo-500 focus:outline-none transition-all dark:text-white"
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
              className="px-3.5 py-3 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 focus:ring-2 focus:ring-indigo-500 focus:outline-none cursor-pointer"
            >
              <option value="todos">Todos los Estados ({equipos.length})</option>
              <option value="vigentes">Pólizas Vigentes ({stats.vigentes + stats.proximos90 + stats.urgentes30})</option>
              <option value="proximo_90">Por Vencer &lt;90d ({stats.proximos90})</option>
              <option value="urgente_30">Urgentes &le;30d ({stats.urgentes30})</option>
              <option value="vencidas">Pólizas Vencidas ({stats.vencidas})</option>
              <option value="sin_poliza">Sin Póliza ({stats.sinPoliza})</option>
              <option value="con_poliza">Con Póliza ({stats.totalConPoliza})</option>
            </select>

            <select
              value={insurerFilter}
              onChange={(e) => setInsurerFilter(e.target.value)}
              className="px-3.5 py-3 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 focus:ring-2 focus:ring-indigo-500 focus:outline-none cursor-pointer"
            >
              <option value="todas">Todas las Aseguradoras</option>
              {uniqueInsurers.map((ins) => (
                <option key={ins} value={ins}>{ins}</option>
              ))}
            </select>

            <select
              value={areaFilter}
              onChange={(e) => setAreaFilter(e.target.value)}
              className="px-3.5 py-3 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 focus:ring-2 focus:ring-indigo-500 focus:outline-none cursor-pointer"
            >
              <option value="todas">Todas las Áreas</option>
              {uniqueAreas.map((a) => (
                <option key={a} value={a}>{a}</option>
              ))}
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

        {/* Resumen del filtro y barra de selección múltiple */}
        <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500 pt-3 border-t border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-3">
            {isAdmin && (
              <button
                type="button"
                onClick={handleToggleSelectAll}
                className="inline-flex items-center gap-1.5 font-bold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
              >
                {selectedEquipoIds.length === filteredEquipos.length && filteredEquipos.length > 0 ? (
                  <CheckSquare size={15} />
                ) : (
                  <Square size={15} />
                )}
                <span>
                  {selectedEquipoIds.length === filteredEquipos.length && filteredEquipos.length > 0 
                    ? 'Deseleccionar todos' 
                    : `Seleccionar todos los visibles (${filteredEquipos.length})`}
                </span>
              </button>
            )}

            <span>
              Mostrando <strong>{filteredEquipos.length}</strong> de <strong>{equipos.length}</strong> equipos registrados.
            </span>
          </div>

          <div className="flex items-center gap-2">
            {selectedEquipoIds.length > 0 && (
              <span className="px-2.5 py-1 rounded-full bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 font-bold text-xs">
                {selectedEquipoIds.length} seleccionados
              </span>
            )}

            {(statusFilter !== 'todos' || insurerFilter !== 'todas' || areaFilter !== 'todas' || searchQuery) && (
              <button
                type="button"
                onClick={() => {
                  setStatusFilter('todos');
                  setInsurerFilter('todas');
                  setAreaFilter('todas');
                  setSearchQuery('');
                }}
                className="text-indigo-600 dark:text-indigo-400 hover:underline font-bold"
              >
                Restablecer Filtros
              </button>
            )}
          </div>
        </div>
      </div>

      {/* CONTENIDO PRINCIPAL: TABLA O TARJETAS */}
      {loading ? (
        <div className="flex flex-col items-center justify-center p-16 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl space-y-4">
          <RefreshCw className="h-10 w-10 animate-spin text-indigo-600" />
          <p className="text-sm font-bold text-slate-600 dark:text-slate-300">Cargando inventario de pólizas y seguros...</p>
        </div>
      ) : filteredEquipos.length === 0 ? (
        <div className="text-center p-16 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl space-y-4">
          <div className="p-4 rounded-full bg-slate-100 dark:bg-slate-800 w-16 h-16 mx-auto flex items-center justify-center text-slate-400">
            <ShieldAlert size={28} />
          </div>
          <h3 className="text-base font-bold text-slate-800 dark:text-white">No se encontraron equipos</h3>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            No hay ningún equipo que coincida con los criterios de búsqueda y filtros seleccionados para pólizas de seguro.
          </p>
        </div>
      ) : viewMode === 'table' ? (
        /* VISTA DE TABLA */
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl overflow-hidden shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50 text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                  {isAdmin && (
                    <th className="py-4 px-4 w-10 text-center">
                      <span className="sr-only">Seleccionar</span>
                    </th>
                  )}
                  <th className="py-4 px-4">Equipo / Hardware</th>
                  <th className="py-4 px-4">Usuario / Área</th>
                  <th className="py-4 px-4">Póliza de Seguro</th>
                  <th className="py-4 px-4">Aseguradora</th>
                  <th className="py-4 px-4">Vigencia y Días</th>
                  <th className="py-4 px-4">Valor Asegurado</th>
                  <th className="py-4 px-4 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60 text-xs">
                {filteredEquipos.map((eq) => {
                  const policyInfo = calculatePolicyInfo(eq);
                  const isSelected = selectedEquipoIds.includes(eq.id);

                  return (
                    <tr 
                      key={eq.id}
                      className={cn(
                        "hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors",
                        isSelected && "bg-indigo-50/40 dark:bg-indigo-950/20"
                      )}
                    >
                      {isAdmin && (
                        <td className="py-4 px-4 text-center">
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => handleToggleSelectEquipo(eq.id)}
                            className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer h-4 w-4"
                          />
                        </td>
                      )}

                      {/* Identificación del Equipo */}
                      <td className="py-4 px-4">
                        <div className="flex items-center gap-3">
                          <div className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 shrink-0">
                            <Laptop size={18} />
                          </div>
                          <div>
                            <div className="font-extrabold text-slate-900 dark:text-white flex items-center gap-1.5">
                              <span>{eq.nombreEquipo || `${eq.marca} ${eq.modelo}`}</span>
                            </div>
                            <div className="flex items-center gap-2 mt-0.5 text-[11px] text-slate-500">
                              <span className="font-mono">{eq.numeroSerie || eq.serviceTag || 'S/N'}</span>
                              <button
                                type="button"
                                onClick={() => handleCopy(eq.numeroSerie || eq.serviceTag || '', eq.id)}
                                className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-300"
                                title="Copiar número de serie"
                              >
                                {copiedId === eq.id ? <Check size={11} className="text-emerald-500" /> : <Copy size={11} />}
                              </button>
                            </div>
                            {/* Enlaces Rápidos entre Secciones */}
                            <div className="pt-1">
                              <DeviceQuickConnections equipo={eq} excludeModule="polizas" />
                            </div>
                          </div>
                        </div>
                      </td>

                      {/* Usuario Asignado */}
                      <td className="py-4 px-4">
                        {eq.usuarioAsignadoNombre ? (
                          <div>
                            <div className="font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                              <User size={13} className="text-slate-400" />
                              <span>{eq.usuarioAsignadoNombre}</span>
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                              {eq.area || 'Sin área asignada'}
                            </div>
                          </div>
                        ) : (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                            Disponible / Stock
                          </span>
                        )}
                      </td>

                      {/* Número de Póliza */}
                      <td className="py-4 px-4">
                        {eq.numeroPoliza ? (
                          <div className="space-y-1">
                            <div className="font-mono font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                              <ShieldAlert size={14} className="text-indigo-600 dark:text-indigo-400 shrink-0" />
                              <span>{eq.numeroPoliza}</span>
                            </div>
                            {eq.historialPolizas && eq.historialPolizas.length > 0 && (
                              <span className="inline-block text-[10px] text-slate-400">
                                {eq.historialPolizas.length} renovaciones
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="text-slate-400 italic text-[11px]">Sin póliza registrada</span>
                        )}
                      </td>

                      {/* Aseguradora */}
                      <td className="py-4 px-4">
                        {eq.aseguradora ? (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200 dark:bg-indigo-950/40 dark:text-indigo-300 dark:border-indigo-800">
                            <Building size={12} />
                            {eq.aseguradora}
                          </span>
                        ) : (
                          <span className="text-slate-400 text-[11px]">—</span>
                        )}
                      </td>

                      {/* Vigencia y Semáforo */}
                      <td className="py-4 px-4">
                        <div className="space-y-1.5">
                          <span className={cn("inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold border", policyInfo.badgeBg)}>
                            {policyInfo.status === 'vigente' && <CheckCircle2 size={11} />}
                            {policyInfo.status === 'proximo_90' && <Clock size={11} />}
                            {policyInfo.status === 'urgente_30' && <AlertTriangle size={11} />}
                            {policyInfo.status === 'vencida' && <XCircle size={11} />}
                            {policyInfo.status === 'sin_poliza' && <Shield size={11} />}
                            <span>{policyInfo.statusLabel}</span>
                          </span>

                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            {eq.vigenciaPolizaFin || eq.fechaVencimientoPoliza ? (
                              <span>Hasta: {formatDate(eq.vigenciaPolizaFin || eq.fechaVencimientoPoliza)}</span>
                            ) : (
                              <span>Fecha fin no capturada</span>
                            )}
                          </div>

                          {/* Mini barra de progreso si tiene fecha */}
                          {policyInfo.hasPolicy && !policyInfo.isExpired && policyInfo.daysRemaining !== 999 && (
                            <div className="w-28 bg-slate-100 dark:bg-slate-800 h-1.5 rounded-full overflow-hidden">
                              <div 
                                className={cn(
                                  "h-full rounded-full transition-all",
                                  policyInfo.status === 'vigente' ? "bg-emerald-500" :
                                  policyInfo.status === 'proximo_90' ? "bg-yellow-500" : "bg-amber-500"
                                )}
                                style={{ width: `${policyInfo.progressPercent}%` }}
                              />
                            </div>
                          )}
                        </div>
                      </td>

                      {/* Valor Asegurado */}
                      <td className="py-4 px-4 font-semibold text-slate-700 dark:text-slate-300">
                        {eq.costo ? (
                          <span>${Number(eq.costo).toLocaleString('es-MX')} MXN</span>
                        ) : (
                          <span className="text-slate-400 text-[11px]">No registrado</span>
                        )}
                      </td>

                      {/* Acciones */}
                      <td className="py-4 px-4 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => setViewingEquipo(eq)}
                            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                            title="Ver expediente de póliza"
                          >
                            <Eye size={15} />
                          </button>

                          {isAdmin && (
                            <button
                              type="button"
                              onClick={() => handleOpenEditModal(eq)}
                              className="p-1.5 rounded-lg text-indigo-600 hover:text-indigo-800 dark:hover:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 transition-colors cursor-pointer"
                              title="Editar / Renovar Póliza"
                            >
                              <Edit3 size={15} />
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
        /* VISTA DE TARJETAS (BENTO GRID) */
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filteredEquipos.map((eq) => {
            const policyInfo = calculatePolicyInfo(eq);
            const isSelected = selectedEquipoIds.includes(eq.id);

            return (
              <div 
                key={eq.id}
                className={cn(
                  "bg-white dark:bg-slate-900 border rounded-3xl p-6 shadow-xs hover:shadow-md transition-all space-y-4 relative flex flex-col justify-between",
                  isSelected 
                    ? "border-indigo-500 ring-2 ring-indigo-500/20 bg-indigo-50/10 dark:bg-indigo-950/20" 
                    : "border-slate-200 dark:border-slate-800"
                )}
              >
                <div className="space-y-4">
                  {/* Encabezado de la tarjeta */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className="p-2.5 rounded-2xl bg-indigo-50 dark:bg-indigo-950 text-indigo-600 dark:text-indigo-400">
                        <ShieldAlert size={20} />
                      </div>
                      <div>
                        <h4 className="font-extrabold text-slate-900 dark:text-white text-sm">
                          {eq.nombreEquipo || `${eq.marca} ${eq.modelo}`}
                        </h4>
                        <p className="text-xs text-slate-400 font-mono mt-0.5">
                          {eq.numeroSerie || eq.serviceTag || 'S/N'}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                      {isAdmin && (
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => handleToggleSelectEquipo(eq.id)}
                          className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer h-4 w-4"
                        />
                      )}
                    </div>
                  </div>

                  {/* Badge de Estatus */}
                  <div>
                    <span className={cn("inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-bold border", policyInfo.badgeBg)}>
                      {policyInfo.status === 'vigente' && <CheckCircle2 size={12} />}
                      {policyInfo.status === 'proximo_90' && <Clock size={12} />}
                      {policyInfo.status === 'urgente_30' && <AlertTriangle size={12} />}
                      {policyInfo.status === 'vencida' && <XCircle size={12} />}
                      {policyInfo.status === 'sin_poliza' && <Shield size={12} />}
                      <span>{policyInfo.statusLabel}</span>
                    </span>
                  </div>

                  {/* Datos de la Póliza */}
                  <div className="bg-slate-50 dark:bg-slate-800/60 rounded-2xl p-4 space-y-2.5 border border-slate-100 dark:border-slate-800 text-xs">
                    <div className="flex justify-between items-center">
                      <span className="text-slate-400 font-medium">No. Póliza:</span>
                      <span className="font-mono font-bold text-slate-900 dark:text-white">
                        {eq.numeroPoliza || 'Sin registrar'}
                      </span>
                    </div>

                    <div className="flex justify-between items-center">
                      <span className="text-slate-400 font-medium">Aseguradora:</span>
                      <span className="font-bold text-indigo-600 dark:text-indigo-400">
                        {eq.aseguradora || 'No especificada'}
                      </span>
                    </div>

                    <div className="flex justify-between items-center">
                      <span className="text-slate-400 font-medium">Vigencia Fin:</span>
                      <span className="font-semibold text-slate-700 dark:text-slate-300">
                        {eq.vigenciaPolizaFin || eq.fechaVencimientoPoliza ? formatDate(eq.vigenciaPolizaFin || eq.fechaVencimientoPoliza) : 'No capturada'}
                      </span>
                    </div>

                    <div className="flex justify-between items-center">
                      <span className="text-slate-400 font-medium">Usuario / Área:</span>
                      <span className="font-semibold text-slate-800 dark:text-slate-200 text-right truncate max-w-[140px]">
                        {eq.usuarioAsignadoNombre || 'Stock disponible'}
                      </span>
                    </div>
                  </div>

                  {/* Enlaces de Conexión entre Secciones */}
                  <div className="pt-1">
                    <DeviceQuickConnections equipo={eq} excludeModule="polizas" />
                  </div>
                </div>

                {/* Acciones de la Tarjeta */}
                <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-600 dark:text-slate-300">
                    {eq.costo ? `$${Number(eq.costo).toLocaleString('es-MX')} MXN` : 'Sin costo registrado'}
                  </span>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setViewingEquipo(eq)}
                      className="px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 text-slate-700 dark:text-slate-200 text-xs font-bold transition-colors cursor-pointer"
                    >
                      Expediente
                    </button>

                    {isAdmin && (
                      <button
                        type="button"
                        onClick={() => handleOpenEditModal(eq)}
                        className="px-3 py-1.5 rounded-xl bg-indigo-50 dark:bg-indigo-950 text-indigo-600 dark:text-indigo-400 hover:bg-indigo-100 text-xs font-bold transition-colors cursor-pointer"
                      >
                        Editar
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* MODAL DE EDICIÓN INDIVIDUAL DE PÓLIZA */}
      {isEditModalOpen && editingEquipo && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 md:p-8 max-w-lg w-full shadow-2xl space-y-6 animate-in fade-in zoom-in-95 duration-200">
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="p-3 rounded-2xl bg-indigo-100 dark:bg-indigo-950 text-indigo-600 dark:text-indigo-400">
                  <ShieldAlert size={22} />
                </div>
                <div>
                  <h3 className="text-lg font-extrabold text-slate-900 dark:text-white">
                    Actualizar Póliza de Seguro
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {editingEquipo.nombreEquipo || `${editingEquipo.marca} ${editingEquipo.modelo}`} · S/N: {editingEquipo.numeroSerie || editingEquipo.serviceTag}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setIsEditModalOpen(false)}
                className="p-1.5 rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <XCircle size={20} />
              </button>
            </div>

            <form onSubmit={handleSavePolicy} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1.5">
                  Aseguradora Institucional
                </label>
                <select
                  value={policyForm.aseguradora}
                  onChange={(e) => setPolicyForm({ ...policyForm, aseguradora: e.target.value })}
                  className="w-full px-4 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm font-semibold focus:ring-2 focus:ring-indigo-500 focus:outline-none dark:text-white"
                >
                  <option value="Seguros Inbursa">Seguros Inbursa (Principal FCS)</option>
                  <option value="AXA Seguros México">AXA Seguros México</option>
                  <option value="GNP Seguros">GNP Seguros</option>
                  <option value="Mapfre México">Mapfre México</option>
                  <option value="MetLife">MetLife</option>
                  <option value="Seguros Monterrey New York Life">Seguros Monterrey</option>
                  <option value="Otra Aseguradora">Otra Aseguradora</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1.5">
                  Número de Póliza / Endoso
                </label>
                <input
                  type="text"
                  placeholder="Ej. POL-INB-2026-88910"
                  value={policyForm.numeroPoliza}
                  onChange={(e) => setPolicyForm({ ...policyForm, numeroPoliza: e.target.value })}
                  required
                  className="w-full px-4 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm font-mono focus:ring-2 focus:ring-indigo-500 focus:outline-none dark:text-white"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1.5">
                    Vigencia Inicio
                  </label>
                  <input
                    type="date"
                    value={policyForm.vigenciaPolizaInicio}
                    onChange={(e) => setPolicyForm({ ...policyForm, vigenciaPolizaInicio: e.target.value })}
                    className="w-full px-4 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm focus:ring-2 focus:ring-indigo-500 focus:outline-none dark:text-white"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1.5">
                    Vigencia Fin
                  </label>
                  <input
                    type="date"
                    value={policyForm.vigenciaPolizaFin}
                    onChange={(e) => setPolicyForm({ ...policyForm, vigenciaPolizaFin: e.target.value })}
                    required
                    className="w-full px-4 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm focus:ring-2 focus:ring-indigo-500 focus:outline-none dark:text-white"
                  />
                </div>
              </div>

              <div className="p-3.5 rounded-2xl bg-indigo-50/70 dark:bg-indigo-950/40 border border-indigo-100 dark:border-indigo-900/40 text-xs text-indigo-900 dark:text-indigo-200 space-y-1">
                <p className="font-bold">Historial de Pólizas:</p>
                <p className="text-[11px] leading-relaxed">
                  Al actualizar estos datos, la póliza anterior se archivará automáticamente en el historial cronológico del equipo sin perder la trazabilidad de coberturas pasadas.
                </p>
              </div>

              <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsEditModalOpen(false)}
                  disabled={savingPolicy}
                  className="px-5 py-2.5 rounded-xl text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                >
                  Cancelar
                </button>

                <button
                  type="submit"
                  disabled={savingPolicy}
                  className="px-5 py-2.5 rounded-xl text-xs font-bold bg-indigo-600 hover:bg-indigo-500 text-white shadow-md transition-all disabled:opacity-50 flex items-center gap-2"
                >
                  {savingPolicy && <RefreshCw size={14} className="animate-spin" />}
                  <span>{savingPolicy ? 'Guardando...' : 'Guardar Póliza'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL DE ASIGNACIÓN MASIVA DE PÓLIZA */}
      {isBulkModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 md:p-8 max-w-lg w-full shadow-2xl space-y-6 animate-in fade-in zoom-in-95 duration-200">
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="p-3 rounded-2xl bg-indigo-100 dark:bg-indigo-950 text-indigo-600 dark:text-indigo-400">
                  <ShieldCheck size={22} />
                </div>
                <div>
                  <h3 className="text-lg font-extrabold text-slate-900 dark:text-white">
                    Asignación Masiva de Póliza
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Se aplicará la misma póliza a <strong>{selectedEquipoIds.length}</strong> equipos seleccionados.
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setIsBulkModalOpen(false)}
                className="p-1.5 rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <XCircle size={20} />
              </button>
            </div>

            <form onSubmit={handleSaveBulkPolicy} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1.5">
                  Aseguradora Institucional
                </label>
                <select
                  value={bulkPolicyForm.aseguradora}
                  onChange={(e) => setBulkPolicyForm({ ...bulkPolicyForm, aseguradora: e.target.value })}
                  className="w-full px-4 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm font-semibold focus:ring-2 focus:ring-indigo-500 focus:outline-none dark:text-white"
                >
                  <option value="Seguros Inbursa">Seguros Inbursa (Póliza Colectiva FCS)</option>
                  <option value="AXA Seguros México">AXA Seguros México</option>
                  <option value="GNP Seguros">GNP Seguros</option>
                  <option value="Mapfre México">Mapfre México</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1.5">
                  Número de Póliza Maestra
                </label>
                <input
                  type="text"
                  placeholder="Ej. POL-INBURSA-FCS-2026"
                  value={bulkPolicyForm.numeroPoliza}
                  onChange={(e) => setBulkPolicyForm({ ...bulkPolicyForm, numeroPoliza: e.target.value })}
                  required
                  className="w-full px-4 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm font-mono focus:ring-2 focus:ring-indigo-500 focus:outline-none dark:text-white"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1.5">
                    Vigencia Inicio
                  </label>
                  <input
                    type="date"
                    value={bulkPolicyForm.vigenciaPolizaInicio}
                    onChange={(e) => setBulkPolicyForm({ ...bulkPolicyForm, vigenciaPolizaInicio: e.target.value })}
                    className="w-full px-4 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm focus:ring-2 focus:ring-indigo-500 focus:outline-none dark:text-white"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1.5">
                    Vigencia Fin
                  </label>
                  <input
                    type="date"
                    value={bulkPolicyForm.vigenciaPolizaFin}
                    onChange={(e) => setBulkPolicyForm({ ...bulkPolicyForm, vigenciaPolizaFin: e.target.value })}
                    required
                    className="w-full px-4 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm focus:ring-2 focus:ring-indigo-500 focus:outline-none dark:text-white"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsBulkModalOpen(false)}
                  disabled={savingBulkPolicy}
                  className="px-5 py-2.5 rounded-xl text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                >
                  Cancelar
                </button>

                <button
                  type="submit"
                  disabled={savingBulkPolicy}
                  className="px-5 py-2.5 rounded-xl text-xs font-bold bg-indigo-600 hover:bg-indigo-500 text-white shadow-md transition-all disabled:opacity-50 flex items-center gap-2"
                >
                  {savingBulkPolicy && <RefreshCw size={14} className="animate-spin" />}
                  <span>{savingBulkPolicy ? 'Aplicando a Lote...' : `Aplicar a ${selectedEquipoIds.length} Equipos`}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL DE DETALLE / EXPEDIENTE DE PÓLIZA */}
      {viewingEquipo && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 md:p-8 max-w-2xl w-full shadow-2xl space-y-6 animate-in fade-in zoom-in-95 duration-200 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-4 border-b border-slate-100 dark:border-slate-800 pb-4">
              <div className="flex items-center gap-3.5">
                <div className="p-3 rounded-2xl bg-indigo-100 dark:bg-indigo-950 text-indigo-600 dark:text-indigo-400">
                  <ShieldAlert size={24} />
                </div>
                <div>
                  <h3 className="text-xl font-extrabold text-slate-900 dark:text-white">
                    Expediente de Póliza Patrimonial
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {viewingEquipo.nombreEquipo || `${viewingEquipo.marca} ${viewingEquipo.modelo}`} · S/N: {viewingEquipo.numeroSerie || viewingEquipo.serviceTag}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setViewingEquipo(null)}
                className="p-1.5 rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <XCircle size={20} />
              </button>
            </div>

            {/* Ficha técnica del activo y seguro */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800 space-y-2 text-xs">
                <p className="font-bold text-slate-900 dark:text-white text-sm">Datos del Activo</p>
                <div className="flex justify-between"><span className="text-slate-400">Marca/Modelo:</span> <span className="font-semibold">{viewingEquipo.marca} {viewingEquipo.modelo}</span></div>
                <div className="flex justify-between"><span className="text-slate-400">Serie:</span> <span className="font-mono">{viewingEquipo.numeroSerie || 'N/A'}</span></div>
                <div className="flex justify-between"><span className="text-slate-400">Service Tag:</span> <span className="font-mono">{viewingEquipo.serviceTag || 'N/A'}</span></div>
                <div className="flex justify-between"><span className="text-slate-400">Usuario Asignado:</span> <span className="font-semibold">{viewingEquipo.usuarioAsignadoNombre || 'Sin asignar'}</span></div>
                <div className="flex justify-between"><span className="text-slate-400">Área:</span> <span className="font-semibold">{viewingEquipo.area || 'N/A'}</span></div>
                <div className="flex justify-between"><span className="text-slate-400">Valor Factura:</span> <span className="font-bold text-emerald-600">${Number(viewingEquipo.costo || 0).toLocaleString('es-MX')} MXN</span></div>
              </div>

              <div className="p-4 rounded-2xl bg-indigo-50/50 dark:bg-indigo-950/30 border border-indigo-100 dark:border-indigo-900/50 space-y-2 text-xs">
                <p className="font-bold text-indigo-900 dark:text-indigo-200 text-sm">Datos de la Póliza Actual</p>
                <div className="flex justify-between"><span className="text-indigo-400">Aseguradora:</span> <span className="font-bold text-indigo-700 dark:text-indigo-300">{viewingEquipo.aseguradora || 'No registrada'}</span></div>
                <div className="flex justify-between"><span className="text-indigo-400">No. Póliza:</span> <span className="font-mono font-bold">{viewingEquipo.numeroPoliza || 'Sin póliza'}</span></div>
                <div className="flex justify-between"><span className="text-indigo-400">Vigencia Inicio:</span> <span>{formatDate(viewingEquipo.vigenciaPolizaInicio)}</span></div>
                <div className="flex justify-between"><span className="text-indigo-400">Vigencia Fin:</span> <span className="font-bold">{formatDate(viewingEquipo.vigenciaPolizaFin || viewingEquipo.fechaVencimientoPoliza)}</span></div>
                <div className="flex justify-between"><span className="text-indigo-400">Días Restantes:</span> <span className="font-bold text-indigo-600">{calculatePolicyInfo(viewingEquipo).daysRemaining} días</span></div>
              </div>
            </div>

            {/* Historial de Pólizas Previas */}
            <div className="space-y-3">
              <h4 className="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-2">
                <Clock size={16} className="text-indigo-600" />
                <span>Historial de Renovaciones y Pólizas Anteriores</span>
              </h4>

              {viewingEquipo.historialPolizas && viewingEquipo.historialPolizas.length > 0 ? (
                <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden text-xs">
                  {viewingEquipo.historialPolizas.map((hp, idx) => (
                    <div key={hp.id || idx} className="p-3.5 bg-slate-50/50 dark:bg-slate-800/40 flex items-center justify-between">
                      <div>
                        <div className="font-mono font-bold text-slate-800 dark:text-slate-200">
                          {hp.numeroPoliza} · {hp.aseguradora}
                        </div>
                        <div className="text-[11px] text-slate-400 mt-0.5">
                          Vigencia: {formatDate(hp.vigenciaPolizaInicio)} al {formatDate(hp.vigenciaPolizaFin)}
                        </div>
                      </div>
                      <span className="text-[10px] font-semibold text-slate-400">Archivada</span>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/40 text-center text-xs text-slate-400 border border-slate-100 dark:border-slate-800">
                  No existen pólizas anteriores registradas para este equipo.
                </div>
              )}
              {/* Acceso Rápido a Otros Módulos del Ecosistema */}
              <DeviceQuickConnections 
                equipo={viewingEquipo} 
                variant="banner" 
                excludeModule="polizas" 
              />
            </div>

            <div className="flex justify-end pt-4 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setViewingEquipo(null)}
                className="px-5 py-2.5 rounded-xl text-xs font-bold bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 text-slate-700 dark:text-slate-200 transition-colors"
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

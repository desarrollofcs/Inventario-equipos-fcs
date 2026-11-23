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
import { PageHeader, Panel, PanelTitle, Segmented, Chip, ProgressBar, EmptyState, btnPrimary, btnSecondary, btnSmall, iconBtn, inputBase, thClass, tdClass, toneText, type Tone } from '../components/ui';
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
  const [isGuideOpen, setIsGuideOpen] = useState(false);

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

  // Tarjetas por aseguradora (las 2 con más equipos) más la de equipos sin póliza
  const [visibleCount, setVisibleCount] = useState(15);
  useEffect(() => setVisibleCount(15), [statusFilter, insurerFilter, areaFilter, searchQuery]);
  const formatMoney = (n: number) => n.toLocaleString('es-MX', { style: 'currency', currency: 'MXN', maximumFractionDigits: 0 });
  const insurerCards = useMemo(() => {
    const groups: Record<string, Equipo[]> = {};
    equipos.forEach((e) => {
      const info = calculatePolicyInfo(e);
      if (!info.hasPolicy || !e.aseguradora) return;
      (groups[e.aseguradora] = groups[e.aseguradora] || []).push(e);
    });
    const mode = (vals: string[]) => {
      const c: Record<string, number> = {};
      vals.filter(Boolean).forEach((v) => (c[v] = (c[v] || 0) + 1));
      return Object.entries(c).sort((a, b) => b[1] - a[1])[0]?.[0] || '';
    };
    const cards = Object.entries(groups)
      .sort((a, b) => b[1].length - a[1].length)
      .slice(0, 2)
      .map(([name, list]) => {
        const fin = mode(list.map((e) => e.vigenciaPolizaFin || e.fechaVencimientoPoliza || ''));
        const ref = list.find((e) => (e.vigenciaPolizaFin || e.fechaVencimientoPoliza) === fin);
        const inicio = ref?.vigenciaPolizaInicio || '';
        const days = fin ? getDaysRemaining(fin) : 9999;
        let elapsed = 0;
        if (inicio && fin) {
          const s0 = new Date(inicio).getTime();
          const s1 = new Date(fin).getTime();
          if (s1 > s0) elapsed = Math.round(Math.min(Math.max(((Date.now() - s0) / (s1 - s0)) * 100, 0), 100));
        }
        const numeros = Array.from(new Set(list.map((e) => e.numeroPoliza).filter(Boolean)));
        return {
          key: name,
          name,
          isSin: false,
          subtitle: numeros.length === 0 ? 'Sin número de póliza' : numeros.length === 1 ? `Póliza ${numeros[0]}` : `Póliza ${numeros[0]} y ${numeros.length - 1} más`,
          count: list.length,
          value: list.reduce((sum, e) => sum + (Number(e.costo) || 0), 0),
          inicio,
          fin,
          days,
          elapsed,
          status: days < 0 ? 'Vencida' : days <= 90 ? 'Renovar pronto' : 'Vigente'
        };
      });
    return [
      ...cards,
      { key: '__sin', name: 'Sin póliza', isSin: true, subtitle: 'Equipos por incluir', count: stats.sinPoliza, value: 0, inicio: '', fin: '', days: 0, elapsed: 0, status: `${stats.sinPoliza} equipos` }
    ];
  }, [equipos, stats.sinPoliza]);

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
    <div className="space-y-6 pb-16">
      <PageHeader
        title="Pólizas de seguro"
        subtitle={`${stats.totalVigentesTotal} de ${stats.total} equipos están asegurados`}
        actions={
          <>
            <button type="button" onClick={fetchEquipos} disabled={refreshing} className={btnSecondary}>
              <RefreshCw size={16} className={cn(refreshing && 'animate-spin')} />
              Actualizar
            </button>
            <button type="button" onClick={handleExportPolicyReport} className={btnSecondary}>
              <Download size={16} />
              Exportar a Excel
            </button>
            {isAdmin && (
              <button
                type="button"
                onClick={() => {
                  if (selectedEquipoIds.length === 0) {
                    alert('Selecciona en la tabla los equipos a los que quieres asignar la póliza.');
                    return;
                  }
                  setIsBulkModalOpen(true);
                }}
                className={btnPrimary}
              >
                <Plus size={16} />
                {selectedEquipoIds.length > 0 ? `Asignar póliza a ${selectedEquipoIds.length}` : 'Asignar póliza'}
              </button>
            )}
          </>
        }
      />

      {/* Tarjetas por aseguradora: también filtran la tabla */}
      <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
        {insurerCards.map((card) => {
          const active = card.isSin ? statusFilter === 'sin_poliza' : insurerFilter === card.name;
          const tone: Tone = card.isSin ? 'gray' : card.days < 0 ? 'red' : card.days <= 90 ? 'amber' : 'green';
          return (
            <button
              key={card.key}
              type="button"
              aria-pressed={active}
              onClick={() => {
                if (card.isSin) {
                  setInsurerFilter('todas');
                  setStatusFilter(active ? 'todos' : 'sin_poliza');
                } else {
                  setStatusFilter('todos');
                  setInsurerFilter(active ? 'todas' : card.name);
                }
              }}
              className={cn(
                'flex flex-col gap-5 rounded-3xl border p-6 text-left transition-colors cursor-pointer',
                active
                  ? 'border-fcs-navy bg-fcs-navy text-white shadow-xl dark:border-blue-500 dark:bg-blue-950'
                  : 'border-slate-200/80 bg-white text-slate-900 shadow-sm hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900 dark:text-white dark:hover:border-slate-700'
              )}
            >
              <span className="flex items-start justify-between gap-3">
                <span className="flex min-w-0 flex-col">
                  <span className="text-[22px] leading-tight font-bold text-display">{card.name}</span>
                  <span className={cn('text-[13px]', active ? 'text-blue-200' : 'text-slate-500 dark:text-slate-400')}>{card.subtitle}</span>
                </span>
                {active ? (
                  <span className="inline-flex min-h-[26px] shrink-0 items-center rounded-full bg-white/15 px-2.5 text-xs font-semibold text-white">{card.status}</span>
                ) : (
                  <Chip tone={tone} className="shrink-0">{card.status}</Chip>
                )}
              </span>
              <span className="flex flex-wrap gap-x-6 gap-y-2">
                <span className="flex flex-col">
                  <span className={cn('text-[13px]', active ? 'text-blue-200' : 'text-slate-500 dark:text-slate-400')}>Equipos</span>
                  <span className="text-[26px] leading-tight font-bold tabular-nums text-display">{card.count}</span>
                </span>
                <span className="flex flex-col">
                  <span className={cn('text-[13px]', active ? 'text-blue-200' : 'text-slate-500 dark:text-slate-400')}>Valor asegurado</span>
                  <span className="text-[26px] leading-tight font-bold tabular-nums text-display">{card.isSin ? 'Sin cobertura' : formatMoney(card.value)}</span>
                </span>
              </span>
              {!card.isSin && (
                <span className="flex flex-col gap-2">
                  <span className={cn('block h-2 w-full overflow-hidden rounded-full', active ? 'bg-white/15' : 'bg-slate-100 dark:bg-slate-800')}>
                    <span
                      className={cn('block h-full rounded-full', tone === 'amber' ? 'bg-amber-500' : tone === 'red' ? 'bg-red-500' : active ? 'bg-blue-300' : 'bg-blue-600 dark:bg-blue-500')}
                      style={{ width: `${card.elapsed}%` }}
                    />
                  </span>
                  <span className={cn('flex justify-between gap-3 text-[13px]', active ? 'text-blue-200' : 'text-slate-500 dark:text-slate-400')}>
                    <span>{card.inicio ? formatDate(card.inicio) : 'Sin inicio'}</span>
                    <span className="text-right">{card.fin ? `${formatDate(card.fin)}${card.days < 0 ? ', vencida' : card.days === 1 ? ', queda 1 día' : `, quedan ${card.days} días`}` : 'Sin fin registrado'}</span>
                  </span>
                </span>
              )}
              {card.isSin && (
                <span className={cn('text-[13px]', active ? 'text-blue-200' : 'text-slate-500 dark:text-slate-400')}>
                  Selecciónalos en la tabla y usa Asignar póliza.
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Tabla de equipos */}
      <Panel aria-labelledby="tabla-polizas" className="overflow-hidden">
        <div className="flex flex-col gap-4 p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <PanelTitle id="tabla-polizas">
              {insurerFilter !== 'todas' ? `Equipos asegurados con ${insurerFilter}` : statusFilter === 'sin_poliza' ? 'Equipos sin póliza' : 'Equipos y su póliza'}
            </PanelTitle>
            <Segmented
              label="Filtrar por vigencia"
              size="sm"
              value={statusFilter}
              onChange={setStatusFilter}
              options={[
                { value: 'todos', label: 'Todas', count: stats.total },
                { value: 'urgente_30', label: 'Por vencer', count: stats.urgentes30 },
                { value: 'proximo_90', label: 'En 90 días', count: stats.proximos90 },
                { value: 'vigentes', label: 'Vigentes', count: stats.totalVigentesTotal },
                { value: 'vencidas', label: 'Vencidas', count: stats.vencidas },
                { value: 'sin_poliza', label: 'Sin póliza', count: stats.sinPoliza },
              ]}
            />
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative min-w-[240px] flex-1">
              <Search size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                aria-label="Buscar pólizas"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Buscar por serie, modelo, usuario, póliza o aseguradora"
                className={cn(inputBase, 'w-full pl-10 pr-4')}
              />
            </div>
            <label className="flex h-11 items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 text-[13px] text-slate-500 dark:text-slate-400">
              Aseguradora
              <select value={insurerFilter} onChange={(e) => setInsurerFilter(e.target.value)} className="bg-transparent text-sm font-semibold text-slate-900 dark:text-white outline-none cursor-pointer">
                <option value="todas">Todas</option>
                {uniqueInsurers.map((i) => <option key={i} value={i}>{i}</option>)}
              </select>
            </label>
            <label className="flex h-11 items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 text-[13px] text-slate-500 dark:text-slate-400">
              Área
              <select value={areaFilter} onChange={(e) => setAreaFilter(e.target.value)} className="bg-transparent text-sm font-semibold text-slate-900 dark:text-white outline-none cursor-pointer">
                <option value="todas">Todas</option>
                {uniqueAreas.map((a) => <option key={a} value={a}>{a}</option>)}
              </select>
            </label>
          </div>
          {isAdmin && selectedEquipoIds.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-blue-50 dark:bg-blue-950/50 px-4 py-3 text-sm text-blue-900 dark:text-blue-200">
              <span><strong>{selectedEquipoIds.length}</strong> equipos seleccionados</span>
              <span className="flex gap-2">
                <button type="button" onClick={() => setSelectedEquipoIds([])} className={btnSmall}>Quitar selección</button>
                <button type="button" onClick={() => setIsBulkModalOpen(true)} className={cn(btnSmall, 'border-0 bg-fcs-navy text-white hover:bg-blue-800 dark:bg-blue-600')}>Asignar póliza</button>
              </span>
            </div>
          )}
        </div>

        {loading ? (
          <div className="flex items-center justify-center gap-3 border-t border-slate-100 dark:border-slate-800 py-14 text-sm text-slate-500">
            <RefreshCw size={18} className="animate-spin text-blue-600" />
            Cargando pólizas
          </div>
        ) : filteredEquipos.length === 0 ? (
          <div className="border-t border-slate-100 dark:border-slate-800">
            <EmptyState title="No hay equipos con este filtro" icon={<ShieldAlert size={22} />}>
              Cambia la pestaña, la aseguradora o borra la búsqueda.
            </EmptyState>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[920px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-y border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-850/60">
                  {isAdmin && (
                    <th scope="col" className={cn(thClass, 'w-12 pl-6')}>
                      <input
                        type="checkbox"
                        aria-label="Seleccionar todos los equipos visibles"
                        checked={selectedEquipoIds.length === filteredEquipos.length && filteredEquipos.length > 0}
                        onChange={handleToggleSelectAll}
                        className="h-4 w-4 cursor-pointer accent-fcs-navy"
                      />
                    </th>
                  )}
                  <th scope="col" className={cn(thClass, !isAdmin && 'pl-6')}>Equipo</th>
                  <th scope="col" className={thClass}>Usuario / área</th>
                  <th scope="col" className={thClass}>Póliza</th>
                  <th scope="col" className={cn(thClass, 'text-right')}>Valor asegurado</th>
                  <th scope="col" className={cn(thClass, 'w-[240px]')}>Vigencia</th>
                  <th scope="col" className={cn(thClass, 'relative pr-6')}><span className="sr-only">Acciones</span></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredEquipos.slice(0, visibleCount).map((eq) => {
                  const info = calculatePolicyInfo(eq);
                  const fin = eq.vigenciaPolizaFin || eq.fechaVencimientoPoliza;
                  const tone: Tone =
                    !info.hasPolicy ? 'gray' :
                    info.isExpired ? 'red' :
                    info.status === 'urgente_30' || info.status === 'proximo_90' ? 'amber' : 'green';
                  const restante =
                    !info.hasPolicy ? 'Sin póliza' :
                    !fin ? 'Sin fecha fin' :
                    info.isExpired ? `Venció hace ${Math.abs(info.daysRemaining)} d` :
                    info.daysRemaining === 1 ? 'Queda 1 día' : `Quedan ${info.daysRemaining} días`;
                  const selected = selectedEquipoIds.includes(eq.id);
                  return (
                    <tr key={eq.id} className={cn('transition-colors', selected ? 'bg-blue-50/70 dark:bg-blue-950/30' : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/30')}>
                      {isAdmin && (
                        <td className={cn(tdClass, 'pl-6')}>
                          <input
                            type="checkbox"
                            aria-label={`Seleccionar ${eq.marca || ''} ${eq.modelo || ''}`}
                            checked={selected}
                            onChange={() => handleToggleSelectEquipo(eq.id)}
                            className="h-4 w-4 cursor-pointer accent-fcs-navy"
                          />
                        </td>
                      )}
                      <td className={cn(tdClass, !isAdmin && 'pl-6')}>
                        <button type="button" onClick={() => setViewingEquipo(eq)} className="group flex flex-col text-left cursor-pointer">
                          <span className="font-semibold text-slate-900 dark:text-white group-hover:text-blue-700 dark:group-hover:text-blue-300">
                            {[eq.marca, eq.modelo].filter(Boolean).join(' ') || eq.nombreEquipo || 'Equipo sin nombre'}
                          </span>
                          <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">{eq.serviceTag || eq.numeroSerie || 'Sin serie'}</span>
                        </button>
                      </td>
                      <td className={tdClass}>
                        <span className="flex flex-col">
                          <span className={eq.usuarioAsignadoNombre ? 'text-slate-700 dark:text-slate-200' : 'text-slate-500 dark:text-slate-400'}>{eq.usuarioAsignadoNombre || 'Sin asignar'}</span>
                          {eq.area && <span className="text-xs text-slate-500 dark:text-slate-400">{eq.area}</span>}
                        </span>
                      </td>
                      <td className={tdClass}>
                        {info.hasPolicy ? (
                          <span className="flex flex-col">
                            <span className="font-semibold text-slate-800 dark:text-slate-200">{eq.aseguradora || 'Aseguradora sin registrar'}</span>
                            <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">{eq.numeroPoliza ? `Póliza ${eq.numeroPoliza}` : 'Sin número'}</span>
                          </span>
                        ) : (
                          <Chip tone="gray">Sin póliza</Chip>
                        )}
                      </td>
                      <td className={cn(tdClass, 'text-right font-bold tabular-nums text-slate-900 dark:text-white whitespace-nowrap')}>
                        {info.hasPolicy && eq.costo ? formatMoney(Number(eq.costo)) : <span className="font-normal text-slate-500 dark:text-slate-400">{info.hasPolicy ? 'Sin valor' : 'Sin cobertura'}</span>}
                      </td>
                      <td className={tdClass}>
                        <div className="flex flex-col gap-1.5">
                          <span className="flex items-baseline justify-between gap-3">
                            <span className={cn('text-[13px] font-semibold whitespace-nowrap', toneText[tone])}>{restante}</span>
                            {fin && <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">{formatDate(fin)}</span>}
                          </span>
                          {info.hasPolicy && fin && <ProgressBar value={info.isExpired ? 100 : 100 - info.progressPercent} tone={tone} />}
                        </div>
                      </td>
                      <td className={cn(tdClass, 'pr-6')}>
                        <div className="flex items-center justify-end gap-1">
                          <button type="button" onClick={() => setViewingEquipo(eq)} className={iconBtn} aria-label="Ver expediente de póliza" title="Ver expediente">
                            <Eye size={16} />
                          </button>
                          {isAdmin && (
                            <button type="button" onClick={() => handleOpenEditModal(eq)} className={btnSmall}>
                              {info.hasPolicy ? (info.isExpired || tone === 'amber' ? 'Renovar' : 'Editar') : 'Asignar'}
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
              <span>Mostrando {Math.min(visibleCount, filteredEquipos.length)} de {filteredEquipos.length}</span>
              {visibleCount < filteredEquipos.length && (
                <button type="button" onClick={() => setVisibleCount((n) => n + 15)} className={btnSmall}>Mostrar 15 más</button>
              )}
            </div>
          </div>
        )}
      </Panel>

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

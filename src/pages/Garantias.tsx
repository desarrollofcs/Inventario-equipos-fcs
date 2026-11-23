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
import { PageHeader, Panel, PanelTitle, Segmented, Stat, ProgressBar, EmptyState, btnSecondary, btnSmall, iconBtn, inputBase, thClass, tdClass, toneText, type Tone } from '../components/ui';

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
  const [isGuideOpen, setIsGuideOpen] = useState(false);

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

  // Orden por urgencia: lo que vence antes arriba; sin registro al final
  const [visibleCount, setVisibleCount] = useState(15);
  useEffect(() => setVisibleCount(15), [statusFilter, brandFilter, typeFilter, searchQuery]);
  const sortedEquipos = useMemo(() => {
    return [...filteredEquipos].sort((a, b) => {
      const ia = calculateWarrantyInfo(a);
      const ib = calculateWarrantyInfo(b);
      if (ia.hasWarranty !== ib.hasWarranty) return ia.hasWarranty ? -1 : 1;
      if (ia.isExpired !== ib.isExpired) return ia.isExpired ? 1 : -1;
      return ia.isExpired ? ib.daysRemaining - ia.daysRemaining : ia.daysRemaining - ib.daysRemaining;
    });
  }, [filteredEquipos]);

  // Calendario de vencimientos: próximos 12 meses a partir del mes actual
  const calendario = useMemo(() => {
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const months = Array.from({ length: 12 }, (_, i) => {
      const d = new Date(now.getFullYear(), now.getMonth() + i, 1);
      const label = d.toLocaleDateString('es-MX', { month: 'short' }).replace('.', '');
      return {
        key: `${d.getFullYear()}-${d.getMonth()}`,
        label: label.charAt(0).toUpperCase() + label.slice(1),
        year: d.getFullYear(),
        showYear: i === 0 || d.getMonth() === 0,
        count: 0
      };
    });
    equipos.forEach((e) => {
      if (!e.fechaVencimientoGarantia) return;
      const d = new Date(e.fechaVencimientoGarantia);
      if (isNaN(d.getTime()) || d < today) return;
      const idx = (d.getFullYear() - now.getFullYear()) * 12 + (d.getMonth() - now.getMonth());
      if (idx >= 0 && idx < 12) months[idx].count++;
    });
    return months;
  }, [equipos]);
  const calendarioMax = Math.max(1, ...calendario.map((m) => m.count));

  const listTitle: string = ({
    todos: 'Todas las garantías',
    urgente_30: 'Vencen en los próximos 30 días',
    proximo_90: 'Vencen en 31 a 90 días',
    vigentes: 'Garantías vigentes',
    vencidas: 'Garantías vencidas',
    sin_garantia: 'Equipos sin garantía registrada',
    con_poliza: 'Equipos con póliza'
  } as Record<string, string>)[statusFilter] || 'Garantías';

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
    <div className="space-y-6 pb-16">
      <PageHeader
        title="Garantías"
        subtitle={`Garantías de fabricante de los ${stats.total} equipos`}
        actions={
          <>
            <button type="button" onClick={fetchEquipos} disabled={refreshing} className={btnSecondary}>
              <RefreshCw size={16} className={cn(refreshing && 'animate-spin')} />
              Actualizar
            </button>
            <button type="button" onClick={handleExportWarrantyReport} className={btnSecondary}>
              <Download size={16} />
              Exportar a Excel
            </button>
          </>
        }
      />

      {/* Calendario de vencimientos */}
      <Panel aria-labelledby="calendario-garantias" className="p-6 sm:p-7">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-start lg:justify-between">
          <div>
            <PanelTitle id="calendario-garantias" className="text-[22px]">Vencimientos de los próximos 12 meses</PanelTitle>
            <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400">
              Cada columna es un mes; la altura es el número de garantías que terminan en él.
            </p>
          </div>
          <dl className="flex flex-wrap gap-x-8 gap-y-4">
            <Stat label="Vigentes" value={stats.totalVigentesTotal} tone="green" />
            <Stat label="Por vencer en 30 días" value={stats.urgentes30} tone="amber" />
            <Stat label="Vencidas" value={stats.vencidas} tone="red" />
            <Stat label="Sin registro" value={stats.sinGarantia} tone="gray" />
          </dl>
        </div>

        <div
          role="img"
          aria-label={`Vencimientos por mes: ${calendario.map((m) => `${m.label} ${m.count}`).join(', ')}`}
          className="mt-8 grid grid-cols-12 items-end gap-1.5 sm:gap-2.5"
        >
          {calendario.map((m, i) => {
            const current = i === 0;
            const height = m.count === 0 ? 4 : Math.max(8, Math.round((m.count / calendarioMax) * 150));
            return (
              <div key={m.key} className="flex flex-col items-stretch gap-2">
                <span
                  className={cn(
                    'text-center leading-none font-bold tabular-nums text-display',
                    m.count >= calendarioMax * 0.7 && m.count > 0 ? 'text-[22px]' : 'text-base',
                    m.count === 0 ? 'text-slate-300 dark:text-slate-600' : current ? 'text-amber-700 dark:text-amber-400' : 'text-slate-900 dark:text-white'
                  )}
                >
                  {m.count}
                </span>
                <div className="flex h-[150px] flex-col justify-end">
                  <div
                    className={cn(
                      'w-full rounded-t-[10px] rounded-b-[4px]',
                      m.count === 0 ? 'bg-slate-100 dark:bg-slate-800' : current ? 'bg-amber-500' : 'bg-blue-600 dark:bg-blue-500'
                    )}
                    style={{ height }}
                  />
                </div>
                <span
                  className={cn(
                    'border-t-2 pt-2 text-center text-xs',
                    current
                      ? 'border-amber-500 font-bold text-amber-700 dark:text-amber-400'
                      : 'border-slate-200 dark:border-slate-800 font-medium text-slate-500 dark:text-slate-400'
                  )}
                >
                  {m.label}
                  {m.showYear && <span className="block text-[10px] font-medium">{m.year}</span>}
                </span>
              </div>
            );
          })}
        </div>
      </Panel>

      {/* Lista de garantías */}
      <Panel aria-labelledby="lista-garantias" className="overflow-hidden">
        <div className="flex flex-col gap-4 p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <PanelTitle id="lista-garantias">{listTitle}</PanelTitle>
            <Segmented
              label="Filtrar garantías"
              size="sm"
              value={statusFilter}
              onChange={setStatusFilter}
              options={[
                { value: 'todos', label: 'Todas', count: stats.total },
                { value: 'urgente_30', label: 'Por vencer', count: stats.urgentes30 },
                { value: 'proximo_90', label: 'En 90 días', count: stats.proximos90 },
                { value: 'vigentes', label: 'Vigentes', count: stats.totalVigentesTotal },
                { value: 'vencidas', label: 'Vencidas', count: stats.vencidas },
                { value: 'sin_garantia', label: 'Sin registro', count: stats.sinGarantia },
              ]}
            />
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative min-w-[240px] flex-1">
              <Search size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                aria-label="Buscar garantías"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Buscar por serie, modelo, usuario, póliza o proveedor"
                className={cn(inputBase, 'w-full pl-10 pr-4')}
              />
            </div>
            <label className="flex h-11 items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 text-[13px] text-slate-500 dark:text-slate-400">
              Marca
              <select
                value={brandFilter}
                onChange={(e) => setBrandFilter(e.target.value)}
                className="bg-transparent text-sm font-semibold text-slate-900 dark:text-white outline-none cursor-pointer"
              >
                <option value="todas">Todas</option>
                {uniqueBrands.map((b) => (
                  <option key={b} value={b}>{b}</option>
                ))}
              </select>
            </label>
            <label className="flex h-11 items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 text-[13px] text-slate-500 dark:text-slate-400">
              Cobertura
              <select
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value)}
                className="bg-transparent text-sm font-semibold text-slate-900 dark:text-white outline-none cursor-pointer"
              >
                <option value="todos">Todas</option>
                <option value="Premier Support">Premier Support</option>
                <option value="On-Site">On-Site</option>
                <option value="Estándar">Estándar</option>
              </select>
            </label>
          </div>
        </div>

        {loading ? (
          <div className="flex items-center justify-center gap-3 border-t border-slate-100 dark:border-slate-800 py-14 text-sm text-slate-500">
            <RefreshCw size={18} className="animate-spin text-blue-600" />
            Cargando garantías
          </div>
        ) : filteredEquipos.length === 0 ? (
          <div className="border-t border-slate-100 dark:border-slate-800">
            <EmptyState title="No hay equipos con este filtro" icon={<ShieldAlert size={22} />}>
              Cambia la pestaña o borra la búsqueda para ver más equipos.
            </EmptyState>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[880px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-y border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-850/60">
                  <th scope="col" className={cn(thClass, 'pl-6')}>Equipo</th>
                  <th scope="col" className={thClass}>Usuario</th>
                  <th scope="col" className={thClass}>Cobertura</th>
                  <th scope="col" className={thClass}>Vence</th>
                  <th scope="col" className={cn(thClass, 'w-[230px]')}>Tiempo restante</th>
                  <th scope="col" className={cn(thClass, 'relative pr-6')}><span className="sr-only">Acciones</span></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {sortedEquipos.slice(0, visibleCount).map((e) => {
                  const info = calculateWarrantyInfo(e);
                  const serial = e.numeroSerie || e.serviceTag || 'Sin serie';
                  const tone: Tone =
                    info.status === 'vencida' ? 'red' :
                    info.status === 'urgente_30' ? 'amber' :
                    info.status === 'sin_garantia' ? 'gray' : 'green';
                  const remainingText =
                    !info.hasWarranty ? 'Sin dato' :
                    info.daysRemaining < 0 ? `Hace ${Math.abs(info.daysRemaining)} d` :
                    info.daysRemaining === 0 ? 'Vence hoy' :
                    info.daysRemaining === 1 ? '1 día' :
                    `${info.daysRemaining} días`;
                  return (
                    <tr key={e.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors">
                      <td className={cn(tdClass, 'pl-6')}>
                        <button
                          type="button"
                          onClick={() => setViewingEquipo(e)}
                          className="flex flex-col text-left cursor-pointer group"
                        >
                          <span className="font-semibold text-slate-900 dark:text-white group-hover:text-blue-700 dark:group-hover:text-blue-300">
                            {[e.marca, e.modelo].filter(Boolean).join(' ') || e.nombreEquipo || 'Equipo sin nombre'}
                          </span>
                          <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">{serial}</span>
                        </button>
                      </td>
                      <td className={tdClass}>
                        <span className="flex flex-col">
                          <span className={e.usuarioAsignadoNombre ? 'text-slate-700 dark:text-slate-200' : 'text-slate-500 dark:text-slate-400'}>
                            {e.usuarioAsignadoNombre || 'Sin asignar'}
                          </span>
                          {e.area && <span className="text-xs text-slate-500 dark:text-slate-400">{e.area}</span>}
                        </span>
                      </td>
                      <td className={tdClass}>
                        <span className="flex flex-col">
                          <span className="font-semibold text-slate-800 dark:text-slate-200">{e.tipoGarantia || 'Sin registro'}</span>
                          <span className="text-xs text-slate-500 dark:text-slate-400">{e.proveedorGarantia || e.marca || 'Sin proveedor'}</span>
                        </span>
                      </td>
                      <td className={cn(tdClass, 'whitespace-nowrap text-slate-700 dark:text-slate-300 tabular-nums')}>
                        {e.fechaVencimientoGarantia ? formatDate(e.fechaVencimientoGarantia) : 'Sin fecha'}
                      </td>
                      <td className={tdClass}>
                        <div className="flex items-center gap-3">
                          <span className={cn('w-[76px] shrink-0 font-bold tabular-nums whitespace-nowrap', toneText[tone])}>{remainingText}</span>
                          <ProgressBar value={info.isExpired ? 100 : info.progressPercent} tone={tone} />
                        </div>
                      </td>
                      <td className={cn(tdClass, 'pr-6')}>
                        <div className="flex items-center justify-end gap-1">
                          <a
                            href={getWarrantyLookupUrl(e.marca, e.numeroSerie || e.serviceTag)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className={iconBtn}
                            aria-label={`Consultar garantía en el portal de ${e.marca || 'fabricante'}`}
                            title={`Consultar en ${e.marca || 'el portal del fabricante'}`}
                          >
                            <ExternalLink size={16} />
                          </a>
                          <button type="button" onClick={() => setViewingEquipo(e)} className={iconBtn} aria-label="Ver expediente" title="Ver expediente">
                            <Eye size={16} />
                          </button>
                          {isSupport && (
                            <button type="button" onClick={() => handleOpenEditModal(e)} className={btnSmall}>
                              {info.status === 'vencida' || info.status === 'urgente_30' ? 'Renovar' : 'Editar'}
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
              <span>Mostrando {Math.min(visibleCount, sortedEquipos.length)} de {sortedEquipos.length}</span>
              {visibleCount < sortedEquipos.length && (
                <button type="button" onClick={() => setVisibleCount((n) => n + 15)} className={btnSmall}>
                  Mostrar 15 más
                </button>
              )}
            </div>
          </div>
        )}
      </Panel>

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

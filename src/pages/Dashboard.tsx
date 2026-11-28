import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { 
  collection, 
  onSnapshot, 
  query, 
  where 
} from 'firebase/firestore';
import { db } from '../lib/firebase';
import { apiFetch } from '../services/apiClient';
import { 
  Monitor, 
  AlertTriangle, 
  Users, 
  Clock,
  ShieldCheck,
  TrendingUp,
  Search,
  Filter,
  FileSpreadsheet,
  Download,
  Sparkles,
  Loader2,
  X,
  Brain,
  Bot,
  ChevronRight,
  ArrowRight,
  LayoutDashboard,
} from 'lucide-react';
import { ActivityDashboard } from '../components/ActivityDashboard';
import { Equipo, Usuario, Alerta } from '../types';
import { cn, formatDate, getStatusColor } from '../lib/utils';
import { buildEquipoFullExportData, createAndDownloadXlsx } from '../lib/exportUtils';
import { syncAlerts } from '../lib/alerts';
import { useAuth } from '../context/AuthContext';
import { 
  filterEquiposByScope, 
  filterAlertasByScope, 
  filterTicketsByScope, 
  canUserExport 
} from '../lib/permissions';
import { motion, AnimatePresence, useReducedMotion } from 'motion/react';
import * as XLSX from 'xlsx';
import Markdown from 'react-markdown';
import { jsPDF } from 'jspdf';
import html2canvas from 'html2canvas';
import { PieChart, Pie, Cell, Tooltip as RechartsTooltip, ResponsiveContainer } from 'recharts';

interface DistributionListProps {
  data: { name: string; value: number; color?: string }[];
}

/** Barras horizontales ordenadas de mayor a menor; "Otros" siempre en gris. */
function DistributionList({ data }: DistributionListProps) {
  const items = [...data].filter(d => d.value > 0).sort((a, b) => b.value - a.value);
  const total = items.reduce((sum, d) => sum + d.value, 0);
  const max = Math.max(1, ...items.map(d => d.value));

  if (total === 0) {
    return <p className="py-6 text-sm text-slate-500 dark:text-slate-400">Aún no hay equipos registrados.</p>;
  }

  return (
    <ul className="space-y-4">
      {items.map(item => {
        const pct = Math.round((item.value / total) * 100);
        const isOther = item.name.toLowerCase() === 'otros';
        return (
          <li key={item.name}>
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span className="font-medium text-slate-700 dark:text-slate-300 truncate">{item.name}</span>
              <span className="shrink-0 tabular-nums font-semibold text-slate-900 dark:text-white">
                {item.value}
                <span className="ml-1.5 text-xs font-normal text-slate-450 dark:text-slate-500">{pct}%</span>
              </span>
            </div>
            <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
              <div
                className={cn("h-full rounded-full", isOther ? "bg-slate-300 dark:bg-slate-600" : "bg-blue-600 dark:bg-blue-500")}
                style={{ width: `${(item.value / max) * 100}%` }}
              />
            </div>
          </li>
        );
      })}
    </ul>
  );
}

const getEquipmentType = (e: Equipo): string => {
  const model = (e.modelo || '').toLowerCase();
  const name = (e.nombreEquipo || '').toLowerCase();
  const os = (e.sistemaOperativo || '').toLowerCase();
  
  if (
    model.includes('laptop') || 
    name.includes('laptop') || 
    os.includes('laptop') || 
    model.includes('thinkpad') || 
    model.includes('latitude') || 
    model.includes('elitebook') || 
    model.includes('book') || 
    model.includes('macbook')
  ) {
    return 'Laptop';
  }
  if (
    model.includes('desktop') || 
    name.includes('desktop') || 
    model.includes('all in one') || 
    model.includes('aio') || 
    model.includes('optiplex') || 
    model.includes('elitedesk') || 
    model.includes('thinkcentre') || 
    model.includes('imac') || 
    model.includes('prodesk') || 
    model.includes('workstation')
  ) {
    return 'Desktop';
  }
  if (
    model.includes('server') || 
    name.includes('server') || 
    model.includes('servidor') || 
    name.includes('servidor') || 
    model.includes('poweredge') || 
    model.includes('proliant')
  ) {
    return 'Servidor';
  }
  if (
    model.includes('impresora') || 
    name.includes('impresora') || 
    model.includes('printer') || 
    name.includes('printer') || 
    model.includes('laserjet') || 
    model.includes('deskjet') || 
    model.includes('ecotank') || 
    model.includes('epson') || 
    model.includes('hp laser')
  ) {
    return 'Impresora';
  }
  if (
    model.includes('switch') || 
    model.includes('router') || 
    name.includes('switch') || 
    name.includes('router') || 
    model.includes('cisco') || 
    model.includes('ubiquiti') || 
    model.includes('fortinet') || 
    model.includes('catalyst')
  ) {
    return 'Redes / Comunicaciones';
  }
  
  return 'Otros';
};

interface RechartsCustomTooltipProps {
  active?: boolean;
  payload?: any[];
}

function RechartsCustomTooltip({ active, payload }: RechartsCustomTooltipProps) {
  if (active && payload && payload.length) {
    const data = payload[0].payload;
    return (
      <div className="bg-slate-900 dark:bg-slate-950 text-white px-3 py-2 rounded-xl text-xs font-sans shadow-lg border border-slate-800 flex flex-col gap-1">
        <span className="font-extrabold">{data.name}</span>
        <div className="flex items-center gap-2">
          <span className="h-2 w-2 rounded-full" style={{ backgroundColor: data.color }} />
          <span className="font-medium text-slate-300">Cantidad: <strong className="text-white">{data.value}</strong></span>
        </div>
      </div>
    );
  }
  return null;
}

export default function Dashboard() {
  const { isSupport, isAdmin, userData, user, canExport } = useAuth();
  const navigate = useNavigate();
  const reduceMotion = useReducedMotion();
  const [rawEquipos, setRawEquipos] = useState<Equipo[]>([]);
  const [usuarios, setUsuarios] = useState<Usuario[]>([]);
  const [rawAlertas, setRawAlertas] = useState<Alerta[]>([]);
  const [rawTickets, setRawTickets] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [filterEstado, setFilterEstado] = useState('Todos');
  const [dashboardView, setDashboardView] = useState<'general' | 'actividad'>('general');

  // Strict scope filtering for non-admin users
  const equipos = React.useMemo(() => {
    return filterEquiposByScope(userData, rawEquipos, user?.email);
  }, [userData, rawEquipos, user?.email]);

  const alertas = React.useMemo(() => {
    const storedResolved = (() => {
      try {
        const s = localStorage.getItem('alerts_resolved_local_ids');
        return s ? (JSON.parse(s) as string[]) : [];
      } catch {
        return [];
      }
    })();
    return filterAlertasByScope(userData, rawAlertas, equipos, user?.email)
      .filter(a => a.estado === 'Activa' && !storedResolved.includes(a.id));
  }, [userData, rawAlertas, equipos, user?.email]);

  const tickets = React.useMemo(() => {
    return filterTicketsByScope(userData, rawTickets, equipos, user?.email);
  }, [userData, rawTickets, equipos, user?.email]);

  const now = new Date();
  const thirtyDaysFromNow = new Date();
  thirtyDaysFromNow.setDate(now.getDate() + 30);

  const expiringGarantiasCount = equipos.filter(e => {
    if (!e.fechaVencimientoGarantia) return false;
    const exp = new Date(e.fechaVencimientoGarantia);
    return exp >= now && exp <= thirtyDaysFromNow;
  }).length;

  const pendingTicketsCount = tickets.filter(t => 
    t.estado?.toLowerCase() === 'abierto' || 
    t.estado?.toLowerCase() === 'pendiente' || 
    t.estado?.toLowerCase() === 'en proceso' ||
    t.estado?.toLowerCase() === 'asignado'
  ).length;

  const pendingMantenimientosCount = tickets.filter(t => 
    (t.tipo?.toLowerCase().includes('mantenimiento') || t.tipo?.toLowerCase().includes('preventivo')) &&
    (t.estado?.toLowerCase() === 'abierto' || t.estado?.toLowerCase() === 'pendiente' || t.estado?.toLowerCase() === 'en proceso')
  ).length;

  const unassignedCount = equipos.filter(e => 
    e.estado === 'Disponible' && (!e.usuarioAsignadoNombre || e.usuarioAsignadoNombre.trim() === '' || e.usuarioAsignadoNombre.toLowerCase() === 'no asignado')
  ).length;

  // AI Interpretation States
  const [isInterpretModalOpen, setIsInterpretModalOpen] = useState(false);
  const [aiResult, setAiResult] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [pdfDownloading, setPdfDownloading] = useState(false);

  const downloadReportPDF = async () => {
    const element = document.getElementById('ai-report-pdf-capture');
    if (!element) {
      alert("No hay contenido de reporte para exportar.");
      return;
    }
    
    setPdfDownloading(true);
    try {
      // Guardar el estilo original
      const originalStyle = element.style.cssText;
      
      // Ajustar temporalmente para captura perfecta sin alterar la UI visible del usuario
      element.style.position = 'relative';
      element.style.left = '0';
      element.style.top = '0';
      element.style.width = '750px';
      element.style.visibility = 'visible';

      const canvas = await html2canvas(element, {
        scale: 2, // Calidad de impresión excelente (2x)
        useCORS: true,
        logging: false,
        backgroundColor: '#ffffff',
        windowWidth: 750
      });

      // Restaurar estilos originales inmediatamente
      element.style.cssText = originalStyle;

      const imgData = canvas.toDataURL('image/png');
      const pdf = new jsPDF({
        orientation: 'portrait',
        unit: 'mm',
        format: 'a4',
      });
      
      const imgWidth = 210; // Ancho A4
      const pageHeight = 295; // Alto útil A4
      const imgHeight = (canvas.height * imgWidth) / canvas.width;
      let heightLeft = imgHeight;
      let position = 0;

      // Primera página
      pdf.addImage(imgData, 'PNG', 0, position, imgWidth, imgHeight, undefined, 'FAST');
      heightLeft -= pageHeight;

      // Páginas adicionales si el reporte es largo
      while (heightLeft > 0) {
        position = heightLeft - imgHeight;
        pdf.addPage();
        pdf.addImage(imgData, 'PNG', 0, position, imgWidth, imgHeight, undefined, 'FAST');
        heightLeft -= pageHeight;
      }

      const dateStr = new Date().toISOString().split('T')[0];
      pdf.save(`Reporte_IA_Equipos_TI_FCS_${dateStr}.pdf`);
    } catch (error: any) {
      console.error("Error generating PDF:", error);
      alert("Error al generar el PDF: " + (error.message || error));
    } finally {
      setPdfDownloading(false);
    }
  };

  useEffect(() => {
    // Sincronizar alertas de garantías y pólizas de forma silenciosa al abrir el dashboard
    if (isSupport) {
      syncAlerts(false).catch(err => console.error("Error al sincronizar alertas en segundo plano:", err));
    }

    const qEquipos = collection(db, 'equipos');
    const qUsuarios = collection(db, 'usuarios');
    const qAlertas = collection(db, 'alertas');
    const qTickets = collection(db, 'tickets');

    const unsubEquipos = onSnapshot(qEquipos, (snap) => {
      setRawEquipos(snap.docs.map(doc => ({ id: doc.id, ...doc.data() } as Equipo)));
      setLoading(false);
    });

    const unsubUsuarios = onSnapshot(qUsuarios, (snap) => {
      setUsuarios(snap.docs.map(doc => ({ id: doc.id, ...doc.data() } as Usuario)));
    });

    const unsubAlertas = onSnapshot(qAlertas, (snap) => {
      setRawAlertas(snap.docs.map(doc => ({ id: doc.id, ...doc.data() } as Alerta)));
    });

    const unsubTickets = onSnapshot(qTickets, (snap) => {
      setRawTickets(snap.docs.map(doc => ({ id: doc.id, ...doc.data() })));
    });

    return () => {
      unsubEquipos();
      unsubUsuarios();
      unsubAlertas();
      unsubTickets();
    };
  }, [isSupport]);



  const filteredEquipos = equipos.filter(e => {
    const matchesSearch = 
      e.serviceTag?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      e.marca?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      e.modelo?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      e.usuarioAsignadoNombre?.toLowerCase().includes(searchTerm.toLowerCase());
    
    let matchesFilter = true;
    if (filterEstado === 'Todos') {
      matchesFilter = true;
    } else if (filterEstado === 'Asignados') {
      matchesFilter = !!e.usuarioAsignadoNombre;
    } else if (filterEstado === 'ConAlertas') {
      const equipIdsWithAlerts = alertas.map(a => a.equipoId);
      matchesFilter = equipIdsWithAlerts.includes(e.id);
    } else if (filterEstado === 'GarantiaOK') {
      matchesFilter = !!(e.fechaVencimientoGarantia && new Date(e.fechaVencimientoGarantia) > new Date());
    } else if (filterEstado === 'GarantiasVencer') {
      matchesFilter = !!(e.fechaVencimientoGarantia && new Date(e.fechaVencimientoGarantia) >= now && new Date(e.fechaVencimientoGarantia) <= thirtyDaysFromNow);
    } else if (filterEstado === 'TicketsPendientes') {
      const ticketEquipIds = tickets.filter(t => 
        (t.estado?.toLowerCase() === 'abierto' || t.estado?.toLowerCase() === 'pendiente' || t.estado?.toLowerCase() === 'en proceso') && t.equipoId
      ).map(t => t.equipoId);
      matchesFilter = ticketEquipIds.includes(e.id) || e.estado === 'En reparación';
    } else if (filterEstado === 'AlertasCriticas') {
      const criticalEquips = alertas.filter(a => a.nivelAlerta === 'Alta').map(a => a.equipoId);
      matchesFilter = criticalEquips.includes(e.id);
    } else {
      matchesFilter = e.estado === filterEstado;
    }
    
    return matchesSearch && matchesFilter;
  });

  const exportToExcel = () => {
    if (!canUserExport(userData, user?.email)) {
      alert("No cuentas con permisos para exportar datos del inventario.");
      return;
    }
    const dataToExport = equipos.map(buildEquipoFullExportData);
    const date = new Date().toISOString().split('T')[0];
    createAndDownloadXlsx(dataToExport, "Inventario Dashboard", `inventario-dashboard-${date}`);
  };

  const handleAiInterpretation = async () => {
    setIsInterpretModalOpen(true);
    setAiLoading(true);
    setAiError(null);
    setAiResult('');
    
    try {
      // Simplify data to reduce token payload and prevent circular structures
      const simplifiedEquipos = equipos.map(e => ({
        marca: e.marca || '',
        modelo: e.modelo || '',
        estado: e.estado || '',
        fechaCompra: e.fechaCompra || e.fechaFactura || '',
        fechaVencimientoGarantia: e.fechaVencimientoGarantia || '',
        fechaVencimientoPoliza: e.fechaVencimientoPoliza || e.vigenciaPolizaFin || '',
        costo: e.costo || 0,
        moneda: e.moneda || 'MXN',
        area: e.area || '',
        usuarioAsignadoNombre: e.usuarioAsignadoNombre || ''
      }));

      const simplifiedTickets = tickets.map(t => ({
        folio: t.folio || '',
        tipo: t.tipo || '',
        descripcion: t.descripcion || '',
        fechaTicket: t.fechaTicket || ''
      }));

      const response = await apiFetch('/api/dashboard/ai-interpret', {
        method: 'POST',
        body: JSON.stringify({
          equipos: simplifiedEquipos,
          tickets: simplifiedTickets
        })
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.message || 'Error al conectar con la API de IA');
      }

      const data = await response.json();
      setAiResult(data.interpretation);
    } catch (err: any) {
      console.error("AI analysis error:", err);
      setAiError(err.message || 'Ocurrió un error al generar la interpretación.');
    } finally {
      setAiLoading(false);
    }
  };

  if (loading) return <div className="flex h-full items-center justify-center">Cargando dashboard...</div>;

  const totalEstado = equipos.length;
  const enUsoCount = equipos.filter(e => e.estado === 'En uso').length;
  const enReparacionCount = equipos.filter(e => e.estado === 'En reparación').length;
  const dadoDeBajaCount = equipos.filter(e => e.estado === 'Dado de baja').length;
  const disponibleCount = equipos.filter(e => e.estado === 'Disponible').length;

  const estadoData = [
    { name: 'En uso', value: enUsoCount, color: '#3b82f6' },
    { name: 'En reparación', value: enReparacionCount, color: '#f59e0b' },
    { name: 'Dado de baja', value: dadoDeBajaCount, color: '#ef4444' },
    { name: 'Disponible', value: disponibleCount, color: '#10b981' }
  ];

  const lenovoCount = equipos.filter(e => e.marca?.toLowerCase() === 'lenovo').length;
  const hpCount = equipos.filter(e => e.marca?.toLowerCase() === 'hp').length;
  const dellCount = equipos.filter(e => e.marca?.toLowerCase() === 'dell').length;
  const otrosCount = equipos.filter(e => !['lenovo', 'hp', 'dell'].includes(e.marca?.toLowerCase() || '')).length;

  const marcaData = [
    { name: 'Lenovo', value: lenovoCount, color: '#3b82f6' },
    { name: 'HP', value: hpCount, color: '#10b981' },
    { name: 'Dell', value: dellCount, color: '#6366f1' },
    { name: 'Otros', value: otrosCount, color: '#94a3b8' }
  ];

  const estadoSegments = [
    { key: 'En uso', label: 'En uso', value: enUsoCount, color: 'bg-blue-600 dark:bg-blue-500' },
    { key: 'Disponible', label: 'Disponibles', value: disponibleCount, color: 'bg-emerald-500' },
    { key: 'En reparación', label: 'En reparación', value: enReparacionCount, color: 'bg-amber-500' },
    { key: 'Dado de baja', label: 'Dados de baja', value: dadoDeBajaCount, color: 'bg-slate-350 dark:bg-slate-600' }
  ];

  const filtroLabels: Record<string, string> = {
    'Asignados': 'Asignados',
    'ConAlertas': 'Con alertas',
    'GarantiaOK': 'Garantía vigente',
    'GarantiasVencer': 'Garantías por vencer',
    'TicketsPendientes': 'Tickets pendientes',
    'AlertasCriticas': 'Alertas críticas'
  };
  const filtroLabel = filtroLabels[filterEstado] || filterEstado;

  const atencionItems = [
    {
      label: 'Garantías por vencer',
      hint: 'Próximos 30 días',
      value: expiringGarantiasCount,
      icon: <ShieldCheck size={18} />,
      tone: 'bg-amber-50 text-amber-600 dark:bg-amber-950/40 dark:text-amber-400',
      onClick: () => setFilterEstado('GarantiasVencer')
    },
    {
      label: 'Tickets pendientes',
      hint: 'Abiertos o en proceso',
      value: pendingTicketsCount,
      icon: <AlertTriangle size={18} />,
      tone: 'bg-red-50 text-red-600 dark:bg-red-950/40 dark:text-red-400',
      onClick: () => setFilterEstado('TicketsPendientes')
    },
    {
      label: 'Mantenimientos pendientes',
      hint: 'Revisión pendiente',
      value: pendingMantenimientosCount,
      icon: <Clock size={18} />,
      tone: 'bg-blue-50 text-blue-600 dark:bg-blue-950/40 dark:text-blue-400',
      onClick: () => navigate('/alertas')
    },
    {
      label: 'Equipos sin usuario',
      hint: 'Asignación requerida',
      value: unassignedCount,
      icon: <Users size={18} />,
      tone: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
      onClick: () => navigate('/alertas')
    }
  ];

  // Recharts Data Calculations
  const typeCounts: Record<string, number> = {};
  equipos.forEach(e => {
    const t = getEquipmentType(e);
    typeCounts[t] = (typeCounts[t] || 0) + 1;
  });

  const typeColors: Record<string, string> = {
    'Laptop': '#3b82f6',              // blue-500
    'Desktop': '#10b981',             // emerald-500
    'Servidor': '#8b5cf6',            // violet-500
    'Impresora': '#f59e0b',            // amber-500
    'Redes / Comunicaciones': '#f43f5e', // rose-500
    'Otros': '#64748b'                // slate-500
  };

  const rechartsTypeData = Object.entries(typeCounts).map(([name, value]) => ({
    name,
    value,
    color: typeColors[name] || '#64748b'
  })).sort((a, b) => b.value - a.value);

  let activeWarrantiesCount = 0;
  let expiringWarrantiesCountForChart = 0;
  let expiredWarrantiesCount = 0;
  let noWarrantyCount = 0;

  equipos.forEach(e => {
    if (!e.fechaVencimientoGarantia) {
      noWarrantyCount++;
    } else {
      const expDate = new Date(e.fechaVencimientoGarantia);
      if (expDate < now) {
        expiredWarrantiesCount++;
      } else if (expDate <= thirtyDaysFromNow) {
        expiringWarrantiesCountForChart++;
      } else {
        activeWarrantiesCount++;
      }
    }
  });

  const rechartsWarrantyData = [
    { name: 'Vigente', value: activeWarrantiesCount, color: '#10b981' }, // emerald-500
    { name: 'Por Vencer (30d)', value: expiringWarrantiesCountForChart, color: '#f59e0b' }, // amber-500
    { name: 'Vencida', value: expiredWarrantiesCount, color: '#ef4444' }, // red-500
    { name: 'Sin Registro', value: noWarrantyCount, color: '#64748b' } // slate-500
  ].filter(item => item.value > 0);

  const typeTotal = rechartsTypeData.reduce((sum, item) => sum + item.value, 0);
  const warrantyTotal = rechartsWarrantyData.reduce((sum, item) => sum + item.value, 0);

  return (
    <div className="space-y-8 pb-12">
      {/* Encabezado */}
      <div className="flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
        <div>
          <h2 className="text-[34px] leading-none font-bold text-slate-900 dark:text-white">Dashboard</h2>
          <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">Resumen general de tu inventario de TI.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button 
            onClick={handleAiInterpretation}
            className="inline-flex items-center gap-2 rounded-xl bg-fcs-navy hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 text-white px-4 py-2.5 text-sm font-semibold shadow-md transition-colors cursor-pointer"
          >
            <Sparkles size={16} />
            Interpretación con IA
          </button>
          <button 
            onClick={exportToExcel}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-2.5 text-sm font-semibold text-slate-700 dark:text-slate-300 shadow-xs hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <FileSpreadsheet size={16} />
            Exportar Excel
          </button>
        </div>
      </div>

      {/* Selector de vista */}
      <div role="tablist" aria-label="Vista del dashboard" className="inline-flex rounded-xl border border-slate-200/70 dark:border-slate-800 bg-slate-200/50 dark:bg-slate-900 p-1">
        <button
          role="tab"
          aria-selected={dashboardView === 'general'}
          onClick={() => setDashboardView('general')}
          className={cn(
            "inline-flex items-center gap-2 rounded-lg px-4 py-1.5 text-[13px] font-semibold transition-colors cursor-pointer",
            dashboardView === 'general'
              ? "bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm"
              : "text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200"
          )}
        >
          <LayoutDashboard size={15} />
          Vista general
        </button>
        <button
          role="tab"
          aria-selected={dashboardView === 'actividad'}
          onClick={() => setDashboardView('actividad')}
          className={cn(
            "inline-flex items-center gap-2 rounded-lg px-4 py-1.5 text-[13px] font-semibold transition-colors cursor-pointer",
            dashboardView === 'actividad'
              ? "bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm"
              : "text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200"
          )}
        >
          <TrendingUp size={15} />
          Actividad
        </button>
      </div>

      {dashboardView === 'actividad' ? (
        <ActivityDashboard equipos={equipos} />
      ) : (
        <>
          <div className="grid gap-6 lg:grid-cols-3">
            {/* Inventario total: cifra principal y composición por estado */}
            <section aria-labelledby="inventario-total" className="lg:col-span-2 flex flex-col rounded-3xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8 shadow-sm">
              <div className="mb-9 flex flex-wrap items-start justify-between gap-4">
                <div>
                  <h3 id="inventario-total" className="text-sm font-semibold text-slate-500 dark:text-slate-400">Inventario total</h3>
                  <button
                    onClick={() => setFilterEstado('Todos')}
                    className="mt-3 flex items-baseline gap-3 text-left cursor-pointer"
                    title="Ver todos los equipos"
                  >
                    <span
                      className="text-[72px] sm:text-[92px] leading-[0.8] font-bold text-fcs-navy dark:text-white tabular-nums"
                      style={{ fontStretch: '75%', letterSpacing: '-0.035em' }}
                    >
                      {equipos.length.toLocaleString('es-MX')}
                    </span>
                    <span className="text-lg font-medium text-slate-500 dark:text-slate-400">equipos</span>
                  </button>
                </div>
                {filterEstado !== 'Todos' && (
                  <button
                    onClick={() => setFilterEstado('Todos')}
                    className="inline-flex items-center gap-1.5 rounded-full border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/50 px-3 py-1.5 text-xs font-semibold text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900/60 transition-colors cursor-pointer"
                  >
                    Filtrando: {filtroLabel}
                    <X size={13} />
                  </button>
                )}
              </div>

              {/* Barra de composición */}
              <motion.div
                initial={reduceMotion ? false : { scaleX: 0 }}
                animate={{ scaleX: 1 }}
                transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }}
                style={{ transformOrigin: 'left' }}
                className="mt-auto flex h-4 w-full gap-1 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800"
              >
                {estadoSegments.filter(s => s.value > 0).map(s => (
                  <button
                    key={s.key}
                    onClick={() => setFilterEstado(filterEstado === s.key ? 'Todos' : s.key)}
                    aria-label={`${s.label}: ${s.value}`}
                    title={`${s.label}: ${s.value}`}
                    className={cn(
                      "h-full min-w-2 rounded-full transition-opacity cursor-pointer",
                      s.color,
                      filterEstado !== 'Todos' && filterEstado !== s.key && "opacity-25"
                    )}
                    style={{ flexGrow: s.value, flexBasis: 0 }}
                  />
                ))}
              </motion.div>

              <div className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-4">
                {estadoSegments.map(s => {
                  const pct = equipos.length > 0 ? Math.round((s.value / equipos.length) * 100) : 0;
                  const active = filterEstado === s.key;
                  return (
                    <button
                      key={s.key}
                      onClick={() => setFilterEstado(active ? 'Todos' : s.key)}
                      aria-pressed={active}
                      className={cn(
                        "rounded-2xl border p-3.5 text-left transition-colors cursor-pointer",
                        active
                          ? "border-blue-200 bg-blue-50 dark:border-blue-800 dark:bg-blue-950/40"
                          : "border-transparent hover:bg-slate-50 dark:hover:bg-slate-800/60"
                      )}
                    >
                      <span className="flex items-center gap-2 text-[13px] font-medium text-slate-600 dark:text-slate-400">
                        <span className={cn("h-2.5 w-2.5 rounded-full", s.color)} />
                        {s.label}
                      </span>
                      <span className="mt-1.5 flex items-baseline gap-1.5">
                        <span className="text-[28px] leading-none font-bold text-slate-900 dark:text-white tabular-nums" style={{ fontStretch: '80%' }}>{s.value}</span>
                        <span className="text-xs font-medium text-slate-450 dark:text-slate-500">{pct}%</span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Requiere atención */}
            <section aria-labelledby="requiere-atencion" className="rounded-3xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm flex flex-col">
              <div className="flex items-center justify-between">
                <h3 id="requiere-atencion" className="text-base font-bold text-slate-900 dark:text-white">Requiere atención</h3>
                <button onClick={() => navigate('/alertas')} className="text-[13px] font-semibold text-blue-600 dark:text-blue-400 hover:text-blue-800 dark:hover:text-blue-300 cursor-pointer">
                  Ver alertas
                </button>
              </div>
              <ul className="mt-3 flex-1 divide-y divide-slate-100 dark:divide-slate-800">
                {atencionItems.map(item => (
                  <li key={item.label}>
                    <button onClick={item.onClick} className="group flex w-full items-center gap-3.5 py-3.5 text-left cursor-pointer">
                      <span className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-xl", item.tone)}>
                        {item.icon}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-semibold text-slate-800 dark:text-slate-200">{item.label}</span>
                        <span className="block text-xs text-slate-450 dark:text-slate-500">{item.hint}</span>
                      </span>
                      <span
                        className={cn("text-2xl font-bold tabular-nums", item.value > 0 ? "text-slate-900 dark:text-white" : "text-slate-300 dark:text-slate-600")}
                        style={{ fontStretch: '80%' }}
                      >
                        {item.value}
                      </span>
                      <ChevronRight size={16} className="text-slate-300 dark:text-slate-600 transition-transform group-hover:translate-x-0.5 group-hover:text-slate-500" />
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          </div>

          {/* Distribución */}
          <div className="grid gap-6 md:grid-cols-2">
            <section aria-labelledby="por-marca" className="rounded-3xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm">
              <h3 id="por-marca" className="text-base font-bold text-slate-900 dark:text-white">Equipos por marca</h3>
              <div className="mt-5">
                <DistributionList data={marcaData} />
              </div>
            </section>
            <section aria-labelledby="por-tipo" className="rounded-3xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm">
              <h3 id="por-tipo" className="text-base font-bold text-slate-900 dark:text-white">Equipos por tipo</h3>
              <div className="mt-5">
                <DistributionList data={rechartsTypeData} />
              </div>
            </section>
          </div>

          {/* Equipos recientes */}
          <section aria-labelledby="equipos-recientes" className="rounded-3xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm overflow-hidden flex flex-col">
            <div className="p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
              <h3 id="equipos-recientes" className="text-base font-bold text-slate-900 dark:text-white">Equipos recientes</h3>
              <div className="flex flex-wrap items-center gap-2.5">
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
                  <input 
                    type="text" 
                    aria-label="Filtrar por marca o modelo"
                    placeholder="Filtrar por marca o modelo"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 dark:text-white pl-9 pr-4 py-2 text-[13px] placeholder:text-slate-400 focus:border-blue-400 focus:ring-4 focus:ring-blue-500/15 outline-none w-full md:w-60"
                  />
                </div>
                <select 
                  aria-label="Filtrar por estado"
                  value={filterEstado}
                  onChange={(e) => setFilterEstado(e.target.value)}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2 text-[13px] text-slate-700 dark:text-slate-300 font-medium focus:outline-none cursor-pointer"
                >
                  <option value="Todos">Todos los equipos</option>
                  <option value="Disponible">Disponible</option>
                  <option value="En uso">En uso</option>
                  <option value="En reparación">En reparación</option>
                  <option value="Dado de baja">Dado de baja</option>
                  <option value="Asignados">Equipos asignados</option>
                  <option value="ConAlertas">Con alertas activas</option>
                  <option value="GarantiaOK">Garantía vigente</option>
                  <option value="GarantiasVencer">Garantías por vencer (30 días)</option>
                  <option value="TicketsPendientes">Tickets pendientes o en reparación</option>
                  <option value="AlertasCriticas">Con alertas críticas</option>
                </select>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-y border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-850/60 text-xs font-semibold text-slate-500 dark:text-slate-400">
                    <th scope="col" className="px-6 py-3">Equipo</th>
                    <th scope="col" className="px-6 py-3">Usuario / área</th>
                    <th scope="col" className="px-6 py-3">Tag / S.N.</th>
                    <th scope="col" className="px-6 py-3">Garantía</th>
                    <th scope="col" className="px-6 py-3">Estado</th>
                    <th scope="col" className="px-6 py-3">Última actualización</th>
                    <th scope="col" className="relative px-6 py-3"><span className="sr-only">Acciones</span></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                  {filteredEquipos.slice(0, 6).map((equipo) => {
                    const garantiaVigente = !!equipo.fechaVencimientoGarantia && new Date(equipo.fechaVencimientoGarantia) > new Date();
                    const ultimaActualizacion = (equipo as any).ultimaActualizacion;
                    return (
                      <tr key={equipo.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors">
                        <td className="px-6 py-4 whitespace-nowrap">
                          <div className="flex items-center gap-3">
                            <div className="h-10 w-10 rounded-xl bg-blue-50 dark:bg-blue-950/50 flex items-center justify-center text-blue-600 dark:text-blue-400 shrink-0">
                              <Monitor size={18} />
                            </div>
                            <div className="flex flex-col">
                              <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 leading-tight">{equipo.marca} {equipo.modelo}</span>
                              {equipo.procesador && (
                                <span className="text-xs text-slate-450 dark:text-slate-500 mt-0.5">{equipo.procesador}</span>
                              )}
                            </div>
                          </div>
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap">
                          <div className="flex flex-col">
                            <span className={cn("text-sm leading-tight", equipo.usuarioAsignadoNombre ? "font-semibold text-slate-900 dark:text-white" : "text-slate-450 dark:text-slate-500")}>
                              {equipo.usuarioAsignadoNombre || 'Sin asignar'}
                            </span>
                            {equipo.area && <span className="text-xs text-slate-450 dark:text-slate-500 mt-0.5">{equipo.area}</span>}
                          </div>
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap">
                          <div className="flex flex-col">
                            <span className="text-[13px] font-semibold text-slate-700 dark:text-slate-300 tabular-nums">{equipo.serviceTag || '—'}</span>
                            {equipo.numeroSerie && equipo.numeroSerie !== equipo.serviceTag && (
                              <span className="text-xs text-slate-450 dark:text-slate-500 mt-0.5 tabular-nums">S/N {equipo.numeroSerie}</span>
                            )}
                          </div>
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap">
                          <span className={cn(
                            "text-xs px-2.5 py-1 rounded-full font-semibold",
                            garantiaVigente
                              ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400"
                              : "bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-400"
                          )}>
                            {garantiaVigente ? 'Vigente' : 'Vencida'}
                          </span>
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap">
                          <div className="flex items-center gap-2">
                            <span className={cn("h-2 w-2 rounded-full", estadoSegments.find(s => s.key === equipo.estado)?.color || 'bg-slate-300')} />
                            <span className="text-[13px] font-medium text-slate-700 dark:text-slate-300">{equipo.estado}</span>
                          </div>
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap">
                          <span className="text-[13px] text-slate-500 dark:text-slate-400 tabular-nums">
                            {ultimaActualizacion ? formatDate(ultimaActualizacion) : '—'}
                          </span>
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-right">
                          <button
                            onClick={() => navigate('/equipos')}
                            aria-label={`Ver ${equipo.marca} ${equipo.modelo} en Equipos`}
                            className="text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                          >
                            <ChevronRight size={16} />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                  {filteredEquipos.length === 0 && (
                    <tr>
                      <td colSpan={7} className="p-12 text-center text-sm text-slate-500 dark:text-slate-400">
                        No hay equipos que coincidan con este filtro.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            <button 
              onClick={() => navigate('/equipos')} 
              className="w-full py-4 text-[13px] font-semibold text-blue-600 dark:text-blue-400 hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors flex items-center justify-center gap-1.5 border-t border-slate-100 dark:border-slate-800 cursor-pointer"
            >
              Ver todos los equipos <ArrowRight size={14} />
            </button>
          </section>
    </>
  )}

      {/* MODAL DE INTERPRETACIÓN CON IA */}
      <AnimatePresence>
        {isInterpretModalOpen && (
          <div className="fixed inset-0 z-[180] flex items-center justify-center p-4 font-sans">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm"
              onClick={() => setIsInterpretModalOpen(false)}
            />
            <motion.div 
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="relative w-full max-w-4xl bg-white rounded-[32px] p-8 shadow-2xl flex flex-col max-h-[90vh]"
            >
              {/* Header */}
              <div className="flex justify-between items-start border-b border-slate-100 pb-5 shrink-0">
                <div className="flex items-center gap-3">
                  <div className="h-12 w-12 rounded-2xl bg-indigo-50 border border-indigo-100 flex items-center justify-center text-indigo-600 shadow-sm shrink-0">
                    <Brain size={24} className="animate-none" />
                  </div>
                  <div>
                    <h3 className="text-xl font-bold text-slate-900 flex items-center gap-2">
                      Interpretación Estratégica con IA
                      <span className="text-[10px] bg-indigo-100 text-indigo-700 px-2 py-0.5 rounded-full font-sans uppercase font-extrabold tracking-wider">
                        Gemini Activo
                      </span>
                    </h3>
                    <p className="text-xs text-slate-500 font-sans mt-0.5">
                      Diagnóstico ejecutivo y de ciclo de vida del parque tecnológico de la Fundación Carlos Slim.
                    </p>
                  </div>
                </div>
                <button 
                  onClick={() => setIsInterpretModalOpen(false)} 
                  className="rounded-lg p-2 hover:bg-slate-100 text-slate-400 cursor-pointer transition-colors"
                >
                  <X size={24} />
                </button>
              </div>

              {/* Scrollable Content Body */}
              <div className="flex-1 overflow-y-auto py-6 pr-2 select-text">
                {aiLoading ? (
                  <div className="flex flex-col items-center justify-center py-20 space-y-4">
                    <div className="relative flex items-center justify-center">
                      <div className="absolute h-16 w-16 animate-ping rounded-full bg-indigo-100 opacity-70"></div>
                      <div className="h-12 w-12 rounded-full border-4 border-indigo-100 border-t-indigo-600 animate-spin"></div>
                    </div>
                    <div className="text-center space-y-1">
                      <p className="text-sm font-bold text-slate-800 font-sans">Compilando e interpretando datos...</p>
                      <p className="text-xs text-slate-400 italic font-sans">Calculando vida útil, garantías, pólizas e historial de incidencias en tiempo real.</p>
                    </div>
                  </div>
                ) : aiError ? (
                  <div className="rounded-2xl border border-red-100 bg-red-50 p-6 flex items-start gap-4 my-8">
                    <AlertTriangle className="text-red-600 shrink-0 mt-0.5" size={24} />
                    <div className="space-y-1">
                      <h4 className="text-sm font-bold text-red-800">Error de Interpretación</h4>
                      <p className="text-xs text-red-700 leading-relaxed font-sans">{aiError}</p>
                      <button 
                        onClick={handleAiInterpretation}
                        className="mt-3 px-4 py-2 bg-red-600 hover:bg-red-700 text-white rounded-lg text-xs font-bold transition-colors shadow-sm cursor-pointer"
                      >
                        Reintentar análisis
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="prose prose-slate max-w-none text-slate-700 space-y-4 font-sans leading-relaxed">
                    <Markdown
                      components={{
                        h1: ({ ...props }) => (
                          <h1 className="text-xl font-bold text-slate-800 mt-6 mb-3 border-b pb-2 flex items-center gap-2 font-sans" {...props} />
                        ),
                        h2: ({ ...props }) => (
                          <h2 className="text-lg font-bold text-slate-800 mt-5 mb-2.5 flex items-center gap-1.5 font-sans" {...props} />
                        ),
                        h3: ({ ...props }) => (
                          <h3 className="text-base font-bold text-slate-800 mt-4 mb-2 font-sans" {...props} />
                        ),
                        p: ({ ...props }) => (
                          <p className="text-sm text-slate-600 leading-relaxed select-text font-sans mb-3" {...props} />
                        ),
                        ul: ({ ...props }) => (
                          <ul className="list-disc pl-5 my-3 text-sm text-slate-600 space-y-2 font-sans" {...props} />
                        ),
                        ol: ({ ...props }) => (
                          <ol className="list-decimal pl-5 my-3 text-sm text-slate-600 space-y-2 font-sans" {...props} />
                        ),
                        li: ({ ...props }) => (
                          <li className="text-sm select-text font-sans" {...props} />
                        ),
                        strong: ({ ...props }) => (
                          <strong className="font-extrabold text-slate-900 font-sans" {...props} />
                        ),
                        blockquote: ({ ...props }) => (
                          <blockquote className="border-l-4 border-indigo-500 bg-indigo-50/50 p-4 rounded-r-xl my-4 text-sm text-slate-700 italic font-medium font-sans" {...props} />
                        ),
                        table: ({ ...props }) => (
                          <div className="overflow-x-auto my-4 rounded-xl border border-slate-200">
                            <table className="w-full text-left border-collapse text-xs text-slate-600" {...props} />
                          </div>
                        ),
                        thead: ({ ...props }) => (
                          <thead className="bg-slate-50 text-slate-800 font-bold uppercase tracking-widest text-[9px] border-b border-slate-200 font-sans" {...props} />
                        ),
                        tbody: ({ ...props }) => (
                          <tbody className="divide-y divide-slate-100" {...props} />
                        ),
                        tr: ({ ...props }) => (
                          <tr className="hover:bg-slate-50/50 transition-colors" {...props} />
                        ),
                        th: ({ ...props }) => (
                          <th className="px-3 py-2.5 font-bold font-sans animate-none" {...props} />
                        ),
                        td: ({ ...props }) => (
                          <td className="px-3 py-2.5 font-sans" {...props} />
                        ),
                      }}
                    >
                      {aiResult}
                    </Markdown>
                  </div>
                )}
              </div>

              {/* Footer */}
              <div className="border-t border-slate-100 pt-5 flex justify-end gap-3 shrink-0">
                <button 
                  type="button"
                  onClick={() => setIsInterpretModalOpen(false)}
                  className="rounded-xl border border-slate-200 px-6 py-2.5 text-sm font-bold text-slate-600 hover:bg-slate-50 transition-colors cursor-pointer font-sans"
                >
                  Cerrar
                </button>
                
                {!aiLoading && !aiError && (
                  <>
                    <button 
                      type="button"
                      onClick={downloadReportPDF}
                      disabled={pdfDownloading}
                      className="rounded-xl bg-indigo-600 border border-indigo-600 px-6 py-2.5 text-sm font-bold text-white shadow-md hover:bg-indigo-700 transition-colors cursor-pointer flex items-center gap-2 font-sans disabled:opacity-50"
                    >
                      {pdfDownloading ? (
                        <>
                          <Loader2 size={16} className="animate-spin" />
                          Generando PDF...
                        </>
                      ) : (
                        <>
                          <Download size={16} />
                          Descargar PDF
                        </>
                      )}
                    </button>

                    <button 
                      onClick={handleAiInterpretation}
                      className="rounded-xl bg-slate-900 border border-slate-900 px-6 py-2.5 text-sm font-bold text-white shadow-md hover:bg-slate-800 transition-colors cursor-pointer flex items-center gap-2 font-sans"
                    >
                      <Sparkles size={16} />
                      Regenerar Análisis
                    </button>
                  </>
                )}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* ÁREA OCULTA PARA CAPTURA DE PDF CON MARCA DE LA FUNDACIÓN CARLOS SLIM */}
      {aiResult && (
        <div 
          id="ai-report-pdf-capture" 
          style={{ 
            position: 'absolute', 
            left: '-9999px', 
            top: '-9999px', 
            width: '750px', 
            background: 'white',
            visibility: 'hidden',
          }}
          className="p-12 text-slate-800 font-sans"
        >
          {/* Cabecera del Documento */}
          <div className="border-b-2 border-indigo-600 pb-6 mb-8 flex justify-between items-end">
            <div>
              <span className="text-[10px] font-extrabold uppercase tracking-widest text-indigo-600 font-sans block mb-1">
                Fundación Carlos Slim • Reporte Ejecutivo de TI
              </span>
              <h1 className="text-2xl font-bold text-slate-900 font-sans leading-none">
                Interpretación Estratégica con IA
              </h1>
              <p className="text-xs text-slate-500 font-sans mt-1.5">
                Diagnóstico de inventario, ciclo de vida, garantías y vigencia de pólizas.
              </p>
            </div>
            <div className="text-right">
              <span className="text-[9px] font-bold text-slate-400 uppercase tracking-widest block mb-1">Fecha de Emisión</span>
              <span className="text-xs text-slate-700 font-mono font-bold">{new Date().toLocaleDateString('es-MX', { year: 'numeric', month: 'long', day: 'numeric' })}</span>
            </div>
          </div>

          {/* Resumen de Métricas Clave */}
          <div className="grid grid-cols-4 gap-4 mb-8 bg-slate-50 border border-slate-100 p-5 rounded-2xl">
            <div className="text-center border-r border-slate-200">
              <span className="text-[9px] font-bold text-slate-400 uppercase tracking-wider block mb-1">Total Equipos</span>
              <span className="text-lg font-black text-slate-800">{equipos.length}</span>
            </div>
            <div className="text-center border-r border-slate-200">
              <span className="text-[9px] font-bold text-slate-400 uppercase tracking-wider block mb-1">En Uso</span>
              <span className="text-lg font-black text-slate-800">{equipos.filter(e => e.estado === 'En uso').length}</span>
            </div>
            <div className="text-center border-r border-slate-200">
              <span className="text-[9px] font-bold text-slate-400 uppercase tracking-wider block mb-1">En Reparación</span>
              <span className="text-lg font-black text-amber-600">{equipos.filter(e => e.estado === 'En reparación').length}</span>
            </div>
            <div className="text-center">
              <span className="text-[9px] font-bold text-slate-400 uppercase tracking-wider block mb-1">Tickets Soporte</span>
              <span className="text-lg font-black text-indigo-600">{tickets.length}</span>
            </div>
          </div>

          {/* Cuerpo del Reporte Modelado por IA */}
          <div className="prose prose-slate max-w-none text-slate-700 leading-relaxed text-sm">
            <Markdown
              components={{
                h1: ({ ...props }) => (
                  <h1 className="text-lg font-bold text-indigo-950 mt-6 mb-3 border-b border-slate-100 pb-1.5 flex items-center gap-2 font-sans" {...props} />
                ),
                h2: ({ ...props }) => (
                  <h2 className="text-base font-bold text-indigo-900 mt-5 mb-2.5 flex items-center gap-1.5 font-sans" {...props} />
                ),
                h3: ({ ...props }) => (
                  <h3 className="text-sm font-bold text-slate-800 mt-4 mb-2 font-sans" {...props} />
                ),
                p: ({ ...props }) => (
                  <p className="text-xs text-slate-600 leading-relaxed mb-3 font-sans" {...props} />
                ),
                ul: ({ ...props }) => (
                  <ul className="list-disc pl-5 my-2.5 text-xs text-slate-600 space-y-1.5 font-sans" {...props} />
                ),
                ol: ({ ...props }) => (
                  <ol className="list-decimal pl-5 my-2.5 text-xs text-slate-600 space-y-1.5 font-sans" {...props} />
                ),
                li: ({ ...props }) => (
                  <li className="text-xs font-sans mb-1" {...props} />
                ),
                strong: ({ ...props }) => (
                  <strong className="font-extrabold text-slate-900 font-sans" {...props} />
                ),
                blockquote: ({ ...props }) => (
                  <blockquote className="border-l-4 border-indigo-500 bg-indigo-50/40 p-3 rounded-r-xl my-3 text-xs text-slate-700 italic font-medium font-sans" {...props} />
                ),
                table: ({ ...props }) => (
                  <div className="overflow-x-auto my-3 rounded-xl border border-slate-200">
                    <table className="w-full text-left border-collapse text-[11px] text-slate-600" {...props} />
                  </div>
                ),
                thead: ({ ...props }) => (
                  <thead className="bg-slate-50 text-slate-800 font-bold uppercase tracking-widest text-[8px] border-b border-slate-200 font-sans" {...props} />
                ),
                tbody: ({ ...props }) => (
                  <tbody className="divide-y divide-slate-100" {...props} />
                ),
                tr: ({ ...props }) => (
                  <tr className="hover:bg-slate-50/35 transition-colors" {...props} />
                ),
                th: ({ ...props }) => (
                  <th className="px-2 py-2 font-bold font-sans" {...props} />
                ),
                td: ({ ...props }) => (
                  <td className="px-2 py-2 font-sans" {...props} />
                ),
              }}
            >
              {aiResult}
            </Markdown>
          </div>

          {/* Pie del Documento Oficial */}
          <div className="border-t border-slate-100 mt-12 pt-6 text-center text-[9px] text-slate-400 font-sans">
            <p className="font-bold text-slate-500">Fundación Carlos Slim • Departamento de Cómputo e Infraestructura de TI</p>
            <p className="mt-1 font-mono">Este informe analítico ejecutivo fue generado con Inteligencia Artificial utilizando datos auditados del sistema.</p>
          </div>
        </div>
      )}
    </div>
  );
}

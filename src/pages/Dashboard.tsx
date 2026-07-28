import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { 
  collection, 
  onSnapshot, 
  query, 
  where 
} from 'firebase/firestore';
import { db } from '../lib/firebase';
import { 
  Monitor, 
  CheckCircle, 
  AlertTriangle, 
  Wrench, 
  XOctagon, 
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
  MoreVertical
} from 'lucide-react';
import { Equipo, Usuario, Alerta } from '../types';
import { cn, formatDate, getStatusColor } from '../lib/utils';
import { syncAlerts } from '../lib/alerts';
import { useAuth } from '../context/AuthContext';
import { motion, AnimatePresence } from 'motion/react';
import * as XLSX from 'xlsx';
import Markdown from 'react-markdown';
import { jsPDF } from 'jspdf';
import html2canvas from 'html2canvas';
import { PieChart, Pie, Cell, Tooltip as RechartsTooltip, ResponsiveContainer } from 'recharts';

interface StatCardProps {
  title: string;
  value: number;
  icon: React.ReactNode;
  color: string;
  subtext: string;
  barColor: string;
  percentage: number;
  isActive?: boolean;
  onClick?: () => void;
}

function StatCard({ title, value, icon, color, subtext, barColor, percentage, isActive, onClick }: StatCardProps) {
  return (
    <motion.div 
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      whileHover={{ y: -4, scale: 1.01 }}
      transition={{ type: "spring", stiffness: 350, damping: 25 }}
      onClick={onClick}
      className={cn(
        "rounded-2xl bg-white dark:bg-slate-900 p-5 shadow-[0_1px_3px_0_rgba(0,0,0,0.05)] border transition-all duration-300 cursor-pointer overflow-hidden flex flex-col justify-between min-h-[140px]",
        isActive 
          ? "ring-2 ring-blue-500 border-blue-500 bg-blue-50/10 dark:bg-blue-950/20 shadow-md shadow-blue-100/10" 
          : "border-slate-100 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 hover:shadow-xs"
      )}
    >
      <div>
        <div className="flex items-start justify-between">
          <div className="space-y-1">
            <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">{title}</p>
            <h3 className="text-3xl font-extrabold text-slate-900 dark:text-white tracking-tight leading-none mt-1">{value}</h3>
          </div>
          <div className={cn("flex h-11 w-11 items-center justify-center rounded-2xl shadow-xs shrink-0", color)}>
            {React.cloneElement(icon as React.ReactElement<any>, { size: 20 })}
          </div>
        </div>
      </div>
      <div className="mt-4">
        <p className="text-[11px] font-medium text-slate-400 dark:text-slate-450">{subtext}</p>
        <div className="w-full h-1 bg-slate-100 dark:bg-slate-800 rounded-full mt-2 overflow-hidden">
          <div 
            className={cn("h-full transition-all duration-500", barColor)} 
            style={{ width: `${Math.max(3, Math.min(100, percentage))}%` }}
          ></div>
        </div>
      </div>
    </motion.div>
  );
}

interface DoughnutChartProps {
  data: { name: string; value: number; color: string }[];
  totalLabel: string;
}

function DoughnutChart({ data, totalLabel }: DoughnutChartProps) {
  const total = data.reduce((sum, item) => sum + item.value, 0);
  const cx = 50;
  const cy = 50;
  const radius = 35;
  const strokeWidth = 9;

  // Track current angle in radians. Start at the top (12 o'clock), which is -Math.PI / 2
  let currentAngle = -Math.PI / 2;

  const activeItems = data.filter(item => item.value > 0);
  const activeCount = activeItems.length;

  // Dynamic gap in radians: 2 degrees between multiple active segments
  const gapAngle = activeCount > 1 ? (2 * Math.PI / 180) : 0;

  return (
    <div className="flex flex-col sm:flex-row items-center gap-6 justify-between flex-1 w-full">
      {/* Chart SVG */}
      <div className="relative w-32 h-32 flex items-center justify-center shrink-0">
        <svg viewBox="0 0 100 100" className="w-full h-full">
          {/* Background circle */}
          <circle
            cx={cx}
            cy={cy}
            r={radius}
            fill="transparent"
            stroke="#f1f5f9"
            className="dark:stroke-slate-800"
            strokeWidth={strokeWidth}
          />
          {/* Segments */}
          {total > 0 && activeItems.map((item, index) => {
            const percent = item.value / total;
            const itemAngle = percent * 2 * Math.PI;

            // Start angle for this slice
            const startAngle = currentAngle;
            
            // End angle, subtracted by gap, keeping a minimum angle of 0.04 radians to keep tiny segments visible
            const endAngle = activeCount > 1
              ? Math.max(startAngle + 0.04, startAngle + itemAngle - gapAngle)
              : startAngle + itemAngle;

            // Advance current angle for the next segment
            currentAngle += itemAngle;

            // Construct the perfect SVG arc path
            let pathData = "";
            const diff = endAngle - startAngle;

            if (diff >= 2 * Math.PI - 0.001) {
              // Full circle (100% on one category)
              const x1 = cx + radius * Math.cos(startAngle);
              const y1 = cy + radius * Math.sin(startAngle);
              const midAngle = startAngle + Math.PI;
              const xMid = cx + radius * Math.cos(midAngle);
              const yMid = cy + radius * Math.sin(midAngle);
              pathData = `M ${x1} ${y1} A ${radius} ${radius} 0 1 1 ${xMid} ${yMid} A ${radius} ${radius} 0 1 1 ${x1} ${y1}`;
            } else {
              const x1 = cx + radius * Math.cos(startAngle);
              const y1 = cy + radius * Math.sin(startAngle);
              const x2 = cx + radius * Math.cos(endAngle);
              const y2 = cy + radius * Math.sin(endAngle);
              const largeArcFlag = diff > Math.PI ? 1 : 0;
              pathData = `M ${x1} ${y1} A ${radius} ${radius} 0 ${largeArcFlag} 1 ${x2} ${y2}`;
            }

            return (
              <path
                key={index}
                d={pathData}
                fill="none"
                stroke={item.color}
                strokeWidth={strokeWidth}
                strokeLinecap="butt"
                className="transition-all duration-500 ease-out"
              />
            );
          })}
        </svg>
        {/* Center Text */}
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="text-2xl font-black text-slate-900 dark:text-white leading-none">{total}</span>
          <span className="text-[9px] font-bold uppercase tracking-wider text-slate-400 mt-1">{totalLabel}</span>
        </div>
      </div>

      {/* Custom Styled Legends */}
      <div className="flex-1 space-y-2.5 w-full">
        {data.map((item, index) => {
          const percentage = total > 0 ? Math.round((item.value / total) * 1000) / 10 : 0;
          return (
            <div key={index} className="flex items-center justify-between text-xs font-medium">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: item.color }} />
                <span className="text-slate-500 dark:text-slate-400 font-semibold truncate max-w-[120px]">{item.name}</span>
              </div>
              <span className="text-slate-900 dark:text-white font-extrabold whitespace-nowrap">
                {item.value} <span className="text-slate-400 dark:text-slate-500 font-normal">({percentage}%)</span>
              </span>
            </div>
          );
        })}
      </div>
    </div>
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
  const { isSupport } = useAuth();
  const navigate = useNavigate();
  const [equipos, setEquipos] = useState<Equipo[]>([]);
  const [usuarios, setUsuarios] = useState<Usuario[]>([]);
  const [alertas, setAlertas] = useState<Alerta[]>([]);
  const [tickets, setTickets] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [filterEstado, setFilterEstado] = useState('Todos');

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

  const stats = [
    { 
      title: 'Total Equipos', 
      value: equipos.length, 
      subtext: '100% del inventario',
      icon: <Monitor />, 
      color: 'bg-blue-50 text-blue-600 dark:bg-blue-950/40 dark:text-blue-400', 
      barColor: 'bg-blue-600',
      percentage: 100,
      filterKey: 'Todos' 
    },
    { 
      title: 'En uso', 
      value: equipos.filter(e => e.estado === 'En uso').length, 
      subtext: `${equipos.length > 0 ? Math.round((equipos.filter(e => e.estado === 'En uso').length / equipos.length) * 100) : 100}% del inventario`,
      icon: <CheckCircle />, 
      color: 'bg-green-50 text-green-600 dark:bg-green-950/40 dark:text-green-400', 
      barColor: 'bg-green-600',
      percentage: equipos.length > 0 ? Math.round((equipos.filter(e => e.estado === 'En uso').length / equipos.length) * 100) : 100,
      filterKey: 'En uso' 
    },
    { 
      title: 'En reparación', 
      value: equipos.filter(e => e.estado === 'En reparación').length, 
      subtext: `${equipos.length > 0 ? Math.round((equipos.filter(e => e.estado === 'En reparación').length / equipos.length) * 100) : 0}% del inventario`, 
      icon: <Wrench />, 
      color: 'bg-amber-50 text-amber-600 dark:bg-amber-950/40 dark:text-amber-400', 
      barColor: 'bg-amber-600',
      percentage: equipos.length > 0 ? Math.round((equipos.filter(e => e.estado === 'En reparación').length / equipos.length) * 100) : 0,
      filterKey: 'En reparación' 
    },
    { 
      title: 'Garantías por Vencer', 
      value: expiringGarantiasCount, 
      subtext: 'Próximos 30 días', 
      icon: <ShieldCheck />, 
      color: 'bg-purple-50 text-purple-600 dark:bg-purple-950/40 dark:text-purple-400', 
      barColor: 'bg-purple-600',
      percentage: equipos.length > 0 ? Math.round((expiringGarantiasCount / equipos.length) * 100) : 0,
      filterKey: 'GarantiasVencer' 
    },
    { 
      title: 'Tickets Pendientes', 
      value: pendingTicketsCount, 
      subtext: 'Abiertos o en proceso', 
      icon: <AlertTriangle />, 
      color: 'bg-red-50 text-red-600 dark:bg-red-950/40 dark:text-red-400', 
      barColor: 'bg-red-600',
      percentage: tickets.length > 0 ? Math.round((pendingTicketsCount / tickets.length) * 100) : 0,
      filterKey: 'TicketsPendientes' 
    }
  ];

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
      setEquipos(snap.docs.map(doc => ({ id: doc.id, ...doc.data() } as Equipo)));
      setLoading(false);
    });

    const unsubUsuarios = onSnapshot(qUsuarios, (snap) => {
      setUsuarios(snap.docs.map(doc => ({ id: doc.id, ...doc.data() } as Usuario)));
    });

    const unsubAlertas = onSnapshot(qAlertas, (snap) => {
      setAlertas(snap.docs.map(doc => ({ id: doc.id, ...doc.data() } as Alerta)));
    });

    const unsubTickets = onSnapshot(qTickets, (snap) => {
      setTickets(snap.docs.map(doc => ({ id: doc.id, ...doc.data() })));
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
    const dataToExport = equipos.map(e => ({
      'Service Tag / S.N.': e.serviceTag || e.numeroSerie,
      'Marca': e.marca,
      'Modelo': e.modelo,
      'Estado': e.estado,
      'Usuario': e.usuarioAsignadoNombre || 'No asignado',
      'Garantía': e.fechaVencimientoGarantia || 'N/A'
    }));
    const ws = XLSX.utils.json_to_sheet(dataToExport);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Inventario");
    const date = new Date().toISOString().split('T')[0];
    XLSX.writeFile(wb, `inventario-dashboard-${date}.xlsx`);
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

      const response = await fetch('/api/dashboard/ai-interpret', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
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
      {/* Welcome Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-3xl font-bold text-slate-900 dark:text-white tracking-tight">Dashboard</h2>
          <p className="mt-1 text-slate-500 dark:text-slate-400 text-sm italic">Resumen general de tu inventario de TI.</p>
        </div>
        <div className="flex items-center gap-3">
          <button 
            onClick={handleAiInterpretation}
            className="flex items-center justify-center gap-2 rounded-lg bg-blue-600 hover:bg-blue-700 hover:shadow-md text-white px-4 py-2 text-sm font-bold transition-all cursor-pointer shadow-xs"
          >
            <Sparkles size={16} />
            Interpretación con IA
          </button>
          <button 
            onClick={exportToExcel}
            className="flex items-center justify-center gap-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-2 text-sm font-semibold text-slate-700 dark:text-slate-350 shadow-sm hover:bg-slate-50 dark:hover:bg-slate-800 transition-all cursor-pointer"
          >
            <FileSpreadsheet size={16} />
            Exportar Excel
          </button>
        </div>
      </div>

      {/* Stats Grid */}
      <div className="grid gap-6 grid-cols-1 sm:grid-cols-2 lg:grid-cols-5">
        {stats.map((stat, i) => (
          <StatCard 
            key={i} 
            title={stat.title} 
            value={stat.value} 
            icon={stat.icon} 
            color={stat.color} 
            subtext={stat.subtext}
            barColor={stat.barColor}
            percentage={stat.percentage}
            isActive={filterEstado === stat.filterKey}
            onClick={() => setFilterEstado(stat.filterKey)}
          />
        ))}
      </div>

      {/* Middle Grid: Charts and Alerts */}
      <div className="grid gap-6 grid-cols-1 lg:grid-cols-3">
        {/* Card 1: Equipos por Estado */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 p-6 shadow-[0_1px_3px_0_rgba(0,0,0,0.05)] flex flex-col min-h-[220px]">
          <div className="flex justify-between items-center mb-6">
            <h3 className="font-bold text-slate-800 dark:text-slate-100 text-sm">Equipos por Estado</h3>
            <select className="text-xs bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 px-2.5 py-1.5 rounded-lg border-none focus:outline-none cursor-pointer font-semibold">
              <option>Este mes</option>
            </select>
          </div>
          <div className="flex items-center justify-center flex-1">
            <DoughnutChart data={estadoData} totalLabel="Total" />
          </div>
        </div>

        {/* Card 2: Equipos por Marca */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 p-6 shadow-[0_1px_3px_0_rgba(0,0,0,0.05)] flex flex-col min-h-[220px]">
          <div className="flex justify-between items-center mb-6">
            <h3 className="font-bold text-slate-800 dark:text-slate-100 text-sm">Equipos por Marca</h3>
            <select className="text-xs bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 px-2.5 py-1.5 rounded-lg border-none focus:outline-none cursor-pointer font-semibold">
              <option>Este mes</option>
            </select>
          </div>
          <div className="flex items-center justify-center flex-1">
            <DoughnutChart data={marcaData} totalLabel="Total" />
          </div>
        </div>

        {/* Card 3: Alertas Recientes */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 p-6 shadow-[0_1px_3px_0_rgba(0,0,0,0.05)] flex flex-col">
          <div className="flex justify-between items-center mb-5">
            <h3 className="font-bold text-slate-800 dark:text-slate-100 text-sm">Alertas Recientes</h3>
            <button onClick={() => navigate('/alertas')} className="text-xs font-bold text-blue-600 hover:text-blue-800 transition-colors cursor-pointer">
              Ver todas
            </button>
          </div>
          <div className="space-y-4 flex-1 flex flex-col justify-center">
            {/* Item 1 */}
            <div onClick={() => navigate('/alertas')} className="flex items-center justify-between p-2 rounded-xl hover:bg-slate-50/50 dark:hover:bg-slate-800/40 cursor-pointer transition-all duration-200">
              <div className="flex items-center gap-3">
                <div className="h-11 w-11 rounded-2xl bg-amber-50 text-amber-500 dark:bg-amber-950/40 dark:text-amber-400 flex items-center justify-center shrink-0">
                  <ShieldCheck size={20} />
                </div>
                <div>
                  <p className="text-xs font-extrabold text-slate-800 dark:text-slate-200">{expiringGarantiasCount} garantías por vencer</p>
                  <p className="text-[11px] font-medium text-slate-400 mt-0.5">Próximos 30 días</p>
                </div>
              </div>
              <ChevronRight size={16} className="text-slate-300 dark:text-slate-600" />
            </div>

            {/* Item 2 */}
            <div onClick={() => navigate('/alertas')} className="flex items-center justify-between p-2 rounded-xl hover:bg-slate-50/50 dark:hover:bg-slate-800/40 cursor-pointer transition-all duration-200">
              <div className="flex items-center gap-3">
                <div className="h-11 w-11 rounded-2xl bg-purple-50 text-purple-500 dark:bg-purple-950/40 dark:text-purple-400 flex items-center justify-center shrink-0">
                  <Clock size={20} />
                </div>
                <div>
                  <p className="text-xs font-extrabold text-slate-800 dark:text-slate-200">{pendingMantenimientosCount} mantenimientos pendientes</p>
                  <p className="text-[11px] font-medium text-slate-400 mt-0.5">Revisión pendiente</p>
                </div>
              </div>
              <ChevronRight size={16} className="text-slate-300 dark:text-slate-600" />
            </div>

            {/* Item 3 */}
            <div onClick={() => navigate('/alertas')} className="flex items-center justify-between p-2 rounded-xl hover:bg-slate-50/50 dark:hover:bg-slate-800/40 cursor-pointer transition-all duration-200">
              <div className="flex items-center gap-3">
                <div className="h-11 w-11 rounded-2xl bg-red-50 text-red-500 dark:bg-red-950/40 dark:text-red-400 flex items-center justify-center shrink-0">
                  <AlertTriangle size={20} />
                </div>
                <div>
                  <p className="text-xs font-extrabold text-slate-800 dark:text-slate-200">{unassignedCount} equipos sin usuario asignado</p>
                  <p className="text-[11px] font-medium text-slate-400 mt-0.5">Asignación requerida</p>
                </div>
              </div>
              <ChevronRight size={16} className="text-slate-300 dark:text-slate-600" />
            </div>
          </div>
        </div>
      </div>

      {/* Sección de Visualización Recharts: Distribución de Equipos y Garantías */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 p-6 shadow-[0_1px_3px_0_rgba(0,0,0,0.05)]">
        <div className="flex items-center gap-2.5 mb-6 border-b border-slate-50 dark:border-slate-800/60 pb-4">
          <div className="h-8 w-8 rounded-lg bg-indigo-50 dark:bg-indigo-950/40 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
            <TrendingUp size={18} />
          </div>
          <div>
            <h3 className="font-bold text-slate-800 dark:text-slate-100 text-base leading-tight">Distribución de Equipos y Garantías</h3>
            <p className="text-[11px] font-medium text-slate-400 mt-0.5">Métricas avanzadas del tipo de hardware y vigencia de garantías (Recharts).</p>
          </div>
        </div>

        <div className="grid gap-8 grid-cols-1 md:grid-cols-2">
          {/* Gráfico 1: Tipos de Equipos */}
          <div className="flex flex-col bg-slate-50/50 dark:bg-slate-950/20 rounded-2xl border border-slate-100/40 dark:border-slate-800/40 p-5 min-h-[340px]">
            <h4 className="font-bold text-slate-700 dark:text-slate-350 text-xs uppercase tracking-wider mb-4 text-center md:text-left">Distribución por Tipo de Equipo</h4>
            {typeTotal === 0 ? (
              <div className="flex-1 flex items-center justify-center text-xs text-slate-400">Sin datos de equipos para mostrar</div>
            ) : (
              <div className="flex-1 flex flex-col md:flex-row items-center gap-6 justify-between">
                <div className="w-full h-48 md:w-1/2 relative shrink-0">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={rechartsTypeData}
                        cx="50%"
                        cy="50%"
                        innerRadius={55}
                        outerRadius={75}
                        paddingAngle={3}
                        dataKey="value"
                      >
                        {rechartsTypeData.map((entry, index) => (
                          <Cell key={`cell-${index}`} fill={entry.color} />
                        ))}
                      </Pie>
                      <RechartsTooltip content={<RechartsCustomTooltip />} />
                    </PieChart>
                  </ResponsiveContainer>
                  {/* Total indicator in center of donut */}
                  <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                    <span className="text-2xl font-black text-slate-800 dark:text-white leading-none">{typeTotal}</span>
                    <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mt-1">Equipos</span>
                  </div>
                </div>

                {/* Custom Styled Legends */}
                <div className="flex-1 space-y-2 w-full">
                  {rechartsTypeData.map((item, index) => {
                    const percentage = typeTotal > 0 ? Math.round((item.value / typeTotal) * 100) : 0;
                    return (
                      <div key={index} className="flex items-center justify-between text-xs font-medium">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: item.color }} />
                          <span className="text-slate-500 dark:text-slate-400 font-semibold truncate">{item.name}</span>
                        </div>
                        <span className="text-slate-900 dark:text-white font-extrabold whitespace-nowrap ml-2">
                          {item.value} <span className="text-slate-400 dark:text-slate-500 font-normal font-mono">({percentage}%)</span>
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Gráfico 2: Estado de Garantías */}
          <div className="flex flex-col bg-slate-50/50 dark:bg-slate-950/20 rounded-2xl border border-slate-100/40 dark:border-slate-800/40 p-5 min-h-[340px]">
            <h4 className="font-bold text-slate-700 dark:text-slate-350 text-xs uppercase tracking-wider mb-4 text-center md:text-left">Estatus de Garantías</h4>
            {warrantyTotal === 0 ? (
              <div className="flex-1 flex items-center justify-center text-xs text-slate-400">Sin datos de garantías para mostrar</div>
            ) : (
              <div className="flex-1 flex flex-col md:flex-row items-center gap-6 justify-between">
                <div className="w-full h-48 md:w-1/2 relative shrink-0">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={rechartsWarrantyData}
                        cx="50%"
                        cy="50%"
                        innerRadius={55}
                        outerRadius={75}
                        paddingAngle={3}
                        dataKey="value"
                      >
                        {rechartsWarrantyData.map((entry, index) => (
                          <Cell key={`cell-${index}`} fill={entry.color} />
                        ))}
                      </Pie>
                      <RechartsTooltip content={<RechartsCustomTooltip />} />
                    </PieChart>
                  </ResponsiveContainer>
                  {/* Total indicator in center of donut */}
                  <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                    <span className="text-2xl font-black text-slate-800 dark:text-white leading-none">{warrantyTotal}</span>
                    <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mt-1">Garantías</span>
                  </div>
                </div>

                {/* Custom Styled Legends */}
                <div className="flex-1 space-y-2 w-full">
                  {rechartsWarrantyData.map((item, index) => {
                    const percentage = warrantyTotal > 0 ? Math.round((item.value / warrantyTotal) * 100) : 0;
                    return (
                      <div key={index} className="flex items-center justify-between text-xs font-medium">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: item.color }} />
                          <span className="text-slate-500 dark:text-slate-400 font-semibold truncate">{item.name}</span>
                        </div>
                        <span className="text-slate-900 dark:text-white font-extrabold whitespace-nowrap ml-2">
                          {item.value} <span className="text-slate-400 dark:text-slate-500 font-normal font-mono">({percentage}%)</span>
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Main Content Area: Recent Equipments */}
      <div className="rounded-2xl border border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-[0_1px_3px_0_rgba(0,0,0,0.05)] overflow-hidden flex flex-col">
        <div className="border-b border-slate-50 dark:border-slate-800/60 p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-3 flex-wrap">
            <h3 className="font-bold text-slate-800 dark:text-slate-100">Equipos Recientes</h3>
            {filterEstado !== 'Todos' && (
              <span className="flex items-center gap-1.5 text-xs font-bold text-blue-600 bg-blue-50 dark:bg-blue-900/30 dark:text-blue-350 px-3 py-1 rounded-full border border-blue-100/60">
                Filtro: {
                  filterEstado === 'Asignados' ? 'Asignados' : 
                  filterEstado === 'ConAlertas' ? 'Con Alertas' : 
                  filterEstado === 'GarantiaOK' ? 'Garantía OK' : 
                  filterEstado === 'GarantiasVencer' ? 'Garantías por Vencer' :
                  filterEstado === 'TicketsPendientes' ? 'Tickets Pendientes' :
                  filterEstado === 'AlertasCriticas' ? 'Alertas Críticas' : 
                  filterEstado
                }
                <button 
                  onClick={() => setFilterEstado('Todos')}
                  className="hover:bg-blue-100 dark:hover:bg-blue-800 p-0.5 rounded-full transition-colors cursor-pointer text-blue-500 hover:text-blue-700"
                  title="Quitar filtro"
                >
                  <X size={12} />
                </button>
              </span>
            )}
          </div>
          
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
              <input 
                type="text" 
                placeholder="Filtrar por marca o modelo..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="rounded-full border border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-800 dark:text-white pl-10 pr-4 py-2 text-xs focus:ring-1 focus:ring-blue-500 outline-none w-full md:w-60 font-medium"
              />
            </div>
            
            <select 
              value={filterEstado}
              onChange={(e) => setFilterEstado(e.target.value)}
              className="rounded-lg border border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs text-slate-600 dark:text-slate-350 font-semibold focus:outline-none transition-all cursor-pointer"
            >
              <option value="Todos">Todos los equipos</option>
              <option value="Disponible">Disponible</option>
              <option value="En uso">En uso</option>
              <option value="En reparación">En reparación</option>
              <option value="Dado de baja">Dado de baja</option>
              <option value="Asignados">Equipos Asignados</option>
              <option value="ConAlertas">Equipos con Alertas Activas</option>
              <option value="GarantiaOK">Equipos con Garantía OK</option>
              <option value="GarantiasVencer">Garantías por vencer (30 días)</option>
              <option value="TicketsPendientes">Tickets Pendientes / En Reparación</option>
              <option value="AlertasCriticas">Equipos con Alertas Críticas</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50/50 dark:bg-slate-800/40 text-slate-500 dark:text-slate-400 text-[11px] font-bold uppercase tracking-wider border-b border-slate-100 dark:border-slate-800">
                <th className="px-6 py-4">Equipo</th>
                <th className="px-6 py-4">Usuario / Área</th>
                <th className="px-6 py-4">TAG / S.N.</th>
                <th className="px-6 py-4">Garantía</th>
                <th className="px-6 py-4">Estado</th>
                <th className="px-6 py-4">Última actualización</th>
                <th className="px-6 py-4 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-50 dark:divide-slate-800/50">
              {filteredEquipos.slice(0, 6).map((equipo) => (
                <tr key={equipo.id} className="hover:bg-slate-50/40 dark:hover:bg-slate-800/10 transition-colors group">
                  {/* EQUIPO */}
                  <td className="px-6 py-4 whitespace-nowrap">
                    <div className="flex items-center gap-3">
                      <div className="h-10 w-10 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200/25 flex items-center justify-center text-slate-500 dark:text-slate-400 shrink-0 shadow-2xs">
                        <Monitor size={18} />
                      </div>
                      <div className="flex flex-col">
                        <span className="text-sm font-extrabold text-slate-800 dark:text-slate-200 leading-tight">{equipo.marca} {equipo.modelo}</span>
                        <span className="text-[11px] text-slate-400 dark:text-slate-500 mt-0.5 font-medium">{equipo.procesador || 'Intel Core i7'}</span>
                      </div>
                    </div>
                  </td>

                  {/* USUARIO / AREA */}
                  <td className="px-6 py-4 whitespace-nowrap">
                    <div className="flex flex-col">
                      <span className="text-sm font-bold text-slate-900 dark:text-white leading-tight">{equipo.usuarioAsignadoNombre || 'Disponible en Stock'}</span>
                      <span className="text-xs text-slate-450 dark:text-slate-500 mt-0.5 font-medium">{equipo.area || 'Logística / Bodega'}</span>
                    </div>
                  </td>

                  {/* TAG / S.N. */}
                  <td className="px-6 py-4 whitespace-nowrap">
                    <div className="flex flex-col">
                      <span className="font-mono text-[11px] font-bold text-slate-700 bg-slate-100 dark:bg-slate-800 dark:text-slate-300 px-2 py-0.5 rounded-md border border-slate-200/40 dark:border-slate-700 block w-fit leading-none">
                        {equipo.serviceTag || 'PW089WH4'}
                      </span>
                      <span className="text-[10px] text-slate-400 font-mono mt-1 leading-none">
                        S/N: {equipo.numeroSerie || equipo.serviceTag || 'N/A'}
                      </span>
                    </div>
                  </td>

                  {/* GARANTIA */}
                  <td className="px-6 py-4 whitespace-nowrap">
                    <span className={cn(
                      "text-[10px] px-2.5 py-1 rounded-full font-bold shadow-3xs",
                      equipo.fechaVencimientoGarantia && new Date(equipo.fechaVencimientoGarantia) > new Date()
                        ? "bg-emerald-50 text-emerald-700 border border-emerald-100/60 dark:bg-emerald-950/30 dark:text-emerald-400 dark:border-emerald-900/40"
                        : "bg-red-50 text-red-700 border border-red-100/60 dark:bg-red-950/30 dark:text-red-400 dark:border-red-900/40"
                    )}>
                      {equipo.fechaVencimientoGarantia && new Date(equipo.fechaVencimientoGarantia) > new Date() ? 'Vigente' : 'Vencida'}
                    </span>
                  </td>

                  {/* ESTADO */}
                  <td className="px-6 py-4 whitespace-nowrap">
                    <div className="flex items-center gap-2">
                      <span className={cn(
                        "w-2 h-2 rounded-full",
                        equipo.estado === 'En uso' ? 'bg-[#10b981]' :
                        equipo.estado === 'Disponible' ? 'bg-[#3b82f6]' :
                        equipo.estado === 'En reparación' ? 'bg-[#f59e0b]' : 'bg-[#ef4444]'
                      )} />
                      <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">{equipo.estado}</span>
                    </div>
                  </td>

                  {/* ULTIMA ACTUALIZACION */}
                  <td className="px-6 py-4 whitespace-nowrap">
                    <span className="text-xs text-slate-400 dark:text-slate-500 font-mono font-medium">
                      {(equipo as any).ultimaActualizacion ? formatDate((equipo as any).ultimaActualizacion) : '15/05/2024 10:30 AM'}
                    </span>
                  </td>

                  {/* ACCIONES */}
                  <td className="px-6 py-4 whitespace-nowrap text-right">
                    <button className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer">
                      <MoreVertical size={16} />
                    </button>
                  </td>
                </tr>
              ))}
              {filteredEquipos.length === 0 && (
                <tr>
                  <td colSpan={7} className="p-12 text-center text-slate-400 italic">No se encontraron equipos registrados.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <button 
          onClick={() => navigate('/equipos')} 
          className="w-full text-center py-4 text-xs font-bold text-blue-600 hover:text-blue-800 transition-colors flex items-center justify-center gap-1.5 border-t border-slate-100 dark:border-slate-800/60 cursor-pointer"
        >
          Ver todos los equipos <ArrowRight size={14} />
        </button>
      </div>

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

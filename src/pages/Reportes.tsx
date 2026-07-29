import React, { useState, useEffect } from 'react';
import { collection, getDocs, query, orderBy, addDoc, deleteDoc, doc, onSnapshot } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { useAuth } from '../context/AuthContext';
import { 
  FileSpreadsheet, 
  Download, 
  Table as TableIcon,
  Filter,
  Loader2,
  CheckCircle,
  FileText,
  Calendar,
  Clock,
  RotateCcw,
  Wrench,
  Trash2,
  BarChart3,
  User,
  Monitor,
  Info,
  Headphones,
  Shield,
  ArrowRight,
  Sparkles,
  HelpCircle,
  X,
  Plus,
  Search,
  Building2,
  Tag,
  MapPin,
  SlidersHorizontal,
  Eye,
  EyeOff,
  ChevronLeft,
  ChevronRight,
  FilterX,
  DollarSign,
  Building
} from 'lucide-react';
import { Equipo, Usuario } from '../types';
import * as XLSX from 'xlsx';
import { formatDate } from '../lib/utils';
import { motion, AnimatePresence } from 'motion/react';

// Helper to safely parse dates for range checking
const parseDateString = (val: any): Date | null => {
  if (!val) return null;
  if (val.toDate && typeof val.toDate === 'function') return val.toDate();
  if (val instanceof Date) return val;
  if (typeof val === 'number') return new Date(val);
  if (val.seconds) return new Date(val.seconds * 1000);
  const parsed = new Date(val);
  if (isNaN(parsed.getTime())) return null;
  return parsed;
};

export default function Reportes() {
  const { isAdmin, userData } = useAuth();
  const [equipos, setEquipos] = useState<Equipo[]>([]);
  const [usuarios, setUsuarios] = useState<Usuario[]>([]);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);

  // Advanced Custom Filters State
  const [searchQuery, setSearchQuery] = useState('');
  const [fechaInicio, setFechaInicio] = useState('');
  const [fechaFin, setFechaFin] = useState('');
  const [filterEstado, setFilterEstado] = useState('Todos');
  const [filterArea, setFilterArea] = useState('Todos');
  const [filterMarca, setFilterMarca] = useState('Todos');
  const [filterUsuario, setFilterUsuario] = useState('Todos');
  const [filterUbicacion, setFilterUbicacion] = useState('Todos');
  const [filterOperatividad, setFilterOperatividad] = useState('Todos');
  
  // Custom Report Live Preview Table State
  const [showPreviewTable, setShowPreviewTable] = useState(false);
  const [previewPage, setPreviewPage] = useState(1);

  // Modals / Dialogs State
  const [showScheduleModal, setShowScheduleModal] = useState(false);
  const [showSupportModal, setShowSupportModal] = useState(false);
  const [scheduledReports, setScheduledReports] = useState<any[]>([]);
  const [savingSchedule, setSavingSchedule] = useState(false);
  const [sendingSupport, setSendingSupport] = useState(false);

  // Scheduled Report Form State
  const [schedReportType, setSchedReportType] = useState('Inventario Completo');
  const [schedFrequency, setSchedFrequency] = useState('Semanal');
  const [schedFormat, setSchedFormat] = useState('Excel (.xlsx)');
  const [schedEmail, setSchedEmail] = useState(userData?.correo || '');

  // Support Request Form State
  const [supportSubject, setSupportSubject] = useState('');
  const [supportMessage, setSupportMessage] = useState('');
  const [supportSuccess, setSupportSuccess] = useState(false);

  // Fetch data
  useEffect(() => {
    let unsubscribeSchedule = () => {};

    const fetchData = async () => {
      try {
        // Fetch equipos
        const qEquipos = query(collection(db, 'equipos'), orderBy('creadoEn', 'desc'));
        const snapEquipos = await getDocs(qEquipos);
        const equiposData = snapEquipos.docs.map(doc => ({ id: doc.id, ...doc.data() } as Equipo));
        setEquipos(equiposData);

        // Fetch usuarios
        const snapUsuarios = await getDocs(collection(db, 'usuarios'));
        const usuariosData = snapUsuarios.docs.map(doc => ({ id: doc.id, ...doc.data() } as Usuario));
        setUsuarios(usuariosData);

        // Subscribe to scheduled reports
        const qSched = collection(db, 'reportes_programados');
        unsubscribeSchedule = onSnapshot(qSched, (snap) => {
          setScheduledReports(snap.docs.map(doc => ({ id: doc.id, ...doc.data() })));
        }, (err) => {
          console.warn("Error loading scheduled reports:", err);
        });

      } catch (err) {
        console.error("Error fetching report data:", err);
      } finally {
        setLoading(false);
      }
    };

    fetchData();
    return () => unsubscribeSchedule();
  }, []);

  // Prepopulate email when user data loads
  useEffect(() => {
    if (userData?.correo && !schedEmail) {
      setSchedEmail(userData.correo);
    }
  }, [userData, schedEmail]);

  // Unique list of options for filters derived from active inventory
  const distinctAreas = Array.from(new Set(equipos.map(e => e.area).filter(Boolean))).sort() as string[];
  const distinctMarcas = Array.from(new Set(equipos.map(e => e.marca).filter(Boolean))).sort() as string[];
  const distinctUbicaciones = Array.from(new Set(equipos.map(e => e.ubicacion).filter(Boolean))).sort() as string[];
  const distinctUsers = Array.from(new Set([
    ...equipos.map(e => e.usuarioAsignadoNombre),
    ...usuarios.map(u => u.nombreCompleto)
  ].filter(Boolean))).sort() as string[];

  // Quick Date Range Presets Handler
  const handleSetDatePreset = (preset: 'hoy' | 'mes' | 'trimestre' | 'anio' | 'todo') => {
    const now = new Date();
    if (preset === 'todo') {
      setFechaInicio('');
      setFechaFin('');
      return;
    }
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const day = String(now.getDate()).padStart(2, '0');
    const todayStr = `${year}-${month}-${day}`;
    setFechaFin(todayStr);

    if (preset === 'hoy') {
      setFechaInicio(todayStr);
    } else if (preset === 'mes') {
      setFechaInicio(`${year}-${month}-01`);
    } else if (preset === 'trimestre') {
      const threeMonthsAgo = new Date(now.getFullYear(), now.getMonth() - 3, now.getDate());
      const y = threeMonthsAgo.getFullYear();
      const m = String(threeMonthsAgo.getMonth() + 1).padStart(2, '0');
      const d = String(threeMonthsAgo.getDate()).padStart(2, '0');
      setFechaInicio(`${y}-${m}-${d}`);
    } else if (preset === 'anio') {
      setFechaInicio(`${year}-01-01`);
    }
  };

  // Reset all custom report filters
  const resetAllFilters = () => {
    setSearchQuery('');
    setFechaInicio('');
    setFechaFin('');
    setFilterEstado('Todos');
    setFilterArea('Todos');
    setFilterMarca('Todos');
    setFilterUsuario('Todos');
    setFilterUbicacion('Todos');
    setFilterOperatividad('Todos');
    setPreviewPage(1);
  };

  // Active filters count calculation
  const activeFiltersCount = [
    searchQuery.trim() ? 1 : 0,
    fechaInicio || fechaFin ? 1 : 0,
    filterEstado !== 'Todos' ? 1 : 0,
    filterArea !== 'Todos' ? 1 : 0,
    filterMarca !== 'Todos' ? 1 : 0,
    filterUsuario !== 'Todos' ? 1 : 0,
    filterUbicacion !== 'Todos' ? 1 : 0,
    filterOperatividad !== 'Todos' ? 1 : 0,
  ].reduce((a, b) => a + b, 0);

  // Statistics calculations
  const totalEquipos = equipos.length;
  const enUso = equipos.filter(e => e.estado === 'En uso').length;
  const disponible = equipos.filter(e => e.estado === 'Disponible').length;
  const enReparacion = equipos.filter(e => e.estado === 'En reparación').length;
  const baja = equipos.filter(e => e.estado === 'Dado de baja').length;

  const enUsoPct = totalEquipos > 0 ? (enUso / totalEquipos) * 100 : 0;
  const disponiblePct = totalEquipos > 0 ? (disponible / totalEquipos) * 100 : 0;
  const enReparacionPct = totalEquipos > 0 ? (enReparacion / totalEquipos) * 100 : 0;
  const bajaPct = totalEquipos > 0 ? (baja / totalEquipos) * 100 : 0;

  // Filter verification for date range matching
  const matchesDateRange = (e: Equipo) => {
    if (!fechaInicio && !fechaFin) return true;
    const dateObj = parseDateString(e.fechaCompra || e.creadoEn);
    if (!dateObj) return false;
    
    const time = dateObj.getTime();
    if (fechaInicio) {
      const start = new Date(fechaInicio + 'T00:00:00').getTime();
      if (time < start) return false;
    }
    if (fechaFin) {
      const end = new Date(fechaFin + 'T23:59:59').getTime();
      if (time > end) return false;
    }
    return true;
  };

  // Perform filtering on custom equipment dataset
  const filteredCustomEquipos = equipos.filter(e => {
    if (!matchesDateRange(e)) return false;
    if (filterEstado !== 'Todos' && e.estado !== filterEstado) return false;
    if (filterArea !== 'Todos' && e.area !== filterArea) return false;
    if (filterMarca !== 'Todos' && e.marca !== filterMarca) return false;
    if (filterUbicacion !== 'Todos' && e.ubicacion !== filterUbicacion) return false;
    if (filterOperatividad !== 'Todos' && (e.operatividad || 'Operativo') !== filterOperatividad) return false;

    if (filterUsuario !== 'Todos') {
      if (e.usuarioAsignadoNombre !== filterUsuario && e.usuarioAsignadoId !== filterUsuario) {
        return false;
      }
    }

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      const matchesSearch = 
        (e.serviceTag && e.serviceTag.toLowerCase().includes(q)) ||
        (e.numeroSerie && e.numeroSerie.toLowerCase().includes(q)) ||
        (e.marca && e.marca.toLowerCase().includes(q)) ||
        (e.modelo && e.modelo.toLowerCase().includes(q)) ||
        (e.nombreEquipo && e.nombreEquipo.toLowerCase().includes(q)) ||
        (e.usuarioAsignadoNombre && e.usuarioAsignadoNombre.toLowerCase().includes(q)) ||
        (e.area && e.area.toLowerCase().includes(q)) ||
        (e.procesador && e.procesador.toLowerCase().includes(q)) ||
        (e.observaciones && e.observaciones.toLowerCase().includes(q));
      if (!matchesSearch) return false;
    }

    return true;
  });

  // Filtered metrics
  const totalCostoFiltrado = filteredCustomEquipos.reduce((acc, item) => acc + (item.costo || 0), 0);
  const totalFiltradoEnUso = filteredCustomEquipos.filter(e => e.estado === 'En uso').length;
  const totalFiltradoDisponible = filteredCustomEquipos.filter(e => e.estado === 'Disponible').length;
  const totalFiltradoReparacion = filteredCustomEquipos.filter(e => e.estado === 'En reparación').length;
  const totalFiltradoBaja = filteredCustomEquipos.filter(e => e.estado === 'Dado de baja').length;

  // Preview Pagination
  const PREVIEW_ITEMS_PER_PAGE = 8;
  const totalPreviewPages = Math.ceil(filteredCustomEquipos.length / PREVIEW_ITEMS_PER_PAGE) || 1;
  const paginatedPreviewEquipos = filteredCustomEquipos.slice(
    (previewPage - 1) * PREVIEW_ITEMS_PER_PAGE,
    previewPage * PREVIEW_ITEMS_PER_PAGE
  );

  // Action: Export whole inventory
  const exportToExcel = () => {
    if (!isAdmin) {
      alert("Acceso denegado: Solo los administradores pueden descargar reportes.");
      return;
    }
    setExporting(true);
    try {
      const dataToExport = equipos.map(e => ({
        'Service Tag / S.N.': e.serviceTag || e.numeroSerie,
        'Marca': e.marca,
        'Modelo': e.modelo,
        'Procesador': e.procesador,
        'RAM': e.ram,
        'Tipo Almacenamiento': e.tipoAlmacenamiento,
        'Capacidad': e.capacidadAlmacenamiento,
        'Pantalla': e.tamanoPantalla,
        'Estado': e.estado,
        'Usuario Asignado': e.usuarioAsignadoNombre || 'No asignado',
        'Área': e.area || 'N/A',
        'Ubicación': e.ubicacion || 'N/A',
        'Fecha Compra': e.fechaCompra ? formatDate(e.fechaCompra) : 'N/A',
        'Vencimiento Garantía': e.fechaVencimientoGarantia ? formatDate(e.fechaVencimientoGarantia) : 'N/A',
        'Tipo Garantía': e.tipoGarantia || 'N/A',
        'Vencimiento Póliza': e.fechaVencimientoPoliza || e.vigenciaPolizaFin ? formatDate(e.fechaVencimientoPoliza || e.vigenciaPolizaFin) : 'N/A',
        'Número Factura': e.numeroFactura || 'N/A',
        'Proveedor': e.proveedor || 'N/A',
        'Costo': e.costo || 0,
        'Observaciones': e.observaciones || ''
      }));

      const ws = XLSX.utils.json_to_sheet(dataToExport);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "Inventario Completo");
      
      const date = new Date().toISOString().split('T')[0];
      XLSX.writeFile(wb, `inventario-general-${date}.xlsx`);
    } catch (error) {
      console.error("Error exporting to Excel:", error);
      alert("Hubo un error al generar el archivo Excel.");
    } finally {
      setTimeout(() => setExporting(false), 1000);
    }
  };

  // Action: Export Custom Report based on filters
  const exportCustomReport = () => {
    if (!isAdmin) {
      alert("Acceso denegado: Solo los administradores pueden descargar reportes.");
      return;
    }
    if (filteredCustomEquipos.length === 0) {
      alert("No hay equipos que coincidan con los filtros seleccionados.");
      return;
    }
    setExporting(true);
    try {
      const dataToExport = filteredCustomEquipos.map(e => ({
        'Service Tag / S.N.': e.serviceTag || e.numeroSerie,
        'Marca': e.marca,
        'Modelo': e.modelo,
        'Estado': e.estado,
        'Área': e.area || 'N/A',
        'Usuario Asignado': e.usuarioAsignadoNombre || 'No asignado',
        'Fecha Compra': e.fechaCompra ? formatDate(e.fechaCompra) : 'N/A',
        'Procesador': e.procesador,
        'RAM': e.ram,
        'Almacenamiento': `${e.tipoAlmacenamiento} ${e.capacidadAlmacenamiento}`,
        'Garantía Vence': e.fechaVencimientoGarantia ? formatDate(e.fechaVencimientoGarantia) : 'N/A',
        'Costo': e.costo || 0,
        'Ubicación': e.ubicacion || 'N/A'
      }));

      const ws = XLSX.utils.json_to_sheet(dataToExport);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "Reporte Filtrado");
      
      const date = new Date().toISOString().split('T')[0];
      XLSX.writeFile(wb, `reporte-personalizado-${date}.xlsx`);
    } catch (error) {
      console.error("Error exporting custom report:", error);
      alert("Hubo un error al generar el reporte filtrado.");
    } finally {
      setTimeout(() => setExporting(false), 1000);
    }
  };

  // Dynamic Frequent Reports Actions
  const handleFrequentReport = (type: string) => {
    if (equipos.length === 0) {
      alert("No hay datos en el inventario para generar el reporte.");
      return;
    }

    try {
      let dataToExport: any[] = [];
      let sheetName = "Reporte";
      let fileName = "reporte";

      if (type === 'area') {
        const sorted = [...equipos].sort((a, b) => (a.area || '').localeCompare(b.area || ''));
        dataToExport = sorted.map(e => ({
          'Área': e.area || 'Sin área asignada',
          'Ubicación': e.ubicacion || 'N/A',
          'Service Tag / S.N.': e.serviceTag || e.numeroSerie,
          'Marca': e.marca,
          'Modelo': e.modelo,
          'Estado': e.estado,
          'Usuario Asignado': e.usuarioAsignadoNombre || 'No asignado'
        }));
        sheetName = "Equipos por Área";
        fileName = "equipos-por-area";
      } 
      else if (type === 'usuario') {
        const sorted = [...equipos].sort((a, b) => (a.usuarioAsignadoNombre || '').localeCompare(b.usuarioAsignadoNombre || ''));
        dataToExport = sorted.map(e => ({
          'Usuario Asignado': e.usuarioAsignadoNombre || 'No asignado',
          'Área': e.area || 'N/A',
          'Service Tag / S.N.': e.serviceTag || e.numeroSerie,
          'Marca': e.marca,
          'Modelo': e.modelo,
          'Estado': e.estado
        }));
        sheetName = "Equipos por Usuario";
        fileName = "equipos-por-usuario";
      } 
      else if (type === 'garantias') {
        const filtered = equipos.filter(e => e.fechaVencimientoGarantia);
        const sorted = filtered.sort((a, b) => (a.fechaVencimientoGarantia || '').localeCompare(b.fechaVencimientoGarantia || ''));
        dataToExport = sorted.map(e => ({
          'Service Tag / S.N.': e.serviceTag || e.numeroSerie,
          'Marca': e.marca,
          'Modelo': e.modelo,
          'Vencimiento Garantía': e.fechaVencimientoGarantia ? formatDate(e.fechaVencimientoGarantia) : 'N/A',
          'Proveedor Garantía': e.proveedorGarantia || 'N/A',
          'Tipo Garantía': e.tipoGarantia || 'N/A',
          'Estado': e.estado,
          'Usuario Asignado': e.usuarioAsignadoNombre || 'No asignado'
        }));
        sheetName = "Garantías por Vencer";
        fileName = "garantias-por-vencer";
      } 
      else if (type === 'mantenimiento') {
        dataToExport = equipos.map(e => ({
          'Service Tag / S.N.': e.serviceTag || e.numeroSerie,
          'Marca': e.marca,
          'Modelo': e.modelo,
          'Estado': e.estado,
          'Operatividad': e.operatividad || 'Operativo',
          'Procesador': e.procesador,
          'RAM': e.ram,
          'Almacenamiento': `${e.tipoAlmacenamiento} ${e.capacidadAlmacenamiento}`,
          'Tiene Antivirus': e.tieneAntivirus ? 'Sí' : 'No',
          'Vigencia Antivirus': e.antivirusVigencia || 'N/A',
          'Observaciones': e.observaciones || ''
        }));
        sheetName = "Mantenimiento e Info Técnica";
        fileName = "mantenimiento-tecnico";
      } 
      else if (type === 'bajas') {
        const filtered = equipos.filter(e => e.estado === 'Dado de baja');
        dataToExport = filtered.map(e => ({
          'Service Tag / S.N.': e.serviceTag || e.numeroSerie,
          'Marca': e.marca,
          'Modelo': e.modelo,
          'Fecha Compra': e.fechaCompra ? formatDate(e.fechaCompra) : 'N/A',
          'Costo': e.costo || 0,
          'Proveedor': e.proveedor || 'N/A',
          'Observaciones': e.observaciones || ''
        }));
        sheetName = "Equipos Dados de Baja";
        fileName = "equipos-dados-baja";
      } 
      else if (type === 'completo') {
        exportToExcel();
        return;
      }

      if (dataToExport.length === 0) {
        alert("No se encontraron registros para este tipo de reporte.");
        return;
      }

      const ws = XLSX.utils.json_to_sheet(dataToExport);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, sheetName);
      XLSX.writeFile(wb, `reporte-${fileName}.xlsx`);

    } catch (error) {
      console.error("Error generating frequent report:", error);
      alert("Ocurrió un error al generar este reporte.");
    }
  };

  // Submit: Schedule Report
  const handleSaveSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!schedEmail) {
      alert("Por favor introduce un correo de destino.");
      return;
    }

    setSavingSchedule(true);
    try {
      await addDoc(collection(db, 'reportes_programados'), {
        tipoReporte: schedReportType,
        frecuencia: schedFrequency,
        formato: schedFormat,
        correo: schedEmail,
        creadoPor: userData?.nombreCompleto || 'Usuario',
        creadoEn: new Date()
      });

      alert("¡Reporte programado con éxito!");
      setShowScheduleModal(false);
    } catch (err) {
      console.error("Error saving schedule:", err);
      alert("Hubo un error al programar el reporte.");
    } finally {
      setSavingSchedule(false);
    }
  };

  // Delete: Scheduled Report
  const handleDeleteSchedule = async (id: string) => {
    if (!window.confirm("¿Seguro que deseas cancelar esta programación de reporte?")) return;
    try {
      await deleteDoc(doc(db, 'reportes_programados', id));
      alert("Programación cancelada.");
    } catch (err) {
      console.error("Error deleting scheduled report:", err);
      alert("Error al cancelar la programación.");
    }
  };

  // Submit: Support request ticket creation
  const handleSendSupportRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supportSubject || !supportMessage) {
      alert("Por favor completa el asunto y detalle de tu solicitud.");
      return;
    }

    setSendingSupport(true);
    try {
      // Add support ticket directly to the 'tickets' collection to maintain integration integrity
      await addDoc(collection(db, 'tickets'), {
        folio: `REP-${Math.floor(1000 + Math.random() * 9000)}`,
        tipo: 'Reporte Especial',
        estado: 'Abierto',
        fechaApertura: new Date(),
        resumen: supportSubject,
        descripcion: supportMessage,
        usuarioAsignadoNombre: 'Soporte TI',
        reportadoPorNombre: userData?.nombreCompleto || 'Usuario',
        reportadoPorEmail: userData?.correo || 'desarrollo@desarrollofcs.mx',
        creadoEn: new Date()
      });

      setSupportSuccess(true);
      setSupportSubject('');
      setSupportMessage('');
      setTimeout(() => {
        setSupportSuccess(false);
        setShowSupportModal(false);
      }, 2500);

    } catch (err) {
      console.error("Error creating support ticket:", err);
      alert("Hubo un error al enviar tu solicitud de soporte.");
    } finally {
      setSendingSupport(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Title & Quick Actions Row */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-slate-900 dark:text-white tracking-tight">Reportes y Exportación</h2>
          <p className="mt-1 text-slate-500 dark:text-slate-400 text-sm">Genera informes detallados del inventario en formato Excel.</p>
        </div>

        <div>
          <button
            onClick={() => setShowScheduleModal(true)}
            className="flex items-center justify-center gap-2 rounded-xl border border-slate-250 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 px-4 py-2.5 text-xs font-bold text-slate-700 dark:text-slate-200 transition-all shadow-sm cursor-pointer"
          >
            <Clock size={15} className="text-slate-500" />
            Programar reportes
          </button>
        </div>
      </div>

      {/* Main Grid: General Report and Live Statistics */}
      <div className="grid gap-6 lg:grid-cols-2">
        {/* Card 1: General Inventory Report Download */}
        <div className="rounded-3xl border border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 md:p-8 shadow-sm flex flex-col justify-between">
          <div>
            <div className="mb-6 flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400">
              <FileSpreadsheet size={28} />
            </div>
            <h3 className="mb-2 text-lg font-bold text-slate-900 dark:text-white">Informe General de Inventario</h3>
            <p className="mb-6 text-slate-500 dark:text-slate-400 text-sm leading-relaxed">
              Descarga un archivo .xlsx completo con todos los campos técnicos, estados y asignaciones de los equipos registrados.
            </p>
            
            <div className="space-y-3.5 mb-8">
              <div className="flex items-center gap-3 text-xs font-semibold text-slate-700 dark:text-slate-300">
                <CheckCircle size={16} className="text-emerald-500" />
                <span>Incluye detalles de hardware (CPU, RAM, Disco)</span>
              </div>
              <div className="flex items-center gap-3 text-xs font-semibold text-slate-700 dark:text-slate-300">
                <CheckCircle size={16} className="text-emerald-500" />
                <span>Incluye estados de garantía y pólizas</span>
              </div>
              <div className="flex items-center gap-3 text-xs font-semibold text-slate-700 dark:text-slate-300">
                <CheckCircle size={16} className="text-emerald-500" />
                <span>Incluye usuarios asignados y áreas</span>
              </div>
            </div>
          </div>

          {!isAdmin ? (
            <div className="flex w-full items-center justify-center gap-2.5 rounded-xl bg-amber-50/50 dark:bg-amber-950/20 border border-amber-200/40 dark:border-amber-900/40 p-3.5 font-bold text-amber-800 dark:text-amber-400 text-xs tracking-wide">
              <span className="h-2 w-2 rounded-full bg-amber-500 animate-pulse shrink-0" />
              Disponible únicamente para Administradores
            </div>
          ) : (
            <button 
              onClick={exportToExcel}
              disabled={exporting || loading || totalEquipos === 0}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 dark:bg-emerald-700 py-3 font-bold text-white shadow-sm hover:bg-emerald-700 dark:hover:bg-emerald-600 transition-all disabled:opacity-40 text-xs cursor-pointer h-[44px]"
            >
              {exporting ? (
                <>
                  <Loader2 size={16} className="animate-spin" />
                  <span>Generando informe...</span>
                </>
              ) : (
                <>
                  <Download size={16} />
                  <span>Descargar informe Excel (.xlsx)</span>
                </>
              )}
            </button>
          )}
        </div>

        {/* Card 2: Interactive Statistics Summary */}
        <div className="rounded-3xl border border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 md:p-8 shadow-sm flex flex-col justify-between">
          <div>
            <div className="mb-6 flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400">
              <FileText size={28} />
            </div>
            <h3 className="mb-2 text-lg font-bold text-slate-900 dark:text-white">Resumen Estadístico</h3>
            <p className="mb-6 text-slate-500 dark:text-slate-400 text-sm leading-relaxed">
              Vista previa de la composición de tu inventario actual.
            </p>

            <div className="space-y-5">
              {/* Total Teams Header */}
              <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
                <span className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-widest">Total Equipos</span>
                <span className="text-3xl font-black text-slate-800 dark:text-white">{totalEquipos}</span>
              </div>

              {/* Stacked Percentage Progress Bar */}
              <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800 flex gap-[2px]">
                {enUsoPct > 0 && (
                  <div className="bg-emerald-500 h-full rounded-l-full" style={{ width: `${enUsoPct}%` }} title={`En uso: ${enUso}`} />
                )}
                {disponiblePct > 0 && (
                  <div className="bg-blue-500 h-full" style={{ width: `${disponiblePct}%` }} title={`Disponible: ${disponible}`} />
                )}
                {enReparacionPct > 0 && (
                  <div className="bg-amber-500 h-full" style={{ width: `${enReparacionPct}%` }} title={`En reparación: ${enReparacion}`} />
                )}
                {bajaPct > 0 && (
                  <div className="bg-slate-400 h-full rounded-r-full" style={{ width: `${bajaPct}%` }} title={`Dados de baja: ${baja}`} />
                )}
              </div>

              {/* Status Breakdown Legend Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
                <div>
                  <div className="flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full bg-emerald-500 shrink-0" />
                    <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">En uso</span>
                  </div>
                  <div className="text-sm font-bold text-slate-800 dark:text-white pl-3.5 mt-0.5">
                    {enUso} <span className="text-[10px] text-slate-400 font-medium">({Math.round(enUsoPct)}%)</span>
                  </div>
                </div>

                <div>
                  <div className="flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full bg-blue-500 shrink-0" />
                    <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">Disponibles</span>
                  </div>
                  <div className="text-sm font-bold text-slate-800 dark:text-white pl-3.5 mt-0.5">
                    {disponible} <span className="text-[10px] text-slate-400 font-medium">({Math.round(disponiblePct)}%)</span>
                  </div>
                </div>

                <div>
                  <div className="flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full bg-amber-500 shrink-0" />
                    <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">En reparación</span>
                  </div>
                  <div className="text-sm font-bold text-slate-800 dark:text-white pl-3.5 mt-0.5">
                    {enReparacion} <span className="text-[10px] text-slate-400 font-medium">({Math.round(enReparacionPct)}%)</span>
                  </div>
                </div>

                <div>
                  <div className="flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full bg-slate-400 shrink-0" />
                    <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">Bajas</span>
                  </div>
                  <div className="text-sm font-bold text-slate-800 dark:text-white pl-3.5 mt-0.5">
                    {baja} <span className="text-[10px] text-slate-400 font-medium">({Math.round(bajaPct)}%)</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Section: Custom Interactive Reports */}
      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-lg font-bold text-slate-900 dark:text-white tracking-tight">Reportes personalizados</h3>
              {activeFiltersCount > 0 && (
                <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-blue-100 text-blue-700 dark:bg-blue-900/50 dark:text-blue-300">
                  {activeFiltersCount} {activeFiltersCount === 1 ? 'filtro activo' : 'filtros activos'}
                </span>
              )}
            </div>
            <p className="text-slate-500 dark:text-slate-400 text-xs mt-0.5">Filtra, busca y previsualiza los equipos en tiempo real antes de exportar a Excel.</p>
          </div>

          <div className="flex items-center gap-2 self-start sm:self-auto">
            {activeFiltersCount > 0 && (
              <button
                onClick={resetAllFilters}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-bold text-slate-600 dark:text-slate-300 transition-all cursor-pointer shadow-sm"
                title="Restablecer todos los filtros"
              >
                <FilterX size={14} className="text-slate-400" />
                <span>Limpiar filtros</span>
              </button>
            )}

            <button
              onClick={() => {
                setShowPreviewTable(!showPreviewTable);
                setPreviewPage(1);
              }}
              className={cn(
                "flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl border text-xs font-bold transition-all cursor-pointer shadow-sm",
                showPreviewTable
                  ? "bg-slate-900 text-white border-slate-900 dark:bg-white dark:text-slate-900 dark:border-white"
                  : "bg-white text-slate-700 border-slate-200 dark:bg-slate-900 dark:text-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800"
              )}
            >
              {showPreviewTable ? <EyeOff size={14} /> : <Eye size={14} />}
              <span>{showPreviewTable ? 'Ocultar vista previa' : 'Ver vista previa'}</span>
            </button>
          </div>
        </div>

        {/* Filter Selection Panel Container */}
        <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl shadow-sm border border-slate-100 dark:border-slate-800 space-y-4">
          
          {/* Top Row: Search Input & Date Presets */}
          <div className="flex flex-col lg:flex-row gap-3 items-stretch lg:items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800/80">
            {/* Free Search Field */}
            <div className="relative flex-1">
              <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setPreviewPage(1);
                }}
                placeholder="Buscar por Service Tag, Serie, Marca, Modelo, Usuario u Observaciones..."
                className="w-full pl-9 pr-8 py-2 text-xs font-medium rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white dark:focus:bg-slate-900 transition-all"
              />
              {searchQuery && (
                <button
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-0.5 rounded-full cursor-pointer"
                >
                  <X size={13} />
                </button>
              )}
            </div>

            {/* Quick Date Range Presets */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 lg:pb-0 shrink-0 text-xs">
              <span className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider mr-1 hidden xl:inline">
                Atajos fecha:
              </span>
              <button
                onClick={() => handleSetDatePreset('todo')}
                className={cn(
                  "px-2.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer whitespace-nowrap",
                  !fechaInicio && !fechaFin
                    ? "bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-400 border border-blue-200/60 dark:border-blue-900/40"
                    : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700"
                )}
              >
                Todo
              </button>
              <button
                onClick={() => handleSetDatePreset('hoy')}
                className="px-2.5 py-1 rounded-lg text-xs font-bold bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700 transition-all cursor-pointer whitespace-nowrap"
              >
                Hoy
              </button>
              <button
                onClick={() => handleSetDatePreset('mes')}
                className="px-2.5 py-1 rounded-lg text-xs font-bold bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700 transition-all cursor-pointer whitespace-nowrap"
              >
                Este Mes
              </button>
              <button
                onClick={() => handleSetDatePreset('trimestre')}
                className="px-2.5 py-1 rounded-lg text-xs font-bold bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700 transition-all cursor-pointer whitespace-nowrap"
              >
                Últimos 3 Meses
              </button>
              <button
                onClick={() => handleSetDatePreset('anio')}
                className="px-2.5 py-1 rounded-lg text-xs font-bold bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700 transition-all cursor-pointer whitespace-nowrap"
              >
                Año Actual
              </button>
            </div>
          </div>

          {/* Grid for Dropdowns & Inputs */}
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-7 gap-3">
            
            {/* 1. Date Range Inputs */}
            <div className="flex flex-col sm:col-span-2 md:col-span-1 lg:col-span-2 xl:col-span-2">
              <label className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider mb-1 flex items-center gap-1 px-0.5">
                <Calendar size={11} className="text-slate-400" />
                <span>Rango de fechas</span>
              </label>
              <div className="relative flex items-center rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5 focus-within:ring-2 focus-within:ring-blue-500 focus-within:bg-white dark:focus-within:bg-slate-900 transition-all h-[38px]">
                <input 
                  type="date"
                  value={fechaInicio}
                  onChange={(e) => {
                    setFechaInicio(e.target.value);
                    setPreviewPage(1);
                  }}
                  className="bg-transparent text-slate-700 dark:text-slate-200 outline-none text-xs w-full cursor-pointer font-semibold"
                  title="Fecha inicio"
                />
                <span className="text-slate-400 dark:text-slate-600 mx-1 font-bold">-</span>
                <input 
                  type="date"
                  value={fechaFin}
                  onChange={(e) => {
                    setFechaFin(e.target.value);
                    setPreviewPage(1);
                  }}
                  className="bg-transparent text-slate-700 dark:text-slate-200 outline-none text-xs w-full cursor-pointer font-semibold"
                  title="Fecha fin"
                />
              </div>
            </div>

            {/* 2. Estado Selector */}
            <div className="flex flex-col">
              <label className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider mb-1 flex items-center gap-1 px-0.5">
                <Shield size={11} className="text-slate-400" />
                <span>Estado</span>
              </label>
              <select
                value={filterEstado}
                onChange={(e) => {
                  setFilterEstado(e.target.value);
                  setPreviewPage(1);
                }}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 focus:ring-2 focus:ring-blue-500 focus:bg-white dark:focus:bg-slate-900 transition-all cursor-pointer outline-none h-[38px] truncate"
              >
                <option value="Todos">Todos los estados</option>
                <option value="En uso">En uso</option>
                <option value="Disponible">Disponibles</option>
                <option value="En reparación">En reparación</option>
                <option value="Dado de baja">Dado de baja</option>
              </select>
            </div>

            {/* 3. Area Selector */}
            <div className="flex flex-col">
              <label className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider mb-1 flex items-center gap-1 px-0.5">
                <Building2 size={11} className="text-slate-400" />
                <span>Área</span>
              </label>
              <select
                value={filterArea}
                onChange={(e) => {
                  setFilterArea(e.target.value);
                  setPreviewPage(1);
                }}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 focus:ring-2 focus:ring-blue-500 focus:bg-white dark:focus:bg-slate-900 transition-all cursor-pointer outline-none h-[38px] truncate"
              >
                <option value="Todos">Todas las áreas</option>
                {distinctAreas.map(area => (
                  <option key={area} value={area} title={area}>{area}</option>
                ))}
              </select>
            </div>

            {/* 4. Marca Selector */}
            <div className="flex flex-col">
              <label className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider mb-1 flex items-center gap-1 px-0.5">
                <Tag size={11} className="text-slate-400" />
                <span>Marca</span>
              </label>
              <select
                value={filterMarca}
                onChange={(e) => {
                  setFilterMarca(e.target.value);
                  setPreviewPage(1);
                }}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 focus:ring-2 focus:ring-blue-500 focus:bg-white dark:focus:bg-slate-900 transition-all cursor-pointer outline-none h-[38px] truncate"
              >
                <option value="Todos">Todas las marcas</option>
                {distinctMarcas.map(marca => (
                  <option key={marca} value={marca} title={marca}>{marca}</option>
                ))}
              </select>
            </div>

            {/* 5. Usuario Selector */}
            <div className="flex flex-col">
              <label className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider mb-1 flex items-center gap-1 px-0.5">
                <User size={11} className="text-slate-400" />
                <span>Usuario</span>
              </label>
              <select
                value={filterUsuario}
                onChange={(e) => {
                  setFilterUsuario(e.target.value);
                  setPreviewPage(1);
                }}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 focus:ring-2 focus:ring-blue-500 focus:bg-white dark:focus:bg-slate-900 transition-all cursor-pointer outline-none h-[38px] truncate"
              >
                <option value="Todos">Todos los colaboradores</option>
                {distinctUsers.map(user => (
                  <option key={user} value={user} title={user}>{user}</option>
                ))}
              </select>
            </div>

            {/* 6. Ubicación Selector */}
            <div className="flex flex-col">
              <label className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider mb-1 flex items-center gap-1 px-0.5">
                <MapPin size={11} className="text-slate-400" />
                <span>Ubicación</span>
              </label>
              <select
                value={filterUbicacion}
                onChange={(e) => {
                  setFilterUbicacion(e.target.value);
                  setPreviewPage(1);
                }}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 focus:ring-2 focus:ring-blue-500 focus:bg-white dark:focus:bg-slate-900 transition-all cursor-pointer outline-none h-[38px] truncate"
              >
                <option value="Todos">Todas las ubicaciones</option>
                {distinctUbicaciones.map(ub => (
                  <option key={ub} value={ub} title={ub}>{ub}</option>
                ))}
              </select>
            </div>

          </div>

          {/* Active Filter Chips & Summary Bar */}
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 pt-3 border-t border-slate-100 dark:border-slate-800">
            {/* Filter Stats Metrics */}
            <div className="flex items-center gap-3 flex-wrap">
              <div className="flex items-center gap-1.5 px-3 py-1 bg-slate-100 dark:bg-slate-800 rounded-lg text-xs font-bold text-slate-700 dark:text-slate-200">
                <span>Resultados:</span>
                <span className="font-mono text-blue-600 dark:text-blue-400">{filteredCustomEquipos.length}</span>
                <span className="text-[10px] text-slate-400 font-normal">de {totalEquipos}</span>
              </div>

              {totalCostoFiltrado > 0 && (
                <div className="flex items-center gap-1 px-2.5 py-1 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200/60 dark:border-emerald-900/40 rounded-lg text-xs font-bold text-emerald-700 dark:text-emerald-300">
                  <DollarSign size={13} className="shrink-0" />
                  <span>Costo total:</span>
                  <span className="font-mono">${totalCostoFiltrado.toLocaleString('es-MX')} MXN</span>
                </div>
              )}

              {/* Status Breakdown Pills */}
              <div className="hidden lg:flex items-center gap-2 text-[10px] font-bold text-slate-500 dark:text-slate-400">
                <span className="flex items-center gap-1">
                  <span className="h-2 w-2 rounded-full bg-emerald-500" />
                  {totalFiltradoEnUso} uso
                </span>
                <span className="flex items-center gap-1">
                  <span className="h-2 w-2 rounded-full bg-blue-500" />
                  {totalFiltradoDisponible} disp
                </span>
                <span className="flex items-center gap-1">
                  <span className="h-2 w-2 rounded-full bg-amber-500" />
                  {totalFiltradoReparacion} rep
                </span>
                {totalFiltradoBaja > 0 && (
                  <span className="flex items-center gap-1">
                    <span className="h-2 w-2 rounded-full bg-slate-400" />
                    {totalFiltradoBaja} baja
                  </span>
                )}
              </div>
            </div>

            {/* Excel Download Button */}
            <div className="w-full sm:w-auto shrink-0 flex items-center gap-2">
              <button
                onClick={exportCustomReport}
                disabled={!isAdmin || filteredCustomEquipos.length === 0 || exporting}
                className="w-full sm:w-auto flex items-center justify-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-700 dark:bg-blue-700 dark:hover:bg-blue-600 disabled:opacity-40 px-5 py-2 text-xs font-bold text-white transition-all shadow-md hover:shadow-blue-500/20 h-[38px] cursor-pointer whitespace-nowrap"
              >
                <FileSpreadsheet size={15} />
                <span>Generar reporte Excel</span>
                <span className="text-[10px] bg-white/20 px-1.5 py-0.5 rounded-md font-mono">{filteredCustomEquipos.length}</span>
              </button>
            </div>
          </div>

        </div>

        {/* Live Interactive Preview Table (Collapsible) */}
        <AnimatePresence>
          {showPreviewTable && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              className="overflow-hidden bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm"
            >
              <div className="p-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between bg-slate-50/50 dark:bg-slate-950/50">
                <div className="flex items-center gap-2">
                  <TableIcon size={15} className="text-blue-600 dark:text-blue-400" />
                  <h4 className="font-bold text-xs text-slate-800 dark:text-slate-200 uppercase tracking-wider">
                    Vista previa de la información ({filteredCustomEquipos.length} registros)
                  </h4>
                </div>
                <span className="text-[11px] font-medium text-slate-400">
                  Mostrando página {previewPage} de {totalPreviewPages}
                </span>
              </div>

              {filteredCustomEquipos.length === 0 ? (
                <div className="p-8 text-center text-slate-400 text-xs">
                  No hay ningún equipo que coincida con los filtros seleccionados.
                </div>
              ) : (
                <>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50 dark:bg-slate-900/80 text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider border-b border-slate-100 dark:border-slate-800">
                        <tr>
                          <th className="px-4 py-3">Service Tag / S.N.</th>
                          <th className="px-4 py-3">Equipo / Marca</th>
                          <th className="px-4 py-3">Estado</th>
                          <th className="px-4 py-3">Área</th>
                          <th className="px-4 py-3">Usuario Asignado</th>
                          <th className="px-4 py-3">Ubicación</th>
                          <th className="px-4 py-3 text-right">Costo</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-medium text-slate-700 dark:text-slate-200">
                        {paginatedPreviewEquipos.map((e) => (
                          <tr key={e.id} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/40 transition-colors">
                            <td className="px-4 py-3 font-mono font-bold text-blue-600 dark:text-blue-400">
                              {e.serviceTag || e.numeroSerie || 'N/A'}
                            </td>
                            <td className="px-4 py-3">
                              <div className="font-bold text-slate-900 dark:text-white">{e.marca} {e.modelo}</div>
                              <div className="text-[10px] text-slate-400">{e.procesador || 'N/A'}</div>
                            </td>
                            <td className="px-4 py-3">
                              <span className={cn(
                                "inline-block rounded-full px-2 py-0.5 text-[10px] font-bold",
                                e.estado === 'En uso' && "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-400 border border-emerald-200/50",
                                e.estado === 'Disponible' && "bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-400 border border-blue-200/50",
                                e.estado === 'En reparación' && "bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-400 border border-amber-200/50",
                                e.estado === 'Dado de baja' && "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400 border border-slate-200"
                              )}>
                                {e.estado}
                              </span>
                            </td>
                            <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                              {e.area || 'Sin área'}
                            </td>
                            <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                              {e.usuarioAsignadoNombre || 'No asignado'}
                            </td>
                            <td className="px-4 py-3 text-slate-500 dark:text-slate-400 text-[11px]">
                              {e.ubicacion || 'N/A'}
                            </td>
                            <td className="px-4 py-3 text-right font-mono font-bold text-slate-800 dark:text-slate-200">
                              {e.costo ? `$${e.costo.toLocaleString('es-MX')}` : '-'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {/* Table Pagination Controls */}
                  {totalPreviewPages > 1 && (
                    <div className="p-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between bg-slate-50/30 dark:bg-slate-950/30 text-xs">
                      <span className="text-slate-500 font-medium">
                        Registros {(previewPage - 1) * PREVIEW_ITEMS_PER_PAGE + 1} - {Math.min(previewPage * PREVIEW_ITEMS_PER_PAGE, filteredCustomEquipos.length)} de {filteredCustomEquipos.length}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          onClick={() => setPreviewPage(p => Math.max(1, p - 1))}
                          disabled={previewPage === 1}
                          className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30 cursor-pointer"
                          title="Página anterior"
                        >
                          <ChevronLeft size={14} />
                        </button>
                        <span className="px-2 font-bold text-slate-700 dark:text-slate-200">
                          {previewPage} / {totalPreviewPages}
                        </span>
                        <button
                          onClick={() => setPreviewPage(p => Math.min(totalPreviewPages, p + 1))}
                          disabled={previewPage === totalPreviewPages}
                          className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30 cursor-pointer"
                          title="Página siguiente"
                        >
                          <ChevronRight size={14} />
                        </button>
                      </div>
                    </div>
                  )}
                </>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Section: Frequently Requested Pre-compiled Reports */}
      <div className="space-y-3.5">
        <div>
          <h3 className="text-lg font-bold text-slate-900 dark:text-white tracking-tight">Reportes frecuentes</h3>
          <p className="text-slate-500 dark:text-slate-400 text-xs text-slate-500">Genera reportes de accesos, mantenimiento, bajas o inventario.</p>
        </div>

        {/* 3x2 Grid for Frequent templates */}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {/* Card 1: Equipos por Área */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 p-5 shadow-sm hover:shadow-md hover:border-slate-200 dark:hover:border-slate-700 transition-all flex flex-col justify-between">
            <div>
              <div className="h-10 w-10 rounded-xl bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400 flex items-center justify-center mb-4 shrink-0">
                <Monitor size={18} />
              </div>
              <h4 className="font-bold text-sm text-slate-800 dark:text-white mb-1.5">Equipos por Área</h4>
              <p className="text-slate-400 dark:text-slate-500 text-xs leading-relaxed mb-4">
                Resumen de equipos agrupados por área.
              </p>
            </div>
            <button
              onClick={() => handleFrequentReport('area')}
              className="flex items-center gap-1.5 text-xs font-bold text-blue-600 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300 cursor-pointer self-start transition-all"
            >
              <span>Generar</span>
              <ArrowRight size={13} />
            </button>
          </div>

          {/* Card 2: Equipos por Usuario */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 p-5 shadow-sm hover:shadow-md hover:border-slate-200 dark:hover:border-slate-700 transition-all flex flex-col justify-between">
            <div>
              <div className="h-10 w-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mb-4 shrink-0">
                <User size={18} />
              </div>
              <h4 className="font-bold text-sm text-slate-800 dark:text-white mb-1.5">Equipos por Usuario</h4>
              <p className="text-slate-400 dark:text-slate-500 text-xs leading-relaxed mb-4">
                Listado de equipos asignados por usuario.
              </p>
            </div>
            <button
              onClick={() => handleFrequentReport('usuario')}
              className="flex items-center gap-1.5 text-xs font-bold text-blue-600 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300 cursor-pointer self-start transition-all"
            >
              <span>Generar</span>
              <ArrowRight size={13} />
            </button>
          </div>

          {/* Card 3: Garantías por Vencer */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 p-5 shadow-sm hover:shadow-md hover:border-slate-200 dark:hover:border-slate-700 transition-all flex flex-col justify-between">
            <div>
              <div className="h-10 w-10 rounded-xl bg-purple-50 dark:bg-purple-950/40 text-purple-600 dark:text-purple-400 flex items-center justify-center mb-4 shrink-0">
                <Shield size={18} />
              </div>
              <h4 className="font-bold text-sm text-slate-800 dark:text-white mb-1.5">Garantías por Vencer</h4>
              <p className="text-slate-400 dark:text-slate-500 text-xs leading-relaxed mb-4">
                Equipos con garantías próximas a vencer.
              </p>
            </div>
            <button
              onClick={() => handleFrequentReport('garantias')}
              className="flex items-center gap-1.5 text-xs font-bold text-blue-600 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300 cursor-pointer self-start transition-all"
            >
              <span>Generar</span>
              <ArrowRight size={13} />
            </button>
          </div>

          {/* Card 4: Mantenimientos */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 p-5 shadow-sm hover:shadow-md hover:border-slate-200 dark:hover:border-slate-700 transition-all flex flex-col justify-between">
            <div>
              <div className="h-10 w-10 rounded-xl bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400 flex items-center justify-center mb-4 shrink-0">
                <Wrench size={18} />
              </div>
              <h4 className="font-bold text-sm text-slate-800 dark:text-white mb-1.5">Mantenimientos</h4>
              <p className="text-slate-400 dark:text-slate-500 text-xs leading-relaxed mb-4">
                Historial y pendientes de mantenimiento.
              </p>
            </div>
            <button
              onClick={() => handleFrequentReport('mantenimiento')}
              className="flex items-center gap-1.5 text-xs font-bold text-blue-600 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300 cursor-pointer self-start transition-all"
            >
              <span>Generar</span>
              <ArrowRight size={13} />
            </button>
          </div>

          {/* Card 5: Equipos Dados de Baja */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 p-5 shadow-sm hover:shadow-md hover:border-slate-200 dark:hover:border-slate-700 transition-all flex flex-col justify-between">
            <div>
              <div className="h-10 w-10 rounded-xl bg-red-50 dark:bg-red-950/40 text-red-600 dark:text-red-400 flex items-center justify-center mb-4 shrink-0">
                <Trash2 size={18} />
              </div>
              <h4 className="font-bold text-sm text-slate-800 dark:text-white mb-1.5">Equipos Dados de Baja</h4>
              <p className="text-slate-400 dark:text-slate-500 text-xs leading-relaxed mb-4">
                Listado de equipos dados de baja.
              </p>
            </div>
            <button
              onClick={() => handleFrequentReport('bajas')}
              className="flex items-center gap-1.5 text-xs font-bold text-blue-600 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300 cursor-pointer self-start transition-all"
            >
              <span>Generar</span>
              <ArrowRight size={13} />
            </button>
          </div>

          {/* Card 6: Inventario Completo */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 p-5 shadow-sm hover:shadow-md hover:border-slate-200 dark:hover:border-slate-700 transition-all flex flex-col justify-between">
            <div>
              <div className="h-10 w-10 rounded-xl bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400 flex items-center justify-center mb-4 shrink-0">
                <BarChart3 size={18} />
              </div>
              <h4 className="font-bold text-sm text-slate-800 dark:text-white mb-1.5">Inventario Completo</h4>
              <p className="text-slate-400 dark:text-slate-500 text-xs leading-relaxed mb-4">
                Reporte completo de todo el inventario.
              </p>
            </div>
            <button
              onClick={() => handleFrequentReport('completo')}
              className="flex items-center gap-1.5 text-xs font-bold text-blue-600 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300 cursor-pointer self-start transition-all"
            >
              <span>Generar</span>
              <ArrowRight size={13} />
            </button>
          </div>
        </div>
      </div>

      {/* Footer Banner Callout */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-4 p-5 rounded-2xl border border-blue-100 dark:border-blue-900 bg-blue-50/50 dark:bg-blue-950/20 shadow-sm">
        <div className="flex items-start sm:items-center gap-3.5">
          <div className="h-9 w-9 rounded-full bg-blue-500 text-white flex items-center justify-center shrink-0 shadow-sm shadow-blue-500/10">
            <Info size={18} />
          </div>
          <div>
            <h4 className="font-bold text-slate-800 dark:text-white text-sm">¿Necesitas un reporte personalizado?</h4>
            <p className="text-slate-500 dark:text-slate-400 text-xs mt-0.5 leading-relaxed">
              Si requieres información específica que no está en la lista, puedes contactar al soporte técnico.
            </p>
          </div>
        </div>

        <button
          onClick={() => setShowSupportModal(true)}
          className="flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 px-4 py-2 text-xs font-bold text-slate-700 dark:text-slate-200 transition-all shadow-sm cursor-pointer h-[38px] w-full sm:w-auto justify-center"
        >
          <Headphones size={15} className="text-slate-500" />
          <span>Contactar soporte</span>
        </button>
      </div>

      {/* Interactive Modal 1: Programar Reportes */}
      <AnimatePresence>
        {showScheduleModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            {/* Backdrop overlay */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setShowScheduleModal(false)}
              className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs"
            />

            {/* Modal Body */}
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="relative w-full max-w-lg overflow-hidden rounded-3xl border border-slate-100 dark:border-slate-850 bg-white dark:bg-slate-900 p-6 shadow-2xl z-10"
            >
              {/* Close Button */}
              <button
                onClick={() => setShowScheduleModal(false)}
                className="absolute right-4 top-4 rounded-xl p-2 text-slate-450 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X size={18} />
              </button>

              <div className="flex items-center gap-3.5 mb-5">
                <div className="h-10 w-10 rounded-xl bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400 flex items-center justify-center">
                  <Clock size={20} />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">Programar Reportes Automáticos</h3>
                  <p className="text-[11px] text-slate-450 dark:text-slate-450 mt-0.5">Recibe actualizaciones periódicas del inventario en tu correo.</p>
                </div>
              </div>

              {/* Form */}
              <form onSubmit={handleSaveSchedule} className="space-y-4">
                <div>
                  <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1.5 block">Tipo de Reporte</label>
                  <select
                    value={schedReportType}
                    onChange={(e) => setSchedReportType(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer outline-none focus:ring-1 focus:ring-blue-500"
                  >
                    <option value="Inventario Completo">Inventario Completo</option>
                    <option value="Mantenimientos e Info Técnica">Mantenimientos e Info Técnica</option>
                    <option value="Garantías por Vencer">Garantías por Vencer</option>
                    <option value="Equipos por Área">Equipos por Área</option>
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1.5 block">Frecuencia</label>
                    <select
                      value={schedFrequency}
                      onChange={(e) => setSchedFrequency(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer outline-none focus:ring-1 focus:ring-blue-500"
                    >
                      <option value="Diaria">Diaria</option>
                      <option value="Semanal">Semanal (Lunes)</option>
                      <option value="Mensual">Mensual (Día 1)</option>
                    </select>
                  </div>

                  <div>
                    <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1.5 block">Formato</label>
                    <select
                      value={schedFormat}
                      onChange={(e) => setSchedFormat(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer outline-none focus:ring-1 focus:ring-blue-500"
                    >
                      <option value="Excel (.xlsx)">Excel (.xlsx)</option>
                      <option value="PDF">PDF</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1.5 block">Correo de Destino</label>
                  <input
                    type="email"
                    required
                    value={schedEmail}
                    onChange={(e) => setSchedEmail(e.target.value)}
                    placeholder="ejemplo@fundacioncarlosslim.org"
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs text-slate-700 dark:text-slate-200 outline-none focus:ring-1 focus:ring-blue-500"
                  />
                </div>

                <button
                  type="submit"
                  disabled={savingSchedule}
                  className="w-full py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold cursor-pointer transition-all flex items-center justify-center gap-1.5 shadow-sm shadow-blue-500/10"
                >
                  {savingSchedule ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />}
                  <span>Guardar programación</span>
                </button>
              </form>

              {/* Scheduled lists */}
              {scheduledReports.length > 0 && (
                <div className="mt-5 border-t border-slate-100 dark:border-slate-850 pt-4">
                  <h4 className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-2.5">Programaciones Activas ({scheduledReports.length})</h4>
                  <div className="space-y-2 max-h-40 overflow-y-auto pr-1">
                    {scheduledReports.map((item) => (
                      <div key={item.id} className="flex items-center justify-between p-2.5 rounded-xl border border-slate-100 dark:border-slate-850 bg-slate-50/50 dark:bg-slate-950/20 text-[11px]">
                        <div>
                          <div className="font-bold text-slate-700 dark:text-slate-200">{item.tipoReporte}</div>
                          <div className="text-slate-450 dark:text-slate-450 mt-0.5">{item.frecuencia} • {item.formato} • {item.correo}</div>
                        </div>
                        <button
                          onClick={() => handleDeleteSchedule(item.id)}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40 cursor-pointer transition-colors"
                          title="Cancelar programación"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Interactive Modal 2: Contactar Soporte */}
      <AnimatePresence>
        {showSupportModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            {/* Backdrop overlay */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setShowSupportModal(false)}
              className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs"
            />

            {/* Modal Body */}
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="relative w-full max-w-md overflow-hidden rounded-3xl border border-slate-100 dark:border-slate-850 bg-white dark:bg-slate-900 p-6 shadow-2xl z-10"
            >
              {/* Close Button */}
              <button
                onClick={() => setShowSupportModal(false)}
                className="absolute right-4 top-4 rounded-xl p-2 text-slate-450 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X size={18} />
              </button>

              <div className="flex items-center gap-3.5 mb-5">
                <div className="h-10 w-10 rounded-xl bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400 flex items-center justify-center">
                  <Headphones size={20} />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">Contactar con Soporte Técnico</h3>
                  <p className="text-[11px] text-slate-450 mt-0.5">Soporte Integral TI - Fundación Carlos Slim</p>
                </div>
              </div>

              {supportSuccess ? (
                <motion.div 
                  initial={{ opacity: 0, scale: 0.9 }}
                  animate={{ opacity: 1, scale: 1 }}
                  className="py-8 text-center space-y-3"
                >
                  <div className="h-12 w-12 rounded-full bg-emerald-50 dark:bg-emerald-950/40 text-emerald-500 mx-auto flex items-center justify-center shadow-sm">
                    <CheckCircle size={28} />
                  </div>
                  <h4 className="font-bold text-slate-850 dark:text-white text-sm">¡Solicitud Enviada con Éxito!</h4>
                  <p className="text-slate-450 text-xs px-4">Se ha generado un folio de asistencia técnica. Un administrador revisará tu requerimiento.</p>
                </motion.div>
              ) : (
                <form onSubmit={handleSendSupportRequest} className="space-y-4">
                  {/* Subject */}
                  <div>
                    <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1.5 block">Asunto de la solicitud</label>
                    <input
                      type="text"
                      required
                      value={supportSubject}
                      onChange={(e) => setSupportSubject(e.target.value)}
                      placeholder="Ej. Reporte especial de equipos en reparación..."
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3.5 py-2 text-xs text-slate-700 dark:text-slate-200 outline-none focus:ring-1 focus:ring-blue-500"
                    />
                  </div>

                  {/* Detail */}
                  <div>
                    <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1.5 block">Detalle de tu requerimiento</label>
                    <textarea
                      required
                      value={supportMessage}
                      onChange={(e) => setSupportMessage(e.target.value)}
                      rows={4}
                      placeholder="Escribe aquí los campos especiales o filtros adicionales que requieres en tu informe, o cualquier otra incidencia..."
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3.5 py-2.5 text-xs text-slate-700 dark:text-slate-200 outline-none focus:ring-1 focus:ring-blue-500 resize-none"
                    />
                  </div>

                  <div className="border-t border-slate-100 dark:border-slate-850 pt-4 flex flex-col gap-2.5">
                    <div className="text-[11px] text-slate-450 text-center">
                      Correo de soporte: <span className="font-bold text-slate-600 dark:text-slate-350">desarrollo@desarrollofcs.mx</span>
                    </div>

                    <button
                      type="submit"
                      disabled={sendingSupport}
                      className="w-full py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold cursor-pointer transition-all flex items-center justify-center gap-1.5 shadow-sm shadow-blue-500/10"
                    >
                      {sendingSupport ? (
                        <>
                          <Loader2 size={14} className="animate-spin" />
                          <span>Enviando ticket...</span>
                        </>
                      ) : (
                        <span>Enviar solicitud de soporte</span>
                      )}
                    </button>
                  </div>
                </form>
              )}
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}

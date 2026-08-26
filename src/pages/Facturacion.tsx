import React, { useState, useEffect, useMemo } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { 
  Receipt, 
  DollarSign, 
  CreditCard, 
  Search, 
  Filter, 
  Download, 
  Plus, 
  CheckCircle2, 
  Clock, 
  AlertCircle, 
  Building2, 
  Laptop, 
  FileSpreadsheet, 
  FileText, 
  ExternalLink, 
  Eye, 
  Edit3, 
  Check, 
  X, 
  ChevronRight, 
  ChevronDown, 
  ChevronUp, 
  TrendingUp, 
  PieChart as PieChartIcon, 
  BarChart3, 
  Sparkles, 
  RefreshCw, 
  Upload, 
  FileCheck, 
  ShieldCheck, 
  Tag, 
  Calendar,
  Layers,
  ArrowUpDown,
  FileCode,
  FileCheck2,
  Lock,
  Wallet
} from 'lucide-react';
import { collection, query, orderBy, onSnapshot, doc, updateDoc, addDoc, serverTimestamp, getDocs } from 'firebase/firestore';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { db, storage } from '../lib/firebase';
import { syncAlerts } from '../lib/alerts';
import { Equipo, FacturaGroup, UserRole } from '../types';
import { useAuth } from '../context/AuthContext';
import { useConfirm } from '../context/ConfirmContext';
import { cn } from '../lib/utils';
import DeviceQuickConnections from '../components/DeviceQuickConnections';
import * as XLSX from 'xlsx';
import { jsPDF } from 'jspdf';
import { 
  ResponsiveContainer, 
  BarChart, 
  Bar, 
  XAxis, 
  YAxis, 
  Tooltip, 
  Legend, 
  PieChart, 
  Pie, 
  Cell, 
  CartesianGrid 
} from 'recharts';
import { motion, AnimatePresence } from 'motion/react';

const COLORS = ['#0284c7', '#10b981', '#8b5cf6', '#f59e0b', '#ec4899', '#06b6d4', '#64748b', '#6366f1'];

export default function Facturacion() {
  const { userData } = useAuth();
  const confirm = useConfirm();
  const location = useLocation();
  const navigate = useNavigate();

  const isSupport = userData?.rol === 'Administrador' || userData?.rol === 'Soporte TI';
  const isAdmin = userData?.rol === 'Administrador';

  const [equipos, setEquipos] = useState<Equipo[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'lotes' | 'equipos' | 'analisis'>('equipos');

  // Search and Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [filterEstatusPago, setFilterEstatusPago] = useState<string>('todos');
  const [filterProveedor, setFilterProveedor] = useState<string>('todos');
  const [filterMoneda, setFilterMoneda] = useState<string>('todos');
  const [filterAnio, setFilterAnio] = useState<string>('todos');
  const [sortBy, setSortBy] = useState<'fecha' | 'costo' | 'factura' | 'serie'>('fecha');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');

  // Batch actions
  const [selectedEquipoIds, setSelectedEquipoIds] = useState<string[]>([]);
  const [isBulkUpdating, setIsBulkUpdating] = useState(false);

  // Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState<'create' | 'edit'>('edit');
  const [selectedEquipo, setSelectedEquipo] = useState<Equipo | null>(null);

  // Form State
  const [formData, setFormData] = useState({
    equipoIds: [] as string[],
    numeroFactura: '',
    folioFiscalUUID: '',
    proveedor: '',
    rfcProveedor: '',
    fechaFactura: '',
    fechaPago: '',
    estadoPago: 'Pagado' as 'Pagado' | 'Pendiente' | 'En proceso' | 'Cancelado',
    metodoPago: 'Transferencia SPEI',
    costo: 0,
    moneda: 'MXN',
    ordenCompra: '',
    urlFactura: '',
    nombreFactura: '',
    observaciones: ''
  });

  const [uploadingFile, setUploadingFile] = useState(false);
  const [fileToUpload, setFileToUpload] = useState<File | null>(null);

  // Invoice Viewer Modal
  const [previewFactura, setPreviewFactura] = useState<{
    url: string;
    nombre: string;
    numeroFactura: string;
    proveedor: string;
    costo: number;
    moneda: string;
    equipoTag: string;
  } | null>(null);

  // URL query sync
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const searchParam = params.get('search');
    if (searchParam) {
      setSearchQuery(searchParam);
    }
  }, [location.search]);

  // Load Equipos from Firestore
  useEffect(() => {
    const q = query(collection(db, 'equipos'), orderBy('creadoEn', 'desc'));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const docs = snapshot.docs.map(d => ({ id: d.id, ...d.data() } as Equipo));
      setEquipos(docs);
      setLoading(false);
    }, (error) => {
      console.error("Error al cargar inventario para facturación:", error);
      setLoading(false);
    });

    return () => unsubscribe();
  }, []);

  // Helper to determine effective payment status
  const getEstatusPago = (equipo: Equipo): 'Pagado' | 'Pendiente' | 'En proceso' | 'Cancelado' | 'Sin Factura' => {
    if (equipo.estadoPago) return equipo.estadoPago;
    if (equipo.numeroFactura && (equipo.costo !== undefined && equipo.costo > 0 || equipo.fechaFactura)) {
      return 'Pagado'; // Standard default when invoice is attached and positive cost exists
    }
    if (equipo.numeroFactura) return 'Pendiente';
    return 'Sin Factura';
  };

  // Group Equipos by Invoice Number (Lotes)
  const facturasAgrupadas = useMemo<FacturaGroup[]>(() => {
    const map = new Map<string, FacturaGroup>();

    equipos.forEach(eq => {
      const numFactura = (eq.numeroFactura || '').trim();
      const groupKey = numFactura || `SIN_FACTURA_${eq.proveedor || 'DESCONOCIDO'}`;

      if (!map.has(groupKey)) {
        map.set(groupKey, {
          id: groupKey,
          numeroFactura: numFactura || 'Sin Folio Asignado',
          proveedor: eq.proveedor || 'Proveedor No Especificado',
          rfcProveedor: eq.rfcProveedor || '',
          folioFiscalUUID: eq.folioFiscalUUID || '',
          fechaFactura: eq.fechaFactura || eq.fechaCompra || '',
          fechaPago: eq.fechaPago || eq.fechaFactura || '',
          estadoPago: eq.estadoPago || (numFactura ? 'Pagado' : 'Pendiente'),
          metodoPago: eq.metodoPago || 'Transferencia SPEI',
          urlFactura: eq.urlFactura || '',
          nombreFactura: eq.nombreFactura || '',
          moneda: eq.moneda || 'MXN',
          totalMonto: 0,
          equipos: []
        });
      }

      const grp = map.get(groupKey)!;
      grp.totalMonto += Number(eq.costo || 0);
      grp.equipos.push(eq);
      if (!grp.urlFactura && eq.urlFactura) {
        grp.urlFactura = eq.urlFactura;
        grp.nombreFactura = eq.nombreFactura;
      }
      if (!grp.folioFiscalUUID && eq.folioFiscalUUID) {
        grp.folioFiscalUUID = eq.folioFiscalUUID;
      }
    });

    return Array.from(map.values()).sort((a, b) => b.totalMonto - a.totalMonto);
  }, [equipos]);

  // Unique Providers List
  const proveedoresList = useMemo(() => {
    const set = new Set<string>();
    equipos.forEach(e => {
      if (e.proveedor && e.proveedor.trim()) set.add(e.proveedor.trim());
    });
    return Array.from(set).sort();
  }, [equipos]);

  // Unique Years List
  const aniosList = useMemo(() => {
    const set = new Set<string>();
    equipos.forEach(e => {
      const fecha = e.fechaFactura || e.fechaPago || e.fechaCompra;
      if (fecha && fecha.length >= 4) {
        const yr = fecha.substring(0, 4);
        if (!isNaN(Number(yr))) set.add(yr);
      }
    });
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [equipos]);

  // Filtered Equipos List
  const equiposFiltrados = useMemo(() => {
    return equipos.filter(eq => {
      const q = searchQuery.toLowerCase().trim();
      const matchesSearch = !q || (
        (eq.numeroFactura && eq.numeroFactura.toLowerCase().includes(q)) ||
        (eq.folioFiscalUUID && eq.folioFiscalUUID.toLowerCase().includes(q)) ||
        (eq.serviceTag && eq.serviceTag.toLowerCase().includes(q)) ||
        (eq.numeroSerie && eq.numeroSerie.toLowerCase().includes(q)) ||
        (eq.marca && eq.marca.toLowerCase().includes(q)) ||
        (eq.modelo && eq.modelo.toLowerCase().includes(q)) ||
        (eq.nombreEquipo && eq.nombreEquipo.toLowerCase().includes(q)) ||
        (eq.proveedor && eq.proveedor.toLowerCase().includes(q)) ||
        (eq.usuarioAsignadoNombre && eq.usuarioAsignadoNombre.toLowerCase().includes(q)) ||
        (eq.area && eq.area.toLowerCase().includes(q))
      );

      const estatus = getEstatusPago(eq);
      const matchesEstatus = filterEstatusPago === 'todos' || 
        (filterEstatusPago === 'pagados' && estatus === 'Pagado') ||
        (filterEstatusPago === 'pendientes' && estatus === 'Pendiente') ||
        (filterEstatusPago === 'proceso' && estatus === 'En proceso') ||
        (filterEstatusPago === 'sin_factura' && estatus === 'Sin Factura');

      const matchesProveedor = filterProveedor === 'todos' || eq.proveedor === filterProveedor;
      const matchesMoneda = filterMoneda === 'todos' || (eq.moneda || 'MXN') === filterMoneda;

      let matchesAnio = true;
      if (filterAnio !== 'todos') {
        const fecha = eq.fechaFactura || eq.fechaPago || eq.fechaCompra || '';
        matchesAnio = fecha.startsWith(filterAnio);
      }

      return matchesSearch && matchesEstatus && matchesProveedor && matchesMoneda && matchesAnio;
    }).sort((a, b) => {
      let comparison = 0;
      if (sortBy === 'costo') {
        comparison = (a.costo || 0) - (b.costo || 0);
      } else if (sortBy === 'factura') {
        comparison = (a.numeroFactura || '').localeCompare(b.numeroFactura || '');
      } else if (sortBy === 'serie') {
        comparison = (a.serviceTag || a.numeroSerie || '').localeCompare(b.serviceTag || b.numeroSerie || '');
      } else {
        // default fecha
        const dateA = a.fechaPago || a.fechaFactura || a.fechaCompra || '';
        const dateB = b.fechaPago || b.fechaFactura || b.fechaCompra || '';
        comparison = dateA.localeCompare(dateB);
      }
      return sortOrder === 'asc' ? comparison : -comparison;
    });
  }, [equipos, searchQuery, filterEstatusPago, filterProveedor, filterMoneda, filterAnio, sortBy, sortOrder]);

  // Executive Financial Metrics
  const metrics = useMemo(() => {
    let totalMontoMXN = 0;
    let totalMontoUSD = 0;
    let equiposPagadosCount = 0;
    let equiposPendientesCount = 0;
    let conComprobanteCount = 0;
    const facturasSet = new Set<string>();

    equipos.forEach(eq => {
      const estatus = getEstatusPago(eq);
      const costo = Number(eq.costo || 0);
      const moneda = (eq.moneda || 'MXN').toUpperCase();

      if (estatus === 'Pagado') {
        equiposPagadosCount++;
        if (moneda === 'USD') {
          totalMontoUSD += costo;
        } else {
          totalMontoMXN += costo;
        }
      } else if (estatus === 'Pendiente' || estatus === 'En proceso') {
        equiposPendientesCount++;
      }

      if (eq.numeroFactura && eq.numeroFactura.trim()) {
        facturasSet.add(eq.numeroFactura.trim());
      }

      if (eq.urlFactura) {
        conComprobanteCount++;
      }
    });

    const porcentajePagados = equipos.length > 0 ? Math.round((equiposPagadosCount / equipos.length) * 100) : 0;
    const promedioUnitario = equiposPagadosCount > 0 ? Math.round(totalMontoMXN / equiposPagadosCount) : 0;

    return {
      totalMontoMXN,
      totalMontoUSD,
      equiposPagadosCount,
      equiposPendientesCount,
      totalEquipos: equipos.length,
      porcentajePagados,
      totalFacturasUnicas: facturasSet.size,
      conComprobanteCount,
      promedioUnitario,
      totalProveedores: proveedoresList.length
    };
  }, [equipos, proveedoresList]);

  // Data for Charts
  const chartDataPorProveedor = useMemo(() => {
    const provMap: { [key: string]: { proveedor: string; monto: number; cantidad: number } } = {};
    equipos.forEach(eq => {
      const p = eq.proveedor?.trim() || 'Sin Especificar';
      const c = Number(eq.costo || 0);
      if (!provMap[p]) {
        provMap[p] = { proveedor: p, monto: 0, cantidad: 0 };
      }
      provMap[p].monto += c;
      provMap[p].cantidad += 1;
    });
    return Object.values(provMap).sort((a, b) => b.monto - a.monto).slice(0, 8);
  }, [equipos]);

  const chartDataPorMarca = useMemo(() => {
    const marcaMap: { [key: string]: { marca: string; monto: number; cantidad: number } } = {};
    equipos.forEach(eq => {
      const m = eq.marca?.trim() || 'Otras';
      const c = Number(eq.costo || 0);
      if (!marcaMap[m]) {
        marcaMap[m] = { marca: m, monto: 0, cantidad: 0 };
      }
      marcaMap[m].monto += c;
      marcaMap[m].cantidad += 1;
    });
    return Object.values(marcaMap).sort((a, b) => b.monto - a.monto);
  }, [equipos]);

  // Open Create/Edit Modal
  const handleOpenEdit = (equipo: Equipo) => {
    setSelectedEquipo(equipo);
    setModalMode('edit');
    setFormData({
      equipoIds: [equipo.id],
      numeroFactura: equipo.numeroFactura || '',
      folioFiscalUUID: equipo.folioFiscalUUID || '',
      proveedor: equipo.proveedor || '',
      rfcProveedor: equipo.rfcProveedor || '',
      fechaFactura: equipo.fechaFactura || equipo.fechaCompra || '',
      fechaPago: equipo.fechaPago || equipo.fechaFactura || '',
      estadoPago: (equipo.estadoPago as any) || (equipo.numeroFactura ? 'Pagado' : 'Pendiente'),
      metodoPago: equipo.metodoPago || 'Transferencia SPEI',
      costo: equipo.costo || 0,
      moneda: equipo.moneda || 'MXN',
      ordenCompra: equipo.ordenCompra || '',
      urlFactura: equipo.urlFactura || '',
      nombreFactura: equipo.nombreFactura || '',
      observaciones: equipo.observaciones || ''
    });
    setFileToUpload(null);
    setIsModalOpen(true);
  };

  const handleOpenCreateForMultiple = () => {
    setModalMode('create');
    setSelectedEquipo(null);
    setFormData({
      equipoIds: selectedEquipoIds,
      numeroFactura: '',
      folioFiscalUUID: '',
      proveedor: '',
      rfcProveedor: '',
      fechaFactura: new Date().toISOString().split('T')[0],
      fechaPago: new Date().toISOString().split('T')[0],
      estadoPago: 'Pagado',
      metodoPago: 'Transferencia SPEI',
      costo: 0,
      moneda: 'MXN',
      ordenCompra: '',
      urlFactura: '',
      nombreFactura: '',
      observaciones: ''
    });
    setFileToUpload(null);
    setIsModalOpen(true);
  };

  // Quick Action: Mark as Paid
  const handleQuickMarkAsPaid = async (equipo: Equipo) => {
    if (!isSupport) return;
    const ok = await confirm({
      title: 'Marcar Equipo como Pagado / Liquidado',
      message: `¿Confirmas que el equipo con Service Tag "${equipo.serviceTag || equipo.numeroSerie}" (Factura: ${equipo.numeroFactura || 'S/N'}) ha sido pagado y liquidado en su totalidad?`,
      confirmText: 'Sí, marcar como Pagado',
      cancelText: 'Cancelar',
      variant: 'info'
    });

    if (!ok) return;

    try {
      const today = new Date().toISOString().split('T')[0];
      await updateDoc(doc(db, 'equipos', equipo.id), {
        estadoPago: 'Pagado',
        fechaPago: equipo.fechaPago || today,
        actualizadoEn: serverTimestamp()
      });

      // Sincronizar alertas globales
      syncAlerts(false, true).catch((err) => console.warn('Error sincronizando alertas tras pago:', err));

      await addDoc(collection(db, 'historial'), {
        equipoId: equipo.id,
        accion: 'Pago Liquidado',
        descripcion: `Se registró el pago liquidado de la factura ${equipo.numeroFactura || 'S/N'} por monto de $${(equipo.costo || 0).toLocaleString()} ${equipo.moneda || 'MXN'}.`,
        usuarioResponsable: userData?.nombreCompleto || userData?.correo || 'Administrador',
        fecha: serverTimestamp()
      });
    } catch (err: any) {
      console.error("Error al actualizar estado de pago:", err);
      alert("Error al guardar el estado de pago: " + err.message);
    }
  };

  // Bulk Action: Mark selected as Paid
  const handleBulkMarkAsPaid = async () => {
    if (!isSupport || selectedEquipoIds.length === 0) return;
    const ok = await confirm({
      title: `Marcar ${selectedEquipoIds.length} Equipos como Pagados`,
      message: `¿Estás seguro de marcar los ${selectedEquipoIds.length} equipos seleccionados con estatus "Pagado / Liquidado"?`,
      confirmText: 'Sí, actualizar selección',
      cancelText: 'Cancelar',
      variant: 'info'
    });

    if (!ok) return;

    setIsBulkUpdating(true);
    try {
      const today = new Date().toISOString().split('T')[0];
      for (const eqId of selectedEquipoIds) {
        await updateDoc(doc(db, 'equipos', eqId), {
          estadoPago: 'Pagado',
          fechaPago: today,
          actualizadoEn: serverTimestamp()
        });

        await addDoc(collection(db, 'historial'), {
          equipoId: eqId,
          accion: 'Pago Masivo Liquidado',
          descripcion: `Actualización masiva: Factura marcada como Pagada el ${today}.`,
          usuarioResponsable: userData?.nombreCompleto || userData?.correo || 'Administrador',
          fecha: serverTimestamp()
        });
      }

      // Sincronizar alertas globales
      syncAlerts(false, true).catch((err) => console.warn('Error sincronizando alertas tras pago masivo:', err));

      setSelectedEquipoIds([]);
    } catch (err: any) {
      console.error("Error en actualización masiva de pago:", err);
      alert("Error al actualizar los equipos: " + err.message);
    } finally {
      setIsBulkUpdating(false);
    }
  };

  // Save Modal Form
  const handleSaveForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isSupport) return;

    setUploadingFile(true);
    try {
      let finalUrl = formData.urlFactura;
      let finalNombre = formData.nombreFactura;

      // Handle PDF/XML file upload if provided
      if (fileToUpload) {
        const fileExt = fileToUpload.name.split('.').pop();
        const fileName = `facturas/${Date.now()}_${formData.numeroFactura || 'doc'}.${fileExt}`;
        const storageReference = ref(storage, fileName);
        await uploadBytes(storageReference, fileToUpload);
        finalUrl = await getDownloadURL(storageReference);
        finalNombre = fileToUpload.name;
      }

      const payload: Partial<Equipo> = {
        numeroFactura: formData.numeroFactura.trim(),
        folioFiscalUUID: formData.folioFiscalUUID.trim(),
        proveedor: formData.proveedor.trim(),
        rfcProveedor: formData.rfcProveedor.trim().toUpperCase(),
        fechaFactura: formData.fechaFactura,
        fechaPago: formData.fechaPago,
        estadoPago: formData.estadoPago,
        metodoPago: formData.metodoPago,
        costo: Number(formData.costo) || 0,
        moneda: formData.moneda || 'MXN',
        ordenCompra: formData.ordenCompra.trim(),
        urlFactura: finalUrl,
        nombreFactura: finalNombre,
        actualizadoEn: serverTimestamp()
      };

      const targets = formData.equipoIds.length > 0 
        ? formData.equipoIds 
        : (selectedEquipo ? [selectedEquipo.id] : []);

      for (const eqId of targets) {
        await updateDoc(doc(db, 'equipos', eqId), payload);

        await addDoc(collection(db, 'historial'), {
          equipoId: eqId,
          accion: 'Actualización Facturación',
          descripcion: `Factura: ${payload.numeroFactura || 'N/A'}, Proveedor: ${payload.proveedor || 'N/A'}, Costo: $${(payload.costo || 0).toLocaleString()} ${payload.moneda}, Estatus: ${payload.estadoPago}.`,
          usuarioResponsable: userData?.nombreCompleto || userData?.correo || 'Administrador',
          fecha: serverTimestamp()
        });
      }

      // Sincronizar alertas globales
      syncAlerts(false, true).catch((err) => console.warn('Error sincronizando alertas tras guardar facturación:', err));

      setIsModalOpen(false);
      setSelectedEquipo(null);
      setSelectedEquipoIds([]);
    } catch (err: any) {
      console.error("Error al guardar información de facturación:", err);
      alert("Error al guardar los datos de facturación: " + err.message);
    } finally {
      setUploadingFile(false);
    }
  };

  // Export to Excel (.xlsx)
  const handleExportExcel = () => {
    const dataToExport = equiposFiltrados.map((eq, index) => ({
      '#': index + 1,
      'No. Factura': eq.numeroFactura || 'Sin Factura',
      'Folio SAT UUID': eq.folioFiscalUUID || '',
      'Proveedor': eq.proveedor || 'No Especificado',
      'RFC Proveedor': eq.rfcProveedor || '',
      'Fecha Emisión': eq.fechaFactura || eq.fechaCompra || '',
      'Fecha Pago': eq.fechaPago || '',
      'Estatus Pago': getEstatusPago(eq),
      'Método de Pago': eq.metodoPago || 'Transferencia SPEI',
      'Costo Unitario': eq.costo || 0,
      'Moneda': eq.moneda || 'MXN',
      'Service Tag': eq.serviceTag || '',
      'Número de Serie': eq.numeroSerie || '',
      'Hostname': eq.nombreEquipo || '',
      'Marca': eq.marca || '',
      'Modelo': eq.modelo || '',
      'Custodio Asignado': eq.usuarioAsignadoNombre || 'Disponible',
      'Área / Departamento': eq.area || '',
      'Ubicación': eq.ubicacion || '',
      'Orden de Compra': eq.ordenCompra || '',
      'Tiene Comprobante Adjunto': eq.urlFactura ? 'Sí' : 'No'
    }));

    const ws = XLSX.utils.json_to_sheet(dataToExport);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Facturación y Pagos TI');
    
    const today = new Date().toISOString().split('T')[0];
    XLSX.writeFile(wb, `Reporte_Facturacion_Equipos_Pagados_${today}.xlsx`);
  };

  // Export PDF Summary
  const handleExportPDF = () => {
    const docPdf = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'letter' });
    const today = new Date().toLocaleDateString('es-MX', { year: 'numeric', month: 'long', day: 'numeric' });

    // Header
    docPdf.setFillColor(15, 23, 42); // slate-900
    docPdf.rect(0, 0, 792, 60, 'F');

    docPdf.setTextColor(255, 255, 255);
    docPdf.setFontSize(16);
    docPdf.setFont('helvetica', 'bold');
    docPdf.text('FUNDACIÓN CARLOS SLIM • ÁREA DE TECNOLOGÍA', 40, 28);

    docPdf.setFontSize(10);
    docPdf.setFont('helvetica', 'normal');
    docPdf.text(`Informe Oficial de Facturación y Activos TI Pagados | Fecha: ${today}`, 40, 46);

    // KPI Summary Box
    docPdf.setFillColor(241, 245, 249);
    docPdf.roundedRect(40, 75, 712, 50, 6, 6, 'F');

    docPdf.setTextColor(15, 23, 42);
    docPdf.setFontSize(10);
    docPdf.setFont('helvetica', 'bold');
    docPdf.text(`Total Inversión Pagada: $${metrics.totalMontoMXN.toLocaleString()} MXN`, 55, 95);
    docPdf.text(`Equipos Pagados: ${metrics.equiposPagadosCount} de ${metrics.totalEquipos} (${metrics.porcentajePagados}%)`, 270, 95);
    docPdf.text(`Facturas Registradas: ${metrics.totalFacturasUnicas}`, 520, 95);

    docPdf.setFont('helvetica', 'normal');
    docPdf.setFontSize(9);
    docPdf.text(`Inversión Promedio por Equipo: $${metrics.promedioUnitario.toLocaleString()} MXN | Proveedores: ${metrics.totalProveedores}`, 55, 112);

    // Table Header
    let y = 145;
    docPdf.setFillColor(30, 41, 59);
    docPdf.rect(40, y, 712, 22, 'F');
    docPdf.setTextColor(255, 255, 255);
    docPdf.setFontSize(8);
    docPdf.setFont('helvetica', 'bold');

    docPdf.text('#', 48, y + 14);
    docPdf.text('No. Factura', 68, y + 14);
    docPdf.text('Service Tag / Serie', 145, y + 14);
    docPdf.text('Equipo (Marca/Modelo)', 240, y + 14);
    docPdf.text('Proveedor', 370, y + 14);
    docPdf.text('Custodio', 480, y + 14);
    docPdf.text('Costo', 590, y + 14);
    docPdf.text('Estatus', 660, y + 14);
    docPdf.text('Fecha Pago', 710, y + 14);

    y += 24;

    // Table Rows
    docPdf.setFont('helvetica', 'normal');
    equiposFiltrados.slice(0, 35).forEach((eq, idx) => {
      if (y > 550) {
        docPdf.addPage();
        y = 40;
      }

      if (idx % 2 === 0) {
        docPdf.setFillColor(248, 250, 252);
        docPdf.rect(40, y - 10, 712, 16, 'F');
      }

      docPdf.setTextColor(51, 65, 85);
      docPdf.setFontSize(7.5);
      docPdf.text(`${idx + 1}`, 48, y + 1);
      docPdf.text((eq.numeroFactura || 'S/N').substring(0, 14), 68, y + 1);
      docPdf.text((eq.serviceTag || eq.numeroSerie || 'N/A').substring(0, 18), 145, y + 1);
      docPdf.text(`${eq.marca || ''} ${eq.modelo || ''}`.substring(0, 24), 240, y + 1);
      docPdf.text((eq.proveedor || 'N/A').substring(0, 20), 370, y + 1);
      docPdf.text((eq.usuarioAsignadoNombre || 'Disponible').substring(0, 20), 480, y + 1);
      docPdf.text(`$${(eq.costo || 0).toLocaleString()} ${eq.moneda || 'MXN'}`, 590, y + 1);
      docPdf.text(getEstatusPago(eq), 660, y + 1);
      docPdf.text(eq.fechaPago || eq.fechaFactura || 'N/A', 710, y + 1);

      y += 15;
    });

    // Save
    docPdf.save(`Reporte_Ejecutivo_Facturacion_TI_${new Date().toISOString().split('T')[0]}.pdf`);
  };

  // Toggle selection for bulk actions
  const toggleSelectEquipo = (id: string) => {
    setSelectedEquipoIds(prev => 
      prev.includes(id) ? prev.filter(i => i !== id) : [...prev, id]
    );
  };

  const toggleSelectAll = () => {
    if (selectedEquipoIds.length === equiposFiltrados.length) {
      setSelectedEquipoIds([]);
    } else {
      setSelectedEquipoIds(equiposFiltrados.map(e => e.id));
    }
  };

  return (
    <div className="space-y-6 font-sans">
      {/* Header Banner */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white dark:bg-slate-900 p-6 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm">
        <div>
          <div className="flex items-center gap-3">
            <div className="h-12 w-12 rounded-2xl bg-teal-500/10 dark:bg-teal-500/20 text-teal-600 dark:text-teal-400 flex items-center justify-center border border-teal-500/20 shadow-xs">
              <Receipt size={26} />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-xs font-black uppercase tracking-wider text-teal-600 dark:text-teal-400">
                  Control Financiero y Adquisiciones
                </span>
                <span className="inline-flex items-center gap-1 text-[10px] bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 px-2 py-0.5 rounded-full font-bold">
                  <CheckCircle2 size={11} className="text-emerald-500" />
                  {metrics.porcentajePagados}% Liquidado
                </span>
              </div>
              <h1 className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-white tracking-tight">
                Facturación y Equipos Pagados
              </h1>
            </div>
          </div>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-2 max-w-2xl leading-relaxed">
            Módulo centralizado para el registro de facturas fiscales, control de pagos liquidados a proveedores, comprobantes PDF/XML y análisis presupuestal de los activos tecnológicos.
          </p>
        </div>

        {/* Action Buttons */}
        <div className="flex items-center gap-2.5 flex-wrap">
          {isSupport && (
            <button
              onClick={() => {
                setModalMode('create');
                setSelectedEquipo(null);
                setFormData({
                  equipoIds: [],
                  numeroFactura: '',
                  folioFiscalUUID: '',
                  proveedor: '',
                  rfcProveedor: '',
                  fechaFactura: new Date().toISOString().split('T')[0],
                  fechaPago: new Date().toISOString().split('T')[0],
                  estadoPago: 'Pagado',
                  metodoPago: 'Transferencia SPEI',
                  costo: 0,
                  moneda: 'MXN',
                  ordenCompra: '',
                  urlFactura: '',
                  nombreFactura: '',
                  observaciones: ''
                });
                setFileToUpload(null);
                setIsModalOpen(true);
              }}
              className="inline-flex items-center gap-2 px-4 py-2.5 bg-teal-600 hover:bg-teal-500 text-white rounded-xl text-xs sm:text-sm font-bold shadow-md shadow-teal-600/20 transition-all cursor-pointer"
            >
              <Plus size={16} />
              <span>Registrar Factura</span>
            </button>
          )}

          <button
            onClick={handleExportExcel}
            className="inline-flex items-center gap-2 px-3.5 py-2.5 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 border border-emerald-200 dark:border-emerald-800 rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer"
            title="Exportar archivo Excel"
          >
            <FileSpreadsheet size={16} />
            <span className="hidden sm:inline">Excel</span>
          </button>

          <button
            onClick={handleExportPDF}
            className="inline-flex items-center gap-2 px-3.5 py-2.5 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-300 dark:border-slate-700 rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer"
            title="Generar Reporte PDF"
          >
            <Download size={16} />
            <span className="hidden sm:inline">PDF</span>
          </button>
        </div>
      </div>

      {/* Executive Financial Metrics Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Metric 1: Total Inversión Pagada */}
        <div className="bg-gradient-to-br from-teal-600 to-teal-800 text-white rounded-3xl p-5 shadow-lg shadow-teal-600/10 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-teal-200">
              Total Inversión Liquidada
            </span>
            <div className="h-9 w-9 rounded-xl bg-white/15 flex items-center justify-center">
              <DollarSign size={20} className="text-white" />
            </div>
          </div>
          <div className="my-3">
            <h3 className="text-2xl sm:text-3xl font-black tracking-tight">
              ${metrics.totalMontoMXN.toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </h3>
            <span className="text-xs font-medium text-teal-100">
              Moneda: MXN {metrics.totalMontoUSD > 0 ? `(+ $${metrics.totalMontoUSD.toLocaleString()} USD)` : ''}
            </span>
          </div>
          <div className="flex items-center gap-1.5 text-[11px] text-teal-100 font-medium">
            <TrendingUp size={13} />
            <span>Respaldado por facturas verificadas</span>
          </div>
        </div>

        {/* Metric 2: Equipos Pagados */}
        <div className="bg-white dark:bg-slate-900 rounded-3xl p-5 border border-slate-200 dark:border-slate-800 shadow-xs flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
              Equipos Pagados
            </span>
            <div className="h-9 w-9 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 flex items-center justify-center border border-emerald-200/60 dark:border-emerald-800/60">
              <CheckCircle2 size={18} />
            </div>
          </div>
          <div className="my-3">
            <div className="flex items-baseline gap-2">
              <h3 className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-white">
                {metrics.equiposPagadosCount}
              </h3>
              <span className="text-xs text-slate-400">
                de {metrics.totalEquipos} activos ({metrics.porcentajePagados}%)
              </span>
            </div>
            {/* Progress bar */}
            <div className="w-full bg-slate-100 dark:bg-slate-800 h-2 rounded-full mt-2 overflow-hidden">
              <div 
                className="bg-emerald-500 h-full rounded-full transition-all duration-500" 
                style={{ width: `${metrics.porcentajePagados}%` }}
              />
            </div>
          </div>
          <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
            <span>Pendientes / Trámite:</span>
            <strong className="text-amber-600 dark:text-amber-400 font-bold">{metrics.equiposPendientesCount}</strong>
          </div>
        </div>

        {/* Metric 3: Facturas & Lotes */}
        <div className="bg-white dark:bg-slate-900 rounded-3xl p-5 border border-slate-200 dark:border-slate-800 shadow-xs flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
              Facturas & Lotes Registrados
            </span>
            <div className="h-9 w-9 rounded-xl bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400 flex items-center justify-center border border-blue-200/60 dark:border-blue-800/60">
              <Receipt size={18} />
            </div>
          </div>
          <div className="my-3">
            <div className="flex items-baseline gap-2">
              <h3 className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-white">
                {metrics.totalFacturasUnicas}
              </h3>
              <span className="text-xs text-slate-400">folios únicos</span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Con archivo digital adjunto: <strong className="text-blue-600 dark:text-blue-400 font-bold">{metrics.conComprobanteCount}</strong>
            </p>
          </div>
          <div className="flex items-center gap-1.5 text-[11px] text-blue-600 dark:text-blue-400 font-medium">
            <FileCheck2 size={13} />
            <span>Auditoría y trazabilidad fiscal activa</span>
          </div>
        </div>

        {/* Metric 4: Costo Promedio Unitario */}
        <div className="bg-white dark:bg-slate-900 rounded-3xl p-5 border border-slate-200 dark:border-slate-800 shadow-xs flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
              Costo Promedio por Activo
            </span>
            <div className="h-9 w-9 rounded-xl bg-purple-50 dark:bg-purple-950/40 text-purple-600 dark:text-purple-400 flex items-center justify-center border border-purple-200/60 dark:border-purple-800/60">
              <Wallet size={18} />
            </div>
          </div>
          <div className="my-3">
            <h3 className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-white">
              ${metrics.promedioUnitario.toLocaleString()}
            </h3>
            <p className="text-xs text-slate-400 mt-1">
              {metrics.totalProveedores} proveedores y distribuidores
            </p>
          </div>
          <div className="flex items-center gap-1.5 text-[11px] text-purple-600 dark:text-purple-400 font-medium">
            <Building2 size={13} />
            <span>Marcas: Dell, Lenovo, HP, MacStore</span>
          </div>
        </div>
      </div>

      {/* Tabs Bar */}
      <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 gap-2 overflow-x-auto pb-1">
        <div className="flex items-center gap-2">
          <button
            onClick={() => setActiveTab('equipos')}
            className={cn(
              "flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer shrink-0",
              activeTab === 'equipos'
                ? "bg-teal-600 text-white shadow-sm"
                : "text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
            )}
          >
            <Laptop size={16} />
            <span>Inventario de Equipos Pagados</span>
            <span className={cn(
              "px-2 py-0.5 rounded-full text-[11px] font-extrabold",
              activeTab === 'equipos' ? "bg-white/20 text-white" : "bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-400"
            )}>
              {equiposFiltrados.length}
            </span>
          </button>

          <button
            onClick={() => setActiveTab('lotes')}
            className={cn(
              "flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer shrink-0",
              activeTab === 'lotes'
                ? "bg-teal-600 text-white shadow-sm"
                : "text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
            )}
          >
            <Receipt size={16} />
            <span>Facturas y Lotes de Compra</span>
            <span className={cn(
              "px-2 py-0.5 rounded-full text-[11px] font-extrabold",
              activeTab === 'lotes' ? "bg-white/20 text-white" : "bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-400"
            )}>
              {facturasAgrupadas.length}
            </span>
          </button>

          <button
            onClick={() => setActiveTab('analisis')}
            className={cn(
              "flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer shrink-0",
              activeTab === 'analisis'
                ? "bg-teal-600 text-white shadow-sm"
                : "text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
            )}
          >
            <BarChart3 size={16} />
            <span>Análisis Financiero y Gráficas</span>
          </button>
        </div>

        {/* Quick count indicator */}
        <div className="hidden md:flex items-center gap-2 text-xs text-slate-400">
          <span>Mostrando <strong className="text-slate-700 dark:text-slate-200">{equiposFiltrados.length}</strong> de {equipos.length} equipos</span>
        </div>
      </div>

      {/* TAB 1: Inventario Detallado de Equipos */}
      {activeTab === 'equipos' && (
        <div className="space-y-4">
          {/* Filters Bar */}
          <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3">
              {/* Search input */}
              <div className="lg:col-span-4 relative">
                <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  placeholder="Buscar por Factura, UUID, Serie, Proveedor, Custodio..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full pl-10 pr-4 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs sm:text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-hidden focus:ring-2 focus:ring-teal-500 transition-all"
                />
                {searchQuery && (
                  <button
                    onClick={() => setSearchQuery('')}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                  >
                    <X size={14} />
                  </button>
                )}
              </div>

              {/* Filter Estatus Pago */}
              <div className="lg:col-span-2">
                <select
                  value={filterEstatusPago}
                  onChange={(e) => setFilterEstatusPago(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs sm:text-sm text-slate-900 dark:text-white focus:outline-hidden focus:ring-2 focus:ring-teal-500 cursor-pointer"
                >
                  <option value="todos">Todos los Estatus</option>
                  <option value="pagados">✅ Solo Pagados</option>
                  <option value="pendientes">⏳ Pendientes de Pago</option>
                  <option value="proceso">🔄 En Trámite / Proceso</option>
                  <option value="sin_factura">📄 Sin Factura Asignada</option>
                </select>
              </div>

              {/* Filter Proveedor */}
              <div className="lg:col-span-2">
                <select
                  value={filterProveedor}
                  onChange={(e) => setFilterProveedor(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs sm:text-sm text-slate-900 dark:text-white focus:outline-hidden focus:ring-2 focus:ring-teal-500 cursor-pointer"
                >
                  <option value="todos">Todos los Proveedores</option>
                  {proveedoresList.map(prov => (
                    <option key={prov} value={prov}>{prov}</option>
                  ))}
                </select>
              </div>

              {/* Filter Año */}
              <div className="lg:col-span-2">
                <select
                  value={filterAnio}
                  onChange={(e) => setFilterAnio(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs sm:text-sm text-slate-900 dark:text-white focus:outline-hidden focus:ring-2 focus:ring-teal-500 cursor-pointer"
                >
                  <option value="todos">Todos los Años</option>
                  {aniosList.map(yr => (
                    <option key={yr} value={yr}>Año {yr}</option>
                  ))}
                </select>
              </div>

              {/* Sort selector */}
              <div className="lg:col-span-2 flex gap-1">
                <select
                  value={sortBy}
                  onChange={(e: any) => setSortBy(e.target.value)}
                  className="flex-1 px-2.5 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs sm:text-sm text-slate-900 dark:text-white focus:outline-hidden focus:ring-2 focus:ring-teal-500 cursor-pointer"
                >
                  <option value="fecha">Ordenar por Fecha</option>
                  <option value="costo">Ordenar por Costo</option>
                  <option value="factura">Ordenar por Factura</option>
                  <option value="serie">Ordenar por Serie</option>
                </select>
                <button
                  onClick={() => setSortOrder(prev => prev === 'asc' ? 'desc' : 'asc')}
                  className="px-2.5 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer"
                  title={`Orden ${sortOrder === 'asc' ? 'Ascendente' : 'Descendente'}`}
                >
                  <ArrowUpDown size={15} />
                </button>
              </div>
            </div>

            {/* Bulk actions bar if items selected */}
            {selectedEquipoIds.length > 0 && isSupport && (
              <div className="flex items-center justify-between p-3 bg-teal-50 dark:bg-teal-950/50 border border-teal-200 dark:border-teal-800/80 rounded-xl text-xs text-teal-900 dark:text-teal-200">
                <div className="flex items-center gap-2 font-bold">
                  <span>{selectedEquipoIds.length} equipo(s) seleccionado(s)</span>
                  <button
                    onClick={() => setSelectedEquipoIds([])}
                    className="text-[11px] text-teal-600 dark:text-teal-400 underline cursor-pointer"
                  >
                    Deseleccionar todos
                  </button>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={handleBulkMarkAsPaid}
                    disabled={isBulkUpdating}
                    className="px-3 py-1.5 bg-teal-600 hover:bg-teal-500 text-white rounded-lg font-bold shadow-xs transition-all cursor-pointer disabled:opacity-50 flex items-center gap-1.5"
                  >
                    <CheckCircle2 size={13} />
                    <span>{isBulkUpdating ? 'Actualizando...' : 'Marcar como Pagados'}</span>
                  </button>
                  <button
                    onClick={handleOpenCreateForMultiple}
                    className="px-3 py-1.5 bg-slate-900 dark:bg-white text-white dark:text-slate-900 rounded-lg font-bold shadow-xs transition-all cursor-pointer flex items-center gap-1.5"
                  >
                    <Receipt size={13} />
                    <span>Asignar Factura en Lote</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Table */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs sm:text-sm border-collapse">
                <thead>
                  <tr className="bg-slate-50/80 dark:bg-slate-800/50 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 font-extrabold uppercase text-[10px] tracking-wider">
                    {isSupport && (
                      <th className="p-4 w-10">
                        <input
                          type="checkbox"
                          checked={selectedEquipoIds.length > 0 && selectedEquipoIds.length === equiposFiltrados.length}
                          onChange={toggleSelectAll}
                          className="rounded border-slate-300 text-teal-600 focus:ring-teal-500 cursor-pointer"
                        />
                      </th>
                    )}
                    <th className="p-4">Factura & Folio UUID</th>
                    <th className="p-4">Equipo & Service Tag</th>
                    <th className="p-4">Proveedor / Distribuidor</th>
                    <th className="p-4">Custodio Asignado</th>
                    <th className="p-4">Costo & Moneda</th>
                    <th className="p-4">Fecha Emisión / Pago</th>
                    <th className="p-4">Estatus Pago</th>
                    <th className="p-4">Comprobante</th>
                    <th className="p-4 text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60 font-medium">
                  {equiposFiltrados.length === 0 ? (
                    <tr>
                      <td colSpan={10} className="p-12 text-center text-slate-400">
                        <div className="flex flex-col items-center justify-center max-w-sm mx-auto">
                          <Receipt size={40} className="text-slate-300 dark:text-slate-600 mb-3 stroke-[1.5]" />
                          <p className="text-sm font-bold text-slate-700 dark:text-slate-300">No se encontraron registros de facturación</p>
                          <p className="text-xs text-slate-400 mt-1">Ajusta los filtros o utiliza el botón para registrar una nueva factura de equipo.</p>
                        </div>
                      </td>
                    </tr>
                  ) : (
                    equiposFiltrados.map((eq) => {
                      const estatus = getEstatusPago(eq);
                      const isSelected = selectedEquipoIds.includes(eq.id);

                      return (
                        <tr 
                          key={eq.id}
                          className={cn(
                            "hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors",
                            isSelected && "bg-teal-50/50 dark:bg-teal-950/20"
                          )}
                        >
                          {isSupport && (
                            <td className="p-4">
                              <input
                                type="checkbox"
                                checked={isSelected}
                                onChange={() => toggleSelectEquipo(eq.id)}
                                className="rounded border-slate-300 text-teal-600 focus:ring-teal-500 cursor-pointer"
                              />
                            </td>
                          )}

                          {/* Factura & UUID */}
                          <td className="p-4">
                            <div className="flex flex-col gap-0.5">
                              <div className="flex items-center gap-1.5">
                                <span className="font-extrabold text-slate-900 dark:text-white font-mono text-xs">
                                  {eq.numeroFactura || 'Sin Factura'}
                                </span>
                              </div>
                              {eq.folioFiscalUUID ? (
                                <span className="text-[10px] text-slate-400 font-mono truncate max-w-[140px]" title={eq.folioFiscalUUID}>
                                  UUID: {eq.folioFiscalUUID.substring(0, 13)}...
                                </span>
                              ) : (
                                <span className="text-[10px] text-slate-400">Folio fiscal pendiente</span>
                              )}
                            </div>
                          </td>

                          {/* Equipo & Tag */}
                          <td className="p-4">
                            <div className="space-y-1">
                              <div className="flex items-center gap-2">
                                <span className="font-bold text-slate-800 dark:text-slate-200">
                                  {eq.marca} {eq.modelo}
                                </span>
                                {eq.nombreEquipo && (
                                  <span className="text-[10px] bg-slate-100 dark:bg-slate-800 px-1.5 py-0.2 rounded text-slate-500 font-mono">
                                    {eq.nombreEquipo}
                                  </span>
                                )}
                              </div>
                              <div className="flex items-center gap-2">
                                <span className="font-mono text-xs text-blue-600 dark:text-blue-400 font-bold bg-blue-50 dark:bg-blue-950/40 px-2 py-0.5 rounded border border-blue-200/40 dark:border-blue-800/40">
                                  TAG: {eq.serviceTag || eq.numeroSerie || 'N/A'}
                                </span>
                              </div>
                              <DeviceQuickConnections 
                                equipo={eq} 
                                excludeModule="facturacion"
                                variant="pills"
                              />
                            </div>
                          </td>

                          {/* Proveedor */}
                          <td className="p-4">
                            <div className="flex items-center gap-2">
                              <Building2 size={14} className="text-slate-400 shrink-0" />
                              <div className="min-w-0">
                                <span className="font-semibold text-slate-800 dark:text-slate-200 truncate block">
                                  {eq.proveedor || 'No especificado'}
                                </span>
                                {eq.rfcProveedor && (
                                  <span className="text-[10px] text-slate-400 font-mono block">
                                    RFC: {eq.rfcProveedor}
                                  </span>
                                )}
                              </div>
                            </div>
                          </td>

                          {/* Custodio */}
                          <td className="p-4">
                            <div className="min-w-0">
                              <span className="font-semibold text-slate-700 dark:text-slate-300 block truncate">
                                {eq.usuarioAsignadoNombre || 'Disponible'}
                              </span>
                              <span className="text-[10px] text-slate-400 truncate block">
                                {eq.area || 'Sin Área Asignada'}
                              </span>
                            </div>
                          </td>

                          {/* Costo */}
                          <td className="p-4">
                            <div className="flex flex-col">
                              <span className="font-extrabold text-slate-900 dark:text-white text-sm">
                                ${(eq.costo || 0).toLocaleString('es-MX', { minimumFractionDigits: 2 })}
                              </span>
                              <span className="text-[10px] font-bold text-slate-400 uppercase">
                                {eq.moneda || 'MXN'}
                              </span>
                            </div>
                          </td>

                          {/* Fechas */}
                          <td className="p-4 text-xs text-slate-600 dark:text-slate-400">
                            <div>
                              <span className="block">Emisión: {eq.fechaFactura || eq.fechaCompra || 'N/A'}</span>
                              {eq.fechaPago && (
                                <span className="block text-[11px] text-emerald-600 dark:text-emerald-400 font-semibold">
                                  Pago: {eq.fechaPago}
                                </span>
                              )}
                            </div>
                          </td>

                          {/* Estatus Pago */}
                          <td className="p-4">
                            <span className={cn(
                              "inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-extrabold border",
                              estatus === 'Pagado' ? "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800" :
                              estatus === 'Pendiente' ? "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800" :
                              estatus === 'En proceso' ? "bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-800" :
                              "bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700"
                            )}>
                              {estatus === 'Pagado' && <CheckCircle2 size={12} />}
                              {estatus === 'Pendiente' && <Clock size={12} />}
                              {estatus === 'En proceso' && <RefreshCw size={12} className="animate-spin" />}
                              <span>{estatus}</span>
                            </span>
                          </td>

                          {/* Comprobante */}
                          <td className="p-4">
                            {eq.urlFactura ? (
                              <button
                                onClick={() => setPreviewFactura({
                                  url: eq.urlFactura!,
                                  nombre: eq.nombreFactura || 'Factura_Digital.pdf',
                                  numeroFactura: eq.numeroFactura || 'S/N',
                                  proveedor: eq.proveedor || 'N/A',
                                  costo: eq.costo || 0,
                                  moneda: eq.moneda || 'MXN',
                                  equipoTag: eq.serviceTag || eq.numeroSerie
                                })}
                                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold bg-teal-50 dark:bg-teal-950/40 text-teal-700 dark:text-teal-300 hover:bg-teal-100 dark:hover:bg-teal-900/60 border border-teal-200 dark:border-teal-800 transition-colors cursor-pointer"
                                title="Ver Comprobante PDF de Factura"
                              >
                                <FileText size={13} className="text-teal-600 dark:text-teal-400" />
                                <span>Ver PDF</span>
                              </button>
                            ) : (
                              <span className="text-[11px] text-slate-400 italic">Sin adjunto</span>
                            )}
                          </td>

                          {/* Acciones */}
                          <td className="p-4 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              {isSupport && estatus !== 'Pagado' && (
                                <button
                                  onClick={() => handleQuickMarkAsPaid(eq)}
                                  className="p-1.5 rounded-lg text-emerald-600 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 transition-colors cursor-pointer"
                                  title="Marcar este equipo como Pagado"
                                >
                                  <Check size={16} />
                                </button>
                              )}

                              {isSupport && (
                                <button
                                  onClick={() => handleOpenEdit(eq)}
                                  className="p-1.5 rounded-lg text-slate-500 hover:text-teal-600 dark:hover:text-teal-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                                  title="Editar datos de facturación"
                                >
                                  <Edit3 size={15} />
                                </button>
                              )}

                              <button
                                onClick={() => navigate(`/equipos?search=${encodeURIComponent(eq.serviceTag || eq.numeroSerie || '')}`)}
                                className="p-1.5 rounded-lg text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                                title="Ver en Expediente de Equipos"
                              >
                                <ChevronRight size={16} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: Lotes y Facturas Agrupadas */}
      {activeTab === 'lotes' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {facturasAgrupadas.map((factura) => (
              <div 
                key={factura.id}
                className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-5 shadow-sm hover:shadow-md transition-all flex flex-col justify-between"
              >
                <div>
                  {/* Top Header of Card */}
                  <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="h-10 w-10 rounded-2xl bg-teal-50 dark:bg-teal-950/40 text-teal-600 dark:text-teal-400 flex items-center justify-center border border-teal-200/60 dark:border-teal-800/60 shrink-0">
                        <Receipt size={20} />
                      </div>
                      <div className="min-w-0">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">Factura Fiscal</span>
                        <h4 className="font-extrabold text-slate-900 dark:text-white font-mono text-sm truncate">
                          {factura.numeroFactura}
                        </h4>
                      </div>
                    </div>

                    <span className={cn(
                      "px-2.5 py-1 rounded-full text-[10px] font-extrabold shrink-0 border uppercase tracking-wider",
                      factura.estadoPago === 'Pagado' ? "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800" :
                      factura.estadoPago === 'Pendiente' ? "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800" :
                      "bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-800"
                    )}>
                      {factura.estadoPago}
                    </span>
                  </div>

                  {/* Financial & Provider Details */}
                  <div className="py-3 space-y-2 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="text-slate-400">Proveedor:</span>
                      <strong className="text-slate-800 dark:text-slate-200 font-bold">{factura.proveedor}</strong>
                    </div>
                    {factura.rfcProveedor && (
                      <div className="flex items-center justify-between">
                        <span className="text-slate-400">RFC:</span>
                        <span className="font-mono text-slate-600 dark:text-slate-400">{factura.rfcProveedor}</span>
                      </div>
                    )}
                    <div className="flex items-center justify-between">
                      <span className="text-slate-400">Monto Total del Lote:</span>
                      <strong className="text-base font-black text-teal-600 dark:text-teal-400">
                        ${factura.totalMonto.toLocaleString('es-MX', { minimumFractionDigits: 2 })} {factura.moneda}
                      </strong>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-slate-400">Equipos Amparados:</span>
                      <span className="font-bold text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded">
                        {factura.equipos.length} activo(s)
                      </span>
                    </div>
                    {factura.fechaPago && (
                      <div className="flex items-center justify-between">
                        <span className="text-slate-400">Fecha de Liquidación:</span>
                        <span className="text-emerald-600 dark:text-emerald-400 font-semibold">{factura.fechaPago}</span>
                      </div>
                    )}
                  </div>

                  {/* Covered Equipment Badges */}
                  <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block mb-2">
                      Equipos en este lote:
                    </span>
                    <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto pr-1">
                      {factura.equipos.map(eq => (
                        <button
                          key={eq.id}
                          onClick={() => navigate(`/equipos?search=${encodeURIComponent(eq.serviceTag || eq.numeroSerie || '')}`)}
                          className="inline-flex items-center gap-1 px-2 py-1 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-blue-50 dark:hover:bg-blue-950/50 hover:text-blue-600 text-[11px] rounded-lg border border-slate-200 dark:border-slate-700 transition-colors cursor-pointer"
                        >
                          <Laptop size={11} className="text-slate-400" />
                          <span className="font-mono font-bold">{eq.serviceTag || eq.numeroSerie}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Footer of Card */}
                <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between">
                  {factura.urlFactura ? (
                    <button
                      onClick={() => setPreviewFactura({
                        url: factura.urlFactura!,
                        nombre: factura.nombreFactura || `Factura_${factura.numeroFactura}.pdf`,
                        numeroFactura: factura.numeroFactura,
                        proveedor: factura.proveedor,
                        costo: factura.totalMonto,
                        moneda: factura.moneda,
                        equipoTag: `${factura.equipos.length} equipos`
                      })}
                      className="inline-flex items-center gap-1.5 text-xs font-bold text-teal-600 dark:text-teal-400 hover:underline cursor-pointer"
                    >
                      <FileText size={14} />
                      <span>Ver Factura PDF</span>
                    </button>
                  ) : (
                    <span className="text-[11px] text-slate-400">Sin archivo PDF</span>
                  )}

                  <button
                    onClick={() => {
                      setSearchQuery(factura.numeroFactura);
                      setActiveTab('equipos');
                    }}
                    className="inline-flex items-center gap-1 text-xs font-bold text-slate-600 dark:text-slate-300 hover:text-teal-600 cursor-pointer"
                  >
                    <span>Ver Desglose</span>
                    <ChevronRight size={14} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 3: Análisis Financiero y Gráficas */}
      {activeTab === 'analisis' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Chart 1: Inversión por Proveedor */}
            <div className="bg-white dark:bg-slate-900 p-6 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-xs">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h3 className="font-extrabold text-slate-900 dark:text-white text-base">
                    Distribución de Inversión por Proveedor
                  </h3>
                  <p className="text-xs text-slate-400 mt-0.5">Monto total liquidado en MXN</p>
                </div>
                <div className="p-2 rounded-xl bg-teal-50 dark:bg-teal-950/40 text-teal-600 dark:text-teal-400">
                  <BarChart3 size={18} />
                </div>
              </div>

              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartDataPorProveedor} margin={{ top: 10, right: 10, left: 10, bottom: 25 }}>
                    <CartesianGrid strokeDasharray="3 3" opacity={0.15} />
                    <XAxis dataKey="proveedor" angle={-15} textAnchor="end" tick={{ fontSize: 10 }} interval={0} />
                    <YAxis tickFormatter={(val) => `$${(val / 1000).toFixed(0)}k`} tick={{ fontSize: 10 }} />
                    <Tooltip 
                      formatter={(val: any) => [`$${Number(val).toLocaleString()} MXN`, 'Inversión']}
                      contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', borderRadius: '12px', color: '#fff', fontSize: '12px' }}
                    />
                    <Bar dataKey="monto" fill="#0d9488" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Chart 2: Inversión por Marca */}
            <div className="bg-white dark:bg-slate-900 p-6 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-xs">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h3 className="font-extrabold text-slate-900 dark:text-white text-base">
                    Inversión de Activos por Marca
                  </h3>
                  <p className="text-xs text-slate-400 mt-0.5">Participación sobre el valor total del inventario</p>
                </div>
                <div className="p-2 rounded-xl bg-purple-50 dark:bg-purple-950/40 text-purple-600 dark:text-purple-400">
                  <PieChartIcon size={18} />
                </div>
              </div>

              <div className="h-72 w-full flex items-center justify-center">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={chartDataPorMarca}
                      dataKey="monto"
                      nameKey="marca"
                      cx="50%"
                      cy="50%"
                      outerRadius={90}
                      innerRadius={50}
                      paddingAngle={3}
                      label={({ name, percent }) => `${name} (${(percent * 100).toFixed(0)}%)`}
                      labelLine={false}
                    >
                      {chartDataPorMarca.map((entry, index) => (
                        <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip 
                      formatter={(val: any) => [`$${Number(val).toLocaleString()} MXN`, 'Total']}
                      contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', borderRadius: '12px', color: '#fff', fontSize: '12px' }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          {/* Supplier Breakdown Table */}
          <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden p-6">
            <h4 className="font-black text-slate-900 dark:text-white text-sm uppercase tracking-wider mb-4">
              Concentrado Financiero por Proveedor
            </h4>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs sm:text-sm">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-[10px] font-extrabold uppercase text-slate-400 tracking-wider">
                    <th className="pb-3">Proveedor</th>
                    <th className="pb-3">Total Equipos</th>
                    <th className="pb-3">Monto Acumulado (MXN)</th>
                    <th className="pb-3">Costo Promedio Unitario</th>
                    <th className="pb-3">Participación %</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-medium">
                  {chartDataPorProveedor.map((item, i) => {
                    const pct = metrics.totalMontoMXN > 0 ? ((item.monto / metrics.totalMontoMXN) * 100).toFixed(1) : '0';
                    const avg = item.cantidad > 0 ? Math.round(item.monto / item.cantidad) : 0;
                    return (
                      <tr key={i} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        <td className="py-3 font-bold text-slate-900 dark:text-white flex items-center gap-2">
                          <Building2 size={14} className="text-teal-600" />
                          <span>{item.proveedor}</span>
                        </td>
                        <td className="py-3 font-mono">{item.cantidad} activos</td>
                        <td className="py-3 font-extrabold text-teal-600 dark:text-teal-400">
                          ${item.monto.toLocaleString('es-MX', { minimumFractionDigits: 2 })}
                        </td>
                        <td className="py-3 font-mono">${avg.toLocaleString()}</td>
                        <td className="py-3 font-bold text-slate-700 dark:text-slate-300">
                          {pct}%
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Registrar o Editar Facturación */}
      <AnimatePresence>
        {isModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 w-full max-w-2xl max-h-[90vh] overflow-y-auto shadow-2xl p-6 sm:p-8"
            >
              <div className="flex items-center justify-between pb-4 border-b border-slate-200 dark:border-slate-800">
                <div className="flex items-center gap-3">
                  <div className="h-10 w-10 rounded-xl bg-teal-50 dark:bg-teal-950/50 text-teal-600 dark:text-teal-400 flex items-center justify-center">
                    <Receipt size={20} />
                  </div>
                  <div>
                    <h3 className="text-lg font-black text-slate-900 dark:text-white">
                      {modalMode === 'edit' ? 'Editar Facturación y Pago' : 'Registrar Factura y Pago de Equipos'}
                    </h3>
                    <p className="text-xs text-slate-400">
                      {selectedEquipo ? `Equipo: ${selectedEquipo.marca} ${selectedEquipo.modelo} (TAG: ${selectedEquipo.serviceTag || selectedEquipo.numeroSerie})` : `${formData.equipoIds.length} equipo(s) seleccionados`}
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => setIsModalOpen(false)}
                  className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg cursor-pointer"
                >
                  <X size={18} />
                </button>
              </div>

              <form onSubmit={handleSaveForm} className="space-y-4 mt-5 text-xs sm:text-sm">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {/* Numero Factura */}
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Número / Folio de Factura *
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="Ej. F-98231 o A-45210"
                      value={formData.numeroFactura}
                      onChange={(e) => setFormData({ ...formData, numeroFactura: e.target.value })}
                      className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-mono text-slate-900 dark:text-white focus:ring-2 focus:ring-teal-500 outline-hidden"
                    />
                  </div>

                  {/* UUID SAT */}
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Folio Fiscal UUID (SAT)
                    </label>
                    <input
                      type="text"
                      placeholder="Ej. 4A8B9C2D-1234-5678-90AB-CDEF12345678"
                      value={formData.folioFiscalUUID}
                      onChange={(e) => setFormData({ ...formData, folioFiscalUUID: e.target.value })}
                      className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-mono text-slate-900 dark:text-white focus:ring-2 focus:ring-teal-500 outline-hidden"
                    />
                  </div>

                  {/* Proveedor */}
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Proveedor / Razón Social *
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="Ej. Dell México S.A. de C.V. / Lenovo"
                      value={formData.proveedor}
                      onChange={(e) => setFormData({ ...formData, proveedor: e.target.value })}
                      className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:ring-2 focus:ring-teal-500 outline-hidden"
                    />
                  </div>

                  {/* RFC Proveedor */}
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      RFC del Proveedor
                    </label>
                    <input
                      type="text"
                      placeholder="Ej. DME920401XX3"
                      value={formData.rfcProveedor}
                      onChange={(e) => setFormData({ ...formData, rfcProveedor: e.target.value.toUpperCase() })}
                      className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-mono uppercase text-slate-900 dark:text-white focus:ring-2 focus:ring-teal-500 outline-hidden"
                    />
                  </div>

                  {/* Fecha Factura */}
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Fecha de Emisión de Factura
                    </label>
                    <input
                      type="date"
                      value={formData.fechaFactura}
                      onChange={(e) => setFormData({ ...formData, fechaFactura: e.target.value })}
                      className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:ring-2 focus:ring-teal-500 outline-hidden cursor-pointer"
                    />
                  </div>

                  {/* Fecha Pago */}
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Fecha de Pago / Liquidación
                    </label>
                    <input
                      type="date"
                      value={formData.fechaPago}
                      onChange={(e) => setFormData({ ...formData, fechaPago: e.target.value })}
                      className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:ring-2 focus:ring-teal-500 outline-hidden cursor-pointer"
                    />
                  </div>

                  {/* Estatus Pago */}
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Estado del Pago *
                    </label>
                    <select
                      value={formData.estadoPago}
                      onChange={(e: any) => setFormData({ ...formData, estadoPago: e.target.value })}
                      className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:ring-2 focus:ring-teal-500 outline-hidden cursor-pointer font-bold"
                    >
                      <option value="Pagado">✅ Pagado / Liquidado</option>
                      <option value="Pendiente">⏳ Pendiente de Pago</option>
                      <option value="En proceso">🔄 En Trámite / Proceso</option>
                      <option value="Cancelado">❌ Cancelado / Nota de Crédito</option>
                    </select>
                  </div>

                  {/* Metodo Pago */}
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Método de Pago
                    </label>
                    <select
                      value={formData.metodoPago}
                      onChange={(e) => setFormData({ ...formData, metodoPago: e.target.value })}
                      className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:ring-2 focus:ring-teal-500 outline-hidden cursor-pointer"
                    >
                      <option value="Transferencia SPEI">Transferencia Electrónica (SPEI)</option>
                      <option value="Tarjeta Corporativa">Tarjeta Corporativa</option>
                      <option value="Cheque">Cheque Nominativo</option>
                      <option value="Orden de Compra / Crédito">Crédito Comercial / Orden de Compra</option>
                      <option value="Efectivo">Efectivo / Caja Chica</option>
                    </select>
                  </div>

                  {/* Costo */}
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Costo Unitario ($) *
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      required
                      value={formData.costo}
                      onChange={(e) => setFormData({ ...formData, costo: parseFloat(e.target.value) || 0 })}
                      className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-bold text-slate-900 dark:text-white focus:ring-2 focus:ring-teal-500 outline-hidden"
                    />
                  </div>

                  {/* Moneda */}
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Moneda
                    </label>
                    <select
                      value={formData.moneda}
                      onChange={(e) => setFormData({ ...formData, moneda: e.target.value })}
                      className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:ring-2 focus:ring-teal-500 outline-hidden cursor-pointer font-bold"
                    >
                      <option value="MXN">Pesos Mexicanos (MXN)</option>
                      <option value="USD">Dólares Americanos (USD)</option>
                      <option value="EUR">Euros (EUR)</option>
                    </select>
                  </div>
                </div>

                {/* Subir archivo de factura PDF / XML */}
                <div className="pt-2">
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Archivo de Comprobante / Factura (PDF o XML)
                  </label>
                  <div className="flex items-center gap-3">
                    <input
                      type="file"
                      accept=".pdf,.xml,.png,.jpg,.jpeg"
                      onChange={(e) => {
                        if (e.target.files && e.target.files[0]) {
                          setFileToUpload(e.target.files[0]);
                        }
                      }}
                      className="text-xs text-slate-500 file:mr-3 file:py-2 file:px-4 file:rounded-xl file:border-0 file:text-xs file:font-bold file:bg-teal-50 file:text-teal-700 hover:file:bg-teal-100 cursor-pointer"
                    />
                    {formData.urlFactura && !fileToUpload && (
                      <span className="text-xs text-emerald-600 font-bold flex items-center gap-1">
                        <CheckCircle2 size={13} />
                        Archivo previo vinculado
                      </span>
                    )}
                  </div>
                </div>

                {/* URL alternativa */}
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    O enlace URL directo de la Factura
                  </label>
                  <input
                    type="url"
                    placeholder="https://..."
                    value={formData.urlFactura}
                    onChange={(e) => setFormData({ ...formData, urlFactura: e.target.value })}
                    className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:ring-2 focus:ring-teal-500 outline-hidden text-xs"
                  />
                </div>

                {/* Buttons */}
                <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-200 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => setIsModalOpen(false)}
                    className="px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-400 font-bold hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={uploadingFile}
                    className="px-6 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-500 text-white font-bold shadow-md shadow-teal-600/20 disabled:opacity-50 transition-all cursor-pointer flex items-center gap-2"
                  >
                    {uploadingFile ? <RefreshCw size={15} className="animate-spin" /> : <Check size={15} />}
                    <span>{uploadingFile ? 'Guardando...' : 'Guardar Facturación'}</span>
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Modal: Visor de Factura PDF */}
      <AnimatePresence>
        {previewFactura && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 w-full max-w-4xl h-[85vh] flex flex-col shadow-2xl overflow-hidden"
            >
              {/* Modal Top Header */}
              <div className="flex items-center justify-between p-5 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900">
                <div className="flex items-center gap-3">
                  <div className="h-10 w-10 rounded-xl bg-teal-500/10 text-teal-600 flex items-center justify-center">
                    <Receipt size={20} />
                  </div>
                  <div>
                    <h3 className="font-extrabold text-slate-900 dark:text-white text-base">
                      Comprobante de Factura: {previewFactura.numeroFactura}
                    </h3>
                    <p className="text-xs text-slate-400">
                      Proveedor: {previewFactura.proveedor} • Monto: ${previewFactura.costo.toLocaleString()} {previewFactura.moneda} • {previewFactura.equipoTag}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <a
                    href={previewFactura.url}
                    target="_blank"
                    rel="noreferrer"
                    download={previewFactura.nombre}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-teal-600 hover:bg-teal-500 text-white rounded-xl text-xs font-bold transition-all"
                  >
                    <Download size={14} />
                    <span>Descargar</span>
                  </a>
                  <button
                    onClick={() => setPreviewFactura(null)}
                    className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg cursor-pointer"
                  >
                    <X size={20} />
                  </button>
                </div>
              </div>

              {/* Iframe preview */}
              <div className="flex-1 w-full bg-slate-100 dark:bg-slate-950 p-2">
                <iframe
                  src={previewFactura.url}
                  title="Visor de Factura"
                  className="w-full h-full rounded-2xl border border-slate-200 dark:border-slate-800 bg-white"
                />
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}

import React, { useState, useEffect, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import * as XLSX from 'xlsx';
import { 
  collection, 
  onSnapshot, 
  addDoc, 
  updateDoc, 
  deleteDoc, 
  doc, 
  serverTimestamp,
  query,
  orderBy,
  where,
  getDocs
} from 'firebase/firestore';
import { db, storage } from '../lib/firebase';
import { apiFetch } from '../services/apiClient';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { processAndUploadFile, openDocumentOrEvidence } from '../services/fileUploadService';
import { AuthenticatedImage } from '../components/AuthenticatedImage';
import { useAuth } from '../context/AuthContext';
import { useConfirm } from '../context/ConfirmContext';
import { syncAlerts } from '../lib/alerts';
import { 
  filterEquiposByScope, 
  canUserAccessEquipment, 
  canUserModifyEquipment, 
  canUserDeleteEquipment, 
  canUserExport 
} from '../lib/permissions';
import { sanitizeEquipoUpdatePayload } from '../lib/fieldSecurity';
import { buildEquipoFullExportData, createAndDownloadCsv } from '../lib/exportUtils';
import DeviceQuickConnections from '../components/DeviceQuickConnections';
import { 
  Plus, 
  Check,
  Edit2, 
  Trash2, 
  Search, 
  Cpu, 
  X, 
  Sparkles,
  Loader2,
  Info,
  RefreshCw,
  Layout,
  Package,
  User,
  UserPlus,
  UserMinus,
  Users,
  UserCheck,
  History,
  FileText,
  ShieldCheck,
  ShieldAlert,
  CheckCircle2,
  AlertCircle,
  Ticket,
  ChevronLeft,
  ChevronRight,
  ArrowRight,
  ArrowRightLeft,
  HardDrive,
  Monitor,
  Calendar,
  Clock,
  CreditCard,
  ExternalLink,
  Paperclip,
  Upload,
  Download,
  ChevronDown,
  Eye,
  FileSpreadsheet,
  Wrench,
  Tag,
  MoreVertical
} from 'lucide-react';
import { Equipo, EquipmentStatus, HistorialPoliza } from '../types';
import { cn, formatDate, getStatusColor, getDaysRemaining } from '../lib/utils';
import { getHardwareInfo } from '../services/geminiService';
import { motion, AnimatePresence } from 'motion/react';
import { jsPDF } from 'jspdf';
import html2canvas from 'html2canvas';
import Markdown from 'react-markdown';

const FIELD_LABELS: Record<string, string> = {
  nombreEquipo: 'Nombre de Equipo (Hostname)',
  serviceTag: 'Service Tag / Serie',
  numeroSerie: 'Número de Serie Secundario',
  marca: 'Marca',
  modelo: 'Modelo',
  procesador: 'Procesador',
  ram: 'Memoria RAM',
  tipoAlmacenamiento: 'Tipo Almacenamiento',
  capacidadAlmacenamiento: 'Capacidad Almacenamiento',
  tamanoPantalla: 'Tamaño de Pantalla',
  sistemaOperativo: 'Sistema Operativo',
  estado: 'Estado del Equipo',
  operatividad: 'Operatividad',
  estaAsignado: 'Equipo Asignado a Colaborador',
  usuarioAsignadoNombre: 'Usuario Asignado',
  usuarioAsignadoPuesto: 'Puesto / Cargo',
  usuarioAsignadoDireccion: 'Dirección a la que pertenece',
  area: 'Área / Departamento',
  ubicacion: 'Ubicación Física / Sede',
  tieneGarantia: 'Vigencia de Garantía Técnica',
  fechaCompra: 'Fecha de Compra',
  fechaInicioGarantia: 'Inicio de Garantía',
  fechaVencimientoGarantia: 'Vencimiento de Garantía',
  tipoGarantia: 'Tipo de Garantía',
  proveedorGarantia: 'Proveedor de Garantía',
  numeroFactura: 'Número de Factura',
  fechaFactura: 'Fecha de Factura',
  proveedor: 'Proveedor',
  costo: 'Costo de Adquisición',
  moneda: 'Moneda',
  tienePolizaSeguro: 'Vigencia de Póliza de Seguro',
  numeroPoliza: 'Número de Póliza',
  aseguradora: 'Aseguradora',
  tieneAntivirus: 'Tiene Antivirus',
  antivirusTieneVigencia: 'Vigencia de Licencia Antivirus',
  antivirusMarca: 'Marca de Antivirus',
  antivirusAplicativo: 'Aplicativo Antivirus',
  antivirusVigencia: 'Vigencia de Antivirus',
  observaciones: 'Observaciones'
};

const computeFieldDiffs = (oldData: any, newData: any) => {
  const diffs: { campo: string; etiqueta: string; valorAnterior: string; valorNuevo: string }[] = [];
  if (!oldData || !newData) return diffs;

  Object.entries(FIELD_LABELS).forEach(([key, etiqueta]) => {
    const oldVal = oldData[key] !== undefined && oldData[key] !== null ? String(oldData[key]).trim() : '';
    const newVal = newData[key] !== undefined && newData[key] !== null ? String(newData[key]).trim() : '';

    if (oldVal !== newVal) {
      diffs.push({
        campo: key,
        etiqueta,
        valorAnterior: oldVal || '(Sin registrar)',
        valorNuevo: newVal || '(Vacío)'
      });
    }
  });

  return diffs;
};

export default function Equipos() {
  const { isAdmin, isSupport, isConsulta, canModify, canDelete, canExport, user, userData } = useAuth();
  const confirm = useConfirm();
  const [searchParams, setSearchParams] = useSearchParams();

  const [rawEquipos, setRawEquipos] = useState<Equipo[]>([]);
  const [usuarios, setUsuarios] = useState<any[]>([]);

  // Strict scope filtering
  const equipos = React.useMemo(() => {
    return filterEquiposByScope(userData, rawEquipos, user?.email);
  }, [userData, rawEquipos, user?.email]);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingEquipo, setEditingEquipo] = useState<Equipo | null>(null);
  const [viewingEquipo, setViewingEquipo] = useState<Equipo | null>(null);
  const [detailsHistory, setDetailsHistory] = useState<any[]>([]);
  const [detailsTickets, setDetailsTickets] = useState<any[]>([]);
  const [activeTab, setActiveTab] = useState('Técnico');
  const [loading, setLoading] = useState(true);
  const [aiLoading, setAiLoading] = useState(false);
  const [searchTerm, setSearchTerm] = useState(searchParams.get('search') || '');

  // Sincronizar búsqueda si cambia query param en la URL
  useEffect(() => {
    const urlSearch = searchParams.get('search');
    if (urlSearch !== null && urlSearch !== searchTerm) {
      setSearchTerm(urlSearch);
      setCurrentPage(1);
    }
  }, [searchParams]);

  // Sincronizar equipo seleccionado desde query param id en la URL
  useEffect(() => {
    const equipoId = searchParams.get('id');
    if (equipoId && equipos.length > 0) {
      const found = equipos.find(e => e.id === equipoId);
      if (found && (!viewingEquipo || viewingEquipo.id !== found.id)) {
        handleViewDetails(found, false);
      }
    } else if (!equipoId && viewingEquipo) {
      setViewingEquipo(null);
    }
  }, [searchParams, equipos]);
  const [equipoToDelete, setEquipoToDelete] = useState<Equipo | null>(null);
  const [confirmDeleteCheckbox, setConfirmDeleteCheckbox] = useState(false);
  const [historyToDelete, setHistoryToDelete] = useState<{ id: string; descripcion: string } | null>(null);
  const [polizaToDelete, setPolizaToDelete] = useState<{ id: string; numeroPoliza: string; aseguradora?: string } | null>(null);

  // Estados para auditoría y búsqueda de logs
  const [auditSearchQuery, setAuditSearchQuery] = useState('');
  const [auditActionFilter, setAuditActionFilter] = useState('Todos');

  const filteredAuditLogs = React.useMemo(() => {
    return detailsHistory.filter((h) => {
      if (auditActionFilter !== 'Todos') {
        if (auditActionFilter === 'Edición' && !(h.accion?.includes('Edición') || h.accion?.includes('Auditoría'))) return false;
        if (auditActionFilter === 'Asignación' && !h.accion?.includes('Asignación')) return false;
        if (auditActionFilter === 'Estado' && !h.accion?.includes('Estado')) return false;
        if (auditActionFilter === 'Documento' && !(h.accion?.includes('Carta') || h.accion?.includes('Factura') || h.accion?.includes('Póliza') || h.accion?.includes('Documento'))) return false;
      }

      if (auditSearchQuery.trim()) {
        const q = auditSearchQuery.toLowerCase();
        const matchDesc = h.descripcion?.toLowerCase().includes(q);
        const matchUser = h.usuarioResponsable?.toLowerCase().includes(q) || h.usuarioEmail?.toLowerCase().includes(q);
        const matchAction = h.accion?.toLowerCase().includes(q);
        const matchCambios = h.cambios?.some((c: any) => 
          c.etiqueta?.toLowerCase().includes(q) ||
          c.campo?.toLowerCase().includes(q) ||
          c.valorAnterior?.toLowerCase().includes(q) ||
          c.valorNuevo?.toLowerCase().includes(q)
        );
        return matchDesc || matchUser || matchAction || matchCambios;
      }

      return true;
    });
  }, [detailsHistory, auditSearchQuery, auditActionFilter]);
  const [filterEstado, setFilterEstado] = useState('Todos');
  const [filterMarca, setFilterMarca] = useState('Todos');
  const [filterArea, setFilterArea] = useState('Todos');
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(5);

  // Estados para interpretación de IA
  const [isAiModalOpen, setIsAiModalOpen] = useState(false);
  const [aiReportInterpretation, setAiReportInterpretation] = useState('');
  const [aiReportLoading, setAiReportLoading] = useState(false);
  const [pdfDownloading, setPdfDownloading] = useState(false);

  // Estados para importación masiva de Excel
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [importPreviewData, setImportPreviewData] = useState<any[]>([]);
  const [isImporting, setIsImporting] = useState(false);
  const [importResult, setImportResult] = useState<{ successCount: number; updatedCount: number; failedCount: number; errors: string[] } | null>(null);
  const importFileRef = useRef<HTMLInputElement>(null);

  const resetImportState = () => {
    setImportPreviewData([]);
    setImportResult(null);
    setIsImporting(false);
    if (importFileRef.current) importFileRef.current.value = '';
  };

  // Estados y función para exportación de inventario a formato CSV
  const [isExportMenuOpen, setIsExportMenuOpen] = useState(false);

  const handleExportCsv = (onlyFiltered: boolean = true) => {
    if (!canUserExport(userData, user?.email)) {
      alert("No cuentas con permisos para exportar datos del inventario.");
      return;
    }

    const dataToExport = onlyFiltered ? filteredEquipos : equipos;
    if (dataToExport.length === 0) {
      alert("No hay equipos disponibles para exportar con los filtros seleccionados.");
      return;
    }

    const exportRows = dataToExport.map(buildEquipoFullExportData);
    const dateStr = new Date().toISOString().split('T')[0];
    const hasActiveFilters = Boolean(searchTerm || filterEstado !== 'Todos' || filterMarca !== 'Todos' || filterArea !== 'Todos');
    const typeLabel = onlyFiltered && hasActiveFilters ? 'Filtrado' : 'Completo';
    const fileName = `Inventario_Equipos_TI_FCS_${typeLabel}_${dateStr}`;
    
    createAndDownloadCsv(exportRows, fileName);
    setIsExportMenuOpen(false);
  };

  const handleDescargarPlantilla = () => {
    const headers = [
      {
        'Service Tag *': 'ST-DEMO123',
        'Número de Serie': 'SN-VAL456789',
        'Marca *': 'Dell',
        'Modelo *': 'Latitude 5430',
        'Procesador': 'Intel Core i7-1265U',
        'Procesador Marca': 'Intel',
        'Procesador Familia': 'Core i7',
        'Procesador Velocidad': '1.80 GHz',
        'Memoria RAM': '16 GB',
        'Tipo RAM': 'DDR4',
        'Tipo Almacenamiento': 'SSD',
        'Capacidad Almacenamiento': '512 GB',
        'Tamaño Pantalla': '14 pulgadas',
        'Sistema Operativo': 'Windows 11 Pro',
        'Estado (Disponible, En uso, En reparación, Dado de baja) *': 'Disponible',
        'Operatividad (Operativo, No Operativo)': 'Operativo',
        'Fecha Compra (AAAA-MM-DD)': '2025-06-15',
        'Fecha Inicio Garantía (AAAA-MM-DD)': '2025-06-15',
        'Fecha Vencimiento Garantía (AAAA-MM-DD)': '2028-06-15',
        'Tipo Garantía': 'Soporte en Sitio',
        'Proveedor Garantía': 'Dell Premier Support',
        'Número Factura': 'FAC-A-9018',
        'Proveedor': 'Distribuidora de Cómputo S.A.',
        'Costo (Número)': '16800',
        'Moneda': 'MXN',
        'Número Póliza': 'POL-9102-12',
        'Aseguradora': 'Axa Seguros',
        'Vigencia Póliza Fin (AAAA-MM-DD)': '2026-06-15',
        'Usuario Asignado (Nombre completo)': '',
        'Área': '',
        'Ubicación': '',
        'Observaciones': 'Ingreso de lote por reabastecimiento TI.'
      }
    ];

    const worksheet = XLSX.utils.json_to_sheet(headers);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, "Plantilla_Importar_Equipos");
    XLSX.writeFile(workbook, "plantilla_importacion_equipos.xlsx");
  };

  const handleSelectImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    
    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const data = new Uint8Array(event.target?.result as ArrayBuffer);
        const workbook = XLSX.read(data, { type: 'array', cellDates: true });
        const sheetName = workbook.SheetNames[0];
        const worksheet = workbook.Sheets[sheetName];
        const json: any[] = XLSX.utils.sheet_to_json(worksheet, { defval: '' });
        
        // Filtrar filas completamente vacías
        const filteredJson = json.filter((row: any) => {
          return Object.values(row).some(
            val => val !== undefined && val !== null && String(val).trim() !== ''
          );
        });

        if (filteredJson.length === 0) {
          alert("El archivo Excel está vacío o no tiene registros válidos.");
          return;
        }

        const cleanKey = (str: string) => {
          if (!str) return '';
          return str
            .toLowerCase()
            .replace(/\s*[(*\[\{].*?[)*\]\}]\s*/g, '') // Remove parenthesis/brackets content e.g. "Estado (Disponible...)" -> "Estado"
            .normalize("NFD")
            .replace(/[\u0300-\u036f]/g, "") // Remove accents and diacritics
            .replace(/[^a-z0-9]/g, "");     // Strip all non-alphanumeric chars
        };

        const parseExcelDate = (val: any) => {
          if (!val) return '';
          if (val instanceof Date) {
            if (isNaN(val.getTime())) return '';
            const y = val.getFullYear();
            const m = String(val.getMonth() + 1).padStart(2, '0');
            const d = String(val.getDate()).padStart(2, '0');
            return `${y}-${m}-${d}`;
          }
          const str = String(val).trim();
          if (/^\d{4}-\d{2}-\d{2}/.test(str)) {
            return str.substring(0, 10);
          }
          if (!isNaN(Number(str)) && Number(str) > 30000 && Number(str) < 60000) {
            const date = new Date((Number(str) - 25569) * 86400 * 1000);
            const y = date.getFullYear();
            const m = String(date.getMonth() + 1).padStart(2, '0');
            const d = String(date.getDate()).padStart(2, '0');
            return `${y}-${m}-${d}`;
          }
          const dMy = str.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})/);
          if (dMy) {
            const d = dMy[1].padStart(2, '0');
            const m = dMy[2].padStart(2, '0');
            const y = dMy[3];
            return `${y}-${m}-${d}`;
          }
          return str;
        };

        const normalized = filteredJson.map((row: any) => {
          const findVal = (keys: string[], defaultVal = '') => {
            // 1. Direct exact match
            for (const key of keys) {
              if (row[key] !== undefined && row[key] !== null) {
                const sVal = String(row[key]).trim();
                if (sVal.toLowerCase() === 'undefined' || sVal.toLowerCase() === 'null') {
                  return defaultVal;
                }
                return row[key];
              }
            }

            // 2. Case-insensitive match
            const lowerKeys = keys.map(k => k.toLowerCase());
            for (const rowKey of Object.keys(row)) {
              if (lowerKeys.includes(rowKey.toLowerCase())) {
                const val = row[rowKey];
                if (val !== undefined && val !== null) {
                  const sVal = String(val).trim();
                  if (sVal.toLowerCase() === 'undefined' || sVal.toLowerCase() === 'null') {
                    return defaultVal;
                  }
                  return val;
                }
              }
            }

            // 3. Cleaned keys match
            const cleanedCandidates = keys.map(k => cleanKey(k));
            for (const rowKey of Object.keys(row)) {
              const cleanedRowKey = cleanKey(rowKey);
              if (cleanedCandidates.includes(cleanedRowKey)) {
                const val = row[rowKey];
                if (val !== undefined && val !== null) {
                  const sVal = String(val).trim();
                  if (sVal.toLowerCase() === 'undefined' || sVal.toLowerCase() === 'null') {
                    return defaultVal;
                  }
                  return val;
                }
              }
            }

            // 4. Substring / fuzzy match
            for (const rowKey of Object.keys(row)) {
              const cleanedRowKey = cleanKey(rowKey);
              for (const candidate of cleanedCandidates) {
                if (candidate && cleanedRowKey && (cleanedRowKey.includes(candidate) || candidate.includes(cleanedRowKey))) {
                  const val = row[rowKey];
                  if (val !== undefined && val !== null) {
                    const sVal = String(val).trim();
                    if (sVal.toLowerCase() === 'undefined' || sVal.toLowerCase() === 'null') {
                      return defaultVal;
                    }
                    return val;
                  }
                }
              }
            }

            return defaultVal;
          };
          
          return {
            nombreEquipo: String(findVal(['nombreEquipo', 'nombre_equipo', 'nombre', 'hostname', 'devicename', 'device_name', 'equipo_nombre']) || '').trim(),
            serviceTag: String(findVal(['serviceTag', 'servicetags', 'tag', 'etiquetadeservicio', 'etiquetade-servicio', 'service_tag', 'service-tag', 'st'])).trim(),
            numeroSerie: String(findVal(['numeroSerie', 'numerodeserie', 'serie', 'serialnumber', 'serial_number', 'serial', 'n_serie', 'n-serie'])).trim(),
            marca: String(findVal(['marca', 'brand', 'fabricante', 'col_marca'])).trim(),
            modelo: String(findVal(['modelo', 'model', 'nombremodelo', 'col_modelo'])).trim(),
            procesador: findVal(['procesador', 'cpu', 'processor']),
            procesadorMarca: findVal(['procesadorMarca', 'marcaprocesador', 'cpu_brand', 'intel/amd']),
            procesadorFamilia: findVal(['procesadorFamilia', 'familiaprocesador', 'cpu_family']),
            procesadorVelocidad: findVal(['procesadorVelocidad', 'velocidadprocesador', 'cpu_speed']),
            ram: findVal(['ram', 'memoria', 'memory', 'ram_gb']),
            ramTipo: findVal(['ramTipo', 'tiporam', 'ram_type']),
            tipoAlmacenamiento: findVal(['tipoAlmacenamiento', 'tipoalmacen', 'storage_type'], 'SSD'),
            capacidadAlmacenamiento: findVal(['capacidadAlmacenamiento', 'capacidadalmacen', 'storage_capacity', 'disco']),
            tamanoPantalla: findVal(['tamanoPantalla', 'pantalla', 'screen_size', 'pulgadas']),
            sistemaOperativo: findVal(['sistemaOperativo', 'so', 'os', 'operatingsystem']),
            estado: findVal(['estado', 'status', 'estadoinventario'], 'Disponible'),
            operatividad: findVal(['operatividad', 'operabilidad', 'operativo', 'health'], 'Operativo'),
            fechaCompra: parseExcelDate(findVal(['fechaCompra', 'fechadecompra', 'purchase_date', 'compra'])),
            fechaInicioGarantia: parseExcelDate(findVal(['fechaInicioGarantia', 'fechainiciogarantia'])),
            fechaVencimientoGarantia: parseExcelDate(findVal(['fechaVencimientoGarantia', 'fechavencimientogarantia', 'vencimientogarantia', 'garantia_vence'])),
            tipoGarantia: findVal(['tipoGarantia', 'tipodegarantia', 'warranty_type']),
            proveedorGarantia: findVal(['proveedorGarantia', 'proveedordegarantia', 'warranty_provider']),
            numeroFactura: findVal(['numeroFactura', 'factura', 'invoice_number']),
            fechaFactura: parseExcelDate(findVal(['fechaFactura', 'fechafactura', 'invoice_date'])),
            proveedor: findVal(['proveedor', 'vendor', 'seller']),
            costo: Number(findVal(['costo', 'cost', 'precio', 'price', 'valor'], '0')) || 0,
            moneda: findVal(['moneda', 'currency'], 'MXN'),
            numeroPoliza: findVal(['numeroPoliza', 'polizadeseguro', 'poliza', 'insurance_policy'], 'ENA910900700'),
            tieneAntivirus: String(findVal(['tieneAntivirus', 'tiene_antivirus', 'antivirus_activo', 'antivirus', 'proteccion_antivirus', 'proteccionantivirus'], '')).toLowerCase() === 'si' || String(findVal(['tieneAntivirus', 'tiene_antivirus', 'antivirus_activo', 'antivirus', 'proteccion_antivirus', 'proteccionantivirus'], '')).toLowerCase() === 'sí' || String(findVal(['tieneAntivirus', 'tiene_antivirus', 'antivirus_activo', 'antivirus', 'proteccion_antivirus', 'proteccionantivirus'], '')).toLowerCase() === 'true' || true,
            antivirusMarca: findVal(['antivirusMarca', 'marca_antivirus', 'marcaantivirus', 'antivirus_brand', 'antivirus_vendor'], 'Trend Micro'),
            antivirusAplicativo: findVal(['antivirusAplicativo', 'aplicativo_antivirus', 'antivirus_software', 'antivirus_name', 'antivirus_app'], 'Apex One Security Agent'),
            antivirusVigencia: parseExcelDate(findVal(['antivirusVigencia', 'vigencia_antivirus', 'vencimiento_antivirus', 'antivirus_expiration', 'antivirus_date', 'vigenciaantivirus'], '2026-11-19')),
            aseguradora: findVal(['aseguradora', 'companiaaseguradora', 'insurance_company'], 'Axa Seguros'),
            vigenciaPolizaInicio: parseExcelDate(findVal(['vigenciaPolizaInicio', 'iniciopoliza', 'vigenciaseguroinicio'], '2026-05-01')),
            vigenciaPolizaFin: parseExcelDate(findVal(['vigenciaPolizaFin', 'finpoliza', 'vigenciasegurofin', 'fechavencimientopoliza'], '2027-05-01')),
            usuarioAsignadoNombre: findVal(['usuarioAsignadoNombre', 'usuario', 'asignadoa', 'nombreusuario', 'nombre_usuario', 'usuarioasignado']),
            area: findVal(['area', 'departamento', 'department']),
            ubicacion: findVal(['ubicacion', 'location', 'oficina']),
            observaciones: findVal(['observaciones', 'notas', 'notes', 'comments', 'comentarios'])
          };
        });
        
        setImportPreviewData(normalized);
      } catch (err: any) {
        alert("Error al parsear el archivo Excel: " + err.message);
      }
    };
    reader.readAsArrayBuffer(file);
  };

  const handleImportarExcel = async () => {
    if (importPreviewData.length === 0) return;
    setIsImporting(true);
    setImportResult(null);

    let success = 0;
    let updated = 0;
    let failed = 0;
    const errors: string[] = [];

    for (let i = 0; i < importPreviewData.length; i++) {
      const row = importPreviewData[i];
      
      // Validaciones básicas
      if (!row.serviceTag && !row.numeroSerie) {
        failed++;
        errors.push(`Fila ${i + 1}: Sin Service Tag ni Número de Serie (ambos vacíos).`);
        continue;
      }
      if (!row.marca || row.marca === '' || row.marca === 'undefined' || row.marca === 'null') {
        failed++;
        errors.push(`Fila ${i + 1} (${row.serviceTag || row.numeroSerie}): Falta rellenar la Marca del equipo.`);
        continue;
      }
      if (!row.modelo || row.modelo === '' || row.modelo === 'undefined' || row.modelo === 'null') {
        failed++;
        errors.push(`Fila ${i + 1} (${row.serviceTag || row.numeroSerie}): Falta rellenar el Modelo del equipo.`);
        continue;
      }

      const sTag = (row.serviceTag || row.numeroSerie || '').trim();

      // Búsqueda de equipo existente por Service Tag o Serie
      const existingEquipo = equipos.find(eq => 
        (sTag && (eq.serviceTag?.toLowerCase() === sTag.toLowerCase() || eq.numeroSerie?.toLowerCase() === sTag.toLowerCase())) ||
        (row.numeroSerie && (eq.serviceTag?.toLowerCase() === row.numeroSerie.trim().toLowerCase() || eq.numeroSerie?.toLowerCase() === row.numeroSerie.trim().toLowerCase()))
      );

      if (existingEquipo) {
        // --- LÓGICA DE ACTUALIZACIÓN MASIVA PARA REGISTROS DUPLICADOS / EXISTENTES ---
        try {
          const updatesToApply: Record<string, any> = {};
          const changedFieldsList: string[] = [];

          // Helper para evaluar y recolectar cambios
          const checkAndStage = (fieldKey: keyof Equipo, newRawVal: any, fieldLabel: string) => {
            if (newRawVal === undefined || newRawVal === null) return;
            const strNewVal = String(newRawVal).trim();
            if (strNewVal === '' || strNewVal === 'undefined' || strNewVal === 'null') return;

            const strOldVal = String(existingEquipo[fieldKey] ?? '').trim();
            if (strNewVal !== strOldVal) {
              updatesToApply[fieldKey] = typeof existingEquipo[fieldKey] === 'number' ? Number(strNewVal) : strNewVal;
              changedFieldsList.push(`${fieldLabel}: "${strOldVal || 'Vacío'}" ➔ "${strNewVal}"`);
            }
          };

          // Comparación de campos
          if (row.nombreEquipo && String(row.nombreEquipo).trim() !== '' && String(row.nombreEquipo).trim() !== (existingEquipo.nombreEquipo || '').trim()) {
            checkAndStage('nombreEquipo', row.nombreEquipo, 'Nombre de Equipo');
          }
          checkAndStage('marca', row.marca, 'Marca');
          checkAndStage('modelo', row.modelo, 'Modelo');
          checkAndStage('procesador', row.procesador, 'Procesador');
          checkAndStage('procesadorMarca', row.procesadorMarca, 'Procesador Marca');
          checkAndStage('procesadorFamilia', row.procesadorFamilia, 'Procesador Familia');
          checkAndStage('procesadorVelocidad', row.procesadorVelocidad, 'Procesador Velocidad');
          checkAndStage('ram', row.ram, 'RAM');
          checkAndStage('ramTipo', row.ramTipo, 'Tipo RAM');
          checkAndStage('tipoAlmacenamiento', row.tipoAlmacenamiento, 'Tipo Almacenamiento');
          checkAndStage('capacidadAlmacenamiento', row.capacidadAlmacenamiento, 'Capacidad Almacenamiento');
          checkAndStage('tamanoPantalla', row.tamanoPantalla, 'Tamaño Pantalla');
          checkAndStage('sistemaOperativo', row.sistemaOperativo, 'Sistema Operativo');

          // Estado y Operatividad
          if (row.estado && ['En uso', 'Disponible', 'En reparación', 'Dado de baja'].includes(row.estado) && row.estado !== existingEquipo.estado) {
            updatesToApply.estado = row.estado;
            changedFieldsList.push(`Estado: "${existingEquipo.estado || 'Vacío'}" ➔ "${row.estado}"`);
          }
          if (row.operatividad && ['Operativo', 'No Operativo'].includes(row.operatividad) && row.operatividad !== existingEquipo.operatividad) {
            updatesToApply.operatividad = row.operatividad;
            changedFieldsList.push(`Operatividad: "${existingEquipo.operatividad || 'Vacío'}" ➔ "${row.operatividad}"`);
          }

          // Garantías y Compras
          checkAndStage('fechaCompra', row.fechaCompra, 'Fecha Compra');
          checkAndStage('fechaInicioGarantia', row.fechaInicioGarantia, 'Inicio Garantía');
          checkAndStage('fechaVencimientoGarantia', row.fechaVencimientoGarantia, 'Fin Garantía');
          checkAndStage('tipoGarantia', row.tipoGarantia, 'Tipo Garantía');
          checkAndStage('proveedorGarantia', row.proveedorGarantia, 'Proveedor Garantía');
          checkAndStage('numeroFactura', row.numeroFactura, 'No. Factura');
          checkAndStage('fechaFactura', row.fechaFactura, 'Fecha Factura');
          checkAndStage('proveedor', row.proveedor, 'Proveedor');
          if (row.costo !== undefined && row.costo !== null && Number(row.costo) > 0 && Number(row.costo) !== Number(existingEquipo.costo || 0)) {
            updatesToApply.costo = Number(row.costo);
            changedFieldsList.push(`Costo: "$${existingEquipo.costo || 0}" ➔ "$${Number(row.costo)}"`);
          }
          checkAndStage('moneda', row.moneda, 'Moneda');

          // Pólizas de Seguro
          checkAndStage('numeroPoliza', row.numeroPoliza, 'Número Póliza');
          checkAndStage('aseguradora', row.aseguradora, 'Aseguradora');
          checkAndStage('vigenciaPolizaInicio', row.vigenciaPolizaInicio, 'Vigencia Póliza Inicio');
          checkAndStage('vigenciaPolizaFin', row.vigenciaPolizaFin, 'Vigencia Póliza Fin');

          // Antivirus
          if (row.tieneAntivirus !== undefined && row.tieneAntivirus !== null) {
            const hasAVBool = Boolean(row.tieneAntivirus);
            if (hasAVBool !== Boolean(existingEquipo.tieneAntivirus)) {
              updatesToApply.tieneAntivirus = hasAVBool;
              changedFieldsList.push(`Protección Antivirus: "${existingEquipo.tieneAntivirus ? 'Sí' : 'No'}" ➔ "${hasAVBool ? 'Sí' : 'No'}"`);
            }
          }
          checkAndStage('antivirusMarca', row.antivirusMarca, 'Marca Antivirus');
          checkAndStage('antivirusAplicativo', row.antivirusAplicativo, 'Aplicativo Antivirus');
          checkAndStage('antivirusVigencia', row.antivirusVigencia, 'Vigencia Antivirus');
          if ((row.antivirusMarca || row.antivirusAplicativo) && !existingEquipo.tieneAntivirus && !updatesToApply.hasOwnProperty('tieneAntivirus')) {
            updatesToApply.tieneAntivirus = true;
          }

          // Ubicación, Asignación y Área
          checkAndStage('usuarioAsignadoNombre', row.usuarioAsignadoNombre, 'Usuario Asignado');
          checkAndStage('area', row.area, 'Área');
          checkAndStage('ubicacion', row.ubicacion, 'Ubicación');
          checkAndStage('observaciones', row.observaciones, 'Observaciones');

          // Si se encontraron campos para actualizar:
          if (Object.keys(updatesToApply).length > 0) {
            await updateDoc(doc(db, 'equipos', existingEquipo.id), {
              ...updatesToApply,
              actualizadoEn: serverTimestamp()
            });

            // Registrar en la bitácora
            await addDoc(collection(db, 'historial'), {
              equipoId: existingEquipo.id,
              accion: 'Actualización Masiva Excel',
              usuarioAsignado: updatesToApply.usuarioAsignadoNombre || existingEquipo.usuarioAsignadoNombre || 'Disponible',
              descripcion: `Actualización masiva vía Excel (${changedFieldsList.length} campo(s) modificados: ${changedFieldsList.join(', ')}).`,
              usuarioResponsable: user?.displayName || user?.email || 'Sistema de Importación',
              fecha: serverTimestamp()
            });

            if (updatesToApply.usuarioAsignadoNombre) {
              await addDoc(collection(db, 'historial'), {
                equipoId: existingEquipo.id,
                accion: 'Asignación',
                usuarioAsignado: updatesToApply.usuarioAsignadoNombre,
                descripcion: `Reasignación masiva de equipo vía Excel a ${updatesToApply.usuarioAsignadoNombre}.`,
                usuarioResponsable: user?.displayName || user?.email || 'Sistema de Importación',
                fecha: serverTimestamp(),
                fechaInicioAsignacion: new Date().toISOString().split('T')[0],
                fechaFinAsignacion: '',
                usuarioAsignadoPuesto: updatesToApply.area || existingEquipo.area || '',
                usuarioAsignadoDireccion: updatesToApply.ubicacion || existingEquipo.ubicacion || '',
                usuarioAsignadoTipo: 'Interno',
                usuarioAsignadoNoEmpleado: ''
              });
            }

            updated++;
            errors.push(`Fila ${i + 1} (${sTag}): ¡Equipo actualizado masivamente! Se modificaron ${changedFieldsList.length} campo(s).`);
          } else {
            failed++;
            errors.push(`Fila ${i + 1} (${sTag}): El equipo ya existe y los datos en Excel son idénticos a los actuales.`);
          }
        } catch (updateErr: any) {
          failed++;
          errors.push(`Fila ${i + 1} (${sTag}): Error al actualizar equipo en Firebase - ${updateErr.message}`);
        }

        continue;
      }

      // --- LÓGICA DE CREACIÓN PARA EQUIPOS NUEVOS ---
      try {
        const estadoValido = ['En uso', 'Disponible', 'En reparación', 'Dado de baja'].includes(row.estado) 
          ? row.estado 
          : 'Disponible';
        
        const operatividadValida = ['Operativo', 'No Operativo'].includes(row.operatividad)
          ? row.operatividad
          : 'Operativo';

        const finalRowData = {
          serviceTag: sTag,
          numeroSerie: (row.numeroSerie || sTag).trim(),
          marca: row.marca.trim(),
          modelo: row.modelo.trim(),
          procesador: row.procesador ? String(row.procesador).trim() : '',
          procesadorMarca: row.procesadorMarca ? String(row.procesadorMarca).trim() : '',
          procesadorFamilia: row.procesadorFamilia ? String(row.procesadorFamilia).trim() : '',
          procesadorVelocidad: row.procesadorVelocidad ? String(row.procesadorVelocidad).trim() : '',
          ram: row.ram ? String(row.ram).trim() : '',
          ramTipo: row.ramTipo ? String(row.ramTipo).trim() : '',
          tipoAlmacenamiento: row.tipoAlmacenamiento ? String(row.tipoAlmacenamiento).trim() : 'SSD',
          capacidadAlmacenamiento: row.capacidadAlmacenamiento ? String(row.capacidadAlmacenamiento).trim() : '',
          tamanoPantalla: row.tamanoPantalla ? String(row.tamanoPantalla).trim() : '',
          sistemaOperativo: row.sistemaOperativo ? String(row.sistemaOperativo).trim() : '',
          estado: estadoValido,
          operatividad: operatividadValida,
          fechaCompra: row.fechaCompra || '',
          fechaInicioGarantia: row.fechaInicioGarantia || '',
          fechaVencimientoGarantia: row.fechaVencimientoGarantia || '',
          tipoGarantia: row.tipoGarantia || '',
          proveedorGarantia: row.proveedorGarantia || '',
          numeroFactura: row.numeroFactura || '',
          fechaFactura: row.fechaFactura || '',
          proveedor: row.proveedor || '',
          costo: Number(row.costo) || 0,
          moneda: row.moneda || 'MXN',
          numeroPoliza: row.numeroPoliza || '',
          aseguradora: row.aseguradora || '',
          vigenciaPolizaInicio: row.vigenciaPolizaInicio || '',
          vigenciaPolizaFin: row.vigenciaPolizaFin || '',
          tieneGarantia: Boolean(row.tieneGarantia ?? (row.fechaVencimientoGarantia || row.proveedorGarantia)),
          tienePolizaSeguro: Boolean(row.tienePolizaSeguro ?? (row.numeroPoliza || row.vigenciaPolizaFin || row.aseguradora)),
          tieneAntivirus: Boolean(row.tieneAntivirus || row.antivirusMarca || row.antivirusAplicativo),
          antivirusTieneVigencia: Boolean(row.antivirusTieneVigencia ?? (row.antivirusVigencia)),
          antivirusMarca: row.antivirusMarca || '',
          antivirusAplicativo: row.antivirusAplicativo || '',
          antivirusVigencia: row.antivirusVigencia || '',
          estaAsignado: Boolean(row.estaAsignado ?? (row.estado === 'En uso' || row.usuarioAsignadoNombre)),
          usuarioAsignadoNombre: row.usuarioAsignadoNombre || '',
          area: row.area || '',
          ubicacion: row.ubicacion || '',
          observaciones: row.observaciones || '',
          creadoPor: user?.uid || 'ExcelImport',
          creadoEn: serverTimestamp(),
          actualizadoEn: serverTimestamp()
        };

        const newDocRef = await addDoc(collection(db, 'equipos'), finalRowData);

        // Bitácora de historial
        await addDoc(collection(db, 'historial'), {
          equipoId: newDocRef.id,
          accion: 'Creación',
          usuarioAsignado: finalRowData.usuarioAsignadoNombre || 'Disponible',
          descripcion: `Equipo ${finalRowData.serviceTag} registrado de forma masiva mediante importador de archivos Excel.`,
          usuarioResponsable: user?.displayName || user?.email || 'Sistema de Importación',
          fecha: serverTimestamp()
        });

        if (finalRowData.usuarioAsignadoNombre) {
          await addDoc(collection(db, 'historial'), {
            equipoId: newDocRef.id,
            accion: 'Asignación',
            usuarioAsignado: finalRowData.usuarioAsignadoNombre,
            descripcion: `Equipo asignado automáticamente a ${finalRowData.usuarioAsignadoNombre} durante la importación inicial de Excel.`,
            usuarioResponsable: user?.displayName || user?.email || 'Sistema de Importación',
            fecha: serverTimestamp(),
            fechaInicioAsignacion: '',
            fechaFinAsignacion: '',
            usuarioAsignadoPuesto: finalRowData.area || '',
            usuarioAsignadoDireccion: finalRowData.ubicacion || '',
            usuarioAsignadoTipo: 'Interno',
            usuarioAsignadoNoEmpleado: ''
          });
        }

        success++;
      } catch (err: any) {
        failed++;
        errors.push(`Fila ${i + 1} (${row.serviceTag || 'S/T'}): Error al insertar en Firebase - ${err.message}`);
      }
    }

    setImportResult({
      successCount: success,
      updatedCount: updated,
      failedCount: failed,
      errors
    });
    setIsImporting(false);
    syncAlerts(false, true).catch(err => console.warn("Error sincronizando alertas tras importación masiva:", err));
  };

  const generateAiInterpretation = async () => {
    if (!viewingEquipo) return;
    setAiReportLoading(true);
    setAiReportInterpretation('');
    setIsAiModalOpen(true);
    try {
      const response = await apiFetch("/api/equipo/ai-interpret", {
        method: "POST",
        body: JSON.stringify({
          equipo: viewingEquipo,
          tickets: detailsTickets,
          historial: detailsHistory
        }),
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.message || "Error al obtener el reporte de la IA");
      }

      const data = await response.json();
      setAiReportInterpretation(data.interpretation);
    } catch (error: any) {
      console.error(error);
      setAiReportInterpretation(`### Hubo un error al generar la interpretación con IA.\n\n${error.message || 'Por favor intente nuevamente en unos momentos.'}`);
    } finally {
      setAiReportLoading(false);
    }
  };

  const downloadReportPDF = async () => {
    if (!isAdmin) {
      alert("Acceso denegado: Solo los administradores pueden descargar informes PDF.");
      return;
    }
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
      const nameCleaned = (viewingEquipo.modelo || 'Equipo').replace(/[^a-zA-Z0-9]/g, '_');
      pdf.save(`Reporte_IA_Equipo_${nameCleaned}_${dateStr}.pdf`);
    } catch (error: any) {
      console.error("Error generating PDF:", error);
      alert("Error al generar el PDF: " + (error.message || error));
    } finally {
      setPdfDownloading(false);
    }
  };

  // Helper to parse any date representation (YYYY-MM-DD, DD/MM/YYYY, Timestamp, Date, etc.)
  const parseAnyDate = (val: any): Date | null => {
    if (!val) return null;
    if (val instanceof Date) return isNaN(val.getTime()) ? null : val;
    if (typeof val?.toDate === 'function') {
      try {
        const d = val.toDate();
        return isNaN(d.getTime()) ? null : d;
      } catch (e) {
        // ignore
      }
    }
    if (typeof val === 'number') {
      const d = new Date(val);
      return isNaN(d.getTime()) ? null : d;
    }
    if (typeof val === 'object' && val.seconds) {
      const d = new Date(val.seconds * 1000);
      return isNaN(d.getTime()) ? null : d;
    }
    if (typeof val === 'string') {
      const trimmed = val.trim();
      if (!trimmed) return null;

      // Format DD/MM/YYYY or DD-MM-YYYY
      const ddmmyyyyMatch = trimmed.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})/);
      if (ddmmyyyyMatch) {
        const day = parseInt(ddmmyyyyMatch[1], 10);
        const month = parseInt(ddmmyyyyMatch[2], 10) - 1;
        const year = parseInt(ddmmyyyyMatch[3], 10);
        const d = new Date(year, month, day, 12, 0, 0);
        return isNaN(d.getTime()) ? null : d;
      }

      // Format YYYY/MM/DD or YYYY-MM-DD
      const yyyymmddMatch = trimmed.match(/^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})/);
      if (yyyymmddMatch) {
        const year = parseInt(yyyymmddMatch[1], 10);
        const month = parseInt(yyyymmddMatch[2], 10) - 1;
        const day = parseInt(yyyymmddMatch[3], 10);
        const d = new Date(year, month, day, 12, 0, 0);
        return isNaN(d.getTime()) ? null : d;
      }

      // ISO or default Date parsing
      const cleanDate = trimmed.includes('T') ? trimmed : `${trimmed}T12:00:00`;
      const d = new Date(cleanDate);
      if (!isNaN(d.getTime())) return d;

      const fallbackD = new Date(trimmed);
      if (!isNaN(fallbackD.getTime())) return fallbackD;
    }
    return null;
  };

  // Helper calculating detailed age info of the equipment in years or months
  const getAgeInfo = (equipo: any) => {
    if (!equipo) return { text: 'Sin fecha registrada', yearsNum: '0', yearsVal: 0, sourceLabel: null, colorCategory: 'neutral' as const };

    let rawDate: any = null;
    let sourceLabel: string | null = null;

    if (equipo.fechaCompra && String(equipo.fechaCompra).trim() !== '') {
      rawDate = equipo.fechaCompra;
      sourceLabel = 'fecha de compra';
    } else if (equipo.fechaFactura && String(equipo.fechaFactura).trim() !== '') {
      rawDate = equipo.fechaFactura;
      sourceLabel = 'fecha de factura';
    } else if (equipo.fechaInicioGarantia && String(equipo.fechaInicioGarantia).trim() !== '') {
      rawDate = equipo.fechaInicioGarantia;
      sourceLabel = 'inicio de garantía';
    } else if (equipo.creadoEn) {
      rawDate = equipo.creadoEn;
      sourceLabel = 'alta en sistema';
    }

    if (!rawDate) return { text: 'Sin fecha registrada', yearsNum: '0', yearsVal: 0, sourceLabel: null, colorCategory: 'neutral' as const };

    const purchaseDate = parseAnyDate(rawDate);
    if (!purchaseDate) return { text: 'Sin fecha registrada', yearsNum: '0', yearsVal: 0, sourceLabel: null, colorCategory: 'neutral' as const };

    const diffMs = Date.now() - purchaseDate.getTime();
    if (diffMs < 0) return { text: 'Registro futuro', yearsNum: '0', yearsVal: 0, sourceLabel, colorCategory: 'neutral' as const };

    const diffDays = diffMs / (1000 * 60 * 60 * 24);
    const years = diffDays / 365.25;

    let colorCategory: 'green' | 'yellow' | 'red' | 'neutral' = 'neutral';
    if (years < 3.0) {
      colorCategory = 'green';
    } else if (years <= 4.0) {
      colorCategory = 'yellow';
    } else {
      colorCategory = 'red';
    }

    if (years < 1) {
      const months = Math.round(diffDays / 30.43);
      if (months <= 0) return { text: 'Menos de 1 mes de antigüedad', yearsNum: '0.1', yearsVal: years, sourceLabel, colorCategory };
      return { text: `${months} ${months === 1 ? 'mes' : 'meses'} de antigüedad`, yearsNum: (months / 12).toFixed(1), yearsVal: years, sourceLabel, colorCategory };
    } else {
      const formattedYears = parseFloat(years.toFixed(1));
      return { 
        text: `${formattedYears} ${formattedYears === 1 ? 'año' : 'años'} de antigüedad`, 
        yearsNum: `${formattedYears}`, 
        yearsVal: years,
        sourceLabel,
        colorCategory
      };
    }
  };

  const getAgeString = (equipo: any) => {
    const info = getAgeInfo(equipo);
    return info.sourceLabel ? info.text : null;
  };

  // Estados para tickets expandidos
  const [isTicketModalOpen, setIsTicketModalOpen] = useState(false);
  const [viewingTicket, setViewingTicket] = useState<any | null>(null);
  const [ticketUploadingFile, setTicketUploadingFile] = useState(false);
  const [ticketUploadingReport, setTicketUploadingReport] = useState(false);
  const [isSubmittingTicket, setIsSubmittingTicket] = useState(false);
  const [ticketFormData, setTicketFormData] = useState({
    numeroTicket: '',
    detalle: '',
    tipoReparacion: 'Reparación Interna', // Reparación Interna, Reparación Externa, Garantía
    personalSoporte: '',
    fechaTicket: new Date().toISOString().split('T')[0],
    evidenciaUrl: '',
    evidenciaNombre: '',
    informeUrl: '',
    informeNombre: '',
    estado: 'Resuelto',
  });

  // Refs para inputs de archivos en tickets
  const fileInputEvidenceRef = useRef<HTMLInputElement>(null);
  const fileInputReportRef = useRef<HTMLInputElement>(null);

  // Carta responsiva uploading and editing state
  const fileInputCartaRef = useRef<HTMLInputElement>(null);
  const [uploadingCarta, setUploadingCarta] = useState(false);

  // Factura uploading state
  const fileInputFacturaRef = useRef<HTMLInputElement>(null);
  const [uploadingFactura, setUploadingFactura] = useState(false);
  const formFileInputFacturaRef = useRef<HTMLInputElement>(null);
  const [pendingFacturaFile, setPendingFacturaFile] = useState<File | null>(null);

  // History editing & adding state
  const [isHistoryModalOpen, setIsHistoryModalOpen] = useState(false);
  const [selectedHistoryItem, setSelectedHistoryItem] = useState<any | null>(null);
  const [isSavingHistory, setIsSavingHistory] = useState(false);
  const [historyFormData, setHistoryFormData] = useState({
    usuarioAsignado: '',
    usuarioAsignadoPuesto: '',
    usuarioAsignadoDireccion: '',
    usuarioAsignadoNoEmpleado: '',
    usuarioAsignadoTipo: 'Interno',
    usuarioAsignadoCorreo: '',
    fechaInicioAsignacion: '',
    fechaFinAsignacion: '',
    descripcion: '',
    selectedUserId: '',
    manualUserEntry: false,
    esAsignacionActual: false,
  });

  const handleOpenAddPastAssignment = () => {
    setSelectedHistoryItem(null);
    setHistoryFormData({
      usuarioAsignado: '',
      usuarioAsignadoPuesto: '',
      usuarioAsignadoDireccion: '',
      usuarioAsignadoNoEmpleado: '',
      usuarioAsignadoTipo: 'Interno',
      usuarioAsignadoCorreo: '',
      fechaInicioAsignacion: '',
      fechaFinAsignacion: '',
      descripcion: '',
      selectedUserId: '',
      manualUserEntry: false,
      esAsignacionActual: false,
    });
    setIsHistoryModalOpen(true);
  };

  const handleOpenHistoryEdit = (item: any) => {
    setSelectedHistoryItem(item);
    setHistoryFormData({
      usuarioAsignado: item.usuarioAsignado || '',
      usuarioAsignadoPuesto: item.usuarioAsignadoPuesto || '',
      usuarioAsignadoDireccion: item.usuarioAsignadoDireccion || '',
      usuarioAsignadoNoEmpleado: item.usuarioAsignadoNoEmpleado || '',
      usuarioAsignadoTipo: item.usuarioAsignadoTipo || 'Interno',
      usuarioAsignadoCorreo: item.usuarioAsignadoCorreo || '',
      fechaInicioAsignacion: item.fechaInicioAsignacion || '',
      fechaFinAsignacion: item.fechaFinAsignacion || '',
      descripcion: item.descripcion || '',
      selectedUserId: item.usuarioAsignadoId || '',
      manualUserEntry: !item.usuarioAsignadoId,
      esAsignacionActual: Boolean(item.isCurrentActive),
    });
    setIsHistoryModalOpen(true);
  };

  const handleSelectUser = (userId: string) => {
    if (!userId) {
      setHistoryFormData(prev => ({
        ...prev,
        selectedUserId: '',
        usuarioAsignado: '',
        usuarioAsignadoCorreo: '',
        usuarioAsignadoNoEmpleado: '',
        usuarioAsignadoPuesto: '',
        usuarioAsignadoDireccion: '',
      }));
      return;
    }
    const found = usuarios.find(u => u.id === userId);
    if (found) {
      setHistoryFormData(prev => ({
        ...prev,
        selectedUserId: userId,
        usuarioAsignado: found.nombreCompleto || '',
        usuarioAsignadoCorreo: found.correo || found.email || '',
        usuarioAsignadoNoEmpleado: found.noEmpleado || found.numeroEmpleado || '',
        usuarioAsignadoPuesto: found.puesto || '',
        usuarioAsignadoDireccion: found.direccion || found.area || '',
        usuarioAsignadoTipo: found.rol === 'Consulta' ? 'Externo' : (found.tipo || 'Interno'),
      }));
    }
  };

  const handleSaveHistoryEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!viewingEquipo) return;
    if (!historyFormData.usuarioAsignado.trim()) {
      alert("Por favor ingresa o selecciona el nombre del colaborador asignado.");
      return;
    }

    setIsSavingHistory(true);
    try {
      if (selectedHistoryItem) {
        // Editing existing entry
        if (selectedHistoryItem.id?.startsWith('embedded-')) {
          const index = parseInt(selectedHistoryItem.id.replace('embedded-', ''), 10);
          if (Array.isArray(viewingEquipo.historialAsignaciones)) {
            const updated = [...viewingEquipo.historialAsignaciones];
            updated[index] = {
              ...updated[index],
              usuarioNombre: historyFormData.usuarioAsignado.trim(),
              usuarioAsignado: historyFormData.usuarioAsignado.trim(),
              puesto: historyFormData.usuarioAsignadoPuesto.trim(),
              direccion: historyFormData.usuarioAsignadoDireccion.trim(),
              noEmpleado: historyFormData.usuarioAsignadoNoEmpleado.trim(),
              tipo: historyFormData.usuarioAsignadoTipo,
              fechaInicio: historyFormData.fechaInicioAsignacion,
              fechaFin: historyFormData.fechaFinAsignacion || null,
              motivo: historyFormData.descripcion.trim(),
            };
            await updateDoc(doc(db, 'equipos', viewingEquipo.id), {
              historialAsignaciones: updated,
              actualizadoEn: serverTimestamp()
            });
            setViewingEquipo(prev => prev ? ({ ...prev, historialAsignaciones: updated }) : prev);
          }
        } else {
          const docRef = doc(db, 'historial', selectedHistoryItem.id);
          await updateDoc(docRef, {
            usuarioAsignado: historyFormData.usuarioAsignado.trim(),
            usuarioAsignadoPuesto: historyFormData.usuarioAsignadoPuesto.trim(),
            usuarioAsignadoDireccion: historyFormData.usuarioAsignadoDireccion.trim(),
            usuarioAsignadoNoEmpleado: historyFormData.usuarioAsignadoNoEmpleado.trim(),
            usuarioAsignadoTipo: historyFormData.usuarioAsignadoTipo,
            usuarioAsignadoCorreo: historyFormData.usuarioAsignadoCorreo.trim(),
            fechaInicioAsignacion: historyFormData.fechaInicioAsignacion,
            fechaFinAsignacion: historyFormData.fechaFinAsignacion,
            descripcion: historyFormData.descripcion.trim(),
            actualizadoEn: serverTimestamp(),
          });

          // Si el registro editado era el custodio activo actual y ahora se le asignó fecha de fin
          if (
            selectedHistoryItem.isCurrentActive &&
            historyFormData.fechaFinAsignacion &&
            viewingEquipo.usuarioAsignadoNombre?.toLowerCase().trim() === selectedHistoryItem.usuarioAsignado?.toLowerCase().trim()
          ) {
            const equipoReleasePayload: Partial<Equipo> = {
              fechaFinAsignacion: historyFormData.fechaFinAsignacion,
              estado: 'Disponible' as EquipmentStatus,
              estaAsignado: false,
              usuarioAsignadoNombre: '',
              usuarioAsignadoId: '',
              usuarioAsignadoPuesto: '',
              usuarioAsignadoDireccion: '',
              usuarioAsignadoNoEmpleado: '',
              actualizadoEn: serverTimestamp() as any
            };
            await updateDoc(doc(db, 'equipos', viewingEquipo.id), sanitizeEquipoUpdatePayload(equipoReleasePayload));
            setViewingEquipo(prev => prev ? ({ ...prev, ...equipoReleasePayload } as any) : prev);
          }
        }
      } else {
        // Adding NEW assignment record (either past or current)
        const isPast = Boolean(historyFormData.fechaFinAsignacion);
        const accion = isPast ? 'Asignación Histórica' : 'Asignación';
        
        await addDoc(collection(db, 'historial'), {
          equipoId: viewingEquipo.id,
          accion: accion,
          usuarioAsignado: historyFormData.usuarioAsignado.trim(),
          usuarioAsignadoId: historyFormData.selectedUserId || '',
          usuarioAsignadoPuesto: historyFormData.usuarioAsignadoPuesto.trim(),
          usuarioAsignadoDireccion: historyFormData.usuarioAsignadoDireccion.trim(),
          usuarioAsignadoNoEmpleado: historyFormData.usuarioAsignadoNoEmpleado.trim(),
          usuarioAsignadoTipo: historyFormData.usuarioAsignadoTipo,
          usuarioAsignadoCorreo: historyFormData.usuarioAsignadoCorreo.trim(),
          fechaInicioAsignacion: historyFormData.fechaInicioAsignacion || '',
          fechaFinAsignacion: historyFormData.fechaFinAsignacion || '',
          descripcion: historyFormData.descripcion.trim() || (isPast 
            ? `Asignación histórica registrada para ${historyFormData.usuarioAsignado.trim()}${historyFormData.fechaInicioAsignacion ? ` (Del ${formatDate(historyFormData.fechaInicioAsignacion)} al ${formatDate(historyFormData.fechaFinAsignacion)})` : ''}.`
            : `Asignación de equipo registrada para ${historyFormData.usuarioAsignado.trim()}.`),
          usuarioResponsable: userData?.nombreCompleto || user?.displayName || user?.email || 'Administrador TI',
          usuarioEmail: user?.email || '',
          fecha: historyFormData.fechaInicioAsignacion ? new Date(historyFormData.fechaInicioAsignacion + 'T12:00:00') : serverTimestamp(),
          creadoEn: serverTimestamp(),
        });

        // Also update equipment if requested or marked as current
        if (historyFormData.esAsignacionActual) {
          const prevUser = viewingEquipo.usuarioAsignadoNombre?.trim();
          const nextUser = historyFormData.usuarioAsignado.trim();
          const isReassigningOccupied = Boolean(prevUser && prevUser.toLowerCase() !== nextUser.toLowerCase());
          const fechaFinAnterior = historyFormData.fechaInicioAsignacion || new Date().toISOString().split('T')[0];

          if (isReassigningOccupied && prevUser) {
            // 1. Cerrar registros abiertos en historial para el usuario anterior
            try {
              const qOpen = query(collection(db, 'historial'), where('equipoId', '==', viewingEquipo.id));
              const snapOpen = await getDocs(qOpen);
              const updates: Promise<any>[] = [];
              snapOpen.docs.forEach((d) => {
                const data = d.data();
                const docName = data.usuarioAsignado || data.usuarioAsignadoNombre;
                if (docName && docName.toLowerCase().trim() === prevUser.toLowerCase() && !data.fechaFinAsignacion) {
                  updates.push(
                    updateDoc(doc(db, 'historial', d.id), {
                      fechaFinAsignacion: fechaFinAnterior,
                      motivoFin: 'Reasignación de equipo a nuevo colaborador',
                      descripcion: data.descripcion
                        ? `${data.descripcion} [Custodia finalizada el ${formatDate(fechaFinAnterior)}: Reasignado a ${nextUser}]`
                        : `Custodia concluida el ${formatDate(fechaFinAnterior)}. Reasignado a ${nextUser}.`,
                      actualizadoEn: serverTimestamp()
                    })
                  );
                }
              });
              if (updates.length > 0) await Promise.all(updates);

              // 2. Registrar explícitamente el cierre de la asignación anterior
              await addDoc(collection(db, 'historial'), {
                equipoId: viewingEquipo.id,
                accion: 'Fin de Custodia / Devolución',
                usuarioAsignado: prevUser,
                usuarioAsignadoPuesto: (viewingEquipo as any).usuarioAsignadoPuesto || '',
                usuarioAsignadoDireccion: (viewingEquipo as any).usuarioAsignadoDireccion || viewingEquipo.area || '',
                usuarioAsignadoNoEmpleado: (viewingEquipo as any).usuarioAsignadoNoEmpleado || '',
                usuarioAsignadoTipo: (viewingEquipo as any).usuarioAsignadoTipo || 'Interno',
                fechaInicioAsignacion: (viewingEquipo as any).fechaInicioAsignacion || '',
                fechaFinAsignacion: fechaFinAnterior,
                motivoFin: 'Reasignación de equipo a nuevo colaborador',
                descripcion: `Fin de período de custodia de ${prevUser}. Activo reasignado a ${nextUser}.`,
                usuarioResponsable: userData?.nombreCompleto || user?.displayName || user?.email || 'Administrador TI',
                usuarioEmail: user?.email || '',
                fecha: new Date(fechaFinAnterior + 'T12:00:00'),
                creadoEn: serverTimestamp()
              });
            } catch (err) {
              console.warn('Error closing previous assignment in history:', err);
            }

            // 3. Actualizar historial incrustado en el equipo
            if (Array.isArray(viewingEquipo.historialAsignaciones)) {
              const updatedEmbedded = viewingEquipo.historialAsignaciones.map((ha: any) => {
                const haName = ha.usuarioNombre || ha.usuarioAsignado;
                if (haName && haName.toLowerCase().trim() === prevUser.toLowerCase() && !ha.fechaFin) {
                  return { ...ha, fechaFin: fechaFinAnterior, motivoFin: 'Reasignación de equipo' };
                }
                return ha;
              });
              updatedEmbedded.push({
                usuarioNombre: nextUser,
                usuarioId: historyFormData.selectedUserId || '',
                fechaInicio: historyFormData.fechaInicioAsignacion || fechaFinAnterior,
                motivo: `Reasignación tras custodia de ${prevUser}`,
                tipo: historyFormData.usuarioAsignadoTipo || 'Interno',
                puesto: historyFormData.usuarioAsignadoPuesto || '',
                direccion: historyFormData.usuarioAsignadoDireccion || '',
                noEmpleado: historyFormData.usuarioAsignadoNoEmpleado || ''
              });
              await updateDoc(doc(db, 'equipos', viewingEquipo.id), {
                historialAsignaciones: updatedEmbedded
              });
            }
          }

          const docRef = doc(db, 'equipos', viewingEquipo.id);
          const equipoUpdatePayload: Partial<Equipo> = {
            usuarioAsignadoNombre: historyFormData.usuarioAsignado.trim(),
            usuarioAsignadoId: historyFormData.selectedUserId || '',
            usuarioAsignadoPuesto: historyFormData.usuarioAsignadoPuesto.trim(),
            usuarioAsignadoDireccion: historyFormData.usuarioAsignadoDireccion.trim(),
            usuarioAsignadoNoEmpleado: historyFormData.usuarioAsignadoNoEmpleado.trim(),
            usuarioAsignadoTipo: historyFormData.usuarioAsignadoTipo,
            area: historyFormData.usuarioAsignadoDireccion.trim() || viewingEquipo.area || '',
            estado: 'En uso' as EquipmentStatus,
            fechaInicioAsignacion: historyFormData.fechaInicioAsignacion || new Date().toISOString().split('T')[0],
            fechaFinAsignacion: historyFormData.fechaFinAsignacion || '',
            actualizadoEn: serverTimestamp() as any
          };
          await updateDoc(docRef, sanitizeEquipoUpdatePayload(equipoUpdatePayload));
          setViewingEquipo(prev => prev ? ({ ...prev, ...equipoUpdatePayload } as any) : prev);
        }
      }

      // Close modal
      setIsHistoryModalOpen(false);
      setSelectedHistoryItem(null);

      // Refresh history list
      const qHistory = query(
        collection(db, 'historial'), 
        where('equipoId', '==', viewingEquipo.id),
        orderBy('fecha', 'desc')
      );
      const snapHistory = await getDocs(qHistory);
      setDetailsHistory(snapHistory.docs.map(doc => ({ id: doc.id, ...doc.data() })));

      alert(selectedHistoryItem ? "Registro de asignación actualizado con éxito." : "Asignación histórica guardada con éxito en el historial.");
    } catch (err: any) {
      console.error("Error saving history record:", err);
      alert("Error al procesar el registro de asignación: " + (err.message || 'Error de conexión'));
    } finally {
      setIsSavingHistory(false);
    }
  };

  const executeDeleteHistoryEntry = async (id: string) => {
    try {
      if (id.startsWith('embedded-')) {
        const index = parseInt(id.replace('embedded-', ''), 10);
        if (viewingEquipo && Array.isArray(viewingEquipo.historialAsignaciones)) {
          const updated = [...viewingEquipo.historialAsignaciones];
          updated.splice(index, 1);
          await updateDoc(doc(db, 'equipos', viewingEquipo.id), {
            historialAsignaciones: updated,
            actualizadoEn: serverTimestamp()
          });
          setViewingEquipo(prev => prev ? ({ ...prev, historialAsignaciones: updated }) : prev);
        }
      } else {
        await deleteDoc(doc(db, 'historial', id));
      }
      
      // Refresh history
      if (viewingEquipo) {
        const qHistory = query(
          collection(db, 'historial'), 
          where('equipoId', '==', viewingEquipo.id),
          orderBy('fecha', 'desc')
        );
        const snapHistory = await getDocs(qHistory);
        setDetailsHistory(snapHistory.docs.map(doc => ({ id: doc.id, ...doc.data() })));
      }
      setHistoryToDelete(null);
    } catch (err: any) {
      console.error("Error deleting history entry:", err);
      alert("Error al eliminar el registro: " + err.message);
    }
  };

  // Estados para Reasignación de Equipo (Transferencia de custodia y finalización de la anterior)
  const [isReassignModalOpen, setIsReassignModalOpen] = useState(false);
  const [isSavingReassign, setIsSavingReassign] = useState(false);
  const [reassignFormData, setReassignFormData] = useState({
    fechaFinAnterior: new Date().toISOString().split('T')[0],
    motivoFinAnterior: 'Baja / Salida de la empresa',
    observacionesFinAnterior: '',
    manualUserEntry: false,
    selectedUserId: '',
    nuevoUsuarioNombre: '',
    nuevoUsuarioCorreo: '',
    nuevoUsuarioNoEmpleado: '',
    nuevoUsuarioPuesto: '',
    nuevoUsuarioDireccion: '',
    nuevoUsuarioUbicacion: '',
    nuevoUsuarioTipo: 'Interno' as const,
    nuevaFechaInicio: new Date().toISOString().split('T')[0],
    observacionesNuevaAsignacion: '',
  });

  const handleOpenReassignModal = () => {
    if (!viewingEquipo) return;
    const today = new Date().toISOString().split('T')[0];
    setReassignFormData({
      fechaFinAnterior: today,
      motivoFinAnterior: 'Baja / Salida de la empresa',
      observacionesFinAnterior: 'Devolución de equipo por término de relación laboral / entrega formal.',
      manualUserEntry: false,
      selectedUserId: '',
      nuevoUsuarioNombre: '',
      nuevoUsuarioCorreo: '',
      nuevoUsuarioNoEmpleado: '',
      nuevoUsuarioPuesto: '',
      nuevoUsuarioDireccion: '',
      nuevoUsuarioUbicacion: viewingEquipo.ubicacion || '',
      nuevoUsuarioTipo: 'Interno',
      nuevaFechaInicio: today,
      observacionesNuevaAsignacion: '',
    });
    setIsReassignModalOpen(true);
  };

  const handleSelectReassignUser = (userId: string) => {
    if (!userId) {
      setReassignFormData(prev => ({
        ...prev,
        selectedUserId: '',
        nuevoUsuarioNombre: '',
        nuevoUsuarioCorreo: '',
        nuevoUsuarioNoEmpleado: '',
        nuevoUsuarioPuesto: '',
        nuevoUsuarioDireccion: '',
        nuevoUsuarioTipo: 'Interno',
      }));
      return;
    }
    const found = usuarios.find(u => u.id === userId);
    if (found) {
      setReassignFormData(prev => ({
        ...prev,
        selectedUserId: userId,
        nuevoUsuarioNombre: found.nombreCompleto || '',
        nuevoUsuarioCorreo: found.correo || found.email || '',
        nuevoUsuarioNoEmpleado: found.noEmpleado || found.numeroEmpleado || '',
        nuevoUsuarioPuesto: found.puesto || '',
        nuevoUsuarioDireccion: found.direccion || found.area || '',
        nuevoUsuarioUbicacion: found.ubicacion || prev.nuevoUsuarioUbicacion || viewingEquipo?.ubicacion || '',
        nuevoUsuarioTipo: found.rol === 'Consulta' ? 'Externo' : (found.tipo || 'Interno'),
      }));
    }
  };

  const handleExecuteReassign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!viewingEquipo) return;
    if (!reassignFormData.nuevoUsuarioNombre.trim()) {
      alert("Por favor ingresa o selecciona el nombre del nuevo colaborador.");
      return;
    }

    const previousUser = viewingEquipo.usuarioAsignadoNombre?.trim();
    setIsSavingReassign(true);

    try {
      // 1. Si había un usuario asignado previamente, cerrar su custodia en el historial
      if (previousUser) {
        const qOpen = query(
          collection(db, 'historial'),
          where('equipoId', '==', viewingEquipo.id)
        );
        const snapOpen = await getDocs(qOpen);
        const updates: Promise<any>[] = [];
        
        snapOpen.docs.forEach(d => {
          const data = d.data();
          const docName = data.usuarioAsignado || data.usuarioAsignadoNombre;
          if (
            docName && 
            docName.toLowerCase().trim() === previousUser.toLowerCase().trim() && 
            !data.fechaFinAsignacion
          ) {
            updates.push(updateDoc(doc(db, 'historial', d.id), {
              fechaFinAsignacion: reassignFormData.fechaFinAnterior,
              motivoFin: reassignFormData.motivoFinAnterior,
              descripcion: data.descripcion 
                ? `${data.descripcion} [Custodia finalizada el ${formatDate(reassignFormData.fechaFinAnterior)}: ${reassignFormData.motivoFinAnterior}. ${reassignFormData.observacionesFinAnterior ? `Notas: ${reassignFormData.observacionesFinAnterior}` : ''}]`
                : `Custodia concluida el ${formatDate(reassignFormData.fechaFinAnterior)}. Motivo: ${reassignFormData.motivoFinAnterior}.`,
              actualizadoEn: serverTimestamp()
            }));
          }
        });

        if (updates.length > 0) {
          await Promise.all(updates);
        }

        // Registrar explícitamente el cierre de la asignación anterior con su fecha de término
        await addDoc(collection(db, 'historial'), {
          equipoId: viewingEquipo.id,
          accion: 'Fin de Custodia / Devolución',
          usuarioAsignado: previousUser,
          usuarioAsignadoPuesto: (viewingEquipo as any).usuarioAsignadoPuesto || '',
          usuarioAsignadoDireccion: (viewingEquipo as any).usuarioAsignadoDireccion || viewingEquipo.area || '',
          usuarioAsignadoNoEmpleado: (viewingEquipo as any).usuarioAsignadoNoEmpleado || '',
          usuarioAsignadoTipo: (viewingEquipo as any).usuarioAsignadoTipo || 'Interno',
          fechaInicioAsignacion: (viewingEquipo as any).fechaInicioAsignacion || '',
          fechaFinAsignacion: reassignFormData.fechaFinAnterior,
          motivoFin: reassignFormData.motivoFinAnterior,
          descripcion: `Custodia concluida el ${formatDate(reassignFormData.fechaFinAnterior)}. Motivo: ${reassignFormData.motivoFinAnterior}.${reassignFormData.observacionesFinAnterior ? ` Notas: ${reassignFormData.observacionesFinAnterior}` : ''} Equipo reasignado a ${reassignFormData.nuevoUsuarioNombre.trim()}.`,
          usuarioResponsable: userData?.nombreCompleto || user?.displayName || user?.email || 'Administrador TI',
          usuarioEmail: user?.email || '',
          fecha: new Date(reassignFormData.fechaFinAnterior + 'T12:00:00'),
          creadoEn: serverTimestamp(),
        });

        // Actualizar array incrustado historialAsignaciones si existe
        if (Array.isArray(viewingEquipo.historialAsignaciones)) {
          const updatedEmbedded = viewingEquipo.historialAsignaciones.map((ha: any) => {
            const haName = ha.usuarioNombre || ha.usuarioAsignado;
            if (haName && haName.toLowerCase().trim() === previousUser.toLowerCase().trim() && !ha.fechaFin) {
              return {
                ...ha,
                fechaFin: reassignFormData.fechaFinAnterior,
                motivoFin: reassignFormData.motivoFinAnterior
              };
            }
            return ha;
          });
          await updateDoc(doc(db, 'equipos', viewingEquipo.id), {
            historialAsignaciones: updatedEmbedded
          });
        }
      }

      // 2. Registrar la nueva asignación en la colección 'historial'
      const descNueva = reassignFormData.observacionesNuevaAsignacion.trim() || 
        (previousUser 
          ? `Nueva asignación de equipo a ${reassignFormData.nuevoUsuarioNombre.trim()} tras entrega de ${previousUser} (${reassignFormData.motivoFinAnterior}).`
          : `Asignación de equipo registrada para ${reassignFormData.nuevoUsuarioNombre.trim()}.`);

      await addDoc(collection(db, 'historial'), {
        equipoId: viewingEquipo.id,
        accion: previousUser ? 'Reasignación' : 'Asignación',
        usuarioAsignado: reassignFormData.nuevoUsuarioNombre.trim(),
        usuarioAsignadoId: reassignFormData.selectedUserId || '',
        usuarioAsignadoPuesto: reassignFormData.nuevoUsuarioPuesto.trim(),
        usuarioAsignadoDireccion: reassignFormData.nuevoUsuarioDireccion.trim(),
        usuarioAsignadoNoEmpleado: reassignFormData.nuevoUsuarioNoEmpleado.trim(),
        usuarioAsignadoTipo: reassignFormData.nuevoUsuarioTipo,
        usuarioAsignadoCorreo: reassignFormData.nuevoUsuarioCorreo.trim(),
        fechaInicioAsignacion: reassignFormData.nuevaFechaInicio,
        fechaFinAsignacion: '',
        descripcion: descNueva,
        usuarioResponsable: userData?.nombreCompleto || user?.displayName || user?.email || 'Administrador TI',
        usuarioEmail: user?.email || '',
        fecha: new Date(reassignFormData.nuevaFechaInicio + 'T12:00:00'),
        creadoEn: serverTimestamp(),
      });

      // 3. Actualizar el documento principal del equipo en 'equipos'
      const equipoUpdatePayload: Partial<Equipo> = {
        usuarioAsignadoNombre: reassignFormData.nuevoUsuarioNombre.trim(),
        usuarioAsignadoId: reassignFormData.selectedUserId || '',
        usuarioAsignadoPuesto: reassignFormData.nuevoUsuarioPuesto.trim(),
        usuarioAsignadoDireccion: reassignFormData.nuevoUsuarioDireccion.trim(),
        usuarioAsignadoNoEmpleado: reassignFormData.nuevoUsuarioNoEmpleado.trim(),
        usuarioAsignadoTipo: reassignFormData.nuevoUsuarioTipo,
        area: reassignFormData.nuevoUsuarioDireccion.trim() || viewingEquipo.area || '',
        ubicacion: reassignFormData.nuevoUsuarioUbicacion.trim() || viewingEquipo.ubicacion || '',
        estado: 'En uso' as EquipmentStatus,
        estaAsignado: true,
        fechaInicioAsignacion: reassignFormData.nuevaFechaInicio,
        fechaFinAsignacion: '',
        actualizadoEn: serverTimestamp() as any
      };
      await updateDoc(doc(db, 'equipos', viewingEquipo.id), sanitizeEquipoUpdatePayload(equipoUpdatePayload));

      setViewingEquipo(prev => prev ? ({ ...prev, ...equipoUpdatePayload } as any) : prev);

      // Refrescar lista de historial
      const qHistory = query(
        collection(db, 'historial'), 
        where('equipoId', '==', viewingEquipo.id),
        orderBy('fecha', 'desc')
      );
      const snapHistory = await getDocs(qHistory);
      setDetailsHistory(snapHistory.docs.map(doc => ({ id: doc.id, ...doc.data() })));

      setIsReassignModalOpen(false);
      alert(previousUser 
        ? `¡Reasignación registrada con éxito!\n\n1. Se finalizó la custodia de ${previousUser} al ${formatDate(reassignFormData.fechaFinAnterior)}.\n2. Se activó la nueva custodia para ${reassignFormData.nuevoUsuarioNombre.trim()} a partir del ${formatDate(reassignFormData.nuevaFechaInicio)}.`
        : `¡Equipo asignado exitosamente a ${reassignFormData.nuevoUsuarioNombre.trim()}!`);
    } catch (err: any) {
      console.error("Error executing reassign:", err);
      alert("Error al registrar la reasignación: " + (err.message || 'Error de conexión'));
    } finally {
      setIsSavingReassign(false);
    }
  };

  // Estados para Devolución / Liberación de Equipo (Pasa a Disponible en Inventario)
  const [isReleaseModalOpen, setIsReleaseModalOpen] = useState(false);
  const [isSavingRelease, setIsSavingRelease] = useState(false);
  const [releaseFormData, setReleaseFormData] = useState({
    fechaDevolucion: new Date().toISOString().split('T')[0],
    motivoDevolucion: 'Baja / Salida de la empresa',
    observaciones: 'El colaborador entregó el equipo con cargador y accesorios en buen estado físico.',
  });

  const handleOpenReleaseModal = () => {
    if (!viewingEquipo) return;
    const today = new Date().toISOString().split('T')[0];
    setReleaseFormData({
      fechaDevolucion: today,
      motivoDevolucion: 'Baja / Salida de la empresa',
      observaciones: 'El colaborador entregó el equipo con cargador y accesorios en buen estado físico.',
    });
    setIsReleaseModalOpen(true);
  };

  const handleExecuteRelease = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!viewingEquipo) return;
    const previousUser = viewingEquipo.usuarioAsignadoNombre?.trim();
    if (!previousUser) {
      alert("Este equipo no cuenta con un custodio asignado actualmente.");
      return;
    }

    setIsSavingRelease(true);
    try {
      // 1. Cerrar los registros abiertos en el historial para este usuario
      const qOpen = query(
        collection(db, 'historial'),
        where('equipoId', '==', viewingEquipo.id)
      );
      const snapOpen = await getDocs(qOpen);
      const updates: Promise<any>[] = [];
      snapOpen.docs.forEach(d => {
        const data = d.data();
        const docName = data.usuarioAsignado || data.usuarioAsignadoNombre;
        if (
          docName && 
          docName.toLowerCase().trim() === previousUser.toLowerCase().trim() && 
          !data.fechaFinAsignacion
        ) {
          updates.push(updateDoc(doc(db, 'historial', d.id), {
            fechaFinAsignacion: releaseFormData.fechaDevolucion,
            motivoFin: releaseFormData.motivoDevolucion,
            descripcion: data.descripcion 
              ? `${data.descripcion} [Devuelto el ${formatDate(releaseFormData.fechaDevolucion)}: ${releaseFormData.motivoDevolucion}. ${releaseFormData.observaciones ? `Notas: ${releaseFormData.observaciones}` : ''}]`
              : `Custodia concluida el ${formatDate(releaseFormData.fechaDevolucion)}. Motivo: ${releaseFormData.motivoDevolucion}.`,
            actualizadoEn: serverTimestamp()
          }));
        }
      });
      if (updates.length > 0) {
        await Promise.all(updates);
      }

      // Actualizar array incrustado si existe
      if (Array.isArray(viewingEquipo.historialAsignaciones)) {
        const updatedEmbedded = viewingEquipo.historialAsignaciones.map((ha: any) => {
          const haName = ha.usuarioNombre || ha.usuarioAsignado;
          if (haName && haName.toLowerCase().trim() === previousUser.toLowerCase().trim() && !ha.fechaFin) {
            return {
              ...ha,
              fechaFin: releaseFormData.fechaDevolucion,
              motivoFin: releaseFormData.motivoDevolucion
            };
          }
          return ha;
        });
        await updateDoc(doc(db, 'equipos', viewingEquipo.id), {
          historialAsignaciones: updatedEmbedded
        });
      }

      // 2. Registrar evento de Devolución en 'historial'
      await addDoc(collection(db, 'historial'), {
        equipoId: viewingEquipo.id,
        accion: 'Devolución de Equipo',
        usuarioAsignado: previousUser,
        usuarioAsignadoPuesto: (viewingEquipo as any).usuarioAsignadoPuesto || '',
        usuarioAsignadoDireccion: (viewingEquipo as any).usuarioAsignadoDireccion || '',
        usuarioAsignadoNoEmpleado: (viewingEquipo as any).usuarioAsignadoNoEmpleado || '',
        usuarioAsignadoTipo: (viewingEquipo as any).usuarioAsignadoTipo || 'Interno',
        fechaInicioAsignacion: (viewingEquipo as any).fechaInicioAsignacion || '',
        fechaFinAsignacion: releaseFormData.fechaDevolucion,
        descripcion: `Equipo devuelto a inventario por ${previousUser}. Motivo: ${releaseFormData.motivoDevolucion}.${releaseFormData.observaciones ? ` Notas: ${releaseFormData.observaciones}` : ''}`,
        usuarioResponsable: userData?.nombreCompleto || user?.displayName || user?.email || 'Administrador TI',
        usuarioEmail: user?.email || '',
        fecha: new Date(releaseFormData.fechaDevolucion + 'T12:00:00'),
        creadoEn: serverTimestamp(),
      });

      // 3. Actualizar equipo en Firestore a Disponible
      const equipoReleasePayload: Partial<Equipo> = {
        usuarioAsignadoNombre: '',
        usuarioAsignadoId: '',
        usuarioAsignadoPuesto: '',
        usuarioAsignadoDireccion: '',
        usuarioAsignadoNoEmpleado: '',
        estado: 'Disponible' as EquipmentStatus,
        estaAsignado: false,
        fechaFinAsignacion: releaseFormData.fechaDevolucion,
        actualizadoEn: serverTimestamp() as any
      };
      await updateDoc(doc(db, 'equipos', viewingEquipo.id), sanitizeEquipoUpdatePayload(equipoReleasePayload));

      setViewingEquipo(prev => prev ? ({ ...prev, ...equipoReleasePayload } as any) : prev);

      // Refrescar historial
      const qHistory = query(
        collection(db, 'historial'), 
        where('equipoId', '==', viewingEquipo.id),
        orderBy('fecha', 'desc')
      );
      const snapHistory = await getDocs(qHistory);
      setDetailsHistory(snapHistory.docs.map(doc => ({ id: doc.id, ...doc.data() })));

      setIsReleaseModalOpen(false);
      alert(`¡Devolución registrada con éxito!\n\nEl equipo ha quedado marcado como "Disponible" en inventario y la custodia de ${previousUser} quedó finalizada al ${formatDate(releaseFormData.fechaDevolucion)}.`);
    } catch (err: any) {
      console.error("Error executing release:", err);
      alert("Error al registrar la devolución: " + (err.message || 'Error de conexión'));
    } finally {
      setIsSavingRelease(false);
    }
  };

  // Helper para calcular duración de custodia
  const calculateCustodyDuration = (startDateStr?: string, endDateStr?: string) => {
    if (!startDateStr) return null;
    try {
      const start = new Date(startDateStr);
      const end = endDateStr ? new Date(endDateStr) : new Date();
      if (isNaN(start.getTime()) || isNaN(end.getTime())) return null;

      let diffYears = end.getFullYear() - start.getFullYear();
      let diffMonths = end.getMonth() - start.getMonth();
      let diffDays = end.getDate() - start.getDate();

      if (diffDays < 0) {
        diffMonths--;
        const prevMonthLastDay = new Date(end.getFullYear(), end.getMonth(), 0).getDate();
        diffDays += prevMonthLastDay;
      }
      if (diffMonths < 0) {
        diffYears--;
        diffMonths += 12;
      }

      const parts = [];
      if (diffYears > 0) parts.push(`${diffYears} ${diffYears === 1 ? 'año' : 'años'}`);
      if (diffMonths > 0) parts.push(`${diffMonths} ${diffMonths === 1 ? 'mes' : 'meses'}`);
      if (parts.length === 0 && diffDays >= 0) parts.push(`${diffDays} ${diffDays === 1 ? 'día' : 'días'}`);

      return parts.join(' y ') || '1 día';
    } catch {
      return null;
    }
  };

  // Historial consolidado de asignaciones (colección historial + incrustados)
  const assignmentHistoryList = React.useMemo(() => {
    if (!viewingEquipo) return [];

    const list: any[] = [];
    
    detailsHistory.forEach((h) => {
      const isAssignAction = 
        h.accion?.toLowerCase().includes('asignac') ||
        h.accion?.toLowerCase().includes('reasignac') ||
        h.accion?.toLowerCase().includes('desasignac') ||
        h.accion?.toLowerCase().includes('devoluc') ||
        h.accion === 'Creación' ||
        Boolean(h.usuarioAsignado) ||
        Boolean(h.usuarioAsignadoNombre);

      if (isAssignAction) {
        const name = h.usuarioAsignado || h.usuarioAsignadoNombre || (h.accion?.includes('Asignación') ? h.usuarioResponsable : null);
        if (name && name !== 'Disponible') {
          list.push({
            id: h.id,
            usuarioAsignado: name,
            usuarioAsignadoId: h.usuarioAsignadoId || '',
            usuarioAsignadoTipo: h.usuarioAsignadoTipo || 'Interno',
            usuarioAsignadoNoEmpleado: h.usuarioAsignadoNoEmpleado || '',
            usuarioAsignadoPuesto: h.usuarioAsignadoPuesto || '',
            usuarioAsignadoDireccion: h.usuarioAsignadoDireccion || h.area || '',
            usuarioAsignadoCorreo: h.usuarioAsignadoCorreo || '',
            fechaInicioAsignacion: h.fechaInicioAsignacion || (h.fecha ? (h.fecha.toDate ? h.fecha.toDate().toISOString().split('T')[0] : String(h.fecha).split('T')[0]) : ''),
            fechaFinAsignacion: h.fechaFinAsignacion || '',
            descripcion: h.descripcion || '',
            usuarioResponsable: h.usuarioResponsable || h.usuario || 'Sistema',
            fecha: h.fecha,
            accion: h.accion || 'Asignación',
            isCurrentActive: false,
            source: 'db'
          });
        }
      }
    });

    // Also merge from viewingEquipo.historialAsignaciones if any exists
    if (Array.isArray(viewingEquipo.historialAsignaciones)) {
      viewingEquipo.historialAsignaciones.forEach((ha: any, idx: number) => {
        const name = ha.usuarioNombre || ha.usuarioAsignado;
        if (name) {
          const start = ha.fechaInicio ? (ha.fechaInicio.split ? ha.fechaInicio.split('T')[0] : String(ha.fechaInicio)) : '';
          const already = list.some(item => 
            item.usuarioAsignado?.trim().toLowerCase() === name.trim().toLowerCase() &&
            (item.fechaInicioAsignacion === start || !item.fechaInicioAsignacion)
          );
          if (!already) {
            const end = ha.fechaFin ? (ha.fechaFin.split ? ha.fechaFin.split('T')[0] : String(ha.fechaFin)) : '';
            list.push({
              id: `embedded-${idx}`,
              usuarioAsignado: name,
              usuarioAsignadoId: ha.usuarioId || '',
              usuarioAsignadoTipo: ha.tipo || 'Interno',
              usuarioAsignadoNoEmpleado: ha.noEmpleado || '',
              usuarioAsignadoPuesto: ha.puesto || '',
              usuarioAsignadoDireccion: ha.direccion || '',
              usuarioAsignadoCorreo: '',
              fechaInicioAsignacion: start,
              fechaFinAsignacion: end,
              descripcion: ha.motivo || 'Registro en historial de asignación del equipo',
              usuarioResponsable: 'Sistema TI',
              fecha: ha.fechaInicio,
              accion: 'Asignación Histórica',
              isCurrentActive: false,
              source: 'embedded'
            });
          }
        }
      });
    }

    // Sort by start date or fecha descending
    const sorted = list.sort((a, b) => {
      const dateA = a.fechaInicioAsignacion || (a.fecha?.toDate ? a.fecha.toDate().toISOString() : (a.fecha || ''));
      const dateB = b.fechaInicioAsignacion || (b.fecha?.toDate ? b.fecha.toDate().toISOString() : (b.fecha || ''));
      return String(dateB).localeCompare(String(dateA));
    });

    // Ensure ONLY the single newest active record matches isCurrentActive
    let hasMarkedActive = false;
    sorted.forEach(item => {
      if (
        !hasMarkedActive &&
        viewingEquipo.usuarioAsignadoNombre &&
        viewingEquipo.estado === 'En uso' &&
        item.usuarioAsignado?.trim().toLowerCase() === viewingEquipo.usuarioAsignadoNombre.trim().toLowerCase() &&
        !item.fechaFinAsignacion
      ) {
        item.isCurrentActive = true;
        hasMarkedActive = true;
      } else {
        item.isCurrentActive = false;
      }
    });

    return sorted;
  }, [detailsHistory, viewingEquipo]);

  // Estados para historial de pólizas
  const [isPolizaModalOpen, setIsPolizaModalOpen] = useState(false);
  const [savingPoliza, setSavingPoliza] = useState(false);
  const [polizaFormData, setPolizaFormData] = useState({
    numeroPoliza: '',
    aseguradora: '',
    vigenciaPolizaInicio: '',
    vigenciaPolizaFin: '',
    observaciones: '',
    establecerComoActiva: false
  });

  const handleAddPolizaHistory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!viewingEquipo) return;
    if (!polizaFormData.numeroPoliza || !polizaFormData.aseguradora || !polizaFormData.vigenciaPolizaInicio || !polizaFormData.vigenciaPolizaFin) {
      alert("Por favor, llena los campos obligatorios para registrar la póliza.");
      return;
    }

    setSavingPoliza(true);
    try {
      const newPoliza: HistorialPoliza = {
        id: `pol-${Date.now()}-${Math.floor(1000 + Math.random() * 9000)}`,
        numeroPoliza: polizaFormData.numeroPoliza,
        aseguradora: polizaFormData.aseguradora,
        vigenciaPolizaInicio: polizaFormData.vigenciaPolizaInicio,
        vigenciaPolizaFin: polizaFormData.vigenciaPolizaFin,
        observaciones: polizaFormData.observaciones || '',
        creadoEn: new Date().toISOString()
      };

      const existingHistory = viewingEquipo.historialPolizas || [];
      const updatedHistory = [newPoliza, ...existingHistory];

      const updateFields: any = {
        historialPolizas: updatedHistory,
        actualizadoEn: serverTimestamp()
      };

      if (polizaFormData.establecerComoActiva) {
        updateFields.numeroPoliza = polizaFormData.numeroPoliza;
        updateFields.aseguradora = polizaFormData.aseguradora;
        updateFields.vigenciaPolizaInicio = polizaFormData.vigenciaPolizaInicio;
        updateFields.vigenciaPolizaFin = polizaFormData.vigenciaPolizaFin;
        updateFields.fechaVencimientoPoliza = polizaFormData.vigenciaPolizaFin;
      }

      const docRef = doc(db, 'equipos', viewingEquipo.id);
      await updateDoc(docRef, updateFields);

      // Log general history
      await addDoc(collection(db, 'historial'), {
        equipoId: viewingEquipo.id,
        accion: 'Póliza Registrada',
        descripcion: `Nueva póliza de seguro registrada: ${polizaFormData.numeroPoliza} (${polizaFormData.aseguradora}) con vigencia del ${formatDate(polizaFormData.vigenciaPolizaInicio)} al ${formatDate(polizaFormData.vigenciaPolizaFin)}. ${polizaFormData.establecerComoActiva ? 'Establecida como póliza activa actual.' : ''}`,
        usuarioResponsable: user?.displayName || user?.email || 'Sistema',
        fecha: serverTimestamp()
      });

      // Synchronize state
      setViewingEquipo(prev => {
        if (!prev) return null;
        const updated = { ...prev, historialPolizas: updatedHistory };
        if (polizaFormData.establecerComoActiva) {
          updated.numeroPoliza = polizaFormData.numeroPoliza;
          updated.aseguradora = polizaFormData.aseguradora;
          updated.vigenciaPolizaInicio = polizaFormData.vigenciaPolizaInicio;
          updated.vigenciaPolizaFin = polizaFormData.vigenciaPolizaFin;
          updated.fechaVencimientoPoliza = polizaFormData.vigenciaPolizaFin;
        }
        return updated;
      });

      // Update in the big list of equipments if needed
      setRawEquipos(prev => prev.map(eq => {
        if (eq.id === viewingEquipo.id) {
          const updated = { ...eq, historialPolizas: updatedHistory };
          if (polizaFormData.establecerComoActiva) {
            updated.numeroPoliza = polizaFormData.numeroPoliza;
            updated.aseguradora = polizaFormData.aseguradora;
            updated.vigenciaPolizaInicio = polizaFormData.vigenciaPolizaInicio;
            updated.vigenciaPolizaFin = polizaFormData.vigenciaPolizaFin;
            updated.fechaVencimientoPoliza = polizaFormData.vigenciaPolizaFin;
          }
          return updated;
        }
        return eq;
      }));

      setIsPolizaModalOpen(false);
      setPolizaFormData({
        numeroPoliza: '',
        aseguradora: '',
        vigenciaPolizaInicio: '',
        vigenciaPolizaFin: '',
        observaciones: '',
        establecerComoActiva: false
      });

      alert("Póliza registrada con éxito en el historial.");
    } catch (err: any) {
      console.error("Error saving policy context:", err);
      alert("Error al guardar la póliza: " + err.message);
    } finally {
      setSavingPoliza(false);
    }
  };

  const executeDeletePolizaHistory = async (polizaId: string) => {
    if (!viewingEquipo) return;

    try {
      const existingHistory = viewingEquipo.historialPolizas || [];
      const updatedHistory = existingHistory.filter(p => p.id !== polizaId);

      const docRef = doc(db, 'equipos', viewingEquipo.id);
      await updateDoc(docRef, {
        historialPolizas: updatedHistory,
        actualizadoEn: serverTimestamp()
      });

      // Log general history
      await addDoc(collection(db, 'historial'), {
        equipoId: viewingEquipo.id,
        accion: 'Póliza Eliminada',
        descripcion: `Se eliminó un registro del historial de pólizas.`,
        usuarioResponsable: user?.displayName || user?.email || 'Sistema',
        fecha: serverTimestamp()
      });

      // Sync state
      setViewingEquipo(prev => prev ? { ...prev, historialPolizas: updatedHistory } : null);
      setRawEquipos(prev => prev.map(eq => eq.id === viewingEquipo.id ? { ...eq, historialPolizas: updatedHistory } : eq));
      setPolizaToDelete(null);
    } catch (err: any) {
      console.error("Error deleting policy from history:", err);
      alert("Error al eliminar el registro: " + err.message);
    }
  };

  const handleCartaUpload = async (e: React.ChangeEvent<HTMLInputElement>, source: 'view' | 'edit') => {
    const file = e.target.files?.[0];
    if (!file) return;
    
    // Validate PDF
    if (file.type !== 'application/pdf') {
      alert("Por favor sube únicamente archivos en formato PDF.");
      return;
    }

    setUploadingCarta(true);
    try {
      const activeEquipoId = source === 'view' ? viewingEquipo?.id : editingEquipo?.id;
      if (!activeEquipoId) {
        alert("No se pudo determinar el ID del equipo.");
        return;
      }

      const result = await processAndUploadFile(
        file,
        `cartas_responsivas/${activeEquipoId}`,
        { maxSizeMB: 3.5, timeoutMs: 1500 }
      );
      const url = result.url;

      // Save url inside Firestore
      const docRef = doc(db, 'equipos', activeEquipoId);
      await updateDoc(docRef, {
        cartaResponsivaUrl: url,
        cartaResponsivaNombre: file.name,
        actualizadoEn: serverTimestamp()
      });

      // Update state
      if (source === 'view' && viewingEquipo) {
        setViewingEquipo(prev => prev ? { ...prev, cartaResponsivaUrl: url, cartaResponsivaNombre: file.name } : null);
        setRawEquipos(prev => prev.map(eq => eq.id === activeEquipoId ? { ...eq, cartaResponsivaUrl: url, cartaResponsivaNombre: file.name } : eq));
      } else {
        setFormData(prev => ({ ...prev, cartaResponsivaUrl: url, cartaResponsivaNombre: file.name }));
      }

      alert("Carta Responsiva cargada con éxito.");
    } catch (error: any) {
      console.error("Error uploading carta:", error);
      alert("Error al procesar la carta responsiva: " + (error.message || 'Error desconocido'));
    } finally {
      setUploadingCarta(false);
      if (e.target) e.target.value = '';
    }
  };

  const handleRemoveCarta = async (source: 'view' | 'edit') => {
    const confirmed = await confirm({
      title: 'Eliminar Carta Responsiva',
      message: '¿Estás seguro de que deseas eliminar la Carta Responsiva de este equipo?',
      confirmText: 'Eliminar',
      cancelText: 'Cancelar',
      variant: 'danger',
    });
    if (!confirmed) return;
    
    try {
      const activeEquipoId = source === 'view' ? viewingEquipo?.id : editingEquipo?.id;
      if (!activeEquipoId) return;

      const docRef = doc(db, 'equipos', activeEquipoId);
      await updateDoc(docRef, {
        cartaResponsivaUrl: '',
        cartaResponsivaNombre: '',
        actualizadoEn: serverTimestamp()
      });

      if (source === 'view' && viewingEquipo) {
        setViewingEquipo(prev => prev ? { ...prev, cartaResponsivaUrl: '', cartaResponsivaNombre: '' } : null);
        setRawEquipos(prev => prev.map(eq => eq.id === activeEquipoId ? { ...eq, cartaResponsivaUrl: '', cartaResponsivaNombre: '' } : eq));
      } else {
        setFormData(prev => ({ ...prev, cartaResponsivaUrl: '', cartaResponsivaNombre: '' }));
      }

      alert("Carta Responsiva eliminada.");
    } catch (error: any) {
      console.error("Error removing carta:", error);
      alert("Error al eliminar la carta responsiva: " + error.message);
    }
  };

  const handleFacturaUpload = async (e: React.ChangeEvent<HTMLInputElement>, source: 'view' | 'edit') => {
    const file = e.target.files?.[0];
    if (!file) return;
    
    // Validate PDF
    if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
      alert("Por favor sube únicamente archivos en formato PDF.");
      return;
    }

    setUploadingFactura(true);
    try {
      const activeEquipoId = source === 'view' ? viewingEquipo?.id : editingEquipo?.id;
      if (!activeEquipoId) {
        alert("No se pudo determinar el ID del equipo.");
        return;
      }

      const result = await processAndUploadFile(
        file,
        `facturas/${activeEquipoId}`,
        { maxSizeMB: 3.5, timeoutMs: 1500 }
      );
      const url = result.url;

      // Save url inside Firestore
      const docRef = doc(db, 'equipos', activeEquipoId);
      await updateDoc(docRef, {
        urlFactura: url,
        nombreFactura: file.name,
        actualizadoEn: serverTimestamp()
      });

      // Update state
      if (source === 'view' && viewingEquipo) {
        setViewingEquipo(prev => prev ? { ...prev, urlFactura: url, nombreFactura: file.name } : null);
        setRawEquipos(prev => prev.map(eq => eq.id === activeEquipoId ? { ...eq, urlFactura: url, nombreFactura: file.name } : eq));
      } else {
        setFormData(prev => ({ ...prev, urlFactura: url, nombreFactura: file.name }));
      }

      alert("Copia de Factura en PDF cargada con éxito.");
    } catch (error: any) {
      console.error("Error uploading invoice:", error);
      alert("Error al procesar la factura: " + (error.message || 'Error desconocido'));
    } finally {
      setUploadingFactura(false);
      if (e.target) e.target.value = '';
    }
  };

  const handleRemoveFactura = async (source: 'view' | 'edit') => {
    const confirmed = await confirm({
      title: 'Eliminar Copia de Factura',
      message: '¿Estás seguro de que deseas eliminar la Copia de Factura de este equipo?',
      confirmText: 'Eliminar',
      cancelText: 'Cancelar',
      variant: 'danger',
    });
    if (!confirmed) return;
    
    try {
      const activeEquipoId = source === 'view' ? viewingEquipo?.id : editingEquipo?.id;
      if (!activeEquipoId) return;

      const docRef = doc(db, 'equipos', activeEquipoId);
      await updateDoc(docRef, {
        urlFactura: '',
        nombreFactura: '',
        actualizadoEn: serverTimestamp()
      });

      if (source === 'view' && viewingEquipo) {
        setViewingEquipo(prev => prev ? { ...prev, urlFactura: '', nombreFactura: '' } : null);
        setRawEquipos(prev => prev.map(eq => eq.id === activeEquipoId ? { ...eq, urlFactura: '', nombreFactura: '' } : eq));
      } else {
        setFormData(prev => ({ ...prev, urlFactura: '', nombreFactura: '' }));
      }

      alert("Factura eliminada.");
    } catch (error: any) {
      console.error("Error removing invoice:", error);
      alert("Error al eliminar la factura: " + error.message);
    }
  };

  // Form state expanded
  const [formData, setFormData] = useState<Partial<Equipo>>({
    nombreEquipo: '',
    serviceTag: '',
    numeroSerie: '',
    marca: '',
    modelo: '',
    procesador: '',
    procesadorMarca: '',
    procesadorFamilia: '',
    procesadorVelocidad: '',
    ram: '',
    ramTipo: '',
    tipoAlmacenamiento: 'SSD',
    capacidadAlmacenamiento: '',
    tamanoPantalla: '',
    sistemaOperativo: '',
    estado: 'Disponible',
    operatividad: 'Operativo',
    // Control de vigencias y asignación
    tieneGarantia: false,
    fechaCompra: '',
    fechaInicioGarantia: '',
    fechaVencimientoGarantia: '',
    tipoGarantia: '',
    proveedorGarantia: '',
    numeroFactura: '',
    fechaFactura: '',
    proveedor: '',
    costo: 0,
    moneda: 'MXN',
    tienePolizaSeguro: true,
    numeroPoliza: 'ENA910900700',
    aseguradora: 'Axa Seguros',
    vigenciaPolizaInicio: '2026-05-01',
    vigenciaPolizaFin: '2027-05-01',
    tieneAntivirus: false,
    antivirusTieneVigencia: false,
    antivirusMarca: '',
    antivirusAplicativo: '',
    antivirusVigencia: '',
    estaAsignado: false,
    usuarioAsignadoId: '',
    usuarioAsignadoNombre: '',
    area: '',
    ubicacion: '',
    observaciones: '',
    urlFactura: '',
    nombreFactura: '',
  });

  const [updatingInsurance, setUpdatingInsurance] = useState(false);
  const [updatingAntivirus, setUpdatingAntivirus] = useState(false);

  const isPedroCarrasco = (nombre: string | undefined | null) => {
    if (!nombre) return false;
    const n = String(nombre).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    return n.includes('pedro carrasco');
  };

  const applyAxaInsurancePolicyToAll = async (silent = false) => {
    if (!isSupport) return;
    
    if (!silent) {
      const confirmed = await confirm({
        title: 'Aplicar Póliza Axa Seguros a Todos los Equipos',
        message: '¿Deseas actualizar la Póliza de Seguro (Robo/Siniestro) de TODOS los equipos en el sistema con los siguientes datos?\n\n' +
                 '• Aseguradora: Axa Seguros\n' +
                 '• Número de Póliza: ENA910900700\n' +
                 '• Vigencia Desde: 01/05/2026\n' +
                 '• Vigencia Hasta: 01/05/2027',
        confirmText: 'Sí, aplicar a todos',
        cancelText: 'Cancelar',
        variant: 'info'
      });
      if (!confirmed) return;
    }

    setUpdatingInsurance(true);
    try {
      const snap = await getDocs(collection(db, 'equipos'));
      let count = 0;
      
      for (const d of snap.docs) {
        const data = d.data();
        if (
          data.aseguradora !== 'Axa Seguros' ||
          data.numeroPoliza !== 'ENA910900700' ||
          data.vigenciaPolizaInicio !== '2026-05-01' ||
          data.vigenciaPolizaFin !== '2027-05-01'
        ) {
          await updateDoc(doc(db, 'equipos', d.id), {
            aseguradora: 'Axa Seguros',
            numeroPoliza: 'ENA910900700',
            vigenciaPolizaInicio: '2026-05-01',
            vigenciaPolizaFin: '2027-05-01',
            actualizadoEn: serverTimestamp()
          });
          count++;
        }
      }

      if (!silent) {
        alert(`✅ Póliza Axa Seguros aplicada exitosamente a ${count} equipos en la base de datos.`);
      }
    } catch (err: any) {
      console.error("Error updating insurance policies:", err);
      if (!silent) {
        alert("Error al actualizar las pólizas de seguro: " + err.message);
      }
    } finally {
      setUpdatingInsurance(false);
    }
  };

  const applyTrendMicroAntivirusExceptPedro = async (silent = false) => {
    if (!isSupport) return;
    
    if (!silent) {
      const confirmed = await confirm({
        title: 'Aplicar Antivirus Trend Micro (Excluyendo Pedro Carrasco Campos)',
        message: '¿Deseas actualizar los datos de Protección de Antivirus de TODOS los equipos en el sistema (excepto el asignado a Pedro Carrasco Campos) con los siguientes datos?\n\n' +
                 '• Marca / Distribución: Trend Micro\n' +
                 '• Aplicativo / Software: Apex One Security Agent\n' +
                 '• Suscripción Válida Hasta: 19/11/2026',
        confirmText: 'Sí, aplicar a los equipos elegibles',
        cancelText: 'Cancelar',
        variant: 'info'
      });
      if (!confirmed) return;
    }

    setUpdatingAntivirus(true);
    try {
      const snap = await getDocs(collection(db, 'equipos'));
      let count = 0;
      let skippedPedro = 0;
      
      for (const d of snap.docs) {
        const data = d.data();
        const asignado = data.usuarioAsignadoNombre || '';
        
        if (isPedroCarrasco(asignado)) {
          skippedPedro++;
          continue;
        }

        if (
          !data.tieneAntivirus ||
          data.antivirusMarca !== 'Trend Micro' ||
          data.antivirusAplicativo !== 'Apex One Security Agent' ||
          data.antivirusVigencia !== '2026-11-19'
        ) {
          await updateDoc(doc(db, 'equipos', d.id), {
            tieneAntivirus: true,
            antivirusMarca: 'Trend Micro',
            antivirusAplicativo: 'Apex One Security Agent',
            antivirusVigencia: '2026-11-19',
            actualizadoEn: serverTimestamp()
          });
          count++;
        }
      }

      if (!silent) {
        alert(`✅ Antivirus Trend Micro aplicado exitosamente a ${count} equipos.${skippedPedro > 0 ? ` (Se excluyó el equipo de Pedro Carrasco Campos)` : ''}`);
      }
    } catch (err: any) {
      console.error("Error updating antivirus info:", err);
      if (!silent) {
        alert("Error al actualizar los datos de antivirus: " + err.message);
      }
    } finally {
      setUpdatingAntivirus(false);
    }
  };

  useEffect(() => {
    const q = query(collection(db, 'equipos'), orderBy('creadoEn', 'desc'));
    const unsubscribeEquipos = onSnapshot(q, (snap) => {
      const loadedEquipos = snap.docs.map(doc => ({ id: doc.id, ...doc.data() } as Equipo));
      setRawEquipos(loadedEquipos);
      setLoading(false);
    });

    const unsubscribeUsuarios = onSnapshot(collection(db, 'usuarios'), (snap) => {
      setUsuarios(snap.docs.map(doc => ({ id: doc.id, ...doc.data() })));
    });

    return () => {
      unsubscribeEquipos();
      unsubscribeUsuarios();
    };
  }, []);

  // Keep viewingEquipo up to date when equipos list updates
  useEffect(() => {
    if (viewingEquipo) {
      const updated = equipos.find(e => e.id === viewingEquipo.id);
      if (updated) {
        setViewingEquipo(updated);
      }
    }
  }, [equipos]);

  const handleOpenModal = (equipo: Equipo | null = null) => {
    if (equipo) {
      setEditingEquipo(equipo);
      const isAssigned = equipo.estaAsignado !== undefined 
        ? equipo.estaAsignado 
        : Boolean(equipo.usuarioAsignadoNombre && equipo.usuarioAsignadoNombre.trim() !== '');

      const hasWarranty = equipo.tieneGarantia !== undefined
        ? equipo.tieneGarantia
        : Boolean(equipo.fechaVencimientoGarantia || equipo.tipoGarantia || equipo.proveedorGarantia);

      const hasInsurance = equipo.tienePolizaSeguro !== undefined
        ? equipo.tienePolizaSeguro
        : Boolean(equipo.numeroPoliza || equipo.vigenciaPolizaFin);

      const hasAntivirus = equipo.tieneAntivirus !== undefined 
        ? equipo.tieneAntivirus 
        : !isPedroCarrasco(equipo.usuarioAsignadoNombre);

      const hasAvValidity = equipo.antivirusTieneVigencia !== undefined
        ? equipo.antivirusTieneVigencia
        : Boolean(equipo.antivirusVigencia);

      setFormData({
        ...equipo,
        estaAsignado: isAssigned,
        tieneGarantia: hasWarranty,
        tienePolizaSeguro: hasInsurance,
        numeroPoliza: equipo.numeroPoliza || (hasInsurance ? 'ENA910900700' : ''),
        aseguradora: equipo.aseguradora || (hasInsurance ? 'Axa Seguros' : ''),
        vigenciaPolizaInicio: equipo.vigenciaPolizaInicio || (hasInsurance ? '2026-05-01' : ''),
        vigenciaPolizaFin: equipo.vigenciaPolizaFin || (hasInsurance ? '2027-05-01' : ''),
        tieneAntivirus: hasAntivirus,
        antivirusTieneVigencia: hasAvValidity,
        antivirusMarca: equipo.antivirusMarca || (hasAntivirus ? (isPedroCarrasco(equipo.usuarioAsignadoNombre) ? '' : 'Trend Micro') : ''),
        antivirusAplicativo: equipo.antivirusAplicativo || (hasAntivirus ? (isPedroCarrasco(equipo.usuarioAsignadoNombre) ? '' : 'Apex One Security Agent') : ''),
        antivirusVigencia: equipo.antivirusVigencia || (hasAntivirus && hasAvValidity ? (isPedroCarrasco(equipo.usuarioAsignadoNombre) ? '' : '2026-11-19') : ''),
        usuarioAsignadoNombre: equipo.usuarioAsignadoNombre || '',
        usuarioAsignadoId: equipo.usuarioAsignadoId || '',
        area: equipo.area || '',
        ubicacion: equipo.ubicacion || '',
        usuarioAsignadoDireccion: (equipo as any).usuarioAsignadoDireccion || '',
        usuarioAsignadoPuesto: (equipo as any).usuarioAsignadoPuesto || '',
        usuarioAsignadoTipo: (equipo as any).usuarioAsignadoTipo || 'Interno',
        usuarioAsignadoNoEmpleado: (equipo as any).usuarioAsignadoNoEmpleado || '',
        fechaInicioAsignacion: (equipo as any).fechaInicioAsignacion || '',
        fechaFinAsignacion: (equipo as any).fechaFinAsignacion || '',
        cartaResponsivaUrl: (equipo as any).cartaResponsivaUrl || '',
        cartaResponsivaNombre: (equipo as any).cartaResponsivaNombre || '',
        urlFactura: (equipo as any).urlFactura || '',
        nombreFactura: (equipo as any).nombreFactura || '',
      });
    } else {
      setEditingEquipo(null);
      setFormData({
        nombreEquipo: '',
        serviceTag: '',
        numeroSerie: '',
        marca: '',
        modelo: '',
        procesador: '',
        procesadorMarca: '',
        procesadorFamilia: '',
        procesadorVelocidad: '',
        ram: '',
        ramTipo: '',
        tipoAlmacenamiento: 'SSD',
        capacidadAlmacenamiento: '',
        tamanoPantalla: '',
        sistemaOperativo: '',
        estado: 'Disponible',
        operatividad: 'Operativo',
        // Control de vigencias y asignación
        tieneGarantia: false,
        fechaCompra: '',
        fechaInicioGarantia: '',
        fechaVencimientoGarantia: '',
        tipoGarantia: '',
        proveedorGarantia: '',
        numeroFactura: '',
        fechaFactura: '',
        proveedor: '',
        costo: 0,
        moneda: 'MXN',
        tienePolizaSeguro: true,
        numeroPoliza: 'ENA910900700',
        aseguradora: 'Axa Seguros',
        vigenciaPolizaInicio: '2026-05-01',
        vigenciaPolizaFin: '2027-05-01',
        tieneAntivirus: true,
        antivirusTieneVigencia: true,
        antivirusMarca: 'Trend Micro',
        antivirusAplicativo: 'Apex One Security Agent',
        antivirusVigencia: '2026-11-19',
        estaAsignado: false,
        usuarioAsignadoId: '',
        usuarioAsignadoNombre: '',
        area: '',
        ubicacion: '',
        usuarioAsignadoDireccion: '',
        usuarioAsignadoPuesto: '',
        usuarioAsignadoTipo: 'Interno',
        usuarioAsignadoNoEmpleado: '',
        fechaInicioAsignacion: '',
        fechaFinAsignacion: '',
        observaciones: '',
        cartaResponsivaUrl: '',
        cartaResponsivaNombre: '',
        urlFactura: '',
        nombreFactura: '',
      });
    }
    setPendingFacturaFile(null);
    setIsModalOpen(true);
  };

  const refreshTickets = async (equipoId: string) => {
    try {
      const qTickets = query(
        collection(db, 'tickets'), 
        where('equipoId', '==', equipoId)
      );
      const snapTickets = await getDocs(qTickets);
      const fetchedTickets = snapTickets.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      fetchedTickets.sort((a: any, b: any) => {
        const dateA = a.fechaTicket || '';
        const dateB = b.fechaTicket || '';
        if (dateA !== dateB) {
          return dateB.localeCompare(dateA); // Más recientes primero
        }
        return (b.creadoEn?.seconds || 0) - (a.creadoEn?.seconds || 0);
      });
      setDetailsTickets(fetchedTickets);
    } catch (e) {
      console.error("Error refreshing tickets:", e);
    }
  };

  const handleTicketFileUpload = async (e: React.ChangeEvent<HTMLInputElement>, field: 'evidencia' | 'informe') => {
    const file = e.target.files?.[0];
    if (!file || !viewingEquipo) return;

    if (field === 'evidencia') {
      setTicketUploadingFile(true);
    } else {
      setTicketUploadingReport(true);
    }

    try {
      const result = await processAndUploadFile(
        file, 
        `tickets/${viewingEquipo.id}`
      );

      if (field === 'evidencia') {
        setTicketFormData(prev => ({
          ...prev,
          evidenciaUrl: result.url,
          evidenciaNombre: result.fileName
        }));
      } else {
        setTicketFormData(prev => ({
          ...prev,
          informeUrl: result.url,
          informeNombre: result.fileName
        }));
      }
    } catch (error: any) {
      console.error("Error uploading file:", error);
      alert("Error al procesar el archivo: " + (error.message || 'Intente de nuevo.'));
    } finally {
      if (field === 'evidencia') {
        setTicketUploadingFile(false);
      } else {
        setTicketUploadingReport(false);
      }
      if (e.target) {
        e.target.value = '';
      }
    }
  };

  const handleTicketSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!viewingEquipo) return;

    if (ticketUploadingFile || ticketUploadingReport) {
      alert("Por favor espera a que termine de procesarse y adjuntarse el archivo antes de guardar el reporte.");
      return;
    }

    if (!ticketFormData.detalle || !ticketFormData.personalSoporte) {
      alert("Por favor llena los campos obligatorios (Detalle y Personal de soporte).");
      return;
    }

    setIsSubmittingTicket(true);
    try {
      await addDoc(collection(db, 'tickets'), {
        equipoId: viewingEquipo.id,
        folio: ticketFormData.numeroTicket || `TK-${Math.floor(1000 + Math.random() * 9000)}`,
        tipo: ticketFormData.tipoReparacion,
        descripcion: ticketFormData.detalle,
        personalSoporte: ticketFormData.personalSoporte,
        fechaTicket: ticketFormData.fechaTicket,
        evidenciaUrl: ticketFormData.evidenciaUrl,
        evidenciaNombre: ticketFormData.evidenciaNombre,
        informeUrl: ticketFormData.tipoReparacion === 'Reparación Externa' ? ticketFormData.informeUrl : '',
        informeNombre: ticketFormData.tipoReparacion === 'Reparación Externa' ? ticketFormData.informeNombre : '',
        estado: ticketFormData.estado || 'Resuelto',
        usuarioAsignadoNombre: viewingEquipo.usuarioAsignadoNombre || 'Disponible / Sin asignar',
        usuarioAsignadoId: viewingEquipo.usuarioAsignadoId || '',
        usuarioAsignadoNoEmpleado: (viewingEquipo as any).usuarioAsignadoNoEmpleado || '',
        usuarioAsignadoPuesto: (viewingEquipo as any).usuarioAsignadoPuesto || viewingEquipo.area || '',
        creadoPorNombre: user?.displayName || user?.email || 'Soporte TI',
        creadoEn: serverTimestamp()
      });

      // Crear registro de historial general del equipo
      await addDoc(collection(db, 'historial'), {
        equipoId: viewingEquipo.id,
        accion: 'Ticket',
        descripcion: `Ticket de ${ticketFormData.tipoReparacion} registrado (#${ticketFormData.numeroTicket || 'S/N'}). Detalles: ${ticketFormData.detalle}. Realizado por: ${ticketFormData.personalSoporte} [Estado: ${ticketFormData.estado || 'Resuelto'}]`,
        usuarioResponsable: user?.displayName || user?.email || 'Sistema',
        fecha: serverTimestamp()
      });

      setIsTicketModalOpen(false);
      // Limpiar datos
      setTicketFormData({
        numeroTicket: '',
        detalle: '',
        tipoReparacion: 'Reparación Interna',
        personalSoporte: user?.displayName || user?.email || '',
        fechaTicket: new Date().toISOString().split('T')[0],
        evidenciaUrl: '',
        evidenciaNombre: '',
        informeUrl: '',
        informeNombre: '',
        estado: 'Resuelto',
      });

      await refreshTickets(viewingEquipo.id);

      // Recargar historial del equipo
      const qHistory = query(
        collection(db, 'historial'), 
        where('equipoId', '==', viewingEquipo.id),
        orderBy('fecha', 'desc')
      );
      const snapHistory = await getDocs(qHistory);
      setDetailsHistory(snapHistory.docs.map(doc => ({ id: doc.id, ...doc.data() })));
    } catch (error: any) {
      console.error("Error creating ticket:", error);
      alert("Error al registrar el ticket: " + (error.message || 'Error de conexión'));
    } finally {
      setIsSubmittingTicket(false);
    }
  };

  const handleBackToAllEquipos = () => {
    setViewingEquipo(null);
    setSearchParams(prev => {
      const next = new URLSearchParams(prev);
      next.delete('id');
      return next;
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleViewDetails = async (equipo: Equipo, updateUrl = true) => {
    setViewingEquipo(equipo);
    if (updateUrl) {
      setSearchParams(prev => {
        const next = new URLSearchParams(prev);
        next.set('id', equipo.id);
        return next;
      });
    }
    setDetailsHistory([]);
    setDetailsTickets([]);
    setActiveTab('Técnico');
    window.scrollTo({ top: 0, behavior: 'smooth' });

    // Fetch history
    try {
      const qHistory = query(
        collection(db, 'historial'), 
        where('equipoId', '==', equipo.id),
        orderBy('fecha', 'desc')
      );
      const snapHistory = await getDocs(qHistory);
      setDetailsHistory(snapHistory.docs.map(doc => ({ id: doc.id, ...doc.data() })));
    } catch (e) {
      console.log("Error loading history:", e);
    }

    // Fetch tickets
    await refreshTickets(equipo.id);
  };

  const handleAiIdentify = async () => {
    const tag = (formData.serviceTag || formData.numeroSerie || '').trim();
    if (!tag) {
      alert("Ingresa un Service Tag o Número de Serie primero.");
      return;
    }

    setAiLoading(true);
    try {
      const info = await getHardwareInfo(tag);
      if (info) {
        const cleanDates = (d: any) => {
          if (!d) return '';
          const s = String(d).trim();
          if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
          const dt = new Date(s);
          if (!isNaN(dt.getTime())) return dt.toISOString().split('T')[0];
          return '';
        };

        const warrantyDetected = Boolean(info.tipoGarantia || cleanDates(info.fechaVencimientoGarantia));

        setFormData(prev => ({
          ...prev,
          serviceTag: tag.toUpperCase(),
          numeroSerie: tag.toUpperCase(),
          marca: info.marca || prev.marca || 'Lenovo',
          modelo: info.modelo || prev.modelo || '',
          procesador: info.procesador || prev.procesador || '',
          ram: info.ram || prev.ram || '',
          capacidadAlmacenamiento: info.capacidadAlmacenamiento || prev.capacidadAlmacenamiento || '',
          tamanoPantalla: info.tamanoPantalla || prev.tamanoPantalla || '',
          sistemaOperativo: info.sistemaOperativo || prev.sistemaOperativo || '',
          tieneGarantia: warrantyDetected ? true : prev.tieneGarantia,
          tipoGarantia: info.tipoGarantia || prev.tipoGarantia || '',
          proveedorGarantia: info.proveedorGarantia || prev.proveedorGarantia || 'Lenovo Premier Support',
          fechaInicioGarantia: cleanDates(info.fechaInicioGarantia) || prev.fechaInicioGarantia || '',
          fechaVencimientoGarantia: cleanDates(info.fechaVencimientoGarantia) || prev.fechaVencimientoGarantia || '',
        }));

        alert(`✅ Datos autocompletados para la serie: ${tag.toUpperCase()}\n\n• Marca: ${info.marca || 'Lenovo'}\n• Modelo: ${info.modelo || 'Identificado'}\n• Procesador: ${info.procesador || 'N/D'}\n• RAM: ${info.ram || 'N/D'}\n• Almacenamiento: ${info.capacidadAlmacenamiento || 'N/D'}\n• Tipo Garantía: ${info.tipoGarantia || 'Detectada'}`);
      }
    } catch (error: any) {
      console.error(error);
      alert(error.message || "No se pudo identificar el equipo con la serie ingresada. Por favor, completa los campos manualmente.");
    } finally {
      setAiLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isSupport) return;

    try {
      let finalFormData = { ...formData };

      // Normalización de estados de vigencia y asignación
      if (!finalFormData.tieneGarantia) {
        finalFormData.tieneGarantia = false;
        finalFormData.fechaInicioGarantia = '';
        finalFormData.fechaVencimientoGarantia = '';
        finalFormData.tipoGarantia = '';
        finalFormData.proveedorGarantia = '';
      } else {
        finalFormData.tieneGarantia = true;
      }

      if (!finalFormData.tienePolizaSeguro) {
        finalFormData.tienePolizaSeguro = false;
        finalFormData.numeroPoliza = '';
        finalFormData.aseguradora = '';
        finalFormData.vigenciaPolizaInicio = '';
        finalFormData.vigenciaPolizaFin = '';
      } else {
        finalFormData.tienePolizaSeguro = true;
      }

      if (!finalFormData.tieneAntivirus) {
        finalFormData.tieneAntivirus = false;
        finalFormData.antivirusTieneVigencia = false;
        finalFormData.antivirusMarca = '';
        finalFormData.antivirusAplicativo = '';
        finalFormData.antivirusVigencia = '';
      } else {
        finalFormData.tieneAntivirus = true;
        if (finalFormData.antivirusTieneVigencia === false) {
          finalFormData.antivirusVigencia = '';
        }
      }

      if (!finalFormData.estaAsignado) {
        finalFormData.estaAsignado = false;
        finalFormData.usuarioAsignadoId = '';
        finalFormData.usuarioAsignadoNombre = '';
        finalFormData.usuarioAsignadoPuesto = '';
        finalFormData.usuarioAsignadoDireccion = '';
        finalFormData.area = '';
        finalFormData.ubicacion = '';
        finalFormData.usuarioAsignadoTipo = 'Interno';
        finalFormData.usuarioAsignadoNoEmpleado = '';
        finalFormData.fechaInicioAsignacion = '';
        finalFormData.fechaFinAsignacion = '';
        if (finalFormData.estado === 'En uso') {
          finalFormData.estado = 'Disponible';
        }
      } else {
        finalFormData.estaAsignado = true;
        if (!finalFormData.usuarioAsignadoNombre || !finalFormData.usuarioAsignadoNombre.trim()) {
          alert("Has marcado que el equipo se encuentra asignado. Por favor ingresa el nombre del usuario o desmarca la casilla '¿Este equipo se encuentra asignado?'.");
          return;
        }
        if (finalFormData.estado === 'Disponible') {
          finalFormData.estado = 'En uso';
        }
      }

      if (editingEquipo && pendingFacturaFile) {
        const result = await processAndUploadFile(
          pendingFacturaFile,
          `facturas/${editingEquipo.id}`,
          { maxSizeMB: 3.5, timeoutMs: 1500 }
        );
        finalFormData.urlFactura = result.url;
        finalFormData.nombreFactura = pendingFacturaFile.name;
      }

      if (editingEquipo) {
        const docRef = doc(db, 'equipos', editingEquipo.id);
        const prevUser = editingEquipo.usuarioAsignadoNombre?.trim();
        const nextUser = finalFormData.usuarioAsignadoNombre?.trim();
        const wasOccupied = Boolean(prevUser);
        const isReassigningOccupied = wasOccupied && Boolean(nextUser) && prevUser?.toLowerCase() !== nextUser?.toLowerCase();
        const isUnassigningOccupied = wasOccupied && (!nextUser || !finalFormData.estaAsignado);
        const isNewAssignment = !wasOccupied && Boolean(nextUser);

        let updatedHistorialAsignaciones = Array.isArray(editingEquipo.historialAsignaciones)
          ? [...editingEquipo.historialAsignaciones]
          : [];

        if (isReassigningOccupied && prevUser && nextUser) {
          const fechaFinAnterior = finalFormData.fechaInicioAsignacion || new Date().toISOString().split('T')[0];

          // 1. Cerrar registros abiertos en historial para el usuario anterior
          try {
            const qOpen = query(collection(db, 'historial'), where('equipoId', '==', editingEquipo.id));
            const snapOpen = await getDocs(qOpen);
            const updates: Promise<any>[] = [];
            snapOpen.docs.forEach((d) => {
              const data = d.data();
              const docName = data.usuarioAsignado || data.usuarioAsignadoNombre;
              if (docName && docName.toLowerCase().trim() === prevUser.toLowerCase() && !data.fechaFinAsignacion) {
                updates.push(
                  updateDoc(doc(db, 'historial', d.id), {
                    fechaFinAsignacion: fechaFinAnterior,
                    motivoFin: 'Reasignación de equipo a nuevo usuario',
                    descripcion: data.descripcion 
                      ? `${data.descripcion} [Custodia finalizada el ${formatDate(fechaFinAnterior)}: Reasignación a ${nextUser}]`
                      : `Custodia concluida el ${formatDate(fechaFinAnterior)} por reasignación a ${nextUser}.`,
                    actualizadoEn: serverTimestamp()
                  })
                );
              }
            });
            if (updates.length > 0) await Promise.all(updates);

            // 2. Crear automáticamente el registro histórico con fecha de fin para la asignación anterior
            await addDoc(collection(db, 'historial'), {
              equipoId: editingEquipo.id,
              accion: 'Fin de Custodia / Devolución',
              usuarioAsignado: prevUser,
              usuarioAsignadoPuesto: (editingEquipo as any).usuarioAsignadoPuesto || '',
              usuarioAsignadoDireccion: (editingEquipo as any).usuarioAsignadoDireccion || editingEquipo.area || '',
              usuarioAsignadoNoEmpleado: (editingEquipo as any).usuarioAsignadoNoEmpleado || '',
              usuarioAsignadoTipo: (editingEquipo as any).usuarioAsignadoTipo || 'Interno',
              fechaInicioAsignacion: (editingEquipo as any).fechaInicioAsignacion || '',
              fechaFinAsignacion: fechaFinAnterior,
              motivoFin: 'Reasignación de equipo a nuevo usuario',
              descripcion: `Fin de período de custodia de ${prevUser}. Activo reasignado y transferido a ${nextUser}.`,
              usuarioResponsable: userData?.nombreCompleto || user?.displayName || user?.email || 'Administrador TI',
              usuarioEmail: user?.email || '',
              fecha: new Date(fechaFinAnterior + 'T12:00:00'),
              creadoEn: serverTimestamp(),
            });

            // 3. Generar la nueva entrada en el historial para el usuario actual
            await addDoc(collection(db, 'historial'), {
              equipoId: editingEquipo.id,
              accion: 'Reasignación de Equipo',
              usuarioAsignado: nextUser,
              usuarioAsignadoId: finalFormData.usuarioAsignadoId || '',
              descripcion: `Equipo reasignado a ${nextUser} (Custodia anterior de ${prevUser} concluida al ${formatDate(fechaFinAnterior)}).`,
              usuarioResponsable: userData?.nombreCompleto || user?.displayName || user?.email || 'Administrador TI',
              usuarioEmail: user?.email || '',
              fecha: finalFormData.fechaInicioAsignacion ? new Date(finalFormData.fechaInicioAsignacion + 'T12:00:00') : serverTimestamp(),
              fechaInicioAsignacion: finalFormData.fechaInicioAsignacion || fechaFinAnterior,
              fechaFinAsignacion: '',
              usuarioAsignadoPuesto: finalFormData.usuarioAsignadoPuesto || finalFormData.area || '',
              usuarioAsignadoDireccion: finalFormData.usuarioAsignadoDireccion || finalFormData.ubicacion || '',
              usuarioAsignadoTipo: finalFormData.usuarioAsignadoTipo || 'Interno',
              usuarioAsignadoNoEmpleado: finalFormData.usuarioAsignadoNoEmpleado || '',
              creadoEn: serverTimestamp(),
            });
          } catch (err) {
            console.error('Error cerrando custodia previa en handleSubmit:', err);
          }

          // 4. Actualizar array incrustado cerrando la previa y agregando la nueva
          updatedHistorialAsignaciones = updatedHistorialAsignaciones.map((ha: any) => {
            const haName = ha.usuarioNombre || ha.usuarioAsignado;
            if (haName && haName.toLowerCase().trim() === prevUser.toLowerCase() && !ha.fechaFin) {
              return { ...ha, fechaFin: fechaFinAnterior, motivoFin: 'Reasignación de equipo' };
            }
            return ha;
          });
          updatedHistorialAsignaciones.push({
            usuarioNombre: nextUser,
            usuarioId: finalFormData.usuarioAsignadoId || '',
            fechaInicio: finalFormData.fechaInicioAsignacion || fechaFinAnterior,
            motivo: `Reasignación tras custodia de ${prevUser}`,
            tipo: finalFormData.usuarioAsignadoTipo || 'Interno',
            puesto: finalFormData.usuarioAsignadoPuesto || '',
            direccion: finalFormData.usuarioAsignadoDireccion || '',
            noEmpleado: finalFormData.usuarioAsignadoNoEmpleado || '',
          });

        } else if (isUnassigningOccupied && prevUser) {
          const fechaFin = finalFormData.fechaFinAsignacion || new Date().toISOString().split('T')[0];
          try {
            const qOpen = query(collection(db, 'historial'), where('equipoId', '==', editingEquipo.id));
            const snapOpen = await getDocs(qOpen);
            const updates: Promise<any>[] = [];
            snapOpen.docs.forEach((d) => {
              const data = d.data();
              const docName = data.usuarioAsignado || data.usuarioAsignadoNombre;
              if (docName && docName.toLowerCase().trim() === prevUser.toLowerCase() && !data.fechaFinAsignacion) {
                updates.push(
                  updateDoc(doc(db, 'historial', d.id), {
                    fechaFinAsignacion: fechaFin,
                    motivoFin: 'Devolución de equipo / Desasignación',
                    descripcion: data.descripcion 
                      ? `${data.descripcion} [Devuelto a inventario el ${formatDate(fechaFin)}]`
                      : `Custodia concluida el ${formatDate(fechaFin)}. Equipo devuelto a inventario.`,
                    actualizadoEn: serverTimestamp()
                  })
                );
              }
            });
            if (updates.length > 0) await Promise.all(updates);

            await addDoc(collection(db, 'historial'), {
              equipoId: editingEquipo.id,
              accion: 'Devolución de Equipo / Fin de Custodia',
              usuarioAsignado: prevUser,
              usuarioAsignadoPuesto: (editingEquipo as any).usuarioAsignadoPuesto || '',
              usuarioAsignadoDireccion: (editingEquipo as any).usuarioAsignadoDireccion || editingEquipo.area || '',
              usuarioAsignadoNoEmpleado: (editingEquipo as any).usuarioAsignadoNoEmpleado || '',
              usuarioAsignadoTipo: (editingEquipo as any).usuarioAsignadoTipo || 'Interno',
              fechaInicioAsignacion: (editingEquipo as any).fechaInicioAsignacion || '',
              fechaFinAsignacion: fechaFin,
              motivoFin: 'Equipo desasignado / Devuelto a inventario',
              descripcion: `Custodia concluida. Equipo entregado por ${prevUser} y disponible en inventario.`,
              usuarioResponsable: userData?.nombreCompleto || user?.displayName || user?.email || 'Administrador TI',
              usuarioEmail: user?.email || '',
              fecha: new Date(fechaFin + 'T12:00:00'),
              creadoEn: serverTimestamp(),
            });
          } catch (err) {
            console.error('Error cerrando custodia previa en handleSubmit:', err);
          }

          updatedHistorialAsignaciones = updatedHistorialAsignaciones.map((ha: any) => {
            const haName = ha.usuarioNombre || ha.usuarioAsignado;
            if (haName && haName.toLowerCase().trim() === prevUser.toLowerCase() && !ha.fechaFin) {
              return { ...ha, fechaFin: fechaFin, motivoFin: 'Devolución de equipo' };
            }
            return ha;
          });

        } else if (isNewAssignment && nextUser) {
          try {
            await addDoc(collection(db, 'historial'), {
              equipoId: editingEquipo.id,
              accion: 'Asignación de Equipo',
              usuarioAsignado: nextUser,
              usuarioAsignadoId: finalFormData.usuarioAsignadoId || '',
              descripcion: `Equipo asignado a ${nextUser}.`,
              usuarioResponsable: userData?.nombreCompleto || user?.displayName || user?.email || 'Administrador TI',
              usuarioEmail: user?.email || '',
              fecha: finalFormData.fechaInicioAsignacion ? new Date(finalFormData.fechaInicioAsignacion + 'T12:00:00') : serverTimestamp(),
              fechaInicioAsignacion: finalFormData.fechaInicioAsignacion || new Date().toISOString().split('T')[0],
              fechaFinAsignacion: '',
              usuarioAsignadoPuesto: finalFormData.usuarioAsignadoPuesto || finalFormData.area || '',
              usuarioAsignadoDireccion: finalFormData.usuarioAsignadoDireccion || finalFormData.ubicacion || '',
              usuarioAsignadoTipo: finalFormData.usuarioAsignadoTipo || 'Interno',
              usuarioAsignadoNoEmpleado: finalFormData.usuarioAsignadoNoEmpleado || '',
              creadoEn: serverTimestamp(),
            });
          } catch (err) {
            console.error('Error guardando asignación en handleSubmit:', err);
          }

          updatedHistorialAsignaciones.push({
            usuarioNombre: nextUser,
            usuarioId: finalFormData.usuarioAsignadoId || '',
            fechaInicio: finalFormData.fechaInicioAsignacion || new Date().toISOString().split('T')[0],
            motivo: 'Asignación de equipo',
            tipo: finalFormData.usuarioAsignadoTipo || 'Interno',
            puesto: finalFormData.usuarioAsignadoPuesto || '',
            direccion: finalFormData.usuarioAsignadoDireccion || '',
            noEmpleado: finalFormData.usuarioAsignadoNoEmpleado || '',
          });
        }

        finalFormData.historialAsignaciones = updatedHistorialAsignaciones;
        const sanitizedFields = sanitizeEquipoUpdatePayload(finalFormData);
        await updateDoc(docRef, {
          ...sanitizedFields,
          actualizadoEn: serverTimestamp()
        });

        if (viewingEquipo && viewingEquipo.id === editingEquipo.id) {
          setViewingEquipo(prev => prev ? ({ ...prev, ...sanitizedFields } as any) : prev);
          try {
            const qHistory = query(
              collection(db, 'historial'), 
              where('equipoId', '==', editingEquipo.id),
              orderBy('fecha', 'desc')
            );
            const snapHistory = await getDocs(qHistory);
            setDetailsHistory(snapHistory.docs.map(doc => ({ id: doc.id, ...doc.data() })));
          } catch (e) {
            console.warn("Error refreshing history in handleSubmit:", e);
          }
        }
        
        // Log to history with field-level audit trail
        const fieldDiffs = computeFieldDiffs(editingEquipo, finalFormData);
        const changesSummaryText = fieldDiffs.length > 0
          ? `Auditoría: Se modificaron ${fieldDiffs.length} campo(s): ` + fieldDiffs.map(d => `${d.etiqueta} [${d.valorAnterior} ➔ ${d.valorNuevo}]`).join('; ')
          : `Actualización de expediente de hardware (${finalFormData.serviceTag || ''}).`;

        await addDoc(collection(db, 'historial'), {
          equipoId: editingEquipo.id,
          accion: 'Auditoría / Edición',
          descripcion: changesSummaryText,
          usuarioResponsable: user?.displayName || user?.email || 'Usuario de Sistema',
          usuarioEmail: user?.email || '',
          cambios: fieldDiffs,
          fecha: serverTimestamp()
        });
      } else {
        // Create
        const docRef = await addDoc(collection(db, 'equipos'), {
          ...finalFormData,
          creadoPor: user?.uid,
          creadoEn: serverTimestamp(),
          actualizadoEn: serverTimestamp()
        });

        if (pendingFacturaFile) {
          const result = await processAndUploadFile(
            pendingFacturaFile,
            `facturas/${docRef.id}`,
            { maxSizeMB: 3.5, timeoutMs: 1500 }
          );
          await updateDoc(docRef, {
            urlFactura: result.url,
            nombreFactura: pendingFacturaFile.name,
            actualizadoEn: serverTimestamp()
          });
        }

        if (finalFormData.usuarioAsignadoNombre) {
          await addDoc(collection(db, 'historial'), {
            equipoId: docRef.id,
            accion: 'Asignación',
            usuarioAsignado: finalFormData.usuarioAsignadoNombre || 'Disponible',
            descripcion: `Equipo registrado y asignado a ${finalFormData.usuarioAsignadoNombre}.`,
            usuarioResponsable: user?.displayName || user?.email,
            fecha: serverTimestamp(),
            fechaInicioAsignacion: finalFormData.fechaInicioAsignacion || '',
            fechaFinAsignacion: finalFormData.fechaFinAsignacion || '',
            usuarioAsignadoPuesto: finalFormData.usuarioAsignadoPuesto || finalFormData.area || '',
            usuarioAsignadoDireccion: finalFormData.usuarioAsignadoDireccion || finalFormData.ubicacion || '',
            usuarioAsignadoTipo: finalFormData.usuarioAsignadoTipo || 'Interno',
            usuarioAsignadoNoEmpleado: finalFormData.usuarioAsignadoNoEmpleado || '',
          });
        }

        await addDoc(collection(db, 'historial'), {
          equipoId: docRef.id,
          accion: 'Creación',
          usuarioAsignado: finalFormData.usuarioAsignadoNombre || 'Disponible',
          descripcion: finalFormData.usuarioAsignadoNombre 
            ? `Equipo registrado y asignado a ${finalFormData.usuarioAsignadoNombre}.` 
            : `Equipo ${finalFormData.serviceTag} registrado.`,
          usuarioResponsable: user?.displayName || user?.email,
          fecha: serverTimestamp()
        });
      }
      setIsModalOpen(false);
      syncAlerts(false, true).catch(err => console.warn("Error sincronizando alertas tras guardar equipo:", err));
    } catch (error) {
      console.error("Error saving equipment:", error);
      alert("Error al guardar. Verifica los permisos.");
    }
  };

  const handleDelete = async (id: string) => {
    if (!isAdmin) return;
    try {
      await deleteDoc(doc(db, 'equipos', id));
      setEquipoToDelete(null);
      setConfirmDeleteCheckbox(false);
      syncAlerts(false, true).catch(err => console.warn("Error sincronizando alertas tras eliminar equipo:", err));
    } catch (error: any) {
      console.error("Error deleting equipment:", error);
      alert(`No se pudo eliminar el equipo: ${error.message || 'Error de permisos. Contacta al administrador.'}`);
    }
  };

  const handleStatusChange = async (equipo: Equipo) => {
    if (!isSupport) return;
    
    // Simple cycle: Disponible -> En uso -> En reparación -> Disponible
    const statusCycle: Record<EquipmentStatus, EquipmentStatus> = {
      'Disponible': 'En uso',
      'En uso': 'En reparación',
      'En reparación': 'Disponible',
      'Dado de baja': 'Disponible'
    };

    const newStatus = statusCycle[equipo.estado];
    
    try {
      const docRef = doc(db, 'equipos', equipo.id);
      await updateDoc(docRef, {
        estado: newStatus,
        actualizadoEn: serverTimestamp()
      });

      // Log to history
      await addDoc(collection(db, 'historial'), {
        equipoId: equipo.id,
        accion: 'Cambio Estado Rápido',
        descripcion: `Estado de ${equipo.marca} ${equipo.modelo} (${equipo.serviceTag || equipo.numeroSerie}) cambiado de ${equipo.estado} a ${newStatus}.`,
        usuarioResponsable: user?.displayName || user?.email,
        fecha: serverTimestamp()
      });
      syncAlerts(false, true).catch(err => console.warn("Error sincronizando alertas tras cambiar estado:", err));
    } catch (error) {
      console.error("Error updating status:", error);
      alert("Error al actualizar el estado rápidamente.");
    }
  };

  // Obtener valores únicos de marcas y áreas para los selectores de filtro
  const uniqueMarcas = Array.from(new Set(equipos.map(e => e.marca).filter(Boolean))).sort();
  const uniqueAreas = Array.from(new Set(equipos.map(e => e.area).filter(Boolean))).sort();

  const filteredEquipos = equipos.filter(e => {
    // Filtro por término de búsqueda (search term)
    const matchesSearch = !searchTerm ? true : (
      e.nombreEquipo?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      e.serviceTag?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      e.numeroSerie?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      e.marca?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      e.modelo?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      e.usuarioAsignadoNombre?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      e.area?.toLowerCase().includes(searchTerm.toLowerCase())
    );

    // Filtro por Estado
    const matchesEstado = filterEstado === 'Todos' ? true : (
      filterEstado === 'Dado de baja' ? e.estado === 'Dado de baja' : e.estado === filterEstado
    );

    // Filtro por Marca
    const matchesMarca = filterMarca === 'Todos' ? true : e.marca === filterMarca;

    // Filtro por Área
    const matchesArea = filterArea === 'Todos' ? true : e.area === filterArea;

    return matchesSearch && matchesEstado && matchesMarca && matchesArea;
  });

  // Paginación
  const totalPages = Math.ceil(filteredEquipos.length / itemsPerPage);
  const safeCurrentPage = Math.min(currentPage, Math.max(1, totalPages));
  const indexOfLastItem = safeCurrentPage * itemsPerPage;
  const indexOfFirstItem = indexOfLastItem - itemsPerPage;
  const currentItems = filteredEquipos.slice(indexOfFirstItem, indexOfLastItem);

  // Métricas para tarjetas de resumen
  const metricTotal = equipos.length;
  const metricEnUso = equipos.filter(e => e.estado === 'En uso').length;
  const metricEnReparacion = equipos.filter(e => e.estado === 'En reparación').length;
  const metricDisponible = equipos.filter(e => e.estado === 'Disponible').length;
  const metricBaja = equipos.filter(e => e.estado === 'Dado de baja').length;

  const percentEnUso = metricTotal > 0 ? Math.round((metricEnUso / metricTotal) * 100) : 0;
  const percentEnReparacion = metricTotal > 0 ? Math.round((metricEnReparacion / metricTotal) * 100) : 0;
  const percentDisponible = metricTotal > 0 ? Math.round((metricDisponible / metricTotal) * 100) : 0;
  const percentBaja = metricTotal > 0 ? Math.round((metricBaja / metricTotal) * 100) : 0;

  // Estilos de avatar basados en la inicial del usuario
  const getAvatarStyles = (name: string) => {
    const letter = name.trim().charAt(0).toUpperCase();
    const colors: Record<string, string> = {
      A: 'bg-indigo-50 text-indigo-700 border-indigo-150',
      B: 'bg-blue-50 text-blue-700 border-blue-150',
      C: 'bg-cyan-50 text-cyan-700 border-cyan-150',
      D: 'bg-emerald-50 text-emerald-700 border-emerald-150',
      E: 'bg-teal-50 text-teal-700 border-teal-150',
      F: 'bg-orange-50 text-orange-700 border-orange-150',
      G: 'bg-pink-50 text-pink-700 border-pink-150',
      H: 'bg-rose-50 text-rose-700 border-rose-150',
      I: 'bg-violet-50 text-violet-700 border-violet-150',
      J: 'bg-blue-50 text-blue-700 border-blue-150',
      K: 'bg-indigo-50 text-indigo-700 border-indigo-150',
      L: 'bg-fuchsia-50 text-fuchsia-700 border-fuchsia-150',
      M: 'bg-pink-50 text-pink-700 border-pink-150',
      N: 'bg-purple-50 text-purple-700 border-purple-150',
      O: 'bg-sky-50 text-sky-700 border-sky-150',
      P: 'bg-amber-50 text-amber-700 border-amber-150',
      Q: 'bg-yellow-50 text-yellow-700 border-yellow-150',
      R: 'bg-rose-50 text-rose-700 border-rose-150',
      S: 'bg-emerald-50 text-emerald-700 border-emerald-150',
      T: 'bg-teal-50 text-teal-700 border-teal-150',
      U: 'bg-violet-50 text-violet-700 border-violet-150',
      V: 'bg-cyan-50 text-cyan-700 border-cyan-150',
      W: 'bg-blue-50 text-blue-700 border-blue-150',
      X: 'bg-indigo-50 text-indigo-700 border-indigo-150',
      Y: 'bg-purple-50 text-purple-700 border-purple-150',
      Z: 'bg-fuchsia-50 text-fuchsia-700 border-fuchsia-150',
    };
    return colors[letter] || 'bg-slate-50 text-slate-700 border-slate-150';
  };

  // Thumbnail para marcas de computadoras
  const getBrandThumbnail = (brand: string) => {
    const b = brand?.toLowerCase() || '';
    if (b.includes('lenovo')) {
      return 'https://images.unsplash.com/photo-1588872657578-7efd1f1555ed?w=120&auto=format&fit=crop&q=80';
    } else if (b.includes('apple') || b.includes('macbook') || b.includes('mac')) {
      return 'https://images.unsplash.com/photo-1517336714731-489689fd1ca8?w=120&auto=format&fit=crop&q=80';
    } else if (b.includes('dell')) {
      return 'https://images.unsplash.com/photo-1593642632823-8f785ba67e45?w=120&auto=format&fit=crop&q=80';
    } else {
      return 'https://images.unsplash.com/photo-1603302576837-37561b2e2302?w=120&auto=format&fit=crop&q=80'; // generic laptop
    }
  };

  // Cálculo de estado e indicación de vigencia de garantía
  const getWarrantyBadge = (expiryDate: string) => {
    if (!expiryDate) return <span className="text-slate-300 italic font-medium">N/A</span>;
    try {
      const expDate = new Date(expiryDate);
      if (isNaN(expDate.getTime())) {
        return (
          <div className="flex flex-col gap-0.5">
            <span className="inline-flex items-center gap-1 text-[10px] bg-red-50 text-red-600 border border-red-100 px-2 py-0.5 rounded-full font-bold w-fit">
              <Calendar size={10} />
              Invalid Date
            </span>
          </div>
        );
      }
      const today = new Date();
      const diffTime = expDate.getTime() - today.getTime();
      const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
      
      if (diffDays < 0) {
        return (
          <div className="flex flex-col gap-0.5">
            <span className="inline-flex items-center gap-1 text-[10px] bg-rose-50 text-rose-700 border border-rose-100 px-2 py-0.5 rounded-full font-bold w-fit">
              <Calendar size={10} />
              Vencida
            </span>
            <span className="text-[10px] text-slate-400 font-medium">
              Venció: {formatDate(expiryDate)}
            </span>
          </div>
        );
      } else {
        return (
          <div className="flex flex-col gap-0.5">
            <span className="inline-flex items-center gap-1 text-[10px] bg-emerald-50 text-emerald-700 border border-emerald-100 px-2 py-0.5 rounded-full font-bold w-fit">
              <Calendar size={10} />
              Vigente
            </span>
            <span className="text-[10px] text-slate-400 font-medium">
              Vence: {formatDate(expiryDate)}
            </span>
          </div>
        );
      }
    } catch {
      return <span className="text-slate-300 italic font-medium">N/A</span>;
    }
  };

  return (
    <div className="space-y-6">
      {!viewingEquipo ? (
        <>
          {/* Page Title & Actions Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-slate-900 dark:text-white tracking-tight">Gestión de Equipos</h2>
          <p className="mt-1 text-slate-500 dark:text-slate-400 text-sm">Administra el inventario completo de hardware TI.</p>
        </div>
        
        <div className="flex flex-wrap items-center gap-2">
          {canUserExport(userData, user?.email) && (
            <div className="relative">
              <button 
                onClick={() => setIsExportMenuOpen(!isExportMenuOpen)}
                className="flex items-center justify-center gap-2 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-3.5 py-2 text-xs font-bold text-slate-700 dark:text-slate-200 shadow-sm hover:bg-slate-50 dark:hover:bg-slate-700 hover:border-slate-300 dark:hover:border-slate-600 transition-all cursor-pointer"
                title="Exportar inventario de equipos a archivo CSV para auditoría y reporte externo"
              >
                <Download size={15} className="text-blue-600 dark:text-blue-400" />
                <span>Exportar CSV</span>
                {(searchTerm || filterEstado !== 'Todos' || filterMarca !== 'Todos' || filterArea !== 'Todos') ? (
                  <span className="text-[10px] bg-blue-100 dark:bg-blue-900/60 text-blue-700 dark:text-blue-300 font-extrabold px-1.5 py-0.5 rounded-full">
                    {filteredEquipos.length} de {equipos.length}
                  </span>
                ) : (
                  <span className="text-[10px] bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300 font-bold px-1.5 py-0.5 rounded-full">
                    {equipos.length}
                  </span>
                )}
                <ChevronDown size={13} className={cn("text-slate-400 transition-transform duration-200", isExportMenuOpen && "rotate-180")} />
              </button>

              {isExportMenuOpen && (
                <>
                  <div className="fixed inset-0 z-30" onClick={() => setIsExportMenuOpen(false)} />
                  <div className="absolute right-0 mt-2 w-72 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl py-2 z-40 text-left">
                    <div className="px-3.5 py-1.5 text-[10px] font-bold text-slate-400 uppercase tracking-wider border-b border-slate-100 dark:border-slate-800 mb-1 flex items-center justify-between">
                      <span>Exportación CSV Auditoría</span>
                      <span className="text-[9px] font-normal text-slate-400">Excel UTF-8 BOM</span>
                    </div>
                    <button
                      onClick={() => handleExportCsv(true)}
                      className="flex items-center justify-between w-full px-3.5 py-2.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-blue-50 dark:hover:bg-slate-800 transition-colors cursor-pointer text-left"
                    >
                      <div>
                        <div className="font-bold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
                          <span>Lista actual filtrada</span>
                          {(searchTerm || filterEstado !== 'Todos' || filterMarca !== 'Todos' || filterArea !== 'Todos') && (
                            <span className="text-[9px] bg-blue-100 text-blue-700 dark:bg-blue-900/80 dark:text-blue-200 px-1 py-0.2 rounded font-bold">Activa</span>
                          )}
                        </div>
                        <div className="text-[10px] text-slate-400 mt-0.5">Equipos visibles según filtros y búsqueda</div>
                      </div>
                      <span className="font-extrabold text-blue-600 dark:text-blue-400 text-xs bg-blue-50 dark:bg-blue-950/80 px-2 py-0.5 rounded-lg border border-blue-100 dark:border-blue-900/40">
                        {filteredEquipos.length}
                      </span>
                    </button>
                    <button
                      onClick={() => handleExportCsv(false)}
                      className="flex items-center justify-between w-full px-3.5 py-2.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-blue-50 dark:hover:bg-slate-800 transition-colors cursor-pointer text-left border-t border-slate-100 dark:border-slate-800/60"
                    >
                      <div>
                        <div className="font-bold text-slate-800 dark:text-slate-100">Inventario completo</div>
                        <div className="text-[10px] text-slate-400 mt-0.5">Todos los activos registrados en el sistema</div>
                      </div>
                      <span className="font-extrabold text-slate-600 dark:text-slate-400 text-xs bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded-lg">
                        {equipos.length}
                      </span>
                    </button>
                  </div>
                </>
              )}
            </div>
          )}

          {isSupport && (
            <>
              <button 
                onClick={() => applyAxaInsurancePolicyToAll(false)}
                disabled={updatingInsurance}
                className="flex items-center justify-center gap-2 rounded-xl bg-slate-900 dark:bg-slate-800 border border-slate-800 dark:border-slate-700 px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-slate-800 dark:hover:bg-slate-700 transition-all cursor-pointer disabled:opacity-50"
                title="Aplicar Póliza Axa Seguros (Robo / Siniestro) a todos los equipos"
              >
                <ShieldAlert size={15} className="text-blue-400" />
                {updatingInsurance ? 'Aplicando...' : 'Póliza Axa Seguros'}
              </button>
              <button 
                onClick={() => applyTrendMicroAntivirusExceptPedro(false)}
                disabled={updatingAntivirus}
                className="flex items-center justify-center gap-2 rounded-xl bg-slate-900 dark:bg-slate-800 border border-slate-800 dark:border-slate-700 px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-slate-800 dark:hover:bg-slate-700 transition-all cursor-pointer disabled:opacity-50"
                title="Aplicar Antivirus Trend Micro (Apex One) a todos los equipos excepto Pedro Carrasco Campos"
              >
                <ShieldCheck size={15} className="text-teal-400" />
                {updatingAntivirus ? 'Aplicando...' : 'Antivirus Trend Micro'}
              </button>
              <button 
                onClick={() => setIsImportModalOpen(true)}
                className="flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-emerald-700 transition-all cursor-pointer"
              >
                <FileSpreadsheet size={15} />
                Importar Excel
              </button>
              <button 
                onClick={() => handleOpenModal()}
                className="flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-blue-700 transition-all cursor-pointer"
              >
                <Plus size={15} />
                Nuevo Equipo
              </button>
            </>
          )}
        </div>
      </div>

      {/* Summary Metrics Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        {/* Total Equipos */}
        <div className="bg-white dark:bg-slate-900 p-4.5 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm flex items-center gap-4">
          <div className="h-12 w-12 rounded-xl bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
            <Monitor size={22} />
          </div>
          <div>
            <div className="text-2xl font-extrabold text-slate-800 dark:text-white leading-none">{metricTotal}</div>
            <div className="text-xs font-bold text-slate-500 dark:text-slate-400 mt-1">Total de equipos</div>
            <div className="text-[10px] text-slate-400 dark:text-slate-500 font-medium mt-0.5">100% del inventario</div>
          </div>
        </div>

        {/* En Uso */}
        <div className="bg-white dark:bg-slate-900 p-4.5 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm flex items-center gap-4">
          <div className="h-12 w-12 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
            <ShieldCheck size={22} />
          </div>
          <div>
            <div className="text-2xl font-extrabold text-slate-800 dark:text-white leading-none">{metricEnUso}</div>
            <div className="text-xs font-bold text-slate-500 dark:text-slate-400 mt-1">En uso</div>
            <div className="text-[10px] text-slate-400 dark:text-slate-500 font-medium mt-0.5">{percentEnUso}% asignados</div>
          </div>
        </div>

        {/* En Reparación */}
        <div className="bg-white dark:bg-slate-900 p-4.5 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm flex items-center gap-4">
          <div className="h-12 w-12 rounded-xl bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
            <Wrench size={22} />
          </div>
          <div>
            <div className="text-2xl font-extrabold text-slate-800 dark:text-white leading-none">{metricEnReparacion}</div>
            <div className="text-xs font-bold text-slate-500 dark:text-slate-400 mt-1">En reparación</div>
            <div className="text-[10px] text-slate-400 dark:text-slate-500 font-medium mt-0.5">{percentEnReparacion}% inactivos</div>
          </div>
        </div>

        {/* Disponibles */}
        <div className="bg-white dark:bg-slate-900 p-4.5 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm flex items-center gap-4">
          <div className="h-12 w-12 rounded-xl bg-purple-50 dark:bg-purple-950/50 text-purple-600 dark:text-purple-400 flex items-center justify-center shrink-0">
            <Package size={22} />
          </div>
          <div>
            <div className="text-2xl font-extrabold text-slate-800 dark:text-white leading-none">{metricDisponible}</div>
            <div className="text-xs font-bold text-slate-500 dark:text-slate-400 mt-1">Disponibles</div>
            <div className="text-[10px] text-slate-400 dark:text-slate-500 font-medium mt-0.5">{percentDisponible}% en stock</div>
          </div>
        </div>

        {/* Bajas */}
        <div className="bg-white dark:bg-slate-900 p-4.5 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm flex items-center gap-4">
          <div className="h-12 w-12 rounded-xl bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
            <Trash2 size={22} />
          </div>
          <div>
            <div className="text-2xl font-extrabold text-slate-800 dark:text-white leading-none">{metricBaja}</div>
            <div className="text-xs font-bold text-slate-500 dark:text-slate-400 mt-1">Bajas</div>
            <div className="text-[10px] text-slate-400 dark:text-slate-500 font-medium mt-0.5">{percentBaja}% desincorporados</div>
          </div>
        </div>
      </div>

      {/* Advanced Filters Controls */}
      <div className="flex flex-col xl:flex-row gap-4 items-end bg-white dark:bg-slate-900 p-5 rounded-2xl shadow-sm border border-slate-100 dark:border-slate-800 w-full">
        {/* Search */}
        <div className="relative flex-1 w-full min-w-[250px]">
          <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1.5 block px-1">Buscar</label>
          <div className="relative">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
            <input 
              type="text" 
              placeholder="Buscar por serie, modelo, marca o usuario..."
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 pl-10 pr-4 py-2 text-sm focus:ring-2 focus:ring-blue-500 focus:bg-white dark:focus:bg-slate-800 focus:border-blue-500 transition-all text-slate-850 dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-500 outline-none"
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
            <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1.5 block px-1">Estado</label>
            <select
              value={filterEstado}
              onChange={(e) => {
                setFilterEstado(e.target.value);
                setCurrentPage(1);
              }}
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 focus:ring-2 focus:ring-blue-500 focus:bg-white dark:focus:bg-slate-800 focus:border-blue-500 transition-all cursor-pointer outline-none"
            >
              <option value="Todos" className="bg-white dark:bg-slate-900">Todos</option>
              <option value="En uso" className="bg-white dark:bg-slate-900">En uso</option>
              <option value="Disponible" className="bg-white dark:bg-slate-900">Disponible</option>
              <option value="En reparación" className="bg-white dark:bg-slate-900">En reparación</option>
              <option value="Dado de baja" className="bg-white dark:bg-slate-900">Bajas</option>
            </select>
          </div>

          {/* Marca */}
          <div className="flex flex-col min-w-[130px]">
            <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1.5 block px-1">Marca</label>
            <select
              value={filterMarca}
              onChange={(e) => {
                setFilterMarca(e.target.value);
                setCurrentPage(1);
              }}
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 focus:ring-2 focus:ring-blue-500 focus:bg-white dark:focus:bg-slate-800 focus:border-blue-500 transition-all cursor-pointer outline-none"
            >
              <option value="Todos" className="bg-white dark:bg-slate-900">Todas las marcas</option>
              {uniqueMarcas.map(marca => (
                <option key={marca} value={marca} className="bg-white dark:bg-slate-900">{marca}</option>
              ))}
            </select>
          </div>

          {/* Área */}
          <div className="flex flex-col min-w-[130px]">
            <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1.5 block px-1">Área</label>
            <select
              value={filterArea}
              onChange={(e) => {
                setFilterArea(e.target.value);
                setCurrentPage(1);
              }}
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 focus:ring-2 focus:ring-blue-500 focus:bg-white dark:focus:bg-slate-800 focus:border-blue-500 transition-all cursor-pointer outline-none"
            >
              <option value="Todos" className="bg-white dark:bg-slate-900">Todas las áreas</option>
              {uniqueAreas.map(area => (
                <option key={area} value={area} className="bg-white dark:bg-slate-900">{area}</option>
              ))}
            </select>
          </div>
        </div>

        {/* Clear Filters Button */}
        {(searchTerm || filterEstado !== 'Todos' || filterMarca !== 'Todos' || filterArea !== 'Todos') && (
          <button
            onClick={() => {
              setSearchTerm('');
              setFilterEstado('Todos');
              setFilterMarca('Todos');
              setFilterArea('Todos');
              setCurrentPage(1);
            }}
            className="flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 px-4 py-2 text-xs font-bold text-slate-600 dark:text-slate-300 transition-all shadow-sm w-full xl:w-auto shrink-0 h-[38px] cursor-pointer"
          >
            <X size={14} className="text-slate-400" />
            <span>Limpiar</span>
          </button>
        )}
      </div>

      {/* List / Table View */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm overflow-hidden">
        {loading ? (
          <div className="py-24 text-center font-bold text-slate-300 dark:text-slate-600 italic flex flex-col items-center justify-center gap-3">
            <Loader2 className="animate-spin text-blue-500" size={32} />
            <span className="text-slate-500 dark:text-slate-400 font-sans">Cargando inventario de equipos...</span>
          </div>
        ) : filteredEquipos.length === 0 ? (
          <div className="py-24 text-center text-slate-400 dark:text-slate-500 font-medium font-sans">
            No se encontraron equipos que coincidan con la búsqueda o filtros aplicados.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[1100px]">
              <thead>
                <tr className="border-b border-slate-100 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/60 text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-400">
                  <th className="pl-6 pr-4 py-3.5">Usuario / Área</th>
                  <th className="px-4 py-3.5">Equipo</th>
                  <th className="px-4 py-3.5">TAG / S.N.</th>
                  <th className="px-4 py-3.5">Garantía</th>
                  <th className="px-4 py-3.5">Estado / Operatividad</th>
                  {isSupport && <th className="pr-6 pl-4 py-3.5 text-right">Acciones</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {currentItems.map((equipo) => (
                  <motion.tr 
                    layout
                    key={equipo.id}
                    className="hover:bg-slate-50/40 dark:hover:bg-slate-800/40 transition-colors group"
                  >
                    {/* 1. Usuario Asignado */}
                    <td className="pl-6 pr-4 py-4 cursor-pointer" onClick={() => handleViewDetails(equipo)}>
                      {equipo.usuarioAsignadoNombre ? (
                        <div className="flex items-center gap-3">
                          <div className={cn(
                            "h-9 w-9 rounded-full font-bold text-xs flex items-center justify-center shrink-0 border shadow-sm",
                            getAvatarStyles(equipo.usuarioAsignadoNombre)
                          )}>
                            {equipo.usuarioAsignadoNombre.charAt(0).toUpperCase()}
                          </div>
                          <div className="flex flex-col">
                            <span className="font-bold text-slate-800 dark:text-slate-100 text-xs tracking-tight leading-snug">
                              {equipo.usuarioAsignadoNombre}
                            </span>
                            {equipo.area ? (
                              <span className="text-[10px] text-slate-400 dark:text-slate-500 font-medium mt-0.5">
                                {equipo.area}
                              </span>
                            ) : (
                              <span className="text-[10px] text-slate-450 dark:text-slate-500 font-medium mt-0.5 italic">
                                Sin área asignada
                              </span>
                            )}
                          </div>
                        </div>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 rounded-xl border border-dashed border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs text-slate-400 dark:text-slate-500 font-bold bg-slate-50/40 dark:bg-slate-800/30">
                          <User size={13} className="text-slate-300 dark:text-slate-600" />
                          Disponible en Stock
                        </span>
                      )}
                    </td>

                    {/* 2. Dispositivo (Equipo) */}
                    <td className="px-4 py-4 cursor-pointer" onClick={() => handleViewDetails(equipo)}>
                      <div className="flex items-center gap-3.5">
                        <div className="h-11 w-11 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-100 dark:border-slate-700 flex items-center justify-center overflow-hidden shrink-0 shadow-sm">
                          <img 
                            src={getBrandThumbnail(equipo.marca)} 
                            alt={equipo.marca} 
                            className="h-10 w-10 object-contain hover:scale-105 transition-transform" 
                            referrerPolicy="no-referrer"
                          />
                        </div>
                        <div className="flex flex-col">
                          <div className="flex items-center gap-1.5">
                            <span className="font-bold text-slate-800 dark:text-slate-100 text-xs leading-none">
                              {equipo.marca} {equipo.modelo}
                            </span>
                            {equipo.nombreEquipo && (
                              <span className="text-[9px] font-black uppercase text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/40 border border-blue-100 dark:border-blue-900 px-1.5 py-0.5 rounded leading-none shrink-0">
                                {equipo.nombreEquipo}
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-1.5 text-[10px] text-slate-400 dark:text-slate-400 font-medium mt-1">
                            {equipo.procesador && (
                              <span className="flex items-center gap-0.5 shrink-0">
                                <Cpu size={10} className="text-slate-300 dark:text-slate-500" />
                                {equipo.procesador}
                              </span>
                            )}
                            {equipo.procesador && equipo.ram && <span>•</span>}
                            {equipo.ram && <span className="shrink-0">{equipo.ram} RAM</span>}
                            {equipo.ram && equipo.capacidadAlmacenamiento && <span>•</span>}
                            {equipo.capacidadAlmacenamiento && (
                              <span className="flex items-center gap-0.5 shrink-0">
                                <HardDrive size={10} className="text-slate-300 dark:text-slate-500" />
                                {equipo.capacidadAlmacenamiento} {equipo.tipoAlmacenamiento || ''}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    </td>

                    {/* 3. Tag / SN */}
                    <td className="px-4 py-4">
                      <div className="flex flex-col">
                        <span className="font-mono text-xs font-bold text-slate-700 dark:text-slate-200 bg-slate-50 dark:bg-slate-800 px-2 py-0.5 rounded-md border border-slate-200/40 dark:border-slate-700 block w-fit">
                          {equipo.serviceTag || 'S/N'}
                        </span>
                        {equipo.numeroSerie && equipo.serviceTag && (
                          <span className="text-[10px] text-slate-400 dark:text-slate-500 font-mono block mt-1">
                            S/N: {equipo.numeroSerie}
                          </span>
                        )}
                        <div className="mt-1.5">
                          <DeviceQuickConnections equipo={equipo} excludeModule="equipos" />
                        </div>
                      </div>
                    </td>

                    {/* 4. Garantía */}
                    <td className="px-4 py-4">
                      {getWarrantyBadge(equipo.fechaVencimientoGarantia)}
                    </td>

                    {/* 5. Estado / Operatividad */}
                    <td className="px-4 py-4">
                      <div className="flex flex-col gap-1 items-start">
                        <span className={cn(
                          "inline-flex items-center rounded-lg px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider border",
                          equipo.estado === 'Disponible' ? 'bg-blue-50 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300 border-blue-100 dark:border-blue-800' :
                          equipo.estado === 'En uso' ? 'bg-emerald-50 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300 border-emerald-100 dark:border-emerald-800' :
                          equipo.estado === 'En reparación' ? 'bg-amber-50 dark:bg-amber-900/40 text-amber-700 dark:text-amber-300 border-amber-100 dark:border-amber-800' : 
                          'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                        )}>
                          {equipo.estado}
                        </span>
                        
                        <div className="flex items-center gap-1 mt-0.5">
                          <span className={cn(
                            "h-1.5 w-1.5 rounded-full",
                            equipo.operatividad === 'No Operativo' ? 'bg-rose-500' : 'bg-emerald-500'
                          )} />
                          <span className={cn(
                            "text-[10px] font-medium",
                            equipo.operatividad === 'No Operativo' ? 'text-rose-500 font-bold' : 'text-slate-400 dark:text-slate-500'
                          )}>
                            {equipo.operatividad || 'Operativo'}
                          </span>
                        </div>
                      </div>
                    </td>

                    {/* Acciones */}
                    {isSupport && (
                      <td className="pr-6 pl-4 py-4 text-right">
                        <div className="flex items-center justify-end gap-1 opacity-65 group-hover:opacity-100 transition-opacity">
                          <button 
                            onClick={() => handleViewDetails(equipo)}
                            title="Ver detalles"
                            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-slate-200 transition-colors cursor-pointer"
                          >
                            <Eye size={15} />
                          </button>
                          <button 
                            onClick={() => handleStatusChange(equipo)}
                            title="Cambio de estado rápido"
                            className="rounded-lg p-1.5 text-slate-400 hover:bg-emerald-50 dark:hover:bg-emerald-900/40 hover:text-emerald-700 dark:hover:text-emerald-300 transition-colors cursor-pointer"
                          >
                            <RefreshCw size={14} />
                          </button>
                          <button 
                            onClick={() => handleOpenModal(equipo)}
                            title="Editar equipo"
                            className="rounded-lg p-1.5 text-slate-400 hover:bg-blue-50 dark:hover:bg-blue-900/40 hover:text-blue-700 dark:hover:text-blue-300 transition-colors cursor-pointer"
                          >
                            <Edit2 size={13} />
                          </button>
                          {isAdmin && (
                            <button 
                              onClick={async (e) => {
                                e.stopPropagation();
                                const confirmed = await confirm({
                                  title: 'Dar de Baja / Eliminar Equipo',
                                  message: `¿Estás seguro de que deseas eliminar o dar de baja el equipo ${equipo.marca} ${equipo.modelo}? Esta acción eliminará el activo del inventario y no se podrá deshacer.`,
                                  confirmText: 'Sí, eliminar equipo',
                                  cancelText: 'Cancelar',
                                  variant: 'danger',
                                  requireCheckbox: true,
                                  checkboxLabel: 'Confirmo que entiendo que este equipo será eliminado permanentemente del inventario.',
                                  itemDetails: {
                                    title: `${equipo.marca} ${equipo.modelo}`,
                                    subtitle: `Service Tag / S.N.: ${equipo.serviceTag || equipo.numeroSerie || 'Sin serie'}`,
                                    badge: equipo.estado || 'Equipo',
                                  }
                                });
                                if (confirmed) {
                                  handleDelete(equipo.id);
                                }
                              }}
                              title="Eliminar equipo"
                              className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 dark:hover:bg-rose-900/40 hover:text-rose-700 dark:hover:text-rose-300 transition-colors cursor-pointer"
                            >
                              <Trash2 size={13} />
                            </button>
                          )}
                        </div>
                      </td>
                    )}
                  </motion.tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination Row */}
        {filteredEquipos.length > 0 && (
          <div className="border-t border-slate-100 dark:border-slate-800 px-6 py-4 flex flex-col sm:flex-row items-center justify-between gap-4 bg-slate-50/50 dark:bg-slate-900/80">
            <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Mostrando <span className="font-bold text-slate-700 dark:text-slate-200">{indexOfFirstItem + 1}</span> a{' '}
              <span className="font-bold text-slate-700 dark:text-slate-200">
                {Math.min(indexOfLastItem, filteredEquipos.length)}
              </span>{' '}
              de <span className="font-bold text-slate-700 dark:text-slate-200">{filteredEquipos.length}</span> equipos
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
                  // Only show current, first, last, and pages adjacent to current page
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

      {/* Help Banner Section */}
      <div className="bg-blue-50/50 dark:bg-blue-950/30 border border-blue-100 dark:border-blue-900/50 rounded-2xl p-5 flex flex-col md:flex-row items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="h-10 w-10 rounded-xl bg-blue-100 dark:bg-blue-900/50 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
            <Info size={20} />
          </div>
          <div>
            <h4 className="font-bold text-slate-800 dark:text-white text-sm">¿Necesitas ayuda con la gestión de equipos?</h4>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">Consulta la documentación integrada de TI o contacta al soporte técnico para resolver cualquier incidencia.</p>
          </div>
        </div>
        <div className="flex items-center gap-2.5 w-full md:w-auto shrink-0">
          <button 
            onClick={() => {
              alert("Documentación de TI: Esta sección contiene directrices de asignación, políticas de hardware y flujos de soporte.");
            }}
            className="flex-1 md:flex-none justify-center flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 px-4 py-2 text-xs font-bold text-slate-600 dark:text-slate-300 shadow-sm transition-colors cursor-pointer"
          >
            Ver documentación
          </button>
          <a
            href="mailto:soporte@ti-empresa.com"
            className="flex-1 md:flex-none justify-center flex items-center gap-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 px-4 py-2 text-xs font-bold text-white shadow-sm transition-colors cursor-pointer text-center"
          >
            Contactar soporte
          </a>
        </div>
      </div>

        </>
      ) : (
        /* Sección Completa de Detalle del Equipo */
        <div className="space-y-6 animate-in fade-in duration-200">
          {/* Barra de navegación superior con botón Volver y Migas de Pan */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2 border-b border-slate-200/80 dark:border-slate-800">
            <div className="flex items-center gap-3 flex-wrap">
              <button 
                onClick={handleBackToAllEquipos}
                className="inline-flex items-center gap-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 hover:border-slate-300 dark:hover:border-slate-600 text-slate-700 dark:text-slate-200 px-4 py-2.5 text-xs sm:text-sm font-bold shadow-xs hover:shadow-sm transition-all cursor-pointer group"
              >
                <ChevronLeft size={18} className="text-slate-500 dark:text-slate-400 group-hover:-translate-x-1 transition-transform" />
                <span>Volver a todos los equipos</span>
              </button>
              <div className="hidden sm:flex items-center gap-2 text-xs font-semibold text-slate-400 dark:text-slate-500">
                <span>/</span>
                <button 
                  onClick={handleBackToAllEquipos} 
                  className="text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 transition-colors cursor-pointer font-medium"
                >
                  Gestión de Equipos
                </button>
                <span>/</span>
                <span className="text-slate-800 dark:text-slate-200 font-bold truncate max-w-xs">{viewingEquipo.marca} {viewingEquipo.modelo}</span>
              </div>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <button 
                onClick={generateAiInterpretation}
                className="flex items-center gap-2 rounded-xl bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-100 dark:border-indigo-900 px-3.5 py-2 text-indigo-600 dark:text-indigo-400 hover:bg-indigo-100/80 dark:hover:bg-indigo-900/50 active:bg-indigo-100 transition-all font-sans text-xs font-bold shadow-xs cursor-pointer"
              >
                <Sparkles size={16} className="text-indigo-500 animate-pulse" />
                <span>Interpretación IA</span>
              </button>
              <button 
                onClick={() => handleOpenModal(viewingEquipo)}
                className="flex items-center gap-2 rounded-xl bg-blue-50 dark:bg-blue-950/40 border border-blue-100 dark:border-blue-900 px-3.5 py-2 text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900/50 transition-all font-sans text-xs font-bold shadow-xs cursor-pointer"
                title="Editar información del equipo"
              >
                <Edit2 size={15} />
                <span>Editar equipo</span>
              </button>
              {isAdmin && (
                <button 
                  onClick={async () => {
                    if (!viewingEquipo) return;
                    const targetEquipo = viewingEquipo;
                    const confirmed = await confirm({
                      title: 'Dar de Baja / Eliminar Equipo',
                      message: `¿Estás seguro de que deseas eliminar o dar de baja el equipo ${targetEquipo.marca} ${targetEquipo.modelo}? Esta acción eliminará el activo del inventario y no se podrá deshacer.`,
                      confirmText: 'Sí, eliminar equipo',
                      cancelText: 'Cancelar',
                      variant: 'danger',
                      requireCheckbox: true,
                      checkboxLabel: 'Confirmo que entiendo que este equipo será eliminado permanentemente del inventario.',
                      itemDetails: {
                        title: `${targetEquipo.marca} ${targetEquipo.modelo}`,
                        subtitle: `Service Tag / S.N.: ${targetEquipo.serviceTag || targetEquipo.numeroSerie || 'Sin serie'}`,
                        badge: targetEquipo.estado || 'Equipo',
                      }
                    });
                    if (confirmed) {
                      handleBackToAllEquipos();
                      handleDelete(targetEquipo.id);
                    }
                  }}
                  className="flex items-center gap-2 rounded-xl bg-red-50 dark:bg-rose-950/40 border border-red-100 dark:border-rose-900 px-3 py-2 text-red-600 dark:text-rose-400 hover:bg-red-100 dark:hover:bg-rose-900/50 transition-colors cursor-pointer text-xs font-bold shadow-xs"
                  title="Eliminar equipo"
                >
                  <Trash2 size={15} />
                  <span>Eliminar</span>
                </button>
              )}
            </div>
          </div>

          {/* Hero Header Card del Equipo */}
          <div className="bg-white dark:bg-slate-900 rounded-[28px] border border-slate-100 dark:border-slate-800 shadow-sm p-6 sm:p-7">
            <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
              <div className="flex items-start sm:items-center gap-5">
                <div className="h-16 w-16 sm:h-20 sm:w-20 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700 flex items-center justify-center p-2.5 overflow-hidden shrink-0 shadow-xs">
                  <img 
                    src={getBrandThumbnail(viewingEquipo.marca)} 
                    alt={viewingEquipo.marca} 
                    className="h-full w-full object-contain" 
                    referrerPolicy="no-referrer"
                  />
                </div>
                <div className="space-y-1.5 min-w-0">
                  {viewingEquipo.nombreEquipo && (
                    <div className="text-[11px] font-black uppercase tracking-wider text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/40 border border-blue-100 dark:border-blue-900 px-2.5 py-0.5 rounded-md w-fit font-sans">
                      Nombre de Equipo: {viewingEquipo.nombreEquipo}
                    </div>
                  )}
                  <div className="flex items-center gap-3 flex-wrap">
                    <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white tracking-tight">
                      {viewingEquipo.marca} {viewingEquipo.modelo}
                    </h1>
                    <span className="bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 border border-slate-200 dark:border-slate-700 px-3.5 py-1 rounded-xl text-xs sm:text-sm font-bold font-mono tracking-wide shadow-2xs">
                      S/N: {viewingEquipo.numeroSerie || viewingEquipo.serviceTag || 'Sin serie'}
                    </span>
                  </div>

                  <div className="flex items-center gap-2 flex-wrap pt-1">
                    <span className={cn(
                      "px-3 py-1 rounded-xl text-xs font-bold uppercase tracking-wider border shrink-0 shadow-2xs flex items-center gap-1.5",
                      viewingEquipo.operatividad === 'No Operativo' 
                        ? "bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-900" 
                        : "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-900"
                    )}>
                      <span className={cn("w-2 h-2 rounded-full", viewingEquipo.operatividad === 'No Operativo' ? "bg-rose-500" : "bg-emerald-500")} />
                      Situación: {viewingEquipo.operatividad || 'Operativo'}
                    </span>
                    <span className="bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-900 px-3 py-1 rounded-xl text-xs font-bold uppercase tracking-wider shrink-0 shadow-2xs">
                      Uso: {viewingEquipo.estado || 'Disponible'}
                    </span>
                    {getAgeString(viewingEquipo) && (() => {
                      const ageInfo = getAgeInfo(viewingEquipo);
                      let badgeStyle = "bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-200 border-slate-200 dark:border-slate-700";
                      let iconStyle = "text-slate-500 dark:text-slate-400";
                      if (ageInfo.colorCategory === 'green') {
                        badgeStyle = "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-900";
                        iconStyle = "text-emerald-600 dark:text-emerald-400";
                      } else if (ageInfo.colorCategory === 'yellow') {
                        badgeStyle = "bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-900";
                        iconStyle = "text-amber-600 dark:text-amber-400";
                      } else if (ageInfo.colorCategory === 'red') {
                        badgeStyle = "bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-300 border-rose-200 dark:border-rose-900";
                        iconStyle = "text-rose-600 dark:text-rose-400";
                      }
                      return (
                        <span className={cn("border px-3 py-1 rounded-xl text-xs font-bold uppercase tracking-wider flex items-center gap-1.5 shrink-0 shadow-2xs", badgeStyle)}>
                          <Calendar size={12} className={cn("shrink-0", iconStyle)} />
                          Antigüedad: {getAgeString(viewingEquipo)}
                        </span>
                      );
                    })()}
                    <span className="bg-blue-50 dark:bg-blue-950/40 text-blue-800 dark:text-blue-300 border border-blue-200/80 dark:border-blue-900 px-3 py-1 rounded-xl text-xs font-bold uppercase tracking-wider flex items-center gap-1.5 shrink-0 shadow-2xs">
                      <User size={12} className="text-blue-600 dark:text-blue-400 shrink-0" />
                      Asignado a: <strong className="text-slate-900 dark:text-white font-extrabold ml-0.5">{viewingEquipo.usuarioAsignadoNombre || 'No asignado (Disponible en Stock)'}</strong>
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Tab Bar */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm p-2">
            <div className="flex gap-1.5 overflow-x-auto scrollbar-none">
              {['Técnico', 'Garantía', 'Asignación', 'Adquisición', 'Póliza', 'Antivirus', 'Tickets', 'Auditoría'].map((tab) => (
                <button
                  key={tab}
                  onClick={() => setActiveTab(tab)}
                  className={cn(
                    "px-5 py-2.5 rounded-xl text-xs sm:text-sm font-bold transition-all whitespace-nowrap cursor-pointer",
                    activeTab === tab 
                      ? "bg-blue-600 text-white shadow-sm shadow-blue-500/20" 
                      : "text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800 hover:text-slate-800 dark:hover:text-white"
                  )}
                >
                  {tab}
                </button>
              ))}
            </div>
          </div>

          {/* Content */}
          <div className="space-y-6">
            {/* Conexión directa con otros módulos */}
            <DeviceQuickConnections 
              equipo={viewingEquipo} 
              variant="banner" 
              excludeModule="equipos" 
            />

            {activeTab === 'Técnico' && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {/* Indicador de Antigüedad y Calidad de Vida del Equipo */}
                {(() => {
                  const ageInfo = getAgeInfo(viewingEquipo);
                  let bgGradient = "from-slate-50 via-gray-50 to-slate-100 dark:from-slate-900 dark:to-slate-800/50 border-slate-200 dark:border-slate-800";
                  let iconBox = "bg-slate-500/15 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-700";
                  let titleColor = "text-slate-600 dark:text-slate-400";
                  let mainTextColor = "text-slate-800 dark:text-slate-200";
                  let subTextColor = "text-slate-500 dark:text-slate-400";
                  let pillBg = "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700";
                  let iconColor = "text-slate-500 dark:text-slate-400";
                  let lifeBadge = "Sin clasificación";
                  let lifeBadgeBg = "bg-slate-200 text-slate-700 border-slate-300";

                  if (ageInfo.colorCategory === 'green') {
                    bgGradient = "from-emerald-50 via-teal-50 to-emerald-50/60 dark:from-emerald-950/40 dark:to-teal-950/30 border-emerald-200/90 dark:border-emerald-900/60";
                    iconBox = "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-200/80 dark:border-emerald-800";
                    titleColor = "text-emerald-800 dark:text-emerald-300";
                    mainTextColor = "text-emerald-950 dark:text-emerald-100";
                    subTextColor = "text-emerald-800/80 dark:text-emerald-300/80";
                    pillBg = "bg-emerald-100 dark:bg-emerald-900/60 text-emerald-900 dark:text-emerald-100 border-emerald-300/80 dark:border-emerald-800";
                    iconColor = "text-emerald-600 dark:text-emerald-400";
                    lifeBadge = "Vida útil excelente (< 3 años)";
                    lifeBadgeBg = "bg-emerald-600 text-white border-emerald-700 shadow-xs";
                  } else if (ageInfo.colorCategory === 'yellow') {
                    bgGradient = "from-amber-50 via-yellow-50 to-amber-50/60 dark:from-amber-950/40 dark:to-yellow-950/30 border-amber-200/90 dark:border-amber-900/60";
                    iconBox = "bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-200/80 dark:border-amber-800";
                    titleColor = "text-amber-800 dark:text-amber-300";
                    mainTextColor = "text-amber-950 dark:text-amber-100";
                    subTextColor = "text-amber-800/80 dark:text-amber-300/80";
                    pillBg = "bg-amber-100 dark:bg-amber-900/60 text-amber-900 dark:text-amber-100 border-amber-300/80 dark:border-amber-800";
                    iconColor = "text-amber-600 dark:text-amber-400";
                    lifeBadge = "Vida útil media (3 - 4 años)";
                    lifeBadgeBg = "bg-amber-500 text-slate-950 border-amber-600 shadow-xs font-black";
                  } else if (ageInfo.colorCategory === 'red') {
                    bgGradient = "from-rose-50 via-red-50 to-rose-50/60 dark:from-rose-950/40 dark:to-red-950/30 border-rose-200/90 dark:border-rose-900/60";
                    iconBox = "bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-200/80 dark:border-rose-800";
                    titleColor = "text-rose-800 dark:text-rose-300";
                    mainTextColor = "text-rose-950 dark:text-rose-100";
                    subTextColor = "text-rose-800/80 dark:text-rose-300/80";
                    pillBg = "bg-rose-100 dark:bg-rose-900/60 text-rose-900 dark:text-rose-100 border-rose-300/80 dark:border-rose-800";
                    iconColor = "text-rose-600 dark:text-rose-400";
                    lifeBadge = "Vida útil avanzada / Reemplazo sugerido (> 4 años)";
                    lifeBadgeBg = "bg-rose-600 text-white border-rose-700 shadow-xs";
                  }

                  return (
                    <div className={cn("md:col-span-2 bg-gradient-to-r rounded-[24px] p-5 sm:p-6 flex items-center justify-between gap-4 shadow-xs border transition-all", bgGradient)}>
                      <div className="flex items-center gap-4">
                        <div className={cn("h-12 w-12 rounded-2xl flex items-center justify-center shrink-0 border shadow-2xs", iconBox)}>
                          <Clock size={24} />
                        </div>
                        <div>
                          <div className="flex items-center gap-2 flex-wrap mb-1">
                            <span className={cn("text-[10px] font-extrabold uppercase tracking-widest block", titleColor)}>
                              Indicador de Antigüedad del Equipo
                            </span>
                            {ageInfo.colorCategory !== 'neutral' && (
                              <span className={cn("px-2.5 py-0.5 rounded-full text-[10px] font-bold border tracking-wide uppercase shadow-2xs", lifeBadgeBg)}>
                                {lifeBadge}
                              </span>
                            )}
                          </div>
                          <p className={cn("text-xl font-black leading-tight mt-0.5", mainTextColor)}>
                            {ageInfo.text}
                          </p>
                          <p className={cn("text-xs font-medium mt-0.5", subTextColor)}>
                            {ageInfo.sourceLabel 
                              ? `Calculado a partir de la ${ageInfo.sourceLabel}`
                              : 'Registra la fecha de compra o factura en la sección Adquisición'}
                          </p>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <span className={cn("inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-black border shadow-xs", pillBg)}>
                          <Calendar size={14} className={iconColor} />
                          {ageInfo.yearsNum !== '0' ? `${ageInfo.yearsNum} años` : 'N/D'}
                        </span>
                      </div>
                    </div>
                  );
                })()}

                {/* Tarjeta Información General (Columna 1) */}
                <div className="bg-white dark:bg-slate-900 rounded-[28px] p-6 sm:p-7 border border-slate-100 dark:border-slate-800 shadow-sm space-y-6 flex flex-col justify-between">
                  <div className="flex items-center gap-3 text-slate-800 dark:text-slate-200 pb-4 border-b border-slate-100 dark:border-slate-800">
                    <div className="w-8 h-8 rounded-xl bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400 flex items-center justify-center border border-blue-100/60 dark:border-blue-900/60">
                      <Monitor size={17} />
                    </div>
                    <h4 className="font-bold text-base tracking-tight text-slate-900 dark:text-white">Información General</h4>
                  </div>
                  <div className="space-y-3.5 flex-1">
                    {viewingEquipo.nombreEquipo && (
                      <div className="flex justify-between items-center text-sm pb-2 border-b border-dashed border-slate-100 dark:border-slate-800">
                        <span className="text-slate-500 dark:text-slate-400 font-medium text-xs">Nombre del Equipo (Hostname)</span>
                        <span className="text-blue-700 dark:text-blue-300 font-extrabold bg-blue-50 dark:bg-blue-950/40 border border-blue-100 dark:border-blue-900 px-2.5 py-0.5 rounded-lg text-xs font-mono">{viewingEquipo.nombreEquipo}</span>
                      </div>
                    )}
                    <div className="flex justify-between items-center text-sm py-1 border-b border-slate-50 dark:border-slate-800/60">
                      <span className="text-slate-500 dark:text-slate-400 font-medium text-xs">Marca</span>
                      <span className="text-slate-900 dark:text-slate-100 font-bold text-xs">{viewingEquipo.marca}</span>
                    </div>
                    <div className="flex justify-between items-center text-sm py-1 border-b border-slate-50 dark:border-slate-800/60">
                      <span className="text-slate-500 dark:text-slate-400 font-medium text-xs">Modelo</span>
                      <span className="text-slate-900 dark:text-slate-100 font-bold text-xs">{viewingEquipo.modelo || 'Sin especificar'}</span>
                    </div>
                    <div className="flex justify-between items-center text-sm py-1 border-b border-slate-50 dark:border-slate-800/60">
                      <span className="text-slate-500 dark:text-slate-400 font-medium text-xs">Número de Serie (S/N)</span>
                      <span className="text-slate-900 dark:text-slate-100 font-bold font-mono text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700 px-2 py-0.5 rounded-md">{viewingEquipo.numeroSerie || viewingEquipo.serviceTag}</span>
                    </div>
                    <div className="flex justify-between items-center text-sm py-1 border-b border-slate-50 dark:border-slate-800/60">
                      <span className="text-slate-500 dark:text-slate-400 font-medium text-xs">Tamaño de Pantalla</span>
                      <span className="text-slate-900 dark:text-slate-100 font-bold text-xs">{viewingEquipo.tamanoPantalla || 'N/A'}</span>
                    </div>
                    <div className="flex justify-between items-center text-sm pt-1">
                      <span className="text-slate-500 dark:text-slate-400 font-medium text-xs">Sistema Operativo</span>
                      <span className="text-slate-900 dark:text-slate-100 font-bold text-xs">{viewingEquipo.sistemaOperativo || 'No registrado'}</span>
                    </div>
                  </div>
                </div>

                {/* Tarjeta Especificaciones Técnicas (Columna 2) */}
                <div className="bg-white dark:bg-slate-900 rounded-[28px] p-6 sm:p-7 border border-slate-100 dark:border-slate-800 shadow-sm space-y-6 flex flex-col justify-between">
                  <div className="flex items-center gap-3 text-slate-800 dark:text-slate-200 pb-4 border-b border-slate-100 dark:border-slate-800">
                    <div className="w-8 h-8 rounded-xl bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400 flex items-center justify-center border border-indigo-100/60 dark:border-indigo-900/60">
                      <Cpu size={17} />
                    </div>
                    <h4 className="font-bold text-base tracking-tight text-slate-900 dark:text-white">Especificaciones Técnicas</h4>
                  </div>
                  <div className="space-y-3.5 flex-1">
                    <div className="flex justify-between items-center text-sm py-1 border-b border-slate-50 dark:border-slate-800/60">
                      <span className="text-slate-500 dark:text-slate-400 font-medium text-xs">Procesador</span>
                      <span className="text-slate-900 dark:text-slate-100 font-bold text-xs text-right max-w-[200px] truncate">{viewingEquipo.procesador || 'No registrado'}</span>
                    </div>
                    <div className="flex justify-between items-center text-sm py-1 border-b border-slate-50 dark:border-slate-800/60">
                      <span className="text-slate-500 dark:text-slate-400 font-medium text-xs">Memoria RAM</span>
                      <span className="text-slate-900 dark:text-slate-100 font-bold text-xs">{viewingEquipo.ram || 'No registrado'}</span>
                    </div>
                    <div className="flex justify-between items-center text-sm py-1 border-b border-slate-50 dark:border-slate-800/60">
                      <span className="text-slate-500 dark:text-slate-400 font-medium text-xs">Almacenamiento</span>
                      <span className="text-slate-900 dark:text-slate-100 font-bold text-xs">{viewingEquipo.capacidadAlmacenamiento || 'No registrado'}</span>
                    </div>
                    <div className="flex justify-between items-center text-sm py-1 border-b border-slate-50 dark:border-slate-800/60">
                      <span className="text-slate-500 dark:text-slate-400 font-medium text-xs">Tipo de Almacenamiento</span>
                      <span className="text-slate-900 dark:text-slate-100 font-bold text-xs">{viewingEquipo.tipoAlmacenamiento || 'SSD'}</span>
                    </div>
                    <div className="flex justify-between items-center text-sm py-1 border-b border-slate-50 dark:border-slate-800/60">
                      <span className="text-slate-500 dark:text-slate-400 font-medium text-xs">Situación Operativa</span>
                      <span className={cn("text-xs font-bold px-2 py-0.5 rounded-md", viewingEquipo.operatividad === 'No Operativo' ? 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300' : 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300')}>
                        {viewingEquipo.operatividad || 'Operativo'}
                      </span>
                    </div>
                    <div className="flex justify-between items-center text-sm pt-1">
                      <span className="text-slate-500 dark:text-slate-400 font-medium text-xs">Estado en Inventario</span>
                      <span className="text-slate-900 dark:text-slate-100 font-bold text-xs bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded-md">{viewingEquipo.estado || 'Disponible'}</span>
                    </div>
                  </div>
                </div>
              </div>
            )}

                {activeTab === 'Garantía' && (
                  <div className="max-w-4xl mx-auto space-y-6">
                    <div className="bg-white dark:bg-slate-900 rounded-[32px] p-8 border border-slate-100 dark:border-slate-800 shadow-sm">
                      <div className="flex items-center gap-3 mb-8">
                        <ShieldCheck size={24} className="text-slate-800 dark:text-slate-200" />
                        <h4 className="text-lg font-bold text-slate-900 dark:text-white">Garantía Técnica</h4>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-12">
                        {/* Left: Warranty Info */}
                        <div className="space-y-6">
                          <h5 className="text-sm font-bold text-slate-800 dark:text-slate-200 uppercase tracking-widest">Cobertura de Soporte</h5>
                          <div className="space-y-4">
                            <div className="flex justify-between items-center text-sm">
                              <span className="text-slate-400 font-medium">Estado de Garantía</span>
                              <span className={cn(
                                "px-2 py-0.5 rounded text-[10px] font-bold uppercase",
                                getDaysRemaining(viewingEquipo.fechaVencimientoGarantia) > 0 ? "bg-emerald-100 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300" : "bg-red-100 dark:bg-rose-950/40 text-red-700 dark:text-rose-300"
                              )}>
                                {getDaysRemaining(viewingEquipo.fechaVencimientoGarantia) > 0 ? "Activa" : "Vencida"}
                              </span>
                            </div>
                            <div className="flex justify-between items-center text-sm">
                              <span className="text-slate-400 font-medium">Proveedor Técnico</span>
                              <span className="text-slate-900 dark:text-slate-100 font-bold">{viewingEquipo.proveedorGarantia || viewingEquipo.marca}</span>
                            </div>
                            <div className="flex justify-between items-center text-sm">
                              <span className="text-slate-400 font-medium">Tipo de Cobertura</span>
                              <span className="text-slate-900 dark:text-slate-100 font-bold">{viewingEquipo.tipoGarantia || 'Soporte Estándar'}</span>
                            </div>
                            <div className="flex justify-between items-center text-sm">
                              <span className="text-slate-400 font-medium">Fecha de Inicio</span>
                              <span className="text-slate-900 dark:text-slate-100 font-bold">{formatDate(viewingEquipo.fechaInicioGarantia)}</span>
                            </div>
                            <div className="flex justify-between items-center text-sm">
                              <span className="text-slate-400 font-medium">Fecha de Vencimiento</span>
                              <span className="text-slate-900 dark:text-slate-100 font-bold">{formatDate(viewingEquipo.fechaVencimientoGarantia)}</span>
                            </div>
                          </div>

                          <div className="pt-6 border-t border-slate-50 dark:border-slate-800">
                            <h5 className="text-sm font-bold text-slate-800 dark:text-slate-200 mb-4 uppercase tracking-widest">Línea de Tiempo Técnica</h5>
                            <div className="space-y-4">
                               <div className="flex justify-between text-[10px] font-bold uppercase tracking-wider">
                                  <span className="text-emerald-500">✓ {getDaysRemaining(viewingEquipo.fechaVencimientoGarantia) > 0 ? getDaysRemaining(viewingEquipo.fechaVencimientoGarantia) : 0} días de cobertura restante</span>
                               </div>
                               <div className="h-2 w-full bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                                  <div 
                                    className="h-full bg-emerald-500 rounded-full transition-all duration-1000" 
                                    style={{ width: `${Math.max(0, Math.min(100, (getDaysRemaining(viewingEquipo.fechaVencimientoGarantia) / 1095) * 100))}%` }}
                                  />
                               </div>
                               <p className="text-[10px] text-slate-400 dark:text-slate-500 italic">Válido para fallas de hardware y soporte oficial.</p>
                            </div>
                          </div>
                        </div>

                        {/* Right: State Info */}
                        <div className="space-y-6">
                           <h5 className="text-sm font-bold text-slate-800 dark:text-slate-200 uppercase tracking-widest">Resumen de Operatividad</h5>
                           <div className="space-y-4">
                              <div className="flex justify-between items-center text-sm">
                                <span className="text-slate-400 font-medium">Situación del Equipo</span>
                                <span className="bg-emerald-100 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider">
                                  {viewingEquipo.operatividad || 'Operativo'}
                                </span>
                              </div>
                              <div className="flex justify-between items-center text-sm">
                                <span className="text-slate-400 font-medium">Estado Administrativo</span>
                                <span className="text-slate-900 dark:text-slate-100 font-bold">{viewingEquipo.usuarioAsignadoId || viewingEquipo.usuarioAsignadoNombre ? 'Asignado' : 'Disponible en Stock'}</span>
                              </div>
                              <div className="flex justify-between items-center text-sm">
                                <span className="text-slate-400 font-medium">Ubicación del Activo</span>
                                <span className="text-slate-900 dark:text-slate-100 font-bold max-w-[200px] text-right">{viewingEquipo.ubicacion || 'No definida'}</span>
                              </div>
                           </div>
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {activeTab === 'Asignación' && (
                  <div className="max-w-4xl mx-auto space-y-6 font-sans">
                    {/* Barra Superior de Control de Custodia */}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-5 rounded-2xl bg-gradient-to-r from-indigo-50/80 via-white to-blue-50/80 dark:from-slate-900 dark:via-slate-900 dark:to-indigo-950/40 border border-indigo-100 dark:border-slate-800 shadow-xs">
                      <div>
                        <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                          <Users size={18} className="text-indigo-600 dark:text-indigo-400" />
                          Control de Asignaciones y Custodia
                        </h3>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                          Consulta el responsable actual y gestiona el historial completo de todas las asignaciones pasadas del equipo.
                        </p>
                      </div>
                      {(isAdmin || isSupport) && (
                        <div className="flex items-center gap-2 flex-wrap">
                          <button
                            type="button"
                            onClick={handleOpenReassignModal}
                            className="inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2.5 text-xs font-bold shadow-md shadow-indigo-600/20 transition-all cursor-pointer whitespace-nowrap active:scale-98"
                          >
                            <ArrowRightLeft size={16} />
                            {viewingEquipo.usuarioAsignadoNombre ? 'Reasignar Equipo' : 'Asignar a Colaborador'}
                          </button>
                          <button
                            type="button"
                            onClick={handleOpenAddPastAssignment}
                            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 px-3.5 py-2.5 text-xs font-bold transition-all cursor-pointer whitespace-nowrap active:scale-98"
                          >
                            <UserPlus size={14} />
                            Registrar Asignación Antigua
                          </button>
                        </div>
                      )}
                    </div>

                    {/* Tarjeta del Responsable Actual */}
                    <div className="bg-white dark:bg-slate-900 rounded-[32px] p-8 border border-slate-100 dark:border-slate-800 shadow-sm transition-all hover:shadow-md">
                      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6 pb-6 border-b border-slate-100 dark:border-slate-800">
                        <div className="flex items-center gap-5">
                          <div className={cn(
                            "h-16 w-16 rounded-2xl flex items-center justify-center text-2xl font-bold font-sans",
                            viewingEquipo.usuarioAsignadoNombre 
                              ? (viewingEquipo as any).usuarioAsignadoTipo === 'Externo'
                                ? 'bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400 border border-amber-100 dark:border-amber-800'
                                : 'bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400 border border-indigo-100 dark:border-indigo-800'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-400'
                          )}>
                            {viewingEquipo.usuarioAsignadoNombre ? (
                              viewingEquipo.usuarioAsignadoNombre.split(' ').map((n: string) => n[0]).slice(0, 2).join('').toUpperCase()
                            ) : (
                              <User size={28} />
                            )}
                          </div>
                          <div>
                            <span className="text-[10px] font-extrabold text-slate-400 uppercase tracking-widest block mb-1">
                              Responsable en Uso Actual
                            </span>
                            <div className="flex items-center gap-2 flex-wrap">
                              <h3 className="text-xl font-bold text-slate-900 dark:text-white leading-none">
                                {viewingEquipo.usuarioAsignadoNombre || 'Disponible / Sin asignar'}
                              </h3>
                              {viewingEquipo.usuarioAsignadoNombre && (
                                <>
                                  <span className={cn(
                                    "px-2.5 py-0.5 rounded-full text-[9px] font-bold uppercase tracking-wider font-sans",
                                    (viewingEquipo as any).usuarioAsignadoTipo === 'Externo'
                                      ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border border-amber-100 dark:border-amber-800'
                                      : 'bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 border border-indigo-100 dark:border-indigo-800'
                                  )}>
                                    👤 {(viewingEquipo as any).usuarioAsignadoTipo || 'Interno'}
                                  </span>
                                  <span className="px-2 py-0.5 rounded-full text-[9px] font-bold uppercase bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-100 dark:border-emerald-800 flex items-center gap-1 font-sans">
                                    <CheckCircle2 size={10} /> En Uso
                                  </span>
                                </>
                              )}
                            </div>
                            <p className="text-slate-500 dark:text-slate-400 text-xs font-medium mt-1 font-sans">
                              {(viewingEquipo as any).usuarioAsignadoPuesto || 'Sin puesto registrado'}
                              {viewingEquipo.area ? ` • ${viewingEquipo.area}` : ''}
                            </p>
                          </div>
                        </div>

                        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-end gap-3 flex-wrap">
                          {viewingEquipo.usuarioAsignadoNombre && (viewingEquipo as any).fechaInicioAsignacion && (
                            <div className="bg-slate-50 dark:bg-slate-800/70 px-5 py-3.5 rounded-2xl border border-slate-100 dark:border-slate-700 text-left sm:text-right min-w-[200px]">
                              <span className="block text-[9px] font-extrabold text-slate-400 uppercase tracking-wider mb-1">
                                Período de Posesión Actual
                              </span>
                              <p className="text-xs font-bold text-slate-800 dark:text-slate-200 flex items-center justify-start sm:justify-end gap-1.5 font-sans">
                                📅 {(viewingEquipo as any).fechaInicioAsignacion ? formatDate((viewingEquipo as any).fechaInicioAsignacion) : 'No registrada'}
                                { (viewingEquipo as any).fechaFinAsignacion ? ` al ${formatDate((viewingEquipo as any).fechaFinAsignacion)}` : ' - Presente' }
                              </p>
                              {calculateCustodyDuration((viewingEquipo as any).fechaInicioAsignacion, (viewingEquipo as any).fechaFinAsignacion) && (
                                <span className="text-[10px] font-bold text-indigo-600 dark:text-indigo-400 font-sans block mt-0.5">
                                  Tiempo en custodia: {calculateCustodyDuration((viewingEquipo as any).fechaInicioAsignacion, (viewingEquipo as any).fechaFinAsignacion)}
                                </span>
                              )}
                            </div>
                          )}

                          {(isAdmin || isSupport) && (
                            <div className="flex items-center gap-2 flex-wrap">
                              {viewingEquipo.usuarioAsignadoNombre ? (
                                <>
                                  <button
                                    type="button"
                                    onClick={handleOpenReassignModal}
                                    className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2.5 text-xs font-bold shadow-sm shadow-indigo-600/20 transition-all cursor-pointer whitespace-nowrap active:scale-98"
                                    title="Reasignar a otra persona y concluir la custodia de la persona actual"
                                  >
                                    <ArrowRightLeft size={14} />
                                    Reasignar Equipo
                                  </button>
                                  <button
                                    type="button"
                                    onClick={handleOpenReleaseModal}
                                    className="inline-flex items-center gap-1.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 hover:bg-amber-100 dark:hover:bg-amber-900/60 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800 px-3.5 py-2.5 text-xs font-bold transition-all cursor-pointer whitespace-nowrap active:scale-98"
                                    title="El colaborador entregó el equipo; regresa a disponible en almacén"
                                  >
                                    <UserMinus size={14} />
                                    Registrar Devolución
                                  </button>
                                </>
                              ) : (
                                <button
                                  type="button"
                                  onClick={handleOpenReassignModal}
                                  className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white px-5 py-2.5 text-xs font-bold shadow-md shadow-indigo-600/20 transition-all cursor-pointer whitespace-nowrap active:scale-98"
                                >
                                  <UserPlus size={15} />
                                  Asignar a Colaborador
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      </div>

                      {viewingEquipo.usuarioAsignadoNombre ? (
                        <div className="space-y-6 pt-6">
                          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
                            <div className="p-4 bg-slate-50/50 dark:bg-slate-800/50 rounded-2xl border border-slate-100 dark:border-slate-800">
                              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest block mb-1">
                                Puesto / Cargo
                              </span>
                              <span className="text-[13px] font-bold text-slate-800 dark:text-slate-100 leading-relaxed font-sans block">
                                {(viewingEquipo as any).usuarioAsignadoPuesto || 'Sin puesto registrado'}
                              </span>
                            </div>

                            <div className="p-4 bg-slate-50/50 dark:bg-slate-800/50 rounded-2xl border border-slate-100 dark:border-slate-800">
                              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest block mb-1">
                                Dirección a la que pertenece
                              </span>
                              <span className="text-[13px] font-bold text-slate-800 dark:text-slate-100 leading-relaxed font-sans block">
                                {(viewingEquipo as any).usuarioAsignadoDireccion || 'Sin dirección registrada'}
                              </span>
                            </div>

                            <div className="p-4 bg-slate-50/50 dark:bg-slate-800/50 rounded-2xl border border-slate-100 dark:border-slate-800">
                              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest block mb-1">
                                Área / Departamento
                              </span>
                              <span className="text-[13px] font-bold text-slate-800 dark:text-slate-100 leading-relaxed font-sans block">
                                {viewingEquipo.area || 'Sin área asignada'}
                              </span>
                            </div>

                            <div className="p-4 bg-slate-50/50 dark:bg-slate-800/50 rounded-2xl border border-slate-100 dark:border-slate-800">
                              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest block mb-1">
                                Ubicación Física / Sede
                              </span>
                              <span className="text-[13px] font-bold text-slate-800 dark:text-slate-100 leading-relaxed font-sans block">
                                {viewingEquipo.ubicacion || 'Sin ubicación física'}
                              </span>
                            </div>

                            <div className="p-4 bg-slate-50/50 dark:bg-slate-800/50 rounded-2xl border border-slate-100 dark:border-slate-800">
                              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest block mb-1">
                                Número de Empleado
                              </span>
                              <span className="text-[13px] font-bold text-slate-800 dark:text-slate-100 font-mono tracking-wide block">
                                {(viewingEquipo as any).usuarioAsignadoNoEmpleado || 'N/A (No tiene)'}
                              </span>
                            </div>

                            <div className="p-4 bg-slate-50/50 dark:bg-slate-800/50 rounded-2xl border border-slate-100 dark:border-slate-800">
                              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest block mb-1">
                                Correo electrónico
                              </span>
                              <span className="text-[13px] font-bold text-slate-800 dark:text-slate-100 truncate block font-sans">
                                {usuarios.find(u => u.id === viewingEquipo.usuarioAsignadoId)?.correo || (viewingEquipo as any).usuarioAsignadoCorreo || 'No disponible'}
                              </span>
                            </div>
                          </div>

                          {/* Sección de la Carta Responsiva (Fundación Carlos Slim) */}
                          <div className="pt-6 border-t border-slate-100/80 dark:border-slate-800">
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                              <div className="space-y-0.5">
                                <h5 className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5 font-sans">
                                  <FileText size={16} className="text-indigo-600 dark:text-indigo-400" />
                                  Carta Responsiva (Fundación Carlos Slim)
                                </h5>
                                <p className="text-[11px] text-slate-500 dark:text-slate-400 font-sans">
                                  Sube o consulta el documento PDF donde se detalla el uso y las funciones de este equipo.
                                </p>
                              </div>

                              <div className="flex items-center gap-3">
                                {viewingEquipo.cartaResponsivaUrl ? (
                                  <>
                                    <a 
                                      href={viewingEquipo.cartaResponsivaUrl} 
                                      target="_blank" 
                                      rel="noreferrer"
                                      className="inline-flex items-center gap-2 rounded-xl bg-blue-50 dark:bg-blue-950/40 px-4 py-2.5 text-xs font-bold text-blue-600 dark:text-blue-400 hover:bg-blue-100 dark:hover:bg-blue-900/50 transition-colors cursor-pointer font-sans"
                                    >
                                      <FileText size={14} />
                                      Ver Carta PDF
                                    </a>
                                    {isSupport && (
                                      <button
                                        type="button"
                                        onClick={() => handleRemoveCarta('view')}
                                        className="inline-flex items-center justify-center rounded-xl bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-900/50 text-rose-600 dark:text-rose-400 px-3 py-2.5 transition-colors cursor-pointer"
                                        title="Eliminar Carta Responsiva"
                                      >
                                        <Trash2 size={14} />
                                      </button>
                                    )}
                                  </>
                                ) : (
                                  <>
                                    <span className="text-xs text-slate-400 italic font-sans pr-2">
                                      Sin carta responsiva cargada
                                    </span>
                                    {isSupport && (
                                      <button
                                        type="button"
                                        onClick={() => fileInputCartaRef.current?.click()}
                                        disabled={uploadingCarta}
                                        className="inline-flex items-center gap-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600 px-4 py-2.5 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-700 transition-colors cursor-pointer disabled:opacity-50"
                                      >
                                        {uploadingCarta ? (
                                          <>
                                            <Loader2 size={14} className="animate-spin text-slate-500" />
                                            Subiendo PDF...
                                          </>
                                        ) : (
                                          <>
                                            <Upload size={14} className="text-slate-500 dark:text-slate-400" />
                                            Subir Carta (PDF)
                                          </>
                                        )}
                                      </button>
                                    )}
                                  </>
                                )}
                                <input 
                                  type="file"
                                  ref={fileInputCartaRef}
                                  onChange={(e) => handleCartaUpload(e, 'view')}
                                  accept="application/pdf"
                                  className="hidden"
                                />
                              </div>
                            </div>

                            {viewingEquipo.cartaResponsivaNombre && (
                              <div className="mt-3 inline-flex items-center gap-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-100 dark:border-slate-700 px-3 py-1.5 text-xs text-slate-600 dark:text-slate-300 font-sans max-w-md truncate">
                                <span className="text-[9px] font-bold text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-100 dark:border-indigo-900 px-1.5 py-0.5 rounded uppercase font-sans">Cargado</span>
                                <span className="truncate">{viewingEquipo.cartaResponsivaNombre}</span>
                              </div>
                            )}
                          </div>
                        </div>
                      ) : (
                        <div className="text-center py-8 space-y-3">
                          <div className="mx-auto w-12 h-12 rounded-2xl bg-amber-50 dark:bg-amber-950/40 text-amber-600 dark:text-amber-400 flex items-center justify-center">
                            <Package size={22} />
                          </div>
                          <p className="text-slate-500 dark:text-slate-400 text-sm font-sans font-medium">
                            El equipo se encuentra actualmente <strong className="text-slate-800 dark:text-slate-200">Disponible en Stock</strong>.
                          </p>
                          {(isAdmin || isSupport) && (
                            <button
                              type="button"
                              onClick={handleOpenReassignModal}
                              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white px-5 py-2.5 text-xs font-bold shadow-md shadow-indigo-600/20 transition-all cursor-pointer"
                            >
                              <UserPlus size={15} />
                              Asignar a un Colaborador
                            </button>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Historial Completo de Usuarios / Asignaciones */}
                    <div className="bg-white dark:bg-slate-900 rounded-[32px] p-8 border border-slate-100 dark:border-slate-800 shadow-sm">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6 pb-4 border-b border-slate-100 dark:border-slate-800 font-sans">
                        <div>
                          <h4 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2 font-sans">
                            <History size={20} className="text-indigo-600 dark:text-indigo-400" />
                            <span>Historial de Asignaciones y Custodia</span>
                          </h4>
                          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-sans">
                            Línea de tiempo con todos los colaboradores que han tenido asignado este activo.
                          </p>
                        </div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-[11px] font-bold text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-100 dark:border-indigo-900 px-3 py-1 rounded-xl">
                            {assignmentHistoryList.length} {assignmentHistoryList.length === 1 ? 'Registro de Custodia' : 'Registros de Custodia'}
                          </span>
                          {(isAdmin || isSupport) && (
                            <div className="flex items-center gap-2 flex-wrap">
                              <button
                                type="button"
                                onClick={handleOpenReassignModal}
                                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white px-3.5 py-1.5 text-xs font-bold transition-all cursor-pointer shadow-xs active:scale-98"
                              >
                                <ArrowRightLeft size={13} />
                                {viewingEquipo.usuarioAsignadoNombre ? 'Reasignar Equipo' : 'Nueva Asignación'}
                              </button>
                              <button
                                type="button"
                                onClick={handleOpenAddPastAssignment}
                                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 px-3.5 py-1.5 text-xs font-bold transition-all cursor-pointer shadow-xs active:scale-98"
                              >
                                <UserPlus size={13} />
                                Agregar Asignación Antigua
                              </button>
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="space-y-4">
                        {assignmentHistoryList.length > 0 ? (
                          assignmentHistoryList.map((h, i) => {
                            const duration = calculateCustodyDuration(h.fechaInicioAsignacion, h.fechaFinAsignacion);

                            return (
                              <div key={h.id || i} className="relative pl-8 pb-6 border-l border-slate-200 dark:border-slate-800 last:border-0 last:pb-0">
                                {/* Punto en la línea de tiempo */}
                                <div className={cn(
                                  "absolute -left-2 top-2 h-4 w-4 rounded-full border-2 border-white dark:border-slate-900 transition-all",
                                  h.isCurrentActive 
                                    ? "bg-emerald-500 shadow-[0_0_0_4px_rgba(16,185,129,0.2)] ring-2 ring-emerald-400" 
                                    : "bg-indigo-600 shadow-[0_0_0_3px_rgba(79,70,229,0.15)]"
                                )}></div>

                                <div className={cn(
                                  "border rounded-2xl p-5.5 transition-all",
                                  h.isCurrentActive 
                                    ? "bg-emerald-50/40 dark:bg-emerald-950/20 border-emerald-200 dark:border-emerald-800 hover:border-emerald-300 shadow-xs" 
                                    : "bg-slate-50/60 dark:bg-slate-800/40 border-slate-200/70 dark:border-slate-700/70 hover:border-slate-300 dark:hover:border-slate-600 hover:bg-slate-50 dark:hover:bg-slate-800/60"
                                )}>
                                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-2.5">
                                    <div className="flex items-center gap-2 flex-wrap font-sans">
                                      <span className="font-extrabold text-slate-900 dark:text-white text-sm font-sans flex items-center gap-1.5">
                                        <User size={15} className={h.isCurrentActive ? "text-emerald-600 dark:text-emerald-400" : "text-indigo-600 dark:text-indigo-400"} />
                                        {h.usuarioAsignado}
                                      </span>

                                      {h.isCurrentActive ? (
                                        <div className="flex items-center gap-1.5 flex-wrap">
                                          <span className="px-2.5 py-0.5 rounded-full text-[9px] font-bold tracking-wide uppercase font-sans bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 flex items-center gap-1">
                                            <CheckCircle2 size={10} /> En Uso Actual
                                          </span>
                                          {(isAdmin || isSupport) && (
                                            <>
                                              <button
                                                type="button"
                                                onClick={handleOpenReassignModal}
                                                className="px-2 py-0.5 rounded text-[9px] font-bold tracking-wide font-sans bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 border border-indigo-200 dark:border-indigo-800 flex items-center gap-1 cursor-pointer transition-colors"
                                                title="Reasignar este equipo a otra persona"
                                              >
                                                <ArrowRightLeft size={10} /> Reasignar
                                              </button>
                                              <button
                                                type="button"
                                                onClick={handleOpenReleaseModal}
                                                className="px-2 py-0.5 rounded text-[9px] font-bold tracking-wide font-sans bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/60 border border-amber-200 dark:border-amber-800 flex items-center gap-1 cursor-pointer transition-colors"
                                                title="Registrar devolución de equipo (Concluir período)"
                                              >
                                                <UserMinus size={10} /> Concluir Custodia
                                              </button>
                                            </>
                                          )}
                                        </div>
                                      ) : (
                                        <span className="px-2 py-0.5 rounded-full text-[9px] font-bold tracking-wide uppercase font-sans bg-slate-200/80 dark:bg-slate-700 text-slate-700 dark:text-slate-300 flex items-center gap-1">
                                          <Clock size={10} /> Asignación Concluida
                                        </span>
                                      )}

                                      {h.usuarioAsignadoTipo && (
                                        <span className={cn(
                                          "px-2 py-0.5 rounded text-[8px] font-bold tracking-wide uppercase font-sans",
                                          h.usuarioAsignadoTipo === 'Externo' ? "bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800" : "bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800"
                                        )}>
                                          {h.usuarioAsignadoTipo}
                                        </span>
                                      )}

                                      {h.usuarioAsignadoNoEmpleado && (
                                        <span className="text-[10px] font-mono font-bold text-slate-600 dark:text-slate-300 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-1.5 py-0.5 rounded">
                                          #{h.usuarioAsignadoNoEmpleado}
                                        </span>
                                      )}
                                    </div>

                                    <div className="flex items-center gap-2 flex-wrap">
                                      <span className="text-[10px] font-bold text-slate-400 dark:text-slate-400 uppercase tracking-wider font-sans bg-white dark:bg-slate-800 px-2.5 py-1 rounded-lg border border-slate-100 dark:border-slate-700 shadow-2xs">
                                        Registro: {formatDate(h.fecha?.toDate?.() || h.fecha)}
                                      </span>
                                      {(isAdmin || isSupport) && (
                                        <div className="flex items-center gap-1 ml-1">
                                          <button
                                            type="button"
                                            onClick={() => handleOpenHistoryEdit(h)}
                                            className="p-1.5 text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 hover:bg-blue-50 dark:hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
                                            title="Editar este registro de asignación"
                                          >
                                            <Edit2 size={13} />
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => setHistoryToDelete({ id: h.id, descripcion: h.descripcion || `Asignación de ${h.usuarioAsignado}` })}
                                            className="p-1.5 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
                                            title="Eliminar este registro de asignación"
                                          >
                                            <Trash2 size={13} />
                                          </button>
                                        </div>
                                      )}
                                    </div>
                                  </div>

                                  {/* Fechas de posesión en el historial con cálculo de duración */}
                                  <div className="my-2.5 p-3 rounded-xl bg-white/80 dark:bg-slate-800/80 border border-slate-100 dark:border-slate-700 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs font-sans">
                                    <div className="flex items-center gap-1.5 text-slate-700 dark:text-slate-200">
                                      <Calendar size={14} className="text-indigo-600 dark:text-indigo-400 shrink-0" />
                                      <span className="text-slate-400 dark:text-slate-500 font-bold uppercase text-[9px]">Período de custodia:</span>
                                      <strong>
                                        {h.fechaInicioAsignacion ? formatDate(h.fechaInicioAsignacion) : 'Fecha de entrega no registrada'}
                                      </strong>
                                      <span className="text-slate-400 font-bold mx-1">→</span>
                                      <strong>
                                        {h.fechaFinAsignacion ? formatDate(h.fechaFinAsignacion) : (h.isCurrentActive ? 'Presente / Activo' : 'Finalizada')}
                                      </strong>
                                    </div>

                                    {duration && (
                                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 font-bold text-[10px] border border-indigo-100 dark:border-indigo-900">
                                        <Clock size={11} /> Duración: {duration}
                                      </span>
                                    )}
                                  </div>

                                  {/* Metadatos del colaborador */}
                                  <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-[11px] font-sans pt-2 border-t border-slate-200/50 dark:border-slate-700/50">
                                    {h.usuarioAsignadoPuesto && (
                                      <span className="flex items-center gap-1 text-slate-600 dark:text-slate-300 font-medium truncate max-w-xs">
                                        <span className="text-slate-400 uppercase text-[9px] font-bold">Puesto:</span>
                                        <span className="truncate">{h.usuarioAsignadoPuesto}</span>
                                      </span>
                                    )}

                                    {h.usuarioAsignadoDireccion && (
                                      <span className="flex items-center gap-1 text-slate-600 dark:text-slate-300 font-medium border-l border-slate-200 dark:border-slate-700 pl-4 truncate max-w-xs">
                                        <span className="text-slate-400 uppercase text-[9px] font-bold">Dirección / Área:</span>
                                        <span className="truncate">{h.usuarioAsignadoDireccion}</span>
                                      </span>
                                    )}

                                    {h.usuarioAsignadoCorreo && (
                                      <span className="flex items-center gap-1 text-slate-600 dark:text-slate-300 font-medium border-l border-slate-200 dark:border-slate-700 pl-4 truncate max-w-xs">
                                        <span className="text-slate-400 uppercase text-[9px] font-bold">Correo:</span>
                                        <span className="truncate font-mono text-[10px]">{h.usuarioAsignadoCorreo}</span>
                                      </span>
                                    )}

                                    {h.usuarioResponsable && (
                                      <span className="flex items-center gap-1 text-slate-400 font-medium border-l border-slate-200 dark:border-slate-700 pl-4 text-[10px]">
                                        <span>Capturado por:</span>
                                        <strong className="text-slate-600 dark:text-slate-300 font-sans">{h.usuarioResponsable}</strong>
                                      </span>
                                    )}
                                  </div>

                                  {h.descripcion && (
                                    <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed mt-2.5 pt-2 border-t border-dashed border-slate-200/70 dark:border-slate-700 font-sans italic bg-white/40 dark:bg-slate-900/40 p-2 rounded-lg">
                                      "{h.descripcion}"
                                    </p>
                                  )}
                                </div>
                              </div>
                            );
                          })
                        ) : (
                          <div className="py-12 px-6 text-center border-2 border-dashed border-slate-200 dark:border-slate-800 rounded-3xl font-sans bg-slate-50/50 dark:bg-slate-800/40 space-y-3">
                            <div className="mx-auto w-12 h-12 rounded-2xl bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
                              <History size={24} />
                            </div>
                            <h5 className="font-bold text-slate-800 dark:text-white text-sm">No hay asignaciones registradas en el historial</h5>
                            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                              Puedes registrar asignaciones anteriores o históricas para dejar constancia de quiénes han tenido este equipo bajo su custodia.
                            </p>
                            {(isAdmin || isSupport) && (
                              <button
                                type="button"
                                onClick={handleOpenAddPastAssignment}
                                className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 text-xs font-bold transition-all shadow-sm cursor-pointer"
                              >
                                <UserPlus size={14} />
                                Registrar Primera Asignación Antigua
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                )}

                {activeTab === 'Adquisición' && (
                  <div className="max-w-3xl mx-auto bg-white dark:bg-slate-900 rounded-3xl p-10 border border-slate-100 dark:border-slate-800 shadow-sm relative overflow-hidden">
                    <div className="absolute top-0 right-0 p-8 text-slate-100 dark:text-slate-800/40 pointer-events-none">
                       <CreditCard size={120} />
                    </div>
                    <div className="relative z-10 space-y-8">
                      {/* Estatus de Facturación */}
                      <div className={`p-4.5 rounded-2xl border flex items-center justify-between gap-4 font-sans ${
                        viewingEquipo.urlFactura 
                          ? 'border-emerald-200 dark:border-emerald-800 bg-emerald-50/80 dark:bg-emerald-950/40 text-emerald-950 dark:text-emerald-200'
                          : (viewingEquipo.numeroFactura || viewingEquipo.fechaFactura || viewingEquipo.proveedor || viewingEquipo.costo)
                            ? 'border-amber-200 dark:border-amber-800 bg-amber-50/80 dark:bg-amber-950/40 text-amber-950 dark:text-amber-200'
                            : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 text-slate-700 dark:text-slate-300'
                      }`}>
                        <div className="flex items-center gap-3.5">
                          <div className={`p-2.5 rounded-xl ${
                            viewingEquipo.urlFactura 
                              ? 'bg-emerald-100 dark:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300'
                              : (viewingEquipo.numeroFactura || viewingEquipo.fechaFactura || viewingEquipo.proveedor || viewingEquipo.costo)
                                ? 'bg-amber-100 dark:bg-amber-900/60 text-amber-700 dark:text-amber-300'
                                : 'bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
                          }`}>
                            {viewingEquipo.urlFactura ? (
                              <CheckCircle2 size={22} />
                            ) : (viewingEquipo.numeroFactura || viewingEquipo.fechaFactura || viewingEquipo.proveedor || viewingEquipo.costo) ? (
                              <AlertCircle size={22} />
                            ) : (
                              <FileText size={22} />
                            )}
                          </div>
                          <div>
                            <p className="text-xs font-black uppercase tracking-wider">
                              Estatus de Facturación:{' '}
                              <span className="font-extrabold underline decoration-2">
                                {viewingEquipo.urlFactura 
                                  ? 'Completada' 
                                  : (viewingEquipo.numeroFactura || viewingEquipo.fechaFactura || viewingEquipo.proveedor || viewingEquipo.costo)
                                    ? 'Incompleta (Pendiente de PDF)' 
                                    : 'Sin Datos de Facturación'}
                              </span>
                            </p>
                            <p className="text-xs mt-0.5 opacity-90 leading-relaxed">
                              {viewingEquipo.urlFactura 
                                ? 'Expediente fiscal completo con copia digital adjunta en formato PDF.'
                                : (viewingEquipo.numeroFactura || viewingEquipo.fechaFactura || viewingEquipo.proveedor || viewingEquipo.costo)
                                  ? 'Los datos de compra están registrados, pero la facturación no se considera completa hasta que subas la copia de la factura en PDF.'
                                  : 'Aún no se han capturado datos de compra ni adjuntado comprobante fiscal.'}
                            </p>
                          </div>
                        </div>
                      </div>

                      <div>
                        <h4 className="text-slate-400 dark:text-slate-500 font-bold text-[10px] uppercase tracking-[0.2em] mb-4">Detalle de Compra</h4>
                        <div className="grid grid-cols-2 gap-y-8 gap-x-12 font-sans">
                          <div>
                            <span className="block text-xs font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider mb-2">Fecha de Compra</span>
                            <span className="text-xl font-bold text-slate-900 dark:text-white">
                              {viewingEquipo.fechaCompra ? formatDate(viewingEquipo.fechaCompra) : (viewingEquipo.fechaFactura ? formatDate(viewingEquipo.fechaFactura) : 'No registrada')}
                            </span>
                          </div>
                          <div>
                            <span className="block text-xs font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider mb-2">Número de Factura</span>
                            <span className="text-xl font-bold text-slate-900 dark:text-white">{viewingEquipo.numeroFactura || 'Factura no registrada'}</span>
                          </div>
                          <div>
                            <span className="block text-xs font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider mb-2">Fecha de Facturación</span>
                            <span className="text-xl font-bold text-slate-900 dark:text-white">{viewingEquipo.fechaFactura ? formatDate(viewingEquipo.fechaFactura) : 'No disponible'}</span>
                          </div>
                          <div>
                            <span className="block text-xs font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider mb-2">Proveedor</span>
                            <span className="text-xl font-bold text-slate-900 dark:text-white">{viewingEquipo.proveedor || 'Sin especificar'}</span>
                          </div>
                          <div>
                            <span className="block text-xs font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider mb-2">Monto del Equipo (Pesos Mexicanos)</span>
                            <span className="text-2xl font-bold text-blue-600 dark:text-blue-400">${viewingEquipo.costo ? viewingEquipo.costo.toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '0.00'} <span className="text-xs font-bold text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-2 py-0.5 rounded-md font-sans">MXN (Pesos Mexicanos)</span></span>
                          </div>
                        </div>
                      </div>

                      {/* Copia de Factura en PDF */}
                      <div className="border-t border-slate-100 dark:border-slate-800 pt-8 mt-8 space-y-4">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                          <div>
                            <h5 className="flex items-center gap-2 font-bold text-slate-800 dark:text-white text-sm font-sans mb-1">
                              <FileText size={18} className="text-blue-600 dark:text-blue-400" />
                              Copia Digital de Factura (PDF)
                            </h5>
                            <p className="text-xs text-slate-500 dark:text-slate-400 font-sans">
                              Sube o consulta el documento PDF para auditorías fiscales y garantías.
                            </p>
                          </div>

                          <div className="flex items-center gap-3">
                            {viewingEquipo.urlFactura ? (
                              <>
                                <a 
                                  href={viewingEquipo.urlFactura} 
                                  target="_blank" 
                                  rel="noreferrer"
                                  className="inline-flex items-center gap-2 rounded-xl bg-blue-50 dark:bg-blue-950/50 px-4 py-2.5 text-xs font-bold text-blue-600 dark:text-blue-400 hover:bg-blue-100 dark:hover:bg-blue-900/60 transition-colors cursor-pointer font-sans"
                                >
                                  <FileText size={14} />
                                  Ver Factura PDF
                                </a>
                                {isSupport && (
                                  <button
                                    type="button"
                                    onClick={() => handleRemoveFactura('view')}
                                    className="inline-flex items-center justify-center rounded-xl bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-900/60 text-rose-600 dark:text-rose-400 px-3 py-2.5 transition-colors cursor-pointer"
                                    title="Eliminar Factura"
                                  >
                                    <Trash2 size={14} />
                                  </button>
                                )}
                              </>
                            ) : (
                              <>
                                <span className="text-xs text-slate-400 dark:text-slate-500 italic font-sans pr-2">
                                  Sin factura digital cargada
                                </span>
                                {isSupport && (
                                  <button
                                    type="button"
                                    onClick={() => fileInputFacturaRef.current?.click()}
                                    disabled={uploadingFactura}
                                    className="inline-flex items-center gap-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600 px-4 py-2.5 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-700 transition-colors cursor-pointer disabled:opacity-50"
                                  >
                                    {uploadingFactura ? (
                                      <>
                                        <Loader2 size={14} className="animate-spin text-slate-500" />
                                        Subiendo PDF...
                                      </>
                                    ) : (
                                      <>
                                        <Upload size={14} className="text-slate-500 dark:text-slate-400" />
                                        Subir Factura (PDF)
                                      </>
                                    )}
                                  </button>
                                )}
                              </>
                            )}
                            <input 
                              type="file"
                              ref={fileInputFacturaRef}
                              onChange={(e) => handleFacturaUpload(e, 'view')}
                              accept="application/pdf"
                              className="hidden"
                            />
                          </div>
                        </div>

                        {viewingEquipo.nombreFactura && (
                          <div className="mt-3 inline-flex items-center gap-2 rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-100 dark:border-slate-700/60 px-3 py-1.5 text-xs text-slate-600 dark:text-slate-300 font-sans max-w-xl truncate">
                            <span className="text-[9px] font-bold text-blue-700 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/60 border border-blue-100 dark:border-blue-900/60 px-1.5 py-0.5 rounded uppercase font-sans">Cargado</span>
                            <span className="truncate">{viewingEquipo.nombreFactura}</span>
                          </div>
                        )}
                      </div>

                    </div>
                  </div>
                )}

                {activeTab === 'Póliza' && (
                  <div className="max-w-4xl mx-auto space-y-6">
                    <div className="bg-slate-900 rounded-[32px] p-8 text-white relative overflow-hidden shadow-2xl shadow-slate-900/40">
                      <div className="relative z-10">
                        <div className="flex justify-between items-start mb-12">
                          <div className="flex items-center gap-4">
                            <div className="h-12 w-12 rounded-2xl bg-blue-500/20 flex items-center justify-center border border-blue-500/30">
                              <ShieldAlert size={24} className="text-blue-400" />
                            </div>
                            <div>
                               <h1 className="text-blue-400 font-bold text-xs uppercase tracking-widest mb-1">Protección Patrimonial</h1>
                               <h2 className="text-2xl font-bold">Póliza de Seguro del Equipo</h2>
                            </div>
                          </div>
                          <div className="text-right">
                             <span className={cn(
                               "px-3 py-1 rounded-full text-[10px] font-bold uppercase tracking-widest",
                               getDaysRemaining(viewingEquipo.vigenciaPolizaFin) > 0 ? "bg-emerald-500/20 text-emerald-400" : "bg-red-500/20 text-red-400"
                             )}>
                               {getDaysRemaining(viewingEquipo.vigenciaPolizaFin) > 0 ? "Protegido" : "Sin Cobertura"}
                             </span>
                          </div>
                        </div>
                        <div className="grid grid-cols-2 md:grid-cols-3 gap-y-6 gap-x-8">
                          <div>
                            <span className="block text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1">Aseguradora</span>
                            <span className="text-base font-bold text-white">{viewingEquipo.aseguradora || 'Axa Seguros'}</span>
                          </div>
                          <div>
                            <span className="block text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1">Número de Póliza</span>
                            <span className="text-base font-mono font-bold tracking-widest text-blue-300">{viewingEquipo.numeroPoliza || 'ENA910900700'}</span>
                          </div>
                          <div>
                            <span className="block text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1">Tipo de Cobertura</span>
                            <span className="text-sm font-bold text-emerald-400">Robo / Siniestro</span>
                          </div>
                          <div>
                            <span className="block text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1">Vigencia Desde</span>
                            <span className="text-sm font-bold">{viewingEquipo.vigenciaPolizaInicio ? formatDate(viewingEquipo.vigenciaPolizaInicio) : '01/05/2026'}</span>
                          </div>
                          <div>
                            <span className="block text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1">Vigencia Hasta</span>
                            <span className="text-sm font-bold text-blue-400">{viewingEquipo.vigenciaPolizaFin ? formatDate(viewingEquipo.vigenciaPolizaFin) : '01/05/2027'}</span>
                          </div>
                        </div>
                      </div>
                      <div className="absolute -right-20 -bottom-20 h-64 w-64 rounded-full bg-blue-600/10 blur-3xl opacity-50" />
                    </div>

                    {/* Historial de Pólizas */}
                    <div className="bg-white dark:bg-slate-900 rounded-[24px] border border-slate-100 dark:border-slate-800 p-6 space-y-6 shadow-sm">
                      <div className="flex justify-between items-center pb-4 border-b border-slate-100 dark:border-slate-800">
                        <div>
                          <h3 className="font-bold text-slate-800 dark:text-white text-base">Historial de Pólizas de Seguro</h3>
                          <p className="text-xs text-slate-400 dark:text-slate-500 mt-0.5">Control de pólizas históricas del equipo (anteriores o futuras).</p>
                        </div>
                        {isSupport && (
                          <button
                            type="button"
                            onClick={() => {
                              setPolizaFormData({
                                numeroPoliza: '',
                                aseguradora: '',
                                vigenciaPolizaInicio: '',
                                vigenciaPolizaFin: '',
                                observaciones: '',
                                establecerComoActiva: true
                              });
                              setIsPolizaModalOpen(true);
                            }}
                            className="inline-flex items-center gap-2 rounded-xl bg-slate-950 dark:bg-blue-600 px-4 py-2 text-xs font-bold text-white hover:bg-slate-800 dark:hover:bg-blue-500 transition-colors shadow-sm cursor-pointer"
                          >
                            <Plus size={14} />
                            Registrar Póliza
                          </button>
                        )}
                      </div>

                      {!viewingEquipo.historialPolizas || viewingEquipo.historialPolizas.length === 0 ? (
                        <div className="text-center py-8">
                          <p className="text-sm text-slate-400 dark:text-slate-500">No hay otras pólizas registradas en el historial de este equipo.</p>
                        </div>
                      ) : (
                        <div className="divide-y divide-slate-100 dark:divide-slate-800">
                          {viewingEquipo.historialPolizas.map((poliza: HistorialPoliza, idx: number) => {
                            const daysRemaining = getDaysRemaining(poliza.vigenciaPolizaFin);
                            const isVigente = daysRemaining > 0;
                            const isActiva = poliza.numeroPoliza === viewingEquipo.numeroPoliza;

                            return (
                              <div key={poliza.id || idx} className="py-4 first:pt-0 last:pb-0 flex flex-col sm:flex-row justify-between sm:items-start gap-4 group">
                                <div className="space-y-1">
                                  <div className="flex items-center gap-2 flex-wrap">
                                    <span className="font-mono font-bold text-sm text-slate-800 dark:text-white tracking-wide">{poliza.numeroPoliza}</span>
                                    {isActiva && (
                                      <span className="bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400 text-[9px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-full border border-indigo-100 dark:border-indigo-800">
                                        Activa Actual
                                      </span>
                                    )}
                                    <span className={cn(
                                      "text-[9px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-full select-none",
                                      isVigente 
                                        ? "bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400 border border-emerald-100 dark:border-emerald-800" 
                                        : "bg-red-50 dark:bg-red-950/50 text-red-600 dark:text-red-400 border border-red-100 dark:border-red-800"
                                    )}>
                                      {isVigente ? "Vigente" : "Vencida"}
                                    </span>
                                  </div>
                                  <div className="flex items-center gap-x-4 text-xs text-slate-500 dark:text-slate-400 flex-wrap">
                                    <span><strong>Aseguradora:</strong> {poliza.aseguradora}</span>
                                    <span className="hidden sm:inline text-slate-200 dark:text-slate-700">|</span>
                                    <span><strong>Vigencia:</strong> {formatDate(poliza.vigenciaPolizaInicio)} - {formatDate(poliza.vigenciaPolizaFin)}</span>
                                  </div>
                                  {poliza.observaciones && (
                                    <p className="text-xs text-slate-400 dark:text-slate-500 italic font-sans pl-2 border-l border-slate-200 dark:border-slate-700 mt-1">
                                      “{poliza.observaciones}”
                                    </p>
                                  )}
                                </div>
                                {isSupport && (
                                  <div className="flex items-center justify-end">
                                    <button
                                      type="button"
                                      onClick={async () => {
                                        const confirmed = await confirm({
                                          title: 'Eliminar Póliza de Seguro',
                                          message: `¿Estás seguro de que deseas eliminar la póliza ${poliza.numeroPoliza} (${poliza.aseguradora || 'Aseguradora'}) de la bitácora de este equipo?`,
                                          confirmText: 'Sí, eliminar póliza',
                                          cancelText: 'Cancelar',
                                          variant: 'danger',
                                          requireCheckbox: true,
                                          checkboxLabel: 'Confirmo la eliminación de esta póliza de seguro del historial.',
                                          itemDetails: {
                                            title: `Póliza ${poliza.numeroPoliza}`,
                                            subtitle: poliza.aseguradora || 'Póliza de seguro',
                                            badge: 'Póliza',
                                          }
                                        });
                                        if (confirmed) {
                                          executeDeletePolizaHistory(poliza.id);
                                        }
                                      }}
                                      className="rounded-lg p-2 text-slate-400 hover:bg-red-50 dark:hover:bg-red-950/40 hover:text-red-500 dark:hover:text-red-400 transition-colors opacity-0 group-hover:opacity-100 focus:opacity-100 sm:transition-opacity cursor-pointer"
                                      title="Eliminar de historial"
                                    >
                                      <Trash2 size={16} />
                                    </button>
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {activeTab === 'Antivirus' && (
                  <div className="max-w-4xl mx-auto space-y-6">
                    <div className="bg-gradient-to-r from-teal-950 via-teal-900 to-slate-900 rounded-[32px] p-8 text-white relative overflow-hidden shadow-2xl shadow-teal-950/40">
                      <div className="relative z-10">
                        <div className="flex flex-col sm:flex-row justify-between sm:items-start gap-4 mb-12">
                          <div className="flex items-center gap-4">
                            <div className="h-12 w-12 rounded-2xl bg-teal-500/20 flex items-center justify-center border border-teal-500/30">
                              <ShieldCheck size={24} className="text-teal-400" />
                            </div>
                            <div>
                               <h1 className="text-teal-400 font-bold text-xs uppercase tracking-widest mb-1">Protección de Seguridad</h1>
                               <h2 className="text-2xl font-bold">Estado del Antivirus</h2>
                            </div>
                          </div>
                          <div>
                             <span className={cn(
                               "px-3 py-1 rounded-full text-[10px] font-bold uppercase tracking-widest inline-block",
                               viewingEquipo.tieneAntivirus
                                 ? (viewingEquipo.antivirusVigencia && getDaysRemaining(viewingEquipo.antivirusVigencia) > 0 
                                     ? "bg-emerald-500/20 text-emerald-400 border border-emerald-500/30" 
                                     : "bg-amber-500/20 text-amber-400 border border-amber-500/30")
                                 : "bg-red-500/20 text-red-500 border border-red-500/30"
                             )}>
                               {viewingEquipo.tieneAntivirus
                                 ? (viewingEquipo.antivirusVigencia && getDaysRemaining(viewingEquipo.antivirusVigencia) > 0
                                     ? "Protegido"
                                     : "Suscripción Expirada / Pendiente")
                                 : "Sin Protección Registrada"}
                             </span>
                          </div>
                        </div>

                        {viewingEquipo.tieneAntivirus ? (
                          <div className="space-y-6">
                            <div className="grid gap-6 sm:grid-cols-2">
                              <div className="bg-white/5 border border-white/10 rounded-2xl p-5">
                                <span className="block text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1">Marca / Distribuidor</span>
                                <span className="text-lg font-bold tracking-wide text-white">{viewingEquipo.antivirusMarca || 'No especificada'}</span>
                              </div>
                              <div className="bg-white/5 border border-white/10 rounded-2xl p-5">
                                <span className="block text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1">Aplicativo / Software</span>
                                <span className="text-lg font-bold tracking-wide text-white">{viewingEquipo.antivirusAplicativo || 'No especificado'}</span>
                              </div>
                            </div>
                            
                            <div className="bg-white/5 border border-white/10 rounded-2xl p-5">
                              <span className="block text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1">Suscripción Válida Hasta</span>
                              <div className="flex items-center gap-2 mt-1">
                                <span className="text-base font-bold text-teal-300">
                                  {viewingEquipo.antivirusVigencia ? formatDate(viewingEquipo.antivirusVigencia) : 'Sin fecha registrada'}
                                </span>
                                {viewingEquipo.antivirusVigencia && (
                                  <span className={cn(
                                    "text-xs font-semibold px-2 py-0.5 rounded-full",
                                    getDaysRemaining(viewingEquipo.antivirusVigencia) > 0 
                                      ? "bg-emerald-500/10 text-emerald-300" 
                                      : "bg-red-500/10 text-red-300"
                                  )}>
                                    {getDaysRemaining(viewingEquipo.antivirusVigencia) > 0 
                                      ? `(${getDaysRemaining(viewingEquipo.antivirusVigencia)} días restantes)` 
                                      : '(Suscripción expirada)'}
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                        ) : (
                          <div className="text-center py-8">
                            <p className="text-slate-300 text-sm">Este equipo no cuenta con protección de Antivirus registrada en el sistema.</p>
                            {isSupport && (
                              <p className="text-xs text-slate-400 mt-2">Haz clic en el botón de Editar (esquina superior derecha) para registrar los detalles del antivirus.</p>
                            )}
                          </div>
                        )}
                      </div>
                      <div className="absolute -right-20 -bottom-20 h-64 w-64 rounded-full bg-teal-600/10 blur-3xl opacity-50" />
                    </div>
                  </div>
                )}

                {activeTab === 'Tickets' && (
                  <div className="max-w-4xl mx-auto space-y-6">
                    <div className="flex justify-between items-center px-2">
                       <div>
                         <h4 className="text-lg font-bold text-slate-900 dark:text-white font-sans">Historial de Reportes</h4>
                         <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-sans">Control de reparaciones del equipo por personal interno, externo o garantía.</p>
                       </div>
                       <button 
                         onClick={() => {
                           setTicketFormData({
                             numeroTicket: `TK-${Math.floor(1000 + Math.random() * 9000)}`,
                             detalle: '',
                             tipoReparacion: 'Reparación Interna',
                             personalSoporte: user?.displayName || user?.email || '',
                             fechaTicket: new Date().toISOString().split('T')[0],
                             evidenciaUrl: '',
                             evidenciaNombre: '',
                             informeUrl: '',
                             informeNombre: '',
                             estado: 'Resuelto',
                           });
                           setIsTicketModalOpen(true);
                         }}
                         className="flex items-center gap-2 rounded-xl bg-slate-900 dark:bg-blue-600 px-5 py-2.5 text-xs font-bold text-white hover:bg-slate-800 dark:hover:bg-blue-500 transition-all font-sans cursor-pointer"
                       >
                          <Plus size={14} />
                          Reportar Incidente
                       </button>
                    </div>

                    {detailsTickets.length > 0 ? (
                      <div className="grid gap-4">
                        {detailsTickets.map((t) => (
                          <div 
                            key={t.id} 
                            onClick={() => setViewingTicket(t)}
                            className="bg-white dark:bg-slate-900 rounded-2xl p-6 border border-slate-100 dark:border-slate-800 shadow-sm hover:border-blue-400 dark:hover:border-blue-500 hover:shadow-md transition-all cursor-pointer group relative overflow-hidden"
                          >
                            <div className="flex justify-between items-start mb-4">
                              <div className="flex items-center gap-3">
                                <div className={cn(
                                  "h-10 w-10 rounded-xl flex items-center justify-center font-bold",
                                  t.tipo === 'Reparación Interna' ? 'bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400' :
                                  t.tipo === 'Reparación Externa' ? 'bg-violet-50 dark:bg-violet-950/50 text-violet-600 dark:text-violet-400' :
                                  'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400'
                                )}>
                                  <Ticket size={20} />
                                </div>
                                <div>
                                  <h5 className="font-bold text-slate-900 dark:text-white group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors flex items-center gap-2">
                                    #{t.folio || String(t.id).slice(0, 6)}
                                    <span className={cn(
                                      "px-2.5 py-0.5 rounded-full text-[9px] font-bold tracking-wider uppercase font-sans",
                                      t.tipo === 'Reparación Interna' ? 'bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300' :
                                      t.tipo === 'Reparación Externa' ? 'bg-violet-50 dark:bg-violet-950/50 text-violet-700 dark:text-violet-300' :
                                      'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300'
                                    )}>
                                      {t.tipo}
                                    </span>
                                  </h5>
                                  <p className="text-xs text-slate-500 dark:text-slate-400 font-medium font-sans mt-0.5">
                                    Fecha de Reparación: {t.fechaTicket || formatDate(t.creadoEn?.toDate?.() || t.creadoEn)}
                                  </p>
                                </div>
                              </div>
                              <span className="px-3 py-1 rounded-full text-[10px] font-bold uppercase tracking-widest bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 font-sans border border-emerald-200 dark:border-emerald-800/60">
                                {t.estado || 'Resuelto'}
                              </span>
                            </div>

                            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed mb-4 line-clamp-2">{t.descripcion}</p>

                            <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-slate-50 dark:border-slate-800/80 text-[10px] text-slate-500 dark:text-slate-400 font-bold uppercase tracking-wider font-sans">
                              <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 animate-none">
                                <span className="flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
                                  <User size={12} className="text-slate-400 dark:text-slate-500" />
                                  Realizado por: <span className="text-slate-800 dark:text-white font-extrabold">{t.personalSoporte || t.creadoPorNombre || 'Soporte'}</span>
                                </span>
                                {t.usuarioAsignadoNombre && (
                                  <span className="flex items-center gap-1.5 text-blue-600 dark:text-blue-400 bg-blue-50/60 dark:bg-blue-950/40 px-2.5 py-1 rounded-lg border border-blue-100/60 dark:border-blue-900/40">
                                    <span className="text-[9px] text-slate-400 dark:text-slate-500 font-bold uppercase font-sans">Asignado a:</span>
                                    <span className="font-extrabold font-sans">{t.usuarioAsignadoNombre}</span>
                                  </span>
                                )}
                              </div>
                              
                              <div className="flex items-center gap-3">
                                {t.evidenciaUrl && (
                                  <span className="flex items-center gap-1 text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/40 px-2 py-1 rounded-lg border border-blue-100 dark:border-blue-900/40">
                                    <Paperclip size={10} />
                                    Evidencia
                                  </span>
                                )}
                                {t.informeUrl && (
                                  <span className="flex items-center gap-1 text-violet-600 dark:text-violet-400 bg-violet-50 dark:bg-violet-950/40 px-2 py-1 rounded-lg border border-violet-100 dark:border-violet-900/40">
                                    <FileText size={10} />
                                    Informe Externo (PDF)
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="bg-white dark:bg-slate-900 rounded-3xl p-12 border border-slate-100 dark:border-slate-800 shadow-sm text-center">
                        <div className="inline-flex h-16 w-16 items-center justify-center rounded-full bg-slate-50 dark:bg-slate-800 text-slate-300 dark:text-slate-600 mb-4">
                          <Ticket size={32} />
                        </div>
                        <h4 className="text-lg font-bold text-slate-900 dark:text-white mb-1">Sin Tickets Activos</h4>
                        <p className="text-slate-500 dark:text-slate-400 text-sm max-w-sm mx-auto leading-relaxed">No hay reportes de soporte vinculados a este equipo actualmente. Haz clic en 'Reportar Incidente' para agregar uno.</p>
                      </div>
                    )}
                  </div>
                )}

                {activeTab === 'Auditoría' && (
                  <div className="max-w-5xl mx-auto space-y-6 font-sans">
                    {/* Header Banner de Auditoría */}
                    <div className="bg-white dark:bg-slate-900 rounded-2xl p-6 border border-slate-100 dark:border-slate-800 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
                      <div>
                        <div className="flex items-center gap-2 mb-1">
                          <ShieldCheck className="text-indigo-600 dark:text-indigo-400" size={22} />
                          <h4 className="text-lg font-extrabold text-slate-900 dark:text-white tracking-tight">Registro y Bitácora de Auditoría</h4>
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400 font-medium">Historial inmutable de modificaciones, autoría de cambios y diferencias campo por campo de este activo.</p>
                      </div>

                      <div className="flex items-center gap-3">
                        <div className="bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-700/60 px-4 py-2 rounded-xl text-center min-w-[100px]">
                          <span className="block text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-widest">Total Cambios</span>
                          <span className="text-base font-black text-slate-900 dark:text-white">{detailsHistory.length}</span>
                        </div>
                        <div className="bg-indigo-50/60 dark:bg-indigo-950/40 border border-indigo-100 dark:border-indigo-900/40 px-4 py-2 rounded-xl text-center min-w-[120px]">
                          <span className="block text-[10px] font-bold text-indigo-500 dark:text-indigo-400 uppercase tracking-widest">Campos Modificados</span>
                          <span className="text-base font-black text-indigo-700 dark:text-indigo-300">
                            {detailsHistory.reduce((acc, curr) => acc + (curr.cambios?.length || 0), 0)}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Buscador y Filtros */}
                    <div className="flex flex-col sm:flex-row items-center justify-between gap-3 bg-white dark:bg-slate-900 p-3 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm">
                      <div className="relative w-full sm:w-80">
                        <Search size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                        <input 
                          type="text" 
                          value={auditSearchQuery}
                          onChange={(e) => setAuditSearchQuery(e.target.value)}
                          placeholder="Buscar por campo, usuario o acción..."
                          className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-100 dark:border-slate-700 rounded-xl pl-9 pr-3 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-indigo-500 transition-all"
                        />
                      </div>

                      <div className="flex items-center gap-1.5 overflow-x-auto w-full sm:w-auto pb-1 sm:pb-0">
                        {['Todos', 'Edición', 'Asignación', 'Estado', 'Documento'].map((filter) => (
                          <button
                            key={filter}
                            type="button"
                            onClick={() => setAuditActionFilter(filter)}
                            className={cn(
                              "px-3 py-1.5 rounded-xl text-[11px] font-bold transition-all whitespace-nowrap cursor-pointer",
                              auditActionFilter === filter
                                ? "bg-indigo-600 text-white shadow-sm"
                                : "bg-slate-50 dark:bg-slate-800 text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700 hover:text-slate-700 dark:hover:text-white"
                            )}
                          >
                            {filter}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Timeline de Registros de Auditoría */}
                    {filteredAuditLogs.length > 0 ? (
                      <div className="space-y-4">
                        {filteredAuditLogs.map((h: any, index: number) => {
                          const isEdit = h.accion?.includes('Edición') || h.accion?.includes('Auditoría');
                          const isAssign = h.accion?.includes('Asignación');
                          const isStatus = h.accion?.includes('Estado');
                          const isDoc = h.accion?.includes('Carta') || h.accion?.includes('Factura') || h.accion?.includes('Póliza') || h.accion?.includes('Documento');

                          return (
                            <div key={h.id || index} className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 p-5 shadow-sm hover:border-slate-200 dark:hover:border-slate-700 transition-all">
                              {/* Header del registro */}
                              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
                                <div className="flex items-center gap-3">
                                  <div className={cn(
                                    "h-10 w-10 rounded-xl flex items-center justify-center font-bold text-xs shrink-0 shadow-sm",
                                    isEdit ? "bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400 border border-indigo-100 dark:border-indigo-800" :
                                    isAssign ? "bg-purple-50 dark:bg-purple-950/50 text-purple-600 dark:text-purple-400 border border-purple-100 dark:border-purple-800" :
                                    isStatus ? "bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400 border border-amber-100 dark:border-amber-800" :
                                    isDoc ? "bg-cyan-50 dark:bg-cyan-950/50 text-cyan-600 dark:text-cyan-400 border border-cyan-100 dark:border-cyan-800" :
                                    "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700"
                                  )}>
                                    {isEdit ? <Edit2 size={18} /> :
                                     isAssign ? <User size={18} /> :
                                     isStatus ? <Tag size={18} /> :
                                     isDoc ? <FileText size={18} /> :
                                     <ShieldCheck size={18} />}
                                  </div>

                                  <div>
                                    <div className="flex items-center gap-2 flex-wrap">
                                      <span className={cn(
                                        "px-2.5 py-0.5 rounded-full text-[9px] font-extrabold uppercase tracking-wider font-sans",
                                        isEdit ? "bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 border border-indigo-100 dark:border-indigo-800" :
                                        isAssign ? "bg-purple-50 dark:bg-purple-950/50 text-purple-700 dark:text-purple-300 border border-purple-100 dark:border-purple-800" :
                                        isStatus ? "bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border border-amber-100 dark:border-amber-800" :
                                        isDoc ? "bg-cyan-50 dark:bg-cyan-950/50 text-cyan-700 dark:text-cyan-300 border border-cyan-100 dark:border-cyan-800" :
                                        "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700"
                                      )}>
                                        {h.accion || 'Auditoría'}
                                      </span>
                                      <span className="text-xs font-black text-slate-900 dark:text-white">
                                        {h.usuarioResponsable || h.usuarioEmail || 'Usuario de Sistema'}
                                      </span>
                                      {h.usuarioEmail && (
                                        <span className="text-[11px] font-mono text-slate-400 dark:text-slate-500 font-medium">
                                          ({h.usuarioEmail})
                                        </span>
                                      )}
                                    </div>
                                    <p className="text-[11px] text-slate-400 dark:text-slate-500 font-semibold mt-0.5">
                                      Fecha de Modificación: {formatDate(h.fecha?.toDate?.() || h.fecha)}
                                    </p>
                                  </div>
                                </div>

                                <div className="text-[10px] font-mono font-bold text-slate-400 dark:text-slate-500 bg-slate-50 dark:bg-slate-800 px-2.5 py-1 rounded-lg border border-slate-100 dark:border-slate-700 self-start sm:self-center">
                                  ID: {h.id ? h.id.slice(0, 10) : 'AUTO'}
                                </div>
                              </div>

                              {/* Descripción principal */}
                              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed my-3 font-medium">
                                {h.descripcion}
                              </p>

                              {/* Comparativa campo por campo */}
                              {h.cambios && Array.isArray(h.cambios) && h.cambios.length > 0 && (
                                <div className="mt-3 bg-slate-50/70 dark:bg-slate-800/50 rounded-xl p-3 border border-slate-100 dark:border-slate-800 space-y-2">
                                  <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 dark:text-slate-400 block mb-1">
                                    Campos Modificados ({h.cambios.length}):
                                  </span>
                                  <div className="grid gap-2 grid-cols-1 md:grid-cols-2">
                                    {h.cambios.map((c: any, cIdx: number) => (
                                      <div key={cIdx} className="bg-white dark:bg-slate-900 rounded-lg p-2.5 border border-slate-200/60 dark:border-slate-800 shadow-2xs text-xs space-y-1">
                                        <span className="font-bold text-slate-800 dark:text-slate-200 text-[11px] block">{c.etiqueta || c.campo}</span>
                                        <div className="flex items-center gap-2 flex-wrap text-[11px] font-sans">
                                          <span className="bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-400 border border-rose-200/60 dark:border-rose-900/40 px-2 py-0.5 rounded font-mono line-through max-w-[140px] truncate" title={c.valorAnterior}>
                                            {c.valorAnterior}
                                          </span>
                                          <span className="text-slate-400 font-bold">➔</span>
                                          <span className="bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 border border-emerald-200/60 dark:border-emerald-900/40 px-2 py-0.5 rounded font-mono font-bold max-w-[140px] truncate" title={c.valorNuevo}>
                                            {c.valorNuevo}
                                          </span>
                                        </div>
                                      </div>
                                    ))}
                                  </div>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="bg-white dark:bg-slate-900 rounded-3xl p-12 border border-slate-100 dark:border-slate-800 shadow-sm text-center">
                        <div className="inline-flex h-16 w-16 items-center justify-center rounded-full bg-slate-50 dark:bg-slate-800 text-slate-300 dark:text-slate-600 mb-4">
                          <ShieldCheck size={32} />
                        </div>
                        <h4 className="text-lg font-bold text-slate-900 dark:text-white mb-1">Sin Registros de Auditoría</h4>
                        <p className="text-slate-500 dark:text-slate-400 text-sm max-w-sm mx-auto leading-relaxed">No se encontraron modificaciones que coincidan con la búsqueda o filtro seleccionado.</p>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}

      {/* Confirmation Modal for Equipment Delete */}
      <AnimatePresence>
        {equipoToDelete && (
          <div className="fixed inset-0 z-[200] flex items-center justify-center p-4">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0 bg-slate-900/60 backdrop-blur-md"
              onClick={() => { setEquipoToDelete(null); setConfirmDeleteCheckbox(false); }}
            />
            <motion.div 
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="relative w-full max-w-md bg-white dark:bg-slate-900 rounded-[28px] p-6 sm:p-8 shadow-2xl z-10 border border-slate-100 dark:border-slate-800"
            >
              <div className="mb-5 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="h-10 w-10 rounded-2xl bg-rose-100 text-rose-600 flex items-center justify-center shrink-0">
                    <Trash2 size={20} />
                  </div>
                  <div>
                    <h3 className="text-lg font-extrabold text-slate-900 dark:text-white leading-tight">
                      Confirmar Eliminación
                    </h3>
                    <p className="text-xs text-slate-500 font-medium">Módulo de Equipamiento TI</p>
                  </div>
                </div>
                <button 
                  onClick={() => { setEquipoToDelete(null); setConfirmDeleteCheckbox(false); }}
                  className="rounded-xl p-2 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400 hover:text-slate-600 transition-colors"
                >
                  <X size={20} />
                </button>
              </div>

              <div className="space-y-4">
                <div className="rounded-2xl bg-rose-50 dark:bg-rose-950/40 p-4 border border-rose-100 dark:border-rose-900/50">
                  <p className="text-xs text-rose-800 dark:text-rose-200 font-semibold leading-relaxed">
                    ⚠️ Esta acción dará de baja y eliminará el equipo permanentemente del inventario. Todos los registros asociados no podrán recuperarse.
                  </p>
                </div>

                {/* Equipo details preview */}
                <div className="space-y-1.5">
                  <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Equipo a eliminar</span>
                  <div className="flex items-center gap-3 bg-slate-50 dark:bg-slate-800/60 p-3.5 rounded-2xl border border-slate-100 dark:border-slate-800">
                    <div className="h-11 w-11 rounded-xl bg-slate-200/80 dark:bg-slate-700 flex items-center justify-center shrink-0 text-slate-600 dark:text-slate-200">
                      <Cpu size={22} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-extrabold text-slate-900 dark:text-white truncate">
                        {equipoToDelete.marca} {equipoToDelete.modelo}
                      </p>
                      <p className="text-xs font-mono text-slate-500 truncate">
                        S/N: {equipoToDelete.numeroSerie || equipoToDelete.serviceTag || 'Sin Serie'}
                      </p>
                      <p className="text-[11px] text-slate-400 truncate mt-0.5">
                        Asignado a: {equipoToDelete.usuarioAsignadoNombre || equipoToDelete.area || 'Sin Asignar'}
                      </p>
                    </div>
                  </div>
                </div>

                {/* Checkbox confirmation */}
                <div className="flex items-start gap-3 bg-slate-50/80 dark:bg-slate-800/40 p-3.5 rounded-2xl border border-slate-100 dark:border-slate-800">
                  <input 
                    type="checkbox" 
                    id="confirm-delete-equipo-cb"
                    className="mt-0.5 h-4 w-4 rounded border-slate-300 text-rose-600 focus:ring-rose-500 cursor-pointer"
                    checked={confirmDeleteCheckbox}
                    onChange={(e) => setConfirmDeleteCheckbox(e.target.checked)}
                  />
                  <label htmlFor="confirm-delete-equipo-cb" className="text-xs text-slate-600 dark:text-slate-300 font-medium select-none cursor-pointer leading-snug">
                    Confirmo que deseo eliminar permanentemente este equipo del inventario de forma irreversible.
                  </label>
                </div>

                {/* Actions */}
                <div className="flex gap-3 pt-2">
                  <button 
                    onClick={() => { setEquipoToDelete(null); setConfirmDeleteCheckbox(false); }}
                    className="flex-1 rounded-xl border border-slate-200 dark:border-slate-700 py-3 font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-all text-sm cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button 
                    onClick={() => handleDelete(equipoToDelete.id)}
                    disabled={!confirmDeleteCheckbox}
                    className={cn(
                      "flex-1 rounded-xl py-3 font-bold text-white shadow-lg transition-all text-sm cursor-pointer",
                      confirmDeleteCheckbox 
                        ? "bg-rose-600 hover:bg-rose-700 shadow-rose-500/20 hover:scale-[1.01]" 
                        : "bg-slate-300 dark:bg-slate-800 text-slate-400 shadow-none cursor-not-allowed opacity-60"
                    )}
                  >
                    Eliminar Equipo
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Confirmation Modal for History Entry Delete */}
      <AnimatePresence>
        {historyToDelete && (
          <div className="fixed inset-0 z-[200] flex items-center justify-center p-4">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0 bg-slate-900/60 backdrop-blur-md"
              onClick={() => setHistoryToDelete(null)}
            />
            <motion.div 
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="relative w-full max-w-md bg-white dark:bg-slate-900 rounded-[28px] p-6 sm:p-8 shadow-2xl z-10 border border-slate-100 dark:border-slate-800 text-center"
            >
              <div className="mx-auto w-14 h-14 rounded-2xl bg-rose-100 text-rose-600 flex items-center justify-center mb-4">
                <Trash2 size={26} />
              </div>
              <h3 className="text-lg font-extrabold text-slate-900 dark:text-white mb-1">¿Eliminar registro de historial?</h3>
              <p className="text-xs text-slate-500 mb-4">
                Esta entrada será removida de la auditoría de asignación del equipo.
              </p>
              <div className="bg-slate-50 dark:bg-slate-800/50 p-3 rounded-xl border border-slate-100 dark:border-slate-800 text-left text-xs text-slate-700 dark:text-slate-300 mb-6">
                <span className="font-bold block text-[10px] text-slate-400 uppercase mb-1">Registro seleccionado:</span>
                <p className="line-clamp-3 leading-relaxed">{historyToDelete.descripcion}</p>
              </div>
              <div className="flex gap-3">
                <button 
                  onClick={() => setHistoryToDelete(null)}
                  className="flex-1 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 font-bold text-xs hover:bg-slate-50 transition-colors"
                >
                  Cancelar
                </button>
                <button 
                  onClick={() => executeDeleteHistoryEntry(historyToDelete.id)}
                  className="flex-1 py-2.5 rounded-xl bg-rose-600 text-white font-bold text-xs hover:bg-rose-700 shadow-md shadow-rose-500/20 transition-all"
                >
                  Eliminar Registro
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Confirmation Modal for Policy Delete */}
      <AnimatePresence>
        {polizaToDelete && (
          <div className="fixed inset-0 z-[200] flex items-center justify-center p-4">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0 bg-slate-900/60 backdrop-blur-md"
              onClick={() => setPolizaToDelete(null)}
            />
            <motion.div 
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="relative w-full max-w-md bg-white dark:bg-slate-900 rounded-[28px] p-6 sm:p-8 shadow-2xl z-10 border border-slate-100 dark:border-slate-800 text-center"
            >
              <div className="mx-auto w-14 h-14 rounded-2xl bg-rose-100 text-rose-600 flex items-center justify-center mb-4">
                <Trash2 size={26} />
              </div>
              <h3 className="text-lg font-extrabold text-slate-900 dark:text-white mb-1">¿Eliminar póliza de garantía?</h3>
              <p className="text-xs text-slate-500 mb-4">
                Se eliminará el registro de póliza/garantía del expediente del equipo.
              </p>
              <div className="bg-slate-50 dark:bg-slate-800/50 p-3 rounded-xl border border-slate-100 dark:border-slate-800 text-left text-xs text-slate-700 dark:text-slate-300 mb-6 space-y-1 font-mono">
                <p><strong>Póliza:</strong> {polizaToDelete.numeroPoliza}</p>
                {polizaToDelete.aseguradora && <p><strong>Aseguradora:</strong> {polizaToDelete.aseguradora}</p>}
              </div>
              <div className="flex gap-3">
                <button 
                  onClick={() => setPolizaToDelete(null)}
                  className="flex-1 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 font-bold text-xs hover:bg-slate-50 transition-colors"
                >
                  Cancelar
                </button>
                <button 
                  onClick={() => executeDeletePolizaHistory(polizaToDelete.id)}
                  className="flex-1 py-2.5 rounded-xl bg-rose-600 text-white font-bold text-xs hover:bg-rose-700 shadow-md shadow-rose-500/20 transition-all"
                >
                  Eliminar Póliza
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Modal para Importación Masiva de Excel */}
      <AnimatePresence>
        {isImportModalOpen && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm"
              onClick={() => { if (!isImporting) { setIsImportModalOpen(false); resetImportState(); } }}
            />
            
            <motion.div 
              initial={{ scale: 0.95, y: 15, opacity: 0 }}
              animate={{ scale: 1, y: 0, opacity: 1 }}
              exit={{ scale: 0.95, y: 15, opacity: 0 }}
              className="relative w-full max-w-4xl bg-white dark:bg-slate-900 rounded-3xl shadow-2xl border border-slate-100 dark:border-slate-800 overflow-hidden flex flex-col max-h-[90vh]"
            >
              <div className="flex items-center justify-between px-8 py-5 border-b border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/80">
                <div className="flex items-center gap-3">
                  <div className="p-2 bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400 rounded-xl">
                    <FileSpreadsheet size={20} />
                  </div>
                  <div>
                    <h3 className="text-lg font-bold text-slate-900 dark:text-white">Importación Masiva de Equipos</h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">Registra múltiples activos tecnológicos desde un archivo Excel de forma ágil.</p>
                  </div>
                </div>
                <button 
                  onClick={() => { if (!isImporting) { setIsImportModalOpen(false); resetImportState(); } }}
                  disabled={isImporting}
                  className="rounded-xl p-2 hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition-colors disabled:opacity-40 cursor-pointer"
                >
                  <X size={18} />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-8 space-y-6">
                {/* Alerta inicial */}
                {!importResult && (
                  <div className="rounded-2xl border border-blue-100 dark:border-blue-900/50 bg-blue-50/50 dark:bg-blue-950/40 p-4 flex gap-3 text-xs text-blue-800 dark:text-blue-200">
                    <Info className="text-blue-500 shrink-0 mt-0.5" size={16} />
                    <div>
                      <span className="font-extrabold block mb-1">Pautas para la importación y actualización masiva</span>
                      <p className="leading-relaxed">El importador asocia de forma dinámica los encabezados. Rellene de manera obligatoria las columnas: <span className="font-bold underline">Service Tag / Serie</span>, <span className="font-bold underline">Marca</span> y <span className="font-bold underline">Modelo</span>. Si un equipo ya existe en el inventario, el sistema verificará si hay datos nuevos (Póliza, Ubicación, Antivirus, Usuario, etc.) y actualizará el registro masivamente.</p>
                      <button
                        onClick={handleDescargarPlantilla}
                        className="mt-2.5 inline-flex items-center gap-1.5 font-bold text-blue-600 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300 cursor-pointer transition-colors underline"
                      >
                        Descargar Plantilla de Ejemplo (.xlsx)
                      </button>
                    </div>
                  </div>
                )}

                {/* Resultado de la importación */}
                {importResult && (
                  <div className="space-y-4">
                    <div className="p-6 rounded-2xl border bg-emerald-50 dark:bg-emerald-950/40 border-emerald-100 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200 flex flex-col md:flex-row items-center justify-between gap-4">
                      <div>
                        <h4 className="text-base font-bold mb-1">¡Proceso de Importación y Actualización Finalizado!</h4>
                        <p className="text-xs opacity-90 leading-relaxed">Se ha completado el procesamiento y la actualización masiva de los equipos descritos en el archivo.</p>
                      </div>
                      <div className="flex gap-3 shrink-0 flex-wrap">
                        <div className="bg-white dark:bg-slate-900 rounded-xl px-4 py-2 border border-emerald-200 dark:border-emerald-800 text-center shadow-sm">
                          <span className="block text-2xl font-black text-emerald-600 dark:text-emerald-400">{importResult.successCount}</span>
                          <span className="text-[10px] text-slate-500 dark:text-slate-400 uppercase tracking-widest font-extrabold">Creados</span>
                        </div>
                        <div className="bg-white dark:bg-slate-900 rounded-xl px-4 py-2 border border-blue-200 dark:border-blue-800 text-center shadow-sm">
                          <span className="block text-2xl font-black text-blue-600 dark:text-blue-400">{importResult.updatedCount || 0}</span>
                          <span className="text-[10px] text-slate-500 dark:text-slate-400 uppercase tracking-widest font-extrabold">Actualizados</span>
                        </div>
                        <div className="bg-white dark:bg-slate-900 rounded-xl px-4 py-2 border border-orange-200 dark:border-orange-800 text-center shadow-sm">
                          <span className="block text-2xl font-black text-orange-600 dark:text-orange-400">{importResult.failedCount}</span>
                          <span className="text-[10px] text-slate-500 dark:text-slate-400 uppercase tracking-widest font-extrabold">Sin Cambios / Alerta</span>
                        </div>
                      </div>
                    </div>

                    {importResult.errors.length > 0 && (
                      <div className="border border-slate-200 dark:border-slate-700 rounded-2xl overflow-hidden bg-slate-50 dark:bg-slate-800/60">
                        <div className="px-5 py-3 border-b border-slate-200 dark:border-slate-700 bg-slate-100/60 dark:bg-slate-800 flex items-center justify-between">
                          <span className="text-xs font-bold text-slate-700 dark:text-slate-200">Detalles de Registros Procesados ({importResult.errors.length})</span>
                          <span className="text-[10px] bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300 px-2.5 py-0.5 rounded-full font-bold">Bitácora</span>
                        </div>
                        <div className="p-4 max-h-[160px] overflow-y-auto font-mono text-[11px] text-slate-600 dark:text-slate-300 space-y-1.5 bg-white/50 dark:bg-slate-900/50">
                          {importResult.errors.map((err, idx) => (
                            <div key={idx} className="flex gap-2 items-start py-1 border-b border-slate-100 dark:border-slate-800 last:border-0">
                              <span className="text-blue-500 font-extrabold select-none shrink-0">ℹ</span>
                              <p className="leading-relaxed">{err}</p>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* File picker */}
                {!importResult && importPreviewData.length === 0 && (
                  <div className="border-2 border-dashed border-slate-200 dark:border-slate-700 hover:border-emerald-400 dark:hover:border-emerald-500 bg-slate-50 dark:bg-slate-800/40 hover:bg-emerald-50/25 dark:hover:bg-emerald-950/20 rounded-2xl p-10 text-center transition-all group flex flex-col items-center justify-center relative">
                    <input 
                      type="file" 
                      accept=".xlsx, .xls, .csv" 
                      ref={importFileRef}
                      onChange={handleSelectImportFile}
                      className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                    />
                    <div className="h-14 w-14 bg-white dark:bg-slate-800 shadow-sm border border-slate-150 dark:border-slate-700 rounded-2xl flex items-center justify-center text-slate-400 group-hover:text-emerald-500 group-hover:scale-110 group-hover:shadow-lg group-hover:shadow-emerald-500/5 transition-all duration-300 mb-4">
                      <Upload size={24} />
                    </div>
                    <span className="font-extrabold text-sm text-slate-800 dark:text-white">Seleccionar o soltar archivo Excel (.xlsx, .csv)</span>
                    <span className="text-xs text-slate-500 dark:text-slate-400 mt-1.5">Carga una hoja de cálculo con el listado de nuevos dispositivos de hardware.</span>
                  </div>
                )}

                {/* Previsualización tabla de registros */}
                {!importResult && importPreviewData.length > 0 && (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between bg-slate-100 dark:bg-slate-800 rounded-xl px-4 py-2.5">
                      <div className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300 font-bold">
                        <span>Registros identificados en archivo:</span>
                        <span className="bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 px-2 py-0.5 rounded-md font-black">{importPreviewData.length}</span>
                      </div>
                      <button 
                        onClick={resetImportState}
                        className="text-xs text-slate-500 dark:text-slate-400 hover:text-red-650 font-bold hover:underline cursor-pointer"
                      >
                        Cambiar Archivo
                      </button>
                    </div>

                    <div className="border border-slate-200 dark:border-slate-700 rounded-2xl overflow-hidden max-h-[300px] overflow-y-auto bg-white dark:bg-slate-900 shadow-sm">
                      <table className="w-full text-left text-xs border-collapse">
                        <thead className="bg-slate-50 dark:bg-slate-800 text-slate-500 dark:text-slate-400 uppercase text-[10px] tracking-wider font-extrabold border-b border-slate-100 dark:border-slate-700 sticky top-0 z-10">
                          <tr>
                            <th className="px-4 py-3">Service Tag *</th>
                            <th className="px-4 py-3">Marca / Modelo *</th>
                            <th className="px-4 py-3">RAM / Disco</th>
                            <th className="px-4 py-3">Asignado a</th>
                            <th className="px-4 py-3">Estado Inicial</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                          {importPreviewData.map((row, idx) => {
                            const hasRequired = (row.serviceTag || row.numeroSerie) && row.marca && row.modelo;
                            const isDuplicated = hasRequired && equipos.some(e => {
                              const sTagRow = (row.serviceTag || row.numeroSerie || '').trim().toLowerCase();
                              if (!sTagRow) return false;
                              return e.serviceTag?.toLowerCase() === sTagRow || e.numeroSerie?.toLowerCase() === sTagRow;
                            });
                            
                            return (
                              <tr key={idx} className={cn(
                                "hover:bg-slate-50/80 dark:hover:bg-slate-800/80 transition-colors",
                                !hasRequired ? "bg-red-50/20" : isDuplicated ? "bg-orange-50/20" : ""
                              )}>
                                <td className="px-4 py-3 font-semibold font-mono text-slate-700 dark:text-slate-200">
                                  {row.serviceTag || row.numeroSerie || <span className="text-red-500 italic">No especificado</span>}
                                </td>
                                <td className="px-4 py-3">
                                  <div className="font-bold text-slate-900 dark:text-white">{row.marca && row.marca !== 'undefined' ? row.marca : <span className="text-red-500 italic">Sin marca</span>}</div>
                                  <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">{row.modelo && row.modelo !== 'undefined' ? row.modelo : <span className="text-red-500 italic">Sin modelo</span>}</div>
                                </td>
                                <td className="px-4 py-3 text-slate-605 dark:text-slate-300">
                                  <span>{row.ram || '8 GB'} RAM</span>
                                  {row.capacidadAlmacenamiento && (
                                    <span className="block text-[10px] text-slate-400 mt-0.5">{row.capacidadAlmacenamiento} {row.tipoAlmacenamiento}</span>
                                  )}
                                </td>
                                <td className="px-4 py-3 text-slate-600 dark:text-slate-300 font-medium">
                                  {row.usuarioAsignadoNombre ? (
                                    <div className="flex items-center gap-1">
                                      <User size={12} className="text-slate-400 animate-pulse" />
                                      <span className="truncate max-w-[120px] font-semibold">{row.usuarioAsignadoNombre}</span>
                                    </div>
                                  ) : (
                                    <span className="text-slate-400 italic font-mono text-[11px]">Disponible</span>
                                  )}
                                </td>
                                <td className="px-4 py-3">
                                  <div className="flex flex-col gap-1 items-start">
                                    {!hasRequired ? (
                                      <span className="px-2 py-0.5 text-[9px] font-black uppercase tracking-wider rounded-md bg-red-100 text-red-700">Incompleto</span>
                                    ) : isDuplicated ? (
                                      <span className="px-2 py-0.5 text-[9px] font-black uppercase tracking-wider rounded-md bg-blue-100 text-blue-700">Actualizar (Duplicado)</span>
                                    ) : (
                                      <span className="px-2 py-0.5 text-[9px] font-black uppercase tracking-wider rounded-md bg-emerald-100 text-emerald-700">Listo</span>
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
                )}
              </div>

              <div className="px-8 py-5 border-t border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/80 flex items-center justify-between">
                <div>
                  {!importResult && importPreviewData.length > 0 && (
                    <span className="text-xs text-slate-500 dark:text-slate-400 font-bold">
                      Se registrarán los equipos nuevos y se actualizarán los existentes que contengan datos diferentes.
                    </span>
                  )}
                </div>

                <div className="flex gap-3 animate-none">
                  <button
                    type="button"
                    disabled={isImporting}
                    onClick={() => {
                      setIsImportModalOpen(false);
                      resetImportState();
                    }}
                    className="px-5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 font-bold text-xs hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors disabled:opacity-40 cursor-pointer"
                  >
                    {importResult ? 'Cerrar' : 'Cancelar'}
                  </button>

                  {!importResult && importPreviewData.length > 0 && (
                    <button
                      type="button"
                      disabled={isImporting || !importPreviewData.some(r => (r.serviceTag || r.numeroSerie) && r.marca && r.modelo)}
                      onClick={handleImportarExcel}
                      className="px-5 py-2.5 rounded-xl bg-emerald-600 text-white font-bold text-xs hover:bg-emerald-700 transition-all flex items-center gap-1.5 shadow-lg shadow-emerald-500/15 cursor-pointer"
                    >
                      {isImporting ? (
                        <>
                          <Loader2 className="animate-spin" size={14} />
                          <span>Guardando en Firebase...</span>
                        </>
                      ) : (
                        <>
                          <Check size={14} className="text-emerald-100" />
                          <span>Registrar Equipos</span>
                        </>
                      )}
                    </button>
                  )}
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Modal / Sidebar for adding/editing */}
      <AnimatePresence>
        {isModalOpen && (
          <div className="fixed inset-0 z-[100] flex items-center justify-end">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0 bg-gray-900/60 backdrop-blur-sm"
              onClick={() => setIsModalOpen(false)}
            />
            <motion.div 
              initial={{ x: '100%' }}
              animate={{ x: 0 }}
              exit={{ x: '100%' }}
              transition={{ type: 'spring', damping: 25, stiffness: 200 }}
              className="relative h-full w-full max-w-xl bg-white dark:bg-slate-900 shadow-2xl overflow-y-auto font-sans"
            >
              <div className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 px-8 py-6">
                <h3 className="text-xl font-bold text-slate-900 dark:text-white">
                  {editingEquipo ? 'Actualizar Hardware' : 'Registrar Nuevo Hardware'}
                </h3>
                <button onClick={() => setIsModalOpen(false)} className="rounded-lg p-2 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400 dark:text-slate-300">
                  <X size={24} />
                </button>
              </div>

              <form onSubmit={handleSubmit} className="p-8 space-y-10 pb-32">
                {/* AI Helper Section */}
                <div className="rounded-2xl bg-slate-900 p-6 text-white shadow-xl shadow-slate-900/10">
                  <div className="flex items-center gap-3 mb-4">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-600">
                      <Sparkles size={18} />
                    </div>
                    <div>
                      <h4 className="font-bold text-sm tracking-tight uppercase italic">Autocompletado IA</h4>
                      <p className="text-[10px] text-slate-400 font-medium font-sans">Gemini 2.0 Flash</p>
                    </div>
                  </div>
                  <p className="text-xs text-slate-300 mb-6 leading-relaxed">
                    Ingresa el Service Tag o Serie y la IA identificará automáticamente las especificaciones técnicas del equipo.
                  </p>
                  <div className="flex gap-2">
                    <input 
                      type="text" 
                      placeholder="Service Tag / Serie"
                      className="flex-1 rounded-xl border-none bg-slate-800 px-4 py-2 text-sm text-white placeholder-slate-500 focus:bg-slate-700 focus:outline-none focus:ring-1 focus:ring-blue-500"
                      value={formData.serviceTag || formData.numeroSerie || ''}
                      onChange={(e) => setFormData(prev => ({ ...prev, serviceTag: e.target.value, numeroSerie: e.target.value }))}
                    />
                    <button 
                      type="button"
                      disabled={aiLoading}
                      onClick={handleAiIdentify}
                      className="flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-sm font-bold text-white hover:bg-blue-700 transition-colors disabled:opacity-50"
                    >
                      {aiLoading ? <Loader2 size={16} className="animate-spin" /> : 'Llenar'}
                    </button>
                  </div>
                </div>

                {/* Sección: Información Básica */}
                <div className="space-y-6">
                  <h5 className="flex items-center gap-2 font-bold text-slate-900 dark:text-white border-l-4 border-blue-600 pl-3">
                    <Package size={16} className="text-blue-600 dark:text-blue-400" />
                    Información General
                  </h5>
                  <div className="grid gap-6 sm:grid-cols-2">
                    <div className="col-span-full">
                       <label className="mb-2 block text-[10px] font-bold uppercase tracking-widest text-slate-500 dark:text-slate-400">Nombre del equipo / Hostname</label>
                       <input 
                         type="text"
                         placeholder="Ej: LAPTOP-ADMIN, DESKTOP-DIS-02"
                         value={formData.nombreEquipo || ''}
                         onChange={(e) => setFormData({ ...formData, nombreEquipo: e.target.value })}
                         className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-4 py-3 text-sm text-slate-900 dark:text-white focus:border-blue-600 focus:bg-white dark:focus:bg-slate-800 focus:outline-none transition-all"
                       />
                    </div>
                    <div className="col-span-full">
                       <label className="mb-2 block text-[10px] font-bold uppercase tracking-widest text-slate-500 dark:text-slate-400">Service Tag / Nº de Serie *</label>
                       <input 
                         type="text" required
                         placeholder="Ej: PF5GS5BNs"
                         value={formData.serviceTag || formData.numeroSerie}
                         onChange={(e) => setFormData({ ...formData, serviceTag: e.target.value.toUpperCase(), numeroSerie: e.target.value.toUpperCase() })}
                         className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-4 py-3 text-sm text-slate-900 dark:text-white focus:border-blue-600 focus:bg-white dark:focus:bg-slate-800 focus:outline-none transition-all font-mono"
                       />
                    </div>
                    <div>
                      <label className="mb-2 block text-[10px] font-bold uppercase tracking-widest text-slate-500 dark:text-slate-400">Marca *</label>
                      <input 
                        type="text" required
                        value={formData.marca}
                        onChange={(e) => setFormData({ ...formData, marca: e.target.value })}
                        className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-4 py-3 text-sm text-slate-900 dark:text-white focus:border-blue-600 focus:bg-white dark:focus:bg-slate-800 focus:outline-none transition-all"
                      />
                    </div>
                    <div>
                      <label className="mb-2 block text-[10px] font-bold uppercase tracking-widest text-slate-500 dark:text-slate-400">Modelo *</label>
                      <input 
                        type="text" required
                        value={formData.modelo}
                        onChange={(e) => setFormData({ ...formData, modelo: e.target.value })}
                        className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-4 py-3 text-sm text-slate-900 dark:text-white focus:border-blue-600 focus:bg-white dark:focus:bg-slate-800 focus:outline-none transition-all"
                      />
                    </div>
                    <div>
                      <label className="mb-2 block text-[10px] font-bold uppercase tracking-widest text-slate-500 dark:text-slate-400">Tamaño de Pantalla</label>
                      <input 
                        type="text"
                        placeholder="Ej: 14 pulgadas"
                        value={formData.tamanoPantalla}
                        onChange={(e) => setFormData({ ...formData, tamanoPantalla: e.target.value })}
                        className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-4 py-3 text-sm text-slate-900 dark:text-white focus:border-blue-600 focus:bg-white dark:focus:bg-slate-800 focus:outline-none transition-all"
                      />
                    </div>
                    <div className="col-span-full">
                      <label className="mb-2 block text-[10px] font-bold uppercase tracking-widest text-slate-500 dark:text-slate-400">Sistema Operativo</label>
                      <input 
                        type="text"
                        placeholder="Ej: Windows 11 Pro"
                        value={formData.sistemaOperativo}
                        onChange={(e) => setFormData({ ...formData, sistemaOperativo: e.target.value })}
                        className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-4 py-3 text-sm text-slate-900 dark:text-white focus:border-blue-600 focus:bg-white dark:focus:bg-slate-800 focus:outline-none transition-all"
                      />
                    </div>
                    <div>
                      <label className="mb-2 block text-[10px] font-bold uppercase tracking-widest text-slate-500 dark:text-slate-400">Estado Inventario</label>
                      <select 
                        required
                        value={formData.estado}
                        onChange={(e) => {
                          const newStatus = e.target.value as EquipmentStatus;
                          setFormData(prev => ({
                            ...prev,
                            estado: newStatus,
                            estaAsignado: newStatus === 'En uso' ? true : (newStatus === 'Disponible' ? false : prev.estaAsignado)
                          }));
                        }}
                        className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-4 py-3 text-sm text-slate-900 dark:text-white focus:border-blue-600 focus:bg-white dark:focus:bg-slate-800 focus:outline-none transition-all font-sans font-medium"
                      >
                        <option value="Disponible">Disponible</option>
                        <option value="En uso">En uso</option>
                        <option value="En reparación">En reparación</option>
                        <option value="Dado de baja">Dado de baja</option>
                      </select>
                    </div>
                    <div>
                      <label className="mb-2 block text-[10px] font-bold uppercase tracking-widest text-slate-500 dark:text-slate-400">Operatividad</label>
                      <select 
                        value={formData.operatividad}
                        onChange={(e) => setFormData({ ...formData, operatividad: e.target.value as any })}
                        className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-4 py-3 text-sm text-slate-900 dark:text-white focus:border-blue-600 focus:bg-white dark:focus:bg-slate-800 focus:outline-none transition-all"
                      >
                        <option value="Operativo">Operativo</option>
                        <option value="No Operativo">No Operativo</option>
                      </select>
                    </div>
                  </div>
                </div>

                {/* Sección: Hardware */}
                <div className="space-y-6 pt-6 border-t border-slate-100 dark:border-slate-800">
                  <h5 className="flex items-center gap-2 font-bold text-slate-900 dark:text-white border-l-4 border-blue-600 pl-3">
                    <Cpu size={16} className="text-blue-600 dark:text-blue-400" />
                    Especificaciones Técnicas
                  </h5>
                  <div className="grid gap-6 sm:grid-cols-3">
                    <div>
                      <label className="mb-2 block text-[10px] font-bold uppercase tracking-widest text-slate-500 dark:text-slate-400">Procesador</label>
                      <input 
                        type="text"
                        placeholder="Ej: Intel Core i7 12va Gen"
                        value={formData.procesador}
                        onChange={(e) => setFormData({ ...formData, procesador: e.target.value })}
                        className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-4 py-3 text-sm text-slate-900 dark:text-white focus:border-blue-600 focus:bg-white dark:focus:bg-slate-800 focus:outline-none transition-all"
                      />
                    </div>
                    <div>
                      <label className="mb-2 block text-[10px] font-bold uppercase tracking-widest text-slate-500 dark:text-slate-400">Memoria RAM</label>
                      <input 
                        type="text"
                        placeholder="Ej: 16 GB DDR5"
                        value={formData.ram}
                        onChange={(e) => setFormData({ ...formData, ram: e.target.value })}
                        className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-4 py-3 text-sm text-slate-900 dark:text-white focus:border-blue-600 focus:bg-white dark:focus:bg-slate-800 focus:outline-none transition-all"
                      />
                    </div>
                    <div>
                      <label className="mb-2 block text-[10px] font-bold uppercase tracking-widest text-slate-500 dark:text-slate-400">Almacenamiento</label>
                      <input 
                        type="text"
                        placeholder="Ej: 512 GB SSD NVMe"
                        value={formData.capacidadAlmacenamiento}
                        onChange={(e) => setFormData({ ...formData, capacidadAlmacenamiento: e.target.value })}
                        className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-4 py-3 text-sm text-slate-900 dark:text-white focus:border-blue-600 focus:bg-white dark:focus:bg-slate-800 focus:outline-none transition-all"
                      />
                    </div>
                  </div>
                </div>

                {/* Sección: Garantía Técnica */}
                <div className="space-y-6 pt-6 border-t border-slate-100">
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <h5 className="flex items-center gap-2 font-bold text-slate-900 dark:text-white border-l-4 border-emerald-600 pl-3">
                      <ShieldCheck size={16} className="text-emerald-600 dark:text-emerald-400" />
                      Garantía (Hardware / Soporte)
                    </h5>
                  </div>

                  {/* Checkbox de Vigencia de Garantía */}
                  <div className="flex items-center justify-between flex-wrap gap-3 bg-emerald-50/70 dark:bg-emerald-950/40 border border-emerald-200/70 dark:border-emerald-800 p-3.5 rounded-xl">
                    <label htmlFor="tieneGarantia" className="flex items-center gap-3 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        id="tieneGarantia"
                        checked={formData.tieneGarantia ?? false}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          setFormData(prev => ({
                            ...prev,
                            tieneGarantia: checked,
                            ...(checked ? {} : {
                              fechaInicioGarantia: '',
                              fechaVencimientoGarantia: '',
                              tipoGarantia: '',
                              proveedorGarantia: ''
                            })
                          }));
                        }}
                        className="h-4 w-4 rounded border-slate-300 dark:border-slate-700 text-emerald-600 focus:ring-emerald-500 cursor-pointer"
                      />
                      <div>
                        <span className="text-sm font-bold text-slate-800 dark:text-white block">¿Este equipo cuenta con Garantía técnica vigente?</span>
                        <span className="text-[11px] text-slate-500 dark:text-slate-400">Habilita el seguimiento de soporte de fabricante y alertas de vencimiento de garantía.</span>
                      </div>
                    </label>
                    <span className={cn(
                      "text-[10px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-full font-mono",
                      formData.tieneGarantia ? "bg-emerald-100 dark:bg-emerald-900/60 text-emerald-800 dark:text-emerald-300" : "bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300"
                    )}>
                      {formData.tieneGarantia ? "Con Vigencia" : "Sin Vigencia"}
                    </span>
                  </div>

                  {formData.tieneGarantia ? (
                    <div className="grid gap-6 sm:grid-cols-2 animate-fade-in bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-700/60 p-5 rounded-2xl">
                      <div>
                        <label className="mb-2 block text-[10px] font-bold uppercase tracking-widest text-slate-500 dark:text-slate-400">Proveedor de Soporte</label>
                        <input 
                          type="text" placeholder="Ej: Lenovo Premier Support / Dell ProSupport"
                          value={formData.proveedorGarantia || ''}
                          onChange={(e) => setFormData({ ...formData, proveedorGarantia: e.target.value })}
                          className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-4 py-3 text-sm text-slate-900 dark:text-white focus:border-emerald-600 focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="mb-2 block text-[10px] font-bold uppercase tracking-widest text-slate-500 dark:text-slate-400">Tipo de Cobertura</label>
                        <input 
                          type="text" placeholder="Ej: En sitio 3 años / NBD"
                          value={formData.tipoGarantia || ''}
                          onChange={(e) => setFormData({ ...formData, tipoGarantia: e.target.value })}
                          className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-4 py-3 text-sm text-slate-900 dark:text-white focus:border-emerald-600 focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="mb-2 block text-[10px] font-bold uppercase tracking-widest text-slate-500 dark:text-slate-400">Fecha Inicio Garantía</label>
                        <input 
                          type="date"
                          value={formData.fechaInicioGarantia || ''}
                          onChange={(e) => setFormData({ ...formData, fechaInicioGarantia: e.target.value })}
                          className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-4 py-3 text-sm text-slate-900 dark:text-white focus:border-emerald-600 focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="mb-2 block text-[10px] font-bold uppercase tracking-widest text-slate-500 dark:text-slate-400">Vencimiento Garantía *</label>
                        <input 
                          type="date"
                          required={formData.tieneGarantia}
                          value={formData.fechaVencimientoGarantia || ''}
                          onChange={(e) => setFormData({ ...formData, fechaVencimientoGarantia: e.target.value })}
                          className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-4 py-3 text-sm text-slate-900 dark:text-white focus:border-emerald-600 focus:outline-none"
                        />
                      </div>
                    </div>
                  ) : (
                    <div className="p-3.5 bg-slate-50 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-700 rounded-xl text-xs text-slate-500 dark:text-slate-400 flex items-center gap-2.5">
                      <ShieldCheck size={16} className="text-slate-400 shrink-0" />
                      <span>Equipo registrado sin garantía técnica vigente. No generará avisos ni recordatorios de expiración de soporte.</span>
                    </div>
                  )}
                </div>

                {/* Sección: Póliza de Seguro */}
                <div className="space-y-6 pt-6 border-t border-slate-100 dark:border-slate-800">
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <h5 className="flex items-center gap-2 font-bold text-slate-900 dark:text-white border-l-4 border-blue-600 pl-3">
                      <ShieldAlert size={16} className="text-blue-600 dark:text-blue-400" />
                      Póliza de Seguro (Robo / Siniestro)
                    </h5>
                  </div>

                  {/* Checkbox de Vigencia de Póliza */}
                  <div className="flex items-center justify-between flex-wrap gap-3 bg-blue-50/70 dark:bg-blue-950/40 border border-blue-200/70 dark:border-blue-800 p-3.5 rounded-xl">
                    <label htmlFor="tienePolizaSeguro" className="flex items-center gap-3 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        id="tienePolizaSeguro"
                        checked={formData.tienePolizaSeguro ?? false}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          setFormData(prev => ({
                            ...prev,
                            tienePolizaSeguro: checked,
                            ...(checked ? {
                              numeroPoliza: prev.numeroPoliza || 'ENA910900700',
                              aseguradora: prev.aseguradora || 'Axa Seguros',
                              vigenciaPolizaInicio: prev.vigenciaPolizaInicio || '2026-05-01',
                              vigenciaPolizaFin: prev.vigenciaPolizaFin || '2027-05-01',
                            } : {
                              numeroPoliza: '',
                              aseguradora: '',
                              vigenciaPolizaInicio: '',
                              vigenciaPolizaFin: '',
                            })
                          }));
                        }}
                        className="h-4 w-4 rounded border-slate-300 dark:border-slate-700 text-blue-600 focus:ring-blue-500 cursor-pointer"
                      />
                      <div>
                        <span className="text-sm font-bold text-slate-800 dark:text-white block">¿Este equipo cuenta con Póliza de Seguro vigente?</span>
                        <span className="text-[11px] text-slate-500 dark:text-slate-400">Cobertura activa contra siniestros, extravío o daños materiales.</span>
                      </div>
                    </label>
                    <span className={cn(
                      "text-[10px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-full font-mono",
                      formData.tienePolizaSeguro ? "bg-blue-100 dark:bg-blue-900/60 text-blue-800 dark:text-blue-300" : "bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300"
                    )}>
                      {formData.tienePolizaSeguro ? "Con Vigencia" : "Sin Póliza"}
                    </span>
                  </div>

                  {formData.tienePolizaSeguro ? (
                    <div className="grid gap-6 sm:grid-cols-2 animate-fade-in bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-700/60 p-5 rounded-2xl">
                      <div>
                        <label className="mb-2 block text-[10px] font-bold uppercase tracking-widest text-slate-500 dark:text-slate-400">Aseguradora</label>
                        <input 
                          type="text" placeholder="Ej: AXA Seguros / GNP"
                          value={formData.aseguradora || ''}
                          onChange={(e) => setFormData({ ...formData, aseguradora: e.target.value })}
                          className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-4 py-3 text-sm text-slate-900 dark:text-white focus:border-blue-600 focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="mb-2 block text-[10px] font-bold uppercase tracking-widest text-slate-500 dark:text-slate-400">Número de Póliza</label>
                        <input 
                          type="text" placeholder="Número de certificado"
                          value={formData.numeroPoliza || ''}
                          onChange={(e) => setFormData({ ...formData, numeroPoliza: e.target.value })}
                          className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-4 py-3 text-sm text-slate-900 dark:text-white focus:border-blue-600 focus:outline-none font-mono"
                        />
                      </div>
                      <div>
                        <label className="mb-2 block text-[10px] font-bold uppercase tracking-widest text-slate-500 dark:text-slate-400">Vigencia Desde</label>
                        <input 
                          type="date"
                          value={formData.vigenciaPolizaInicio || ''}
                          onChange={(e) => setFormData({ ...formData, vigenciaPolizaInicio: e.target.value })}
                          className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-4 py-3 text-sm text-slate-900 dark:text-white focus:border-blue-600 focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="mb-2 block text-[10px] font-bold uppercase tracking-widest text-slate-500 dark:text-slate-400">Vigencia Hasta *</label>
                        <input 
                          type="date"
                          required={formData.tienePolizaSeguro}
                          value={formData.vigenciaPolizaFin || ''}
                          onChange={(e) => setFormData({ ...formData, vigenciaPolizaFin: e.target.value })}
                          className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-4 py-3 text-sm text-slate-900 dark:text-white focus:border-blue-600 focus:outline-none"
                        />
                      </div>
                    </div>
                  ) : (
                    <div className="p-3.5 bg-slate-50 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-700 rounded-xl text-xs text-slate-500 dark:text-slate-400 flex items-center gap-2.5">
                      <ShieldAlert size={16} className="text-slate-400 shrink-0" />
                      <span>Equipo sin póliza de seguro asignada. No generará alertas de vencimiento de cobertura.</span>
                    </div>
                  )}
                </div>

                {/* Sección: Protección de Antivirus */}
                <div className="space-y-6 pt-6 border-t border-slate-100">
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <h5 className="flex items-center gap-2 font-bold text-slate-900 dark:text-white border-l-4 border-teal-600 pl-3">
                      <ShieldCheck size={16} className="text-teal-600 dark:text-teal-400" />
                      Protección de Antivirus
                    </h5>
                  </div>

                  {/* Checkbox de Cuenta con Antivirus */}
                  <div className="flex items-center justify-between flex-wrap gap-3 bg-teal-50/70 dark:bg-teal-950/40 border border-teal-200/70 dark:border-teal-800 p-3.5 rounded-xl">
                    <label htmlFor="tieneAntivirus" className="flex items-center gap-3 cursor-pointer select-none">
                      <input 
                        type="checkbox"
                        id="tieneAntivirus"
                        checked={formData.tieneAntivirus || false}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          setFormData(prev => ({
                            ...prev,
                            tieneAntivirus: checked,
                            antivirusTieneVigencia: checked ? (prev.antivirusTieneVigencia ?? true) : false,
                            ...(checked ? {
                              antivirusMarca: prev.antivirusMarca || 'Trend Micro',
                              antivirusAplicativo: prev.antivirusAplicativo || 'Apex One Security Agent',
                              antivirusVigencia: prev.antivirusVigencia || '2026-11-19'
                            } : {
                              antivirusMarca: '',
                              antivirusAplicativo: '',
                              antivirusVigencia: ''
                            })
                          }));
                        }}
                        className="h-4 w-4 rounded border-slate-300 dark:border-slate-700 text-teal-600 focus:ring-teal-500 cursor-pointer"
                      />
                      <div>
                        <span className="text-sm font-bold text-slate-800 dark:text-white block">¿Este equipo cuenta con protección de Antivirus?</span>
                        <span className="text-[11px] text-slate-500 dark:text-slate-400">Agente de seguridad de endpoints y protección activa frente a amenazas.</span>
                      </div>
                    </label>
                    <span className={cn(
                      "text-[10px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-full font-mono",
                      formData.tieneAntivirus ? "bg-teal-100 dark:bg-teal-900/60 text-teal-800 dark:text-teal-300" : "bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300"
                    )}>
                      {formData.tieneAntivirus ? "Protegido" : "Sin Antivirus"}
                    </span>
                  </div>

                  {formData.tieneAntivirus ? (
                    <div className="space-y-4 bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-700/60 p-5 rounded-2xl animate-fade-in">
                      <div className="grid gap-6 sm:grid-cols-2">
                        <div>
                          <label className="mb-2 block text-[10px] font-bold uppercase tracking-widest text-slate-500 dark:text-slate-400">Marca / Distribuidor *</label>
                          <input 
                            type="text" 
                            required={formData.tieneAntivirus}
                            placeholder="Ej: ESET, Kaspersky, Sophos, Trend Micro"
                            value={formData.antivirusMarca || ''}
                            onChange={(e) => setFormData({ ...formData, antivirusMarca: e.target.value })}
                            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-4 py-3 text-sm text-slate-900 dark:text-white focus:border-teal-600 focus:outline-none"
                          />
                        </div>
                        <div>
                          <label className="mb-2 block text-[10px] font-bold uppercase tracking-widest text-slate-500 dark:text-slate-400">Aplicativo / Software *</label>
                          <input 
                            type="text" 
                            required={formData.tieneAntivirus}
                            placeholder="Ej: Endpoint Security, Apex One"
                            value={formData.antivirusAplicativo || ''}
                            onChange={(e) => setFormData({ ...formData, antivirusAplicativo: e.target.value })}
                            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-4 py-3 text-sm text-slate-900 dark:text-white focus:border-teal-600 focus:outline-none"
                          />
                        </div>
                      </div>

                      {/* Sub-check de Vigencia de Antivirus */}
                      <div className="pt-3 border-t border-slate-200/60 dark:border-slate-700">
                        <div className="flex items-center justify-between flex-wrap gap-3 mb-3">
                          <label htmlFor="antivirusTieneVigencia" className="flex items-center gap-2 cursor-pointer select-none">
                            <input 
                              type="checkbox"
                              id="antivirusTieneVigencia"
                              checked={formData.antivirusTieneVigencia ?? Boolean(formData.antivirusVigencia)}
                              onChange={(e) => {
                                const checked = e.target.checked;
                                setFormData(prev => ({
                                  ...prev,
                                  antivirusTieneVigencia: checked,
                                  antivirusVigencia: checked ? (prev.antivirusVigencia || '2026-11-19') : ''
                                }));
                              }}
                              className="h-4 w-4 rounded border-slate-300 dark:border-slate-700 text-teal-600 focus:ring-teal-500 cursor-pointer"
                            />
                            <span className="text-xs font-bold text-slate-700 dark:text-slate-200">¿La licencia de Antivirus tiene vigencia / fecha límite?</span>
                          </label>
                          <span className="text-[10px] font-bold text-slate-600 dark:text-slate-300 bg-white dark:bg-slate-800 px-2 py-0.5 rounded border border-slate-200 dark:border-slate-700 font-mono">
                            {(formData.antivirusTieneVigencia ?? Boolean(formData.antivirusVigencia)) ? "Con Vigencia" : "Licencia Permanente / Sin Vencimiento"}
                          </span>
                        </div>

                        {(formData.antivirusTieneVigencia ?? Boolean(formData.antivirusVigencia)) ? (
                          <div className="max-w-xs animate-fade-in">
                            <label className="mb-2 block text-[10px] font-bold uppercase tracking-widest text-slate-500 dark:text-slate-400">Vigencia de Licencia (Expiración) *</label>
                            <input 
                              type="date"
                              required={formData.tieneAntivirus && (formData.antivirusTieneVigencia ?? Boolean(formData.antivirusVigencia))}
                              value={formData.antivirusVigencia || ''}
                              onChange={(e) => setFormData({ ...formData, antivirusVigencia: e.target.value })}
                              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-4 py-3 text-sm text-slate-900 dark:text-white focus:border-teal-600 focus:outline-none"
                            />
                          </div>
                        ) : (
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 italic">La licencia se considera activa sin caducidad; no generará alertas de renovación periódica.</p>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className="p-3.5 bg-slate-50 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-700 rounded-xl text-xs text-slate-500 dark:text-slate-400 flex items-center gap-2.5">
                      <ShieldCheck size={16} className="text-slate-400 shrink-0" />
                      <span>Equipo sin antivirus registrado.</span>
                    </div>
                  )}
                </div>

                {/* Sección: Adquisición */}
                <div className="space-y-6 pt-6 border-t border-slate-100 dark:border-slate-800">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h5 className="flex items-center gap-2 font-bold text-slate-900 dark:text-white border-l-4 border-amber-600 pl-3">
                      <CreditCard size={16} className="text-amber-600 dark:text-amber-400" />
                      Detalles de Adquisición
                    </h5>
                    <div>
                      {(formData.urlFactura || pendingFacturaFile) ? (
                        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                          <CheckCircle2 size={13} /> Facturación Completada
                        </span>
                      ) : (formData.numeroFactura || formData.fechaFactura || formData.proveedor || formData.costo) ? (
                        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
                          <AlertCircle size={13} /> Facturación Incompleta (Falta copia PDF)
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                          Pendiente de Facturación
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Aviso informativo de estado de Facturación */}
                  {!(formData.urlFactura || pendingFacturaFile) ? (
                    <div className="flex items-start gap-3 rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50/80 dark:bg-amber-950/40 p-3.5 text-xs text-amber-900 dark:text-amber-200">
                      <AlertCircle size={16} className="text-amber-600 shrink-0 mt-0.5" />
                      <div>
                        <p className="font-bold mb-0.5">Estatus de Facturación:</p>
                        <p className="leading-relaxed">
                          Puedes llenar libremente todos los datos de facturación (Fecha de Compra, No. Factura, Fecha Factura, Proveedor y Monto del Equipo), pero <strong>este dato no se completa hasta que subas la copia de la factura que se adjunta en este paso</strong>.
                        </p>
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-center gap-2.5 rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/80 dark:bg-emerald-950/40 p-3 text-xs font-medium text-emerald-900 dark:text-emerald-200">
                      <CheckCircle2 size={16} className="text-emerald-600 shrink-0" />
                      <span><strong>Facturación Completada:</strong> Se ha adjuntado la copia de la factura en PDF. Todos los datos de facturación han quedado validados y completos.</span>
                    </div>
                  )}

                  <div className="grid gap-6 sm:grid-cols-2">
                    <div>
                      <label className="mb-2 block text-[10px] font-bold uppercase tracking-widest text-slate-500 dark:text-slate-400">Fecha de Compra</label>
                      <input 
                        type="date"
                        value={formData.fechaCompra || ''}
                        onChange={(e) => {
                          const val = e.target.value;
                          setFormData(prev => ({
                            ...prev,
                            fechaCompra: val,
                            // If fechaFactura is empty, sync fechaFactura too
                            fechaFactura: prev.fechaFactura || val
                          }));
                        }}
                        className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-4 py-3 text-sm text-slate-900 dark:text-white focus:border-blue-600 focus:bg-white dark:focus:bg-slate-800 font-sans"
                      />
                    </div>
                    <div>
                      <label className="mb-2 block text-[10px] font-bold uppercase tracking-widest text-slate-500 dark:text-slate-400">No. Factura</label>
                      <input 
                        type="text"
                        value={formData.numeroFactura}
                        onChange={(e) => setFormData({ ...formData, numeroFactura: e.target.value })}
                        className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-4 py-3 text-sm text-slate-900 dark:text-white focus:border-blue-600 focus:bg-white dark:focus:bg-slate-800"
                      />
                    </div>
                    <div>
                      <label className="mb-2 block text-[10px] font-bold uppercase tracking-widest text-slate-500 dark:text-slate-400">Fecha Factura</label>
                      <input 
                        type="date"
                        value={formData.fechaFactura || ''}
                        onChange={(e) => {
                          const val = e.target.value;
                          setFormData(prev => ({
                            ...prev,
                            fechaFactura: val,
                            // If fechaCompra is empty, sync fechaCompra too
                            fechaCompra: prev.fechaCompra || val
                          }));
                        }}
                        className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-4 py-3 text-sm text-slate-900 dark:text-white focus:border-blue-600 focus:bg-white dark:focus:bg-slate-800"
                      />
                    </div>
                    <div>
                      <label className="mb-2 block text-[10px] font-bold uppercase tracking-widest text-slate-500 dark:text-slate-400">Proveedor</label>
                      <input 
                        type="text" placeholder="Ej: Dell México"
                        value={formData.proveedor}
                        onChange={(e) => setFormData({ ...formData, proveedor: e.target.value })}
                        className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-4 py-3 text-sm text-slate-900 dark:text-white focus:border-blue-600 focus:bg-white dark:focus:bg-slate-800"
                      />
                    </div>
                    <div>
                      <label className="mb-2 block text-[10px] font-bold uppercase tracking-widest text-slate-500 dark:text-slate-400">Monto del Equipo ($ MXN - Pesos Mexicanos)</label>
                      <div className="relative">
                        <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 dark:text-slate-500 font-bold text-sm">$</span>
                        <input 
                          type="number"
                          step="0.01"
                          placeholder="0.00"
                          value={formData.costo || ''}
                          onChange={(e) => setFormData({ ...formData, costo: Number(e.target.value), moneda: 'MXN' })}
                          className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 pl-8 pr-16 py-3 text-sm text-slate-900 dark:text-white focus:border-blue-600 focus:bg-white dark:focus:bg-slate-800 font-mono font-bold"
                        />
                        <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-xs font-black text-slate-500 dark:text-slate-400 bg-slate-200/60 dark:bg-slate-700 px-2 py-0.5 rounded font-mono">MXN</span>
                      </div>
                    </div>

                    {/* Copia digital de la Factura (PDF) */}
                    <div className="col-span-full">
                      <label className="mb-2 block text-[10px] font-bold uppercase tracking-widest text-slate-500 dark:text-slate-400">Copia de Factura en PDF</label>
                      
                      {formData.urlFactura ? (
                        <div className="flex items-center justify-between rounded-xl border border-blue-100 dark:border-blue-900/60 bg-blue-50/50 dark:bg-blue-950/40 p-4">
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="h-9 w-9 rounded-lg bg-blue-100 dark:bg-blue-900/60 flex items-center justify-center text-blue-600 dark:text-blue-400 shrink-0">
                              <FileText size={18} />
                            </div>
                            <div className="min-w-0">
                              <p className="text-xs font-bold text-slate-800 dark:text-white truncate">
                                {formData.nombreFactura || 'Factura Cargada'}
                              </p>
                              <a 
                                href={formData.urlFactura}
                                target="_blank"
                                rel="noreferrer"
                                className="text-[11px] font-bold text-blue-600 dark:text-blue-400 hover:underline"
                              >
                                Ver archivo actual
                              </a>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={async () => {
                              const confirmed = await confirm({
                                title: 'Desasociar Factura',
                                message: '¿Estás seguro de que deseas quitar la factura cargada? Deberás guardar los cambios para confirmar.',
                                confirmText: 'Quitar Factura',
                                cancelText: 'Cancelar',
                                variant: 'warning',
                              });
                              if (confirmed) {
                                setFormData(prev => ({ ...prev, urlFactura: '', nombreFactura: '' }));
                              }
                            }}
                            className="p-2 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/50 transition-colors cursor-pointer"
                            title="Desasociar factura"
                          >
                            <Trash2 size={16} />
                          </button>
                        </div>
                      ) : pendingFacturaFile ? (
                        <div className="flex items-center justify-between rounded-xl border border-amber-100 dark:border-amber-900/60 bg-amber-50/50 dark:bg-amber-950/40 p-4">
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="h-9 w-9 rounded-lg bg-amber-100 dark:bg-amber-900/60 flex items-center justify-center text-amber-600 dark:text-amber-400 shrink-0">
                              <FileText size={18} />
                            </div>
                            <div className="min-w-0">
                              <p className="text-xs font-bold text-slate-800 dark:text-white truncate">
                                {pendingFacturaFile.name}
                              </p>
                              <p className="text-[10px] text-amber-600 dark:text-amber-400 font-medium">
                                Pendiente de guardar (se subirá al guardar el equipo)
                              </p>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => setPendingFacturaFile(null)}
                            className="p-2 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/50 transition-colors cursor-pointer"
                            title="Quitar archivo"
                          >
                            <Trash2 size={16} />
                          </button>
                        </div>
                      ) : (
                        <div 
                          onClick={() => formFileInputFacturaRef.current?.click()}
                          className="flex flex-col items-center justify-center border-2 border-dashed border-slate-200 dark:border-slate-700 hover:border-blue-500 dark:hover:border-blue-500 rounded-2xl p-6 bg-slate-50 dark:bg-slate-800/40 hover:bg-white dark:hover:bg-slate-800 transition-all cursor-pointer text-slate-500 dark:text-slate-400 group"
                        >
                          <Upload size={20} className="text-slate-400 dark:text-slate-500 group-hover:text-blue-500 dark:group-hover:text-blue-400 mb-2 transition-colors" />
                          <span className="text-xs font-bold text-slate-700 dark:text-slate-200 group-hover:text-blue-600 dark:group-hover:text-blue-400">
                            Haga clic aquí para examinar
                          </span>
                          <span className="text-[10px] text-slate-400 dark:text-slate-500 mt-0.5">
                            Formato admitido: PDF únicamente
                          </span>
                        </div>
                      )}

                      <input 
                        type="file"
                        ref={formFileInputFacturaRef}
                        accept="application/pdf"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) {
                            if (file.type !== 'application/pdf') {
                              alert("Por favor sube únicamente archivos en formato PDF.");
                              return;
                            }
                            setPendingFacturaFile(file);
                          }
                        }}
                      />
                    </div>
                  </div>
                </div>

                {/* Sección: Asignación */}
                <div className="space-y-6 pt-6 border-t border-slate-100 dark:border-slate-800">
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <h5 className="flex items-center gap-2 font-bold text-slate-900 dark:text-white border-l-4 border-indigo-600 pl-3">
                      <User size={16} className="text-indigo-600 dark:text-indigo-400" />
                      Asignación de Usuario
                    </h5>
                  </div>

                  {/* Checkbox de Asignado */}
                  <div className="flex items-center justify-between flex-wrap gap-3 bg-indigo-50/70 dark:bg-indigo-950/40 border border-indigo-200/70 dark:border-indigo-800 p-3.5 rounded-xl">
                    <label htmlFor="estaAsignado" className="flex items-center gap-3 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        id="estaAsignado"
                        checked={formData.estaAsignado ?? false}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          setFormData(prev => ({
                            ...prev,
                            estaAsignado: checked,
                            estado: checked 
                              ? (prev.estado === 'Disponible' ? 'En uso' : prev.estado) 
                              : (prev.estado === 'En uso' ? 'Disponible' : prev.estado),
                            ...(checked ? {
                              fechaInicioAsignacion: prev.fechaInicioAsignacion || new Date().toISOString().split('T')[0]
                            } : {
                              usuarioAsignadoId: '',
                              usuarioAsignadoNombre: '',
                              usuarioAsignadoPuesto: '',
                              usuarioAsignadoDireccion: '',
                              area: '',
                              ubicacion: '',
                              usuarioAsignadoNoEmpleado: '',
                              fechaInicioAsignacion: '',
                              fechaFinAsignacion: '',
                            })
                          }));
                        }}
                        className="h-4 w-4 rounded border-slate-300 dark:border-slate-700 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                      />
                      <div>
                        <span className="text-sm font-bold text-slate-800 dark:text-white block">¿Este equipo se encuentra actualmente asignado a un colaborador?</span>
                        <span className="text-[11px] text-slate-500 dark:text-slate-400">Marca si está asignado a un usuario; desmarca si se encuentra disponible en inventario.</span>
                      </div>
                    </label>
                    <span className={cn(
                      "text-[10px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-full font-mono",
                      formData.estaAsignado ? "bg-indigo-100 dark:bg-indigo-900/60 text-indigo-800 dark:text-indigo-300" : "bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300"
                    )}>
                      {formData.estaAsignado ? "Asignado (En uso)" : "Disponible (Sin Asignar)"}
                    </span>
                  </div>

                  {formData.estaAsignado ? (
                    <div className="grid gap-6 sm:grid-cols-2 animate-fade-in bg-slate-50 dark:bg-slate-800/40 border border-slate-100 dark:border-slate-700 p-5 rounded-2xl">
                      <div className="col-span-full">
                        <label className="mb-2 block text-[10px] font-bold uppercase tracking-widest text-slate-500 dark:text-slate-400">Nombre del Usuario *</label>
                        <input 
                          type="text"
                          required={formData.estaAsignado}
                          placeholder="Ej: Federico Domingo Gomez"
                          value={formData.usuarioAsignadoNombre || ''}
                          onChange={(e) => setFormData({ ...formData, usuarioAsignadoNombre: e.target.value })}
                          className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-4 py-3 text-sm text-slate-900 dark:text-white focus:border-indigo-600 focus:bg-white dark:focus:bg-slate-800 focus:outline-none transition-all font-sans font-medium"
                        />

                        {editingEquipo?.usuarioAsignadoNombre && formData.usuarioAsignadoNombre && formData.usuarioAsignadoNombre.trim().toLowerCase() !== editingEquipo.usuarioAsignadoNombre.trim().toLowerCase() && (
                          <div className="mt-3 p-3.5 rounded-xl bg-indigo-50/80 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800 flex items-start gap-2.5 text-xs text-indigo-900 dark:text-indigo-200">
                            <ArrowRightLeft size={16} className="text-indigo-600 dark:text-indigo-400 shrink-0 mt-0.5" />
                            <div className="space-y-1">
                              <span className="font-bold block">Trazabilidad de Reasignación Automática:</span>
                              <p className="text-[11px] leading-relaxed text-indigo-800 dark:text-indigo-300">
                                Este equipo estaba asignado a <strong>{editingEquipo.usuarioAsignadoNombre}</strong>. Al guardar los cambios, el sistema generará automáticamente un registro histórico con fecha de término para <strong>{editingEquipo.usuarioAsignadoNombre}</strong> y creará la nueva entrada para <strong>{formData.usuarioAsignadoNombre}</strong>, preservando el histórico completo.
                              </p>
                            </div>
                          </div>
                        )}
                        
                        <div className="mt-2.5">
                          <span className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-widest block mb-2">O seleccionar de la plataforma:</span>
                          <div className="flex flex-wrap gap-2">
                            <button
                              type="button"
                              onClick={() => setFormData({ 
                                ...formData, 
                                usuarioAsignadoId: '',
                                usuarioAsignadoNombre: '',
                                area: '',
                                ubicacion: '',
                                usuarioAsignadoDireccion: '',
                                usuarioAsignadoPuesto: '',
                                usuarioAsignadoTipo: 'Interno',
                                usuarioAsignadoNoEmpleado: '',
                                fechaInicioAsignacion: new Date().toISOString().split('T')[0],
                                fechaFinAsignacion: '',
                              })}
                              className="text-[10px] font-bold px-3 py-1.5 rounded-full bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400 border border-blue-100 dark:border-blue-900 hover:bg-blue-100 dark:hover:bg-blue-900/60 transition-colors cursor-pointer font-sans"
                            >
                              Limpiar Selección
                            </button>
                            {usuarios.length > 0 && usuarios.slice(0, 5).map(u => (
                              <button
                                key={u.id}
                                type="button"
                                onClick={() => setFormData({ 
                                  ...formData, 
                                  usuarioAsignadoId: u.id,
                                  usuarioAsignadoNombre: u.nombreCompleto,
                                  area: u.area || '',
                                  ubicacion: u.ubicacion || '',
                                  usuarioAsignadoDireccion: u.direccion || 'Dirección de TI',
                                  usuarioAsignadoPuesto: u.puesto || '',
                                  usuarioAsignadoTipo: u.rol === 'Consulta' ? 'Externo' : 'Interno',
                                  usuarioAsignadoNoEmpleado: (u as any).numeroEmpleado || '',
                                  fechaInicioAsignacion: new Date().toISOString().split('T')[0],
                                })}
                                className="text-[10px] font-bold px-3 py-1.5 rounded-full bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 hover:text-indigo-600 dark:hover:text-indigo-400 hover:border-indigo-100 dark:hover:border-indigo-900 transition-colors cursor-pointer font-sans"
                              >
                                {u.nombreCompleto}
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>

                      <div>
                        <label className="mb-2 block text-[10px] font-bold uppercase tracking-widest text-slate-500 dark:text-slate-400">Puesto / Cargo</label>
                        <input 
                          type="text" 
                          placeholder="Ej: Administrador de Bases de Datos"
                          value={formData.usuarioAsignadoPuesto || ''}
                          onChange={(e) => setFormData({ ...formData, usuarioAsignadoPuesto: e.target.value })}
                          className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-4 py-3 text-sm text-slate-900 dark:text-white focus:border-indigo-600 focus:bg-white dark:focus:bg-slate-800 focus:outline-none transition-all font-sans font-medium"
                        />
                      </div>

                      <div>
                        <label className="mb-2 block text-[10px] font-bold uppercase tracking-widest text-slate-500 dark:text-slate-400">Dirección a la que pertenece</label>
                        <input 
                          type="text" 
                          placeholder="Ej: Dirección de Tecnologías de la Información"
                          value={formData.usuarioAsignadoDireccion || ''}
                          onChange={(e) => setFormData({ ...formData, usuarioAsignadoDireccion: e.target.value })}
                          className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-4 py-3 text-sm text-slate-900 dark:text-white focus:border-indigo-600 focus:bg-white dark:focus:bg-slate-800 focus:outline-none transition-all font-sans font-medium"
                        />
                      </div>

                      <div>
                        <label className="mb-2 block text-[10px] font-bold uppercase tracking-widest text-slate-500 dark:text-slate-400">Área / Departamento</label>
                        <input 
                          type="text" 
                          placeholder="Ej: Infraestructura TI"
                          value={formData.area || ''}
                          onChange={(e) => setFormData({ ...formData, area: e.target.value })}
                          className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-4 py-3 text-sm text-slate-900 dark:text-white focus:border-indigo-600 focus:bg-white dark:focus:bg-slate-800 focus:outline-none transition-all font-sans font-medium"
                        />
                      </div>

                      <div>
                        <label className="mb-2 block text-[10px] font-bold uppercase tracking-widest text-slate-500 dark:text-slate-400">Ubicación Física / Sede</label>
                        <input 
                          type="text" 
                          placeholder="Ej: Presa Falcón - Piso 20 / Home Office"
                          value={formData.ubicacion || ''}
                          onChange={(e) => setFormData({ ...formData, ubicacion: e.target.value })}
                          className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-4 py-3 text-sm text-slate-900 dark:text-white focus:border-indigo-600 focus:bg-white dark:focus:bg-slate-800 focus:outline-none transition-all font-sans font-medium"
                        />
                      </div>

                      <div>
                        <label className="mb-2 block text-[10px] font-bold uppercase tracking-widest text-slate-500 dark:text-slate-400">Tipo de Usuario</label>
                        <div className="grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            onClick={() => setFormData({ ...formData, usuarioAsignadoTipo: 'Interno' })}
                            className={cn(
                              "rounded-xl py-2.5 text-xs font-bold border transition-all cursor-pointer font-sans",
                              formData.usuarioAsignadoTipo === 'Interno'
                                ? "border-indigo-600 bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 shadow-sm"
                                : "border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700"
                            )}
                          >
                            👤 Interno
                          </button>
                          <button
                            type="button"
                            onClick={() => setFormData({ ...formData, usuarioAsignadoTipo: 'Externo' })}
                            className={cn(
                              "rounded-xl py-2.5 text-xs font-bold border transition-all cursor-pointer font-sans",
                              formData.usuarioAsignadoTipo === 'Externo'
                                ? "border-amber-600 bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 shadow-sm"
                                : "border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700"
                            )}
                          >
                            💼 Externo
                          </button>
                        </div>
                      </div>

                      <div>
                        <label className="mb-2 block text-[10px] font-bold uppercase tracking-widest text-slate-500 dark:text-slate-400">Número de Empleado</label>
                        <input 
                          type="text" 
                          placeholder="Ej: EMP-84920"
                          value={formData.usuarioAsignadoNoEmpleado || ''}
                          onChange={(e) => setFormData({ ...formData, usuarioAsignadoNoEmpleado: e.target.value })}
                          className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-4 py-3 text-sm text-slate-900 dark:text-white focus:border-indigo-600 focus:bg-white dark:focus:bg-slate-800 focus:outline-none transition-all font-mono font-bold"
                        />
                      </div>

                      <div>
                        <label className="mb-2 block text-[10px] font-bold uppercase tracking-widest text-slate-500 dark:text-slate-400">Fecha de Inicio de Asignación</label>
                        <input 
                          type="date" 
                          value={formData.fechaInicioAsignacion || ''}
                          onChange={(e) => setFormData({ ...formData, fechaInicioAsignacion: e.target.value })}
                          className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-4 py-3 text-sm text-slate-900 dark:text-white focus:border-indigo-600 focus:bg-white dark:focus:bg-slate-800 focus:outline-none transition-all font-sans"
                        />
                      </div>

                      <div>
                        <label className="mb-2 block text-[10px] font-bold uppercase tracking-widest text-slate-500 dark:text-slate-400">Fecha de Fin (Opcional)</label>
                        <input 
                          type="date" 
                          value={formData.fechaFinAsignacion || ''}
                          onChange={(e) => setFormData({ ...formData, fechaFinAsignacion: e.target.value })}
                          className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-4 py-3 text-sm text-slate-900 dark:text-white focus:border-indigo-600 focus:bg-white dark:focus:bg-slate-800 focus:outline-none transition-all font-sans"
                        />
                      </div>
                    </div>
                  ) : (
                    <div className="p-4 bg-slate-50 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-700 rounded-2xl flex items-center gap-3 text-slate-600 dark:text-slate-300 text-xs">
                      <div className="h-9 w-9 rounded-xl bg-slate-200/80 dark:bg-slate-700 flex items-center justify-center shrink-0">
                        <User size={18} className="text-slate-600 dark:text-slate-300" />
                      </div>
                      <div>
                        <p className="font-bold text-slate-700 dark:text-white text-sm">Equipo Disponible en Inventario / Almacén</p>
                        <p className="text-slate-500 dark:text-slate-400 text-xs mt-0.5">El equipo quedará clasificado como "Disponible", sin custodio asignado. Puedes asignarlo a un colaborador en cualquier momento activando la casilla.</p>
                      </div>
                    </div>
                  )}
                </div>

                <div className="pt-6 border-t border-slate-100 dark:border-slate-800">
                  <label className="mb-2 block text-[10px] font-bold uppercase tracking-widest text-slate-500 dark:text-slate-400">Observaciones</label>
                  <textarea 
                    rows={4}
                    value={formData.observaciones}
                    onChange={(e) => setFormData({ ...formData, observaciones: e.target.value })}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-4 py-3 text-sm text-slate-900 dark:text-white focus:border-blue-600 focus:bg-white dark:focus:bg-slate-800 md:resize-none"
                    placeholder="Detalles adicionales sobre el estado o historial del equipo..."
                  />
                </div>

                <div className="fixed bottom-0 right-0 w-full max-w-xl bg-white dark:bg-slate-900 border-t border-slate-100 dark:border-slate-800 p-6 flex gap-4">
                  <button 
                    type="button"
                    onClick={() => setIsModalOpen(false)}
                    className="flex-1 rounded-xl border border-slate-200 dark:border-slate-700 py-3 font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                  >
                    Cerrar
                  </button>
                  <button 
                    type="submit"
                    className="flex-[2] rounded-xl bg-blue-600 py-3 font-bold text-white shadow-lg shadow-blue-500/20 hover:bg-blue-700 transition-all"
                  >
                    {editingEquipo ? 'Actualizar Registro' : 'Registrar Hardware'}
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* MODAL: REGISTRAR PÓLIZA DE SEGURO EN EL HISTORIAL */}
      <AnimatePresence>
        {isPolizaModalOpen && viewingEquipo && (
          <div className="fixed inset-0 z-[180] flex items-center justify-center p-4 font-sans">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm shadow-xl"
              onClick={() => setIsPolizaModalOpen(false)}
            />
            <motion.div 
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="relative w-full max-w-lg bg-white dark:bg-slate-900 rounded-3xl p-8 shadow-2xl flex flex-col z-[190] border border-slate-100 dark:border-slate-800"
            >
              {/* Header */}
              <div className="flex justify-between items-start border-b border-slate-100 dark:border-slate-800 pb-5 mb-6">
                <div className="flex items-center gap-3">
                  <div className="h-10 w-10 rounded-xl bg-blue-50 dark:bg-blue-950/60 border border-blue-100 dark:border-blue-900/60 flex items-center justify-center text-blue-600 dark:text-blue-400 shadow-sm shrink-0">
                    <ShieldAlert size={20} />
                  </div>
                  <div>
                    <h3 className="text-lg font-bold text-slate-900 dark:text-white">Registrar Póliza de Seguro</h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{viewingEquipo.marca} {viewingEquipo.modelo} (S/N: {viewingEquipo.numeroSerie})</p>
                  </div>
                </div>
                <button 
                  type="button"
                  onClick={() => setIsPolizaModalOpen(false)} 
                  className="rounded-lg p-1.5 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer transition-colors"
                >
                  <X size={20} />
                </button>
              </div>

              {/* Form */}
              <form onSubmit={handleAddPolizaHistory} className="space-y-5">
                <div>
                  <label className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">Número de Póliza / Certificado *</label>
                  <input 
                    type="text" 
                    required 
                    placeholder="Ej: POL-92813-A-FCS"
                    value={polizaFormData.numeroPoliza}
                    onChange={(e) => setPolizaFormData({ ...polizaFormData, numeroPoliza: e.target.value })}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-4 py-2.5 text-sm focus:border-blue-600 focus:bg-white dark:focus:bg-slate-800 outline-none transition-all text-slate-800 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 font-mono"
                  />
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">Aseguradora *</label>
                  <input 
                    type="text" 
                    required 
                    placeholder="Ej: AXA Seguros / GNP / Qualitas"
                    value={polizaFormData.aseguradora}
                    onChange={(e) => setPolizaFormData({ ...polizaFormData, aseguradora: e.target.value })}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-4 py-2.5 text-sm focus:border-blue-600 focus:bg-white dark:focus:bg-slate-800 outline-none transition-all text-slate-800 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500"
                  />
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">Vigencia Desde *</label>
                    <input 
                      type="date" 
                      required 
                      value={polizaFormData.vigenciaPolizaInicio}
                      onChange={(e) => setPolizaFormData({ ...polizaFormData, vigenciaPolizaInicio: e.target.value })}
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-4 py-2.5 text-sm focus:border-blue-600 focus:bg-white dark:focus:bg-slate-800 outline-none transition-all text-slate-800 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">Vigencia Hasta *</label>
                    <input 
                      type="date" 
                      required 
                      value={polizaFormData.vigenciaPolizaFin}
                      onChange={(e) => setPolizaFormData({ ...polizaFormData, vigenciaPolizaFin: e.target.value })}
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-4 py-2.5 text-sm focus:border-blue-600 focus:bg-white dark:focus:bg-slate-800 outline-none transition-all text-slate-800 dark:text-white"
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">Observaciones o Notas</label>
                  <textarea 
                    rows={2}
                    placeholder="Detalles adicionales sobre coberturas, deducibles o exclusiones..."
                    value={polizaFormData.observaciones}
                    onChange={(e) => setPolizaFormData({ ...polizaFormData, observaciones: e.target.value })}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-4 py-2.5 text-sm focus:border-blue-600 focus:bg-white dark:focus:bg-slate-800 outline-none resize-none transition-all text-slate-800 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500"
                  />
                </div>

                <div className="flex items-center gap-2 py-1">
                  <input 
                    type="checkbox"
                    id="chkEstablecerActiva"
                    checked={polizaFormData.establecerComoActiva}
                    onChange={(e) => setPolizaFormData({ ...polizaFormData, establecerComoActiva: e.target.checked })}
                    className="h-4 w-4 text-blue-600 border-slate-300 rounded focus:ring-blue-500 cursor-pointer"
                  />
                  <label htmlFor="chkEstablecerActiva" className="text-xs text-slate-700 dark:text-slate-300 cursor-pointer font-medium select-none">
                    Establecer como la póliza activa actual del equipo
                  </label>
                </div>

                {/* Footer Buttons */}
                <div className="flex justify-end gap-3 pt-4 border-t border-slate-100 dark:border-slate-800">
                  <button 
                    type="button"
                    onClick={() => setIsPolizaModalOpen(false)}
                    className="rounded-xl border border-slate-200 dark:border-slate-700 px-5 py-2.5 text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button 
                    type="submit"
                    disabled={savingPoliza}
                    className="rounded-xl bg-blue-600 hover:bg-blue-700 text-white px-5 py-2.5 text-xs font-bold transition-colors shadow-sm cursor-pointer disabled:opacity-50"
                  >
                    {savingPoliza ? 'Guardando...' : 'Registrar Póliza'}
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* MODAL: REGISTRAR TICKET / REPORTE DE INCIDENTE */}
      <AnimatePresence>
        {isTicketModalOpen && viewingEquipo && (
          <div className="fixed inset-0 z-[180] flex items-center justify-end font-sans">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm"
              onClick={() => setIsTicketModalOpen(false)}
            />
            <motion.div 
              initial={{ x: '100%' }}
              animate={{ x: 0 }}
              exit={{ x: '100%' }}
              transition={{ type: 'spring', damping: 25, stiffness: 200 }}
              className="relative h-full w-full max-w-xl bg-white dark:bg-slate-900 shadow-2xl overflow-y-auto"
            >
              <div className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 px-8 py-6">
                <div>
                  <h3 className="text-xl font-bold text-slate-900 dark:text-white">Registrar Reporte de Soporte</h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">{viewingEquipo.marca} {viewingEquipo.modelo} (S/N: {viewingEquipo.numeroSerie})</p>
                </div>
                <button 
                  onClick={() => setIsTicketModalOpen(false)} 
                  className="rounded-lg p-2 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                >
                  <X size={24} />
                </button>
              </div>

              <form onSubmit={handleTicketSubmit} className="p-8 space-y-6 pb-28">
                {/* Equipo Asignado Actualmente */}
                <div className="bg-blue-50/50 dark:bg-blue-950/40 border border-blue-100 dark:border-blue-900/60 p-4 rounded-2xl flex items-center justify-between font-sans">
                  <div>
                    <span className="block text-[9px] font-bold text-blue-600 dark:text-blue-400 uppercase tracking-widest mb-1">
                      Equipo Asignado Actualmente A:
                    </span>
                    <span className="text-sm font-bold text-slate-800 dark:text-white">
                      {viewingEquipo.usuarioAsignadoNombre || 'Disponible en Stock (Sin asignar)'}
                    </span>
                    {viewingEquipo.usuarioAsignadoNombre && (
                      <span className="block text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                        No. Empleado: {(viewingEquipo as any).usuarioAsignadoNoEmpleado || 'N/A'} • Puesto: {(viewingEquipo as any).usuarioAsignadoPuesto || viewingEquipo.area || 'Sin registrar'}
                      </span>
                    )}
                  </div>
                  <div className="h-10 w-10 rounded-full bg-blue-100/50 dark:bg-blue-900/60 border border-blue-200 dark:border-blue-800 flex items-center justify-center text-blue-600 dark:text-blue-400 shrink-0">
                    <User size={18} />
                  </div>
                </div>

                {/* Folio y Tipo de Reparación */}
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="mb-2 block text-[10px] font-bold uppercase tracking-widest text-slate-500 dark:text-slate-400">Número de Ticket / Folio</label>
                    <input 
                      type="text"
                      value={ticketFormData.numeroTicket}
                      onChange={(e) => setTicketFormData(prev => ({ ...prev, numeroTicket: e.target.value }))}
                      placeholder="Ej: TK-5829"
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-4 py-3 text-sm text-slate-900 dark:text-white focus:border-blue-600 focus:bg-white dark:focus:bg-slate-800 transition-all font-mono"
                    />
                  </div>
                  <div>
                    <label className="mb-2 block text-[10px] font-bold uppercase tracking-widest text-slate-500 dark:text-slate-400 font-sans">Fecha Exacta</label>
                    <input 
                      type="date"
                      required
                      value={ticketFormData.fechaTicket}
                      onChange={(e) => setTicketFormData(prev => ({ ...prev, fechaTicket: e.target.value }))}
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-4 py-3 text-sm text-slate-900 dark:text-white focus:border-blue-600 focus:bg-white dark:focus:bg-slate-800 transition-colors"
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-2 block text-[10px] font-bold uppercase tracking-widest text-slate-500 dark:text-slate-400">Tipo de Reparación / Canal</label>
                  <div className="grid grid-cols-3 gap-2">
                    {[
                      { value: 'Reparación Interna', label: '🛠️ Personal Interno' },
                      { value: 'Reparación Externa', label: '🏢 Personal Externo' },
                      { value: 'Garantía', label: '🛡️ En Garantía' }
                    ].map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => setTicketFormData(prev => ({ ...prev, tipoReparacion: opt.value }))}
                        className={cn(
                          "py-3 px-2 text-xs font-bold rounded-xl border text-center transition-all cursor-pointer",
                          ticketFormData.tipoReparacion === opt.value
                            ? "border-blue-600 bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 shadow-sm"
                            : "border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700"
                        )}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="mb-2 block text-[10px] font-bold uppercase tracking-widest text-slate-500 dark:text-slate-400">Estado del Ticket</label>
                  <div className="grid grid-cols-2 gap-2">
                    {[
                      { value: 'Resuelto', label: '✅ Resuelto / Concluido' },
                      { value: 'Pendiente', label: '⏳ Pendiente / Abierto' }
                    ].map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => setTicketFormData(prev => ({ ...prev, estado: opt.value }))}
                        className={cn(
                          "py-3 px-2 text-xs font-bold rounded-xl border text-center transition-all cursor-pointer",
                          ticketFormData.estado === opt.value
                            ? (opt.value === 'Resuelto' 
                                ? "border-emerald-600 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 shadow-sm" 
                                : "border-amber-600 bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 shadow-sm")
                            : "border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700"
                        )}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="mb-2 block text-[10px] font-bold uppercase tracking-widest text-slate-500 dark:text-slate-400">Personal que lo realizó (Datos de contacto / Nombre)</label>
                  <input 
                    type="text"
                    required
                    value={ticketFormData.personalSoporte}
                    onChange={(e) => setTicketFormData(prev => ({ ...prev, personalSoporte: e.target.value }))}
                    placeholder="Ej: Ing. Carlos Slim Domit / Soporte Técnico TI"
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-4 py-3 text-sm text-slate-900 dark:text-white focus:border-blue-600 focus:bg-white dark:focus:bg-slate-800 transition-colors"
                  />
                </div>

                <div>
                  <label className="mb-2 block text-[10px] font-bold uppercase tracking-widest text-slate-500 dark:text-slate-400">Detalle de lo que pasó con el equipo</label>
                  <textarea 
                    rows={4}
                    required
                    value={ticketFormData.detalle}
                    onChange={(e) => setTicketFormData(prev => ({ ...prev, detalle: e.target.value }))}
                    placeholder="Describe a detalle el problema del equipo, el diagnóstico y qué acciones se llevaron a cabo para repararlo..."
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-4 py-3 text-sm text-slate-900 dark:text-white focus:border-blue-600 focus:bg-white dark:focus:bg-slate-800 transition-all md:resize-none"
                  />
                </div>

                {/* ADJUNTAR EVIDENCIA */}
                <div className="p-5 border border-slate-100 dark:border-slate-800 rounded-2xl bg-slate-50 dark:bg-slate-800/40 space-y-4">
                  <div>
                    <h4 className="text-xs font-bold text-slate-800 dark:text-white uppercase tracking-wider flex items-center gap-1.5 mb-1">
                      <Paperclip size={14} className="text-blue-500 dark:text-blue-400" />
                      Evidencia del Incidente (Fotografía o PDF)
                    </h4>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mb-3">Sube una foto o documento PDF de la falla reportada o estado físico del equipo.</p>
                  </div>
                  
                  <div className="flex flex-wrap gap-3 items-center">
                    <button
                      type="button"
                      onClick={() => fileInputEvidenceRef.current?.click()}
                      disabled={ticketUploadingFile}
                      className="flex items-center gap-2 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-4 py-2.5 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors cursor-pointer disabled:opacity-50"
                    >
                      {ticketUploadingFile ? (
                        <>
                          <Loader2 size={14} className="animate-spin text-blue-600 dark:text-blue-400" />
                          Procesando archivo...
                        </>
                      ) : (
                        <>
                          <Upload size={14} className="text-slate-500 dark:text-slate-400" />
                          {ticketFormData.evidenciaUrl ? 'Cambiar Evidencia' : 'Subir Imagen / PDF'}
                        </>
                      )}
                    </button>
                    <input 
                      type="file"
                      ref={fileInputEvidenceRef}
                      onChange={(e) => handleTicketFileUpload(e, 'evidencia')}
                      accept="image/*,application/pdf"
                      className="hidden"
                    />

                    {ticketFormData.evidenciaNombre && (
                      <div className="text-xs text-slate-700 dark:text-slate-200 flex items-center gap-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-3 py-1.5 rounded-xl max-w-sm truncate shadow-xs">
                        {ticketFormData.evidenciaUrl && ticketFormData.evidenciaNombre?.match(/\.(jpeg|jpg|png|webp|gif)$/i) && (
                          <AuthenticatedImage 
                            src={ticketFormData.evidenciaUrl} 
                            alt="Preview" 
                            className="h-6 w-6 rounded object-cover border border-slate-200 dark:border-slate-700 shrink-0" 
                          />
                        )}
                        <span className="text-[10px] text-emerald-700 dark:text-emerald-300 font-bold uppercase py-0.5 px-1.5 bg-emerald-100/70 dark:bg-emerald-950/60 rounded">Listo</span>
                        <span className="truncate font-medium">{ticketFormData.evidenciaNombre}</span>
                        <button
                          type="button"
                          onClick={() => setTicketFormData(prev => ({ ...prev, evidenciaUrl: '', evidenciaNombre: '' }))}
                          className="ml-auto text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 p-0.5 rounded cursor-pointer transition-colors"
                          title="Quitar archivo"
                        >
                          <X size={13} />
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                {/* ADJUNTAR INFORME TÉCNICO EXTERNO */}
                {ticketFormData.tipoReparacion === 'Reparación Externa' && (
                  <div className="p-5 border border-violet-100 dark:border-violet-900/50 rounded-2xl bg-violet-50/50 dark:bg-violet-950/20 space-y-4 transition-all">
                    <div>
                      <h4 className="text-xs font-bold text-violet-800 dark:text-violet-300 uppercase tracking-wider flex items-center gap-1.5 mb-1">
                        <FileText size={14} className="text-violet-500 dark:text-violet-400" />
                        Informe Técnico de Reparación Externa (PDF)
                      </h4>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mb-3 font-sans">Requerido: Adjunta el reporte formal en PDF entregado por el taller o personal externo.</p>
                    </div>

                    <div className="flex flex-wrap gap-3 items-center">
                      <button
                        type="button"
                        onClick={() => fileInputReportRef.current?.click()}
                        disabled={ticketUploadingReport}
                        className="flex items-center gap-2 rounded-xl bg-white dark:bg-slate-800 border border-violet-200 dark:border-violet-800 px-4 py-2.5 text-xs font-bold text-violet-700 dark:text-violet-300 hover:bg-violet-100/50 dark:hover:bg-violet-900/40 transition-colors cursor-pointer disabled:opacity-50"
                      >
                        {ticketUploadingReport ? (
                          <>
                            <Loader2 size={14} className="animate-spin text-violet-600 dark:text-violet-400" />
                            Procesando informe...
                          </>
                        ) : (
                          <>
                            <Upload size={14} className="text-violet-500 dark:text-violet-400" />
                            {ticketFormData.informeUrl ? 'Cambiar Informe' : 'Subir Informe PDF'}
                          </>
                        )}
                      </button>
                      <input 
                        type="file"
                        ref={fileInputReportRef}
                        onChange={(e) => handleTicketFileUpload(e, 'informe')}
                        accept="application/pdf"
                        className="hidden"
                      />

                      {ticketFormData.informeNombre && (
                        <div className="text-xs text-slate-700 dark:text-slate-200 flex items-center gap-2 bg-white dark:bg-slate-800 border border-violet-200 dark:border-violet-800 px-3 py-1.5 rounded-xl max-w-sm truncate shadow-xs">
                          <span className="text-[10px] text-violet-700 dark:text-violet-300 font-bold uppercase py-0.5 px-1.5 bg-violet-100/80 dark:bg-violet-950/60 rounded">Cargado</span>
                          <span className="truncate font-medium">{ticketFormData.informeNombre}</span>
                          <button
                            type="button"
                            onClick={() => setTicketFormData(prev => ({ ...prev, informeUrl: '', informeNombre: '' }))}
                            className="ml-auto text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 p-0.5 rounded cursor-pointer transition-colors"
                            title="Quitar informe"
                          >
                            <X size={13} />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* FOOTER ACCIONES */}
                <div className="fixed bottom-0 right-0 w-full max-w-xl bg-white dark:bg-slate-900 border-t border-slate-100 dark:border-slate-800 p-6 flex gap-4">
                  <button 
                    type="button"
                    disabled={isSubmittingTicket}
                    onClick={() => setIsTicketModalOpen(false)}
                    className="flex-1 rounded-xl border border-slate-200 dark:border-slate-700 py-3 text-sm font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer disabled:opacity-50"
                  >
                    Cancelar
                  </button>
                  <button 
                    type="submit"
                    disabled={ticketUploadingFile || ticketUploadingReport || isSubmittingTicket}
                    className="flex-[2] rounded-xl bg-slate-900 dark:bg-blue-600 py-3 text-sm font-bold text-white shadow-lg hover:opacity-90 dark:hover:bg-blue-500 transition-all cursor-pointer disabled:opacity-50 flex items-center justify-center gap-2"
                  >
                    {isSubmittingTicket ? (
                      <>
                        <Loader2 size={16} className="animate-spin text-white" />
                        Guardando reporte...
                      </>
                    ) : (
                      'Guardar Reporte'
                    )}
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* MODAL: VER DETALLE DEL TICKET SELECCIONADO */}
      <AnimatePresence>
        {viewingTicket && (
          <div className="fixed inset-0 z-[180] flex items-center justify-center p-4 font-sans">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm"
              onClick={() => setViewingTicket(null)}
            />
            <motion.div 
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="relative w-full max-w-2xl bg-white dark:bg-slate-900 rounded-[32px] p-8 shadow-2xl overflow-y-auto max-h-[90vh] border border-slate-100 dark:border-slate-800"
            >
              <div className="flex justify-between items-start mb-6">
                <div className="flex items-center gap-3">
                  <div className={cn(
                    "h-12 w-12 rounded-2xl flex items-center justify-center font-bold",
                    viewingTicket.tipo === 'Reparación Interna' ? 'bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400' :
                    viewingTicket.tipo === 'Reparación Externa' ? 'bg-violet-50 dark:bg-violet-950/50 text-violet-600 dark:text-violet-400' :
                    'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400'
                  )}>
                    <Ticket size={24} />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-xl font-bold text-slate-900 dark:text-white">Ticket #{viewingTicket.folio}</h3>
                      <span className={cn(
                        "px-2.5 py-0.5 rounded-full text-[9px] font-bold tracking-wider uppercase",
                        viewingTicket.tipo === 'Reparación Interna' ? 'bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300' :
                        viewingTicket.tipo === 'Reparación Externa' ? 'bg-violet-50 dark:bg-violet-950/50 text-violet-700 dark:text-violet-300' :
                        'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300'
                      )}>
                        {viewingTicket.tipo}
                      </span>
                    </div>
                    <p className="text-xs text-slate-400 dark:text-slate-500 mt-1">Registrado el {viewingTicket.fechaTicket || formatDate(viewingTicket.creadoEn?.toDate?.() || viewingTicket.creadoEn)}</p>
                  </div>
                </div>
                <button 
                  onClick={() => setViewingTicket(null)} 
                  className="rounded-xl p-2 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                >
                  <X size={20} />
                </button>
              </div>

              {/* Contenido */}
              <div className="space-y-6">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 bg-slate-50 dark:bg-slate-800/60 p-4 rounded-2xl text-xs font-sans border border-slate-100 dark:border-slate-700/60">
                  <div>
                    <span className="block text-slate-400 dark:text-slate-400 font-bold mb-1 uppercase tracking-wider text-[9px]">Personal Técnico</span>
                    <span className="text-slate-800 dark:text-white font-extrabold text-[13px] block truncate">{viewingTicket.personalSoporte || 'S/N'}</span>
                  </div>
                  <div>
                    <span className="block text-slate-400 dark:text-slate-400 font-bold mb-1 uppercase tracking-wider text-[9px]">Registrado Por</span>
                    <span className="text-slate-700 dark:text-slate-200 font-extrabold text-[13px] block truncate">{viewingTicket.creadoPorNombre || 'TI Support'}</span>
                  </div>
                  <div>
                    <span className="block text-blue-600 dark:text-blue-400 font-bold mb-1 uppercase tracking-wider text-[9px]">Equipo Asignado A</span>
                    <span className="text-slate-800 dark:text-white font-extrabold text-[13px] block truncate">{viewingTicket.usuarioAsignadoNombre || 'Sin asignar / En Stock'}</span>
                    {viewingTicket.usuarioAsignadoNoEmpleado && (
                      <span className="text-[10px] text-slate-500 dark:text-slate-400 font-mono block mt-0.5">No. Empleado: {viewingTicket.usuarioAsignadoNoEmpleado}</span>
                    )}
                  </div>
                </div>

                <div>
                  <h4 className="mb-2 block text-[10px] font-bold uppercase tracking-widest text-slate-400 dark:text-slate-400">Detalles del Reporte</h4>
                  <div className="bg-white dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800 p-5 rounded-2xl text-slate-700 dark:text-slate-200 text-sm leading-relaxed whitespace-pre-line font-medium shadow-inner">
                    {viewingTicket.descripcion}
                  </div>
                </div>

                {/* Sección de adjuntos */}
                {(viewingTicket.evidenciaUrl || viewingTicket.informeUrl) && (
                  <div>
                    <h4 className="mb-3 block text-[10px] font-bold uppercase tracking-widest text-slate-400 dark:text-slate-400 font-sans">Archivos y Evidencias Adjuntas</h4>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {/* Evidencia */}
                      {viewingTicket.evidenciaUrl && (
                        <div className="border border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40 p-4 rounded-2xl flex flex-col justify-between">
                          <div className="flex items-start gap-2.5 mb-3">
                            <div className="p-2 bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 rounded-xl">
                              <Paperclip size={18} />
                            </div>
                            <div className="truncate max-w-[200px]">
                              <span className="block text-[10px] font-bold text-slate-400 dark:text-slate-400 uppercase tracking-widest leading-none">Tipo: Evidencia</span>
                              <span className="text-xs font-bold text-slate-700 dark:text-slate-200 block truncate mt-1">{viewingTicket.evidenciaNombre || 'Archivo Adjunto'}</span>
                            </div>
                          </div>

                          {/* Render preview if it is an image */}
                          {(viewingTicket.evidenciaNombre?.match(/\.(jpeg|jpg|png|gif|webp)$/i) || viewingTicket.evidenciaUrl?.startsWith('data:image/') || viewingTicket.evidenciaUrl?.match(/\.(jpeg|jpg|png|gif|webp)$/i)) ? (
                            <div className="mb-4 rounded-xl overflow-hidden border border-slate-200/50 dark:border-slate-700/50 max-h-36 bg-white dark:bg-slate-900 flex items-center justify-center">
                              <AuthenticatedImage 
                                src={viewingTicket.evidenciaUrl} 
                                alt="Evidencia" 
                                className="object-cover max-h-36 w-full"
                              />
                            </div>
                          ) : null}

                          <button 
                            type="button"
                            onClick={() => openDocumentOrEvidence(viewingTicket.evidenciaUrl, viewingTicket.evidenciaNombre || 'evidencia')}
                            className="inline-flex items-center justify-center gap-1.5 w-full bg-slate-900 dark:bg-blue-600 text-white rounded-xl py-2 px-3 text-xs font-bold hover:bg-slate-800 dark:hover:bg-blue-500 transition-colors cursor-pointer"
                          >
                            <ExternalLink size={12} />
                            Ver Evidencia
                          </button>
                        </div>
                      )}

                      {/* Informe Externo */}
                      {viewingTicket.informeUrl && (
                        <div className="border border-violet-100 dark:border-violet-900/50 bg-violet-50/30 dark:bg-violet-950/30 p-4 rounded-2xl flex flex-col justify-between">
                          <div className="flex items-start gap-2.5 mb-3">
                            <div className="p-2 bg-violet-50 dark:bg-violet-950/60 text-violet-600 dark:text-violet-400 rounded-xl">
                              <FileText size={18} />
                            </div>
                            <div className="truncate max-w-[200px]">
                              <span className="block text-[10px] font-bold text-violet-400 uppercase tracking-widest leading-none">Tipo: Informe Externo</span>
                              <span className="text-xs font-bold text-violet-700 dark:text-violet-300 block truncate mt-1">{viewingTicket.informeNombre || 'Reporte Técnico.pdf'}</span>
                            </div>
                          </div>

                          <div className="mb-4 p-3 bg-white dark:bg-slate-800 border border-violet-100 dark:border-violet-900/50 rounded-xl flex items-center justify-center text-center text-[10px] font-bold text-violet-500 dark:text-violet-400 uppercase tracking-widest gap-2">
                            <FileSpreadsheet size={16} />
                            Documento PDF Cargado
                          </div>

                          <button 
                            type="button"
                            onClick={() => openDocumentOrEvidence(viewingTicket.informeUrl, viewingTicket.informeNombre || 'informe_tecnico.pdf')}
                            className="inline-flex items-center justify-center gap-1.5 w-full bg-violet-600 text-white rounded-xl py-2 px-3 text-xs font-bold hover:bg-violet-700 transition-colors cursor-pointer"
                          >
                            <ExternalLink size={12} />
                            Ver Informe Técnico
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>

              <div className="mt-8 pt-6 border-t border-slate-100 dark:border-slate-800 flex justify-end">
                <button 
                  onClick={() => setViewingTicket(null)}
                  className="px-6 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold text-xs font-sans transition-colors cursor-pointer"
                >
                  Cerrar Detalles
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* MODAL / DRAWER: REGISTRAR ASIGNACIÓN ANTIGUA O EDITAR ASIGNACIÓN */}
      <AnimatePresence>
        {isHistoryModalOpen && (
          <div className="fixed inset-0 z-[200] flex items-center justify-end font-sans">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => !isSavingHistory && setIsHistoryModalOpen(false)}
              className="absolute inset-0 bg-slate-900/60 backdrop-blur-xs transition-opacity"
            />

            <motion.div 
              initial={{ x: '100%' }}
              animate={{ x: 0 }}
              exit={{ x: '100%' }}
              transition={{ type: 'spring', damping: 25, stiffness: 200 }}
              className="relative h-full w-full max-w-xl bg-white dark:bg-slate-900 border-l border-slate-100 dark:border-slate-800 shadow-2xl flex flex-col z-10 font-sans"
            >
              <div className="p-7 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between bg-slate-50/50 dark:bg-slate-900/50">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-indigo-100 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-400 flex items-center justify-center">
                    <UserPlus size={20} />
                  </div>
                  <div>
                    <h3 className="text-lg font-bold text-slate-900 dark:text-white font-sans">
                      {selectedHistoryItem ? 'Editar Registro de Asignación' : 'Registrar Asignación Antigua / Histórica'}
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 font-sans mt-0.5">
                      {selectedHistoryItem 
                        ? 'Modifica los detalles correspondientes a esta custodia en el historial.' 
                        : 'Agrega una asignación anterior o previa para trazar el historial completo del equipo.'}
                    </p>
                  </div>
                </div>
                <button 
                  onClick={() => !isSavingHistory && setIsHistoryModalOpen(false)}
                  disabled={isSavingHistory}
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white cursor-pointer disabled:opacity-50"
                >
                  <X size={20} />
                </button>
              </div>

              <form onSubmit={handleSaveHistoryEdit} className="flex-1 overflow-y-auto p-7 space-y-6">
                {/* Selector de modo cuando se agrega una asignación nueva */}
                {!selectedHistoryItem && (
                  <div className="p-1 bg-slate-100 dark:bg-slate-800 rounded-xl flex gap-1">
                    <button
                      type="button"
                      onClick={() => setHistoryFormData(prev => ({ ...prev, manualUserEntry: false }))}
                      className={cn(
                        "flex-1 py-2 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer",
                        !historyFormData.manualUserEntry 
                          ? "bg-white dark:bg-slate-900 text-indigo-700 dark:text-indigo-400 shadow-xs" 
                          : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                      )}
                    >
                      <UserCheck size={14} />
                      Directorio del Sistema
                    </button>
                    <button
                      type="button"
                      onClick={() => setHistoryFormData(prev => ({ ...prev, manualUserEntry: true }))}
                      className={cn(
                        "flex-1 py-2 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer",
                        historyFormData.manualUserEntry 
                          ? "bg-white dark:bg-slate-900 text-indigo-700 dark:text-indigo-400 shadow-xs" 
                          : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                      )}
                    >
                      <User size={14} />
                      Ingreso Manual (Ex-empleado / Externo)
                    </button>
                  </div>
                )}

                {!selectedHistoryItem && !historyFormData.manualUserEntry && (
                  <div className="bg-indigo-50/50 dark:bg-indigo-950/20 p-4 rounded-2xl border border-indigo-100/80 dark:border-indigo-900/40 space-y-2">
                    <label className="block text-[10px] font-bold uppercase tracking-widest text-indigo-800 dark:text-indigo-400">
                      Seleccionar Colaborador del Directorio
                    </label>
                    <select
                      value={historyFormData.selectedUserId}
                      onChange={(e) => handleSelectUser(e.target.value)}
                      className="w-full rounded-xl border border-indigo-200 dark:border-indigo-800 bg-white dark:bg-slate-800 px-3.5 py-2.5 text-xs font-medium text-slate-800 dark:text-slate-200 focus:border-indigo-600 dark:focus:border-indigo-500 focus:outline-none transition-all"
                    >
                      <option value="">-- Elige un colaborador o escribe manualmente abajo --</option>
                      {usuarios.map(u => (
                        <option key={u.id} value={u.id}>
                          {u.nombreCompleto} {u.puesto ? `(${u.puesto})` : ''} {u.area ? `- ${u.area}` : ''}
                        </option>
                      ))}
                    </select>
                    <p className="text-[11px] text-indigo-600/80 dark:text-indigo-400/80 italic">
                      Al seleccionar un colaborador se autorrellenarán sus datos de puesto, dirección y número de empleado.
                    </p>
                  </div>
                )}

                <div>
                  <label className="mb-2 block text-[10px] font-bold uppercase tracking-widest text-slate-500 dark:text-slate-400">
                    Nombre del Colaborador / Titular <span className="text-rose-500">*</span>
                  </label>
                  <input 
                    type="text"
                    required
                    value={historyFormData.usuarioAsignado}
                    onChange={(e) => setHistoryFormData({ ...historyFormData, usuarioAsignado: e.target.value })}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 px-4 py-3 text-sm text-slate-900 dark:text-white focus:border-indigo-600 dark:focus:border-indigo-500 focus:bg-white dark:focus:bg-slate-800 focus:outline-none transition-all font-sans font-medium"
                    placeholder="Ej. Lic. Fernando Gómez Álvarez"
                  />
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="mb-2 block text-[10px] font-bold uppercase tracking-widest text-slate-500 dark:text-slate-400">Tipo de Usuario</label>
                    <select
                      value={historyFormData.usuarioAsignadoTipo}
                      onChange={(e) => setHistoryFormData({ ...historyFormData, usuarioAsignadoTipo: e.target.value })}
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 px-4 py-3 text-sm text-slate-900 dark:text-white focus:border-indigo-600 dark:focus:border-indigo-500 focus:bg-white dark:focus:bg-slate-800 focus:outline-none transition-all font-sans"
                    >
                      <option value="Interno">Interno</option>
                      <option value="Externo">Externo</option>
                      <option value="Prestador de Servicios">Prestador de Servicios</option>
                      <option value="Tercero">Tercero / Contratista</option>
                    </select>
                  </div>

                  <div>
                    <label className="mb-2 block text-[10px] font-bold uppercase tracking-widest text-slate-500 dark:text-slate-400">Número de Empleado</label>
                    <input 
                      type="text"
                      value={historyFormData.usuarioAsignadoNoEmpleado}
                      onChange={(e) => setHistoryFormData({ ...historyFormData, usuarioAsignadoNoEmpleado: e.target.value })}
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 px-4 py-3 text-sm text-slate-900 dark:text-white focus:border-indigo-600 dark:focus:border-indigo-500 focus:bg-white dark:focus:bg-slate-800 focus:outline-none transition-all font-mono font-bold"
                      placeholder="Ej: 100172"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="mb-2 block text-[10px] font-bold uppercase tracking-widest text-slate-500 dark:text-slate-400">Puesto / Cargo</label>
                    <input 
                      type="text"
                      value={historyFormData.usuarioAsignadoPuesto}
                      onChange={(e) => setHistoryFormData({ ...historyFormData, usuarioAsignadoPuesto: e.target.value })}
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 px-4 py-3 text-sm text-slate-900 dark:text-white focus:border-indigo-600 dark:focus:border-indigo-500 focus:bg-white dark:focus:bg-slate-800 focus:outline-none transition-all font-sans"
                      placeholder="Ej: Especialista de TI / Coordinador"
                    />
                  </div>

                  <div>
                    <label className="mb-2 block text-[10px] font-bold uppercase tracking-widest text-slate-500 dark:text-slate-400">Dirección o Área</label>
                    <input 
                      type="text"
                      value={historyFormData.usuarioAsignadoDireccion}
                      onChange={(e) => setHistoryFormData({ ...historyFormData, usuarioAsignadoDireccion: e.target.value })}
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 px-4 py-3 text-sm text-slate-900 dark:text-white focus:border-indigo-600 dark:focus:border-indigo-500 focus:bg-white dark:focus:bg-slate-800 focus:outline-none transition-all font-sans"
                      placeholder="Ej: Dirección de Tecnologías de la Información"
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-2 block text-[10px] font-bold uppercase tracking-widest text-slate-500 dark:text-slate-400">Correo Electrónico (Opcional)</label>
                  <input 
                    type="email"
                    value={historyFormData.usuarioAsignadoCorreo}
                    onChange={(e) => setHistoryFormData({ ...historyFormData, usuarioAsignadoCorreo: e.target.value })}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 px-4 py-3 text-sm text-slate-900 dark:text-white focus:border-indigo-600 dark:focus:border-indigo-500 focus:bg-white dark:focus:bg-slate-800 focus:outline-none transition-all font-sans"
                    placeholder="ejemplo@fundacioncarlosslim.org"
                  />
                </div>

                {/* Período de Asignación / Fechas de custodia */}
                <div className="p-5 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-800 space-y-3">
                  <div className="flex items-center gap-2 text-slate-900 dark:text-white font-bold text-xs uppercase tracking-wider">
                    <Calendar size={15} className="text-indigo-600 dark:text-indigo-400" />
                    <span>Período de Custodia del Equipo</span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="mb-1.5 block text-[10px] font-bold uppercase tracking-widest text-slate-500 dark:text-slate-400">
                        Fecha de Entrega / Inicio <span className="text-rose-500">*</span>
                      </label>
                      <input 
                        type="date"
                        required
                        value={historyFormData.fechaInicioAsignacion}
                        onChange={(e) => setHistoryFormData({ ...historyFormData, fechaInicioAsignacion: e.target.value })}
                        className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2.5 text-xs font-medium text-slate-900 dark:text-white focus:border-indigo-600 dark:focus:border-indigo-500 focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="mb-1.5 block text-[10px] font-bold uppercase tracking-widest text-slate-500 dark:text-slate-400">
                        Fecha de Devolución / Fin (Opcional)
                      </label>
                      <input 
                        type="date"
                        value={historyFormData.fechaFinAsignacion}
                        onChange={(e) => setHistoryFormData({ ...historyFormData, fechaFinAsignacion: e.target.value })}
                        className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2.5 text-xs font-medium text-slate-900 dark:text-white focus:border-indigo-600 dark:focus:border-indigo-500 focus:outline-none"
                      />
                    </div>
                  </div>

                  <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-normal">
                    💡 Si se trata de una <strong className="text-slate-700 dark:text-slate-300">asignación antigua o pasada</strong>, especifica tanto la fecha de inicio como la de fin en que tuvo el equipo. Si actualmente sigue en posesión, deja la fecha de fin vacía.
                  </p>
                </div>

                {/* Checkbox para fijar como asignación actual */}
                {!selectedHistoryItem && (
                  <label className="flex items-start gap-3 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-800/40 hover:bg-slate-50 dark:hover:bg-slate-800/70 transition-colors cursor-pointer">
                    <input 
                      type="checkbox"
                      checked={historyFormData.esAsignacionActual}
                      onChange={(e) => setHistoryFormData({ ...historyFormData, esAsignacionActual: e.target.checked })}
                      className="mt-0.5 h-4 w-4 rounded border-slate-300 dark:border-slate-700 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                    />
                    <div className="text-xs">
                      <span className="font-bold text-slate-900 dark:text-white block">Establecer también como responsable actual del equipo</span>
                      <span className="text-slate-500 dark:text-slate-400 leading-relaxed block mt-0.5">
                        Marca esta casilla si este colaborador es quien actualmente está usando el equipo (actualizará el estado general del activo a "En uso").
                      </span>
                    </div>
                  </label>
                )}

                <div>
                  <label className="mb-2 block text-[10px] font-bold uppercase tracking-widest text-slate-500 dark:text-slate-400">Descripción / Notas de Custodia</label>
                  <textarea 
                    rows={3}
                    value={historyFormData.descripcion}
                    onChange={(e) => setHistoryFormData({ ...historyFormData, descripcion: e.target.value })}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 px-4 py-3 text-sm text-slate-900 dark:text-white focus:border-indigo-600 dark:focus:border-indigo-500 focus:bg-white dark:focus:bg-slate-800 focus:outline-none transition-all font-sans md:resize-none"
                    placeholder="Ej. Asignación inicial para proyectos de TI. Devolución en buen estado físico con cargador original."
                  />
                </div>

                <div className="pt-4 flex gap-4">
                  <button 
                    type="button"
                    disabled={isSavingHistory}
                    onClick={() => setIsHistoryModalOpen(false)}
                    className="flex-1 rounded-xl border border-slate-200 dark:border-slate-700 py-3 text-sm font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer disabled:opacity-50"
                  >
                    Cancelar
                  </button>
                  <button 
                    type="submit"
                    disabled={isSavingHistory}
                    className="flex-[2] rounded-xl bg-indigo-600 py-3 font-bold text-white shadow-lg shadow-indigo-600/20 hover:bg-indigo-700 transition-all cursor-pointer flex items-center justify-center gap-2 disabled:opacity-50"
                  >
                    {isSavingHistory ? (
                      <>
                        <Loader2 size={16} className="animate-spin" />
                        Guardando Asignación...
                      </>
                    ) : (
                      selectedHistoryItem ? 'Guardar Cambios' : 'Registrar Asignación'
                    )}
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* MODAL / DRAWER: REASIGNACIÓN DE EQUIPO (FINALIZAR ANTERIOR Y ASIGNAR A NUEVA PERSONA) */}
      <AnimatePresence>
        {isReassignModalOpen && viewingEquipo && (
          <div className="fixed inset-0 z-[200] flex items-center justify-end font-sans">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => !isSavingReassign && setIsReassignModalOpen(false)}
              className="absolute inset-0 bg-slate-900/60 backdrop-blur-xs transition-opacity"
            />

            <motion.div 
              initial={{ x: '100%' }}
              animate={{ x: 0 }}
              exit={{ x: '100%' }}
              transition={{ type: 'spring', damping: 25, stiffness: 200 }}
              className="relative h-full w-full max-w-2xl bg-white dark:bg-slate-900 border-l border-slate-100 dark:border-slate-800 shadow-2xl flex flex-col z-10 font-sans"
            >
              {/* Header */}
              <div className="p-6 md:p-7 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between bg-slate-50/50 dark:bg-slate-900/50">
                <div className="flex items-center gap-3">
                  <div className="w-11 h-11 rounded-2xl bg-indigo-100 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-400 flex items-center justify-center shrink-0">
                    <ArrowRightLeft size={22} />
                  </div>
                  <div>
                    <h3 className="text-lg font-bold text-slate-900 dark:text-white font-sans flex items-center gap-2">
                      <span>Reasignación y Custodia de Equipo</span>
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 font-sans mt-0.5">
                      {viewingEquipo.usuarioAsignadoNombre 
                        ? `Finaliza la custodia de ${viewingEquipo.usuarioAsignadoNombre} y registra la nueva persona asignada.`
                        : `Asigna este equipo disponible a un nuevo colaborador.`}
                    </p>
                  </div>
                </div>
                <button 
                  onClick={() => !isSavingReassign && setIsReassignModalOpen(false)}
                  disabled={isSavingReassign}
                  className="rounded-xl p-2 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white cursor-pointer transition-colors disabled:opacity-50"
                >
                  <X size={20} />
                </button>
              </div>

              {/* Form Content */}
              <form onSubmit={handleExecuteReassign} className="flex-1 overflow-y-auto p-6 md:p-7 space-y-6">
                {/* Badge con información del equipo actual */}
                <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/80 flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div>
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-400 block mb-0.5">
                      Activo a Reasignar
                    </span>
                    <strong className="text-slate-900 dark:text-white font-sans text-sm">
                      {viewingEquipo.marca} {viewingEquipo.modelo}
                    </strong>
                    <span className="text-slate-500 dark:text-slate-400 font-mono text-[11px] block">
                      S/N: {viewingEquipo.numeroSerie || viewingEquipo.serviceTag || 'No registrado'}
                    </span>
                  </div>
                  <div className="text-right">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-400 block mb-0.5">
                      Estado Actual
                    </span>
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold uppercase bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800">
                      {viewingEquipo.estado}
                    </span>
                  </div>
                </div>

                {/* PASO 1: CIERRE DE CUSTODIA DEL COLABORADOR ANTERIOR */}
                {viewingEquipo.usuarioAsignadoNombre ? (
                  <div className="p-5 rounded-2xl bg-rose-50/50 dark:bg-rose-950/20 border border-rose-100 dark:border-rose-900/40 space-y-4">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span className="w-6 h-6 rounded-full bg-rose-600 text-white text-[11px] font-black flex items-center justify-center">1</span>
                        <h4 className="text-xs font-bold uppercase tracking-wider text-rose-900 dark:text-rose-300">
                          Finalizar Custodia de la Persona que Entregó
                        </h4>
                      </div>
                      <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase bg-rose-100 dark:bg-rose-900/60 text-rose-800 dark:text-rose-200 border border-rose-200 dark:border-rose-800">
                        Custodio Saliente
                      </span>
                    </div>

                    <div className="p-3.5 rounded-xl bg-white/90 dark:bg-slate-900/90 border border-rose-200/70 dark:border-rose-900/50">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-xl bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300 flex items-center justify-center font-bold text-base shrink-0">
                          {viewingEquipo.usuarioAsignadoNombre.split(' ').map((n: string) => n[0]).slice(0, 2).join('').toUpperCase()}
                        </div>
                        <div className="min-w-0 flex-1">
                          <strong className="text-sm font-bold text-slate-900 dark:text-white truncate block">
                            {viewingEquipo.usuarioAsignadoNombre}
                          </strong>
                          <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                            {(viewingEquipo as any).usuarioAsignadoPuesto || 'Sin puesto'} {viewingEquipo.area ? `• ${viewingEquipo.area}` : ''}
                          </p>
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                      <div>
                        <label className="mb-1.5 block text-[10px] font-bold uppercase tracking-widest text-slate-600 dark:text-slate-400">
                          Fecha en que Entregó el Equipo <span className="text-rose-500">*</span>
                        </label>
                        <input 
                          type="date"
                          required
                          value={reassignFormData.fechaFinAnterior}
                          onChange={(e) => setReassignFormData({ ...reassignFormData, fechaFinAnterior: e.target.value })}
                          className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2.5 text-xs font-medium text-slate-900 dark:text-white focus:border-rose-600 dark:focus:border-rose-500 focus:outline-none"
                        />
                        <span className="text-[10px] text-slate-500 dark:text-slate-400 mt-1 block">
                          Fecha en que finalizó su relación o devolvió el equipo.
                        </span>
                      </div>

                      <div>
                        <label className="mb-1.5 block text-[10px] font-bold uppercase tracking-widest text-slate-600 dark:text-slate-400">
                          Motivo de Conclusión de Custodia <span className="text-rose-500">*</span>
                        </label>
                        <select
                          required
                          value={reassignFormData.motivoFinAnterior}
                          onChange={(e) => setReassignFormData({ ...reassignFormData, motivoFinAnterior: e.target.value })}
                          className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2.5 text-xs font-medium text-slate-900 dark:text-white focus:border-rose-600 dark:focus:border-rose-500 focus:outline-none"
                        >
                          <option value="Baja / Salida de la empresa">Baja / Salida de la empresa</option>
                          <option value="Fin de proyecto o contrato">Fin de proyecto o contrato</option>
                          <option value="Cambio / Renovación de equipo">Cambio / Renovación de equipo</option>
                          <option value="Devolución voluntaria">Devolución voluntaria</option>
                          <option value="Reestructuración de área">Reestructuración de área</option>
                          <option value="Otro">Otro motivo</option>
                        </select>
                      </div>
                    </div>

                    <div>
                      <label className="mb-1.5 block text-[10px] font-bold uppercase tracking-widest text-slate-600 dark:text-slate-400">
                        Notas de Entrega del Colaborador Saliente
                      </label>
                      <input 
                        type="text"
                        value={reassignFormData.observacionesFinAnterior}
                        onChange={(e) => setReassignFormData({ ...reassignFormData, observacionesFinAnterior: e.target.value })}
                        className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2 text-xs font-medium text-slate-900 dark:text-white focus:border-rose-600 focus:outline-none"
                        placeholder="Ej. Entregó cargador original, equipo formateado y sin golpes."
                      />
                    </div>
                  </div>
                ) : (
                  <div className="p-4 rounded-2xl bg-blue-50/60 dark:bg-blue-950/20 border border-blue-100 dark:border-blue-900/40 text-xs text-blue-800 dark:text-blue-300 flex items-center gap-3">
                    <Package size={20} className="text-blue-600 dark:text-blue-400 shrink-0" />
                    <div>
                      <strong className="block font-bold">El equipo no tiene custodio activo actualmente</strong>
                      <span>Se registrará la asignación inicial directamente para el nuevo colaborador.</span>
                    </div>
                  </div>
                )}

                {/* PASO 2: ASIGNACIÓN A LA NUEVA PERSONA */}
                <div className="p-5 rounded-2xl bg-indigo-50/50 dark:bg-indigo-950/20 border border-indigo-100 dark:border-indigo-900/40 space-y-4">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className="w-6 h-6 rounded-full bg-indigo-600 text-white text-[11px] font-black flex items-center justify-center">
                        {viewingEquipo.usuarioAsignadoNombre ? '2' : '1'}
                      </span>
                      <h4 className="text-xs font-bold uppercase tracking-wider text-indigo-900 dark:text-indigo-300">
                        Nueva Asignación (Colaborador que Recibe el Equipo)
                      </h4>
                    </div>
                    <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase bg-indigo-100 dark:bg-indigo-900/60 text-indigo-800 dark:text-indigo-200 border border-indigo-200 dark:border-indigo-800">
                      Nuevo Custodio
                    </span>
                  </div>

                  {/* Selector Directorio vs Manual */}
                  <div className="p-1 bg-white dark:bg-slate-800 rounded-xl border border-indigo-100 dark:border-indigo-900/40 flex gap-1">
                    <button
                      type="button"
                      onClick={() => setReassignFormData(prev => ({ ...prev, manualUserEntry: false }))}
                      className={cn(
                        "flex-1 py-2 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer",
                        !reassignFormData.manualUserEntry 
                          ? "bg-indigo-600 text-white shadow-xs" 
                          : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                      )}
                    >
                      <UserCheck size={14} />
                      Directorio de Colaboradores
                    </button>
                    <button
                      type="button"
                      onClick={() => setReassignFormData(prev => ({ ...prev, manualUserEntry: true }))}
                      className={cn(
                        "flex-1 py-2 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer",
                        reassignFormData.manualUserEntry 
                          ? "bg-indigo-600 text-white shadow-xs" 
                          : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                      )}
                    >
                      <User size={14} />
                      Ingreso Manual (Nuevo Ingreso / Externo)
                    </button>
                  </div>

                  {!reassignFormData.manualUserEntry && (
                    <div className="space-y-1.5">
                      <label className="block text-[10px] font-bold uppercase tracking-widest text-indigo-800 dark:text-indigo-400">
                        Seleccionar Colaborador del Directorio
                      </label>
                      <select
                        value={reassignFormData.selectedUserId}
                        onChange={(e) => handleSelectReassignUser(e.target.value)}
                        className="w-full rounded-xl border border-indigo-200 dark:border-indigo-800 bg-white dark:bg-slate-800 px-3.5 py-2.5 text-xs font-medium text-slate-800 dark:text-slate-200 focus:border-indigo-600 focus:outline-none"
                      >
                        <option value="">-- Elige un colaborador o ingresa manualmente --</option>
                        {usuarios.map(u => (
                          <option key={u.id} value={u.id}>
                            {u.nombreCompleto} {u.puesto ? `(${u.puesto})` : ''} {u.area ? `- ${u.area}` : ''}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  <div>
                    <label className="mb-1.5 block text-[10px] font-bold uppercase tracking-widest text-slate-600 dark:text-slate-400">
                      Nombre Completo del Nuevo Titular <span className="text-rose-500">*</span>
                    </label>
                    <input 
                      type="text"
                      required
                      value={reassignFormData.nuevoUsuarioNombre}
                      onChange={(e) => setReassignFormData({ ...reassignFormData, nuevoUsuarioNombre: e.target.value })}
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-4 py-2.5 text-sm text-slate-900 dark:text-white focus:border-indigo-600 focus:outline-none font-sans font-medium"
                      placeholder="Ej. Ing. Carlos Mendoza Ruiz"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="mb-1.5 block text-[10px] font-bold uppercase tracking-widest text-slate-600 dark:text-slate-400">Tipo de Colaborador</label>
                      <select
                        value={reassignFormData.nuevoUsuarioTipo}
                        onChange={(e) => setReassignFormData({ ...reassignFormData, nuevoUsuarioTipo: e.target.value as any })}
                        className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2.5 text-xs text-slate-900 dark:text-white focus:border-indigo-600 focus:outline-none font-sans"
                      >
                        <option value="Interno">Interno</option>
                        <option value="Externo">Externo</option>
                        <option value="Prestador de Servicios">Prestador de Servicios</option>
                        <option value="Tercero">Tercero / Contratista</option>
                      </select>
                    </div>

                    <div>
                      <label className="mb-1.5 block text-[10px] font-bold uppercase tracking-widest text-slate-600 dark:text-slate-400">No. de Empleado</label>
                      <input 
                        type="text"
                        value={reassignFormData.nuevoUsuarioNoEmpleado}
                        onChange={(e) => setReassignFormData({ ...reassignFormData, nuevoUsuarioNoEmpleado: e.target.value })}
                        className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2.5 text-xs text-slate-900 dark:text-white focus:border-indigo-600 focus:outline-none font-mono font-bold"
                        placeholder="Ej. 10452"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="mb-1.5 block text-[10px] font-bold uppercase tracking-widest text-slate-600 dark:text-slate-400">Puesto / Cargo</label>
                      <input 
                        type="text"
                        value={reassignFormData.nuevoUsuarioPuesto}
                        onChange={(e) => setReassignFormData({ ...reassignFormData, nuevoUsuarioPuesto: e.target.value })}
                        className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2.5 text-xs text-slate-900 dark:text-white focus:border-indigo-600 focus:outline-none font-sans"
                        placeholder="Ej: Analista de Sistemas"
                      />
                    </div>

                    <div>
                      <label className="mb-1.5 block text-[10px] font-bold uppercase tracking-widest text-slate-600 dark:text-slate-400">Dirección o Área</label>
                      <input 
                        type="text"
                        value={reassignFormData.nuevoUsuarioDireccion}
                        onChange={(e) => setReassignFormData({ ...reassignFormData, nuevoUsuarioDireccion: e.target.value })}
                        className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2.5 text-xs text-slate-900 dark:text-white focus:border-indigo-600 focus:outline-none font-sans"
                        placeholder="Ej: Dirección de TI / Salud"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="mb-1.5 block text-[10px] font-bold uppercase tracking-widest text-slate-600 dark:text-slate-400">Ubicación Física / Sede</label>
                      <input 
                        type="text"
                        value={reassignFormData.nuevoUsuarioUbicacion}
                        onChange={(e) => setReassignFormData({ ...reassignFormData, nuevoUsuarioUbicacion: e.target.value })}
                        className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2.5 text-xs text-slate-900 dark:text-white focus:border-indigo-600 focus:outline-none font-sans"
                        placeholder="Ej: Corporativo Plaza Carso / Piso 3"
                      />
                    </div>

                    <div>
                      <label className="mb-1.5 block text-[10px] font-bold uppercase tracking-widest text-slate-600 dark:text-slate-400">Correo Electrónico (Opcional)</label>
                      <input 
                        type="email"
                        value={reassignFormData.nuevoUsuarioCorreo}
                        onChange={(e) => setReassignFormData({ ...reassignFormData, nuevoUsuarioCorreo: e.target.value })}
                        className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2.5 text-xs text-slate-900 dark:text-white focus:border-indigo-600 focus:outline-none font-sans"
                        placeholder="colaborador@fundacioncarlosslim.org"
                      />
                    </div>
                  </div>

                  {/* Fecha de Entrega a la Nueva Persona */}
                  <div className="p-4 rounded-xl bg-white dark:bg-slate-800/80 border border-indigo-200/80 dark:border-indigo-900/60 space-y-2">
                    <label className="block text-[10px] font-bold uppercase tracking-widest text-indigo-900 dark:text-indigo-300">
                      Fecha en que se Entregó al Nuevo Colaborador <span className="text-rose-500">*</span>
                    </label>
                    <input 
                      type="date"
                      required
                      value={reassignFormData.nuevaFechaInicio}
                      onChange={(e) => setReassignFormData({ ...reassignFormData, nuevaFechaInicio: e.target.value })}
                      className="w-full rounded-xl border border-indigo-200 dark:border-indigo-700 bg-slate-50 dark:bg-slate-900 px-3.5 py-2.5 text-xs font-bold text-slate-900 dark:text-white focus:border-indigo-600 focus:outline-none"
                    />
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-normal">
                      📅 Puedes registrar cualquier fecha en la que se le entregó el equipo a esta nueva persona (incluso días después de la entrega del colaborador anterior).
                    </p>
                  </div>

                  <div>
                    <label className="mb-1.5 block text-[10px] font-bold uppercase tracking-widest text-slate-600 dark:text-slate-400">
                      Observaciones de la Nueva Asignación
                    </label>
                    <textarea 
                      rows={2}
                      value={reassignFormData.observacionesNuevaAsignacion}
                      onChange={(e) => setReassignFormData({ ...reassignFormData, observacionesNuevaAsignacion: e.target.value })}
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2.5 text-xs text-slate-900 dark:text-white focus:border-indigo-600 focus:outline-none font-sans"
                      placeholder="Ej. Asignación por inicio de actividades en proyecto de TI."
                    />
                  </div>
                </div>

                {/* Footer Buttons */}
                <div className="pt-4 flex gap-4">
                  <button 
                    type="button"
                    disabled={isSavingReassign}
                    onClick={() => setIsReassignModalOpen(false)}
                    className="flex-1 rounded-xl border border-slate-200 dark:border-slate-700 py-3 text-sm font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer disabled:opacity-50"
                  >
                    Cancelar
                  </button>
                  <button 
                    type="submit"
                    disabled={isSavingReassign}
                    className="flex-[2] rounded-xl bg-indigo-600 py-3 font-bold text-white shadow-lg shadow-indigo-600/20 hover:bg-indigo-700 transition-all cursor-pointer flex items-center justify-center gap-2 disabled:opacity-50"
                  >
                    {isSavingReassign ? (
                      <>
                        <Loader2 size={16} className="animate-spin" />
                        Procesando Reasignación...
                      </>
                    ) : (
                      <>
                        <ArrowRightLeft size={16} />
                        Confirmar Reasignación de Equipo
                      </>
                    )}
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* MODAL: REGISTRAR DEVOLUCIÓN DE EQUIPO (FINALIZAR PERÍODO Y PASAR A DISPONIBLE) */}
      <AnimatePresence>
        {isReleaseModalOpen && viewingEquipo && (
          <div className="fixed inset-0 z-[200] flex items-center justify-center p-4 font-sans">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => !isSavingRelease && setIsReleaseModalOpen(false)}
              className="absolute inset-0 bg-slate-900/60 backdrop-blur-xs transition-opacity"
            />

            <motion.div 
              initial={{ scale: 0.95, opacity: 0, y: 15 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.95, opacity: 0, y: 15 }}
              className="relative w-full max-w-lg bg-white dark:bg-slate-900 rounded-[28px] border border-slate-100 dark:border-slate-800 shadow-2xl overflow-hidden flex flex-col z-10 font-sans"
            >
              {/* Header */}
              <div className="p-6 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between bg-amber-50/50 dark:bg-amber-950/20">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-400 flex items-center justify-center shrink-0">
                    <UserMinus size={20} />
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-slate-900 dark:text-white font-sans">
                      Registrar Devolución de Equipo
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 font-sans mt-0.5">
                      Concluye el período de custodia y regresa el equipo a disponible.
                    </p>
                  </div>
                </div>
                <button 
                  onClick={() => !isSavingRelease && setIsReleaseModalOpen(false)}
                  disabled={isSavingRelease}
                  className="rounded-xl p-2 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white cursor-pointer transition-colors disabled:opacity-50"
                >
                  <X size={18} />
                </button>
              </div>

              {/* Form Content */}
              <form onSubmit={handleExecuteRelease} className="p-6 space-y-5">
                {/* Info Card Colaborador actual */}
                <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/80 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      Custodio que Entrega el Activo
                    </span>
                    <span className="px-2 py-0.5 rounded text-[9px] font-bold uppercase bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300">
                      Fin de Período
                    </span>
                  </div>
                  <strong className="text-sm font-bold text-slate-900 dark:text-white block font-sans">
                    {viewingEquipo.usuarioAsignadoNombre}
                  </strong>
                  <div className="text-xs text-slate-500 dark:text-slate-400 flex flex-wrap gap-x-3 gap-y-1 font-sans">
                    <span>{(viewingEquipo as any).usuarioAsignadoPuesto || 'Sin puesto'}</span>
                    {viewingEquipo.area && <span>• {viewingEquipo.area}</span>}
                    <span>• {viewingEquipo.marca} {viewingEquipo.modelo}</span>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="mb-1.5 block text-[10px] font-bold uppercase tracking-widest text-slate-600 dark:text-slate-400">
                      Fecha de Entrega / Devolución <span className="text-rose-500">*</span>
                    </label>
                    <input 
                      type="date"
                      required
                      value={releaseFormData.fechaDevolucion}
                      onChange={(e) => setReleaseFormData({ ...releaseFormData, fechaDevolucion: e.target.value })}
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2.5 text-xs font-bold text-slate-900 dark:text-white focus:border-amber-600 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="mb-1.5 block text-[10px] font-bold uppercase tracking-widest text-slate-600 dark:text-slate-400">
                      Motivo de Devolución <span className="text-rose-500">*</span>
                    </label>
                    <select
                      required
                      value={releaseFormData.motivoDevolucion}
                      onChange={(e) => setReleaseFormData({ ...releaseFormData, motivoDevolucion: e.target.value })}
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2.5 text-xs font-medium text-slate-900 dark:text-white focus:border-amber-600 focus:outline-none"
                    >
                      <option value="Baja / Salida de la empresa">Baja / Salida de la empresa</option>
                      <option value="Fin de proyecto o contrato">Fin de proyecto o contrato</option>
                      <option value="Cambio / Renovación de equipo">Cambio / Renovación de equipo</option>
                      <option value="Devolución voluntaria">Devolución voluntaria</option>
                      <option value="Reubicación de puesto">Reubicación de puesto</option>
                      <option value="Otro">Otro motivo</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="mb-1.5 block text-[10px] font-bold uppercase tracking-widest text-slate-600 dark:text-slate-400">
                    Estado Físico y Observaciones de Entrega
                  </label>
                  <textarea 
                    rows={3}
                    value={releaseFormData.observaciones}
                    onChange={(e) => setReleaseFormData({ ...releaseFormData, observaciones: e.target.value })}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2.5 text-xs text-slate-900 dark:text-white focus:border-amber-600 focus:outline-none font-sans"
                    placeholder="Ej. El colaborador entregó el equipo con cargador y accesorios en buen estado físico."
                  />
                </div>

                {/* Banner de acceso rápido a Reasignación */}
                <div className="p-3.5 rounded-xl bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-100 dark:border-indigo-900/40 flex items-center justify-between gap-3 text-xs">
                  <div className="text-indigo-950 dark:text-indigo-300">
                    <strong className="block font-bold">¿Ya tienes a quién entregarle este equipo?</strong>
                    <span className="text-[11px] text-indigo-700/80 dark:text-indigo-400/80">
                      Puedes transferirlo directamente a un nuevo colaborador.
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setIsReleaseModalOpen(false);
                      handleOpenReassignModal();
                    }}
                    className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs whitespace-nowrap cursor-pointer transition-colors shadow-xs"
                  >
                    Ir a Reasignación
                  </button>
                </div>

                {/* Footer Buttons */}
                <div className="pt-2 flex gap-3">
                  <button 
                    type="button"
                    disabled={isSavingRelease}
                    onClick={() => setIsReleaseModalOpen(false)}
                    className="flex-1 rounded-xl border border-slate-200 dark:border-slate-700 py-2.5 text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer disabled:opacity-50"
                  >
                    Cancelar
                  </button>
                  <button 
                    type="submit"
                    disabled={isSavingRelease}
                    className="flex-[2] rounded-xl bg-amber-600 hover:bg-amber-700 py-2.5 text-xs font-bold text-white shadow-md shadow-amber-600/20 transition-all cursor-pointer flex items-center justify-center gap-2 disabled:opacity-50"
                  >
                    {isSavingRelease ? (
                      <>
                        <Loader2 size={15} className="animate-spin" />
                        Registrando Devolución...
                      </>
                    ) : (
                      <>
                        <UserMinus size={15} />
                        Confirmar Devolución (Regresar a Inventario)
                      </>
                    )}
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
      <AnimatePresence>
        {isAiModalOpen && viewingEquipo && (
          <div className="fixed inset-0 z-[200] flex items-center justify-center p-4 md:p-6 font-sans">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm"
              onClick={() => setIsAiModalOpen(false)}
            />

            <motion.div 
              initial={{ scale: 0.95, opacity: 0, y: 20 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.95, opacity: 0, y: 20 }}
              className="relative w-full max-w-4xl max-h-[90vh] bg-white dark:bg-slate-900 rounded-[32px] shadow-2xl overflow-hidden flex flex-col z-10 border border-slate-100 dark:border-slate-800"
            >
              {/* Header */}
              <div className="bg-slate-900 dark:bg-slate-950 px-8 py-5 flex items-center justify-between border-b border-slate-800">
                <div className="flex items-center gap-3">
                  <div className="bg-indigo-500/20 p-2 rounded-xl border border-indigo-500/30">
                    <Sparkles className="text-indigo-400 animate-pulse" size={20} />
                  </div>
                  <div>
                    <h3 className="text-lg font-bold text-white font-sans leading-none">Interpretación IA de Equipo</h3>
                    <p className="text-[11px] text-slate-400 mt-1 font-mono">
                      {viewingEquipo.marca} {viewingEquipo.modelo} • S/N: {viewingEquipo.numeroSerie || viewingEquipo.serviceTag}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {isAdmin && aiReportInterpretation && !aiReportLoading && (
                    <button
                      onClick={downloadReportPDF}
                      disabled={pdfDownloading}
                      className="flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white hover:bg-indigo-700 active:bg-indigo-800 disabled:bg-indigo-700/50 transition-colors shadow-lg shadow-indigo-600/20 cursor-pointer"
                    >
                      {pdfDownloading ? (
                        <>
                          <Loader2 className="animate-spin" size={14} />
                          <span>Generando PDF...</span>
                        </>
                      ) : (
                        <>
                          <FileText size={14} />
                          <span>Descargar PDF</span>
                        </>
                      )}
                    </button>
                  )}
                  <button 
                    onClick={() => setIsAiModalOpen(false)}
                    className="rounded-xl p-2 text-slate-400 hover:bg-slate-800 hover:text-white transition-colors cursor-pointer"
                  >
                    <X size={20} />
                  </button>
                </div>
              </div>

              {/* Main Container */}
              <div className="flex-1 overflow-y-auto bg-slate-50 dark:bg-slate-950/80 p-6 md:p-8">
                {aiReportLoading ? (
                  <div className="flex flex-col items-center justify-center py-20 text-center">
                    <div className="relative mb-6">
                      <div className="absolute inset-0 bg-indigo-100 dark:bg-indigo-950/50 rounded-full blur-xl animate-ping opacity-60 w-16 h-16" />
                      <div className="relative bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-100 dark:border-indigo-900 p-5 rounded-full flex items-center justify-center shadow-inner">
                        <Sparkles className="text-indigo-600 dark:text-indigo-400 animate-spin" size={32} />
                      </div>
                    </div>
                    <h4 className="text-lg font-bold text-slate-800 dark:text-white font-sans mb-1.5 animate-pulse">Consultando con la Inteligencia Artificial</h4>
                    <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md leading-relaxed font-sans">
                      Gemini está evaluando las especificaciones del hardware, el historial de asignaciones, fallas reportadas y la vigencia de garantías del activo tecnológico para formular un dictamen profesional...
                    </p>
                    <div className="w-56 bg-slate-200 dark:bg-slate-800 h-1.5 rounded-full mt-6 overflow-hidden">
                      <div className="bg-indigo-600 h-full rounded-full animate-[shimmer_1.5s_infinite] w-2/3" />
                    </div>
                  </div>
                ) : (
                  <div className="max-w-3xl mx-auto">
                    {/* Contenedor del Reporte a Capturar */}
                    <div 
                      id="ai-report-pdf-capture" 
                      className="bg-white dark:bg-slate-900 rounded-2xl shadow-sm border border-slate-100 dark:border-slate-800 p-8 md:p-12 items-stretch"
                    >
                      {/* Cabecera del Documento PDF */}
                      <div className="border-b-2 border-slate-900 dark:border-slate-700 pb-6 mb-8 flex justify-between items-start">
                        <div>
                          <span className="text-[10px] font-black uppercase tracking-widest text-indigo-600 dark:text-indigo-400 leading-none block mb-1">
                            Fundación Carlos Slim
                          </span>
                          <h1 className="text-xl font-black text-slate-950 dark:text-white font-sans tracking-tight leading-none">
                            Oficina de Infraestructura TI
                          </h1>
                          <p className="text-[10px] text-slate-400 dark:text-slate-500 font-mono mt-1">
                            SOPORTE TÉCNICO & CONTROL DE ACTIVOS
                          </p>
                        </div>
                        <div className="text-right">
                          <span className="inline-block bg-slate-900 dark:bg-slate-800 text-white rounded-lg px-3 py-1 text-[10px] font-bold font-mono border border-transparent dark:border-slate-700">
                            REPORTE DE ACTIVO IA
                          </span>
                          <p className="text-[10px] text-slate-500 dark:text-slate-400 font-sans mt-1.5">
                            Fecha: {new Date().toLocaleDateString('es-MX', { year: 'numeric', month: 'long', day: 'numeric' })}
                          </p>
                        </div>
                      </div>

                      {/* Info resumida sobre el activo para el PDF */}
                      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 bg-slate-50/75 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800 p-4 rounded-xl mb-6">
                        <div>
                          <span className="text-[8px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-widest block">Activo</span>
                          <span className="text-xs font-extrabold text-slate-800 dark:text-slate-100 truncate block">{viewingEquipo.marca} {viewingEquipo.modelo}</span>
                        </div>
                        <div>
                          <span className="text-[8px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-widest block">No. de Serie / Service Tag</span>
                          <span className="text-xs font-bold text-slate-600 dark:text-slate-300 font-mono truncate block">{viewingEquipo.numeroSerie || viewingEquipo.serviceTag || 'S/N'}</span>
                        </div>
                        <div>
                          <span className="text-[8px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-widest block">Asignado Actual</span>
                          <span className="text-xs font-extrabold text-slate-800 dark:text-slate-100 truncate block">{viewingEquipo.usuarioAsignadoNombre || 'Disponible en Stock'}</span>
                        </div>
                        <div>
                          <span className="text-[8px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-widest block">Antigüedad</span>
                          <span className="text-xs font-bold text-slate-600 dark:text-slate-300 truncate block">{getAgeString(viewingEquipo) || 'No registrada'}</span>
                        </div>
                      </div>

                      {/* Cuerpo del Reporte Modelado por IA */}
                      <div className="prose prose-slate dark:prose-invert max-w-none text-slate-800 dark:text-slate-200 leading-relaxed text-sm">
                        <Markdown
                          components={{
                            h1: ({ ...props }) => (
                              <h1 className="text-sm font-bold text-indigo-950 dark:text-indigo-300 mt-6 mb-3 border-b border-indigo-100 dark:border-indigo-900/60 pb-1.5 flex items-center gap-2 font-sans uppercase tracking-wide" {...props} />
                            ),
                            h2: ({ ...props }) => (
                              <h2 className="text-xs font-bold text-indigo-900 dark:text-indigo-300 mt-5 mb-2.5 flex items-center gap-1.5 font-sans" {...props} />
                            ),
                            h3: ({ ...props }) => (
                              <h3 className="text-xs font-bold text-slate-800 dark:text-slate-200 mt-4 mb-2 font-sans" {...props} />
                            ),
                            p: ({ ...props }) => (
                              <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed mb-3 font-sans" {...props} />
                            ),
                            ul: ({ ...props }) => (
                              <ul className="list-disc pl-5 my-2.5 text-xs text-slate-700 dark:text-slate-300 space-y-1.5 font-sans" {...props} />
                            ),
                            ol: ({ ...props }) => (
                              <ol className="list-decimal pl-5 my-2.5 text-xs text-slate-700 dark:text-slate-300 space-y-1.5 font-sans" {...props} />
                            ),
                            li: ({ ...props }) => (
                              <li className="text-xs font-sans mb-1 text-slate-700 dark:text-slate-300" {...props} />
                            ),
                            strong: ({ ...props }) => (
                              <strong className="font-extrabold text-slate-950 dark:text-white font-sans" {...props} />
                            ),
                            blockquote: ({ ...props }) => (
                              <blockquote className="border-l-4 border-indigo-500 bg-indigo-50/40 dark:bg-indigo-950/40 p-3 rounded-r-xl my-3 text-xs text-slate-700 dark:text-slate-300 italic font-medium font-sans" {...props} />
                            ),
                            table: ({ ...props }) => (
                              <div className="overflow-x-auto my-3 rounded-xl border border-slate-200 dark:border-slate-700">
                                <table className="w-full text-left border-collapse text-[11px] text-slate-600 dark:text-slate-300" {...props} />
                              </div>
                            ),
                            thead: ({ ...props }) => (
                              <thead className="bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-200 font-bold uppercase tracking-widest text-[8px] border-b border-slate-200 dark:border-slate-700 font-sans" {...props} />
                            ),
                            tbody: ({ ...props }) => (
                              <tbody className="divide-y divide-slate-100 dark:divide-slate-800" {...props} />
                            ),
                            tr: ({ ...props }) => (
                              <tr className="hover:bg-slate-50/35 dark:hover:bg-slate-800/40 transition-colors" {...props} />
                            ),
                            th: ({ ...props }) => (
                              <th className="px-2 py-2 font-bold font-sans text-slate-800 dark:text-slate-200" {...props} />
                            ),
                            td: ({ ...props }) => (
                              <td className="px-2 py-2 font-sans text-slate-700 dark:text-slate-300" {...props} />
                            ),
                          }}
                        >
                          {aiReportInterpretation}
                        </Markdown>
                      </div>

                      {/* Pie de Firma del Reporte */}
                      <div className="mt-12 pt-8 border-t border-slate-200 dark:border-slate-800 flex justify-between items-center text-[10px] text-slate-400 dark:text-slate-500 font-sans">
                        <div>
                          Reporte generado por Inteligencia Artificial y validado por los sistemas de auditoría interna.
                        </div>
                        <div className="font-mono text-right">
                          ID-ACTIVO: {viewingEquipo.id}
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}

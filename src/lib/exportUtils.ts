import * as XLSX from 'xlsx';
import { Equipo } from '../types';
import { formatDate } from './utils';

// Helper to safely format dates for export
export const safeExportDate = (val: any): string => {
  if (!val) return 'N/A';
  if (typeof val === 'string' && val.trim() !== '') {
    if (val.includes('-')) {
      const parts = val.split('T')[0].split('-');
      if (parts.length === 3) {
        return `${parts[2]}/${parts[1]}/${parts[0]}`; // DD/MM/YYYY
      }
    }
    return formatDate(val);
  }
  if (val.toDate && typeof val.toDate === 'function') {
    return formatDate(val.toDate());
  }
  if (val.seconds) {
    return formatDate(new Date(val.seconds * 1000));
  }
  if (val instanceof Date) {
    return formatDate(val);
  }
  return String(val);
};

// Builds complete export record with 100% of Equipo registered fields
export const buildEquipoFullExportData = (e: Equipo) => {
  return {
    'ID Sistema': e.id || 'N/A',
    'Nombre Equipo / Hostname': e.nombreEquipo || 'N/A',
    'Service Tag': e.serviceTag || 'N/A',
    'Número de Serie': e.numeroSerie || 'N/A',
    'Marca': e.marca || 'N/A',
    'Modelo': e.modelo || 'N/A',
    'Estado': e.estado || 'N/A',
    'Operatividad': e.operatividad || 'Operativo',
    
    // Especificaciones Técnicas
    'Procesador': e.procesador || 'N/A',
    'Marca Procesador': e.procesadorMarca || 'N/A',
    'Familia Procesador': e.procesadorFamilia || 'N/A',
    'Velocidad Procesador': e.procesadorVelocidad || 'N/A',
    'Memoria RAM': e.ram || 'N/A',
    'Tipo RAM': e.ramTipo || 'N/A',
    'Tipo Almacenamiento': e.tipoAlmacenamiento || 'N/A',
    'Capacidad Almacenamiento': e.capacidadAlmacenamiento || 'N/A',
    'Tamaño Pantalla': e.tamanoPantalla || 'N/A',
    'Sistema Operativo': e.sistemaOperativo || 'N/A',
    
    // Asignación y Ubicación
    'Usuario Asignado': e.usuarioAsignadoNombre || 'No asignado',
    'Puesto Usuario': e.usuarioAsignadoPuesto || 'N/A',
    'No. Empleado': e.usuarioAsignadoNoEmpleado || 'N/A',
    'Tipo Usuario': e.usuarioAsignadoTipo || 'N/A',
    'Área': e.area || 'N/A',
    'Ubicación / Sede': e.ubicacion || 'N/A',
    'Fecha Inicio Asignación': e.fechaInicioAsignacion ? safeExportDate(e.fechaInicioAsignacion) : 'N/A',
    'Fecha Fin Asignación': e.fechaFinAsignacion ? safeExportDate(e.fechaFinAsignacion) : 'N/A',
    'Carta Responsiva': e.cartaResponsivaNombre || (e.cartaResponsivaUrl ? 'Adjunta' : 'No'),

    // Garantía
    'Fecha de Compra': e.fechaCompra ? safeExportDate(e.fechaCompra) : 'N/A',
    'Fecha Inicio Garantía': e.fechaInicioGarantia ? safeExportDate(e.fechaInicioGarantia) : 'N/A',
    'Vencimiento Garantía': e.fechaVencimientoGarantia ? safeExportDate(e.fechaVencimientoGarantia) : 'N/A',
    'Tipo Garantía': e.tipoGarantia || 'N/A',
    'Proveedor Garantía': e.proveedorGarantia || 'N/A',

    // Facturación y Adquisición
    'Número Factura': e.numeroFactura || 'N/A',
    'Fecha Factura': e.fechaFactura ? safeExportDate(e.fechaFactura) : 'N/A',
    'Proveedor / Vendedor': e.proveedor || 'N/A',
    'Costo (MXN)': e.costo ? Number(e.costo) : 0,
    'Moneda': e.moneda || 'MXN',
    'Factura Adjunta': e.nombreFactura || (e.urlFactura ? 'Adjunta' : 'No'),

    // Póliza de Seguro
    'Número Póliza': e.numeroPoliza || 'N/A',
    'Aseguradora': e.aseguradora || 'N/A',
    'Inicio Vigencia Póliza': e.vigenciaPolizaInicio ? safeExportDate(e.vigenciaPolizaInicio) : 'N/A',
    'Fin Vigencia Póliza': e.vigenciaPolizaFin || e.fechaVencimientoPoliza ? safeExportDate(e.vigenciaPolizaFin || e.fechaVencimientoPoliza) : 'N/A',

    // Antivirus / Protección
    'Tiene Antivirus': e.tieneAntivirus ? 'Sí' : 'No',
    'Marca Antivirus': e.antivirusMarca || 'N/A',
    'Aplicativo Antivirus': e.antivirusAplicativo || 'N/A',
    'Vigencia Antivirus': e.antivirusVigencia || 'N/A',

    // Observaciones y Registro
    'Observaciones': e.observaciones || '',
    'Creado Por': e.creadoPor || 'N/A',
    'Fecha Registro': e.creadoEn ? safeExportDate(e.creadoEn) : 'N/A',
    'Última Actualización': e.actualizadoEn ? safeExportDate(e.actualizadoEn) : 'N/A'
  };
};

// Generates XLSX with automatic column width calculation
export const createAndDownloadXlsx = (data: Record<string, any>[], sheetName: string, fileName: string) => {
  const ws = XLSX.utils.json_to_sheet(data);

  if (data.length > 0) {
    const colWidths = Object.keys(data[0]).map(key => {
      const maxLen = Math.max(
        key.length,
        ...data.map(row => String(row[key] ?? '').length)
      );
      return { wch: Math.min(Math.max(maxLen + 3, 12), 60) };
    });
    ws['!cols'] = colWidths;
  }

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, sheetName);
  XLSX.writeFile(wb, `${fileName}.xlsx`);
};

// Generates CSV with UTF-8 BOM for perfect compatibility with Excel and external audit tools
export const createAndDownloadCsv = (data: Record<string, any>[], fileName: string) => {
  if (!data || data.length === 0) {
    alert("No hay datos para exportar.");
    return;
  }
  const ws = XLSX.utils.json_to_sheet(data);
  const csvContent = XLSX.utils.sheet_to_csv(ws);
  // Prepend UTF-8 Byte Order Mark (BOM) \uFEFF for proper Spanish character rendering in Excel/Auditing tools
  const blob = new Blob(['\uFEFF' + csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.setAttribute('href', url);
  link.setAttribute('download', `${fileName}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
};

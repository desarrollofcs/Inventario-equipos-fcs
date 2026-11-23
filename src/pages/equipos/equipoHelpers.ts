/**
 * Funciones puras de apoyo para la pantalla de Equipos.
 * No dependen de estado de React, por lo que pueden probarse de forma aislada.
 */

export const FIELD_LABELS: Record<string, string> = {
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

export const computeFieldDiffs = (oldData: any, newData: any) => {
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

export const parseAnyDate = (val: any): Date | null => {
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

// Calcula la antigüedad del equipo en años o meses
export const getAgeInfo = (equipo: any) => {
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

export const getAgeString = (equipo: any) => {
  const info = getAgeInfo(equipo);
  return info.sourceLabel ? info.text : null;
};

export const calculateCustodyDuration = (startDateStr?: string, endDateStr?: string) => {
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

export const isPedroCarrasco = (nombre: string | undefined | null) => {
  if (!nombre) return false;
  const n = String(nombre).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  return n.includes('pedro carrasco');
};

export const getAvatarStyles = (name: string) => {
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

// Miniatura para marcas de computadoras
export const getBrandThumbnail = (brand: string) => {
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

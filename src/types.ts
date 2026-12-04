export type EquipmentStatus = 'En uso' | 'Disponible' | 'En reparación' | 'Dado de baja';
export type UserRole = 'Administrador' | 'Soporte TI' | 'Consulta';
export type AlertLevel = 'Alta' | 'Media' | 'Baja';

export interface HistorialAsignacion {
  usuarioId: string;
  usuarioNombre: string;
  usuarioAsignado?: string;
  fechaInicio: any;
  fechaFin?: any;
  motivo?: string;
  puesto?: string;
  direccion?: string;
  noEmpleado?: string;
  tipo?: string;
  correo?: string;
}

export interface HistorialPoliza {
  id: string;
  numeroPoliza: string;
  aseguradora: string;
  vigenciaPolizaInicio: string;
  vigenciaPolizaFin: string;
  observaciones?: string;
  creadoEn?: string;
}

export interface TicketRef {
  id: string;
  folio: string;
  tipo: string;
  estado: string;
  fechaApertura: any;
  resumen: string;
}

export interface Equipo {
  id: string;
  nombreEquipo?: string; // Nombre identificador o hostname del equipo
  serviceTag: string;
  numeroSerie: string;
  marca: string;
  modelo: string;
  
  // Especificaciones Técnicas
  procesador: string;
  procesadorMarca?: string;
  procesadorFamilia?: string;
  procesadorVelocidad?: string;
  ram: string;
  ramTipo?: string;
  tipoAlmacenamiento: string;
  capacidadAlmacenamiento: string;
  tamanoPantalla: string;
  sistemaOperativo?: string;
  
  estado: EquipmentStatus;
  operatividad?: 'Operativo' | 'No Operativo';
  
  // Asignación
  estaAsignado?: boolean;
  usuarioAsignadoId?: string;
  usuarioAsignadoNombre?: string;
  area?: string;
  ubicacion?: string;
  historialAsignaciones?: HistorialAsignacion[];
  usuarioAsignadoDireccion?: string;
  fechaInicioAsignacion?: string;
  fechaFinAsignacion?: string;
  usuarioAsignadoPuesto?: string;
  usuarioAsignadoTipo?: string;
  usuarioAsignadoNoEmpleado?: string;
  cartaResponsivaUrl?: string;
  cartaResponsivaNombre?: string;
  
  // Garantía
  tieneGarantia?: boolean;
  fechaCompra?: string;
  fechaInicioGarantia?: string;
  fechaVencimientoGarantia?: string;
  tipoGarantia?: string;
  proveedorGarantia?: string;
  
  // Adquisición (Facturación y Pagos)
  numeroFactura?: string;
  fechaFactura?: string;
  fechaPago?: string;
  estadoPago?: 'Pagado' | 'Pendiente' | 'En proceso' | 'Cancelado';
  metodoPago?: string;
  folioFiscalUUID?: string;
  ordenCompra?: string;
  rfcProveedor?: string;
  proveedor?: string;
  costo?: number;
  moneda?: string;
  urlFactura?: string;
  nombreFactura?: string;
  
  // Póliza de Seguro
  tienePolizaSeguro?: boolean;
  numeroPoliza?: string;
  aseguradora?: string;
  vigenciaPolizaInicio?: string;
  vigenciaPolizaFin?: string;
  fechaVencimientoPoliza?: string; // Legacy field match
  historialPolizas?: HistorialPoliza[];
  
  // Protección de Antivirus
  tieneAntivirus?: boolean;
  antivirusTieneVigencia?: boolean;
  antivirusMarca?: string;
  antivirusAplicativo?: string;
  antivirusVigencia?: string;
  
  observaciones?: string;
  creadoPor: string;
  creadoEn: any;
  actualizadoEn: any;
}

export interface Usuario {
  id: string;
  nombreCompleto: string;
  correo: string;
  telefono?: string;
  area?: string;
  puesto?: string;
  direccion?: string;
  rol: UserRole;
  estado: 'activo' | 'inactivo';
  equipoAsignadoId?: string;
  fechaCreacion?: any;
  ultimoAcceso?: any;
  ultimaIp?: string;
  ultimaUbicacion?: string;
  ultimoDispositivo?: string;
  fotoPerfil?: string;
  /** ID del usuario en Salud Inteligente; lo fija el servidor al iniciar sesión. */
  idSaludInteligente?: string;
}

export interface HistorialConexion {
  id: string;
  usuarioId: string;
  usuarioNombre: string;
  usuarioCorreo: string;
  usuarioRol?: string;
  ipPublica: string;
  ubicacion: string;
  ciudad?: string;
  region?: string;
  pais?: string;
  isp?: string;
  dispositivo?: string;
  userAgent?: string;
  fecha: any;
  metodo?: string;
}

export interface Historial {
  id: string;
  equipoId: string;
  accion: string;
  descripcion: string;
  usuarioResponsable: string;
  fecha: any;
}

export interface Alerta {
  id: string;
  equipoId: string;
  tipoAlerta: string;
  nivelAlerta: AlertLevel;
  mensaje: string;
  fechaVencimiento?: string;
  diasRestantes?: number;
  estado: string;
  creadaEn: any;
}

export interface FacturaGroup {
  id: string;
  numeroFactura: string;
  proveedor: string;
  rfcProveedor?: string;
  folioFiscalUUID?: string;
  fechaFactura: string;
  fechaPago?: string;
  estadoPago: 'Pagado' | 'Pendiente' | 'En proceso' | 'Cancelado';
  metodoPago?: string;
  urlFactura?: string;
  nombreFactura?: string;
  moneda: string;
  totalMonto: number;
  equipos: Equipo[];
}

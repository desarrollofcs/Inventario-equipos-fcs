/**
 * Client-Side Field Security & Payload Sanitizer (Mejora de Seguridad #8)
 * 
 * Previene el 'Mass Assignment' y asegura que nunca se envíen campos inmutables,
 * campos administrativos no autorizados o IDs incrustados en escrituras a Firestore o API.
 */

export const IMMUTABLE_EQUIPO_FIELDS = [
  'id',
  'serviceTag',
  'numeroSerie',
  'creadoPor',
  'creadoEn',
  'createdAt',
  'createdBy'
];

export const IMMUTABLE_USER_FIELDS = [
  'id',
  'correo',
  'email',
  'fechaCreacion',
  'createdAt'
];

export const SECURITY_USER_FIELDS = [
  'rol',
  'role',
  'isAdmin',
  'permissions',
  'estado'
];

/**
 * Sanitiza un objeto de equipo para actualización, excluyendo campos inmutables y de creación.
 */
export function sanitizeEquipoUpdatePayload<T extends Record<string, any>>(data: T): Record<string, any> {
  const allowedKeys = [
    'nombreEquipo',
    'marca',
    'modelo',
    'procesador',
    'procesadorMarca',
    'procesadorFamilia',
    'procesadorVelocidad',
    'ram',
    'ramTipo',
    'tipoAlmacenamiento',
    'capacidadAlmacenamiento',
    'tamanoPantalla',
    'sistemaOperativo',
    'estado',
    'operatividad',
    'estaAsignado',
    'usuarioAsignadoId',
    'usuarioAsignadoNombre',
    'usuarioAsignadoCorreo',
    'area',
    'ubicacion',
    'usuarioAsignadoDireccion',
    'usuarioAsignadoPuesto',
    'usuarioAsignadoTipo',
    'usuarioAsignadoNoEmpleado',
    'fechaInicioAsignacion',
    'fechaFinAsignacion',
    'cartaResponsivaUrl',
    'cartaResponsivaNombre',
    'historialAsignaciones',
    'tieneGarantia',
    'fechaCompra',
    'fechaInicioGarantia',
    'fechaVencimientoGarantia',
    'tipoGarantia',
    'proveedorGarantia',
    'numeroFactura',
    'fechaFactura',
    'fechaPago',
    'estadoPago',
    'metodoPago',
    'folioFiscalUUID',
    'ordenCompra',
    'rfcProveedor',
    'proveedor',
    'costo',
    'moneda',
    'urlFactura',
    'nombreFactura',
    'tienePolizaSeguro',
    'numeroPoliza',
    'aseguradora',
    'vigenciaPolizaInicio',
    'vigenciaPolizaFin',
    'fechaVencimientoPoliza',
    'historialPolizas',
    'tieneAntivirus',
    'antivirusTieneVigencia',
    'antivirusMarca',
    'antivirusAplicativo',
    'antivirusVigencia',
    'observaciones'
  ];

  const sanitized: Record<string, any> = {};
  for (const key of allowedKeys) {
    if (key in data && data[key] !== undefined) {
      sanitized[key] = data[key];
    }
  }
  return sanitized;
}

/**
 * Sanitiza un payload de perfil propio (Self Profile), bloqueando estrictamente
 * rol, estado, permisos o correo.
 */
export function sanitizeSelfProfilePayload<T extends Record<string, any>>(data: T): Record<string, any> {
  const allowedKeys = [
    'nombreCompleto',
    'telefono',
    'puesto',
    'direccion',
    'fotoPerfil'
  ];

  const sanitized: Record<string, any> = {};
  for (const key of allowedKeys) {
    if (key in data && data[key] !== undefined) {
      sanitized[key] = data[key];
    }
  }
  return sanitized;
}

/**
 * Sanitiza un payload de usuario para edición por Administrador.
 */
export function sanitizeAdminUserPayload<T extends Record<string, any>>(data: T): Record<string, any> {
  const allowedKeys = [
    'nombreCompleto',
    'telefono',
    'area',
    'puesto',
    'direccion',
    'rol',
    'estado',
    'fotoPerfil',
    'equipoAsignadoId'
  ];

  const sanitized: Record<string, any> = {};
  for (const key of allowedKeys) {
    if (key in data && data[key] !== undefined) {
      sanitized[key] = data[key];
    }
  }
  return sanitized;
}

import { Request, Response, NextFunction } from "express";

/**
 * CLASIFICACIÓN DE CAMPOS SEGÚN MEJORA DE SEGURIDAD #8
 * 
 * A. EDITABLE: Modificable en operaciones ordinarias según rol.
 * B. EDITABLE RESTRINGIDO: Modificable solo por roles autorizados (Soporte TI / Admin).
 * C. INMUTABLE: Definido en la creación, jamás modificable (ej: serviceTag, numeroSerie, creadoPor, creadoEn, id, folio).
 * D. BACKEND ONLY: Controlado exclusivamente por el servidor (timestamps, usuario autenticado, telemetría).
 * E. SEGURIDAD: Control de acceso y privilegios (rol, estado, isAdmin, permissions, email/correo).
 */

export const IMMUTABLE_FIELDS = [
  "id",
  "serviceTag",
  "numeroSerie",
  "creadoPor",
  "creadoEn",
  "createdAt",
  "createdBy",
  "folio",
  "fechaCreacion"
];

export const BACKEND_ONLY_FIELDS = [
  "actualizadoEn",
  "updatedAt",
  "actualizadoPor",
  "updatedBy",
  "ultimoAcceso",
  "ultimaIp",
  "ultimaUbicacion",
  "ultimoDispositivo"
];

export const SECURITY_USER_FIELDS = [
  "rol",
  "role",
  "isAdmin",
  "permissions",
  "estado",
  "correo",
  "email",
  "area" // El área determina alcance y permisos; solo administradores pueden cambiarla
];

// Allowlists por entidad y operación
export const EQUIPO_CREATE_ALLOWLIST = [
  "nombreEquipo",
  "serviceTag",
  "numeroSerie",
  "marca",
  "modelo",
  "procesador",
  "procesadorMarca",
  "procesadorFamilia",
  "procesadorVelocidad",
  "ram",
  "ramTipo",
  "tipoAlmacenamiento",
  "capacidadAlmacenamiento",
  "tamanoPantalla",
  "sistemaOperativo",
  "estado",
  "operatividad",
  "usuarioAsignadoId",
  "usuarioAsignadoNombre",
  "area",
  "ubicacion",
  "usuarioAsignadoDireccion",
  "usuarioAsignadoPuesto",
  "usuarioAsignadoTipo",
  "usuarioAsignadoNoEmpleado",
  "fechaInicioAsignacion",
  "fechaFinAsignacion",
  "cartaResponsivaUrl",
  "cartaResponsivaNombre",
  "historialAsignaciones",
  "fechaCompra",
  "fechaInicioGarantia",
  "fechaVencimientoGarantia",
  "tipoGarantia",
  "proveedorGarantia",
  "numeroFactura",
  "fechaFactura",
  "fechaPago",
  "estadoPago",
  "metodoPago",
  "folioFiscalUUID",
  "ordenCompra",
  "rfcProveedor",
  "proveedor",
  "costo",
  "moneda",
  "urlFactura",
  "nombreFactura",
  "numeroPoliza",
  "aseguradora",
  "vigenciaPolizaInicio",
  "vigenciaPolizaFin",
  "fechaVencimientoPoliza",
  "historialPolizas",
  "tieneAntivirus",
  "antivirusMarca",
  "antivirusAplicativo",
  "antivirusVigencia",
  "observaciones"
];

export const EQUIPO_UPDATE_ALLOWLIST = [
  "nombreEquipo",
  "marca",
  "modelo",
  "procesador",
  "procesadorMarca",
  "procesadorFamilia",
  "procesadorVelocidad",
  "ram",
  "ramTipo",
  "tipoAlmacenamiento",
  "capacidadAlmacenamiento",
  "tamanoPantalla",
  "sistemaOperativo",
  "estado",
  "operatividad",
  "usuarioAsignadoId",
  "usuarioAsignadoNombre",
  "area",
  "ubicacion",
  "usuarioAsignadoDireccion",
  "usuarioAsignadoPuesto",
  "usuarioAsignadoTipo",
  "usuarioAsignadoNoEmpleado",
  "fechaInicioAsignacion",
  "fechaFinAsignacion",
  "cartaResponsivaUrl",
  "cartaResponsivaNombre",
  "historialAsignaciones",
  "fechaCompra",
  "fechaInicioGarantia",
  "fechaVencimientoGarantia",
  "tipoGarantia",
  "proveedorGarantia",
  "numeroFactura",
  "fechaFactura",
  "fechaPago",
  "estadoPago",
  "metodoPago",
  "folioFiscalUUID",
  "ordenCompra",
  "rfcProveedor",
  "proveedor",
  "costo",
  "moneda",
  "urlFactura",
  "nombreFactura",
  "numeroPoliza",
  "aseguradora",
  "vigenciaPolizaInicio",
  "vigenciaPolizaFin",
  "fechaVencimientoPoliza",
  "historialPolizas",
  "tieneAntivirus",
  "antivirusMarca",
  "antivirusAplicativo",
  "antivirusVigencia",
  "observaciones"
];

export const USER_SELF_UPDATE_ALLOWLIST = [
  "nombreCompleto",
  "telefono",
  "puesto",
  "direccion",
  "fotoPerfil"
];

export const USER_ADMIN_UPDATE_ALLOWLIST = [
  "nombreCompleto",
  "telefono",
  "area",
  "puesto",
  "direccion",
  "fotoPerfil",
  "rol",
  "estado",
  "equipoAsignadoId"
];

export const TICKET_CREATE_ALLOWLIST = [
  "equipoId",
  "folio",
  "tipo",
  "descripcion",
  "personalSoporte",
  "fechaTicket",
  "evidenciaUrl",
  "evidenciaNombre",
  "informeUrl",
  "informeNombre",
  "estado",
  "usuarioAsignadoNombre",
  "usuarioAsignadoId",
  "usuarioAsignadoNoEmpleado",
  "usuarioAsignadoPuesto"
];

export const TICKET_UPDATE_ALLOWLIST = [
  "tipo",
  "descripcion",
  "personalSoporte",
  "fechaTicket",
  "evidenciaUrl",
  "evidenciaNombre",
  "informeUrl",
  "informeNombre",
  "estado",
  "usuarioAsignadoNombre",
  "usuarioAsignadoId",
  "usuarioAsignadoNoEmpleado",
  "usuarioAsignadoPuesto"
];

export const CONFIG_UPDATE_ALLOWLIST = [
  "logoApp",
  "nombreInstitucion",
  "diasAlertaGarantia",
  "diasAlertaPoliza",
  "diasAlertaAntivirus"
];

export interface ValidationResult {
  isValid: boolean;
  rejectedFields: string[];
  sanitizedPayload: Record<string, any>;
  errorMessage?: string;
}

/**
 * Valida un payload contra una allowlist estricta y una lista de campos bloqueados.
 * Rechaza cualquier propiedad desconocida, inmutable o no permitida.
 */
export function validateAndSanitizePayload(
  payload: any,
  allowlist: string[],
  blockedFields: string[] = []
): ValidationResult {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return {
      isValid: false,
      rejectedFields: [],
      sanitizedPayload: {},
      errorMessage: "El cuerpo de la solicitud (payload) debe ser un objeto JSON válido."
    };
  }

  const incomingKeys = Object.keys(payload);
  const rejectedFields: string[] = [];
  const sanitizedPayload: Record<string, any> = {};

  const allowSet = new Set(allowlist);
  const blockSet = new Set(blockedFields);

  for (const key of incomingKeys) {
    // Si está explícitamente bloqueado (inmutable / backend only / seguridad)
    if (blockSet.has(key)) {
      rejectedFields.push(key);
      continue;
    }

    // Si no está en la allowlist
    if (!allowSet.has(key)) {
      rejectedFields.push(key);
      continue;
    }

    sanitizedPayload[key] = payload[key];
  }

  if (rejectedFields.length > 0) {
    return {
      isValid: false,
      rejectedFields,
      sanitizedPayload: {},
      errorMessage: `Se detectaron ${rejectedFields.length} campo(s) no autorizados, inmutables o no permitidos: [${rejectedFields.join(", ")}].`
    };
  }

  return {
    isValid: true,
    rejectedFields: [],
    sanitizedPayload
  };
}

/**
 * Middleware factory para validar payloads en Express endpoints
 */
export function createPayloadValidator(
  allowlist: string[],
  blockedFields: string[] = [...IMMUTABLE_FIELDS, ...BACKEND_ONLY_FIELDS, ...SECURITY_USER_FIELDS]
) {
  return (req: Request, res: Response, next: NextFunction) => {
    // Si es un objeto anidado (ej. req.body.payload o req.body directo)
    const targetPayload = req.body.equipo || req.body.usuario || req.body.ticket || req.body.config || req.body;

    const validation = validateAndSanitizePayload(targetPayload, allowlist, blockedFields);

    if (!validation.isValid) {
      return res.status(400).json({
        error: "FIELD_MANIPULATION_BLOCKED",
        code: "INVALID_FIELD_SUBMISSION",
        message: validation.errorMessage,
        rejectedFields: validation.rejectedFields,
        allowedFields: allowlist
      });
    }

    // Reemplaza o adjunta el payload sanitizado validado
    (req as any).sanitizedBody = validation.sanitizedPayload;
    next();
  };
}

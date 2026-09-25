import React, { createContext, useContext, useEffect, useState, useMemo, useCallback } from 'react';
import {
  collection,
  query,
  where,
  orderBy,
  getDocs,
  onSnapshot,
  doc,
  updateDoc,
  addDoc,
  deleteDoc,
  serverTimestamp,
  writeBatch
} from 'firebase/firestore';
import { db } from '../lib/firebase';
import { syncAlerts } from '../lib/alerts';
import { useAuth } from './AuthContext';
import { Equipo, Usuario, FacturaGroup, HistorialPoliza, EquipmentStatus } from '../types';

export interface WarrantyCalculatedInfo {
  status: 'vigente' | 'urgente_30' | 'proximo_90' | 'vencida' | 'sin_garantia';
  statusLabel: string;
  statusColor: string;
  badgeBg: string;
  daysRemaining: number;
  progressPercent: number;
  isExpired: boolean;
  hasWarranty: boolean;
}

export interface PolicyCalculatedInfo {
  status: 'vigente' | 'urgente_30' | 'proximo_90' | 'vencida' | 'sin_poliza';
  statusLabel: string;
  statusColor: string;
  badgeBg: string;
  daysRemaining: number;
  progressPercent: number;
  isExpired: boolean;
  hasPolicy: boolean;
}

export interface AntivirusCalculatedInfo {
  status: 'protegido' | 'por_vencer' | 'vencido' | 'sin_proteccion';
  statusLabel: string;
  statusColor: string;
  badgeBg: string;
  daysRemaining: number;
  isProtected: boolean;
}

export interface EnrichedEquipo extends Equipo {
  warrantyInfo: WarrantyCalculatedInfo;
  policyInfo: PolicyCalculatedInfo;
  paymentStatus: 'Pagado' | 'Pendiente' | 'En proceso' | 'Cancelado' | 'Sin Factura';
  antivirusInfo: AntivirusCalculatedInfo;
  assignedUserObj?: Usuario;
}

export interface AssetLifecycleSummary {
  totalEquipos: number;
  enUso: number;
  disponibles: number;
  enReparacion: number;
  dadosDeBaja: number;
  
  // Garantías
  garantiasVigentes: number;
  garantiasPorVencer: number;
  garantiasVencidas: number;
  garantiasSinRegistro: number;

  // Pólizas
  polizasVigentes: number;
  polizasPorVencer: number;
  polizasVencidas: number;
  polizasSinRegistro: number;

  // Facturación
  facturasPagadas: number;
  facturasPendientes: number;
  montoTotalFacturado: number;
  montoPendiente: number;

  // Antivirus / Salud
  antivirusProtegidos: number;
  antivirusAlertas: number;
  antivirusSinProteccion: number;

  // Usuarios
  totalUsuarios: number;
}

export interface AssetLifecycleContextType {
  equipos: Equipo[];
  usuarios: Usuario[];
  enrichedEquipos: EnrichedEquipo[];
  facturasAgrupadas: FacturaGroup[];
  summary: AssetLifecycleSummary;
  loading: boolean;
  error: string | null;
  lastSyncTime: Date | null;

  // Helper evaluators
  getDaysRemaining: (dateString?: string) => number;
  calculateWarrantyInfo: (e: Equipo) => WarrantyCalculatedInfo;
  calculatePolicyInfo: (e: Equipo) => PolicyCalculatedInfo;
  getPaymentStatus: (e: Equipo) => 'Pagado' | 'Pendiente' | 'En proceso' | 'Cancelado' | 'Sin Factura';
  getAntivirusInfo: (e: Equipo) => AntivirusCalculatedInfo;
  getAssignedEquiposForUser: (userIdOrName: string) => Equipo[];

  // Unified Mutators with Cross-Module Sync
  assignEquipo: (
    equipoId: string,
    usuario: {
      id?: string;
      nombreCompleto: string;
      area?: string;
      ubicacion?: string;
      puesto?: string;
      direccion?: string;
      noEmpleado?: string;
      rol?: string;
    },
    motivo?: string
  ) => Promise<void>;

  unassignEquipo: (equipoId: string, motivo?: string) => Promise<void>;

  updateEquipo: (
    equipoId: string,
    data: Partial<Equipo>,
    logAction?: string,
    logDesc?: string
  ) => Promise<void>;

  updateGarantia: (
    equipoId: string,
    data: {
      fechaInicioGarantia?: string;
      fechaVencimientoGarantia?: string;
      tipoGarantia?: string;
      proveedorGarantia?: string;
    }
  ) => Promise<void>;

  updatePoliza: (
    equipoId: string,
    data: {
      numeroPoliza?: string;
      aseguradora?: string;
      vigenciaPolizaInicio?: string;
      vigenciaPolizaFin?: string;
      observaciones?: string;
    }
  ) => Promise<void>;

  bulkUpdatePolizas: (
    equipoIds: string[],
    data: {
      numeroPoliza: string;
      aseguradora: string;
      vigenciaPolizaInicio: string;
      vigenciaPolizaFin: string;
      observaciones?: string;
    }
  ) => Promise<void>;

  updateFacturacion: (
    equipoIdOrIds: string | string[],
    data: {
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
    }
  ) => Promise<void>;

  updateAntivirus: (
    equipoId: string,
    data: {
      tieneAntivirus: boolean;
      antivirusMarca?: string;
      antivirusAplicativo?: string;
      antivirusVigencia?: string;
    }
  ) => Promise<void>;

  refresh: () => Promise<void>;
}

const AssetLifecycleContext = createContext<AssetLifecycleContextType | null>(null);

// Math helper for remaining days
export function getDaysRemaining(dateString?: string): number {
  if (!dateString) return 0;
  try {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const target = new Date(dateString);
    target.setHours(0, 0, 0, 0);
    const diffTime = target.getTime() - today.getTime();
    return Math.ceil(diffTime / (1000 * 60 * 60 * 24));
  } catch {
    return 0;
  }
}

export function calculateWarrantyInfo(e: Equipo): WarrantyCalculatedInfo {
  if (!e.fechaVencimientoGarantia && !e.fechaInicioGarantia) {
    return {
      status: 'sin_garantia',
      statusLabel: 'Sin Garantía Registrada',
      statusColor: 'text-slate-400',
      badgeBg: 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700',
      daysRemaining: 0,
      progressPercent: 0,
      isExpired: false,
      hasWarranty: false
    };
  }

  const days = getDaysRemaining(e.fechaVencimientoGarantia);
  
  let progress = 100;
  if (e.fechaInicioGarantia && e.fechaVencimientoGarantia) {
    try {
      const start = new Date(e.fechaInicioGarantia).getTime();
      const end = new Date(e.fechaVencimientoGarantia).getTime();
      const now = new Date().getTime();
      if (end > start) {
        const totalDuration = end - start;
        const elapsed = now - start;
        const pct = Math.min(Math.max((elapsed / totalDuration) * 100, 0), 100);
        progress = Math.round(100 - pct);
      }
    } catch {
      progress = days > 0 ? 50 : 0;
    }
  }

  if (days < 0) {
    return {
      status: 'vencida',
      statusLabel: `Vencida (${Math.abs(days)} días)`,
      statusColor: 'text-rose-600',
      badgeBg: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-400 dark:border-rose-800',
      daysRemaining: days,
      progressPercent: 0,
      isExpired: true,
      hasWarranty: true
    };
  }

  if (days <= 30) {
    return {
      status: 'urgente_30',
      statusLabel: `Vence en ${days} días`,
      statusColor: 'text-amber-600',
      badgeBg: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-400 dark:border-amber-800',
      daysRemaining: days,
      progressPercent: progress,
      isExpired: false,
      hasWarranty: true
    };
  }

  if (days <= 90) {
    return {
      status: 'proximo_90',
      statusLabel: `Por vencer (${days} días)`,
      statusColor: 'text-blue-600',
      badgeBg: 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/40 dark:text-blue-400 dark:border-blue-800',
      daysRemaining: days,
      progressPercent: progress,
      isExpired: false,
      hasWarranty: true
    };
  }

  return {
    status: 'vigente',
    statusLabel: `Vigente (${days} días)`,
    statusColor: 'text-emerald-600',
    badgeBg: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-400 dark:border-emerald-800',
    daysRemaining: days,
    progressPercent: progress,
    isExpired: false,
    hasWarranty: true
  };
}

export function calculatePolicyInfo(e: Equipo): PolicyCalculatedInfo {
  const finDate = e.vigenciaPolizaFin || e.fechaVencimientoPoliza;
  const iniDate = e.vigenciaPolizaInicio;

  if (!e.numeroPoliza && !finDate) {
    return {
      status: 'sin_poliza',
      statusLabel: 'Sin Póliza Registrada',
      statusColor: 'text-slate-400',
      badgeBg: 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700',
      daysRemaining: 0,
      progressPercent: 0,
      isExpired: false,
      hasPolicy: false
    };
  }

  if (!finDate) {
    return {
      status: 'vigente',
      statusLabel: 'Póliza Registrada (Sin vigencia fin)',
      statusColor: 'text-indigo-600',
      badgeBg: 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/40 dark:text-indigo-400 dark:border-indigo-800',
      daysRemaining: 999,
      progressPercent: 100,
      isExpired: false,
      hasPolicy: true
    };
  }

  const days = getDaysRemaining(finDate);
  
  let progress = 100;
  if (iniDate && finDate) {
    try {
      const start = new Date(iniDate).getTime();
      const end = new Date(finDate).getTime();
      const now = new Date().getTime();
      if (end > start) {
        const totalDuration = end - start;
        const elapsed = now - start;
        const pct = Math.min(Math.max((elapsed / totalDuration) * 100, 0), 100);
        progress = Math.round(100 - pct);
      }
    } catch {
      progress = days > 0 ? 50 : 0;
    }
  }

  if (days < 0) {
    return {
      status: 'vencida',
      statusLabel: `Vencida (${Math.abs(days)} días)`,
      statusColor: 'text-rose-600',
      badgeBg: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-400 dark:border-rose-800',
      daysRemaining: days,
      progressPercent: 0,
      isExpired: true,
      hasPolicy: true
    };
  }

  if (days <= 30) {
    return {
      status: 'urgente_30',
      statusLabel: `Vence en ${days} días`,
      statusColor: 'text-amber-600',
      badgeBg: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-400 dark:border-amber-800',
      daysRemaining: days,
      progressPercent: progress,
      isExpired: false,
      hasPolicy: true
    };
  }

  if (days <= 90) {
    return {
      status: 'proximo_90',
      statusLabel: `Por vencer (${days} días)`,
      statusColor: 'text-blue-600',
      badgeBg: 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/40 dark:text-blue-400 dark:border-blue-800',
      daysRemaining: days,
      progressPercent: progress,
      isExpired: false,
      hasPolicy: true
    };
  }

  return {
    status: 'vigente',
    statusLabel: `Vigente (${days} días)`,
    statusColor: 'text-emerald-600',
    badgeBg: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-400 dark:border-emerald-800',
    daysRemaining: days,
    progressPercent: progress,
    isExpired: false,
    hasPolicy: true
  };
}

export function getPaymentStatus(equipo: Equipo): 'Pagado' | 'Pendiente' | 'En proceso' | 'Cancelado' | 'Sin Factura' {
  if (equipo.estadoPago) return equipo.estadoPago;
  if (equipo.numeroFactura && ((equipo.costo !== undefined && equipo.costo > 0) || equipo.fechaFactura)) {
    return 'Pagado';
  }
  if (equipo.numeroFactura) return 'Pendiente';
  return 'Sin Factura';
}

export function getAntivirusInfo(equipo: Equipo): AntivirusCalculatedInfo {
  if (!equipo.tieneAntivirus) {
    return {
      status: 'sin_proteccion',
      statusLabel: 'Sin Antivirus',
      statusColor: 'text-rose-600',
      badgeBg: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-400 dark:border-rose-800',
      daysRemaining: 0,
      isProtected: false
    };
  }

  if (!equipo.antivirusVigencia) {
    return {
      status: 'protegido',
      statusLabel: 'Protegido (Trend Micro)',
      statusColor: 'text-emerald-600',
      badgeBg: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-400 dark:border-emerald-800',
      daysRemaining: 999,
      isProtected: true
    };
  }

  const days = getDaysRemaining(equipo.antivirusVigencia);

  if (days < 0) {
    return {
      status: 'vencido',
      statusLabel: `Licencia Vencida (${Math.abs(days)} días)`,
      statusColor: 'text-rose-600',
      badgeBg: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-400 dark:border-rose-800',
      daysRemaining: days,
      isProtected: false
    };
  }

  if (days <= 30) {
    return {
      status: 'por_vencer',
      statusLabel: `Vence en ${days} días`,
      statusColor: 'text-amber-600',
      badgeBg: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-400 dark:border-amber-800',
      daysRemaining: days,
      isProtected: true
    };
  }

  return {
    status: 'protegido',
    statusLabel: 'Protegido y Vigente',
    statusColor: 'text-emerald-600',
    badgeBg: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-400 dark:border-emerald-800',
    daysRemaining: days,
    isProtected: true
  };
}

export const AssetLifecycleProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { userData, user } = useAuth();
  const [equipos, setEquipos] = useState<Equipo[]>([]);
  const [usuarios, setUsuarios] = useState<Usuario[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lastSyncTime, setLastSyncTime] = useState<Date | null>(null);

  // Real-time Firestore synchronization for Equipos & Usuarios
  useEffect(() => {
    setLoading(true);
    setError(null);

    const qEquipos = query(collection(db, 'equipos'), orderBy('creadoEn', 'desc'));
    const unsubEquipos = onSnapshot(
      qEquipos,
      (snapshot) => {
        const list: Equipo[] = [];
        snapshot.forEach((d) => {
          list.push({ id: d.id, ...d.data() } as Equipo);
        });
        setEquipos(list);
        setLastSyncTime(new Date());
        setLoading(false);
      },
      (err) => {
        console.error('Error in AssetLifecycle equipos listener:', err);
        setError('Error al sincronizar equipos en tiempo real.');
        setLoading(false);
      }
    );

    const qUsuarios = query(collection(db, 'usuarios'));
    const unsubUsuarios = onSnapshot(
      qUsuarios,
      (snapshot) => {
        const list: Usuario[] = [];
        snapshot.forEach((d) => {
          list.push({ id: d.id, ...d.data() } as Usuario);
        });
        setUsuarios(list);
      },
      (err) => {
        console.warn('Error in AssetLifecycle usuarios listener:', err);
      }
    );

    return () => {
      unsubEquipos();
      unsubUsuarios();
    };
  }, []);

  // Map of users for fast relational lookup
  const userMap = useMemo(() => {
    const map = new Map<string, Usuario>();
    usuarios.forEach((u) => {
      if (u.id) map.set(u.id, u);
      if (u.nombreCompleto) map.set(u.nombreCompleto.toLowerCase().trim(), u);
    });
    return map;
  }, [usuarios]);

  // Enriched Equipos with unified lifecycle metrics
  const enrichedEquipos = useMemo<EnrichedEquipo[]>(() => {
    return equipos.map((eq) => {
      const warrantyInfo = calculateWarrantyInfo(eq);
      const policyInfo = calculatePolicyInfo(eq);
      const paymentStatus = getPaymentStatus(eq);
      const antivirusInfo = getAntivirusInfo(eq);

      let assignedUserObj: Usuario | undefined;
      if (eq.usuarioAsignadoId && userMap.has(eq.usuarioAsignadoId)) {
        assignedUserObj = userMap.get(eq.usuarioAsignadoId);
      } else if (eq.usuarioAsignadoNombre && userMap.has(eq.usuarioAsignadoNombre.toLowerCase().trim())) {
        assignedUserObj = userMap.get(eq.usuarioAsignadoNombre.toLowerCase().trim());
      }

      return {
        ...eq,
        warrantyInfo,
        policyInfo,
        paymentStatus,
        antivirusInfo,
        assignedUserObj
      };
    });
  }, [equipos, userMap]);

  // Unified Grouped Invoices (Facturas)
  const facturasAgrupadas = useMemo<FacturaGroup[]>(() => {
    const map = new Map<string, FacturaGroup>();

    equipos.forEach((eq) => {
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

  // Unified Summary Statistics across all life-cycle pillars
  const summary = useMemo<AssetLifecycleSummary>(() => {
    let enUso = 0;
    let disponibles = 0;
    let enReparacion = 0;
    let dadosDeBaja = 0;

    let garantiasVigentes = 0;
    let garantiasPorVencer = 0;
    let garantiasVencidas = 0;
    let garantiasSinRegistro = 0;

    let polizasVigentes = 0;
    let polizasPorVencer = 0;
    let polizasVencidas = 0;
    let polizasSinRegistro = 0;

    let facturasPagadas = 0;
    let facturasPendientes = 0;
    let montoTotalFacturado = 0;
    let montoPendiente = 0;

    let antivirusProtegidos = 0;
    let antivirusAlertas = 0;
    let antivirusSinProteccion = 0;

    enrichedEquipos.forEach((e) => {
      // Estado físico
      if (e.estado === 'En uso') enUso++;
      else if (e.estado === 'Disponible') disponibles++;
      else if (e.estado === 'En reparación') enReparacion++;
      else if (e.estado === 'Dado de baja') dadosDeBaja++;

      // Garantías
      if (e.warrantyInfo.status === 'vigente') garantiasVigentes++;
      else if (e.warrantyInfo.status === 'urgente_30' || e.warrantyInfo.status === 'proximo_90') garantiasPorVencer++;
      else if (e.warrantyInfo.status === 'vencida') garantiasVencidas++;
      else garantiasSinRegistro++;

      // Pólizas
      if (e.policyInfo.status === 'vigente') polizasVigentes++;
      else if (e.policyInfo.status === 'urgente_30' || e.policyInfo.status === 'proximo_90') polizasPorVencer++;
      else if (e.policyInfo.status === 'vencida') polizasVencidas++;
      else polizasSinRegistro++;

      // Facturación
      const cost = Number(e.costo || 0);
      montoTotalFacturado += cost;
      if (e.paymentStatus === 'Pagado') {
        facturasPagadas++;
      } else if (e.paymentStatus === 'Pendiente' || e.paymentStatus === 'En proceso') {
        facturasPendientes++;
        montoPendiente += cost;
      }

      // Antivirus
      if (e.antivirusInfo.status === 'protegido') antivirusProtegidos++;
      else if (e.antivirusInfo.status === 'por_vencer' || e.antivirusInfo.status === 'vencido') antivirusAlertas++;
      else antivirusSinProteccion++;
    });

    return {
      totalEquipos: equipos.length,
      enUso,
      disponibles,
      enReparacion,
      dadosDeBaja,
      garantiasVigentes,
      garantiasPorVencer,
      garantiasVencidas,
      garantiasSinRegistro,
      polizasVigentes,
      polizasPorVencer,
      polizasVencidas,
      polizasSinRegistro,
      facturasPagadas,
      facturasPendientes,
      montoTotalFacturado,
      montoPendiente,
      antivirusProtegidos,
      antivirusAlertas,
      antivirusSinProteccion,
      totalUsuarios: usuarios.length
    };
  }, [enrichedEquipos, equipos.length, usuarios.length]);

  // Helper to get assigned assets for a specific user
  const getAssignedEquiposForUser = useCallback(
    (userIdOrName: string) => {
      const clean = userIdOrName.trim().toLowerCase();
      return equipos.filter(
        (e) =>
          e.usuarioAsignadoId === userIdOrName ||
          (e.usuarioAsignadoNombre && e.usuarioAsignadoNombre.trim().toLowerCase() === clean)
      );
    },
    [equipos]
  );

  // Mutator: Assign equipment to user with automatic cross-module synchronization
  const assignEquipo = useCallback(
    async (
      equipoId: string,
      usuario: {
        id?: string;
        nombreCompleto: string;
        area?: string;
        ubicacion?: string;
        puesto?: string;
        direccion?: string;
        noEmpleado?: string;
        rol?: string;
      },
      motivo?: string
    ) => {
      const docRef = doc(db, 'equipos', equipoId);
      const existing = equipos.find((e) => e.id === equipoId);
      const today = new Date().toISOString().split('T')[0];
      const prevUser = existing?.usuarioAsignadoNombre?.trim();
      const isReassigning = Boolean(prevUser && prevUser.toLowerCase() !== usuario.nombreCompleto.toLowerCase().trim());

      const rawHistorial = existing?.historialAsignaciones || [];
      let updatedHistorial = [...rawHistorial];

      if (isReassigning && prevUser) {
        // 1. Cerrar registros abiertos en historial para el usuario anterior
        try {
          const qOpen = query(collection(db, 'historial'), where('equipoId', '==', equipoId));
          const snapOpen = await getDocs(qOpen);
          const updates: Promise<any>[] = [];
          snapOpen.docs.forEach((d) => {
            const data = d.data();
            const docName = data.usuarioAsignado || data.usuarioAsignadoNombre;
            if (docName && docName.toLowerCase().trim() === prevUser.toLowerCase().trim() && !data.fechaFinAsignacion) {
              updates.push(
                updateDoc(doc(db, 'historial', d.id), {
                  fechaFinAsignacion: today,
                  motivoFin: 'Reasignación de equipo a nuevo usuario',
                  descripcion: data.descripcion
                    ? `${data.descripcion} [Custodia finalizada el ${today}: Reasignado a ${usuario.nombreCompleto}]`
                    : `Custodia concluida el ${today}. Reasignado a ${usuario.nombreCompleto}.`,
                  actualizadoEn: serverTimestamp()
                })
              );
            }
          });
          if (updates.length > 0) await Promise.all(updates);

          // 2. Registrar explícitamente el cierre de la asignación anterior
          await addDoc(collection(db, 'historial'), {
            equipoId,
            accion: 'Fin de Custodia / Devolución',
            usuarioAsignado: prevUser,
            usuarioAsignadoPuesto: (existing as any)?.usuarioAsignadoPuesto || '',
            usuarioAsignadoDireccion: (existing as any)?.usuarioAsignadoDireccion || existing?.area || '',
            usuarioAsignadoNoEmpleado: (existing as any)?.usuarioAsignadoNoEmpleado || '',
            usuarioAsignadoTipo: (existing as any)?.usuarioAsignadoTipo || 'Interno',
            fechaInicioAsignacion: (existing as any)?.fechaInicioAsignacion || '',
            fechaFinAsignacion: today,
            motivoFin: 'Reasignación de equipo a nuevo usuario',
            descripcion: `Fin de período de custodia de ${prevUser}. Activo reasignado a ${usuario.nombreCompleto}.`,
            usuario: userData?.nombreCompleto || user?.displayName || user?.email || 'Sistema TI',
            usuarioEmail: user?.email || '',
            fecha: serverTimestamp(),
            creadoEn: serverTimestamp()
          });
        } catch (err) {
          console.warn('Error cerrando asignación previa en historial:', err);
        }

        // 3. Actualizar historial incrustado cerrando la custodia previa
        updatedHistorial = updatedHistorial.map((ha) => {
          const haName = ha.usuarioNombre || ha.usuarioAsignado;
          if (haName && haName.toLowerCase().trim() === prevUser.toLowerCase().trim() && !ha.fechaFin) {
            return { ...ha, fechaFin: new Date().toISOString(), motivo: `Reasignado a ${usuario.nombreCompleto}` };
          }
          return ha;
        });
      }

      const newAsignacion = {
        usuarioId: usuario.id || '',
        usuarioNombre: usuario.nombreCompleto,
        fechaInicio: new Date().toISOString(),
        motivo: motivo || (isReassigning ? `Reasignación tras custodia de ${prevUser}` : 'Asignación de equipo de cómputo')
      };

      const payload: Partial<Equipo> = {
        usuarioAsignadoId: usuario.id || '',
        usuarioAsignadoNombre: usuario.nombreCompleto,
        area: usuario.area || '',
        ubicacion: usuario.ubicacion || usuario.area || 'Oficina Central',
        usuarioAsignadoPuesto: usuario.puesto || usuario.area || '',
        usuarioAsignadoDireccion: usuario.direccion || 'Oficina Central',
        usuarioAsignadoTipo: usuario.rol === 'Consulta' ? 'Externo' : 'Interno',
        usuarioAsignadoNoEmpleado: usuario.noEmpleado || '',
        estado: 'En uso' as EquipmentStatus,
        fechaInicioAsignacion: today,
        fechaFinAsignacion: '',
        historialAsignaciones: [...updatedHistorial, newAsignacion],
        actualizadoEn: serverTimestamp()
      };

      await updateDoc(docRef, payload);

      // Audit trail / Nueva entrada en historial para el usuario actual
      await addDoc(collection(db, 'historial'), {
        equipoId,
        accion: isReassigning ? 'Reasignación de Equipo' : 'Asignación de Equipo',
        usuarioAsignado: usuario.nombreCompleto,
        usuarioAsignadoId: usuario.id || '',
        usuarioAsignadoPuesto: usuario.puesto || usuario.area || '',
        usuarioAsignadoDireccion: usuario.direccion || 'Oficina Central',
        usuarioAsignadoTipo: usuario.rol === 'Consulta' ? 'Externo' : 'Interno',
        usuarioAsignadoNoEmpleado: usuario.noEmpleado || '',
        fechaInicioAsignacion: today,
        fechaFinAsignacion: '',
        descripcion: isReassigning
          ? `Equipo reasignado a ${usuario.nombreCompleto} (${usuario.area || 'Sin Área'}). Custodia anterior de ${prevUser} concluida.`
          : `Equipo asignado a ${usuario.nombreCompleto} (${usuario.area || 'Sin Área'}). Motivo: ${motivo || 'Operación diaria'}.`,
        usuario: userData?.nombreCompleto || user?.displayName || user?.email || 'Sistema TI',
        usuarioEmail: user?.email || '',
        fecha: serverTimestamp(),
        creadoEn: serverTimestamp()
      });

      // Synchronize alerts across the app
      syncAlerts(false).catch((err) => console.warn('Error syncing alerts on assign:', err));
    },
    [equipos, userData, user]
  );

  // Mutator: Unassign equipment
  const unassignEquipo = useCallback(
    async (equipoId: string, motivo?: string) => {
      const docRef = doc(db, 'equipos', equipoId);
      const existing = equipos.find((e) => e.id === equipoId);

      const historialAsignaciones = existing?.historialAsignaciones || [];
      const updatedHistorial = historialAsignaciones.map((h, idx) => {
        if (idx === historialAsignaciones.length - 1 && !h.fechaFin) {
          return { ...h, fechaFin: new Date().toISOString(), motivo: motivo || h.motivo };
        }
        return h;
      });

      const payload: Partial<Equipo> = {
        usuarioAsignadoId: '',
        usuarioAsignadoNombre: '',
        area: '',
        ubicacion: 'Almacén TI / Stock',
        usuarioAsignadoPuesto: '',
        usuarioAsignadoDireccion: '',
        usuarioAsignadoTipo: 'Interno',
        usuarioAsignadoNoEmpleado: '',
        estado: 'Disponible' as EquipmentStatus,
        fechaFinAsignacion: new Date().toISOString().split('T')[0],
        historialAsignaciones: updatedHistorial,
        actualizadoEn: serverTimestamp()
      };

      await updateDoc(docRef, payload);

      // Audit trail
      await addDoc(collection(db, 'historial'), {
        equipoId,
        accion: 'Desasignación de Equipo',
        descripcion: `Equipo liberado al stock. Motivo: ${motivo || 'Devolución de equipo'}.`,
        usuario: userData?.nombreCompleto || user?.email || 'Sistema TI',
        usuarioEmail: user?.email || '',
        fecha: serverTimestamp()
      });

      // Synchronize alerts across the app
      syncAlerts(false).catch((err) => console.warn('Error syncing alerts on unassign:', err));
    },
    [equipos, userData, user]
  );

  // Mutator: Generic equipment update
  const updateEquipo = useCallback(
    async (equipoId: string, data: Partial<Equipo>, logAction?: string, logDesc?: string) => {
      const docRef = doc(db, 'equipos', equipoId);
      await updateDoc(docRef, {
        ...data,
        actualizadoEn: serverTimestamp()
      });

      if (logAction || logDesc) {
        await addDoc(collection(db, 'historial'), {
          equipoId,
          accion: logAction || 'Actualización de Equipo',
          descripcion: logDesc || 'Se actualizaron especificaciones o datos del equipo.',
          usuario: userData?.nombreCompleto || user?.email || 'Sistema TI',
          usuarioEmail: user?.email || '',
          fecha: serverTimestamp()
        });
      }

      syncAlerts(false).catch((err) => console.warn('Error syncing alerts on update:', err));
    },
    [userData, user]
  );

  // Mutator: Update Warranty (Garantía)
  const updateGarantia = useCallback(
    async (
      equipoId: string,
      data: {
        fechaInicioGarantia?: string;
        fechaVencimientoGarantia?: string;
        tipoGarantia?: string;
        proveedorGarantia?: string;
      }
    ) => {
      const docRef = doc(db, 'equipos', equipoId);
      await updateDoc(docRef, {
        ...data,
        actualizadoEn: serverTimestamp()
      });

      await addDoc(collection(db, 'historial'), {
        equipoId,
        accion: 'Actualización Garantía',
        descripcion: `Garantía actualizada. Vencimiento: ${data.fechaVencimientoGarantia || 'Sin definir'}, Proveedor: ${data.proveedorGarantia || 'N/A'}.`,
        usuario: userData?.nombreCompleto || user?.email || 'Sistema TI',
        usuarioEmail: user?.email || '',
        fecha: serverTimestamp()
      });

      syncAlerts(false).catch((err) => console.warn('Error syncing alerts on garantia update:', err));
    },
    [userData, user]
  );

  // Mutator: Update Insurance Policy (Póliza)
  const updatePoliza = useCallback(
    async (
      equipoId: string,
      data: {
        numeroPoliza?: string;
        aseguradora?: string;
        vigenciaPolizaInicio?: string;
        vigenciaPolizaFin?: string;
        observaciones?: string;
      }
    ) => {
      const docRef = doc(db, 'equipos', equipoId);
      const existing = equipos.find((e) => e.id === equipoId);
      const historialPolizas = existing?.historialPolizas || [];

      let updatedHistorial = [...historialPolizas];
      if (data.numeroPoliza || data.vigenciaPolizaFin) {
        const newRecord: HistorialPoliza = {
          id: `pol_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
          numeroPoliza: data.numeroPoliza || 'Sin número',
          aseguradora: data.aseguradora || 'Axa Seguros',
          vigenciaPolizaInicio: data.vigenciaPolizaInicio || '',
          vigenciaPolizaFin: data.vigenciaPolizaFin || '',
          observaciones: data.observaciones || '',
          creadoEn: new Date().toISOString()
        };
        updatedHistorial.push(newRecord);
      }

      await updateDoc(docRef, {
        numeroPoliza: data.numeroPoliza || '',
        aseguradora: data.aseguradora || '',
        vigenciaPolizaInicio: data.vigenciaPolizaInicio || '',
        vigenciaPolizaFin: data.vigenciaPolizaFin || '',
        fechaVencimientoPoliza: data.vigenciaPolizaFin || '',
        historialPolizas: updatedHistorial,
        actualizadoEn: serverTimestamp()
      });

      await addDoc(collection(db, 'historial'), {
        equipoId,
        accion: 'Actualización Póliza',
        descripcion: `Póliza: ${data.numeroPoliza || 'N/A'}, Aseguradora: ${data.aseguradora || 'N/A'}, Vigencia: ${data.vigenciaPolizaInicio || ''} a ${data.vigenciaPolizaFin || ''}.`,
        usuario: userData?.nombreCompleto || user?.email || 'Sistema TI',
        usuarioEmail: user?.email || '',
        fecha: serverTimestamp()
      });

      syncAlerts(false).catch((err) => console.warn('Error syncing alerts on poliza update:', err));
    },
    [equipos, userData, user]
  );

  // Mutator: Bulk Policy Update
  const bulkUpdatePolizas = useCallback(
    async (
      equipoIds: string[],
      data: {
        numeroPoliza: string;
        aseguradora: string;
        vigenciaPolizaInicio: string;
        vigenciaPolizaFin: string;
        observaciones?: string;
      }
    ) => {
      const batch = writeBatch(db);

      for (const eqId of equipoIds) {
        const eq = equipos.find((item) => item.id === eqId);
        const existingHist = eq?.historialPolizas || [];
        const newHistEntry: HistorialPoliza = {
          id: `pol_bulk_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
          numeroPoliza: data.numeroPoliza,
          aseguradora: data.aseguradora,
          vigenciaPolizaInicio: data.vigenciaPolizaInicio,
          vigenciaPolizaFin: data.vigenciaPolizaFin,
          observaciones: data.observaciones || 'Asignación masiva',
          creadoEn: new Date().toISOString()
        };

        const ref = doc(db, 'equipos', eqId);
        batch.update(ref, {
          numeroPoliza: data.numeroPoliza,
          aseguradora: data.aseguradora,
          vigenciaPolizaInicio: data.vigenciaPolizaInicio,
          vigenciaPolizaFin: data.vigenciaPolizaFin,
          fechaVencimientoPoliza: data.vigenciaPolizaFin,
          historialPolizas: [...existingHist, newHistEntry],
          actualizadoEn: serverTimestamp()
        });
      }

      await batch.commit();

      await addDoc(collection(db, 'historial'), {
        accion: 'Póliza Masiva Aplicada',
        descripcion: `Se aplicó la póliza ${data.numeroPoliza} (${data.aseguradora}) a ${equipoIds.length} equipos.`,
        usuario: userData?.nombreCompleto || user?.email || 'Sistema TI',
        usuarioEmail: user?.email || '',
        fecha: serverTimestamp()
      });

      syncAlerts(false).catch((err) => console.warn('Error syncing alerts on bulk poliza:', err));
    },
    [equipos, userData, user]
  );

  // Mutator: Update Billing & Invoicing (Facturación)
  const updateFacturacion = useCallback(
    async (
      equipoIdOrIds: string | string[],
      data: {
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
      }
    ) => {
      const targets = Array.isArray(equipoIdOrIds) ? equipoIdOrIds : [equipoIdOrIds];

      for (const eqId of targets) {
        const ref = doc(db, 'equipos', eqId);
        await updateDoc(ref, {
          ...data,
          actualizadoEn: serverTimestamp()
        });

        await addDoc(collection(db, 'historial'), {
          equipoId: eqId,
          accion: 'Actualización Facturación',
          descripcion: `Factura: ${data.numeroFactura || 'N/A'}, Proveedor: ${data.proveedor || 'N/A'}, Costo: $${(data.costo || 0).toLocaleString()} ${data.moneda || 'MXN'}, Estatus: ${data.estadoPago || 'N/A'}.`,
          usuario: userData?.nombreCompleto || user?.email || 'Sistema TI',
          usuarioEmail: user?.email || '',
          fecha: serverTimestamp()
        });
      }

      syncAlerts(false).catch((err) => console.warn('Error syncing alerts on facturacion update:', err));
    },
    [userData, user]
  );

  // Mutator: Update Antivirus State
  const updateAntivirus = useCallback(
    async (
      equipoId: string,
      data: {
        tieneAntivirus: boolean;
        antivirusMarca?: string;
        antivirusAplicativo?: string;
        antivirusVigencia?: string;
      }
    ) => {
      const docRef = doc(db, 'equipos', equipoId);
      await updateDoc(docRef, {
        ...data,
        actualizadoEn: serverTimestamp()
      });

      await addDoc(collection(db, 'historial'), {
        equipoId,
        accion: 'Actualización de Antivirus',
        descripcion: `Protección Antivirus: ${data.tieneAntivirus ? 'Activa' : 'Inactiva'} (${data.antivirusMarca || 'Trend Micro'} - ${data.antivirusAplicativo || 'Apex One Security Agent'}). Vigencia: ${data.antivirusVigencia || 'N/A'}.`,
        usuario: userData?.nombreCompleto || user?.email || 'Sistema TI',
        usuarioEmail: user?.email || '',
        fecha: serverTimestamp()
      });

      syncAlerts(false).catch((err) => console.warn('Error syncing alerts on antivirus update:', err));
    },
    [userData, user]
  );

  // Refresh helper
  const refresh = useCallback(async () => {
    setLoading(true);
    await syncAlerts(false).catch((err) => console.warn('Error manual sync alerts:', err));
    setLastSyncTime(new Date());
    setLoading(false);
  }, []);

  const value = useMemo(
    () => ({
      equipos,
      usuarios,
      enrichedEquipos,
      facturasAgrupadas,
      summary,
      loading,
      error,
      lastSyncTime,
      getDaysRemaining,
      calculateWarrantyInfo,
      calculatePolicyInfo,
      getPaymentStatus,
      getAntivirusInfo,
      getAssignedEquiposForUser,
      assignEquipo,
      unassignEquipo,
      updateEquipo,
      updateGarantia,
      updatePoliza,
      bulkUpdatePolizas,
      updateFacturacion,
      updateAntivirus,
      refresh
    }),
    [
      equipos,
      usuarios,
      enrichedEquipos,
      facturasAgrupadas,
      summary,
      loading,
      error,
      lastSyncTime,
      getAssignedEquiposForUser,
      assignEquipo,
      unassignEquipo,
      updateEquipo,
      updateGarantia,
      updatePoliza,
      bulkUpdatePolizas,
      updateFacturacion,
      updateAntivirus,
      refresh
    ]
  );

  return <AssetLifecycleContext.Provider value={value}>{children}</AssetLifecycleContext.Provider>;
};

export function useAssetLifecycle(): AssetLifecycleContextType {
  const context = useContext(AssetLifecycleContext);
  if (!context) {
    throw new Error('useAssetLifecycle must be used within an AssetLifecycleProvider');
  }
  return context;
}

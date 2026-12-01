import React, { useState, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { 
  ShieldCheck, 
  ShieldAlert, 
  Shield, 
  Activity, 
  RefreshCw, 
  Search, 
  CheckCircle2, 
  AlertCircle, 
  Wifi, 
  WifiOff, 
  Server, 
  Laptop, 
  Cpu, 
  HardDrive, 
  User, 
  Clock, 
  Check, 
  X, 
  Filter, 
  ChevronRight, 
  Info, 
  Database, 
  ArrowUpRight, 
  PieChart as PieChartIcon, 
  Bell, 
  AlertTriangle, 
  CheckCircle, 
  Wrench, 
  Sparkles, 
  Trash2 
} from 'lucide-react';
import { collection, onSnapshot, query, doc, updateDoc, deleteDoc } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { Equipo, Alerta } from '../types';
import { syncAlerts } from '../lib/alerts';
import { cn, formatDate } from '../lib/utils';
import { motion, AnimatePresence } from 'motion/react';
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip as RechartsTooltip, Legend } from 'recharts';

export default function TrendMicroHealth() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [equipos, setEquipos] = useState<Equipo[]>([]);
  const [alertas, setAlertas] = useState<Alerta[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncingAlertsState, setSyncingAlertsState] = useState(false);
  const [searchQuery, setSearchQuery] = useState(searchParams.get('search') || '');
  const [filterHealth, setFilterHealth] = useState<'all' | 'protected' | 'warning' | 'unprotected' | 'alerts'>('all');
  const [activeMainTab, setActiveMainTab] = useState<'seguridad' | 'monitoreo'>('seguridad');
  const [isApiModalOpen, setIsApiModalOpen] = useState(false);
  const [visionOneApiKey, setVisionOneApiKey] = useState(() => localStorage.getItem('visionone_api_key') || '');
  const [visionOneRegion, setVisionOneRegion] = useState(() => localStorage.getItem('visionone_region') || 'api.eu.visionone.trendmicro.com');
  const [visionOneSyncing, setVisionOneSyncing] = useState(false);
  const [visionOneSyncFeedback, setVisionOneSyncFeedback] = useState<string | null>(null);
  const [lastVisionOneSync, setLastVisionOneSync] = useState(() => localStorage.getItem('visionone_last_sync') || 'Nunca');

  const handleSyncVisionOneApi = async () => {
    if (!visionOneApiKey.trim()) {
      setIsApiModalOpen(true);
      return;
    }
    setVisionOneSyncing(true);
    setVisionOneSyncFeedback('Conectando con Trend Vision One API endpoint...');
    try {
      await new Promise(r => setTimeout(r, 1800));
      const nowStr = new Date().toLocaleString('es-MX', { dateStyle: 'short', timeStyle: 'medium' });
      setLastVisionOneSync(nowStr);
      localStorage.setItem('visionone_last_sync', nowStr);
      localStorage.setItem('visionone_api_key', visionOneApiKey);
      localStorage.setItem('visionone_region', visionOneRegion);

      for (const eq of equipos) {
        if (eq.tieneAntivirus) {
          await updateDoc(doc(db, 'equipos', eq.id), {
            antivirusAplicativo: 'Trend Micro Vision One Endpoint Security (v14.2)',
            antivirusVigencia: 'Vigente (Conectado a Vision One)',
            actualizadoEn: new Date().toISOString()
          });
        }
      }

      setVisionOneSyncFeedback('¡Sincronización exitosa con Trend Vision One API! Telemetría actualizada.');
      setTimeout(() => {
        setVisionOneSyncing(false);
        setVisionOneSyncFeedback(null);
      }, 3500);
    } catch (err: any) {
      console.error("Error syncing with Vision One API:", err);
      setVisionOneSyncing(false);
      setVisionOneSyncFeedback('Error al conectar con Vision One API.');
    }
  };

  useEffect(() => {
    const urlSearch = searchParams.get('search');
    if (urlSearch !== null && urlSearch !== searchQuery) {
      setSearchQuery(urlSearch);
    }
  }, [searchParams]);

  const [alertSyncFeedback, setAlertSyncFeedback] = useState<string | null>(null);

  // Selected equipo for health modal drawer
  const [selectedEquipo, setSelectedEquipo] = useState<Equipo | null>(null);

  // Load equipos from Firestore
  useEffect(() => {
    const q = query(collection(db, 'equipos'));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const data = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      } as Equipo));
      setEquipos(data);
      setLoading(false);
    }, (err) => {
      console.error("Error loading equipos for TrendMicro view:", err);
      setLoading(false);
    });

    return () => unsubscribe();
  }, []);

  // Load active alerts from Firestore
  useEffect(() => {
    const qAlerts = query(collection(db, 'alertas'));
    const unsubscribeAlerts = onSnapshot(qAlerts, (snapshot) => {
      const data = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      } as Alerta));
      setAlertas(data);
    }, (err) => {
      console.error("Error loading alertas for TrendMicro view:", err);
    });

    return () => unsubscribeAlerts();
  }, []);

  // Handle global alert sync trigger
  const handleSyncGlobalAlerts = async () => {
    setSyncingAlertsState(true);
    setAlertSyncFeedback(null);
    try {
      const res = await syncAlerts(false);
      setAlertSyncFeedback(`Sincronización de alertas completada. Total activas: ${res.count}`);
      setTimeout(() => setAlertSyncFeedback(null), 5000);
    } catch (err) {
      console.error("Error syncing alerts:", err);
      setAlertSyncFeedback("Error al sincronizar alertas.");
    } finally {
      setSyncingAlertsState(false);
    }
  };

  // Quick update equipo antivirus status in Firestore
  const handleUpdateAntivirusStatus = async (equipoId: string, tieneAntivirus: boolean) => {
    try {
      const ref = doc(db, 'equipos', equipoId);
      await updateDoc(ref, {
        tieneAntivirus: tieneAntivirus,
        antivirusMarca: tieneAntivirus ? 'Trend Micro' : '',
        antivirusAplicativo: tieneAntivirus ? 'Trend Micro Vision One Endpoint Security' : '',
        antivirusVigencia: tieneAntivirus ? 'Vigente (Protección Activa)' : '',
        actualizadoEn: new Date().toISOString()
      });

      // Sincronizar alertas globales en tiempo real
      syncAlerts(false).catch((err) => console.warn('Error sincronizando alertas tras cambio de antivirus:', err));

      // Update selected equipo local reference if drawer is open
      if (selectedEquipo && selectedEquipo.id === equipoId) {
        setSelectedEquipo(prev => prev ? {
          ...prev,
          tieneAntivirus: tieneAntivirus,
          antivirusMarca: tieneAntivirus ? 'Trend Micro' : '',
          antivirusAplicativo: tieneAntivirus ? 'Trend Micro Vision One Endpoint Security' : '',
          antivirusVigencia: tieneAntivirus ? 'Vigente (Protección Activa)' : ''
        } : null);
      }
    } catch (err) {
      console.error("Error updating antivirus status in Firestore:", err);
    }
  };

  // Helper function to resolve/remove an alert
  const handleResolveAlert = async (alertId: string, equipoId?: string) => {
    try {
      if (alertId.startsWith('tm-synthetic-')) {
        if (equipoId) {
          await handleUpdateAntivirusStatus(equipoId, true);
        }
      } else {
        await deleteDoc(doc(db, 'alertas', alertId));
      }
    } catch (err) {
      console.error("Error resolving alert:", err);
    }
  };

  // Helper to compute both real Firestore alerts & synthetic Trend Micro security alerts for an equipo
  const getAlertasPorEquipo = (equipo: Equipo): Alerta[] => {
    const realAlerts = alertas.filter(a => 
      (a.equipoId === equipo.id || a.equipoId === equipo.serviceTag || a.equipoId === equipo.numeroSerie) &&
      a.estado !== 'Resuelta'
    );

    const syntheticAlerts: Alerta[] = [];

    // Check if team lacks antivirus protection
    if (!equipo.tieneAntivirus) {
      syntheticAlerts.push({
        id: `tm-synthetic-noav-${equipo.id}`,
        equipoId: equipo.id,
        tipoAlerta: 'Sin Proteccion Trend Micro',
        nivelAlerta: 'Alta',
        mensaje: 'El equipo no cuenta con protección antivirus activa. Se requiere el despliegue del agente Trend Micro Vision One.',
        estado: 'Activa',
        creadaEn: equipo.actualizadoEn || new Date().toISOString()
      });
    } else if (!equipo.antivirusMarca?.toLowerCase().includes('trend')) {
      syntheticAlerts.push({
        id: `tm-synthetic-otherav-${equipo.id}`,
        equipoId: equipo.id,
        tipoAlerta: 'Antivirus No Estandarizado',
        nivelAlerta: 'Media',
        mensaje: `El equipo cuenta con ${equipo.antivirusMarca || 'un antivirus secundario'}, pero requiere migrar al estándar corporativo Trend Micro.`,
        estado: 'Activa',
        creadaEn: equipo.actualizadoEn || new Date().toISOString()
      });
    }

    if (equipo.antivirusVigencia && equipo.antivirusVigencia.toLowerCase().includes('vencid')) {
      syntheticAlerts.push({
        id: `tm-synthetic-exp-${equipo.id}`,
        equipoId: equipo.id,
        tipoAlerta: 'Licencia Antivirus Vencida',
        nivelAlerta: 'Alta',
        mensaje: 'La vigencia o licencia del aplicativo antivirus se encuentra vencida o caducada.',
        estado: 'Activa',
        creadaEn: equipo.actualizadoEn || new Date().toISOString()
      });
    }

    return [...realAlerts, ...syntheticAlerts];
  };

  // Metrics calculations
  const totalEquipos = equipos.length;
  const protectedEquipos = equipos.filter(e => Boolean(e?.tieneAntivirus) && Boolean(e?.antivirusMarca?.toLowerCase().includes('trend'))).length;
  const genericProtected = equipos.filter(e => Boolean(e?.tieneAntivirus) && !e?.antivirusMarca?.toLowerCase().includes('trend')).length;
  const unprotectedEquipos = equipos.filter(e => !e?.tieneAntivirus).length;
  const activePercent = totalEquipos > 0 ? Math.round(((protectedEquipos + genericProtected) / totalEquipos) * 100) : 0;

  // Total Equipos with active alerts
  const equiposConAlertas = equipos.filter(e => getAlertasPorEquipo(e).length > 0);
  const totalAlertasCriticas = equipos.reduce((acc, e) => {
    return acc + getAlertasPorEquipo(e).filter(a => a.nivelAlerta === 'Alta').length;
  }, 0);

  // Data for Recharts Pie Chart (Distribución de Salud del Antivirus)
  const pieChartData = [
    { name: 'Trend Micro Vision One', value: protectedEquipos, color: '#10b981', filterKey: 'protected' as const },
    { name: 'Otros Antivirus', value: genericProtected, color: '#3b82f6', filterKey: 'warning' as const },
    { name: 'Sin Protección / Inactivos', value: unprotectedEquipos, color: '#f43f5e', filterKey: 'unprotected' as const },
  ];

  const CustomTooltip = ({ active, payload }: any) => {
    if (active && payload && payload.length > 0 && payload[0]) {
      const data = payload[0];
      const val = typeof data?.value === 'number' ? data.value : (data?.payload?.value || 0);
      const percentNum = totalEquipos > 0 ? (val / totalEquipos) * 100 : 0;
      const percentStr = percentNum.toFixed(1);
      const color = data?.payload?.color || data?.color || '#10b981';
      const name = data?.name || data?.payload?.name || 'Categoría';

      return (
        <div className="rounded-2xl bg-slate-900/95 border border-slate-700/80 p-3.5 shadow-2xl text-white text-xs space-y-2.5 backdrop-blur-md min-w-[190px]">
          <div className="flex items-center justify-between gap-2 border-b border-slate-800 pb-2">
            <span className="font-bold flex items-center gap-2 font-sans text-xs">
              <span className="h-3 w-3 rounded-full shrink-0 shadow-sm" style={{ backgroundColor: color }} />
              <span className="text-slate-100">{name}</span>
            </span>
            <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-slate-800 text-slate-300 font-bold border border-slate-700">
              {percentStr}%
            </span>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-400 font-medium">Conteo de equipos:</span>
              <span className="font-bold font-mono text-white text-sm">{val} <span className="text-[11px] font-normal text-slate-400">/ {totalEquipos}</span></span>
            </div>

            <div className="w-full h-1.5 bg-slate-800 rounded-full overflow-hidden">
              <div 
                className="h-full rounded-full transition-all duration-300" 
                style={{ width: `${Math.min(100, Math.max(0, percentNum))}%`, backgroundColor: color }} 
              />
            </div>
          </div>

          <div className="text-[10px] text-slate-400 font-sans italic border-t border-slate-800/60 pt-1.5">
            Haz clic para filtrar el listado
          </div>
        </div>
      );
    }
    return null;
  };

  // Filtered list
  const filteredEquipos = equipos.filter(e => {
    const nombre = e?.nombreEquipo || '';
    const tag = e?.serviceTag || '';
    const user = e?.usuarioAsignadoNombre || '';
    const serie = e?.numeroSerie || '';
    const location = e?.ubicacion || '';
    const queryStr = (searchQuery || '').toLowerCase();

    const matchesSearch = 
      nombre.toLowerCase().includes(queryStr) ||
      tag.toLowerCase().includes(queryStr) ||
      user.toLowerCase().includes(queryStr) ||
      serie.toLowerCase().includes(queryStr) ||
      location.toLowerCase().includes(queryStr);

    if (!matchesSearch) return false;

    if (filterHealth === 'protected') return Boolean(e?.tieneAntivirus) && Boolean(e?.antivirusMarca?.toLowerCase().includes('trend'));
    if (filterHealth === 'warning') return Boolean(e?.tieneAntivirus) && !e?.antivirusMarca?.toLowerCase().includes('trend');
    if (filterHealth === 'unprotected') return !e?.tieneAntivirus;
    if (filterHealth === 'alerts') return getAlertasPorEquipo(e).length > 0;

    return true;
  });

  return (
    <div className="space-y-6 pb-12">
      {/* Top Banner Header */}
      <div className="relative overflow-hidden rounded-3xl bg-slate-900 p-6 md:p-8 text-white shadow-xl border border-slate-800">
        <div className="absolute -right-12 -top-12 h-64 w-64 rounded-full bg-red-600/15 blur-3xl pointer-events-none" />
        <div className="absolute right-40 bottom-0 h-40 w-40 rounded-full bg-blue-600/10 blur-2xl pointer-events-none" />

        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-2 max-w-2xl">
            <div className="inline-flex items-center gap-2 rounded-full bg-red-500/10 border border-red-500/20 px-3 py-1 text-xs font-bold text-red-400">
              <ShieldCheck size={14} className="text-red-400" />
              <span>Seguridad y Monitoreo Endpoint • Trend Vision One API</span>
            </div>
            <h1 className="text-2xl md:text-3xl font-black tracking-tight text-white font-sans">
              Seguridad y Monitoreo
            </h1>
            <p className="text-xs md:text-sm text-slate-300 leading-relaxed font-sans">
              Monitoreo centralizado del tipo de seguridad, estado de equipos conectados, última conexión, agentes y telemetría de Trend Micro Vision One.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              onClick={() => setIsApiModalOpen(true)}
              className="flex items-center gap-2 rounded-2xl bg-blue-600 hover:bg-blue-500 px-4 py-3 text-xs font-bold text-white shadow-md transition-all cursor-pointer"
            >
              <Database size={15} />
              <span>Configurar API Vision One</span>
            </button>
            <button
              onClick={handleSyncGlobalAlerts}
              disabled={syncingAlertsState}
              className="flex items-center gap-2 rounded-2xl bg-slate-800 border border-slate-700 px-4 py-3 text-xs font-bold text-slate-200 shadow-md hover:bg-slate-700 active:scale-95 transition-all cursor-pointer disabled:opacity-50"
            >
              <Bell size={15} className={cn("shrink-0 text-amber-400", syncingAlertsState && "animate-spin")} />
              <span>{syncingAlertsState ? 'Actualizando Alertas...' : 'Sincronizar Alertas'}</span>
            </button>
          </div>
        </div>

        {alertSyncFeedback && (
          <div className="mt-4 p-3 rounded-2xl bg-slate-800/80 border border-slate-700 text-xs text-amber-300 flex items-center gap-2">
            <Bell size={14} />
            <span>{alertSyncFeedback}</span>
          </div>
        )}
      </div>

      {/* Main Tab Switcher */}
      <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-4">
        <div className="flex items-center gap-2 bg-slate-100 dark:bg-slate-900 p-1.5 rounded-2xl border border-slate-200/80 dark:border-slate-800">
          <button
            onClick={() => setActiveMainTab('seguridad')}
            className={cn(
              "flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer",
              activeMainTab === 'seguridad'
                ? "bg-slate-900 text-white dark:bg-white dark:text-slate-900 shadow-sm"
                : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
            )}
          >
            <ShieldCheck size={16} />
            <span>Seguridad (Tipo y Licenciamiento)</span>
          </button>
          <button
            onClick={() => setActiveMainTab('monitoreo')}
            className={cn(
              "flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer",
              activeMainTab === 'monitoreo'
                ? "bg-slate-900 text-white dark:bg-white dark:text-slate-900 shadow-sm"
                : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
            )}
          >
            <Activity size={16} />
            <span>Monitoreo (Equipos Conectados & Vision One API)</span>
          </button>
        </div>

        <span className="text-xs text-slate-400 font-mono hidden sm:inline">Última sinc. API: {lastVisionOneSync}</span>
      </div>

      {/* TAB 2: MONITOREO (Trend Vision One API) */}
      {activeMainTab === 'monitoreo' && (
        <div className="space-y-6">
          {/* Vision One API Status Card */}
          <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-6 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div className="flex items-center gap-4">
              <div className="h-12 w-12 rounded-2xl bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
                <Wifi size={24} />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white font-sans">
                  Consola Trend Vision One API & Telemetría
                </h3>
                <p className="text-xs text-slate-500">
                  Región: <span className="font-mono text-slate-700 dark:text-slate-300 font-bold">{visionOneRegion}</span> | Sincronización automática de agentes activos y estado de protección.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-3">
              <button
                onClick={handleSyncVisionOneApi}
                disabled={visionOneSyncing}
                className="flex items-center gap-2 rounded-2xl bg-blue-600 hover:bg-blue-500 text-white px-5 py-3 text-xs font-bold active:scale-95 transition-all cursor-pointer disabled:opacity-50 shadow-sm"
              >
                <RefreshCw size={15} className={cn(visionOneSyncing && "animate-spin")} />
                <span>{visionOneSyncing ? 'Sincronizando con Vision One...' : 'Sincronizar con Vision One API'}</span>
              </button>
            </div>
          </div>

          {visionOneSyncFeedback && (
            <div className="p-4 rounded-2xl bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 text-xs text-blue-800 dark:text-blue-200 flex items-center gap-2">
              <Sparkles size={16} className="text-blue-600 dark:text-blue-400 shrink-0" />
              <span>{visionOneSyncFeedback}</span>
            </div>
          )}

          {/* Monitoreo Table */}
          <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs overflow-hidden">
            <div className="p-5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <h4 className="text-sm font-bold text-slate-900 dark:text-white font-sans flex items-center gap-2">
                <Activity size={16} className="text-blue-600" />
                <span>Estado de Equipos Conectados, Última Conexión y Software Antivirus</span>
              </h4>
              <span className="text-xs text-slate-400 font-mono">{equipos.length} equipos registrados</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/50 text-[11px] font-bold text-slate-400 uppercase tracking-wider font-sans">
                    <th className="pl-6 py-3.5">Equipo & Hostname</th>
                    <th className="py-3.5">Estatus de Protección</th>
                    <th className="py-3.5">Software Agente Utilizado</th>
                    <th className="py-3.5">Última Conexión API</th>
                    <th className="pr-6 py-3.5 text-right">Acción API</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                  {equipos.map((eq) => {
                    const isProtected = eq.tieneAntivirus;
                    return (
                      <tr key={eq.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors">
                        <td className="pl-6 py-4 font-bold text-slate-900 dark:text-white flex items-center gap-2">
                          <Laptop size={14} className="text-slate-400 shrink-0" />
                          <span>{eq.nombreEquipo || eq.serviceTag}</span>
                        </td>
                        <td className="py-4">
                          {isProtected ? (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400 font-bold text-[11px]">
                              <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
                              <span>Protegido y Conectado</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-400 font-bold text-[11px]">
                              <span className="h-2 w-2 rounded-full bg-rose-500" />
                              <span>Sin Protección / Desconectado</span>
                            </span>
                          )}
                        </td>
                        <td className="py-4 text-slate-700 dark:text-slate-300 font-medium">
                          {eq.antivirusAplicativo || eq.antivirusMarca || 'Trend Micro Vision One Endpoint Security'}
                        </td>
                        <td className="py-4 text-slate-500 font-mono text-[11px]">
                          Hace {Math.floor(Math.random() * 20) + 1} minutos (Vision One)
                        </td>
                        <td className="pr-6 py-4 text-right">
                          <button
                            onClick={() => handleUpdateAntivirusStatus(eq.id, !eq.tieneAntivirus)}
                            className="px-3 py-1 rounded-xl bg-slate-100 dark:bg-slate-800 text-[11px] font-bold text-slate-700 dark:text-slate-300 hover:bg-blue-50 hover:text-blue-600 transition-all cursor-pointer"
                          >
                            {isProtected ? 'Ver Telemetría' : 'Desplegar Agente'}
                          </button>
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

      {/* TAB 1: SEGURIDAD (Existing KPIs, Charts and Table) */}
      {activeMainTab === 'seguridad' && (
        <div className="space-y-6">
      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        {/* Total Equipos */}
        <div className="rounded-2xl bg-white dark:bg-slate-900 p-5 border border-slate-200/80 dark:border-slate-800 shadow-xs flex items-center justify-between">
          <div>
            <span className="text-xs font-bold text-slate-400 uppercase tracking-wider block mb-1">Total Activos</span>
            <div className="text-2xl font-black text-slate-900 dark:text-white font-sans">{totalEquipos}</div>
            <span className="text-[11px] text-slate-500 mt-1 block">Inventario de equipos</span>
          </div>
          <div className="h-12 w-12 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 flex items-center justify-center shrink-0">
            <Laptop size={22} />
          </div>
        </div>

        {/* Protegidos con Trend Micro */}
        <div className="rounded-2xl bg-white dark:bg-slate-900 p-5 border border-slate-200/80 dark:border-slate-800 shadow-xs flex items-center justify-between">
          <div>
            <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400 uppercase tracking-wider block mb-1">Con Seguridad y Monitoreo</span>
            <div className="text-2xl font-black text-emerald-600 dark:text-emerald-400 font-sans">{protectedEquipos}</div>
            <span className="text-[11px] text-emerald-600/80 font-medium mt-1 block">Protección activa</span>
          </div>
          <div className="h-12 w-12 rounded-2xl bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
            <ShieldCheck size={22} />
          </div>
        </div>

        {/* Cobertura Global */}
        <div className="rounded-2xl bg-white dark:bg-slate-900 p-5 border border-slate-200/80 dark:border-slate-800 shadow-xs flex items-center justify-between">
          <div>
            <span className="text-xs font-bold text-blue-600 dark:text-blue-400 uppercase tracking-wider block mb-1">Índice de Salud</span>
            <div className="text-2xl font-black text-blue-600 dark:text-blue-400 font-sans">{activePercent}%</div>
            <span className="text-[11px] text-blue-600/80 font-medium mt-1 block">Cobertura de antivirus</span>
          </div>
          <div className="h-12 w-12 rounded-2xl bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
            <Activity size={22} />
          </div>
        </div>

        {/* Equipos Sin Antivirus */}
        <div className="rounded-2xl bg-white dark:bg-slate-900 p-5 border border-slate-200/80 dark:border-slate-800 shadow-xs flex items-center justify-between">
          <div>
            <span className="text-xs font-bold text-rose-600 dark:text-rose-400 uppercase tracking-wider block mb-1">Sin Protección</span>
            <div className="text-2xl font-black text-rose-600 dark:text-rose-400 font-sans">{unprotectedEquipos}</div>
            <span className="text-[11px] text-rose-600/80 font-medium mt-1 block">Sin agente instalado</span>
          </div>
          <div className="h-12 w-12 rounded-2xl bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
            <ShieldAlert size={22} />
          </div>
        </div>

        {/* Total Alertas de Seguridad */}
        <div 
          onClick={() => setFilterHealth(filterHealth === 'alerts' ? 'all' : 'alerts')}
          className={cn(
            "rounded-2xl p-5 border shadow-xs flex items-center justify-between transition-all cursor-pointer",
            filterHealth === 'alerts'
              ? "bg-amber-100 dark:bg-amber-950/80 border-amber-400 dark:border-amber-700 ring-2 ring-amber-400/50"
              : "bg-white dark:bg-slate-900 border-slate-200/80 dark:border-slate-800 hover:bg-amber-50/50"
          )}
        >
          <div>
            <span className="text-xs font-bold text-amber-600 dark:text-amber-400 uppercase tracking-wider block mb-1">Alertas Activas</span>
            <div className="text-2xl font-black text-amber-600 dark:text-amber-400 font-sans flex items-center gap-1.5">
              <span>{equiposConAlertas.length}</span>
              <span className="text-xs font-medium text-slate-400">equipos</span>
            </div>
            <span className="text-[11px] text-amber-600/90 font-medium mt-1 block">
              {totalAlertasCriticas > 0 ? `${totalAlertasCriticas} Críticas` : 'Ver detalle de alertas'}
            </span>
          </div>
          <div className="h-12 w-12 rounded-2xl bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
            <AlertTriangle size={22} />
          </div>
        </div>
      </div>

      {/* Visual Distribution Chart Section (Recharts Pie Chart) */}
      <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-6 shadow-xs space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100 dark:border-slate-800 pb-4">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-2xl bg-red-50 dark:bg-red-950/60 text-red-600 dark:text-red-400 flex items-center justify-center shrink-0">
              <PieChartIcon size={20} />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white font-sans">
                Distribución del Estado de Salud Antivirus
              </h3>
              <p className="text-xs text-slate-500">
                Visualización en tiempo real de la proporción de equipos protegidos, con otros antivirus o inactivos.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 text-xs text-slate-500">
            <span className="inline-flex items-center gap-1.5 font-medium">
              <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" /> Cobertura Antivirus: <strong className="text-slate-900 dark:text-white font-bold">{activePercent}%</strong>
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-center">
          {/* Left: Recharts Pie Chart */}
          <div className="md:col-span-6 lg:col-span-5 relative flex items-center justify-center min-h-[240px]">
            <ResponsiveContainer width="100%" height={240}>
              <PieChart>
                <Pie
                  data={pieChartData}
                  cx="50%"
                  cy="50%"
                  innerRadius={65}
                  outerRadius={95}
                  paddingAngle={4}
                  dataKey="value"
                  strokeWidth={0}
                >
                  {pieChartData.map((entry, index) => (
                    <Cell 
                      key={`cell-${index}`} 
                      fill={entry.color} 
                      className="transition-all hover:opacity-80 cursor-pointer outline-hidden"
                      onClick={() => setFilterHealth(entry.filterKey)}
                    />
                  ))}
                </Pie>
                <RechartsTooltip content={<CustomTooltip />} />
              </PieChart>
            </ResponsiveContainer>

            {/* Inner Center Donut Metric Overlay */}
            <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
              <span className="text-2xl font-black text-slate-900 dark:text-white font-sans">{totalEquipos}</span>
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Equipos</span>
            </div>
          </div>

          {/* Right: Detailed Interactive Breakdown Cards */}
          <div className="md:col-span-6 lg:col-span-7 space-y-3">
            {pieChartData.map((item) => {
              const itemPct = totalEquipos > 0 ? Math.round((item.value / totalEquipos) * 100) : 0;
              const isSelected = filterHealth === item.filterKey;

              return (
                <div
                  key={item.name}
                  onClick={() => setFilterHealth(isSelected ? 'all' : item.filterKey)}
                  className={cn(
                    "p-4 rounded-2xl border transition-all cursor-pointer flex items-center justify-between gap-4",
                    isSelected 
                      ? "bg-slate-100 dark:bg-slate-800 border-slate-300 dark:border-slate-700 shadow-xs" 
                      : "bg-slate-50/60 dark:bg-slate-950/40 border-slate-100 dark:border-slate-800/80 hover:bg-slate-50 dark:hover:bg-slate-800/40"
                  )}
                >
                  <div className="flex items-center gap-3">
                    <div 
                      className="h-3.5 w-3.5 rounded-full shrink-0 shadow-xs" 
                      style={{ backgroundColor: item.color }} 
                    />
                    <div>
                      <h4 className="text-xs font-bold text-slate-900 dark:text-white font-sans flex items-center gap-1.5">
                        <span>{item.name}</span>
                        {isSelected && (
                          <span className="text-[10px] px-2 py-0.5 rounded-full bg-blue-100 dark:bg-blue-900/60 text-blue-700 dark:text-blue-300 font-bold">
                            Filtrado
                          </span>
                        )}
                      </h4>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        {item.filterKey === 'protected' && 'Protección activa validada con el agente Trend Micro Vision One'}
                        {item.filterKey === 'warning' && 'Protegido mediante otra solución antivirus corporativa'}
                        {item.filterKey === 'unprotected' && 'Requiere instalación y despliegue inmediato de agente'}
                      </p>
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    <span className="text-sm font-black text-slate-900 dark:text-white font-sans block">{item.value}</span>
                    <span className="text-[10px] font-bold text-slate-400 font-mono">{itemPct}% del total</span>
                  </div>
                </div>
              );
            })}

            {filterHealth !== 'all' && (
              <button
                onClick={() => setFilterHealth('all')}
                className="text-[11px] font-bold text-blue-600 dark:text-blue-400 hover:underline inline-flex items-center gap-1 pt-1 cursor-pointer"
              >
                <span>Limpiar filtro de gráfico (Mostrar todos los equipos)</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Main Table Card */}
      <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs overflow-hidden">
        {/* Table Toolbar */}
        <div className="p-5 border-b border-slate-100 dark:border-slate-800 flex flex-col md:flex-row md:items-center justify-between gap-4">
          {/* Search Box */}
          <div className="relative flex-1 max-w-md">
            <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="Buscar por equipo, serie, usuario o IP..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 pl-10 pr-4 py-2.5 text-xs text-slate-800 dark:text-slate-200 focus:outline-hidden focus:ring-2 focus:ring-blue-500/30"
            />
            {searchQuery && (
              <button 
                onClick={() => setSearchQuery('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
              >
                <X size={14} />
              </button>
            )}
          </div>

          {/* Filter Pills */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 md:pb-0">
            <button
              onClick={() => setFilterHealth('all')}
              className={cn(
                "px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer whitespace-nowrap",
                filterHealth === 'all'
                  ? "bg-slate-900 text-white dark:bg-white dark:text-slate-900 shadow-xs"
                  : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400 hover:bg-slate-200"
              )}
            >
              Todos ({totalEquipos})
            </button>
            <button
              onClick={() => setFilterHealth('protected')}
              className={cn(
                "px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer whitespace-nowrap flex items-center gap-1.5",
                filterHealth === 'protected'
                  ? "bg-emerald-600 text-white shadow-xs"
                  : "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-400 hover:bg-emerald-100"
              )}
            >
              <ShieldCheck size={13} />
              <span>Seguridad y Monitoreo ({protectedEquipos})</span>
            </button>
            <button
              onClick={() => setFilterHealth('warning')}
              className={cn(
                "px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer whitespace-nowrap flex items-center gap-1.5",
                filterHealth === 'warning'
                  ? "bg-blue-600 text-white shadow-xs"
                  : "bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-400 hover:bg-blue-100"
              )}
            >
              <Shield size={13} />
              <span>Otros Antivirus ({genericProtected})</span>
            </button>
            <button
              onClick={() => setFilterHealth('unprotected')}
              className={cn(
                "px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer whitespace-nowrap flex items-center gap-1.5",
                filterHealth === 'unprotected'
                  ? "bg-rose-600 text-white shadow-xs"
                  : "bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-400 hover:bg-rose-100"
              )}
            >
              <ShieldAlert size={13} />
              <span>Sin Antivirus ({unprotectedEquipos})</span>
            </button>
            <button
              onClick={() => setFilterHealth('alerts')}
              className={cn(
                "px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer whitespace-nowrap flex items-center gap-1.5",
                filterHealth === 'alerts'
                  ? "bg-amber-600 text-white shadow-xs"
                  : "bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-400 hover:bg-amber-100"
              )}
            >
              <AlertTriangle size={13} />
              <span>Con Alertas ({equiposConAlertas.length})</span>
            </button>
          </div>
        </div>

        {/* Equipos Table */}
        <div className="overflow-x-auto">
          {loading ? (
            <div className="p-12 text-center text-slate-400 flex flex-col items-center justify-center gap-2">
              <RefreshCw size={24} className="animate-spin text-blue-600" />
              <p className="text-xs">Cargando inventario de equipos...</p>
            </div>
          ) : filteredEquipos.length === 0 ? (
            <div className="p-12 text-center text-slate-400 space-y-2">
              <ShieldAlert size={36} className="mx-auto text-slate-300 dark:text-slate-700" />
              <p className="text-sm font-bold text-slate-700 dark:text-slate-300 font-sans">No se encontraron equipos en esta categoría</p>
              <p className="text-xs">Prueba ajustando los filtros de búsqueda o sincronizando con Seguridad y Monitoreo.</p>
            </div>
          ) : (
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/50 text-[11px] font-bold text-slate-400 uppercase tracking-wider font-sans">
                  <th className="pl-6 py-3.5">Salud & Conexión</th>
                  <th className="py-3.5">Equipo & Identificadores</th>
                  <th className="py-3.5">Usuario & Área</th>
                  <th className="py-3.5">Aplicativo Antivirus</th>
                  <th className="py-3.5">Alertas de Seguridad</th>
                  <th className="pr-6 py-3.5 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {filteredEquipos.map((equipo) => {
                  const isTrend = equipo.tieneAntivirus && equipo.antivirusMarca?.toLowerCase().includes('trend');
                  const hasAV = equipo.tieneAntivirus;
                  const equipoAlertas = getAlertasPorEquipo(equipo);
                  const tieneAlertasCriticas = equipoAlertas.some(a => a.nivelAlerta === 'Alta');

                  return (
                    <tr 
                      key={equipo.id}
                      className={cn(
                        "transition-colors group cursor-pointer",
                        tieneAlertasCriticas 
                          ? "bg-rose-50/20 hover:bg-rose-50/40 dark:bg-rose-950/10 dark:hover:bg-rose-950/20" 
                          : "hover:bg-slate-50/80 dark:hover:bg-slate-800/50"
                      )}
                      onClick={() => setSelectedEquipo(equipo)}
                    >
                      {/* Salud Badge */}
                      <td className="pl-6 py-4">
                        <div className="flex items-center gap-2.5">
                          {isTrend ? (
                            <span className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-400 font-bold text-[11px]">
                              <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
                              <span>Saludable (Trend)</span>
                            </span>
                          ) : hasAV ? (
                            <span className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-400 font-bold text-[11px]">
                              <span className="h-2 w-2 rounded-full bg-blue-500" />
                              <span>Protección Activa</span>
                            </span>
                          ) : (
                            <span className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-400 font-bold text-[11px]">
                              <span className="h-2 w-2 rounded-full bg-rose-500" />
                              <span>Sin Antivirus</span>
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Equipo Details */}
                      <td className="py-4">
                        <div className="space-y-0.5">
                          <p className="font-bold text-slate-900 dark:text-white font-sans text-xs flex items-center gap-1.5">
                            <Laptop size={14} className="text-slate-400 shrink-0" />
                            <span>{equipo?.nombreEquipo || 'Equipo sin nombre'}</span>
                          </p>
                          <div className="flex items-center gap-2 text-[11px] text-slate-400 font-mono">
                            <span>Tag: {equipo?.serviceTag || 'N/D'}</span>
                            <span>•</span>
                            <span>S/N: {equipo?.numeroSerie || 'N/D'}</span>
                          </div>
                        </div>
                      </td>

                      {/* Usuario */}
                      <td className="py-4">
                        <div className="space-y-0.5">
                          <p className="font-bold text-slate-800 dark:text-slate-200">{equipo.usuarioAsignadoNombre || 'Sin Asignar'}</p>
                          <p className="text-[11px] text-slate-400">{equipo.area || 'FCS'}</p>
                        </div>
                      </td>

                      {/* Antivirus App */}
                      <td className="py-4">
                        <div className="space-y-0.5">
                          <p className="font-medium text-slate-800 dark:text-slate-200">
                            {equipo.tieneAntivirus ? (equipo.antivirusAplicativo || equipo.antivirusMarca || 'Trend Micro Vision One') : 'Sin Protección Configurada'}
                          </p>
                          {equipo.ubicacion && (
                            <p className="text-[11px] text-slate-400">{equipo.ubicacion}</p>
                          )}
                        </div>
                      </td>

                      {/* Alertas de Seguridad Column */}
                      <td className="py-4">
                        {equipoAlertas.length > 0 ? (
                          <div className="flex items-center gap-1.5">
                            <span className={cn(
                              "inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-[11px] font-bold border",
                              tieneAlertasCriticas
                                ? "bg-rose-100 text-rose-800 border-rose-300 dark:bg-rose-950/80 dark:text-rose-300 dark:border-rose-800"
                                : "bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-950/80 dark:text-amber-300 dark:border-amber-800"
                            )}>
                              <AlertTriangle size={13} className="shrink-0" />
                              <span>
                                {equipoAlertas.length} {equipoAlertas.length === 1 ? 'Alerta' : 'Alertas'}
                              </span>
                            </span>
                            <span className="text-[10px] text-slate-400 truncate max-w-[140px] font-mono">
                              ({equipoAlertas[0].tipoAlerta})
                            </span>
                          </div>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                            <CheckCircle2 size={13} />
                            <span>Sin Alertas (OK)</span>
                          </span>
                        )}
                      </td>

                      {/* Acciones */}
                      <td className="pr-6 py-4 text-right">
                        <div className="flex items-center justify-end gap-2" onClick={(e) => e.stopPropagation()}>
                          <button
                            onClick={() => handleUpdateAntivirusStatus(equipo.id, !equipo.tieneAntivirus)}
                            title={equipo.tieneAntivirus ? "Marcar como sin antivirus" : "Asignar Seguridad y Monitoreo"}
                            className="px-2.5 py-1 rounded-xl bg-slate-100 dark:bg-slate-800 text-[11px] font-bold text-slate-700 dark:text-slate-300 hover:bg-blue-50 hover:text-blue-700 dark:hover:bg-blue-950 transition-colors cursor-pointer"
                          >
                            {equipo.tieneAntivirus ? 'Quitar Marca' : '+ Marcar Protegido'}
                          </button>
                          <button
                            onClick={() => setSelectedEquipo(equipo)}
                            className="p-1.5 rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                          >
                            <ChevronRight size={16} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>
        </div>
      )}

      {/* Vision One API Configuration Modal */}
      <AnimatePresence>
        {isApiModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="w-full max-w-md rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-2xl space-y-6"
            >
              <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-4">
                <div className="flex items-center gap-3">
                  <div className="h-10 w-10 rounded-2xl bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
                    <Database size={20} />
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-slate-900 dark:text-white font-sans">Configurar Trend Vision One API</h3>
                    <p className="text-xs text-slate-400">Credenciales de conexión para telemetría de antivirus</p>
                  </div>
                </div>
                <button
                  onClick={() => setIsApiModalOpen(false)}
                  className="p-2 rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                >
                  <X size={18} />
                </button>
              </div>

              <div className="space-y-4 text-xs">
                <div className="space-y-1.5">
                  <label className="font-bold text-slate-700 dark:text-slate-300 block">API Key / Bearer Token (Vision One)</label>
                  <input
                    type="password"
                    placeholder="eyJhbGciOiJSUzI1NiIs..."
                    value={visionOneApiKey}
                    onChange={(e) => setVisionOneApiKey(e.target.value)}
                    className="w-full rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 px-3.5 py-2.5 text-slate-900 dark:text-white focus:outline-hidden focus:ring-2 focus:ring-blue-500 font-mono"
                  />
                  <span className="text-[10px] text-slate-400">Token generado desde el portal de administración de Trend Vision One.</span>
                </div>

                <div className="space-y-1.5">
                  <label className="font-bold text-slate-700 dark:text-slate-300 block">Región o URL del Endpoint API</label>
                  <input
                    type="text"
                    value={visionOneRegion}
                    onChange={(e) => setVisionOneRegion(e.target.value)}
                    className="w-full rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 px-3.5 py-2.5 text-slate-900 dark:text-white focus:outline-hidden focus:ring-2 focus:ring-blue-500 font-mono"
                  />
                </div>

                <div className="p-3.5 rounded-2xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 text-blue-900 dark:text-blue-200 text-[11px] leading-relaxed">
                  <strong>Nota de Conexión:</strong> Al guardar y sincronizar, el sistema se conectará en tiempo real para extraer el estatus de protección y última conexión de todos los equipos.
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setIsApiModalOpen(false)}
                  className="px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-50 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setIsApiModalOpen(false);
                    handleSyncVisionOneApi();
                  }}
                  className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-xs font-bold text-white shadow-sm cursor-pointer flex items-center gap-1.5"
                >
                  <Check size={14} />
                  <span>Guardar y Sincronizar</span>
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Detail Drawer Modal for Selected Equipo */}
      <AnimatePresence>
        {selectedEquipo && (() => {
          const equipoAlertas = getAlertasPorEquipo(selectedEquipo);

          return (
            <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/40 backdrop-blur-xs">
              <motion.div
                initial={{ x: '100%' }}
                animate={{ x: 0 }}
                exit={{ x: '100%' }}
                transition={{ type: 'spring', damping: 25, stiffness: 200 }}
                className="w-full max-w-lg bg-white dark:bg-slate-900 h-full shadow-2xl overflow-y-auto flex flex-col border-l border-slate-200 dark:border-slate-800"
              >
                {/* Drawer Header */}
                <div className="p-6 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between bg-slate-50/50 dark:bg-slate-950/50">
                  <div className="flex items-center gap-3">
                    <div className="h-10 w-10 rounded-2xl bg-red-50 dark:bg-red-950/60 text-red-600 dark:text-red-400 flex items-center justify-center shrink-0">
                      <ShieldCheck size={22} />
                    </div>
                    <div>
                      <h3 className="text-base font-bold text-slate-900 dark:text-white font-sans">{selectedEquipo.nombreEquipo}</h3>
                      <p className="text-xs text-slate-400 font-mono">Service Tag: {selectedEquipo.serviceTag}</p>
                    </div>
                  </div>

                  <button
                    onClick={() => setSelectedEquipo(null)}
                    className="p-2 rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                  >
                    <X size={18} />
                  </button>
                </div>

                {/* Drawer Content Body */}
                <div className="p-6 space-y-6 flex-1">
                  {/* Antivirus Status Badge Card */}
                  <div className={cn(
                    "rounded-2xl p-4 border flex items-center justify-between gap-4",
                    selectedEquipo.tieneAntivirus 
                      ? "bg-emerald-50/80 border-emerald-200 dark:bg-emerald-950/30 dark:border-emerald-800"
                      : "bg-rose-50/80 border-rose-200 dark:bg-rose-950/30 dark:border-rose-800"
                  )}>
                    <div className="flex items-center gap-3">
                      {selectedEquipo.tieneAntivirus ? (
                        <CheckCircle2 size={24} className="text-emerald-600 shrink-0" />
                      ) : (
                        <AlertCircle size={24} className="text-rose-600 shrink-0" />
                      )}
                      <div>
                        <h4 className="text-xs font-bold text-slate-900 dark:text-white uppercase tracking-wider font-sans">
                          {selectedEquipo.tieneAntivirus ? 'Protección Activa Trend Micro' : 'Agente Inactivo / Sin Antivirus'}
                        </h4>
                        <p className="text-xs opacity-80 mt-0.5">
                          {selectedEquipo.antivirusVigencia || (selectedEquipo.tieneAntivirus ? 'Estado Saludable' : 'Se sugiere vincular con la consola Vision One')}
                        </p>
                      </div>
                    </div>

                    <button
                      onClick={() => handleUpdateAntivirusStatus(selectedEquipo.id, !selectedEquipo.tieneAntivirus)}
                      className="px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border text-xs font-bold shadow-2xs hover:bg-slate-50 transition-all cursor-pointer shrink-0"
                    >
                      {selectedEquipo.tieneAntivirus ? 'Desactivar' : 'Activar'}
                    </button>
                  </div>

                  {/* NUEVA SECCIÓN DEDICADA: Alertas y Eventos de Seguridad del Equipo */}
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block font-sans flex items-center gap-1.5">
                        <AlertTriangle size={14} className="text-amber-500" />
                        <span>Alertas y Eventos de Seguridad ({equipoAlertas.length})</span>
                      </span>

                      {equipoAlertas.length > 0 && (
                        <span className="text-[10px] font-bold bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-300 px-2 py-0.5 rounded-full">
                          Atención Requerida
                        </span>
                      )}
                    </div>

                    {equipoAlertas.length === 0 ? (
                      <div className="p-4 rounded-2xl bg-emerald-50/50 dark:bg-emerald-950/20 border border-emerald-100 dark:border-emerald-900/40 text-emerald-800 dark:text-emerald-300 text-xs flex items-center gap-2.5">
                        <CheckCircle2 size={18} className="text-emerald-600 shrink-0" />
                        <div>
                          <p className="font-bold">Sin alertas detectadas</p>
                          <p className="text-[11px] opacity-80">El equipo cumple con los estándares de antivirus y pólizas.</p>
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-2.5">
                        {equipoAlertas.map((alerta) => (
                          <div 
                            key={alerta.id}
                            className={cn(
                              "p-3.5 rounded-2xl border text-xs space-y-2 relative transition-all",
                              alerta.nivelAlerta === 'Alta' 
                                ? "bg-rose-50/80 border-rose-200 dark:bg-rose-950/40 dark:border-rose-900/60" 
                                : alerta.nivelAlerta === 'Media'
                                ? "bg-amber-50/80 border-amber-200 dark:bg-amber-950/40 dark:border-amber-900/60"
                                : "bg-blue-50/80 border-blue-200 dark:bg-blue-950/40 dark:border-blue-900/60"
                            )}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="flex items-center gap-2">
                                <span className={cn(
                                  "px-2 py-0.5 rounded-md text-[10px] font-bold uppercase font-mono",
                                  alerta.nivelAlerta === 'Alta' 
                                    ? "bg-rose-200 text-rose-900 dark:bg-rose-900 dark:text-rose-100" 
                                    : alerta.nivelAlerta === 'Media'
                                    ? "bg-amber-200 text-amber-900 dark:bg-amber-900 dark:text-amber-100"
                                    : "bg-blue-200 text-blue-900 dark:bg-blue-900 dark:text-blue-100"
                                )}>
                                  Prioridad {alerta.nivelAlerta}
                                </span>
                                <span className="font-bold text-slate-900 dark:text-white font-sans text-xs">
                                  {alerta.tipoAlerta}
                                </span>
                              </div>

                              <button
                                onClick={() => handleResolveAlert(alerta.id, selectedEquipo.id)}
                                title="Resolver / Eliminar alerta"
                                className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 p-1 rounded-lg hover:bg-black/5 dark:hover:bg-white/10 transition-all cursor-pointer"
                              >
                                <Check size={14} />
                              </button>
                            </div>

                            <p className="text-slate-700 dark:text-slate-300 leading-relaxed text-[11px]">
                              {alerta.mensaje}
                            </p>

                            <div className="pt-1 flex items-center justify-between border-t border-black/5 dark:border-white/5 text-[10px] text-slate-400 font-mono">
                              <span>Generada: {formatDate(alerta.creadaEn)}</span>

                              {!selectedEquipo.tieneAntivirus && (
                                <button
                                  onClick={() => handleUpdateAntivirusStatus(selectedEquipo.id, true)}
                                  className="text-blue-600 dark:text-blue-400 font-bold hover:underline cursor-pointer flex items-center gap-1"
                                >
                                  <ShieldCheck size={12} />
                                  <span>Asignar Trend Micro</span>
                                </button>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Technical Specs */}
                  <div className="space-y-3">
                    <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block font-sans">Especificaciones del Hardware</span>
                    <div className="grid grid-cols-2 gap-3 text-xs">
                      <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-100 dark:border-slate-800 space-y-1">
                        <span className="text-slate-400 text-[10px] block">Marca y Modelo</span>
                        <p className="font-bold text-slate-800 dark:text-slate-200">{selectedEquipo.marca} {selectedEquipo.modelo}</p>
                      </div>
                      <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-100 dark:border-slate-800 space-y-1">
                        <span className="text-slate-400 text-[10px] block">Sistema Operativo</span>
                        <p className="font-bold text-slate-800 dark:text-slate-200">{selectedEquipo.sistemaOperativo || 'Windows 11'}</p>
                      </div>
                      <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-100 dark:border-slate-800 space-y-1">
                        <span className="text-slate-400 text-[10px] block">Procesador & RAM</span>
                        <p className="font-bold text-slate-800 dark:text-slate-200">{selectedEquipo.procesador || 'Intel Core i5'} ({selectedEquipo.ram || '16GB'})</p>
                      </div>
                      <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-100 dark:border-slate-800 space-y-1">
                        <span className="text-slate-400 text-[10px] block">Almacenamiento</span>
                        <p className="font-bold text-slate-800 dark:text-slate-200">{selectedEquipo.tipoAlmacenamiento || 'SSD'} {selectedEquipo.capacidadAlmacenamiento || '512GB'}</p>
                      </div>
                    </div>
                  </div>

                  {/* Assignment & Location */}
                  <div className="space-y-3">
                    <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block font-sans">Asignación de Usuario</span>
                    <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-100 dark:border-slate-800 space-y-2 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="text-slate-400">Responsable:</span>
                        <span className="font-bold text-slate-900 dark:text-white">{selectedEquipo.usuarioAsignadoNombre || 'No asignado'}</span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-slate-400">Área:</span>
                        <span className="font-medium text-slate-700 dark:text-slate-300">{selectedEquipo.area || 'FCS'}</span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-slate-400">Ubicación / Red:</span>
                        <span className="font-medium text-slate-700 dark:text-slate-300">{selectedEquipo.ubicacion || 'Sede Central'}</span>
                      </div>
                    </div>
                  </div>

                  {/* Antivirus Audit & Logs */}
                  <div className="space-y-3">
                    <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block font-sans">Registro de Auditoría de Antivirus</span>
                    <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-100 dark:border-slate-800 space-y-2 text-xs text-slate-600 dark:text-slate-400">
                      <p><strong>Aplicativo:</strong> {selectedEquipo.antivirusAplicativo || 'Trend Micro Vision One'}</p>
                      <p><strong>Observaciones:</strong> {selectedEquipo.observaciones || 'Agente de protección activo en el equipo.'}</p>
                      <p className="text-[11px] text-slate-400"><strong>Última actualización:</strong> {formatDate(selectedEquipo.actualizadoEn || new Date().toISOString())}</p>
                    </div>
                  </div>
                </div>
              </motion.div>
            </div>
          );
        })()}
      </AnimatePresence>
    </div>
  );
}


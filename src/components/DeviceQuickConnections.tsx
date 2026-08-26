import React from 'react';
import { useNavigate } from 'react-router-dom';
import { 
  Laptop, 
  ShieldCheck, 
  ShieldAlert, 
  Activity, 
  User, 
  ExternalLink,
  ChevronRight,
  Sparkles,
  Receipt
} from 'lucide-react';
import { Equipo } from '../types';
import { cn } from '../lib/utils';

interface DeviceQuickConnectionsProps {
  equipo?: Partial<Equipo> | null;
  identifier?: string;
  usuarioNombre?: string;
  hostname?: string;
  variant?: 'pills' | 'dropdown' | 'buttons' | 'banner';
  className?: string;
  excludeModule?: 'equipos' | 'facturacion' | 'garantias' | 'polizas' | 'trendmicro' | 'usuarios';
}

export const DeviceQuickConnections: React.FC<DeviceQuickConnectionsProps> = ({
  equipo,
  identifier,
  usuarioNombre,
  hostname,
  variant = 'pills',
  className,
  excludeModule
}) => {
  const navigate = useNavigate();

  const searchTag = (
    equipo?.serviceTag || 
    equipo?.numeroSerie || 
    identifier || 
    hostname || 
    equipo?.nombreEquipo || 
    ''
  ).trim();

  const host = (
    equipo?.nombreEquipo || 
    hostname || 
    equipo?.serviceTag || 
    searchTag
  ).trim();

  const userCustodio = (
    equipo?.usuarioAsignadoNombre || 
    usuarioNombre || 
    ''
  ).trim();

  const policyNumber = (
    equipo?.numeroPoliza || 
    searchTag
  ).trim();

  const handleGo = (e: React.MouseEvent, path: string, queryParam: string) => {
    e.stopPropagation();
    navigate(`${path}?search=${encodeURIComponent(queryParam)}`);
  };

  if (variant === 'banner') {
    return (
      <div className={cn("bg-slate-900 text-white rounded-2xl p-4 border border-slate-800 space-y-3 font-sans shadow-md", className)}>
        <div className="flex items-center justify-between">
          <span className="text-[10px] font-extrabold uppercase tracking-widest text-blue-400 flex items-center gap-1.5">
            <Sparkles size={12} />
            Ecosistema TI Vinculado
          </span>
          <span className="text-[10px] text-slate-400 font-mono">
            {searchTag ? `TAG: ${searchTag}` : 'Activo Seleccionado'}
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2">
          {excludeModule !== 'equipos' && (
            <button
              onClick={(e) => handleGo(e, '/equipos', searchTag)}
              className="flex items-center gap-2 p-2 rounded-xl bg-slate-800 hover:bg-blue-600/30 hover:border-blue-500 border border-slate-700/80 text-left transition-all group cursor-pointer"
            >
              <div className="h-7 w-7 rounded-lg bg-blue-500/20 text-blue-400 flex items-center justify-center shrink-0 group-hover:bg-blue-500 group-hover:text-white transition-colors">
                <Laptop size={14} />
              </div>
              <div className="min-w-0">
                <span className="block text-[11px] font-bold text-slate-200 group-hover:text-white truncate">Inventario</span>
                <span className="block text-[9px] text-slate-400 truncate">Ficha Técnica</span>
              </div>
            </button>
          )}

          {excludeModule !== 'facturacion' && (
            <button
              onClick={(e) => handleGo(e, '/facturacion', equipo?.numeroFactura || searchTag)}
              className="flex items-center gap-2 p-2 rounded-xl bg-slate-800 hover:bg-teal-600/30 hover:border-teal-500 border border-slate-700/80 text-left transition-all group cursor-pointer"
            >
              <div className="h-7 w-7 rounded-lg bg-teal-500/20 text-teal-400 flex items-center justify-center shrink-0 group-hover:bg-teal-500 group-hover:text-white transition-colors">
                <Receipt size={14} />
              </div>
              <div className="min-w-0">
                <span className="block text-[11px] font-bold text-slate-200 group-hover:text-white truncate">Facturación</span>
                <span className="block text-[9px] text-slate-400 truncate">
                  {equipo?.costo ? `$${equipo.costo.toLocaleString()} ${equipo?.moneda || 'MXN'}` : 'Costos & Pagos'}
                </span>
              </div>
            </button>
          )}

          {excludeModule !== 'garantias' && (
            <button
              onClick={(e) => handleGo(e, '/garantias', searchTag)}
              className="flex items-center gap-2 p-2 rounded-xl bg-slate-800 hover:bg-emerald-600/30 hover:border-emerald-500 border border-slate-700/80 text-left transition-all group cursor-pointer"
            >
              <div className="h-7 w-7 rounded-lg bg-emerald-500/20 text-emerald-400 flex items-center justify-center shrink-0 group-hover:bg-emerald-500 group-hover:text-white transition-colors">
                <ShieldCheck size={14} />
              </div>
              <div className="min-w-0">
                <span className="block text-[11px] font-bold text-slate-200 group-hover:text-white truncate">Garantía</span>
                <span className="block text-[9px] text-slate-400 truncate">Fabricante SLA</span>
              </div>
            </button>
          )}

          {excludeModule !== 'polizas' && (
            <button
              onClick={(e) => handleGo(e, '/polizas', policyNumber || searchTag)}
              className="flex items-center gap-2 p-2 rounded-xl bg-slate-800 hover:bg-violet-600/30 hover:border-violet-500 border border-slate-700/80 text-left transition-all group cursor-pointer"
            >
              <div className="h-7 w-7 rounded-lg bg-violet-500/20 text-violet-400 flex items-center justify-center shrink-0 group-hover:bg-violet-500 group-hover:text-white transition-colors">
                <ShieldAlert size={14} />
              </div>
              <div className="min-w-0">
                <span className="block text-[11px] font-bold text-slate-200 group-hover:text-white truncate">Póliza</span>
                <span className="block text-[9px] text-slate-400 truncate">Seguro Patrimonial</span>
              </div>
            </button>
          )}

          {excludeModule !== 'trendmicro' && (
            <button
              onClick={(e) => handleGo(e, '/trendmicro', host || searchTag)}
              className="flex items-center gap-2 p-2 rounded-xl bg-slate-800 hover:bg-rose-600/30 hover:border-rose-500 border border-slate-700/80 text-left transition-all group cursor-pointer"
            >
              <div className="h-7 w-7 rounded-lg bg-rose-500/20 text-rose-400 flex items-center justify-center shrink-0 group-hover:bg-rose-500 group-hover:text-white transition-colors">
                <Activity size={14} />
              </div>
              <div className="min-w-0">
                <span className="block text-[11px] font-bold text-slate-200 group-hover:text-white truncate">Trend Micro</span>
                <span className="block text-[9px] text-slate-400 truncate">Antivirus & Endpoint</span>
              </div>
            </button>
          )}

          {userCustodio && excludeModule !== 'usuarios' && (
            <button
              onClick={(e) => handleGo(e, '/usuarios', userCustodio)}
              className="col-span-full flex items-center justify-between p-2 rounded-xl bg-slate-800/80 hover:bg-amber-600/30 hover:border-amber-500 border border-slate-700 text-left transition-all group cursor-pointer"
            >
              <div className="flex items-center gap-2 min-w-0">
                <div className="h-6 w-6 rounded-lg bg-amber-500/20 text-amber-400 flex items-center justify-center shrink-0 group-hover:bg-amber-500 group-hover:text-white transition-colors">
                  <User size={13} />
                </div>
                <div className="min-w-0">
                  <span className="text-[11px] font-bold text-slate-200 group-hover:text-white truncate">
                    Custodio Asignado: <strong className="text-amber-300 font-semibold">{userCustodio}</strong>
                  </span>
                </div>
              </div>
              <span className="text-[10px] text-amber-400 flex items-center gap-0.5 shrink-0 font-bold">
                Ver expediente <ChevronRight size={12} />
              </span>
            </button>
          )}
        </div>
      </div>
    );
  }

  // Default pills variant
  return (
    <div className={cn("inline-flex items-center gap-1 flex-wrap", className)}>
      {excludeModule !== 'equipos' && (
        <button
          onClick={(e) => handleGo(e, '/equipos', searchTag)}
          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900/60 border border-blue-200/60 dark:border-blue-800/60 transition-colors cursor-pointer"
          title="Ver en Inventario de Equipos"
        >
          <Laptop size={10} className="text-blue-500" />
          <span>Equipos</span>
        </button>
      )}

      {excludeModule !== 'facturacion' && (
        <button
          onClick={(e) => handleGo(e, '/facturacion', equipo?.numeroFactura || searchTag)}
          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-teal-50 dark:bg-teal-950/40 text-teal-700 dark:text-teal-300 hover:bg-teal-100 dark:hover:bg-teal-900/60 border border-teal-200/60 dark:border-teal-800/60 transition-colors cursor-pointer"
          title="Ver en Facturación y Pagos"
        >
          <Receipt size={10} className="text-teal-500" />
          <span>Factura</span>
        </button>
      )}

      {excludeModule !== 'garantias' && (
        <button
          onClick={(e) => handleGo(e, '/garantias', searchTag)}
          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 border border-emerald-200/60 dark:border-emerald-800/60 transition-colors cursor-pointer"
          title="Ver en Garantías de Fabricante"
        >
          <ShieldCheck size={10} className="text-emerald-500" />
          <span>Garantía</span>
        </button>
      )}

      {excludeModule !== 'polizas' && (
        <button
          onClick={(e) => handleGo(e, '/polizas', policyNumber || searchTag)}
          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-violet-50 dark:bg-violet-950/40 text-violet-700 dark:text-violet-300 hover:bg-violet-100 dark:hover:bg-violet-900/60 border border-violet-200/60 dark:border-violet-800/60 transition-colors cursor-pointer"
          title="Ver en Pólizas de Seguros"
        >
          <ShieldAlert size={10} className="text-violet-500" />
          <span>Póliza</span>
        </button>
      )}

      {excludeModule !== 'trendmicro' && (
        <button
          onClick={(e) => handleGo(e, '/trendmicro', host || searchTag)}
          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-900/60 border border-rose-200/60 dark:border-rose-800/60 transition-colors cursor-pointer"
          title="Ver en Trend Micro Vision One"
        >
          <Activity size={10} className="text-rose-500" />
          <span>Trend Micro</span>
        </button>
      )}

      {userCustodio && excludeModule !== 'usuarios' && (
        <button
          onClick={(e) => handleGo(e, '/usuarios', userCustodio)}
          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/60 border border-amber-200/60 dark:border-amber-800/60 transition-colors cursor-pointer"
          title={`Ver expediente de ${userCustodio}`}
        >
          <User size={10} className="text-amber-500" />
          <span>{userCustodio.split(' ')[0]}</span>
        </button>
      )}
    </div>
  );
};

export default DeviceQuickConnections;

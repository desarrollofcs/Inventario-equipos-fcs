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
      <div className={cn("bg-white dark:bg-slate-900 text-slate-800 dark:text-white rounded-[24px] p-5 border border-slate-200/80 dark:border-slate-800 space-y-3.5 font-sans shadow-xs transition-colors", className)}>
        <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center border border-indigo-100/60 dark:border-indigo-800/60">
              <Sparkles size={14} />
            </div>
            <div>
              <span className="text-xs font-extrabold uppercase tracking-wider text-slate-800 dark:text-white flex items-center gap-1.5">
                Ecosistema TI Vinculado
              </span>
              <span className="text-[10px] text-slate-400 dark:text-slate-500 font-medium hidden sm:inline">
                • Accesos directos entre módulos del hardware
              </span>
            </div>
          </div>
          <span className="text-[11px] font-mono font-bold text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700 px-2.5 py-1 rounded-xl shadow-2xs">
            {searchTag ? `TAG: ${searchTag}` : 'Activo Seleccionado'}
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-2 md:grid-cols-4 gap-3">
          {excludeModule !== 'equipos' && (
            <button
              onClick={(e) => handleGo(e, '/equipos', searchTag)}
              className="flex items-center gap-3 p-3 rounded-2xl bg-slate-50/70 dark:bg-slate-800/50 hover:bg-blue-50/50 dark:hover:bg-slate-800 hover:border-blue-300 dark:hover:border-blue-700 border border-slate-200/80 dark:border-slate-700/80 text-left transition-all group cursor-pointer shadow-2xs hover:shadow-xs"
            >
              <div className="h-9 w-9 rounded-xl bg-blue-50 dark:bg-blue-950/60 group-hover:bg-blue-100 dark:group-hover:bg-blue-900/60 text-blue-600 dark:text-blue-400 border border-blue-200/60 dark:border-blue-800/60 flex items-center justify-center shrink-0 transition-colors">
                <Laptop size={16} />
              </div>
              <div className="min-w-0">
                <span className="block text-xs font-bold text-slate-900 dark:text-white group-hover:text-blue-900 dark:group-hover:text-blue-300 truncate">Inventario</span>
                <span className="block text-[11px] text-slate-500 dark:text-slate-400 group-hover:text-blue-700 dark:group-hover:text-blue-400 truncate font-medium">Ficha Técnica</span>
              </div>
            </button>
          )}

          {excludeModule !== 'facturacion' && (
            <button
              onClick={(e) => handleGo(e, '/facturacion', equipo?.numeroFactura || searchTag)}
              className="flex items-center gap-3 p-3 rounded-2xl bg-slate-50/70 dark:bg-slate-800/50 hover:bg-teal-50/50 dark:hover:bg-slate-800 hover:border-teal-300 dark:hover:border-teal-700 border border-slate-200/80 dark:border-slate-700/80 text-left transition-all group cursor-pointer shadow-2xs hover:shadow-xs"
            >
              <div className="h-9 w-9 rounded-xl bg-teal-50 dark:bg-teal-950/60 group-hover:bg-teal-100 dark:group-hover:bg-teal-900/60 text-teal-600 dark:text-teal-400 border border-teal-200/60 dark:border-teal-800/60 flex items-center justify-center shrink-0 transition-colors">
                <Receipt size={16} />
              </div>
              <div className="min-w-0">
                <span className="block text-xs font-bold text-slate-900 dark:text-white group-hover:text-teal-900 dark:group-hover:text-teal-300 truncate">Facturación</span>
                <span className="block text-[11px] text-slate-500 dark:text-slate-400 group-hover:text-teal-700 dark:group-hover:text-teal-400 truncate font-medium">
                  {equipo?.costo ? `$${equipo.costo.toLocaleString()} ${equipo?.moneda || 'MXN'}` : 'Costos & Pagos'}
                </span>
              </div>
            </button>
          )}

          {excludeModule !== 'garantias' && (
            <button
              onClick={(e) => handleGo(e, '/garantias', searchTag)}
              className="flex items-center gap-3 p-3 rounded-2xl bg-slate-50/70 dark:bg-slate-800/50 hover:bg-emerald-50/50 dark:hover:bg-slate-800 hover:border-emerald-300 dark:hover:border-emerald-700 border border-slate-200/80 dark:border-slate-700/80 text-left transition-all group cursor-pointer shadow-2xs hover:shadow-xs"
            >
              <div className="h-9 w-9 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 group-hover:bg-emerald-100 dark:group-hover:bg-emerald-900/60 text-emerald-600 dark:text-emerald-400 border border-emerald-200/60 dark:border-emerald-800/60 flex items-center justify-center shrink-0 transition-colors">
                <ShieldCheck size={16} />
              </div>
              <div className="min-w-0">
                <span className="block text-xs font-bold text-slate-900 dark:text-white group-hover:text-emerald-900 dark:group-hover:text-emerald-300 truncate">Garantía</span>
                <span className="block text-[11px] text-slate-500 dark:text-slate-400 group-hover:text-emerald-700 dark:group-hover:text-emerald-400 truncate font-medium">Fabricante SLA</span>
              </div>
            </button>
          )}

          {excludeModule !== 'polizas' && (
            <button
              onClick={(e) => handleGo(e, '/polizas', policyNumber || searchTag)}
              className="flex items-center gap-3 p-3 rounded-2xl bg-slate-50/70 dark:bg-slate-800/50 hover:bg-violet-50/50 dark:hover:bg-slate-800 hover:border-violet-300 dark:hover:border-violet-700 border border-slate-200/80 dark:border-slate-700/80 text-left transition-all group cursor-pointer shadow-2xs hover:shadow-xs"
            >
              <div className="h-9 w-9 rounded-xl bg-violet-50 dark:bg-violet-950/60 group-hover:bg-violet-100 dark:group-hover:bg-violet-900/60 text-violet-600 dark:text-violet-400 border border-violet-200/60 dark:border-violet-800/60 flex items-center justify-center shrink-0 transition-colors">
                <ShieldAlert size={16} />
              </div>
              <div className="min-w-0">
                <span className="block text-xs font-bold text-slate-900 dark:text-white group-hover:text-violet-900 dark:group-hover:text-violet-300 truncate">Póliza</span>
                <span className="block text-[11px] text-slate-500 dark:text-slate-400 group-hover:text-violet-700 dark:group-hover:text-violet-400 truncate font-medium">Seguro Patrimonial</span>
              </div>
            </button>
          )}

          {excludeModule !== 'trendmicro' && (
            <button
              onClick={(e) => handleGo(e, '/trendmicro', host || searchTag)}
              className="flex items-center gap-3 p-3 rounded-2xl bg-slate-50/70 dark:bg-slate-800/50 hover:bg-rose-50/50 dark:hover:bg-slate-800 hover:border-rose-300 dark:hover:border-rose-700 border border-slate-200/80 dark:border-slate-700/80 text-left transition-all group cursor-pointer shadow-2xs hover:shadow-xs"
            >
              <div className="h-9 w-9 rounded-xl bg-rose-50 dark:bg-rose-950/60 group-hover:bg-rose-100 dark:group-hover:bg-rose-900/60 text-rose-600 dark:text-rose-400 border border-rose-200/60 dark:border-rose-800/60 flex items-center justify-center shrink-0 transition-colors">
                <Activity size={16} />
              </div>
              <div className="min-w-0">
                <span className="block text-xs font-bold text-slate-900 dark:text-white group-hover:text-rose-900 dark:group-hover:text-rose-300 truncate">Trend Micro</span>
                <span className="block text-[11px] text-slate-500 dark:text-slate-400 group-hover:text-rose-700 dark:group-hover:text-rose-400 truncate font-medium">Antivirus & Endpoint</span>
              </div>
            </button>
          )}

          {userCustodio && excludeModule !== 'usuarios' && (
            <button
              onClick={(e) => handleGo(e, '/usuarios', userCustodio)}
              className="col-span-full flex items-center justify-between p-3 rounded-2xl bg-amber-50/60 dark:bg-amber-950/30 hover:bg-amber-50/90 dark:hover:bg-amber-950/50 border border-amber-200/80 dark:border-amber-800/60 text-left transition-all group cursor-pointer"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="h-7 w-7 rounded-lg bg-amber-100 dark:bg-amber-900/60 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0 group-hover:bg-amber-200 dark:group-hover:bg-amber-800 transition-colors">
                  <User size={14} />
                </div>
                <div className="min-w-0">
                  <span className="text-xs font-medium text-slate-700 dark:text-slate-300 truncate">
                    Custodio Asignado: <strong className="text-amber-900 dark:text-amber-300 font-bold ml-1">{userCustodio}</strong>
                  </span>
                </div>
              </div>
              <span className="text-xs font-bold text-amber-700 dark:text-amber-400 flex items-center gap-1 shrink-0 group-hover:translate-x-0.5 transition-transform">
                Ver expediente <ChevronRight size={13} />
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

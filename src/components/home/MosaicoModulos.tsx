import React from 'react';
import {
  Laptop,
  UserCheck,
  BadgeCheck,
  ShieldAlert,
  ShieldCheck,
  Receipt,
  BellRing,
  FileSpreadsheet,
  type LucideIcon,
} from 'lucide-react';
import { EtiquetaInventario } from './EtiquetaInventario';

/**
 * "Lo que puedes consultar": mosaico de módulos. Cada pieza trae una pequeña muestra
 * ilustrativa de lo que se ve en ese módulo (no son datos reales).
 */

function Pieza({
  icono: Icono,
  titulo,
  texto,
  className = '',
  children,
}: {
  icono: LucideIcon;
  titulo: string;
  texto: string;
  className?: string;
  children?: React.ReactNode;
}) {
  return (
    <article
      className={`group relative flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white p-6 transition-colors hover:border-blue-300 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-blue-700 ${className}`}
    >
      <div className="flex items-start gap-4">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#0B2B5C] text-white shadow-[0_6px_14px_-6px_rgba(11,43,92,0.7)] dark:bg-blue-600">
          <Icono size={20} strokeWidth={1.75} />
        </span>
        <div>
          <h3 className="text-[17px] font-semibold tracking-tight text-slate-900 dark:text-white">{titulo}</h3>
          <p className="mt-1 text-[14px] leading-relaxed text-slate-500 dark:text-slate-400">{texto}</p>
        </div>
      </div>
      {children && <div className="mt-6 flex-1 flex flex-col justify-end" aria-hidden="true">{children}</div>}
    </article>
  );
}

const chip = 'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[12px] font-medium';

export function MosaicoModulos() {
  return (
    <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3 lg:auto-rows-[minmax(0,auto)]">
      {/* Equipos: la pieza principal */}
      <Pieza
        icono={Laptop}
        titulo="Equipos"
        texto="Ficha técnica, estado y ubicación de cada computadora, con su etiqueta de inventario."
        className="md:col-span-2 lg:row-span-2 bg-gradient-to-br from-white to-slate-50 dark:from-slate-900 dark:to-slate-900"
      >
        <div className="rounded-xl bg-[#F1F5F9] p-4 sm:p-6 dark:bg-slate-950/60">
          <EtiquetaInventario />
        </div>
      </Pieza>

      <Pieza icono={UserCheck} titulo="Asignaciones" texto="Quién tiene cada equipo, desde cuándo y su carta responsiva.">
        <div className="flex items-center gap-3 rounded-xl border border-slate-100 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950/60">
          <span className="flex h-9 w-9 items-center justify-center rounded-full bg-blue-100 text-[13px] font-semibold text-blue-800 dark:bg-blue-900/60 dark:text-blue-200">
            MF
          </span>
          <div className="min-w-0 text-[13px]">
            <p className="truncate font-medium text-slate-800 dark:text-slate-100">María Fernanda Ortiz</p>
            <p className="text-slate-500 dark:text-slate-400">Desde 4 mar 2025</p>
          </div>
        </div>
      </Pieza>

      <Pieza icono={BadgeCheck} titulo="Garantías" texto="Vigencia y tipo de cobertura del fabricante.">
        <div>
          <div className="flex items-baseline justify-between text-[13px]">
            <span className="font-medium text-emerald-700 dark:text-emerald-400">Vigente</span>
            <span className="text-slate-500 dark:text-slate-400">vence dic 2027</span>
          </div>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
            <div className="h-full w-[68%] rounded-full bg-emerald-500" />
          </div>
        </div>
      </Pieza>

      <Pieza icono={ShieldAlert} titulo="Pólizas de seguro" texto="Cobertura por robo y siniestro, y cuándo vence.">
        <div className="flex flex-wrap gap-2">
          <span className={`${chip} bg-blue-50 text-blue-800 dark:bg-blue-950/60 dark:text-blue-200`}>Robo y siniestro</span>
          <span className={`${chip} bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300`}>Vence feb 2027</span>
        </div>
      </Pieza>

      <Pieza icono={ShieldCheck} titulo="Antivirus" texto="Qué equipos están protegidos con Trend Micro y cuáles no.">
        <div className="flex flex-wrap gap-2">
          <span className={`${chip} bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200`}>
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" /> Protegido
          </span>
          <span className={`${chip} bg-red-50 text-red-700 dark:bg-red-950/60 dark:text-red-300`}>
            <span className="h-1.5 w-1.5 rounded-full bg-red-500" /> Sin protección
          </span>
        </div>
      </Pieza>

      <Pieza icono={BellRing} titulo="Alertas" texto="Avisos cuando una garantía, póliza o licencia está por vencer.">
        <div className="flex items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-[13px] dark:border-amber-900/60 dark:bg-amber-950/40">
          <span className="font-medium text-amber-900 dark:text-amber-200">Garantía por vencer</span>
          <span className="shrink-0 text-amber-700 dark:text-amber-300">12 días</span>
        </div>
      </Pieza>

      <Pieza icono={Receipt} titulo="Facturación" texto="Facturas y pagos de cada compra de equipo.">
        <div className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50 px-3 py-2.5 text-[13px] dark:border-slate-800 dark:bg-slate-950/60">
          <span className="font-mono text-slate-700 dark:text-slate-200">F-2024108</span>
          <span className={`${chip} bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200`}>Pagada</span>
        </div>
      </Pieza>

      <Pieza
        icono={FileSpreadsheet}
        titulo="Reportes"
        texto="El inventario filtrado por área, estado o marca, listo para exportar a Excel."
        className="md:col-span-2"
      >
        <div className="flex h-20 items-end gap-2">
          {[38, 62, 45, 80, 56, 92, 70, 50, 74, 64, 88, 58].map((h, i) => (
            <span
              key={i}
              style={{ height: `${h}%` }}
              className={`flex-1 rounded-t-md ${i === 5 ? 'bg-[#0B2B5C] dark:bg-blue-500' : 'bg-blue-100 dark:bg-blue-950'}`}
            />
          ))}
        </div>
      </Pieza>
    </div>
  );
}

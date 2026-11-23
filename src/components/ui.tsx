import React from 'react';
import { cn } from '../lib/utils';

/**
 * Piezas visuales compartidas del sistema de diseño FCS.
 * Las usan todas las secciones para mantener encabezados, paneles,
 * pestañas, etiquetas y barras idénticos en modo claro y oscuro.
 */

export const btnPrimary =
  'inline-flex items-center justify-center gap-2 h-11 px-[18px] rounded-xl bg-fcs-navy hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 text-white text-sm font-semibold shadow-md transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed';

export const btnSecondary =
  'inline-flex items-center justify-center gap-2 h-11 px-[18px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 text-sm font-semibold shadow-xs hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed';

export const btnSmall =
  'inline-flex items-center justify-center gap-1.5 h-9 px-3 rounded-[10px] border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 text-[13px] font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap';

export const iconBtn =
  'inline-flex items-center justify-center h-9 w-9 rounded-[10px] text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer';

export const inputBase =
  'h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:border-blue-400 focus:ring-4 focus:ring-blue-500/15 outline-none transition-all';

export const thClass = 'px-4 py-3 text-xs font-semibold text-slate-500 dark:text-slate-400 whitespace-nowrap';
export const tdClass = 'px-4 py-3.5 align-middle';

export function PageHeader({
  title,
  subtitle,
  actions,
}: {
  title: string;
  subtitle?: React.ReactNode;
  actions?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
      <div>
        <h1 className="text-[40px] leading-none font-bold text-slate-900 dark:text-white text-display">{title}</h1>
        {subtitle && <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2.5">{actions}</div>}
    </div>
  );
}

export function Panel({
  children,
  className,
  as: Tag = 'section',
  ...rest
}: React.HTMLAttributes<HTMLElement> & { as?: 'section' | 'div' | 'article' | 'aside' }) {
  return (
    <Tag
      className={cn(
        'rounded-3xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm',
        className
      )}
      {...rest}
    >
      {children}
    </Tag>
  );
}

export function PanelTitle({ children, id, className }: { children: React.ReactNode; id?: string; className?: string }) {
  return (
    <h2 id={id} className={cn('text-xl font-bold text-slate-900 dark:text-white text-display-soft', className)}>
      {children}
    </h2>
  );
}

export interface SegmentedOption<T extends string> {
  value: T;
  label: React.ReactNode;
  count?: number;
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
  label,
  size = 'md',
  className,
}: {
  options: SegmentedOption<NoInfer<T>>[];
  value: T;
  onChange: (v: T) => void;
  label: string;
  size?: 'sm' | 'md';
  className?: string;
}) {
  return (
    <div
      role="tablist"
      aria-label={label}
      className={cn(
        'inline-flex flex-wrap gap-1 rounded-xl bg-slate-200/60 dark:bg-slate-800/70 p-1',
        className
      )}
    >
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(o.value)}
            className={cn(
              'inline-flex items-center justify-center gap-2 rounded-[9px] px-3 transition-colors cursor-pointer whitespace-nowrap',
              size === 'sm' ? 'min-h-9 text-[13px]' : 'min-h-10 text-sm',
              active
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-semibold shadow-sm'
                : 'text-slate-600 dark:text-slate-400 font-medium hover:text-slate-900 dark:hover:text-slate-200'
            )}
          >
            {o.label}
            {o.count !== undefined && (
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400 tabular-nums">{o.count}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}

export type Tone = 'green' | 'amber' | 'red' | 'blue' | 'gray' | 'navy';

const chipTones: Record<Tone, string> = {
  green: 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300',
  amber: 'bg-amber-50 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300',
  red: 'bg-red-50 text-red-800 dark:bg-red-950/50 dark:text-red-300',
  blue: 'bg-blue-50 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300',
  gray: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
  navy: 'bg-fcs-navy text-white dark:bg-blue-600',
};

export function Chip({ tone = 'gray', children, className }: { tone?: Tone; children: React.ReactNode; className?: string }) {
  return (
    <span
      className={cn(
        'inline-flex items-center min-h-[26px] px-2.5 py-0.5 rounded-full text-xs font-semibold whitespace-nowrap',
        chipTones[tone],
        className
      )}
    >
      {children}
    </span>
  );
}

const barTones: Record<Tone, string> = {
  green: 'bg-emerald-500',
  amber: 'bg-amber-500',
  red: 'bg-red-500',
  blue: 'bg-blue-600 dark:bg-blue-500',
  gray: 'bg-slate-300 dark:bg-slate-600',
  navy: 'bg-fcs-navy dark:bg-blue-400',
};

export function ProgressBar({ value, tone = 'blue', className }: { value: number; tone?: Tone; className?: string }) {
  const pct = Math.max(0, Math.min(100, value));
  return (
    <div className={cn('h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800', className)}>
      <div className={cn('h-full rounded-full', barTones[tone])} style={{ width: `${pct}%` }} />
    </div>
  );
}

export const toneText: Record<Tone, string> = {
  green: 'text-emerald-700 dark:text-emerald-400',
  amber: 'text-amber-700 dark:text-amber-400',
  red: 'text-red-700 dark:text-red-400',
  blue: 'text-blue-700 dark:text-blue-300',
  gray: 'text-slate-600 dark:text-slate-300',
  navy: 'text-fcs-navy dark:text-white',
};

export function Stat({ label, value, tone = 'navy', hint }: { label: string; value: React.ReactNode; tone?: Tone; hint?: React.ReactNode }) {
  return (
    <div>
      <dt className="text-[13px] text-slate-500 dark:text-slate-400">{label}</dt>
      <dd className={cn('mt-1 text-[30px] leading-none font-bold tabular-nums text-display', toneText[tone])}>{value}</dd>
      {hint && <dd className="mt-1 text-xs text-slate-500 dark:text-slate-400">{hint}</dd>}
    </div>
  );
}

export function EmptyState({ title, children, icon }: { title: string; children?: React.ReactNode; icon?: React.ReactNode }) {
  return (
    <div className="px-6 py-14 text-center">
      {icon && <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-400">{icon}</div>}
      <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">{title}</p>
      {children && <p className="mx-auto mt-1 max-w-md text-sm text-slate-500 dark:text-slate-400">{children}</p>}
    </div>
  );
}

export function Avatar({ name, src, size = 36, muted }: { name?: string; src?: string; size?: number; muted?: boolean }) {
  const initials = (name || '?')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0])
    .join('')
    .toUpperCase();
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full font-bold',
        muted ? 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400' : 'bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300'
      )}
      style={{ width: size, height: size, fontSize: Math.round(size * 0.36) }}
    >
      {src ? <img src={src} alt="" className="h-full w-full object-cover" /> : initials}
    </span>
  );
}

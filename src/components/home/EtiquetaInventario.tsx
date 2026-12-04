/**
 * Ilustración del Home: la etiqueta de inventario que TI pega en cada equipo y el
 * registro que hay detrás de ella. Es un ejemplo (no son datos reales) y es decorativo
 * para lectores de pantalla; el texto de la página explica lo mismo.
 */

const CODIGO = 'FCS-DE-135';

/** Barras deterministas a partir del código (no es un código de barras válido). */
function barras(codigo: string): number[] {
  const anchos: number[] = [];
  for (const ch of `*${codigo}*`) {
    const c = ch.charCodeAt(0);
    for (let i = 0; i < 5; i++) anchos.push(((c >> i) & 1) + 1 + ((c + i) % 2));
  }
  return anchos;
}

function CodigoDeBarras() {
  const anchos = barras(CODIGO);
  let x = 0;
  const rects = anchos.map((w, i) => {
    const r = i % 2 === 0 ? <rect key={i} x={x} y={0} width={w} height={44} /> : null;
    x += w;
    return r;
  });
  return (
    <svg viewBox={`0 0 ${x} 44`} preserveAspectRatio="none" className="h-11 w-full fill-slate-900 dark:fill-slate-100">
      {rects}
    </svg>
  );
}

const registro: Array<{ campo: string; valor: string; estado?: 'vigente' }> = [
  { campo: 'Equipo', valor: 'Dell Latitude 5440' },
  { campo: 'Asignado a', valor: 'Área de Tecnología' },
  { campo: 'Garantía', valor: 'Vigente hasta dic 2027', estado: 'vigente' },
  { campo: 'Póliza', valor: 'Robo y siniestro' },
  { campo: 'Antivirus', valor: 'Trend Micro activo', estado: 'vigente' },
];

export function EtiquetaInventario() {
  return (
    <figure aria-hidden="true" className="relative select-none">
      <div className="grid gap-0 sm:grid-cols-[minmax(0,15rem)_minmax(0,1fr)] items-start">
        {/* La etiqueta física */}
        <div className="relative z-10 rounded-[10px] bg-[#E8EDF3] dark:bg-slate-800 ring-1 ring-slate-300/80 dark:ring-slate-700 overflow-hidden shadow-[0_1px_0_rgba(255,255,255,0.8)_inset,0_10px_24px_-12px_rgba(11,43,92,0.35)]">
          <div className="bg-[#0B2B5C] px-4 py-2 text-[11px] font-semibold text-white/95 leading-tight">
            Propiedad de la Fundación Carlos Slim
          </div>
          <div className="px-4 pt-3 pb-3.5">
            <CodigoDeBarras />
            <div className="mt-2 flex items-baseline justify-between gap-3">
              <span className="font-mono text-[15px] font-semibold tracking-[0.06em] text-slate-900 dark:text-white">
                {CODIGO}
              </span>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">Inventario TI</span>
            </div>
          </div>
        </div>

        {/* El registro que hay detrás de la etiqueta */}
        <div className="-mt-3 sm:mt-4 sm:-ml-3 rounded-[10px] sm:rounded-l-none bg-white dark:bg-slate-900 ring-1 ring-slate-200 dark:ring-slate-800 px-5 pt-6 pb-4 sm:pt-3.5 sm:pl-7">
          <dl className="divide-y divide-slate-100 dark:divide-slate-800">
            {registro.map((fila) => (
              <div key={fila.campo} className="flex items-baseline justify-between gap-4 py-1.5 text-[13px]">
                <dt className="text-slate-500 dark:text-slate-400 shrink-0">{fila.campo}</dt>
                <dd className="text-right font-medium text-slate-800 dark:text-slate-100 truncate">
                  {fila.estado === 'vigente' && (
                    <span className="mr-1.5 inline-block h-1.5 w-1.5 -translate-y-px rounded-full bg-emerald-600 align-middle" />
                  )}
                  {fila.valor}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      </div>
      <figcaption className="mt-3 text-[13px] text-slate-500 dark:text-slate-400">
        Cada etiqueta lleva a un registro como este.
      </figcaption>
    </figure>
  );
}

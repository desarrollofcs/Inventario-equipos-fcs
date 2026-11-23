import React from 'react';
import { Calendar } from 'lucide-react';
import { formatDate } from '../../lib/utils';

/** Insignia de vigencia de garantía (Vigente / Vencida / N/A) para la tabla de Equipos. */
export const getWarrantyBadge = (expiryDate: string) => {
  if (!expiryDate) return <span className="text-slate-300 italic font-medium">N/A</span>;
  try {
    const expDate = new Date(expiryDate);
    if (isNaN(expDate.getTime())) {
      return (
        <div className="flex flex-col gap-0.5">
          <span className="inline-flex items-center gap-1 text-[10px] bg-red-50 text-red-600 border border-red-100 px-2 py-0.5 rounded-full font-bold w-fit">
            <Calendar size={10} />
            Invalid Date
          </span>
        </div>
      );
    }
    const today = new Date();
    const diffTime = expDate.getTime() - today.getTime();
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

    if (diffDays < 0) {
      return (
        <div className="flex flex-col gap-0.5">
          <span className="inline-flex items-center gap-1 text-[10px] bg-rose-50 text-rose-700 border border-rose-100 px-2 py-0.5 rounded-full font-bold w-fit">
            <Calendar size={10} />
            Vencida
          </span>
          <span className="text-[10px] text-slate-400 font-medium">
            Venció: {formatDate(expiryDate)}
          </span>
        </div>
      );
    } else {
      return (
        <div className="flex flex-col gap-0.5">
          <span className="inline-flex items-center gap-1 text-[10px] bg-emerald-50 text-emerald-700 border border-emerald-100 px-2 py-0.5 rounded-full font-bold w-fit">
            <Calendar size={10} />
            Vigente
          </span>
          <span className="text-[10px] text-slate-400 font-medium">
            Vence: {formatDate(expiryDate)}
          </span>
        </div>
      );
    }
  } catch {
    return <span className="text-slate-300 italic font-medium">N/A</span>;
  }
};

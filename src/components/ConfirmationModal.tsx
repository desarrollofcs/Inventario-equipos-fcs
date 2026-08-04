import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { AlertTriangle, Trash2, X, Check, ShieldAlert, Info, User, Laptop, Database, Lock } from 'lucide-react';
import { cn } from '../lib/utils';

export interface ItemDetails {
  title: string;
  subtitle?: string;
  badge?: string;
  badgeVariant?: 'danger' | 'warning' | 'info' | 'neutral';
  image?: string;
  type?: 'user' | 'equipo' | 'database' | 'generic';
}

export interface ConfirmationOptions {
  title: string;
  message: string;
  variant?: 'danger' | 'warning' | 'info';
  confirmText?: string;
  cancelText?: string;
  requireCheckbox?: boolean;
  checkboxLabel?: string;
  confirmKeyword?: string; // If required, user must type this word to enable button
  itemDetails?: ItemDetails;
  warningNotice?: string;
}

interface ConfirmationModalProps {
  isOpen: boolean;
  options: ConfirmationOptions;
  onConfirm: () => void;
  onCancel: () => void;
}

export const ConfirmationModal: React.FC<ConfirmationModalProps> = ({
  isOpen,
  options,
  onConfirm,
  onCancel,
}) => {
  const {
    title,
    message,
    variant = 'danger',
    confirmText = 'Confirmar',
    cancelText = 'Cancelar',
    requireCheckbox = true,
    checkboxLabel,
    confirmKeyword,
    itemDetails,
    warningNotice,
  } = options;

  const [isChecked, setIsChecked] = useState(false);
  const [typedKeyword, setTypedKeyword] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Reset state when modal opens/closes
  useEffect(() => {
    if (isOpen) {
      setIsChecked(!requireCheckbox);
      setTypedKeyword('');
      setIsSubmitting(false);
    }
  }, [isOpen, requireCheckbox]);

  const isKeywordValid = !confirmKeyword || typedKeyword.trim().toUpperCase() === confirmKeyword.toUpperCase();
  const canSubmit = isChecked && isKeywordValid && !isSubmitting;

  const handleConfirm = async () => {
    if (!canSubmit) return;
    setIsSubmitting(true);
    try {
      await onConfirm();
    } finally {
      setIsSubmitting(false);
    }
  };

  const getVariantStyles = () => {
    switch (variant) {
      case 'danger':
        return {
          iconBg: 'bg-red-50 dark:bg-red-950/40 border-red-100 dark:border-red-900/60 text-red-600 dark:text-red-400',
          badgeBg: 'bg-red-100 dark:bg-red-900/60 text-red-800 dark:text-red-300 border-red-200 dark:border-red-800',
          btnBg: 'bg-red-600 hover:bg-red-700 active:bg-red-800 text-white shadow-lg shadow-red-600/20',
          icon: <Trash2 size={24} className="text-red-600 dark:text-red-400" />,
          accentColor: 'border-red-500',
          alertBoxBg: 'bg-red-50/80 dark:bg-red-950/30 border-red-200/80 dark:border-red-900/50 text-red-900 dark:text-red-200',
        };
      case 'warning':
        return {
          iconBg: 'bg-amber-50 dark:bg-amber-950/40 border-amber-100 dark:border-amber-900/60 text-amber-600 dark:text-amber-400',
          badgeBg: 'bg-amber-100 dark:bg-amber-900/60 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800',
          btnBg: 'bg-amber-600 hover:bg-amber-700 active:bg-amber-800 text-white shadow-lg shadow-amber-600/20',
          icon: <ShieldAlert size={24} className="text-amber-600 dark:text-amber-400" />,
          accentColor: 'border-amber-500',
          alertBoxBg: 'bg-amber-50/80 dark:bg-amber-950/30 border-amber-200/80 dark:border-amber-900/50 text-amber-900 dark:text-amber-200',
        };
      case 'info':
      default:
        return {
          iconBg: 'bg-blue-50 dark:bg-blue-950/40 border-blue-100 dark:border-blue-900/60 text-blue-600 dark:text-blue-400',
          badgeBg: 'bg-blue-100 dark:bg-blue-900/60 text-blue-800 dark:text-blue-300 border-blue-200 dark:border-blue-800',
          btnBg: 'bg-blue-600 hover:bg-blue-700 active:bg-blue-800 text-white shadow-lg shadow-blue-600/20',
          icon: <Info size={24} className="text-blue-600 dark:text-blue-400" />,
          accentColor: 'border-blue-500',
          alertBoxBg: 'bg-blue-50/80 dark:bg-blue-950/30 border-blue-200/80 dark:border-blue-900/50 text-blue-900 dark:text-blue-200',
        };
    }
  };

  const style = getVariantStyles();

  const getItemIcon = () => {
    if (!itemDetails) return null;
    if (itemDetails.type === 'user') return <User size={20} className="text-slate-500" />;
    if (itemDetails.type === 'equipo') return <Laptop size={20} className="text-slate-500" />;
    if (itemDetails.type === 'database') return <Database size={20} className="text-slate-500" />;
    return <Lock size={20} className="text-slate-500" />;
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 overflow-y-auto">
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onCancel}
            className="fixed inset-0 bg-slate-900/60 dark:bg-black/80 backdrop-blur-sm transition-all"
          />

          {/* Modal Content */}
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 10 }}
            transition={{ type: "spring", duration: 0.3, bounce: 0.1 }}
            className="relative w-full max-w-lg rounded-3xl bg-white dark:bg-slate-900 p-6 md:p-8 shadow-2xl border border-slate-100 dark:border-slate-800 z-10 overflow-hidden"
          >
            {/* Close Button */}
            <button
              onClick={onCancel}
              className="absolute top-5 right-5 rounded-full p-2 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-slate-200 transition-all cursor-pointer"
              aria-label="Cerrar modal"
            >
              <X size={20} />
            </button>

            {/* Header with Icon */}
            <div className="flex items-start gap-4 mb-5">
              <div className={cn("h-12 w-12 rounded-2xl border flex items-center justify-center shrink-0 shadow-xs", style.iconBg)}>
                {style.icon}
              </div>
              <div className="pt-0.5 min-w-0 pr-6">
                <span className="text-[10px] font-extrabold uppercase tracking-widest text-slate-400 block mb-1">
                  Acción Crítica del Sistema
                </span>
                <h3 className="text-xl font-black text-slate-900 dark:text-white tracking-tight leading-snug">
                  {title}
                </h3>
              </div>
            </div>

            {/* Description Alert Box */}
            <div className={cn("rounded-2xl p-4 border text-sm font-medium leading-relaxed mb-5", style.alertBoxBg)}>
              {message}
            </div>

            {/* Optional Warning Notice */}
            {warningNotice && (
              <div className="mb-5 flex items-center gap-2 text-xs font-semibold text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 p-3 rounded-xl border border-amber-200 dark:border-amber-900/60">
                <AlertTriangle size={16} className="shrink-0 text-amber-600" />
                <span>{warningNotice}</span>
              </div>
            )}

            {/* Affected Item Card */}
            {itemDetails && (
              <div className="mb-5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 p-3.5 border border-slate-200/80 dark:border-slate-700/80">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-2">
                  Registro afectado
                </span>
                <div className="flex items-center gap-3">
                  {itemDetails.image ? (
                    <div className="h-11 w-11 rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 shrink-0 bg-white dark:bg-slate-900">
                      <img src={itemDetails.image} alt={itemDetails.title} className="h-full w-full object-cover" />
                    </div>
                  ) : (
                    <div className="h-11 w-11 rounded-xl border border-slate-200 dark:border-slate-700 shrink-0 bg-white dark:bg-slate-900 flex items-center justify-center shadow-2xs">
                      {getItemIcon()}
                    </div>
                  )}

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h4 className="text-sm font-extrabold text-slate-900 dark:text-white truncate">
                        {itemDetails.title}
                      </h4>
                      {itemDetails.badge && (
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider bg-slate-200/80 dark:bg-slate-700 text-slate-700 dark:text-slate-300">
                          {itemDetails.badge}
                        </span>
                      )}
                    </div>
                    {itemDetails.subtitle && (
                      <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5 font-medium">
                        {itemDetails.subtitle}
                      </p>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* Keyword Typing Guard */}
            {confirmKeyword && (
              <div className="mb-5 space-y-2">
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                  Para confirmar, escribe <strong className="text-red-600 dark:text-red-400 font-mono font-black">{confirmKeyword}</strong> a continuación:
                </label>
                <input
                  type="text"
                  value={typedKeyword}
                  onChange={(e) => setTypedKeyword(e.target.value)}
                  placeholder={`Escribe ${confirmKeyword}`}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-4 py-2.5 text-sm font-mono font-bold text-slate-900 dark:text-white focus:border-red-500 focus:outline-none focus:ring-1 focus:ring-red-500"
                />
              </div>
            )}

            {/* Confirmation Checkbox */}
            {requireCheckbox && (
              <div className="mb-6 flex items-start gap-3 bg-slate-50 dark:bg-slate-800/40 p-3.5 rounded-2xl border border-slate-200/80 dark:border-slate-700/80">
                <input
                  type="checkbox"
                  id="confirm-action-modal-checkbox"
                  checked={isChecked}
                  onChange={(e) => setIsChecked(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-slate-300 dark:border-slate-600 text-red-600 focus:ring-red-500 cursor-pointer"
                />
                <label
                  htmlFor="confirm-action-modal-checkbox"
                  className="text-xs text-slate-700 dark:text-slate-300 font-medium select-none cursor-pointer leading-relaxed"
                >
                  {checkboxLabel || `Entiendo las consecuencias e impacto de esta acción en la base de datos.`}
                </label>
              </div>
            )}

            {/* Action Buttons */}
            <div className="flex items-center gap-3 pt-2">
              <button
                type="button"
                onClick={onCancel}
                disabled={isSubmitting}
                className="flex-1 rounded-xl border border-slate-200 dark:border-slate-700 py-3 text-sm font-bold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-all cursor-pointer text-center"
              >
                {cancelText}
              </button>

              <button
                type="button"
                onClick={handleConfirm}
                disabled={!canSubmit}
                className={cn(
                  "flex-1 rounded-xl py-3 text-sm font-bold transition-all cursor-pointer text-center flex items-center justify-center gap-2",
                  canSubmit
                    ? style.btnBg
                    : "bg-slate-200 dark:bg-slate-800 text-slate-400 dark:text-slate-600 cursor-not-allowed shadow-none"
                )}
              >
                {isSubmitting ? (
                  <div className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" />
                ) : (
                  <>
                    <Check size={16} />
                    <span>{confirmText}</span>
                  </>
                )}
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};

export default ConfirmationModal;

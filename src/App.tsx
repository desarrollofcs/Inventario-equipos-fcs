import React from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ThemeProvider } from './context/ThemeContext';
import { ConfirmProvider } from './context/ConfirmContext';
import { AssetLifecycleProvider } from './context/AssetLifecycleContext';
import Layout from './components/Layout';
import { ErrorBoundary } from './components/ErrorBoundary';
import Home from './pages/Home';
import Dashboard from './pages/Dashboard';
import Equipos from './pages/Equipos';
import Usuarios from './pages/Usuarios';
import { Administracion } from './pages/Administracion';
import Alertas from './pages/Alertas';
import Reportes from './pages/Reportes';
import Perfil from './pages/Perfil';
import TrendMicroHealth from './pages/TrendMicroHealth';
import Garantias from './pages/Garantias';
import Polizas from './pages/Polizas';
import Facturacion from './pages/Facturacion';
import { ShieldAlert, LogOut, Clock, RefreshCw, Laptop, Shield, LifeBuoy, Bell, FileSpreadsheet, Users, CheckCircle, Sparkles, CheckCircle2, AlertCircle, WifiOff, X, Check, History, Globe, Activity } from 'lucide-react';
import { signOut } from 'firebase/auth';
import { auth, db } from './lib/firebase';
import { doc, getDoc } from 'firebase/firestore';
import { motion, AnimatePresence } from 'motion/react';
import { cn } from './lib/utils';

interface ToastItem {
  id: string;
  type: 'success' | 'error' | 'info';
  title: string;
  message: string;
  timestamp: string;
}

interface VerificationAttempt {
  id: string;
  timestamp: string;
  status: 'Exitoso' | 'Pendiente' | 'Error de Red';
  ip: string;
  details: string;
}

function PendingApprovalScreen() {
  const { user, userData, logout } = useAuth();
  const [checking, setChecking] = React.useState(false);
  const [feedback, setFeedback] = React.useState<{ text: string; time: string } | null>(null);
  const [toasts, setToasts] = React.useState<ToastItem[]>([]);
  const [userIp, setUserIp] = React.useState<string>('189.203.42.115');

  // Load / Store history up to 10 entries
  const storageKey = `verificationHistory_${user?.uid || 'guest'}`;
  const [history, setHistory] = React.useState<VerificationAttempt[]>(() => {
    try {
      const saved = localStorage.getItem(storageKey);
      if (saved) return JSON.parse(saved);
    } catch (e) {
      console.warn("Failed to load verification history from localStorage:", e);
    }
    // Default initial mock history entry
    const nowStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    return [
      {
        id: 'init-1',
        timestamp: `${nowStr}`,
        status: 'Pendiente',
        ip: '189.203.42.115',
        details: 'Registro de usuario completado. En espera de activación.'
      }
    ];
  });

  // Fetch real IP address on mount
  React.useEffect(() => {
    let isMounted = true;
    fetch('https://api.ipify.org?format=json')
      .then(res => res.json())
      .then(data => {
        if (isMounted && data.ip) {
          setUserIp(data.ip);
        }
      })
      .catch(() => {
        // Fallback silently if blocked or offline
      });
    return () => { isMounted = false; };
  }, []);

  // Sync history to localStorage
  React.useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(history));
    } catch (e) {
      console.warn("Failed to save verification history:", e);
    }
  }, [history, storageKey]);

  const addToast = (type: 'success' | 'error' | 'info', title: string, message: string) => {
    const id = Math.random().toString(36).substring(2, 9);
    const timestamp = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    const newToast: ToastItem = { id, type, title, message, timestamp };
    
    setToasts(prev => [...prev, newToast]);

    // Auto dismiss after 5 seconds
    setTimeout(() => {
      setToasts(prev => prev.filter(t => t.id !== id));
    }, 5000);
  };

  const removeToast = (id: string) => {
    setToasts(prev => prev.filter(t => t.id !== id));
  };

  const handleLogout = async () => {
    // La sesión de la app vive en AuthContext/localStorage: se limpia primero
    // para que el usuario siempre pueda salir, aunque Firebase Auth falle.
    logout();
    try {
      sessionStorage.removeItem('localUserSession');
      await signOut(auth);
    } catch (err) {
      console.error("Error signing out:", err);
    }
  };

  const handleVerify = async (forceSimulateError = false) => {
    if (checking) return;
    setChecking(true);
    setFeedback(null);

    const timeStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });

    setTimeout(async () => {
      try {
        // Check browser internet connectivity or forced simulation
        if (!navigator.onLine || forceSimulateError) {
          throw new Error('Error de conexión: No se pudo establecer comunicación con el servidor. Verifica tu red e inténtalo de nuevo.');
        }

        let isActivated = false;
        if (user?.uid) {
          const userRef = doc(db, 'usuarios', user.uid);
          const snap = await getDoc(userRef);
          if (snap.exists() && snap.data().estado === 'activo') {
            isActivated = true;
          }
        }

        if (isActivated) {
          addToast(
            'success',
            '¡Aprobación Confirmada!',
            'Tu cuenta ha sido activada correctamente por el Administrador. Redirigiendo a la plataforma...'
          );
          setFeedback({
            text: '¡Atención! Tu cuenta se encuentra activa. Recargando sistema...',
            time: timeStr
          });
          setHistory(prev => [
            {
              id: Math.random().toString(36).substring(2, 9),
              timestamp: timeStr,
              status: 'Exitoso' as const,
              ip: userIp,
              details: 'Cuenta activada correctamente en servidor.'
            },
            ...prev
          ].slice(0, 10));
          setTimeout(() => window.location.reload(), 1500);
        } else {
          addToast(
            'info',
            'Solicitud Recibida',
            'Confirmación exitosa: Tu solicitud de activación fue recibida y permanece en la cola de revisión del Administrador.'
          );
          setFeedback({
            text: 'Solicitud recibida correctamente. Tu cuenta sigue en estado Inactivo (Pendiente de aprobación). Puedes solicitar la activación directa al Administrador Principal.',
            time: timeStr
          });
          setHistory(prev => [
            {
              id: Math.random().toString(36).substring(2, 9),
              timestamp: timeStr,
              status: 'Pendiente' as const,
              ip: userIp,
              details: 'Solicitud recibida. En espera de aprobación por Administrador.'
            },
            ...prev
          ].slice(0, 10));
        }
      } catch (err: any) {
        console.error("Error verifying activation:", err);
        addToast(
          'error',
          'Error de Conexión',
          err.message || 'No fue posible verificar el estado con el servidor de licencias. Por favor intenta de nuevo.'
        );
        setFeedback({
          text: 'Fallo en la comunicación con el servidor. Revisa tu conexión a Internet o intenta nuevamente en unos momentos.',
          time: timeStr
        });
        setHistory(prev => [
          {
            id: Math.random().toString(36).substring(2, 9),
            timestamp: timeStr,
            status: 'Error de Red' as const,
            ip: userIp,
            details: 'Fallo de conexión al servidor de licencias/activación.'
          },
          ...prev
        ].slice(0, 10));
      } finally {
        setChecking(false);
      }
    }, 1000);
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-slate-950 px-4 py-8 text-white relative overflow-x-hidden">
      
      {/* Toast Notification Container */}
      <div className="fixed top-5 right-5 z-50 flex flex-col gap-3 max-w-sm sm:max-w-md w-full px-4 pointer-events-none">
        <AnimatePresence>
          {toasts.map((toast) => (
            <motion.div
              key={toast.id}
              initial={{ opacity: 0, y: -25, scale: 0.9 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -20, scale: 0.9 }}
              transition={{ duration: 0.25, type: "spring", stiffness: 400, damping: 25 }}
              className={cn(
                "relative overflow-hidden pointer-events-auto rounded-2xl border p-4 shadow-2xl backdrop-blur-xl flex items-start gap-3.5",
                toast.type === 'success' ? "border-emerald-500/40 bg-slate-900/95 text-emerald-100 shadow-emerald-950/50" :
                toast.type === 'error' ? "border-red-500/40 bg-slate-900/95 text-red-100 shadow-red-950/50" :
                "border-blue-500/40 bg-slate-900/95 text-blue-100 shadow-blue-950/50"
              )}
            >
              {/* Icon */}
              <div className={cn(
                "mt-0.5 flex h-9 w-9 items-center justify-center rounded-xl shrink-0 border shadow-xs",
                toast.type === 'success' ? "bg-emerald-500/20 text-emerald-400 border-emerald-500/30" :
                toast.type === 'error' ? "bg-red-500/20 text-red-400 border-red-500/30" :
                "bg-blue-500/20 text-blue-400 border-blue-500/30"
              )}>
                {toast.type === 'success' ? <CheckCircle2 size={20} /> :
                 toast.type === 'error' ? <WifiOff size={20} /> :
                 <Sparkles size={20} />}
              </div>

              {/* Text content */}
              <div className="flex-1 min-w-0 pr-2">
                <div className="flex items-center justify-between mb-0.5">
                  <h4 className={cn(
                    "text-xs font-bold uppercase tracking-wider",
                    toast.type === 'success' ? "text-emerald-400" :
                    toast.type === 'error' ? "text-red-400" :
                    "text-blue-400"
                  )}>
                    {toast.title}
                  </h4>
                  <span className="text-[10px] font-mono opacity-60 ml-2">{toast.timestamp}</span>
                </div>
                <p className="text-xs leading-relaxed text-slate-200">{toast.message}</p>
              </div>

              {/* Close Button */}
              <button
                onClick={() => removeToast(toast.id)}
                className="text-slate-400 hover:text-white rounded-lg p-1 transition-colors cursor-pointer shrink-0 hover:bg-white/10"
              >
                <X size={16} />
              </button>

              {/* Progress bar countdown */}
              <motion.div
                initial={{ width: '100%' }}
                animate={{ width: '0%' }}
                transition={{ duration: 5, ease: 'linear' }}
                className={cn(
                  "absolute bottom-0 left-0 h-1",
                  toast.type === 'success' ? "bg-emerald-500" :
                  toast.type === 'error' ? "bg-red-500" :
                  "bg-blue-500"
                )}
              />
            </motion.div>
          ))}
        </AnimatePresence>
      </div>

      <div className="relative w-full max-w-5xl overflow-hidden rounded-[32px] border border-slate-800/80 bg-slate-900/40 backdrop-blur-xl p-6 sm:p-10 shadow-2xl shadow-blue-950/20">
        {/* Decorative background glows */}
        <div className="absolute -right-40 -bottom-40 h-80 w-80 rounded-full bg-blue-600/10 blur-3xl opacity-40" />
        <div className="absolute -left-40 -top-40 h-80 w-80 rounded-full bg-teal-600/10 blur-3xl opacity-40" />

        <div className="relative z-10 grid gap-8 lg:grid-cols-12 items-stretch">
          
          {/* Left Column: Status, Message & Verification */}
          <div className="lg:col-span-5 flex flex-col justify-between border-b lg:border-b-0 lg:border-r border-slate-800/60 pb-8 lg:pb-0 lg:pr-8">
            <div>
              {/* Header Badge with Animated Pulse & Radar Wave */}
              <div className="relative mb-6 inline-flex">
                <AnimatePresence>
                  {checking && (
                    <>
                      <motion.span
                        key="pulse-ring-1"
                        initial={{ scale: 0.9, opacity: 0.8 }}
                        animate={{ scale: 1.8, opacity: 0 }}
                        exit={{ opacity: 0 }}
                        transition={{ duration: 1.1, repeat: Infinity, ease: 'easeOut' }}
                        className="absolute inset-0 rounded-2xl bg-blue-500/40"
                      />
                      <motion.span
                        key="pulse-ring-2"
                        initial={{ scale: 0.9, opacity: 0.8 }}
                        animate={{ scale: 2.3, opacity: 0 }}
                        exit={{ opacity: 0 }}
                        transition={{ duration: 1.1, delay: 0.3, repeat: Infinity, ease: 'easeOut' }}
                        className="absolute inset-0 rounded-2xl bg-teal-500/30"
                      />
                    </>
                  )}
                </AnimatePresence>
                <motion.div
                  animate={checking ? { scale: [1, 1.08, 1], rotate: [0, 4, -4, 0] } : {}}
                  transition={{ duration: 0.8, repeat: checking ? Infinity : 0 }}
                  className={cn(
                    "relative flex h-16 w-16 items-center justify-center rounded-2xl border transition-all duration-300 shadow-lg",
                    checking
                      ? "bg-blue-600/20 border-blue-500/60 text-blue-400 shadow-blue-500/20"
                      : "bg-amber-500/10 border-amber-500/20 text-amber-400 shadow-amber-500/10"
                  )}
                >
                  <Clock size={30} className={cn("transition-all", checking ? "text-blue-400 animate-spin" : "animate-pulse")} />
                </motion.div>
              </div>

              {/* Title */}
              <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white mb-3">
                Cuenta Pendiente de Aprobación
              </h1>
              
              {/* Subtitle */}
              <div className="text-slate-300 text-sm leading-relaxed mb-6 space-y-2">
                <p>
                  Hola, <span className="font-bold text-white text-base">{userData?.nombreCompleto || 'Usuario'}</span>.
                </p>
                <p>
                  Tu registro en la plataforma de <strong>Inventario Fundación Carlos Slim</strong> se ha completado correctamente para el correo:
                </p>
                <span className="font-mono text-xs text-blue-400 bg-slate-950 border border-slate-800 px-3 py-1.5 rounded-lg inline-block select-all">
                  {userData?.correo}
                </span>
              </div>

              {/* Warning/Permission Card */}
              <div className="mb-6 rounded-2xl bg-slate-950/80 border border-slate-800/60 p-5 text-xs leading-relaxed text-slate-300">
                <div className="flex gap-3">
                  <ShieldAlert className="text-amber-500 shrink-0 mt-0.5" size={18} />
                  <div className="space-y-1.5">
                    <strong className="text-white text-sm block">Acceso Restringido</strong>
                    <p>
                      Por políticas de seguridad, tu usuario se encuentra temporalmente <strong>Inactivo</strong>.
                    </p>
                    <p>
                      El administrador principal, <strong className="text-white">Enrique Juárez Mora</strong> (<span className="text-teal-400">{import.meta.env.VITE_ADMIN_BYPASS_EMAIL_1 || 'ejmora@fundacioncarlosslim.org'}</span>), debe activar tu acceso y asignarte uno de los roles autorizados para que puedas ver y gestionar la información.
                    </p>
                  </div>
                </div>
              </div>

              {/* Animated Verification Feedback Card */}
              <AnimatePresence>
                {feedback && (
                  <motion.div
                    initial={{ opacity: 0, y: -8, scale: 0.96 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -8, scale: 0.96 }}
                    transition={{ duration: 0.3, type: "spring", stiffness: 350, damping: 25 }}
                    className="mb-4 rounded-2xl border border-blue-500/30 bg-blue-950/40 p-4 text-xs text-blue-200 flex items-start gap-3 shadow-lg shadow-blue-950/50"
                  >
                    <div className="h-7 w-7 rounded-lg bg-blue-500/20 flex items-center justify-center shrink-0 text-blue-400 border border-blue-500/30">
                      <Sparkles size={15} className="animate-pulse" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between font-semibold text-blue-300 mb-1">
                        <span>Estado en Tiempo Real</span>
                        <span className="text-[10px] font-mono text-blue-400/80 bg-blue-900/50 px-2 py-0.5 rounded-md">{feedback.time}</span>
                      </div>
                      <p className="leading-relaxed text-slate-300">{feedback.text}</p>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Verification Attempts History Section */}
              <div className="mb-6 rounded-2xl bg-slate-950/70 border border-slate-800/80 p-4 shadow-inner">
                <div className="flex items-center justify-between mb-3 border-b border-slate-800/60 pb-2.5">
                  <div className="flex items-center gap-2">
                    <History size={15} className="text-blue-400" />
                    <span className="text-xs font-bold text-slate-200">Historial de Intentos</span>
                    <span className="text-[10px] font-extrabold px-1.5 py-0.2 rounded-full bg-slate-800 text-slate-300">
                      {history.length}/10
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 text-[10px] text-teal-300 bg-teal-950/60 border border-teal-800/50 px-2 py-0.5 rounded-md font-mono">
                    <Globe size={11} className="text-teal-400 animate-pulse" />
                    <span>IP: {userIp}</span>
                  </div>
                </div>

                <div className="max-h-48 overflow-y-auto space-y-2 pr-1 text-xs custom-scrollbar">
                  {history.length === 0 ? (
                    <p className="text-[11px] text-slate-500 text-center py-3">Sin intentos previos registrados.</p>
                  ) : (
                    history.map((item) => (
                      <div 
                        key={item.id} 
                        className="flex items-start justify-between gap-2 p-2.5 rounded-xl bg-slate-900/80 border border-slate-800/50 hover:border-slate-700/80 transition-all"
                      >
                        <div className="flex items-start gap-2 min-w-0">
                          <span className={cn(
                            "mt-1 h-2 w-2 rounded-full shrink-0",
                            item.status === 'Exitoso' ? "bg-emerald-400 shadow-xs shadow-emerald-400" :
                            item.status === 'Error de Red' ? "bg-red-400 shadow-xs shadow-red-400" :
                            "bg-amber-400 shadow-xs shadow-amber-400"
                          )} />
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 mb-0.5">
                              <span className={cn(
                                "font-bold text-[11px]",
                                item.status === 'Exitoso' ? "text-emerald-400" :
                                item.status === 'Error de Red' ? "text-red-400" :
                                "text-amber-300"
                              )}>
                                {item.status}
                              </span>
                              <span className="text-[10px] text-slate-400 font-mono">IP: {item.ip}</span>
                            </div>
                            <p className="text-[11px] text-slate-300 leading-snug truncate">{item.details}</p>
                          </div>
                        </div>
                        <span className="text-[10px] font-mono text-slate-400 shrink-0 bg-slate-950 px-2 py-0.5 rounded border border-slate-800/80">
                          {item.timestamp}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>

            {/* Action Buttons */}
            <div className="flex flex-col gap-3">
              <motion.button
                whileHover={{ scale: 1.01 }}
                whileTap={{ scale: 0.98 }}
                onClick={() => handleVerify(false)}
                disabled={checking}
                className="relative overflow-hidden flex w-full items-center justify-center gap-2.5 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 px-4 py-3.5 text-sm font-semibold text-white hover:from-blue-500 hover:to-indigo-500 active:from-blue-700 active:to-indigo-700 disabled:opacity-75 transition-all cursor-pointer shadow-lg shadow-blue-600/25 group"
              >
                {checking && (
                  <motion.div
                    initial={{ x: '-100%' }}
                    animate={{ x: '100%' }}
                    transition={{ duration: 1, repeat: Infinity, ease: 'linear' }}
                    className="absolute inset-0 bg-gradient-to-r from-transparent via-white/25 to-transparent"
                  />
                )}
                <RefreshCw size={17} className={cn(checking ? "animate-spin text-blue-200" : "transition-transform group-hover:rotate-180")} />
                <span>{checking ? "Comprobando servidor..." : "Verificar Estado de Activación"}</span>
              </motion.button>
              
              <div className="flex gap-2">
                <button
                  onClick={() => handleVerify(true)}
                  disabled={checking}
                  title="Prueba el toast de error de red"
                  className="flex-1 flex items-center justify-center gap-1.5 rounded-xl border border-slate-800/80 bg-slate-950/60 px-3 py-2.5 text-xs font-medium text-slate-400 hover:text-red-400 hover:border-red-900/40 hover:bg-red-950/20 transition-all cursor-pointer disabled:opacity-50"
                >
                  <WifiOff size={14} />
                  <span>Probar Error de Conexión</span>
                </button>

                <button
                  onClick={handleLogout}
                  className="flex-1 flex items-center justify-center gap-2 rounded-xl border border-slate-800 bg-slate-950 px-3 py-2.5 text-xs font-semibold text-slate-400 hover:bg-slate-800 hover:text-white transition-all cursor-pointer"
                >
                  <LogOut size={14} />
                  Cerrar Sesión
                </button>
              </div>
            </div>
          </div>

          {/* Right Column: Platform Description & Modules */}
          <div className="lg:col-span-7 flex flex-col justify-between pt-4 lg:pt-0 lg:pl-4">
            <div>
              <h2 className="text-xs font-bold uppercase tracking-widest text-slate-400 mb-6 flex items-center gap-2">
                <CheckCircle size={14} className="text-teal-500" />
                ¿Qué encontrarás en la plataforma?
              </h2>

              {/* Modules Grid */}
              <div className="grid gap-4 sm:grid-cols-2 mb-8">
                
                {/* Modulo 1 */}
                <div className="p-4 rounded-2xl bg-slate-950/40 border border-slate-800/40 hover:border-slate-800 transition-all">
                  <div className="h-9 w-9 rounded-xl bg-blue-500/10 flex items-center justify-center text-blue-400 mb-3 border border-blue-500/20">
                    <Laptop size={18} />
                  </div>
                  <h3 className="text-sm font-bold text-slate-100 mb-1">Inventario de Equipos</h3>
                  <p className="text-xs text-slate-400 leading-relaxed">
                    Registro detallado de computadoras, marcas, service tags, especificaciones técnicas y asignaciones.
                  </p>
                </div>

                {/* Modulo 2 */}
                <div className="p-4 rounded-2xl bg-slate-950/40 border border-slate-800/40 hover:border-slate-800 transition-all">
                  <div className="h-9 w-9 rounded-xl bg-teal-500/10 flex items-center justify-center text-teal-400 mb-3 border border-teal-500/20">
                    <Shield size={18} />
                  </div>
                  <h3 className="text-sm font-bold text-slate-100 mb-1">Garantías y Antivirus</h3>
                  <p className="text-xs text-slate-400 leading-relaxed">
                    Monitoreo y vigencias de pólizas de seguros, garantías de fabricante y licencias de protección antivirus.
                  </p>
                </div>

                {/* Modulo 3 */}
                <div className="p-4 rounded-2xl bg-slate-950/40 border border-slate-800/40 hover:border-slate-800 transition-all">
                  <div className="h-9 w-9 rounded-xl bg-purple-500/10 flex items-center justify-center text-purple-400 mb-3 border border-purple-500/20">
                    <LifeBuoy size={18} />
                  </div>
                  <h3 className="text-sm font-bold text-slate-100 mb-1">Mesa de Soporte (Tickets)</h3>
                  <p className="text-xs text-slate-400 leading-relaxed">
                    Levantamiento de reportes, asignación a técnicos e historial de incidencias de los equipos.
                  </p>
                </div>

                {/* Modulo 4 */}
                <div className="p-4 rounded-2xl bg-slate-950/40 border border-slate-800/40 hover:border-slate-800 transition-all">
                  <div className="h-9 w-9 rounded-xl bg-amber-500/10 flex items-center justify-center text-amber-400 mb-3 border border-amber-500/20">
                    <Bell size={18} />
                  </div>
                  <h3 className="text-sm font-bold text-slate-100 mb-1">Alertas Inteligentes</h3>
                  <p className="text-xs text-slate-400 leading-relaxed">
                    Notificaciones en tiempo real y vía correo sobre licencias y pólizas próximas a vencer para evitar riesgos.
                  </p>
                </div>

              </div>

              {/* Roles Section */}
              <div className="rounded-2xl border border-dashed border-slate-800 p-5 bg-slate-950/20">
                <h3 className="text-xs font-bold uppercase tracking-widest text-slate-400 mb-3 flex items-center gap-2">
                  <Users size={14} className="text-blue-400" />
                  Roles de Acceso Disponibles:
                </h3>
                <div className="grid gap-3 sm:grid-cols-3 text-xs">
                  <div className="space-y-1">
                    <strong className="text-white block">👁️ Consulta</strong>
                    <p className="text-slate-400 leading-normal">Permiso de visualización general de equipos y estatus.</p>
                  </div>
                  <div className="space-y-1">
                    <strong className="text-white block">🔧 Soporte TI</strong>
                    <p className="text-slate-400 leading-normal">Permite gestionar tickets, actualizar mantenimientos e incidencias.</p>
                  </div>
                  <div className="space-y-1">
                    <strong className="text-white block">👑 Administrador</strong>
                    <p className="text-slate-400 leading-normal">Control total de inventario, gestión de pólizas y administración de usuarios.</p>
                  </div>
                </div>
              </div>
            </div>

            {/* Note */}
            <div className="text-[11px] text-slate-500 text-center sm:text-right mt-6">
              Una vez activada tu cuenta, se te asignará el rol idóneo según tus responsabilidades.
            </div>
          </div>

        </div>
      </div>
      
      {/* Footer Branding */}
      <div className="mt-8 text-center text-[10px] sm:text-xs text-slate-600 font-mono tracking-widest">
        FUNDACIÓN CARLOS SLIM • ÁREA DE TECNOLOGÍA DE LA INFORMACIÓN
      </div>
    </div>
  );
}

function PrivateRoute({ children }: { children: React.ReactNode }) {
  const { user, userData, loading } = useAuth();
  
  if (loading) return (
    <div className="flex h-screen w-full items-center justify-center bg-gray-50 dark:bg-slate-950 transition-colors duration-200">
      <div className="h-12 w-12 animate-spin rounded-full border-4 border-blue-600 border-t-transparent"></div>
    </div>
  );
  
  if (!user) return <Navigate to="/" replace />;

  if (userData && userData.estado !== 'activo') {
    return <PendingApprovalScreen />;
  }
  
  return <Layout>{children}</Layout>;
}

function AdminRoute({ children }: { children: React.ReactNode }) {
  const { user, userData, loading } = useAuth();
  
  if (loading) return (
    <div className="flex h-screen w-full items-center justify-center bg-gray-50 dark:bg-slate-950 transition-colors duration-200">
      <div className="h-12 w-12 animate-spin rounded-full border-4 border-blue-600 border-t-transparent"></div>
    </div>
  );
  
  if (!user) return <Navigate to="/" replace />;
  if (userData && userData.estado !== 'activo') return <PendingApprovalScreen />;
  if (userData?.rol !== 'Administrador') return <Navigate to="/dashboard" replace />;
  
  return <Layout>{children}</Layout>;
}

function PublicRoute({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) return null;
  return !user ? <>{children}</> : <Navigate to="/dashboard" replace />;
}

export default function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <ConfirmProvider>
          <AssetLifecycleProvider>
            <Router>
              <Routes>
                <Route path="/" element={<PublicRoute><Home /></PublicRoute>} />
                <Route path="/dashboard" element={<PrivateRoute><ErrorBoundary sectionName="Dashboard"><Dashboard /></ErrorBoundary></PrivateRoute>} />
                <Route path="/equipos" element={<PrivateRoute><ErrorBoundary sectionName="Equipos"><Equipos /></ErrorBoundary></PrivateRoute>} />
                <Route path="/facturacion" element={<PrivateRoute><ErrorBoundary sectionName="Facturación"><Facturacion /></ErrorBoundary></PrivateRoute>} />
                <Route path="/garantias" element={<PrivateRoute><ErrorBoundary sectionName="Garantías"><Garantias /></ErrorBoundary></PrivateRoute>} />
                <Route path="/polizas" element={<PrivateRoute><ErrorBoundary sectionName="Pólizas"><Polizas /></ErrorBoundary></PrivateRoute>} />
                <Route path="/usuarios" element={<AdminRoute><ErrorBoundary sectionName="Usuarios"><Usuarios /></ErrorBoundary></AdminRoute>} />
                <Route path="/administracion" element={<AdminRoute><ErrorBoundary sectionName="Administración"><Administracion /></ErrorBoundary></AdminRoute>} />
                <Route path="/alertas" element={<PrivateRoute><ErrorBoundary sectionName="Alertas"><Alertas /></ErrorBoundary></PrivateRoute>} />
                <Route path="/reportes" element={<PrivateRoute><ErrorBoundary sectionName="Reportes"><Reportes /></ErrorBoundary></PrivateRoute>} />
                <Route path="/trendmicro" element={<PrivateRoute><ErrorBoundary sectionName="Trend Micro"><TrendMicroHealth /></ErrorBoundary></PrivateRoute>} />
                <Route path="/perfil" element={<PrivateRoute><ErrorBoundary sectionName="Mi Perfil"><Perfil /></ErrorBoundary></PrivateRoute>} />
                <Route path="*" element={<Navigate to="/" />} />
              </Routes>
            </Router>
          </AssetLifecycleProvider>
        </ConfirmProvider>
      </AuthProvider>
    </ThemeProvider>
  );
}

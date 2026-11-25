import React, { useState, useEffect, useRef } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { 
  LayoutDashboard, 
  Monitor, 
  Users, 
  Bell, 
  FileSpreadsheet, 
  User, 
  LogOut, 
  Menu, 
  X,
  Laptop,
  Sun,
  Moon,
  Search,
  AlertTriangle,
  CheckCircle2,
  ChevronRight,
  ShieldCheck,
  Award,
  ShieldAlert,
  Receipt,
  Settings
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { signOut } from 'firebase/auth';
import { auth, db } from '../lib/firebase';
import { collection, query, onSnapshot } from 'firebase/firestore';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { cn, isLightColor } from '../lib/utils';
import { Alerta } from '../types';

interface NavItemProps {
  key?: React.Key;
  to: string;
  icon: React.ReactNode;
  label: string;
  onClick?: () => void;
  isLight?: boolean;
  badge?: number;
}

function NavItem({ to, icon, label, onClick, isLight, badge }: NavItemProps) {
  return (
    <NavLink
      to={to}
      onClick={onClick}
      className={({ isActive }) => cn(
        "group flex items-center justify-between rounded-xl px-3.5 py-2.5 text-[13.5px] font-medium transition-colors duration-150 w-full",
        isActive 
          ? (isLight
              ? "bg-accent text-accent-text font-semibold shadow-sm"
              : "bg-white text-fcs-navy font-semibold shadow-lg shadow-black/20")
          : cn(
              "text-sidebar-text hover:text-sidebar-text-active",
              isLight ? "hover:bg-slate-900/5" : "hover:bg-white/[0.07]"
            )
      )}
    >
      {({ isActive }) => (
        <>
          <div className="flex items-center gap-3">
            <span className={cn(
              "flex shrink-0 transition-colors",
              isActive && !isLight ? "text-fcs-blue" : "opacity-90 group-hover:opacity-100"
            )}>{icon}</span>
            <span>{label}</span>
          </div>
          {badge !== undefined && badge > 0 && (
            <span className={cn(
              "flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-[10px] font-extrabold shadow-sm animate-pulse ring-2 animate-duration-1000",
              isActive 
                ? (isLight ? "bg-accent-text text-accent ring-accent-text/20" : "bg-fcs-navy text-white ring-fcs-navy/10")
                : "bg-red-500 text-white ring-white/10"
            )}>
              {badge}
            </span>
          )}
        </>
      )}
    </NavLink>
  );
}

export default function Layout({ children }: { children: React.ReactNode }) {
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [activeAlertsCount, setActiveAlertsCount] = useState(0);
  const [activeAlertsList, setActiveAlertsList] = useState<Alerta[]>([]);
  const [isNotificationsOpen, setIsNotificationsOpen] = useState(false);
  const notifRef = useRef<HTMLDivElement>(null);

  const { userData, appConfig, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();

  useEffect(() => {
    let resolvedSet = new Set<string>();

    const getCondKey = (alerta: any) => {
      const tipo = (alerta.tipoAlerta || '').toLowerCase();
      let cat = 'general';
      if (tipo.includes('garant')) cat = 'garantia';
      else if (tipo.includes('póliz') || tipo.includes('poliz')) cat = 'poliza';
      else if (tipo.includes('antivirus')) cat = 'antivirus';
      else if (tipo.includes('ticket')) cat = `ticket_${alerta.ticketId || alerta.folio || 'ticket'}`;
      return `${alerta.equipoId}_${cat}`;
    };

    let latestSnapDocs: any[] = [];

    const recomputeActive = () => {
      const storedResolved = (() => {
        try {
          const s = localStorage.getItem('alerts_resolved_local_ids');
          return s ? (JSON.parse(s) as string[]) : [];
        } catch {
          return [];
        }
      })();

      const storedKeys = (() => {
        try {
          const s = localStorage.getItem('alerts_resolved_keys');
          return s ? (JSON.parse(s) as string[]) : [];
        } catch {
          return [];
        }
      })();

      // Filter active alerts, strictly excluding resolved ones
      const activeAlerts = latestSnapDocs
        .map(doc => ({ id: doc.id, ...doc.data() } as Alerta))
        .filter(a => {
          if (!a.estado || a.estado === 'Resuelta') return false;
          if (a.estado !== 'Activa') return false;
          if (storedResolved.includes(a.id)) return false;
          const k = getCondKey(a);
          if (resolvedSet.has(k) || storedKeys.includes(k)) return false;
          return true;
        });

      setActiveAlertsCount(activeAlerts.length);
      setActiveAlertsList(activeAlerts);
    };

    // 1. Subscribe to resoluciones_alertas
    const unsubResoluciones = onSnapshot(collection(db, 'resoluciones_alertas'), (snap) => {
      resolvedSet = new Set(snap.docs.map(doc => doc.id));
      recomputeActive();
    }, (err) => {
      console.debug("Resoluciones subscription notice:", err);
    });

    // 2. Subscribe to alertas
    const q = query(collection(db, 'alertas'));
    const unsubscribeAlerts = onSnapshot(q, (snap) => {
      latestSnapDocs = snap.docs;
      recomputeActive();
    }, (err) => {
      console.warn("Sidebar alerts subscription error:", err);
    });

    // 3. Listen to local resolution events
    const handleLocalAlertUpdate = () => recomputeActive();
    window.addEventListener('alerts-updated', handleLocalAlertUpdate);
    window.addEventListener('storage', handleLocalAlertUpdate);

    return () => {
      unsubResoluciones();
      unsubscribeAlerts();
      window.removeEventListener('alerts-updated', handleLocalAlertUpdate);
      window.removeEventListener('storage', handleLocalAlertUpdate);
    };
  }, []);

  // Close notifications dropdown when clicking outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(event.target as Node)) {
        setIsNotificationsOpen(false);
      }
    };
    if (isNotificationsOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isNotificationsOpen]);

  const isSidebarLight = appConfig?.sidebarColor ? isLightColor(appConfig.sidebarColor) : false;
  const defaultLogo = "https://lh3.googleusercontent.com/d/1UyHWGEVBQOuAgmt9cKMi4h02RVngjD11";

  const handleLogout = () => {
    try {
      logout();
      navigate('/');
    } catch (error) {
      console.error('Error logging out:', error);
    }
  };

  const navItems = [
    { to: '/dashboard', icon: <LayoutDashboard size={20} />, label: 'Dashboard' },
    { to: '/equipos', icon: <Monitor size={20} />, label: 'Equipos' },
    { to: '/facturacion', icon: <Receipt size={20} />, label: 'Facturación' },
    { to: '/garantias', icon: <Award size={20} />, label: 'Garantías' },
    { to: '/polizas', icon: <ShieldAlert size={20} />, label: 'Pólizas' },
    { to: '/trendmicro', icon: <ShieldCheck size={20} />, label: 'Trend Micro' },
    { to: '/auditoria', icon: <ShieldCheck size={20} />, label: 'Auditoría Interna' },
    { to: '/alertas', icon: <Bell size={20} />, label: 'Alertas', badge: activeAlertsCount },
    { to: '/reportes', icon: <FileSpreadsheet size={20} />, label: 'Reportes' },
    { to: '/perfil', icon: <User size={20} />, label: 'Mi Perfil' },
    ...(userData?.rol === 'Administrador' ? [{ to: '/administracion', icon: <Settings size={20} />, label: 'Administración' }] : []),
  ];

  return (
    <div className="flex min-h-screen bg-slate-50 dark:bg-slate-950 font-sans text-slate-900 dark:text-slate-100 transition-colors duration-200">
      {/* Mobile Backdrop */}
      {isSidebarOpen && (
        <div 
          className="fixed inset-0 z-40 bg-slate-900/50 backdrop-blur-sm lg:hidden"
          onClick={() => setIsSidebarOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside className={cn(
        "fixed inset-y-0 left-0 z-50 w-64 flex-col bg-sidebar border-r shadow-xl transition-transform duration-300 transform lg:sticky lg:top-3 lg:m-3 lg:mr-0 lg:h-[calc(100vh-1.5rem)] lg:self-start lg:rounded-[22px] lg:border lg:shadow-2xl lg:flex lg:translate-x-0 shrink-0",
        isSidebarLight ? "border-slate-100" : "border-white/5",
        isSidebarOpen ? "translate-x-0" : "-translate-x-full"
      )}>
        <div className={cn(
          "flex flex-col items-center border-b px-6 pt-7 pb-6",
          isSidebarLight ? "border-slate-100" : "border-white/10"
        )}>
          <img 
            src={appConfig?.logoApp || defaultLogo} 
            alt="Fundación Carlos Slim" 
            className="h-auto w-44 object-contain max-h-16 transition-all duration-300"
            referrerPolicy="no-referrer"
          />
        </div>

        <nav aria-label="Navegación principal" className="flex-1 space-y-0.5 overflow-y-auto px-3 py-5">
          {navItems.map((item) => (
            <NavItem 
              key={item.to} 
              to={item.to}
              icon={item.icon}
              label={item.label}
              isLight={isSidebarLight}
              badge={item.badge}
              onClick={() => setIsSidebarOpen(false)}
            />
          ))}
        </nav>

        <div className={cn(
          "mt-auto border-t p-4",
          isSidebarLight ? "border-slate-100" : "border-white/10"
        )}>
          <div className={cn(
            "mb-3 flex items-center gap-3 rounded-2xl p-2.5",
            isSidebarLight ? "bg-slate-100" : "bg-white/10"
          )}>
            <div className="h-10 w-10 overflow-hidden rounded-xl bg-accent flex items-center justify-center font-bold text-accent-text shrink-0 shadow-sm">
              {userData?.fotoPerfil ? (
                <img src={userData.fotoPerfil} alt={userData.nombreCompleto} className="h-full w-full object-cover" />
              ) : (
                <div className="flex h-full w-full items-center justify-center text-sm font-bold text-accent-text uppercase">
                  {userData?.nombreCompleto?.slice(0, 2).toUpperCase() || 'JD'}
                </div>
              )}
            </div>
            <div className="flex flex-1 flex-col overflow-hidden">
              <span className={cn(
                "truncate text-sm font-medium",
                isSidebarLight ? "text-slate-800" : "text-white"
              )}>{userData?.nombreCompleto}</span>
              <span className={cn(
                "truncate text-xs",
                isSidebarLight ? "text-slate-500 font-medium" : "text-sidebar-text"
              )}>{userData?.rol}</span>
            </div>
          </div>
          <button 
            onClick={handleLogout}
            className={cn(
              "flex w-full items-center gap-3 rounded-lg px-4 py-2.5 text-sm font-medium transition-colors hover:bg-red-500/10 hover:text-red-400",
              isSidebarLight ? "text-slate-600" : "text-sidebar-text"
            )}
          >
            <LogOut size={18} />
            Cerrar Sesión
          </button>
          <div className="mt-4 px-4 text-center">
            <span className={cn(
              "text-[11px] font-semibold uppercase tracking-wider",
              isSidebarLight ? "text-slate-500" : "text-sidebar-text/70"
            )}>Versión 1.6</span>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex flex-1 flex-col min-w-0">
        {/* Header */}
        <header className="sticky top-0 z-30 flex h-16 shrink-0 items-center justify-between border-b border-slate-200/70 dark:border-white/5 bg-slate-50/75 dark:bg-slate-950/70 backdrop-blur-xl backdrop-saturate-150 px-4 sm:px-6 lg:px-8 transition-colors duration-200">
          <button 
            className="rounded-lg p-2 text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 lg:hidden"
            onClick={() => setIsSidebarOpen(true)}
          >
            <Menu size={24} />
          </button>
          
          <div className="hidden lg:flex items-center gap-4 flex-1 max-w-xl pr-8">
            <div className="relative w-full">
              <span className="absolute inset-y-0 left-4 flex items-center text-slate-450 dark:text-slate-400">
                <Search size={18} /> 
              </span>
              <input 
                type="text" 
                placeholder="Buscar por Serie, Tag o Usuario..." 
                aria-label="Buscar equipos"
                className="w-full bg-white dark:bg-slate-900 dark:text-white border border-slate-200 dark:border-slate-800 shadow-xs rounded-xl pl-11 pr-4 py-2.5 text-sm placeholder:text-slate-400 focus:border-blue-400 focus:ring-4 focus:ring-blue-500/15 outline-none transition-all duration-200"
              />
            </div>
          </div>

          <div className="flex items-center gap-3">
            <button 
              onClick={toggleTheme}
              className="rounded-full p-2 text-slate-400 dark:text-slate-350 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-blue-600 dark:hover:text-blue-400 transition-all duration-200 cursor-pointer"
              title={theme === 'light' ? 'Activar Modo Oscuro' : 'Activar Modo Claro'}
            >
              {theme === 'light' ? <Moon size={20} /> : <Sun size={20} />}
            </button>

            {/* Bell Notifications Dropdown */}
            <div className="relative" ref={notifRef}>
              <button 
                onClick={() => setIsNotificationsOpen(!isNotificationsOpen)}
                className={cn(
                  "relative rounded-full p-2 transition-all duration-200 cursor-pointer",
                  isNotificationsOpen 
                    ? "bg-blue-50 dark:bg-slate-800 text-blue-600 dark:text-blue-400" 
                    : "text-slate-400 dark:text-slate-350 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-blue-600 dark:hover:text-blue-400"
                )}
                title="Notificaciones y Alertas"
              >
                <Bell size={20} />
                {activeAlertsCount > 0 && (
                  <span className="absolute -top-0.5 -right-0.5 flex h-5 w-5 items-center justify-center rounded-full bg-[#ef4444] text-[10px] font-bold text-white ring-2 ring-white dark:ring-slate-900 shadow-sm animate-pulse">
                    {activeAlertsCount > 99 ? '99+' : activeAlertsCount}
                  </span>
                )}
              </button>

              <AnimatePresence>
                {isNotificationsOpen && (
                  <motion.div
                    initial={{ opacity: 0, y: 10, scale: 0.95 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 10, scale: 0.95 }}
                    transition={{ duration: 0.15 }}
                    className="absolute right-0 mt-2 w-80 sm:w-96 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl z-50 overflow-hidden"
                  >
                    {/* Header */}
                    <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 px-4 py-3 bg-slate-50/50 dark:bg-slate-900/50">
                      <div className="flex items-center gap-2">
                        <Bell size={16} className="text-blue-600 dark:text-blue-400" />
                        <span className="font-bold text-sm text-slate-900 dark:text-slate-100">Centro de Alertas</span>
                        {activeAlertsCount > 0 && (
                          <span className="rounded-full bg-red-100 dark:bg-red-950/60 px-2 py-0.5 text-[11px] font-extrabold text-red-600 dark:text-red-400">
                            {activeAlertsCount} {activeAlertsCount === 1 ? 'activa' : 'activas'}
                          </span>
                        )}
                      </div>
                      <button 
                        onClick={() => setIsNotificationsOpen(false)}
                        className="rounded-lg p-1 text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                      >
                        <X size={16} />
                      </button>
                    </div>

                    {/* Content List */}
                    <div className="max-h-80 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/60">
                      {activeAlertsList.length === 0 ? (
                        <div className="flex flex-col items-center justify-center p-6 text-center text-slate-500 dark:text-slate-400">
                          <CheckCircle2 size={36} className="text-emerald-500 mb-2 stroke-[1.5]" />
                          <p className="text-sm font-semibold text-slate-700 dark:text-slate-300">¡Todo bajo control!</p>
                          <p className="text-xs text-slate-450 dark:text-slate-500 mt-1">No hay alertas activas pendientes en el sistema.</p>
                        </div>
                      ) : (
                        activeAlertsList.slice(0, 5).map((alerta) => (
                          <div 
                            key={alerta.id}
                            onClick={() => {
                              setIsNotificationsOpen(false);
                              navigate('/alertas');
                            }}
                            className="p-3.5 hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors cursor-pointer flex items-start gap-3 group"
                          >
                            <div className={cn(
                              "mt-0.5 flex h-8 w-8 items-center justify-center rounded-xl shrink-0 shadow-xs",
                              alerta.nivelAlerta === 'Alta' ? "bg-red-100 dark:bg-red-950/60 text-red-600 dark:text-red-400" :
                              alerta.nivelAlerta === 'Media' ? "bg-amber-100 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400" :
                              "bg-blue-100 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400"
                            )}>
                              <AlertTriangle size={16} />
                            </div>
                            <div className="flex-1 min-w-0 space-y-0.5">
                              <div className="flex items-center justify-between">
                                <span className="text-xs font-bold text-slate-800 dark:text-slate-200 truncate">{alerta.tipoAlerta}</span>
                                <span className={cn(
                                  "text-[10px] font-extrabold px-1.5 py-0.5 rounded-md uppercase tracking-wider",
                                  alerta.nivelAlerta === 'Alta' ? "bg-red-50 dark:bg-red-950/80 text-red-600 dark:text-red-400" :
                                  alerta.nivelAlerta === 'Media' ? "bg-amber-50 dark:bg-amber-950/80 text-amber-600 dark:text-amber-400" :
                                  "bg-blue-50 dark:bg-blue-950/80 text-blue-600 dark:text-blue-400"
                                )}>
                                  {alerta.nivelAlerta}
                                </span>
                              </div>
                              <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-2 leading-relaxed">{alerta.mensaje}</p>
                              {alerta.diasRestantes !== undefined && (
                                <p className="text-[10px] text-slate-400 font-medium">
                                  {alerta.diasRestantes <= 0 ? 'Vencido' : `Vence en ${alerta.diasRestantes} días`}
                                </p>
                              )}
                            </div>
                          </div>
                        ))
                      )}
                    </div>

                    {/* Footer */}
                    <div className="border-t border-slate-100 dark:border-slate-800 p-2.5 bg-slate-50/50 dark:bg-slate-900/50 text-center">
                      <button
                        onClick={() => {
                          setIsNotificationsOpen(false);
                          navigate('/alertas');
                        }}
                        className="w-full py-2 px-3 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold flex items-center justify-center gap-1.5 transition-all shadow-sm cursor-pointer"
                      >
                        <span>Ver todas las alertas en el módulo</span>
                        <ChevronRight size={14} />
                      </button>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>
        </header>

        <section className="flex-1 overflow-auto p-4 sm:p-6 lg:p-8 space-y-8">
          {children}
        </section>
      </main>
    </div>
  );
}

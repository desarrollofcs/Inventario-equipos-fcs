import React, { useState, useEffect } from 'react';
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
  Search
} from 'lucide-react';
import { signOut } from 'firebase/auth';
import { auth, db } from '../lib/firebase';
import { collection, query, onSnapshot } from 'firebase/firestore';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { cn, isLightColor } from '../lib/utils';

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
        "flex items-center justify-between rounded-lg px-4 py-2.5 text-sm font-semibold transition-all duration-200 w-full",
        isActive 
          ? "bg-accent text-accent-text font-extrabold shadow-sm"
          : cn(
              "text-sidebar-text hover:text-sidebar-text-active",
              isLight ? "hover:bg-slate-900/5" : "hover:bg-white/10"
            )
      )}
    >
      {({ isActive }) => (
        <>
          <div className="flex items-center gap-3">
            {icon}
            <span>{label}</span>
          </div>
          {badge !== undefined && badge > 0 && (
            <span className={cn(
              "flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-[10px] font-extrabold shadow-sm animate-pulse ring-2 animate-duration-1000",
              isActive 
                ? "bg-accent-text text-accent ring-accent-text/20"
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
  const { userData, appConfig, logout2FA } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();

  useEffect(() => {
    const q = query(collection(db, 'alertas'));
    const unsubscribe = onSnapshot(q, (snap) => {
      // Filter active alerts
      const activeAlerts = snap.docs.map(doc => doc.data()).filter(a => a.estado === 'Activa');
      setActiveAlertsCount(activeAlerts.length);
    }, (err) => {
      console.warn("Sidebar alerts subscription error:", err);
    });
    return () => unsubscribe();
  }, []);

  const isSidebarLight = appConfig?.sidebarColor ? isLightColor(appConfig.sidebarColor) : false;
  const defaultLogo = "https://lh3.googleusercontent.com/d/1UyHWGEVBQOuAgmt9cKMi4h02RVngjD11";

  const handleLogout = async () => {
    try {
      sessionStorage.removeItem('localUserSession');
      logout2FA();
      await signOut(auth);
      navigate('/');
    } catch (error) {
      console.error('Error logging out:', error);
    }
  };

  const navItems = [
    { to: '/dashboard', icon: <LayoutDashboard size={20} />, label: 'Dashboard' },
    { to: '/equipos', icon: <Monitor size={20} />, label: 'Equipos' },
    { to: '/usuarios', icon: <Users size={20} />, label: 'Usuarios' },
    { to: '/alertas', icon: <Bell size={20} />, label: 'Alertas', badge: activeAlertsCount },
    { to: '/reportes', icon: <FileSpreadsheet size={20} />, label: 'Reportes' },
    { to: '/perfil', icon: <User size={20} />, label: 'Mi Perfil' },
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
        "fixed inset-y-0 left-0 z-50 w-64 flex-col bg-sidebar border-r shadow-xl transition-transform duration-300 transform lg:static lg:flex lg:translate-x-0 shrink-0",
        isSidebarLight ? "border-slate-100" : "border-slate-800/40",
        isSidebarOpen ? "translate-x-0" : "-translate-x-full"
      )}>
        <div className={cn(
          "flex flex-col items-center border-b px-6 py-8",
          isSidebarLight ? "border-slate-100" : "border-slate-800"
        )}>
          <img 
            src={appConfig?.logoApp || defaultLogo} 
            alt="Fundación Carlos Slim" 
            className="h-auto w-44 object-contain max-h-16 transition-all duration-300"
            referrerPolicy="no-referrer"
          />
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto px-4 py-6">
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
          isSidebarLight ? "border-slate-100" : "border-slate-800"
        )}>
          <div className={cn(
            "mb-4 flex items-center gap-3 rounded-xl p-2",
            isSidebarLight ? "bg-slate-100" : "bg-slate-800/50"
          )}>
            <div className="h-10 w-10 overflow-hidden rounded-lg bg-accent flex items-center justify-center font-bold text-accent-text shrink-0 shadow-sm">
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
                isSidebarLight ? "text-slate-450 font-medium" : "text-slate-400"
              )}>{userData?.rol}</span>
            </div>
          </div>
          <button 
            onClick={handleLogout}
            className={cn(
              "flex w-full items-center gap-3 rounded-lg px-4 py-2.5 text-sm font-medium transition-colors hover:bg-red-500/10 hover:text-red-400",
              isSidebarLight ? "text-slate-600" : "text-slate-400"
            )}
          >
            <LogOut size={18} />
            Cerrar Sesión
          </button>
          <div className="mt-4 px-4 text-center">
            <span className={cn(
              "text-[10px] font-bold uppercase tracking-widest",
              isSidebarLight ? "text-slate-400" : "text-slate-600"
            )}>Versión 1.3</span>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex flex-1 flex-col min-w-0">
        {/* Header */}
        <header className="flex h-16 shrink-0 items-center justify-between border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-8 transition-colors duration-200">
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
                className="w-full bg-[#edf1f7] dark:bg-slate-800 dark:text-white border-none rounded-xl pl-11 pr-14 py-2.5 text-sm focus:ring-2 focus:ring-blue-500 outline-none transition-all duration-200"
              />
              <div className="absolute right-3 inset-y-0 flex items-center pr-1.5 pointer-events-none">
                <kbd className="inline-flex items-center gap-0.5 rounded border border-slate-250 dark:border-slate-700 bg-white/90 dark:bg-slate-900 px-1.5 py-0.5 font-sans text-[10px] font-bold text-slate-450 dark:text-slate-500 shadow-xs">
                  <span className="text-xs">⌘</span>K
                </kbd>
              </div>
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

            <button className="relative rounded-full p-2 text-slate-400 dark:text-slate-350 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-blue-600 dark:hover:text-blue-400 transition-all duration-200">
              <Bell size={20} />
              <span className="absolute -top-0.5 -right-0.5 flex h-5 w-5 items-center justify-center rounded-full bg-[#ef4444] text-[10px] font-bold text-white ring-2 ring-white dark:ring-slate-900 shadow-sm">
                2
              </span>
            </button>
          </div>
        </header>

        <section className="flex-1 overflow-auto p-8 space-y-8">
          {children}
        </section>
      </main>
    </div>
  );
}

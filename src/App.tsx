import React from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ThemeProvider } from './context/ThemeContext';
import Layout from './components/Layout';
import Home from './pages/Home';
import Dashboard from './pages/Dashboard';
import Equipos from './pages/Equipos';
import Usuarios from './pages/Usuarios';
import Alertas from './pages/Alertas';
import Reportes from './pages/Reportes';
import Perfil from './pages/Perfil';
import { ShieldAlert, LogOut, Clock, RefreshCw, Laptop, Shield, LifeBuoy, Bell, FileSpreadsheet, Users, CheckCircle } from 'lucide-react';
import { signOut } from 'firebase/auth';
import { auth } from './lib/firebase';

function PendingApprovalScreen() {
  const { userData } = useAuth();
  const [checking, setChecking] = React.useState(false);

  const handleLogout = async () => {
    try {
      sessionStorage.removeItem('localUserSession');
      await signOut(auth);
    } catch (err) {
      console.error("Error signing out:", err);
    }
  };

  const handleVerify = () => {
    setChecking(true);
    setTimeout(() => {
      setChecking(false);
    }, 1200);
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-slate-950 px-4 py-8 text-white">
      <div className="relative w-full max-w-5xl overflow-hidden rounded-[32px] border border-slate-800/80 bg-slate-900/40 backdrop-blur-xl p-6 sm:p-10 shadow-2xl shadow-blue-950/20">
        {/* Decorative background glows */}
        <div className="absolute -right-40 -bottom-40 h-80 w-80 rounded-full bg-blue-600/10 blur-3xl opacity-40" />
        <div className="absolute -left-40 -top-40 h-80 w-80 rounded-full bg-teal-600/10 blur-3xl opacity-40" />

        <div className="relative z-10 grid gap-8 lg:grid-cols-12 items-stretch">
          
          {/* Left Column: Status, Message & Verification */}
          <div className="lg:col-span-5 flex flex-col justify-between border-b lg:border-b-0 lg:border-r border-slate-800/60 pb-8 lg:pb-0 lg:pr-8">
            <div>
              {/* Header Badge */}
              <div className="mb-6 flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-500/10 border border-amber-500/20 text-amber-400">
                <Clock size={28} className="animate-pulse" />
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
              <div className="mb-8 rounded-2xl bg-slate-950/80 border border-slate-800/60 p-5 text-xs leading-relaxed text-slate-300">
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
            </div>

            {/* Action Buttons */}
            <div className="flex flex-col gap-3">
              <button
                onClick={handleVerify}
                disabled={checking}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-3 text-sm font-semibold text-white hover:bg-blue-500 active:bg-blue-700 disabled:opacity-50 transition-all cursor-pointer shadow-lg shadow-blue-600/20"
              >
                <RefreshCw size={16} className={checking ? "animate-spin" : ""} />
                {checking ? "Comprobando..." : "Verificar Estado de Activación"}
              </button>
              
              <button
                onClick={handleLogout}
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-slate-800 bg-slate-950 px-4 py-3 text-sm font-semibold text-slate-400 hover:bg-slate-800 hover:text-white transition-all cursor-pointer"
              >
                <LogOut size={16} />
                Cerrar Sesión
              </button>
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
  const { user, userData, is2FAVerified, loading } = useAuth();
  
  if (loading) return (
    <div className="flex h-screen w-full items-center justify-center bg-gray-50 dark:bg-slate-950 transition-colors duration-200">
      <div className="h-12 w-12 animate-spin rounded-full border-4 border-blue-600 border-t-transparent"></div>
    </div>
  );
  
  if (!user || !is2FAVerified) return <Navigate to="/" replace />;

  // If user is logged in, but their status is not 'activo', block access and show pending screen
  if (userData && userData.estado !== 'activo') {
    return <PendingApprovalScreen />;
  }
  
  return <Layout>{children}</Layout>;
}

function PublicRoute({ children }: { children: React.ReactNode }) {
  const { user, is2FAVerified, loading } = useAuth();
  if (loading) return null;
  return (!user || !is2FAVerified) ? <>{children}</> : <Navigate to="/dashboard" replace />;
}

export default function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <Router>
          <Routes>
            <Route path="/" element={<PublicRoute><Home /></PublicRoute>} />
            <Route path="/dashboard" element={<PrivateRoute><Dashboard /></PrivateRoute>} />
            <Route path="/equipos" element={<PrivateRoute><Equipos /></PrivateRoute>} />
            <Route path="/usuarios" element={<PrivateRoute><Usuarios /></PrivateRoute>} />
            <Route path="/alertas" element={<PrivateRoute><Alertas /></PrivateRoute>} />
            <Route path="/reportes" element={<PrivateRoute><Reportes /></PrivateRoute>} />
            <Route path="/perfil" element={<PrivateRoute><Perfil /></PrivateRoute>} />
            <Route path="*" element={<Navigate to="/" />} />
          </Routes>
        </Router>
      </AuthProvider>
    </ThemeProvider>
  );
}

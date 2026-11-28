import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import officeImg from '../assets/images/office_workspace_clean_1781111226901.png';
import { useAuth } from '../context/AuthContext';
import { LoginCard } from '../components/LoginCard';
import { 
  Laptop, 
  Shield, 
  User as UserIcon,
  Wrench,
  BarChart2,
  TrendingUp, 
  X, 
  ArrowRight,
  Info
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';

export default function Home() {
  const [isLoginModalOpen, setIsLoginModalOpen] = useState(false);
  const [isAboutModalOpen, setIsAboutModalOpen] = useState(false);
  const navigate = useNavigate();
  const { user, userData, loginAsUser } = useAuth();

  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setIsLoggingIn(true);

    try {
      const response = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: loginEmail, password: loginPassword })
      });

      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(data.message || 'Credenciales inválidas o error de autenticación.');
      }

      // Login success -> update AuthContext and navigate to dashboard
      loginAsUser({
        id: 'usr-' + (data.user_id || 101),
        nombreCompleto: data.userName || loginEmail.split('@')[0],
        correo: data.email || loginEmail,
        rol: 'Administrador',
        estado: 'activo',
        area: 'Salud Inteligente / TI',
        puesto: 'Especialista Institucional'
      });
      navigate('/dashboard');
    } catch (err: any) {
      setAuthError(err.message || 'Error al conectar con el servidor de autenticación.');
    } finally {
      setIsLoggingIn(false);
    }
  };

  const isAuthenticated = Boolean(user);

  return (
    <div className="min-h-screen bg-white font-sans flex flex-col justify-between selection:bg-blue-100 selection:text-blue-900 transition-colors duration-300">
      
      {/* 1. Header / Top Navigation Bar */}
      <header className="sticky top-0 z-50 bg-white/95 backdrop-blur-md border-b border-slate-100 px-6 md:px-12 py-4 flex items-center justify-between">
        <div className="flex items-center">
          <img 
            src="https://lh3.googleusercontent.com/d/1UyHWGEVBQOuAgmt9cKMi4h02RVngjD11" 
            alt="Fundación Carlos Slim" 
            className="h-10 md:h-12 w-auto object-contain"
            referrerPolicy="no-referrer"
          />
          <div className="hidden sm:block border-l border-slate-200 h-8 mx-4" />
          <div className="hidden sm:flex flex-col text-left">
            <span className="text-sm font-bold text-slate-800 tracking-tight">Sistema Integral TI</span>
            <span className="text-[11px] text-slate-400 font-medium">Salud Inteligente & Gestión</span>
          </div>
        </div>
        
        {/* Navigation center-right links */}
        <nav className="hidden md:flex items-center gap-8">
          <button 
            onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
            className="text-sm font-semibold text-blue-600 hover:text-blue-700 transition-colors cursor-pointer relative py-1"
          >
            Inicio
            <span className="absolute bottom-0 left-0 w-full h-0.5 bg-blue-600 rounded-full" />
          </button>
          <button 
            onClick={() => setIsLoginModalOpen(true)}
            className="text-sm font-semibold text-slate-600 hover:text-blue-600 transition-colors cursor-pointer"
          >
            Equipos
          </button>
          <button 
            onClick={() => {
              const el = document.getElementById('funciones');
              if (el) {
                el.scrollIntoView({ behavior: 'smooth' });
              } else {
                setIsAboutModalOpen(true);
              }
            }}
            className="text-sm font-semibold text-slate-600 hover:text-blue-600 transition-colors cursor-pointer"
          >
            Funciones
          </button>
          <button 
            onClick={() => setIsAboutModalOpen(true)}
            className="text-sm font-semibold text-slate-600 hover:text-blue-600 transition-colors cursor-pointer"
          >
            Acerca de
          </button>
        </nav>

        {/* Action button far right */}
        <div className="flex items-center gap-2">
          <button 
            onClick={() => setIsLoginModalOpen(true)}
            className="rounded-full border border-slate-200 px-5 py-2 text-xs md:text-sm font-bold text-slate-700 hover:bg-slate-50 hover:border-blue-600 hover:text-blue-600 flex items-center gap-2 transition-all cursor-pointer shadow-sm"
          >
            <UserIcon size={15} className="text-slate-500" />
            <span>Iniciar Sesión</span>
          </button>
        </div>
      </header>

      {/* 2. Hero Content Section */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-6 md:px-12 py-10 md:py-16 grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-16 items-center">
        
        {/* Left Info Column */}
        <div className="lg:col-span-7 space-y-6 md:space-y-8 text-left">
          
          {/* Active Tag */}
          <div className="inline-flex items-center gap-2 rounded-full bg-blue-50 px-4 py-1.5 text-xs font-semibold text-blue-700 border border-blue-100/30">
            <span className="h-2 w-2 rounded-full bg-blue-600 animate-pulse"></span>
            <span>Plataforma de Salud Inteligente y TI</span>
          </div>

          {/* Majestic Title */}
          <h1 className="text-4xl md:text-5xl lg:text-[54px] font-extrabold tracking-tight text-slate-900 leading-[1.15]">
            Gestión inteligente <br />
            <span className="text-blue-600">de equipos y salud</span>
          </h1>

          {/* Subtitle Description */}
          <p className="text-sm md:text-base text-slate-500 leading-relaxed max-w-xl">
            Administra, monitorea y controla todos los dispositivos tecnológicos con autenticación institucional integrada de Salud Inteligente.
          </p>

          {/* Mini Features grid in row */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 pt-2 border-t border-slate-100">
            
            <div className="flex flex-col gap-2">
              <div className="h-9 w-9 bg-blue-50 text-blue-600 rounded-lg flex items-center justify-center shrink-0">
                <Laptop size={18} />
              </div>
              <div>
                <h4 className="text-xs font-bold text-slate-800 font-sans leading-none">Control centralizado</h4>
                <p className="text-[11px] text-slate-400 mt-1.5 leading-snug">Toda la información de tus equipos en un solo sistema.</p>
              </div>
            </div>

            <div className="flex flex-col gap-2">
              <div className="h-9 w-9 bg-blue-50 text-blue-600 rounded-lg flex items-center justify-center shrink-0">
                <Shield size={18} />
              </div>
              <div>
                <h4 className="text-xs font-bold text-slate-800 font-sans leading-none">Seguridad institucional</h4>
                <p className="text-[11px] text-slate-400 mt-1.5 leading-snug">Autenticación unificada de Salud Inteligente.</p>
              </div>
            </div>

            <div className="flex flex-col gap-2">
              <div className="h-9 w-9 bg-blue-50 text-blue-600 rounded-lg flex items-center justify-center shrink-0">
                <TrendingUp size={18} />
              </div>
              <div>
                <h4 className="text-xs font-bold text-slate-800 font-sans leading-none">Información al instante</h4>
                <p className="text-[11px] text-slate-400 mt-1.5 leading-snug">Reportes y consultas en tiempo real.</p>
              </div>
            </div>

          </div>

          {/* Core Call to action button */}
          <div className="pt-4">
            <button
              onClick={() => setIsLoginModalOpen(true)}
              className="inline-flex items-center justify-center gap-2 rounded-full bg-[#0a1b3a] hover:bg-[#122e5a] text-white px-8 py-3.5 font-bold text-sm tracking-wide transition-all duration-200 shadow-lg shadow-blue-950/15 cursor-pointer active:scale-[0.98]"
            >
              <span>Acceder con Salud Inteligente</span>
              <ArrowRight size={16} />
            </button>
          </div>

        </div>

        {/* Right Column: Salud Inteligente Login Card Preview */}
        <div className="lg:col-span-5 relative flex items-center justify-center pt-4 lg:pt-0">
          <div className="w-full max-w-md">
            <LoginCard
              isAuthenticated={isAuthenticated}
              userName={userData?.nombreCompleto || 'Usuario'}
              userEmail={userData?.correo || loginEmail}
              authError={authError}
              onLogin={handleLogin}
              onEnterViewer={() => navigate('/dashboard')}
              loginEmail={loginEmail}
              setLoginEmail={setLoginEmail}
              loginPassword={loginPassword}
              setLoginPassword={setLoginPassword}
              isLoggingIn={isLoggingIn}
            />
          </div>
        </div>

      </main>

      {/* 3. Bottom Features Block */}
      <section id="funciones" className="max-w-7xl w-full mx-auto px-6 md:px-12 py-8 scroll-mt-24">
        <div className="bg-gradient-to-r from-slate-50 to-blue-50/20 border border-slate-100/80 rounded-3xl p-8 md:p-10 text-left">
          
          <h2 className="text-lg md:text-xl font-bold text-slate-900 tracking-tight">
            Todo lo que necesitas en un solo lugar
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-6 mt-8">
            
            <div className="flex flex-col gap-3">
              <div className="h-10 w-10 bg-blue-50 text-blue-600 rounded-xl flex items-center justify-center shrink-0">
                <Laptop size={18} />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-800 leading-none">Inventario</h3>
                <p className="text-xs text-slate-400 mt-2 leading-relaxed">Registro completo de todos tus equipos.</p>
              </div>
            </div>

            <div className="flex flex-col gap-3">
              <div className="h-10 w-10 bg-blue-50 text-blue-600 rounded-xl flex items-center justify-center shrink-0">
                <UserIcon size={18} />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-800 leading-none">Asignaciones</h3>
                <p className="text-xs text-slate-400 mt-2 leading-relaxed">Controla usuarios y ubicaciones de equipos.</p>
              </div>
            </div>

            <div className="flex flex-col gap-3">
              <div className="h-10 w-10 bg-blue-50 text-blue-600 rounded-xl flex items-center justify-center shrink-0">
                <Wrench size={18} />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-800 leading-none">Mantenimiento</h3>
                <p className="text-xs text-slate-400 mt-2 leading-relaxed">Historial y seguimiento de servicios preventivos.</p>
              </div>
            </div>

            <div className="flex flex-col gap-3">
              <div className="h-10 w-10 bg-blue-50 text-blue-600 rounded-xl flex items-center justify-center shrink-0">
                <Shield size={18} />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-800 leading-none">Garantías</h3>
                <p className="text-xs text-slate-400 mt-2 leading-relaxed">Vigencias y coberturas siempre actualizadas.</p>
              </div>
            </div>

            <div className="flex flex-col gap-3">
              <div className="h-10 w-10 bg-blue-50 text-blue-600 rounded-xl flex items-center justify-center shrink-0">
                <BarChart2 size={18} />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-800 leading-none">Reportes</h3>
                <p className="text-xs text-slate-400 mt-2 leading-relaxed">Información clara para tomar mejores decisiones.</p>
              </div>
            </div>

          </div>

        </div>
      </section>

      {/* 4. Humble footer */}
      <footer className="border-t border-slate-100 bg-white py-6 px-6 md:px-12 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-400 font-medium">
        <p className="tracking-wide">© 2026 Fundación Carlos Slim & Salud Inteligente. Todos los derechos reservados.</p>
        <div className="flex items-center gap-6">
          <button onClick={() => setIsAboutModalOpen(true)} className="hover:text-slate-600 transition-colors cursor-pointer">Seguridad</button>
          <div className="h-3 w-px bg-slate-200" />
          <button onClick={() => setIsAboutModalOpen(true)} className="hover:text-slate-600 transition-colors cursor-pointer">Soporte Tecnológico</button>
        </div>
      </footer>

      {/* ======================================= */}
      {/* MODALS & OVERLAYS                      */}
      {/* ======================================= */}

      {/* A. LOGIN MODAL */}
      <AnimatePresence>
        {isLoginModalOpen && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm"
              onClick={() => setIsLoginModalOpen(false)}
            />
            
            <motion.div 
              initial={{ scale: 0.95, y: 15, opacity: 0 }}
              animate={{ scale: 1, y: 0, opacity: 1 }}
              exit={{ scale: 0.95, y: 15, opacity: 0 }}
              className="relative w-full max-w-md bg-transparent z-10"
            >
              <div className="absolute top-2 right-2 z-20">
                <button 
                  onClick={() => setIsLoginModalOpen(false)}
                  className="rounded-full p-2 bg-white/80 hover:bg-white text-slate-700 shadow-md transition-all cursor-pointer"
                >
                  <X size={16} />
                </button>
              </div>
              <LoginCard
                isAuthenticated={isAuthenticated}
                userName={userData?.nombreCompleto || 'Usuario'}
                userEmail={userData?.correo || loginEmail}
                authError={authError}
                onLogin={handleLogin}
                onEnterViewer={() => navigate('/dashboard')}
                loginEmail={loginEmail}
                setLoginEmail={setLoginEmail}
                loginPassword={loginPassword}
                setLoginPassword={setLoginPassword}
                isLoggingIn={isLoggingIn}
              />
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* B. ABOUT INFORMATION DIALOG MODAL */}
      <AnimatePresence>
        {isAboutModalOpen && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm"
              onClick={() => setIsAboutModalOpen(false)}
            />
            
            <motion.div 
              initial={{ scale: 0.95, y: 15, opacity: 0 }}
              animate={{ scale: 1, y: 0, opacity: 1 }}
              exit={{ scale: 0.95, y: 15, opacity: 0 }}
              className="relative w-full max-w-lg bg-white rounded-[2rem] shadow-2xl border border-slate-100 overflow-hidden flex flex-col z-10"
            >
              <div className="flex items-center justify-between px-8 py-6 border-b border-slate-100 bg-slate-50">
                <div className="flex items-center gap-3">
                  <div className="p-2 bg-blue-50 text-blue-600 rounded-xl">
                    <Info size={18} />
                  </div>
                  <div className="text-left">
                    <h3 className="text-lg font-black text-slate-900">Sobre Salud Inteligente & TI</h3>
                    <p className="text-xs text-slate-400 font-semibold">Fundación Carlos Slim</p>
                  </div>
                </div>
                <button 
                  onClick={() => setIsAboutModalOpen(false)}
                  className="rounded-full p-2 hover:bg-slate-150 text-slate-400 hover:text-slate-600 transition-colors cursor-pointer"
                >
                  <X size={16} />
                </button>
              </div>

              <div className="p-8 space-y-5 text-left text-xs md:text-sm text-slate-500 leading-relaxed font-semibold">
                <p>
                  Este sistema integral de gestión de activos tecnológicos cuenta con autenticación unificada de Salud Inteligente para administrar el ciclo de vida completo de cada dispositivo de cómputo.
                </p>
                
                <div className="rounded-2xl border border-blue-50 bg-blue-50/20 p-4 space-y-2 text-blue-900 text-xs">
                  <span className="font-bold uppercase tracking-wider text-[10px] text-blue-600 block mb-1">Módulos principales:</span>
                  <ul className="list-disc list-inside space-y-1.5 pl-1 font-semibold text-slate-600">
                    <li>Inventario permanente con estatus detallado e historial de cambios.</li>
                    <li>Notificación automática de mantenimiento preventivo y alertas predictivas.</li>
                    <li>Control minucioso de términos de garantía y pólizas de seguro vigentes.</li>
                    <li>Generación de reportes institucionales listos para exportaciones administrativas.</li>
                  </ul>
                </div>

                <p className="text-[11px] text-slate-400 font-medium">
                  Cualquier problema de acceso o requerimiento de soporte sobre dispositivos asignados debe ser reportado directamente con la Mesa de Control de Operaciones TI.
                </p>
              </div>

              <div className="px-8 py-5 border-t border-slate-100 bg-slate-50 flex justify-end">
                <button
                  onClick={() => setIsAboutModalOpen(false)}
                  className="px-5 py-2.5 rounded-xl bg-slate-200 hover:bg-slate-300 text-slate-700 font-bold text-xs transition-colors cursor-pointer"
                >
                  Entendido
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

    </div>
  );
}

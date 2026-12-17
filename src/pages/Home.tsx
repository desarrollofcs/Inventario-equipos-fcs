import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import {
  Monitor,
  Users,
  Wrench,
  Shield,
  BarChart3,
  ArrowRight,
  Loader2,
  Eye,
  EyeOff,
  Lock,
  Mail,
  ChevronRight,
  Cpu,
  ClipboardCheck,
  ShieldCheck,
  Zap,
} from 'lucide-react';

export default function Home() {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [activeTab, setActiveTab] = useState<'login' | 'preview'>('login');
  const { login } = useAuth();
  const navigate = useNavigate();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const ok = await login(username, password);
      if (ok) {
        navigate('/dashboard');
      } else {
        setError('Usuario o contraseña incorrectos');
      }
    } catch {
      setError('Error de conexión. Intenta de nuevo.');
    } finally {
      setSubmitting(false);
    }
  };

  const features = [
    { icon: Cpu, title: 'Control centralizado', desc: 'Toda la información de tus equipos en un solo sistema.' },
    { icon: ShieldCheck, title: 'Seguridad institucional', desc: 'Autenticación unificada de Salud Inteligente.' },
    { icon: Zap, title: 'Información al instante', desc: 'Reportes y consultas en tiempo real.' },
  ];

  const services = [
    { icon: Monitor, title: 'Inventario', desc: 'Registro completo de todos tus equipos.' },
    { icon: Users, title: 'Asignaciones', desc: 'Controla usuarios y ubicaciones de equipos.' },
    { icon: Wrench, title: 'Mantenimiento', desc: 'Historial y seguimiento de servicios preventivos.' },
    { icon: Shield, title: 'Garantías', desc: 'Vigencias y coberturas siempre actualizadas.' },
    { icon: BarChart3, title: 'Reportes', desc: 'Información clara para tomar mejores decisiones.' },
  ];

  return (
    <div className="min-h-screen bg-[#f8f9fc] overflow-x-hidden">
      <style>{`
        @keyframes fadeInUp {
          from { opacity: 0; transform: translateY(30px); }
          to { opacity: 1; transform: translateY(0); }
        }
        @keyframes fadeInRight {
          from { opacity: 0; transform: translateX(30px); }
          to { opacity: 1; transform: translateX(0); }
        }
        @keyframes float {
          0%, 100% { transform: translateY(0); }
          50% { transform: translateY(-8px); }
        }
        @keyframes shimmer {
          0% { background-position: -200% 0; }
          100% { background-position: 200% 0; }
        }
        @keyframes pulse-dot {
          0%, 100% { opacity: 1; }
          50% { opacity: 0.5; }
        }
        .animate-fade-in-up { animation: fadeInUp 0.8s ease-out both; }
        .animate-fade-in-up-delay { animation: fadeInUp 0.8s ease-out 0.2s both; }
        .animate-fade-in-up-delay-2 { animation: fadeInUp 0.8s ease-out 0.4s both; }
        .animate-fade-in-right { animation: fadeInRight 0.8s ease-out 0.3s both; }
        .animate-float { animation: float 4s ease-in-out infinite; }
        .glass-card {
          background: rgba(255, 255, 255, 0.85);
          backdrop-filter: blur(20px);
          -webkit-backdrop-filter: blur(20px);
          border: 1px solid rgba(255, 255, 255, 0.5);
        }
        .glass-card-dark {
          background: rgba(15, 23, 42, 0.75);
          backdrop-filter: blur(20px);
          -webkit-backdrop-filter: blur(20px);
          border: 1px solid rgba(255, 255, 255, 0.1);
        }
        .gradient-text {
          background: linear-gradient(135deg, #1e3a5f 0%, #0ea5e9 100%);
          -webkit-background-clip: text;
          -webkit-text-fill-color: transparent;
          background-clip: text;
        }
        .hero-bg {
          position: relative;
          overflow: hidden;
        }
        .hero-bg::before {
          content: '';
          position: absolute;
          inset: 0;
          background: url('/office-banner.webp') center/cover no-repeat;
          opacity: 0.08;
          z-index: 0;
        }
        .hero-bg::after {
          content: '';
          position: absolute;
          inset: 0;
          background: linear-gradient(135deg, rgba(248,249,252,0.97) 0%, rgba(240,245,255,0.92) 50%, rgba(224,237,255,0.85) 100%);
          z-index: 1;
        }
        .service-card {
          transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
        }
        .service-card:hover {
          transform: translateY(-4px);
          box-shadow: 0 20px 40px -12px rgba(0, 0, 0, 0.1);
        }
        .login-card {
          box-shadow: 0 25px 60px -12px rgba(0, 0, 0, 0.12), 0 0 0 1px rgba(0, 0, 0, 0.03);
        }
        .btn-primary {
          background: linear-gradient(135deg, #0f2b4a 0%, #1a4971 100%);
          transition: all 0.3s ease;
        }
        .btn-primary:hover {
          background: linear-gradient(135deg, #1a4971 0%, #2563ab 100%);
          box-shadow: 0 8px 25px -5px rgba(15, 43, 74, 0.4);
          transform: translateY(-1px);
        }
        .input-field {
          transition: all 0.2s ease;
        }
        .input-field:focus-within {
          border-color: #0f2b4a;
          box-shadow: 0 0 0 3px rgba(15, 43, 74, 0.08);
        }
        .dot-pulse {
          animation: pulse-dot 2s ease-in-out infinite;
        }
        @media (prefers-reduced-motion: reduce) {
          .animate-fade-in-up, .animate-fade-in-up-delay, .animate-fade-in-up-delay-2, .animate-fade-in-right { animation: none; opacity: 1; }
          .animate-float { animation: none; }
          .dot-pulse { animation: none; }
        }
      `}</style>

      {/* Header */}
      <header className="sticky top-0 z-50 glass-card border-b border-gray-200/50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between h-16">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 bg-gradient-to-br from-[#0f2b4a] to-[#1a4971] rounded-lg flex items-center justify-center">
                <Monitor size={18} className="text-white" />
              </div>
              <div>
                <h1 className="text-sm font-bold text-gray-900 leading-tight">Sistema Integral TI</h1>
                <p className="text-[11px] text-gray-500 leading-tight">Salud Inteligente & Gestión</p>
              </div>
            </div>
            <nav className="hidden md:flex items-center gap-1">
              {['Inicio', 'Equipos', 'Funciones', 'Acerca de'].map((item, i) => (
                <button
                  key={item}
                  className={`px-4 py-2 text-sm font-medium rounded-lg transition-colors ${
                    i === 0 ? 'text-[#0f2b4a] bg-blue-50/60' : 'text-gray-600 hover:text-gray-900 hover:bg-gray-50'
                  }`}
                >
                  {item}
                </button>
              ))}
            </nav>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="hero-bg min-h-[calc(100vh-64px)] flex items-center relative">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 lg:py-20 w-full relative z-10">
          <div className="grid lg:grid-cols-2 gap-12 lg:gap-16 items-center">
            {/* Left Content */}
            <div>
              <div className="animate-fade-in-up">
                <span className="inline-flex items-center gap-2 px-4 py-1.5 bg-blue-50 border border-blue-100 rounded-full text-sm text-[#0f2b4a] font-medium mb-6">
                  <span className="w-2 h-2 bg-emerald-400 rounded-full dot-pulse" />
                  Plataforma de Salud Inteligente y TI
                </span>
              </div>

              <h2 className="animate-fade-in-up-delay text-4xl sm:text-5xl lg:text-[3.5rem] font-extrabold leading-[1.1] tracking-tight mb-6">
                <span className="text-gray-900">Gestión inteligente</span>
                <br />
                <span className="gradient-text">de equipos y salud</span>
              </h2>

              <p className="animate-fade-in-up-delay-2 text-lg text-gray-500 max-w-lg mb-10 leading-relaxed">
                Administra, monitorea y controla todos los dispositivos tecnológicos con autenticación institucional integrada de Salud Inteligente.
              </p>

              {/* Feature Cards */}
              <div className="animate-fade-in-up-delay-2 grid grid-cols-1 sm:grid-cols-3 gap-4 mb-10">
                {features.map((f) => (
                  <div key={f.title} className="group p-4 rounded-xl bg-white/70 border border-gray-100 hover:bg-white hover:shadow-md transition-all duration-300">
                    <div className="w-10 h-10 rounded-lg bg-blue-50 flex items-center justify-center mb-3 group-hover:bg-[#0f2b4a] group-hover:text-white transition-colors duration-300">
                      <f.icon size={20} className="text-[#0f2b4a] group-hover:text-white transition-colors duration-300" />
                    </div>
                    <h3 className="font-semibold text-gray-900 text-sm mb-1">{f.title}</h3>
                    <p className="text-xs text-gray-500 leading-relaxed">{f.desc}</p>
                  </div>
                ))}
              </div>

              <button
                onClick={() => document.getElementById('login-form')?.querySelector('input')?.focus()}
                className="animate-fade-in-up-delay-2 btn-primary text-white px-8 py-3.5 rounded-xl font-semibold text-sm flex items-center gap-2 group"
              >
                Acceder con Salud Inteligente
                <ArrowRight size={16} className="group-hover:translate-x-1 transition-transform" />
              </button>
            </div>

            {/* Login Card */}
            <div className="animate-fade-in-right animate-float">
              <div id="login-form" className="login-card bg-white rounded-2xl overflow-hidden max-w-md mx-auto lg:ml-auto">
                {/* Card Header */}
                <div className="px-6 pt-5 pb-3">
                  <div className="flex items-center justify-between mb-4">
                    <div className="flex items-center gap-2">
                      <div className="w-3 h-3 rounded-full bg-gray-200" />
                      <div className="w-3 h-3 rounded-full bg-gray-200" />
                      <div className="w-3 h-3 rounded-full bg-gray-200" />
                    </div>
                    <span className="flex items-center gap-1.5 text-xs text-emerald-600 font-medium">
                      <span className="w-2 h-2 bg-emerald-400 rounded-full dot-pulse" />
                      En línea
                    </span>
                  </div>

                  {/* Tabs */}
                  <div className="flex bg-gray-100 rounded-xl p-1 mb-1">
                    <button
                      onClick={() => setActiveTab('login')}
                      className={`flex-1 flex items-center justify-center gap-2 py-2.5 rounded-lg text-sm font-medium transition-all ${
                        activeTab === 'login' ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500 hover:text-gray-700'
                      }`}
                    >
                      <Lock size={14} />
                      Iniciar Sesión
                    </button>
                    <button
                      onClick={() => setActiveTab('preview')}
                      className={`flex-1 flex items-center justify-center gap-2 py-2.5 rounded-lg text-sm font-medium transition-all ${
                        activeTab === 'preview' ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500 hover:text-gray-700'
                      }`}
                    >
                      <Eye size={14} />
                      Vista Previa
                    </button>
                  </div>
                </div>

                {/* Login Form */}
                {activeTab === 'login' ? (
                  <div className="px-6 pb-6">
                    <div className="mb-5">
                      <h3 className="text-lg font-bold text-gray-900">Salud Inteligente</h3>
                      <p className="text-sm text-gray-500">Ingresa con tus credenciales institucionales para acceder a los servicios.</p>

                    </div>

                    <form onSubmit={handleSubmit} className="space-y-4">
                      {error && (
                        <div className="bg-red-50 border border-red-100 text-red-600 px-4 py-2.5 rounded-xl text-sm font-medium">
                          {error}
                        </div>
                      )}
                      <div>
                        <label className="block text-sm font-semibold text-gray-700 mb-1.5">Correo Electrónico</label>
                        <div className="input-field flex items-center gap-3 border border-gray-200 rounded-xl px-4 py-3 bg-[#fefce8]/40">
                          <Mail size={18} className="text-gray-400 shrink-0" />
                          <input
                            type="text"
                            value={username}
                            onChange={e => setUsername(e.target.value)}
                            placeholder="tu.usuario@fundacioncarlosslim.org"
                            className="w-full bg-transparent outline-none text-sm text-gray-900 placeholder:text-gray-400"
                            required
                            disabled={submitting}
                          />
                        </div>
                      </div>
                      <div>
                        <label className="block text-sm font-semibold text-gray-700 mb-1.5">Contraseña</label>
                        <div className="input-field flex items-center gap-3 border border-gray-200 rounded-xl px-4 py-3 bg-[#fefce8]/40">
                          <Lock size={18} className="text-gray-400 shrink-0" />
                          <input
                            type={showPassword ? 'text' : 'password'}
                            value={password}
                            onChange={e => setPassword(e.target.value)}
                            placeholder="••••••••"
                            className="w-full bg-transparent outline-none text-sm text-gray-900 placeholder:text-gray-400"
                            required
                            disabled={submitting}
                          />
                          <button
                            type="button"
                            onClick={() => setShowPassword(!showPassword)}
                            className="text-gray-400 hover:text-gray-600 transition-colors shrink-0"
                          >
                            {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                          </button>
                        </div>
                      </div>
                      <button
                        type="submit"
                        disabled={submitting}
                        className="w-full btn-primary text-white py-3.5 rounded-xl font-semibold text-sm flex items-center justify-center gap-2 disabled:opacity-50"
                      >
                        {submitting && <Loader2 size={16} className="animate-spin" />}
                        {submitting ? 'Ingresando...' : 'Iniciar Sesión'}
                        {!submitting && <ArrowRight size={16} />}
                      </button>
                    </form>

                    <p className="text-center text-xs text-gray-400 mt-4">
                      ¿Olvidaste tu contraseña?{' '}
                      <span className="text-[#0f2b4a] font-medium cursor-pointer hover:underline">
                        Recupérala en Salud Inteligente
                      </span>
                    </p>
                  </div>
                ) : (
                  <div className="px-6 pb-6">
                    <div className="text-center py-8">
                      <div className="w-16 h-16 bg-blue-50 rounded-2xl flex items-center justify-center mx-auto mb-4">
                        <Eye size={28} className="text-[#0f2b4a]" />
                      </div>
                      <h3 className="text-lg font-bold text-gray-900 mb-2">Vista Previa</h3>
                      <p className="text-sm text-gray-500 mb-6">Explora las funciones del sistema sin necesidad de iniciar sesión.</p>
                      <button className="btn-primary text-white px-6 py-3 rounded-xl font-semibold text-sm flex items-center justify-center gap-2 mx-auto">
                        Explorar sistema
                        <ChevronRight size={16} />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Services Section */}
      <section className="py-20 bg-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center mb-12">
            <h3 className="text-2xl sm:text-3xl font-extrabold text-gray-900 mb-3">
              Todo lo que necesitas en un solo lugar
            </h3>
            <p className="text-gray-500 max-w-xl mx-auto">
              Herramientas completas para la gestión de tu infraestructura tecnológica.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-5">
            {services.map((s) => (
              <div key={s.title} className="service-card bg-[#f8f9fc] rounded-2xl p-6 text-center border border-gray-100 cursor-pointer">
                <div className="w-14 h-14 bg-white rounded-xl flex items-center justify-center mx-auto mb-4 shadow-sm border border-gray-100">
                  <s.icon size={24} className="text-[#0f2b4a]" />
                </div>
                <h4 className="font-bold text-gray-900 mb-1.5">{s.title}</h4>
                <p className="text-xs text-gray-500 leading-relaxed">{s.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="bg-[#0f2b4a] text-white py-10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col md:flex-row items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 bg-white/10 rounded-lg flex items-center justify-center">
                <Monitor size={18} className="text-white" />
              </div>
              <div>
                <p className="font-bold text-sm">Sistema Integral TI</p>
                <p className="text-[11px] text-white/50">Fundación Carlos Slim</p>
              </div>
            </div>
            <p className="text-xs text-white/40">
              {new Date().getFullYear()} Todos los derechos reservados.
            </p>
          </div>
        </div>
      </footer>
    </div>
  );
}

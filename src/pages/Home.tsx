import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { X, KeyRound, UserCheck, ShieldCheck, LifeBuoy } from 'lucide-react';
import { motion, AnimatePresence, useReducedMotion } from 'motion/react';
import { useAuth } from '../context/AuthContext';
import { LoginCard } from '../components/LoginCard';
import { MosaicoModulos } from '../components/home/MosaicoModulos';
import fotoEscritorio from '../assets/images/office_workspace_clean_1781111226901.png';

const GARANTIAS_ACCESO = [
  { icono: KeyRound, texto: 'Entras con tu cuenta de Salud Inteligente' },
  { icono: UserCheck, texto: 'Un administrador de TI activa tu cuenta' },
  { icono: ShieldCheck, texto: 'Ves sólo lo que permite tu rol' },
];

const PASOS = [
  {
    titulo: 'Escribe tu correo y contraseña',
    texto: 'Son los mismos de tu cuenta de Salud Inteligente. No necesitas una cuenta nueva.',
  },
  {
    titulo: 'Espera la activación',
    texto: 'La primera vez, tu cuenta queda pendiente hasta que un administrador de TI la active y te asigne un rol.',
  },
  {
    titulo: 'Consulta el inventario',
    texto: 'Verás los módulos que permite tu rol: consulta, soporte de TI o administración.',
  },
];

export default function Home() {
  const [isHelpOpen, setIsHelpOpen] = useState(false);
  const navigate = useNavigate();
  const reduceMotion = useReducedMotion();
  const { user, userData, signIn } = useAuth();

  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authInfo, setAuthInfo] = useState<string | null>(null);

  const runAuthStep = async (step: () => Promise<void>) => {
    setAuthError(null);
    setAuthInfo(null);
    setIsLoggingIn(true);
    try {
      await step();
    } catch (err: any) {
      setAuthError(err?.message || 'Error al conectar con el servidor de autenticación.');
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleLogin = (e: React.FormEvent) => {
    e.preventDefault();
    return runAuthStep(async () => {
      await signIn(loginEmail, loginPassword);
      setLoginPassword('');
      navigate('/dashboard');
    });
  };

  const isAuthenticated = Boolean(user);

  // Lleva al formulario y deja el cursor en el primer campo disponible
  const irAlFormulario = () => {
    if (isAuthenticated) {
      navigate('/dashboard');
      return;
    }
    document.getElementById('acceso')?.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'center' });
    const campo = document.getElementById('login-email') as HTMLInputElement | null;
    window.setTimeout(() => campo?.focus({ preventScroll: true }), reduceMotion ? 0 : 350);
  };

  return (
    <div className="min-h-screen flex flex-col bg-white text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      {/* Encabezado sobre la portada */}
      <header className="absolute inset-x-0 top-0 z-40">
        <div className="mx-auto flex h-20 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <a href="/" className="flex min-w-0 items-center gap-3" aria-label="Inventario de TI, Fundación Carlos Slim">
            <img
              src="https://lh3.googleusercontent.com/d/1UyHWGEVBQOuAgmt9cKMi4h02RVngjD11"
              alt="Fundación Carlos Slim"
              className="h-9 w-auto object-contain"
              referrerPolicy="no-referrer"
            />
            <span className="hidden h-6 w-px bg-white/25 sm:block" />
            <span className="hidden text-[15px] font-semibold tracking-tight text-white sm:block">Inventario de TI</span>
          </a>

          <nav className="flex items-center gap-1 sm:gap-2" aria-label="Principal">
            <a href="#incluye" className="hidden rounded-lg px-3 py-2 text-[14px] font-medium text-white/80 hover:text-white md:inline-flex">
              Qué incluye
            </a>
            <a href="#como-entrar" className="hidden rounded-lg px-3 py-2 text-[14px] font-medium text-white/80 hover:text-white md:inline-flex">
              Cómo entrar
            </a>
            <button
              type="button"
              onClick={() => setIsHelpOpen(true)}
              className="rounded-lg px-3 py-2 text-[14px] font-medium text-white/80 hover:text-white"
            >
              Ayuda
            </button>
            <button
              type="button"
              onClick={irAlFormulario}
              className="ml-1 whitespace-nowrap rounded-lg bg-white px-3.5 py-2 text-[14px] font-semibold text-[#0B2B5C] transition-colors hover:bg-blue-50"
            >
              {isAuthenticated ? 'Ir al inventario' : 'Iniciar sesión'}
            </button>
          </nav>
        </div>
      </header>

      <main className="flex-1">
        {/* Portada */}
        <section className="relative isolate overflow-hidden bg-[#0B2B5C] text-white">
          {/* Foto del escritorio, fundida en el azul marino */}
          <img
            src={fotoEscritorio}
            alt=""
            aria-hidden="true"
            className="absolute inset-y-0 right-0 -z-20 h-full w-full object-cover object-center opacity-40 lg:w-[62%] lg:opacity-100"
          />
          <div className="absolute inset-0 -z-10 bg-gradient-to-r from-[#0B2B5C] via-[#0B2B5C]/95 to-[#0B2B5C]/70 lg:via-[#0B2B5C]/85 lg:to-[#0B2B5C]/25" />
          <div className="absolute inset-x-0 bottom-0 -z-10 h-40 bg-gradient-to-t from-[#071D40] to-transparent" />

          <div className="mx-auto grid max-w-7xl items-center gap-12 px-4 pb-16 pt-28 sm:px-6 sm:pb-20 sm:pt-32 lg:grid-cols-[minmax(0,1fr)_26rem] lg:gap-16 lg:px-8 lg:pb-28 lg:pt-36">
            <div>
              <h1 className="max-w-[13ch] text-[2.6rem] font-semibold leading-[1.04] tracking-[-0.03em] sm:text-[3.5rem] lg:text-[4.25rem]">
                Cada equipo de la Fundación, bajo control
              </h1>
              <p className="mt-6 max-w-[50ch] text-[17px] leading-relaxed text-blue-100/90 sm:text-[18px]">
                Consulta a quién está asignado cada equipo, cuándo vence su garantía y si tiene póliza y antivirus,
                todo desde un solo lugar.
              </p>

              <div className="mt-8 flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={irAlFormulario}
                  className="rounded-xl bg-white px-6 py-3 text-[15px] font-semibold text-[#0B2B5C] shadow-[0_10px_30px_-10px_rgba(0,0,0,0.5)] transition-colors hover:bg-blue-50"
                >
                  {isAuthenticated ? 'Ir al inventario' : 'Iniciar sesión'}
                </button>
                <a
                  href="#incluye"
                  className="rounded-xl border border-white/30 px-6 py-3 text-[15px] font-semibold text-white transition-colors hover:bg-white/10"
                >
                  Ver qué incluye
                </a>
              </div>

              <ul className="mt-12 grid gap-4 border-t border-white/15 pt-8 sm:grid-cols-3">
                {GARANTIAS_ACCESO.map(({ icono: Icono, texto }) => (
                  <li key={texto} className="flex items-start gap-3 text-[14px] leading-snug text-blue-50/90">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white/10 ring-1 ring-white/15">
                      <Icono size={17} strokeWidth={1.75} />
                    </span>
                    <span className="pt-1">{texto}</span>
                  </li>
                ))}
              </ul>
            </div>

            <motion.div
              id="acceso"
              className="scroll-mt-24"
              initial={reduceMotion ? false : { opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, ease: [0.2, 0.8, 0.2, 1], delay: 0.1 }}
            >
              <div className="shadow-[0_40px_80px_-30px_rgba(0,0,0,0.6)] rounded-2xl">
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
                  authInfo={authInfo}
                />
              </div>
            </motion.div>
          </div>
        </section>

        {/* Qué incluye */}
        <section id="incluye" className="scroll-mt-8 bg-[#F4F7FB] dark:bg-slate-950">
          <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 sm:py-24 lg:px-8">
            <div className="max-w-2xl">
              <h2 className="text-3xl font-semibold tracking-[-0.02em] text-slate-900 dark:text-white sm:text-[2.5rem] sm:leading-[1.1]">
                Lo que puedes consultar
              </h2>
              <p className="mt-4 text-[17px] leading-relaxed text-slate-600 dark:text-slate-400">
                Ocho módulos conectados alrededor de cada equipo. Lo que veas depende de tu rol: consulta, soporte de TI
                o administración.
              </p>
            </div>
            <div className="mt-12">
              <MosaicoModulos />
            </div>
          </div>
        </section>

        {/* Cómo entrar */}
        <section id="como-entrar" className="scroll-mt-8 bg-white dark:bg-slate-900/40">
          <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 sm:py-24 lg:px-8">
            <h2 className="text-3xl font-semibold tracking-[-0.02em] text-slate-900 dark:text-white sm:text-[2.5rem] sm:leading-[1.1]">
              Cómo entrar
            </h2>
            <ol className="relative mt-12 grid gap-10 md:grid-cols-3 md:gap-8">
              {/* Línea que une los pasos */}
              <span aria-hidden="true" className="absolute left-6 right-6 top-6 hidden h-px bg-gradient-to-r from-[#0B2B5C] via-blue-400 to-blue-200 md:block dark:from-blue-500 dark:to-slate-700" />
              {PASOS.map((paso, i) => (
                <li key={paso.titulo} className="relative">
                  <span className="relative flex h-12 w-12 items-center justify-center rounded-full bg-[#0B2B5C] text-[17px] font-semibold text-white ring-8 ring-white dark:bg-blue-600 dark:ring-slate-950">
                    {i + 1}
                  </span>
                  <h3 className="mt-5 text-[18px] font-semibold tracking-tight text-slate-900 dark:text-white">{paso.titulo}</h3>
                  <p className="mt-2 max-w-[38ch] text-[15px] leading-relaxed text-slate-600 dark:text-slate-400">{paso.texto}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* Ayuda */}
        <section className="bg-white pb-16 sm:pb-24 dark:bg-slate-900/40">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col items-start gap-6 overflow-hidden rounded-3xl bg-gradient-to-br from-[#0B2B5C] to-[#123c7a] px-6 py-10 text-white sm:px-10 md:flex-row md:items-center md:justify-between">
            <div className="flex items-start gap-4">
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-white/10 ring-1 ring-white/20">
                <LifeBuoy size={22} strokeWidth={1.75} />
              </span>
              <div>
                <h2 className="text-[22px] font-semibold tracking-tight">¿Problemas para entrar?</h2>
                <p className="mt-1 max-w-[52ch] text-[15px] leading-relaxed text-blue-100/90">
                  Contraseña olvidada o cuenta pendiente de activar: aquí te decimos qué hacer.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setIsHelpOpen(true)}
              className="shrink-0 rounded-xl bg-white px-6 py-3 text-[15px] font-semibold text-[#0B2B5C] transition-colors hover:bg-blue-50"
            >
              Ver ayuda
            </button>
          </div>
          </div>
        </section>
      </main>

      {/* Pie */}
      <footer className="bg-[#071D40] text-blue-100/80">
        <div className="mx-auto flex max-w-7xl flex-col gap-4 px-4 py-8 text-[13px] sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <img
              src="https://lh3.googleusercontent.com/d/1UyHWGEVBQOuAgmt9cKMi4h02RVngjD11"
              alt="Fundación Carlos Slim"
              className="h-7 w-auto object-contain opacity-90"
              referrerPolicy="no-referrer"
            />
            <span className="h-5 w-px bg-white/20" />
            <span>Área de Tecnología de la Información</span>
          </div>
          <p>© {new Date().getFullYear()} Fundación Carlos Slim</p>
        </div>
      </footer>

      {/* Ventana de ayuda */}
      <AnimatePresence>
        {isHelpOpen && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby="ayuda-titulo">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0 bg-slate-950/50 backdrop-blur-[2px]"
              onClick={() => setIsHelpOpen(false)}
            />
            <motion.div
              initial={reduceMotion ? false : { opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 8 }}
              transition={{ duration: 0.18 }}
              className="relative z-10 w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 text-left shadow-2xl dark:border-slate-800 dark:bg-slate-900 sm:p-7"
            >
              <button
                type="button"
                onClick={() => setIsHelpOpen(false)}
                aria-label="Cerrar"
                className="absolute right-3 top-3 rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-white"
              >
                <X size={16} />
              </button>
              <h2 id="ayuda-titulo" className="text-lg font-semibold tracking-tight text-slate-900 dark:text-white">
                Ayuda con el acceso
              </h2>
              <dl className="mt-5 space-y-4 text-[14px] leading-relaxed">
                <div>
                  <dt className="font-medium text-slate-900 dark:text-white">No recuerdo mi contraseña</dt>
                  <dd className="mt-0.5 text-slate-500 dark:text-slate-400">
                    Es la de tu cuenta de Salud Inteligente. Recupérala en{' '}
                    <a href="https://saludinteligente.mx/" target="_blank" rel="noopener noreferrer" className="font-medium text-blue-700 underline underline-offset-4 dark:text-blue-400">
                      saludinteligente.mx
                    </a>
                    .
                  </dd>
                </div>
                <div>
                  <dt className="font-medium text-slate-900 dark:text-white">Mi cuenta dice “pendiente”</dt>
                  <dd className="mt-0.5 text-slate-500 dark:text-slate-400">
                    Un administrador del área de TI debe activarla y asignarte un rol.
                  </dd>
                </div>
              </dl>
              <button
                type="button"
                onClick={() => setIsHelpOpen(false)}
                className="mt-6 w-full rounded-lg border border-slate-200 px-4 py-2.5 text-[14px] font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                Entendido
              </button>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}

import React, { useState } from 'react';
import { Mail, Lock, Eye, EyeOff, ArrowRight, AlertCircle, CheckCircle2, Key, Search, ShieldCheck, Info } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

interface LoginCardProps {
  onEnterViewer?: () => void;
}

export const LoginCard: React.FC<LoginCardProps> = ({ onEnterViewer }) => {
  const {
    user,
    userData,
    stage,
    pendingEmail,
    authError,
    login,
    sendTwoFactorCode,
    verifyTwoFactorCode,
    requestPasswordReset,
    logout
  } = useAuth();

  const isAuthenticated = Boolean(user);
  const userName = userData?.nombreCompleto || 'Usuario';
  const userEmail = userData?.correo || user?.email || '';

  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [activeTab, setActiveTab] = useState<'login' | 'preview'>(isAuthenticated ? 'preview' : 'login');

  const errorToShow = localError || authError;
  const isLoggingIn = busy || stage === 'loading';

  const run = async (action: () => Promise<void | string>) => {
    setBusy(true);
    setLocalError(null);
    setNotice(null);
    try {
      const result = await action();
      if (typeof result === 'string') setNotice(result);
    } catch (err: any) {
      setLocalError(err?.message || 'Ocurrió un error. Intenta de nuevo.');
    } finally {
      setBusy(false);
    }
  };

  const onLogin = (e: React.FormEvent) => {
    e.preventDefault();
    run(() => login(loginEmail, loginPassword));
  };

  const onVerify = (e: React.FormEvent) => {
    e.preventDefault();
    run(async () => {
      await verifyTwoFactorCode(code);
      setCode('');
      setLoginPassword('');
    });
  };

  const onResend = () => run(async () => {
    await sendTwoFactorCode(true);
    return 'Te enviamos un código nuevo.';
  });

  const onReset = () => run(() => requestPasswordReset(loginEmail));

  const onUseOtherAccount = () => run(async () => {
    setCode('');
    await logout();
  });

  const messages = (
    <>
      {errorToShow && (
        <div role="alert" className="bg-red-50 text-red-700 text-xs p-3 rounded-xl border border-red-200 flex items-start gap-2.5">
          <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
          <span className="font-semibold leading-tight">{errorToShow}</span>
        </div>
      )}
      {notice && (
        <div role="status" className="bg-blue-50 text-blue-800 text-xs p-3 rounded-xl border border-blue-200 flex items-start gap-2.5">
          <Info className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
          <span className="font-semibold leading-tight">{notice}</span>
        </div>
      )}
    </>
  );

  return (
    <div className="relative mx-auto max-w-lg lg:max-w-none">
      {/* Halo decorativo de fondo */}
      <div className="absolute -inset-1.5 bg-gradient-to-tr from-blue-600/15 via-purple-500/10 to-transparent rounded-3xl blur-xl -z-10" />

      <div className="bg-white rounded-3xl border border-slate-200 shadow-xl overflow-hidden text-left">
        {/* Encabezado de la tarjeta */}
        <div className="px-6 py-4 bg-slate-50 flex items-center justify-between border-b border-slate-200">
          <div className="flex items-center gap-2.5">
            <span className="text-base font-bold tracking-tight text-slate-900">
            </span>
            <span className="text-[11px] font-mono font-bold px-2 py-0.5 bg-white text-slate-700 border border-slate-200 rounded-full shadow-2xs">
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 inline-block animate-pulse" />
            <span className="text-[11px] text-slate-500 font-semibold">En línea</span>
          </div>
        </div>

        {/* Pestañas de Navegación */}
        <div className="flex border-b border-slate-200 bg-slate-100 p-1.5 gap-1.5">
          <button
            type="button"
            onClick={() => setActiveTab("login")}
            className={`flex-1 py-2 px-3 text-xs sm:text-sm rounded-xl transition-all flex items-center justify-center gap-2 ${
              activeTab === "login"
                ? "bg-white text-slate-900 font-extrabold shadow-xs border border-slate-200"
                : "text-slate-500 hover:text-slate-900 hover:bg-white/60 font-semibold"
            }`}
          >
            <Key className="w-3.5 h-3.5 text-blue-600" />
            <span>{isAuthenticated ? "Mi Sesión Activa" : "Iniciar Sesión"}</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("preview")}
            className={`flex-1 py-2 px-3 text-xs sm:text-sm rounded-xl transition-all flex items-center justify-center gap-2 ${
              activeTab === "preview"
                ? "bg-white text-slate-900 font-extrabold shadow-xs border border-slate-200"
                : "text-slate-500 hover:text-slate-900 hover:bg-white/60 font-semibold"
            }`}
          >
            <Search className="w-3.5 h-3.5 text-slate-400" />
            <span>Vista Previa</span>
          </button>
        </div>

        {/* Contenido de la Pestaña Login */}
        {activeTab === "login" && (
          <div className="p-6 sm:p-7 space-y-5 bg-white">
            {isAuthenticated ? (
              <div className="space-y-5 text-center py-2">
                <div className="w-16 h-16 bg-emerald-50 text-emerald-600 rounded-2xl flex items-center justify-center mx-auto border border-emerald-100 shadow-xs">
                  <CheckCircle2 className="w-8 h-8" />
                </div>
                <div>
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">
                    <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                    Sesión Institucional Activa
                  </span>
                  <h3 className="text-xl font-bold text-slate-900 mt-2.5">
                    ¡Bienvenido, {userName}!
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">{userEmail}</p>
                </div>
                <p className="text-xs sm:text-sm text-slate-600 leading-relaxed max-w-sm mx-auto">
                  Tu cuenta está validada y lista para operar en el sistema.
                </p>
                {onEnterViewer && (
                  <button
                    onClick={onEnterViewer}
                    className="w-full flex items-center justify-center gap-2 py-3.5 bg-[#0B2B5C] hover:bg-blue-900 text-white font-bold rounded-xl text-sm shadow-md transition-all active:scale-[0.98]"
                  >
                    <span>Ingresar al visor</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                )}
              </div>
            ) : stage === 'needs-2fa' ? (
              <div>
                <div className="mb-4">
                  <div className="w-11 h-11 bg-blue-50 text-blue-600 rounded-xl flex items-center justify-center border border-blue-100 mb-3">
                    <ShieldCheck className="w-6 h-6" />
                  </div>
                  <h3 className="text-lg font-bold text-slate-900 tracking-tight">
                    Verificación en dos pasos
                  </h3>
                  <p className="text-xs text-slate-500 mt-1">
                    Enviamos un código de 6 dígitos a <strong className="text-slate-700">{pendingEmail}</strong>. Vence en 10 minutos.
                  </p>
                </div>

                <form onSubmit={onVerify} className="space-y-4">
                  <div>
                    <label htmlFor="login-2fa-code" className="block text-xs font-bold text-slate-700 tracking-wider mb-1.5">
                      Código de verificación
                    </label>
                    <input
                      id="login-2fa-code"
                      type="text"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      required
                      maxLength={6}
                      pattern="[0-9]{6}"
                      value={code}
                      onChange={e => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      placeholder="000000"
                      className="w-full bg-slate-50 border border-slate-300 rounded-xl px-4 py-2.5 text-center text-xl tracking-[0.5em] font-mono text-black placeholder:text-slate-300 focus:bg-white focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition-all"
                    />
                  </div>

                  {messages}

                  <button
                    type="submit"
                    disabled={isLoggingIn || code.length !== 6}
                    className="w-full bg-[#0B2B5C] hover:bg-blue-900 text-white font-bold py-3 px-4 rounded-xl text-sm transition-all shadow-md hover:shadow-lg disabled:opacity-70 disabled:cursor-not-allowed flex items-center justify-center gap-2 active:scale-[0.98]"
                  >
                    {isLoggingIn ? (
                      <>
                        <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                        <span>Verificando...</span>
                      </>
                    ) : (
                      <>
                        <span>Verificar y entrar</span>
                        <ArrowRight className="w-4 h-4" />
                      </>
                    )}
                  </button>

                  <div className="flex items-center justify-between pt-3 border-t border-slate-100 text-xs">
                    <button type="button" onClick={onResend} disabled={isLoggingIn} className="text-blue-600 hover:text-blue-800 font-semibold disabled:opacity-50">
                      Reenviar código
                    </button>
                    <button type="button" onClick={onUseOtherAccount} disabled={isLoggingIn} className="text-slate-500 hover:text-slate-800 font-semibold disabled:opacity-50">
                      Usar otra cuenta
                    </button>
                  </div>
                </form>
              </div>
            ) : (
              <div>
                <div className="mb-4">
                  <h3 className="text-lg font-bold text-slate-900 tracking-tight">
                    Iniciar sesión
                  </h3>
                  <p className="text-xs text-slate-500 mt-1">
                    Ingresa con tu correo institucional y tu contraseña del sistema.
                  </p>
                </div>

                <form onSubmit={onLogin} className="space-y-4">
                  <div>
                    <label htmlFor="login-email" className="block text-xs font-bold text-slate-700 tracking-wider mb-1.5">
                      Correo Electrónico
                    </label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="login-email"
                        type="email"
                        autoComplete="username"
                        required
                        value={loginEmail}
                        onChange={e => setLoginEmail(e.target.value)}
                        placeholder="tu_correo@fundacioncarlosslim.org"
                        className="w-full bg-slate-50 border border-slate-300 rounded-xl pl-10 pr-4 py-2.5 text-sm text-black placeholder:text-slate-400 focus:bg-white focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition-all font-medium"
                      />
                    </div>
                  </div>

                  <div>
                    <label htmlFor="login-password" className="block text-xs font-bold text-slate-700 tracking-wider mb-1.5">
                      Contraseña
                    </label>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="login-password"
                        type={showPassword ? "text" : "password"}
                        autoComplete="current-password"
                        required
                        value={loginPassword}
                        onChange={e => setLoginPassword(e.target.value)}
                        placeholder="••••••••"
                        className="w-full bg-slate-50 border border-slate-300 rounded-xl pl-10 pr-10 py-2.5 text-sm text-black placeholder:text-slate-400 focus:bg-white focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition-all font-medium"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword(!showPassword)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-1 rounded-md"
                        aria-label={showPassword ? "Ocultar contraseña" : "Ver contraseña"}
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  {messages}

                  <button
                    type="submit"
                    disabled={isLoggingIn}
                    className="w-full bg-[#0B2B5C] hover:bg-blue-900 text-white font-bold py-3 px-4 rounded-xl text-sm transition-all shadow-md hover:shadow-lg disabled:opacity-70 disabled:cursor-not-allowed flex items-center justify-center gap-2 active:scale-[0.98]"
                  >
                    {isLoggingIn ? (
                      <>
                        <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                        <span>Autenticando...</span>
                      </>
                    ) : (
                      <>
                        <span>Iniciar Sesión</span>
                        <ArrowRight className="w-4 h-4" />
                      </>
                    )}
                  </button>

                  <div className="text-center pt-3 border-t border-slate-100">
                    <p className="text-xs text-slate-500 mb-2">
                      ¿Primer acceso u olvidaste tu contraseña?{" "}
                      <button
                        type="button"
                        onClick={onReset}
                        disabled={isLoggingIn}
                        className="text-blue-600 hover:text-blue-800 font-semibold underline underline-offset-2 disabled:opacity-50"
                      >
                        Crear o restablecer contraseña
                      </button>
                    </p>
                    <p className="text-[11px] text-slate-400">Escribe tu correo arriba y te enviaremos un enlace.</p>
                  </div>
                </form>
              </div>
            )}
          </div>
        )}

        {activeTab === "preview" && (
          <div className="p-6 bg-slate-50 text-center space-y-3">
            <p className="text-xs text-slate-600 font-medium">
              Modo de demostración de interfaz institucional activo.
            </p>
            <button
              onClick={() => setActiveTab("login")}
              className="px-4 py-2 bg-[#0B2B5C] text-white rounded-xl text-xs font-bold"
            >
              Volver al inicio de sesión
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

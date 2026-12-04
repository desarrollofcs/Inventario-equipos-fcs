import React, { useState } from 'react';
import { Eye, EyeOff, AlertCircle, CheckCircle2 } from 'lucide-react';

interface LoginCardProps {
  isAuthenticated: boolean;
  userName?: string;
  userEmail?: string;
  authError?: string | null;
  onLogin: (e: React.FormEvent) => Promise<void> | void;
  onEnterViewer?: () => void;
  loginEmail: string;
  setLoginEmail: (val: string) => void;
  loginPassword: string;
  setLoginPassword: (val: string) => void;
  isLoggingIn?: boolean;
  /** Contraseña válida; falta capturar el código 2FA enviado por correo */
  awaitingCode?: boolean;
  verificationCode?: string;
  setVerificationCode?: (val: string) => void;
  onVerifyCode?: (e: React.FormEvent) => Promise<void> | void;
  onResendCode?: () => Promise<void> | void;
  onCancelLogin?: () => Promise<void> | void;
  authInfo?: string | null;
}

const inputClass =
  'w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-[15px] text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 outline-none transition-colors focus:border-blue-600 focus:ring-4 focus:ring-blue-600/15';

const labelClass = 'block text-[13px] font-medium text-slate-700 dark:text-slate-300 mb-1.5';

const primaryButton =
  'w-full rounded-lg bg-[#0B2B5C] hover:bg-[#123c7a] dark:bg-blue-600 dark:hover:bg-blue-500 px-4 py-3 text-[15px] font-semibold text-white transition-colors disabled:opacity-60 disabled:cursor-not-allowed flex items-center justify-center gap-2';

function Spinner() {
  return <span className="h-4 w-4 rounded-full border-2 border-white/30 border-t-white animate-spin" />;
}

function Aviso({ tipo, children }: { tipo: 'info' | 'error'; children: React.ReactNode }) {
  const esError = tipo === 'error';
  const Icono = esError ? AlertCircle : CheckCircle2;
  return (
    <div
      role={esError ? 'alert' : 'status'}
      className={
        esError
          ? 'flex items-start gap-2.5 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 p-3 text-[13px] text-red-800 dark:text-red-300'
          : 'flex items-start gap-2.5 rounded-lg border border-blue-200 dark:border-blue-900/60 bg-blue-50 dark:bg-blue-950/40 p-3 text-[13px] text-blue-900 dark:text-blue-200'
      }
    >
      <Icono className="mt-0.5 h-4 w-4 shrink-0" />
      <span className="leading-snug">{children}</span>
    </div>
  );
}

export const LoginCard: React.FC<LoginCardProps> = ({
  isAuthenticated,
  userName = 'Usuario',
  userEmail = '',
  authError = null,
  onLogin,
  onEnterViewer,
  loginEmail,
  setLoginEmail,
  loginPassword,
  setLoginPassword,
  isLoggingIn = false,
  awaitingCode = false,
  verificationCode = '',
  setVerificationCode,
  onVerifyCode,
  onResendCode,
  onCancelLogin,
  authInfo = null
}) => {
  const [showPassword, setShowPassword] = useState(false);

  return (
    <section
      aria-labelledby="login-titulo"
      className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8 text-left shadow-[0_24px_48px_-28px_rgba(11,43,92,0.35)]"
    >
      {isAuthenticated ? (
        <div className="space-y-5">
          <div>
            <h2 id="login-titulo" className="text-xl font-semibold tracking-tight text-slate-900 dark:text-white">
              Hola, {userName}
            </h2>
            <p className="mt-1 text-[14px] text-slate-500 dark:text-slate-400">
              Ya iniciaste sesión como {userEmail}.
            </p>
          </div>
          {onEnterViewer && (
            <button type="button" onClick={onEnterViewer} className={primaryButton}>
              Ir al inventario
            </button>
          )}
        </div>
      ) : awaitingCode ? (
        <div>
          <h2 id="login-titulo" className="text-xl font-semibold tracking-tight text-slate-900 dark:text-white">
            Revisa tu correo
          </h2>
          <p className="mt-1.5 text-[14px] leading-relaxed text-slate-500 dark:text-slate-400">
            Enviamos un código de 6 dígitos a{' '}
            <span className="font-medium text-slate-700 dark:text-slate-200">{loginEmail || userEmail}</span>.
            Vence en 10 minutos.
          </p>

          <form onSubmit={(e) => onVerifyCode?.(e)} className="mt-6 space-y-4">
            <div>
              <label htmlFor="login-2fa-code" className={labelClass}>
                Código de verificación
              </label>
              <input
                id="login-2fa-code"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="\d{6}"
                maxLength={6}
                required
                autoFocus
                value={verificationCode}
                onChange={(e) => setVerificationCode?.(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="000000"
                className={`${inputClass} font-mono text-xl tracking-[0.5em] text-center`}
              />
            </div>

            {authInfo && !authError && <Aviso tipo="info">{authInfo}</Aviso>}
            {authError && <Aviso tipo="error">{authError}</Aviso>}

            <button type="submit" disabled={isLoggingIn || verificationCode.length !== 6} className={primaryButton}>
              {isLoggingIn ? (<><Spinner /> Verificando…</>) : 'Verificar y entrar'}
            </button>

            <div className="flex items-center justify-between pt-1 text-[13px]">
              <button
                type="button"
                onClick={() => onResendCode?.()}
                disabled={isLoggingIn}
                className="font-medium text-blue-700 dark:text-blue-400 hover:underline underline-offset-4 disabled:opacity-60"
              >
                Reenviar código
              </button>
              <button
                type="button"
                onClick={() => onCancelLogin?.()}
                disabled={isLoggingIn}
                className="font-medium text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-white disabled:opacity-60"
              >
                Usar otra cuenta
              </button>
            </div>
          </form>
        </div>
      ) : (
        <div>
          <h2 id="login-titulo" className="text-xl font-semibold tracking-tight text-slate-900 dark:text-white">
            Ingresa con Salud Inteligente
          </h2>
          <p className="mt-1.5 text-[14px] leading-relaxed text-slate-500 dark:text-slate-400">
            Usa el mismo correo y contraseña de tu cuenta de Salud Inteligente.
          </p>

          <form onSubmit={onLogin} className="mt-6 space-y-4">
            <div>
              <label htmlFor="login-email" className={labelClass}>
                Correo electrónico
              </label>
              <input
                id="login-email"
                type="email"
                required
                value={loginEmail}
                onChange={(e) => setLoginEmail(e.target.value)}
                autoComplete="username"
                placeholder="nombre@fundacioncarlosslim.org"
                className={inputClass}
              />
            </div>

            <div>
              <label htmlFor="login-password" className={labelClass}>
                Contraseña
              </label>
              <div className="relative">
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  autoComplete="current-password"
                  className={`${inputClass} pr-11`}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                  aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            {authInfo && !authError && <Aviso tipo="info">{authInfo}</Aviso>}
            {authError && <Aviso tipo="error">{authError}</Aviso>}

            <button type="submit" disabled={isLoggingIn} className={primaryButton}>
              {isLoggingIn ? (<><Spinner /> Verificando cuenta…</>) : 'Iniciar sesión'}
            </button>
          </form>

          <p className="mt-5 text-[13px] text-slate-500 dark:text-slate-400">
            ¿Olvidaste tu contraseña?{' '}
            <a
              href="https://saludinteligente.mx/"
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium text-blue-700 dark:text-blue-400 underline underline-offset-4"
            >
              Recupérala en Salud Inteligente
            </a>
          </p>
        </div>
      )}
    </section>
  );
};

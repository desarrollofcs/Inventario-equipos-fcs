import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import officeImg from '../assets/images/office_workspace_clean_1781111226901.png';
import { 
  signInWithEmailAndPassword, 
  createUserWithEmailAndPassword,
  GoogleAuthProvider, 
  signInWithPopup,
  updateProfile,
  User
} from 'firebase/auth';
import { auth, getAppCheckToken } from '../lib/firebase';
import { apiFetch } from '../services/apiClient';
import { useAuth } from '../context/AuthContext';
import { 
  Laptop, 
  CheckCircle2, 
  ChevronRight, 
  Loader2, 
  Eye, 
  EyeOff, 
  Monitor, 
  Shield, 
  Box, 
  TrendingUp, 
  X, 
  ArrowRight,
  Info,
  User as UserIcon,
  Wrench,
  BarChart2,
  ShieldCheck,
  Key,
  Mail,
  RotateCw,
  Check,
  Copy,
  AlertTriangle
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';

export default function Home() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [resetSent, setResetSent] = useState(false);
  
  // Register state
  const [isRegistering, setIsRegistering] = useState(false);
  const [nombreCompleto, setNombreCompleto] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  
  // Modal states
  const [isLoginModalOpen, setIsLoginModalOpen] = useState(false);
  const [isAboutModalOpen, setIsAboutModalOpen] = useState(false);

  // 2FA Verification states
  const [is2FAStep, setIs2FAStep] = useState(false);
  const [twoFactorEmail, setTwoFactorEmail] = useState('');
  const [twoFactorCode, setTwoFactorCode] = useState(['', '', '', '', '', '']);
  const [twoFactorError, setTwoFactorError] = useState('');
  const [twoFactorLoading, setTwoFactorLoading] = useState(false);
  const [devPreviewCode, setDevPreviewCode] = useState<string | null>(null);
  const [smtpMode, setSmtpMode] = useState<'real' | 'simulado' | null>(null);
  const [showDebugAssist, setShowDebugAssist] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [copiedCode, setCopiedCode] = useState(false);
  const [pendingAuthAction, setPendingAuthAction] = useState<(() => Promise<void> | void) | null>(null);

  // Password reset modal states (for execution from email link)
  const [resetOobCode, setResetOobCode] = useState<string | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [resetModalOpen, setResetModalOpen] = useState(false);
  const [resetModalSuccess, setResetModalSuccess] = useState(false);
  const [resetModalError, setResetModalError] = useState('');
  const [resetModalLoading, setResetModalLoading] = useState(false);

  // reCAPTCHA & App Check visual verification states
  const [recaptchaStatus, setRecaptchaStatus] = useState<'checking' | 'ready' | 'error'>('checking');
  const [recaptchaErrorMessage, setRecaptchaErrorMessage] = useState<string>('');

  const navigate = useNavigate();
  const { loginLocally, verify2FA, user, is2FAVerified } = useAuth();
  const isSending2FACodeRef = React.useRef(false);

  // Verificación reactiva del estado del servicio reCAPTCHA / App Check
  const verifyRecaptchaStatus = React.useCallback(async () => {
    setRecaptchaStatus('checking');
    setRecaptchaErrorMessage('');
    try {
      // 1. Intentar obtener el token de atestación de cliente (reCAPTCHA Enterprise / App Check)
      const token = await getAppCheckToken();
      if (token) {
        setRecaptchaStatus('ready');
        return;
      }

      // 2. Comprobar disponibilidad de grecaptcha o entorno de desarrollo
      if (typeof window !== 'undefined' && ((window as any).grecaptcha || (window as any).FIREBASE_APPCHECK_DEBUG_TOKEN || import.meta.env.DEV)) {
        setRecaptchaStatus('ready');
        return;
      }

      setRecaptchaStatus('error');
      setRecaptchaErrorMessage('reCAPTCHA no listo o bloqueado por el navegador.');
    } catch (err: any) {
      console.warn("Error verificando reCAPTCHA:", err);
      if (import.meta.env.DEV) {
        setRecaptchaStatus('ready');
      } else {
        setRecaptchaStatus('error');
        setRecaptchaErrorMessage(err?.message || 'Error al conectar con el servicio reCAPTCHA.');
      }
    }
  }, []);

  React.useEffect(() => {
    if (isLoginModalOpen) {
      verifyRecaptchaStatus();
    }
  }, [isLoginModalOpen, verifyRecaptchaStatus]);

  // Auto-launch 2FA if user is authenticated in Firebase/local state but has not completed 2FA verification
  React.useEffect(() => {
    if (user && !is2FAVerified && user.email && !is2FAStep && !loading && !isSending2FACodeRef.current) {
      setIsLoginModalOpen(true);
      initiate2FA(user.email, async () => {
        verify2FA();
        navigate('/dashboard');
      });
    }
  }, [user, is2FAVerified]);

  // Cooldown timer for 2FA resend
  React.useEffect(() => {
    if (resendCooldown > 0) {
      const timer = setTimeout(() => setResendCooldown(prev => prev - 1), 1000);
      return () => clearTimeout(timer);
    }
  }, [resendCooldown]);

  // Detect reset password or invitation action code from URL
  React.useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const mode = params.get('mode');
    const oobCode = params.get('oobCode');
    const invitedParam = params.get('invited') || params.get('invite');
    const invitedEmailParam = params.get('email');

    if ((mode === 'resetPassword' || mode === 'reset') && oobCode) {
      setResetOobCode(oobCode);
      setResetModalOpen(true);
      setIsLoginModalOpen(false);
    } else if (invitedParam || invitedEmailParam) {
      if (invitedEmailParam) setEmail(invitedEmailParam);
      setIsRegistering(true);
      setIsLoginModalOpen(true);
    }
  }, []);

  const initiate2FA = async (userEmail: string, onVerified: () => Promise<void> | void) => {
    if (isSending2FACodeRef.current) return;
    isSending2FACodeRef.current = true;

    setTwoFactorEmail(userEmail);
    setTwoFactorCode(['', '', '', '', '', '']);
    setTwoFactorError('');
    setDevPreviewCode(null);
    setShowDebugAssist(false);
    setPendingAuthAction(() => onVerified);
    
    setTwoFactorLoading(true);
    try {
      const res = await apiFetch('/api/auth/send-code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: userEmail })
      });
      const data = await res.json();
      setSmtpMode(data.mode || 'simulado');
      if (data.devCode) {
        setDevPreviewCode(data.devCode);
      }
      setIs2FAStep(true);
      setResendCooldown(30);
    } catch (err: any) {
      console.error("Error sending 2FA code:", err);
      setError("ERROR AL ENVIAR CÓDIGO DE VERIFICACIÓN AL CORREO.");
    } finally {
      setTwoFactorLoading(false);
      setLoading(false);
      isSending2FACodeRef.current = false;
    }
  };

  const handleVerify2FACode = async (codeToVerify?: string) => {
    const fullCode = codeToVerify || twoFactorCode.join('');
    if (fullCode.length !== 6) {
      setTwoFactorError('Ingresa el código completo de 6 dígitos.');
      return;
    }

    setTwoFactorLoading(true);
    setTwoFactorError('');

    try {
      const res = await apiFetch('/api/auth/verify-code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: twoFactorEmail, code: fullCode })
      });
      const data = await res.json();

      if (!res.ok || !data.success) {
        setTwoFactorError(data.error || 'Código incorrecto. Revisa e intenta de nuevo.');
        setTwoFactorLoading(false);
        return;
      }

      // 2FA Verified! Mark verified in context & session
      verify2FA();
      if (pendingAuthAction) {
        await pendingAuthAction();
      } else {
        navigate('/dashboard');
      }

      setIs2FAStep(false);
      setIsLoginModalOpen(false);
    } catch (err: any) {
      console.error("Error verifying 2FA code:", err);
      setTwoFactorError('Error de conexión al validar el código.');
    } finally {
      setTwoFactorLoading(false);
    }
  };

  const handleDigitChange = (index: number, value: string) => {
    const digitsOnly = value.replace(/\D/g, '');
    if (!digitsOnly && value !== '') return;

    const newCode = [...twoFactorCode];

    // If pasted multi-digit code (e.g. 6 digits)
    if (digitsOnly.length > 1) {
      const pastedDigits = digitsOnly.slice(0, 6).split('');
      for (let i = 0; i < 6; i++) {
        newCode[i] = pastedDigits[i] || '';
      }
      setTwoFactorCode(newCode);
      const nextElem = document.getElementById(`2fa-digit-${Math.min(pastedDigits.length, 5)}`);
      nextElem?.focus();

      if (pastedDigits.length === 6) {
        handleVerify2FACode(pastedDigits.join(''));
      }
      return;
    }

    newCode[index] = digitsOnly;
    setTwoFactorCode(newCode);

    if (digitsOnly && index < 5) {
      const nextElem = document.getElementById(`2fa-digit-${index + 1}`);
      nextElem?.focus();
    }

    if (newCode.every(d => d !== '')) {
      handleVerify2FACode(newCode.join(''));
    }
  };

  const handleDigitKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !twoFactorCode[index] && index > 0) {
      const prevElem = document.getElementById(`2fa-digit-${index - 1}`);
      prevElem?.focus();
    }
  };

  const handleQuickFillDevCode = (codeStr: string) => {
    const digits = codeStr.split('');
    if (digits.length === 6) {
      setTwoFactorCode(digits);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 2000);
      handleVerify2FACode(codeStr);
    }
  };

  const handleResend2FACode = async () => {
    if (resendCooldown > 0 || twoFactorLoading) return;
    setTwoFactorLoading(true);
    setTwoFactorError('');
    try {
      const res = await apiFetch('/api/auth/send-code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: twoFactorEmail, forceResend: true })
      });
      const data = await res.json();
      setSmtpMode(data.mode || 'simulado');
      if (data.devCode) {
        setDevPreviewCode(data.devCode);
      }
      setResendCooldown(30);
    } catch (err) {
      setTwoFactorError('Error al reenviar el código.');
    } finally {
      setTwoFactorLoading(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();

    // Verificación visual previa de reCAPTCHA / App Check
    if (recaptchaStatus !== 'ready') {
      setError('ESPERA A QUE EL SERVICIO DE SEGURIDAD RECAPTCHA TERMINE DE VALIDAR O HAZ CLIC EN REINTENTAR.');
      return;
    }

    setLoading(true);
    setError('');
    setResetSent(false);
    
    const cleanEmail = email.trim().toLowerCase();
    const cleanPassword = password.trim();

    // 1. Verificación previa de bloqueo temporal distribuido por cuenta
    try {
      const lockoutRes = await apiFetch('/api/auth/check-lockout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: cleanEmail }),
      });
      if (lockoutRes.status === 429) {
        const lockoutData = await lockoutRes.json();
        const mins = Math.max(1, Math.ceil((lockoutData.remainingSeconds || 60) / 60));
        setError(`CUENTA TEMPORALMENTE BLOQUEADA POR DEMASIADOS INTENTOS FALLIDOS. POR SEGURIDAD, ESPERA ${mins} MINUTO(S) ANTES DE REINTENTAR.`);
        setLoading(false);
        return;
      }
    } catch (lockoutErr) {
      console.debug("Verificación de bloqueo distribuido omitida por red:", lockoutErr);
    }

    // Direct administrative bypass verified securely via backend endpoint (protects passwords from frontend)
    try {
      const bypassCheckRes = await apiFetch('/api/auth/admin-bypass-check', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: cleanEmail, password: cleanPassword }),
      });
      if (bypassCheckRes.status === 429) {
        const data = await bypassCheckRes.json();
        setError(`DEMASIADOS INTENTOS DE ACCESO. ${data.message || 'ESPERA UNOS MINUTOS ANTES DE REINTENTAR.'}`.toUpperCase());
        setLoading(false);
        return;
      }
      if (bypassCheckRes.ok) {
        const bypassData = await bypassCheckRes.json();
        if (bypassData.allowed) {
          let uid = bypassData.uid || 'admin-ejmora-uid';
          
          // Try to sign in or create Firebase Auth user to ensure security rules pass
          try {
            let authResult;
            try {
              authResult = await signInWithEmailAndPassword(auth, cleanEmail, cleanPassword);
            } catch (err: any) {
              if (err.code === 'auth/user-not-found' || err.code === 'auth/invalid-credential') {
                authResult = await createUserWithEmailAndPassword(auth, cleanEmail, cleanPassword);
              } else {
                throw err;
              }
            }
            if (authResult?.user) {
              uid = authResult.user.uid;
            }
          } catch (authErr) {
            console.warn("Firebase Auth integration during bypass failed, using fallback:", authErr);
          }

          // Notificar éxito al backend para limpiar contadores
          apiFetch('/api/auth/report-success', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email: cleanEmail }),
          }).catch(() => {});

          // Use loginLocally to update React state instantly!
          loginLocally(
            cleanEmail,
            bypassData.nombreCompleto || 'Enrique Juárez Mora',
            'Administrador',
            'Administrador de Sistema',
            'Tecnología de la Información',
            uid
          );
          
          // Ensure the Firestore user record and default collections are seeded/created
          try {
            const { doc, setDoc, getDoc, serverTimestamp } = await import('firebase/firestore');
            const { db } = await import('../lib/firebase');
            
            const userDocRef = doc(db, 'usuarios', uid);
            const userSnap = await getDoc(userDocRef);
            
            if (!userSnap.exists()) {
              await setDoc(userDocRef, {
                nombreCompleto: bypassData.nombreCompleto || 'Enrique Juárez Mora',
                correo: cleanEmail,
                rol: 'Administrador',
                estado: 'activo',
                puesto: 'Administrador de Sistema',
                area: 'Tecnología de la Información',
                telefono: '',
                fotoPerfil: '',
                fechaCreacion: serverTimestamp(),
                ultimoAcceso: serverTimestamp()
              });
            } else {
              await setDoc(userDocRef, {
                rol: 'Administrador',
                estado: 'activo',
                ultimoAcceso: serverTimestamp()
              }, { merge: true });
            }
            
            const { seedDatabase } = await import('../lib/seed');
            await seedDatabase();
          } catch (dbErr) {
            console.warn("Firestore record setup bypassed or succeeded: ", dbErr);
          }
          
          const onVerifiedBypass = async () => {
            verify2FA();
            navigate('/dashboard');
          };

          await initiate2FA(cleanEmail, onVerifiedBypass);
          return;
        }
      }
    } catch (checkErr) {
      console.debug("Backend bypass check skipped:", checkErr);
    }

    try {
      // Standard email & password sign-in
      try {
        await signInWithEmailAndPassword(auth, cleanEmail, cleanPassword);
      } catch (err: any) {
        if (err.code === 'auth/user-not-found' || err.code === 'auth/invalid-credential') {
          // Check if user has an active invitation in Firestore
          try {
            const { query, collection, where, limit, getDocs } = await import('firebase/firestore');
            const { db } = await import('../lib/firebase');
            const q = query(collection(db, 'usuarios'), where('correo', '==', cleanEmail), limit(1));
            const querySnapshot = await getDocs(q);

            if (!querySnapshot.empty) {
              setError('👋 ¡TIENES UNA INVITACIÓN REGISTRADA! Tu correo tiene acceso, pero aún no has definido tu contraseña. Haz clic en la pestaña "Activar Invitación" para crear tu contraseña por primera vez.');
              setLoading(false);
              return;
            } else {
              // Reportar intento fallido para rate limit
              apiFetch('/api/auth/report-failure', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ email: cleanEmail }),
              }).catch(() => {});

              setError('CORREO O CONTRASEÑA INCORRECTOS. VERIFICA TUS CREDENCIALES O SOLICITA ACCESO A UN ADMINISTRADOR.');
              setLoading(false);
              return;
            }
          } catch (dbCheckErr) {
            console.warn("Could not check invitation doc on failed login:", dbCheckErr);
            throw err;
          }
        } else {
          throw err;
        }
      }

      // Notificar inicio de sesión exitoso al backend para limpiar contadores
      apiFetch('/api/auth/report-success', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: cleanEmail }),
      }).catch(() => {});

      await initiate2FA(cleanEmail, () => {
        verify2FA();
        navigate('/dashboard');
      });
    } catch (err: any) {
      console.error("Login final error:", err);
      
      // Registrar intento fallido para la cuenta
      apiFetch('/api/auth/report-failure', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: cleanEmail }),
      }).catch(() => {});

      let errorMessage = 'Error en el proceso de autenticación.';
      
      if (err.code === 'auth/wrong-password' || err.code === 'auth/invalid-credential' || err.code === 'auth/user-not-found') {
        errorMessage = 'Correo o contraseña incorrectos. Verifica tus datos e intenta de nuevo.';
      } else if (err.code === 'auth/network-request-failed') {
        errorMessage = 'Error de conexión. Verifica tu internet.';
      } else if (err.code === 'auth/too-many-requests') {
        errorMessage = 'Acceso temporalmente bloqueado por demasiados intentos fallidos. Intenta más tarde o restablece tu contraseña.';
      } else if (err.code === 'auth/weak-password') {
        errorMessage = 'La contraseña debe tener al menos 6 caracteres.';
      } else if (err.code === 'auth/email-already-in-use') {
        errorMessage = 'Este correo electrónico ya está registrado en la plataforma.';
      } else if (err.code === 'auth/operation-not-allowed' || err.message?.includes('operation-not-allowed')) {
        errorMessage = `Servicio de Autenticación deshabilitado en Firebase. Por favor, contacta al Administrador de TI.`;
      } else if (err.message) {
        errorMessage = err.message;
      }

      setError(errorMessage.toUpperCase());
    } finally {
      setLoading(false);
    }
  };

  const handleRegisterInvitedUser = async (e: React.FormEvent) => {
    e.preventDefault();

    // Verificación visual previa de reCAPTCHA / App Check
    if (recaptchaStatus !== 'ready') {
      setError('ESPERA A QUE EL SERVICIO DE SEGURIDAD RECAPTCHA TERMINE DE VALIDAR O HAZ CLIC EN REINTENTAR.');
      return;
    }

    setLoading(true);
    setError('');

    const cleanEmail = email.trim().toLowerCase();
    const cleanPassword = password.trim();

    if (!cleanEmail) {
      setError('INGRESA TU CORREO ELECTRÓNICO DE INVITACIÓN.');
      setLoading(false);
      return;
    }

    if (cleanPassword.length < 6) {
      setError('LA CONTRASEÑA DEBE TENER AL MENOS 6 CARACTERES.');
      setLoading(false);
      return;
    }

    if (cleanPassword !== confirmPassword.trim()) {
      setError('LAS CONTRASEÑAS NO COINCIDEN. VERIFICA E INTENTA DE NUEVO.');
      setLoading(false);
      return;
    }

    const bypassEmail1 = import.meta.env.VITE_ADMIN_BYPASS_EMAIL_1 || 'ejmora@fundacioncarlosslim.org';
    const bypassEmail2 = import.meta.env.VITE_ADMIN_BYPASS_EMAIL_2 || 'desarrollo@desarrollofcs.mx';
    const adminEmails = [bypassEmail1.toLowerCase().trim(), bypassEmail2.toLowerCase().trim()];
    const isAdminEmail = adminEmails.includes(cleanEmail);

    try {
      const { query, collection, where, limit, getDocs, doc, setDoc, deleteDoc, serverTimestamp } = await import('firebase/firestore');
      const { db } = await import('../lib/firebase');

      let authUser: User | null = null;
      try {
        const userCred = await createUserWithEmailAndPassword(auth, cleanEmail, cleanPassword);
        authUser = userCred.user;
      } catch (authErr: any) {
        if (authErr.code === 'auth/email-already-in-use') {
          try {
            const userCred = await signInWithEmailAndPassword(auth, cleanEmail, cleanPassword);
            authUser = userCred.user;
          } catch (signInErr: any) {
            throw new Error('ESTE CORREO YA TIENE UNA CUENTA CREADA EN EL SISTEMA. INICIA SESIÓN O USA "RECUPERAR ACCESO AL SISTEMA".');
          }
        } else {
          throw authErr;
        }
      }

      if (authUser) {
        if (nombreCompleto.trim()) {
          try {
            await updateProfile(authUser, { displayName: nombreCompleto.trim() });
          } catch (pErr) {
            console.warn("Failed to update profile name:", pErr);
          }
        }

        const uid = authUser.uid;
        const userDocRef = doc(db, 'usuarios', uid);

        // Query for invitation document with authenticated user context
        const q = query(collection(db, 'usuarios'), where('correo', '==', cleanEmail), limit(1));
        const querySnapshot = await getDocs(q);

        if (querySnapshot.empty && !isAdminEmail) {
          setError(`ACCESO DENEGADO: El correo ${cleanEmail} no cuenta con una invitación previa otorgada por un administrador. Contacta al soporte para ser invitado.`);
          setLoading(false);
          return;
        }

        let existingData: any = {};
        if (!querySnapshot.empty) {
          const oldDoc = querySnapshot.docs[0];
          existingData = oldDoc.data();
          if (oldDoc.id !== uid) {
            try {
              await deleteDoc(doc(db, 'usuarios', oldDoc.id));
            } catch (dErr) {
              console.warn("Failed to remove old invitation record:", dErr);
            }
          }
        }

        await setDoc(userDocRef, {
          ...existingData,
          nombreCompleto: nombreCompleto.trim() || existingData.nombreCompleto || authUser.displayName || 'Usuario Invitado',
          correo: cleanEmail,
          rol: existingData.rol || (isAdminEmail ? 'Administrador' : 'Consulta'),
          estado: 'activo',
          fechaCreacion: existingData.fechaCreacion || serverTimestamp(),
          ultimoAcceso: serverTimestamp()
        }, { merge: true });
      }

      // Automatically send 2FA verification code to their email
      await initiate2FA(cleanEmail, () => {
        verify2FA();
        navigate('/dashboard');
      });
    } catch (err: any) {
      console.error("Register invited user error:", err);
      setError((err.message || 'Error al completar el registro de invitado.').toUpperCase());
    } finally {
      setLoading(false);
    }
  };

  const handleForgotPassword = async () => {
    if (!email) {
      setError('INGRESA TU CORREO PARA ENVIAR EL ENLACE DE RECUPERACIÓN.');
      return;
    }
    setLoading(true);
    try {
      auth.languageCode = 'es';

      let customSent = false;
      try {
        const res = await fetch('/api/auth/send-password-reset', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: email.trim() })
        });
        const data = await res.json();
        if (res.ok && data.mode === 'smtp_custom_spanish') {
          customSent = true;
        }
      } catch (apiErr) {
        console.debug("Backend custom reset email fallback to client SDK:", apiErr);
      }

      if (!customSent) {
        const { sendPasswordResetEmail } = await import('firebase/auth');
        // Call without custom actionCodeSettings to use Firebase's default authorized domain
        await sendPasswordResetEmail(auth, email.trim());
      }

      setResetSent(true);
      setError('ENLACE DE RECUPERACIÓN EN ESPAÑOL ENVIADO. REVISA TU BANDEJA DE ENTRADA O CORREO NO DESEADO.');
    } catch (err: any) {
      setError('ERROR AL ENVIAR ENLACE: ' + (err.message || 'Error al procesar').toUpperCase());
    } finally {
      setLoading(false);
    }
  };

  const handleConfirmResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetOobCode) return;
    if (newPassword.length < 6) {
      setResetModalError('LA CONTRASEÑA DEBE TENER AL MENOS 6 CARACTERES.');
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setResetModalError('LAS CONTRASEÑAS NO COINCIDEN. VERIFICA E INTENTA DE NUEVO.');
      return;
    }

    setResetModalLoading(true);
    setResetModalError('');
    try {
      const { confirmPasswordReset } = await import('firebase/auth');
      await confirmPasswordReset(auth, resetOobCode, newPassword);
      setResetModalSuccess(true);
      setTimeout(() => {
        setResetModalOpen(false);
        setIsLoginModalOpen(true);
        window.history.replaceState({}, document.title, window.location.pathname);
      }, 2500);
    } catch (err: any) {
      console.error("Error confirming password reset:", err);
      setResetModalError('EL ENLACE DE RECUPERACIÓN HA EXPIRADO O YA FUE UTILIZADO. SOLICITA UN NUEVO CORREO.');
    } finally {
      setResetModalLoading(false);
    }
  };

  const handleGoogleLogin = async () => {
    setError('');
    setLoading(true);
    const provider = new GoogleAuthProvider();
    try {
      const result = await signInWithPopup(auth, provider);
      const user = result.user;
      const cleanEmail = user.email?.toLowerCase().trim() || '';
      const bypassEmail1Val = import.meta.env.VITE_ADMIN_BYPASS_EMAIL_1 || 'ejmora@fundacioncarlosslim.org';
      const bypassEmail2Val = import.meta.env.VITE_ADMIN_BYPASS_EMAIL_2 || 'desarrollo@desarrollofcs.mx';
      const isAdminEmail = [bypassEmail1Val.toLowerCase().trim(), bypassEmail2Val.toLowerCase().trim()].includes(cleanEmail);

      const { query, collection, where, limit, getDocs } = await import('firebase/firestore');
      const { db } = await import('../lib/firebase');
      
      const q = query(collection(db, 'usuarios'), where('correo', '==', cleanEmail), limit(1));
      const querySnapshot = await getDocs(q);
      const isInvited = !querySnapshot.empty;

      if (!isInvited && !isAdminEmail) {
        await auth.signOut();
        throw new Error('ACCESO DENEGADO. ESTE CORREO ELECTRÓNICO NO TIENE UNA INVITACIÓN ACTIVA.');
      }

      if (isInvited && !isAdminEmail) {
        const userDataDoc = querySnapshot.docs[0].data();
        if (userDataDoc.estado === 'inactivo') {
          await auth.signOut();
          throw new Error('ACCESO DENEGADO. TU CUENTA SE ENCUENTRA INACTIVA EN EL SISTEMA.');
        }
      }

      await initiate2FA(cleanEmail, () => {
        verify2FA();
        navigate('/dashboard');
      });
    } catch (err: any) {
      console.error(err);
      setError(err.message?.toUpperCase() || 'ERROR AL INICIAR SESIÓN CON GOOGLE.');
    } finally {
      setLoading(false);
    }
  };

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
            <span className="text-[11px] text-slate-400 font-medium">Gestión de Activos Tecnológicos</span>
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
            className="rounded-full border border-slate-200 px-5 py-2 text-xs md:text-sm font-bold text-slate-700 hover:bg-slate-50 hover:border-blue-600 hover:text-blue-600 flex items-center gap-2 transition-all cursor-pointer"
          >
            <UserIcon size={15} className="text-slate-500" />
            <span>Iniciar sesión</span>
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
            <span>Sistema de Gestión de TI</span>
          </div>

          {/* Majestic Title */}
          <h1 className="text-4xl md:text-5xl lg:text-[54px] font-extrabold tracking-tight text-slate-900 leading-[1.15]">
            Gestiona tus equipos <br />
            <span className="text-blue-600">de forma simple y eficiente</span>
          </h1>

          {/* Subtitle Description */}
          <p className="text-sm md:text-base text-slate-500 leading-relaxed max-w-xl">
            Administra, monitorea y controla todos los equipos de cómputo de la Fundación Carlos Slim desde un solo lugar.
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
                <h4 className="text-xs font-bold text-slate-800 font-sans leading-none">Seguridad y confianza</h4>
                <p className="text-[11px] text-slate-400 mt-1.5 leading-snug">Protección de datos y acceso seguro institucional.</p>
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
              <span>Acceder al sistema</span>
              <ArrowRight size={16} />
            </button>
          </div>

        </div>

        {/* Right Styled Workspace Image Column */}
        <div className="lg:col-span-5 relative flex items-center justify-center pt-8 lg:pt-0">
          
          {/* Main Photo Card Container */}
          <div className="relative w-full aspect-[4/3] rounded-[2rem] bg-slate-100 shadow-2xl border border-slate-100 overflow-visible">
            <img 
              src={officeImg} 
              alt="Workspace de oficina con laptop de negocios en escritorio" 
              className="w-full h-full object-cover rounded-[1.9rem]"
              referrerPolicy="no-referrer"
            />
            
            {/* Floating Badge (Bottom Right Overlapping) */}
            <div className="absolute -bottom-6 right-6 bg-white rounded-2xl px-5 py-4 shadow-xl shadow-slate-900/8 border border-slate-100 flex items-center gap-4 z-10 hover:translate-y-1 transition-transform duration-300 select-none">
              <div className="h-10 w-10 bg-blue-50 text-blue-600 rounded-xl flex items-center justify-center shrink-0">
                <Shield size={20} />
              </div>
              <div className="text-left">
                <span className="text-[11px] font-bold text-slate-800 block leading-none">
                  Garantías activas
                </span>
                <span className="text-xs font-bold text-blue-600 block mt-1.5 leading-none font-sans">
                  Siempre al día
                </span>
              </div>
            </div>

          </div>

          {/* Ambient visual glow background */}
          <div className="absolute -right-10 bottom-10 h-64 w-64 rounded-full bg-blue-400/10 opacity-70 blur-[100px] -z-10 pointer-events-none" />
        </div>

      </main>

      {/* 3. Bottom Features Block (Todo lo que necesitas en un solo lugar) */}
      <section id="funciones" className="max-w-7xl w-full mx-auto px-6 md:px-12 py-8 scroll-mt-24">
        <div className="bg-gradient-to-r from-slate-50 to-blue-50/20 border border-slate-100/80 rounded-3xl p-8 md:p-10 text-left">
          
          <h2 className="text-lg md:text-xl font-bold text-slate-900 tracking-tight">
            Todo lo que necesitas en un solo lugar
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-6 mt-8">
            
            {/* Card 1: Inventario */}
            <div className="flex flex-col gap-3">
              <div className="h-10 w-10 bg-blue-50 text-blue-600 rounded-xl flex items-center justify-center shrink-0">
                <Laptop size={18} />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-800 leading-none">Inventario</h3>
                <p className="text-xs text-slate-400 mt-2 leading-relaxed">Registro completo de todos tus equipos.</p>
              </div>
            </div>

            {/* Card 2: Asignaciones */}
            <div className="flex flex-col gap-3">
              <div className="h-10 w-10 bg-blue-50 text-blue-600 rounded-xl flex items-center justify-center shrink-0">
                <UserIcon size={18} />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-800 leading-none">Asignaciones</h3>
                <p className="text-xs text-slate-400 mt-2 leading-relaxed">Controla usuarios y ubicaciones de equipos.</p>
              </div>
            </div>

            {/* Card 3: Mantenimiento */}
            <div className="flex flex-col gap-3">
              <div className="h-10 w-10 bg-blue-50 text-blue-600 rounded-xl flex items-center justify-center shrink-0">
                <Wrench size={18} />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-800 leading-none">Mantenimiento</h3>
                <p className="text-xs text-slate-400 mt-2 leading-relaxed">Historial y seguimiento de servicios preventivos.</p>
              </div>
            </div>

            {/* Card 4: Garantías */}
            <div className="flex flex-col gap-3">
              <div className="h-10 w-10 bg-blue-50 text-blue-600 rounded-xl flex items-center justify-center shrink-0">
                <Shield size={18} />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-800 leading-none">Garantías</h3>
                <p className="text-xs text-slate-400 mt-2 leading-relaxed">Vigencias y coberturas siempre actualizadas.</p>
              </div>
            </div>

            {/* Card 5: Reportes */}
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
        <p className="tracking-wide">© 2026 Fundación Carlos Slim. Todos los derechos reservados.</p>
        <div className="flex items-center gap-6">
          <button onClick={() => setIsAboutModalOpen(true)} className="hover:text-slate-600 transition-colors cursor-pointer">Seguridad</button>
          <div className="h-3 w-px bg-slate-200" />
          <button onClick={() => setIsAboutModalOpen(true)} className="hover:text-slate-600 transition-colors cursor-pointer">Soporte Tecnológico</button>
        </div>
      </footer>

      {/* ======================================= */}
      {/* 4. MODALS & OVERLAYS                   */}
      {/* ======================================= */}

      {/* A. AUTHENTICATION & LOGIN FORM MODAL */}
      <AnimatePresence>
        {isLoginModalOpen && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
            {/* Backdrop blur overlay */}
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm"
              onClick={() => { if (!loading) setIsLoginModalOpen(false); }}
            />
            
            {/* Slide up dialog container */}
            <motion.div 
              initial={{ scale: 0.95, y: 15, opacity: 0 }}
              animate={{ scale: 1, y: 0, opacity: 1 }}
              exit={{ scale: 0.95, y: 15, opacity: 0 }}
              className="relative w-full max-w-md bg-white rounded-[2rem] shadow-2xl border border-slate-100 overflow-hidden flex flex-col z-10"
            >
              {/* Header inside modal */}
              <div className="px-8 pt-8 pb-4">
                <div className="flex items-center justify-between">
                  <img 
                    src="https://lh3.googleusercontent.com/d/1UyHWGEVBQOuAgmt9cKMi4h02RVngjD11" 
                    alt="Fundación Carlos Slim" 
                    className="h-9 w-auto object-contain mb-2"
                    referrerPolicy="no-referrer"
                  />
                  <button 
                    onClick={() => { if (!loading) setIsLoginModalOpen(false); }}
                    disabled={loading}
                    className="rounded-full p-2 hover:bg-slate-100 text-slate-400 hover:text-slate-700 transition-all cursor-pointer disabled:opacity-40"
                  >
                    <X size={16} />
                  </button>
                </div>
                <div className="text-left mt-3">
                  <h3 className="text-xl font-bold text-slate-900 tracking-tight">
                    {is2FAStep ? 'Verificación de Seguridad (2FA)' : 'Acceder al Sistema'}
                  </h3>
                  <p className="text-xs text-slate-400 font-semibold mt-0.5">
                    {is2FAStep ? 'Ingresa el código de 6 dígitos enviado a tu correo' : 'Soporte e Inventario Tecnológico'}
                  </p>
                </div>
              </div>

              {/* Login or 2FA Form Body */}
              {is2FAStep ? (
                <div className="p-8 pt-2 space-y-4 text-left">
                  <div className="flex items-center justify-between bg-blue-50/70 border border-blue-100 rounded-2xl p-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="p-2 bg-blue-600 text-white rounded-xl shrink-0">
                        <Mail size={16} />
                      </div>
                      <div className="min-w-0">
                        <p className="text-[10px] font-bold text-blue-600 uppercase tracking-wider">Código enviado a:</p>
                        <p className="text-xs font-black text-slate-800 truncate">{twoFactorEmail}</p>
                      </div>
                    </div>
                    <button 
                      type="button"
                      onClick={() => { setIs2FAStep(false); setTwoFactorError(''); }}
                      className="text-[10px] font-bold text-slate-400 hover:text-blue-600 underline shrink-0 ml-2 cursor-pointer"
                    >
                      Cambiar
                    </button>
                  </div>

                  {/* Notice depending on SMTP mode */}
                  {smtpMode === 'real' ? (
                    <div className="bg-emerald-50/90 border border-emerald-200/90 rounded-2xl p-3.5 flex items-start gap-2.5 text-xs text-emerald-950 text-left">
                      <CheckCircle2 size={18} className="text-emerald-600 shrink-0 mt-0.5" />
                      <div className="space-y-0.5 min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <p className="font-extrabold text-[11px] text-emerald-950 uppercase tracking-wide">
                            Código Enviado a Tu Correo Real
                          </p>
                          <span className="text-[9px] bg-emerald-200/80 text-emerald-900 px-1.5 py-0.5 rounded font-bold shrink-0">
                            SMTP Envia
                          </span>
                        </div>
                        <p className="text-[10.5px] font-medium leading-relaxed text-emerald-800">
                          Hemos enviado un correo con el código de 6 dígitos a <strong className="font-bold text-slate-900">{twoFactorEmail}</strong>. Revisa tu bandeja de entrada o Spam.
                        </p>
                      </div>
                    </div>
                  ) : (
                    <div className="bg-amber-50/90 border border-amber-200/90 rounded-2xl p-3.5 space-y-2 text-amber-950 text-left">
                      <div className="flex items-start gap-2.5">
                        <AlertTriangle size={18} className="text-amber-600 shrink-0 mt-0.5" />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <p className="font-extrabold text-[11px] text-amber-900 uppercase tracking-wide">
                              Entorno de Pruebas (Sin SMTP_PASS)
                            </p>
                            <span className="text-[9px] bg-amber-200/80 text-amber-900 px-1.5 py-0.5 rounded font-bold shrink-0">
                              Simulación
                            </span>
                          </div>
                          <p className="text-[10.5px] font-medium leading-relaxed text-amber-800 mt-0.5">
                            El servidor no tiene configurada la contraseña <code className="bg-amber-100 px-1 rounded font-mono text-[10px]">SMTP_PASS</code> en las Variables de Entorno para realizar envíos externos a <strong className="font-bold text-amber-950">{twoFactorEmail}</strong>.
                          </p>
                        </div>
                      </div>

                      {devPreviewCode && (
                        <div className="pt-2 border-t border-amber-200/80 flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <Key size={14} className="text-amber-700 shrink-0" />
                            <span className="text-[11px] font-black text-amber-950 font-mono tracking-widest bg-amber-100/90 px-2 py-0.5 rounded-lg border border-amber-200/80">
                              {devPreviewCode}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleQuickFillDevCode(devPreviewCode)}
                            className="px-3 py-1.5 bg-amber-600 hover:bg-amber-700 active:scale-95 text-white font-extrabold text-[10.5px] uppercase tracking-wider rounded-xl transition-all shadow-xs shrink-0 cursor-pointer flex items-center gap-1.5"
                          >
                            {copiedCode ? <Check size={13} /> : <CheckCircle2 size={13} />}
                            <span>{copiedCode ? 'Código Ingresado' : 'Auto-Ingresar Código'}</span>
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  {/* 6 Digit PIN Inputs */}
                  <div>
                    <label className="block text-[10px] font-bold uppercase tracking-widest text-slate-400 mb-2 text-center">
                      Ingresa el código de 6 dígitos
                    </label>
                    <div className="flex items-center justify-between gap-1.5 my-2">
                      {twoFactorCode.map((digit, idx) => (
                        <input
                          key={idx}
                          id={`2fa-digit-${idx}`}
                          type="text"
                          inputMode="numeric"
                          maxLength={1}
                          value={digit}
                          onChange={(e) => handleDigitChange(idx, e.target.value)}
                          onKeyDown={(e) => handleDigitKeyDown(idx, e)}
                          className="w-10 h-12 md:w-12 md:h-14 text-center font-mono font-black text-lg md:text-xl rounded-2xl border-2 border-slate-200 bg-slate-50 text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none transition-all shadow-sm"
                          autoFocus={idx === 0}
                        />
                      ))}
                    </div>
                  </div>

                  {twoFactorError && (
                    <motion.div 
                      initial={{ opacity: 0, y: -5 }}
                      animate={{ opacity: 1, y: 0 }}
                      className="rounded-xl p-3 text-[11px] font-extrabold bg-red-50 text-red-600 border border-red-100 uppercase tracking-wider text-center leading-relaxed"
                    >
                      {twoFactorError}
                    </motion.div>
                  )}

                  {/* Verify submit button */}
                  <button
                    type="button"
                    onClick={() => handleVerify2FACode()}
                    disabled={twoFactorLoading || twoFactorCode.some(d => !d)}
                    className="flex w-full items-center justify-center gap-2 rounded-2xl bg-blue-600 hover:bg-blue-700 py-3.5 font-bold text-sm tracking-wide text-white shadow-lg shadow-blue-500/15 focus:outline-none disabled:opacity-50 transition-all cursor-pointer active:scale-[0.98] mt-2"
                  >
                    {twoFactorLoading ? (
                      <>
                        <Loader2 className="animate-spin" size={16} />
                        <span>Verificando Código...</span>
                      </>
                    ) : (
                      <>
                        <ShieldCheck size={18} />
                        <span>Validar e Ingresar</span>
                      </>
                    )}
                  </button>

                  {/* Resend code option */}
                  <div className="text-center pt-1">
                    <button
                      type="button"
                      disabled={resendCooldown > 0 || twoFactorLoading}
                      onClick={handleResend2FACode}
                      className="inline-flex items-center gap-1.5 text-[11px] font-bold text-blue-600 hover:text-blue-700 disabled:text-slate-400 uppercase tracking-wider cursor-pointer disabled:cursor-not-allowed"
                    >
                      <RotateCw size={12} className={twoFactorLoading ? 'animate-spin' : ''} />
                      <span>
                        {resendCooldown > 0 ? `Reenviar código en ${resendCooldown}s` : '¿No recibiste el código? Reenviar'}
                      </span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="p-8 pt-2">
                  {/* Mode Tab Switcher */}
                  <div className="flex border border-slate-200 bg-slate-100/70 p-1 rounded-2xl mb-5">
                    <button
                      type="button"
                      onClick={() => { setIsRegistering(false); setError(''); }}
                      className={`flex-1 py-2 text-xs font-bold rounded-xl transition-all cursor-pointer ${
                        !isRegistering 
                          ? 'bg-white text-blue-600 shadow-xs border border-slate-100' 
                          : 'text-slate-500 hover:text-slate-800'
                      }`}
                    >
                      Iniciar Sesión
                    </button>
                    <button
                      type="button"
                      onClick={() => { setIsRegistering(true); setError(''); }}
                      className={`flex-1 py-2 text-xs font-bold rounded-xl transition-all cursor-pointer ${
                        isRegistering 
                          ? 'bg-white text-blue-600 shadow-xs border border-slate-100' 
                          : 'text-slate-500 hover:text-slate-800'
                      }`}
                    >
                      Activar Invitación
                    </button>
                  </div>

                  {!isRegistering ? (
                    /* Iniciar Sesión Form */
                    <form onSubmit={handleLogin} className="space-y-4">
                      {/* Email address */}
                      <div className="text-left">
                        <label className="mb-2 block text-[10px] font-bold uppercase tracking-widest text-slate-400">
                          Correo Electrónico
                        </label>
                        <input
                          type="email"
                          required
                          autoComplete="username email"
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          placeholder="usuario@fundacioncarlosslim.org"
                          className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-5 py-3.5 text-sm font-semibold text-slate-900 focus:border-blue-500 focus:bg-white focus:outline-none transition-all placeholder:text-slate-300"
                        />
                      </div>

                      {/* Password field */}
                      <div className="text-left">
                        <label className="mb-2 block text-[10px] font-bold uppercase tracking-widest text-slate-400">
                          Contraseña
                        </label>
                        <div className="relative">
                          <input
                            type={showPassword ? "text" : "password"}
                            required
                            autoComplete="current-password"
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            placeholder="••••••••"
                            className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-5 py-3.5 text-sm font-semibold text-slate-900 focus:border-blue-500 focus:bg-white focus:outline-none transition-all pr-12 placeholder:text-slate-300"
                          />
                          <button
                            type="button"
                            onClick={() => setShowPassword(!showPassword)}
                            className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-400 hover:text-blue-600 transition-colors"
                          >
                            {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                          </button>
                        </div>
                      </div>

                      {/* Errors alerts */}
                      {error && (
                        <motion.div 
                          initial={{ opacity: 0, y: -5 }}
                          animate={{ opacity: 1, y: 0 }}
                          className={`rounded-xl p-3.5 text-[11px] font-extrabold border uppercase tracking-wider text-left leading-relaxed ${
                            resetSent ? 'bg-emerald-50 text-emerald-600 border-emerald-100' : 'bg-red-50 text-red-600 border-red-100'
                          }`}
                        >
                          {error}
                        </motion.div>
                      )}

                      {/* Validación Visual de Estado reCAPTCHA / App Check */}
                      <div className="pt-1">
                        {recaptchaStatus === 'checking' && (
                          <div className="flex items-center justify-between bg-slate-50 border border-slate-200/90 rounded-xl px-3.5 py-2.5 text-slate-600 transition-all">
                            <div className="flex items-center gap-2 min-w-0">
                              <Loader2 size={15} className="animate-spin text-blue-600 shrink-0" />
                              <span className="text-[11px] font-semibold text-slate-700 truncate">
                                Verificando protección anti-bot (reCAPTCHA)...
                              </span>
                            </div>
                            <span className="text-[9px] font-black uppercase tracking-wider bg-slate-200/80 text-slate-700 px-2 py-0.5 rounded-md shrink-0 ml-2">
                              Validando
                            </span>
                          </div>
                        )}

                        {recaptchaStatus === 'ready' && (
                          <div className="flex items-center justify-between bg-emerald-50/90 border border-emerald-200/90 rounded-xl px-3.5 py-2.5 text-emerald-950 transition-all">
                            <div className="flex items-center gap-2 min-w-0">
                              <ShieldCheck size={16} className="text-emerald-600 shrink-0" />
                              <div className="min-w-0">
                                <p className="font-bold text-[11px] text-emerald-950 flex items-center gap-1 leading-tight">
                                  <span>reCAPTCHA Enterprise Activo</span>
                                </p>
                                <p className="text-[10px] text-emerald-700 font-medium leading-tight truncate">
                                  Protección contra bots y cliente seguro verificado
                                </p>
                              </div>
                            </div>
                            <span className="text-[9px] font-extrabold uppercase tracking-wider bg-emerald-200/90 text-emerald-900 px-2 py-0.5 rounded-md shrink-0 ml-2">
                              Verificado
                            </span>
                          </div>
                        )}

                        {recaptchaStatus === 'error' && (
                          <div className="flex items-center justify-between bg-red-50/90 border border-red-200/90 rounded-xl px-3.5 py-2.5 text-red-950 transition-all">
                            <div className="flex items-center gap-2 min-w-0">
                              <AlertTriangle size={16} className="text-red-600 shrink-0" />
                              <div className="min-w-0">
                                <p className="font-bold text-[11px] text-red-950 leading-tight">reCAPTCHA No Disponible</p>
                                <p className="text-[10px] text-red-700 font-medium leading-tight truncate">
                                  {recaptchaErrorMessage || 'No se pudo validar el servicio de seguridad.'}
                                </p>
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={verifyRecaptchaStatus}
                              className="text-[10px] font-black text-red-700 hover:text-red-900 underline uppercase tracking-wider shrink-0 ml-2 cursor-pointer"
                            >
                              Reintentar
                            </button>
                          </div>
                        )}
                      </div>

                      {/* Submit action */}
                      <button
                        type="submit"
                        disabled={loading || recaptchaStatus !== 'ready'}
                        className="flex w-full items-center justify-center gap-2 rounded-2xl bg-blue-600 hover:bg-blue-700 py-3.5 font-bold text-sm tracking-wide text-white shadow-lg shadow-blue-500/15 focus:outline-none disabled:opacity-50 transition-all cursor-pointer active:scale-[0.98] mt-2 disabled:cursor-not-allowed"
                      >
                        {loading ? (
                          <>
                            <Loader2 className="animate-spin" size={16} />
                            <span>Validando Credenciales...</span>
                          </>
                        ) : recaptchaStatus === 'checking' ? (
                          <>
                            <Loader2 className="animate-spin" size={16} />
                            <span>Esperando reCAPTCHA...</span>
                          </>
                        ) : (
                          <>
                            <span>Ingresar Ahora</span>
                            <ChevronRight size={16} />
                          </>
                        )}
                      </button>

                      <div className="text-center pt-2.5">
                        <button
                          type="button"
                          onClick={handleForgotPassword}
                          className="text-[10px] font-bold text-blue-600 hover:underline hover:text-blue-700 uppercase tracking-widest cursor-pointer"
                        >
                          Recuperar acceso al sistema
                        </button>
                      </div>
                    </form>
                  ) : (
                    /* Activar Invitación / Registro Form */
                    <form onSubmit={handleRegisterInvitedUser} className="space-y-3.5 text-left">
                      <div className="bg-blue-50/80 border border-blue-100 rounded-2xl p-3 text-xs text-blue-900 font-medium leading-relaxed">
                        <span className="font-bold text-blue-950">Confirmación de Invitación:</span> Ingresa el correo electrónico donde recibiste la invitación para validar tu cuenta y definir tu contraseña de acceso.
                      </div>

                      {/* Email address */}
                      <div>
                        <label className="mb-1.5 block text-[10px] font-bold uppercase tracking-widest text-slate-400">
                          Correo Electrónico Invitado *
                        </label>
                        <input
                          type="email"
                          required
                          autoComplete="email"
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          placeholder="usuario@fundacioncarlosslim.org"
                          className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm font-semibold text-slate-900 focus:border-blue-500 focus:bg-white focus:outline-none transition-all placeholder:text-slate-300"
                        />
                      </div>

                      {/* Nombre Completo */}
                      <div>
                        <label className="mb-1.5 block text-[10px] font-bold uppercase tracking-widest text-slate-400">
                          Nombre Completo (Opcional)
                        </label>
                        <input
                          type="text"
                          autoComplete="name"
                          value={nombreCompleto}
                          onChange={(e) => setNombreCompleto(e.target.value)}
                          placeholder="Ej. María López Hernández"
                          className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm font-semibold text-slate-900 focus:border-blue-500 focus:bg-white focus:outline-none transition-all placeholder:text-slate-300"
                        />
                      </div>

                      {/* Crear Contraseña */}
                      <div>
                        <label className="mb-1.5 block text-[10px] font-bold uppercase tracking-widest text-slate-400">
                          Crear Contraseña (Mínimo 6 caracteres) *
                        </label>
                        <div className="relative">
                          <input
                            type={showPassword ? "text" : "password"}
                            required
                            minLength={6}
                            autoComplete="new-password"
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            placeholder="••••••••"
                            className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm font-semibold text-slate-900 focus:border-blue-500 focus:bg-white focus:outline-none transition-all pr-12 placeholder:text-slate-300"
                          />
                          <button
                            type="button"
                            onClick={() => setShowPassword(!showPassword)}
                            className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-400 hover:text-blue-600 transition-colors"
                          >
                            {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                          </button>
                        </div>
                      </div>

                      {/* Confirmar Contraseña */}
                      <div>
                        <label className="mb-1.5 block text-[10px] font-bold uppercase tracking-widest text-slate-400">
                          Confirmar Contraseña *
                        </label>
                        <input
                          type={showPassword ? "text" : "password"}
                          required
                          minLength={6}
                          autoComplete="new-password"
                          value={confirmPassword}
                          onChange={(e) => setConfirmPassword(e.target.value)}
                          placeholder="••••••••"
                          className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm font-semibold text-slate-900 focus:border-blue-500 focus:bg-white focus:outline-none transition-all placeholder:text-slate-300"
                        />
                      </div>

                      {/* Errors alerts */}
                      {error && (
                        <motion.div 
                          initial={{ opacity: 0, y: -5 }}
                          animate={{ opacity: 1, y: 0 }}
                          className="rounded-xl p-3.5 text-[11px] font-extrabold border bg-red-50 text-red-600 border-red-100 uppercase tracking-wider text-left leading-relaxed"
                        >
                          {error}
                        </motion.div>
                      )}

                      {/* Validación Visual de Estado reCAPTCHA / App Check */}
                      <div className="pt-1">
                        {recaptchaStatus === 'checking' && (
                          <div className="flex items-center justify-between bg-slate-50 border border-slate-200/90 rounded-xl px-3.5 py-2.5 text-slate-600 transition-all">
                            <div className="flex items-center gap-2 min-w-0">
                              <Loader2 size={15} className="animate-spin text-blue-600 shrink-0" />
                              <span className="text-[11px] font-semibold text-slate-700 truncate">
                                Verificando protección anti-bot (reCAPTCHA)...
                              </span>
                            </div>
                            <span className="text-[9px] font-black uppercase tracking-wider bg-slate-200/80 text-slate-700 px-2 py-0.5 rounded-md shrink-0 ml-2">
                              Validando
                            </span>
                          </div>
                        )}

                        {recaptchaStatus === 'ready' && (
                          <div className="flex items-center justify-between bg-emerald-50/90 border border-emerald-200/90 rounded-xl px-3.5 py-2.5 text-emerald-950 transition-all">
                            <div className="flex items-center gap-2 min-w-0">
                              <ShieldCheck size={16} className="text-emerald-600 shrink-0" />
                              <div className="min-w-0">
                                <p className="font-bold text-[11px] text-emerald-950 flex items-center gap-1 leading-tight">
                                  <span>reCAPTCHA Enterprise Activo</span>
                                </p>
                                <p className="text-[10px] text-emerald-700 font-medium leading-tight truncate">
                                  Protección contra bots y cliente seguro verificado
                                </p>
                              </div>
                            </div>
                            <span className="text-[9px] font-extrabold uppercase tracking-wider bg-emerald-200/90 text-emerald-900 px-2 py-0.5 rounded-md shrink-0 ml-2">
                              Verificado
                            </span>
                          </div>
                        )}

                        {recaptchaStatus === 'error' && (
                          <div className="flex items-center justify-between bg-red-50/90 border border-red-200/90 rounded-xl px-3.5 py-2.5 text-red-950 transition-all">
                            <div className="flex items-center gap-2 min-w-0">
                              <AlertTriangle size={16} className="text-red-600 shrink-0" />
                              <div className="min-w-0">
                                <p className="font-bold text-[11px] text-red-950 leading-tight">reCAPTCHA No Disponible</p>
                                <p className="text-[10px] text-red-700 font-medium leading-tight truncate">
                                  {recaptchaErrorMessage || 'No se pudo validar el servicio de seguridad.'}
                                </p>
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={verifyRecaptchaStatus}
                              className="text-[10px] font-black text-red-700 hover:text-red-900 underline uppercase tracking-wider shrink-0 ml-2 cursor-pointer"
                            >
                              Reintentar
                            </button>
                          </div>
                        )}
                      </div>

                      {/* Submit action */}
                      <button
                        type="submit"
                        disabled={loading || recaptchaStatus !== 'ready'}
                        className="flex w-full items-center justify-center gap-2 rounded-2xl bg-blue-600 hover:bg-blue-700 py-3.5 font-bold text-sm tracking-wide text-white shadow-lg shadow-blue-500/15 focus:outline-none disabled:opacity-50 transition-all cursor-pointer active:scale-[0.98] mt-3 disabled:cursor-not-allowed"
                      >
                        {loading ? (
                          <>
                            <Loader2 className="animate-spin" size={16} />
                            <span>Creando Cuenta y Código 2FA...</span>
                          </>
                        ) : recaptchaStatus === 'checking' ? (
                          <>
                            <Loader2 className="animate-spin" size={16} />
                            <span>Esperando reCAPTCHA...</span>
                          </>
                        ) : (
                          <>
                            <CheckCircle2 size={16} />
                            <span>Confirmar Invitación y Registrar</span>
                          </>
                        )}
                      </button>
                    </form>
                  )}
                </div>
              )}

              {/* Legal restriction notice footer */}
              <div className="bg-slate-50/50 p-6 border-t border-slate-100 text-[10px] font-semibold text-slate-400 text-center uppercase tracking-wider block">
                Exclusivo para Colaboradores Autorizados
              </div>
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
                    <h3 className="text-lg font-black text-slate-900">Sobre el Ecosistema TI</h3>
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
                  Este sistema integral de gestión de activos tecnológicos permite administrar el ciclo de vida completo de cada dispositivo de cómputo provisto a colaboradores de la institución.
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
                  Cualquier problema de acceso o requerimiento de soporte sobre dispositivos asignados debe ser reportado directamente con la Mesa de Control de Operaciones TI Centralizada.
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

      {/* Modal de Restablecimiento de Contraseña (desde Enlace de Correo) */}
      <AnimatePresence>
        {resetModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 10 }}
              className="w-full max-w-md bg-white rounded-3xl shadow-2xl border border-slate-100 overflow-hidden text-left"
            >
              {/* Encabezado Institucional */}
              <div className="bg-slate-900 text-white p-6 relative overflow-hidden">
                <div className="absolute -right-6 -bottom-6 w-24 h-24 bg-blue-600/20 rounded-full blur-2xl" />
                <div className="flex items-center justify-between relative z-10 mb-2">
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="text-blue-400" size={20} />
                    <span className="text-[10px] font-black uppercase tracking-widest text-blue-300">Fundación Carlos Slim</span>
                  </div>
                  <button 
                    onClick={() => {
                      setResetModalOpen(false);
                      window.history.replaceState({}, document.title, window.location.pathname);
                    }}
                    className="text-slate-400 hover:text-white transition-colors cursor-pointer"
                  >
                    <X size={18} />
                  </button>
                </div>
                <h3 className="text-lg font-black tracking-tight text-white relative z-10">
                  Establecer Nueva Contraseña
                </h3>
                <p className="text-xs text-slate-400 mt-0.5 relative z-10 font-mono">
                  SISTEMA DE CONTROL DE INVENTARIO Y SOPORTE TI
                </p>
              </div>

              <div className="p-6">
                {resetModalSuccess ? (
                  <div className="py-8 text-center space-y-4">
                    <div className="w-16 h-16 rounded-2xl bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto shadow-sm">
                      <CheckCircle2 size={36} />
                    </div>
                    <div>
                      <h4 className="text-base font-extrabold text-slate-900">¡Contraseña Actualizada!</h4>
                      <p className="text-xs text-slate-500 mt-1 max-w-xs mx-auto">
                        Tu contraseña se ha restablecido correctamente en español. Redirigiendo a inicio de sesión...
                      </p>
                    </div>
                  </div>
                ) : (
                  <form onSubmit={handleConfirmResetPassword} className="space-y-4">
                    <div className="bg-blue-50/70 border border-blue-100 p-3.5 rounded-2xl flex items-start gap-3">
                      <Key className="text-blue-600 shrink-0 mt-0.5" size={18} />
                      <p className="text-xs text-blue-900 leading-relaxed font-medium">
                        Ingresa y confirma tu nueva contraseña institucional para actualizar tu cuenta de acceso.
                      </p>
                    </div>

                    {resetModalError && (
                      <div className="bg-red-50 text-red-700 text-xs font-bold p-3 rounded-xl border border-red-100 flex items-center gap-2">
                        <AlertTriangle size={16} className="shrink-0" />
                        <span>{resetModalError}</span>
                      </div>
                    )}

                    <div>
                      <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                        Nueva Contraseña
                      </label>
                      <input
                        type="password"
                        required
                        minLength={6}
                        autoComplete="new-password"
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        placeholder="••••••••"
                        className="w-full px-4 py-3 rounded-xl border border-slate-200 focus:border-blue-600 focus:ring-2 focus:ring-blue-100 outline-none transition-all text-sm font-sans"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                        Confirmar Nueva Contraseña
                      </label>
                      <input
                        type="password"
                        required
                        minLength={6}
                        autoComplete="new-password"
                        value={confirmNewPassword}
                        onChange={(e) => setConfirmNewPassword(e.target.value)}
                        placeholder="••••••••"
                        className="w-full px-4 py-3 rounded-xl border border-slate-200 focus:border-blue-600 focus:ring-2 focus:ring-blue-100 outline-none transition-all text-sm font-sans"
                      />
                    </div>

                    <div className="pt-2">
                      <button
                        type="submit"
                        disabled={resetModalLoading}
                        className="w-full py-3.5 px-4 bg-blue-600 hover:bg-blue-700 text-white font-extrabold text-sm rounded-xl transition-all duration-200 shadow-lg shadow-blue-600/20 flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                      >
                        {resetModalLoading ? (
                          <>
                            <Loader2 size={18} className="animate-spin" />
                            <span>ACTUALIZANDO CONTRASEÑA...</span>
                          </>
                        ) : (
                          <>
                            <Check size={18} />
                            <span>GUARDAR NUEVA CONTRASEÑA</span>
                          </>
                        )}
                      </button>
                    </div>
                  </form>
                )}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

    </div>
  );
}

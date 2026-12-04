/**
 * Verificación de credenciales contra el servicio oficial de Salud Inteligente
 * (mismo servicio que usa SIIL). La contraseña nunca se guarda ni se registra:
 * sólo se reenvía a Salud Inteligente por HTTPS y se descarta.
 *
 * Flujo:
 *   1. POST {SALUD_INTELIGENTE_API_URL}/covid-19/v1/login { email, password }
 *      -> si responde con `token`, la cuenta es válida.
 *   2. (Opcional) POST /covid-19/v2/users/{user_id} con ese token para obtener
 *      nombre y foto. Si falla, se continúa con los datos básicos.
 */

export interface SaludInteligenteIdentity {
  externalUserId: string;
  email: string;
  fullName: string;
  photoUrl: string | null;
}

export type SaludInteligenteResult =
  | { ok: true; identity: SaludInteligenteIdentity }
  /** Correo o contraseña incorrectos (cuenta como intento fallido). */
  | { ok: false; reason: 'invalid' }
  /** El servicio no respondió o falló: NO cuenta como intento fallido. */
  | { ok: false; reason: 'unavailable' };

export interface SaludInteligenteOptions {
  baseUrl?: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

const DEFAULT_BASE_URL = 'https://api.fcs-monitoreo.com';
const DEFAULT_TIMEOUT_MS = 10_000;

export function saludInteligenteApiUrl(): string {
  return (process.env.SALUD_INTELIGENTE_API_URL || DEFAULT_BASE_URL).replace(/\/+$/, '');
}

function buildFullName(info: any, fallback: string): string {
  if (!info || typeof info.nombre !== 'string' || !info.nombre.trim()) return fallback;
  const parts = [info.nombre, info.paterno, info.materno].filter(
    (p) => typeof p === 'string' && p.trim()
  );
  return parts.join(' ').trim();
}

function buildPhotoUrl(info: any, baseUrl: string): string | null {
  const raw = info?.fotos?.perfil || info?.foto_perfil || info?.foto || info?.avatar;
  if (!raw || typeof raw !== 'string') return null;
  if (/^https:\/\//i.test(raw)) return raw;
  if (/^http:\/\//i.test(raw)) return null; // no se aceptan imágenes sin cifrar
  return `${baseUrl}/${raw.replace(/^\//, '')}`;
}

export async function verifySaludInteligenteCredentials(
  email: string,
  password: string,
  options: SaludInteligenteOptions = {}
): Promise<SaludInteligenteResult> {
  const baseUrl = (options.baseUrl || saludInteligenteApiUrl()).replace(/\/+$/, '');
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const doFetch = options.fetchImpl || fetch;

  let loginRes: Response;
  try {
    loginRes = await doFetch(`${baseUrl}/covid-19/v1/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ email, password }),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch {
    return { ok: false, reason: 'unavailable' };
  }

  // 5xx / 429: problema del servicio, no del usuario
  if (loginRes.status >= 500 || loginRes.status === 429) {
    return { ok: false, reason: 'unavailable' };
  }
  if (!loginRes.ok) {
    return { ok: false, reason: 'invalid' };
  }

  const data: any = await loginRes.json().catch(() => null);
  if (!data || typeof data.token !== 'string' || !data.token) {
    return { ok: false, reason: 'invalid' };
  }

  const externalUserId = data.user_id != null ? String(data.user_id) : '';
  const fallbackName =
    (typeof data.user_name === 'string' && data.user_name.trim()) || email.split('@')[0];

  let fullName = fallbackName;
  let photoUrl: string | null = null;

  if (externalUserId) {
    try {
      const userRes = await doFetch(
        `${baseUrl}/covid-19/v2/users/${encodeURIComponent(externalUserId)}`,
        {
          method: 'POST',
          headers: { Authorization: `Bearer ${data.token}`, Accept: 'application/json' },
          signal: AbortSignal.timeout(timeoutMs),
        }
      );
      if (userRes.ok) {
        const userData: any = await userRes.json().catch(() => null);
        const info = userData?.data;
        fullName = buildFullName(info, fallbackName);
        photoUrl = buildPhotoUrl(info, baseUrl);
      }
    } catch {
      // El perfil extendido es opcional
    }
  }

  return {
    ok: true,
    identity: { externalUserId, email, fullName, photoUrl },
  };
}

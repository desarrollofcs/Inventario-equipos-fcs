import { auth, getAppCheckToken } from '../lib/firebase';

/**
 * Enterprise API Client for Secure Backend Communication
 * 
 * Automatically attaches:
 * 1. Valid Firebase Authentication ID Tokens (Identity / Who is the user?)
 * 2. Firebase App Check Tokens (Attestation / Is the request from our legitimate app?)
 * 
 * Ensures strict compliance with backend security layers.
 */

export async function getAuthHeaders(extraHeaders: Record<string, string> = {}): Promise<Record<string, string>> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...extraHeaders,
  };

  // 1. Firebase Authentication ID Token
  const currentUser = auth.currentUser;
  if (currentUser) {
    try {
      const token = await currentUser.getIdToken();
      headers['Authorization'] = `Bearer ${token}`;
    } catch (err) {
      console.warn("No se pudo obtener el Firebase ID Token del usuario activo:", err);
    }
  }

  // 2. Firebase App Check Token (reCAPTCHA Enterprise)
  try {
    const appCheckToken = await getAppCheckToken();
    if (appCheckToken) {
      headers['X-Firebase-AppCheck'] = appCheckToken;
    }
  } catch (err) {
    console.debug("No se pudo obtener App Check token para encabezados:", err);
  }

  // 3. Encabezado de Sesión Concreta de Segundo Factor (Requirement #1 & #3)
  if (typeof window !== 'undefined') {
    const mfaSessionId = sessionStorage.getItem('mfaSessionId');
    if (mfaSessionId) {
      headers['X-MFA-Session'] = mfaSessionId;
    }
  }

  return headers;
}

export async function apiFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const headers = await getAuthHeaders(
    (init?.headers as Record<string, string>) || {}
  );

  return fetch(input, {
    ...init,
    headers,
  });
}


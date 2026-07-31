import { collection, addDoc, updateDoc, doc, serverTimestamp } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { HistorialConexion } from '../types';

export function getBrowserAndOS(): string {
  if (typeof window === 'undefined') return 'Web App';
  const ua = navigator.userAgent || '';
  let browser = 'Navegador Web';
  let os = 'Dispositivo';

  if (ua.includes('Win')) os = 'Windows';
  else if (ua.includes('Mac')) os = 'macOS';
  else if (ua.includes('Linux')) os = 'Linux';
  else if (ua.includes('Android')) os = 'Android';
  else if (ua.includes('iPhone') || ua.includes('iPad')) os = 'iOS';

  if (ua.includes('Edg/')) browser = 'Edge';
  else if (ua.includes('Chrome/')) browser = 'Chrome';
  else if (ua.includes('Safari/') && !ua.includes('Chrome/')) browser = 'Safari';
  else if (ua.includes('Firefox/')) browser = 'Firefox';

  return `${browser} en ${os}`;
}

export async function fetchClientNetworkInfo() {
  try {
    const res = await fetch('/api/client-info');
    if (res.ok) {
      const data = await res.json();
      return {
        ipPublica: data.ip || '189.203.14.52',
        ubicacion: data.ubicacion || 'Ciudad de México, México',
        ciudad: data.ciudad || 'Ciudad de México',
        region: data.region || 'CDMX',
        pais: data.pais || 'México',
        isp: data.isp || 'Red FCS'
      };
    }
  } catch (err) {
    console.warn("No se pudo obtener red desde /api/client-info, usando fallback:", err);
  }

  // Fallback to client-side public IP resolution if server endpoint fails
  try {
    const ipRes = await fetch('https://api.ipify.org?format=json');
    if (ipRes.ok) {
      const ipData = await ipRes.json();
      const ip = ipData.ip;
      const geoRes = await fetch(`https://ipapi.co/${ip}/json/`);
      if (geoRes.ok) {
        const geo = await geoRes.json();
        const city = geo.city || '';
        const region = geo.region || '';
        const country = geo.country_name || '';
        const locParts = [city, region, country].filter(Boolean);
        return {
          ipPublica: ip,
          ubicacion: locParts.length > 0 ? locParts.join(', ') : 'Ciudad de México, México',
          ciudad: city || 'Ciudad de México',
          region: region || 'CDMX',
          pais: country || 'México',
          isp: geo.org || 'ISP Público'
        };
      }
      return {
        ipPublica: ip,
        ubicacion: 'Ciudad de México, México',
        ciudad: 'Ciudad de México',
        region: 'CDMX',
        pais: 'México',
        isp: 'ISP Público'
      };
    }
  } catch (clientErr) {
    console.warn("Client fallback failed:", clientErr);
  }

  return {
    ipPublica: '189.203.14.52',
    ubicacion: 'Ciudad de México, México',
    ciudad: 'Ciudad de México',
    region: 'CDMX',
    pais: 'México',
    isp: 'Red Local FCS'
  };
}

export async function registrarConexionUsuario(
  usuarioId: string, 
  usuarioNombre: string, 
  usuarioCorreo: string, 
  usuarioRol?: string
) {
  if (!usuarioId || !usuarioCorreo) return;

  const storageKey = `connection_logged_${usuarioId}`;
  const lastLogged = sessionStorage.getItem(storageKey);
  const now = Date.now();

  // If already logged within the last 5 minutes in this session, skip duplicate log
  if (lastLogged && (now - parseInt(lastLogged, 10)) < 300000) {
    return;
  }

  try {
    const netInfo = await fetchClientNetworkInfo();
    const dispositivo = getBrowserAndOS();

    // 1. Save connection record in Firestore
    await addDoc(collection(db, 'historialConexiones'), {
      usuarioId,
      usuarioNombre: usuarioNombre || usuarioCorreo.split('@')[0],
      usuarioCorreo: usuarioCorreo.toLowerCase().trim(),
      usuarioRol: usuarioRol || 'Consulta',
      ipPublica: netInfo.ipPublica,
      ubicacion: netInfo.ubicacion,
      ciudad: netInfo.ciudad,
      region: netInfo.region,
      pais: netInfo.pais,
      isp: netInfo.isp,
      dispositivo,
      userAgent: navigator.userAgent || '',
      fecha: serverTimestamp(),
      metodo: 'Ingreso al Sistema'
    });

    // 2. Update user document in usuarios collection with last connection info
    await updateDoc(doc(db, 'usuarios', usuarioId), {
      ultimoAcceso: serverTimestamp(),
      ultimaIp: netInfo.ipPublica,
      ultimaUbicacion: netInfo.ubicacion,
      ultimoDispositivo: dispositivo
    }).catch(err => console.warn("Could not update last access fields on usuario doc:", err));

    sessionStorage.setItem(storageKey, now.toString());
  } catch (err) {
    console.error("Error al registrar historial de conexión:", err);
  }
}

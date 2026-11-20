import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { storage, auth } from '../lib/firebase';
import { apiFetch } from './apiClient';

/**
 * Servicio de carga y procesamiento resiliente de archivos, evidencias y documentos.
 * Maneja compresión de imágenes, codificación de PDFs y prevención de bloqueos
 * enviando los archivos al endpoint seguro del servidor /api/upload y retornando
 * URLs ligeras para no exceder los límites de Firestore.
 */

export interface ProcessedFileResult {
  url: string;
  fileName: string;
  fileSize: number;
  mimeType: string;
  isDataUrl: boolean;
}

/**
 * Comprime y escala imágenes en el navegador mediante HTML5 Canvas
 * para mantener un peso ligero (80KB - 200KB) preservando gran nitidez.
 */
export async function compressImage(
  file: File, 
  maxWidth = 1280, 
  maxHeight = 1280, 
  quality = 0.82
): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Error al leer la imagen'));
    reader.onload = (e) => {
      const img = new Image();
      img.onerror = () => reject(new Error('Error al decodificar la imagen'));
      img.onload = () => {
        try {
          const canvas = document.createElement('canvas');
          let { width, height } = img;

          if (width > height) {
            if (width > maxWidth) {
              height = Math.round((height * maxWidth) / width);
              width = maxWidth;
            }
          } else {
            if (height > maxHeight) {
              width = Math.round((width * maxHeight) / height);
              height = maxHeight;
            }
          }

          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve(e.target?.result as string);
            return;
          }

          // Dibujar con suavizado
          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = 'high';
          ctx.drawImage(img, 0, 0, width, height);

          // Si el archivo original era PNG con transparencias, mantener png si es liviano
          const isPng = file.type === 'image/png';
          const format = isPng ? 'image/png' : 'image/jpeg';
          const dataUrl = canvas.toDataURL(format, quality);

          // Si el PNG pesa más de 500KB, convertir a JPEG para ahorrar espacio
          if (isPng && dataUrl.length > 500 * 1024) {
            const jpegUrl = canvas.toDataURL('image/jpeg', quality);
            resolve(jpegUrl);
          } else {
            resolve(dataUrl);
          }
        } catch (err) {
          console.warn('[FileUpload] Error en canvas resize, usando original:', err);
          resolve(e.target?.result as string);
        }
      };
      img.src = e.target?.result as string;
    };
    reader.readAsDataURL(file);
  });
}

/**
 * Lee un archivo (PDF u otro documento) y lo convierte a Data URL Base64
 */
export async function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Error al leer el archivo'));
    reader.onload = () => resolve(reader.result as string);
    reader.readAsDataURL(file);
  });
}

/**
 * Procesa y almacena un archivo (imagen, PDF o documento) de manera resiliente.
 * 1. Comprime imágenes automáticamente para ahorrar espacio.
 * 2. Prepara la versión Data URL garantizada.
 * 3. Intenta subir a Firebase Storage con un timeout estricto de 2s.
 * 4. Si Firebase Storage no está disponible o falla, utiliza de inmediato el Data URL
 *    sin dejar la interfaz colgada en 'Subiendo...'.
 */
export async function processAndUploadFile(
  file: File,
  storageFolder: string,
  options: {
    maxSizeMB?: number;
    timeoutMs?: number;
    skipStorage?: boolean;
  } = {}
): Promise<ProcessedFileResult> {
  const maxSizeMB = options.maxSizeMB || 15;
  const timeoutMs = options.timeoutMs || 2500;
  const isImage = file.type.startsWith('image/');
  const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');

  // Validación de tamaño máximo de archivo
  const fileSizeMB = file.size / (1024 * 1024);
  if (fileSizeMB > maxSizeMB) {
    throw new Error(
      `El archivo seleccionado (${fileSizeMB.toFixed(1)} MB) excede el tamaño máximo permitido (${maxSizeMB} MB). Por favor selecciona un archivo más ligero.`
    );
  }

  let finalDataUrl = '';
  if (isImage) {
    // Comprimir imagen a dimensiones optimizadas para fluidez y nitidez
    finalDataUrl = await compressImage(file, 1280, 1280, 0.78);
  } else {
    // Para PDFs u otros documentos, leer como Data URL
    finalDataUrl = await readFileAsDataUrl(file);
  }

  // 1. PRIORIDAD: Subir al endpoint del servidor backend /api/upload
  // Esto genera una URL liviana ("/api/files/...") evitando que documentos de más de 1MB bloqueen Firestore
  try {
    const token = await auth.currentUser?.getIdToken();
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }

    const controller = new AbortController();
    const abortTimeout = setTimeout(() => controller.abort(), 12000);

    const res = await fetch('/api/upload', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        data: finalDataUrl,
        fileName: file.name,
        mimeType: file.type || (isPdf ? 'application/pdf' : 'application/octet-stream'),
        folder: storageFolder
      }),
      signal: controller.signal
    });

    clearTimeout(abortTimeout);

    if (res.ok) {
      const result = await res.json();
      if (result.url) {
        return {
          url: result.url,
          fileName: result.fileName || file.name,
          fileSize: result.fileSize || file.size,
          mimeType: result.mimeType || file.type || (isPdf ? 'application/pdf' : 'application/octet-stream'),
          isDataUrl: false
        };
      }
    } else {
      console.warn('[FileUpload] /api/upload respondió con status:', res.status);
    }
  } catch (apiErr) {
    console.warn('[FileUpload] No se pudo conectar a /api/upload, evaluando alternativas:', apiErr);
  }

  // 2. Si /api/upload no estuvo disponible y hay Firebase Storage configurado
  if (!options.skipStorage && storage) {
    try {
      const sanitizedName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
      const storagePath = `${storageFolder}/${Date.now()}_${sanitizedName}`;
      const storageRef = ref(storage, storagePath);

      const uploadPromise = uploadBytes(storageRef, file).then(() => getDownloadURL(storageRef));
      const timeoutPromise = new Promise<string>((_, reject) =>
        setTimeout(() => reject(new Error('Storage timeout')), timeoutMs)
      );

      const cloudUrl = await Promise.race([uploadPromise, timeoutPromise]);
      if (cloudUrl) {
        return {
          url: cloudUrl,
          fileName: file.name,
          fileSize: file.size,
          mimeType: file.type || (isPdf ? 'application/pdf' : 'application/octet-stream'),
          isDataUrl: false
        };
      }
    } catch (storageErr) {
      console.info('[FileUpload] Firebase Storage no disponible:', storageErr);
    }
  }

  // 3. Respaldo de contingencia: Data URL (Solo permitido si pesa menos de 650KB para no saturar Firestore)
  if (finalDataUrl.length <= 650000) {
    return {
      url: finalDataUrl,
      fileName: file.name,
      fileSize: file.size,
      mimeType: file.type || (isPdf ? 'application/pdf' : 'application/octet-stream'),
      isDataUrl: true
    };
  }

  // Si supera los 650KB y no se pudo subir al servidor, prevenir que Firestore se congele
  throw new Error(
    `No fue posible subir el archivo (${(file.size / 1024 / 1024).toFixed(1)} MB) al servidor. Por favor verifica tu conexión de red o selecciona un archivo menor a 2 MB.`
  );
}

/**
 * Convierte un Data URL Base64 a un objeto Blob nativo
 */
export function dataUrlToBlob(dataUrl: string): Blob {
  const parts = dataUrl.split(',');
  const mimeMatch = parts[0].match(/:(.*?);/);
  const mimeType = mimeMatch ? mimeMatch[1] : 'application/octet-stream';
  const binaryString = atob(parts[1]);
  const len = binaryString.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType });
}

/**
 * Abre o descarga un archivo de evidencia o documento de manera segura en cualquier navegador.
 * Evita el bloqueo de Chrome: 'Not allowed to navigate top frame to data URL' convirtiendo
 * automáticamente los Data URLs a Object URLs (Blob).
 * Para rutas protegidas (/api/files/...), realiza la petición autenticada con Bearer token y MFA.
 */
export async function openDocumentOrEvidence(url: string, fileName = 'documento_soporte'): Promise<void> {
  if (!url) return;

  try {
    if (url.startsWith('data:')) {
      const blob = dataUrlToBlob(url);
      const blobUrl = URL.createObjectURL(blob);
      
      const newWin = window.open(blobUrl, '_blank', 'noopener,noreferrer');
      if (!newWin || newWin.closed || typeof newWin.closed === 'undefined') {
        const link = document.createElement('a');
        link.href = blobUrl;
        link.download = fileName;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
      }
      setTimeout(() => URL.revokeObjectURL(blobUrl), 60000);
    } else if (url.startsWith('/api/files/') || url.startsWith('http://') || url.startsWith('https://')) {
      // Si es una ruta interna protegida o recurso directo
      if (url.startsWith('/api/files/')) {
        const res = await apiFetch(url);
        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          let errMsg = errData.message;
          if (!errMsg) {
            if (res.status === 401) errMsg = 'Sesión no autenticada. Inicia sesión para acceder.';
            else if (res.status === 403) errMsg = 'Acceso denegado: No tienes autorización o el enlace ha expirado.';
            else if (res.status === 404) errMsg = 'El archivo solicitado no existe en el servidor.';
            else errMsg = `Error ${res.status}: No fue posible acceder al archivo.`;
          }
          throw new Error(errMsg);
        }
        const blob = await res.blob();
        const blobUrl = URL.createObjectURL(blob);
        const newWin = window.open(blobUrl, '_blank', 'noopener,noreferrer');
        if (!newWin || newWin.closed || typeof newWin.closed === 'undefined') {
          const link = document.createElement('a');
          link.href = blobUrl;
          link.download = fileName;
          document.body.appendChild(link);
          link.click();
          document.body.removeChild(link);
        }
        setTimeout(() => URL.revokeObjectURL(blobUrl), 60000);
      } else {
        window.open(url, '_blank', 'noopener,noreferrer');
      }
    } else {
      window.open(url, '_blank', 'noopener,noreferrer');
    }
  } catch (err: any) {
    console.error('[FileUpload] Error al abrir documento:', err);
    alert(err.message || 'No fue posible abrir el archivo solicitado.');
  }
}

import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { storage } from '../lib/firebase';

/**
 * Servicio de carga y procesamiento resiliente de archivos, evidencias y documentos.
 * Maneja compresión de imágenes, codificación de PDFs y prevención de bloqueos
 * cuando el bucket de Firebase Storage no está disponible o no responde.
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
  const maxSizeMB = options.maxSizeMB || 3.5;
  const timeoutMs = options.timeoutMs || 2000;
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
    // Comprimir imagen a dimensiones optimizadas
    finalDataUrl = await compressImage(file, 1280, 1280, 0.82);
  } else {
    // Para PDFs u otros documentos, leer como Data URL
    finalDataUrl = await readFileAsDataUrl(file);
  }

  let finalUrl = finalDataUrl;
  let isDataUrl = true;

  // Si no se solicita omitir storage, intentar subir a Firebase Storage con timeout corto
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
        finalUrl = cloudUrl;
        isDataUrl = false;
      }
    } catch (storageErr) {
      // Firebase Storage no disponible o bucket inexistente; el fallback en Data URL garantiza que el reporte no se pierda
      console.info('[FileUpload] Firebase Storage no disponible o timeout superado, utilizando almacenamiento integrado:', storageErr);
      finalUrl = finalDataUrl;
      isDataUrl = true;
    }
  }

  return {
    url: finalUrl,
    fileName: file.name,
    fileSize: file.size,
    mimeType: file.type || (isPdf ? 'application/pdf' : 'application/octet-stream'),
    isDataUrl
  };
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
 */
export function openDocumentOrEvidence(url: string, fileName = 'documento_soporte'): void {
  if (!url) return;

  try {
    if (url.startsWith('data:')) {
      const blob = dataUrlToBlob(url);
      const blobUrl = URL.createObjectURL(blob);
      
      // Intentar abrir en nueva pestaña
      const newWin = window.open(blobUrl, '_blank', 'noopener,noreferrer');
      
      // Si el navegador bloqueó la ventana emergente, forzar descarga como respaldo
      if (!newWin || newWin.closed || typeof newWin.closed === 'undefined') {
        const link = document.createElement('a');
        link.href = blobUrl;
        link.download = fileName;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
      }

      // Liberar memoria después de un minuto
      setTimeout(() => URL.revokeObjectURL(blobUrl), 60000);
    } else {
      window.open(url, '_blank', 'noopener,noreferrer');
    }
  } catch (err) {
    console.error('[FileUpload] Error al abrir documento:', err);
    // Como último recurso, intentar descarga mediante link
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    link.target = '_blank';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }
}

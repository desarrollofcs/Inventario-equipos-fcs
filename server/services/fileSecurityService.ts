import crypto from "crypto";
import path from "path";
import fs from "fs";
import { Firestore as AdminFirestore } from "firebase-admin/firestore";
import { UserProfileScope } from "../middleware/authorize";

export interface FileValidationResult {
  valid: boolean;
  error?: string;
  detectedMime?: string;
  extension?: string;
  sanitizedOriginalName?: string;
  uniqueFileName?: string;
}

const ALLOWED_EXTENSIONS: Record<string, string> = {
  ".pdf": "application/pdf",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
};

const MAX_FILE_SIZE_BYTES = 15 * 1024 * 1024; // 15MB

// Signatures (Magic Bytes)
function detectMagicBytes(buf: Buffer): string | null {
  if (buf.length >= 4 && buf[0] === 0x25 && buf[1] === 0x50 && buf[2] === 0x44 && buf[3] === 0x46) {
    return "application/pdf";
  }
  if (buf.length >= 3 && buf[0] === 0xFF && buf[1] === 0xD8 && buf[2] === 0xFF) {
    return "image/jpeg";
  }
  if (
    buf.length >= 8 &&
    buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4E && buf[3] === 0x47 &&
    buf[4] === 0x0D && buf[5] === 0x0A && buf[6] === 0x1A && buf[7] === 0x0A
  ) {
    return "image/png";
  }
  if (buf.length >= 4 && buf[0] === 0x50 && buf[1] === 0x4B && buf[2] === 0x03 && buf[3] === 0x04) {
    return "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
  }
  return null;
}

/**
 * Checks for dangerous embedded code (HTML, SVG active tags, scripts, executables)
 */
function containsMaliciousPayload(buf: Buffer): boolean {
  // Check the first 8KB for text-based injection or executable headers
  const sampleSize = Math.min(buf.length, 8192);
  const sample = buf.subarray(0, sampleSize);

  // Check for Windows executable MZ header or Linux ELF
  if (sample.length >= 2 && sample[0] === 0x4D && sample[1] === 0x5A) return true; // MZ (.exe)
  if (sample.length >= 4 && sample[0] === 0x7F && sample[1] === 0x45 && sample[2] === 0x4C && sample[3] === 0x46) return true; // ELF

  const text = sample.toString("utf8").toLowerCase();
  const dangerousPatterns = [
    "<script",
    "</script>",
    "<html",
    "<!doctype",
    "<svg",
    "onload=",
    "onerror=",
    "javascript:",
    "vbscript:",
    "<?php",
    "<% ",
    "eval(",
    "system(",
    "exec(",
    "passthru(",
    "/bin/sh",
    "/bin/bash",
    "cmd.exe",
    "powershell"
  ];

  return dangerousPatterns.some((pattern) => text.includes(pattern));
}

/**
 * Validates file format, magic bytes, extension, size, and content safety.
 */
export function validateAndInspectFile(
  buffer: Buffer,
  originalFileName: string
): FileValidationResult {
  if (!buffer || buffer.length === 0) {
    return { valid: false, error: "El archivo está vacío." };
  }

  if (buffer.length > MAX_FILE_SIZE_BYTES) {
    return {
      valid: false,
      error: `El archivo excede el tamaño máximo permitido de 15MB (tamaño actual: ${(buffer.length / (1024 * 1024)).toFixed(1)}MB).`
    };
  }

  const cleanName = path.basename(originalFileName || "archivo").replace(/[^a-zA-Z0-9._-]/g, "_");
  const ext = path.extname(cleanName).toLowerCase();

  const expectedMime = ALLOWED_EXTENSIONS[ext];
  if (!expectedMime) {
    return {
      valid: false,
      error: `Extensión de archivo no permitida ('${ext}'). Solo se aceptan documentos PDF (.pdf), imágenes (.jpg, .png) y plantillas (.xlsx).`
    };
  }

  const detectedMime = detectMagicBytes(buffer);
  if (!detectedMime || detectedMime !== expectedMime) {
    return {
      valid: false,
      error: "El contenido real del archivo no coincide con su extensión o es un formato no admitido."
    };
  }

  if (containsMaliciousPayload(buffer)) {
    return {
      valid: false,
      error: "El archivo contiene código ejecutable o scripts prohibidos por la política de seguridad."
    };
  }

  // Generate cryptographically random filename
  const randomId = crypto.randomUUID();
  const uniqueFileName = `${randomId}${ext}`;

  return {
    valid: true,
    detectedMime,
    extension: ext,
    sanitizedOriginalName: cleanName,
    uniqueFileName
  };
}

/**
 * Validates if the authenticated user has authorization to access/download a given file.
 */
export async function authorizeFileAccess(
  userProfile: UserProfileScope,
  folder: string,
  fileName: string,
  getAdminDb: () => AdminFirestore
): Promise<{ allowed: boolean; reason?: string }> {
  // Administrators and Soporte TI have operational fleet access
  if (userProfile.isAdmin || userProfile.isSupport) {
    return { allowed: true };
  }

  // If Consulta, verify against the actual record in Firestore
  const db = getAdminDb();

  try {
    // Check if file is registered in _uploaded_files
    const snap = await db.collection("_uploaded_files")
      .where("uniqueFileName", "==", fileName)
      .limit(1)
      .get();

    if (!snap.empty) {
      const fileDoc = snap.docs[0].data();
      // If uploaded by this user
      if (fileDoc.uploadedByUid === userProfile.uid) {
        return { allowed: true };
      }

      // Check equipment association
      if (fileDoc.equipoId) {
        const eqSnap = await db.collection("equipos").doc(fileDoc.equipoId).get();
        if (eqSnap.exists) {
          const eqData = eqSnap.data() || {};
          const userArea = (userProfile.area || "").trim().toLowerCase();
          const eqArea = (eqData.area || "").trim().toLowerCase();
          const isAssigned = eqData.usuarioAsignadoId === userProfile.uid;
          if (isAssigned || (userArea && eqArea && userArea === eqArea)) {
            return { allowed: true };
          }
        }
      }

      // Check ticket association
      if (fileDoc.ticketId) {
        const ticketSnap = await db.collection("tickets").doc(fileDoc.ticketId).get();
        if (ticketSnap.exists) {
          const ticketData = ticketSnap.data() || {};
          if (ticketData.creadoPor === userProfile.uid || ticketData.usuarioEmail === userProfile.correo) {
            return { allowed: true };
          }
        }
      }
    }
  } catch (err: any) {
    console.warn("[FileSecurity] Error verificando alcance del archivo:", err.message);
  }

  // General public assets like logos
  if (folder === "general" && (fileName.includes("logo") || fileName.includes("header"))) {
    return { allowed: true };
  }

  return {
    allowed: false,
    reason: "No cuentas con autorización para acceder a este archivo adjunto fuera de tu alcance."
  };
}

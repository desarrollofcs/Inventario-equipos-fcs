import crypto from "crypto";
import path from "path";
import fs from "fs";
import { Firestore as AdminFirestore } from "firebase-admin/firestore";
import { getFirebaseAdminStorage } from "../lib/firebaseAdmin";

const DEFAULT_URL_EXPIRY_MS = 15 * 60 * 1000; // 15 minutes
const CHUNK_SIZE_BYTES = 400 * 1024; // 400KB per chunk to strictly respect Firestore's 1MB limit

function getSignedUrlSecret(): string {
  const secret = process.env.ATTACHMENT_SECRET || process.env.SIGNED_URL_SECRET;
  if (!secret || secret.trim().length < 16) {
    throw new Error(
      "CONFIGURATION_ERROR: ATTACHMENT_SECRET no configurada o insuficiente (se requieren al menos 16 caracteres para firma criptográfica)."
    );
  }
  return secret.trim();
}

export interface StoredAttachment {
  buffer: Buffer;
  mimeType: string;
  size: number;
}

/**
 * Enterprise Persistent Attachment Storage Service
 * 
 * - Replaces local container-ephemeral filesystem storage.
 * - Stores private persistent attachments in Cloud Storage as primary, or chunked Firestore documents.
 * - Enforces secure cryptographic secret configuration for short-lived signed URLs.
 * - Migrates existing local attachments to persistent storage.
 */
export class AttachmentStorageService {
  constructor(private getAdminDb: () => AdminFirestore) {}

  /**
   * Persistently saves a file to private storage.
   */
  async saveAttachment(
    folder: string,
    fileName: string,
    buffer: Buffer,
    mimeType: string,
    metadata: {
      uploadedByUid: string;
      uploadedByEmail?: string;
      originalName?: string;
      equipoId?: string;
      ticketId?: string;
    }
  ): Promise<{ storagePath: string; size: number }> {
    const db = this.getAdminDb();
    const safeFolder = folder.replace(/[^a-zA-Z0-9_-]/g, "_");
    const uniqueFileName = fileName.replace(/[^a-zA-Z0-9._-]/g, "_");

    let savedToBucket = false;

    // 1. Primary: Persistent Google Cloud Storage
    try {
      const storage = getFirebaseAdminStorage();
      const bucket = storage.bucket();
      if (bucket) {
        const fileRef = bucket.file(`attachments/${safeFolder}/${uniqueFileName}`);
        await fileRef.save(buffer, {
          metadata: {
            contentType: mimeType,
            metadata: {
              uploadedByUid: metadata.uploadedByUid,
              originalName: metadata.originalName || uniqueFileName
            }
          },
          resumable: false,
          private: true
        });
        savedToBucket = true;
      }
    } catch (gcsErr: any) {
      console.debug("[AttachmentStorage] Cloud Storage bucket no disponible; guardando en almacenamiento dividido en chunks:", gcsErr.message);
    }

    // 2. Fallback / Synchronized Persistent Store with chunking (Max 400KB per chunk to prevent >1MB error)
    try {
      const totalChunks = Math.ceil(buffer.length / CHUNK_SIZE_BYTES) || 1;
      const docRef = db.collection("_uploaded_files_data").doc(uniqueFileName);

      await docRef.set({
        fileName: uniqueFileName,
        folder: safeFolder,
        mimeType,
        totalSize: buffer.length,
        totalChunks,
        chunkSize: CHUNK_SIZE_BYTES,
        uploadedByUid: metadata.uploadedByUid,
        savedToBucket,
        updatedAt: new Date().toISOString()
      });

      // Write each chunk in a subcollection
      for (let i = 0; i < totalChunks; i++) {
        const start = i * CHUNK_SIZE_BYTES;
        const end = Math.min(buffer.length, start + CHUNK_SIZE_BYTES);
        const chunkBuffer = buffer.subarray(start, end);

        await docRef.collection("chunks").doc(String(i).padStart(4, "0")).set({
          chunkIndex: i,
          data: chunkBuffer.toString("base64"),
          size: chunkBuffer.length
        });
      }
    } catch (dbErr: any) {
      console.error("[AttachmentStorage] Error persistiendo chunks en Firestore:", dbErr.message);
      if (!savedToBucket) {
        throw new Error("No fue posible persistir el archivo en el almacenamiento privado seguro.");
      }
    }

    // 3. Register metadata in _uploaded_files for access control & traceability
    await db.collection("_uploaded_files").doc(uniqueFileName).set({
      uniqueFileName,
      folder: safeFolder,
      originalName: metadata.originalName || uniqueFileName,
      mimeType,
      fileSize: buffer.length,
      uploadedByUid: metadata.uploadedByUid,
      uploadedByEmail: metadata.uploadedByEmail || "",
      equipoId: metadata.equipoId || null,
      ticketId: metadata.ticketId || null,
      createdAt: new Date().toISOString()
    }, { merge: true });

    return {
      storagePath: `/api/files/${safeFolder}/${uniqueFileName}`,
      size: buffer.length
    };
  }

  /**
   * Retrieves an attachment from persistent storage.
   */
  async getAttachment(folder: string, fileName: string): Promise<StoredAttachment | null> {
    const db = this.getAdminDb();
    const safeFolder = folder.replace(/[^a-zA-Z0-9_-]/g, "_");
    const uniqueFileName = fileName.replace(/[^a-zA-Z0-9._-]/g, "_");

    // 1. Try reading from chunked Firestore store
    try {
      const docSnap = await db.collection("_uploaded_files_data").doc(uniqueFileName).get();
      if (docSnap.exists) {
        const meta = docSnap.data()!;
        const totalChunks = meta.totalChunks || 1;
        const chunkSnaps = await docSnap.ref.collection("chunks").orderBy("chunkIndex").get();

        if (!chunkSnaps.empty && chunkSnaps.size === totalChunks) {
          const buffers: Buffer[] = [];
          for (const doc of chunkSnaps.docs) {
            const chunkData = doc.data().data;
            if (chunkData) {
              buffers.push(Buffer.from(chunkData, "base64"));
            }
          }
          const fullBuffer = Buffer.concat(buffers);
          return {
            buffer: fullBuffer,
            mimeType: meta.mimeType || "application/octet-stream",
            size: meta.totalSize || fullBuffer.length
          };
        }
      }
    } catch (err: any) {
      console.warn("[AttachmentStorage] Error leyendo chunks desde Firestore:", err.message);
    }

    // 2. Try reading from Cloud Storage bucket
    try {
      const storage = getFirebaseAdminStorage();
      const bucket = storage.bucket();
      if (bucket) {
        const fileRef = bucket.file(`attachments/${safeFolder}/${uniqueFileName}`);
        const [exists] = await fileRef.exists();
        if (exists) {
          const [buffer] = await fileRef.download();
          const [metadata] = await fileRef.getMetadata();
          return {
            buffer,
            mimeType: metadata.contentType || "application/octet-stream",
            size: buffer.length
          };
        }
      }
    } catch (gcsErr: any) {
      console.warn("[AttachmentStorage] Error descargando desde Cloud Storage:", gcsErr.message);
    }

    return null;
  }

  /**
   * Generates a cryptographically signed HMAC token for short-lived access (e.g. 15 mins).
   * Strictly enforces configured secret with no fallback hardcoded key.
   */
  generateSignedDownloadToken(
    folder: string,
    fileName: string,
    uid: string,
    durationMs: number = DEFAULT_URL_EXPIRY_MS
  ): { token: string; expiresAt: number; signedUrl: string } {
    const secret = getSignedUrlSecret();
    const expiresAt = Date.now() + durationMs;
    const safeFolder = folder.replace(/[^a-zA-Z0-9_-]/g, "_");
    const safeName = fileName.replace(/[^a-zA-Z0-9._-]/g, "_");

    const payload = `${safeFolder}:${safeName}:${uid}:${expiresAt}`;
    const signature = crypto
      .createHmac("sha256", secret)
      .update(payload)
      .digest("hex");

    const token = Buffer.from(`${payload}:${signature}`).toString("base64url");
    const signedUrl = `/api/files/download/${token}`;

    return { token, expiresAt, signedUrl };
  }

  /**
   * Validates a signed download token.
   */
  verifySignedDownloadToken(token: string): {
    valid: boolean;
    folder?: string;
    fileName?: string;
    uid?: string;
    error?: string;
  } {
    try {
      const secret = getSignedUrlSecret();
      const raw = Buffer.from(token, "base64url").toString("utf8");
      const parts = raw.split(":");
      if (parts.length !== 5) {
        return { valid: false, error: "TOKEN_MALFORMED" };
      }

      const [folder, fileName, uid, expStr, sig] = parts;
      const expiresAt = Number(expStr);

      if (isNaN(expiresAt) || Date.now() > expiresAt) {
        return { valid: false, error: "TOKEN_EXPIRED" };
      }

      const payload = `${folder}:${fileName}:${uid}:${expiresAt}`;
      const expectedSig = crypto
        .createHmac("sha256", secret)
        .update(payload)
        .digest("hex");

      const sigBuf = Buffer.from(sig, "hex");
      const expectedSigBuf = Buffer.from(expectedSig, "hex");

      if (sigBuf.length !== expectedSigBuf.length || !crypto.timingSafeEqual(sigBuf, expectedSigBuf)) {
        return { valid: false, error: "INVALID_SIGNATURE" };
      }

      return { valid: true, folder, fileName, uid };
    } catch (err: any) {
      return { valid: false, error: err.message || "TOKEN_VERIFICATION_FAILED" };
    }
  }

  /**
   * Scans existing local uploads directory and migrates all files to persistent storage.
   */
  async migrateExistingLocalFiles(uploadsDir: string): Promise<{ migrated: number; errors: number }> {
    let migrated = 0;
    let errors = 0;

    if (!fs.existsSync(uploadsDir)) {
      return { migrated: 0, errors: 0 };
    }

    try {
      const entries = fs.readdirSync(uploadsDir, { withFileTypes: true });
      for (const entry of entries) {
        if (entry.isDirectory()) {
          const folder = entry.name;
          const folderPath = path.join(uploadsDir, folder);
          const files = fs.readdirSync(folderPath);

          for (const file of files) {
            try {
              const filePath = path.join(folderPath, file);
              const stat = fs.statSync(filePath);
              if (stat.isFile()) {
                const buffer = fs.readFileSync(filePath);
                const ext = path.extname(file).toLowerCase();
                let mimeType = "application/octet-stream";
                if (ext === ".pdf") mimeType = "application/pdf";
                else if (ext === ".png") mimeType = "image/png";
                else if (ext === ".jpg" || ext === ".jpeg") mimeType = "image/jpeg";
                else if (ext === ".xlsx") mimeType = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

                await this.saveAttachment(folder, file, buffer, mimeType, {
                  uploadedByUid: "system-migration",
                  originalName: file
                });
                migrated++;
              }
            } catch (fileErr: any) {
              console.warn(`[AttachmentStorage] Error migrando archivo ${file}:`, fileErr.message);
              errors++;
            }
          }
        }
      }
    } catch (err: any) {
      console.warn("[AttachmentStorage] Error en migración de archivos locales:", err.message);
    }

    return { migrated, errors };
  }
}

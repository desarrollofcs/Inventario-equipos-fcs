import crypto from "crypto";

export interface EncryptedPayload {
  ciphertext: string;
  iv: string;
  tag: string;
  encryptionVersion: number;
  keyVersion?: string;
  algorithm: string;
}

/**
 * Enterprise Application-Level Encryption Service
 * 
 * Provides authenticated encryption (AES-256-GCM) with forward-compatibility
 * for Google Cloud KMS envelope encryption.
 * 
 * Strict Security Principles:
 * 1. NEVER hardcodes secret keys.
 * 2. Operates 100% on the server-side (Node.js / Express / Cloud Run).
 * 3. Sanitizes all error messages (never returns raw ciphertexts or keys in errors).
 * 4. Includes logical versioning (encryptionVersion: 1) for seamless future key rotation.
 */
export class EncryptionService {
  private static readonly CURRENT_VERSION = 1;
  private static readonly ALGORITHM = "aes-256-gcm";

  /**
   * Retrieves the 256-bit encryption key securely from environment / Cloud KMS.
   * Throws a sanitized error if configuration is absent.
   */
  private static getMasterKey(): Buffer {
    const rawKey = process.env.APP_ENCRYPTION_KEY || process.env.KMS_DATA_KEY;
    if (!rawKey) {
      // In production with KMS, Key Management Service decrypts the data key via Cloud Run IAM.
      // If not configured, we prevent silent unauthenticated operations with a clean message.
      throw new Error("El servicio de cifrado requiere configuración de clave (APP_ENCRYPTION_KEY / Google Cloud KMS).");
    }

    // Ensure 32-byte length for AES-256
    return crypto.createHash("sha256").update(rawKey).digest();
  }

  /**
   * Encrypts a sensitive string field using authenticated AES-256-GCM.
   */
  public static encrypt(plainText: string, keyVersionId: string = "v1"): EncryptedPayload {
    if (!plainText || typeof plainText !== "string") {
      throw new Error("Dato de entrada inválido para cifrado.");
    }

    try {
      const key = this.getMasterKey();
      // Unique 96-bit (12 bytes) IV per NIST SP 800-38D recommendation for GCM
      const iv = crypto.randomBytes(12);
      const cipher = crypto.createCipheriv(this.ALGORITHM, key, iv);

      let encrypted = cipher.update(plainText, "utf8", "base64");
      encrypted += cipher.final("base64");
      const authTag = cipher.getAuthTag().toString("base64");

      return {
        ciphertext: encrypted,
        iv: iv.toString("base64"),
        tag: authTag,
        encryptionVersion: this.CURRENT_VERSION,
        keyVersion: keyVersionId,
        algorithm: this.ALGORITHM,
      };
    } catch (err: any) {
      console.error("Error en operación de cifrado:", err.message);
      throw new Error("No fue posible cifrar el campo solicitado.");
    }
  }

  /**
   * Decrypts an EncryptedPayload back into plaintext after validating authentication tag.
   */
  public static decrypt(payload: EncryptedPayload): string {
    if (!payload || !payload.ciphertext || !payload.iv || !payload.tag) {
      throw new Error("Estructura de datos cifrados inválida.");
    }

    try {
      const key = this.getMasterKey();
      const iv = Buffer.from(payload.iv, "base64");
      const authTag = Buffer.from(payload.tag, "base64");

      const decipher = crypto.createDecipheriv(this.ALGORITHM, key, iv);
      decipher.setAuthTag(authTag);

      let decrypted = decipher.update(payload.ciphertext, "base64", "utf8");
      decrypted += decipher.final("utf8");

      return decrypted;
    } catch (err: any) {
      console.error("Error en operación de descifrado:", err.message);
      // Sanitized generic message, never disclosing keys or ciphertext in error output
      throw new Error("No fue posible descifrar el campo solicitado.");
    }
  }

  /**
   * Helper to verify if an object matches the EncryptedPayload structure.
   */
  public static isEncrypted(value: any): value is EncryptedPayload {
    return (
      typeof value === "object" &&
      value !== null &&
      typeof value.ciphertext === "string" &&
      typeof value.iv === "string" &&
      typeof value.tag === "string" &&
      typeof value.encryptionVersion === "number"
    );
  }
}

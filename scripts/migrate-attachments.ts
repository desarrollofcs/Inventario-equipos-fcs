/**
 * Script de Migración de Adjuntos Locales a Almacenamiento Persistente Privado
 * 
 * Uso:
 *   npx tsx scripts/migrate-attachments.ts
 * 
 * Este script escanea todos los archivos ubicados en el almacenamiento local efímero ('uploads/'),
 * los transfiere al almacenamiento persistente privado (Cloud Storage / Firestore _uploaded_files_data),
 * registra su metadata en '_uploaded_files' y asegura que no se pierda ningún documento o evidencia.
 */

import path from "path";
import { getFirebaseAdminDb } from "../server/lib/firebaseAdmin";
import { AttachmentStorageService } from "../server/services/attachmentStorageService";

async function runMigration() {
  console.log("==========================================================");
  console.log("📦 INICIANDO MIGRACIÓN DE ADJUNTOS A ALMACENAMIENTO PRIVADO");
  console.log("==========================================================");

  const uploadsDir = path.resolve(process.cwd(), "uploads");
  const db = getFirebaseAdminDb();
  const storageService = new AttachmentStorageService(() => db);

  console.log(`Directorio origen: ${uploadsDir}`);
  const result = await storageService.migrateExistingLocalFiles(uploadsDir);

  console.log(`\n✅ Migración completada:`);
  console.log(`   - Archivos migrados exitosamente: ${result.migrated}`);
  console.log(`   - Errores de lectura o migración: ${result.errors}`);
  console.log("==========================================================");
}

runMigration().catch((err) => {
  console.error("❌ Error fatal durante la migración de adjuntos:", err);
  process.exit(1);
});

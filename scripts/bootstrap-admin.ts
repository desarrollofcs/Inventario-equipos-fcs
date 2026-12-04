/**
 * Script de Recuperación Administrativa Segura (CLI)
 * 
 * Uso desde Cloud Run / Entorno Autorizado:
 *   npx tsx scripts/bootstrap-admin.ts <email>
 * 
 * Este script reemplaza accesos inseguros por contraseña alternativa (ADMIN_BYPASS_PASSWORD).
 * Utiliza exclusivamente el Firebase Admin SDK con credenciales de infraestructura seguras (GCP ADC).
 */

import { getFirebaseAdminAuth, getFirebaseAdminDb } from "../server/lib/firebaseAdmin";

async function main() {
  const targetEmail = process.argv[2]?.trim().toLowerCase();

  if (!targetEmail) {
    console.error("Uso: npx tsx scripts/bootstrap-admin.ts <correo_administrador>");
    process.exit(1);
  }

  console.log(`[BOOTSTRAP-ADMIN] Iniciando aprovisionamiento administrativo para: ${targetEmail}`);

  // Misma app y base de datos con nombre (firestoreDatabaseId) que usa el servidor
  const auth = getFirebaseAdminAuth();
  const db = getFirebaseAdminDb();

  try {
    let userRecord;
    try {
      userRecord = await auth.getUserByEmail(targetEmail);
      console.log(`[BOOTSTRAP-ADMIN] Usuario encontrado en Firebase Auth: UID = ${userRecord.uid}`);
    } catch (notFound) {
      console.log(`[BOOTSTRAP-ADMIN] Usuario no encontrado en Auth. Creando nueva cuenta...`);
      userRecord = await auth.createUser({
        email: targetEmail,
        emailVerified: true,
        displayName: targetEmail.split("@")[0]
      });
      console.log(`[BOOTSTRAP-ADMIN] Cuenta de Auth creada: UID = ${userRecord.uid}`);
    }

    // 1. Asignar Custom Claim de Administrador
    await auth.setCustomUserClaims(userRecord.uid, {
      role: "admin",
      mfaVerified: true,
      mfaVerifiedAt: Date.now()
    });
    console.log(`[BOOTSTRAP-ADMIN] Custom claims asignados: role='admin', mfaVerified=true`);

    // 2. Crear o actualizar perfil en Firestore /usuarios/{uid}
    const userDocRef = db.collection("usuarios").doc(userRecord.uid);
    await userDocRef.set({
      nombreCompleto: userRecord.displayName || targetEmail.split("@")[0],
      correo: targetEmail,
      rol: "Administrador",
      estado: "activo",
      area: "Tecnología de la Información",
      puesto: "Administrador de Sistemas",
      telefono: "",
      fotoPerfil: "",
      fechaCreacion: new Date().toISOString(),
      ultimoAcceso: new Date().toISOString()
    }, { merge: true });

    // 3. Crear sesión de MFA en _mfa_sessions
    await db.collection("_mfa_sessions").doc(userRecord.uid).set({
      uid: userRecord.uid,
      email: targetEmail,
      verifiedAt: Date.now(),
      expiresAt: Date.now() + 12 * 60 * 60 * 1000,
      ip: "cli-bootstrap",
      userAgent: "Cloud Shell Admin CLI"
    });

    console.log(`[BOOTSTRAP-ADMIN] Perfil en Firestore /usuarios/${userRecord.uid} activado como Administrador.`);
    console.log(`[BOOTSTRAP-ADMIN] ✅ Operación completada con éxito. El usuario ya puede acceder al sistema.`);
  } catch (error: any) {
    console.error(`[BOOTSTRAP-ADMIN] ❌ Error aprovisionando administrador:`, error.message);
    process.exit(1);
  }
}

main();

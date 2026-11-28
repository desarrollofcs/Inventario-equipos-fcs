/**
 * Script de Recuperación Administrativa Segura (CLI)
 * 
 * Uso desde Cloud Run / Entorno Autorizado:
 *   npx tsx scripts/bootstrap-admin.ts <email>
 * 
 * Este script reemplaza accesos inseguros por contraseña alternativa (ADMIN_BYPASS_PASSWORD).
 * Utiliza exclusivamente el Firebase Admin SDK con credenciales de infraestructura seguras (GCP ADC).
 */

import { initializeApp, getApps, cert } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";
import * as fs from "fs";
import * as path from "path";

async function main() {
  const targetEmail = process.argv[2]?.trim().toLowerCase();

  if (!targetEmail) {
    console.error("Uso: npx tsx scripts/bootstrap-admin.ts <correo_administrador>");
    process.exit(1);
  }

  console.log(`[BOOTSTRAP-ADMIN] Iniciando aprovisionamiento administrativo para: ${targetEmail}`);

  let app;
  if (getApps().length === 0) {
    const configPath = path.resolve(process.cwd(), "firebase-applet-config.json");
    if (fs.existsSync(configPath)) {
      const config = JSON.parse(fs.readFileSync(configPath, "utf-8"));
      app = initializeApp({ projectId: config.projectId });
    } else {
      app = initializeApp();
    }
  } else {
    app = getApps()[0];
  }

  const auth = getAuth(app);
  const db = getFirestore(app);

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

    // 2. Activar el perfil en Firestore como Administrador.
    //    Si ya existe un perfil con este correo (creado antes del login con Firebase),
    //    se reutiliza y se liga en /cuentas/{uid} para no duplicarlo ni romper asignaciones.
    const existing = await db.collection("usuarios").where("correo", "==", targetEmail).limit(1).get();
    const profileId = existing.empty ? userRecord.uid : existing.docs[0].id;
    const userDocRef = db.collection("usuarios").doc(profileId);
    if (existing.empty) {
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
    } else {
      await userDocRef.set({ rol: "Administrador", estado: "activo" }, { merge: true });
    }
    if (profileId !== userRecord.uid) {
      await db.collection("cuentas").doc(userRecord.uid).set({
        usuarioId: profileId,
        correo: targetEmail,
        vinculadoEn: new Date().toISOString()
      });
    }

    // 3. Crear sesión de MFA en _mfa_sessions
    await db.collection("_mfa_sessions").doc(userRecord.uid).set({
      uid: userRecord.uid,
      email: targetEmail,
      verifiedAt: Date.now(),
      expiresAt: Date.now() + 12 * 60 * 60 * 1000,
      ip: "cli-bootstrap",
      userAgent: "Cloud Shell Admin CLI"
    });

    console.log(`[BOOTSTRAP-ADMIN] Perfil en Firestore /usuarios/${profileId} activado como Administrador.`);
    console.log(`[BOOTSTRAP-ADMIN] ✅ Operación completada con éxito. El usuario ya puede acceder al sistema.`);
  } catch (error: any) {
    console.error(`[BOOTSTRAP-ADMIN] ❌ Error aprovisionando administrador:`, error.message);
    process.exit(1);
  }
}

main();

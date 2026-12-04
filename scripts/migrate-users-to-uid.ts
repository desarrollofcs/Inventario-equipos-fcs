/**
 * Migración de perfiles de usuario a /usuarios/{uid de Firebase Auth}
 *
 * Uso:
 *   npx tsx scripts/migrate-users-to-uid.ts            # simulación (no escribe nada)
 *   npx tsx scripts/migrate-users-to-uid.ts --apply    # aplica los cambios
 *
 * Contexto:
 *   Versiones anteriores creaban perfiles con IDs aleatorios (addDoc). El inicio de
 *   sesión con Firebase Auth y las reglas de Firestore buscan el perfil en
 *   /usuarios/{uid}. Este script, por cada perfil con correo cuyo ID no es su UID:
 *     1. Obtiene (o crea, sin contraseña) la cuenta de Firebase Auth del correo.
 *     2. Copia el perfil a /usuarios/{uid} (si ya existe, conserva lo que tenga y
 *        rellena sólo los campos faltantes).
 *     3. Reescribe las referencias al ID antiguo en equipos, historial, tickets,
 *        alertas e historialConexiones.
 *     4. Elimina el documento antiguo.
 *   Los perfiles sin correo (personal sin acceso al sistema) no se tocan.
 *
 * Requiere credenciales de administrador de GCP (ADC), igual que bootstrap-admin.ts.
 * Haz un respaldo (export de Firestore) antes de ejecutarlo con --apply.
 */

import { getFirebaseAdminAuth, getFirebaseAdminDb } from "../server/lib/firebaseAdmin";

const APPLY = process.argv.includes("--apply");

const REFERENCE_COLLECTIONS = ["equipos", "historial", "tickets", "alertas", "historialConexiones"];
const REFERENCE_FIELDS = ["usuarioAsignadoId", "usuarioId", "creadoPor", "actualizadoPor"];

async function main() {
  const auth = getFirebaseAdminAuth();
  const db = getFirebaseAdminDb();

  console.log("==========================================================");
  console.log(`👤 MIGRACIÓN DE PERFILES A /usuarios/{uid}  [${APPLY ? "APLICAR" : "SIMULACIÓN"}]`);
  console.log("==========================================================");

  const usuariosSnap = await db.collection("usuarios").get();
  const idMap = new Map<string, string>(); // id antiguo -> uid
  const seenEmails = new Map<string, string>(); // correo -> id antiguo (detección de duplicados)
  let skippedNoEmail = 0;
  let alreadyOk = 0;

  for (const docSnap of usuariosSnap.docs) {
    const data = docSnap.data();
    const email = String(data.correo || "").trim().toLowerCase();
    if (!email) {
      skippedNoEmail++;
      continue;
    }

    if (seenEmails.has(email)) {
      console.warn(`⚠️  Correo duplicado ${email}: ${seenEmails.get(email)} y ${docSnap.id}. Se fusionarán en el mismo UID.`);
    }
    seenEmails.set(email, docSnap.id);

    let uid: string;
    try {
      uid = (await auth.getUserByEmail(email)).uid;
    } catch {
      if (!APPLY) {
        console.log(`   + ${email}: se crearía cuenta de Firebase Auth (sin contraseña)`);
        idMap.set(docSnap.id, `<nuevo-uid:${email}>`);
        continue;
      }
      uid = (
        await auth.createUser({
          email,
          emailVerified: true,
          displayName: data.nombreCompleto || email.split("@")[0]
        })
      ).uid;
      console.log(`   + ${email}: cuenta de Firebase Auth creada (${uid})`);
    }

    if (docSnap.id === uid) {
      alreadyOk++;
      continue;
    }
    idMap.set(docSnap.id, uid);
  }

  console.log(`\nPerfiles a migrar: ${idMap.size} | ya correctos: ${alreadyOk} | sin correo (sin cambios): ${skippedNoEmail}`);

  // 1. Copiar perfiles al documento {uid}
  for (const [oldId, uid] of idMap) {
    const oldRef = db.collection("usuarios").doc(oldId);
    const oldData = (await oldRef.get()).data() || {};
    console.log(`   ${oldId} -> ${uid} (${oldData.correo})`);
    if (!APPLY) continue;

    const newRef = db.collection("usuarios").doc(uid);
    const existing = (await newRef.get()).data() || {};
    // Lo que ya exista en el documento {uid} tiene prioridad
    await newRef.set({ ...oldData, ...existing, migradoDesde: oldId }, { merge: true });
  }

  // 2. Reescribir referencias
  let referenceUpdates = 0;
  for (const collectionName of REFERENCE_COLLECTIONS) {
    const snap = await db.collection(collectionName).get();
    let batch = db.batch();
    let pending = 0;

    for (const docSnap of snap.docs) {
      const data = docSnap.data();
      const updates: Record<string, string> = {};
      for (const field of REFERENCE_FIELDS) {
        const value = data[field];
        if (typeof value === "string" && idMap.has(value)) {
          updates[field] = idMap.get(value)!;
        }
      }
      if (Object.keys(updates).length === 0) continue;

      referenceUpdates++;
      if (!APPLY) {
        console.log(`   ~ ${collectionName}/${docSnap.id}: ${JSON.stringify(updates)}`);
        continue;
      }
      batch.update(docSnap.ref, updates);
      if (++pending >= 400) {
        await batch.commit();
        batch = db.batch();
        pending = 0;
      }
    }
    if (APPLY && pending > 0) await batch.commit();
  }
  console.log(`\nReferencias a actualizar: ${referenceUpdates}`);

  // 3. Eliminar perfiles antiguos
  if (APPLY) {
    for (const oldId of idMap.keys()) {
      await db.collection("usuarios").doc(oldId).delete();
    }
  }

  console.log("==========================================================");
  console.log(
    APPLY
      ? "✅ Migración aplicada. Cada usuario entra con su cuenta de Salud Inteligente (mismo correo)."
      : "ℹ️  Simulación terminada. Ejecuta con --apply para aplicar los cambios."
  );
  console.log("==========================================================");
}

main().catch((err) => {
  console.error("❌ Error durante la migración de usuarios:", err);
  process.exit(1);
});

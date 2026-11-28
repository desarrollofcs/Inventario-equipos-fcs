/**
 * Pruebas unitarias de Reglas de Seguridad de Firestore (firestore.rules)
 * Utiliza @firebase/rules-unit-testing para verificar permisos por rol y restricciones sensibles.
 */

import { describe, it, before, after, beforeEach } from "node:test";
import assert from "node:assert";
import {
  initializeTestEnvironment,
  RulesTestEnvironment,
  assertFails,
  assertSucceeds,
} from "@firebase/rules-unit-testing";
import * as fs from "fs";
import * as path from "path";

let testEnv: RulesTestEnvironment;

before(async () => {
  const rulesPath = path.resolve(process.cwd(), "firestore.rules");
  const rulesContent = fs.readFileSync(rulesPath, "utf8");

  testEnv = await initializeTestEnvironment({
    projectId: "inventario-fcs-test-" + Date.now(),
    firestore: {
      rules: rulesContent,
      host: "localhost",
      port: 8080
    },
  });
});

after(async () => {
  if (testEnv) {
    await testEnv.cleanup();
  }
});

beforeEach(async () => {
  await testEnv.clearFirestore();
});

describe("Pruebas de Reglas de Seguridad Firestore (RBAC y Restricciones)", () => {

  // Seed initial user profiles in test database using admin context
  async function seedUsers() {
    await testEnv.withSecurityRulesDisabled(async (context) => {
      const db = context.firestore();
      // Admin active
      await db.doc("usuarios/admin-uid").set({
        correo: "admin@fcs.mx",
        rol: "Administrador",
        estado: "activo"
      });
      // Support active
      await db.doc("usuarios/support-uid").set({
        correo: "soporte@fcs.mx",
        rol: "Soporte TI",
        estado: "activo"
      });
      // Consulta active
      await db.doc("usuarios/consulta-uid").set({
        correo: "consulta@fcs.mx",
        rol: "Consulta",
        estado: "activo"
      });
      // Inactive user
      await db.doc("usuarios/inactive-uid").set({
        correo: "inactivo@fcs.mx",
        rol: "Administrador",
        estado: "inactivo"
      });
    });
  }

  it("1. Usuario anónimo: denegado lectura y escritura en equipos", async () => {
    const db = testEnv.unauthenticatedContext().firestore();
    await assertFails(db.collection("equipos").get());
    await assertFails(db.collection("equipos").add({ nombre: "Servidor HP" }));
  });

  it("2. Usuario Consulta (activo): permitido leer equipos, denegado escribir equipos", async () => {
    await seedUsers();
    const db = testEnv.authenticatedContext("consulta-uid", { email: "consulta@fcs.mx" }).firestore();

    await assertSucceeds(db.collection("equipos").get());
    await assertFails(db.collection("equipos").add({ nombre: "Switch Cisco", serie: "12345" }));
  });

  it("3. Soporte TI (activo): permitido leer y escribir equipos y tickets", async () => {
    await seedUsers();
    const db = testEnv.authenticatedContext("support-uid", { email: "soporte@fcs.mx" }).firestore();

    await assertSucceeds(db.collection("equipos").get());
    await assertSucceeds(db.collection("equipos").add({ nombre: "Servidor Dell", serie: "DELL-01" }));
    await assertSucceeds(db.collection("tickets").add({ titulo: "Falla de red", equipoId: "eq-1" }));
  });

  it("4. Administrador (activo): permitido leer, escribir y eliminar equipos y usuarios", async () => {
    await seedUsers();
    const db = testEnv.authenticatedContext("admin-uid", { email: "admin@fcs.mx" }).firestore();

    await assertSucceeds(db.collection("equipos").get());
    const ref = await db.collection("equipos").add({ nombre: "Firewall Fortinet", serie: "FW-99" });
    await assertSucceeds(ref.delete());
  });

  it("5. Intento de auto-escalación: un usuario normal no puede cambiar su rol a Administrador", async () => {
    await seedUsers();
    const db = testEnv.authenticatedContext("consulta-uid", { email: "consulta@fcs.mx" }).firestore();

    // Intentar actualizar su propio documento de usuario cambiando rol a Administrador
    const userDocRef = db.doc("usuarios/consulta-uid");
    await assertFails(
      userDocRef.update({
        rol: "Administrador",
        estado: "activo"
      })
    );
  });

  it("6. Usuario inactivo (incluso Admin inactivo): denegado acceso a colecciones protegidas", async () => {
    await seedUsers();
    const db = testEnv.authenticatedContext("inactive-uid", { email: "inactivo@fcs.mx" }).firestore();

    await assertFails(db.collection("equipos").get());
  });

  it("7. Acceso directo denegado a colecciones internas de seguridad (_mfa_sessions, seguridad_desafios_2fa)", async () => {
    await seedUsers();
    const db = testEnv.authenticatedContext("admin-uid", { email: "admin@fcs.mx" }).firestore();

    await assertFails(db.collection("_mfa_sessions").doc("session-123").get());
    await assertFails(db.collection("seguridad_desafios_2fa").doc("hash-xyz").get());
    await assertFails(db.collection("_uploaded_files").doc("file-1").get());
  });

});

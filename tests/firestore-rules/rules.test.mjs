/**
 * Pruebas de las reglas de Firestore (firestore.rules) con el emulador oficial.
 *
 * No forman parte de `npm test` porque necesitan Java y el emulador de Firebase.
 * Para correrlas, desde una carpeta aparte:
 *
 *   npm i firebase-tools@13.29.1 @firebase/rules-unit-testing@3.0.4 firebase@10.14.1
 *   echo '{"emulators":{"firestore":{"host":"127.0.0.1","port":8085}}}' > firebase.json
 *   npx firebase emulators:exec --only firestore --project demo-inventario \
 *     "node <ruta>/tests/firestore-rules/rules.test.mjs <ruta>/firestore.rules"
 */
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, updateDoc, deleteDoc, addDoc, collection, getDocs } from 'firebase/firestore';
import fs from 'node:fs';

const env = await initializeTestEnvironment({
  projectId: 'demo-inventario',
  firestore: { rules: fs.readFileSync(process.argv[2], 'utf8'), host: '127.0.0.1', port: 8085 },
});

const now = Date.now();
const authTime = Math.floor((now - 60_000) / 1000); // inició sesión hace 1 min
const ok2fa = { twoFactorVerified: true, twoFactorVerifiedAt: now - 30_000, auth_time: authTime, email_verified: true };

await env.withSecurityRulesDisabled(async (ctx) => {
  const db = ctx.firestore();
  await setDoc(doc(db, 'configuracion/general'), { logoApp: 'x' });
  await setDoc(doc(db, 'usuarios/perfilAdmin'), { correo: 'admin@fcs.org', rol: 'Administrador', estado: 'activo' });
  await setDoc(doc(db, 'cuentas/uidAdmin'), { usuarioId: 'perfilAdmin', correo: 'admin@fcs.org' });
  await setDoc(doc(db, 'usuarios/uidSoporte'), { correo: 'soporte@fcs.org', rol: 'Soporte TI', estado: 'activo' });
  await setDoc(doc(db, 'usuarios/perfilLector'), { correo: 'lector@fcs.org', rol: 'Consulta', estado: 'activo', area: 'TI' });
  await setDoc(doc(db, 'cuentas/uidLector'), { usuarioId: 'perfilLector', correo: 'lector@fcs.org' });
  await setDoc(doc(db, 'usuarios/uidInactivo'), { correo: 'inactivo@fcs.org', rol: 'Administrador', estado: 'inactivo' });
  await setDoc(doc(db, 'equipos/eq1'), { marca: 'Dell', serviceTag: 'ABC' });
  await setDoc(doc(db, '_mfa_sessions/uidAdmin'), { x: 1 });
});

const ctx = (uid, claims) => env.authenticatedContext(uid, claims).firestore();
const anon = env.unauthenticatedContext().firestore();
const admin = ctx('uidAdmin', ok2fa);
const soporte = ctx('uidSoporte', ok2fa);
const lector = ctx('uidLector', ok2fa);

const cases = [
  ['Sin sesión: puede leer el logo (configuracion/general)', () => assertSucceeds(getDoc(doc(anon, 'configuracion/general')))],
  ['Sin sesión: NO puede leer equipos', () => assertFails(getDoc(doc(anon, 'equipos/eq1')))],
  ['Sin sesión: NO puede escribir equipos', () => assertFails(setDoc(doc(anon, 'equipos/x'), { a: 1 }))],
  ['Contraseña sin 2FA: NO puede leer equipos', () => assertFails(getDoc(doc(ctx('uidAdmin', { auth_time: authTime }), 'equipos/eq1')))],
  ['2FA de una sesión anterior (otro dispositivo): NO puede leer', () => assertFails(getDoc(doc(ctx('uidAdmin', { ...ok2fa, twoFactorVerifiedAt: (authTime - 3600) * 1000 }), 'equipos/eq1')))],
  ['2FA con más de 12 h: NO puede leer', () => assertFails(getDoc(doc(ctx('uidAdmin', { ...ok2fa, auth_time: Math.floor((now - 14*3600e3)/1000), twoFactorVerifiedAt: now - 13*3600e3 }), 'equipos/eq1')))],
  ['Admin (perfil ligado por /cuentas): lee equipos', () => assertSucceeds(getDoc(doc(admin, 'equipos/eq1')))],
  ['Admin: crea, edita y borra equipos', async () => { await assertSucceeds(setDoc(doc(admin, 'equipos/eq2'), { marca: 'HP' })); await assertSucceeds(updateDoc(doc(admin, 'equipos/eq2'), { marca: 'HP2' })); await assertSucceeds(deleteDoc(doc(admin, 'equipos/eq2'))); }],
  ['Admin: cambia el rol de otro usuario', () => assertSucceeds(updateDoc(doc(admin, 'usuarios/perfilLector'), { rol: 'Soporte TI' }).then(() => updateDoc(doc(admin, 'usuarios/perfilLector'), { rol: 'Consulta' })))],
  ['Admin: edita configuración', () => assertSucceeds(updateDoc(doc(admin, 'configuracion/general'), { logoApp: 'y' }))],
  ['Soporte (perfil con ID = uid): crea y edita equipos', async () => { await assertSucceeds(setDoc(doc(soporte, 'equipos/eq3'), { marca: 'Lenovo' })); await assertSucceeds(updateDoc(doc(soporte, 'equipos/eq3'), { marca: 'L2' })); }],
  ['Soporte: NO borra equipos', () => assertFails(deleteDoc(doc(soporte, 'equipos/eq1')))],
  ['Soporte: NO crea usuarios', () => assertFails(setDoc(doc(soporte, 'usuarios/nuevo'), { rol: 'Administrador', estado: 'activo' }))],
  ['Consulta: lee equipos', () => assertSucceeds(getDoc(doc(lector, 'equipos/eq1')))],
  ['Consulta: NO crea equipos', () => assertFails(setDoc(doc(lector, 'equipos/eq9'), { marca: 'X' }))],
  ['Consulta: crea un ticket', () => assertSucceeds(addDoc(collection(lector, 'tickets'), { tipo: 'Falla' }))],
  ['Consulta: actualiza su teléfono y último acceso', () => assertSucceeds(updateDoc(doc(lector, 'usuarios/perfilLector'), { telefono: '555', ultimoAcceso: 1 }))],
  ['Consulta: NO se sube el rol a sí mismo', () => assertFails(updateDoc(doc(lector, 'usuarios/perfilLector'), { rol: 'Administrador' }))],
  ['Consulta: NO cambia su área', () => assertFails(updateDoc(doc(lector, 'usuarios/perfilLector'), { area: 'Dirección' }))],
  ['Consulta: NO edita el perfil de otra persona', () => assertFails(updateDoc(doc(lector, 'usuarios/uidSoporte'), { telefono: '1' }))],
  ['Consulta: NO cambia configuración', () => assertFails(updateDoc(doc(lector, 'configuracion/general'), { logoApp: 'z' }))],
  ['Cuenta inactiva (aunque diga Administrador): NO lee nada', () => assertFails(getDoc(doc(ctx('uidInactivo', ok2fa), 'equipos/eq1')))],
  ['Cuenta sin perfil ni enlace: NO lee nada', () => assertFails(getDoc(doc(ctx('uidDesconocido', ok2fa), 'equipos/eq1')))],
  ['Nadie puede crear su propio enlace en /cuentas', () => assertFails(setDoc(doc(ctx('uidAtacante', ok2fa), 'cuentas/uidAtacante'), { usuarioId: 'perfilAdmin', correo: 'admin@fcs.org' }))],
  ['Colecciones internas del servidor: NO accesibles', () => assertFails(getDoc(doc(admin, '_mfa_sessions/uidAdmin')))],
  ['Usuario activo: lista equipos', () => assertSucceeds(getDocs(collection(lector, 'equipos')))],
];

let failed = 0;
for (const [name, fn] of cases) {
  try { await fn(); console.log('ok   ', name); }
  catch (e) { failed++; console.log('FALLA', name, '\n      ', e.message.split('\n')[0]); }
}
await env.cleanup();
console.log(`\n${cases.length - failed}/${cases.length} casos correctos`);
process.exit(failed ? 1 : 0);

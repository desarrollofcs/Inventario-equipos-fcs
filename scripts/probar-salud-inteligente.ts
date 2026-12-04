/**
 * Prueba manual: ¿esta cuenta de Salud Inteligente es válida para el Inventario?
 *
 * Uso:
 *   npx tsx scripts/probar-salud-inteligente.ts
 *
 * Pide correo y contraseña (la contraseña no se muestra al escribirla), los valida
 * contra el servicio oficial con el mismo código que usa el servidor y sólo informa
 * el resultado. No guarda nada, no toca Firebase y nunca imprime la contraseña.
 */
import readline from "node:readline";
import { Writable } from "node:stream";
import { verifySaludInteligenteCredentials, saludInteligenteApiUrl } from "../server/services/saludInteligenteAuth";

function ask(question: string, hidden = false): Promise<string> {
  let muted = false;
  const output = new Writable({
    write(chunk, _enc, cb) {
      if (!muted) process.stdout.write(chunk);
      cb();
    },
  });
  const rl = readline.createInterface({ input: process.stdin, output, terminal: true });
  return new Promise((resolve) => {
    rl.question(question, (answer) => {
      rl.close();
      if (hidden) process.stdout.write("\n");
      resolve(answer);
    });
    muted = hidden;
  });
}

/**
 * Diagnóstico sin datos sensibles: código HTTP, NOMBRES de los campos de la respuesta
 * (nunca sus valores, para no imprimir tokens) y el texto de error si el servicio lo da.
 */
async function diagnose(email: string, password: string) {
  try {
    const res = await fetch(`${saludInteligenteApiUrl()}/covid-19/v1/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ email, password }),
      signal: AbortSignal.timeout(10_000),
    });
    const text = await res.text();
    let body: any = null;
    try { body = JSON.parse(text); } catch { /* no es JSON */ }

    const describe = (obj: any) =>
      obj && typeof obj === "object" && !Array.isArray(obj)
        ? Object.keys(obj).map((k) => `${k}:${Array.isArray(obj[k]) ? "array" : typeof obj[k]}`).join(", ")
        : typeof obj;

    console.log("\n   Diagnóstico (sin contraseñas ni tokens):");
    console.log(`   HTTP ${res.status} ${res.statusText}`);
    console.log(`   Campos de la respuesta: ${body ? describe(body) : `(no es JSON, ${text.length} caracteres)`}`);
    if (body?.data && typeof body.data === "object") console.log(`   Campos dentro de "data": ${describe(body.data)}`);
    const msg = body?.message ?? body?.error ?? body?.msg ?? body?.mensaje;
    if (typeof msg === "string") console.log(`   Mensaje del servicio: "${msg.slice(0, 160)}"`);
  } catch (err: any) {
    console.log(`\n   Diagnóstico: no se pudo repetir la consulta (${err?.message || err}).`);
  }
}

async function main() {
  console.log(`Servicio de Salud Inteligente: ${saludInteligenteApiUrl()}\n`);
  // Se envía tal como se escribe (igual que el sitio de Salud Inteligente)
  const email = (await ask("Correo de Salud Inteligente: ")).trim();
  const password = await ask("Contraseña (no se mostrará): ", true);

  if (!email || !password) {
    console.log("\nFaltan correo o contraseña.");
    process.exit(1);
  }

  const started = Date.now();
  const result = await verifySaludInteligenteCredentials(email, password);
  const ms = Date.now() - started;

  if ("identity" in result) {
    console.log(`\n✅ Cuenta VÁLIDA (${ms} ms)`);
    console.log(`   Nombre:      ${result.identity.fullName}`);
    console.log(`   ID externo:  ${result.identity.externalUserId || "(no enviado)"}`);
    console.log(`   Foto:        ${result.identity.photoUrl ? "sí" : "no"}`);
  } else if (result.reason === "invalid") {
    console.log(`\n❌ Salud Inteligente rechazó el correo o la contraseña (${ms} ms).`);
    await diagnose(email, password);
  } else {
    console.log(`\n⚠️  Salud Inteligente no respondió o falló (${ms} ms). No es un problema de la cuenta.`);
  }
}

main().catch((err) => {
  console.error("Error inesperado:", err?.message || err);
  process.exit(1);
});

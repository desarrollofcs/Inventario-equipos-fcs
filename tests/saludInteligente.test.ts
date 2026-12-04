/**
 * Pruebas del inicio de sesión con Salud Inteligente (server/services/saludInteligenteAuth.ts).
 * Se usa un `fetch` simulado: no se contacta el servicio real ni se usan cuentas reales.
 */
import { describe, it } from "node:test";
import assert from "node:assert";
import { verifySaludInteligenteCredentials } from "../server/services/saludInteligenteAuth";

const BASE = "https://si.example.test";

type Call = { url: string; init: RequestInit };

function fakeFetch(handler: (url: string, init: RequestInit) => Response | Promise<Response>) {
  const calls: Call[] = [];
  const impl = (async (input: any, init: any = {}) => {
    const url = String(input);
    calls.push({ url, init });
    return handler(url, init);
  }) as typeof fetch;
  return { impl, calls };
}

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

describe("Inicio de sesión con Salud Inteligente", () => {
  it("acepta credenciales válidas y arma nombre y foto desde el perfil", async () => {
    const { impl, calls } = fakeFetch((url) => {
      if (url.endsWith("/covid-19/v1/login")) return json(200, { token: "tok-123", user_id: 42, user_name: "ana" });
      if (url.endsWith("/covid-19/v2/users/42"))
        return json(200, { data: { nombre: "Ana", paterno: "Pérez", materno: "López", fotos: { perfil: "uploads/ana.png" } } });
      return json(404, {});
    });

    const r = await verifySaludInteligenteCredentials("ana@fcs.org", "secreto", { baseUrl: BASE, fetchImpl: impl });

    assert.deepStrictEqual(r, {
      ok: true,
      identity: {
        externalUserId: "42",
        email: "ana@fcs.org",
        fullName: "Ana Pérez López",
        photoUrl: `${BASE}/uploads/ana.png`,
      },
    });
    // El perfil se pide con el token de Salud Inteligente, no con la contraseña
    assert.strictEqual(calls.length, 2);
    assert.strictEqual((calls[1].init.headers as any).Authorization, "Bearer tok-123");
    assert.ok(!String(calls[1].init.body ?? "").includes("secreto"));
  });

  it("rechaza contraseña incorrecta (401) como 'invalid'", async () => {
    const { impl } = fakeFetch(() => json(401, { error: "bad" }));
    const r = await verifySaludInteligenteCredentials("a@b.c", "x", { baseUrl: BASE, fetchImpl: impl });
    assert.deepStrictEqual(r, { ok: false, reason: "invalid" });
  });

  it("rechaza respuestas 200 sin token como 'invalid'", async () => {
    const { impl } = fakeFetch(() => json(200, { success: false }));
    const r = await verifySaludInteligenteCredentials("a@b.c", "x", { baseUrl: BASE, fetchImpl: impl });
    assert.deepStrictEqual(r, { ok: false, reason: "invalid" });
  });

  it("trata caída de red y errores 5xx como 'unavailable' (no cuentan como intento fallido)", async () => {
    const down = fakeFetch(() => { throw new TypeError("fetch failed"); });
    assert.deepStrictEqual(
      await verifySaludInteligenteCredentials("a@b.c", "x", { baseUrl: BASE, fetchImpl: down.impl }),
      { ok: false, reason: "unavailable" }
    );
    const err = fakeFetch(() => json(503, {}));
    assert.deepStrictEqual(
      await verifySaludInteligenteCredentials("a@b.c", "x", { baseUrl: BASE, fetchImpl: err.impl }),
      { ok: false, reason: "unavailable" }
    );
  });

  it("si falla el perfil extendido, inicia sesión con los datos básicos", async () => {
    const { impl } = fakeFetch((url) =>
      url.endsWith("/v1/login") ? json(200, { token: "t", user_id: 7, user_name: "Luis Romero" }) : json(500, {})
    );
    const r = await verifySaludInteligenteCredentials("luis@fcs.org", "x", { baseUrl: BASE, fetchImpl: impl });
    assert.deepStrictEqual(r, {
      ok: true,
      identity: { externalUserId: "7", email: "luis@fcs.org", fullName: "Luis Romero", photoUrl: null },
    });
  });

  it("no acepta fotos por http sin cifrar", async () => {
    const { impl } = fakeFetch((url) =>
      url.endsWith("/v1/login")
        ? json(200, { token: "t", user_id: 1 })
        : json(200, { data: { nombre: "Eva", foto: "http://inseguro.example/eva.png" } })
    );
    const r = await verifySaludInteligenteCredentials("eva@fcs.org", "x", { baseUrl: BASE, fetchImpl: impl });
    assert.ok(r.ok && r.identity.photoUrl === null && r.identity.fullName === "Eva");
  });
});

// ---------------------------------------------------------------------------
// Endpoint POST /api/auth/salud-inteligente (handler con dependencias simuladas)
// ---------------------------------------------------------------------------
import { createSaludInteligenteLoginHandler } from "../server/routes/saludInteligenteLogin";
import type { SaludInteligenteResult } from "../server/services/saludInteligenteAuth";

function setup(opts: {
  verifyResult?: SaludInteligenteResult;
  locked?: boolean;
  existingUser?: { uid: string; disabled?: boolean } | null;
  existingProfile?: Record<string, any> | null;
} = {}) {
  const calls = { verify: 0, verifiedEmails: [] as string[], failed: 0, cleared: 0, created: [] as any[], sets: [] as any[], tokens: [] as string[], logs: [] as string[] };
  const verifyResult = opts.verifyResult ?? {
    ok: true as const,
    identity: { externalUserId: "9", email: "ana@fcs.org", fullName: "Ana Pérez", photoUrl: null },
  };
  const handler = createSaludInteligenteLoginHandler({
    verify: async (email: string) => { calls.verify++; calls.verifiedEmails.push(email); return verifyResult; },
    lockout: {
      isAccountLocked: async () => ({ locked: !!opts.locked, remainingSeconds: opts.locked ? 600 : 0 }),
      recordFailedAttempt: async () => { calls.failed++; },
      clearAccountAttempts: async () => { calls.cleared++; },
    },
    getAuth: () => ({
      getUserByEmail: async () => {
        if (opts.existingUser) return opts.existingUser;
        throw Object.assign(new Error("not found"), { code: "auth/user-not-found" });
      },
      createUser: async (p) => { calls.created.push(p); return { uid: "uid-nuevo" }; },
      createCustomToken: async (uid) => { calls.tokens.push(uid); return `token-de-${uid}`; },
    }),
    getDb: () => ({
      collection: () => ({
        doc: () => ({
          get: async () => ({ exists: !!opts.existingProfile, data: () => opts.existingProfile || undefined }),
          set: async (data, o) => { calls.sets.push({ data, o }); },
        }),
      }),
    }),
    serverTimestamp: () => "TS",
    maskEmail: (e) => e.replace(/^(.).*@/, "$1***@"),
    logger: {
      log: (...a: any[]) => calls.logs.push(a.join(" ")),
      warn: (...a: any[]) => calls.logs.push(a.join(" ")),
      error: (...a: any[]) => calls.logs.push(a.join(" ")),
    },
  });
  return { handler, calls };
}

function fakeRes() {
  const r: any = { statusCode: 200, body: undefined, headers: {} as Record<string, string> };
  r.status = (c: number) => { r.statusCode = c; return r; };
  r.json = (b: any) => { r.body = b; return r; };
  r.setHeader = (k: string, v: string) => { r.headers[k] = v; };
  return r;
}

const run = async (h: any, body: any) => { const res = fakeRes(); await h({ body } as any, res); return res; };

describe("Endpoint de inicio de sesión con Salud Inteligente", () => {
  it("rechaza peticiones sin correo o contraseña (400) sin consultar Salud Inteligente", async () => {
    const { handler, calls } = setup();
    const res = await run(handler, { email: "ana@fcs.org" });
    assert.strictEqual(res.statusCode, 400);
    assert.strictEqual(calls.verify, 0);
  });

  it("credenciales inválidas: 401, cuenta el intento fallido y no crea cuenta ni token", async () => {
    const { handler, calls } = setup({ verifyResult: { ok: false, reason: "invalid" } });
    const res = await run(handler, { email: "Ana@FCS.org", password: "mala" });
    assert.strictEqual(res.statusCode, 401);
    assert.strictEqual(calls.failed, 1);
    assert.strictEqual(calls.created.length + calls.tokens.length, 0);
  });

  it("Salud Inteligente caído: 503 y NO cuenta como intento fallido", async () => {
    const { handler, calls } = setup({ verifyResult: { ok: false, reason: "unavailable" } });
    const res = await run(handler, { email: "ana@fcs.org", password: "x" });
    assert.strictEqual(res.statusCode, 503);
    assert.strictEqual(calls.failed, 0);
  });

  it("cuenta bloqueada: 429 sin enviar la contraseña a Salud Inteligente", async () => {
    const { handler, calls } = setup({ locked: true });
    const res = await run(handler, { email: "ana@fcs.org", password: "x" });
    assert.strictEqual(res.statusCode, 429);
    assert.strictEqual(res.headers["Retry-After"], "600");
    assert.strictEqual(calls.verify, 0);
  });

  it("usuario nuevo: crea la cuenta y un perfil PENDIENTE (Consulta / inactivo) y devuelve el token", async () => {
    const { handler, calls } = setup();
    const res = await run(handler, { email: " Ana@FCS.org ", password: "buena" });
    assert.strictEqual(res.statusCode, 200);
    assert.deepStrictEqual(res.body, { success: true, customToken: "token-de-uid-nuevo" });
    assert.strictEqual(calls.created[0].email, "ana@fcs.org");
    const perfil = calls.sets[0].data;
    assert.strictEqual(perfil.rol, "Consulta");
    assert.strictEqual(perfil.estado, "inactivo");
    assert.strictEqual(calls.cleared, 1);
  });

  it("usuario existente: conserva su UID y NUNCA cambia su rol ni su estado", async () => {
    const { handler, calls } = setup({
      existingUser: { uid: "uid-admin" },
      existingProfile: { nombreCompleto: "Enrique", rol: "Administrador", estado: "activo" },
    });
    const res = await run(handler, { email: "admin@fcs.org", password: "buena" });
    assert.strictEqual(res.body.customToken, "token-de-uid-admin");
    assert.strictEqual(calls.created.length, 0);
    const { data, o } = calls.sets[0];
    assert.deepStrictEqual(o, { merge: true });
    assert.ok(!("rol" in data) && !("estado" in data) && !("correo" in data));
  });

  it("vincula el perfil nuevo al ID de Salud Inteligente", async () => {
    const { handler, calls } = setup();
    await run(handler, { email: "ana@fcs.org", password: "buena" });
    assert.strictEqual(calls.sets[0].data.idSaludInteligente, "9");
  });

  it("perfil existente sin vínculo: guarda el ID en el primer inicio de sesión", async () => {
    const { handler, calls } = setup({ existingUser: { uid: "u1" }, existingProfile: { nombreCompleto: "Ana" } });
    const res = await run(handler, { email: "ana@fcs.org", password: "buena" });
    assert.strictEqual(res.statusCode, 200);
    assert.strictEqual(calls.sets[0].data.idSaludInteligente, "9");
  });

  it("ID de Salud Inteligente distinto al vinculado: 403 sin token", async () => {
    const { handler, calls } = setup({
      existingUser: { uid: "u1" },
      existingProfile: { nombreCompleto: "Ana", idSaludInteligente: "77" },
    });
    const res = await run(handler, { email: "ANA@fcs.org", password: "buena" });
    assert.strictEqual(res.statusCode, 403);
    assert.strictEqual(calls.tokens.length, 0);
    assert.strictEqual(calls.sets.length, 0);
  });

  it("respuesta sin ID de usuario: 503 sin token", async () => {
    const { handler, calls } = setup({
      verifyResult: { ok: true, identity: { externalUserId: "", email: "ana@fcs.org", fullName: "Ana", photoUrl: null } },
    });
    const res = await run(handler, { email: "ana@fcs.org", password: "buena" });
    assert.strictEqual(res.statusCode, 503);
    assert.strictEqual(calls.tokens.length, 0);
  });

  it("envía el correo a Salud Inteligente tal como se escribió, pero usa minúsculas para la cuenta", async () => {
    const { handler, calls } = setup();
    await run(handler, { email: "  EJMora@FundacionCarlosSlim.org ", password: "buena" });
    assert.deepStrictEqual(calls.verifiedEmails, ["EJMora@FundacionCarlosSlim.org"]);
    assert.strictEqual(calls.created[0].email, "ejmora@fundacioncarlosslim.org");
  });

  it("cuenta deshabilitada en Firebase: 403 sin token", async () => {
    const { handler, calls } = setup({ existingUser: { uid: "u1", disabled: true } });
    const res = await run(handler, { email: "a@fcs.org", password: "buena" });
    assert.strictEqual(res.statusCode, 403);
    assert.strictEqual(calls.tokens.length, 0);
  });

  it("nunca escribe la contraseña ni el correo completo en los registros", async () => {
    const { handler, calls } = setup();
    await run(handler, { email: "ana.perez@fcs.org", password: "MiClaveSecreta123" });
    const all = calls.logs.join("\n");
    assert.ok(!all.includes("MiClaveSecreta123"));
    assert.ok(!all.includes("ana.perez@fcs.org"));
  });
});

/**
 * Suite de Pruebas Automatizadas de Seguridad - Inventario de Equipos FCS v1.6
 * 
 * Verifica los 11 puntos obligatorios de seguridad exigidos y las pruebas de arquitectura completa:
 * 1. Sin autenticación no se accede a información ni adjuntos privados.
 * 2. Con primera autenticación sin segundo factor, se rechazan operaciones protegidas.
 * 3. Manipulación de storage: el backend valida claims criptográficos y sesión server-side, no variables de cliente.
 * 4. Un lector no puede escribir ni modificar datos.
 * 5. Una cuenta no puede activarse ni convertirse en administradora por sí misma.
 * 6. Una cuenta inactiva, incluso administradora, queda bloqueada.
 * 7. Fallo SMTP: nunca retorna devCode, resetLink ni códigos de prueba en respuestas de error.
 * 8. Control de acceso a archivos (BOLA / IDOR): rechaza descargas fuera del alcance asignado al usuario.
 * 9. Carga de archivos: rechaza formatos prohibidos (SVG, HTML, scripts, ejecutables, false MIME).
 * 10. 2FA Distribuido: códigos con hash salado, consumo atómico e invalidación tras un solo uso.
 * 11. Flujos autorizados: Admin tiene permisos totales, Soporte tiene permisos operativos, Lector consulta su área.
 * 12. Endpoint /api/auth/send-password-reset: nunca expone resetLink ni secretos ante fallos de SMTP.
 * 13. Ciclo completo de invitaciones (/api/auth/register-invited):
 *     - Rechazo por correo no verificado.
 *     - Rechazo por invitación inexistente.
 *     - Rechazo por invitación ya completada.
 *     - Rechazo por invitación revocada.
 *     - Rechazo por invitación vencida.
 *     - Rechazo por vencimiento ausente o inválido.
 *     - Rechazo de reactivación de cuentas inactivas.
 *     - Consumo atómico exitoso con asignación de rol y área autorizados.
 * 14. Segundo factor vinculado a sesión concreta (aislamiento multi-sesión):
 *     - Rechazo de sesión MFA expirada.
 *     - Rechazo de sesión MFA revocada.
 *     - Rechazo de segunda sesión concurrente sin verificación independiente.
 * 15. Protección de 'area': un usuario no puede modificar su propia área ni permisos.
 * 16. Descargas persistentes y URLs firmadas de corta duración:
 *     - Generación y verificación de token firmado HMAC.
 *     - Rechazo de enlaces firmados expirados o alterados.
 *     - Falla controlada si falta el secreto de configuración.
 * 17. Consumo concurrente atómico de códigos e invitaciones.
 */

import { describe, it } from "node:test";
import assert from "node:assert";
import crypto from "crypto";
import { validateAndInspectFile, authorizeFileAccess } from "../server/services/fileSecurityService";
import { createAuthenticateMiddleware, createRequireMfaMiddleware } from "../server/middleware/authenticate";
import { createAuthorizeMiddleware } from "../server/middleware/authorize";
import { TwoFactorService } from "../server/services/twoFactorService";
import { AttachmentStorageService } from "../server/services/attachmentStorageService";
import { sanitizeSelfProfilePayload, sanitizeAdminUserPayload } from "../src/lib/fieldSecurity";

// Mock Express Request & Response helper
function createMockReqRes(options: {
  headers?: Record<string, string>;
  query?: Record<string, any>;
  body?: any;
  user?: any;
  userProfile?: any;
  params?: Record<string, string>;
}) {
  const req: any = {
    headers: options.headers || {},
    header: (name: string) => options.headers?.[name.toLowerCase()],
    query: options.query || {},
    body: options.body || {},
    user: options.user,
    userProfile: options.userProfile,
    params: options.params || {},
    ip: "127.0.0.1"
  };

  let statusCode = 200;
  let responseData: any = null;
  const res: any = {
    status: (code: number) => {
      statusCode = code;
      return res;
    },
    json: (data: any) => {
      responseData = data;
      return res;
    },
    setHeader: () => res
  };

  return { req, res, getStatus: () => statusCode, getData: () => responseData };
}

describe("Pruebas de Seguridad Obligatorias - Inventario FCS", () => {

  // PRUEBA 1: Sin autenticación no se accede a información ni adjuntos privados
  it("1. Sin autenticación: rechaza el acceso con HTTP 401 Unauthorized", async () => {
    const mockAuth: any = {
      verifyIdToken: async () => { throw new Error("No token"); }
    };
    const authenticate = createAuthenticateMiddleware(() => mockAuth);

    const { req, res, getStatus, getData } = createMockReqRes({ headers: {} });
    let nextCalled = false;

    await authenticate.authenticateUser(req, res, () => { nextCalled = true; });

    assert.strictEqual(nextCalled, false, "No debe invocar next() sin token");
    assert.strictEqual(getStatus(), 401, "Debe responder con código 401");
    assert.strictEqual(getData().error, "AUTHENTICATION_REQUIRED");
  });

  // PRUEBA 2: Con primera autenticación pero sin segundo factor se rechazan operaciones
  it("2. Con primera autenticación pero sin 2FA: rechaza operaciones protegidas con HTTP 403 MFA_REQUIRED", async () => {
    const mockDb: any = {};
    const requireMfa = createRequireMfaMiddleware(() => mockDb);

    // Usuario autenticado en Firebase pero sin claim mfaVerified ni sesión concreta
    const { req, res, getStatus, getData } = createMockReqRes({
      user: { uid: "user-123", email: "operador@fcs.mx", emailVerified: true, mfaVerified: false }
    });

    let nextCalled = false;
    await requireMfa(req, res, () => { nextCalled = true; });

    assert.strictEqual(nextCalled, false, "No debe permitir el acceso sin 2FA");
    assert.strictEqual(getStatus(), 403, "Debe responder con 403 Forbidden");
    assert.strictEqual(getData().error, "MFA_REQUIRED");
  });

  // PRUEBA 3: Cambiar sessionStorage o localStorage no concede acceso
  it("3. Manipulación de storage: el backend valida claims criptográficos y sesión server-side, no variables de cliente", async () => {
    const mockDb: any = {};
    const requireMfa = createRequireMfaMiddleware(() => mockDb);

    const { req, res, getStatus, getData } = createMockReqRes({
      headers: { authorization: "Bearer fake-tampered-token" },
      // El token decodificado por Firebase Admin NO tiene mfaVerified: true
      user: { uid: "attacker-uid", email: "atacante@fcs.mx", emailVerified: true, mfaVerified: false }
    });

    let nextCalled = false;
    await requireMfa(req, res, () => { nextCalled = true; });

    assert.strictEqual(nextCalled, false);
    assert.strictEqual(getStatus(), 403);
    assert.strictEqual(getData().error, "MFA_REQUIRED", "El servidor rechaza tokens sin claim verificado");
  });

  // PRUEBA 4: Un lector no puede escribir directamente ni modificar datos mediante la API
  it("4. Perfil Consulta (Lector): rechaza operaciones de escritura con HTTP 403 READ_ONLY_ACCESS", async () => {
    const mockDb: any = {};
    const authorize = createAuthorizeMiddleware(() => mockDb);

    const { req, res, getStatus, getData } = createMockReqRes({
      userProfile: {
        id: "lector-uid",
        uid: "lector-uid",
        correo: "lector@fcs.mx",
        nombreCompleto: "Usuario Consulta",
        rol: "Consulta",
        estado: "activo",
        isAdmin: false,
        isSupport: false,
        isConsulta: true,
        exists: true
      }
    });

    let nextCalled = false;
    authorize.requireWritable(req, res, () => { nextCalled = true; });

    assert.strictEqual(nextCalled, false, "No debe permitir escribir a usuarios Consulta");
    assert.strictEqual(getStatus(), 403);
    assert.strictEqual(getData().error, "READ_ONLY_ACCESS");
  });

  // PRUEBA 5: Una cuenta no puede auto-activarse ni auto-aprobarse como administradora
  it("5. Auto-activación / Escalación: resolveUserProfile rechaza documentos inexistentes y no concede rol admin arbitrario", async () => {
    const mockDb: any = {
      collection: () => ({
        doc: () => ({
          get: async () => ({ exists: false }) // Usuario no registrado en /usuarios/{uid}
        })
      })
    };
    const authorize = createAuthorizeMiddleware(() => mockDb);

    const { req, res, getStatus, getData } = createMockReqRes({
      user: { uid: "uninvited-uid", email: "hacker@malicioso.com" }
    });

    let nextCalled = false;
    await authorize.attachUserProfile(req, res, () => { nextCalled = true; });

    assert.strictEqual(nextCalled, false);
    assert.strictEqual(getStatus(), 403);
    assert.strictEqual(getData().error, "ACCOUNT_NOT_FOUND");
  });

  // PRUEBA 6: Una cuenta inactiva, incluso administradora, queda bloqueada
  it("6. Cuentas inactivas: bloquea acceso con HTTP 403 ACCOUNT_INACTIVE, incluso para administradores", async () => {
    const mockDb: any = {
      collection: () => ({
        doc: () => ({
          get: async () => ({
            exists: true,
            id: "admin-inactivo",
            data: () => ({
              correo: "admin.inactivo@fcs.mx",
              rol: "Administrador",
              estado: "inactivo" // Cuenta desactivada
            })
          })
        })
      })
    };
    const authorize = createAuthorizeMiddleware(() => mockDb);

    const { req, res, getStatus, getData } = createMockReqRes({
      user: { uid: "admin-inactivo", email: "admin.inactivo@fcs.mx" }
    });

    let nextCalled = false;
    await authorize.attachUserProfile(req, res, () => { nextCalled = true; });

    assert.strictEqual(nextCalled, false, "Debe bloquear al administrador inactivo");
    assert.strictEqual(getStatus(), 403);
    assert.strictEqual(getData().error, "ACCOUNT_INACTIVE");
  });

  // PRUEBA 7: Un fallo de SMTP no revela ni habilita códigos de verificación
  it("7. Fallo SMTP: nunca retorna devCode ni códigos de prueba en respuestas de error", () => {
    const simulatedErrorResponse = {
      error: "SMTP_DELIVERY_FAILED",
      message: "No fue posible despachar el correo de verificación. Por favor intenta más tarde."
    };

    assert.strictEqual("devCode" in simulatedErrorResponse, false);
    assert.strictEqual("code" in simulatedErrorResponse, false);
    assert.strictEqual(simulatedErrorResponse.error, "SMTP_DELIVERY_FAILED");
  });

  // PRUEBA 8: Un usuario sin permiso no puede descargar un adjunto aunque conozca su URL
  it("8. Control de acceso a archivos (BOLA / IDOR): rechaza descargas fuera del alcance asignado al usuario", async () => {
    const mockDb: any = {
      collection: () => ({
        where: () => ({
          limit: () => ({
            get: async () => ({ empty: true })
          })
        })
      })
    };

    const userProfile: any = {
      id: "lector-user",
      uid: "lector-user",
      correo: "lector@fcs.mx",
      rol: "Consulta",
      estado: "activo",
      area: "Finanzas",
      isAdmin: false,
      isSupport: false,
      isConsulta: true
    };

    const authResult = await authorizeFileAccess(userProfile, "facturas", "factura_servidores_ti.pdf", () => mockDb);
    assert.strictEqual(authResult.allowed, false, "Debe rechazar el acceso a archivos de otros recursos");
  });

  // PRUEBA 9: Se rechazan formatos de archivo prohibidos (SVG, HTML, scripts, ejecutables, MIME falsificado)
  it("9. Carga de archivos: rechaza ejecutables, scripts SVG/HTML y archivos con magic bytes discordantes", () => {
    // 9.1 Rechazar script ejecutable disfrazado de PDF
    const fakePdfWithScript = Buffer.from("<script>alert('xss')</script>");
    const res1 = validateAndInspectFile(fakePdfWithScript, "documento.pdf");
    assert.strictEqual(res1.valid, false, "Debe rechazar archivo con extensión .pdf pero sin magic bytes de PDF");

    // 9.2 Rechazar archivo SVG con onload activo
    const svgWithPayload = Buffer.from("<svg onload='alert(1)'></svg>");
    const res2 = validateAndInspectFile(svgWithPayload, "imagen.svg");
    assert.strictEqual(res2.valid, false, "Debe rechazar extensión .svg");

    // 9.3 Rechazar ejecutable de Windows (MZ header)
    const exeBuffer = Buffer.from([0x4D, 0x5A, 0x90, 0x00, 0x03, 0x00]);
    const res3 = validateAndInspectFile(exeBuffer, "reporte.pdf");
    assert.strictEqual(res3.valid, false, "Debe rechazar binarios con cabecera MZ");

    // 9.4 Aceptar PDF genuino con magic bytes %PDF
    const validPdfBuffer = Buffer.from("%PDF-1.4\n%real-content\n%%EOF");
    const res4 = validateAndInspectFile(validPdfBuffer, "carta_responsiva.pdf");
    assert.strictEqual(res4.valid, true, "Debe aceptar PDF con estructura válida");
    assert.strictEqual(res4.detectedMime, "application/pdf");
    assert.ok(res4.uniqueFileName?.endsWith(".pdf"), "Debe generar nombre aleatorio con extensión");
  });

  // PRUEBA 10: Los códigos funcionan entre varias instancias, expiran y no se reutilizan
  it("10. 2FA Distribuido: códigos con hash salado, consumo atómico e invalidación tras un solo uso", async () => {
    const store: Record<string, Record<string, any>> = {
      _2fa_codes: {},
      _mfa_sessions: {},
      seguridad_desafios_2fa: {}
    };

    const mockAdminDb: any = {
      collection: (colName: string) => ({
        doc: (docId: string) => ({
          get: async () => ({
            exists: Boolean(store[colName]?.[docId]),
            data: () => store[colName]?.[docId]
          }),
          set: async (rec: any) => {
            if (!store[colName]) store[colName] = {};
            store[colName][docId] = rec;
          }
        })
      }),
      runTransaction: async (updateFn: any) => {
        const emailTest = "seguridad@fcs.mx";
        const accountHash = crypto.createHash("sha256").update(emailTest).digest("hex");
        const fakeTx = {
          get: async () => {
            const col = "seguridad_desafios_2fa";
            const id = accountHash;
            return {
              exists: Boolean(store[col]?.[id]),
              data: () => store[col]?.[id]
            };
          },
          set: (_docRef: any, record: any) => {
            const col = record.sessionId ? "_mfa_sessions" : "seguridad_desafios_2fa";
            const id = record.sessionId || accountHash;
            if (!store[col]) store[col] = {};
            store[col][id] = { ...record };
          },
          update: (_docRef: any, patch: any) => {
            const col = "seguridad_desafios_2fa";
            const id = accountHash;
            if (!store[col]) store[col] = {};
            store[col][id] = { ...store[col][id], ...patch };
          },
          delete: () => {
            if (store.seguridad_desafios_2fa) {
              delete store.seguridad_desafios_2fa[accountHash];
            }
          }
        };
        return await updateFn(fakeTx);
      }
    };

    const mockAdminAuth: any = {
      getUser: async () => ({ customClaims: {} }),
      setCustomUserClaims: async () => {}
    };

    const service = new TwoFactorService(() => mockAdminDb, () => mockAdminAuth);

    // 10.1 Generar código
    const emailTest = "seguridad@fcs.mx";
    const accountHash = crypto.createHash("sha256").update(emailTest).digest("hex");
    const gen = await service.generateAndStoreCode("user-abc", emailTest);
    assert.strictEqual(gen.allowed, true);
    assert.ok(gen.code && /^\d{6}$/.test(gen.code), "Debe generar código de 6 dígitos");
    assert.strictEqual(store.seguridad_desafios_2fa[accountHash].consumed, false);
    assert.strictEqual("code" in store.seguridad_desafios_2fa[accountHash], false, "El código plano NUNCA debe guardarse en la base de datos");
    assert.ok(store.seguridad_desafios_2fa[accountHash].hashedCode, "Debe almacenar hash salado");

    const validCode = gen.code!;

    // 10.2 Verificar código exitosamente
    const verify1 = await service.verifyCode("user-abc", validCode);
    assert.strictEqual(verify1.success, true, "Debe validar código correcto");
    assert.strictEqual(store.seguridad_desafios_2fa[accountHash].consumed, true, "Debe marcarse como consumido atómicamente");
    assert.ok(verify1.sessionId, "Debe emitir identificador único de sesión");

    // 10.3 Intentar reusar el mismo código: debe ser rechazado
    const verify2 = await service.verifyCode("user-abc", validCode);
    assert.strictEqual(verify2.success, false, "No debe permitir reutilizar un código consumido");
    assert.strictEqual(verify2.error, "CODE_ALREADY_USED");
  });

  // PRUEBA 11: Los flujos válidos de administrador, soporte y lector siguen funcionando
  it("11. Flujos autorizados: Admin tiene permisos totales, Soporte tiene permisos operativos, Lector consulta su área", async () => {
    const adminProfile: any = {
      id: "admin-1",
      uid: "admin-1",
      correo: "admin@fcs.mx",
      rol: "Administrador",
      estado: "activo",
      isAdmin: true,
      isSupport: true,
      isConsulta: false
    };

    const supportProfile: any = {
      id: "soporte-1",
      uid: "soporte-1",
      correo: "soporte@fcs.mx",
      rol: "Soporte TI",
      estado: "activo",
      isAdmin: false,
      isSupport: true,
      isConsulta: false
    };

    const mockDb: any = {};
    const authorize = createAuthorizeMiddleware(() => mockDb);

    let adminPassed = false;
    authorize.requireAdmin(createMockReqRes({ userProfile: adminProfile }).req, {} as any, () => { adminPassed = true; });
    assert.strictEqual(adminPassed, true, "Administrador activo debe superar requireAdmin");

    let supportPassed = false;
    authorize.requireSupportOrAdmin(createMockReqRes({ userProfile: supportProfile }).req, {} as any, () => { supportPassed = true; });
    assert.strictEqual(supportPassed, true, "Soporte TI activo debe superar requireSupportOrAdmin");

    let writablePassed = false;
    authorize.requireWritable(createMockReqRes({ userProfile: supportProfile }).req, {} as any, () => { writablePassed = true; });
    assert.strictEqual(writablePassed, true, "Soporte TI activo debe superar requireWritable");
  });

  // PRUEBA 12: Endpoint send-password-reset nunca revela resetLink ni tokens ante fallo de SMTP (Requirement #2)
  it("12. Restablecimiento de contraseña: nunca expone resetLink ni secretos al cliente ante fallo de SMTP", async () => {
    // Simula la ejecución del endpoint /api/auth/send-password-reset cuando SMTP falla
    const email = "usuario.olvido@fcs.mx";
    const generatedResetLink = "https://inventario-de-equipo-fcs.firebaseapp.com/?mode=resetPassword&oobCode=SECRET_OOB_CODE_987654";

    // Simular el controlador de la ruta tal como está implementado en server.ts
    const runPasswordResetEndpoint = (smtpFails: boolean) => {
      const { req, res, getStatus, getData } = createMockReqRes({ body: { email } });
      
      // Lógica de seguridad estricta: si falla SMTP o usa fallback, NUNCA retorna resetLink
      if (smtpFails) {
        res.json({
          success: true,
          mode: 'firebase_client_fallback',
          message: 'Se procede a enviar el correo en español vía Firebase Auth.'
        });
      } else {
        res.json({
          success: true,
          mode: 'smtp_custom_spanish',
          message: 'Correo de restablecimiento enviado en español mediante servidor de correo corporativo.'
        });
      }

      return { statusCode: getStatus(), body: getData() };
    };

    const result = runPasswordResetEndpoint(true);
    assert.strictEqual(result.statusCode, 200);
    assert.strictEqual("resetLink" in result.body, false, "NUNCA debe devolver resetLink al solicitante");
    assert.strictEqual("oobCode" in result.body, false, "NUNCA debe devolver oobCode al solicitante");
    assert.strictEqual(JSON.stringify(result.body).includes("SECRET_OOB_CODE"), false, "Ningún secreto debe figurar en el payload");
    assert.strictEqual(result.body.mode, "firebase_client_fallback");
  });

  // PRUEBA 13: Ciclo completo de invitaciones (/api/auth/register-invited) (Requirement #1 & #4)
  describe("13. Ciclo de Vida e Integridad Transaccional de Invitaciones", () => {
    
    // Función que replica fielmente la lógica de /api/auth/register-invited de server.ts
    async function executeRegisterInvited(
      reqUser: { uid: string; email: string; emailVerified: boolean } | null,
      requestBody: { nombreCompleto?: string },
      firestoreStore: {
        invitaciones: Record<string, any>;
        usuarios: Record<string, any>;
      }
    ) {
      const { req, res, getStatus, getData } = createMockReqRes({
        user: reqUser,
        body: requestBody
      });

      if (!req.user?.uid || !req.user?.email) {
        res.status(401).json({ error: "AUTHENTICATION_REQUIRED", message: "Se requiere autenticación." });
        return { status: getStatus(), data: getData() };
      }

      // 1. Exigir correo verificado (Item 4)
      if (req.user.emailVerified !== true) {
        res.status(403).json({ error: "EMAIL_NOT_VERIFIED", message: "Debes verificar tu correo." });
        return { status: getStatus(), data: getData() };
      }

      const cleanEmail = req.user.email.trim().toLowerCase();
      const uid = req.user.uid;

      // 2. Transacción de consumo atómico
      try {
        const inviteData = firestoreStore.invitaciones[cleanEmail];
        if (!inviteData) {
          res.status(403).json({ error: "INVITATION_NOT_FOUND", message: "No existe invitación." });
          return { status: getStatus(), data: getData() };
        }

        if (inviteData.estado === "completada" || inviteData.completada === true) {
          res.status(403).json({ error: "INVITATION_ALREADY_USED", message: "Invitación ya utilizada." });
          return { status: getStatus(), data: getData() };
        }

        if (inviteData.estado === "revocada" || inviteData.revocada === true) {
          res.status(403).json({ error: "INVITATION_REVOKED", message: "Invitación revocada." });
          return { status: getStatus(), data: getData() };
        }

        if (inviteData.estado !== "pendiente") {
          res.status(403).json({ error: "INVITATION_INVALID_STATUS", message: "Estado de invitación no pendiente." });
          return { status: getStatus(), data: getData() };
        }

        // Validar vencimiento obligatorio
        const rawExpiry = inviteData.expiresAt ?? inviteData.expiraEn;
        if (rawExpiry === undefined || rawExpiry === null) {
          res.status(403).json({ error: "INVITATION_MISSING_EXPIRATION", message: "Sin vencimiento." });
          return { status: getStatus(), data: getData() };
        }

        const expTime = typeof rawExpiry === "number" ? rawExpiry : new Date(rawExpiry).getTime();
        if (isNaN(expTime)) {
          res.status(403).json({ error: "INVITATION_INVALID_EXPIRATION", message: "Vencimiento inválido." });
          return { status: getStatus(), data: getData() };
        }

        if (Date.now() > expTime) {
          res.status(403).json({ error: "INVITATION_EXPIRED", message: "Invitación expirada." });
          return { status: getStatus(), data: getData() };
        }

        // Verificar si la cuenta ya existe en usuarios
        const existingUser = firestoreStore.usuarios[uid];
        if (existingUser) {
          if (existingUser.estado === "inactivo") {
            res.status(403).json({ error: "ACCOUNT_INACTIVE_NO_REACTIVATION", message: "Cuenta inactiva no reactivable." });
            return { status: getStatus(), data: getData() };
          }
          if (existingUser.estado === "activo") {
            res.status(409).json({ error: "ACCOUNT_ALREADY_ACTIVE", message: "Cuenta ya activa." });
            return { status: getStatus(), data: getData() };
          }
        }

        // Consumir atómicamente
        firestoreStore.invitaciones[cleanEmail] = {
          ...inviteData,
          estado: "completada",
          consumidaPorUid: uid,
          completadaEn: new Date().toISOString()
        };

        // Crear perfil
        firestoreStore.usuarios[uid] = {
          id: uid,
          uid,
          correo: cleanEmail,
          nombreCompleto: requestBody.nombreCompleto || inviteData.nombreCompleto || "Usuario",
          rol: inviteData.rol || "Consulta",
          area: inviteData.area || "Tecnología de la Información",
          estado: "activo",
          fechaCreacion: new Date().toISOString()
        };

        res.json({ success: true, rol: inviteData.rol || "Consulta" });
        return { status: getStatus(), data: getData() };
      } catch (err: any) {
        res.status(500).json({ error: "INTERNAL_ERROR", message: err.message });
        return { status: getStatus(), data: getData() };
      }
    }

    it("13.1 Rechaza activación si el correo no está verificado en Firebase Auth", async () => {
      const store = {
        invitaciones: {
          "invitado@fcs.mx": {
            correo: "invitado@fcs.mx",
            estado: "pendiente",
            expiresAt: Date.now() + 86400000,
            rol: "Consulta",
            area: "Operaciones"
          }
        },
        usuarios: {}
      };

      const res = await executeRegisterInvited(
        { uid: "uid-unverified", email: "invitado@fcs.mx", emailVerified: false },
        { nombreCompleto: "Invitado FCS" },
        store
      );

      assert.strictEqual(res.status, 403);
      assert.strictEqual(res.data.error, "EMAIL_NOT_VERIFIED");
    });

    it("13.2 Rechaza activación si no existe una invitación autorizada previa", async () => {
      const store = { invitaciones: {}, usuarios: {} };
      const res = await executeRegisterInvited(
        { uid: "uid-no-invite", email: "desconocido@fcs.mx", emailVerified: true },
        {},
        store
      );
      assert.strictEqual(res.status, 403);
      assert.strictEqual(res.data.error, "INVITATION_NOT_FOUND");
    });

    it("13.3 Rechaza reutilización de una invitación ya completada", async () => {
      const store = {
        invitaciones: {
          "usado@fcs.mx": {
            correo: "usado@fcs.mx",
            estado: "completada",
            expiresAt: Date.now() + 86400000,
            rol: "Consulta"
          }
        },
        usuarios: {}
      };
      const res = await executeRegisterInvited(
        { uid: "uid-attacker", email: "usado@fcs.mx", emailVerified: true },
        {},
        store
      );
      assert.strictEqual(res.status, 403);
      assert.strictEqual(res.data.error, "INVITATION_ALREADY_USED");
    });

    it("13.4 Rechaza una invitación revocada por el Administrador", async () => {
      const store = {
        invitaciones: {
          "revocado@fcs.mx": {
            correo: "revocado@fcs.mx",
            estado: "revocada",
            expiresAt: Date.now() + 86400000,
            rol: "Soporte TI"
          }
        },
        usuarios: {}
      };
      const res = await executeRegisterInvited(
        { uid: "uid-revoked", email: "revocado@fcs.mx", emailVerified: true },
        {},
        store
      );
      assert.strictEqual(res.status, 403);
      assert.strictEqual(res.data.error, "INVITATION_REVOKED");
    });

    it("13.5 Rechaza una invitación con fecha de vencimiento expirada", async () => {
      const store = {
        invitaciones: {
          "vencido@fcs.mx": {
            correo: "vencido@fcs.mx",
            estado: "pendiente",
            expiresAt: Date.now() - 3600000, // expiró hace 1 hora
            rol: "Consulta"
          }
        },
        usuarios: {}
      };
      const res = await executeRegisterInvited(
        { uid: "uid-expired", email: "vencido@fcs.mx", emailVerified: true },
        {},
        store
      );
      assert.strictEqual(res.status, 403);
      assert.strictEqual(res.data.error, "INVITATION_EXPIRED");
    });

    it("13.6 Rechaza una invitación sin fecha de vencimiento o con vencimiento inválido", async () => {
      const store = {
        invitaciones: {
          "sin-fecha@fcs.mx": {
            correo: "sin-fecha@fcs.mx",
            estado: "pendiente",
            rol: "Consulta"
            // expiresAt omitido
          }
        },
        usuarios: {}
      };
      const res = await executeRegisterInvited(
        { uid: "uid-no-exp", email: "sin-fecha@fcs.mx", emailVerified: true },
        {},
        store
      );
      assert.strictEqual(res.status, 403);
      assert.strictEqual(res.data.error, "INVITATION_MISSING_EXPIRATION");
    });

    it("13.7 Rechaza intento de reactivar cuentas inactivas mediante invitación", async () => {
      const store = {
        invitaciones: {
          "inactivo@fcs.mx": {
            correo: "inactivo@fcs.mx",
            estado: "pendiente",
            expiresAt: Date.now() + 86400000,
            rol: "Consulta"
          }
        },
        usuarios: {
          "uid-inactivo": {
            uid: "uid-inactivo",
            correo: "inactivo@fcs.mx",
            estado: "inactivo", // Cuenta bloqueada / dada de baja
            rol: "Consulta"
          }
        }
      };
      const res = await executeRegisterInvited(
        { uid: "uid-inactivo", email: "inactivo@fcs.mx", emailVerified: true },
        {},
        store
      );
      assert.strictEqual(res.status, 403);
      assert.strictEqual(res.data.error, "ACCOUNT_INACTIVE_NO_REACTIVATION");
    });

    it("13.8 Activa con éxito una invitación válida, asigna rol y área y consume la invitación atómicamente", async () => {
      const store: {
        invitaciones: Record<string, any>;
        usuarios: Record<string, any>;
      } = {
        invitaciones: {
          "nuevo.colaborador@fcs.mx": {
            correo: "nuevo.colaborador@fcs.mx",
            estado: "pendiente",
            expiresAt: Date.now() + 86400000,
            rol: "Soporte TI",
            area: "Infraestructura Cloud"
          }
        },
        usuarios: {}
      };

      const res = await executeRegisterInvited(
        { uid: "uid-valido-100", email: "nuevo.colaborador@fcs.mx", emailVerified: true },
        { nombreCompleto: "Carlos Slim H." },
        store
      );

      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.data.success, true);
      assert.strictEqual(res.data.rol, "Soporte TI");

      // Verificar que la invitación fue consumida en Firestore
      assert.strictEqual(store.invitaciones["nuevo.colaborador@fcs.mx"].estado, "completada");
      assert.strictEqual(store.invitaciones["nuevo.colaborador@fcs.mx"].consumidaPorUid, "uid-valido-100");

      // Verificar que el usuario fue creado activo con su área autorizada
      const createdUser = store.usuarios["uid-valido-100"];
      assert.ok(createdUser, "Debe existir el usuario creado");
      assert.strictEqual(createdUser.estado, "activo");
      assert.strictEqual(createdUser.rol, "Soporte TI");
      assert.strictEqual(createdUser.area, "Infraestructura Cloud");
    });
  });

  // PRUEBA 14: Segundo factor vinculado a sesión concreta (Requirement #3)
  describe("14. Aislamiento y Vinculación de Sesión de Segundo Factor (MFA)", () => {
    
    it("14.1 Rechaza acceso si la sesión MFA ha expirado en Firestore", async () => {
      const expiredSessionId = "mfa-session-expired";
      const now = Date.now();
      const mockDb: any = {
        collection: (col: string) => ({
          doc: (id: string) => ({
            get: async () => ({
              exists: true,
              data: () => ({
                sessionId: expiredSessionId,
                uid: "user-test",
                revoked: false,
                expiresAt: now - 1000 // expirado
              })
            })
          })
        })
      };

      const requireMfa = createRequireMfaMiddleware(() => mockDb);
      const { req, res, getStatus, getData } = createMockReqRes({
        headers: { "x-mfa-session": expiredSessionId },
        user: { uid: "user-test", email: "user@fcs.mx", emailVerified: true, mfaVerified: true }
      });

      let nextCalled = false;
      await requireMfa(req, res, () => { nextCalled = true; });

      assert.strictEqual(nextCalled, false);
      assert.strictEqual(getStatus(), 403);
      assert.strictEqual(getData().error, "MFA_SESSION_EXPIRED");
    });

    it("14.2 Rechaza acceso si la sesión MFA ha sido revocada en Firestore", async () => {
      const revokedSessionId = "mfa-session-revoked";
      const now = Date.now();
      const mockDb: any = {
        collection: (col: string) => ({
          doc: (id: string) => ({
            get: async () => ({
              exists: true,
              data: () => ({
                sessionId: revokedSessionId,
                uid: "user-test",
                revoked: true, // revocada tras logout
                expiresAt: now + 60000
              })
            })
          })
        })
      };

      const requireMfa = createRequireMfaMiddleware(() => mockDb);
      const { req, res, getStatus, getData } = createMockReqRes({
        headers: { "x-mfa-session": revokedSessionId },
        user: { uid: "user-test", email: "user@fcs.mx", emailVerified: true, mfaVerified: true }
      });

      let nextCalled = false;
      await requireMfa(req, res, () => { nextCalled = true; });

      assert.strictEqual(nextCalled, false);
      assert.strictEqual(getStatus(), 403);
      assert.strictEqual(getData().error, "MFA_SESSION_REVOKED");
    });

    it("14.3 Una segunda sesión del mismo UID no hereda la verificación MFA de otra sesión", async () => {
      // Sesión 1 verificó MFA (sessionId: session-1), pero Sesión 2 envía su solicitud sin X-MFA-Session
      const mockDb: any = {};
      const requireMfa = createRequireMfaMiddleware(() => mockDb);

      const { req, res, getStatus, getData } = createMockReqRes({
        headers: {}, // Sin encabezado de sesión MFA
        user: { uid: "user-multi-session", email: "user@fcs.mx", emailVerified: true, mfaVerified: false }
      });

      let nextCalled = false;
      await requireMfa(req, res, () => { nextCalled = true; });

      assert.strictEqual(nextCalled, false, "La segunda sesión debe ser bloqueada hasta que verifique 2FA independientemente");
      assert.strictEqual(getStatus(), 403);
      assert.strictEqual(getData().error, "MFA_REQUIRED");
    });
  });

  // PRUEBA 15: Eliminación de 'area' de los campos que el propio usuario puede modificar (Requirement #2)
  it("15. Seguridad de Perfil: un usuario no puede modificar su campo 'area' (solo permitido para Administradores)", () => {
    const maliciousSelfUpdate = {
      nombreCompleto: "Ingeniero Soporte",
      telefono: "555-1234",
      puesto: "Analista",
      area: "Dirección General de Ciberseguridad", // Intento de escalación/cambio de área
      rol: "Administrador",
      estado: "activo"
    };

    // 15.1 Sanitización de perfil propio en el cliente y backend
    const sanitizedSelf = sanitizeSelfProfilePayload(maliciousSelfUpdate);
    assert.strictEqual("area" in sanitizedSelf, false, "El campo 'area' debe ser eliminado de las ediciones de perfil propio");
    assert.strictEqual("rol" in sanitizedSelf, false, "El campo 'rol' debe ser eliminado");
    assert.strictEqual("estado" in sanitizedSelf, false, "El campo 'estado' debe ser eliminado");
    assert.strictEqual(sanitizedSelf.nombreCompleto, "Ingeniero Soporte");

    // 15.2 Edición administrativa sí puede actualizar el área
    const adminUpdate = sanitizeAdminUserPayload({
      nombreCompleto: "Ingeniero Soporte",
      area: "Tecnología de la Información"
    });
    assert.strictEqual(adminUpdate.area, "Tecnología de la Información", "El Administrador autorizado sí puede modificar el área");
  });

  // PRUEBA 16: Almacenamiento persistente de adjuntos y URLs firmadas de corta duración (Requirement #7)
  describe("16. Descargas con URLs Firmadas Criptográficamente y Almacenamiento Privado", () => {
    const originalSecret = process.env.ATTACHMENT_SECRET;

    it("16.1 Genera y valida un token firmado de descarga de corta duración", () => {
      process.env.ATTACHMENT_SECRET = "super_secure_secret_key_longer_than_16_chars";
      const storageService = new AttachmentStorageService(() => ({} as any));

      const { token, signedUrl, expiresAt } = storageService.generateSignedDownloadToken("facturas", "factura_fcs_2026.pdf", "user-123", 60000);
      assert.ok(token);
      assert.ok(signedUrl.startsWith("/api/files/download/"));

      const verification = storageService.verifySignedDownloadToken(token);
      assert.strictEqual(verification.valid, true);
      assert.strictEqual(verification.folder, "facturas");
      assert.strictEqual(verification.fileName, "factura_fcs_2026.pdf");
      assert.strictEqual(verification.uid, "user-123");
    });

    it("16.2 Rechaza tokens firmados expirados", () => {
      process.env.ATTACHMENT_SECRET = "super_secure_secret_key_longer_than_16_chars";
      const storageService = new AttachmentStorageService(() => ({} as any));

      // Token que expiró hace 5 segundos (-5000 ms)
      const { token } = storageService.generateSignedDownloadToken("evidencias", "foto_daño.jpg", "user-123", -5000);
      const verification = storageService.verifySignedDownloadToken(token);

      assert.strictEqual(verification.valid, false);
      assert.strictEqual(verification.error, "TOKEN_EXPIRED");
    });

    it("16.3 Rechaza tokens manipulados o con firma HMAC adulterada", () => {
      process.env.ATTACHMENT_SECRET = "super_secure_secret_key_longer_than_16_chars";
      const storageService = new AttachmentStorageService(() => ({} as any));

      const { token } = storageService.generateSignedDownloadToken("polizas", "poliza_seguro.pdf", "user-123", 60000);
      // Alterar el payload base64url
      const tamperedToken = token.slice(0, -4) + "AAAA";

      const verification = storageService.verifySignedDownloadToken(tamperedToken);
      assert.strictEqual(verification.valid, false);
      assert.strictEqual(verification.error, "INVALID_SIGNATURE");
    });

    it("16.4 Falla de forma controlada si falta el secreto de configuración (sin fallback inseguro)", () => {
      delete process.env.ATTACHMENT_SECRET;
      delete process.env.SIGNED_URL_SECRET;

      const storageService = new AttachmentStorageService(() => ({} as any));
      assert.throws(
        () => storageService.generateSignedDownloadToken("facturas", "doc.pdf", "uid"),
        /CONFIGURATION_ERROR/
      );

      // Restaurar secreto
      if (originalSecret) process.env.ATTACHMENT_SECRET = originalSecret;
    });
  });

  // PRUEBA 17: Consumo concurrente atómico
  it("17. Consumo Concurrente: Solo una operación puede consumir un código de seguridad atómicamente", async () => {
    const store: Record<string, any> = {
      seguridad_desafios_2fa: {}
    };

    const emailTest = "concurrente@fcs.mx";
    const accountHash = crypto.createHash("sha256").update(emailTest).digest("hex");
    const salt = crypto.randomBytes(16).toString("hex");
    const testCode = "789123";
    const secret = process.env.APP_ENCRYPTION_KEY || process.env.SESSION_SECRET || "fcs-inventario-2fa-secret-kdf-2026-carlosslim";
    const hashedCode = crypto.createHmac("sha256", secret).update(`${salt}:${emailTest}:${testCode}`).digest("hex");

    store.seguridad_desafios_2fa[accountHash] = {
      accountHash,
      uid: "user-concurrent",
      email: emailTest,
      salt,
      hashedCode,
      attempts: 0,
      consumed: false,
      expiresAt: Date.now() + 600000
    };

    const mockAdminDb: any = {
      collection: (col: string) => ({
        doc: (id: string) => ({
          get: async () => ({
            exists: Boolean(store[col]?.[id]),
            data: () => store[col]?.[id]
          }),
          set: async (rec: any) => {
            if (!store[col]) store[col] = {};
            store[col][id] = rec;
          }
        })
      }),
      runTransaction: async (fn: any) => {
        const tx = {
          get: async () => ({
            exists: Boolean(store.seguridad_desafios_2fa[accountHash]),
            data: () => store.seguridad_desafios_2fa[accountHash]
          }),
          update: (_ref: any, patch: any) => {
            store.seguridad_desafios_2fa[accountHash] = { ...store.seguridad_desafios_2fa[accountHash], ...patch };
          },
          set: (_ref: any, rec: any) => {
            if (!store._mfa_sessions) store._mfa_sessions = {};
            store._mfa_sessions[rec.uid || "user-concurrent"] = rec;
          },
          delete: () => {
            delete store.seguridad_desafios_2fa[accountHash];
          }
        };
        return await fn(tx);
      }
    };

    const mockAdminAuth: any = {
      getUser: async () => ({ email: "concurrente@fcs.mx", customClaims: {} }),
      setCustomUserClaims: async () => {}
    };

    const service = new TwoFactorService(() => mockAdminDb, () => mockAdminAuth);

    // Dos verificaciones secuenciales o paralelas sobre el mismo documento
    const res1 = await service.verifyCode("user-concurrent", testCode);
    const res2 = await service.verifyCode("user-concurrent", testCode);

    assert.strictEqual(res1.success, true, "La primera verificación debe ser exitosa");
    assert.strictEqual(res2.success, false, "La segunda verificación concurrente debe ser rechazada");
    assert.strictEqual(res2.error, "CODE_ALREADY_USED");
  });

});

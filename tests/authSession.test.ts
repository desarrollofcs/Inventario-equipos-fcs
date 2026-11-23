import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { isTwoFactorClaimFresh } from '../server/services/twoFactorService';
import { resolveLinkedProfileId, createAuthorizeMiddleware } from '../server/middleware/authorize';
import { createAuthenticateMiddleware } from '../server/middleware/authenticate';

/** Firestore mínimo en memoria: doc().get/set y where('correo','==').limit().get */
function memoryDb(initial: Record<string, Record<string, any>>) {
  const data: Record<string, Record<string, any>> = JSON.parse(JSON.stringify(initial));
  const writes: string[] = [];
  const db: any = {
    collection: (name: string) => {
      data[name] = data[name] || {};
      const col = data[name];
      return {
        doc: (id: string) => ({
          get: async () => ({ exists: id in col, id, data: () => col[id] }),
          set: async (value: any) => { col[id] = value; writes.push(`${name}/${id}`); },
        }),
        where: (field: string, _op: string, value: any) => ({
          limit: () => ({
            get: async () => {
              const docs = Object.entries(col)
                .filter(([, v]) => v[field] === value)
                .map(([id, v]) => ({ id, data: () => v }));
              return { empty: docs.length === 0, size: docs.length, docs };
            },
          }),
        }),
      };
    },
  };
  return { db, data, writes };
}

describe('2FA ligado a cada inicio de sesión', () => {
  const now = Date.now();
  const authTime = Math.floor((now - 60_000) / 1000);

  it('acepta un 2FA verificado después de iniciar esta sesión', () => {
    assert.equal(isTwoFactorClaimFresh({ twoFactorVerified: true, twoFactorVerifiedAt: now - 1000, authTime }), true);
  });

  it('rechaza un 2FA hecho en una sesión anterior (otro dispositivo)', () => {
    assert.equal(isTwoFactorClaimFresh({ twoFactorVerified: true, twoFactorVerifiedAt: (authTime - 10) * 1000, authTime }), false);
  });

  it('rechaza un 2FA con más de 12 horas', () => {
    assert.equal(isTwoFactorClaimFresh({ twoFactorVerified: true, twoFactorVerifiedAt: now - 13 * 3600e3 }), false);
  });

  it('rechaza tokens sin la marca de 2FA', () => {
    assert.equal(isTwoFactorClaimFresh({ authTime }), false);
    assert.equal(isTwoFactorClaimFresh(null), false);
  });

  it('requireTwoFactor responde 403 sin 2FA vigente y deja pasar con 2FA vigente', () => {
    const { requireTwoFactor } = createAuthenticateMiddleware(() => ({}) as any);
    const run = (user: any) => {
      let status = 200; let nextCalled = false;
      const res: any = { status: (c: number) => { status = c; return res; }, json: () => res };
      requireTwoFactor({ user } as any, res, () => { nextCalled = true; });
      return { status, nextCalled };
    };
    assert.deepEqual(run({ uid: 'u', twoFactorVerified: true, twoFactorVerifiedAt: (authTime - 10) * 1000, authTime }), { status: 403, nextCalled: false });
    assert.deepEqual(run({ uid: 'u', twoFactorVerified: true, twoFactorVerifiedAt: now - 1000, authTime }), { status: 200, nextCalled: true });
  });
});

describe('Enlace entre cuenta de Firebase y perfil existente', () => {
  it('liga por correo solo si el correo está verificado, y guarda el enlace', async () => {
    const { db, data } = memoryDb({ usuarios: { perfil1: { correo: 'ana@fcs.org', estado: 'activo' } } });
    assert.equal(await resolveLinkedProfileId(db, 'uidAna', 'ana@fcs.org', false), null, 'sin verificar no liga');
    assert.equal(data.cuentas?.uidAna, undefined);
    assert.equal(await resolveLinkedProfileId(db, 'uidAna', 'ana@fcs.org', true), 'perfil1');
    assert.equal(data.cuentas.uidAna.usuarioId, 'perfil1');
  });

  it('usa un enlace existente solo si el correo coincide', async () => {
    const { db } = memoryDb({ cuentas: { uidX: { usuarioId: 'perfilAdmin', correo: 'admin@fcs.org' } } });
    assert.equal(await resolveLinkedProfileId(db, 'uidX', 'admin@fcs.org', false), 'perfilAdmin');
    assert.equal(await resolveLinkedProfileId(db, 'uidX', 'otro@fcs.org', true), null);
  });

  it('con perfiles duplicados solo liga si exactamente uno está activo', async () => {
    const dup = memoryDb({ usuarios: { a: { correo: 'x@fcs.org', estado: 'activo' }, b: { correo: 'x@fcs.org', estado: 'activo' } } });
    assert.equal(await resolveLinkedProfileId(dup.db, 'u1', 'x@fcs.org', true), null);
    const one = memoryDb({ usuarios: { a: { correo: 'x@fcs.org', estado: 'inactivo' }, b: { correo: 'x@fcs.org', estado: 'activo' } } });
    assert.equal(await resolveLinkedProfileId(one.db, 'u1', 'x@fcs.org', true), 'b');
  });

  it('attachUserProfile resuelve el perfil ligado conservando su ID original', async () => {
    const { db } = memoryDb({ usuarios: { perfilViejo: { correo: 'ana@fcs.org', rol: 'Soporte TI', estado: 'activo', nombreCompleto: 'Ana' } } });
    const { attachUserProfile } = createAuthorizeMiddleware(() => db);
    const req: any = { user: { uid: 'uidAna', email: 'ana@fcs.org', emailVerified: true } };
    let nextCalled = false;
    const res: any = { status: () => res, json: () => res };
    await attachUserProfile(req, res, () => { nextCalled = true; });
    assert.equal(nextCalled, true);
    assert.equal(req.userProfile.id, 'perfilViejo');
    assert.equal(req.userProfile.isSupport, true);
  });

  it('attachUserProfile rechaza a quien no tiene perfil aunque su correo esté verificado', async () => {
    const { db } = memoryDb({ usuarios: {} });
    const { attachUserProfile } = createAuthorizeMiddleware(() => db);
    let status = 200;
    const res: any = { status: (c: number) => { status = c; return res; }, json: () => res };
    await attachUserProfile({ user: { uid: 'u', email: 'nadie@fcs.org', emailVerified: true } } as any, res, () => {});
    assert.equal(status, 403);
  });
});

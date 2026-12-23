// Demo accounts: their passwords are public, so with DEMO_READ_ONLY on they can look but not change
// anything. The middleware refuses every write by a demo account except signing in/out and downloads.
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import express from 'express';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Config } from '../../server/src/config';
import { errorHandler } from '../../server/src/middleware/errorHandler';
import { demoReadOnly } from '../../server/src/middleware/demoReadOnly';
import { AuthService } from '../../server/src/services/AuthService';
import type { UserRecord, UserRepository } from '../../server/src/repositories/UserRepository';

const DEMO = 1;
const REAL = 2;

let server: Server;
let base: string;
let lookups = 0;

beforeAll(async () => {
  const app = express();
  // Stands in for express-session: the x-user header picks who is logged in.
  app.use((req, _res, next) => {
    const id = req.get('x-user');
    (req as any).session = id ? { userId: Number(id) } : {};
    next();
  });
  app.use(demoReadOnly({ isDemo: async (id) => { lookups++; return id === DEMO; } }));
  app.all('*', (_req, res) => res.json({ ok: true }));
  app.use(errorHandler);
  server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://localhost:${(server.address() as AddressInfo).port}`;
});
afterAll(() => new Promise<void>((done) => server.close(() => done())));

const send = (method: string, path: string, user?: number) =>
  fetch(base + path, { method, headers: user ? { 'x-user': String(user) } : {} });

describe('demoReadOnly', () => {
  it('refuses every change a demo account tries, with a message saying why', async () => {
    const writes: [string, string][] = [
      ['POST', '/portfolio/orders'], ['POST', '/portfolio/reset'], ['PATCH', '/account'], ['POST', '/uploads/avatar'],
      ['POST', '/lists'], ['PUT', '/lists/7'], ['POST', '/lists/7/publish'], ['POST', '/lists/7/copy'], ['DELETE', '/lists/7'],
      ['PUT', '/lists/7/like'], ['POST', '/lists/7/comments'], ['PATCH', '/comments/3'], ['DELETE', '/comments/3'],
      ['POST', '/some/future/route'],
    ];
    for (const [method, path] of writes) {
      const res = await send(method, path, DEMO);
      expect(res.status, `${method} ${path}`).toBe(403);
      expect(await res.json()).toMatchObject({ code: 'DEMO_READ_ONLY', message: expect.stringMatching(/read-only/) });
    }
  });

  it('lets a demo account read, sign in and out, and download', async () => {
    for (const [method, path] of [
      ['GET', '/portfolio'], ['GET', '/lists/7'], ['POST', '/auth/login'], ['POST', '/auth/logout'],
      ['POST', '/auth/register'], ['POST', '/lists/7/export'], ['POST', '/portfolio/trades/export'],
    ]) {
      expect((await send(method, path, DEMO)).status, `${method} ${path}`).toBe(200);
    }
  });

  it('leaves real accounts and guests alone, and only looks up the account on writes', async () => {
    lookups = 0;
    expect((await send('POST', '/portfolio/orders', REAL)).status).toBe(200);
    expect((await send('DELETE', '/lists/7', REAL)).status).toBe(200);
    expect((await send('POST', '/portfolio/orders')).status).toBe(200); // a guest: requireAuth answers it
    expect((await send('GET', '/portfolio', DEMO)).status).toBe(200);
    expect(lookups).toBe(2);
  });

  it('does not match a download path that only starts like one', async () => {
    expect((await send('POST', '/lists/7/export/../../reset', DEMO)).status).toBe(403);
    expect((await send('POST', '/lists/7/exports', DEMO)).status).toBe(403);
  });
});

describe('DEMO_READ_ONLY', () => {
  const env = { NODE_ENV: 'test', DATABASE_URL: 'postgres://u:p@localhost:5432/papertrade' };

  it('is off unless set to true', () => {
    expect(Config.fromEnv(env).demoReadOnly).toBe(false);
    expect(Config.fromEnv({ ...env, DEMO_READ_ONLY: 'true' }).demoReadOnly).toBe(true);
    expect(() => Config.fromEnv({ ...env, DEMO_READ_ONLY: 'yes' })).toThrow(/DEMO_READ_ONLY/);
  });

  it('tells the client an account is read-only only for a demo account with the setting on', async () => {
    const record = (demo: boolean): UserRecord => ({ id: 1, email: 'a@b.c', username: 'A', sharePortfolio: true, avatarVersion: 0, demo });
    const auth = (user: UserRecord, on: boolean) =>
      new AuthService({ transaction: async () => { throw new Error('unused'); } }, { findById: async () => user } as unknown as UserRepository,
        { hash: async () => '', verify: async () => true }, null, () => {}, on);

    expect(await auth(record(true), true).me(1)).toEqual({ id: 1, email: 'a@b.c', username: 'A', sharePortfolio: true, avatarVersion: 0, readOnly: true });
    expect((await auth(record(true), false).me(1))?.readOnly).toBe(false);
    expect((await auth(record(false), true).me(1))?.readOnly).toBe(false);
  });
});

// Production hardening: configuration checks, the CSRF origin check, rate limits and error responses.
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import express, { type Express } from 'express';
import { afterEach, describe, expect, it } from 'vitest';
import { Config } from '../../server/src/config';
import { errorHandler } from '../../server/src/middleware/errorHandler';
import { rateLimits } from '../../server/src/middleware/rateLimits';
import { cloudFrontProto, sameOriginOnly } from '../../server/src/middleware/security';

const DB = 'postgres://u:p@localhost:5432/papertrade';
const SECRET = 's'.repeat(32);

describe('Config.fromEnv', () => {
  it('reads a valid environment, with defaults', () => {
    const c = Config.fromEnv({ NODE_ENV: 'prod', DATABASE_URL: DB, SESSION_SECRET: SECRET, S3_BUCKET: 'papertrade-media' });
    expect(c).toMatchObject({ env: 'prod', port: 4000, trustProxy: 0, allowedOrigins: [], logLevel: 'info', clientDistDir: null });
  });

  it('requires file storage in prod, and finds the storage origins for the CSP', () => {
    expect(() => Config.fromEnv({ NODE_ENV: 'prod', DATABASE_URL: DB, SESSION_SECRET: SECRET })).toThrow(/S3_BUCKET/);
    expect(Config.fromEnv({ NODE_ENV: 'dev', DATABASE_URL: DB }).storage).toBeNull();

    const aws = Config.fromEnv({ NODE_ENV: 'prod', DATABASE_URL: DB, SESSION_SECRET: SECRET, S3_BUCKET: 'papertrade-media', S3_REGION: 'us-east-2' });
    expect(aws.storage).toMatchObject({ endpoint: null, mediaUrl: '' }); // avatars through CloudFront, same site
    expect(aws.storageOrigins).toEqual({ upload: 'https://papertrade-media.s3.us-east-2.amazonaws.com', media: null });

    const local = Config.fromEnv({
      NODE_ENV: 'dev', DATABASE_URL: DB, S3_BUCKET: 'papertrade-media',
      S3_ENDPOINT: 'http://s3:9090', S3_PUBLIC_ENDPOINT: 'http://localhost:9090/',
    });
    expect(local.storage?.mediaUrl).toBe('http://localhost:9090/papertrade-media');
    expect(local.storageOrigins).toEqual({ upload: 'http://localhost:9090', media: 'http://localhost:9090' });
    expect(() => Config.fromEnv({ NODE_ENV: 'dev', DATABASE_URL: DB, S3_BUCKET: 'Bad_Bucket' })).toThrow(/S3_BUCKET/);
  });

  it('lists every problem at once', () => {
    expect(() => Config.fromEnv({ NODE_ENV: 'staging', DATABASE_URL: 'mysql://x', PORT: 'abc' }))
      .toThrow(/NODE_ENV[\s\S]*DATABASE_URL[\s\S]*PORT/);
  });

  it('refuses a short session secret in prod only', () => {
    expect(() => Config.fromEnv({ NODE_ENV: 'prod', DATABASE_URL: DB, SESSION_SECRET: 'short' })).toThrow(/SESSION_SECRET/);
    expect(Config.fromEnv({ NODE_ENV: 'test', DATABASE_URL: DB }).sessionSecret.length).toBeGreaterThanOrEqual(32);
  });

  it('checks allowed origins', () => {
    expect(Config.fromEnv({ NODE_ENV: 'test', DATABASE_URL: DB, ALLOWED_ORIGINS: 'https://a.example, https://b.example' }).allowedOrigins)
      .toEqual(['https://a.example', 'https://b.example']);
    expect(() => Config.fromEnv({ NODE_ENV: 'test', DATABASE_URL: DB, ALLOWED_ORIGINS: 'https://a.example/path' })).toThrow(/ALLOWED_ORIGINS/);
  });
});

let server: Server | null = null;
afterEach(() => new Promise<void>((done) => (server ? server.close(() => done()) : done())));

async function serve(app: Express): Promise<string> {
  server = app.listen(0);
  await new Promise((r) => server!.once('listening', r));
  return `http://localhost:${(server!.address() as AddressInfo).port}`;
}

function post(url: string, headers: Record<string, string> = {}, body: unknown = {}) {
  return fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) });
}

describe('sameOriginOnly', () => {
  const app = (allowed: string[] = []) => {
    const a = express();
    a.use(sameOriginOnly(allowed));
    a.all('/x', (_req, res) => res.json({ ok: true }));
    a.use(errorHandler);
    return a;
  };

  it('lets same-origin and non-browser requests through, and refuses other sites', async () => {
    const base = await serve(app());
    const host = new URL(base).host;
    expect((await post(`${base}/x`, { Origin: `http://${host}` })).status).toBe(200);
    expect((await post(`${base}/x`)).status).toBe(200); // curl, server-to-server: no Origin, no cookie
    expect((await fetch(`${base}/x`, { headers: { Origin: 'https://evil.example' } })).status).toBe(200); // GET is safe

    const refused = await post(`${base}/x`, { Origin: 'https://evil.example' });
    expect(refused.status).toBe(403);
    expect(await refused.json()).toMatchObject({ code: 'FORBIDDEN_ORIGIN' });
    expect((await post(`${base}/x`, { Referer: 'https://evil.example/page' })).status).toBe(403);
    expect((await post(`${base}/x`, { 'Sec-Fetch-Site': 'cross-site' })).status).toBe(403);
    expect((await post(`${base}/x`, { Origin: 'null' })).status).toBe(403);
  });

  it('uses the configured origins when there are any', async () => {
    const base = await serve(app(['https://papertrade.example']));
    expect((await post(`${base}/x`, { Origin: 'https://papertrade.example' })).status).toBe(200);
    expect((await post(`${base}/x`, { Origin: base })).status).toBe(403);
  });
});

describe('cloudFrontProto', () => {
  it('makes req.secure true behind CloudFront over HTTPS', async () => {
    const a = express();
    a.set('trust proxy', 1);
    a.use(cloudFrontProto);
    a.get('/x', (req, res) => res.json({ secure: req.secure }));
    const base = await serve(a);
    expect(await (await fetch(`${base}/x`, { headers: { 'CloudFront-Forwarded-Proto': 'https' } })).json()).toEqual({ secure: true });
    expect(await (await fetch(`${base}/x`)).json()).toEqual({ secure: false });
  });
});

describe('rateLimits', () => {
  const app = () => {
    const a = express();
    a.use(express.json());
    a.use(rateLimits({ scale: 0.3 })); // login: 3 failures per 15 minutes
    a.post('/auth/login', (req, res) => res.status(req.body.password === 'right' ? 200 : 401).json({}));
    a.post('/auth/register', (_req, res) => res.status(201).json({}));
    a.use(errorHandler);
    return a;
  };

  it('blocks after repeated failed logins, with a clear message and Retry-After', async () => {
    const base = await serve(app());
    for (let i = 0; i < 3; i++) expect((await post(`${base}/auth/login`, {}, { password: 'wrong' })).status).toBe(401);
    const blocked = await post(`${base}/auth/login`, {}, { password: 'wrong' });
    expect(blocked.status).toBe(429);
    expect(blocked.headers.get('retry-after')).toBeTruthy();
    expect(await blocked.json()).toMatchObject({ code: 'RATE_LIMITED', message: expect.stringMatching(/login attempts/) });
  });

  it('does not count successful logins', async () => {
    const base = await serve(app());
    for (let i = 0; i < 6; i++) expect((await post(`${base}/auth/login`, {}, { password: 'right' })).status).toBe(200);
  });
});

describe('errorHandler', () => {
  it('answers unexpected errors with a request ID and no details', async () => {
    const a = express();
    a.use((req, _res, next) => {
      (req as any).id = 'req-123';
      next();
    });
    a.get('/boom', () => {
      throw new Error('relation "secret_table" does not exist');
    });
    a.use(errorHandler);
    const base = await serve(a);
    const original = console.error;
    console.error = () => {};
    try {
      const res = await fetch(`${base}/boom`);
      expect(res.status).toBe(500);
      const body = await res.text();
      expect(JSON.parse(body)).toEqual({ code: 'INTERNAL', message: 'Something went wrong.', requestId: 'req-123' });
      expect(body).not.toMatch(/secret_table/);
    } finally {
      console.error = original;
    }
  });
});

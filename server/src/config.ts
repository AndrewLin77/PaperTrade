// Config — read once from the environment and checked with a schema, so a bad deployment fails at
// start-up with every problem listed, instead of at the first request that needs the missing value.
import { z } from 'zod';

export type Env = 'dev' | 'test' | 'prod';

const DEV_SECRET = 'insecure-development-secret-do-not-use';
const LOG_LEVELS = ['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'] as const;
export type LogLevel = (typeof LOG_LEVELS)[number];

const schema = z.object({
  NODE_ENV: z.enum(['dev', 'test', 'prod']).default('dev'),
  DATABASE_URL: z.string().refine((u) => URL.canParse(u) && /^postgres(ql)?:$/.test(new URL(u).protocol), 'must be a postgres:// URL'),
  SESSION_SECRET: z.string().default(''),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  /** How many proxies sit in front of the app (1 behind CloudFront); 0 trusts no forwarded headers. */
  TRUST_PROXY: z.coerce.number().int().min(0).max(5).default(0),
  /** Origins allowed to make state-changing requests, comma-separated. Empty: the request's own host. */
  ALLOWED_ORIGINS: z.string().default(''),
  LOG_LEVEL: z.enum(LOG_LEVELS).optional(),
  /** Secure session cookies (HTTPS only). Defaults to on in prod; docker compose on http://localhost turns it off. */
  COOKIE_SECURE: z.enum(['true', 'false']).optional(),
  /** When set, the API also serves the built client from this folder (used by docker compose). */
  CLIENT_DIST_DIR: z.string().optional(),
});

export class Config {
  constructor(
    readonly databaseUrl: string,
    readonly sessionSecret: string,
    readonly port: number,
    readonly env: Env,
    readonly trustProxy = 0,
    readonly allowedOrigins: readonly string[] = [],
    readonly logLevel: LogLevel = env === 'test' ? 'silent' : 'info',
    readonly clientDistDir: string | null = null,
    readonly cookieSecure = env === 'prod',
  ) {}

  static fromEnv(source: NodeJS.ProcessEnv = process.env): Config {
    const parsed = schema.safeParse(source);
    if (!parsed.success) {
      const problems = parsed.error.issues.map((i) => `  ${i.path.join('.')}: ${i.message}`).join('\n');
      throw new Error(`Invalid configuration:\n${problems}`);
    }
    const e = parsed.data;

    let secret = e.SESSION_SECRET;
    if (secret.length < 32) {
      if (e.NODE_ENV === 'prod') throw new Error('Invalid configuration:\n  SESSION_SECRET: must be at least 32 characters in prod');
      if (e.NODE_ENV === 'dev') console.warn('SESSION_SECRET is missing or short; using an insecure development secret.');
      secret = DEV_SECRET;
    }

    const origins = e.ALLOWED_ORIGINS.split(',').map((o) => o.trim()).filter(Boolean);
    for (const o of origins) {
      if (!URL.canParse(o) || new URL(o).origin !== o) {
        throw new Error(`Invalid configuration:\n  ALLOWED_ORIGINS: "${o}" is not an origin like https://example.com`);
      }
    }

    return new Config(
      e.DATABASE_URL,
      secret,
      e.PORT,
      e.NODE_ENV,
      e.TRUST_PROXY,
      origins,
      e.LOG_LEVEL ?? (e.NODE_ENV === 'test' ? 'silent' : 'info'),
      e.CLIENT_DIST_DIR ?? null,
      e.COOKIE_SECURE ? e.COOKIE_SECURE === 'true' : e.NODE_ENV === 'prod',
    );
  }
}

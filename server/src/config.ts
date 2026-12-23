// Config — read once from the environment and checked with a schema, so a bad deployment fails at
// start-up with every problem listed, instead of at the first request that needs the missing value.
import { z } from 'zod';

export type Env = 'dev' | 'test' | 'prod';

const DEV_SECRET = 'insecure-development-secret-do-not-use';
const LOG_LEVELS = ['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'] as const;
export type LogLevel = (typeof LOG_LEVELS)[number];

/** An empty value (FOO= in a .env file) means "not set". */
const unsetIfEmpty = <T extends z.ZodType>(t: T) => z.preprocess((v) => (v === '' ? undefined : v), t);
const optionalUrl = unsetIfEmpty(z.string().refine(URL.canParse, 'must be a URL').optional());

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
  /** File storage for avatars and exports. Unset: those features answer 503 (required in prod). */
  S3_BUCKET: unsetIfEmpty(z.string().regex(/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/, 'must be an S3 bucket name').optional()),
  S3_REGION: z.string().default('us-east-1'),
  /** An S3-compatible server instead of AWS, e.g. S3Mock at http://localhost:9090. */
  S3_ENDPOINT: optionalUrl,
  /** Where browsers reach S3_ENDPOINT, when the API reaches it by another name (docker compose). */
  S3_PUBLIC_ENDPOINT: optionalUrl,
  /** Base URL where avatars/… objects are public. Default: the site itself in AWS (CloudFront), or the emulator's bucket URL. */
  MEDIA_URL: unsetIfEmpty(z.string().optional()),
  /** Refuse every change from the demo (sample) accounts, whose passwords are public. On in AWS. */
  DEMO_READ_ONLY: z.enum(['true', 'false']).default('false'),
});

export interface StorageConfig {
  bucket: string;
  region: string;
  endpoint: string | null;
  publicEndpoint: string | null;
  /** '' means the site's own origin. */
  mediaUrl: string;
}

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
    readonly storage: StorageConfig | null = null,
    readonly demoReadOnly = false,
  ) {}

  /** Origins outside the site that the browser must be allowed to reach: S3 for uploads and images. */
  get storageOrigins(): { upload: string | null; media: string | null } {
    const s = this.storage;
    if (!s) return { upload: null, media: null };
    const upload = s.publicEndpoint ?? s.endpoint ?? `https://${s.bucket}.s3.${s.region}.amazonaws.com`;
    return { upload: new URL(upload).origin, media: URL.canParse(s.mediaUrl) ? new URL(s.mediaUrl).origin : null };
  }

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

    if (e.NODE_ENV === 'prod' && !e.S3_BUCKET) throw new Error('Invalid configuration:\n  S3_BUCKET: required in prod');
    const browserEndpoint = e.S3_PUBLIC_ENDPOINT ?? e.S3_ENDPOINT ?? null;
    const storage: StorageConfig | null = e.S3_BUCKET
      ? {
        bucket: e.S3_BUCKET,
        region: e.S3_REGION,
        endpoint: e.S3_ENDPOINT ?? null,
        publicEndpoint: e.S3_PUBLIC_ENDPOINT ?? null,
        mediaUrl: (e.MEDIA_URL ?? (browserEndpoint ? `${browserEndpoint.replace(/\/+$/, '')}/${e.S3_BUCKET}` : '')).replace(/\/+$/, ''),
      }
      : null;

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
      storage,
      e.DEMO_READ_ONLY === 'true',
    );
  }
}

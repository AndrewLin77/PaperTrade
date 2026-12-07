// Config — read once from the environment.
export type Env = 'dev' | 'test' | 'prod';

export class Config {
  constructor(
    readonly databaseUrl: string,
    readonly sessionSecret: string,
    readonly port: number,
    readonly env: Env,
  ) {}

  static fromEnv(): Config {
    const env = (process.env.NODE_ENV as Env) || 'dev';
    const secret = process.env.SESSION_SECRET ?? '';
    if (secret.length < 32) {
      if (env === 'prod') throw new Error('SESSION_SECRET must be set to a long random string.');
      console.warn('SESSION_SECRET is missing or short; using an insecure development secret.');
    }
    return new Config(
      process.env.DATABASE_URL ?? '',
      secret.length >= 32 ? secret : 'insecure-development-secret-do-not-use',
      Number(process.env.PORT ?? 4000),
      env,
    );
  }
}

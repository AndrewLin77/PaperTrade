// Config — read once from the environment.
export class Config {
  constructor(
    readonly databaseUrl: string,
    readonly sessionSecret: string,
    readonly port: number,
    readonly env: 'dev' | 'test' | 'prod',
  ) {}

  static fromEnv(): Config {
    return new Config(
      process.env.DATABASE_URL ?? '',
      process.env.SESSION_SECRET ?? 'dev-secret',
      Number(process.env.PORT ?? 4000),
      (process.env.NODE_ENV as 'dev' | 'test' | 'prod') ?? 'dev',
    );
  }
}

// App — Facade / composition root: wires Database, repositories, services, controllers and middleware.
import { randomUUID } from 'node:crypto';
import type { Server } from 'node:http';
import path from 'node:path';
import express, { type Express } from 'express';
import session from 'express-session';
import connectPgSimple from 'connect-pg-simple';
import { pinoHttp } from 'pino-http';
import type { Logger } from 'pino';
import type { Config } from './config';
import { Database } from './db/Database';
import { PasswordHasher, type Hasher } from './adapters/PasswordHasher';
import { NotFoundError } from './errors/AppError';
import { demoReadOnly } from './middleware/demoReadOnly';
import { errorHandler } from './middleware/errorHandler';
import { noStore } from './middleware/noStore';
import { cloudFrontProto, sameOriginOnly, securityHeaders } from './middleware/security';
import { S3ObjectStore, type ObjectStore } from './adapters/ObjectStore';
import { AvatarStorage } from './services/AvatarStorage';
import { ExportService } from './services/ExportService';
import { rateLimits } from './middleware/rateLimits';
import { createLogger } from './logger';
import { UserRepository } from './repositories/UserRepository';
import { AuthService } from './services/AuthService';
import { AuthController, SESSION_COOKIE } from './controllers/AuthController';
import { SecurityRepository } from './repositories/SecurityRepository';
import { MarketService } from './services/MarketService';
import { MarketController } from './controllers/MarketController';
import { PortfolioRepository } from './repositories/PortfolioRepository';
import { TradingService } from './services/TradingService';
import { PortfolioController } from './controllers/PortfolioController';
import { RankingRepository } from './repositories/RankingRepository';
import { RankingService } from './services/RankingService';
import { RankingController } from './controllers/RankingController';
import { ListRepository } from './repositories/ListRepository';
import { LikeRepository } from './repositories/LikeRepository';
import { ListService } from './services/ListService';
import { CommentRepository } from './repositories/CommentRepository';
import { CommentService } from './services/CommentService';
import { CommentController } from './controllers/CommentController';
import { ListController } from './controllers/ListController';

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

export interface AppDeps {
  db?: Database;
  hasher?: Hasher;
  logger?: Logger;
  /** File storage; by default S3 from the config, or none when the config has no bucket. */
  store?: ObjectStore | null;
}

/** CloudFront's request ID when there is one, so a log line can be matched to the CDN's logs. */
function requestId(req: { headers: Record<string, string | string[] | undefined> }): string {
  const given = req.headers['x-amz-cf-id'] ?? req.headers['x-request-id'];
  return typeof given === 'string' && /^[\w=.-]{1,128}$/.test(given) ? given : randomUUID();
}

export class App {
  private constructor(readonly express: Express, readonly db: Database, readonly logger: Logger) {}

  static create(config: Config, deps: AppDeps = {}): App {
    const db = deps.db ?? Database.get(config.databaseUrl);
    const hasher = deps.hasher ?? new PasswordHasher();
    const logger = deps.logger ?? createLogger(config);
    const store = deps.store !== undefined ? deps.store : config.storage ? S3ObjectStore.create(config.storage) : null;
    if (!store) logger.warn('S3_BUCKET is not set: avatar uploads and downloads are turned off.');
    const avatars = store && config.storage ? new AvatarStorage(store, config.storage.mediaUrl) : null;
    const exports = store ? new ExportService(store) : null;

    // Repositories → services → controllers
    const users = new UserRepository(db);
    const auth = new AuthService(db, users, hasher, avatars, (err, what) => logger.warn({ err }, `could not delete ${what}`), config.demoReadOnly);
    const securities = new SecurityRepository(db);
    const market = new MarketService(securities);
    const portfolios = new PortfolioRepository(db);
    const trading = new TradingService(db, portfolios);
    const rankings = new RankingService(new RankingRepository(db), trading, securities);
    const listRepo = new ListRepository(db);
    const likeRepo = new LikeRepository(db);
    const lists = new ListService(db, listRepo, likeRepo);
    const comments = new CommentService(db, new CommentRepository(db), likeRepo, listRepo);
    const controllers = [
      new AuthController(auth, users, avatars),
      new MarketController(market),
      new PortfolioController(trading, securities, exports),
      new RankingController(rankings),
      new ListController(lists, exports),
      new CommentController(comments),
    ];

    const app = express();
    app.disable('x-powered-by');
    if (config.trustProxy > 0) {
      app.set('trust proxy', config.trustProxy);
      app.use(cloudFrontProto);
    }
    app.use(pinoHttp({
      logger,
      genReqId: (req, res) => {
        const id = requestId(req);
        res.setHeader('X-Request-Id', id);
        return id;
      },
      autoLogging: { ignore: (req) => req.url?.startsWith('/api/health') ?? false },
      // One short line per request: no headers, so no cookies and no bloat in CloudWatch.
      serializers: {
        // req.raw.ip is Express's client address, which honours TRUST_PROXY (the viewer behind
        // CloudFront); remoteAddress would be the proxy itself.
        req: (req) => ({ id: req.id, method: req.method, url: req.url, ip: req.raw?.ip ?? req.remoteAddress }),
        res: (res) => ({ status: res.statusCode }),
      },
      customLogLevel: (_req, res, err) => (err || res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'info'),
    }));
    app.use(securityHeaders(config.storageOrigins));
    app.use(express.json({ limit: '100kb' }));

    const PgStore = connectPgSimple(session);
    app.use(session({
      name: SESSION_COOKIE,
      store: new PgStore({ pool: db.pool, tableName: 'session' }),
      secret: config.sessionSecret,
      resave: false,
      saveUninitialized: false, // guests get no cookie and no session row
      rolling: true,            // each request extends the week
      cookie: { httpOnly: true, sameSite: 'lax', secure: config.cookieSecure, maxAge: WEEK_MS },
    }));

    const api = express.Router();
    api.use(noStore);
    // Liveness: the process answers. Readiness: it can also reach the database.
    api.get('/health/live', (_req, res) => res.json({ ok: true }));
    api.get('/health', (req, res) => {
      db.query('SELECT 1').then(
        () => res.json({ ok: true }),
        (err) => {
          req.log.error({ err }, 'health check: database unreachable');
          res.status(503).json({ ok: false, code: 'DATABASE_UNAVAILABLE' });
        },
      );
    });
    api.use(sameOriginOnly(config.allowedOrigins));
    if (config.env !== 'test') api.use(rateLimits()); // e2e tests log in hundreds of times
    if (config.demoReadOnly) api.use(demoReadOnly(users));
    for (const c of controllers) api.use(c.build());
    api.use((_req, _res, next) => next(new NotFoundError('NOT_FOUND', 'No such API endpoint.')));
    app.use('/api', api);

    if (config.clientDistDir) {
      // One container serving both (docker compose). In AWS, CloudFront serves the client from S3.
      const dist = path.resolve(config.clientDistDir);
      app.use(express.static(dist, { index: false, maxAge: '1h' }));
      app.get('*', (_req, res) => res.sendFile(path.join(dist, 'index.html')));
    }

    app.use(errorHandler);
    return new App(app, db, logger);
  }

  listen(port: number): Server {
    return this.express.listen(port, () => this.logger.info(`API listening on http://localhost:${port}`));
  }
}

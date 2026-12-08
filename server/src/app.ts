// App — Facade / composition root: wires Database, repositories, services, controllers and middleware.
import express, { type Express } from 'express';
import session from 'express-session';
import connectPgSimple from 'connect-pg-simple';
import type { Config } from './config';
import { Database } from './db/Database';
import { PasswordHasher, type Hasher } from './adapters/PasswordHasher';
import { NotFoundError } from './errors/AppError';
import { errorHandler } from './middleware/errorHandler';
import { noStore } from './middleware/noStore';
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
}

export class App {
  private constructor(readonly express: Express, readonly db: Database) {}

  static create(config: Config, deps: AppDeps = {}): App {
    const db = deps.db ?? Database.get(config.databaseUrl);
    const hasher = deps.hasher ?? new PasswordHasher();

    // Repositories → services → controllers
    const users = new UserRepository(db);
    const auth = new AuthService(db, users, hasher);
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
      new AuthController(auth, users),
      new MarketController(market),
      new PortfolioController(trading, securities),
      new RankingController(rankings),
      new ListController(lists),
      new CommentController(comments),
    ];

    const app = express();
    app.disable('x-powered-by');
    app.use(express.json({ limit: '100kb' }));

    const PgStore = connectPgSimple(session);
    app.use(session({
      name: SESSION_COOKIE,
      store: new PgStore({ pool: db.pool, tableName: 'session' }),
      secret: config.sessionSecret,
      resave: false,
      saveUninitialized: false, // guests get no cookie and no session row
      rolling: true,            // each request extends the week
      cookie: { httpOnly: true, sameSite: 'lax', secure: config.env === 'prod', maxAge: WEEK_MS },
    }));

    const api = express.Router();
    api.use(noStore);
    api.get('/health', (_req, res) => res.json({ ok: true }));
    for (const c of controllers) api.use(c.build());
    api.use((_req, _res, next) => next(new NotFoundError('NOT_FOUND', 'No such API endpoint.')));
    app.use('/api', api);

    app.use(errorHandler);
    return new App(app, db);
  }

  listen(port: number): void {
    this.express.listen(port, () => console.log(`API listening on http://localhost:${port}`));
  }
}

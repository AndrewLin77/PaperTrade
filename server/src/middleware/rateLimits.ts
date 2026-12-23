// rateLimits — slows down password guessing, sign-up spam, and floods of trades and comments.
// Counters live in memory: right for the single API instance this app runs as. With more instances,
// give each limiter a shared store (e.g. Postgres or Redis) so they count together.
import { Router, type Request, type RequestHandler } from 'express';
import { ipKeyGenerator, rateLimit, type Options } from 'express-rate-limit';
import { TooManyRequestsError } from '../errors/AppError';

const MINUTE = 60_000;

/** The logged-in user when there is one (so a shared IP does not block a whole office), else the IP. */
const byUserOrIp = (req: Request) =>
  req.session?.userId != null ? `user:${req.session.userId}` : `ip:${ipKeyGenerator(req.ip ?? '')}`;

function limiter(name: string, options: Partial<Options>): RequestHandler {
  return rateLimit({
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (_req, _res, next, opts) => {
      const minutes = Math.max(1, Math.ceil(opts.windowMs / MINUTE));
      next(new TooManyRequestsError('RATE_LIMITED', `Too many ${name}. Please wait ${minutes} minute${minutes > 1 ? 's' : ''} and try again.`));
    },
    ...options,
  });
}

export interface RateLimitOptions {
  /** Multiplies every limit; tests use small limits to reach them quickly. */
  scale?: number;
}

/** A router to mount under /api before the controllers. It only counts requests, then passes them on. */
export function rateLimits({ scale = 1 }: RateLimitOptions = {}): Router {
  const n = (limit: number) => Math.max(1, Math.round(limit * scale));
  const r = Router();

  // Failed logins only: a user who types the right password is never slowed down.
  r.post('/auth/login', limiter('login attempts', { windowMs: 15 * MINUTE, limit: n(10), skipSuccessfulRequests: true }));
  r.post('/auth/register', limiter('new accounts from this network', { windowMs: 60 * MINUTE, limit: n(10) }));
  r.post(['/portfolio/orders', '/portfolio/reset'], limiter('trades', { windowMs: MINUTE, limit: n(30), keyGenerator: byUserOrIp }));
  r.post(['/stocks/:symbol/comments', '/lists/:id/comments'], limiter('comments', { windowMs: MINUTE, limit: n(10), keyGenerator: byUserOrIp }));
  r.post('/uploads/avatar', limiter('image uploads', { windowMs: 60 * MINUTE, limit: n(30), keyGenerator: byUserOrIp }));
  r.post(['/lists/:id/export', '/portfolio/trades/export'], limiter('downloads', { windowMs: MINUTE, limit: n(10), keyGenerator: byUserOrIp }));
  r.patch('/comments/:id', limiter('comment edits', { windowMs: MINUTE, limit: n(20), keyGenerator: byUserOrIp }));
  // A ceiling on everything else, high enough that browsing never meets it.
  r.use(limiter('requests', { windowMs: MINUTE, limit: n(600) }));
  return r;
}

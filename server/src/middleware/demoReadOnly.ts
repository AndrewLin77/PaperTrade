// demoReadOnly — the demo accounts' passwords are public, so on the public site they may look but not
// change anything: no trades, lists, comments, likes or account edits, which the next visitor would
// otherwise find undone. Every write is refused unless it is on the short list below, so a new route
// is covered without anyone remembering to add it.
//
// The flag is read from the database on each write rather than kept in the session: sessions live for
// a week in Postgres, and one started before this check existed would otherwise get past it.
import type { RequestHandler } from 'express';
import { ForbiddenError } from '../errors/AppError';

const READS = new Set(['GET', 'HEAD', 'OPTIONS']);

/** Writes a demo account may make: signing in and out, and downloads (which change nothing). */
const ALLOWED = [
  /^POST \/auth\/(login|logout|register)$/,
  /^POST \/lists\/\d+\/export$/,
  /^POST \/portfolio\/trades\/export$/,
];

export const DEMO_READ_ONLY_MESSAGE = 'This is a shared demo account, so it is read-only. Create your own account to trade, make lists and comment.';

export interface DemoAccounts {
  isDemo(userId: number): Promise<boolean>;
}

export function demoReadOnly(users: DemoAccounts): RequestHandler {
  return (req, _res, next) => {
    const userId = req.session?.userId;
    if (userId == null || READS.has(req.method) || ALLOWED.some((r) => r.test(`${req.method} ${req.path}`))) return next();
    users.isDemo(userId).then(
      (demo) => next(demo ? new ForbiddenError('DEMO_READ_ONLY', DEMO_READ_ONLY_MESSAGE) : undefined),
      next,
    );
  };
}

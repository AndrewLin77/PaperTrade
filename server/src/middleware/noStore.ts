// noStore — Cache-Control: no-store on /api, so after logging out the browser's Back button
// cannot show a cached copy of private data (spec 2.4). Routes may override it (e.g. avatars).
import type { RequestHandler } from 'express';

export const noStore: RequestHandler = (_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
};

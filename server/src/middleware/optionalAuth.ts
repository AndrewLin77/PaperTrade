// optionalAuth — sets req.viewerId to the logged-in user's id, or null for a guest. Never stops the chain.
import type { RequestHandler } from 'express';

export const optionalAuth: RequestHandler = (req, _res, next) => {
  req.viewerId = req.session.userId ?? null;
  next();
};

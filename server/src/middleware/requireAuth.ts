// requireAuth — stops the chain with 401 unless the session belongs to a logged-in user.
import type { RequestHandler } from 'express';
import { AuthError } from '../errors/AppError';

export const requireAuth: RequestHandler = (req, _res, next) => {
  if (req.session.userId == null) return next(new AuthError('LOGIN_REQUIRED', 'Please log in to do that.'));
  req.viewerId = req.session.userId;
  next();
};

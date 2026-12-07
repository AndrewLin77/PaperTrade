// errorHandler — last link in the chain: AppError → status + JSON body.
import type { ErrorRequestHandler } from 'express';
import { AppError } from '../errors/AppError';

export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  if (err instanceof AppError) {
    res.status(err.status).json(err.toJSON());
    return;
  }
  // Malformed or oversized JSON bodies, from express.json().
  if (err?.type === 'entity.parse.failed' || err?.type === 'entity.too.large') {
    res.status(400).json({ code: 'BAD_REQUEST', message: 'The request body could not be read.' });
    return;
  }
  console.error(err);
  res.status(500).json({ code: 'INTERNAL', message: 'Something went wrong.' });
};

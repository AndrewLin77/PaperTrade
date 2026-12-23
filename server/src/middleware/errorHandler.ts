// errorHandler — last link in the chain: AppError → status + JSON body.
// Unexpected errors are logged in full (with the request ID) but answered with a generic message, so
// no stack trace or SQL ever reaches the browser. The request ID lets a user's report be found in the logs.
import type { ErrorRequestHandler } from 'express';
import { AppError } from '../errors/AppError';

export const errorHandler: ErrorRequestHandler = (err, req, res, _next) => {
  if (err instanceof AppError) {
    res.status(err.status).json(err.toJSON());
    return;
  }
  // Malformed or oversized JSON bodies, from express.json().
  if (err?.type === 'entity.parse.failed' || err?.type === 'entity.too.large') {
    res.status(400).json({ code: 'BAD_REQUEST', message: 'The request body could not be read.' });
    return;
  }
  if (req.log) req.log.error({ err }, 'unhandled error');
  else console.error(err);
  if (res.headersSent) return;
  res.status(500).json({ code: 'INTERNAL', message: 'Something went wrong.', requestId: req.id });
};

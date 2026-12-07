// validate(check) — runs a shared validator on the body; stops the chain with 400 and field errors.
import type { RequestHandler } from 'express';
import type { FieldErrors } from '@wolfiehood/shared';
import { ValidationError } from '../errors/AppError';

export function validate(check: (body: any) => FieldErrors): RequestHandler {
  return (req, _res, next) => {
    const fields = check(req.body ?? {});
    if (Object.keys(fields).length > 0) return next(new ValidationError('INVALID', 'Please fix the highlighted fields.', fields));
    next();
  };
}

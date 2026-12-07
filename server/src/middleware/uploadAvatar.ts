// uploadAvatar — parses a multipart form with an optional "avatar" file (PNG/JPEG/WebP under 1 MB).
// The type is decided from the file's own bytes, never from the name or the browser's claim, so
// nothing but a real image is ever stored and served back to other users.
import multer from 'multer';
import type { RequestHandler } from 'express';
import { LIMITS } from '@wolfiehood/shared';
import { ValidationError } from '../errors/AppError';

const parse = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: LIMITS.avatarMaxBytes - 1, files: 1, fields: 20 },
}).single('avatar');

/** PNG, JPEG or WebP from the magic bytes, or null. */
export function sniffImageType(b: Buffer): string | null {
  if (b.length >= 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.length >= 12 && b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
  return null;
}

const invalid = (message: string) => new ValidationError('INVALID', message, { avatar: message });

export const uploadAvatar: RequestHandler = (req, res, next) => {
  parse(req, res, (err: unknown) => {
    if (err instanceof multer.MulterError) {
      return next(err.code === 'LIMIT_FILE_SIZE' ? invalid('Avatar must be under 1 MB.') : invalid('Could not read the uploaded image.'));
    }
    if (err) return next(err);
    if (req.file) {
      const type = sniffImageType(req.file.buffer);
      if (!type) return next(invalid('Avatar must be a PNG, JPEG or WebP image.'));
      req.file.mimetype = type;
    }
    next();
  });
};

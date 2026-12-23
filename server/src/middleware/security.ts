// Security middleware: HTTP headers (helmet), the scheme behind CloudFront, and a CSRF origin check.
import helmet from 'helmet';
import type { RequestHandler } from 'express';
import { ForbiddenError } from '../errors/AppError';

/**
 * Security headers. The CSP allows only the app's own scripts, styles and API, images from itself,
 * local previews (blob:) and the avatar store, uploads to the file store, and no framing. In prod
 * CloudFront serves the client and sends the same CSP.
 */
export const securityHeaders = (storage: { upload: string | null; media: string | null } = { upload: null, media: null }): RequestHandler => helmet({
  contentSecurityPolicy: {
    useDefaults: false,
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'"],
      styleSrc: ["'self'"],
      imgSrc: ["'self'", 'blob:', 'data:', ...(storage.media ? [storage.media] : [])],
      connectSrc: ["'self'", ...(storage.upload ? [storage.upload] : [])],
      fontSrc: ["'self'"],
      objectSrc: ["'none'"],
      baseUri: ["'self'"],
      formAction: ["'self'"],
      frameAncestors: ["'none'"],
    },
  },
  // HSTS only matters over HTTPS; CloudFront sends it in prod. Locally it would pin http://localhost.
  strictTransportSecurity: false,
});

/**
 * CloudFront tells the origin the viewer's scheme in CloudFront-Forwarded-Proto, not X-Forwarded-Proto.
 * Express (with trust proxy) reads only the latter to decide req.secure, which secure session cookies
 * need. Mounted only when TRUST_PROXY is set, where the origin accepts traffic from CloudFront alone.
 */
export const cloudFrontProto: RequestHandler = (req, _res, next) => {
  const proto = req.headers['cloudfront-forwarded-proto'];
  if (typeof proto === 'string' && (proto === 'https' || proto === 'http')) req.headers['x-forwarded-proto'] = proto;
  next();
};

const crossSite = () => new ForbiddenError('FORBIDDEN_ORIGIN', 'This request came from another site and was refused.');

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * CSRF defence in depth, on top of the SameSite=Lax session cookie: a state-changing request a browser
 * sends from another site carries that site's Origin (or Sec-Fetch-Site: cross-site), and is refused.
 * Requests with neither header come from non-browser clients, which cannot carry a victim's cookie.
 */
export function sameOriginOnly(allowedOrigins: readonly string[]): RequestHandler {
  const allowed = new Set(allowedOrigins);
  return (req, _res, next) => {
    if (SAFE_METHODS.has(req.method)) return next();
    if (req.headers['sec-fetch-site'] === 'cross-site') return next(crossSite());

    const origin = req.headers.origin ?? refererOrigin(req.headers.referer);
    if (!origin) return next();
    if (allowed.size > 0 ? allowed.has(origin) : hostOf(origin) === req.headers.host) return next();
    next(crossSite());
  };
}

function refererOrigin(referer: string | undefined): string | undefined {
  return referer && URL.canParse(referer) ? new URL(referer).origin : undefined;
}

function hostOf(origin: string): string | null {
  return URL.canParse(origin) ? new URL(origin).host : null;
}

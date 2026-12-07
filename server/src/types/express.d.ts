// Type augmentations for the session and request.
import 'express-session';

declare module 'express-session' {
  interface SessionData {
    userId?: number;
  }
}

declare global {
  namespace Express {
    interface Request {
      /** Set by optionalAuth: the logged-in user's id, or null for a guest. */
      viewerId?: number | null;
    }
  }
}

export {};

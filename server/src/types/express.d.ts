// Type augmentations for the session and request.
import 'express-session';

declare module 'express-session' {
  interface SessionData {
    userId?: number;
    /** Avatar upload tickets given to this session and not used yet (AuthController). */
    avatarUploads?: string[];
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

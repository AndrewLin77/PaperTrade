// Shapes that cross the HTTP boundary, shared so the client and server agree.

/** The logged-in user's own account. Only ever sent to that user (it contains their email). */
export interface Me {
  id: number;
  email: string;
  username: string;
  sharePortfolio: boolean;
  /** 0 = no avatar. Changes on every upload, so the avatar URL can be cached forever. */
  avatarVersion: number;
}

/** Error body sent with every non-2xx response. */
export interface ApiErrorBody {
  code: string;
  message: string;
  fields?: Record<string, string>;
}

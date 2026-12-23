// Shapes that cross the HTTP boundary, shared so the client and server agree.

/** The logged-in user's own account. Only ever sent to that user (it contains their email). */
export interface Me {
  id: number;
  email: string;
  username: string;
  sharePortfolio: boolean;
  /** 0 = no avatar. Changes on every upload, so the avatar URL can be cached forever. */
  avatarVersion: number;
  /** A shared demo account on a site that keeps those read-only: the server refuses its changes. */
  readOnly: boolean;
}

/** Error body sent with every non-2xx response. */
export interface ApiErrorBody {
  code: string;
  message: string;
  fields?: Record<string, string>;
}

/** File formats a list or trade history can be downloaded in. */
export const EXPORT_FORMATS = ['csv', 'json'] as const;
export type ExportFormat = (typeof EXPORT_FORMATS)[number];

/** A short-lived download link (a pre-signed URL to the file in storage). */
export interface ExportLink {
  url: string;
  filename: string;
  /** Seconds the link works for. */
  expiresIn: number;
}

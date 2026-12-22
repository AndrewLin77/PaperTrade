// Field validators shared by the client (feedback right at the field, buttons disabled until valid)
// and the server (which re-checks everything). Each returns an error message, or null when valid.
import { MAX_SHARES } from './tradingRules';

export const LIMITS = {
  emailMax: 254,
  usernameMax: 40,       // users.username VARCHAR(40)
  passwordMin: 8,
  passwordMaxBytes: 72,  // bcrypt ignores anything past 72 bytes
  avatarMaxBytes: 1024 * 1024,
  commentMax: 1000,      // comments.body VARCHAR(1000)
  listNameMax: 100,      // lists.name VARCHAR(100)
  descriptionMax: 2000,  // lists.description VARCHAR(2000)
  noteMax: 500,          // list_items.note VARCHAR(500)
} as const;

export const AVATAR_TYPES = ['image/png', 'image/jpeg', 'image/webp'] as const;

export type FieldErrors = Record<string, string>;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validateEmail(email: string): string | null {
  const e = email.trim();
  if (e === '') return 'Enter your email address.';
  if (e.length > LIMITS.emailMax || !EMAIL_RE.test(e)) return 'That is not an email address.';
  return null;
}

export function validateUsername(username: string): string | null {
  if (username.trim() === '') return 'Enter a user name.';
  if (username.trim().length > LIMITS.usernameMax) return `User name must be at most ${LIMITS.usernameMax} characters.`;
  return null;
}

export function validatePassword(password: string): string | null {
  if (password.length < LIMITS.passwordMin) return `A password must be at least ${LIMITS.passwordMin} characters long.`;
  if (new TextEncoder().encode(password).length > LIMITS.passwordMaxBytes) return 'Password is too long.';
  return null;
}

export function validatePasswordMatch(password: string, confirm: string): string | null {
  return password === confirm ? null : 'The passwords do not match.';
}

/** Works with a browser File or a multer file ({ mimetype, size }). */
export function validateAvatar(file: { type?: string; mimetype?: string; size: number }): string | null {
  const type = file.type ?? file.mimetype ?? '';
  if (!(AVATAR_TYPES as readonly string[]).includes(type)) return 'Avatar must be a PNG, JPEG or WebP image.';
  if (file.size >= LIMITS.avatarMaxBytes) return 'Avatar must be under 1 MB.';
  return null;
}

export function validateComment(body: string): string | null {
  const b = body.trim();
  if (b === '') return 'A comment cannot be blank.';
  if (b.length > LIMITS.commentMax) return `A comment must be at most ${LIMITS.commentMax.toLocaleString('en-US')} characters.`;
  return null;
}

/** Strictly parses typed shares ("10" → 10). Anything else ("1.5", "-3", "1e3", "") → null. */
export function parseShares(text: string): number | null {
  const t = text.trim();
  if (!/^\d+$/.test(t)) return null;
  const n = Number(t);
  return n > 0 && n <= MAX_SHARES ? n : null;
}

export function validateShares(shares: unknown): string | null {
  const n = typeof shares === 'string' ? parseShares(shares) : shares;
  return typeof n === 'number' && Number.isInteger(n) && n > 0 && n <= MAX_SHARES
    ? null
    : 'Enter a whole number of shares greater than 0.';
}

export function validateTargetPrice(price: number | null | undefined): string | null {
  if (price === null || price === undefined) return null; // optional
  return Number.isFinite(price) && price > 0 && price < 1e10 ? null : 'Target price must be greater than 0.';
}

export function validateNote(note: string | null | undefined): string | null {
  return (note ?? '').length > LIMITS.noteMax ? `Note must be at most ${LIMITS.noteMax} characters.` : null;
}

export function validateListName(name: string | null | undefined): string | null {
  return (name ?? "").trim().length > LIMITS.listNameMax ? `List name must be at most ${LIMITS.listNameMax} characters.` : null;
}

export function validateDescription(description: string): string | null {
  return description.length > LIMITS.descriptionMax
    ? `Description must be at most ${LIMITS.descriptionMax.toLocaleString('en-US')} characters.`
    : null;
}

/** Collects non-null errors into a { field: message } map (ValidationError.fields on the server). */
export function collectErrors(checks: Record<string, string | null>): FieldErrors {
  const out: FieldErrors = {};
  for (const [field, err] of Object.entries(checks)) if (err) out[field] = err;
  return out;
}

export interface CreateAccountInput {
  email: string;
  username: string;
  password: string;
  confirmPassword: string;
}

export function validateCreateAccount(input: CreateAccountInput): FieldErrors {
  return collectErrors({
    email: validateEmail(input.email),
    username: validateUsername(input.username),
    password: validatePassword(input.password),
    confirmPassword: validatePasswordMatch(input.password, input.confirmPassword),
  });
}

export interface EditAccountInput {
  username: string;
  /** Leave newPassword empty to keep the current password. */
  newPassword: string;
  confirmPassword: string;
  currentPassword: string;
}

/** The wrong-current-password case is not checked here: only the server can check it. */
/** True when the edit asks for a new password. The validator and the server both use this one rule. */
export function isChangingPassword(input: Pick<EditAccountInput, 'newPassword' | 'confirmPassword'>): boolean {
  return input.newPassword !== '' || input.confirmPassword !== '';
}

export function validateEditAccount(input: EditAccountInput): FieldErrors {
  const changing = isChangingPassword(input);
  return collectErrors({
    username: validateUsername(input.username),
    newPassword: changing ? validatePassword(input.newPassword) : null,
    confirmPassword: changing ? validatePasswordMatch(input.newPassword, input.confirmPassword) : null,
    currentPassword: changing && input.currentPassword === '' ? 'Enter your current password to change it.' : null,
  });
}

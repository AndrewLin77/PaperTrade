// AuthService — register, login, me, updateAccount (spec 2.1–2.3, 2.31).
import {
  collectErrors, isChangingPassword, validateAvatar, validateCreateAccount, validateEditAccount,
  type CreateAccountInput, type EditAccountInput, type Me,
} from '@papertrade/shared';
import type { Database } from '../db/Database';
import type { Hasher } from '../adapters/PasswordHasher';
import { AuthError, ConflictError, NotFoundError, ValidationError } from '../errors/AppError';
import type { UserRepository } from '../repositories/UserRepository';

/** An uploaded image whose type was already checked from its bytes (see uploadAvatar). */
export interface AvatarUpload {
  mimetype: string;
  size: number;
  buffer: Buffer;
}

export interface UpdateAccountInput extends EditAccountInput {
  sharePortfolio?: boolean;
  removeAvatar?: boolean;
}

const BAD_CREDENTIALS = 'Incorrect email or password.';

export class AuthService {
  /** Compared against when the email is unknown, so a wrong email takes as long as a wrong password. */
  private dummyHash: Promise<string> | null = null;

  constructor(
    private readonly db: Pick<Database, 'transaction'>,
    private readonly users: UserRepository,
    private readonly hasher: Hasher,
  ) {}

  /** Creates the account (spec 2.1). Does not log the user in. */
  async register(input: CreateAccountInput, avatar?: AvatarUpload): Promise<number> {
    const email = input.email.trim();
    const username = input.username.trim();
    const errors = {
      ...validateCreateAccount({ ...input, email }),
      ...collectErrors({ avatar: avatar ? validateAvatar(avatar) : null }),
    };
    if (Object.keys(errors).length > 0) throw new ValidationError('INVALID', 'Please fix the highlighted fields.', errors);

    const passwordHash = await this.hasher.hash(input.password);
    return this.db.transaction(async (tx) => {
      const users = this.users.withTx(tx);
      const id = await users.create({ email, username, passwordHash });
      if (id === null) {
        throw new ConflictError('EMAIL_TAKEN', 'An account with this email already exists.', {
          email: 'An account with this email already exists.',
        });
      }
      if (avatar) await users.setAvatar(id, { mimeType: avatar.mimetype, data: avatar.buffer });
      return id;
    });
  }

  /** The same message for an unknown email and a wrong password (spec 2.2). */
  async login(email: string, password: string): Promise<Me> {
    const creds = await this.users.findCredentials(email.trim());
    const ok = await this.hasher.verify(password, creds?.passwordHash ?? (await this.fakeHash()));
    if (!creds || !ok) throw new AuthError('BAD_CREDENTIALS', BAD_CREDENTIALS);
    return (await this.users.findById(creds.id))!;
  }

  me(id: number): Promise<Me | null> {
    return this.users.findById(id);
  }

  /** Spec 2.3: email cannot change; a new password needs the current one. */
  async updateAccount(id: number, input: UpdateAccountInput, avatar?: AvatarUpload): Promise<Me> {
    const errors = {
      ...validateEditAccount(input),
      ...collectErrors({ avatar: avatar ? validateAvatar(avatar) : null }),
    };
    if (Object.keys(errors).length > 0) throw new ValidationError('INVALID', 'Please fix the highlighted fields.', errors);

    const passwordHash = isChangingPassword(input) ? await this.replacementHash(id, input) : undefined;

    return this.db.transaction(async (tx) => {
      const users = this.users.withTx(tx);
      await users.update(id, { username: input.username.trim(), passwordHash, sharePortfolio: input.sharePortfolio });
      if (avatar) await users.setAvatar(id, { mimeType: avatar.mimetype, data: avatar.buffer });
      else if (input.removeAvatar) await users.removeAvatar(id);
      const me = await users.findById(id);
      if (!me) throw new NotFoundError('NOT_FOUND', 'Account not found.');
      return me;
    });
  }

  /**
   * The hash of the new password, only after the current password is proved. Every way to a new
   * password hash passes through this check, so skipping it can only mean keeping the old password.
   */
  private async replacementHash(id: number, input: EditAccountInput): Promise<string> {
    const current = await this.users.passwordHash(id);
    if (current === null) throw new NotFoundError('NOT_FOUND', 'Account not found.');
    if (!(await this.hasher.verify(input.currentPassword, current))) {
      throw new ValidationError('WRONG_PASSWORD', 'Your current password is incorrect.', {
        currentPassword: 'Your current password is incorrect.',
      });
    }
    return this.hasher.hash(input.newPassword);
  }

  private fakeHash(): Promise<string> {
    this.dummyHash ??= this.hasher.hash('not-a-real-password');
    return this.dummyHash;
  }
}

// AuthService — register, login, me, updateAccount (spec 2.1–2.3, 2.31).
import {
  isChangingPassword, validateCreateAccount, validateEditAccount,
  type CreateAccountInput, type EditAccountInput, type Me,
} from '@papertrade/shared';
import type { Database } from '../db/Database';
import type { Hasher } from '../adapters/PasswordHasher';
import { AuthError, ConflictError, NotFoundError, ServiceUnavailableError, ValidationError } from '../errors/AppError';
import type { UserRecord, UserRepository } from '../repositories/UserRepository';
import type { AvatarStorage } from './AvatarStorage';

export interface UpdateAccountInput extends EditAccountInput {
  sharePortfolio?: boolean;
  removeAvatar?: boolean;
}

/** Something to tell when cleaning up an old file fails; it never fails the request. */
export type CleanupLog = (err: unknown, what: string) => void;

const BAD_CREDENTIALS = 'Incorrect email or password.';

export class AuthService {
  /** Compared against when the email is unknown, so a wrong email takes as long as a wrong password. */
  private dummyHash: Promise<string> | null = null;

  constructor(
    private readonly db: Pick<Database, 'transaction'>,
    private readonly users: UserRepository,
    private readonly hasher: Hasher,
    private readonly avatarStorage: AvatarStorage | null = null,
    private readonly logCleanup: CleanupLog = () => {},
    /** DEMO_READ_ONLY: demo accounts are read-only (the demoReadOnly middleware refuses their changes). */
    private readonly demoReadOnly = false,
  ) {}

  /** The account as its owner sees it. */
  private view({ demo, ...user }: UserRecord): Me {
    return { ...user, readOnly: demo && this.demoReadOnly };
  }

  private avatars(): AvatarStorage {
    if (!this.avatarStorage) throw new ServiceUnavailableError('STORAGE_UNAVAILABLE', 'Avatar uploads are not available right now.');
    return this.avatarStorage;
  }

  /** Creates the account (spec 2.1). Does not log the user in. */
  /** @param avatarUpload An upload ID from AvatarStorage.ticket, already uploaded by the browser. */
  async register(input: CreateAccountInput, avatarUpload?: string): Promise<number> {
    const email = input.email.trim();
    const username = input.username.trim();
    const errors = validateCreateAccount({ ...input, email });
    if (Object.keys(errors).length > 0) throw new ValidationError('INVALID', 'Please fix the highlighted fields.', errors);
    const avatarType = avatarUpload ? await this.avatars().check(avatarUpload) : null;

    const passwordHash = await this.hasher.hash(input.password);
    return this.db.transaction(async (tx) => {
      const users = this.users.withTx(tx);
      const id = await users.create({ email, username, passwordHash });
      if (id === null) {
        throw new ConflictError('EMAIL_TAKEN', 'An account with this email already exists.', {
          email: 'An account with this email already exists.',
        });
      }
      if (avatarUpload && avatarType) await this.avatars().publish(avatarUpload, id, await users.nextAvatarVersion(id), avatarType);
      return id;
    });
  }

  /** The same message for an unknown email and a wrong password (spec 2.2). */
  async login(email: string, password: string): Promise<Me> {
    const creds = await this.users.findCredentials(email.trim());
    const ok = await this.hasher.verify(password, creds?.passwordHash ?? (await this.fakeHash()));
    if (!creds || !ok) throw new AuthError('BAD_CREDENTIALS', BAD_CREDENTIALS);
    return this.view((await this.users.findById(creds.id))!);
  }

  async me(id: number): Promise<Me | null> {
    const user = await this.users.findById(id);
    return user && this.view(user);
  }

  /** Spec 2.3: email cannot change; a new password needs the current one. */
  async updateAccount(id: number, input: UpdateAccountInput, avatarUpload?: string): Promise<Me> {
    const errors = validateEditAccount(input);
    if (Object.keys(errors).length > 0) throw new ValidationError('INVALID', 'Please fix the highlighted fields.', errors);
    const avatarType = avatarUpload ? await this.avatars().check(avatarUpload) : null;

    const passwordHash = isChangingPassword(input) ? await this.replacementHash(id, input) : undefined;

    let replaced = 0; // the avatar version this save replaces, whose file can go once it commits
    const me = await this.db.transaction(async (tx) => {
      const users = this.users.withTx(tx);
      const before = await users.findById(id);
      if (!before) throw new NotFoundError('NOT_FOUND', 'Account not found.');
      await users.update(id, { username: input.username.trim(), passwordHash, sharePortfolio: input.sharePortfolio });
      if (avatarUpload && avatarType) {
        // Published before the commit: if the copy fails, nothing changes and the old avatar stays.
        await this.avatars().publish(avatarUpload, id, await users.nextAvatarVersion(id), avatarType);
        replaced = before.avatarVersion;
      } else if (input.removeAvatar && before.avatarVersion > 0) {
        await users.clearAvatar(id);
        replaced = before.avatarVersion;
      }
      return (await users.findById(id))!;
    });
    if (replaced > 0 && this.avatarStorage) {
      await this.avatarStorage.remove(id, replaced).catch((err) => this.logCleanup(err, `old avatar ${id}/${replaced}`));
    }
    return this.view(me);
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

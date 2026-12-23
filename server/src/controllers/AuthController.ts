// AuthController — POST /auth/register, /auth/login, /auth/logout; GET /auth/me; PATCH /account;
// POST /uploads/avatar; GET /users/:id/avatar.
import type { Request, Response } from 'express';
import { NotFoundError, ServiceUnavailableError, ValidationError } from '../errors/AppError';
import { requireAuth } from '../middleware/requireAuth';
import type { AuthService } from '../services/AuthService';
import { AvatarStorage } from '../services/AvatarStorage';
import type { UserRepository } from '../repositories/UserRepository';
import { BaseController } from './BaseController';

/** Upload tickets a session may still use; older ones are forgotten (and expire in S3 anyway). */
const MAX_PENDING_UPLOADS = 5;

export const SESSION_COOKIE = 'wh.sid';

/** Form fields arrive as strings (multipart) or JSON values; anything missing becomes ''. */
const str = (v: unknown): string => (typeof v === 'string' ? v : '');
const bool = (v: unknown): boolean | undefined => (v === true || v === 'true' ? true : v === false || v === 'false' ? false : undefined);

const regenerate = (req: Request) => new Promise<void>((ok, fail) => req.session.regenerate((e) => (e ? fail(e) : ok())));
const save = (req: Request) => new Promise<void>((ok, fail) => req.session.save((e) => (e ? fail(e) : ok())));
const destroy = (req: Request) => new Promise<void>((ok, fail) => req.session.destroy((e) => (e ? fail(e) : ok())));

export class AuthController extends BaseController {
  constructor(
    private readonly auth: AuthService,
    private readonly users: UserRepository,
    private readonly avatars: AvatarStorage | null = null,
  ) {
    super();
  }

  /**
   * The upload named in the request body, if this session was given its ticket. Binding tickets to the
   * session means nobody can claim an image someone else uploaded. Used up only when the save succeeds,
   * so a form refused for another reason (say, an email already taken) can be sent again as it is.
   */
  private static pendingUpload(req: Request): string | undefined {
    const id = req.body?.avatarUpload;
    if (id === undefined || id === null || id === '') return undefined;
    const pending = req.session.avatarUploads ?? [];
    if (!AvatarStorage.isUploadId(id) || !pending.includes(id)) {
      const message = 'The image upload has expired. Please choose the image again.';
      throw new ValidationError('INVALID', message, { avatar: message });
    }
    return id;
  }

  private static useUp(req: Request, id: string | undefined): void {
    if (id) req.session.avatarUploads = (req.session.avatarUploads ?? []).filter((p) => p !== id);
  }

  protected routes(): void {
    // Step 1 of an avatar change, for guests (Create Account) and users alike: a signed upload URL.
    this.post('/uploads/avatar', async (req: Request) => {
      if (!this.avatars) throw new ServiceUnavailableError('STORAGE_UNAVAILABLE', 'Avatar uploads are not available right now.');
      const ticket = await this.avatars.ticket(req.body ?? {});
      req.session.avatarUploads = [...(req.session.avatarUploads ?? []), ticket.uploadId].slice(-MAX_PENDING_UPLOADS);
      await save(req);
      return ticket;
    });

    this.post('/auth/register', async (req: Request, res: Response) => {
      const b = req.body ?? {};
      const upload = AuthController.pendingUpload(req);
      await this.auth.register(
        { email: str(b.email), username: str(b.username), password: str(b.password), confirmPassword: str(b.confirmPassword) },
        upload,
      );
      AuthController.useUp(req, upload);
      res.status(201);
      return { ok: true };
    });

    this.post('/auth/login', async (req: Request) => {
      const user = await this.auth.login(str(req.body?.email), str(req.body?.password));
      await regenerate(req); // new session id on login (prevents session fixation)
      req.session.userId = user.id;
      await save(req);
      return { user };
    });

    this.post('/auth/logout', async (req: Request, res: any) => {
      await destroy(req);
      res.clearCookie(SESSION_COOKIE);
      return undefined;
    });

    this.get('/auth/me', async (req: Request) => {
      const id = req.session.userId;
      const user = id == null ? null : await this.auth.me(id);
      if (id != null && !user) await destroy(req); // the account no longer exists (e.g. after a reset)
      return { user };
    });

    this.patch('/account', requireAuth, async (req: Request) => {
      const b = req.body ?? {};
      const upload = AuthController.pendingUpload(req);
      const user = await this.auth.updateAccount(
        req.viewerId!,
        {
          username: str(b.username),
          newPassword: str(b.newPassword),
          confirmPassword: str(b.confirmPassword),
          currentPassword: str(b.currentPassword),
          sharePortfolio: bool(b.sharePortfolio),
          removeAvatar: bool(b.removeAvatar),
        },
        upload,
      );
      AuthController.useUp(req, upload);
      return { user };
    });

    // Public: avatars appear beside lists and comments. This stable URL redirects to the image file
    // (in AWS, the same site through CloudFront). ?v= changes on every upload, so a redirect for the
    // current version can be cached for good.
    this.get('/users/:id/avatar', async (req: Request, res: Response) => {
      const id = BaseController.id(req.params.id);
      const version = id === null ? null : await this.users.avatarVersion(id);
      if (!this.avatars || id === null || !version) throw new NotFoundError('NOT_FOUND', 'No avatar.');
      const current = req.query.v === String(version);
      res.set('Cache-Control', current ? 'public, max-age=31536000, immutable' : 'no-cache');
      res.redirect(302, this.avatars.publicUrl(id, version));
      return undefined;
    });
  }
}

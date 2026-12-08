// AuthController — POST /auth/register, /auth/login, /auth/logout; GET /auth/me; PATCH /account;
// GET /users/:id/avatar.
import type { Request, Response } from 'express';
import { NotFoundError } from '../errors/AppError';
import { requireAuth } from '../middleware/requireAuth';
import { uploadAvatar } from '../middleware/uploadAvatar';
import type { AuthService } from '../services/AuthService';
import type { UserRepository } from '../repositories/UserRepository';
import { BaseController } from './BaseController';

export const SESSION_COOKIE = 'wh.sid';

/** Form fields arrive as strings (multipart) or JSON values; anything missing becomes ''. */
const str = (v: unknown): string => (typeof v === 'string' ? v : '');
const bool = (v: unknown): boolean | undefined => (v === true || v === 'true' ? true : v === false || v === 'false' ? false : undefined);

const regenerate = (req: Request) => new Promise<void>((ok, fail) => req.session.regenerate((e) => (e ? fail(e) : ok())));
const save = (req: Request) => new Promise<void>((ok, fail) => req.session.save((e) => (e ? fail(e) : ok())));
const destroy = (req: Request) => new Promise<void>((ok, fail) => req.session.destroy((e) => (e ? fail(e) : ok())));

export class AuthController extends BaseController {
  constructor(private readonly auth: AuthService, private readonly users: UserRepository) {
    super();
  }

  protected routes(): void {
    this.post('/auth/register', uploadAvatar, async (req: Request, res: Response) => {
      const b = req.body ?? {};
      await this.auth.register(
        { email: str(b.email), username: str(b.username), password: str(b.password), confirmPassword: str(b.confirmPassword) },
        req.file,
      );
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

    this.patch('/account', requireAuth, uploadAvatar, async (req: Request) => {
      const b = req.body ?? {};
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
        req.file,
      );
      return { user };
    });

    // Public: avatars appear beside lists and comments. Cached for good, since ?v= changes on each upload.
    this.get('/users/:id/avatar', async (req: Request, res: Response) => {
      const id = BaseController.id(req.params.id);
      const image = id === null ? null : await this.users.avatar(id);
      if (!image) throw new NotFoundError('NOT_FOUND', 'No avatar.');
      res.set({
        'Content-Type': image.mimeType,
        'Cache-Control': 'public, max-age=31536000, immutable',
        'X-Content-Type-Options': 'nosniff',
      });
      res.send(image.data);
      return undefined;
    });
  }
}

// CommentService — read, post, reply, edit, delete and like comments on a stock or a list (spec 2.23–2.27).
// The server is the final authority: bodies are checked with the shared validateComment, only the author
// may edit or delete, replies go one level deep, and a list's comments are hidden wherever the list is
// (someone else's draft appears not to exist). Every write is one transaction.
import {
  COMMENT_PAGE_SIZE,
  ListPolicy,
  validateComment,
  type CommentLikeState,
  type CommentPage,
  type CommentSort,
  type CommentView,
} from '@wolfiehood/shared';
import type { Database } from '../db/Database';
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from '../errors/AppError';
import type { CommentRef, CommentRepository, CommentTarget } from '../repositories/CommentRepository';
import type { LikeRepository } from '../repositories/LikeRepository';
import type { ListRepository } from '../repositories/ListRepository';

/** Where comments are being read or posted, as the URL names it. */
export type TargetParam = { kind: 'stock'; symbol: string } | { kind: 'list'; id: number | null };

export interface RawComment {
  body?: unknown;
  parentId?: unknown;
}

const commentNotFound = () => new NotFoundError('COMMENT_NOT_FOUND', 'There is no such comment.');

function parseBody(raw: unknown): string {
  const body = typeof raw === 'string' ? raw.trim() : '';
  const error = validateComment(body);
  if (error) throw new ValidationError('INVALID_COMMENT', error, { body: error });
  return body;
}

export class CommentService {
  constructor(
    private readonly db: Pick<Database, 'transaction'>,
    private readonly comments: CommentRepository,
    private readonly likes: LikeRepository,
    private readonly lists: Pick<ListRepository, 'ref' | 'withTx'>,
  ) {}

  async page(param: TargetParam, sort: CommentSort, page: number, viewerId: number | null): Promise<CommentPage> {
    const target = await this.resolve(param, viewerId, this.comments, this.lists);
    const result = await this.comments.threads(target, sort, page, COMMENT_PAGE_SIZE, viewerId);
    return { ...result, page, pageSize: COMMENT_PAGE_SIZE };
  }

  /** Post Comment (2.23), or Reply to Comment (2.24) when parentId names a top-level comment. */
  async post(userId: number, param: TargetParam, raw: RawComment): Promise<CommentView> {
    const body = parseBody(raw.body);
    const parentId = raw.parentId == null ? null : Number.isInteger(raw.parentId) && (raw.parentId as number) > 0 ? (raw.parentId as number) : NaN;
    if (Number.isNaN(parentId)) throw new ValidationError('INVALID_COMMENT', 'That is not a comment to reply to.');

    return this.db.transaction(async (tx) => {
      const repo = this.comments.withTx(tx);
      const target = await this.resolve(param, userId, repo, this.lists.withTx(tx), true);
      if (parentId !== null) {
        const parent = await repo.lock(parentId); // so it can't be deleted under the reply
        if (!parent || !CommentService.on(parent, target)) throw new ValidationError('INVALID_PARENT', 'That comment is not here to reply to.');
        if (parent.parentId !== null) throw new ValidationError('NESTED_REPLY', 'A reply cannot be replied to.');
      }
      const id = await repo.create(userId, target, parentId, body);
      return (await repo.view(id, userId))!;
    });
  }

  /** Edit Comment (2.25): the author only; marks it edited. */
  async edit(userId: number, id: number | null, raw: RawComment): Promise<CommentView> {
    const body = parseBody(raw.body);
    return this.db.transaction(async (tx) => {
      const repo = this.comments.withTx(tx);
      const c = await this.visible(id, userId, repo, this.lists.withTx(tx), true);
      if (c.authorId !== userId) throw new ForbiddenError('NOT_COMMENT_AUTHOR', 'Only its author can edit a comment.');
      await repo.updateBody(c.id, body);
      return (await repo.view(c.id, userId))!;
    });
  }

  /** Delete Comment (2.26): the author only; its replies go with it. */
  async remove(userId: number, id: number | null): Promise<void> {
    await this.db.transaction(async (tx) => {
      const repo = this.comments.withTx(tx);
      const c = await this.visible(id, userId, repo, this.lists.withTx(tx), true);
      if (c.authorId !== userId) throw new ForbiddenError('NOT_COMMENT_AUTHOR', 'Only its author can delete a comment.');
      await repo.delete(c);
    });
  }

  /** Like Comment (2.27): liking twice is the same as liking once. */
  async like(userId: number, id: number | null, liked: boolean): Promise<CommentLikeState> {
    return this.db.transaction(async (tx) => {
      const c = await this.visible(id, userId, this.comments.withTx(tx), this.lists.withTx(tx));
      const likes = this.likes.withTx(tx);
      const likeCount = liked ? await likes.addCommentLike(c.id, userId) : await likes.removeCommentLike(c.id, userId);
      return { liked, likeCount };
    });
  }

  // ---------------------------------------------------------------------------------------------

  private static on(c: CommentRef, t: CommentTarget): boolean {
    return t.kind === 'stock' ? c.securityId === t.securityId : c.listId === t.listId;
  }

  /** The stock or list the URL names, if the viewer can see it (and, to post, comment on it). */
  private async resolve(
    param: TargetParam, viewerId: number | null, repo: CommentRepository, lists: Pick<ListRepository, 'ref'>, posting = false,
  ): Promise<CommentTarget> {
    if (param.kind === 'stock') {
      const sec = /^[A-Za-z0-9.\-]{1,12}$/.test(param.symbol) ? await repo.securityBySymbol(param.symbol) : null;
      if (!sec) throw new NotFoundError('STOCK_NOT_FOUND', `There is no stock with the symbol ${param.symbol.toUpperCase()}.`);
      return { kind: 'stock', securityId: sec.id };
    }
    const list = param.id === null ? null : await lists.ref(param.id);
    if (!list || !ListPolicy.canView(list, viewerId)) throw new NotFoundError('LIST_NOT_FOUND', 'There is no such list.');
    if (posting && ListPolicy.isDraft(list)) throw new ConflictError('LIST_NOT_PUBLISHED', 'Comments open once the list is published.');
    return { kind: 'list', listId: list.id };
  }

  /** The comment, if it exists and the viewer can see where it is; locked when about to change. */
  private async visible(
    id: number | null, viewerId: number, repo: CommentRepository, lists: Pick<ListRepository, 'ref'>, lock = false,
  ): Promise<CommentRef> {
    const c = id === null ? null : lock ? await repo.lock(id) : await repo.ref(id);
    if (!c) throw commentNotFound();
    if (c.listId !== null) {
      const list = await lists.ref(c.listId);
      if (!list || !ListPolicy.canView(list, viewerId)) throw commentNotFound();
    }
    return c;
  }
}

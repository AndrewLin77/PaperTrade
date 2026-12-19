// CommentController — comments on a stock or a list, replies, edit, delete, like (spec 2.23–2.27).
// Reading is open to guests; everything else needs a login.
//   GET  /stocks/:symbol/comments?sort=&page=     GET  /lists/:id/comments?sort=&page=
//   POST /stocks/:symbol/comments {body, parentId?} POST /lists/:id/comments {body, parentId?}
//   PATCH /comments/:id {body}   DELETE /comments/:id   PUT|DELETE /comments/:id/like
import type { Request } from 'express';
import { DEFAULT_COMMENT_SORT, isCommentSort } from '@papertrade/shared';
import { optionalAuth } from '../middleware/optionalAuth';
import { requireAuth } from '../middleware/requireAuth';
import type { CommentService, TargetParam } from '../services/CommentService';
import { BaseController } from './BaseController';

const stock = (req: Request): TargetParam => ({ kind: 'stock', symbol: req.params.symbol });
const list = (req: Request): TargetParam => ({ kind: 'list', id: CommentController.parseId(req.params.id) });

function readPage(req: Request) {
  const sort = isCommentSort(req.query.sort) ? req.query.sort : DEFAULT_COMMENT_SORT;
  const page = Number(req.query.page);
  return { sort, page: Number.isInteger(page) && page >= 1 && page <= 100_000 ? page : 1 };
}

export class CommentController extends BaseController {
  constructor(private readonly comments: CommentService) {
    super();
  }

  static parseId(value: string | undefined): number | null {
    return BaseController.id(value);
  }

  protected routes(): void {
    for (const [path, target] of [['/stocks/:symbol/comments', stock], ['/lists/:id/comments', list]] as const) {
      this.get(path, optionalAuth, (req) => {
        const { sort, page } = readPage(req);
        return this.comments.page(target(req), sort, page, req.viewerId ?? null);
      });
      this.post(path, requireAuth, async (req, res) => {
        const comment = await this.comments.post(req.viewerId!, target(req), req.body ?? {});
        res.status(201);
        return comment;
      });
    }

    this.patch('/comments/:id', requireAuth, (req) => this.comments.edit(req.viewerId!, BaseController.id(req.params.id), req.body ?? {}));
    this.delete('/comments/:id', requireAuth, (req) => this.comments.remove(req.viewerId!, BaseController.id(req.params.id)));
    this.put('/comments/:id/like', requireAuth, (req) => this.comments.like(req.viewerId!, BaseController.id(req.params.id), true));
    this.delete('/comments/:id/like', requireAuth, (req) => this.comments.like(req.viewerId!, BaseController.id(req.params.id), false));
  }
}

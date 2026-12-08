// CommentController — stock/list comments, replies, edit, delete, like.
import { Request } from "express";
import { ValidationError, NotFoundError } from "../errors/AppError";
import { requireAuth } from "../middleware/requireAuth";
import type { CommentService } from "../services/CommentService";
import { BaseController } from "./BaseController";

export class CommentController extends BaseController{
  // TODO: implement
  constructor(private readonly comments: CommentService) {
    super();
  }

  protected routes(): void {
    this.get('/comments', async (req: Request) => {
      const targetType = String(req.query.targetType || '') as 'stock' | 'list';
      const targetId = String(req.query.targetId || '');
      const sort = String(req.query.sort || 'newest') as 'newest' | 'most_liked';
      const page = Number(req.query.page) || 1;
      const pageSize = Number(req.query.pageSize) || 20;

      if (!targetType || !targetId) {
        throw new ValidationError('INVALID_INPUT', 'targetType and targetId are required.');
      }

      return this.comments.getComments(targetType, targetId, sort, page, pageSize);
    });

    this.post('/comments', requireAuth, async (req: Request) => {
      const b = req.body ?? {};
      const comment = await this.comments.createComment(req.viewerId!, {
        targetType: b.targetType as 'stock' | 'list',
        targetId: String(b.targetId || ''),
        body: String(b.body || ''),
        parentId: b.parentId ? Number(b.parentId) : null,
      });
      return { comment };
    });

    this.patch('/comments/:id', requireAuth, async (req: Request) => {
      const id = BaseController.id(req.params.id);
      if (id === null) {
        throw new NotFoundError('NOT_FOUND', 'Invalid comment ID.');
      }

      const comment = await this.comments.editComment(req.viewerId!, id, String(req.body?.body || ''));
      return { comment };
    });

    this.delete('/comments/:id', requireAuth, async (req: Request) => {
      const id = BaseController.id(req.params.id);
      if (id === null) {
        throw new NotFoundError('NOT_FOUND', 'Invalid comment ID.'); 
      }

      await this.comments.deleteComment(req.viewerId!, id);
      return undefined; // Gets turned into 204 No Content
    });

    this.post('/comments/:id', requireAuth, async (req: Request) => {
      const id = BaseController.id(req.params.id);
      if (id === null) {
        throw new NotFoundError('NOT_FOUND', 'Invalid comment ID.');
      }

      const comment = await this.comments.toggleLike(req.viewerId!, id);
      return { comment };
    }); 
  }
}

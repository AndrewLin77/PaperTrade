import { ValidationError, NotFoundError, ForbiddenError } from '../errors/AppError';
import type { CommentRepository } from '../repositories/CommentRepository';
import type { LikeRepository } from '../repositories/LikeRepository';

export class CommentService {
  constructor(
    private readonly commentRepo: CommentRepository,
    private readonly likeRepo: LikeRepository
  ) {}

  async getComments(
    targetType: 'stock' | 'list', 
    targetId: string, 
    sort: 'newest' | 'most_liked', 
    page: number, 
    pageSize: number
  ) {
    if (!targetType || !targetId) {
      throw new ValidationError('INVALID_INPUT', 'Target details are required.');
    }
    return this.commentRepo.findThreads(targetType, targetId, sort, page, pageSize);
  }

  async createComment(
    userId: number, 
    data: { targetType: 'stock' | 'list', targetId: string, body: string, parentId?: number | null }
  ) {
    const body = data.body.trim();
    if (!body) throw new ValidationError('INVALID_INPUT', 'Comment cannot be empty.');

    if (data.parentId) {
      const parent = await this.commentRepo.findById(data.parentId);
      if (!parent) throw new NotFoundError('NOT_FOUND', 'Parent comment not found.');
    }

    return this.commentRepo.create({
      authorId: userId,
      targetType: data.targetType,
      targetId: data.targetId,
      body: body,
      parentId: data.parentId || null,
    });
  }

  async editComment(userId: number, commentId: number, newBody: string) {
    const body = newBody.trim();
    if (!body) throw new ValidationError('INVALID_INPUT', 'Comment cannot be empty.');

    const comment = await this.commentRepo.findById(commentId);
    if (!comment) throw new NotFoundError('NOT_FOUND', 'Comment not found.');

    if (comment.author_id !== userId) {
      throw new ForbiddenError('FORBIDDEN', 'You can only edit your own comments.');
    }

    return this.commentRepo.updateBody(commentId, body);
  }

  async deleteComment(userId: number, commentId: number) {
    const comment = await this.commentRepo.findById(commentId);
    if (!comment) throw new NotFoundError('NOT_FOUND', 'Comment not found.');

    if (comment.author_id !== userId) {
      throw new ForbiddenError('FORBIDDEN', 'You can only delete your own comments.');
    }

    await this.commentRepo.delete(commentId);
  }

  async toggleLike(userId: number, commentId: number) {
    const comment = await this.commentRepo.findById(commentId);
    if (!comment) throw new NotFoundError('NOT_FOUND', 'Comment not found.');

    const hasLiked = await this.likeRepo.hasLikedComment(commentId, userId);

    if (hasLiked) {
      await this.likeRepo.removeCommentLike(commentId, userId);
    } else {
      await this.likeRepo.addCommentLike(commentId, userId);
    }

    return this.commentRepo.findById(commentId);
  }
}
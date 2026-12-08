// CommentService — list, post, reply, edit, remove, toggleLike.
import { ValidationError, NotFoundError, ForbiddenError } from "../errors/AppError";
import { CommentRepository } from "../repositories/CommentRepository";
export class CommentService {
  // TODO: implement
  constructor(private readonly commentRepo: CommentRepository) {}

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
    // Sorting comments criteria
    return this.commentRepo.findThreads(targetType, targetId, sort, page, pageSize);
  }
  
  async createComment(
    userId: number,
    data: {targetType: 'stock' | 'list', targetId: string, body: string, parentId?: number | null}
  ) {
    const body = data.body.trim();
    if (!body) {
      throw new ValidationError('INVALID_INPUT', 'Comment cannot be empty.')
    }

    if (data.parentId) {
      const parent = await this.commentRepo.findById(data.parentId);
      // Verify that a parent must exist if the comment is a reply
      if (!parent) {
        throw new NotFoundError('NOT_FOUND','The comment you are replying to does not exist.');
      }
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
    if (!body) {
      throw new ValidationError('INVALID_INPUT', 'Comment cannot be empty.');
    }

    const comment = await this.commentRepo.findById(commentId);
    if (!comment) {
      throw new NotFoundError('NOT_FOUND','Comment not found.');
    }

    // Only the author can edit their comment
    if (comment.authorId !== userId) {
      throw new ForbiddenError('FORBIDDEN', 'You can only edit your own comment.');
    }

    return this.commentRepo.updateBody(commentId, body);
  }

  async deleteComment(userId: number, commentId: number) {
    const comment = await this.commentRepo.findById(commentId);
    if (!comment) {
      throw new NotFoundError('NOT_FOUND', 'Comment not found.');
    }

    // Only the author can delete their own comment
    if (comment.authorId !== userId) {
      throw new ForbiddenError('FORBIDDEN', 'You can only delete your own comment');
    }

    await this.commentRepo.delete(commentId);
  }

  async toggleLike(userId: number, commentId: number) {
    const comment = await this.commentRepo.findById(commentId);
    if (!comment) {
      throw new NotFoundError('NOT_FOUND', 'Comment not found.');
    }

    const hasLiked = comment.likes.includes(userId);

    // A user cannot like an already liked comment
    if (hasLiked) {
      return this.commentRepo.removeLike(commentId, userId);
    } else {
      return this.commentRepo.addLike(commentId, userId);
    }
  }
}

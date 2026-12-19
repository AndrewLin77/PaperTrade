// commentsApi — page, post, reply, edit, remove, like, unlike, for comments on a stock or a list.
import type { CommentLikeState, CommentPage, CommentSort, CommentView } from '@papertrade/shared';
import { api } from './ApiClient';

/** What the comments are on: a stock (by symbol) or a list (by id). */
export type CommentTargetRef = { kind: 'stock'; symbol: string } | { kind: 'list'; id: number };

const base = (t: CommentTargetRef) =>
  t.kind === 'stock' ? `/stocks/${encodeURIComponent(t.symbol)}/comments` : `/lists/${t.id}/comments`;

export const commentsApi = {
  page: (t: CommentTargetRef, sort: CommentSort, page: number) =>
    api.get<CommentPage>(`${base(t)}?sort=${sort}${page > 1 ? `&page=${page}` : ''}`),
  post: (t: CommentTargetRef, body: string) => api.post<CommentView>(base(t), { body }),
  reply: (t: CommentTargetRef, parentId: number, body: string) => api.post<CommentView>(base(t), { body, parentId }),
  edit: (id: number, body: string) => api.patch<CommentView>(`/comments/${id}`, { body }),
  remove: (id: number) => api.delete<void>(`/comments/${id}`),
  like: (id: number) => api.put<CommentLikeState>(`/comments/${id}/like`),
  unlike: (id: number) => api.delete<CommentLikeState>(`/comments/${id}/like`),
};

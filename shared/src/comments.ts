// Comments on stocks and lists (spec 2.23–2.27): one level of replies, likes, Newest / Most liked.
// Bodies travel as plain text; the client must never render them as HTML. Emails are never included.
import type { ListOwner } from './lists';

/** Top-level comments per "Show more comments" (Figure 3.8); a thread's replies always come whole. */
export const COMMENT_PAGE_SIZE = 10;

/** The Comments Sorting Criteria (spec §1.4). Replies are always oldest first (spec 2.24). */
export const COMMENT_SORTS = [
  { key: 'newest', label: 'Newest' },
  { key: 'most_liked', label: 'Most liked' },
] as const;
export type CommentSort = (typeof COMMENT_SORTS)[number]['key'];
export const DEFAULT_COMMENT_SORT: CommentSort = 'newest';

export const isCommentSort = (s: unknown): s is CommentSort => COMMENT_SORTS.some((o) => o.key === s);

export interface CommentView {
  id: number;
  author: ListOwner;
  /** null for a top-level comment. */
  parentId: number | null;
  body: string;
  createdAt: string;
  /** Set once the author has edited it: shown as "(edited)". */
  editedAt: string | null;
  likeCount: number;
  /** Whether the logged-in viewer likes it; false for a guest. */
  liked: boolean;
}

export interface CommentThreadView extends CommentView {
  /** Oldest first. */
  replies: CommentView[];
}

export interface CommentPage {
  threads: CommentThreadView[];
  page: number;
  pageSize: number;
  /** Top-level comments, for "Show more comments". */
  threadTotal: number;
  /** Every comment, replies included: "Comments (15)". */
  total: number;
}

export interface CommentLikeState {
  liked: boolean;
  likeCount: number;
}

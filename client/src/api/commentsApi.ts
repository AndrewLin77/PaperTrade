// commentsApi — forStock, forList, post, reply, edit, remove, like, unlike.
// TODO: implement
const API_BASE = '/api/comments';

export interface CommentData {
  id: number;
  author_id: number;
  username: string;
  avatar: string | null;
  security_id: string | null;
  list_id: number | null;
  parent_id: number | null;
  body: string;
  created_at: string;
  edited_at: string | null;
  like_count: number;
  user_has_liked: boolean;
}

export const commentsApi = {
  forStock: async (symbol: string, sort = 'newest', page = 1, pageSize = 20) => {
    const res = await fetch(`${API_BASE}?targetType=stock&targetId=${symbol}&sort=${sort}&page=${page}&pageSize=${pageSize}`);
    if (!res.ok) throw new Error('Failed to fetch comments');
    return res.json();
  },

  forList: async (listId: number, sort = 'newest', page = 1, pageSize = 20) => {
    const res = await fetch(`${API_BASE}?targetType=list&targetId=${listId}&sort=${sort}&page=${page}&pageSize=${pageSize}`);
    if (!res.ok) throw new Error('Failed to fetch comments');
    return res.json();
  },

  post: async (targetType: 'stock' | 'list', targetId: string | number, body: string) => {
    const res = await fetch(API_BASE, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ targetType, targetId, body }),
    });
    if (!res.ok) throw new Error('Failed to post comment');
    return res.json();
  },

  reply: async (targetType: 'stock' | 'list', targetId: string | number, parentId: number, body: string) => {
    const res = await fetch(API_BASE, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ targetType, targetId, parentId, body }),
    });
    if (!res.ok) throw new Error('Failed to post reply');
    return res.json();
  },

  edit: async (commentId: number, body: string) => {
    const res = await fetch(`${API_BASE}/${commentId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ body }),
    });
    if (!res.ok) throw new Error('Failed to edit comment');
    return res.json();
  },

  remove: async (commentId: number) => {
    const res = await fetch(`${API_BASE}/${commentId}`, {
      method: 'DELETE',
    });
    if (!res.ok) throw new Error('Failed to delete comment');
    return res.status === 204 ? null : res.json();
  },

  toggleLike: async (commentId: number) => {
    const res = await fetch(`${API_BASE}/${commentId}/like`, {
      method: 'POST',
    });
    if (!res.ok) throw new Error('Failed to toggle like');
    return res.json();
  }
};

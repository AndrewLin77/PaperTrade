// CommentItem — avatar, name (linking to the Investor Screen), date, "(edited)", the text, and the
// Like (n) · Reply · Edit · Delete links (Figure 3.8, spec 2.23–2.27). The text is rendered as plain
// text by React, never as HTML, so a "<script>" in a comment is shown, not run.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import type { CommentView } from '@papertrade/shared';
import { commentsApi } from '../../api/commentsApi';
import { ApiError } from '../../api/ApiClient';
import { useAuth } from '../../state/AuthContext';
import { useToast } from '../../state/ToastContext';
import { count, date, dateTime } from '../../lib/format';
import Avatar from '../common/Avatar';
import VerifyDeleteCommentModal from '../../modals/VerifyDeleteCommentModal';
import CommentComposer from './CommentComposer';

interface Props {
  comment: CommentView;
  /** Replies deleted with it; null for a reply. */
  replyCount: number | null;
  /** Top-level comments only: there is one level of replies (spec 2.24). */
  onReply?(): void;
  onChanged(comment: CommentView): void;
  onDeleted(): void;
}

export default function CommentItem({ comment: c, replyCount, onReply, onChanged, onDeleted }: Props) {
  const { status, user } = useAuth();
  const { notify } = useToast();
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [liking, setLiking] = useState(false);
  const loggedIn = status === 'user';
  const mine = user?.id === c.author.id;

  const toggleLike = async () => {
    setLiking(true);
    try {
      const s = await (c.liked ? commentsApi.unlike(c.id) : commentsApi.like(c.id));
      onChanged({ ...c, liked: s.liked, likeCount: s.likeCount });
    } catch (e) {
      notify(e instanceof ApiError ? e.message : 'Something went wrong.', 'error');
    } finally {
      setLiking(false);
    }
  };

  return (
    <article className="comment" aria-label={`Comment by ${c.author.username}`}>
      <header className="comment-head">
        <Link className="investor-link" to={`/investors/${c.author.id}`}>
          <Avatar user={c.author} size={24} />
          <span>{c.author.username}</span>
        </Link>
        <time className="muted" dateTime={c.createdAt} title={dateTime(c.createdAt)}>{date(c.createdAt)}</time>
        {c.editedAt && <span className="muted" title={`Edited ${dateTime(c.editedAt)}`}>(edited)</span>}
      </header>
      {editing ? (
        <CommentComposer
          placeholder="Edit your comment"
          submitLabel="Save"
          busyLabel="Saving…"
          initial={c.body}
          rows={3}
          autoFocus
          onSubmit={async (body) => { onChanged(await commentsApi.edit(c.id, body)); setEditing(false); }}
          onCancel={() => setEditing(false)}
        />
      ) : (
        <p className="comment-body">{c.body}</p>
      )}
      {!editing && (
        <div className="comment-actions">
          {loggedIn ? (
            <button type="button" className="link-button" aria-pressed={c.liked} onClick={toggleLike} disabled={liking}>
              {c.liked ? 'Liked' : 'Like'} ({count(c.likeCount)})
            </button>
          ) : (
            <span className="muted">{count(c.likeCount)} {c.likeCount === 1 ? 'like' : 'likes'}</span>
          )}
          {loggedIn && onReply && <button type="button" className="link-button" onClick={onReply}>Reply</button>}
          {mine && <button type="button" className="link-button" onClick={() => setEditing(true)}>Edit</button>}
          {mine && <button type="button" className="link-button" onClick={() => setDeleting(true)}>Delete</button>}
        </div>
      )}
      {deleting && (
        <VerifyDeleteCommentModal
          replies={replyCount}
          onClose={() => setDeleting(false)}
          onConfirm={async () => {
            await commentsApi.remove(c.id);
            setDeleting(false);
            onDeleted();
          }}
        />
      )}
    </article>
  );
}

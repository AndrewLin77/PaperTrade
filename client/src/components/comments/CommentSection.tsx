// CommentSection — "Comments (N)", Sort, the comment box, the threads and "Show more comments"
// (Figures 3.8, 3.13; spec 2.23–2.27). Changes are applied in place, so posting, replying, editing,
// deleting and liking never reload or reorder what is on screen. A guest sees the comments and a note to log in.
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { COMMENT_SORTS, DEFAULT_COMMENT_SORT, type CommentSort, type CommentThreadView } from '@wolfiehood/shared';
import { commentsApi, type CommentTargetRef } from '../../api/commentsApi';
import { ApiError } from '../../api/ApiClient';
import { useAuth } from '../../state/AuthContext';
import { count } from '../../lib/format';
import SortSelect from '../common/SortSelect';
import CommentComposer from './CommentComposer';
import CommentThread from './CommentThread';

interface State {
  threads: CommentThreadView[];
  page: number;
  threadTotal: number;
  total: number;
}

export default function CommentSection({ target }: { target: CommentTargetRef }) {
  const { status } = useAuth();
  const [sort, setSort] = useState<CommentSort>(DEFAULT_COMMENT_SORT);
  const [state, setState] = useState<State | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const latest = useRef(0);
  const key = target.kind === 'stock' ? `s:${target.symbol}` : `l:${target.id}`;

  // First page whenever the stock or list, the sort, or who is looking (their likes) changes.
  useEffect(() => {
    if (status === 'loading') return;
    const id = ++latest.current;
    setError(null);
    commentsApi.page(target, sort, 1).then(
      (p) => { if (id === latest.current) setState({ threads: p.threads, page: 1, threadTotal: p.threadTotal, total: p.total }); },
      (e) => { if (id === latest.current) setError(e instanceof ApiError ? e.message : 'Could not load comments.'); },
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, sort, status]);

  const showMore = async () => {
    if (!state) return;
    setLoadingMore(true);
    const id = latest.current;
    try {
      const p = await commentsApi.page(target, sort, state.page + 1);
      if (id !== latest.current) return;
      setState((s) => {
        if (!s) return s;
        const seen = new Set(s.threads.map((t) => t.id)); // a comment posted meanwhile shifts the pages
        return { threads: [...s.threads, ...p.threads.filter((t) => !seen.has(t.id))], page: p.page, threadTotal: p.threadTotal, total: p.total };
      });
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not load more comments.');
    } finally {
      setLoadingMore(false);
    }
  };

  const replaceThread = (t: CommentThreadView) =>
    setState((s) => s && {
      ...s,
      total: s.total + t.replies.length - (s.threads.find((x) => x.id === t.id)?.replies.length ?? 0),
      threads: s.threads.map((x) => (x.id === t.id ? t : x)),
    });
  const removeThread = (id: number, gone: number, whole: boolean) =>
    setState((s) => s && (whole
      ? { ...s, threads: s.threads.filter((x) => x.id !== id), threadTotal: s.threadTotal - 1, total: s.total - gone }
      : s)); // a reply: replaceThread already took it out and adjusted the total

  const heading = state ? `Comments (${count(state.total)})` : 'Comments';
  return (
    <section className="card panel comments" aria-labelledby="comments-title">
      <div className="panel-head">
        <h2 id="comments-title">{heading}</h2>
        <SortSelect<CommentSort> value={sort} options={COMMENT_SORTS} onChange={(s) => setSort(s)} />
      </div>

      {status === 'user' ? (
        <CommentComposer
          placeholder="Add a comment"
          submitLabel="Post"
          busyLabel="Posting…"
          onSubmit={async (body) => {
            const c = await commentsApi.post(target, body);
            // Appears at once, at the top (spec 2.23).
            setState((s) => s && { ...s, threads: [{ ...c, replies: [] }, ...s.threads], threadTotal: s.threadTotal + 1, total: s.total + 1 });
          }}
        />
      ) : status === 'guest' ? (
        <p className="muted comments-login"><Link to="/login">Log in</Link> to comment, reply or like.</p>
      ) : null}

      {error && !state ? (
        <p className="form-error" role="alert">{error}</p>
      ) : !state ? (
        <p className="loading">Loading comments…</p>
      ) : state.threads.length === 0 ? (
        <p className="empty-message">No comments yet.{status === 'user' && ' Be the first.'}</p>
      ) : (
        <>
          <ul className="comment-threads">
            {state.threads.map((t) => (
              <CommentThread
                key={t.id}
                thread={t}
                target={target}
                onChanged={replaceThread}
                onDeleted={(gone, whole) => removeThread(t.id, gone, whole)}
              />
            ))}
          </ul>
          {error && <p className="form-error" role="alert">{error}</p>}
          {state.threads.length < state.threadTotal && (
            <button type="button" className="btn btn-secondary btn-small comments-more" onClick={showMore} disabled={loadingMore}>
              {loadingMore ? 'Loading…' : 'Show more comments'}
            </button>
          )}
        </>
      )}
    </section>
  );
}

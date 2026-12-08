// ProfileLists — an investor's published lists, newest first; each opens its List Screen (spec 2.30).
// Drafts never reach the client: the server only sends published lists.
import { Link } from 'react-router-dom';
import { ListPolicy, type ListSummary } from '@wolfiehood/shared';
import { count } from '../../lib/format';

export default function ProfileLists({ lists, self }: { lists: ListSummary[]; self: boolean }) {
  if (lists.length === 0) {
    return (
      <p className="empty-message">
        {self ? <>You haven&apos;t published a list yet. <Link to="/lists">Create one</Link> to share your ratings.</> : 'No published lists yet.'}
      </p>
    );
  }
  return (
    <ul className="profile-lists">
      {lists.map((l) => {
        const more = l.itemCount - l.symbols.length;
        return (
          <li key={l.id}>
            <Link className="card profile-list" to={`/lists/${l.id}`}>
              <span className="profile-list-title">{ListPolicy.title({ publishedAt: l.publishedAt })}</span>
              {l.description && <span className="profile-list-desc">{l.description}</span>}
              <span className="profile-list-symbols">
                {l.symbols.map((s) => <span key={s} className="chip">{s}</span>)}
                {more > 0 && <span className="muted">+{more} more</span>}
              </span>
              <span className="muted profile-list-meta">
                {l.itemCount === 1 ? '1 stock' : `${count(l.itemCount)} stocks`} · {count(l.likeCount)} {l.likeCount === 1 ? 'like' : 'likes'} ·{' '}
                {count(l.commentCount)} {l.commentCount === 1 ? 'comment' : 'comments'}
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

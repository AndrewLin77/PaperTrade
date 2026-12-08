// ListCard — one list on the Lists Screen: title, owner, the first few symbols and counts (Figures 3.11, 3.12).
// The title is the list's name; an unnamed list is titled "Draft" or by its publish date and time.
import { Link } from 'react-router-dom';
import { ListPolicy, type ListCardView } from '@wolfiehood/shared';
import { count, date } from '../../lib/format';
import Avatar from '../common/Avatar';

const plural = (n: number, one: string, many = `${one}s`) => `${count(n)} ${n === 1 ? one : many}`;

/** "CTSH, TPR, HBAN, LDOS, TECH and 6 more" */
export function symbolSummary(symbols: string[], itemCount: number): string {
  if (itemCount === 0) return 'No stocks yet';
  const more = itemCount - symbols.length;
  return symbols.join(', ') + (more > 0 ? ` and ${count(more)} more` : '');
}

export default function ListCard({ list }: { list: ListCardView }) {
  const draft = list.publishedAt === null;
  return (
    <article className="card list-card">
      <h2 className="list-card-title">
        <Link to={`/lists/${list.id}`}>{ListPolicy.title(list)}</Link>
        {draft && <span className="tag">not published</span>}
      </h2>
      <Link className="investor-link list-card-owner" to={`/investors/${list.owner.id}`}>
        <Avatar user={list.owner} size={24} />
        <span>{list.owner.username}</span>
      </Link>
      {list.description && <p className="list-card-desc">{list.description}</p>}
      <p className="list-card-symbols">{symbolSummary(list.symbols, list.itemCount)}</p>
      <p className="muted list-card-meta">
        {plural(list.itemCount, 'stock')} · {plural(list.likeCount, 'like')} · {plural(list.commentCount, 'comment')}
        {' · updated '}{date(list.publishedAt ?? list.updatedAt)}
      </p>
    </article>
  );
}

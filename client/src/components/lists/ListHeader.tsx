// ListHeader — title, owner, date and description, with Like, Copy, Edit and Delete (Figure 3.13).
// Like and Copy need a login; Edit is for the owner's drafts only, Delete for the owner (spec 2.15–2.18).
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ListPolicy, type ListDetail } from '@wolfiehood/shared';
import { date } from '../../lib/format';
import Avatar from '../common/Avatar';

interface Props {
  list: ListDetail;
  actions: ReactNode;
}

export default function ListHeader({ list, actions }: Props) {
  const draft = list.publishedAt === null;
  return (
    <header className="list-header">
      <div className="list-header-title">
        <h1>
          {ListPolicy.title(list)}
          {draft && <span className="tag">not published</span>}
        </h1>
        <p className="list-header-by">
          <Link className="investor-link" to={`/investors/${list.owner.id}`}>
            <Avatar user={list.owner} size={24} />
            <span>{list.owner.username}</span>
          </Link>
          <span className="muted">
            {draft ? '· draft, only you can see it ' : ''}· updated {date(list.publishedAt ?? list.updatedAt)}
          </span>
        </p>
        {list.copiedFrom && (
          <p className="muted list-header-copied">
            Copied from <Link to={`/lists/${list.copiedFrom.id}`}>{list.copiedFrom.owner}&apos;s list</Link>
          </p>
        )}
        {list.description && <p className="list-header-desc">{list.description}</p>}
      </div>
      <div className="list-header-actions">{actions}</div>
    </header>
  );
}

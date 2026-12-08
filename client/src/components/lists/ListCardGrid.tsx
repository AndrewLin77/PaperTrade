// ListCardGrid — the Lists Screen's cards, two to a row (Figures 3.11, 3.12).
import type { ReactNode } from 'react';
import type { ListCardView } from '@wolfiehood/shared';
import ListCard from './ListCard';

export default function ListCardGrid({ lists, empty }: { lists: ListCardView[]; empty: ReactNode }) {
  if (lists.length === 0) return <div className="card panel"><p className="empty-message">{empty}</p></div>;
  return (
    <ul className="list-grid">
      {lists.map((l) => <li key={l.id}><ListCard list={l} /></li>)}
    </ul>
  );
}

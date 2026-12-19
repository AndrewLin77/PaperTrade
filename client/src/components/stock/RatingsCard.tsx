// RatingsCard — "What N lists say": published lists per rating, the average target price and a link
// to those lists (Figure 3.8, spec 2.10). Drafts never count.
import { Link } from 'react-router-dom';
import { RATINGS, RATING_LABEL, type StockDetail } from '@papertrade/shared';
import { money } from '../../lib/format';

export default function RatingsCard({ stock }: { stock: StockDetail }) {
  const { lists, counts, avgTarget } = stock.ratings;
  const listsUrl = `/lists?symbol=${encodeURIComponent(stock.symbol)}`;

  if (lists === 0) {
    return (
      <section className="card panel">
        <h2>What lists say</h2>
        <p className="muted">No published list includes {stock.symbol} yet.</p>
      </section>
    );
  }
  return (
    <section className="card panel">
      <h2>What {lists} {lists === 1 ? 'list says' : 'lists say'}</h2>
      <table className="mini-table ruled">
        <thead className="visually-hidden"><tr><th>Rating</th><th>Lists</th></tr></thead>
        <tbody>
          {RATINGS.map((r) => (
            <tr key={r}><td>{RATING_LABEL[r]}</td><td className="num">{counts[r]}</td></tr>
          ))}
        </tbody>
      </table>
      <p className="ratings-foot">
        {avgTarget === null ? 'No list gives a target price' : <>Average target: <strong>{money(avgTarget)}</strong></>}
        {' · '}
        <Link to={listsUrl}>See the lists</Link>
      </p>
    </section>
  );
}

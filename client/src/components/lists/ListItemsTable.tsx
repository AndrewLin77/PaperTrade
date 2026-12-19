// ListItemsTable — the list's stocks in order: rating, latest close and change, target and note (Figure 3.13).
import { Link } from 'react-router-dom';
import { RATING_LABEL, type ListItemView } from '@papertrade/shared';
import { money, signedPct, tone } from '../../lib/format';

export default function ListItemsTable({ items, empty }: { items: ListItemView[]; empty: string }) {
  if (items.length === 0) return <p className="empty-message">{empty}</p>;
  return (
    <div className="table-scroll">
      <table className="data-table list-items-table">
        <thead>
          <tr>
            <th scope="col">Symbol</th>
            <th scope="col">Name</th>
            <th scope="col">Rating</th>
            <th scope="col" className="num">Price</th>
            <th scope="col" className="num">Day</th>
            <th scope="col" className="num">Target</th>
            <th scope="col">Note</th>
          </tr>
        </thead>
        <tbody>
          {items.map((i) => (
            <tr key={i.securityId}>
              <td><Link className="symbol" to={`/stocks/${encodeURIComponent(i.symbol)}`}>{i.symbol}</Link></td>
              <td className="name-cell">{i.name}</td>
              <td className="list-rating">{RATING_LABEL[i.rating]}</td>
              <td className="num">{money(i.close)}</td>
              <td className={`num ${tone(i.changePct)}`}>{signedPct(i.changePct)}</td>
              <td className="num">{money(i.targetPrice)}</td>
              <td className="muted list-note">{i.note}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

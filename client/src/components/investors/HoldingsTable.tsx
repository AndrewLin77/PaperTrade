// HoldingsTable — what an investor holds, largest first, valued at the latest close (spec 2.30).
// Read-only: unlike the Portfolio Screen there is nothing to sell here.
import { Link } from 'react-router-dom';
import type { PositionView } from '@papertrade/shared';
import { count, money, signedPct, tone } from '../../lib/format';

interface Props {
  holdings: PositionView[];
  equity: number;
}

export default function HoldingsTable({ holdings, equity }: Props) {
  if (holdings.length === 0) return <p className="empty-message">No holdings right now: everything is in cash.</p>;
  return (
    <div className="table-scroll">
      <table className="data-table holdings-table">
        <thead>
          <tr>
            <th scope="col">Symbol</th>
            <th scope="col">Name</th>
            <th scope="col" className="num">Shares</th>
            <th scope="col" className="num">Price</th>
            <th scope="col" className="num">Day</th>
            <th scope="col" className="num">Value</th>
            <th scope="col" className="num">Gain</th>
            <th scope="col" className="num">Weight</th>
          </tr>
        </thead>
        <tbody>
          {holdings.map((h) => (
            <tr key={h.symbol}>
              <td><Link className="symbol" to={`/stocks/${encodeURIComponent(h.symbol)}`}>{h.symbol}</Link></td>
              <td className="muted-strong name-cell">{h.name}</td>
              <td className="num">{count(h.shares)}</td>
              <td className="num">{money(h.price)}</td>
              <td className={`num ${tone(h.changePct)}`}>{signedPct(h.changePct)}</td>
              <td className="num">{money(h.value)}</td>
              <td className={`num ${tone(h.gainPct)}`} title={`${money(h.gain)} since bought`}>{signedPct(h.gainPct)}</td>
              <td className="num">{equity > 0 ? `${((h.value / equity) * 100).toFixed(1)}%` : '-'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

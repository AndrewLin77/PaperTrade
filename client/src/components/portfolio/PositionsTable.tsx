// PositionsTable — every position with shares, average cost, price, day change, value and gain, and a
// Sell button that opens the Trade Modal (Figure 3.10).
import { Link } from 'react-router-dom';
import type { PositionView } from '@papertrade/shared';
import { count, money, signedPct, tone } from '../../lib/format';

interface Props {
  positions: PositionView[];
  onSell(position: PositionView): void;
}

export default function PositionsTable({ positions, onSell }: Props) {
  if (positions.length === 0) {
    return (
      <p className="empty-message">
        You don&apos;t own any stocks yet. Find one on the <Link to="/markets">Markets</Link> screen, open it and click on Trade.
      </p>
    );
  }
  return (
    <div className="table-scroll">
      <table className="data-table positions-table">
        <thead>
          <tr>
            <th scope="col">Symbol</th>
            <th scope="col" className="num">Shares</th>
            <th scope="col" className="num">Avg cost</th>
            <th scope="col" className="num">Price</th>
            <th scope="col" className="num">Day</th>
            <th scope="col" className="num">Value</th>
            <th scope="col" className="num">Gain</th>
            <th scope="col"><span className="visually-hidden">Actions</span></th>
          </tr>
        </thead>
        <tbody>
          {positions.map((p) => (
            <tr key={p.symbol}>
              <td><Link className="symbol" to={`/stocks/${encodeURIComponent(p.symbol)}`} title={p.name}>{p.symbol}</Link></td>
              <td className="num">{count(p.shares)}</td>
              <td className="num">{money(p.avgCost)}</td>
              <td className="num">{money(p.price)}</td>
              <td className={`num ${tone(p.changePct)}`}>{signedPct(p.changePct)}</td>
              <td className="num">{money(p.value)}</td>
              <td className={`num ${tone(p.gainPct)}`} title={`${money(p.gain)} since bought`}>{signedPct(p.gainPct)}</td>
              <td className="action-cell">
                <button type="button" className="btn btn-secondary btn-small" onClick={() => onSell(p)} aria-label={`Sell ${p.symbol}`}>
                  Sell
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

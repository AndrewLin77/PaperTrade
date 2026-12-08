// TradeHistoryTable — one page of the user's trades, newest first (Figure 3.10).
import { Link } from 'react-router-dom';
import type { TradeRow } from '@wolfiehood/shared';
import { count, date, money } from '../../lib/format';

export default function TradeHistoryTable({ trades }: { trades: TradeRow[] }) {
  return (
    <div className="table-scroll">
      <table className="data-table trades-table">
        <thead>
          <tr>
            <th scope="col">Date</th>
            <th scope="col">Side</th>
            <th scope="col">Symbol</th>
            <th scope="col" className="num">Shares</th>
            <th scope="col" className="num">Price</th>
            <th scope="col" className="num">Total</th>
          </tr>
        </thead>
        <tbody>
          {trades.map((t) => (
            <tr key={t.id}>
              <td title={new Date(t.executedAt).toLocaleString('en-US')}>{date(t.executedAt)}</td>
              <td>{t.side === 'buy' ? 'Buy' : 'Sell'}</td>
              <td><Link className="symbol" to={`/stocks/${encodeURIComponent(t.symbol)}`}>{t.symbol}</Link></td>
              <td className="num">{count(t.shares)}</td>
              <td className="num">{money(t.price)}</td>
              <td className="num">{money(t.total)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

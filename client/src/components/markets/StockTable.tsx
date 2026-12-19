// StockTable — one page of Find Stocks results; a symbol opens its Stock Screen (Figure 3.6).
import { Link } from 'react-router-dom';
import type { StockRow } from '@papertrade/shared';
import { DASH, compact, money, signedPct, tone } from '../../lib/format';

export default function StockTable({ rows }: { rows: StockRow[] }) {
  return (
    <div className="table-scroll">
      <table className="data-table stock-table">
        <thead>
          <tr>
            <th scope="col">Symbol</th>
            <th scope="col">Name</th>
            <th scope="col">Sector</th>
            <th scope="col" className="num">Price</th>
            <th scope="col" className="num">Day</th>
            <th scope="col" className="num">Volume</th>
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 ? (
            <tr><td colSpan={6} className="empty-row">No stocks meet all of these criteria.</td></tr>
          ) : (
            rows.map((r) => (
              <tr key={r.symbol}>
                <td><Link className="symbol" to={`/stocks/${encodeURIComponent(r.symbol)}`}>{r.symbol}</Link></td>
                <td>
                  {r.name}
                  {r.type === 'etf' && <span className="tag">ETF</span>}
                </td>
                <td className={r.sector ? 'muted-strong' : 'muted'}>{r.sector ?? DASH}</td>
                <td className="num">{money(r.close)}</td>
                <td className={`num ${tone(r.changePct)}`}>{signedPct(r.changePct)}</td>
                <td className="num">{compact(r.volume)}</td>
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}

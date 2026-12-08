// TrendingTable — the top 25 stocks by score: rank, symbol, score, investors, bullish, bearish, price
// and day change (spec 2.22). A symbol opens its Stock Screen.
import { Link } from 'react-router-dom';
import type { TrendingRow } from '@wolfiehood/shared';
import { count, money, signedPct, tone } from '../../lib/format';

const signed = (n: number) => (n > 0 ? `+${count(n)}` : n < 0 ? `−${count(-n)}` : '0');

export default function TrendingTable({ rows }: { rows: TrendingRow[] }) {
  if (rows.length === 0) {
    return (
      <p className="empty-message">
        No one has rated a stock yet. Publish a list on the <Link to="/lists">Lists</Link> screen and your ratings will count here.
      </p>
    );
  }
  return (
    <div className="table-scroll">
      <table className="data-table trending-table">
        <thead>
          <tr>
            <th scope="col" className="num rank-col">Rank</th>
            <th scope="col">Symbol</th>
            <th scope="col">Name</th>
            <th scope="col" className="num">Score</th>
            <th scope="col" className="num">Investors</th>
            <th scope="col" className="num">Bullish</th>
            <th scope="col" className="num">Bearish</th>
            <th scope="col" className="num">Price</th>
            <th scope="col" className="num">Day</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.symbol}>
              <td className="num rank-col">{r.rank}</td>
              <td><Link className="symbol" to={`/stocks/${encodeURIComponent(r.symbol)}`}>{r.symbol}</Link></td>
              <td className="muted-strong name-cell">{r.name}</td>
              <td className={`num score ${r.score > 0 ? 'up' : r.score < 0 ? 'down' : ''}`}>{signed(r.score)}</td>
              <td className="num">{count(r.investors)}</td>
              <td className="num up">{count(r.bullish)}</td>
              <td className="num down">{count(r.bearish)}</td>
              <td className="num">{money(r.close)}</td>
              <td className={`num ${tone(r.changePct)}`}>{signedPct(r.changePct)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

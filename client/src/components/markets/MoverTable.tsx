// MoverTable — five stocks with price and day change: top gainers, top losers or most active (Figure 3.6).
import { Link } from 'react-router-dom';
import type { Mover } from '@papertrade/shared';
import { money, signedPct, tone } from '../../lib/format';

export default function MoverTable({ title, movers }: { title: string; movers: Mover[] }) {
  return (
    <section className="card panel">
      <h2>{title}</h2>
      {movers.length === 0 ? (
        <p className="muted">Nothing to show today.</p>
      ) : (
        <table className="mini-table ruled">
          <thead className="visually-hidden">
            <tr><th>Symbol</th><th>Price</th><th>Day change</th></tr>
          </thead>
          <tbody>
            {movers.map((m) => (
              <tr key={m.symbol}>
                <td><Link className="symbol" to={`/stocks/${encodeURIComponent(m.symbol)}`} title={m.name}>{m.symbol}</Link></td>
                <td className="num">{money(m.close)}</td>
                <td className={`num ${tone(m.changePct)}`}>{signedPct(m.changePct)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

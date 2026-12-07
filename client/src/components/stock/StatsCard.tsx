// StatsCard — open, day range, volume, 52 week range, average volume, market cap, P/E (Figure 3.8).
// Anything missing shows a dash, with a short note saying why (spec 2.10).
import type { StockDetail } from '@wolfiehood/shared';
import { compact, compactMoney, date, money, ratio } from '../../lib/format';

export function StatGrid({ items }: { items: [string, string][] }) {
  return (
    <dl className="stat-grid">
      {items.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

export default function StatsCard({ stock }: { stock: StockDetail }) {
  const s = stock.stats;
  if (!s) {
    return (
      <section className="card panel">
        <h2>Statistics</h2>
        <p className="muted">No prices have been imported for {stock.symbol} yet.</p>
      </section>
    );
  }

  const notes: string[] = [];
  if (!stock.fundamentals) {
    notes.push(`Market cap and P/E need an annual report, and none is available for ${stock.symbol}.`);
  } else {
    if (s.marketCap === null) notes.push('Market cap is not shown because the annual report gives no share count.');
    if (s.pe === null) notes.push('P/E is not shown because earnings per share are missing or not positive.');
  }

  return (
    <section className="card panel">
      <h2>Statistics</h2>
      <StatGrid
        items={[
          ['Open', money(s.open)],
          ['Day high', money(s.high)],
          ['Day low', money(s.low)],
          ['Volume', compact(s.volume)],
          ['52 week high', money(s.high52w)],
          ['52 week low', money(s.low52w)],
          ['Average volume', compact(s.avgVolume)],
          ['Market cap', compactMoney(s.marketCap)],
          ['P/E ratio', ratio(s.pe)],
          ['As of', date(s.asOf)],
        ]}
      />
      {notes.map((n) => <p key={n} className="card-note">{n}</p>)}
    </section>
  );
}

// ReturnsCard — return over 1W, 1M, 3M, 6M and 1Y (Figure 3.8). Too little history → a dash and a note.
import { RETURN_RANGES, type StockDetail } from '@wolfiehood/shared';
import { signedPct, tone } from '../../lib/format';

export default function ReturnsCard({ stock }: { stock: StockDetail }) {
  const missing = RETURN_RANGES.some((r) => stock.returns[r.key] === null);
  return (
    <section className="card panel">
      <h2>Returns</h2>
      <dl className="returns-row">
        {RETURN_RANGES.map((r) => {
          const v = stock.returns[r.key];
          return (
            <div key={r.key}>
              <dt>{r.label}</dt>
              <dd className={tone(v)} title={v === null ? 'Not enough price history' : undefined}>{signedPct(v)}</dd>
            </div>
          );
        })}
      </dl>
      {missing && <p className="card-note">A dash means there is not enough price history for that range.</p>}
    </section>
  );
}

// IndexCard — one index's day change and how many members rose and fell (Figure 3.6).
// The value is our own equal-weight average, not the official index, and the card says so (spec 2.7).
import type { IndexSummary } from '@wolfiehood/shared';
import { count, signedPct, tone } from '../../lib/format';

export default function IndexCard({ index }: { index: IndexSummary }) {
  return (
    <section className="card index-card" aria-label={index.label}>
      <div className="index-card-head">
        <h2>{index.label}</h2>
        <span className={`index-card-change ${tone(index.changePct)}`}>{signedPct(index.changePct)}</span>
      </div>
      <p className="index-card-counts">{count(index.up)} up, {count(index.down)} down today</p>
      <p className="index-card-note" title="Computed by Wolfiehood from closing prices; not the official published index.">
        Equal-weight average of {count(index.members)} members.
      </p>
    </section>
  );
}

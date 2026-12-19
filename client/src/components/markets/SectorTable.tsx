// SectorTable — "Sectors today": each S&P 500 sector's member count and equal-weight change (Figure 3.6).
import type { SectorSummary } from '@papertrade/shared';
import { signedPct, tone } from '../../lib/format';

export default function SectorTable({ sectors }: { sectors: SectorSummary[] }) {
  return (
    <section className="card panel">
      <h2>Sectors today</h2>
      {sectors.length === 0 ? (
        <p className="muted">No sector data yet.</p>
      ) : (
        <table className="mini-table">
          <thead className="visually-hidden">
            <tr><th>Sector</th><th>S&amp;P 500 members</th><th>Day change</th></tr>
          </thead>
          <tbody>
            {sectors.map((s) => (
              <tr key={s.sector}>
                <td>{s.sector}</td>
                <td className="num muted">{s.members}</td>
                <td className={`num ${tone(s.changePct)}`}>{signedPct(s.changePct)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

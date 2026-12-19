// LeaderboardTable — rank, investor, total return and published lists (spec 2.28, 2.29). A private
// investor shows "Private" and no rank. Each name opens the Investor Screen (2.30).
import { Link } from 'react-router-dom';
import type { InvestorRow } from '@papertrade/shared';
import { DASH, count, signedPct, tone } from '../../lib/format';
import Avatar from '../common/Avatar';

interface Props {
  rows: InvestorRow[];
  /** The logged-in viewer, whose row is highlighted. */
  viewerId?: number;
  searching: boolean;
}

export default function LeaderboardTable({ rows, viewerId, searching }: Props) {
  return (
    <div className="table-scroll">
      <table className="data-table leaderboard-table">
        <thead>
          <tr>
            <th scope="col" className="num rank-col">Rank</th>
            <th scope="col">Investor</th>
            <th scope="col" className="num">Total return</th>
            <th scope="col" className="num">Published lists</th>
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 ? (
            <tr><td colSpan={4} className="empty-row">{searching ? 'No investor’s user name contains that text.' : 'No investors yet.'}</td></tr>
          ) : (
            rows.map((r) => (
              <tr key={r.id} className={r.id === viewerId ? 'is-viewer' : undefined}>
                <td className="num rank-col">{r.rank ?? DASH}</td>
                <td>
                  <Link className="investor-link" to={`/investors/${r.id}`}>
                    <Avatar user={r} size={28} />
                    <span>{r.username}</span>
                  </Link>
                  {r.id === viewerId && <span className="tag">You</span>}
                </td>
                {r.totalReturn === undefined ? (
                  <td className="num muted">Private</td>
                ) : (
                  <td className={`num ${tone(r.totalReturn)}`}>{signedPct(r.totalReturn)}</td>
                )}
                <td className="num">{count(r.publishedLists)}</td>
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}

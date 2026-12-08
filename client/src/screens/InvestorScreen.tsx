// InvestorScreen — an investor's public profile: avatar, name, total return, holdings and published
// lists (spec 2.30). For a private investor the server sends no return or holdings, so none are shown;
// the investor themselves always sees their own in full (2.31).
import { useParams } from 'react-router-dom';
import { rankingApi } from '../api/rankingApi';
import { usePagedQuery } from '../hooks/usePagedQuery';
import { date, money } from '../lib/format';
import HoldingsTable from '../components/investors/HoldingsTable';
import ProfileHeader from '../components/investors/ProfileHeader';
import ProfileLists from '../components/investors/ProfileLists';
import NotFoundScreen from './NotFoundScreen';

export default function InvestorScreen() {
  const { userId = '' } = useParams();
  const { data: p, error, reload } = usePagedQuery(() => rankingApi.investor(userId), [userId]);

  if (error?.status === 404) return <NotFoundScreen title="Investor not found" message={error.message} />;
  if (error) {
    return (
      <div className="form-error" role="alert">
        {error.message} <button type="button" className="link-button" onClick={reload}>Try again</button>
      </div>
    );
  }
  if (!p || String(p.id) !== userId) return <p className="loading">Loading investor…</p>;

  return (
    <div className="investor">
      <ProfileHeader profile={p} />

      <section className="card panel" aria-labelledby="holdings-title">
        <div className="panel-head">
          <h2 id="holdings-title">Holdings</h2>
          {p.equity !== undefined && (
            <span className="muted panel-note">
              Equity {money(p.equity)} · Cash {money(p.cash)}{p.asOf ? ` · at the close on ${date(p.asOf)}` : ''}
            </span>
          )}
        </div>
        {p.holdings ? (
          <>
            {p.self && p.private && (
              <p className="private-note">Your portfolio is private: only you can see your return and holdings.</p>
            )}
            <HoldingsTable holdings={p.holdings} equity={p.equity ?? 0} />
          </>
        ) : (
          <p className="empty-message">{p.username} keeps their portfolio private. Their lists are still public.</p>
        )}
      </section>

      <section className="card panel" aria-labelledby="lists-title">
        <h2 id="lists-title">Published lists</h2>
        <ProfileLists lists={p.lists} self={p.self} />
      </section>
    </div>
  );
}

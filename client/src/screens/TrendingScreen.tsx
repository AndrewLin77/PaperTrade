// TrendingScreen — the stocks the community recommends right now, and how the score works (spec 2.22).
import { rankingApi } from '../api/rankingApi';
import { usePagedQuery } from '../hooks/usePagedQuery';
import { date, dateTime } from '../lib/format';
import ScoreExplainer from '../components/trending/ScoreExplainer';
import TrendingTable from '../components/trending/TrendingTable';

export default function TrendingScreen() {
  const trending = usePagedQuery(() => rankingApi.trending(), []);
  const t = trending.data;

  return (
    <div className="trending">
      <div className="page-head">
        <div className="page-title">
          <h1>Trending</h1>
          <p className="muted page-subtitle">
            The 25 stocks with the highest score across all published lists
          </p>
        </div>
        {t && (
          <span className="muted page-head-note">
            Live as of {dateTime(t.computedAt)}.{t.asOf && ` Closing prices for ${date(t.asOf)}.`}
          </span>
        )}
      </div>
      <div className="trending-grid">
        <section className="card panel" aria-label="Top 25 stocks by score">
          {trending.error ? (
            <div className="form-error" role="alert">
              {trending.error.message} <button type="button" className="link-button" onClick={trending.reload}>Try again</button>
            </div>
          ) : !t ? (
            <p className="loading">Loading trending stocks…</p>
          ) : (
            <TrendingTable rows={t.rows} />
          )}
        </section>
        <ScoreExplainer />
      </div>
    </div>
  );
}

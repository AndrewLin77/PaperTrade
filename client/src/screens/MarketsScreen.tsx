// MarketsScreen — the market overview above the Find Stocks area (Figures 3.6, 3.7; spec 2.7–2.9).
import { marketApi } from '../api/marketApi';
import { usePagedQuery } from '../hooks/usePagedQuery';
import { date } from '../lib/format';
import MarketOverview from '../components/markets/MarketOverview';
import FindStocks from '../components/markets/FindStocks';

export default function MarketsScreen() {
  const overview = usePagedQuery(() => marketApi.overview(), []);
  const asOf = overview.data?.asOf;

  return (
    <div className="markets">
      <div className="page-head">
        <h1>Markets</h1>
        {asOf && <span className="muted">Closing prices for {date(asOf)}</span>}
      </div>
      {overview.error ? (
        <div className="form-error" role="alert">
          The market overview could not be loaded. {overview.error.message}{' '}
          <button type="button" className="link-button" onClick={overview.reload}>Try again</button>
        </div>
      ) : !overview.data ? (
        <p className="loading">Loading the market overview…</p>
      ) : (
        <MarketOverview overview={overview.data} />
      )}
      <FindStocks />
    </div>
  );
}

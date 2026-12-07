// StockScreen — everything the site knows about one stock (Figure 3.8, spec 2.10).
// Trade, Add to List and Comments are added with Trading (step 6) and Lists/Comments (step 8).
import { useParams } from 'react-router-dom';
import { marketApi } from '../api/marketApi';
import { usePagedQuery } from '../hooks/usePagedQuery';
import StockHeader from '../components/stock/StockHeader';
import StatsCard from '../components/stock/StatsCard';
import ReturnsCard from '../components/stock/ReturnsCard';
import FundamentalsCard from '../components/stock/FundamentalsCard';
import RatingsCard from '../components/stock/RatingsCard';
import NotFoundScreen from './NotFoundScreen';

export default function StockScreen() {
  const symbol = useParams().symbol ?? '';
  const { data: stock, error, reload } = usePagedQuery(() => marketApi.stock(symbol), [symbol]);

  if (error?.status === 404) {
    return <NotFoundScreen title="Stock not found" message={error.message} />;
  }
  if (error) {
    return (
      <div className="form-error" role="alert">
        {error.message} <button type="button" className="link-button" onClick={reload}>Try again</button>
      </div>
    );
  }
  // Also wait when the loaded stock is the previous one (moving from one stock to another).
  if (!stock || stock.symbol !== symbol.toUpperCase()) return <p className="loading">Loading {symbol.toUpperCase()}…</p>;

  return (
    <div className="stock">
      <StockHeader stock={stock} />
      <div className="stock-grid">
        <div className="stock-col">
          <StatsCard stock={stock} />
          <ReturnsCard stock={stock} />
        </div>
        <div className="stock-col">
          <FundamentalsCard stock={stock} />
          <RatingsCard stock={stock} />
        </div>
      </div>
    </div>
  );
}

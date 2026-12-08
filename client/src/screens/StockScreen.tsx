// StockScreen — everything the site knows about one stock (Figure 3.8, spec 2.10).
// Logged-in users get Trade (spec 2.11) and Add to List (spec 2.16) buttons; everyone sees the comments (2.23–2.27).
import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../state/AuthContext';
import { useToast } from '../state/ToastContext';
import TradeModal, { describeFill } from '../modals/TradeModal';
import AddToListModal from '../modals/AddToListModal';
import { marketApi } from '../api/marketApi';
import { usePagedQuery } from '../hooks/usePagedQuery';
import StockHeader from '../components/stock/StockHeader';
import StatsCard from '../components/stock/StatsCard';
import ReturnsCard from '../components/stock/ReturnsCard';
import FundamentalsCard from '../components/stock/FundamentalsCard';
import RatingsCard from '../components/stock/RatingsCard';
import CommentSection from '../components/comments/CommentSection';
import NotFoundScreen from './NotFoundScreen';

export default function StockScreen() {
  const symbol = useParams().symbol ?? '';
  const { data: stock, error, reload } = usePagedQuery(() => marketApi.stock(symbol), [symbol]);
  const { status } = useAuth();
  const { notify } = useToast();
  const [trading, setTrading] = useState(false);
  const [adding, setAdding] = useState(false);
  const navigate = useNavigate();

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
      <StockHeader
        stock={stock}
        actions={status === 'user' && (
          <>
            <button type="button" className="btn btn-secondary" onClick={() => setAdding(true)}>Add to List</button>
            {stock.stats && <button type="button" className="btn btn-primary" onClick={() => setTrading(true)}>Trade</button>}
          </>
        )}
      />
      {adding && (
        <AddToListModal
          symbol={stock.symbol}
          onClose={() => setAdding(false)}
          onAdded={(listId) => { notify(`Added ${stock.symbol} to your draft.`); navigate(`/lists/${listId}`); }}
        />
      )}
      {trading && stock.stats && (
        <TradeModal
          symbol={stock.symbol}
          name={stock.name}
          price={stock.stats.close}
          onClose={() => setTrading(false)}
          onFilled={(r) => { setTrading(false); notify(describeFill(r)); }}
        />
      )}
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
      <CommentSection target={{ kind: 'stock', symbol: stock.symbol }} />
    </div>
  );
}

// StockHeader — symbol, name, exchange · sector · indexes, and the latest close and change (Figure 3.8).
// The Trade and Add to List buttons (logged-in users only) are passed in as `actions`.
import type { ReactNode } from 'react';
import { INDEXES, type StockDetail } from '@wolfiehood/shared';
import { money, signedPct, tone } from '../../lib/format';

export default function StockHeader({ stock, actions }: { stock: StockDetail; actions?: ReactNode }) {
  // NASDAQ membership is just "listed on NASDAQ", which the exchange already says.
  const indexes = INDEXES.filter((i) => i.key !== 'nasdaq' && stock.indexes.includes(i.key)).map((i) => i.label);
  const details = [stock.exchange, stock.type === 'etf' ? 'ETF' : null, stock.sector, ...indexes].filter(Boolean);
  const stats = stock.stats;

  return (
    <header className="stock-header">
      <div className="stock-header-title">
        <h1><span className="stock-symbol">{stock.symbol}</span> <span className="stock-name">{stock.name}</span></h1>
        <p className="muted">{details.join(' · ')}</p>
      </div>
      <div className="stock-header-price">
        {stats ? (
          <>
            <span className="stock-price">{money(stats.close)}</span>
            <span className={`stock-change ${tone(stats.changePct)}`}>{signedPct(stats.changePct)}</span>
          </>
        ) : (
          <span className="muted">No price yet</span>
        )}
        {actions}
      </div>
    </header>
  );
}

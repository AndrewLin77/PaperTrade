// PortfolioScreen — equity, cash, holdings, positions and paged trade history (Figure 3.10, spec 2.12),
// with Sell (2.11) and Start Over (2.13). Everything is valued at the latest close.
import { useState } from 'react';
import type { OrderResult, PositionView } from '@papertrade/shared';
import { portfolioApi } from '../api/portfolioApi';
import { usePagedQuery } from '../hooks/usePagedQuery';
import { useSearchParamsState } from '../hooks/useSearchParamsState';
import { date } from '../lib/format';
import { useToast } from '../state/ToastContext';
import PortfolioSummary from '../components/portfolio/PortfolioSummary';
import PositionsTable from '../components/portfolio/PositionsTable';
import TradeHistoryTable from '../components/portfolio/TradeHistoryTable';
import Pager from '../components/common/Pager';
import DownloadButtons from '../components/common/DownloadButtons';
import TradeModal, { describeFill } from '../modals/TradeModal';
import VerifyStartOverModal from '../modals/VerifyStartOverModal';

const readPage = (p: URLSearchParams) => {
  const n = Number(p.get('page'));
  return Number.isInteger(n) && n >= 1 ? n : 1;
};
const writePage = (n: number) => (n > 1 ? `?page=${n}` : '');

export default function PortfolioScreen() {
  const { notify } = useToast();
  const [page, setPage] = useSearchParamsState(readPage, writePage);
  const [version, setVersion] = useState(0); // bumped after a trade or Start Over to refetch both
  const portfolio = usePagedQuery(() => portfolioApi.portfolio(), [version]);
  const trades = usePagedQuery(() => portfolioApi.trades(page), [page, version]);
  const [selling, setSelling] = useState<PositionView | null>(null);
  const [startingOver, setStartingOver] = useState(false);

  const filled = (r: OrderResult) => {
    setSelling(null);
    notify(describeFill(r));
    setVersion((v) => v + 1);
  };
  const startOver = async () => {
    await portfolioApi.startOver();
    setStartingOver(false);
    notify('Your portfolio has started over with $100,000 in cash.');
    setPage(1, { replace: true });
    setVersion((v) => v + 1);
  };

  const p = portfolio.data;
  const t = trades.data;

  return (
    <div className="portfolio">
      <div className="page-head">
        <h1>My Portfolio</h1>
        <span className="muted page-head-note">
          Simulated money{p?.asOf ? `, valued at the close on ${date(p.asOf)}` : ''}.{' '}
          <button type="button" className="link-button link-underline" onClick={() => setStartingOver(true)}>Start over</button>
        </span>
      </div>

      {portfolio.error ? (
        <div className="form-error" role="alert">
          {portfolio.error.message} <button type="button" className="link-button" onClick={portfolio.reload}>Try again</button>
        </div>
      ) : !p ? (
        <p className="loading">Loading your portfolio…</p>
      ) : (
        <>
          <PortfolioSummary portfolio={p} />
          <section className="card panel" aria-labelledby="positions-title">
            <h2 id="positions-title">Positions</h2>
            <PositionsTable positions={p.positions} onSell={setSelling} />
          </section>
        </>
      )}

      <section className="card panel trade-history" aria-labelledby="trades-title">
        <div className="panel-heading">
          <h2 id="trades-title">Trade history</h2>
          {t && t.total > 0 && <DownloadButtons what="your trades" fetchLink={portfolioApi.downloadTrades} />}
        </div>
        {trades.error && !t ? (
          <div className="form-error" role="alert">
            {trades.error.message} <button type="button" className="link-button" onClick={trades.reload}>Try again</button>
          </div>
        ) : !t ? (
          <p className="loading">Loading trades…</p>
        ) : t.total === 0 ? (
          <p className="empty-message">No trades yet. Every buy and sell you make will be listed here, newest first.</p>
        ) : (
          <div className={trades.loading ? 'is-stale' : undefined} aria-busy={trades.loading}>
            <TradeHistoryTable trades={t.rows} />
            <Pager page={t.page} pageSize={t.pageSize} total={t.total} onPage={setPage} busy={trades.loading} />
          </div>
        )}
      </section>

      {selling && (
        <TradeModal
          symbol={selling.symbol}
          name={selling.name}
          price={selling.price}
          initialSide="sell"
          onClose={() => setSelling(null)}
          onFilled={filled}
        />
      )}
      {startingOver && <VerifyStartOverModal onConfirm={startOver} onClose={() => setStartingOver(false)} />}
    </div>
  );
}

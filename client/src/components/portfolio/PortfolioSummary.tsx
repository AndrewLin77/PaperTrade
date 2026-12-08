// PortfolioSummary — equity with total return since $100,000, cash, and holdings value (Figure 3.10).
import { START_CASH, type PortfolioView } from '@wolfiehood/shared';
import { money, signedPct, tone } from '../../lib/format';

export default function PortfolioSummary({ portfolio }: { portfolio: PortfolioView }) {
  return (
    <div className="summary-cards">
      <section className="card summary-card" aria-label="Equity">
        <span className="summary-label">Equity</span>
        <span className="summary-value">{money(portfolio.equity)}</span>
        <span className="summary-sub">
          <span className={tone(portfolio.totalReturn)}>{signedPct(portfolio.totalReturn)}</span> since {money(START_CASH)}
        </span>
      </section>
      <section className="card summary-card" aria-label="Cash">
        <span className="summary-label">Cash</span>
        <span className="summary-value">{money(portfolio.cash)}</span>
      </section>
      <section className="card summary-card" aria-label="Holdings">
        <span className="summary-label">Holdings</span>
        <span className="summary-value">{money(portfolio.holdingsValue)}</span>
      </section>
    </div>
  );
}

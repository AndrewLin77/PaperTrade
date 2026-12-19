// FundamentalsCard — revenue, net income, EPS, assets, liabilities, equity from the latest annual
// report (Figure 3.8). ETFs and some stocks have none: the card says so instead.
import type { StockDetail } from '@papertrade/shared';
import { compactMoney, money } from '../../lib/format';
import { StatGrid } from './StatsCard';

export default function FundamentalsCard({ stock }: { stock: StockDetail }) {
  const f = stock.fundamentals;
  if (!f) {
    return (
      <section className="card panel">
        <h2>Fundamentals</h2>
        <p className="muted">
          {stock.type === 'etf'
            ? 'ETFs do not file annual reports, so there are no fundamentals to show.'
            : `No annual report is available for ${stock.symbol}.`}
        </p>
      </section>
    );
  }
  return (
    <section className="card panel">
      <h2>Fundamentals (FY {f.fiscalPeriodEnd.slice(0, 4)})</h2>
      <StatGrid
        items={[
          ['Revenue', compactMoney(f.revenue)],
          ['Net income', compactMoney(f.netIncome)],
          ['EPS (diluted)', money(f.epsDiluted)],
          ['Total assets', compactMoney(f.totalAssets)],
          ['Liabilities', compactMoney(f.totalLiabilities)],
          ['Equity', compactMoney(f.equity)],
        ]}
      />
    </section>
  );
}

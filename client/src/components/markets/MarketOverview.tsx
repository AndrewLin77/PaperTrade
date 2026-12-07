// MarketOverview — index cards, then sectors, top gainers/losers and most active (Figure 3.6, spec 2.7).
import type { MarketOverview as Overview } from '@wolfiehood/shared';
import IndexCard from './IndexCard';
import SectorTable from './SectorTable';
import MoverTable from './MoverTable';
import EmptyPricesNotice from './EmptyPricesNotice';

export default function MarketOverview({ overview }: { overview: Overview }) {
  if (!overview.asOf) return <EmptyPricesNotice />;
  return (
    <>
      <div className="index-cards">
        {overview.indexes.map((i) => <IndexCard key={i.key} index={i} />)}
      </div>
      <div className="overview-grid">
        <SectorTable sectors={overview.sectors} />
        <div className="overview-movers">
          <MoverTable title="Top gainers (S&P 500)" movers={overview.gainers} />
          <MoverTable title="Top losers (S&P 500)" movers={overview.losers} />
        </div>
        <MoverTable title="Most active" movers={overview.mostActive} />
      </div>
    </>
  );
}

// InvestorsScreen — the leaderboard (spec 2.29) with Find Investors (2.28): search, the six Investors
// Sorting Criteria and paging, all kept in the URL. A logged-in user sees their own place.
import { useEffect, useRef, useState } from 'react';
import {
  EMPTY_INVESTOR_QUERY,
  INVESTOR_SORTS,
  investorQueryString,
  readInvestorQuery,
  type InvestorSort,
} from '@wolfiehood/shared';
import { rankingApi } from '../api/rankingApi';
import { usePagedQuery } from '../hooks/usePagedQuery';
import { useSearchParamsState } from '../hooks/useSearchParamsState';
import { count, ordinal } from '../lib/format';
import InvestorSearchBar from '../components/investors/InvestorSearchBar';
import LeaderboardTable from '../components/investors/LeaderboardTable';
import Pager from '../components/common/Pager';
import SortSelect from '../components/common/SortSelect';

const readQuery = (p: URLSearchParams) => readInvestorQuery((n) => p.get(n));

export default function InvestorsScreen() {
  const [query, setQuery] = useSearchParamsState(readQuery, investorQueryString);
  const [draft, setDraft] = useState(query.q);
  const top = useRef<HTMLElement>(null);
  useEffect(() => setDraft(query.q), [query.q]); // Back/Forward shows that search in the box too

  const results = usePagedQuery(() => rankingApi.investors(query), [investorQueryString(query)]);
  const data = results.data;

  // A bookmarked page past the end jumps to the last page.
  useEffect(() => {
    if (data && data.rows.length === 0 && data.total > 0 && query.page > 1) {
      setQuery({ ...query, page: Math.ceil(data.total / data.pageSize) }, { replace: true });
    }
  }, [data, query, setQuery]);

  const search = () => setQuery({ ...query, q: draft.trim(), page: 1 });
  const clear = () => {
    setDraft('');
    setQuery({ ...EMPTY_INVESTOR_QUERY, sort: query.sort });
  };
  const sort = (s: InvestorSort) => setQuery({ ...query, sort: s, page: 1 });
  const goTo = (page: number) => {
    setQuery({ ...query, page });
    if (top.current && top.current.getBoundingClientRect().top < 0) top.current.scrollIntoView({ block: 'start' });
  };

  const viewer = data?.viewer;
  return (
    <div className="investors">
      <div className="page-head">
        <h1>Investors</h1>
        {data && (
          <span className="muted page-head-note" data-testid="viewer-rank">
            {viewer
              ? viewer.rank === null
                ? 'Your portfolio is private, so you are not ranked.'
                : `You are ${ordinal(viewer.rank)} of ${count(data.investors)} investors.`
              : `${count(data.investors)} investors, ranked by total return at the latest close.`}
          </span>
        )}
      </div>

      <section className="card panel" ref={top} aria-labelledby="leaderboard-title">
        <div className="panel-head">
          <h2 id="leaderboard-title">{query.q ? 'Find Investors' : 'Leaderboard'}</h2>
          <SortSelect value={query.sort} options={INVESTOR_SORTS} onChange={sort} />
        </div>
        <InvestorSearchBar draft={draft} onChange={setDraft} onSearch={search} onClear={clear} />
        {results.error && !data ? (
          <div className="form-error" role="alert">
            {results.error.message} <button type="button" className="link-button" onClick={results.reload}>Try again</button>
          </div>
        ) : !data ? (
          <p className="loading">Loading investors…</p>
        ) : (
          <div className={results.loading ? 'is-stale' : undefined} aria-busy={results.loading}>
            <LeaderboardTable rows={data.rows} viewerId={viewer?.id} searching={query.q !== ''} />
            <Pager page={data.page} pageSize={data.pageSize} total={data.total} onPage={goTo} busy={results.loading} />
          </div>
        )}
        <p className="card-note">
          Total return is equity at the latest close compared with the $100,000 every investor starts with. Investors who
          keep their portfolio private show &ldquo;Private&rdquo; and are ranked after everyone else.
        </p>
      </section>
    </div>
  );
}

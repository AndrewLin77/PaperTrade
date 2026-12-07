// FindStocks — criteria, sort, one page of results and the pager (spec 2.8, 2.9; Figures 3.6, 3.7).
// The applied criteria live in the URL; the server does all searching, sorting and paging.
import { useEffect, useRef, useState } from 'react';
import {
  EMPTY_STOCK_QUERY,
  STOCK_SORTS,
  readStockQuery,
  stockQueryString,
  validateStockQuery,
  type StockQuery,
  type StockSort,
} from '@wolfiehood/shared';
import { marketApi } from '../../api/marketApi';
import { usePagedQuery } from '../../hooks/usePagedQuery';
import { useSearchParamsState } from '../../hooks/useSearchParamsState';
import SortSelect from '../common/SortSelect';
import Pager from '../common/Pager';
import StockSearchBar from './StockSearchBar';
import StockTable from './StockTable';

const readQuery = (p: URLSearchParams) => readStockQuery((n) => p.get(n));

export default function FindStocks() {
  const [query, setQuery] = useSearchParamsState(readQuery, stockQueryString);
  const [draft, setDraft] = useState<StockQuery>(query);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [sectors, setSectors] = useState<string[]>([]);
  const top = useRef<HTMLElement>(null);

  // Back/Forward changes the URL: show those criteria in the form too.
  useEffect(() => {
    setDraft(query);
    setErrors({});
  }, [query]);

  useEffect(() => {
    marketApi.sectors().then(setSectors, () => setSectors([]));
  }, []);

  const results = usePagedQuery(() => marketApi.searchStocks(query), [stockQueryString(query)]);
  const data = results.data;

  // A bookmarked page past the end (e.g. after new filters) jumps to the last page.
  useEffect(() => {
    if (data && data.rows.length === 0 && data.total > 0 && query.page > 1) {
      setQuery({ ...query, page: Math.ceil(data.total / data.pageSize) }, { replace: true });
    }
  }, [data, query, setQuery]);

  const search = () => {
    const errs = validateStockQuery(draft);
    setErrors(errs);
    if (Object.keys(errs).length === 0) setQuery({ ...draft, page: 1 });
  };
  const clear = () => {
    setDraft(EMPTY_STOCK_QUERY);
    setErrors({});
    setQuery(EMPTY_STOCK_QUERY);
  };
  const sort = (s: StockSort) => setQuery({ ...query, sort: s, page: 1 });
  const goTo = (page: number) => {
    setQuery({ ...query, page });
    if (top.current && top.current.getBoundingClientRect().top < 0) top.current.scrollIntoView({ block: 'start' });
  };

  return (
    <section className="card panel find-stocks" ref={top} aria-labelledby="find-stocks-title">
      <div className="panel-head">
        <h2 id="find-stocks-title">Find Stocks</h2>
        <SortSelect value={query.sort} options={STOCK_SORTS} onChange={sort} />
      </div>
      <StockSearchBar
        draft={draft}
        sectors={sectors}
        errors={errors}
        onChange={setDraft}
        onSearch={search}
        onClear={clear}
      />
      {results.error && !data ? (
        <div className="form-error" role="alert">
          {results.error.message} <button type="button" className="link-button" onClick={results.reload}>Try again</button>
        </div>
      ) : !data ? (
        <p className="loading">Loading stocks…</p>
      ) : (
        <div className={results.loading ? 'is-stale' : undefined} aria-busy={results.loading}>
          {results.error && <div className="form-error" role="alert">{results.error.message}</div>}
          <StockTable rows={data.rows} />
          <Pager page={data.page} pageSize={data.pageSize} total={data.total} onPage={goTo} busy={results.loading} />
        </div>
      )}
    </section>
  );
}

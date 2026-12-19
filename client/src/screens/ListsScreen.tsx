// ListsScreen — Find Lists (spec 2.19, Figures 3.11, 3.12). With no criteria a logged-in user sees their
// own lists, drafts included ("My Recommendation Lists"); a guest sees every published list. Search,
// sort and page are kept in the URL, so Back, reload and bookmarks work.
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  EMPTY_LIST_QUERY,
  LIST_SORTS,
  cleanSymbol,
  hasListCriteria,
  listQueryString,
  readListQuery,
  type ListSort,
} from '@papertrade/shared';
import { listsApi } from '../api/listsApi';
import { usePagedQuery } from '../hooks/usePagedQuery';
import { useSearchParamsState } from '../hooks/useSearchParamsState';
import { useAuth } from '../state/AuthContext';
import ListSearchBar, { type ListSearchDraft } from '../components/lists/ListSearchBar';
import ListCardGrid from '../components/lists/ListCardGrid';
import CreateListButton from '../components/lists/CreateListButton';
import Pager from '../components/common/Pager';
import SortSelect from '../components/common/SortSelect';

const readQuery = (p: URLSearchParams) => readListQuery((n) => p.get(n));

export default function ListsScreen() {
  const { status } = useAuth();
  const [query, setQuery] = useSearchParamsState(readQuery, listQueryString);
  const [draft, setDraft] = useState<ListSearchDraft>({ name: query.name, owner: query.owner, symbol: query.symbol });
  const top = useRef<HTMLDivElement>(null);
  useEffect(() => setDraft({ name: query.name, owner: query.owner, symbol: query.symbol }), [query.name, query.owner, query.symbol]);

  // Who is looking changes what "no criteria" means, so a login or logout fetches again.
  const results = usePagedQuery(() => listsApi.find(query), [listQueryString(query), status]);
  const data = results.data;

  useEffect(() => {
    if (data && data.rows.length === 0 && data.total > 0 && query.page > 1) {
      setQuery({ ...query, page: Math.ceil(data.total / data.pageSize) }, { replace: true });
    }
  }, [data, query, setQuery]);

  const search = () => setQuery({ ...query, name: draft.name.trim(), owner: draft.owner.trim(), symbol: cleanSymbol(draft.symbol), page: 1 });
  const clear = () => {
    setDraft({ name: '', owner: '', symbol: '' });
    setQuery({ ...EMPTY_LIST_QUERY, sort: query.sort });
  };
  const sort = (s: ListSort) => setQuery({ ...query, sort: s, page: 1 });
  const goTo = (page: number) => {
    setQuery({ ...query, page });
    if (top.current && top.current.getBoundingClientRect().top < 0) top.current.scrollIntoView({ block: 'start' });
  };

  const user = status === 'user';
  const mine = user && !hasListCriteria(query);
  const empty = mine ? (
    <>You don&apos;t have any lists yet. Use <strong>Create List</strong>, or <strong>Add to List</strong> on any stock&apos;s page.</>
  ) : hasListCriteria(query) ? (
    'No lists match all of those criteria.'
  ) : (
    <>No one has published a list yet. <Link to="/login">Log in</Link> to create one.</>
  );

  return (
    <div className="lists" ref={top}>
      <div className="page-head">
        <h1>{mine ? 'My Recommendation Lists' : 'Recommendation Lists'}</h1>
        <div className="page-head-actions">
          <SortSelect value={query.sort} options={LIST_SORTS} onChange={sort} />
          {user && <CreateListButton />}
        </div>
      </div>
      <ListSearchBar draft={draft} onChange={setDraft} onSearch={search} onClear={clear} />
      {results.error && !data ? (
        <div className="form-error" role="alert">
          {results.error.message} <button type="button" className="link-button" onClick={results.reload}>Try again</button>
        </div>
      ) : !data ? (
        <p className="loading">Loading lists…</p>
      ) : (
        <div className={results.loading ? 'is-stale' : undefined} aria-busy={results.loading}>
          <ListCardGrid lists={data.rows} empty={empty} />
          <Pager page={data.page} pageSize={data.pageSize} total={data.total} onPage={goTo} busy={results.loading} />
        </div>
      )}
    </div>
  );
}

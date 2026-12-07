// usePagedQuery(fetcher, deps) — { data, loading, error, reload }. Re-fetches when deps change and
// ignores responses that arrive after a newer request was made (so a slow page 1 can never replace
// page 2). The previous data stays on screen while the next page loads, so tables don't flash.
import { useCallback, useEffect, useRef, useState, type DependencyList } from 'react';
import { ApiError } from '../api/ApiClient';

export interface QueryState<T> {
  data: T | null;
  loading: boolean;
  error: ApiError | null;
  reload(): void;
}

export function usePagedQuery<T>(fetcher: () => Promise<T>, deps: DependencyList): QueryState<T> {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<ApiError | null>(null);
  const [nonce, setNonce] = useState(0);
  const latest = useRef(0);

  useEffect(() => {
    const id = ++latest.current;
    setLoading(true);
    fetcher().then(
      (result) => {
        if (id !== latest.current) return;
        setData(result);
        setError(null);
        setLoading(false);
      },
      (err: unknown) => {
        if (id !== latest.current) return;
        setError(err instanceof ApiError ? err : new ApiError(0, 'UNKNOWN', 'Something went wrong.'));
        setLoading(false);
      },
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, nonce]);

  // Forget in-flight requests when the component goes away.
  useEffect(() => () => { latest.current = -1; }, []);

  const reload = useCallback(() => setNonce((n) => n + 1), []);
  return { data, loading, error, reload };
}

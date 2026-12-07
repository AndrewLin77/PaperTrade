// useSearchParamsState — keeps search/sort/page in the URL so Back/reload/bookmarks work (spec 2.6).
// `read` turns the query string into state (tolerating anything hand-typed); `write` turns state back
// into a query string ("?a=1" or "").
import { useCallback, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';

export function useSearchParamsState<T>(
  read: (params: URLSearchParams) => T,
  write: (value: T) => string,
): [T, (value: T, options?: { replace?: boolean }) => void] {
  const [params, setParams] = useSearchParams();
  const key = params.toString();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const value = useMemo(() => read(params), [key]);

  const set = useCallback(
    (next: T, options?: { replace?: boolean }) => {
      const qs = write(next);
      // Don't push a history entry that changes nothing (e.g. Search clicked twice).
      if (qs.replace(/^\?/, '') === new URLSearchParams(window.location.search).toString()) return;
      setParams(new URLSearchParams(qs), { replace: options?.replace });
    },
    [setParams, write],
  );
  return [value, set];
}

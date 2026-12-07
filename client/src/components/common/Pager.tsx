// Pager — "N results … Previous | Page x of y | Next" under a server-paged table (Figure 3.6).
import { count } from '../../lib/format';

interface Props {
  page: number;
  pageSize: number;
  total: number;
  onPage(page: number): void;
  /** Disables the buttons while the next page loads. */
  busy?: boolean;
}

export default function Pager({ page, pageSize, total, onPage, busy = false }: Props) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  return (
    <div className="pager">
      <span className="muted" aria-live="polite">{count(total)} {total === 1 ? 'result' : 'results'}</span>
      <div className="pager-buttons">
        <button type="button" className="btn btn-secondary" disabled={busy || page <= 1} onClick={() => onPage(page - 1)}>
          Previous
        </button>
        <span>Page {count(Math.min(page, pages))} of {count(pages)}</span>
        <button type="button" className="btn btn-secondary" disabled={busy || page >= pages} onClick={() => onPage(page + 1)}>
          Next
        </button>
      </div>
    </div>
  );
}

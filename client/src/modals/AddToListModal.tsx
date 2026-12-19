// AddToListModal — put this stock, with a rating, at the end of one of your drafts or a new one (spec 2.16).
// Drafts are listed most recently saved first. Published lists can't change, so they aren't offered.
import { useEffect, useId, useState, type FormEvent } from 'react';
import { RATINGS, RATING_LABEL, type DraftSummary, type Rating } from '@papertrade/shared';
import { listsApi } from '../api/listsApi';
import { ApiError } from '../api/ApiClient';
import { count, dateTime } from '../lib/format';
import { symbolSummary } from '../components/lists/ListCard';
import Modal from './Modal';

interface Props {
  symbol: string;
  onClose(): void;
  onAdded(listId: number): void;
}

const NEW = 'new';

export default function AddToListModal({ symbol, onClose, onAdded }: Props) {
  const ratingId = useId();
  const [drafts, setDrafts] = useState<DraftSummary[] | null>(null);
  const [target, setTarget] = useState<string>(NEW);
  const [rating, setRating] = useState<Rating>('HOLD');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    listsApi.drafts().then(
      (d) => { setDrafts(d); if (d.length > 0) setTarget(String(d[0].id)); },
      (e: ApiError) => { setDrafts([]); setError(e.message); }, // a new draft still works
    );
  }, []);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const { listId } = await listsApi.addItem({ listId: target === NEW ? null : Number(target), symbol, rating });
      onAdded(listId);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Something went wrong.');
      setBusy(false);
    }
  };

  return (
    <Modal title={`Add ${symbol} to a List`} onClose={onClose} busy={busy} width={520}>
      <form onSubmit={submit} noValidate>
        <fieldset className="draft-choices" disabled={busy}>
          <legend>Add it to</legend>
          {drafts === null && !error && <p className="muted">Loading your drafts…</p>}
          {drafts?.map((d, i) => (
            <label key={d.id} className="draft-choice">
              <input
                type="radio"
                name="draft"
                value={d.id}
                checked={target === String(d.id)}
                onChange={(e) => setTarget(e.target.value)}
                data-autofocus={i === 0 ? true : undefined}
              />
              <span>
                <strong>{d.name || 'Draft'}</strong> <span className="muted">· saved {dateTime(d.updatedAt)}</span>
                <span className="muted draft-choice-detail">
                  {d.itemCount === 1 ? '1 stock' : `${count(d.itemCount)} stocks`}{d.itemCount > 0 && `: ${symbolSummary(d.symbols, d.itemCount)}`}
                </span>
              </span>
            </label>
          ))}
          <label className="draft-choice">
            <input type="radio" name="draft" value={NEW} checked={target === NEW} onChange={(e) => setTarget(e.target.value)} />
            <span><strong>A new draft</strong></span>
          </label>
        </fieldset>
        <div className="field">
          <label htmlFor={ratingId}>Rating</label>
          <select id={ratingId} className="input" value={rating} onChange={(e) => setRating(e.target.value as Rating)} disabled={busy}>
            {RATINGS.map((r) => <option key={r} value={r}>{RATING_LABEL[r]}</option>)}
          </select>
        </div>
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="form-actions-end">
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={busy}>Cancel</button>
          <button type="submit" className="btn btn-primary" disabled={busy || drafts === null}>{busy ? 'Adding…' : 'Add to List'}</button>
        </div>
      </form>
    </Modal>
  );
}

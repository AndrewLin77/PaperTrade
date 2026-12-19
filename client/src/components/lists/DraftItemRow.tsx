// DraftItemRow — one stock in the Edit List Modal: rating, target, note, and ↑ ↓ ✕ (Figure 3.14).
import { RATINGS, RATING_LABEL, type Rating } from '@papertrade/shared';
import type { DraftRow, RowField } from '../../editList/ListDraftModel';

interface Props {
  row: DraftRow;
  index: number;
  last: number;
  errors: Partial<Record<'rating' | 'targetPrice' | 'note', string>>;
  onChange(field: RowField, value: string): void;
  onBlur(): void;
  onMove(by: -1 | 1): void;
  onRemove(): void;
}

export default function DraftItemRow({ row, index, last, errors, onChange, onBlur, onMove, onRemove }: Props) {
  const messages = [errors.rating, errors.targetPrice, errors.note].filter(Boolean);
  const errId = `draft-row-${row.securityId}-error`;
  return (
    <li className="draft-row">
      <div className="draft-row-fields">
        <span className="draft-row-symbol" title={row.name}>{row.symbol}</span>
        <select
          className={`input${errors.rating ? ' input-invalid' : ''}`}
          aria-label={`${row.symbol} rating`}
          value={row.rating}
          onChange={(e) => onChange('rating', e.target.value as Rating)}
        >
          {RATINGS.map((r) => <option key={r} value={r}>{RATING_LABEL[r]}</option>)}
        </select>
        <input
          className={`input draft-row-target${errors.targetPrice ? ' input-invalid' : ''}`}
          aria-label={`${row.symbol} target price`}
          inputMode="decimal"
          placeholder="Target $"
          value={row.targetText}
          onChange={(e) => onChange('targetText', e.target.value)}
          onBlur={onBlur}
          aria-invalid={errors.targetPrice ? true : undefined}
          aria-describedby={messages.length ? errId : undefined}
        />
        <input
          className={`input draft-row-note${errors.note ? ' input-invalid' : ''}`}
          aria-label={`${row.symbol} note`}
          placeholder="Why?"
          value={row.note}
          onChange={(e) => onChange('note', e.target.value)}
          onBlur={onBlur}
          aria-invalid={errors.note ? true : undefined}
          aria-describedby={messages.length ? errId : undefined}
        />
        <button type="button" className="btn btn-secondary icon-btn" aria-label={`Move ${row.symbol} up`} disabled={index === 0} onClick={() => onMove(-1)}>↑</button>
        <button type="button" className="btn btn-secondary icon-btn" aria-label={`Move ${row.symbol} down`} disabled={index === last} onClick={() => onMove(1)}>↓</button>
        <button type="button" className="btn btn-secondary icon-btn" aria-label={`Remove ${row.symbol}`} onClick={onRemove}>✕</button>
      </div>
      {messages.length > 0 && <p id={errId} className="field-error" role="alert">{messages.join(' ')}</p>}
    </li>
  );
}

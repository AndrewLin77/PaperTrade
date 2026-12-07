// StockSearchBar — symbol or name, index, sector, type, min and max price, Search and Clear (spec 2.8).
// It edits a draft; nothing is searched until ENTER in a text field or the Search button.
import type { FormEvent } from 'react';
import { INDEXES, SECURITY_TYPES, type IndexKey, type SecurityType, type StockQuery } from '@wolfiehood/shared';

interface Props {
  draft: StockQuery;
  sectors: string[];
  errors: Record<string, string>;
  onChange(draft: StockQuery): void;
  onSearch(): void;
  onClear(): void;
}

export default function StockSearchBar({ draft, sectors, errors, onChange, onSearch, onClear }: Props) {
  const set = <K extends keyof StockQuery>(key: K, value: StockQuery[K]) => onChange({ ...draft, [key]: value });
  const submit = (e: FormEvent) => {
    e.preventDefault(); // ENTER in any text field submits the form
    onSearch();
  };
  const messages = [errors.min, errors.max].filter(Boolean);

  return (
    <form className="stock-search" role="search" aria-label="Find stocks" onSubmit={submit} noValidate>
      <div className="stock-search-row">
        <input
          className="input stock-search-q"
          type="text"
          placeholder="Symbol or name"
          aria-label="Symbol or name"
          maxLength={100}
          value={draft.q}
          onChange={(e) => set('q', e.target.value)}
        />
        <select className="input" aria-label="Index" value={draft.index} onChange={(e) => set('index', e.target.value as IndexKey | '')}>
          <option value="">All indexes</option>
          {INDEXES.map((i) => <option key={i.key} value={i.key}>{i.label}</option>)}
        </select>
        <select className="input stock-search-sector" aria-label="Sector" value={draft.sector} onChange={(e) => set('sector', e.target.value)}>
          <option value="">All sectors</option>
          {/* Keep a sector from the URL selectable even before the list arrives. */}
          {draft.sector && !sectors.includes(draft.sector) && <option value={draft.sector}>{draft.sector}</option>}
          {sectors.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
        <select className="input" aria-label="Type" value={draft.type} onChange={(e) => set('type', e.target.value as SecurityType | '')}>
          <option value="">Stocks and ETFs</option>
          {SECURITY_TYPES.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}
        </select>
        <input
          className={`input stock-search-price${errors.min ? ' input-invalid' : ''}`}
          type="text"
          inputMode="decimal"
          placeholder="Min $"
          aria-label="Minimum price"
          aria-invalid={errors.min ? true : undefined}
          value={draft.min}
          onChange={(e) => set('min', e.target.value.trim())}
        />
        <input
          className={`input stock-search-price${errors.max ? ' input-invalid' : ''}`}
          type="text"
          inputMode="decimal"
          placeholder="Max $"
          aria-label="Maximum price"
          aria-invalid={errors.max ? true : undefined}
          value={draft.max}
          onChange={(e) => set('max', e.target.value.trim())}
        />
        <button type="submit" className="btn btn-primary">Search</button>
        <button type="button" className="btn btn-secondary" onClick={onClear}>Clear</button>
      </div>
      {messages.length > 0 && <p className="field-error" role="alert">{messages.join(' ')}</p>}
    </form>
  );
}

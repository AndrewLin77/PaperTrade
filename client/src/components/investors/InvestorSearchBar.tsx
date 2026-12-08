// InvestorSearchBar — text from a user name, Search and Clear (spec 2.28). Nothing is searched until
// ENTER or the Search button.
import type { FormEvent } from 'react';
import { INVESTOR_QUERY_MAX } from '@wolfiehood/shared';

interface Props {
  draft: string;
  onChange(draft: string): void;
  onSearch(): void;
  onClear(): void;
}

export default function InvestorSearchBar({ draft, onChange, onSearch, onClear }: Props) {
  const submit = (e: FormEvent) => {
    e.preventDefault();
    onSearch();
  };
  return (
    <form className="investor-search" role="search" aria-label="Find investors" onSubmit={submit}>
      <input
        className="input investor-search-q"
        type="text"
        placeholder="User name"
        aria-label="User name"
        maxLength={INVESTOR_QUERY_MAX}
        value={draft}
        onChange={(e) => onChange(e.target.value)}
      />
      <button type="submit" className="btn btn-primary">Search</button>
      <button type="button" className="btn btn-secondary" onClick={onClear}>Clear</button>
    </form>
  );
}

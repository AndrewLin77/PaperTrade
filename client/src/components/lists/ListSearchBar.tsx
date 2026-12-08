// ListSearchBar — list name, owner's user name, a symbol the list contains, Search and Clear (spec 2.19).
// Nothing is searched until ENTER or the Search button; lists must meet every criterion given.
import type { FormEvent } from 'react';
import { LIMITS } from '@wolfiehood/shared';

export interface ListSearchDraft {
  name: string;
  owner: string;
  symbol: string;
}

interface Props {
  draft: ListSearchDraft;
  onChange(draft: ListSearchDraft): void;
  onSearch(): void;
  onClear(): void;
}

export default function ListSearchBar({ draft, onChange, onSearch, onClear }: Props) {
  const submit = (e: FormEvent) => {
    e.preventDefault();
    onSearch();
  };
  return (
    <form className="card list-search" role="search" aria-label="Find lists" onSubmit={submit}>
      <input
        className="input"
        type="text"
        placeholder="List name"
        aria-label="List name"
        maxLength={LIMITS.listNameMax}
        value={draft.name}
        onChange={(e) => onChange({ ...draft, name: e.target.value })}
      />
      <input
        className="input"
        type="text"
        placeholder="Owner's user name"
        aria-label="Owner's user name"
        maxLength={LIMITS.usernameMax}
        value={draft.owner}
        onChange={(e) => onChange({ ...draft, owner: e.target.value })}
      />
      <input
        className="input"
        type="text"
        placeholder="Contains symbol"
        aria-label="Contains symbol"
        maxLength={12}
        autoCapitalize="characters"
        value={draft.symbol}
        onChange={(e) => onChange({ ...draft, symbol: e.target.value })}
      />
      <button type="submit" className="btn btn-primary">Search</button>
      <button type="button" className="btn btn-secondary" onClick={onClear}>Clear</button>
    </form>
  );
}

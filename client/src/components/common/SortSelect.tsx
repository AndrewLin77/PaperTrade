// SortSelect — "Sort [criterion ▾]"; one criterion at a time (spec 2.9, 2.21, 2.31).
import { useId } from 'react';

interface Props<K extends string> {
  value: K;
  options: readonly { key: K; label: string }[];
  onChange(value: K): void;
}

export default function SortSelect<K extends string>({ value, options, onChange }: Props<K>) {
  const id = useId();
  return (
    <div className="sort-select">
      <label htmlFor={id}>Sort</label>
      <select id={id} value={value} onChange={(e) => onChange(e.target.value as K)}>
        {options.map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}
      </select>
    </div>
  );
}

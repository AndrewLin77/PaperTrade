// StockPicker — "Add a stock": type a symbol or name, choose from the matches (Figure 3.14).
// Stocks already in the list are shown but can't be chosen again. Arrow keys move, ENTER chooses.
import { useEffect, useId, useState, type KeyboardEvent } from 'react';
import { EMPTY_STOCK_QUERY, type StockRow } from '@papertrade/shared';
import { marketApi } from '../../api/marketApi';

interface Props {
  has(securityId: number): boolean;
  onPick(stock: StockRow): void;
}

const MATCHES = 8;

export default function StockPicker({ has, onPick }: Props) {
  const id = useId();
  const [text, setText] = useState('');
  const [rows, setRows] = useState<StockRow[]>([]);
  const [active, setActive] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const q = text.trim();

  useEffect(() => {
    if (!q) { setRows([]); return; }
    let live = true;
    const t = setTimeout(() => {
      marketApi.searchStocks({ ...EMPTY_STOCK_QUERY, q }).then(
        (p) => { if (live) { setRows(p.rows.slice(0, MATCHES)); setActive(0); setError(null); } },
        () => { if (live) setError('Could not search stocks. Try again.'); },
      );
    }, 200);
    return () => { live = false; clearTimeout(t); };
  }, [q]);

  const pick = (r: StockRow) => {
    if (has(r.id)) return;
    onPick(r);
    setText('');
    setRows([]);
  };

  const onKey = (e: KeyboardEvent) => {
    if (rows.length === 0) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => (a + 1) % rows.length); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => (a - 1 + rows.length) % rows.length); }
    else if (e.key === 'Enter') { e.preventDefault(); pick(rows[active]); }
    else if (e.key === 'Escape' && text) { e.stopPropagation(); e.nativeEvent.stopImmediatePropagation(); setText(''); }
  };

  const open = q !== '' && (rows.length > 0 || error !== null);
  return (
    <div className="field stock-picker">
      <label htmlFor={id}>Add a stock</label>
      <input
        id={id}
        className="input"
        type="text"
        role="combobox"
        aria-expanded={open}
        aria-controls={`${id}-list`}
        aria-activedescendant={open && rows[active] ? `${id}-${active}` : undefined}
        autoComplete="off"
        placeholder="Search by symbol or name"
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={onKey}
      />
      {open && (
        <ul className="stock-picker-list" role="listbox" id={`${id}-list`}>
          {error && <li className="field-error">{error}</li>}
          {rows.map((r, i) => {
            const taken = has(r.id);
            return (
              <li
                key={r.id}
                id={`${id}-${i}`}
                role="option"
                aria-selected={i === active}
                aria-disabled={taken}
                className={`${i === active ? 'active' : ''}${taken ? ' taken' : ''}`}
                onMouseDown={(e) => { e.preventDefault(); pick(r); }}
                onMouseEnter={() => setActive(i)}
              >
                <strong>{r.symbol}</strong> <span className="muted">{r.name}</span>
                {taken && <span className="tag">in list</span>}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

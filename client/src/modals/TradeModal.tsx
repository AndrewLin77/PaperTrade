// TradeModal — Buy or Sell a whole number of shares at the latest close (Figure 3.9, spec 2.11).
// The estimate and early warnings come from TradeEstimator; the server re-checks and has the final word.
import { useEffect, useId, useMemo, useState, type FormEvent } from 'react';
import type { OrderResult, Side, TradeAccount } from '@papertrade/shared';
import { portfolioApi } from '../api/portfolioApi';
import { ApiError } from '../api/ApiClient';
import { TradeEstimator } from '../lib/TradeEstimator';
import { money } from '../lib/format';
import Modal from './Modal';

interface Props {
  symbol: string;
  name: string;
  /** Latest close, for the estimate. */
  price: number;
  initialSide?: Side;
  onClose(): void;
  onFilled(result: OrderResult): void;
}

export function describeFill(r: OrderResult): string {
  const t = r.trade;
  const n = `${t.shares.toLocaleString('en-US')} share${t.shares === 1 ? '' : 's'} of ${t.symbol}`;
  return t.side === 'buy' ? `Bought ${n} for ${money(t.total)}.` : `Sold ${n} for ${money(t.total)}.`;
}

export default function TradeModal({ symbol, name, price, initialSide = 'buy', onClose, onFilled }: Props) {
  const sharesId = useId();
  const [side, setSide] = useState<Side>(initialSide);
  const [shares, setShares] = useState('');
  const [account, setAccount] = useState<TradeAccount | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    portfolioApi.account(symbol).then(setAccount, (e: ApiError) => setLoadError(e.message));
  }, [symbol]);

  const estimator = useMemo(() => account && new TradeEstimator(account.cash, account.position), [account]);
  const est = estimator?.estimate(side, shares, price) ?? { shares: null, total: null, error: null };
  const error = serverError ?? est.error;
  const canSubmit = !!estimator && est.shares !== null && !est.error && !busy;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!canSubmit || est.shares === null) return;
    setBusy(true);
    try {
      const result = await portfolioApi.placeOrder({ symbol, side, shares: est.shares });
      onFilled(result);
    } catch (err) {
      // Refused (e.g. cash spent in another tab): explain in the modal; nothing changed.
      setServerError(err instanceof ApiError ? (err.fields.shares ?? err.message) : 'Something went wrong.');
      portfolioApi.account(symbol).then(setAccount, () => {});
      setBusy(false);
    }
  };

  const change = (next: () => void) => { setServerError(null); next(); };

  return (
    <Modal title={`Trade ${symbol}`} onClose={onClose} busy={busy}>
      <form className="trade-form" onSubmit={submit} noValidate>
        <p className="trade-quote">{name}: latest close <strong>{money(price)}</strong></p>
        <div className="segmented" role="radiogroup" aria-label="Buy or sell">
          {(['buy', 'sell'] as const).map((s) => (
            <button
              key={s}
              type="button"
              role="radio"
              aria-checked={side === s}
              className={side === s ? 'selected' : undefined}
              onClick={() => change(() => setSide(s))}
            >
              {s === 'buy' ? 'Buy' : 'Sell'}
            </button>
          ))}
        </div>
        {estimator && <p className="trade-holding muted">{estimator.describe(side)}</p>}
        <div className={`field${error ? ' field-invalid' : ''}`}>
          <label htmlFor={sharesId}>Shares</label>
          <input
            id={sharesId}
            data-autofocus
            inputMode="numeric"
            autoComplete="off"
            value={shares}
            onChange={(e) => change(() => setShares(e.target.value))}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? `${sharesId}-error` : undefined}
          />
          {error && <p id={`${sharesId}-error`} className="field-error" role="alert">{error}</p>}
        </div>
        {loadError && <p className="form-error" role="alert">{loadError}</p>}
        <p className="trade-estimate">
          The trade fills now at the latest close. Estimated total: <strong>{est.total === null ? '-' : money(est.total)}</strong>
        </p>
        <div className="form-actions-end">
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={busy}>Cancel</button>
          <button type="submit" className="btn btn-primary" disabled={!canSubmit}>{busy ? 'Placing…' : 'Place Order'}</button>
        </div>
      </form>
    </Modal>
  );
}

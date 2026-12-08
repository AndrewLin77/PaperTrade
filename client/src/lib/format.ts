// format — money, signed percents, compact numbers (7.1M, $1.73T) and dates, as the figures show them.
// Every formatter takes null/undefined/NaN and returns DASH, so a screen never shows "NaN" (spec 2.10).

export const DASH = '-';
const MINUS = '−'; // the figures use a true minus sign: −1.85%

const ok = (n: number | null | undefined): n is number => typeof n === 'number' && Number.isFinite(n);

const money2 = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** 1234.5 → "$1,234.50" */
export function money(n: number | null | undefined): string {
  if (!ok(n)) return DASH;
  return (n < 0 ? MINUS : '') + '$' + money2.format(Math.abs(n));
}

/** A fraction as a signed percent: 0.0014 → "+0.14%", −0.0185 → "−1.85%". */
export function signedPct(frac: number | null | undefined): string {
  if (!ok(frac)) return DASH;
  const pct = Math.round(frac * 10000) / 100; // round first so −0.001% shows as 0.00%, not −0.00%
  if (pct === 0) return '0.00%';
  return (pct > 0 ? '+' : MINUS) + Math.abs(pct).toFixed(2) + '%';
}

/** 'up' | 'down' | '' — the class that colours a change green or red. */
export function tone(n: number | null | undefined): 'up' | 'down' | '' {
  if (!ok(n)) return '';
  const r = Math.round(n * 10000);
  return r > 0 ? 'up' : r < 0 ? 'down' : '';
}

const UNITS: [number, string][] = [[1e12, 'T'], [1e9, 'B'], [1e6, 'M'], [1e3, 'K']];

/** 7_100_000 → "7.1M", 594_700 → "594.7K", 16_000_000 → "16M". `digits` = most decimals kept. */
export function compact(n: number | null | undefined, digits = 1): string {
  if (!ok(n)) return DASH;
  const abs = Math.abs(n);
  const sign = n < 0 ? MINUS : '';
  // Smallest unit first, so a value that rounds up to 1000 (999.96K) moves on to the next (1M).
  for (let i = UNITS.length - 1; i >= 0; i--) {
    const [size, unit] = UNITS[i];
    const bigger = UNITS[i - 1];
    if (abs < size || (bigger && abs >= bigger[0])) continue;
    const v = Number((abs / size).toFixed(digits));
    if (v >= 1000 && bigger) return sign + String(Number((abs / bigger[0]).toFixed(digits))) + bigger[1];
    return sign + String(v) + unit;
  }
  const r = Math.round(abs);
  return r >= 1000 ? sign + '1K' : sign + String(r);
}

/** Large dollar amounts: 1.73e12 → "$1.73T", −2.1e9 → "−$2.1B". */
export function compactMoney(n: number | null | undefined): string {
  if (!ok(n)) return DASH;
  const c = compact(Math.abs(n), 2);
  return (n < 0 ? MINUS : '') + '$' + c;
}

/** 15.83 → "15.8" */
export function ratio(n: number | null | undefined): string {
  return ok(n) ? n.toFixed(1) : DASH;
}

/** An integer with separators: 5081 → "5,081". */
export function count(n: number | null | undefined): string {
  return ok(n) ? n.toLocaleString('en-US') : DASH;
}

const dateFmt = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });

/** "2026-10-30" (a calendar date, not a moment) → "Oct 30, 2026". */
export function date(iso: string | null | undefined): string {
  if (!iso) return DASH;
  const d = new Date(iso.length === 10 ? `${iso}T00:00:00Z` : iso);
  return Number.isNaN(d.getTime()) ? DASH : dateFmt.format(d);
}

/** 1 → "1st", 22 → "22nd", 113 → "113th". */
export function ordinal(n: number): string {
  const tens = n % 100;
  const suffix = tens >= 11 && tens <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' } as Record<number, string>)[n % 10] ?? 'th';
  return `${count(n)}${suffix}`;
}

const dateTimeFmt = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });

/** A moment, in the viewer's time zone: "Dec 7, 2026, 10:42 PM". */
export function dateTime(iso: string | null | undefined): string {
  if (!iso) return DASH;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? DASH : dateTimeFmt.format(d);
}

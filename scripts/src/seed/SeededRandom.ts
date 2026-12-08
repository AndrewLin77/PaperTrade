// SeededRandom — mulberry32: next, int, pick, zipf, fork (spec 2.35: the same seed always gives the same data).
// Never use Math.random() in the generator: every random choice must come from one of these.

/** FNV-1a, so fork labels turn into well-spread 32-bit seeds. */
function hash32(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Picks an index with probability proportional to its weight (binary search over running totals). */
export class WeightedPicker {
  private readonly cumulative: Float64Array;

  constructor(weights: readonly number[]) {
    if (weights.length === 0) throw new Error('WeightedPicker needs at least one weight.');
    this.cumulative = new Float64Array(weights.length);
    let sum = 0;
    weights.forEach((w, i) => {
      sum += Math.max(0, w);
      this.cumulative[i] = sum;
    });
    if (!(sum > 0)) throw new Error('WeightedPicker needs a positive weight.');
  }

  get size(): number {
    return this.cumulative.length;
  }

  pick(rng: SeededRandom): number {
    const x = rng.next() * this.cumulative[this.cumulative.length - 1];
    let lo = 0;
    let hi = this.cumulative.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (this.cumulative[mid] > x) hi = mid;
      else lo = mid + 1;
    }
    return lo;
  }
}

export class SeededRandom {
  private state: number;
  private static readonly zipfTables = new Map<string, WeightedPicker>();

  constructor(readonly seed: number) {
    this.state = seed >>> 0;
  }

  /** Uniform in [0, 1). */
  next(): number {
    let t = (this.state = (this.state + 0x6d2b79f5) >>> 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /** Whole number in [lo, hi], both included. */
  int(lo: number, hi: number): number {
    return lo + Math.floor(this.next() * (hi - lo + 1));
  }

  /** Uniform in [lo, hi). */
  between(lo: number, hi: number): number {
    return lo + this.next() * (hi - lo);
  }

  chance(p: number): boolean {
    return this.next() < p;
  }

  pick<T>(items: readonly T[]): T {
    if (items.length === 0) throw new Error('Cannot pick from an empty list.');
    return items[Math.floor(this.next() * items.length)];
  }

  /** A shuffled copy (Fisher–Yates). */
  shuffle<T>(items: readonly T[]): T[] {
    const out = [...items];
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(this.next() * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  }

  /** Standard normal (Box–Muller). */
  normal(): number {
    const u = 1 - this.next(); // (0, 1], so log(u) is finite
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * this.next());
  }

  /**
   * Index in [0, n) with probability ∝ 1 / (k + 1)^s: index 0 is the most popular, and a few items get
   * most of the attention. This is what makes sorting, the leaderboard and Trending meaningful.
   */
  zipf(n: number, s = 1): number {
    const key = `${n}:${s}`;
    let table = SeededRandom.zipfTables.get(key);
    if (!table) {
      table = new WeightedPicker(Array.from({ length: n }, (_, k) => 1 / (k + 1) ** s));
      SeededRandom.zipfTables.set(key, table);
    }
    return table.pick(this);
  }

  /**
   * An independent generator for one part of the work. Forks keep each part's choices stable when
   * another part changes how many numbers it draws.
   */
  fork(label: string): SeededRandom {
    return new SeededRandom(hash32(`${this.seed}:${label}`));
  }
}

/**
 * Splits `total` into whole counts proportional to `weights`, each at least its minimum, summing exactly
 * to `total` (largest-remainder method; ties go to the lower index, so the result is deterministic).
 */
export function allocate(total: number, weights: readonly number[], mins: readonly number[] | number = 0): number[] {
  const min = (i: number) => (typeof mins === 'number' ? mins : mins[i] ?? 0);
  const floor = weights.map((_, i) => min(i));
  const reserved = floor.reduce((a, b) => a + b, 0);
  if (reserved > total) throw new Error(`Cannot allocate ${total}: the minimums already need ${reserved}.`);

  const rest = total - reserved;
  const sum = weights.reduce((a, b) => a + b, 0);
  const exact = weights.map((w) => (rest * w) / sum);
  const counts = exact.map((x, i) => floor[i] + Math.floor(x));
  let left = total - counts.reduce((a, b) => a + b, 0);
  const order = exact
    .map((x, i) => ({ i, frac: x - Math.floor(x) }))
    .sort((a, b) => b.frac - a.frac || a.i - b.i);
  for (let k = 0; left > 0; k++, left--) counts[order[k % order.length].i]++;
  return counts;
}

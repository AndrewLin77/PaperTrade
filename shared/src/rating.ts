// Rating enum and its Trending score weights (spec 2.22). The database stores the score (SMALLINT −2..2).
export const RATINGS = ['STRONG_BUY', 'BUY', 'HOLD', 'SELL', 'STRONG_SELL'] as const;
export type Rating = (typeof RATINGS)[number];

export const RATING_SCORE: Record<Rating, number> = {
  STRONG_BUY: 2,
  BUY: 1,
  HOLD: 0,
  SELL: -1,
  STRONG_SELL: -2,
};

export const RATING_LABEL: Record<Rating, string> = {
  STRONG_BUY: 'Strong Buy',
  BUY: 'Buy',
  HOLD: 'Hold',
  SELL: 'Sell',
  STRONG_SELL: 'Strong Sell',
};

export function isRating(x: unknown): x is Rating {
  return typeof x === 'string' && (RATINGS as readonly string[]).includes(x);
}

/** Database score (−2..2) → Rating. Throws on anything else, since that would be a data bug. */
export function ratingFromScore(score: number): Rating {
  const r = RATINGS.find((k) => RATING_SCORE[k] === score);
  if (!r) throw new Error(`Invalid rating score: ${score}`);
  return r;
}

/** Bullish = Buy or Strong Buy; bearish = Sell or Strong Sell (Trending columns). */
export const isBullish = (r: Rating): boolean => RATING_SCORE[r] > 0;
export const isBearish = (r: Rating): boolean => RATING_SCORE[r] < 0;

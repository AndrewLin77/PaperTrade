// Invented names and text for the sample community. Built from fragments so 20,000 comments don't repeat.
import type { SeededRandom } from './SeededRandom';

export const FIRST_NAMES = [
  'Aaliyah', 'Aaron', 'Abigail', 'Adrian', 'Aisha', 'Alex', 'Alicia', 'Amir', 'Ana', 'Andre', 'Angela', 'Arjun',
  'Ava', 'Ben', 'Bianca', 'Brandon', 'Bree', 'Caleb', 'Camila', 'Carlos', 'Chen', 'Chloe', 'Chris', 'Dana',
  'Daniel', 'Darius', 'Deepa', 'Diego', 'Elena', 'Eli', 'Emeka', 'Emily', 'Ethan', 'Fatima', 'Felix', 'Gabriel',
  'Grace', 'Hana', 'Hector', 'Ian', 'Imani', 'Isaac', 'Isabel', 'Jamal', 'James', 'Jasmine', 'Jin', 'Jordan',
  'Julia', 'Kai', 'Keisha', 'Kenji', 'Kevin', 'Laila', 'Leo', 'Lina', 'Lucas', 'Maya', 'Mei', 'Miguel', 'Mina',
  'Nadia', 'Nathan', 'Nia', 'Noah', 'Olivia', 'Omar', 'Priya', 'Quinn', 'Rafael', 'Rahul', 'Rosa', 'Ryan',
  'Sam', 'Sara', 'Sofia', 'Tariq', 'Tessa', 'Theo', 'Uma', 'Victor', 'Wei', 'Yara', 'Yusuf', 'Zoe',
];

export const LAST_NAMES = [
  'Adams', 'Ahmed', 'Alvarez', 'Bailey', 'Banerjee', 'Brooks', 'Campbell', 'Chen', 'Cohen', 'Cruz', 'Davis',
  'Diaz', 'Edwards', 'Evans', 'Fischer', 'Flores', 'Garcia', 'Gupta', 'Hall', 'Hernandez', 'Hughes', 'Ibrahim',
  'Ito', 'Jackson', 'Johnson', 'Kim', 'Kowalski', 'Kumar', 'Lee', 'Lopez', 'Martin', 'Mendez', 'Morales',
  'Murphy', 'Nguyen', 'Novak', 'Okafor', 'Olsen', 'Ortiz', 'Patel', 'Perez', 'Price', 'Quinn', 'Ramirez',
  'Reyes', 'Rivera', 'Robinson', 'Rossi', 'Sato', 'Schmidt', 'Shah', 'Silva', 'Singh', 'Smith', 'Sullivan',
  'Tanaka', 'Taylor', 'Torres', 'Tran', 'Turner', 'Walker', 'Wang', 'Washington', 'Weber', 'Williams',
  'Wilson', 'Wong', 'Wright', 'Yamamoto', 'Young', 'Zhang',
];

const HANDLE_SUFFIX = ['Invests', 'Trades', 'Capital', 'OnStocks', 'Long', 'Value', 'Growth', 'Dividends'];

/** A display name in one of a few styles, e.g. "Maya Patel", "maya.patel", "MayaInvests". */
export function username(rng: SeededRandom, first: string, last: string): string {
  const style = rng.next();
  if (style < 0.6) return `${first} ${last}`;
  if (style < 0.75) return `${first} ${last[0]}.`;
  if (style < 0.88) return `${first.toLowerCase()}.${last.toLowerCase()}`;
  return `${first}${rng.pick(HANDLE_SUFFIX)}`;
}

/** Rating score (−2..2) → how someone talks about it. */
const MOOD: Record<number, string[]> = {
  2: ['love', 'am very bullish on', 'keep adding to', 'can’t get enough of', 'am all in on'],
  1: ['like', 'am cautiously bullish on', 'see upside in', 'am warming up to', 'would buy more of'],
  0: ['am on the fence about', 'am holding', 'want more data on', 'am neutral on', 'am watching'],
  [-1]: ['am trimming', 'am skeptical of', 'see downside in', 'would not chase', 'am cooling on'],
  [-2]: ['am getting out of', 'am very bearish on', 'would avoid', 'think the top is in for', 'am done with'],
};

const REASONS = [
  'the last earnings call', 'the margins', 'the valuation', 'the guidance', 'the balance sheet',
  'the dividend', 'how much cash it throws off', 'the competition', 'the recent run', 'the chart',
  'management', 'the buyback', 'the debt load', 'where rates are heading', 'the new product cycle',
  'demand next year', 'the pullback', 'the sector rotation', 'the analyst day', 'the free cash flow',
];

const OPENERS = ['Honestly,', 'Long term,', 'For me,', 'Right now', 'After this week,', 'Not advice, but', 'Hot take:', ''];

const CLOSERS = [
  'Curious what others think.', 'Happy to be proven wrong.', 'Watching the next report closely.',
  'Position sized accordingly.', 'Patience pays here.', 'Not selling anytime soon.', 'Could go either way.',
  '', '', '',
];

const LIST_TOPICS = [
  'Long-term holds', 'My core portfolio', 'Dividend ideas', 'Growth picks', 'Contrarian bets', 'What I’m watching',
  'Quality at a fair price', 'AI and chips', 'Defensive names', 'Turnaround stories', 'Cash machines',
  'Picks for the next year', 'Updated ratings', 'Earnings season update', 'Value plays', 'Steady compounders',
];

const LIST_BODIES = [
  'Ratings reflect where I’d put new money today.', 'Mostly companies I already own.',
  'Revisiting my earlier calls after the latest numbers.', 'Targets are twelve-month guesses.',
  'A mix of steady names and a couple of riskier ones.', 'I rebalance this every few weeks.',
  'Built around free cash flow and reasonable valuations.', 'Some changes from my last list.',
  'Feedback welcome, especially on the sells.', 'Simple ideas, held for a long time.',
];

const LIST_NAMES = [
  'Dividend Champions', 'Contrarian Calls', 'Income Builders', 'Safe Havens', 'AI Winners', 'Momentum Plays',
  'Turnaround Stories', 'Small Cap Gems', 'Value Picks', 'Long Term Holds', 'Stocks to Avoid', 'Consumer Staples',
  'Recession Proof', 'Bank Bets', 'Tech Titans', 'Green Energy', 'Semiconductor Watch', 'Growth at a Fair Price',
];

/**
 * A list name in the style of Figures 3.11 and 3.12. An investor who reuses a theme gets
 * "Safe Havens 2", "Safe Havens 3" …; `used` counts each owner's names so far.
 */
export function listName(rng: SeededRandom, used: Map<string, number>): string {
  const base = rng.pick(LIST_NAMES);
  const n = (used.get(base) ?? 0) + 1;
  used.set(base, n);
  return n === 1 ? base : `${base} ${n}`;
}

export function listDescription(rng: SeededRandom): string {
  if (rng.chance(0.1)) return '';
  const topic = rng.pick(LIST_TOPICS);
  return rng.chance(0.6) ? `${topic}. ${rng.pick(LIST_BODIES)}` : topic;
}

export function itemNote(rng: SeededRandom, rating: number): string {
  const lead = rating > 0 ? 'Upside from' : rating < 0 ? 'Worried about' : 'Waiting on';
  return `${lead} ${rng.pick(REASONS)}.`;
}

function sentence(text: string): string {
  const t = text.trim().replace(/\s+/g, ' ');
  return t.charAt(0).toUpperCase() + t.slice(1);
}

/** A comment on a stock, in the voice of someone holding the given rating. */
export function stockComment(rng: SeededRandom, symbol: string, rating: number): string {
  const opener = rng.pick(OPENERS);
  const core = `${opener} I ${rng.pick(MOOD[rating])} ${symbol} because of ${rng.pick(REASONS)}.`;
  return sentence(`${core} ${rng.pick(CLOSERS)}`);
}

const LIST_REACTIONS = [
  'Great list, {owner}.', 'Interesting picks.', 'Solid reasoning here.', 'Bold calls, {owner}!',
  'I disagree with a couple of these.', 'Thanks for sharing, {owner}.', 'Saving this one.',
  'Nice mix of names.', 'Not sure about the sells.', 'This aged well so far.',
];

/** A comment on someone's list. `symbol` is one of the list's stocks. */
export function listComment(rng: SeededRandom, owner: string, symbol: string, rating: number): string {
  const reaction = rng.pick(LIST_REACTIONS).replace('{owner}', owner);
  const detail = rng.chance(0.7) ? ` I ${rng.pick(MOOD[rating])} ${symbol} too, mostly because of ${rng.pick(REASONS)}.` : '';
  return sentence(`${reaction}${detail} ${rng.pick(CLOSERS)}`);
}

const REPLIES = [
  'Agreed.', 'Fair point.', 'I see it differently.', 'Good call.', 'Same here.', 'Not so sure about that.',
  'Thanks, that helps.', 'What would change your mind?', 'Time will tell.', 'Exactly my thinking.',
];

export function replyComment(rng: SeededRandom, symbol: string | null): string {
  const extra = symbol && rng.chance(0.5) ? ` ${symbol} still looks ${rng.pick(['cheap', 'expensive', 'fairly priced', 'interesting'])} to me.` : '';
  return sentence(`${rng.pick(REPLIES)}${extra} ${rng.pick(CLOSERS)}`);
}

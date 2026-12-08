// SizeProfile — Strategy: FULL (500/2000/20000/50000/10000) or TEST. The generator runs the same code at
// either size; only these numbers change.

export interface SampleCounts {
  users: number;
  lists: number;
  comments: number;
  trades: number;
  /** List likes and comment likes together. */
  likes: number;
}

export type SizeName = 'full' | 'test';

export class SizeProfile {
  /** Spec 2.35: at least 500 users, 2,000 lists, 20,000 comments, 50,000 trades and 10,000 likes. */
  static readonly FULL = new SizeProfile('full', { users: 500, lists: 2_000, comments: 20_000, trades: 50_000, likes: 10_000 });
  /** Small enough to reset before every end-to-end test, big enough for paging and rankings. */
  static readonly TEST = new SizeProfile('test', { users: 30, lists: 80, comments: 300, trades: 900, likes: 200 });

  private constructor(
    readonly name: SizeName,
    readonly counts: Readonly<SampleCounts>,
    /** Lists and comments are spread over this many days before now. */
    readonly activityDays = 180,
  ) {}

  static named(name: string): SizeProfile {
    if (name === 'full') return SizeProfile.FULL;
    if (name === 'test') return SizeProfile.TEST;
    throw new Error(`Unknown size "${name}". Use --size full or --size test.`);
  }
}

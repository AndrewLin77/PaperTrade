import { describe, expect, it } from 'vitest';
import { ListPolicy } from '../../shared/src/listPolicy';
import { RATING_SCORE, ratingFromScore, isRating } from '../../shared/src/rating';

const OWNER = 1;
const OTHER = 2;
const draft = { ownerId: OWNER, publishedAt: null };
const published = { ownerId: OWNER, publishedAt: '2026-11-03T19:15:00Z' };

describe('ListPolicy', () => {
  it('shows a draft only to its owner; published lists to everyone', () => {
    expect(ListPolicy.canView(draft, OWNER)).toBe(true);
    expect(ListPolicy.canView(draft, OTHER)).toBe(false);
    expect(ListPolicy.canView(draft, null)).toBe(false);
    expect(ListPolicy.canView(published, null)).toBe(true);
  });

  it('lets only the owner edit, and only while it is a draft (404 for others, 409 once published)', () => {
    expect(ListPolicy.editAccess(draft, OWNER)).toBe('ok');
    expect(ListPolicy.editAccess(draft, OTHER)).toBe('not_found');
    expect(ListPolicy.editAccess(published, OWNER)).toBe('published');
    expect(ListPolicy.editAccess(published, OTHER)).toBe('published');
  });

  it('lets only the owner delete, drafts and published alike', () => {
    expect(ListPolicy.deleteAccess(draft, OWNER)).toBe('ok');
    expect(ListPolicy.deleteAccess(published, OWNER)).toBe('ok');
    expect(ListPolicy.deleteAccess(published, OTHER)).toBe('forbidden');
    expect(ListPolicy.deleteAccess(draft, OTHER)).toBe('not_found');
  });

  it('titles a list "Draft" or by its publish date and time', () => {
    expect(ListPolicy.title(draft)).toBe('Draft');
    expect(ListPolicy.title(published, 'America/New_York')).toBe('Nov 3, 2026, 2:15 PM');
    // A name, when there is one, is the title (Figures 3.11–3.15).
    expect(ListPolicy.title({ ...published, name: ' Safe Havens ' })).toBe('Safe Havens');
    expect(ListPolicy.title({ ...draft, name: 'Safe Havens' })).toBe('Safe Havens');
    expect(ListPolicy.title({ ...draft, name: '  ' })).toBe('Draft');
    expect(ListPolicy.validateDraft({ name: 'x'.repeat(101), description: '', items: [] })).toHaveProperty('name');
  });

  it('rejects duplicate stocks and bad item fields', () => {
    const errors = ListPolicy.validateDraft({
      description: 'x'.repeat(2001),
      items: [
        { securityId: 5, rating: 'BUY' },
        { securityId: 5, rating: 'HOLD', targetPrice: -1, note: 'n'.repeat(501) },
      ],
    });
    expect(Object.keys(errors).sort()).toEqual(['description', 'items', 'items.1.note', 'items.1.targetPrice']);
  });

  it('allows saving an empty draft but not publishing it', () => {
    const empty = { description: '', items: [] };
    expect(ListPolicy.validateDraft(empty)).toEqual({});
    expect(ListPolicy.validatePublish(empty)).toHaveProperty('items');
    expect(ListPolicy.validatePublish({ description: '', items: [{ securityId: 1, rating: 'STRONG_BUY', targetPrice: 200 }] })).toEqual({});
  });
});

describe('ratings', () => {
  it('maps database scores to ratings and back', () => {
    for (const s of [-2, -1, 0, 1, 2]) expect(RATING_SCORE[ratingFromScore(s)]).toBe(s);
    expect(() => ratingFromScore(3)).toThrow();
    expect(isRating('BUY')).toBe(true);
    expect(isRating('buy')).toBe(false);
  });
});

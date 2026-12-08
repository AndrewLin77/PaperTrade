// ListPolicy (spec 2.14–2.19): who may see, edit and delete a list, and what a draft must satisfy.
// The server enforces these on every request; the client uses them to hide buttons and give feedback.
import { isRating, type Rating } from './rating';
import { collectErrors, validateDescription, validateListName, validateNote, validateTargetPrice, type FieldErrors } from './validators';

export interface ListRef {
  ownerId: number;
  /** null while the list is a draft. */
  publishedAt: string | Date | null;
}

export interface DraftItem {
  securityId: number;
  rating: Rating;
  targetPrice?: number | null;
  note?: string | null;
}

export interface DraftContent {
  /** Optional (Figure 3.14). */
  name?: string;
  description: string;
  items: readonly DraftItem[];
}

/**
 * 'ok'         may proceed
 * 'not_found'  someone else's draft: it must appear not to exist (404)
 * 'published'  a published list can never change (409)
 * 'forbidden'  visible, but not the user's (403)
 */
export type ListAccess = 'ok' | 'not_found' | 'published' | 'forbidden';

const TITLE_FORMAT: Intl.DateTimeFormatOptions = {
  month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit',
};

export class ListPolicy {
  static isDraft(list: ListRef): boolean {
    return list.publishedAt === null;
  }

  static isOwner(list: ListRef, userId: number | null | undefined): boolean {
    return userId != null && list.ownerId === userId;
  }

  /** Published lists are visible to everyone; a draft only to its owner. */
  static canView(list: ListRef, userId: number | null | undefined): boolean {
    return !ListPolicy.isDraft(list) || ListPolicy.isOwner(list, userId);
  }

  /** Saving or publishing: only the owner, and only while it is a draft. */
  static editAccess(list: ListRef, userId: number | null | undefined): ListAccess {
    if (!ListPolicy.canView(list, userId)) return 'not_found';
    if (!ListPolicy.isDraft(list)) return 'published';
    return ListPolicy.isOwner(list, userId) ? 'ok' : 'forbidden';
  }

  /** Drafts and published lists may both be deleted, by their owner only. */
  static deleteAccess(list: ListRef, userId: number | null | undefined): ListAccess {
    if (!ListPolicy.canView(list, userId)) return 'not_found';
    return ListPolicy.isOwner(list, userId) ? 'ok' : 'forbidden';
  }

  static contains(items: readonly Pick<DraftItem, 'securityId'>[], securityId: number): boolean {
    return items.some((i) => i.securityId === securityId);
  }

  /**
   * The list's name (Figures 3.11–3.15); without one, "Draft", or the publish date and time, e.g.
   * "Nov 3, 2026, 2:15 PM" (time included: several a day are allowed).
   */
  static title(list: Pick<ListRef, 'publishedAt'> & { name?: string | null }, timeZone?: string): string {
    const name = list.name?.trim();
    if (name) return name;
    if (list.publishedAt === null) return 'Draft';
    return new Intl.DateTimeFormat('en-US', { ...TITLE_FORMAT, timeZone }).format(new Date(list.publishedAt));
  }

  /** Errors that block Save Draft. Keys: name, description, items, items.<i>.rating|targetPrice|note. */
  static validateDraft(draft: DraftContent): FieldErrors {
    const errors = collectErrors({ name: validateListName(draft.name), description: validateDescription(draft.description) });
    const seen = new Set<number>();
    draft.items.forEach((item, i) => {
      if (seen.has(item.securityId)) errors.items = 'A stock may appear in a list only once.';
      seen.add(item.securityId);
      Object.assign(errors, collectErrors({
        [`items.${i}.rating`]: isRating(item.rating) ? null : 'Choose a rating.',
        [`items.${i}.targetPrice`]: validateTargetPrice(item.targetPrice),
        [`items.${i}.note`]: validateNote(item.note),
      }));
    });
    return errors;
  }

  /** Errors that block Publish: everything Save Draft checks, plus at least one stock. */
  static validatePublish(draft: DraftContent): FieldErrors {
    const errors = ListPolicy.validateDraft(draft);
    if (draft.items.length === 0 && !errors.items) errors.items = 'A list with no stocks cannot be published.';
    return errors;
  }
}

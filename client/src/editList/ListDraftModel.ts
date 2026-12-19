// ListDraftModel — the Edit List Modal's working copy: name, description and items. Immutable: every change
// returns a new draft, so React re-renders and a Transaction can undo by keeping the old values.
import type { ListContent, ListDetail, Rating } from '@papertrade/shared';

export interface DraftRow {
  securityId: number;
  symbol: string;
  name: string;
  rating: Rating;
  /** As typed, so "12." survives while typing; parsed by toContent. */
  targetText: string;
  note: string;
}

export interface ListDraft {
  name: string;
  description: string;
  items: readonly DraftRow[];
}

export type RowField = 'rating' | 'targetText' | 'note';

export const EMPTY_DRAFT: ListDraft = { name: '', description: '', items: [] };

/** "12.50" → 12.5; "" → null; anything else → NaN (ListPolicy reports it). */
export function parseTarget(text: string): number | null {
  const t = text.trim().replace(/^\$/, '').replace(/,/g, '');
  if (t === '') return null;
  return /^\d+(\.\d+)?$/.test(t) ? Number(t) : NaN;
}

export class ListDraftModel {
  static fromList(list: Pick<ListDetail, 'name' | 'description' | 'items'>): ListDraft {
    return {
      name: list.name,
      description: list.description,
      items: list.items.map((i) => ({
        securityId: i.securityId,
        symbol: i.symbol,
        name: i.name,
        rating: i.rating,
        targetText: i.targetPrice === null ? '' : String(i.targetPrice),
        note: i.note ?? '',
      })),
    };
  }

  static indexOf(draft: ListDraft, securityId: number): number {
    return draft.items.findIndex((i) => i.securityId === securityId);
  }

  static insertItem(draft: ListDraft, row: DraftRow, at = draft.items.length): ListDraft {
    const items = [...draft.items];
    items.splice(at, 0, row);
    return { ...draft, items };
  }

  static removeItem(draft: ListDraft, at: number): ListDraft {
    return { ...draft, items: draft.items.filter((_, i) => i !== at) };
  }

  static moveItem(draft: ListDraft, from: number, to: number): ListDraft {
    if (to < 0 || to >= draft.items.length || from === to) return draft;
    const items = [...draft.items];
    const [row] = items.splice(from, 1);
    items.splice(to, 0, row);
    return { ...draft, items };
  }

  static setField(draft: ListDraft, at: number, field: RowField, value: string): ListDraft {
    return { ...draft, items: draft.items.map((r, i) => (i === at ? { ...r, [field]: value } : r)) };
  }

  static setName(draft: ListDraft, name: string): ListDraft {
    return { ...draft, name };
  }

  static setDescription(draft: ListDraft, description: string): ListDraft {
    return { ...draft, description };
  }

  /** The body for Save Draft / Publish. */
  static toContent(draft: ListDraft): ListContent {
    return {
      name: draft.name.trim(),
      description: draft.description.trim(),
      items: draft.items.map((r) => ({
        securityId: r.securityId,
        rating: r.rating,
        targetPrice: parseTarget(r.targetText),
        note: r.note.trim() || null,
      })),
    };
  }

  static equal(a: ListDraft, b: ListDraft): boolean {
    return JSON.stringify(ListDraftModel.toContent(a)) === JSON.stringify(ListDraftModel.toContent(b));
  }
}

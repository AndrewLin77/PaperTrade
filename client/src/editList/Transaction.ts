// Transaction interface — Command: do(), undo(), label. Each works on an immutable ListDraft and
// returns the next one, so the TransactionStack can replay them in either direction.
import type { ListDraft } from './ListDraftModel';

export interface Transaction {
  /** Shown in the Undo / Redo tooltips, e.g. "Add AAPL". */
  readonly label: string;
  do(draft: ListDraft): ListDraft;
  undo(draft: ListDraft): ListDraft;
  /**
   * Optional: absorb the next transaction into this one (typing in one field is one undo step, not one
   * per keystroke). Returns the merged transaction, or null to keep them separate.
   */
  mergeWith?(next: Transaction): Transaction | null;
}

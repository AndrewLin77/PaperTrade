// Concrete commands — AddItemTx, RemoveItemTx, MoveItemTx, UpdateItemTx, EditNameTx, EditDescriptionTx.
// Items are found by security id, not by index, so a command stays correct whatever was done since.
import { ListDraftModel, type DraftRow, type ListDraft, type RowField } from './ListDraftModel';
import type { Transaction } from './Transaction';

const at = (draft: ListDraft, securityId: number): number => {
  const i = ListDraftModel.indexOf(draft, securityId);
  if (i < 0) throw new Error(`Stock ${securityId} is not in the draft.`);
  return i;
};

export class AddItemTx implements Transaction {
  readonly label: string;
  constructor(private readonly row: DraftRow) {
    this.label = `Add ${row.symbol}`;
  }
  do(d: ListDraft) { return ListDraftModel.insertItem(d, this.row); }
  undo(d: ListDraft) { return ListDraftModel.removeItem(d, at(d, this.row.securityId)); }
}

export class RemoveItemTx implements Transaction {
  readonly label: string;
  /** Where it was, so undo puts it back in the same place. */
  constructor(private readonly row: DraftRow, private readonly index: number) {
    this.label = `Remove ${row.symbol}`;
  }
  do(d: ListDraft) { return ListDraftModel.removeItem(d, at(d, this.row.securityId)); }
  undo(d: ListDraft) { return ListDraftModel.insertItem(d, this.row, Math.min(this.index, d.items.length)); }
}

export class MoveItemTx implements Transaction {
  readonly label: string;
  constructor(private readonly securityId: number, symbol: string, private readonly by: -1 | 1) {
    this.label = `Move ${symbol} ${by < 0 ? 'up' : 'down'}`;
  }
  do(d: ListDraft) { const i = at(d, this.securityId); return ListDraftModel.moveItem(d, i, i + this.by); }
  undo(d: ListDraft) { const i = at(d, this.securityId); return ListDraftModel.moveItem(d, i, i - this.by); }
}

const FIELD_LABEL: Record<RowField, string> = { rating: 'rating', targetText: 'target', note: 'note' };

export class UpdateItemTx implements Transaction {
  readonly label: string;
  constructor(
    private readonly securityId: number,
    private readonly symbol: string,
    private readonly field: RowField,
    private readonly before: string,
    private readonly after: string,
  ) {
    this.label = `Change ${symbol} ${FIELD_LABEL[field]}`;
  }
  do(d: ListDraft) { return ListDraftModel.setField(d, at(d, this.securityId), this.field, this.after); }
  undo(d: ListDraft) { return ListDraftModel.setField(d, at(d, this.securityId), this.field, this.before); }
  /** Typing into the same text field merges; a rating choice is always its own step. */
  mergeWith(next: Transaction): Transaction | null {
    if (!(next instanceof UpdateItemTx) || this.field === 'rating') return null;
    if (next.securityId !== this.securityId || next.field !== this.field) return null;
    return new UpdateItemTx(this.securityId, this.symbol, this.field, this.before, next.after);
  }
}

export class EditNameTx implements Transaction {
  readonly label = 'Edit name';
  constructor(private readonly before: string, private readonly after: string) {}
  do(d: ListDraft) { return ListDraftModel.setName(d, this.after); }
  undo(d: ListDraft) { return ListDraftModel.setName(d, this.before); }
  mergeWith(next: Transaction): Transaction | null {
    return next instanceof EditNameTx ? new EditNameTx(this.before, next.after) : null;
  }
}

export class EditDescriptionTx implements Transaction {
  readonly label = 'Edit description';
  constructor(private readonly before: string, private readonly after: string) {}
  do(d: ListDraft) { return ListDraftModel.setDescription(d, this.after); }
  undo(d: ListDraft) { return ListDraftModel.setDescription(d, this.before); }
  mergeWith(next: Transaction): Transaction | null {
    return next instanceof EditDescriptionTx ? new EditDescriptionTx(this.before, next.after) : null;
  }
}

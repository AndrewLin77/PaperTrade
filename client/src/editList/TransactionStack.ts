// TransactionStack — Command invoker: push, undo, redo, canUndo, canRedo, clear (on modal open).
// Immutable, like the drafts it works on: every operation returns a new stack and the new draft.
import type { ListDraft } from './ListDraftModel';
import type { Transaction } from './Transaction';

export class TransactionStack {
  /** `done` ends with the most recent; `undone` ends with the next to redo. */
  private constructor(
    private readonly done: readonly Transaction[],
    private readonly undone: readonly Transaction[],
    /** Whether the last push may merge with the next (false after undo/redo or a pause). */
    private readonly open: boolean,
  ) {}

  static empty(): TransactionStack {
    return new TransactionStack([], [], false);
  }

  get canUndo(): boolean { return this.done.length > 0; }
  get canRedo(): boolean { return this.undone.length > 0; }
  get undoLabel(): string | null { return this.done.at(-1)?.label ?? null; }
  get redoLabel(): string | null { return this.undone.at(-1)?.label ?? null; }

  /** Applies tx and records it; anything that could have been redone is dropped. */
  push(tx: Transaction, draft: ListDraft, mergeable = true): [TransactionStack, ListDraft] {
    const next = tx.do(draft);
    const last = this.done.at(-1);
    const merged = this.open && mergeable && last?.mergeWith ? last.mergeWith(tx) : null;
    const done = merged ? [...this.done.slice(0, -1), merged] : [...this.done, tx];
    return [new TransactionStack(done, [], mergeable), next];
  }

  undo(draft: ListDraft): [TransactionStack, ListDraft] {
    const tx = this.done.at(-1);
    if (!tx) return [this, draft];
    return [new TransactionStack(this.done.slice(0, -1), [...this.undone, tx], false), tx.undo(draft)];
  }

  redo(draft: ListDraft): [TransactionStack, ListDraft] {
    const tx = this.undone.at(-1);
    if (!tx) return [this, draft];
    return [new TransactionStack([...this.done, tx], this.undone.slice(0, -1), false), tx.do(draft)];
  }

  /** Ends the current merge run, e.g. when the user leaves a field. */
  seal(): TransactionStack {
    return this.open ? new TransactionStack(this.done, this.undone, false) : this;
  }

  clear(): TransactionStack {
    return TransactionStack.empty();
  }
}

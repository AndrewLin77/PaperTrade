// Edit List undo/redo (spec 2.15): the concrete Transactions and the TransactionStack, on immutable drafts.
import { describe, expect, it } from 'vitest';
import { EMPTY_DRAFT, ListDraftModel, parseTarget, type DraftRow, type ListDraft } from '../../client/src/editList/ListDraftModel';
import { TransactionStack } from '../../client/src/editList/TransactionStack';
import { AddItemTx, EditDescriptionTx, EditNameTx, MoveItemTx, RemoveItemTx, UpdateItemTx } from '../../client/src/editList/transactions';

const row = (securityId: number, symbol: string): DraftRow =>
  ({ securityId, symbol, name: `${symbol} Inc.`, rating: 'HOLD', targetText: '', note: '' });
const AAPL = row(1, 'AAPL');
const MSFT = row(2, 'MSFT');
const AMD = row(3, 'AMD');
const symbols = (d: ListDraft) => d.items.map((i) => i.symbol);

/** Applies transactions one after another, as the modal does. */
function play(...txs: { tx: Parameters<TransactionStack['push']>[0]; merge?: boolean }[]) {
  let stack = TransactionStack.empty();
  let draft: ListDraft = EMPTY_DRAFT;
  for (const { tx, merge } of txs) [stack, draft] = stack.push(tx, draft, merge ?? false);
  return { stack, draft };
}

describe('Edit List transactions', () => {
  it('add, move and remove are each undone exactly, in reverse order', () => {
    let { stack, draft } = play(
      { tx: new AddItemTx(AAPL) },
      { tx: new AddItemTx(MSFT) },
      { tx: new AddItemTx(AMD) },
      { tx: new MoveItemTx(AMD.securityId, 'AMD', -1) },
      { tx: new RemoveItemTx(AAPL, 0) },
    );
    expect(symbols(draft)).toEqual(['AMD', 'MSFT']);
    expect(stack.undoLabel).toBe('Remove AAPL');

    const history: string[][] = [];
    while (stack.canUndo) {
      [stack, draft] = stack.undo(draft);
      history.push(symbols(draft));
    }
    expect(history).toEqual([['AAPL', 'AMD', 'MSFT'], ['AAPL', 'MSFT', 'AMD'], ['AAPL', 'MSFT'], ['AAPL'], []]);

    while (stack.canRedo) [stack, draft] = stack.redo(draft);
    expect(symbols(draft)).toEqual(['AMD', 'MSFT']);
  });

  it('a removed stock comes back in the place it was taken from', () => {
    let { stack, draft } = play({ tx: new AddItemTx(AAPL) }, { tx: new AddItemTx(MSFT) }, { tx: new AddItemTx(AMD) });
    [stack, draft] = stack.push(new RemoveItemTx(MSFT, 1), draft);
    expect(symbols(draft)).toEqual(['AAPL', 'AMD']);
    [stack, draft] = stack.undo(draft);
    expect(symbols(draft)).toEqual(['AAPL', 'MSFT', 'AMD']);
  });

  it('typing in one field is one undo step; another field or a pause starts a new one', () => {
    let { stack, draft } = play({ tx: new AddItemTx(AAPL) });
    for (const [before, after] of [['', '1'], ['1', '12'], ['12', '120']]) {
      [stack, draft] = stack.push(new UpdateItemTx(1, 'AAPL', 'targetText', before, after), draft, true);
    }
    [stack, draft] = stack.push(new UpdateItemTx(1, 'AAPL', 'note', '', 'C'), draft, true);
    [stack, draft] = stack.push(new UpdateItemTx(1, 'AAPL', 'note', 'C', 'Ch'), draft, true);
    stack = stack.seal(); // left the field
    [stack, draft] = stack.push(new UpdateItemTx(1, 'AAPL', 'note', 'Ch', 'Cheap'), draft, true);
    expect(draft.items[0]).toMatchObject({ targetText: '120', note: 'Cheap' });

    [stack, draft] = stack.undo(draft);
    expect(draft.items[0]).toMatchObject({ targetText: '120', note: 'Ch' });
    [stack, draft] = stack.undo(draft);
    expect(draft.items[0]).toMatchObject({ targetText: '120', note: '' });
    [stack, draft] = stack.undo(draft);
    expect(draft.items[0]).toMatchObject({ targetText: '', note: '' });
    expect(symbols(draft)).toEqual(['AAPL']);
  });

  it('typing a name is one undo step, separate from the description', () => {
    let { stack, draft } = play(
      { tx: new EditNameTx('', 'Sa'), merge: true },
      { tx: new EditNameTx('Sa', 'Safe Havens'), merge: true },
      { tx: new EditDescriptionTx('', 'Calm'), merge: true },
    );
    expect([draft.name, draft.description]).toEqual(['Safe Havens', 'Calm']);
    [stack, draft] = stack.undo(draft);
    expect([draft.name, draft.description]).toEqual(['Safe Havens', '']);
    [stack, draft] = stack.undo(draft);
    expect(draft.name).toBe('');
    expect(stack.canUndo).toBe(false);
  });

  it('rating changes never merge, and the description merges with itself only', () => {
    let { stack, draft } = play(
      { tx: new AddItemTx(AAPL) },
      { tx: new UpdateItemTx(1, 'AAPL', 'rating', 'HOLD', 'BUY'), merge: true },
      { tx: new UpdateItemTx(1, 'AAPL', 'rating', 'BUY', 'STRONG_BUY'), merge: true },
      { tx: new EditDescriptionTx('', 'G'), merge: true },
      { tx: new EditDescriptionTx('G', 'Go'), merge: true },
    );
    expect([draft.description, draft.items[0].rating]).toEqual(['Go', 'STRONG_BUY']);
    [stack, draft] = stack.undo(draft);
    expect([draft.description, draft.items[0].rating]).toEqual(['', 'STRONG_BUY']);
    [stack, draft] = stack.undo(draft);
    expect(draft.items[0].rating).toBe('BUY');
  });

  it('a new change after undo drops what could have been redone', () => {
    let { stack, draft } = play({ tx: new AddItemTx(AAPL) }, { tx: new AddItemTx(MSFT) });
    [stack, draft] = stack.undo(draft);
    expect(stack.canRedo).toBe(true);
    [stack, draft] = stack.push(new AddItemTx(AMD), draft);
    expect(stack.canRedo).toBe(false);
    expect(symbols(draft)).toEqual(['AAPL', 'AMD']);
    const [same, unchanged] = stack.redo(draft);
    expect([same, unchanged]).toEqual([stack, draft]);
  });

  it('commands find their stock by id, so they stay right after other edits', () => {
    let { stack, draft } = play({ tx: new AddItemTx(AAPL) }, { tx: new AddItemTx(MSFT) }, { tx: new UpdateItemTx(2, 'MSFT', 'note', '', 'x') });
    [stack, draft] = stack.push(new MoveItemTx(2, 'MSFT', -1), draft);
    [stack, draft] = stack.undo(draft); // move undone
    [stack, draft] = stack.undo(draft); // note undone on MSFT, wherever it is
    expect(draft.items.find((i) => i.symbol === 'MSFT')?.note).toBe('');
    expect(stack.canUndo).toBe(true);
  });

  it('drafts are never changed in place', () => {
    const before = ListDraftModel.insertItem(EMPTY_DRAFT, AAPL);
    const frozen = JSON.stringify(before);
    new UpdateItemTx(1, 'AAPL', 'note', '', 'x').do(before);
    new MoveItemTx(1, 'AAPL', 1).do(before);
    new RemoveItemTx(AAPL, 0).do(before);
    expect(JSON.stringify(before)).toBe(frozen);
    expect(EMPTY_DRAFT.items).toEqual([]);
  });
});

describe('ListDraftModel', () => {
  it('parses target prices as typed', () => {
    expect([parseTarget(''), parseTarget(' 12.5 '), parseTarget('$1,250'), parseTarget('0')]).toEqual([null, 12.5, 1250, 0]);
    expect(parseTarget('12.')).toBeNaN();
    expect(parseTarget('abc')).toBeNaN();
  });

  it('round-trips a saved list into the body for Save Draft', () => {
    const draft = ListDraftModel.fromList({
      name: ' Safe Havens ',
      description: ' Ideas ',
      items: [
        { securityId: 1, symbol: 'AAPL', name: 'Apple', rating: 'BUY', targetPrice: 250, note: null, close: 1, changePct: 0 },
        { securityId: 2, symbol: 'MSFT', name: 'Microsoft', rating: 'SELL', targetPrice: null, note: ' pricey ', close: 1, changePct: 0 },
      ],
    });
    expect(ListDraftModel.toContent(draft)).toEqual({
      name: 'Safe Havens',
      description: 'Ideas',
      items: [
        { securityId: 1, rating: 'BUY', targetPrice: 250, note: null },
        { securityId: 2, rating: 'SELL', targetPrice: null, note: 'pricey' },
      ],
    });
  });
});

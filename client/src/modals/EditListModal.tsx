// EditListModal — edit a draft: name, description, add, reorder, rate and remove stocks, with undo/redo; then
// Cancel, Save Draft or Publish (Figure 3.14, spec 2.15). Every change is a Transaction on a fresh
// TransactionStack, so Cancel leaves the saved draft exactly as it was. The server re-checks everything.
import { useCallback, useId, useMemo, useState, type KeyboardEvent } from 'react';
import { LIMITS, ListPolicy, type ListDetail, type StockRow } from '@wolfiehood/shared';
import { listsApi } from '../api/listsApi';
import { ApiError } from '../api/ApiClient';
import { ListDraftModel, type ListDraft, type RowField } from '../editList/ListDraftModel';
import { TransactionStack } from '../editList/TransactionStack';
import type { Transaction } from '../editList/Transaction';
import { AddItemTx, EditDescriptionTx, EditNameTx, MoveItemTx, RemoveItemTx, UpdateItemTx } from '../editList/transactions';
import DescriptionField from '../components/lists/DescriptionField';
import StockPicker from '../components/lists/StockPicker';
import DraftItemRow from '../components/lists/DraftItemRow';
import UndoRedoBar from '../components/lists/UndoRedoBar';
import ModalFooter from '../components/lists/ModalFooter';
import Modal from './Modal';

interface Props {
  list: ListDetail;
  onClose(): void;
  /** After a successful Save Draft or Publish. */
  onSaved(published: boolean): void;
}

interface State {
  stack: TransactionStack;
  draft: ListDraft;
}

const DEFAULT_RATING = 'HOLD' as const;

export default function EditListModal({ list, onClose, onSaved }: Props) {
  // A new stack each time the modal opens: undo never reaches past the last save.
  const [state, setState] = useState<State>(() => ({ stack: TransactionStack.empty(), draft: ListDraftModel.fromList(list) }));
  const [busy, setBusy] = useState<'save' | 'publish' | null>(null);
  const [attempt, setAttempt] = useState<'save' | 'publish' | null>(null);
  const [serverError, setServerError] = useState<{ message: string; fields: Record<string, string> } | null>(null);
  const { stack, draft } = state;
  const nameId = useId();

  const run = useCallback((tx: Transaction, mergeable = false) => {
    setServerError(null);
    setState((s) => {
      const [stack, draft] = s.stack.push(tx, s.draft, mergeable);
      return { stack, draft };
    });
  }, []);
  const undo = useCallback(() => setState((s) => { const [stack, draft] = s.stack.undo(s.draft); return { stack, draft }; }), []);
  const redo = useCallback(() => setState((s) => { const [stack, draft] = s.stack.redo(s.draft); return { stack, draft }; }), []);
  const seal = useCallback(() => setState((s) => ({ ...s, stack: s.stack.seal() })), []);

  // Errors appear once Save Draft or Publish has been tried, and then update as the user fixes them.
  const errors = useMemo(() => {
    if (!attempt) return {};
    const content = ListDraftModel.toContent(draft);
    return attempt === 'publish' ? ListPolicy.validatePublish(content) : ListPolicy.validateDraft(content);
  }, [attempt, draft]);
  const fieldError = (key: string) => errors[key] ?? serverError?.fields[key];

  const submit = async (kind: 'save' | 'publish') => {
    setAttempt(kind);
    setServerError(null);
    const content = ListDraftModel.toContent(draft);
    const found = kind === 'publish' ? ListPolicy.validatePublish(content) : ListPolicy.validateDraft(content);
    if (Object.keys(found).length > 0) return;
    setBusy(kind);
    try {
      await (kind === 'publish' ? listsApi.publish(list.id, content) : listsApi.save(list.id, content));
      onSaved(kind === 'publish');
    } catch (e) {
      setServerError(e instanceof ApiError ? { message: e.message, fields: e.fields } : { message: 'Something went wrong.', fields: {} });
      setBusy(null);
    }
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
    const key = e.key.toLowerCase();
    if (key === 'z' && !e.shiftKey) { e.preventDefault(); undo(); }
    else if (key === 'y' || (key === 'z' && e.shiftKey)) { e.preventDefault(); redo(); }
  };

  const addStock = (s: StockRow) =>
    run(new AddItemTx({ securityId: s.id, symbol: s.symbol, name: s.name, rating: DEFAULT_RATING, targetText: '', note: '' }));
  const has = (securityId: number) => ListDraftModel.indexOf(draft, securityId) >= 0;
  const last = draft.items.length - 1;
  const itemsError = fieldError('items');
  const otherServerError = serverError && Object.keys(serverError.fields).length === 0 ? serverError.message : null;

  return (
    <Modal title="Edit List" onClose={onClose} busy={busy !== null} width={880}>
      <div className="edit-list" onKeyDown={onKeyDown}>
        <p className="muted edit-list-note">
          Only you can see a draft. Publishing gives the list today&apos;s date and time, shows it to everyone and counts its
          ratings toward Trending; after that it can no longer be changed.
        </p>
        <div className={`field${fieldError('name') ? ' field-invalid' : ''}`}>
          <label htmlFor={nameId}>List name</label>
          <input
            id={nameId}
            className="input"
            data-autofocus
            maxLength={LIMITS.listNameMax}
            placeholder="e.g. Dividend Champions (optional)"
            value={draft.name}
            onChange={(e) => run(new EditNameTx(draft.name, e.target.value), true)}
            onBlur={seal}
            aria-invalid={fieldError('name') ? true : undefined}
          />
          {fieldError('name') && <p className="field-error" role="alert">{fieldError('name')}</p>}
        </div>
        <DescriptionField
          value={draft.description}
          error={fieldError('description')}
          onChange={(v) => run(new EditDescriptionTx(draft.description, v), true)}
          onBlur={seal}
        />
        <StockPicker has={has} onPick={addStock} />
        {draft.items.length === 0 ? (
          <p className="empty-message edit-list-empty">No stocks yet. Search above to add one.</p>
        ) : (
          <ol className="draft-rows" aria-label="Stocks in this list">
            {draft.items.map((row, i) => (
              <DraftItemRow
                key={row.securityId}
                row={row}
                index={i}
                last={last}
                errors={{
                  rating: fieldError(`items.${i}.rating`),
                  targetPrice: fieldError(`items.${i}.targetPrice`),
                  note: fieldError(`items.${i}.note`),
                }}
                onChange={(field: RowField, value) =>
                  run(new UpdateItemTx(row.securityId, row.symbol, field, row[field], value), field !== 'rating')}
                onBlur={seal}
                onMove={(by) => run(new MoveItemTx(row.securityId, row.symbol, by))}
                onRemove={() => run(new RemoveItemTx(row, i))}
              />
            ))}
          </ol>
        )}
        {itemsError && <p className="field-error" role="alert">{itemsError}</p>}
        {otherServerError && <p className="form-error" role="alert">{otherServerError}</p>}
        <div className="edit-list-bottom">
          <UndoRedoBar undoLabel={stack.undoLabel} redoLabel={stack.redoLabel} onUndo={undo} onRedo={redo} />
          <ModalFooter busy={busy} onCancel={onClose} onSave={() => submit('save')} onPublish={() => submit('publish')} />
        </div>
      </div>
    </Modal>
  );
}

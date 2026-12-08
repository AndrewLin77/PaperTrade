// UndoRedoBar — Undo and Redo for every change in the Edit List Modal (also Ctrl+Z / Ctrl+Y).
interface Props {
  undoLabel: string | null;
  redoLabel: string | null;
  onUndo(): void;
  onRedo(): void;
}

export default function UndoRedoBar({ undoLabel, redoLabel, onUndo, onRedo }: Props) {
  return (
    <div className="undo-bar" role="group" aria-label="Undo and redo">
      <button
        type="button"
        className="btn btn-secondary btn-small"
        disabled={!undoLabel}
        onClick={onUndo}
        title={undoLabel ? `Undo: ${undoLabel} (Ctrl+Z)` : 'Nothing to undo'}
      >
        Undo
      </button>
      <button
        type="button"
        className="btn btn-secondary btn-small"
        disabled={!redoLabel}
        onClick={onRedo}
        title={redoLabel ? `Redo: ${redoLabel} (Ctrl+Y)` : 'Nothing to redo'}
      >
        Redo
      </button>
      <span className="muted undo-bar-note" aria-live="polite">{undoLabel ? `Last change: ${undoLabel}` : ''}</span>
    </div>
  );
}

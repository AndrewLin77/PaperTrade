// ModalFooter — Cancel, Save Draft and Publish at the foot of the Edit List Modal (spec 2.15).
interface Props {
  busy: 'save' | 'publish' | null;
  onCancel(): void;
  onSave(): void;
  onPublish(): void;
}

export default function ModalFooter({ busy, onCancel, onSave, onPublish }: Props) {
  return (
    <div className="form-actions-end edit-list-footer">
      <button type="button" className="btn btn-secondary" onClick={onCancel} disabled={busy !== null}>Cancel</button>
      <button type="button" className="btn btn-secondary" onClick={onSave} disabled={busy !== null}>
        {busy === 'save' ? 'Saving…' : 'Save Draft'}
      </button>
      <button type="button" className="btn btn-primary" onClick={onPublish} disabled={busy !== null}>
        {busy === 'publish' ? 'Publishing…' : 'Publish'}
      </button>
    </div>
  );
}

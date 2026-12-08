// VerifyDeleteCommentModal — "Delete Comment?", warning that its replies go too (spec 2.26).
import { useState } from 'react';
import { ApiError } from '../api/ApiClient';
import Modal from './Modal';

interface Props {
  /** How many replies will be deleted with it; null for a reply (which has none). */
  replies: number | null;
  onConfirm(): Promise<void>;
  onClose(): void;
}

export default function VerifyDeleteCommentModal({ replies, onConfirm, onClose }: Props) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const confirm = async () => {
    setBusy(true);
    try {
      await onConfirm();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Something went wrong.');
      setBusy(false);
    }
  };

  const warning =
    replies === null ? '' :
    replies === 0 ? ' Any replies to it would be deleted too.' :
    replies === 1 ? ' Its reply will be deleted too.' : ` Its ${replies} replies will be deleted too.`;
  return (
    <Modal title="Delete Comment?" onClose={onClose} busy={busy}>
      <p className="modal-text">Are you sure you want to permanently delete this comment?{warning}</p>
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="form-actions-end">
        <button type="button" className="btn btn-secondary" onClick={onClose} disabled={busy} data-autofocus>Cancel</button>
        <button type="button" className="btn btn-danger" onClick={confirm} disabled={busy}>Delete Comment</button>
      </div>
    </Modal>
  );
}

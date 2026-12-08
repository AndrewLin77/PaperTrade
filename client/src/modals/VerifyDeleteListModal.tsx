// VerifyDeleteListModal — "Delete List?" before a list, its comments and likes are erased (Figure 3.15, spec 2.18).
import { useState } from 'react';
import { ApiError } from '../api/ApiClient';
import Modal from './Modal';

interface Props {
  /** What to call it: the list's name, "this draft", or "the list from <date>". */
  name: string;
  onConfirm(): Promise<void>;
  onClose(): void;
}

export default function VerifyDeleteListModal({ name, onConfirm, onClose }: Props) {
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

  return (
    <Modal title="Delete List?" onClose={onClose} busy={busy}>
      <p className="modal-text">
        Are you sure you want to permanently delete {name}?
      </p>
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="form-actions-end">
        <button type="button" className="btn btn-secondary" onClick={onClose} disabled={busy} data-autofocus>Cancel</button>
        <button type="button" className="btn btn-danger" onClick={confirm} disabled={busy}>Delete List</button>
      </div>
    </Modal>
  );
}

// VerifyStartOverModal — confirms Start Over before positions and trades are erased (spec 2.13).
import { useState } from 'react';
import { ApiError } from '../api/ApiClient';
import Modal from './Modal';

interface Props {
  onConfirm(): Promise<void>;
  onClose(): void;
}

export default function VerifyStartOverModal({ onConfirm, onClose }: Props) {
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
    <Modal title="Start Over?" onClose={onClose} busy={busy}>
      <p className="modal-text">
        Are you sure you want to erase all your positions and trades and go back to $100,000 in cash?
        Your lists and comments are kept.
      </p>
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="form-actions-end">
        <button type="button" className="btn btn-secondary" onClick={onClose} disabled={busy} data-autofocus>Cancel</button>
        <button type="button" className="btn btn-danger" onClick={confirm} disabled={busy}>Start Over</button>
      </div>
    </Modal>
  );
}

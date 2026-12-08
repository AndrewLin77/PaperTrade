// CreateListButton — makes a new, empty draft at once (spec 2.14) and opens it in the Edit List Modal.
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { listsApi } from '../../api/listsApi';
import { ApiError } from '../../api/ApiClient';
import { useToast } from '../../state/ToastContext';

export default function CreateListButton() {
  const navigate = useNavigate();
  const { notify } = useToast();
  const [busy, setBusy] = useState(false);

  const create = async () => {
    setBusy(true);
    try {
      const { id } = await listsApi.create();
      navigate(`/lists/${id}?edit=1`);
    } catch (e) {
      notify(e instanceof ApiError ? e.message : 'Something went wrong.', 'error');
      setBusy(false);
    }
  };

  return (
    <button type="button" className="btn btn-primary" onClick={create} disabled={busy}>
      {busy ? 'Creating…' : 'Create List'}
    </button>
  );
}

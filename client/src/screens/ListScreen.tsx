// ListScreen — one list: its stocks with ratings, targets and notes, and Like, Copy, Edit, Delete
// (Figures 3.13–3.15, spec 2.15–2.18). ?edit=1 opens the Edit List Modal (used right after Create List).
import { useEffect, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ListPolicy, type ListDetail } from '@papertrade/shared';
import { listsApi } from '../api/listsApi';
import { ApiError } from '../api/ApiClient';
import { usePagedQuery } from '../hooks/usePagedQuery';
import { useAuth } from '../state/AuthContext';
import { useToast } from '../state/ToastContext';
import { count } from '../lib/format';
import ListHeader from '../components/lists/ListHeader';
import ListItemsTable from '../components/lists/ListItemsTable';
import DownloadButtons from '../components/common/DownloadButtons';
import CommentSection from '../components/comments/CommentSection';
import EditListModal from '../modals/EditListModal';
import VerifyDeleteListModal from '../modals/VerifyDeleteListModal';
import NotFoundScreen from './NotFoundScreen';

export default function ListScreen() {
  const id = useParams().id ?? '';
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const { status, user } = useAuth();
  const { notify } = useToast();
  // A login or logout changes what may be seen (a draft) and whether it is liked.
  const { data, error, reload } = usePagedQuery(() => listsApi.get(id), [id, status]);
  const [list, setList] = useState<ListDetail | null>(null);
  const [modal, setModal] = useState<'edit' | 'delete' | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => setList(data), [data]);

  const owner = list !== null && ListPolicy.isOwner({ ownerId: list.owner.id, publishedAt: list.publishedAt }, user?.id);
  const draft = list?.publishedAt === null;

  // Opened from Create List: show the editor once the draft has loaded, then drop the flag from the URL.
  useEffect(() => {
    if (params.get('edit') !== null && list && String(list.id) === id) {
      if (owner && draft) setModal('edit');
      setParams({}, { replace: true });
    }
  }, [params, list, id, owner, draft, setParams]);

  if (error?.status === 404 || (error?.status === 401 && !list)) {
    return <NotFoundScreen title="List not found" message="This list doesn't exist, or it is a draft that only its owner can see." />;
  }
  if (error && !list) {
    return (
      <div className="form-error" role="alert">
        {error.message} <button type="button" className="link-button" onClick={reload}>Try again</button>
      </div>
    );
  }
  if (!list || String(list.id) !== id) return <p className="loading">Loading list…</p>;

  const fail = (e: unknown) => notify(e instanceof ApiError ? e.message : 'Something went wrong.', 'error');

  const toggleLike = async () => {
    setBusy(true);
    try {
      const s = await (list.liked ? listsApi.unlike(list.id) : listsApi.like(list.id));
      setList({ ...list, liked: s.liked, likeCount: s.likeCount });
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  };

  const copy = async () => {
    setBusy(true);
    try {
      const { id: copyId } = await listsApi.copy(list.id);
      notify('Copied into a new draft of your own.');
      navigate(`/lists/${copyId}?edit=1`); // the copy opens in the Edit List Modal (spec 2.17)
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    await listsApi.remove(list.id);
    notify('List deleted.');
    navigate('/lists');
  };

  const loggedIn = status === 'user';
  const actions = (
    <>
      {draft ? null : loggedIn ? (
        <button type="button" className="btn btn-secondary" aria-pressed={list.liked} onClick={toggleLike} disabled={busy}>
          {list.liked ? 'Liked' : 'Like'} ({count(list.likeCount)})
        </button>
      ) : (
        <span className="muted list-like-count">{count(list.likeCount)} {list.likeCount === 1 ? 'like' : 'likes'}</span>
      )}
      {loggedIn && <button type="button" className="btn btn-secondary" onClick={copy} disabled={busy}>Copy</button>}
      {owner && draft && <button type="button" className="btn btn-primary" onClick={() => setModal('edit')} disabled={busy}>Edit</button>}
      {owner && <button type="button" className="btn btn-danger" onClick={() => setModal('delete')} disabled={busy}>Delete</button>}
      {list.items.length > 0 && <DownloadButtons what="this list" fetchLink={(format) => listsApi.download(list.id, format)} />}
    </>
  );

  return (
    <div className="list-screen">
      <ListHeader list={list} actions={actions} />
      <section className="card panel" aria-label="Stocks in this list">
        <ListItemsTable items={list.items} empty={owner && draft ? 'No stocks yet. Use Edit to add some.' : 'This list has no stocks.'} />
      </section>
      {/* Comments open once a list is published; a draft is private to its owner. */}
      {!draft && <CommentSection target={{ kind: 'list', id: list.id }} />}
      {modal === 'edit' && (
        <EditListModal
          list={list}
          onClose={() => setModal(null)}
          onSaved={(published) => {
            setModal(null);
            notify(published ? 'List published.' : 'Draft saved.');
            reload();
          }}
        />
      )}
      {modal === 'delete' && (
        <VerifyDeleteListModal name={list.name.trim() || (draft ? 'this draft' : `the list from ${ListPolicy.title(list)}`)} onConfirm={remove} onClose={() => setModal(null)} />
      )}
    </div>
  );
}

// DemoBanner — under the title bar while a read-only demo account is logged in. Its password is public,
// so the server refuses its changes (trades, lists, comments, account edits); this says why up front.
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../state/AuthContext';

export default function DemoBanner() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  if (!user?.readOnly) return null;

  const createAccount = async () => {
    await logout().catch(() => {});
    navigate('/register');
  };

  return (
    <div className="demo-banner" role="status">
      <span>
        You are looking around as <strong>{user.username}</strong>, a shared demo account, so it is read-only.
      </span>
      <button type="button" className="link-button demo-banner-action" onClick={createAccount}>
        Create your own account to trade, make lists and comment
      </button>
    </div>
  );
}

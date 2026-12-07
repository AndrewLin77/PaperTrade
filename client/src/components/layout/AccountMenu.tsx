// AccountMenu — the circle at the top right (Figure 3.2). Guest: Log In, Create Account.
// User: their name, Edit Account, Log Out.
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../state/AuthContext';
import { useToast } from '../../state/ToastContext';
import Avatar from '../common/Avatar';

export default function AccountMenu() {
  const { status, user, logout } = useAuth();
  const { notify } = useToast();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  // Close on a click outside or Escape.
  useEffect(() => {
    if (!open) return;
    const onClick = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', onClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const close = () => setOpen(false);
  const onLogout = async () => {
    close();
    await logout().catch(() => {});
    navigate('/', { replace: true });
    notify('You have logged out.');
  };

  return (
    <div className="account-menu" ref={ref}>
      <button
        type="button"
        className="account-button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={user ? `Account menu for ${user.username}` : 'Account menu'}
        onClick={() => setOpen((o) => !o)}
        disabled={status === 'loading'}
      >
        <Avatar user={user} size={36} />
      </button>
      {open && (
        <div className="menu" role="menu">
          {user ? (
            <>
              <div className="menu-header">{user.username}</div>
              <Link role="menuitem" className="menu-item" to="/account" onClick={close}>Edit Account</Link>
              <button role="menuitem" type="button" className="menu-item" onClick={onLogout}>Log Out</button>
            </>
          ) : (
            <>
              <Link role="menuitem" className="menu-item" to="/login" onClick={close}>Log In</Link>
              <Link role="menuitem" className="menu-item" to="/register" onClick={close}>Create Account</Link>
            </>
          )}
        </div>
      )}
    </div>
  );
}

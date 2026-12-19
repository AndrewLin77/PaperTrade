// Logo — the paper-plane mark and "papertrade" wordmark (docs/brand); goes to the Welcome Screen.
// The header sits on a dark bar, so it uses the dark-background variants from client/public.
import { Link } from 'react-router-dom';

export default function Logo() {
  return (
    <Link to="/" className="logo" aria-label="PaperTrade home">
      <img className="logo-image" src="/logo-mark-dark.svg" alt="" />
      <img className="logo-wordmark" src="/logo-wordmark-dark.svg" alt="" />
    </Link>
  );
}

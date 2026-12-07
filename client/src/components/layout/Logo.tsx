// Logo — the wolf image and "Wolfiehood" in script; goes to the Welcome Screen (Figure 3.1).
// The image is client/public/wolfie-logo.png; if it is missing, only the name shows.
import { useState } from 'react';
import { Link } from 'react-router-dom';

export function WolfImage({ className }: { className: string }) {
  const [missing, setMissing] = useState(false);
  if (missing) return null;
  return <img className={className} src="/wolfie-logo.png" alt="" onError={() => setMissing(true)} />;
}

export default function Logo() {
  return (
    <Link to="/" className="logo" aria-label="Wolfiehood home">
      <WolfImage className="logo-image" />
      <span className="logo-text">Wolfiehood</span>
    </Link>
  );
}

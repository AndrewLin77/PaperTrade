// RequireAuth — route guard: a guest who types the address of a private screen is sent to Log In (spec 2.5).
import type { ReactNode } from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../../state/AuthContext';

export default function RequireAuth({ children }: { children: ReactNode }) {
  const { status } = useAuth();
  if (status === 'loading') return <p className="loading">Loading…</p>;
  if (status !== 'user') return <Navigate to="/login" replace />;
  return <>{children}</>;
}

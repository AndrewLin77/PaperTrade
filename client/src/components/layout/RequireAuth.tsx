// RequireAuth — route guard: redirects guests to /login.
import type { ReactNode } from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../../state/AuthContext';

export default function RequireAuth({ children }: { children: ReactNode }) {
  const { status } = useAuth();
  if (status === 'loading') return null;
  if (status !== 'user') return <Navigate to="/login" replace />;
  return <>{children}</>;
}

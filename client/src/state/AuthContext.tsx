// AuthStore / AuthContext — Observer/Provider: { user, status, login, logout, refresh }.
import { createContext, useContext, type ReactNode } from 'react';

type AuthState = { user: null; status: 'loading' | 'guest' | 'user' };
const AuthContext = createContext<AuthState>({ user: null, status: 'guest' });

export function AuthProvider({ children }: { children: ReactNode }) {
  // TODO: load /api/auth/me, expose login/logout/refresh
  return <AuthContext.Provider value={{ user: null, status: 'guest' }}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);

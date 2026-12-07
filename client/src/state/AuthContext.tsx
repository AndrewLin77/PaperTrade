// AuthContext — Observer/Provider: the title bar, route guards and screens all re-render on login/logout.
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Me } from '@wolfiehood/shared';
import { api } from '../api/ApiClient';
import { authApi } from '../api/authApi';

export type AuthStatus = 'loading' | 'guest' | 'user';

export interface AuthState {
  status: AuthStatus;
  user: Me | null;
  login(email: string, password: string): Promise<Me>;
  logout(): Promise<void>;
  /** Replace the stored user after an account edit. */
  setUser(user: Me): void;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUserState] = useState<Me | null>(null);
  const [status, setStatus] = useState<AuthStatus>('loading');

  const setUser = useCallback((u: Me | null) => {
    setUserState(u);
    setStatus(u ? 'user' : 'guest');
  }, []);

  useEffect(() => {
    let live = true;
    authApi.me().then((u) => live && setUser(u), () => live && setUser(null));
    // If any request finds the session has ended, show the site as a guest.
    api.onLoginRequired = () => setUser(null);
    return () => {
      live = false;
      api.onLoginRequired = null;
    };
  }, [setUser]);

  const login = useCallback(async (email: string, password: string) => {
    const u = await authApi.login(email, password);
    setUser(u);
    return u;
  }, [setUser]);

  const logout = useCallback(async () => {
    try {
      await authApi.logout();
    } finally {
      setUser(null);
    }
  }, [setUser]);

  const value = useMemo<AuthState>(
    () => ({ status, user, login, logout, setUser }),
    [status, user, login, logout, setUser],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}

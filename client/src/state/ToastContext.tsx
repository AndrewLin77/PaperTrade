// ToastContext — notify(msg, kind) from anywhere; rendered by ToastStack.
import { createContext, useContext, type ReactNode } from 'react';

type ToastApi = { notify: (msg: string, kind?: 'ok' | 'error') => void };
const ToastContext = createContext<ToastApi>({ notify: () => {} });

export function ToastProvider({ children }: { children: ReactNode }) {
  // TODO: toast queue state
  return <ToastContext.Provider value={{ notify: () => {} }}>{children}</ToastContext.Provider>;
}

export const useToast = () => useContext(ToastContext);

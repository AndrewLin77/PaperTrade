// ToastContext — notify(msg, kind) from anywhere; ToastStack renders the queue.
import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react';

export type ToastKind = 'ok' | 'error';
export interface Toast {
  id: number;
  message: string;
  kind: ToastKind;
}

interface ToastApi {
  toasts: Toast[];
  notify(message: string, kind?: ToastKind): void;
  dismiss(id: number): void;
}

const ToastContext = createContext<ToastApi | null>(null);
const SHOW_MS = 4500;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const nextId = useRef(1);

  const dismiss = useCallback((id: number) => setToasts((ts) => ts.filter((t) => t.id !== id)), []);

  const notify = useCallback((message: string, kind: ToastKind = 'ok') => {
    const id = nextId.current++;
    setToasts((ts) => [...ts.slice(-3), { id, message, kind }]); // at most 4 on screen
    setTimeout(() => dismiss(id), SHOW_MS);
  }, [dismiss]);

  const value = useMemo(() => ({ toasts, notify, dismiss }), [toasts, notify, dismiss]);
  return <ToastContext.Provider value={value}>{children}</ToastContext.Provider>;
}

export function useToast(): ToastApi {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used inside <ToastProvider>');
  return ctx;
}

// AccountForm — the card shared by Log In, Create Account and Edit Account (Figures 3.3–3.5):
// title, an optional form-level error, the fields, the buttons, and a footer line.
import type { FormEvent, ReactNode } from 'react';

interface Props {
  title: string;
  /** A problem with the whole form (e.g. wrong email or password), shown above the fields. */
  error?: string | null;
  onSubmit(): void;
  actions: ReactNode;
  /** 'block' = one full-width button; 'end' = buttons on the right. */
  actionsLayout?: 'block' | 'end';
  footer?: ReactNode;
  children: ReactNode;
}

export default function AccountForm({ title, error, onSubmit, actions, actionsLayout = 'block', footer, children }: Props) {
  const submit = (e: FormEvent) => {
    e.preventDefault();
    onSubmit();
  };
  return (
    <form className="card account-card" onSubmit={submit} noValidate>
      <h1>{title}</h1>
      {error && <div className="form-error" role="alert">{error}</div>}
      {children}
      <div className={`form-actions form-actions-${actionsLayout}`}>{actions}</div>
      {footer && <p className="account-footer">{footer}</p>}
    </form>
  );
}

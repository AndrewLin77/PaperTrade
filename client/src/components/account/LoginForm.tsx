// LoginForm — email and password (Figure 3.5). One message for any failure, so the site never
// reveals which email addresses have accounts (spec 2.2).
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ApiError } from '../../api/ApiClient';
import AccountForm from './AccountForm';
import TextField from '../common/TextField';
import PasswordField from '../common/PasswordField';

interface Props {
  initialEmail?: string;
  onLogin(email: string, password: string): Promise<unknown>;
}

export default function LoginForm({ initialEmail = '', onLogin }: Props) {
  const [email, setEmail] = useState(initialEmail);
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const ready = email.trim() !== '' && password !== '';

  const submit = async () => {
    if (busy || !ready) return;
    setBusy(true);
    setError(null);
    try {
      await onLogin(email.trim(), password);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Something went wrong. Please try again.');
      setPassword('');
      setBusy(false);
    }
  };

  return (
    <AccountForm
      title="Log In"
      error={error}
      onSubmit={submit}
      actions={<button type="submit" className="btn btn-primary" disabled={busy || !ready}>Log In</button>}
      footer={<>New here? <Link to="/register">Create an account</Link></>}
    >
      <TextField label="Email" type="email" autoComplete="email" value={email} onChange={setEmail} autoFocus={!initialEmail} />
      <PasswordField label="Password" autoComplete="current-password" value={password} onChange={setPassword} autoFocus={!!initialEmail} />
    </AccountForm>
  );
}

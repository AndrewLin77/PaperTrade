// CreateAccountScreen (Figure 3.3) — feedback right at each field; Create Account stays disabled until
// all are proper. Creating the account does not log in: the user goes to Log In (spec 2.1).
import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { validateAvatar, validateCreateAccount } from '@papertrade/shared';
import { ApiError } from '../api/ApiClient';
import { authApi } from '../api/authApi';
import { useAuth } from '../state/AuthContext';
import { useToast } from '../state/ToastContext';
import { useFieldFeedback } from '../hooks/useFieldFeedback';
import AccountForm from '../components/account/AccountForm';
import TextField from '../components/common/TextField';
import PasswordField from '../components/common/PasswordField';
import AvatarPicker from '../components/common/AvatarPicker';

export default function CreateAccountScreen() {
  const { status } = useAuth();
  const { notify } = useToast();
  const navigate = useNavigate();
  const fb = useFieldFeedback();

  const [values, setValues] = useState({ email: '', username: '', password: '', confirmPassword: '' });
  const [avatar, setAvatar] = useState<File | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (status === 'user') return <Navigate to="/portfolio" replace />;

  const errors = validateCreateAccount(values);
  const avatarError = fb.serverErrors.avatar ?? (avatar ? validateAvatar(avatar) ?? undefined : undefined);
  const valid = Object.keys(errors).length === 0 && !avatarError && Object.keys(fb.serverErrors).length === 0;

  const field = (name: keyof typeof values) => ({
    value: values[name],
    onChange: (v: string) => {
      setValues((s) => ({ ...s, [name]: v }));
      fb.changed(name);
    },
    onBlur: () => fb.blur(name),
    error: fb.show(errors, name),
  });

  const submit = async () => {
    if (!valid || busy) return;
    setBusy(true);
    setFormError(null);
    try {
      await authApi.register({ ...values, avatar });
      notify('Your account is ready. Log in to start trading.');
      navigate('/login', { state: { email: values.email.trim() } });
    } catch (err) {
      if (err instanceof ApiError && Object.keys(err.fields).length > 0) fb.setServerErrors(err.fields);
      else setFormError(err instanceof ApiError ? err.message : 'Something went wrong. Please try again.');
      setBusy(false);
    }
  };

  return (
    <AccountForm
      title="Create Account"
      error={formError}
      onSubmit={submit}
      actions={<button type="submit" className="btn btn-primary" disabled={!valid || busy}>Create Account</button>}
      footer={<>Already have an account? <Link to="/login">Log in</Link></>}
    >
      <AvatarPicker
        user={{ id: 0, username: values.username, avatarVersion: 0 }}
        file={avatar}
        onPick={(f) => { setAvatar(f); fb.changed('avatar'); }}
        error={avatarError}
      />
      <TextField label="Email" type="email" autoComplete="email" autoFocus {...field('email')} />
      <TextField label="User name" autoComplete="nickname" maxLength={40} {...field('username')} />
      <PasswordField label="Password" autoComplete="new-password" {...field('password')} />
      <PasswordField label="Confirm password" autoComplete="new-password" {...field('confirmPassword')} />
    </AccountForm>
  );
}

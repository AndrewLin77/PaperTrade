// EditAccountScreen (Figure 3.4) — change user name, avatar, password and portfolio sharing; the email
// cannot change. Complete and Cancel both return to the previous screen (spec 2.3, 2.31).
import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { validateAvatar, validateEditAccount, type Me } from '@papertrade/shared';
import { ApiError } from '../api/ApiClient';
import { authApi } from '../api/authApi';
import { useAuth } from '../state/AuthContext';
import { useToast } from '../state/ToastContext';
import { useFieldFeedback } from '../hooks/useFieldFeedback';
import AccountForm from '../components/account/AccountForm';
import SharePortfolioCheckbox from '../components/account/SharePortfolioCheckbox';
import TextField from '../components/common/TextField';
import PasswordField from '../components/common/PasswordField';
import AvatarPicker from '../components/common/AvatarPicker';

export default function EditAccountScreen() {
  const { user } = useAuth();
  // RequireAuth guarantees a user; keyed so the form resets if the account changes.
  return user ? <EditAccountForm key={user.id} user={user} /> : null;
}

function EditAccountForm({ user }: { user: Me }) {
  const { setUser } = useAuth();
  const { notify } = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const fb = useFieldFeedback();

  const [values, setValues] = useState({ username: user.username, currentPassword: '', newPassword: '', confirmPassword: '' });
  const [share, setShare] = useState(user.sharePortfolio);
  const [avatar, setAvatar] = useState<File | null>(null);
  const [removeAvatar, setRemoveAvatar] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Back to wherever the user came from; to Portfolio if they typed this address.
  const goBack = () => (location.key !== 'default' ? navigate(-1) : navigate('/portfolio', { replace: true }));

  const errors = validateEditAccount(values);
  const avatarError = fb.serverErrors.avatar ?? (avatar ? validateAvatar(avatar) ?? undefined : undefined);
  // A wrong current password is the one error only the server can find; it does not disable Complete.
  const blocking = Object.keys(fb.serverErrors).filter((f) => f !== 'currentPassword');
  const valid = Object.keys(errors).length === 0 && !avatarError && blocking.length === 0;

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
      const updated = await authApi.updateAccount({
        ...values,
        sharePortfolio: share,
        avatar: avatar ?? (removeAvatar ? 'remove' : null),
      });
      setUser(updated);
      notify('Your account has been updated.');
      goBack();
    } catch (err) {
      if (err instanceof ApiError && Object.keys(err.fields).length > 0) fb.setServerErrors(err.fields);
      else setFormError(err instanceof ApiError ? err.message : 'Something went wrong. Please try again.');
      setBusy(false);
    }
  };

  return (
    <AccountForm
      title="Edit Account"
      error={formError}
      onSubmit={submit}
      actionsLayout="end"
      actions={
        <>
          <button type="button" className="btn btn-secondary" onClick={goBack} disabled={busy}>Cancel</button>
          <button type="submit" className="btn btn-primary" disabled={!valid || busy}>Complete</button>
        </>
      }
    >
      <AvatarPicker
        user={{ ...user, username: values.username || user.username }}
        file={avatar}
        removed={removeAvatar}
        onPick={(f) => { setAvatar(f); if (f) setRemoveAvatar(false); fb.changed('avatar'); }}
        onRemove={() => setRemoveAvatar(true)}
        error={avatarError}
      />
      <TextField label="Email (cannot be changed)" type="email" value={user.email} onChange={() => {}} readOnly />
      <TextField label="User name" autoComplete="nickname" maxLength={40} {...field('username')} />
      <SharePortfolioCheckbox checked={share} onChange={setShare} />
      <PasswordField label="Current password" autoComplete="current-password" {...field('currentPassword')} />
      <PasswordField label="New password" autoComplete="new-password" {...field('newPassword')} />
      <PasswordField label="Confirm new password" autoComplete="new-password" {...field('confirmPassword')} />
    </AccountForm>
  );
}

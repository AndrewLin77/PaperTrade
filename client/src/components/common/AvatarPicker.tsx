// AvatarPicker — avatar preview beside its label and a file chooser (Figures 3.3, 3.4).
import { useEffect, useId, useState } from 'react';
import { AVATAR_TYPES } from '@wolfiehood/shared';
import Avatar, { type AvatarUser } from './Avatar';

interface Props {
  /** Whose avatar this is (for initials, and the current image when nothing new is picked). */
  user: AvatarUser;
  file: File | null;
  /** True when the user has asked to remove their current avatar. */
  removed?: boolean;
  onPick(file: File | null): void;
  onRemove?(): void;
  error?: string;
}

export default function AvatarPicker({ user, file, removed = false, onPick, onRemove, error }: Props) {
  const id = useId();
  const [preview, setPreview] = useState<string | null>(null);

  useEffect(() => {
    if (!file) return setPreview(null);
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const src = preview ?? (removed ? null : undefined); // undefined → the user's current avatar
  const canRemove = onRemove && !file && !removed && user.avatarVersion > 0;

  return (
    <div className={`avatar-picker${error ? ' field-invalid' : ''}`}>
      <Avatar user={user} size={56} src={src} />
      <div className="avatar-picker-body">
        <label htmlFor={id}>Avatar (PNG, JPEG or WebP, under 1 MB)</label>
        <div className="avatar-picker-input">
          <input
            id={id}
            type="file"
            accept={AVATAR_TYPES.join(',')}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? `${id}-error` : undefined}
            onChange={(e) => onPick(e.target.files?.[0] ?? null)}
          />
          {canRemove && <button type="button" className="link-button" onClick={onRemove}>Remove</button>}
        </div>
        {error && <p id={`${id}-error`} className="field-error">{error}</p>}
      </div>
    </div>
  );
}

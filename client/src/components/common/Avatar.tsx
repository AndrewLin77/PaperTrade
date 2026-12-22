// Avatar — the user's image, or their initials on a dark circle; "?" for a guest (Figure 3.2).
import { useEffect, useState } from 'react';
import { avatarUrl } from '../../api/authApi';

export interface AvatarUser {
  id: number;
  username: string;
  avatarVersion: number;
}

export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return '?';
  return (words[0][0] + (words.length > 1 ? words[words.length - 1][0] : '')).toUpperCase();
}

interface Props {
  user: AvatarUser | null;
  size?: number;
  /** Overrides the stored image: a preview URL, or null to show initials. */
  src?: string | null;
}

/**
 * Only two kinds of image URL are ever shown: a local preview from URL.createObjectURL (blob:) and the
 * app's own avatar endpoint. Anything else (javascript:, data:, another site) becomes the initials.
 */
export function safeImageUrl(url: string | null): string | null {
  if (url === null) return null;
  if (url.startsWith('blob:') || url.startsWith('/api/users/')) return url;
  return null;
}

export default function Avatar({ user, size = 36, src }: Props) {
  const url = safeImageUrl(!user ? null : src !== undefined ? src : avatarUrl(user.id, user.avatarVersion));
  const [broken, setBroken] = useState(false);
  useEffect(() => setBroken(false), [url]);

  const style = { width: size, height: size, fontSize: Math.round(size * 0.42) };
  if (url && !broken) return <img className="avatar" style={style} src={url} alt="" onError={() => setBroken(true)} />;
  return (
    <span className="avatar" style={style} aria-hidden="true">
      {user ? initials(user.username) : '?'}
    </span>
  );
}

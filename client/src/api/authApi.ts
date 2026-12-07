// authApi — register, login, logout, me, updateAccount.
import type { Me } from '@wolfiehood/shared';
import { api } from './ApiClient';

export interface RegisterInput {
  email: string;
  username: string;
  password: string;
  confirmPassword: string;
  avatar: File | null;
}

export interface UpdateAccountInput {
  username: string;
  sharePortfolio: boolean;
  currentPassword: string;
  newPassword: string;
  confirmPassword: string;
  /** A new image, 'remove' to delete the current one, or null to keep it. */
  avatar: File | 'remove' | null;
}

export const authApi = {
  me: () => api.get<{ user: Me | null }>('/auth/me').then((r) => r.user),

  login: (email: string, password: string) =>
    api.post<{ user: Me }>('/auth/login', { email, password }).then((r) => r.user),

  logout: () => api.post<void>('/auth/logout'),

  register: (input: RegisterInput) => {
    const form = new FormData();
    form.set('email', input.email);
    form.set('username', input.username);
    form.set('password', input.password);
    form.set('confirmPassword', input.confirmPassword);
    if (input.avatar) form.set('avatar', input.avatar);
    return api.post<{ ok: true }>('/auth/register', form);
  },

  updateAccount: (input: UpdateAccountInput) => {
    const form = new FormData();
    form.set('username', input.username);
    form.set('sharePortfolio', String(input.sharePortfolio));
    form.set('currentPassword', input.currentPassword);
    form.set('newPassword', input.newPassword);
    form.set('confirmPassword', input.confirmPassword);
    if (input.avatar === 'remove') form.set('removeAvatar', 'true');
    else if (input.avatar) form.set('avatar', input.avatar);
    return api.patch<{ user: Me }>('/account', form).then((r) => r.user);
  },
};

/** URL of a user's avatar, or null when they have none. */
export function avatarUrl(userId: number, avatarVersion: number): string | null {
  return avatarVersion > 0 ? `/api/users/${userId}/avatar?v=${avatarVersion}` : null;
}

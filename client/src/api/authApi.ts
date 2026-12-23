// authApi — register, login, logout, me, updateAccount.
import type { Me } from '@papertrade/shared';
import { api, ApiError } from './ApiClient';

interface UploadTicket {
  uploadId: string;
  url: string;
  headers: Record<string, string>;
}

/**
 * Sends an avatar straight to file storage and returns the upload ID to save with the form. The
 * server signs a URL for exactly this type and size; it checks the bytes themselves on save.
 */
async function uploadAvatar(file: File): Promise<string> {
  const ticket = await api.post<UploadTicket>('/uploads/avatar', { contentType: file.type, size: file.size });
  let res: Response;
  try {
    res = await fetch(ticket.url, { method: 'PUT', headers: ticket.headers, body: file });
  } catch {
    res = new Response(null, { status: 0 });
  }
  if (!res.ok) {
    const message = 'The image could not be uploaded. Please try again.';
    throw new ApiError(res.status, 'UPLOAD_FAILED', message, { avatar: message });
  }
  return ticket.uploadId;
}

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

  register: async ({ avatar, ...fields }: RegisterInput) => {
    const avatarUpload = avatar ? await uploadAvatar(avatar) : undefined;
    return api.post<{ ok: true }>('/auth/register', { ...fields, avatarUpload });
  },

  updateAccount: async ({ avatar, ...fields }: UpdateAccountInput) => {
    const avatarUpload = avatar instanceof File ? await uploadAvatar(avatar) : undefined;
    return api
      .patch<{ user: Me }>('/account', { ...fields, avatarUpload, removeAvatar: avatar === 'remove' })
      .then((r) => r.user);
  },
};

/** URL of a user's avatar, or null when they have none. */
export function avatarUrl(userId: number, avatarVersion: number): string | null {
  return avatarVersion > 0 ? `/api/users/${userId}/avatar?v=${avatarVersion}` : null;
}

import { describe, expect, it } from 'vitest';
import type { Me } from '../../shared/src/api';
import type { Hasher } from '../../server/src/adapters/PasswordHasher';
import { AuthService } from '../../server/src/services/AuthService';
import type { UserRepository } from '../../server/src/repositories/UserRepository';

// In-memory stand-ins: no database, no bcrypt.
const hasher: Hasher = {
  hash: async (pw) => `hashed:${pw}`,
  verify: async (pw, hash) => hash === `hashed:${pw}`,
};

function fakeUsers() {
  const rows: (Me & { passwordHash: string })[] = [];
  const repo = {
    withTx: () => repo,
    create: async (u: { email: string; username: string; passwordHash: string }) => {
      if (rows.some((r) => r.email.toLowerCase() === u.email.toLowerCase())) return null;
      rows.push({ id: rows.length + 1, email: u.email, username: u.username, passwordHash: u.passwordHash, sharePortfolio: true, avatarVersion: 0 });
      return rows.length;
    },
    findById: async (id: number) => {
      const r = rows.find((x) => x.id === id);
      if (!r) return null;
      const { passwordHash: _ph, ...me } = r;
      return me;
    },
    findCredentials: async (email: string) => {
      const r = rows.find((x) => x.email.toLowerCase() === email.toLowerCase());
      return r ? { id: r.id, passwordHash: r.passwordHash } : null;
    },
    passwordHash: async (id: number) => rows.find((x) => x.id === id)?.passwordHash ?? null,
    update: async (id: number, p: { username?: string; passwordHash?: string; sharePortfolio?: boolean }) => {
      const r = rows.find((x) => x.id === id)!;
      Object.assign(r, Object.fromEntries(Object.entries(p).filter(([, v]) => v !== undefined)));
    },
    nextAvatarVersion: async () => 1,
    clearAvatar: async () => {},
  };
  return { rows, repo: repo as unknown as UserRepository };
}

const db = { transaction: <T>(fn: (tx: any) => Promise<T>) => fn({}) };
const joe = { email: 'joe@shmo.com', username: 'Joe Shmo', password: 'JoeShmo123', confirmPassword: 'JoeShmo123' };

function setup() {
  const users = fakeUsers();
  return { ...users, auth: new AuthService(db as any, users.repo, hasher) };
}

describe('AuthService', () => {
  it('stores only a hash of the password', async () => {
    const { auth, rows } = setup();
    await auth.register(joe);
    expect(rows[0].passwordHash).toBe('hashed:JoeShmo123');
    expect(JSON.stringify(await auth.me(1))).not.toContain('JoeShmo123');
  });

  it('refuses a second account with the same email, in any case', async () => {
    const { auth } = setup();
    await auth.register(joe);
    await expect(auth.register({ ...joe, email: 'JOE@shmo.com', username: 'Other' })).rejects.toMatchObject({ status: 409, fields: { email: expect.any(String) } });
  });

  it('allows the same user name twice', async () => {
    const { auth } = setup();
    await auth.register(joe);
    await expect(auth.register({ ...joe, email: 'joe2@shmo.com' })).resolves.toBe(2);
  });

  it('rejects improper fields with a message for each', async () => {
    const { auth } = setup();
    await expect(auth.register({ email: 'x', username: '  ', password: 'short', confirmPassword: 'other' }))
      .rejects.toMatchObject({ status: 400, fields: { email: expect.any(String), username: expect.any(String), password: expect.any(String), confirmPassword: expect.any(String) } });
  });

  it('gives the same error for an unknown email and a wrong password', async () => {
    const { auth } = setup();
    await auth.register(joe);
    const unknown = await auth.login('nobody@x.com', 'JoeShmo123').catch((e) => e);
    const wrong = await auth.login('joe@shmo.com', 'wrongpass').catch((e) => e);
    expect(unknown.status).toBe(401);
    expect(unknown.message).toBe(wrong.message);
    await expect(auth.login(' Joe@Shmo.com ', 'JoeShmo123')).resolves.toMatchObject({ id: 1, username: 'Joe Shmo' });
  });

  it('needs the right current password to change the password', async () => {
    const { auth } = setup();
    await auth.register(joe);
    const edit = { username: 'Joseph Shmo', newPassword: 'newpass123', confirmPassword: 'newpass123' };
    await expect(auth.updateAccount(1, { ...edit, currentPassword: 'wrong' })).rejects.toMatchObject({ fields: { currentPassword: expect.any(String) } });
    await expect(auth.updateAccount(1, { ...edit, currentPassword: 'JoeShmo123', sharePortfolio: false }))
      .resolves.toMatchObject({ username: 'Joseph Shmo', sharePortfolio: false });
    await expect(auth.login('joe@shmo.com', 'newpass123')).resolves.toMatchObject({ id: 1 });
  });

  it('changes the user name without touching the password', async () => {
    const { auth } = setup();
    await auth.register(joe);
    await auth.updateAccount(1, { username: 'Joseph', newPassword: '', confirmPassword: '', currentPassword: '' });
    await expect(auth.login('joe@shmo.com', 'JoeShmo123')).resolves.toMatchObject({ username: 'Joseph' });
  });
});

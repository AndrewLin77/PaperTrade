import { describe, expect, it } from 'vitest';
import {
  isChangingPassword, parseShares, validateAvatar, validateComment, validateCreateAccount, validateEditAccount,
  validateEmail, validatePassword, validateShares, validateUsername,
} from '../../shared/src/validators';

describe('validators', () => {
  it('checks email', () => {
    expect(validateEmail('joe@shmo.com')).toBeNull();
    for (const bad of ['', 'joe', 'joe@', 'joe@shmo', 'jo e@shmo.com']) expect(validateEmail(bad)).not.toBeNull();
  });

  it('requires a user name that is not all whitespace (names need not be unique)', () => {
    expect(validateUsername('Joe Shmo')).toBeNull();
    expect(validateUsername('   ')).not.toBeNull();
    expect(validateUsername('x'.repeat(41))).not.toBeNull();
  });

  it('requires passwords of at least 8 characters', () => {
    expect(validatePassword('12345678')).toBeNull();
    expect(validatePassword('1234567')).not.toBeNull();
    expect(validatePassword('é'.repeat(40))).not.toBeNull(); // 80 bytes > bcrypt's 72
  });

  it('accepts PNG, JPEG or WebP avatars under 1 MB, from a browser File or multer', () => {
    expect(validateAvatar({ type: 'image/png', size: 500_000 })).toBeNull();
    expect(validateAvatar({ mimetype: 'image/webp', size: 1000 })).toBeNull();
    expect(validateAvatar({ type: 'image/gif', size: 1000 })).toMatch(/PNG, JPEG or WebP/);
    expect(validateAvatar({ type: 'image/jpeg', size: 1024 * 1024 })).toMatch(/under 1 MB/);
  });

  it('refuses blank or overlong comments', () => {
    expect(validateComment('Owls are underrated.')).toBeNull();
    expect(validateComment('  \n ')).not.toBeNull();
    expect(validateComment('x'.repeat(1000))).toBeNull();
    expect(validateComment('x'.repeat(1001))).not.toBeNull();
  });

  it('parses only whole positive share counts', () => {
    expect(parseShares(' 10 ')).toBe(10);
    for (const bad of ['', '0', '1.5', '-3', '1e3', 'ten']) expect(parseShares(bad)).toBeNull();
    expect(validateShares(10)).toBeNull();
    expect(validateShares('1.5')).not.toBeNull();
    expect(validateShares(1.5)).not.toBeNull();
  });

  it('reports every bad Create Account field at once', () => {
    expect(validateCreateAccount({ email: 'joe@shmo.com', username: 'Joe Shmo', password: 'JoeShmo123', confirmPassword: 'JoeShmo123' })).toEqual({});
    expect(Object.keys(validateCreateAccount({ email: 'x', username: ' ', password: 'short', confirmPassword: 'other' })).sort())
      .toEqual(['confirmPassword', 'email', 'password', 'username']);
  });

  it('only checks passwords on Edit Account when changing them', () => {
    expect(validateEditAccount({ username: 'Joseph Shmo', newPassword: '', confirmPassword: '', currentPassword: '' })).toEqual({});
    expect(Object.keys(validateEditAccount({ username: 'J', newPassword: 'newpass123', confirmPassword: 'newpass123', currentPassword: '' })))
      .toEqual(['currentPassword']);
  });

  it('treats any typed new or confirm password as a password change', () => {
    expect(isChangingPassword({ newPassword: '', confirmPassword: '' })).toBe(false);
    expect(isChangingPassword({ newPassword: 'newpass123', confirmPassword: '' })).toBe(true);
    expect(isChangingPassword({ newPassword: '', confirmPassword: 'newpass123' })).toBe(true);
  });
});

// PasswordHasher — Adapter over bcryptjs. Passwords are only ever stored as this hash (spec 2.1).
// Services depend on the Hasher interface, so tests can swap in a fast fake.
import bcrypt from 'bcryptjs';

export interface Hasher {
  hash(password: string): Promise<string>;
  verify(password: string, hash: string): Promise<boolean>;
}

export class PasswordHasher implements Hasher {
  constructor(private readonly rounds = 10) {}

  hash(password: string): Promise<string> {
    return bcrypt.hash(password, this.rounds);
  }

  verify(password: string, hash: string): Promise<boolean> {
    return bcrypt.compare(password, hash);
  }
}

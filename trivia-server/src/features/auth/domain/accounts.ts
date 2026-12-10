import {
  isValidEmail,
  isValidSignUp,
  MAX_PASSWORD_LENGTH,
  normalizeEmail,
  type AuthError,
} from '../../../core/client-domain';
import type { OrganizerRepository } from './organizer-repository';
import type { PasswordHasher } from './password-hasher';

export type AccountResult =
  { ok: true; id: string; email: string } | { ok: false; error: AuthError };

export class Accounts {
  constructor(
    private readonly organizers: OrganizerRepository,
    private readonly hasher: PasswordHasher,
  ) {}

  async signUp(typedEmail: string, password: string): Promise<AccountResult> {
    const email = normalizeEmail(typedEmail);
    if (!isValidSignUp(email, password)) return { ok: false, error: 'invalid-input' };
    const id = await this.organizers.create(email, await this.hasher.hash(password));
    return id ? { ok: true, id, email } : { ok: false, error: 'duplicate-email' };
  }

  /** The same answer for an unknown email and a wrong password. */
  async logIn(typedEmail: string, password: string): Promise<AccountResult> {
    const email = normalizeEmail(typedEmail);
    const refused = { ok: false, error: 'invalid-credentials' } as const;
    if (password.length > MAX_PASSWORD_LENGTH) return refused;
    const found = isValidEmail(email) ? await this.organizers.findByEmail(email) : undefined;
    const matches = await this.hasher.verify(found?.passwordHash, password);
    return found && matches ? { ok: true, id: found.id, email } : refused;
  }
}

import { Injectable } from '@nestjs/common';
import { hash, verify } from '@node-rs/argon2';
import type { PasswordHasher } from '../domain/password-hasher';

/** argon2id (the library's default algorithm) with OWASP's minimum parameters. */
const OPTIONS = { memoryCost: 19_456, timeCost: 2, parallelism: 1 };

@Injectable()
export class Argon2PasswordHasher implements PasswordHasher {
  private decoy?: Promise<string>;

  hash(password: string): Promise<string> {
    return hash(password, OPTIONS);
  }

  async verify(stored: string | null | undefined, password: string): Promise<boolean> {
    if (stored) return verify(stored, password);
    this.decoy ??= this.hash('no account has this password');
    await verify(await this.decoy, password);
    return false;
  }
}

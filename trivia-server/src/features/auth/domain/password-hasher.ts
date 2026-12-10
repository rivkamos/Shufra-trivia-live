export interface PasswordHasher {
  hash(password: string): Promise<string>;
  /** Without a hash, answers false after as much work, so timing does not tell the two apart. */
  verify(hash: string | null | undefined, password: string): Promise<boolean>;
}

export const PASSWORD_HASHER = Symbol('PASSWORD_HASHER');

export interface Account {
  readonly id: string;
  readonly email: string;
  readonly emailVerified: boolean;
  readonly googleSub?: string;
}

export interface AccountRepository {
  findByGoogleSub(sub: string): Promise<Account | undefined>;
  findByEmail(email: string): Promise<Account | undefined>;
  /** Creates a verified account; undefined when the email or Google id is already taken. */
  createFromGoogle(email: string, sub: string): Promise<Account | undefined>;
  linkGoogle(accountId: string, sub: string): Promise<void>;
}

export interface SessionRepository {
  create(tokenHash: string, accountId: string, expiresAt: Date): Promise<void>;
  /** The account of a session that has not expired. */
  findAccount(tokenHash: string): Promise<Account | undefined>;
  delete(tokenHash: string): Promise<void>;
}

export const ACCOUNTS = Symbol('ACCOUNTS');
export const SESSION_REPOSITORY = Symbol('SESSION_REPOSITORY');

export interface GoogleAccount {
  readonly id: string;
  readonly emailVerified: boolean;
  readonly googleSub: string | null;
}

export interface GoogleAccountRepository {
  findByGoogleSub(sub: string): Promise<GoogleAccount | undefined>;
  findByEmail(email: string): Promise<GoogleAccount | undefined>;
  /** Creates a verified account with no password; undefined when the email or id is taken. */
  createFromGoogle(email: string, sub: string): Promise<GoogleAccount | undefined>;
  linkGoogle(accountId: string, sub: string): Promise<void>;
}

export const GOOGLE_ACCOUNTS = Symbol('GOOGLE_ACCOUNTS');

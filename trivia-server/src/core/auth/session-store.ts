/** Who a request comes from. `id` is what feature tables reference as their owner. */
export interface SignedInOrganizer {
  readonly id: string;
  readonly email: string;
}

export interface NewSession {
  readonly token: string;
  readonly expiresAt: Date;
}

export interface SessionStore {
  start(organizerId: string): Promise<NewSession>;
  /** Undefined for a token that is unknown, ended or expired. */
  find(token: string): Promise<SignedInOrganizer | undefined>;
  end(token: string): Promise<void>;
}

export const SESSIONS = Symbol('SESSIONS');

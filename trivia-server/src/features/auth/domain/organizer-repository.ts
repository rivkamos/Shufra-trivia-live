export interface StoredOrganizer {
  readonly id: string;
  /** Null for an account without a password. */
  readonly passwordHash: string | null;
}

export interface OrganizerRepository {
  /** The new id, or undefined when the email is taken. `email` is already normalized. */
  create(email: string, passwordHash: string): Promise<string | undefined>;
  findByEmail(email: string): Promise<StoredOrganizer | undefined>;
}

export const ORGANIZERS = Symbol('ORGANIZERS');

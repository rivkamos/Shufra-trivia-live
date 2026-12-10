/** Account rules, enforced by the mock gateway and by the server. */

/** Shortest password an organizer account accepts. */
export const MIN_PASSWORD_LENGTH = 6;
/** Longest password; bounds what the server has to hash. */
export const MAX_PASSWORD_LENGTH = 128;
export const MAX_EMAIL_LENGTH = 254;
/** Header the server requires on every request that changes something (CSRF protection). */
export const CSRF_HEADER = 'x-csrf-protection';

const EMAIL_PATTERN = /^[^\s@\p{Cc}]+@[^\s@\p{Cc}]+\.[^\s@\p{Cc}]+$/u;

/** One email is one account, however it was typed. */
export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function isValidEmail(email: string): boolean {
  return email.length <= MAX_EMAIL_LENGTH && EMAIL_PATTERN.test(email);
}

/** `email` is already normalized. */
export function isValidSignUp(email: string, password: string): boolean {
  return (
    isValidEmail(email) &&
    password.length >= MIN_PASSWORD_LENGTH &&
    password.length <= MAX_PASSWORD_LENGTH
  );
}

/** Why a Google sign-in failed. The server returns it to the client as `/?authError=<code>`. */
export const GOOGLE_AUTH_ERRORS = [
  'google-cancelled',
  'google-failed',
  'google-unavailable',
  'google-email-taken',
] as const;
export type GoogleAuthError = (typeof GOOGLE_AUTH_ERRORS)[number];

/** Shortest password an organizer account accepts. */
export const MIN_PASSWORD_LENGTH = 6;

/** Why a Google sign-in failed. The server returns it to the client as `/?authError=<code>`. */
export const GOOGLE_AUTH_ERRORS = [
  'google-cancelled',
  'google-failed',
  'google-unavailable',
  'google-email-taken',
] as const;
export type GoogleAuthError = (typeof GOOGLE_AUTH_ERRORS)[number];

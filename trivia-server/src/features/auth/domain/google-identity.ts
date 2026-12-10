export interface GoogleOAuthConfig {
  readonly clientId: string;
  readonly clientSecret: string;
  /** The public address of /auth/google/callback, exactly as registered in Google Cloud. */
  readonly redirectUri: string;
  /** Google's token endpoint; only tests replace it. */
  readonly tokenEndpoint?: string;
}

export interface GoogleIdentity {
  readonly sub: string;
  readonly email: string;
  /** Google runs the mailbox (Gmail or Workspace), so its verification is current. */
  readonly authoritative: boolean;
}

export interface TokenExchange {
  /** Trades an authorization code for the claims of the ID token. */
  idTokenClaims(code: string, codeVerifier: string): Promise<Record<string, unknown>>;
}

export const TOKEN_EXCHANGE = Symbol('TOKEN_EXCHANGE');

const ISSUERS: readonly unknown[] = ['https://accounts.google.com', 'accounts.google.com'];

/**
 * The OpenID Connect checks on an ID token received straight from Google's token endpoint over TLS,
 * which is why its signature is not checked again (OIDC Core 3.1.3.7). A token that arrives any
 * other way must not be passed here.
 */
export function identityFrom(
  claims: Record<string, unknown>,
  expected: { readonly clientId: string; readonly nonce: string },
  now = Date.now(),
): GoogleIdentity | undefined {
  const { iss, aud, exp, nonce, sub, email, email_verified: verified } = claims;
  if (!ISSUERS.includes(iss) || aud !== expected.clientId || nonce !== expected.nonce) return;
  if (typeof exp !== 'number' || exp * 1000 <= now) return;
  if (typeof sub !== 'string' || !sub || typeof email !== 'string' || verified !== true) return;
  const address = email.trim().toLowerCase();
  const authoritative = address.endsWith('@gmail.com') || typeof claims['hd'] === 'string';
  return { sub, email: address, authoritative };
}

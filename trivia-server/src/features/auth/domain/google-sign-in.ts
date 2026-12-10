import type { GoogleAuthError } from '../../../core/client-domain';
import { createHash, randomBytes } from 'node:crypto';
import type { GoogleAccount, GoogleAccountRepository } from './google-account-repository';
import {
  identityFrom,
  type GoogleIdentity,
  type GoogleOAuthConfig,
  type TokenExchange,
} from './google-identity';

const randomToken = (): string => randomBytes(32).toString('base64url');
const sha256 = (value: string): string => createHash('sha256').update(value).digest('base64url');

const AUTHORIZATION_ENDPOINT = 'https://accounts.google.com/o/oauth2/v2/auth';

export interface CallbackParams {
  readonly code?: unknown;
  readonly state?: unknown;
  readonly error?: unknown;
}

export type SignInResult =
  | { readonly ok: true; readonly accountId: string }
  | { readonly ok: false; readonly error: GoogleAuthError };

/** The OAuth 2.0 authorization code flow with PKCE. */
export class GoogleSignIn {
  constructor(
    private readonly config: GoogleOAuthConfig,
    private readonly exchange: TokenExchange,
    private readonly accounts: GoogleAccountRepository,
  ) {}

  /** Where to send the browser, and the secrets it must bring back to the callback. */
  start(): { url: string; flow: string } {
    const [state, verifier, nonce] = [randomToken(), randomToken(), randomToken()];
    const url = new URL(AUTHORIZATION_ENDPOINT);
    url.search = new URLSearchParams({
      response_type: 'code',
      client_id: this.config.clientId,
      redirect_uri: this.config.redirectUri,
      scope: 'openid email',
      state,
      nonce,
      code_challenge: sha256(verifier),
      code_challenge_method: 'S256',
      prompt: 'select_account',
    }).toString();
    return { url: url.href, flow: [state, verifier, nonce].join('.') };
  }

  async finish(params: CallbackParams, flow: string | undefined): Promise<SignInResult> {
    const [state, verifier, nonce] = flow?.split('.') ?? [];
    // Checked first: without the matching state, this request was not started by this browser.
    if (!state || !verifier || !nonce || params.state !== state) return failed('google-failed');
    if (params.error === 'access_denied') return failed('google-cancelled');
    if (typeof params.code !== 'string') return failed('google-failed');

    const claims = await this.exchange.idTokenClaims(params.code, verifier);
    const identity = identityFrom(claims, { clientId: this.config.clientId, nonce });
    if (!identity) return failed('google-failed');

    const account = await this.accountFor(identity);
    if (!account) return failed('google-email-taken');
    return { ok: true, accountId: account.id };
  }

  /**
   * One email is one account. An existing account is joined only when its address was verified too;
   * otherwise someone who registered another person's address first would keep access to it.
   */
  private async accountFor({
    sub,
    email,
    authoritative,
  }: GoogleIdentity): Promise<GoogleAccount | undefined> {
    const linked = await this.accounts.findByGoogleSub(sub);
    if (linked) return linked;
    const created = await this.accounts.createFromGoogle(email, sub);
    if (created) return created;
    const existing = await this.accounts.findByEmail(email);
    // The same person signing in twice at once: the other request has just created the account.
    if (existing?.googleSub === sub) return existing;
    if (!authoritative || !existing?.emailVerified || existing.googleSub) return undefined;
    await this.accounts.linkGoogle(existing.id, sub);
    return existing;
  }
}

function failed(error: GoogleAuthError): SignInResult {
  return { ok: false, error };
}

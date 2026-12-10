import type { GoogleOAuthConfig, TokenExchange } from '../domain/google-identity';

const TOKEN_ENDPOINT = 'https://oauth2.googleapis.com/token';
const TIMEOUT_MS = 10_000;

export class GoogleTokenExchange implements TokenExchange {
  constructor(private readonly config: GoogleOAuthConfig) {}

  async idTokenClaims(code: string, codeVerifier: string): Promise<Record<string, unknown>> {
    const response = await fetch(this.config.tokenEndpoint ?? TOKEN_ENDPOINT, {
      method: 'POST',
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        code,
        code_verifier: codeVerifier,
        client_id: this.config.clientId,
        client_secret: this.config.clientSecret,
        redirect_uri: this.config.redirectUri,
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    // The body is not included: it can echo credentials, and this message is logged.
    if (!response.ok) throw new Error(`Google token endpoint answered ${response.status}`);
    const { id_token: idToken } = (await response.json()) as { id_token?: unknown };
    if (typeof idToken !== 'string') throw new Error('Google sent no ID token');
    const payload = Buffer.from(idToken.split('.')[1] ?? '', 'base64url').toString('utf8');
    return JSON.parse(payload) as Record<string, unknown>;
  }
}

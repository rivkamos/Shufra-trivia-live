import { AuthResult, Organizer } from '../domain/model';
import { MockDataGateway } from './mock-data-gateway';

/**
 * Real Google sign-in against trivia-server; all other data is still the mock. The server owns the
 * session (an HttpOnly cookie this code cannot read), so it is asked who is signed in.
 */
export class GoogleAuthDataGateway extends MockDataGateway {
  /** Set while the server holds a session for this browser. */
  private serverSession = false;

  constructor(
    private readonly api: string,
    private readonly http: typeof fetch = (input, init) => fetch(input, init),
    private readonly navigate: (url: string) => void = (url) => location.assign(url),
  ) {
    super();
  }

  override loginWithGoogle(): Promise<AuthResult> {
    this.navigate(`${this.api}/google`);
    // The page is being left; there is no result to give.
    return new Promise<AuthResult>(() => undefined);
  }

  override async currentOrganizer(): Promise<Organizer | undefined> {
    const local = await super.currentOrganizer();
    if (local) return local;
    try {
      const response = await this.http(`${this.api}/me`);
      if (!response.ok) return undefined;
      const { email } = (await response.json()) as { email?: unknown };
      if (typeof email !== 'string') return undefined;
      this.signInVerified(email);
      this.serverSession = true;
      return super.currentOrganizer();
    } catch {
      // No server: password sign-in (still the mock) keeps working.
      return undefined;
    }
  }

  /** Rejects, still signed in, when the server could not end its session. */
  override async logout(): Promise<void> {
    if (this.serverSession) {
      const response = await this.http(`${this.api}/logout`, { method: 'POST' });
      if (!response.ok) throw new Error('logout failed');
      this.serverSession = false;
    }
    await super.logout();
  }
}

import { Inject, Injectable, type CanActivate, type ExecutionContext } from '@nestjs/common';
import { apiError } from '../api-error';
import { sessionTokenFrom } from './session-cookie';
import { SESSIONS, type SessionStore, type SignedInOrganizer } from './session-store';

export interface AuthenticatedRequest {
  readonly headers: { readonly cookie?: string };
  organizer?: SignedInOrganizer;
}

/**
 * `@UseGuards(AuthGuard)` on a controller: only a signed-in organizer gets through, and
 * `@CurrentOrganizer()` says who. Everyone else gets 401 { ok: false, error: 'not-signed-in' }.
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(@Inject(SESSIONS) private readonly sessions: SessionStore) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const token = sessionTokenFrom(request.headers.cookie);
    request.organizer = token ? await this.sessions.find(token) : undefined;
    if (!request.organizer) throw apiError(401, 'not-signed-in');
    return true;
  }
}

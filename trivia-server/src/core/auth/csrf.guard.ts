import { Injectable, type CanActivate, type ExecutionContext } from '@nestjs/common';
import { apiError } from '../api-error';
import { CSRF_HEADER } from '../client-domain';

/**
 * Every request that can change something must carry this header, with any value. Another site
 * cannot send it: a form cannot set headers, and a script would need a CORS preflight, which this
 * server never grants. SameSite=Lax on the session cookie is the second line.
 */
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

@Injectable()
export class CsrfGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context
      .switchToHttp()
      .getRequest<{ method: string; headers: Record<string, unknown> }>();
    if (SAFE_METHODS.has(request.method) || request.headers[CSRF_HEADER]) return true;
    throw apiError(403, 'csrf');
  }
}

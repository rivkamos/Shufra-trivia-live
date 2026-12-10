import type { INestApplication } from '@nestjs/common';
import { json, type NextFunction, type Request, type Response } from 'express';
import { passesCsrfCheck } from '../../../core/auth/csrf.guard';
import { sessionTokenFrom } from '../../../core/auth/session-cookie';
import { SESSIONS, type SessionStore } from '../../../core/auth/session-store';

/**
 * Room for a full list with the longest names. Every other route, and any request the guards are
 * going to refuse, keeps the general limit (app.ts).
 */
const IMPORT_BODY_LIMIT = '2mb';

/** Call before the general body parser: the first parser to read a body wins. */
export function acceptLargeImports(app: INestApplication): void {
  const parse = json({ limit: IMPORT_BODY_LIMIT });
  const sessions = app.get<SessionStore>(SESSIONS);

  // Body parsing comes before the guards, so their checks are made here as well.
  const allowed = async (request: Request): Promise<boolean> => {
    const token = sessionTokenFrom(request.headers.cookie);
    return passesCsrfCheck(request) && !!token && !!(await sessions.find(token));
  };

  // Wrapped: Nest skips its own JSON parser when it finds one under the same function name.
  app.use(
    '/api/participant-lists/:listId/import',
    (request: Request, response: Response, next: NextFunction) => {
      // A failed session lookup is left to the guard, which meets the same failure.
      allowed(request).then(
        (large) => (large ? parse(request, response, next) : next()),
        () => next(),
      );
    },
  );
}

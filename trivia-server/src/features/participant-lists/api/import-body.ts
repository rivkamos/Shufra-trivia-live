import type { INestApplication } from '@nestjs/common';
import { json, type NextFunction, type Request, type Response } from 'express';

/** Room for some 25,000 rows. Every other route keeps the default of 100kb. */
const IMPORT_BODY_LIMIT = '2mb';

/** Call before the app is initialized: the first parser to read a body wins. */
export function acceptLargeImports(app: INestApplication): void {
  const parse = json({ limit: IMPORT_BODY_LIMIT });
  // Wrapped: Nest skips its own JSON parser when it finds one under the same function name.
  app.use(
    '/api/participant-lists/:listId/import',
    (request: Request, response: Response, next: NextFunction) => parse(request, response, next),
  );
}

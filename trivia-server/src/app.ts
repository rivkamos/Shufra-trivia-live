import 'reflect-metadata';
import type { INestApplication, NestApplicationOptions } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { json, type NextFunction, type Request, type Response } from 'express';
import { AppModule } from './app.module';
import type { AppConfig } from './config/env';
import { acceptLargeImports } from './features/participant-lists/api/import-body';

/** Room for a question with its image; Express allows only 100kb unless told otherwise. */
const MAX_JSON_BODY = '1mb';

/** The application as production runs it, not yet listening. Tests use it too. */
export async function createApp(
  config: AppConfig,
  options: NestApplicationOptions = {},
): Promise<INestApplication> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule.forRoot(config), options);
  // Only the games' routes carry images. Registered before init, so it parses ahead of Nest's own
  // 100kb parser; wrapped, because Nest skips its parser when it finds one of the same name.
  const parseGameBody = json({ limit: MAX_JSON_BODY });
  app.use('/api/games', (request: Request, response: Response, next: NextFunction) =>
    parseGameBody(request, response, next),
  );
  // Decides whose address request.ip is, which the rate limits count by.
  app.set('trust proxy', config.trustProxy ?? false);
  // The client's dev proxy forwards /api, so both share one origin.
  app.setGlobalPrefix('api', { exclude: ['health'] });
  app.enableShutdownHooks();
  acceptLargeImports(app);
  return app;
}

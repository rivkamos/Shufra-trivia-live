import 'reflect-metadata';
import type { INestApplication, NestApplicationOptions } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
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
  // Before the general parser: the first one to read a body wins.
  acceptLargeImports(app);
  app.useBodyParser('json', { limit: MAX_JSON_BODY });
  // Decides whose address request.ip is, which the rate limits count by.
  app.set('trust proxy', config.trustProxy ?? false);
  // The client's dev proxy forwards /api, so both share one origin.
  app.setGlobalPrefix('api', { exclude: ['health'] });
  app.enableShutdownHooks();
  return app;
}

import 'reflect-metadata';
import type { INestApplication, NestApplicationOptions } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import type { AppConfig } from './config/env';
import { acceptLargeImports } from './features/participant-lists/api/import-body';

/** The application as production runs it, not yet listening. Tests use it too. */
export async function createApp(
  config: AppConfig,
  options: NestApplicationOptions = {},
): Promise<INestApplication> {
  const app = await NestFactory.create(AppModule.forRoot(config), options);
  // The client's dev proxy forwards /api, so both share one origin.
  app.setGlobalPrefix('api', { exclude: ['health'] });
  app.enableShutdownHooks();
  acceptLargeImports(app);
  return app;
}

import { Module, type DynamicModule } from '@nestjs/common';
import type { AppConfig } from './config/env';
import { AuthCoreModule } from './core/auth/auth-core.module';
import { DatabaseModule } from './core/database/database.module';
import { AuthModule } from './features/auth/auth.module';
import { GamesModule } from './features/games/games.module';
import { HealthModule } from './features/health/health.module';
import { ParticipantListsModule } from './features/participant-lists/participant-lists.module';

@Module({})
export class AppModule {
  static forRoot(config: AppConfig): DynamicModule {
    return {
      module: AppModule,
      imports: [
        DatabaseModule.forRoot(config.databaseUrl),
        AuthCoreModule.forRoot(config.secureCookies ?? true),
        HealthModule,
        AuthModule.forRoot(config.google),
        GamesModule,
        ParticipantListsModule,
      ],
    };
  }
}

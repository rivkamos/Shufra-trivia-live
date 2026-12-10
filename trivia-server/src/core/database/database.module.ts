import { Global, Module, type DynamicModule } from '@nestjs/common';
import { DATABASE } from './database';
import { PgDatabase } from './pg-database';

/** Global: features inject DATABASE without importing this module. */
@Global()
@Module({})
export class DatabaseModule {
  static forRoot(databaseUrl: string): DynamicModule {
    return {
      module: DatabaseModule,
      providers: [{ provide: DATABASE, useFactory: () => new PgDatabase(databaseUrl) }],
      exports: [DATABASE],
    };
  }
}

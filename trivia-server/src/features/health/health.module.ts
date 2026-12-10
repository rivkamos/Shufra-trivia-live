import { Module } from '@nestjs/common';
import { HealthController } from './api/health.controller';
import { PgDatabaseProbe } from './data/pg-database-probe';
import { DATABASE_PROBE } from './domain/health';

@Module({
  controllers: [HealthController],
  providers: [{ provide: DATABASE_PROBE, useClass: PgDatabaseProbe }],
})
export class HealthModule {}

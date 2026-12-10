import { Controller, Get, Inject, ServiceUnavailableException } from '@nestjs/common';
import {
  checkHealth,
  DATABASE_PROBE,
  type DatabaseProbe,
  type HealthReport,
} from '../domain/health';

@Controller('health')
export class HealthController {
  constructor(@Inject(DATABASE_PROBE) private readonly probe: DatabaseProbe) {}

  @Get()
  async health(): Promise<HealthReport> {
    const report = await checkHealth(this.probe);
    if (report.status === 'error') throw new ServiceUnavailableException(report);
    return report;
  }
}

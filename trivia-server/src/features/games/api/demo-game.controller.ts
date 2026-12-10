import { Controller, Get } from '@nestjs/common';
import { demoGame } from '../../../core/client-domain';

/** Public: the demo needs no account. */
@Controller('demo-game')
export class DemoGameController {
  @Get()
  get() {
    return { ok: true, game: demoGame() };
  }
}

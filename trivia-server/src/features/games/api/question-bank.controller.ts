import { Controller, Get, Inject, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../../../core/auth/auth.guard';
import { CurrentOrganizer } from '../../../core/auth/current-organizer.decorator';
import type { SignedInOrganizer } from '../../../core/auth/session-store';
import { Games } from '../domain/games';

@Controller('question-bank')
@UseGuards(AuthGuard)
export class QuestionBankController {
  constructor(@Inject(Games) private readonly games: Games) {}

  @Get()
  async list(@CurrentOrganizer() { id }: SignedInOrganizer) {
    return { ok: true, bank: await this.games.listBank(id) };
  }
}

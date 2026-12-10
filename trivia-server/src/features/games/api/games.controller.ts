import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  Post,
  Put,
  UseGuards,
} from '@nestjs/common';
import { apiError } from '../../../core/api-error';
import { AuthGuard } from '../../../core/auth/auth.guard';
import { CurrentOrganizer } from '../../../core/auth/current-organizer.decorator';
import type { SignedInOrganizer } from '../../../core/auth/session-store';
import { Games } from '../domain/games';
import { accepted } from './refusal';
import { bankIds, direction, newGameInput, questionIndex, questionInput } from './request-body';

@Controller('games')
@UseGuards(AuthGuard)
export class GamesController {
  constructor(@Inject(Games) private readonly games: Games) {}

  @Get()
  async list(@CurrentOrganizer() { id }: SignedInOrganizer) {
    return { ok: true, games: await this.games.list(id) };
  }

  @Post()
  async create(@CurrentOrganizer() { id }: SignedInOrganizer, @Body() body: unknown) {
    return accepted(await this.games.create(id, newGameInput(body)));
  }

  @Post(':gameId/duplicate')
  async duplicate(@CurrentOrganizer() { id }: SignedInOrganizer, @Param('gameId') gameId: string) {
    return accepted(await this.games.duplicate(id, gameId));
  }

  @Get(':gameId/playable')
  async playable(@CurrentOrganizer() { id }: SignedInOrganizer, @Param('gameId') gameId: string) {
    const game = await this.games.playable(id, gameId);
    if (!game) throw apiError(404, 'not-found');
    return { ok: true, game };
  }

  @Post(':gameId/questions')
  async addQuestion(
    @CurrentOrganizer() { id }: SignedInOrganizer,
    @Param('gameId') gameId: string,
    @Body() body: unknown,
  ) {
    return accepted(await this.games.addQuestion(id, gameId, questionInput(body)));
  }

  @Put(':gameId/questions/:index')
  async updateQuestion(
    @CurrentOrganizer() { id }: SignedInOrganizer,
    @Param('gameId') gameId: string,
    @Param('index') index: string,
    @Body() body: unknown,
  ) {
    const at = questionIndex(index);
    return accepted(await this.games.updateQuestion(id, gameId, at, questionInput(body)));
  }

  @Delete(':gameId/questions/:index')
  async deleteQuestion(
    @CurrentOrganizer() { id }: SignedInOrganizer,
    @Param('gameId') gameId: string,
    @Param('index') index: string,
  ) {
    return accepted(await this.games.deleteQuestion(id, gameId, questionIndex(index)));
  }

  @Post(':gameId/questions/:index/move')
  @HttpCode(200)
  async moveQuestion(
    @CurrentOrganizer() { id }: SignedInOrganizer,
    @Param('gameId') gameId: string,
    @Param('index') index: string,
    @Body() body: unknown,
  ) {
    const way = direction(body);
    if (!way) throw apiError(404, 'not-found');
    return accepted(await this.games.moveQuestion(id, gameId, questionIndex(index), way));
  }

  @Post(':gameId/questions/:index/bank')
  @HttpCode(200)
  async saveToBank(
    @CurrentOrganizer() { id }: SignedInOrganizer,
    @Param('gameId') gameId: string,
    @Param('index') index: string,
  ) {
    return accepted(await this.games.saveToBank(id, gameId, questionIndex(index)));
  }

  @Post(':gameId/import-from-bank')
  @HttpCode(200)
  async importFromBank(
    @CurrentOrganizer() { id }: SignedInOrganizer,
    @Param('gameId') gameId: string,
    @Body() body: unknown,
  ) {
    const ids = bankIds(body);
    if (!ids) throw apiError(404, 'not-found');
    return accepted(await this.games.importFromBank(id, gameId, ids));
  }
}

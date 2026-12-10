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
import {
  bankIds,
  direction,
  newGameInput,
  participantInput,
  questionIndex,
  questionInput,
  textField,
} from './request-body';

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

  @Post(':gameId/participants/from-list')
  @HttpCode(200)
  async attachList(
    @CurrentOrganizer() { id }: SignedInOrganizer,
    @Param('gameId') gameId: string,
    @Body() body: unknown,
  ) {
    return accepted(await this.games.attachList(id, gameId, textField(body, 'listId')));
  }

  @Post(':gameId/participants')
  async addParticipant(
    @CurrentOrganizer() { id }: SignedInOrganizer,
    @Param('gameId') gameId: string,
    @Body() body: unknown,
  ) {
    return accepted(await this.games.addParticipant(id, gameId, participantInput(body)));
  }

  // The phone comes in the body, not the path: paths end up in access logs.
  @Put(':gameId/participants')
  async updateParticipant(
    @CurrentOrganizer() { id }: SignedInOrganizer,
    @Param('gameId') gameId: string,
    @Body() body: unknown,
  ) {
    const current = textField(body, 'currentPhone');
    return accepted(
      await this.games.updateParticipant(id, gameId, current, participantInput(body)),
    );
  }

  @Post(':gameId/participants/remove')
  @HttpCode(200)
  async removeParticipant(
    @CurrentOrganizer() { id }: SignedInOrganizer,
    @Param('gameId') gameId: string,
    @Body() body: unknown,
  ) {
    return accepted(await this.games.removeParticipant(id, gameId, textField(body, 'phone')));
  }
}

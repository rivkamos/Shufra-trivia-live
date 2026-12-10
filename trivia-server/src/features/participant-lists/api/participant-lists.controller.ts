import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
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
import type { ParticipantList, ParticipantListError } from '../../../core/client-domain';
import { ParticipantLists } from '../domain/participant-lists';

const STATUS: Record<ParticipantListError, number> = {
  'not-signed-in': 401,
  'not-found': 404,
  'list-name-required': 400,
  'list-name-too-long': 400,
  'list-full': 409,
  'name-required': 400,
  'name-too-long': 400,
  'invalid-phone': 400,
  'duplicate-phone': 409,
};

type Success<R> = Extract<R, { ok: true }>;

function accepted<R extends { ok: true } | { ok: false; error: ParticipantListError }>(
  result: R,
): Success<R> {
  if (!result.ok) throw apiError(STATUS[result.error], result.error);
  return result as Success<R>;
}

@Controller('participant-lists')
@UseGuards(AuthGuard)
export class ParticipantListsController {
  constructor(@Inject(ParticipantLists) private readonly lists: ParticipantLists) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  all(@CurrentOrganizer() { id }: SignedInOrganizer): Promise<ParticipantList[]> {
    return this.lists.all(id);
  }

  @Post()
  async create(@CurrentOrganizer() { id }: SignedInOrganizer, @Body() body: unknown) {
    const { name } = (body ?? {}) as { name?: unknown };
    return accepted(await this.lists.create(id, name));
  }

  @Post(':listId/participants')
  async add(
    @CurrentOrganizer() { id }: SignedInOrganizer,
    @Param('listId') listId: string,
    @Body() body: unknown,
  ) {
    return accepted(await this.lists.add(id, listId, body));
  }

  @Put(':listId/participants/:participantId')
  async update(
    @CurrentOrganizer() { id }: SignedInOrganizer,
    @Param('listId') listId: string,
    @Param('participantId') participantId: string,
    @Body() body: unknown,
  ) {
    return accepted(await this.lists.update(id, listId, participantId, body));
  }

  @Delete(':listId/participants/:participantId')
  async delete(
    @CurrentOrganizer() { id }: SignedInOrganizer,
    @Param('listId') listId: string,
    @Param('participantId') participantId: string,
  ) {
    return accepted(await this.lists.delete(id, listId, participantId));
  }

  @Post(':listId/import')
  @HttpCode(200)
  async import(
    @CurrentOrganizer() { id }: SignedInOrganizer,
    @Param('listId') listId: string,
    @Body() body: unknown,
  ) {
    const { entries } = (body ?? {}) as { entries?: unknown };
    if (!Array.isArray(entries)) throw apiError(400, 'invalid-input');
    return accepted(await this.lists.import(id, listId, entries));
  }
}

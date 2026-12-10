import { Module } from '@nestjs/common';
import { ParticipantListsController } from './api/participant-lists.controller';
import { PgParticipantListRepository } from './data/pg-participant-list-repository';
import {
  PARTICIPANT_LISTS,
  type ParticipantListRepository,
} from './domain/participant-list-repository';
import { ParticipantLists } from './domain/participant-lists';

@Module({
  controllers: [ParticipantListsController],
  providers: [
    { provide: PARTICIPANT_LISTS, useClass: PgParticipantListRepository },
    {
      provide: ParticipantLists,
      useFactory: (repository: ParticipantListRepository) => new ParticipantLists(repository),
      inject: [PARTICIPANT_LISTS],
    },
  ],
})
export class ParticipantListsModule {}

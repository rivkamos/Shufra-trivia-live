import { Module } from '@nestjs/common';
import { DemoGameController } from './api/demo-game.controller';
import { GamesController } from './api/games.controller';
import { QuestionBankController } from './api/question-bank.controller';
import { PgGameRepository } from './data/pg-game-repository';
import { PgQuestionBankRepository } from './data/pg-question-bank-repository';
import {
  GAMES,
  QUESTION_BANK,
  type GameRepository,
  type QuestionBankRepository,
} from './domain/game-repository';
import { Games } from './domain/games';

@Module({
  controllers: [GamesController, QuestionBankController, DemoGameController],
  providers: [
    { provide: GAMES, useClass: PgGameRepository },
    { provide: QUESTION_BANK, useClass: PgQuestionBankRepository },
    {
      provide: Games,
      useFactory: (games: GameRepository, bank: QuestionBankRepository) => new Games(games, bank),
      inject: [GAMES, QUESTION_BANK],
    },
  ],
})
export class GamesModule {}

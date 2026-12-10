import { Inject, Injectable } from '@nestjs/common';
import type { BankQuestion, Question } from '../../../core/client-domain';
import { DATABASE, type Database } from '../../../core/database/database';
import type { QuestionBankRepository } from '../domain/game-repository';

@Injectable()
export class PgQuestionBankRepository implements QuestionBankRepository {
  constructor(@Inject(DATABASE) private readonly database: Database) {}

  list(ownerId: string): Promise<BankQuestion[]> {
    return this.database.query<BankQuestion>(
      'SELECT id, question FROM bank_questions WHERE owner_id = $1 ORDER BY seq',
      [ownerId],
    );
  }

  async add(ownerId: string, question: Question): Promise<void> {
    await this.database.query(
      'INSERT INTO bank_questions (owner_id, question) VALUES ($1, $2) ON CONFLICT DO NOTHING',
      [ownerId, JSON.stringify(question)],
    );
  }
}

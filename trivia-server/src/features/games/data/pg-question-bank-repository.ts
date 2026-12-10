import { Inject, Injectable } from '@nestjs/common';
import type { BankQuestion, Question } from '../../../core/client-domain';
import { DATABASE, type Database } from '../../../core/database/database';
import type { QuestionBankRepository } from '../domain/game-repository';
import { lockOwner } from './owner-lock';

@Injectable()
export class PgQuestionBankRepository implements QuestionBankRepository {
  constructor(@Inject(DATABASE) private readonly database: Database) {}

  list(ownerId: string): Promise<BankQuestion[]> {
    return this.database.query<BankQuestion>(
      'SELECT id, question FROM bank_questions WHERE owner_id = $1 ORDER BY seq',
      [ownerId],
    );
  }

  add(ownerId: string, question: Question, maxQuestions: number): Promise<boolean> {
    const content = JSON.stringify(question);
    return this.database.transaction(async (tx) => {
      await lockOwner(tx, ownerId);
      const [bank] = await tx.query<{ count: number; stored: boolean }>(
        `SELECT count(*)::int AS count,
                coalesce(bool_or(md5(question::text) = md5($2::jsonb::text)), false) AS stored
         FROM bank_questions WHERE owner_id = $1`,
        [ownerId, content],
      );
      if (bank!.stored) return true;
      if (bank!.count >= maxQuestions) return false;
      await tx.query('INSERT INTO bank_questions (owner_id, question) VALUES ($1, $2)', [
        ownerId,
        content,
      ]);
      return true;
    });
  }
}

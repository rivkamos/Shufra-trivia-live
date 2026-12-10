import { MAX_GAMES_PER_ORGANIZER } from '../domain/game-rules';
import { QuestionInput } from '../domain/model';
import { MAX_BANK_QUESTIONS } from '../domain/question-bank';
import { MAX_QUESTIONS_PER_GAME, MAX_QUESTION_TEXT_LENGTH } from '../domain/question-validation';
import { MockDataGateway } from './mock-data-gateway';

const question = (text: string): QuestionInput => ({
  text,
  answers: [
    { text: 'כן', correct: true },
    { text: 'לא', correct: false },
  ],
  seconds: 15,
});

async function signedIn() {
  const gateway = new MockDataGateway();
  await gateway.signUp('dana@example.com', 'sandwich-42');
  const newGame = async (): Promise<string> => {
    const result = await gateway.createGame({ title: 'ערב', gameNumber: '03-555-0199' });
    if (!result.ok) throw new Error(result.error);
    return result.game.id;
  };
  return { gateway, newGame };
}

async function fill(gateway: MockDataGateway, gameId: string, count: number, prefix = 'ש') {
  for (let i = 0; i < count; i++) await gateway.addQuestion(gameId, question(prefix + i));
}

describe('limits on what an organizer stores', () => {
  it('caps the games of one organizer, duplicates included', async () => {
    const { gateway, newGame } = await signedIn();
    const first = await newGame();
    for (let i = 1; i < MAX_GAMES_PER_ORGANIZER; i++) await newGame();
    const full = { ok: false, error: 'too-many-games' };

    expect(await gateway.createGame({ title: 'עוד', gameNumber: '03-555-0199' })).toEqual(full);
    expect(await gateway.duplicateGame(first)).toEqual(full);
    expect(await gateway.listGames()).toHaveLength(MAX_GAMES_PER_ORGANIZER);

    await gateway.logout();
    await gateway.signUp('other@example.com', 'sandwich-42');
    await expect(newGame()).resolves.toBeTruthy();
  });

  it('caps the questions of a game, added or imported', async () => {
    const { gateway, newGame } = await signedIn();
    const id = await newGame();
    await fill(gateway, id, MAX_QUESTIONS_PER_GAME);
    const saved = await gateway.saveQuestionToBank(id, 0);
    if (!saved.ok) throw new Error(saved.error);
    const full = { ok: false, error: 'too-many-questions' };

    expect(await gateway.addQuestion(id, question('עוד'))).toEqual(full);
    expect(await gateway.importFromBank(id, [saved.bank[0].id])).toEqual(full);
    expect((await gateway.updateQuestion(id, 0, question('אחרת'))).ok).toBe(true);
  });

  it('limits the length of a question', async () => {
    const { gateway, newGame } = await signedIn();
    const id = await newGame();
    const longest = 'א'.repeat(MAX_QUESTION_TEXT_LENGTH);

    expect((await gateway.addQuestion(id, question(` ${longest} `))).ok).toBe(true);
    expect(await gateway.addQuestion(id, question(longest + 'א'))).toEqual({
      ok: false,
      error: 'text-too-long',
    });
  });

  it('caps the bank, still accepting what is already in it', async () => {
    const { gateway, newGame } = await signedIn();
    const ids = [];
    for (let left = MAX_BANK_QUESTIONS + 1, g = 0; left > 0; g++) {
      const id = await newGame();
      const count = Math.min(left, MAX_QUESTIONS_PER_GAME);
      await fill(gateway, id, count, `${g}-`);
      ids.push({ id, count });
      left -= count;
    }
    let stored = 0;
    let last;
    for (const { id, count } of ids) {
      for (let i = 0; i < count; i++, stored++) last = await gateway.saveQuestionToBank(id, i);
    }

    expect(stored).toBe(MAX_BANK_QUESTIONS + 1);
    expect(last).toEqual({ ok: false, error: 'bank-full' });
    expect((await gateway.saveQuestionToBank(ids[0].id, 0)).ok).toBe(true);
    expect(await gateway.listBankQuestions()).toHaveLength(MAX_BANK_QUESTIONS);
  });
});

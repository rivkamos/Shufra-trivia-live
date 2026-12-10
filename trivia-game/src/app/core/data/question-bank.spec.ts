import { QuestionInput } from '../domain/model';
import { MockDataGateway } from './mock-data-gateway';

const IMAGE =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
const VIDEO = 'https://youtu.be/dQw4w9WgXcQ';

const input = (text: string, extra: Partial<QuestionInput> = {}): QuestionInput => ({
  text,
  answers: [
    { text: 'כן', correct: false },
    { text: 'לא', correct: true },
  ],
  seconds: 15,
  ...extra,
});

async function setup() {
  const gateway = new MockDataGateway();
  await gateway.signUp('dana@example.com', 'sandwich-42');
  const newGame = async (title: string) => {
    const created = await gateway.createGame({ title, gameNumber: '03-555-0199' });
    if (!created.ok) throw new Error('setup');
    return created.game.id;
  };
  const source = await newGame('מקור');
  await gateway.addQuestion(source, input('עם מדיה', { imageUrl: IMAGE, videoUrl: VIDEO }));
  await gateway.addQuestion(source, input('פשוטה'));
  const questionsOf = async (gameId: string) =>
    (await gateway.listGames()).find((g) => g.id === gameId)!.questions;
  return { gateway, newGame, source, questionsOf };
}

describe('personal question bank through the data gateway', () => {
  it('saves a question and imports it into another game, media included', async () => {
    const { gateway, newGame, source, questionsOf } = await setup();
    await gateway.saveQuestionToBank(source, 0);
    const target = await newGame('חדש');
    const [saved] = await gateway.listBankQuestions();

    const result = await gateway.importFromBank(target, [saved.id]);

    expect(result.ok).toBe(true);
    expect(await questionsOf(target)).toEqual([
      {
        id: expect.any(String),
        text: 'עם מדיה',
        options: ['כן', 'לא'],
        correctIndex: 1,
        seconds: 15,
        imageUrl: IMAGE,
        videoUrl: VIDEO,
      },
    ]);
  });

  it('imports only the selected questions, appended in bank order', async () => {
    const { gateway, newGame, source, questionsOf } = await setup();
    await gateway.addQuestion(source, input('שלישית'));
    for (const i of [0, 1, 2]) await gateway.saveQuestionToBank(source, i);
    const [first, , third] = await gateway.listBankQuestions();
    const target = await newGame('חדש');
    await gateway.addQuestion(target, input('קיימת'));

    await gateway.importFromBank(target, [third.id, first.id]);

    expect((await questionsOf(target)).map((q) => q.text)).toEqual(['קיימת', 'עם מדיה', 'שלישית']);
  });

  it('gives imported questions ids of their own, in every game and on every import', async () => {
    const { gateway, newGame, source, questionsOf } = await setup();
    await gateway.saveQuestionToBank(source, 0);
    const [saved] = await gateway.listBankQuestions();
    const target = await newGame('חדש');

    await gateway.importFromBank(target, [saved.id]);
    await gateway.importFromBank(target, [saved.id]);

    const ids = [...(await questionsOf(source)), ...(await questionsOf(target))].map((q) => q.id);
    expect(new Set(ids).size).toBe(4);
    expect(saved.question.id).toBeUndefined();
  });

  it('does not store the same content twice just because the ids differ', async () => {
    const { gateway, source } = await setup();
    await gateway.addQuestion(source, input('פשוטה'));

    await gateway.saveQuestionToBank(source, 1);
    await gateway.saveQuestionToBank(source, 2);

    expect(await gateway.listBankQuestions()).toHaveLength(1);
  });

  it('keeps the bank independent of the source game', async () => {
    const { gateway, source } = await setup();
    await gateway.saveQuestionToBank(source, 0);
    const before = await gateway.listBankQuestions();

    await gateway.updateQuestion(source, 0, input('שונתה'));
    await gateway.deleteQuestion(source, 0);

    expect(await gateway.listBankQuestions()).toEqual(before);
  });

  it('imports copies: editing the imported question changes neither bank nor source', async () => {
    const { gateway, newGame, source, questionsOf } = await setup();
    await gateway.saveQuestionToBank(source, 0);
    const bank = await gateway.listBankQuestions();
    const target = await newGame('חדש');
    await gateway.importFromBank(target, [bank[0].id]);

    await gateway.updateQuestion(target, 0, input('שונתה'));

    expect(await gateway.listBankQuestions()).toEqual(bank);
    expect((await questionsOf(source))[0].text).toBe('עם מדיה');
  });

  it('hands out copies, so callers cannot mutate the bank', async () => {
    const { gateway, source } = await setup();
    await gateway.saveQuestionToBank(source, 0);

    (await gateway.listBankQuestions())[0].question.options[0] = 'פגום';

    expect((await gateway.listBankQuestions())[0].question.options[0]).toBe('כן');
  });

  it('does not store the same question twice, but does store an edited version', async () => {
    const { gateway, source } = await setup();
    await gateway.saveQuestionToBank(source, 1);
    await gateway.saveQuestionToBank(source, 1);
    expect(await gateway.listBankQuestions()).toHaveLength(1);

    await gateway.updateQuestion(source, 1, input('פשוטה', { seconds: 30 }));
    await gateway.saveQuestionToBank(source, 1);

    expect(await gateway.listBankQuestions()).toHaveLength(2);
  });

  it('keeps each organizer bank private and refuses signed-out callers', async () => {
    const { gateway, newGame, source, questionsOf } = await setup();
    await gateway.saveQuestionToBank(source, 0);
    const [mine] = await gateway.listBankQuestions();

    await gateway.logout();
    expect(await gateway.listBankQuestions()).toEqual([]);
    expect(await gateway.saveQuestionToBank(source, 0)).toEqual({
      ok: false,
      error: 'not-signed-in',
    });
    expect(await gateway.importFromBank(source, [mine.id])).toEqual({
      ok: false,
      error: 'not-signed-in',
    });

    await gateway.signUp('other@example.com', 'sandwich-42');
    const theirs = await newGame('אחר');
    expect(await gateway.listBankQuestions()).toEqual([]);
    expect(await gateway.saveQuestionToBank(source, 0)).toEqual({ ok: false, error: 'not-found' });
    expect(await gateway.importFromBank(theirs, [mine.id])).toEqual({
      ok: false,
      error: 'not-found',
    });
    expect(await questionsOf(theirs)).toEqual([]);
  });

  it('imports nothing when one of the ids is unknown', async () => {
    const { gateway, newGame, source, questionsOf } = await setup();
    await gateway.saveQuestionToBank(source, 0);
    const [saved] = await gateway.listBankQuestions();
    const target = await newGame('חדש');

    const result = await gateway.importFromBank(target, [saved.id, 'missing']);

    expect(result).toEqual({ ok: false, error: 'not-found' });
    expect(await questionsOf(target)).toEqual([]);
  });
});

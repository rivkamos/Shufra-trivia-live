import { Question, QuestionInput } from '../domain/model';
import { MockDataGateway } from './mock-data-gateway';

const question = (text: string): QuestionInput => ({
  text,
  answers: [
    { text: 'פריז', correct: false },
    { text: 'ליון', correct: true },
  ],
  seconds: 15,
});

const withoutId = (q: Question) => ({ ...q, id: undefined });

async function withSourceGame() {
  const gateway = new MockDataGateway();
  await gateway.signUp('dana@example.com', 'sandwich-42');
  const created = await gateway.createGame({ title: 'ערב חידון', gameNumber: '03-555-0199' });
  if (!created.ok) throw new Error('setup');
  const id = created.game.id;
  await gateway.addQuestion(id, {
    ...question('שאלה א'),
    imageUrl: 'data:image/png;base64,iVBORw0KGgo=',
  });
  await gateway.addQuestion(id, {
    ...question('שאלה ב'),
    seconds: 40,
    videoUrl: 'https://youtu.be/dQw4w9WgXcQ',
  });
  await gateway.addGameParticipant(id, { name: 'דנה', phone: '050-111-2233' });
  const source = (await gateway.listGames())[0];
  return { gateway, source };
}

describe('duplicating a game through the data gateway', () => {
  it('creates a new game with the same questions and settings, for a new audience', async () => {
    const { gateway, source } = await withSourceGame();

    const result = await gateway.duplicateGame(source.id);

    if (!result.ok) throw new Error(result.error);
    expect(result.game.questions.map(withoutId)).toEqual(source.questions.map(withoutId));
    expect(result.game.title).toBe('ערב חידון (עותק)');
    expect(result.game.gameNumber).toBe(source.gameNumber);
    expect(result.game.participants).toEqual([]);
    expect(result.game.id).not.toBe(source.id);
    expect(result.game.roomCode).toMatch(/^\d{4}$/);
    expect(result.game.roomCode).not.toBe(source.roomCode);
    expect(await gateway.listGames()).toEqual([source, result.game]);
  });

  it('never gives the copy a room code another game holds', async () => {
    const { gateway, source } = await withSourceGame();
    // The draw that gave the source its code would, if codes in use could be drawn, give it again.
    const random = vi
      .spyOn(Math, 'random')
      .mockReturnValue((Number(source.roomCode) - 1000 + 0.5) / 9000);

    const result = await gateway.duplicateGame(source.id);
    random.mockRestore();

    if (!result.ok) throw new Error(result.error);
    expect(result.game.roomCode).toMatch(/^\d{4}$/);
    expect(result.game.roomCode).not.toBe(source.roomCode);
  });

  it('numbers further copies so each has its own name', async () => {
    const { gateway, source } = await withSourceGame();
    const first = await gateway.duplicateGame(source.id);
    if (!first.ok) throw new Error(first.error);
    await gateway.duplicateGame(source.id);
    await gateway.duplicateGame(first.game.id);

    expect((await gateway.listGames()).map((g) => g.title)).toEqual([
      'ערב חידון',
      'ערב חידון (עותק)',
      'ערב חידון (עותק 2)',
      'ערב חידון (עותק 3)',
    ]);
  });

  it('keeps the source unchanged when the copy is edited', async () => {
    const { gateway, source } = await withSourceGame();
    const result = await gateway.duplicateGame(source.id);
    if (!result.ok) throw new Error(result.error);
    const copyId = result.game.id;

    await gateway.updateQuestion(copyId, 0, question('שאלה אחרת'));
    await gateway.moveQuestion(copyId, 0, 'down');
    await gateway.deleteQuestion(copyId, 0);
    await gateway.addQuestion(copyId, question('שאלה חדשה'));
    await gateway.addGameParticipant(copyId, { name: 'יוסי', phone: '052-444-5566' });

    expect((await gateway.listGames())[0]).toEqual(source);
  });

  it('gives every copied question an id of its own', async () => {
    const { gateway, source } = await withSourceGame();

    const result = await gateway.duplicateGame(source.id);

    if (!result.ok) throw new Error(result.error);
    const ids = [...source.questions, ...result.game.questions].map((q) => q.id);
    expect(ids.every(Boolean)).toBe(true);
    expect(new Set(ids).size).toBe(4);
  });

  it('keeps the copy unchanged when the source is edited', async () => {
    const { gateway, source } = await withSourceGame();
    const result = await gateway.duplicateGame(source.id);
    if (!result.ok) throw new Error(result.error);

    await gateway.updateQuestion(source.id, 0, question('שאלה אחרת'));
    await gateway.deleteQuestion(source.id, 1);

    expect((await gateway.listGames())[1]).toEqual(result.game);
  });

  it("refuses a signed-out caller and another organizer's game", async () => {
    const { gateway, source } = await withSourceGame();
    await gateway.logout();
    expect(await gateway.duplicateGame(source.id)).toEqual({ ok: false, error: 'not-signed-in' });
    await gateway.signUp('other@example.com', 'sandwich-42');
    expect(await gateway.duplicateGame(source.id)).toEqual({ ok: false, error: 'not-found' });
    expect(await gateway.listGames()).toEqual([]);
  });
});

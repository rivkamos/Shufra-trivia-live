import { AnswerChannel, ChannelMessage } from './answer-channel';
import { createLinkedChannels } from '../testing/linked-answer-channels';
import { MockDataGateway } from '../data/mock-data-gateway';
import { GameCore } from './game-core';
import { PublicState, QuestionInput } from './model';

const input = (text: string, seconds = 15): QuestionInput => ({
  text,
  answers: [
    { text: 'נכון', correct: true },
    { text: 'לא נכון', correct: false },
  ],
  seconds,
});

async function gameWith(...texts: string[]) {
  const gateway = new MockDataGateway();
  await gateway.signUp('dana@example.com', 'sandwich-42');
  const created = await gateway.createGame({ title: 'חידון', gameNumber: '03-555-0199' });
  if (!created.ok) throw new Error('setup');
  for (const t of texts) await gateway.addQuestion(created.game.id, input(t));
  return { gateway, id: created.game.id };
}

/** Plays a fresh run through the game core and returns the question texts in the order shown. */
async function playedOrder(gateway: MockDataGateway, id: string): Promise<string[]> {
  const game = await gateway.getPlayableGame(id);
  if (!game) throw new Error('not playable');
  const [hostEnd, phoneEnd] = createLinkedChannels();
  const core = new GameCore(game, hostEnd as AnswerChannel);
  let last!: PublicState;
  phoneEnd.subscribe((m: ChannelMessage) => {
    if (m.type === 'state') last = m.state;
  });
  const seen: string[] = [];
  core.start();
  seen.push(last.question!.text);
  while (core.hasNextQuestion()) {
    core.showBoard();
    core.nextQuestion();
    seen.push(last.question!.text);
  }
  core.dispose();
  return seen;
}

describe('editing, deleting and reordering questions', () => {
  it('an edited question is what the game shows', async () => {
    const { gateway, id } = await gameWith('ראשונה', 'שנייה');
    const result = await gateway.updateQuestion(id, 1, input('שנייה, מתוקנת', 30));
    expect(result.ok).toBe(true);
    expect(await playedOrder(gateway, id)).toEqual(['ראשונה', 'שנייה, מתוקנת']);
    expect((await gateway.listGames())[0].questions[1].seconds).toBe(30);
  });

  it('an edit is validated like a new question and a bad one changes nothing', async () => {
    const { gateway, id } = await gameWith('ראשונה');
    const bad = { ...input('x'), answers: [{ text: 'רק אחת', correct: true }] };
    expect(await gateway.updateQuestion(id, 0, bad)).toEqual({
      ok: false,
      error: 'too-few-answers',
    });
    expect(await gateway.updateQuestion(id, 5, input('x'))).toEqual({
      ok: false,
      error: 'not-found',
    });
    expect((await gateway.listGames())[0].questions[0].text).toBe('ראשונה');
  });

  it('a deleted question does not appear in the game', async () => {
    const { gateway, id } = await gameWith('א', 'ב', 'ג');
    const result = await gateway.deleteQuestion(id, 1);
    expect(result.ok).toBe(true);
    expect(await playedOrder(gateway, id)).toEqual(['א', 'ג']);
  });

  it('the new order is honored by the game, and persists', async () => {
    const { gateway, id } = await gameWith('א', 'ב', 'ג');
    await gateway.moveQuestion(id, 2, 'up'); // א ג ב
    await gateway.moveQuestion(id, 0, 'down'); // ג א ב
    expect((await gateway.listGames())[0].questions.map((q) => q.text)).toEqual(['ג', 'א', 'ב']);
    expect(await playedOrder(gateway, id)).toEqual(['ג', 'א', 'ב']);
  });

  it('moving past either end changes nothing', async () => {
    const { gateway, id } = await gameWith('א', 'ב');
    await gateway.moveQuestion(id, 0, 'up');
    await gateway.moveQuestion(id, 1, 'down');
    expect(await playedOrder(gateway, id)).toEqual(['א', 'ב']);
  });

  it('refuses a signed-out caller', async () => {
    const { gateway, id } = await gameWith('א');
    await gateway.logout();
    expect(await gateway.deleteQuestion(id, 0)).toEqual({ ok: false, error: 'not-signed-in' });
  });
});

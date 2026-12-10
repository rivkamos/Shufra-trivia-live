import { ChannelMessage } from './answer-channel';
import { createLinkedChannels } from '../testing/linked-answer-channels';
import { MockDataGateway } from '../data/mock-data-gateway';
import { GameCore } from './game-core';
import { PublicState, QuestionInput } from './model';

// 1x1 transparent png: a synthetic data URL, no file from disk.
const PIXEL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
const OTHER = 'data:image/gif;base64,R0lGODlhAQABAAAAACw=';

const input = (imageUrl?: string): QuestionInput => ({
  text: 'מה בתמונה?',
  answers: [
    { text: 'חתול', correct: true },
    { text: 'כלב', correct: false },
  ],
  seconds: 15,
  imageUrl,
});

async function setup(imageUrl?: string) {
  const gateway = new MockDataGateway();
  await gateway.signUp('dana@example.com', 'sandwich-42');
  const created = await gateway.createGame({ title: 'חידון', gameNumber: '03-555-0199' });
  if (!created.ok) throw new Error('setup');
  const added = await gateway.addQuestion(created.game.id, input(imageUrl));
  return { gateway, id: created.game.id, added };
}

async function stateAfterStart(gateway: MockDataGateway, id: string): Promise<PublicState> {
  const game = await gateway.getPlayableGame(id);
  const [hostEnd, phoneEnd] = createLinkedChannels();
  const core = new GameCore(game!, hostEnd);
  let last!: PublicState;
  phoneEnd.subscribe((m: ChannelMessage) => {
    if (m.type === 'state') last = m.state;
  });
  core.start();
  core.dispose();
  return last;
}

describe('question image', () => {
  it('a question with an image reaches host and phone in the public state', async () => {
    const { gateway, id } = await setup(PIXEL);
    const state = await stateAfterStart(gateway, id);
    expect(state.question?.imageUrl).toBe(PIXEL);
  });

  it('a question without an image carries no imageUrl', async () => {
    const { gateway, id } = await setup();
    expect((await stateAfterStart(gateway, id)).question?.imageUrl).toBeUndefined();
  });

  it('the gateway refuses svg, remote and oversized image references', async () => {
    const { gateway, id } = await setup();
    const svg = 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=';
    for (const bad of [
      svg,
      'https://example.com/a.png',
      'javascript:alert(1)',
      PIXEL + 'x'.repeat(400_000),
    ]) {
      expect(await gateway.addQuestion(id, input(bad))).toEqual({
        ok: false,
        error: 'invalid-image',
      });
    }
    expect((await gateway.listGames())[0].questions.length).toBe(1); // only the setup question, none of the rejected ones
  });

  it('edit can keep, replace or remove the image', async () => {
    const { gateway, id } = await setup(PIXEL);
    const q = () => gateway.listGames().then((g) => g[0].questions[0]);
    await gateway.updateQuestion(id, 0, input(PIXEL)); // keep
    expect((await q()).imageUrl).toBe(PIXEL);
    await gateway.updateQuestion(id, 0, input(OTHER)); // replace
    expect((await q()).imageUrl).toBe(OTHER);
    await gateway.updateQuestion(id, 0, input(undefined)); // remove
    expect((await q()).imageUrl).toBeUndefined();
  });
});

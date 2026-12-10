import { ChannelMessage } from './answer-channel';
import { createLinkedChannels } from '../testing/linked-answer-channels';
import { MockDataGateway } from '../data/mock-data-gateway';
import { GameCore } from './game-core';
import { PublicState, QuestionInput } from './model';

const LINK = 'https://youtu.be/dQw4w9WgXcQ';
const OTHER = 'https://vimeo.com/123456789';

const input = (videoUrl?: string): QuestionInput => ({
  text: 'מה בסרטון?',
  answers: [
    { text: 'חתול', correct: true },
    { text: 'כלב', correct: false },
  ],
  seconds: 15,
  videoUrl,
});

async function setup(videoUrl?: string) {
  const gateway = new MockDataGateway();
  await gateway.signUp('dana@example.com', 'sandwich-42');
  const created = await gateway.createGame({ title: 'חידון', gameNumber: '03-555-0199' });
  if (!created.ok) throw new Error('setup');
  const added = await gateway.addQuestion(created.game.id, input(videoUrl));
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

describe('question video link', () => {
  it('a question with a video link reaches the public state', async () => {
    const { gateway, id } = await setup(LINK);
    expect((await stateAfterStart(gateway, id)).question?.videoUrl).toBe(LINK);
  });

  it('a question without a video carries no videoUrl key', async () => {
    const { gateway, id } = await setup();
    const q = (await stateAfterStart(gateway, id)).question!;
    expect('videoUrl' in q).toBe(false);
  });

  it('the gateway refuses bad links: javascript:, data:, lookalike and other hosts', async () => {
    const { gateway, id } = await setup();
    for (const bad of [
      'javascript:alert(1)',
      'data:text/html,<script>alert(1)</script>',
      'https://youtube.com.evil.com/watch?v=dQw4w9WgXcQ',
      'https://example.com/video.mp4',
      'https://youtu.be/short',
      'not a link',
    ]) {
      expect(await gateway.addQuestion(id, input(bad)), bad).toEqual({
        ok: false,
        error: 'invalid-video',
      });
      expect(await gateway.updateQuestion(id, 0, input(bad)), bad).toEqual({
        ok: false,
        error: 'invalid-video',
      });
    }
    expect((await gateway.listGames())[0].questions.length).toBe(1);
  });

  it('edit can keep, replace or remove the link', async () => {
    const { gateway, id } = await setup(LINK);
    const q = () => gateway.listGames().then((g) => g[0].questions[0]);
    await gateway.updateQuestion(id, 0, input(LINK));
    expect((await q()).videoUrl).toBe(LINK);
    await gateway.updateQuestion(id, 0, input(OTHER));
    expect((await q()).videoUrl).toBe(OTHER);
    await gateway.updateQuestion(id, 0, input(undefined));
    expect((await q()).videoUrl).toBeUndefined();
  });
});

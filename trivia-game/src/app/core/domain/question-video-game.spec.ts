import { ChannelMessage } from './answer-channel';
import { createLinkedChannels } from '../testing/linked-answer-channels';
import { MockDataGateway } from '../data/mock-data-gateway';
import { Clock, GameCore } from './game-core';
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
  core.start(); // a video question stops at the preview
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

/** Fake time that records the timers set, so the tests can tell whether any is running. */
function fakeClock() {
  let t = 0;
  const timers: number[] = [];
  const clock: Clock = {
    now: () => t,
    setTimeout: (_fn, ms) => {
      timers.push(ms);
      return () => undefined;
    },
  };
  return { clock, timers, advance: (ms: number) => (t += ms) };
}

describe('video preview before answers open', () => {
  async function play(...videos: (string | undefined)[]) {
    const { gateway, id } = await setup(videos[0]);
    for (const video of videos.slice(1)) await gateway.addQuestion(id, input(video));
    await gateway.addGameParticipant(id, { name: 'דנה', phone: '050-1234567' });
    const game = (await gateway.getPlayableGame(id))!;
    const [hostEnd, phoneEnd] = createLinkedChannels();
    const { clock, timers, advance } = fakeClock();
    const core = new GameCore(game, hostEnd, { clock });
    const replies: ChannelMessage[] = [];
    phoneEnd.subscribe((m) => replies.push(m));
    phoneEnd.send({ type: 'join', roomCode: game.roomCode, phone: '050-1234567' });
    const press = () => phoneEnd.send({ type: 'answer', phone: '050-1234567', option: 1 });
    const browserPress = () => phoneEnd.send({ type: 'answer', name: 'דנה', option: 1 });
    return { core, timers, advance, press, browserPress, replies };
  }

  it('shows the video with no timer running', async () => {
    const { core, timers } = await play(LINK);
    core.start();
    const s = core.state();
    expect(s.phase).toBe('preview');
    expect(s.question?.videoUrl).toBe(LINK);
    expect(s.endsAt).toBeUndefined();
    expect(s.durationSeconds).toBeUndefined();
    expect(s.correctIndex).toBeUndefined();
    expect(timers).toHaveLength(0);
  });

  it('accepts no browser or phone answer, and cannot be closed or skipped', async () => {
    const { core, press, browserPress, replies } = await play(LINK);
    core.start();
    press();
    browserPress();
    expect(core.state().answeredCount).toBe(0);
    expect(replies).toContainEqual({
      type: 'answer-rejected',
      phone: '+972501234567',
      reason: 'not-open',
    });
    core.close();
    core.showBoard();
    core.finish();
    expect(core.state().phase).toBe('preview');
  });

  it('opening answers starts the full timer from that moment', async () => {
    const { core, timers, advance, press } = await play(LINK);
    core.start();
    advance(60_000);
    core.openAnswers();
    expect(core.state().phase).toBe('question');
    expect(core.state().endsAt).toBe(75_000);
    expect(timers).toEqual([15_000]);
    press();
    core.showBoard();
    expect(core.state().leaderboard[0].score).toBe(1000);
  });

  it('opening answers does nothing outside the preview', async () => {
    const { core, timers } = await play(undefined);
    core.openAnswers();
    expect(core.state().phase).toBe('lobby');
    core.start();
    expect(core.state().phase).toBe('question');
    core.openAnswers();
    expect(timers).toHaveLength(1);
  });

  it('a later video question previews too, without the previous timer', async () => {
    const { core, timers } = await play(undefined, OTHER);
    core.start();
    core.showBoard();
    core.nextQuestion();
    expect(core.state().phase).toBe('preview');
    expect(core.state().endsAt).toBeUndefined();
    expect(core.state().answeredCount).toBe(0);
    expect(timers).toHaveLength(1);
  });
});

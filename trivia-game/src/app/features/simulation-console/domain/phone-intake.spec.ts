import { createLinkedChannels } from '../../../core/testing/linked-answer-channels';
import { Clock, GameCore } from '../../../core/domain/game-core';
import { MockDataGateway } from '../../../core/data/mock-data-gateway';
import { PhoneIntake } from './phone-intake';

class FakeClock implements Clock {
  private t = 0;
  private timers: { at: number; fn: () => void; live: boolean }[] = [];
  now() {
    return this.t;
  }
  setTimeout(fn: () => void, ms: number) {
    const timer = { at: this.t + ms, fn, live: true };
    this.timers.push(timer);
    return () => {
      timer.live = false;
    };
  }
  advance(ms: number) {
    this.t += ms;
    for (const timer of this.timers) {
      if (timer.live && timer.at <= this.t) {
        timer.live = false;
        timer.fn();
      }
    }
  }
}

async function setup() {
  const game = await new MockDataGateway().getGame();
  const [hostEnd, phoneEnd] = createLinkedChannels();
  const clock = new FakeClock();
  const core = new GameCore(game, hostEnd, { clock, questionSeconds: 20 });
  const intake = new PhoneIntake(phoneEnd, game.roomCode);
  return { game, core, clock, intake, phoneEnd };
}

const DANA = '050-111-2233'; // roster: דנה כהן
const YOSSI = '052-444-5566'; // roster: יוסי לוי

describe('PhoneIntake (simulated phone channel)', () => {
  it('a known caller joins the game and their name appears', async () => {
    const { intake } = await setup();
    intake.call('0501112233');
    expect(intake.state()?.joined).toEqual(['דנה כהן']);
    expect(intake.replyFor(DANA)).toEqual({
      type: 'joined',
      phone: '+972501112233',
      name: 'דנה כהן',
    });
  });

  it('a keypress is recorded as an answer and the first answer is locked', async () => {
    const { intake, core, clock } = await setup();
    intake.call(DANA);
    core.start();
    intake.press(DANA, 2); // correct
    intake.press(DANA, 1); // ignored: locked
    expect(intake.state()?.answeredCount).toBe(1);
    expect(intake.replyFor(DANA)).toEqual({
      type: 'answer-rejected',
      phone: '+972501112233',
      reason: 'already-answered',
    });
    clock.advance(20_000);
    expect(core.state().leaderboard[0]).toMatchObject({ name: 'דנה כהן' });
    expect(core.state().leaderboard[0].score).toBeGreaterThan(500);
  });

  it('a keypress after the timer closes is rejected and not counted', async () => {
    const { intake, core, clock } = await setup();
    intake.call(DANA);
    core.start();
    clock.advance(20_000);
    intake.press(DANA, 2);
    expect(intake.replyFor(DANA)).toEqual({
      type: 'answer-rejected',
      phone: '+972501112233',
      reason: 'not-open',
    });
    expect(intake.state()?.answeredCount).toBe(0);
    expect(core.state().leaderboard[0].score).toBe(0);
  });

  it('a press from a caller who is not on the line, or an unknown number, is rejected', async () => {
    const { intake, core } = await setup();
    core.start();
    intake.press(DANA, 2);
    intake.press('0509999999', 2);
    expect(intake.replyFor(DANA)).toMatchObject({ type: 'answer-rejected', reason: 'not-on-line' });
    expect(intake.replyFor('0509999999')).toMatchObject({
      type: 'answer-rejected',
      reason: 'not-on-line',
    });
    expect(intake.state()?.answeredCount).toBe(0);
  });

  it('an unknown caller gets the same rejection as a browser join', async () => {
    const { intake } = await setup();
    intake.call('0509999999');
    expect(intake.replyFor('0509999999')).toEqual({
      type: 'rejected',
      phone: '+972509999999',
      reason: 'unknown-phone',
    });
    expect(intake.state()?.joined ?? []).toEqual([]);
  });

  it('an unknown caller appears as pending with their number, once, and is not a participant', async () => {
    const { intake } = await setup();
    intake.call('0509999999');
    intake.call('050-999-9999');
    expect(intake.state()?.unknownCallers).toEqual(['+972509999999']);
    expect(intake.state()?.joined).toEqual([]);
  });

  it('assigning an unknown caller to an unmatched roster name makes them a participant whose answers count from then on', async () => {
    const { intake, core, clock } = await setup();
    intake.call('0509999999');
    core.start();
    intake.press('0509999999', 2); // before assignment: not counted
    expect(intake.replyFor('0509999999')).toMatchObject({
      type: 'answer-rejected',
      reason: 'not-on-line',
    });
    expect(intake.state()?.answeredCount).toBe(0);
    expect(core.assignUnknownCaller('0509999999', 'נועה אברהם')).toBe(true);
    expect(intake.state()?.unknownCallers).toEqual([]);
    expect(intake.state()?.joined).toEqual(['נועה אברהם']);
    expect(intake.replyFor('0509999999')).toEqual({
      type: 'joined',
      phone: '+972509999999',
      name: 'נועה אברהם',
    });
    clock.advance(5_000);
    intake.press('0509999999', 2);
    clock.advance(15_000);
    expect(core.state().leaderboard[0]).toMatchObject({ name: 'נועה אברהם', rank: 1 });
    expect(core.state().leaderboard[0].score).toBeGreaterThan(500);
  });

  it('an unknown caller can be assigned to a typed new name, but not to a name already taken', async () => {
    const { intake, core } = await setup();
    intake.call(DANA);
    intake.call('0509999999');
    expect(core.assignUnknownCaller('0509999999', 'דנה כהן')).toBe(false);
    expect(core.assignUnknownCaller('0509999999', '  ')).toBe(false);
    expect(core.assignUnknownCaller('0508888888', 'אורח')).toBe(false); // not a pending caller
    expect(core.assignUnknownCaller('0509999999', ' אורח ')).toBe(true);
    expect(intake.state()?.joined).toEqual(['דנה כהן', 'אורח']);
  });

  it('an ignored unknown caller leaves the game, the leaderboard is unaffected and later presses are dropped', async () => {
    const { intake, core, clock } = await setup();
    intake.call(DANA);
    intake.call('0509999999');
    core.start();
    core.ignoreUnknownCaller('0509999999');
    expect(intake.state()?.unknownCallers).toEqual([]);
    intake.press('0509999999', 2);
    intake.call('0509999999'); // calling again does not bring them back
    expect(intake.state()?.unknownCallers).toEqual([]);
    expect(core.assignUnknownCaller('0509999999', 'אורח')).toBe(false);
    intake.press(DANA, 2);
    clock.advance(20_000);
    expect(core.state().answeredCount).toBe(1);
    expect(core.state().leaderboard.map((r) => r.name)).toEqual(['דנה כהן']);
    expect(core.state().joined).toEqual(['דנה כהן']);
  });

  it('rejects keys outside the options', async () => {
    const { intake, core } = await setup();
    intake.call(DANA);
    core.start();
    intake.press(DANA, 5);
    expect(intake.replyFor(DANA)).toMatchObject({ reason: 'invalid-option' });
    expect(core.state().answeredCount).toBe(0);
  });

  it('a simulated caller and a browser phone are scored and ranked identically', async () => {
    const { intake, core, clock, phoneEnd, game } = await setup();
    // Dana calls; Yossi uses the browser flow (join by phone, then answer by joined name).
    intake.call(DANA);
    phoneEnd.send({ type: 'join', roomCode: game.roomCode, phone: YOSSI });
    core.start();
    clock.advance(5_000);
    intake.press(DANA, 2);
    phoneEnd.send({ type: 'answer', name: 'יוסי לוי', option: 2 });
    clock.advance(15_000);
    const [a, b] = core.state().leaderboard;
    expect(a.score).toBe(b.score);
    expect(a.score).toBeGreaterThan(0);
    expect(a.rank).toBe(1);
    expect(b.rank).toBe(1);
    expect([a.name, b.name]).toEqual(['דנה כהן', 'יוסי לוי']);
  });

  it('a later correct answer ranks below an earlier one, whichever channel it came from', async () => {
    const { intake, core, clock, phoneEnd, game } = await setup();
    intake.call(DANA);
    phoneEnd.send({ type: 'join', roomCode: game.roomCode, phone: YOSSI });
    core.start();
    phoneEnd.send({ type: 'answer', name: 'יוסי לוי', option: 2 });
    clock.advance(10_000);
    intake.press(DANA, 2);
    clock.advance(10_000);
    const rows = core.state().leaderboard;
    expect(rows.map((r) => [r.name, r.rank])).toEqual([
      ['יוסי לוי', 1],
      ['דנה כהן', 2],
    ]);
  });

  describe('two roster entries with the same name and different phones', () => {
    const FIRST = '050-111-1111';
    const SECOND = '050-222-2222';

    async function twins() {
      const base = await new MockDataGateway().getGame();
      const game = {
        ...base,
        participants: [
          { name: 'דנה כהן', phone: FIRST },
          { name: 'דנה כהן', phone: SECOND },
        ],
      };
      const [hostEnd, phoneEnd] = createLinkedChannels();
      const clock = new FakeClock();
      const core = new GameCore(game, hostEnd, { clock, questionSeconds: 20 });
      const intake = new PhoneIntake(phoneEnd, game.roomCode);
      return { game, core, clock, intake, phoneEnd };
    }

    it('are two players who answer and score separately', async () => {
      const { intake, core, clock } = await twins();
      intake.call(FIRST);
      intake.call(SECOND);
      expect(core.state().joined).toEqual(['דנה כהן', 'דנה כהן']);
      core.start();
      intake.press(FIRST, 2); // correct
      intake.press(SECOND, 1); // wrong
      expect(intake.replyFor(SECOND)).toMatchObject({ type: 'joined' }); // not rejected
      expect(core.state().answeredCount).toBe(2);
      clock.advance(20_000);
      expect(core.state().leaderboard.map((r) => [r.rank, r.score])).toEqual([
        [1, 1000],
        [2, 0],
      ]);
    });

    it('only marks the roster entry that is on the line, and both can win', async () => {
      const { intake, core } = await twins();
      intake.call(SECOND);
      expect(core.state().roster.map((r) => r.joined)).toEqual([false, true]);
      intake.call(FIRST);
      core.start();
      intake.press(FIRST, 2);
      intake.press(SECOND, 2);
      core.showBoard();
      core.nextQuestion();
      core.showBoard();
      core.finish();
      expect(core.state().winners.map((w) => w.rank)).toEqual([1, 1]);
    });

    it('an unknown caller can be assigned to the one not on the line yet', async () => {
      const { intake, core } = await twins();
      intake.call(FIRST);
      intake.call('0509999999');
      expect(core.assignUnknownCaller('0509999999', 'דנה כהן')).toBe(true);
      expect(core.state().roster.map((r) => r.joined)).toEqual([true, true]);
      core.start();
      intake.press(FIRST, 2);
      intake.press('0509999999', 2);
      expect(core.state().answeredCount).toBe(2);
    });

    it('an unknown caller can be assigned to a chosen one of them', async () => {
      const { intake, core } = await twins();
      intake.call('0509999999');
      expect(core.assignUnknownCaller('0509999999', 'דנה כהן', SECOND)).toBe(true);
      expect(core.state().roster.map((r) => r.joined)).toEqual([false, true]);
      intake.call(SECOND); // the same person from their roster phone: still one player
      expect(core.state().joined).toEqual(['דנה כהן']);
    });

    it('a browser join by the shared name is not mistaken for either of them', async () => {
      const { intake, core, phoneEnd, game } = await twins();
      intake.call(FIRST);
      phoneEnd.send({ type: 'join', roomCode: game.roomCode, name: 'דנה כהן' });
      core.start();
      phoneEnd.send({ type: 'answer', name: 'דנה כהן', option: 1 });
      intake.press(FIRST, 2);
      expect(core.state().joined).toHaveLength(2);
      expect(core.state().answeredCount).toBe(2);
    });
  });
});

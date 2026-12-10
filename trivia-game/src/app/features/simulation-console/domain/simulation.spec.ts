import { createLinkedChannels } from '../../../core/testing/linked-answer-channels';
import { MockDataGateway } from '../../../core/data/mock-data-gateway';
import { Clock, GameCore } from '../../../core/domain/game-core';
import { Simulation } from './simulation';

/** Fake time that fires timers in order, moving `now` to each timer's moment. */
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
    const target = this.t + ms;
    for (;;) {
      const next = this.timers
        .filter((x) => x.live && x.at <= target)
        .sort((a, b) => a.at - b.at)[0];
      if (!next) break;
      this.t = Math.max(this.t, next.at);
      next.live = false;
      next.fn();
    }
    this.t = target;
  }
}

/** A random source that returns the given values in turn (then repeats them). */
function sequence(...values: number[]): () => number {
  let i = 0;
  return () => values[i++ % values.length];
}

async function setup(random: () => number = () => 0) {
  const game = await new MockDataGateway().getGame();
  const [hostEnd, consoleEnd] = createLinkedChannels();
  const clock = new FakeClock();
  const core = new GameCore(game, hostEnd, { clock, questionSeconds: 20 });
  const sim = new Simulation(consoleEnd, game.roomCode, { clock, random });
  return { game, core, clock, sim };
}

describe('Simulation console', () => {
  it('learns the roster from the host and shows a known caller by name, an unknown one as unknown', async () => {
    const { sim, core } = await setup();
    expect(sim.state()?.roster.length).toBe(5);
    sim.addCaller('050-111-2233');
    sim.addCaller('0509999999');
    expect(sim.callers()).toEqual([
      expect.objectContaining({ phone: '+972501112233', status: 'known', name: 'דנה כהן' }),
      expect.objectContaining({ phone: '+972509999999', status: 'unknown' }),
    ]);
    expect(core.state().unknownCallers).toEqual(['+972509999999']);
  });

  it('a keypress reaches the host as an answer; a press that is not counted shows why', async () => {
    const { sim, core } = await setup();
    sim.addCaller('050-111-2233');
    sim.press('050-111-2233', 2); // before the question opens
    expect(sim.callers()[0]).toMatchObject({ pressed: 2, rejection: 'not-open' });
    core.start();
    sim.press('050-111-2233', 2);
    expect(sim.callers()[0].rejection).toBeUndefined();
    expect(core.state().answeredCount).toBe(1);
    sim.press('050-111-2233', 1);
    expect(sim.callers()[0]).toMatchObject({ pressed: 1, rejection: 'already-answered' });
  });

  it('"everyone answers randomly within N seconds" uses the injected random source and clock', async () => {
    // Per caller the draws are: delay, then digit. Caller 1: 1s then key 4. Caller 2: 5s then key 1.
    const { sim, core, clock } = await setup(sequence(0.1, 0.99, 0.5, 0));
    sim.addCaller('050-111-2233');
    sim.addCaller('052-444-5566');
    core.start();
    sim.answerRandomly(10);
    expect(core.state().answeredCount).toBe(0);
    clock.advance(1000);
    expect(sim.callers().map((c) => c.pressed)).toEqual([4, undefined]);
    expect(core.state().answeredCount).toBe(1);
    clock.advance(4000);
    expect(sim.callers().map((c) => c.pressed)).toEqual([4, 1]);
    expect(core.state().answeredCount).toBe(2);
  });

  it('"all known callers press a random digit" calls the whole roster and presses at once', async () => {
    const { sim, core } = await setup(sequence(0.3));
    core.start();
    sim.pressRandomForKnown();
    expect(core.state().joined.length).toBe(5);
    expect(core.state().answeredCount).toBe(5);
    expect(sim.callers().every((c) => c.status === 'known' && c.pressed === 2)).toBe(true);
  });

  it('a full game driven from the console produces the expected ranking', async () => {
    const { sim, core, clock } = await setup(sequence(0.3)); // random key 0.3 -> key 2, the correct one
    sim.addKnownCallers();
    sim.addCaller('0509999999'); // not on the roster
    expect(sim.callers().filter((c) => c.status === 'known').length).toBe(5);
    expect(sim.callers().find((c) => c.phone === '+972509999999')?.status).toBe('unknown');

    // Question 1 (20s): manual presses at different moments.
    core.start();
    sim.press('050-111-2233', 2); // דנה, instantly: 500 + 500
    clock.advance(10_000);
    sim.press('052-444-5566', 2); // יוסי, half the time left: 500 + 250
    sim.press('054-777-8899', 1); // נועה, wrong: 0
    sim.press('0509999999', 2); // unknown: never counted
    expect(sim.callers().find((c) => c.phone === '+972509999999')?.rejection).toBe('not-on-line');
    clock.advance(10_000); // the timer closes the question
    core.showBoard();
    expect(
      core
        .state()
        .leaderboard.slice(0, 3)
        .map((r) => [r.name, r.score]),
    ).toEqual([
      ['דנה כהן', 1000],
      ['יוסי לוי', 750],
      ['אורי שמש', 0],
    ]);

    // Question 2: everyone on the roster presses a random key, which is key 2 (correct) at once.
    core.nextQuestion();
    sim.pressRandomForKnown();
    clock.advance(20_000);
    core.showBoard();
    core.finish();

    const s = core.state();
    expect(s.phase).toBe('finished');
    expect(s.leaderboard.map((r) => [r.rank, r.name, r.score])).toEqual([
      [1, 'דנה כהן', 2000],
      [2, 'יוסי לוי', 1750],
      [3, 'אורי שמש', 1000],
      [3, 'מיכל ברק', 1000],
      [3, 'נועה אברהם', 1000],
    ]);
    expect(s.unknownCallers).toEqual(['+972509999999']);
  });
});

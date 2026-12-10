import { createLinkedChannels } from '../../../core/testing/linked-answer-channels';
import { Clock, GameCore } from '../../../core/domain/game-core';
import { Game, PublicState } from '../../../core/domain/model';
import { normalizePhone } from '../../../core/domain/phone-number';
import { PhoneIntake } from './phone-intake';

/** Capacity (stories 41, 43): 250 participants, half by simulated phone and half by browser. */
const HALF = 125;
const phone = (i: number) => `050${String(1000000 + i)}`;

/** Seconds into the question at which player `i` answers, and the points a correct answer earns then. */
const SECOND = (i: number) => i % 5;
const POINTS = [1000, 975, 950, 925, 900];

const GAME: Game = {
  id: 'g',
  title: 'כנס',
  gameNumber: '03-555-0199',
  roomCode: '4321',
  participants: Array.from({ length: HALF }, (_, i) => ({ name: `חבר ${i}`, phone: phone(i) })),
  question: { text: 'שאלה 1', options: ['א', 'ב', 'ג', 'ד'], correctIndex: 0 },
  followUpQuestions: [{ text: 'שאלה 2', options: ['א', 'ב', 'ג', 'ד'], correctIndex: 1 }],
};

describe('a game with 250 participants', () => {
  function setup() {
    let now = 0;
    const clock: Clock = { now: () => now, setTimeout: () => () => undefined };
    const [hostEnd, outside] = createLinkedChannels();
    const messages = { state: 0, joined: 0, rejected: 0 };
    outside.subscribe((m) => {
      if (m.type === 'state') messages.state++;
      else if (m.type === 'joined') messages.joined++;
      else if (m.type === 'answer-rejected') messages.rejected++;
    });
    const intake = new PhoneIntake(outside, GAME.roomCode);
    const core = new GameCore(GAME, hostEnd, { clock });

    /** Player i: the first half are roster callers, the rest typed a name in a browser. */
    const join = (i: number) =>
      i < HALF
        ? intake.call(phone(i))
        : outside.send({ type: 'join', roomCode: GAME.roomCode, name: `אורח ${i}` });
    const press = (i: number, option: number) =>
      i < HALF
        ? intake.press(phone(i), option)
        : outside.send({ type: 'answer', name: `אורח ${i}`, option });
    /** Everyone answers in time order; player i picks `option(i)`. */
    const answerAll = (option: (i: number) => number) => {
      const opened = now;
      const order = Array.from({ length: HALF * 2 }, (_, i) => i).sort(
        (a, b) => SECOND(a) - SECOND(b),
      );
      for (const i of order) {
        now = opened + SECOND(i) * 1000;
        press(i, option(i));
      }
    };

    for (let i = 0; i < HALF * 2; i++) join(i);
    return { core, intake, messages, answerAll, press };
  }

  const idOf = (i: number) => (i < HALF ? normalizePhone(phone(i))! : `name:אורח ${i}`);

  /** Checks the whole board against scores worked out here, including order and shared ranks. */
  function expectBoard(state: PublicState, score: (i: number) => number) {
    const rows = state.leaderboard;
    expect(rows).toHaveLength(250);
    const byId = new Map(rows.map((r) => [r.id, r]));
    const scores = Array.from({ length: 250 }, (_, i) => score(i));
    scores.forEach((expected, i) => {
      const row = byId.get(idOf(i))!;
      expect(row.score).toBe(expected);
      expect(row.rank).toBe(1 + scores.filter((s) => s > expected).length);
    });
    rows.slice(1).forEach((row, i) => {
      const above = rows[i];
      expect(above.score).toBeGreaterThanOrEqual(row.score);
      if (above.score === row.score) {
        expect(above.name.localeCompare(row.name, 'he')).toBeLessThanOrEqual(0);
      }
    });
  }

  it('scores and ranks every phone and browser player correctly over two questions', () => {
    const { core, messages, answerAll } = setup();
    expect(core.state().joined).toHaveLength(250);
    expect(core.state().roster.every((r) => r.joined)).toBe(true);
    expect(messages.joined).toBe(HALF);

    core.start();
    answerAll((i) => (i % 3) + 1); // option 1 is correct: every third player
    expect(core.state().answeredCount).toBe(250);
    core.close();
    core.showBoard();
    const first = (i: number) => (i % 3 === 0 ? POINTS[SECOND(i)] : 0);
    expectBoard(core.state(), first);

    core.nextQuestion();
    answerAll((i) => (i % 2 === 0 ? 2 : 3)); // option 2 is correct: every even player
    core.close();
    core.showBoard();
    const total = (i: number) => first(i) + (i % 2 === 0 ? POINTS[SECOND(i)] : 0);
    expectBoard(core.state(), total);

    core.finish();
    const { winners } = core.state();
    // The best: even, a multiple of 3 and answering at once (i % 30 === 0).
    expect(winners.map((w) => w.score)).toEqual(Array(9).fill(2000));
    expect(winners.every((w) => w.rank === 1)).toBe(true);
    core.dispose();
  });

  it('sends one snapshot per join or counted answer, and none for refused presses', () => {
    const { core, messages, answerAll, press } = setup();
    expect(messages.state).toBe(250);
    core.start();
    answerAll(() => 1);
    expect(messages.state).toBe(250 + 1 + 250);
    for (let i = 0; i < 250; i++) press(i, 2); // all already answered
    expect(messages.state).toBe(501);
    expect(messages.rejected).toBe(HALF); // only callers get a personal refusal
    core.dispose();
  });

  it('keeps the snapshot that every screen receives under 64 KB', () => {
    const { core, intake } = setup();
    const bytes = new TextEncoder().encode(JSON.stringify(intake.state())).length;
    expect(bytes).toBeLessThan(64 * 1024);
    core.dispose();
  });
});

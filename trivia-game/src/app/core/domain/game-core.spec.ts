import { AnswerChannel, ChannelMessage } from './answer-channel';
import { createLinkedChannels } from '../testing/linked-answer-channels';
import { MockDataGateway } from '../data/mock-data-gateway';
import { BASE_POINTS, Clock, GameCore, MAX_SPEED_BONUS } from './game-core';
import { PublicState } from './model';

/** Fake time: nothing fires until the test advances it. */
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

/** Drives the core only through the answer channel, like a phone would. */
async function setup() {
  const game = await new MockDataGateway().getGame();
  const [hostEnd, phoneEnd] = createLinkedChannels();
  const clock = new FakeClock();
  const core = new GameCore(game, hostEnd, { clock, questionSeconds: 20 });
  let last: PublicState | undefined;
  phoneEnd.subscribe((m: ChannelMessage) => {
    if (m.type === 'state') last = m.state;
  });
  const join = (name: string, roomCode = game.roomCode) =>
    phoneEnd.send({ type: 'join', roomCode, name });
  const answer = (name: string, option: number) => phoneEnd.send({ type: 'answer', name, option });
  return {
    game,
    core,
    clock,
    phoneEnd: phoneEnd as AnswerChannel,
    join,
    answer,
    seen: () => last!,
  };
}

describe('GameCore via the answer channel', () => {
  it('starts in the lobby with the pre-defined roster and game number', async () => {
    const { core, game } = await setup();
    const s = core.state();
    expect(s.phase).toBe('lobby');
    expect(s.gameNumber).toBe(game.gameNumber);
    expect(s.roster.map((r) => r.name)).toContain('דנה כהן');
    expect(s.roster.every((r) => !r.joined)).toBe(true);
  });

  it('shows a joiner in the joined list and marks the roster member', async () => {
    const { join, seen } = await setup();
    join('דנה כהן');
    expect(seen().joined).toEqual(['דנה כהן']);
    expect(seen().roster.find((r) => r.name === 'דנה כהן')?.joined).toBe(true);
  });

  it('ignores a join with a wrong room code or empty name', async () => {
    const { core, join } = await setup();
    join('דנה כהן', '0000');
    join('   ');
    expect(core.state().joined).toEqual([]);
  });

  it('does not reveal the correct answer before the board', async () => {
    const { core, join } = await setup();
    join('דנה כהן');
    core.start();
    expect(core.state().correctIndex).toBeUndefined();
    expect(core.state().question?.options).toHaveLength(4);
  });

  it('records an answer and updates the leaderboard', async () => {
    const { core, join, answer, seen } = await setup();
    join('דנה כהן');
    join('יוסי לוי');
    core.start();
    answer('דנה כהן', 2); // correct (option 2 = קנברה)
    answer('יוסי לוי', 1); // wrong
    expect(seen().answeredCount).toBe(2);
    core.showBoard();
    const [first, second] = seen().leaderboard;
    expect(first).toMatchObject({ rank: 1, name: 'דנה כהן', score: 1000 });
    expect(second).toMatchObject({ rank: 2, name: 'יוסי לוי', score: 0 });
    expect(seen().correctIndex).toBe(1);
  });

  it('counts only the first answer and ignores invalid ones', async () => {
    const { core, join, answer } = await setup();
    join('דנה כהן');
    answer('דנה כהן', 2); // before start
    expect(core.state().answeredCount).toBe(0);
    core.start();
    answer('דנה כהן', 9); // out of range
    answer('מי זה', 2); // never joined
    expect(core.state().answeredCount).toBe(0);
    answer('דנה כהן', 1);
    answer('דנה כהן', 2); // second answer ignored
    core.showBoard();
    expect(core.state().leaderboard[0].score).toBe(0);
  });

  it('ignores answers after the board is shown', async () => {
    const { core, join, answer } = await setup();
    join('דנה כהן');
    core.start();
    core.showBoard();
    answer('דנה כהן', 2);
    expect(core.state().answeredCount).toBe(0);
  });

  describe('scoring', () => {
    it('gives a faster correct answer more points than a slower one', async () => {
      const { core, clock, join, answer } = await setup();
      join('דנה כהן');
      join('יוסי לוי');
      core.start();
      clock.advance(2000);
      answer('דנה כהן', 2);
      clock.advance(10000);
      answer('יוסי לוי', 2);
      core.showBoard();
      const score = (n: string) => core.state().leaderboard.find((r) => r.name === n)!.score;
      expect(score('דנה כהן')).toBeGreaterThan(score('יוסי לוי'));
      expect(score('יוסי לוי')).toBeGreaterThan(0);
    });
  });

  describe('cumulative scores over several questions', () => {
    it("adds each question's points to the running total on the board", async () => {
      const base = await new MockDataGateway().getGame();
      const game = {
        ...base,
        followUpQuestions: [
          { text: 'כמה ימים בשבוע?', options: ['5', '6', '7', '8'], correctIndex: 2 },
        ],
      };
      const [hostEnd, phoneEnd] = createLinkedChannels();
      const clock = new FakeClock();
      const core = new GameCore(game, hostEnd, { clock, questionSeconds: 20 });
      let last!: PublicState;
      phoneEnd.subscribe((m) => {
        if (m.type === 'state') last = m.state;
      });
      phoneEnd.send({ type: 'join', roomCode: game.roomCode, name: 'דנה כהן' });
      core.start();
      phoneEnd.send({ type: 'answer', name: 'דנה כהן', option: 2 }); // instant: 1000
      core.showBoard();
      expect(last.leaderboard[0].score).toBe(1000);
      core.nextQuestion();
      expect(last.question?.text).toBe('כמה ימים בשבוע?');
      expect(last.leaderboard[0].score).toBe(1000); // carried over, nothing new yet
      phoneEnd.send({ type: 'answer', name: 'דנה כהן', option: 3 }); // instant: +1000
      core.showBoard();
      expect(last.leaderboard[0].score).toBe(2000);
    });
  });

  describe('ties in score', () => {
    it('gives tied players the same rank and orders them by name, whatever the join order', async () => {
      const { core, clock, join, answer } = await setup();
      join('יוסי לוי');
      join('נועה אברהם');
      join('דנה כהן');
      join('אורי שמש');
      core.start();
      answer('נועה אברהם', 2); // instant
      answer('יוסי לוי', 2); // instant, same moment: tie
      clock.advance(5000);
      answer('דנה כהן', 2); // slower
      answer('אורי שמש', 1); // wrong: 0
      core.showBoard();
      const rows = core.state().leaderboard;
      expect(rows.map((r) => [r.rank, r.name])).toEqual([
        [1, 'יוסי לוי'],
        [1, 'נועה אברהם'],
        [3, 'דנה כהן'],
        [4, 'אורי שמש'],
      ]);
      expect(rows[0].score).toBe(rows[1].score);
    });
  });

  describe('final winners', () => {
    async function fullGame() {
      const s = await setup();
      ['דנה כהן', 'יוסי לוי', 'נועה אברהם', 'אורי שמש'].forEach((n) => s.join(n));
      return s;
    }

    it('ends the game after the last question and publishes the winners by cumulative score', async () => {
      const { core, answer, seen, clock } = await fullGame();
      core.start();
      answer('דנה כהן', 2);
      clock.advance(20000);
      core.showBoard();
      expect(seen().hasNext).toBe(true);
      core.nextQuestion();
      answer('דנה כהן', 2);
      answer('יוסי לוי', 2);
      core.showBoard();
      expect(seen().hasNext).toBe(false);
      core.finish();
      expect(seen().phase).toBe('finished');
      expect(seen().winners.map((w) => [w.rank, w.name])).toEqual([
        [1, 'דנה כהן'],
        [2, 'יוסי לוי'],
      ]);
    });
  });

  describe('final winners edge cases', () => {
    it('does not finish while another question follows, nor before the board', async () => {
      const { core, join } = await setup();
      join('דנה כהן');
      core.start();
      core.finish();
      expect(core.state().phase).toBe('question');
      core.showBoard();
      core.finish(); // a next question exists
      expect(core.state().phase).toBe('board');
      expect(core.state().winners).toEqual([]);
    });

    it('gives tied players the same winning rank, as on the leaderboard', async () => {
      const { core, join, answer, seen } = await setup();
      join('דנה כהן');
      join('יוסי לוי');
      join('נועה אברהם');
      core.start();
      answer('דנה כהן', 2);
      answer('יוסי לוי', 2);
      answer('נועה אברהם', 2);
      core.showBoard();
      core.nextQuestion();
      core.showBoard();
      core.finish();
      expect(seen().winners.map((w) => w.rank)).toEqual([1, 1, 1]);
      expect(seen().winners).toEqual(seen().leaderboard);
    });

    it('does not list players with no points as winners and ignores answers after the end', async () => {
      const { core, join, answer, seen } = await setup();
      join('דנה כהן');
      join('יוסי לוי');
      core.start();
      answer('דנה כהן', 2);
      core.showBoard();
      core.nextQuestion();
      core.showBoard();
      core.finish();
      answer('יוסי לוי', 2);
      expect(seen().winners.map((w) => w.name)).toEqual(['דנה כהן']);
      expect(seen().leaderboard.find((r) => r.name === 'יוסי לוי')?.score).toBe(0);
    });
  });

  describe('question timer', () => {
    it('closes by itself at the end of the timer and reveals the correct answer', async () => {
      const { core, clock, join, seen } = await setup();
      join('דנה כהן');
      core.start();
      clock.advance(19999);
      expect(core.state().phase).toBe('question');
      expect(core.state().correctIndex).toBeUndefined();
      clock.advance(1);
      expect(core.state().phase).toBe('closed');
      expect(seen().phase).toBe('closed');
      expect(seen().correctIndex).toBe(1);
    });

    it('publishes the duration and end time when the question opens', async () => {
      const { core, clock, join } = await setup();
      join('דנה כהן');
      clock.advance(5000);
      core.start();
      expect(core.state().durationSeconds).toBe(20);
      expect(core.state().endsAt).toBe(25000);
    });

    it('rejects an answer that arrives after the timer closed the question', async () => {
      const { core, clock, join, answer } = await setup();
      join('דנה כהן');
      join('יוסי לוי');
      core.start();
      answer('דנה כהן', 2);
      clock.advance(20000);
      answer('יוסי לוי', 2); // late
      expect(core.state().answeredCount).toBe(1);
      core.showBoard();
      expect(core.state().leaderboard.find((r) => r.name === 'יוסי לוי')?.score).toBe(0);
    });

    it('keeps the first answer locked even if a different second one comes before close', async () => {
      const { core, clock, join, answer } = await setup();
      join('דנה כהן');
      core.start();
      answer('דנה כהן', 1); // wrong, locked
      answer('דנה כהן', 2); // would be right, ignored
      clock.advance(20000);
      expect(core.state().answeredCount).toBe(1);
      expect(core.state().leaderboard[0].score).toBe(0);
    });

    it('updates the answered counter as each participant answers', async () => {
      const { join, answer, seen, core } = await setup();
      join('דנה כהן');
      join('יוסי לוי');
      core.start();
      expect(seen().answeredCount).toBe(0);
      answer('דנה כהן', 3);
      expect(seen().answeredCount).toBe(1);
      answer('יוסי לוי', 1);
      expect(seen().answeredCount).toBe(2);
    });

    it('does not close a later phase when the host moves on before the timer ends', async () => {
      const { core, clock, join } = await setup();
      join('דנה כהן');
      core.start();
      core.showBoard();
      clock.advance(20000);
      expect(core.state().phase).toBe('board');
    });
  });
});

describe('a game built by the organizer, run through the gateway and the answer channel', () => {
  async function organizerGame(questions: { text: string; seconds: number }[]) {
    const gateway = new MockDataGateway();
    await gateway.signUp('dana@example.com', 'sandwich-42');
    const created = await gateway.createGame({ title: 'ערב חידון', gameNumber: '03-555-0199' });
    if (!created.ok) throw new Error('setup');
    for (const q of questions) {
      await gateway.addQuestion(created.game.id, {
        text: q.text,
        answers: [
          { text: 'א', correct: false },
          { text: 'ב', correct: true },
        ],
        seconds: q.seconds,
      });
    }
    const game = await gateway.getPlayableGame(created.game.id);
    if (!game) throw new Error('not playable');
    const [hostEnd, phoneEnd] = createLinkedChannels();
    const clock = new FakeClock();
    const core = new GameCore(game, hostEnd, { clock });
    let last: PublicState | undefined;
    phoneEnd.subscribe((m: ChannelMessage) => {
      if (m.type === 'state') last = m.state;
    });
    phoneEnd.send({ type: 'join', roomCode: game.roomCode, name: 'דנה' });
    return { core, clock, phoneEnd, seen: () => last! };
  }

  it('runs the configured question with its configured timer, not the default', async () => {
    const { core, clock, seen } = await organizerGame([{ text: 'שאלה ראשונה?', seconds: 7 }]);
    core.start();
    expect(seen().question?.text).toBe('שאלה ראשונה?');
    expect(seen().gameNumber).toBe('03-555-0199');
    expect(seen().durationSeconds).toBe(7);
    clock.advance(6999);
    expect(seen().phase).toBe('question');
    clock.advance(1);
    expect(seen().phase).toBe('closed');
  });

  it('gives each question its own timer and scores a speed bonus against it', async () => {
    const { core, clock, phoneEnd, seen } = await organizerGame([
      { text: 'ראשונה?', seconds: 10 },
      { text: 'שנייה?', seconds: 30 },
    ]);
    core.start();
    clock.advance(10000);
    core.showBoard();
    core.nextQuestion();
    expect(seen().question?.text).toBe('שנייה?');
    expect(seen().durationSeconds).toBe(30);
    clock.advance(15000); // half of 30s
    phoneEnd.send({ type: 'answer', name: 'דנה', option: 2 });
    clock.advance(15000);
    expect(seen().phase).toBe('closed');
    core.showBoard();
    expect(seen().leaderboard[0].score).toBe(BASE_POINTS + MAX_SPEED_BONUS / 2);
  });

  it('has no playable game while the organizer has not added a question', async () => {
    const gateway = new MockDataGateway();
    await gateway.signUp('dana@example.com', 'sandwich-42');
    const created = await gateway.createGame({ title: 'ריק', gameNumber: '03-555-0199' });
    if (!created.ok) throw new Error('setup');
    expect(await gateway.getPlayableGame(created.game.id)).toBeUndefined();
  });

  it('answers a sync request for its room with the current public state, and ignores other rooms', async () => {
    const { phoneEnd, seen, game } = await setup();
    phoneEnd.send({ type: 'sync', roomCode: 'nope' });
    expect(seen()).toBeUndefined();
    phoneEnd.send({ type: 'sync', roomCode: game.roomCode });
    expect(seen().phase).toBe('lobby');
    expect(seen().roster.map((r) => r.name)).toContain('דנה כהן');
  });
});

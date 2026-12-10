import { createLinkedChannels } from '../testing/linked-answer-channels';
import { ChannelMessage } from './answer-channel';
import { Clock, GameCore } from './game-core';
import { Game, PublicState, Question } from './model';

const q = (id: string, text = id, correctIndex = 0): Question => ({
  id,
  text,
  options: ['א', 'ב'],
  correctIndex,
});
const DANA = { name: 'דנה', phone: '+972501111111' };
const YOSSI = { name: 'יוסי', phone: '+972502222222' };
const A = '050-1111111';
const B = '050-3333333';

/** Time stands still, so a correct answer is always worth 1000. */
const clock: Clock = { now: () => 0, setTimeout: () => () => undefined };

function setup(participants = [DANA, YOSSI], questions = [q('q1'), q('q2'), q('q3')]) {
  const game: Game = {
    id: 'g',
    title: 't',
    gameNumber: '03-555-0100',
    roomCode: '1234',
    participants,
    question: questions[0],
    followUpQuestions: questions.slice(1),
  };
  const [hostEnd, phone] = createLinkedChannels();
  const core = new GameCore(game, hostEnd, { clock });
  const received: ChannelMessage[] = [];
  phone.subscribe((m) => received.push(m));
  const call = (number: string) => phone.send({ type: 'join', roomCode: '1234', phone: number });
  const browser = (name: string) => phone.send({ type: 'join', roomCode: '1234', name });
  const press = (number: string, option = 1) =>
    phone.send({ type: 'answer', phone: number, option });
  const state = (): PublicState => core.state();
  const scores = () => state().leaderboard.map((r) => [r.name, r.score]);
  const nextQuestion = () => {
    core.showBoard();
    core.nextQuestion();
  };
  return { core, phone, received, call, browser, press, state, scores, nextQuestion };
}

describe('live editing: questions', () => {
  it('the next question reflects edits, additions, deletions and reordering', () => {
    const g = setup();
    g.core.start();
    g.core.setQuestions([q('q1'), q('new'), q('q3', 'מתוקנת')]);
    g.nextQuestion();
    expect(g.state().question?.text).toBe('new');
    g.nextQuestion();
    expect(g.state().question?.text).toBe('מתוקנת');
    expect(g.state().hasNext).toBe(false);
  });

  it('the open question, its correct answer and the recorded answers are not affected', () => {
    const g = setup();
    g.call(A);
    g.core.start();
    g.press(A, 1);
    g.core.setQuestions([q('q1', 'שונתה', 1), q('q2'), q('q3')]);
    expect(g.state().question?.text).toBe('q1');
    expect(g.state().answeredCount).toBe(1);
    g.core.close();
    expect(g.state().correctIndex).toBe(0);
    expect(g.scores()).toEqual([['דנה', 1000]]);
  });

  it('deleting or moving an already shown question never replays or skips one', () => {
    const g = setup();
    g.core.start();
    g.nextQuestion();
    g.core.setQuestions([q('q3'), q('q1')]);
    expect(g.state().question?.text).toBe('q2');
    expect(g.core.shownQuestionIds()).toEqual(['q1', 'q2']);
    g.nextQuestion();
    expect(g.state().question?.text).toBe('q3');
    expect(g.state().hasNext).toBe(false);
  });

  it('in the lobby every question may change, and an empty list is ignored', () => {
    const g = setup();
    expect(g.core.shownQuestionIds()).toEqual([]);
    g.core.setQuestions([q('q2', 'ראשונה חדשה')]);
    g.core.setQuestions([]);
    g.core.start();
    expect(g.state().question?.text).toBe('ראשונה חדשה');
    expect(g.state().hasNext).toBe(false);
  });

  it('a question added on the last board is announced and can be played', () => {
    const g = setup([DANA], [q('q1')]);
    g.core.start();
    g.core.showBoard();
    g.core.setQuestions([q('q1'), q('q2')]);
    expect(g.received.filter((m) => m.type === 'state').at(-1)?.state.hasNext).toBe(true);
    g.core.nextQuestion();
    expect(g.state().question?.text).toBe('q2');
  });
});

describe('live editing: participants', () => {
  it('a participant added mid-game is identified when calling', () => {
    const g = setup([DANA]);
    g.core.start();
    g.core.addParticipant({ name: 'נועה', phone: '+972503333333' });
    g.call(B);
    g.press(B);
    expect(g.state().joined).toEqual(['נועה']);
    expect(g.state().answeredCount).toBe(1);
  });

  it('adding the phone of a pending or ignored caller lets them in at once', () => {
    const g = setup([]);
    g.call(B);
    g.call(A);
    g.core.ignoreUnknownCaller(A);
    g.core.addParticipant({ name: 'נועה', phone: '+972503333333' });
    g.core.addParticipant(DANA);
    expect(g.state().unknownCallers).toEqual([]);
    expect(g.state().joined).toEqual(['נועה', 'דנה']);
    expect(g.received).toContainEqual({ type: 'joined', phone: '+972503333333', name: 'נועה' });
  });

  it('correcting a phone keeps the score and moves recognition to the new number', () => {
    const g = setup([DANA]);
    g.call(A);
    g.core.start();
    g.press(A);
    g.core.close();
    g.core.updateParticipant(DANA.phone, { name: 'דנה', phone: '+972503333333' });
    g.nextQuestion();
    g.press(A);
    expect(g.state().answeredCount).toBe(0);
    g.call(B);
    g.press(B);
    g.core.close();
    expect(g.scores()).toEqual([['דנה', 2000]]);
  });

  it('a number freed by a correction can be given to someone else as a separate player', () => {
    const g = setup([DANA]);
    g.call(A);
    g.core.start();
    g.press(A);
    g.core.close();
    g.core.updateParticipant(DANA.phone, { name: 'דנה', phone: '+972503333333' });
    g.core.addParticipant({ name: 'רון', phone: DANA.phone });
    g.call(A);
    expect(g.scores()).toEqual([
      ['דנה', 1000],
      ['רון', 0],
    ]);
  });

  it('renaming keeps the score; a browser player who typed the old name still answers', () => {
    const g = setup([DANA]);
    g.browser('דנה');
    g.core.start();
    g.core.updateParticipant(DANA.phone, { name: 'דנה כהן', phone: DANA.phone });
    g.phone.send({ type: 'answer', name: 'דנה', option: 1 });
    g.core.close();
    expect(g.scores()).toEqual([['דנה כהן', 1000]]);
  });

  it('a new roster entry under a renamed player old name does not give out that player', () => {
    const g = setup([DANA]);
    g.browser('דנה');
    g.core.start();
    g.core.updateParticipant(DANA.phone, { name: 'דנה כהן', phone: DANA.phone });
    g.core.addParticipant({ name: 'דנה', phone: '+972503333333' });
    g.browser('דנה');
    g.phone.send({ type: 'answer', name: 'דנה', option: 1 });
    g.core.close();
    expect(g.scores()).toEqual([
      ['דנה', 1000],
      ['דנה כהן', 0],
    ]);
  });

  it('re-adding a removed participant brings back the number the host assigned to them', () => {
    const g = setup([DANA]);
    g.call(B);
    g.core.assignUnknownCaller(B, DANA.name);
    g.core.removeParticipant(DANA.phone);
    g.core.addParticipant(DANA);
    g.core.start();
    g.press(B);
    expect(g.state().answeredCount).toBe(1);
  });

  it('re-adding does not take back an assigned number that has since gone to someone else', () => {
    const g = setup([DANA]);
    g.call(B);
    g.core.assignUnknownCaller(B, DANA.name);
    g.core.removeParticipant(DANA.phone);
    g.call(B);
    g.core.assignUnknownCaller(B, 'אורח');
    g.core.addParticipant(DANA);
    g.core.start();
    g.press(B);
    g.core.close();
    expect(g.scores()).toEqual([
      ['אורח', 1000],
      ['דנה', 0],
    ]);
  });

  it('a second entry under the same name does not cut off the browser player already on it', () => {
    const g = setup([DANA]);
    g.browser('דנה');
    g.core.start();
    g.core.addParticipant({ name: 'דנה', phone: '+972503333333' });
    g.phone.send({ type: 'answer', name: 'דנה', option: 1 });
    expect(g.state().answeredCount).toBe(1);
  });

  it('adding someone who already plays by browser name or assigned call keeps one player', () => {
    const g = setup([]);
    g.browser('נועה');
    g.call(A);
    g.core.assignUnknownCaller(A, 'דנה');
    g.core.addParticipant({ name: 'נועה', phone: '+972503333333' });
    g.core.addParticipant(DANA);
    g.call(B);
    g.call(A);
    expect(g.state().leaderboard).toHaveLength(2);
    expect(g.state().roster.every((r) => r.joined)).toBe(true);
  });

  it('removing a scored participant leaves the others intact and re-adding restores the score', () => {
    const g = setup();
    g.call(A);
    g.call('050-2222222');
    g.core.start();
    g.press(A);
    g.press('050-2222222', 2);
    g.core.close();
    g.core.removeParticipant(DANA.phone);
    expect(g.scores()).toEqual([['יוסי', 0]]);
    expect(g.state().answeredCount).toBe(1);
    g.press(A);
    expect(g.received.at(-1)).toMatchObject({ reason: 'not-on-line' });
    g.core.addParticipant(DANA);
    expect(g.scores()).toEqual([
      ['דנה', 1000],
      ['יוסי', 0],
    ]);
  });

  it('assigning a caller on a corrected-away number does not take over that score', () => {
    const g = setup([DANA]);
    g.call(A);
    g.core.start();
    g.press(A);
    g.core.close();
    g.core.updateParticipant(DANA.phone, { name: 'דנה', phone: '+972503333333' });
    g.call(A);
    expect(g.core.assignUnknownCaller(A, 'אורח')).toBe(true);
    expect(g.scores()).toEqual([
      ['דנה', 1000],
      ['אורח', 0],
    ]);
  });
});

describe('answer channel payload validation', () => {
  it('ignores malformed messages from other windows', () => {
    const g = setup();
    const bad: unknown[] = [
      null,
      'join',
      { type: 'join' },
      { type: 'join', roomCode: 1234, name: 'x' },
      { type: 'join', roomCode: '1234', name: { x: 1 } },
      { type: 'answer', option: 1 },
      { type: 'answer', name: 'x', option: '1' },
      { type: 'sync' },
      { type: 'join', roomCode: '1234', name: 'x', phone: null },
      { type: 'join', roomCode: '1234', phone: A, name: 7 },
      { type: 'answer', name: 'x', phone: {}, option: 1 },
    ];
    for (const message of bad) {
      expect(() => g.phone.send(message as ChannelMessage)).not.toThrow();
    }
    expect(g.state().joined).toEqual([]);
    expect(g.received).toEqual([]);
  });
});

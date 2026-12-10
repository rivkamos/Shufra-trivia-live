import { copyTitle } from './copy-title';
import {
  buildNewGame,
  MAX_GAME_TITLE_LENGTH,
  newRoomCode,
  pickRoomCode,
  toPlayableGame,
} from './game-rules';
import { OrganizerGame } from './model';

describe('new game rules', () => {
  it('trims the title and the call-in number', () => {
    expect(buildNewGame({ title: ' ערב ', gameNumber: ' 03-555-0199 ' })).toEqual({
      ok: true,
      value: { title: 'ערב', gameNumber: '03-555-0199' },
    });
  });

  it.each([
    [' ', '03-555-0199', 'title-required'],
    ['ערב', 'abc', 'invalid-phone'],
    ['ערב', '123456', 'invalid-phone'],
    ['ערב', '1234567890123456', 'invalid-phone'],
  ])('refuses %j / %j', (title, gameNumber, error) => {
    expect(buildNewGame({ title, gameNumber })).toEqual({ ok: false, error });
  });

  it('limits the length of the title, after trimming', () => {
    const longest = 'א'.repeat(MAX_GAME_TITLE_LENGTH);
    const gameNumber = '03-555-0199';
    expect(buildNewGame({ title: ` ${longest} `, gameNumber }).ok).toBe(true);
    expect(buildNewGame({ title: `${longest}א`, gameNumber })).toEqual({
      ok: false,
      error: 'title-too-long',
    });
  });

  it('shortens a long title so its copies still fit, without splitting a character', () => {
    const title = 'א'.repeat(MAX_GAME_TITLE_LENGTH);
    const first = copyTitle(title, [title]);
    const second = copyTitle(title, [title, first]);
    expect(first).toHaveLength(MAX_GAME_TITLE_LENGTH);
    expect(first.endsWith(' (עותק)')).toBe(true);
    expect(second.endsWith(' (עותק 2)')).toBe(true);
    expect(second.length).toBeLessThanOrEqual(MAX_GAME_TITLE_LENGTH);
    // The cut falls between the two halves of the emoji.
    const emoji = 'א'.repeat(MAX_GAME_TITLE_LENGTH - ' (עותק)'.length - 1) + '😀';
    expect(copyTitle(emoji, [])).not.toMatch(/\p{Surrogate}/u);
  });

  it('picks a free room code however few are left', () => {
    const taken = new Set(Array.from({ length: 9000 }, (_, i) => String(1000 + i)));
    expect(pickRoomCode(taken)).toBeUndefined();
    taken.delete('7342');
    expect(pickRoomCode(taken)).toBe('7342');
  });

  it('draws 4-digit room codes', () => {
    expect(newRoomCode()).toMatch(/^[1-9]\d{3}$/);
  });
});

describe('toPlayableGame', () => {
  const question = (text: string) => ({ id: text, text, options: ['א', 'ב'], correctIndex: 0 });
  const game: OrganizerGame = {
    id: 'g',
    title: 'ערב',
    gameNumber: '03-555-0199',
    roomCode: '1234',
    questions: [],
    participants: [{ name: 'דנה', phone: '+972501111111' }],
  };

  it('is undefined without questions', () => {
    expect(toPlayableGame(game)).toBeUndefined();
  });

  it('plays the first question then the rest, in order', () => {
    const questions = [question('1'), question('2')];

    expect(toPlayableGame({ ...game, questions })).toEqual({
      id: 'g',
      title: 'ערב',
      gameNumber: '03-555-0199',
      roomCode: '1234',
      participants: game.participants,
      question: questions[0],
      followUpQuestions: [questions[1]],
    });
  });
});

import { buildNewGame, newRoomCode, toPlayableGame } from './game-rules';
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

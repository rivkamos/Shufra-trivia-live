import { GameCore, normalizePhone, type AnswerChannel, type Game } from './client-domain';

describe('client domain reuse', () => {
  it('normalizes phones with the very same rules as the client', () => {
    expect(normalizePhone('050-123-4567')).toBe('+972501234567');
  });

  it('runs the client GameCore on the server', () => {
    const channel: AnswerChannel = { send: () => undefined, subscribe: () => () => undefined };
    const game: Game = {
      id: 'g1',
      title: 'משחק',
      gameNumber: '100',
      roomCode: '1234',
      participants: [{ name: 'דנה', phone: '0501234567' }],
      question: { text: 'שאלה', options: ['א', 'ב'], correctIndex: 0 },
    };

    const core = new GameCore(game, channel);

    expect(core.state()).toMatchObject({ phase: 'lobby', title: 'משחק' });
    core.dispose();
  });
});

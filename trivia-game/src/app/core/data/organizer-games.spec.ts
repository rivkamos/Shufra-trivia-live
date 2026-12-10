import { MockDataGateway } from './mock-data-gateway';

async function signedIn() {
  const gateway = new MockDataGateway();
  await gateway.signUp('dana@example.com', 'sandwich-42');
  return gateway;
}

describe('organizer games through the data gateway', () => {
  it('creates a game with a name and a call-in number, and lists it', async () => {
    const gateway = await signedIn();
    const result = await gateway.createGame({ title: 'ערב חידון', gameNumber: '03-555-0199' });
    expect(result.ok).toBe(true);
    const games = await gateway.listGames();
    expect(games.map((g) => [g.title, g.gameNumber, g.questions.length])).toEqual([
      ['ערב חידון', '03-555-0199', 0],
    ]);
  });

  it('rejects a game without a name or with a call-in number that is not a phone number', async () => {
    const gateway = await signedIn();
    expect(await gateway.createGame({ title: '  ', gameNumber: '03-555-0199' })).toEqual({
      ok: false,
      error: 'title-required',
    });
    expect(await gateway.createGame({ title: 'חידון', gameNumber: 'abc' })).toEqual({
      ok: false,
      error: 'invalid-phone',
    });
    expect(await gateway.listGames()).toEqual([]);
  });

  it('adds a question with 2-4 answers, one correct, and a timer', async () => {
    const gateway = await signedIn();
    const created = await gateway.createGame({ title: 'חידון', gameNumber: '03-555-0199' });
    if (!created.ok) throw new Error('setup');
    const result = await gateway.addQuestion(created.game.id, {
      text: 'מהי בירת צרפת?',
      answers: [
        { text: 'פריז', correct: true },
        { text: 'ליון', correct: false },
      ],
      seconds: 15,
    });
    expect(result.ok).toBe(true);
    expect((await gateway.listGames())[0].questions).toEqual([
      {
        id: expect.any(String),
        text: 'מהי בירת צרפת?',
        options: ['פריז', 'ליון'],
        correctIndex: 0,
        seconds: 15,
      },
    ]);
  });

  describe('question validation blocks bad questions and stores nothing', () => {
    const a = (text: string, correct = false) => ({ text, correct });
    const cases: [string, ReturnType<typeof a>[], string][] = [
      ['fewer than 2 answers', [a('פריז', true)], 'too-few-answers'],
      ['blank answers do not count', [a('פריז', true), a('  ')], 'too-few-answers'],
      ['no correct answer', [a('פריז'), a('ליון')], 'no-correct-answer'],
      [
        'more than one correct answer',
        [a('פריז', true), a('ליון', true)],
        'multiple-correct-answers',
      ],
      ['more than 4 answers', [a('1', true), a('2'), a('3'), a('4'), a('5')], 'too-many-answers'],
    ];
    for (const [name, answers, error] of cases) {
      it(name, async () => {
        const gateway = await signedIn();
        const created = await gateway.createGame({ title: 'חידון', gameNumber: '03-555-0199' });
        if (!created.ok) throw new Error('setup');
        const result = await gateway.addQuestion(created.game.id, {
          text: 'שאלה?',
          answers,
          seconds: 15,
        });
        expect(result).toEqual({ ok: false, error });
        expect((await gateway.listGames())[0].questions).toEqual([]);
      });
    }

    it('empty text and a timer out of range', async () => {
      const gateway = await signedIn();
      const created = await gateway.createGame({ title: 'חידון', gameNumber: '03-555-0199' });
      if (!created.ok) throw new Error('setup');
      const answers = [a('פריז', true), a('ליון')];
      expect(
        await gateway.addQuestion(created.game.id, { text: ' ', answers, seconds: 15 }),
      ).toEqual({ ok: false, error: 'text-required' });
      expect(
        await gateway.addQuestion(created.game.id, { text: 'ש?', answers, seconds: 0 }),
      ).toEqual({ ok: false, error: 'invalid-timer' });
    });
  });

  it('refuses a signed-out caller and another organizer game', async () => {
    const gateway = await signedIn();
    const created = await gateway.createGame({ title: 'חידון', gameNumber: '03-555-0199' });
    if (!created.ok) throw new Error('setup');
    await gateway.logout();
    expect(await gateway.listGames()).toEqual([]);
    expect(await gateway.createGame({ title: 'x', gameNumber: '03-555-0199' })).toEqual({
      ok: false,
      error: 'not-signed-in',
    });
    await gateway.signUp('other@example.com', 'sandwich-42');
    const answers = [
      { text: 'א', correct: true },
      { text: 'ב', correct: false },
    ];
    expect(
      await gateway.addQuestion(created.game.id, { text: 'ש?', answers, seconds: 15 }),
    ).toEqual({ ok: false, error: 'not-found' });
  });
});

describe('changing a game roster through the data gateway', () => {
  async function withRoster() {
    const gateway = new MockDataGateway();
    await gateway.signUp('dana@example.com', 'sandwich-42');
    const created = await gateway.createGame({ title: 'ערב', gameNumber: '03-555-0199' });
    if (!created.ok) throw new Error('setup');
    const { id } = created.game;
    await gateway.addGameParticipant(id, { name: 'דנה', phone: '050-1111111' });
    await gateway.addGameParticipant(id, { name: 'יוסי', phone: '052-2222222' });
    return { gateway, id };
  }

  it('updates an entry, refusing a phone another entry holds', async () => {
    const { gateway, id } = await withRoster();
    expect(
      await gateway.updateGameParticipant(id, '050-1111111', { name: 'דנה', phone: '0522222222' }),
    ).toEqual({ ok: false, error: 'duplicate-phone' });
    const result = await gateway.updateGameParticipant(id, '050-1111111', {
      name: 'דנה כהן',
      phone: '050-1111111',
    });
    expect(result.ok && result.game.participants[0].name).toBe('דנה כהן');
  });

  it('removes an entry, and refuses for another organizer', async () => {
    const { gateway, id } = await withRoster();
    const result = await gateway.removeGameParticipant(id, '+972501111111');
    expect(result.ok && result.game.participants.map((p) => p.name)).toEqual(['יוסי']);
    await gateway.signUp('other@example.com', 'sandwich-42');
    expect(await gateway.removeGameParticipant(id, '052-2222222')).toEqual({
      ok: false,
      error: 'not-found',
    });
  });
});

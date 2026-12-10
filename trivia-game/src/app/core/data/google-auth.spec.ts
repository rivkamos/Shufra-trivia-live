import { MockDataGateway } from './mock-data-gateway';

// The mocked Google identity is injected so tests state which email "Google" returns.
const EMAIL = 'dana@gmail.com';
const PASSWORD = 'sandwich-42';
const SIGNED_IN = { ok: true, organizer: { email: EMAIL } };

describe('mocked Google login through the data gateway', () => {
  async function createGame(gateway: MockDataGateway): Promise<void> {
    await gateway.createGame({ title: 'ערב חידון', gameNumber: '03-555-0199' });
  }

  it('signs in a dummy organizer', async () => {
    const gateway = new MockDataGateway();
    const result = await gateway.loginWithGoogle();
    expect(result.ok).toBe(true);
    expect(await gateway.currentOrganizer()).toEqual({ email: 'demo.organizer@gmail.com' });
  });

  it('reaches the same account every time the same email signs in', async () => {
    const gateway = new MockDataGateway(EMAIL);
    await gateway.loginWithGoogle();
    await createGame(gateway);
    await gateway.logout();
    expect(await gateway.loginWithGoogle()).toEqual(SIGNED_IN);
    expect(await gateway.listGames()).toHaveLength(1);
  });

  it('joins an existing email account, which keeps its password and games', async () => {
    // The Google address is matched the same way as a typed one: trimmed, case-insensitive.
    const gateway = new MockDataGateway(' Dana@Gmail.com ');
    await gateway.signUp(EMAIL, PASSWORD);
    await createGame(gateway);
    await gateway.logout();

    expect(await gateway.loginWithGoogle()).toEqual(SIGNED_IN);
    expect(await gateway.listGames()).toHaveLength(1);
    await gateway.logout();
    expect(await gateway.login(EMAIL, PASSWORD)).toEqual(SIGNED_IN);
    expect(await gateway.listGames()).toHaveLength(1);
  });

  it('keeps one question bank per account across Google and password sign-in', async () => {
    const gateway = new MockDataGateway(' Dana@Gmail.com ');
    await gateway.signUp(EMAIL, PASSWORD);
    const created = await gateway.createGame({ title: 'ערב חידון', gameNumber: '03-555-0199' });
    if (!created.ok) throw new Error('setup');
    await gateway.addQuestion(created.game.id, {
      text: 'מהי בירת צרפת?',
      answers: [
        { text: 'פריז', correct: true },
        { text: 'ליון', correct: false },
      ],
      seconds: 20,
    });
    await gateway.logout();
    await gateway.loginWithGoogle();
    await gateway.saveQuestionToBank(created.game.id, 0);
    const bank = await gateway.listBankQuestions();
    expect(bank).toHaveLength(1);

    await gateway.logout();
    expect(await gateway.listBankQuestions()).toEqual([]);
    await gateway.login(EMAIL, PASSWORD);
    expect(await gateway.listBankQuestions()).toEqual(bank);
  });

  it('does not let a later email sign-up or login create a second account', async () => {
    const gateway = new MockDataGateway(EMAIL);
    await gateway.loginWithGoogle();
    await createGame(gateway);
    await gateway.logout();

    expect(await gateway.signUp(EMAIL, PASSWORD)).toEqual({ ok: false, error: 'duplicate-email' });
    // A Google-only account has no password, so none can open it.
    for (const password of [PASSWORD, '']) {
      expect(await gateway.login(EMAIL, password)).toEqual({
        ok: false,
        error: 'invalid-credentials',
      });
    }
    expect(await gateway.currentOrganizer()).toBeUndefined();
    await gateway.loginWithGoogle();
    expect(await gateway.listGames()).toHaveLength(1);
  });

  it('refuses a sign-up that was still hashing when Google created the account', async () => {
    const gateway = new MockDataGateway(EMAIL);
    const signUp = gateway.signUp(EMAIL, PASSWORD);
    await gateway.loginWithGoogle();
    expect(await signUp).toEqual({ ok: false, error: 'duplicate-email' });
    expect(await gateway.login(EMAIL, PASSWORD)).toEqual({
      ok: false,
      error: 'invalid-credentials',
    });
  });
});

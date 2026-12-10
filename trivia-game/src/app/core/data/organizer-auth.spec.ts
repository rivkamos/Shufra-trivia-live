import { MockDataGateway } from './mock-data-gateway';

describe('organizer accounts through the data gateway', () => {
  it('sign-up creates an account and signs the organizer in', async () => {
    const gateway = new MockDataGateway();
    const result = await gateway.signUp('dana@example.com', 'sandwich-42');
    expect(result).toEqual({ ok: true, organizer: { email: 'dana@example.com' } });
    expect(await gateway.currentOrganizer()).toEqual({ email: 'dana@example.com' });
  });

  it('logs in with the correct password after logging out', async () => {
    const gateway = new MockDataGateway();
    await gateway.signUp('dana@example.com', 'sandwich-42');
    await gateway.logout();
    expect(await gateway.currentOrganizer()).toBeUndefined();
    const result = await gateway.login('Dana@Example.com', 'sandwich-42');
    expect(result).toEqual({ ok: true, organizer: { email: 'dana@example.com' } });
    expect(await gateway.currentOrganizer()).toEqual({ email: 'dana@example.com' });
  });

  it('rejects a wrong password and an unknown email with the same error, and stays signed out', async () => {
    const gateway = new MockDataGateway();
    await gateway.signUp('dana@example.com', 'sandwich-42');
    await gateway.logout();
    expect(await gateway.login('dana@example.com', 'wrong')).toEqual({
      ok: false,
      error: 'invalid-credentials',
    });
    expect(await gateway.login('nobody@example.com', 'sandwich-42')).toEqual({
      ok: false,
      error: 'invalid-credentials',
    });
    expect(await gateway.currentOrganizer()).toBeUndefined();
  });

  it('rejects a duplicate email without touching the existing account', async () => {
    const gateway = new MockDataGateway();
    await gateway.signUp('dana@example.com', 'sandwich-42');
    await gateway.logout();
    expect(await gateway.signUp('DANA@example.com', 'other-pass-1')).toEqual({
      ok: false,
      error: 'duplicate-email',
    });
    expect(await gateway.currentOrganizer()).toBeUndefined();
    expect((await gateway.login('dana@example.com', 'sandwich-42')).ok).toBe(true);
    expect((await gateway.login('dana@example.com', 'other-pass-1')).ok).toBe(false);
  });

  it('rejects a malformed email or a too-short password at sign-up', async () => {
    const gateway = new MockDataGateway();
    expect(await gateway.signUp('not-an-email', 'sandwich-42')).toEqual({
      ok: false,
      error: 'invalid-input',
    });
    expect(await gateway.signUp('dana@example.com', '123')).toEqual({
      ok: false,
      error: 'invalid-input',
    });
    expect(await gateway.currentOrganizer()).toBeUndefined();
  });
});

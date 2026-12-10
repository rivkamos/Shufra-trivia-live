import { GoogleAuthDataGateway } from './google-auth-data-gateway';

describe('GoogleAuthDataGateway', () => {
  function server(email?: string) {
    const calls: string[] = [];
    const http = (async (url: string, init?: RequestInit) => {
      calls.push(`${init?.method ?? 'GET'} ${url}`);
      if (url.endsWith('/logout')) {
        email = undefined;
        return new Response(null, { status: 204 });
      }
      return email ? new Response(JSON.stringify({ email })) : new Response(null, { status: 401 });
    }) as typeof fetch;
    return { calls, http };
  }

  it('leaves for the server to sign in with Google', () => {
    const visited: string[] = [];
    const gateway = new GoogleAuthDataGateway('/api/auth', server().http, (url) =>
      visited.push(url),
    );

    void gateway.loginWithGoogle();

    expect(visited).toEqual(['/api/auth/google']);
  });

  it('takes the signed-in organizer from the server session, and ends it on logout', async () => {
    const { calls, http } = server('dana@gmail.com');
    const gateway = new GoogleAuthDataGateway('/api/auth', http);

    expect(await gateway.currentOrganizer()).toEqual({ email: 'dana@gmail.com' });
    const created = await gateway.createGame({ title: 'ערב חידון', gameNumber: '03-555-0199' });
    expect(created.ok).toBe(true);

    await gateway.logout();
    expect(calls).toContain('POST /api/auth/logout');
    expect(await gateway.currentOrganizer()).toBeUndefined();
  });

  it('is signed out when there is no server', async () => {
    const gateway = new GoogleAuthDataGateway('/api/auth', () =>
      Promise.reject(new TypeError('offline')),
    );

    expect(await gateway.currentOrganizer()).toBeUndefined();
    await expect(gateway.logout()).resolves.toBeUndefined();
  });

  it('stays signed in when the server cannot end the session', async () => {
    const http = (async (url: string) =>
      url.endsWith('/logout')
        ? new Response(null, { status: 500 })
        : new Response(JSON.stringify({ email: 'dana@gmail.com' }))) as typeof fetch;
    const gateway = new GoogleAuthDataGateway('/api/auth', http);
    await gateway.currentOrganizer();

    await expect(gateway.logout()).rejects.toThrow();
    expect(await gateway.currentOrganizer()).toEqual({ email: 'dana@gmail.com' });
  });
});

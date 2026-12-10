import { HttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { CSRF_HEADER } from '../domain/auth-rules';
import { DataGateway } from './data-gateway';
import { HttpDataGateway, NotImplementedError } from './http-data-gateway';
import { MockDataGateway } from './mock-data-gateway';
import { provideDataGateway } from './provide-data-gateway';

const CREDENTIALS = { email: 'dana@example.com', password: 'sandwich-42' };
const SIGNED_IN = { ok: true, organizer: { email: 'dana@example.com' } } as const;

describe('HttpDataGateway', () => {
  let gateway: DataGateway;
  let server: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideDataGateway('http', '/api'), provideHttpClientTesting()],
    });
    gateway = TestBed.inject(DataGateway);
    server = TestBed.inject(HttpTestingController);
  });
  afterEach(() => server.verify());

  it.each([
    ['signUp', '/api/auth/signup'],
    ['login', '/api/auth/login'],
  ] as const)('%s posts the credentials with the CSRF header', async (method, url) => {
    const result = gateway[method](CREDENTIALS.email, CREDENTIALS.password);

    const request = server.expectOne(url);
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual(CREDENTIALS);
    expect(request.request.headers.has(CSRF_HEADER)).toBe(true);
    request.flush(SIGNED_IN);
    expect(await result).toEqual(SIGNED_IN);
  });

  it.each([
    [400, 'invalid-input'],
    [401, 'invalid-credentials'],
    [409, 'duplicate-email'],
    [429, 'too-many-attempts'],
  ])('hands a %i refusal to the UI as a result', async (status, error) => {
    const result = gateway.login(CREDENTIALS.email, CREDENTIALS.password);

    server.expectOne('/api/auth/login').flush({ ok: false, error }, { status, statusText: 'No' });

    expect(await result).toEqual({ ok: false, error });
  });

  it('rejects when the server fails instead of refusing', async () => {
    const result = gateway.login(CREDENTIALS.email, CREDENTIALS.password);

    server.expectOne('/api/auth/login').flush('boom', { status: 500, statusText: 'Error' });

    await expect(result).rejects.toBeDefined();
  });

  it('logs out', async () => {
    const done = gateway.logout();

    const request = server.expectOne('/api/auth/logout');
    expect(request.request.headers.has(CSRF_HEADER)).toBe(true);
    request.flush(null, { status: 204, statusText: 'No Content' });
    await expect(done).resolves.toBeUndefined();
  });

  it('asks the server who is signed in', async () => {
    const organizer = gateway.currentOrganizer();

    const request = server.expectOne('/api/auth/me');
    expect(request.request.method).toBe('GET');
    expect(request.request.headers.has(CSRF_HEADER)).toBe(false);
    request.flush(SIGNED_IN);
    expect(await organizer).toEqual(SIGNED_IN.organizer);
  });

  it('reports nobody when the session is missing or over', async () => {
    const organizer = gateway.currentOrganizer();

    server
      .expectOne('/api/auth/me')
      .flush({ ok: false, error: 'not-signed-in' }, { status: 401, statusText: 'No' });

    expect(await organizer).toBeUndefined();
  });

  it('does not mistake a broken server for being signed out', async () => {
    const organizer = gateway.currentOrganizer();

    server.expectOne('/api/auth/me').flush('down', { status: 502, statusText: 'Bad Gateway' });

    await expect(organizer).rejects.toBeDefined();
  });

  it('keeps the CSRF header away from other origins', async () => {
    const result = firstValueFrom(TestBed.inject(HttpClient).post('https://example.com/x', {}));

    const request = server.expectOne('https://example.com/x');
    expect(request.request.headers.has(CSRF_HEADER)).toBe(false);
    request.flush({});
    await result;
  });

  it('has no Google login, which the server does not offer', async () => {
    expect(gateway.supportsGoogleLogin).toBe(false);
    await expect(gateway.loginWithGoogle()).rejects.toThrow(NotImplementedError);
  });
});

describe('HttpDataGateway: games and questions', () => {
  let gateway: DataGateway;
  let server: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideDataGateway('http', '/api'), provideHttpClientTesting()],
    });
    gateway = TestBed.inject(DataGateway);
    server = TestBed.inject(HttpTestingController);
  });
  afterEach(() => server.verify());

  const INPUT = { text: 'q', answers: [], seconds: 15 };
  const GAME = { id: 'g1' };

  it.each<[string, (g: DataGateway) => Promise<unknown>, string, string, unknown]>([
    [
      'createGame',
      (g) => g.createGame({ title: 't', gameNumber: 'n' }),
      'POST',
      '/api/games',
      { title: 't', gameNumber: 'n' },
    ],
    ['duplicateGame', (g) => g.duplicateGame('g1'), 'POST', '/api/games/g1/duplicate', null],
    ['addQuestion', (g) => g.addQuestion('g1', INPUT), 'POST', '/api/games/g1/questions', INPUT],
    [
      'updateQuestion',
      (g) => g.updateQuestion('g1', 2, INPUT),
      'PUT',
      '/api/games/g1/questions/2',
      INPUT,
    ],
    [
      'deleteQuestion',
      (g) => g.deleteQuestion('g1', 2),
      'DELETE',
      '/api/games/g1/questions/2',
      null,
    ],
    [
      'moveQuestion',
      (g) => g.moveQuestion('g1', 2, 'up'),
      'POST',
      '/api/games/g1/questions/2/move',
      { direction: 'up' },
    ],
    [
      'saveQuestionToBank',
      (g) => g.saveQuestionToBank('g1', 0),
      'POST',
      '/api/games/g1/questions/0/bank',
      null,
    ],
    [
      'importFromBank',
      (g) => g.importFromBank('g1', ['b']),
      'POST',
      '/api/games/g1/import-from-bank',
      { bankIds: ['b'] },
    ],
  ])(
    '%s sends the request and hands back the result or refusal',
    async (_, call, method, url, body) => {
      for (const [status, answer] of [
        [200, { ok: true, game: GAME }],
        [404, { ok: false, error: 'not-found' }],
      ] as const) {
        const result = call(gateway);

        const request = server.expectOne(url);
        expect(request.request.method).toBe(method);
        expect(request.request.body).toEqual(body);
        expect(request.request.headers.has(CSRF_HEADER)).toBe(true);
        request.flush(answer, { status, statusText: 'x' });
        expect(await result).toEqual(answer);
      }
    },
  );

  const PERSON = { name: 'דנה', phone: '050-1234567' };

  it.each<[string, (g: DataGateway) => Promise<unknown>, string, string, unknown]>([
    [
      'attachListToGame',
      (g) => g.attachListToGame('g1', 'l1'),
      'POST',
      '/api/games/g1/participants/from-list',
      { listId: 'l1' },
    ],
    [
      'addGameParticipant',
      (g) => g.addGameParticipant('g1', PERSON),
      'POST',
      '/api/games/g1/participants',
      PERSON,
    ],
    [
      'updateGameParticipant',
      (g) => g.updateGameParticipant('g1', '+972501111111', PERSON),
      'PUT',
      '/api/games/g1/participants',
      { currentPhone: '+972501111111', ...PERSON },
    ],
    [
      'removeGameParticipant',
      (g) => g.removeGameParticipant('g1', '+972501111111'),
      'POST',
      '/api/games/g1/participants/remove',
      { phone: '+972501111111' },
    ],
  ])('%s keeps phones out of the URL', async (_, call, method, url, body) => {
    const result = call(gateway);

    const request = server.expectOne(url);
    expect(request.request.method).toBe(method);
    expect(request.request.body).toEqual(body);
    expect(request.request.headers.has(CSRF_HEADER)).toBe(true);
    request.flush({ ok: false, error: 'roster-full' }, { status: 409, statusText: 'No' });
    expect(await result).toEqual({ ok: false, error: 'roster-full' });
  });

  const signedOut = { ok: false, error: 'not-signed-in' };

  it.each<[string, (g: DataGateway) => Promise<unknown>, string, object, unknown, unknown]>([
    ['listGames', (g) => g.listGames(), '/api/games', { ok: true, games: [GAME] }, [GAME], []],
    [
      'listBankQuestions',
      (g) => g.listBankQuestions(),
      '/api/question-bank',
      { ok: true, bank: [GAME] },
      [GAME],
      [],
    ],
    [
      'getPlayableGame',
      (g) => g.getPlayableGame('g1'),
      '/api/games/g1/playable',
      { ok: true, game: GAME },
      GAME,
      undefined,
    ],
  ])(
    '%s reads from the server, and gives nothing when signed out',
    async (_, call, url, answer, value, nothing) => {
      const found = call(gateway);
      server.expectOne(url).flush(answer);
      expect(await found).toEqual(value);

      const refused = call(gateway);
      server.expectOne(url).flush(signedOut, { status: 401, statusText: 'No' });
      expect(await refused).toEqual(nothing);

      const broken = call(gateway);
      server.expectOne(url).flush('down', { status: 502, statusText: 'Bad Gateway' });
      await expect(broken).rejects.toBeDefined();
    },
  );

  it('has no game to play when the server does not find one', async () => {
    const game = gateway.getPlayableGame('a/b');

    server
      .expectOne('/api/games/a%2Fb/playable')
      .flush({ ok: false, error: 'not-found' }, { status: 404, statusText: 'No' });

    expect(await game).toBeUndefined();
  });

  it('loads the demo game', async () => {
    const game = gateway.getGame();

    server.expectOne('/api/demo-game').flush({ ok: true, game: GAME });

    expect(await game).toEqual(GAME);
  });
});

describe('HttpDataGateway participant lists', () => {
  const PERSON = { name: 'דנה', phone: '050-1234567' };
  const LIST = { id: 'l1', name: 'מועדון', participants: [] };
  let gateway: DataGateway;
  let server: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideDataGateway('http', '/api'), provideHttpClientTesting()],
    });
    gateway = TestBed.inject(DataGateway);
    server = TestBed.inject(HttpTestingController);
  });
  afterEach(() => server.verify());

  it.each([
    [
      'create',
      (g: DataGateway) => g.createParticipantList('מועדון'),
      'POST',
      '/api/participant-lists',
      { name: 'מועדון' },
    ],
    [
      'add',
      (g: DataGateway) => g.addListParticipant('l1', PERSON),
      'POST',
      '/api/participant-lists/l1/participants',
      PERSON,
    ],
    [
      'update',
      (g: DataGateway) => g.updateListParticipant('l1', 'p1', PERSON),
      'PUT',
      '/api/participant-lists/l1/participants/p1',
      PERSON,
    ],
    [
      'delete',
      (g: DataGateway) => g.deleteListParticipant('l1', 'p1'),
      'DELETE',
      '/api/participant-lists/l1/participants/p1',
      null,
    ],
    [
      'import',
      (g: DataGateway) => g.importListParticipants('l1', [PERSON]),
      'POST',
      '/api/participant-lists/l1/import',
      { entries: [PERSON] },
    ],
  ])('%s calls its route with the CSRF header', async (_, call, method, url, body) => {
    const result = call(gateway);

    const request = server.expectOne(url);
    expect(request.request.method).toBe(method);
    expect(request.request.body).toEqual(body);
    expect(request.request.headers.has(CSRF_HEADER)).toBe(true);
    request.flush({ ok: true, list: LIST });
    expect(await result).toEqual({ ok: true, list: LIST });
  });

  it('hands a refusal to the UI as a result', async () => {
    const result = gateway.addListParticipant('l1', PERSON);

    server
      .expectOne('/api/participant-lists/l1/participants')
      .flush({ ok: false, error: 'duplicate-phone' }, { status: 409, statusText: 'No' });

    expect(await result).toEqual({ ok: false, error: 'duplicate-phone' });
  });

  it('gets the lists, and none when signed out', async () => {
    const lists = gateway.listParticipantLists();
    server.expectOne('/api/participant-lists').flush([LIST]);
    expect(await lists).toEqual([LIST]);

    const signedOut = gateway.listParticipantLists();
    server
      .expectOne('/api/participant-lists')
      .flush({ ok: false, error: 'not-signed-in' }, { status: 401, statusText: 'No' });
    expect(await signedOut).toEqual([]);
  });

  it('does not show a broken server as an empty account', async () => {
    const lists = gateway.listParticipantLists();

    server.expectOne('/api/participant-lists').flush('down', { status: 502, statusText: 'Bad' });

    await expect(lists).rejects.toBeDefined();
  });
});

describe('provideDataGateway', () => {
  it('gives the mock, with its Google login, when configured so', () => {
    TestBed.configureTestingModule({ providers: [provideDataGateway('mock', '/api')] });

    expect(TestBed.inject(DataGateway)).toBeInstanceOf(MockDataGateway);
    expect(TestBed.inject(DataGateway).supportsGoogleLogin).toBe(true);
  });

  it('gives the HTTP gateway when configured so', () => {
    TestBed.configureTestingModule({ providers: [provideDataGateway('http', '/api')] });

    expect(TestBed.inject(DataGateway)).toBeInstanceOf(HttpDataGateway);
  });
});

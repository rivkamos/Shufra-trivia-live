import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { DataGateway } from '../../../core/data/data-gateway';
import { MockDataGateway } from '../../../core/data/mock-data-gateway';
import { SERVER_UNREACHABLE } from '../../../core/data/server-status';
import { GAME_MESSAGES, Organizer } from './organizer.component';

describe('Organizer screen: creating a game', () => {
  async function open() {
    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: DataGateway, useClass: MockDataGateway }],
    });
    const gateway = TestBed.inject(DataGateway);
    await gateway.signUp('dana@example.com', 'sandwich-42');
    const fixture = TestBed.createComponent(Organizer);
    await fixture.whenStable();
    await new Promise((r) => setTimeout(r));
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const type = (name: string, value: string) => {
      const input = el.querySelector<HTMLInputElement>(`input[name=${name}]`)!;
      input.value = value;
      input.dispatchEvent(new Event('input'));
      fixture.detectChanges();
    };
    const submit = async () => {
      el.querySelector('form')!.dispatchEvent(new Event('submit'));
      await fixture.whenStable();
      await new Promise((r) => setTimeout(r));
      fixture.detectChanges();
    };
    return { el, gateway, type, submit };
  }

  it('creates a game with a name and a call-in number and lists it with a link to build it', async () => {
    const { el, gateway, type, submit } = await open();
    type('title', 'ערב חידון');
    type('gameNumber', '03-555-0199');
    await submit();
    const games = await gateway.listGames();
    expect(games).toHaveLength(1);
    const row = el.querySelector('.gamelist li');
    expect(row?.textContent).toContain('ערב חידון');
    expect(row?.textContent).toContain('03-555-0199');
    expect(row?.querySelector('a')?.getAttribute('href')).toBe(`/organizer/games/${games[0].id}`);
  });

  it('explains in Hebrew when the name is missing or the number is not a phone number', async () => {
    const { el, gateway, type, submit } = await open();
    type('gameNumber', '03-555-0199');
    await submit();
    expect(el.querySelector('.formerror')?.textContent).toContain(GAME_MESSAGES['title-required']);
    type('title', 'חידון');
    type('gameNumber', 'abc');
    await submit();
    expect(el.querySelector('.formerror')?.textContent).toContain(GAME_MESSAGES['invalid-phone']);
    expect(await gateway.listGames()).toEqual([]);
  });

  it('duplicates a game and opens the copy for editing', async () => {
    const { el, gateway, type, submit } = await open();
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    type('title', 'ערב חידון');
    type('gameNumber', '03-555-0199');
    await submit();

    el.querySelector<HTMLButtonElement>('[data-duplicate]')!.click();
    await new Promise((r) => setTimeout(r));

    const games = await gateway.listGames();
    expect(games.map((g) => g.title)).toEqual(['ערב חידון', 'ערב חידון (עותק)']);
    expect(navigate).toHaveBeenCalledWith(['/organizer/games', games[1].id]);
    expect(el.querySelectorAll('.glowbtn, .pillbtn')).toHaveLength(1);
  });

  it('blocks another duplication until the copy has opened', async () => {
    const { el, type, submit } = await open();
    vi.spyOn(TestBed.inject(Router), 'navigate').mockReturnValue(new Promise<boolean>(() => {}));
    type('title', 'ערב חידון');
    type('gameNumber', '03-555-0199');
    await submit();

    el.querySelector<HTMLButtonElement>('[data-duplicate]')!.click();
    await new Promise((r) => setTimeout(r));
    TestBed.tick();

    const buttons = [...el.querySelectorAll<HTMLButtonElement>('[data-duplicate]')];
    expect(buttons.map((b) => b.disabled)).toEqual([true, true]);
  });

  it('explains in Hebrew when the game to duplicate cannot be found', async () => {
    const { el, gateway, type, submit } = await open();
    type('title', 'ערב חידון');
    type('gameNumber', '03-555-0199');
    await submit();
    vi.spyOn(gateway, 'duplicateGame').mockResolvedValue({ ok: false, error: 'not-found' });

    el.querySelector<HTMLButtonElement>('[data-duplicate]')!.click();
    await new Promise((r) => setTimeout(r));
    TestBed.tick();

    expect(el.querySelector('[data-duplicate-error]')?.textContent).toContain(
      GAME_MESSAGES['not-found'],
    );
  });
});

describe('Organizer screen when the server cannot be reached', () => {
  const offline = () => Promise.reject(new Error('offline'));

  async function open(gateway: Partial<DataGateway>) {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        {
          provide: DataGateway,
          useValue: {
            currentOrganizer: async () => ({ email: 'dana@example.com' }),
            listGames: async () => [],
            ...gateway,
          },
        },
      ],
    });
    const fixture = TestBed.createComponent(Organizer);
    const el = fixture.nativeElement as HTMLElement;
    const settle = async () => {
      await new Promise((r) => setTimeout(r));
      fixture.detectChanges();
    };
    await settle();
    return { el, settle, message: () => el.querySelector('[data-server-error]')?.textContent };
  }

  it('says so when it cannot load who is signed in', async () => {
    const { message } = await open({ currentOrganizer: offline });

    expect(message()).toContain(SERVER_UNREACHABLE);
  });

  it('says so when it cannot load the games', async () => {
    const { message } = await open({ listGames: offline });

    expect(message()).toContain(SERVER_UNREACHABLE);
  });

  it('says so, and stays on the page, when signing out fails', async () => {
    const navigate = vi.fn();
    const { el, settle, message } = await open({ logout: offline });
    vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockImplementation(navigate);
    expect(message()?.trim()).toBe('');

    [...el.querySelectorAll('button')].find((b) => b.textContent?.includes('יציאה'))!.click();
    await settle();

    expect(message()).toContain(SERVER_UNREACHABLE);
    expect(navigate).not.toHaveBeenCalled();
  });
});

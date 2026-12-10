import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { DataGateway } from '../../../core/data/data-gateway';
import { MockDataGateway } from '../../../core/data/mock-data-gateway';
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
});

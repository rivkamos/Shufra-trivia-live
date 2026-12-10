import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { ANSWER_CHANNEL } from '../../../core/tokens';
import { createLinkedChannels } from '../../../core/testing/linked-answer-channels';
import { DataGateway } from '../../../core/data/data-gateway';
import { Game } from '../../../core/domain/model';
import { Host } from './host.component';

/** The host screen's rendering limits with a full game of 250 (stories 41, 43). */
describe('Host screen with 250 participants', () => {
  const phone = (i: number) => `050${String(1000000 + i)}`;
  const GAME: Game = {
    id: 'g',
    title: 'כנס',
    gameNumber: '03-555-0199',
    roomCode: '4321',
    participants: Array.from({ length: 250 }, (_, i) => ({ name: `חבר ${i}`, phone: phone(i) })),
    question: { text: 'שאלה', options: ['א', 'ב'], correctIndex: 0 },
  };

  async function open(participants = GAME.participants) {
    const [hostEnd, phoneEnd] = createLinkedChannels();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: DataGateway, useValue: { getGame: async () => ({ ...GAME, participants }) } },
        { provide: ANSWER_CHANNEL, useValue: hostEnd },
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { paramMap: convertToParamMap({}) } },
        },
      ],
    });
    const fixture = TestBed.createComponent(Host);
    await fixture.whenStable();
    await new Promise((r) => setTimeout(r));
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const all = (selector: string) => Array.from(el.querySelectorAll<HTMLElement>(selector));
    const click = (selector: string) => {
      all(selector)[0].click();
      fixture.detectChanges();
    };
    const call = (number: string) => {
      phoneEnd.send({ type: 'join', roomCode: GAME.roomCode, phone: number });
      fixture.detectChanges();
    };
    const type = (text: string) => {
      const input = all('.nameinput')[0] as HTMLInputElement;
      input.value = text;
      input.dispatchEvent(new Event('input'));
      fixture.detectChanges();
    };
    /** The live editor's removal, as the host component receives it. */
    const remove = (number: string) => {
      const host = fixture.componentInstance as unknown as { participantRemoved(p: string): void };
      host.participantRemoved(number);
      fixture.detectChanges();
    };
    return { el, all, click, call, type, remove, fixture };
  }

  it('shows every waiting caller on request, without having to ignore anyone first', async () => {
    const { all, click, call } = await open();
    for (let i = 0; i < 15; i++) call(`052${String(2000000 + i)}`);
    click('[data-more-unknown]');
    expect(all('.unknownrow')).toHaveLength(15);
    click('[data-more-unknown]');
    expect(all('.unknownrow')).toHaveLength(10);
  });

  it('finds a Latin name in any case and offers the exact name before longer ones', async () => {
    const names = [...Array.from({ length: 20 }, (_, i) => `Daniel ${i}`), 'Dan'];
    const { all, call, type } = await open(names.map((name, i) => ({ name, phone: phone(i) })));
    call('0522000000');
    type('dan');
    expect(all('.unknownrow button')[0].textContent?.trim()).toBe('שייך לDan');
  });

  it('still shows the typed filter when an assigned number is freed and calls again', async () => {
    const { all, call, type, remove } = await open();
    call('0522000000');
    type('חבר 249');
    all('.unknownrow button')[0].click();
    remove(phone(249));
    call('0522000000');
    expect((all('.nameinput')[0] as HTMLInputElement).value).toBe('חבר 249');
  });

  it('lists everyone in the lobby inside scrolling boxes, with one primary button', async () => {
    const { all, call } = await open();
    for (let i = 0; i < 250; i++) call(phone(i));
    expect(all('.scrolllist .chip')).toHaveLength(250);
    expect(all('.scrolllist .rosterrow.here')).toHaveLength(250);
    expect(all('.glowbtn, .pillbtn')).toHaveLength(1);
  });

  it('limits the assign buttons for unknown callers; typing a name finds anyone', async () => {
    const { el, all, call, fixture } = await open();
    for (let i = 0; i < 15; i++) call(`052${String(2000000 + i)}`);
    expect(all('.unknownrow')).toHaveLength(10);
    expect(el.querySelector('[data-more-unknown]')?.textContent).toContain('5');
    // 12 names per caller plus "assign typed" and "ignore": not 250 per caller.
    expect(all('.unknownrow button')).toHaveLength(10 * 14);
    expect(el.querySelector('[data-more-options]')?.textContent).toContain('238');

    const input = all('.nameinput')[0] as HTMLInputElement;
    input.value = 'חבר 249';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    const buttons = all('.unknownrow')[0].querySelectorAll('button');
    expect(buttons).toHaveLength(3);
    buttons[0].click();
    fixture.detectChanges();
    expect(all('.scrolllist .chip').map((c) => c.textContent)).toEqual(['חבר 249']);
    expect(all('.unknownrow')).toHaveLength(10); // the next waiting caller moved up
  });

  it('shows the top 10 on the board so the primary button stays near, and all on request', async () => {
    const { all, click, call } = await open();
    for (let i = 0; i < 250; i++) call(phone(i));
    click('.glowbtn');
    click('.pillbtn'); // close the question
    click('.pillbtn'); // show the board
    expect(all('.boardlist .row')).toHaveLength(10);
    expect(all('.glowbtn, .pillbtn')).toHaveLength(1);
    click('[data-toggle-rows]');
    expect(all('.boardlist .row')).toHaveLength(250);
    click('[data-toggle-rows]');
    expect(all('.boardlist .row')).toHaveLength(10);
  });
});

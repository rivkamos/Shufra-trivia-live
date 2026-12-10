import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { DataGateway } from '../../../core/data/data-gateway';
import { MockDataGateway } from '../../../core/data/mock-data-gateway';
import { createLinkedChannels } from '../../../core/testing/linked-answer-channels';
import { ANSWER_CHANNEL } from '../../../core/tokens';
import { Host } from './host.component';

describe('Host screen: live editing', () => {
  async function open() {
    const [hostEnd, phoneEnd] = createLinkedChannels();
    const route = { snapshot: { paramMap: convertToParamMap({}) } };
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: DataGateway, useClass: MockDataGateway },
        { provide: ANSWER_CHANNEL, useValue: hostEnd },
        { provide: ActivatedRoute, useValue: route },
      ],
    });
    const gateway = TestBed.inject(DataGateway);
    await gateway.signUp('dana@example.com', 'sandwich-42');
    const created = await gateway.createGame({ title: 'ערב חידון', gameNumber: '03-555-0199' });
    if (!created.ok) throw new Error('setup');
    const { id, roomCode } = created.game;
    for (const text of ['ראשונה', 'שנייה']) {
      await gateway.addQuestion(id, {
        text,
        answers: [
          { text: 'כן', correct: true },
          { text: 'לא', correct: false },
        ],
        seconds: 30,
      });
    }
    await gateway.addGameParticipant(id, { name: 'דנה', phone: '050-1111111' });
    // The route is read when the component is created, so the id can be set after the setup.
    route.snapshot.paramMap = convertToParamMap({ id });

    const fixture = TestBed.createComponent(Host);
    const settle = async () => {
      await new Promise((r) => setTimeout(r));
      await fixture.whenStable();
      fixture.detectChanges();
    };
    await settle();
    const el = fixture.nativeElement as HTMLElement;
    const click = async (selector: string) => {
      el.querySelector<HTMLElement>(selector)!.click();
      await settle();
    };
    const type = (selector: string, value: string) => {
      const input = el.querySelector<HTMLInputElement>(selector)!;
      input.value = value;
      input.dispatchEvent(new Event('input'));
    };
    const submit = async (selector: string) => {
      el.querySelector(selector)!.dispatchEvent(new Event('submit'));
      await settle();
    };
    const call = async (phone: string) => {
      phoneEnd.send({ type: 'join', roomCode, phone });
      await settle();
    };
    const press = async (phone: string) => {
      phoneEnd.send({ type: 'answer', phone, option: 1 });
      await settle();
    };
    const start = () => click('.glowbtn');
    const toBoard = async () => {
      await click('.pillbtn'); // close the question
      await click('.pillbtn'); // show the board
    };
    return { el, click, type, submit, call, press, start, toBoard, gateway };
  }

  it('edits an upcoming question mid-game, and the next question reflects it', async () => {
    const h = await open();
    await h.start();
    await h.click('[data-live-edit]');
    // The open question is locked: only the second one offers editing.
    expect(h.el.querySelectorAll('[data-edit-question]')).toHaveLength(1);
    expect(h.el.querySelector('[data-question-row]')?.textContent).toContain('נעולה');
    await h.click('[data-edit-question]');
    h.type('[data-question-form] [name=text]', 'שנייה מתוקנת');
    await h.submit('[data-question-form]');
    expect(h.el.querySelector('.qtext')?.textContent).toContain('ראשונה');
    await h.toBoard();
    await h.click('.pillbtn');
    expect(h.el.querySelector('.qtext')?.textContent).toContain('שנייה מתוקנת');
  });

  it('a participant added mid-game is recognised when calling, and the open question is unaffected', async () => {
    const h = await open();
    await h.start();
    await h.click('[data-live-edit]');
    h.type('[name=pname]', 'נועה');
    h.type('[name=pphone]', '050-3333333');
    await h.submit('[data-person-form]');
    await h.call('050-3333333');
    await h.press('050-3333333');
    expect(h.el.querySelector('.qtext')?.textContent).toContain('ראשונה');
    expect(h.el.querySelector('.callrow [aria-live]')?.textContent?.trim()).toBe('1/1');
    expect(h.el.querySelector('.unknownrow')).toBeNull();
  });

  it('asks before deleting a participant with points, then takes them off the board', async () => {
    const h = await open();
    await h.call('050-1111111');
    await h.start();
    await h.press('050-1111111');
    await h.toBoard();
    await h.click('[data-live-edit]');
    await h.click('[data-delete-person]');
    expect(h.el.querySelector('[data-person-row] [role=alert]')?.textContent).toContain('נקודות');
    expect(h.el.querySelectorAll('.boardlist .row')).toHaveLength(1);
    await h.click('[data-confirm-person]');
    expect(h.el.querySelectorAll('.boardlist .row')).toHaveLength(0);
    expect((await h.gateway.listGames())[0].participants).toEqual([]);
  });

  it('masks phone numbers in the list, but the edit form holds the full number', async () => {
    const h = await open();
    await h.click('[data-live-edit]');
    const row = () => h.el.querySelector('[data-person-row]')!.textContent;
    expect(row()).toContain('050-***-1111');
    expect(row()).not.toContain('1111111');
    await h.click('[data-edit-person]');
    expect(h.el.querySelector<HTMLInputElement>('[name=pphone]')!.value).toBe('0501111111');
  });

  it('adds no second glowing button, and the panel sits beside the game screen', async () => {
    const h = await open();
    await h.click('[data-live-edit]');
    await h.click('[data-new-question]');
    expect(h.el.querySelectorAll('.glowbtn, .pillbtn')).toHaveLength(1);
    expect(h.el.querySelector('.hostlayout.editing > main + aside app-live-editor')).not.toBeNull();
  });
});

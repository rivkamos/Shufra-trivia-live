import { TestBed } from '@angular/core/testing';
import { ANSWER_CHANNEL } from '../../../core/tokens';
import { createLinkedChannels } from '../../../core/testing/linked-answer-channels';
import { MockDataGateway } from '../../../core/data/mock-data-gateway';
import { GameCore } from '../../../core/domain/game-core';
import { Phone } from './phone.component';

describe('Phone screen: joining by phone number', () => {
  async function open(imageUrl?: string) {
    const gateway = new MockDataGateway();
    await gateway.signUp('dana@example.com', 'sandwich-42');
    const created = await gateway.createGame({ title: 'ערב חידון', gameNumber: '03-555-0199' });
    if (!created.ok) throw new Error('setup');
    await gateway.addQuestion(created.game.id, {
      text: 'מהי בירת צרפת?',
      answers: [
        { text: 'פריז', correct: true },
        { text: 'ליון', correct: false },
      ],
      seconds: 9,
      imageUrl,
    });
    await gateway.addGameParticipant(created.game.id, { name: 'דנה כהן', phone: '050-1234567' });
    const game = await gateway.getPlayableGame(created.game.id);
    const [hostEnd, phoneEnd] = createLinkedChannels();
    const core = new GameCore(game!, hostEnd);
    TestBed.configureTestingModule({
      providers: [{ provide: ANSWER_CHANNEL, useValue: phoneEnd }],
    });
    const fixture = TestBed.createComponent(Phone);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const type = async (selector: string, value: string) => {
      const input = el.querySelector<HTMLInputElement>(selector)!;
      input.value = value;
      input.dispatchEvent(new Event('input'));
      await fixture.whenStable();
      fixture.detectChanges();
    };
    const submit = async () => {
      el.querySelector('form')!.dispatchEvent(new Event('submit'));
      await fixture.whenStable();
      fixture.detectChanges();
    };
    return { el, fixture, core, type, submit, roomCode: game!.roomCode };
  }

  it('asks for a room code and a phone number, with no name field, and one primary button', async () => {
    const { el } = await open();
    expect(el.querySelector('input[name=room]')).not.toBeNull();
    expect(el.querySelector('input[name=phone]')).not.toBeNull();
    expect(el.querySelector('input[name=name]')).toBeNull();
    expect(el.querySelectorAll('.glowbtn').length).toBe(1);
  });

  it('a roster phone with the room code joins and greets the person by their roster name', async () => {
    const { el, type, submit, roomCode, core } = await open();
    await type('input[name=room]', roomCode);
    await type('input[name=phone]', '050-123-4567');
    await submit();
    expect(el.textContent).toContain('שלום דנה כהן');
    expect(core.state().joined).toEqual(['דנה כהן']);
  });

  it('a phone that is not on the roster is refused with a clear message and can try again', async () => {
    const { el, type, submit, roomCode, core } = await open();
    await type('input[name=room]', roomCode);
    await type('input[name=phone]', '050-9999999');
    await submit();
    expect(el.querySelector('[role=alert]')?.textContent).toContain(
      'המספר לא נמצא ברשימת המשתתפים',
    );
    expect(el.querySelector('input[name=phone]')).not.toBeNull();
    expect(core.state().joined).toEqual([]);
  });

  it('a malformed phone number is refused with its own message', async () => {
    const { el, type, submit, roomCode } = await open();
    await type('input[name=room]', roomCode);
    await type('input[name=phone]', 'abc');
    await submit();
    expect(el.querySelector('[role=alert]')?.textContent).toContain('מספר הטלפון אינו תקין');
  });

  it('shows the question image on the phone while the question is open', async () => {
    const pixel = 'data:image/gif;base64,R0lGODlhAQABAAAAACw=';
    const { el, fixture, type, submit, roomCode, core } = await open(pixel);
    await type('input[name=room]', roomCode);
    await type('input[name=phone]', '050-123-4567');
    await submit();
    core.start();
    fixture.detectChanges();
    expect(el.querySelector('[data-question-image]')?.getAttribute('src')).toBe(pixel);
  });

  it('keeps the secondary join by name and room code available', async () => {
    const { el, type, submit, roomCode, fixture } = await open();
    el.querySelector<HTMLButtonElement>('[data-mode-name]')!.click();
    fixture.detectChanges();
    await type('input[name=room]', roomCode);
    await type('input[name=name]', 'אורח');
    await submit();
    expect(el.textContent).toContain('שלום אורח');
  });
});

import { TestBed } from '@angular/core/testing';
import { ANSWER_CHANNEL } from '../../../core/tokens';
import { createLinkedChannels } from '../../../core/testing/linked-answer-channels';
import { MockDataGateway } from '../../../core/data/mock-data-gateway';
import { Clock, GameCore } from '../../../core/domain/game-core';
import { Phone } from './phone.component';

/** Time stands still, so an answer always earns the full speed bonus, however slow the run. */
const frozenClock: Clock = { now: () => 0, setTimeout: () => () => undefined };

describe('Phone screen: joining by phone number', () => {
  async function open(imageUrl?: string, namesakes: string[] = [], videos: string[] = []) {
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
    // Later questions, each with a video.
    for (const videoUrl of videos) {
      await gateway.addQuestion(created.game.id, {
        text: 'מה בסרטון?',
        answers: [
          { text: 'חתול', correct: true },
          { text: 'כלב', correct: false },
        ],
        seconds: 9,
        videoUrl,
      });
    }
    await gateway.addGameParticipant(created.game.id, { name: 'דנה כהן', phone: '050-1234567' });
    for (const phone of namesakes) {
      await gateway.addGameParticipant(created.game.id, { name: 'דנה כהן', phone });
    }
    const game = await gateway.getPlayableGame(created.game.id);
    const [hostEnd, phoneEnd] = createLinkedChannels();
    const core = new GameCore(game!, hostEnd, { clock: frozenClock });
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
    return { el, fixture, core, type, submit, hostEnd, phoneEnd, roomCode: game!.roomCode };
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

  it('unlocks the answers when the question index changes, whatever phases were seen', async () => {
    const { el, fixture, type, submit, roomCode, core, hostEnd } = await open();
    await type('input[name=room]', roomCode);
    await type('input[name=phone]', '050-123-4567');
    await submit();
    core.start();
    fixture.detectChanges();
    el.querySelector<HTMLButtonElement>('button.ans')!.click();
    fixture.detectChanges();
    expect(el.querySelector<HTMLButtonElement>('button.ans')!.disabled).toBe(true);

    // The board in between never reached this phone.
    hostEnd.send({ type: 'state', state: { ...core.state(), questionIndex: 1 } });
    fixture.detectChanges();
    expect(el.querySelector<HTMLButtonElement>('button.ans')!.disabled).toBe(false);
  });

  it('says an answer was not counted when the host already has one from this number', async () => {
    const { el, fixture, type, submit, roomCode, core, hostEnd } = await open();
    await type('input[name=room]', roomCode);
    await type('input[name=phone]', '050-123-4567');
    await submit();
    core.start();
    // The keypad answered first (as the host saw it, before this tab was reloaded).
    TestBed.inject(ANSWER_CHANNEL).send({ type: 'answer', phone: '050-1234567', option: 1 });
    fixture.detectChanges();
    el.querySelectorAll<HTMLButtonElement>('button.ans')[1].click();
    fixture.detectChanges();
    expect(el.textContent).not.toContain('התשובה נקלטה ✓');
    expect(el.querySelector('[role=alert]')?.textContent).toContain('כבר נקלטה תשובה');
    expect(el.querySelector('.ans.picked')).toBeNull();
    expect(el.querySelector<HTMLButtonElement>('button.ans')!.disabled).toBe(true);

    // The next question starts clean.
    hostEnd.send({ type: 'state', state: { ...core.state(), questionIndex: 1 } });
    fixture.detectChanges();
    expect(el.querySelector('[role=alert]')?.textContent?.trim()).toBe('');
    expect(el.querySelector<HTMLButtonElement>('button.ans')!.disabled).toBe(false);
  });

  it('keeps a counted answer marked when another press from the same number is refused', async () => {
    const { el, fixture, type, submit, roomCode, core } = await open();
    await type('input[name=room]', roomCode);
    await type('input[name=phone]', '050-123-4567');
    await submit();
    core.start();
    fixture.detectChanges();
    el.querySelectorAll<HTMLButtonElement>('button.ans')[1].click();
    TestBed.inject(ANSWER_CHANNEL).send({ type: 'answer', phone: '050-1234567', option: 1 });
    fixture.detectChanges();
    expect(el.textContent).toContain('התשובה נקלטה ✓');
    expect(el.querySelector('.ans.picked')).not.toBeNull();
    expect(el.querySelector('[role=alert]')?.textContent?.trim()).toBe('');
  });

  it('unlocks the options when the host starts the game over', async () => {
    const { el, fixture, type, submit, roomCode, core, hostEnd } = await open();
    await type('input[name=room]', roomCode);
    await type('input[name=phone]', '050-123-4567');
    await submit();
    core.start();
    TestBed.inject(ANSWER_CHANNEL).send({ type: 'answer', phone: '050-1234567', option: 1 });
    fixture.detectChanges();
    el.querySelector<HTMLButtonElement>('button.ans')!.click();
    fixture.detectChanges();
    expect(el.querySelector<HTMLButtonElement>('button.ans')!.disabled).toBe(true);

    hostEnd.send({ type: 'state', state: { ...core.state(), phase: 'lobby' } });
    hostEnd.send({ type: 'state', state: core.state() });
    fixture.detectChanges();
    expect(el.querySelector<HTMLButtonElement>('button.ans')!.disabled).toBe(false);
  });

  it('shows the question image during a video preview', async () => {
    const pixel = 'data:image/gif;base64,R0lGODlhAQABAAAAACw=';
    const { el, fixture, type, submit, roomCode, core, hostEnd } = await open();
    await type('input[name=room]', roomCode);
    await type('input[name=phone]', '050-123-4567');
    await submit();
    core.start();
    const s = core.state();
    hostEnd.send({
      type: 'state',
      state: { ...s, phase: 'preview', question: { ...s.question!, imageUrl: pixel } },
    });
    fixture.detectChanges();
    expect(el.querySelector('[data-question-image]')?.getAttribute('src')).toBe(pixel);
  });

  it('during a video preview shows no answer buttons, and unlocks them when answers open', async () => {
    const { el, fixture, type, submit, roomCode, core } = await open(
      undefined,
      [],
      ['https://youtu.be/dQw4w9WgXcQ'],
    );
    await type('input[name=room]', roomCode);
    await type('input[name=phone]', '050-123-4567');
    await submit();
    core.start();
    fixture.detectChanges();
    el.querySelector<HTMLButtonElement>('button.ans')!.click();
    core.showBoard();
    core.nextQuestion();
    fixture.detectChanges();
    expect(el.textContent).toContain('צפו בסרטון במסך הגדול');
    expect(el.querySelector('button.ans')).toBeNull();
    expect(el.querySelector('app-countdown')).toBeNull();

    core.openAnswers();
    fixture.detectChanges();
    const first = el.querySelector<HTMLButtonElement>('button.ans')!;
    expect(first.disabled).toBe(false);
    first.click();
    expect(core.state().answeredCount).toBe(1);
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

  it('a person who joined by phone answers and ranks as themselves, even with a namesake', async () => {
    const other = '052-7654321';
    const { el, fixture, type, submit, roomCode, core } = await open(undefined, [other]);
    // The namesake is a simulated caller on the host side of the same game.
    const namesake = TestBed.inject(ANSWER_CHANNEL);
    namesake.send({ type: 'join', roomCode, phone: other });
    await type('input[name=room]', roomCode);
    await type('input[name=phone]', '050-123-4567');
    await submit();
    core.start();
    namesake.send({ type: 'answer', phone: other, option: 1 }); // first and correct
    fixture.detectChanges();
    el.querySelectorAll<HTMLButtonElement>('button.ans')[1].click(); // we answer wrong
    expect(core.state().answeredCount).toBe(2);
    core.showBoard();
    fixture.detectChanges();
    expect(el.querySelector('.score')?.textContent?.trim()).toBe('0');
  });

  it('an unknown caller the host assigns to a roster entry sees their own rank', async () => {
    const { el, fixture, type, submit, roomCode, core } = await open();
    await type('input[name=room]', roomCode);
    await type('input[name=phone]', '050-9999999');
    await submit();
    core.assignUnknownCaller('050-9999999', 'דנה כהן');
    core.start();
    fixture.detectChanges();
    el.querySelector<HTMLButtonElement>('button.ans')!.click();
    core.showBoard();
    fixture.detectChanges();
    expect(el.querySelector('.score')?.textContent?.trim()).toBe('1000');
  });

  it('a browser player the host renames stays on the game and sees the new name', async () => {
    const { el, fixture, type, submit, roomCode, core } = await open();
    el.querySelector<HTMLButtonElement>('[data-mode-name]')!.click();
    fixture.detectChanges();
    await fixture.whenStable();
    await type('input[name=room]', roomCode);
    await type('input[name=name]', 'דנה כהן');
    await submit();
    core.updateParticipant('050-1234567', { name: 'דנה לוי', phone: '050-1234567' });
    // Someone else is then added under the old name; this tab must keep answering as itself.
    core.addParticipant({ name: 'דנה כהן', phone: '+972507654321' });
    fixture.detectChanges();
    expect(el.textContent).toContain('שלום דנה לוי');
    core.start();
    fixture.detectChanges();
    el.querySelector<HTMLButtonElement>('button.ans')!.click();
    core.close();
    fixture.detectChanges();
    expect(core.state().leaderboard).toEqual([expect.objectContaining({ score: 1000 })]);
  });
});

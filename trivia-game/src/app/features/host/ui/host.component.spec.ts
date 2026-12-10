import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { ANSWER_CHANNEL } from '../../../core/tokens';
import { createLinkedChannels } from '../../../core/testing/linked-answer-channels';
import { DataGateway } from '../../../core/data/data-gateway';
import { MockDataGateway } from '../../../core/data/mock-data-gateway';
import { Host } from './host.component';

describe('Host screen', () => {
  async function open(
    withQuestion: boolean | 'demo',
    imageUrl?: string,
    videoUrl?: string,
    namesakes: string[] = [],
  ) {
    const [hostEnd, phoneEnd] = createLinkedChannels();
    let roomCode = '';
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
    if (withQuestion !== 'demo') {
      await gateway.signUp('dana@example.com', 'sandwich-42');
      const created = await gateway.createGame({ title: 'ערב חידון', gameNumber: '03-555-0199' });
      if (!created.ok) throw new Error('setup');
      roomCode = created.game.roomCode;
      await gateway.addGameParticipant(created.game.id, { name: 'דנה כהן', phone: '050-1234567' });
      for (const phone of namesakes) {
        await gateway.addGameParticipant(created.game.id, { name: 'דנה כהן', phone });
      }
      if (withQuestion) {
        await gateway.addQuestion(created.game.id, {
          text: 'מהי בירת צרפת?',
          answers: [
            { text: 'פריז', correct: true },
            { text: 'ליון', correct: false },
          ],
          seconds: 9,
          imageUrl,
          videoUrl,
        });
      }
      route.snapshot.paramMap = convertToParamMap({ id: created.game.id });
    }
    const fixture = TestBed.createComponent(Host);
    await fixture.whenStable();
    await new Promise((r) => setTimeout(r));
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const clickStart = async () => {
      el.querySelector<HTMLButtonElement>('.glowbtn')!.click();
      fixture.detectChanges();
    };
    /** For a video question: from the preview to the open question. */
    const openAnswers = clickStart;
    return { el, clickStart, openAnswers, fixture, phoneEnd, roomCode };
  }

  it("links to the simulation console with this game's room code", async () => {
    const { el, roomCode } = await open(true);
    expect(el.querySelector('a.consolelink')?.getAttribute('href')).toBe(
      `/console?room=${roomCode}`,
    );
  });

  it('shows the organizer game number in the join instructions', async () => {
    const { el } = await open(true);
    expect(el.textContent).toContain('ערב חידון');
    expect(el.querySelector('.hero')?.textContent).toContain('03-555-0199');
  });

  it('the question screen shows the game number and the call instruction next to numbered options', async () => {
    const { el, clickStart } = await open(true);
    await clickStart();
    const call = el.querySelector('.callrow')?.textContent ?? '';
    expect(call).toContain('התקשרו ולחצו 1 עד 4');
    expect(call).toContain('03-555-0199');
    const keys = Array.from(el.querySelectorAll('.grid4 .ans i')).map((i) => i.textContent?.trim());
    expect(keys).toEqual(['1', '2']);
  });

  it('starting runs the organizer question and its timer, not the demo data', async () => {
    const { el, clickStart } = await open(true);
    await clickStart();
    expect(el.querySelector('.qtext')?.textContent).toContain('מהי בירת צרפת?');
    expect(el.textContent).not.toContain('בירת אוסטרליה');
  });

  it('shows the question image on the projector while the question runs, and none when there is no image', async () => {
    const pixel = 'data:image/gif;base64,R0lGODlhAQABAAAAACw=';
    const withImage = await open(true, pixel);
    await withImage.clickStart();
    expect(withImage.el.querySelector('[data-question-image]')?.getAttribute('src')).toBe(pixel);
    TestBed.resetTestingModule();
    const plain = await open(true);
    await plain.clickStart();
    expect(plain.el.querySelector('[data-question-image]')).toBeNull();
  });

  it('shows a locked-down embedded player for a valid video link while the question runs', async () => {
    const { el, clickStart, openAnswers } = await open(
      true,
      undefined,
      'https://www.youtube.com/watch?v=dQw4w9WgXcQ&autoplay=1',
    );
    await clickStart();
    await openAnswers();
    const frame = el.querySelector<HTMLIFrameElement>('iframe[data-question-video]')!;
    expect(frame.getAttribute('src')).toBe(
      'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?rel=0&playsinline=1',
    );
    expect(frame.getAttribute('sandbox')).toBe(
      'allow-scripts allow-same-origin allow-presentation',
    );
    expect(frame.getAttribute('referrerpolicy')).toBe('strict-origin-when-cross-origin');
    expect(frame.getAttribute('title')).toBeTruthy();
    expect(frame.getAttribute('allow')).not.toContain('autoplay');
  });

  it('previews a video question: no timer or options, one primary button that opens the answers', async () => {
    const { el, clickStart, openAnswers, fixture, phoneEnd, roomCode } = await open(
      true,
      undefined,
      'https://youtu.be/dQw4w9WgXcQ',
    );
    phoneEnd.send({ type: 'join', roomCode, phone: '050-1234567' });
    await clickStart();
    expect(el.querySelector('.qtext')?.textContent).toContain('מהי בירת צרפת?');
    expect(el.querySelector('[data-question-video]')).not.toBeNull();
    expect(el.querySelector('app-countdown')).toBeNull();
    expect(el.querySelector('.ans')).toBeNull();
    const primary = el.querySelectorAll('.glowbtn');
    expect(primary).toHaveLength(1);
    expect(primary[0].textContent).toContain('פתיחת תשובות');
    phoneEnd.send({ type: 'answer', phone: '050-1234567', option: 1 });
    fixture.detectChanges();

    await openAnswers();
    expect(el.querySelector('app-countdown')).not.toBeNull();
    expect(el.querySelectorAll('.ans')).toHaveLength(2);
    expect(el.querySelector('.callrow [aria-live]')?.textContent?.trim()).toBe('0/1');
  });

  it('keeps the same player when the answers open, so a playing video is not restarted', async () => {
    const { el, clickStart, openAnswers } = await open(
      true,
      undefined,
      'https://youtu.be/dQw4w9WgXcQ',
    );
    await clickStart();
    const frame = el.querySelector('iframe[data-question-video]');
    expect(frame).not.toBeNull();
    await openAnswers();
    expect(el.querySelector('app-countdown')).not.toBeNull();
    expect(el.querySelector('iframe[data-question-video]')).toBe(frame);
  });

  it('shows the question image during a video preview', async () => {
    const pixel = 'data:image/gif;base64,R0lGODlhAQABAAAAACw=';
    const { el, clickStart } = await open(true, pixel, 'https://youtu.be/dQw4w9WgXcQ');
    await clickStart();
    expect(el.querySelector('app-countdown')).toBeNull();
    expect(el.querySelector('[data-question-image]')?.getAttribute('src')).toBe(pixel);
  });

  it('shows no player when the question has no video', async () => {
    const { el, clickStart } = await open(true);
    await clickStart();
    expect(el.querySelector('[data-question-video]')).toBeNull();
  });

  it('tells the organizer when the game has no questions yet instead of starting', async () => {
    const { el } = await open(false);
    expect(el.textContent).toContain('אין עדיין שאלות במשחק');
    expect(el.querySelector('.glowbtn')).toBeNull();
  });

  it('keeps the demo game working at the public path', async () => {
    const { el, clickStart } = await open('demo');
    expect(el.querySelector('.hero')?.textContent).toContain('03-555-0100');
    await clickStart();
    expect(el.querySelector('.qtext')?.textContent).toContain('בירת אוסטרליה');
  });

  it('an organizer game shows its random room code on the lobby and on every later screen', async () => {
    const { el, clickStart, roomCode } = await open(true);
    expect(roomCode).toMatch(/^\d{4}$/);
    expect(el.querySelector('.hero')?.textContent).toContain(roomCode);
    await clickStart();
    expect(el.querySelector('.nav')?.textContent).toContain(roomCode);
  });

  it('a phone joining with that room code and a roster phone shows the roster name on the host', async () => {
    const { el, fixture, phoneEnd, roomCode } = await open(true);
    phoneEnd.send({ type: 'join', roomCode, phone: '+972-50-123-4567' });
    fixture.detectChanges();
    expect(el.querySelector('.chip')?.textContent).toContain('דנה כהן');
  });

  it('an unknown caller shows as "לא מוכר" with their number; one click on a roster name assigns them', async () => {
    const { el, fixture, phoneEnd, roomCode } = await open(true);
    phoneEnd.send({ type: 'join', roomCode, phone: '050-999-9999' });
    fixture.detectChanges();
    const row = el.querySelector('.unknownrow')!;
    expect(row.textContent).toContain('לא מוכר');
    expect(row.textContent).toContain('050-***-9999');
    expect(el.textContent).not.toContain('9999999');
    expect(el.textContent).not.toContain('1234567');
    const assign = Array.from(row.querySelectorAll<HTMLButtonElement>('.smallbtn')).find((b) =>
      b.textContent?.includes('דנה כהן'),
    )!;
    assign.click();
    fixture.detectChanges();
    expect(el.querySelector('.unknownrow')).toBeNull();
    expect(el.querySelector('.chip')?.textContent).toContain('דנה כהן');
  });

  it('look-alike numbers stay apart on screen, and assigning acts on the real number', async () => {
    const { el, fixture, phoneEnd, roomCode } = await open(true, undefined, undefined, [
      '050-1294567',
    ]);
    phoneEnd.send({ type: 'join', roomCode, phone: '050-999-9999' });
    fixture.detectChanges();
    const button = Array.from(el.querySelectorAll<HTMLButtonElement>('.unknownrow .smallbtn')).find(
      (b) => b.textContent?.includes('050-**9-4567'),
    )!;
    button.click();
    fixture.detectChanges();
    const here = Array.from(el.querySelectorAll('.rosterrow.here'));
    expect(here).toHaveLength(1);
    expect(here[0].textContent).toContain('050-**9-4567');
  });

  it('puts the next step above the leaderboard, so a full board cannot push it off screen', async () => {
    const { el, clickStart, fixture } = await open('demo');
    await clickStart();
    for (let i = 0; i < 2; i++) {
      el.querySelector<HTMLButtonElement>('.pillbtn')!.click();
      fixture.detectChanges();
    }
    const next = el.querySelector('.boardhead .glowbtn, .boardhead .pillbtn')!;
    const board = el.querySelector('.boardlist')!;
    expect(next.compareDocumentPosition(board) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(el.querySelectorAll('.glowbtn, .pillbtn')).toHaveLength(1);
  });

  it('offers a non-glowing way back: to the organizer area, or home from the demo', async () => {
    const own = await open(true);
    const link = own.el.querySelector('a[data-leave]')!;
    expect(link.getAttribute('href')).toBe('/organizer');
    expect(link.classList).not.toContain('glowbtn');
    TestBed.resetTestingModule();
    const demo = await open('demo');
    expect(demo.el.querySelector('a[data-leave]')?.getAttribute('href')).toBe('/');
  });

  it('asks before leaving only while there is a game to lose', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    const { el, fixture, phoneEnd, roomCode, clickStart } = await open(true);
    const host = fixture.componentInstance;
    const unload = () => {
      const event = new Event('beforeunload', { cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    };
    const press = () => {
      el.querySelector<HTMLButtonElement>('.pillbtn, .glowbtn')!.click();
      fixture.detectChanges();
    };
    expect(host.mayLeave()).toBe(true); // empty lobby
    expect(unload()).toBe(false);

    phoneEnd.send({ type: 'join', roomCode, phone: '050-1234567' });
    expect(host.mayLeave()).toBe(false);
    expect(unload()).toBe(true);

    await clickStart();
    expect(host.mayLeave()).toBe(false);
    confirm.mockReturnValue(true);
    expect(host.mayLeave()).toBe(true);

    press(); // close
    press(); // board
    press(); // finish
    confirm.mockClear();
    expect(host.mayLeave()).toBe(true);
    expect(unload()).toBe(false);
    expect(confirm).not.toHaveBeenCalled();
    confirm.mockRestore();
  });

  it('ignoring an unknown caller removes them from the list', async () => {
    const { el, fixture, phoneEnd, roomCode } = await open(true);
    phoneEnd.send({ type: 'join', roomCode, phone: '050-999-9999' });
    fixture.detectChanges();
    el.querySelector<HTMLButtonElement>('.ignorebtn')!.click();
    fixture.detectChanges();
    expect(el.querySelector('.unknownrow')).toBeNull();
    expect(el.querySelectorAll('.chip').length).toBe(0);
  });

  it('with two roster entries of the same name, each gets its own assign button', async () => {
    const { el, fixture, phoneEnd, roomCode } = await open(true, undefined, undefined, [
      '052-7654321',
    ]);
    phoneEnd.send({ type: 'join', roomCode, phone: '050-999-9999' });
    fixture.detectChanges();
    const buttons = Array.from(
      el.querySelectorAll<HTMLButtonElement>('.unknownrow .smallbtn'),
    ).filter((b) => b.textContent?.includes('דנה כהן'));
    expect(buttons).toHaveLength(2);
    buttons.find((b) => b.textContent?.includes('052-***-4321'))!.click();
    fixture.detectChanges();
    const here = Array.from(el.querySelectorAll('.rosterrow.here'));
    expect(here).toHaveLength(1);
    expect(here[0].textContent).toContain('052-***-4321');
  });
});

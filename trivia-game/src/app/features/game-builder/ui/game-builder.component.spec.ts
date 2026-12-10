import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { DataGateway } from '../../../core/data/data-gateway';
import { MockDataGateway } from '../../../core/data/mock-data-gateway';
import { MAX_IMAGE_BYTES } from '../../../core/domain/question-image';
import { ImageDownscaler } from '../data/image-downscaler';
import { MockQuestionGenerator } from '../data/mock-question-generator';
import { QuestionGenerator } from '../domain/question-suggestions';
import {
  GameBuilder,
  IMAGE_MESSAGES,
  QUESTION_MESSAGES,
  ROSTER_MESSAGES,
} from './game-builder.component';

const PIXEL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
const PNG_HEAD = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0];

/** The real downscaler needs a canvas; tests only need a deterministic reference. */
class StubDownscaler extends ImageDownscaler {
  async toImageRef(): Promise<string | undefined> {
    return PIXEL;
  }
}

/** A synthetic file built in memory (never read from disk). */
function fakeFile(type: string, head: number[], size = head.length): File {
  const file = new File([new Uint8Array(head)], 'x', { type });
  Object.defineProperty(file, 'size', { value: size });
  return file;
}

describe('Game builder screen', () => {
  async function open() {
    const route = { snapshot: { paramMap: convertToParamMap({}) } };
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: ImageDownscaler, useClass: StubDownscaler },
        { provide: QuestionGenerator, useClass: MockQuestionGenerator },
        { provide: DataGateway, useClass: MockDataGateway },
        { provide: ActivatedRoute, useValue: route },
      ],
    });
    const gateway = TestBed.inject(DataGateway);
    await gateway.signUp('dana@example.com', 'sandwich-42');
    const created = await gateway.createGame({ title: 'ערב חידון', gameNumber: '03-555-0199' });
    if (!created.ok) throw new Error('setup');
    route.snapshot.paramMap = convertToParamMap({ id: created.game.id });
    const list = await gateway.createParticipantList('חברי המועדון');
    if (!list.ok) throw new Error('setup');
    await gateway.addListParticipant(list.list.id, { name: 'דנה כהן', phone: '050-1234567' });
    const fixture = TestBed.createComponent(GameBuilder);
    await fixture.whenStable();
    await new Promise((r) => setTimeout(r)); // let the gateway promise resolve
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const type = (selector: string, value: string) => {
      const input = el.querySelector<HTMLInputElement>(selector)!;
      input.value = value;
      input.dispatchEvent(new Event('input'));
      fixture.detectChanges(); // like a browser: a render follows each event
    };
    const tick = (selector: string) => {
      el.querySelector<HTMLInputElement>(selector)!.click();
      fixture.detectChanges();
    };
    const submit = async () => {
      el.querySelector('form')!.dispatchEvent(new Event('submit'));
      await fixture.whenStable();
      await new Promise((r) => setTimeout(r)); // ngModel writes values back asynchronously
      fixture.detectChanges();
      await new Promise((r) => setTimeout(r));
      fixture.detectChanges();
    };
    return { fixture, el, gateway, gameId: created.game.id, type, tick, submit };
  }

  it('blocks a question with fewer than 2 answers and says why in Hebrew', async () => {
    const { el, gateway, type, tick, submit } = await open();
    type('input[name=text]', 'מהי בירת צרפת?');
    type('input[name=answer0]', 'פריז');
    tick('input[name=correct0]');
    await submit();
    expect(el.querySelector('.formerror')?.textContent).toContain(
      QUESTION_MESSAGES['too-few-answers'],
    );
    expect((await gateway.listGames())[0].questions).toEqual([]);
  });

  it('blocks a question with no correct answer, and with two correct answers', async () => {
    const { el, type, tick, submit } = await open();
    type('input[name=text]', 'מהי בירת צרפת?');
    type('input[name=answer0]', 'פריז');
    type('input[name=answer1]', 'ליון');
    await submit();
    expect(el.querySelector('.formerror')?.textContent).toContain(
      QUESTION_MESSAGES['no-correct-answer'],
    );
    tick('input[name=correct0]');
    tick('input[name=correct1]');
    await submit();
    expect(el.querySelector('.formerror')?.textContent).toContain(
      QUESTION_MESSAGES['multiple-correct-answers'],
    );
  });

  it('adds a valid question with its timer, lists it and clears the form', async () => {
    const { el, gateway, type, tick, submit } = await open();
    type('input[name=text]', 'מהי בירת צרפת?');
    type('input[name=answer0]', 'פריז');
    type('input[name=answer1]', 'ליון');
    type('input[name=seconds]', '12');
    tick('input[name=correct0]');
    await submit();
    expect(el.querySelector('.formerror')?.textContent?.trim()).toBe('');
    expect(el.querySelector('.questionlist')?.textContent).toContain('מהי בירת צרפת?');
    expect((await gateway.listGames())[0].questions[0].seconds).toBe(12);
    expect(el.querySelector<HTMLInputElement>('input[name=text]')!.value).toBe('');
  });

  it('shows exactly one glowing primary button, the question submit, in every state', async () => {
    const { el, fixture, type, tick, submit } = await open();
    // Both classes carry the glow in styles.css, so both count as primary.
    const expectOnlySubmit = (state: string) => {
      const glowing = Array.from(el.querySelectorAll('.glowbtn, .pillbtn'));
      expect(glowing, state).toEqual([el.querySelector('form button[type=submit]')]);
    };
    const click = async (selector: string) => {
      el.querySelector<HTMLElement>(selector)!.click();
      await new Promise((r) => setTimeout(r));
      fixture.detectChanges();
    };

    expectOnlySubmit('empty game');
    await submit();
    expectOnlySubmit('question error');
    type('input[name=text]', 'מהי בירת צרפת?');
    type('input[name=answer0]', 'פריז');
    type('input[name=answer1]', 'ליון');
    tick('input[name=correct0]');
    await submit();
    expect(el.querySelector('[data-launch]'), 'game can be started').not.toBeNull();
    expectOnlySubmit('game with a question');
    await click('[data-edit="0"]');
    expectOnlySubmit('editing a question');
    await click('[data-delete="0"]');
    expectOnlySubmit('delete confirmation');
    await click('[data-attach-list]');
    expectOnlySubmit('participants attached');
    el.querySelector('[data-roster-form]')!.dispatchEvent(new Event('submit'));
    await new Promise((r) => setTimeout(r));
    fixture.detectChanges();
    expectOnlySubmit('participant error');
  });

  it('lists an approved suggestion among the game questions, with still one glowing button', async () => {
    const { el, fixture, type } = await open();
    const settle = async () => {
      await new Promise((r) => setTimeout(r));
      fixture.detectChanges();
    };
    type('input[name=topic]', 'חלל');
    el.querySelector('app-question-suggestions form')!.dispatchEvent(new Event('submit'));
    await settle();
    expect(el.querySelectorAll('.glowbtn, .pillbtn').length).toBe(1);
    el.querySelector<HTMLButtonElement>('[data-approve]')!.click();
    await settle();
    expect(el.querySelector('.questionlist')?.textContent).toContain('בנושא חלל');
  });

  it('keeps one glowing button with suggestions and a filled bank on screen together', async () => {
    const { el, fixture, type, submit } = await open();
    const settle = async () => {
      await new Promise((r) => setTimeout(r));
      fixture.detectChanges();
    };
    const click = async (selector: string) => {
      el.querySelector<HTMLElement>(selector)!.click();
      await settle();
    };
    const expectOnlySubmit = (state: string) => {
      const glowing = Array.from(el.querySelectorAll('.glowbtn, .pillbtn'));
      expect(glowing, state).toEqual([el.querySelector('.grid2 > form button[type=submit]')]);
    };
    const suggestForm = () => el.querySelector('app-question-suggestions form')!;

    suggestForm().dispatchEvent(new Event('submit'));
    await settle();
    expectOnlySubmit('topic error');
    type('input[name=topic]', 'חלל');
    suggestForm().dispatchEvent(new Event('submit'));
    await settle();
    expectOnlySubmit('suggestions pending');
    await click('[data-approve]');
    await click('[data-bank-save="0"]');
    expect(el.querySelector('.banklist')?.textContent).toContain('בנושא חלל');
    expect(el.querySelector('[data-suggestion]'), 'drafts still pending').not.toBeNull();
    expectOnlySubmit('suggestions and bank entry');
    await click('.banklist input');
    expectOnlySubmit('bank entry picked');
    await click('[data-bank-import]');
    expect(el.querySelectorAll('.questionlist li b').length).toBe(2);
    expectOnlySubmit('imported from bank');
    type('input[name=suggestion-text]', '');
    await click('[data-approve]');
    expectOnlySubmit('suggestion error');
    await submit();
    expectOnlySubmit('question error');
    await click('[data-edit="0"]');
    expectOnlySubmit('editing with both panels filled');
  });

  describe('question image', () => {
    async function pick(ctx: Awaited<ReturnType<typeof open>>, file: File) {
      const input = ctx.el.querySelector<HTMLInputElement>('input[type=file]')!;
      Object.defineProperty(input, 'files', { value: [file], configurable: true });
      input.dispatchEvent(new Event('change'));
      await new Promise((r) => setTimeout(r, 20));
      ctx.fixture.detectChanges();
    }
    const fillValid = (ctx: Awaited<ReturnType<typeof open>>) => {
      ctx.type('input[name=text]', 'מה בתמונה?');
      ctx.type('input[name=answer0]', 'חתול');
      ctx.type('input[name=answer1]', 'כלב');
      ctx.tick('input[name=correct0]');
    };

    it('rejects an oversized file with a Hebrew message and no preview', async () => {
      const ctx = await open();
      await pick(ctx, fakeFile('image/png', PNG_HEAD, MAX_IMAGE_BYTES + 1));
      expect(ctx.el.querySelector('.formerror')?.textContent).toContain(
        IMAGE_MESSAGES['too-large'],
      );
      expect(ctx.el.querySelector('[data-image-preview]')).toBeNull();
    });

    it('rejects svg and a file whose bytes are not the declared image', async () => {
      const ctx = await open();
      await pick(ctx, fakeFile('image/svg+xml', [0x3c, 0x73, 0x76, 0x67]));
      expect(ctx.el.querySelector('.formerror')?.textContent).toContain(
        IMAGE_MESSAGES['unsupported-type'],
      );
      await pick(ctx, fakeFile('image/png', [0x3c, 0x73, 0x76, 0x67]));
      expect(ctx.el.querySelector('[data-image-preview]')).toBeNull();
    });

    it('previews a valid image, saves it with the question, and removing it clears it', async () => {
      const ctx = await open();
      fillValid(ctx);
      await pick(ctx, fakeFile('image/png', PNG_HEAD));
      expect(
        ctx.el.querySelector<HTMLImageElement>('[data-image-preview]')!.getAttribute('src'),
      ).toBe(PIXEL);
      ctx.el.querySelector<HTMLButtonElement>('[data-remove-image]')!.click();
      ctx.fixture.detectChanges();
      expect(ctx.el.querySelector('[data-image-preview]')).toBeNull();
      await pick(ctx, fakeFile('image/png', PNG_HEAD));
      await ctx.submit();
      expect((await ctx.gateway.listGames())[0].questions[0].imageUrl).toBe(PIXEL);
    });

    it('editing keeps the image, and removing it on edit removes it from the question', async () => {
      const ctx = await open();
      fillValid(ctx);
      await pick(ctx, fakeFile('image/png', PNG_HEAD));
      await ctx.submit();
      const click = async (s: string) => {
        ctx.el.querySelector<HTMLButtonElement>(s)!.click();
        await new Promise((r) => setTimeout(r));
        ctx.fixture.detectChanges();
      };
      await click('[data-edit="0"]');
      expect(ctx.el.querySelector('[data-image-preview]')).not.toBeNull();
      await ctx.submit(); // keep
      expect((await ctx.gateway.listGames())[0].questions[0].imageUrl).toBe(PIXEL);
      await click('[data-edit="0"]');
      await click('[data-remove-image]');
      await ctx.submit();
      expect((await ctx.gateway.listGames())[0].questions[0].imageUrl).toBeUndefined();
    });
  });

  describe('question video link', () => {
    const fillValid = (ctx: Awaited<ReturnType<typeof open>>) => {
      ctx.type('input[name=text]', 'מה בסרטון?');
      ctx.type('input[name=answer0]', 'חתול');
      ctx.type('input[name=answer1]', 'כלב');
      ctx.tick('input[name=correct0]');
    };
    const click = async (ctx: Awaited<ReturnType<typeof open>>, s: string) => {
      ctx.el.querySelector<HTMLButtonElement>(s)!.click();
      await new Promise((r) => setTimeout(r));
      ctx.fixture.detectChanges();
    };

    it('blocks a bad link with a Hebrew message and saves nothing', async () => {
      const ctx = await open();
      fillValid(ctx);
      for (const bad of [
        'javascript:alert(1)',
        'https://youtube.com.evil.com/watch?v=dQw4w9WgXcQ',
      ]) {
        ctx.type('input[name=video]', bad);
        await ctx.submit();
        expect(ctx.el.querySelector('.formerror')?.textContent).toContain(
          QUESTION_MESSAGES['invalid-video'],
        );
      }
      expect((await ctx.gateway.listGames())[0].questions.length).toBe(0);
    });

    it('saves a valid link with the question, and edit can keep then remove it', async () => {
      const ctx = await open();
      fillValid(ctx);
      const link = 'https://youtu.be/dQw4w9WgXcQ';
      ctx.type('input[name=video]', link);
      await ctx.submit();
      expect((await ctx.gateway.listGames())[0].questions[0].videoUrl).toBe(link);
      await click(ctx, '[data-edit="0"]');
      expect(ctx.el.querySelector<HTMLInputElement>('input[name=video]')!.value).toBe(link);
      await ctx.submit(); // keep
      expect((await ctx.gateway.listGames())[0].questions[0].videoUrl).toBe(link);
      await click(ctx, '[data-edit="0"]');
      await click(ctx, '[data-remove-video]');
      await ctx.submit();
      expect((await ctx.gateway.listGames())[0].questions[0].videoUrl).toBeUndefined();
    });
  });

  describe('game participants', () => {
    it('attaches a saved list and shows its people on the roster; the list stays reusable', async () => {
      const { el, fixture, gateway } = await open();
      el.querySelector<HTMLButtonElement>('[data-attach-list]')!.click();
      await fixture.whenStable();
      await new Promise((r) => setTimeout(r));
      fixture.detectChanges();
      expect(el.querySelector('.rosterlist')?.textContent).toContain('דנה כהן');
      expect((await gateway.listGames())[0].participants.map((p) => p.name)).toEqual(['דנה כהן']);
      expect(el.querySelector('[data-attach-list]')).not.toBeNull();
    });

    it('adds a participant directly, and says why when the phone is wrong', async () => {
      const { el, fixture, gateway } = await open();
      const fill = (sel: string, v: string) => {
        const input = el.querySelector<HTMLInputElement>(sel)!;
        input.value = v;
        input.dispatchEvent(new Event('input'));
      };
      const send = async () => {
        el.querySelector('[data-roster-form]')!.dispatchEvent(new Event('submit'));
        await fixture.whenStable();
        await new Promise((r) => setTimeout(r));
        fixture.detectChanges();
      };
      fill('input[name=pname]', 'נועה');
      fill('input[name=pphone]', 'abc');
      await send();
      expect(el.querySelector('[data-roster-error]')?.textContent).toContain(
        ROSTER_MESSAGES['invalid-phone'],
      );
      fill('input[name=pphone]', '054-777-8899');
      await send();
      expect(el.querySelector('.rosterlist')?.textContent).toContain('נועה');
      expect((await gateway.listGames())[0].participants).toEqual([
        { name: 'נועה', phone: '+972547778899' },
      ]);
    });
  });

  describe('managing existing questions', () => {
    async function withTwo() {
      const ctx = await open();
      for (const t of ['ראשונה', 'שנייה']) {
        ctx.type('input[name=text]', t);
        ctx.type('input[name=answer0]', 'כן');
        ctx.type('input[name=answer1]', 'לא');
        ctx.tick('input[name=correct0]');
        await ctx.submit();
      }
      const click = async (selector: string) => {
        ctx.el.querySelector<HTMLButtonElement>(selector)!.click();
        await new Promise((r) => setTimeout(r));
        ctx.fixture.detectChanges();
      };
      const texts = () =>
        Array.from(ctx.el.querySelectorAll('.questionlist li b')).map((b) => b.textContent);
      return { ...ctx, click, texts };
    }

    it('edits a question through the form with the same validation', async () => {
      const { el, gateway, type, submit, click } = await withTwo();
      await click('[data-edit="1"]');
      expect(el.querySelector<HTMLInputElement>('input[name=text]')!.value).toBe('שנייה');
      type('input[name=text]', 'שנייה, מתוקנת');
      await submit();
      expect((await gateway.listGames())[0].questions.map((q) => q.text)).toEqual([
        'ראשונה',
        'שנייה, מתוקנת',
      ]);
      await click('[data-edit="0"]');
      type('input[name=answer1]', '');
      await submit();
      expect(el.querySelector('.formerror')?.textContent).toContain(
        QUESTION_MESSAGES['too-few-answers'],
      );
    });

    it('asks for confirmation before deleting, and cancel keeps the question', async () => {
      const { gateway, click, texts } = await withTwo();
      await click('[data-delete="0"]');
      expect((await gateway.listGames())[0].questions.length).toBe(2);
      await click('[data-cancel-delete]');
      expect(texts()).toEqual(['ראשונה', 'שנייה']);
      await click('[data-delete="0"]');
      await click('[data-confirm-delete]');
      expect(texts()).toEqual(['שנייה']);
      expect((await gateway.listGames())[0].questions.length).toBe(1);
    });

    it('moves questions up and down and the order persists', async () => {
      const { gateway, click, texts } = await withTwo();
      await click('[data-up="1"]');
      expect(texts()).toEqual(['שנייה', 'ראשונה']);
      expect((await gateway.listGames())[0].questions.map((q) => q.text)).toEqual([
        'שנייה',
        'ראשונה',
      ]);
      await click('[data-down="0"]');
      expect(texts()).toEqual(['ראשונה', 'שנייה']);
    });
  });
});

import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { DataGateway } from '../../../core/data/data-gateway';
import { MockDataGateway } from '../../../core/data/mock-data-gateway';
import { ImageDownscaler } from '../data/image-downscaler';
import { MockQuestionGenerator } from '../data/mock-question-generator';
import { QuestionGenerator } from '../domain/question-suggestions';
import { GameBuilder } from './game-builder.component';

class StubDownscaler extends ImageDownscaler {
  async toImageRef(): Promise<string | undefined> {
    return undefined;
  }
}

describe('Question bank in the game builder', () => {
  async function setup() {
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
    const newGame = async (title: string) => {
      const created = await gateway.createGame({ title, gameNumber: '03-555-0199' });
      if (!created.ok) throw new Error('setup');
      return created.game.id;
    };
    const source = await newGame('מקור');
    for (const text of ['ראשונה', 'שנייה']) {
      await gateway.addQuestion(source, {
        text,
        answers: [
          { text: 'כן', correct: true },
          { text: 'לא', correct: false },
        ],
        seconds: 20,
      });
    }

    /** Opens the builder of one game, like navigating to it. */
    const open = async (gameId: string) => {
      route.snapshot.paramMap = convertToParamMap({ id: gameId });
      const fixture = TestBed.createComponent(GameBuilder);
      const settle = async () => {
        await new Promise((r) => setTimeout(r));
        fixture.detectChanges();
      };
      fixture.detectChanges();
      await settle();
      await settle(); // the bank panel appears with the game, then loads
      const el = fixture.nativeElement as HTMLElement;
      const query = <T extends HTMLElement = HTMLButtonElement>(s: string) =>
        el.querySelector<T>(s)!;
      const click = async (s: string) => {
        query(s).click();
        await settle();
      };
      const texts = (list: string) =>
        Array.from(el.querySelectorAll(`.${list} li b`)).map((b) => b.textContent);
      return { el, query, click, texts };
    };
    return { gateway, newGame, source, open };
  }

  it('saves a question to the bank and shows it there, once', async () => {
    const { source, open } = await setup();
    const { query, click, texts } = await open(source);

    await click('[data-bank-save="1"]');

    expect(texts('banklist')).toEqual(['שנייה']);
    expect(query('[data-bank-save="1"]').disabled).toBe(true);
    expect(query('[data-bank-save="0"]').disabled).toBe(false);
  });

  it('imports the selected questions into another game', async () => {
    const { gateway, newGame, source, open } = await setup();
    await gateway.saveQuestionToBank(source, 0);
    await gateway.saveQuestionToBank(source, 1);
    const target = await newGame('חדש');
    const { query, click, texts } = await open(target);
    expect(query('[data-bank-import]').disabled).toBe(true);

    await click('.banklist li:nth-child(2) input');
    await click('[data-bank-import]');

    expect(texts('questionlist')).toEqual(['שנייה']);
    expect(query<HTMLInputElement>('.banklist li:nth-child(2) input').checked).toBe(false);
    expect(query('[data-bank-import]').disabled).toBe(true);
    expect(query('[data-bank-status]').textContent).toContain('יובאה שאלה אחת');
  });

  /** Both questions saved to the bank, and an empty game opened to import into. */
  async function openTargetWithBank() {
    const { gateway, newGame, source, open } = await setup();
    await gateway.saveQuestionToBank(source, 0);
    await gateway.saveQuestionToBank(source, 1);
    return open(await newGame('חדש'));
  }

  it('imports once when the import button is clicked twice', async () => {
    const { query, click, texts } = await openTargetWithBank();
    await click('.banklist li:nth-child(1) input');

    query('[data-bank-import]').click();
    await click('[data-bank-import]');

    expect(texts('questionlist')).toEqual(['ראשונה']);
  });

  it('keeps a question picked while an import is still running', async () => {
    const { query, click } = await openTargetWithBank();
    await click('.banklist li:nth-child(1) input');

    query('[data-bank-import]').click();
    await click('.banklist li:nth-child(2) input');

    expect(query<HTMLInputElement>('.banklist li:nth-child(1) input').checked).toBe(false);
    expect(query<HTMLInputElement>('.banklist li:nth-child(2) input').checked).toBe(true);
    expect(query('[data-bank-import]').textContent).toContain('(1)');
    expect(query('[data-bank-import]').disabled).toBe(false);
  });

  it('adds no second glowing button', async () => {
    const { source, open } = await setup();
    const { el, click, query } = await open(source);
    await click('[data-bank-save="0"]');
    await click('.banklist input');

    expect(Array.from(el.querySelectorAll('.glowbtn, .pillbtn'))).toEqual([
      query('form button[type=submit]'),
    ]);
  });
});

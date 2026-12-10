import { TestBed } from '@angular/core/testing';
import { DataGateway } from '../../../core/data/data-gateway';
import { MockDataGateway } from '../../../core/data/mock-data-gateway';
import { AddQuestionResult, OrganizerGame } from '../../../core/domain/model';
import { MockQuestionGenerator } from '../data/mock-question-generator';
import { QuestionGenerator } from '../domain/question-suggestions';
import { QUESTION_MESSAGES } from './game-builder.component';
import { QuestionSuggestions, TOPIC_MESSAGES } from './question-suggestions.component';

describe('AI question suggestions', () => {
  async function open() {
    TestBed.configureTestingModule({
      providers: [
        { provide: DataGateway, useClass: MockDataGateway },
        { provide: QuestionGenerator, useClass: MockQuestionGenerator },
      ],
    });
    const gateway = TestBed.inject(DataGateway);
    await gateway.signUp('dana@example.com', 'sandwich-42');
    const created = await gateway.createGame({ title: 'ערב חידון', gameNumber: '03-555-0199' });
    if (!created.ok) throw new Error('setup');
    const fixture = TestBed.createComponent(QuestionSuggestions);
    fixture.componentRef.setInput('gameId', created.game.id);
    fixture.componentRef.setInput('errorMessages', QUESTION_MESSAGES);
    const saved: OrganizerGame[] = [];
    fixture.componentInstance.saved.subscribe((game) => saved.push(game));
    const el = fixture.nativeElement as HTMLElement;
    const settle = async () => {
      await new Promise((r) => setTimeout(r));
      fixture.detectChanges();
    };
    await settle();
    const type = (selector: string, value: string) => {
      const input = el.querySelector<HTMLInputElement>(selector)!;
      input.value = value;
      input.dispatchEvent(new Event('input'));
      fixture.detectChanges();
    };
    const click = async (selector: string) => {
      el.querySelector<HTMLElement>(selector)!.click();
      await settle();
    };
    const ask = async (topic: string) => {
      type('input[name=topic]', topic);
      el.querySelector('form')!.dispatchEvent(new Event('submit'));
      await settle();
    };
    const cards = () => Array.from(el.querySelectorAll('[data-suggestion]'));
    const questions = async () => (await gateway.listGames())[0].questions;
    return { el, type, click, ask, cards, questions, saved };
  }

  it('shows Hebrew suggestions for a topic and saves nothing on its own', async () => {
    const { el, ask, cards, questions, saved } = await open();
    await ask('חלל');
    expect(cards().length).toBe(3);
    expect(el.querySelector<HTMLInputElement>('input[name=suggestion-text]')!.value).toContain(
      'חלל',
    );
    expect(await questions()).toEqual([]);
    expect(saved).toEqual([]);
  });

  it('asks for a topic', async () => {
    const { el, ask, cards } = await open();
    await ask('  ');
    expect(el.querySelector('[data-topic-error]')?.textContent).toContain(
      TOPIC_MESSAGES['topic-required'],
    );
    expect(cards()).toEqual([]);
  });

  it('adds approved suggestions, with edits, to the game and leaves rejected ones out', async () => {
    const { type, click, ask, cards, questions, saved } = await open();
    await ask('חלל');
    const first = '[data-suggestion="0"]';
    type(`${first} input[name=suggestion-text]`, 'שאלה מתוקנת');
    type(`${first} input[name=suggestion-seconds]`, '12');
    await click('[data-suggestion="1"] [data-reject]');
    expect(cards().length).toBe(2);
    await click(`${first} [data-approve]`);
    expect(cards().length).toBe(1);
    const stored = await questions();
    expect(stored.map((q) => [q.text, q.seconds])).toEqual([['שאלה מתוקנת', 12]]);
    expect(saved.at(-1)?.questions).toEqual(stored);
  });

  it('refuses to approve an edit that breaks the question rules, and keeps the card', async () => {
    const { el, type, click, ask, cards, questions } = await open();
    await ask('חלל');
    type('[data-suggestion="0"] input[name=suggestion-text]', '');
    await click('[data-suggestion="0"] [data-approve]');
    expect(el.querySelector('[data-suggestion="0"] .formerror')?.textContent).toContain(
      QUESTION_MESSAGES['text-required'],
    );
    expect(cards().length).toBe(3);
    expect(await questions()).toEqual([]);
  });

  it('saves a suggestion once when approve is clicked twice', async () => {
    const { el, click, ask, questions } = await open();
    await ask('חלל');
    el.querySelector<HTMLElement>('[data-suggestion="0"] [data-approve]')!.click();
    await click('[data-suggestion="0"] [data-approve]');
    expect((await questions()).length).toBe(1);
  });

  it('keeps the pending suggestions and their edits when a new request is refused', async () => {
    const { el, type, ask, cards } = await open();
    await ask('חלל');
    type('[data-suggestion="0"] input[name=suggestion-text]', 'שאלה מתוקנת');
    await ask(' ');
    expect(cards().length).toBe(3);
    expect(el.querySelector<HTMLInputElement>('input[name=suggestion-text]')!.value).toBe(
      'שאלה מתוקנת',
    );
  });

  it('keeps a suggestion that is still being saved when new ones arrive', async () => {
    const { el, ask, cards } = await open();
    await ask('חלל');
    let finish!: (result: AddQuestionResult) => void;
    TestBed.inject(DataGateway).addQuestion = () => new Promise((resolve) => (finish = resolve));
    el.querySelector<HTMLElement>('[data-suggestion="0"] [data-approve]')!.click();
    await ask('ים');
    expect(cards().length).toBe(4);
    finish({ ok: false, error: 'not-signed-in' });
    await ask(' '); // settles the view
    expect(el.querySelector('[data-suggestion="0"] .formerror')?.textContent).toContain(
      QUESTION_MESSAGES['not-signed-in'],
    );
  });

  it('never adds a glowing primary button', async () => {
    const { el, ask } = await open();
    await ask('חלל');
    expect(el.querySelectorAll('.glowbtn, .pillbtn').length).toBe(0);
  });
});

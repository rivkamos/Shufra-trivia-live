import { buildQuestion } from '../../../core/domain/question-validation';
import { QuestionInput } from '../../../core/domain/model';
import { MockQuestionGenerator } from '../data/mock-question-generator';
import { MAX_TOPIC_LENGTH, QuestionGenerator, suggestQuestions } from './question-suggestions';

const valid: QuestionInput = {
  text: 'כמה ימים בשבוע?',
  answers: [
    { text: 'שבעה', correct: true },
    { text: 'שישה', correct: false },
  ],
  seconds: 20,
};

class FixedGenerator extends QuestionGenerator {
  readonly topics: string[] = [];
  constructor(private readonly items: QuestionInput[]) {
    super();
  }
  async generate(topic: string): Promise<QuestionInput[]> {
    this.topics.push(topic);
    return this.items;
  }
}

describe('suggestQuestions', () => {
  it('refuses a blank or oversized topic without calling the generator', async () => {
    const generator = new FixedGenerator([valid]);
    expect(await suggestQuestions(generator, '   ')).toEqual({
      ok: false,
      error: 'topic-required',
    });
    expect(await suggestQuestions(generator, 'א'.repeat(MAX_TOPIC_LENGTH + 1))).toEqual({
      ok: false,
      error: 'topic-too-long',
    });
    expect(generator.topics).toEqual([]);
  });

  it('drops output that manual entry would refuse', async () => {
    const generator = new FixedGenerator([
      { ...valid, text: ' ' },
      valid,
      { ...valid, answers: [{ text: 'רק אחת', correct: true }] },
      { ...valid, answers: valid.answers.map((a) => ({ ...a, correct: true })) },
      { ...valid, seconds: 1 },
    ]);
    expect(await suggestQuestions(generator, ' לוח שנה ')).toEqual({
      ok: true,
      suggestions: [valid],
    });
    expect(generator.topics).toEqual(['לוח שנה']);
  });

  it('drops blank answers, so they cannot push a real one out of the form', async () => {
    const blank = { text: ' ', correct: false };
    const generator = new FixedGenerator([
      { ...valid, answers: [blank, blank, blank, ...valid.answers] },
    ]);
    expect(await suggestQuestions(generator, 'חלל')).toEqual({ ok: true, suggestions: [valid] });
  });

  it('reports failure when the generator throws or returns nothing usable', async () => {
    const failed = { ok: false, error: 'generation-failed' };
    expect(await suggestQuestions(new FixedGenerator([]), 'חלל')).toEqual(failed);
    const broken: QuestionGenerator = { generate: () => Promise.reject(new Error('down')) };
    expect(await suggestQuestions(broken, 'חלל')).toEqual(failed);
  });

  it('the mock returns Hebrew questions about the topic that all pass validation', async () => {
    const items = await new MockQuestionGenerator().generate('חלל');
    expect(items.length).toBeGreaterThanOrEqual(3);
    for (const item of items) {
      expect(buildQuestion(item).ok).toBe(true);
      expect(item.text).toContain('חלל');
      expect(item.text).toMatch(/[א-ת]/);
    }
  });
});

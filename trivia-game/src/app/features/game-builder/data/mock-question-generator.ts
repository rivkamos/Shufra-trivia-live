import { Injectable } from '@angular/core';
import { QuestionInput } from '../../../core/domain/model';
import { QuestionGenerator } from '../domain/question-suggestions';

/** Sample questions: [question, correct answer, ...wrong answers]. */
const SAMPLES: readonly (readonly string[])[] = [
  ['כמה ימים יש בשבוע?', 'שבעה', 'חמישה', 'שישה', 'שמונה'],
  ['איזה צבע מתקבל מערבוב כחול וצהוב?', 'ירוק', 'סגול', 'כתום', 'חום'],
  ['האם בשנה מעוברת לועזית יש 366 ימים?', 'כן', 'לא'],
];

/** Phase A stand-in: no model and no network, the same samples labelled with the asked topic. */
@Injectable()
export class MockQuestionGenerator extends QuestionGenerator {
  async generate(topic: string): Promise<QuestionInput[]> {
    return SAMPLES.map(([question, ...answers], sample) => {
      const options = answers.map((text, i) => ({ text, correct: i === 0 }));
      // Rotate so the correct answer is not always first.
      const shift = sample % options.length;
      return {
        text: `שאלה לדוגמה בנושא ${topic}: ${question}`,
        answers: [...options.slice(shift), ...options.slice(0, shift)],
        seconds: 20,
      };
    });
  }
}

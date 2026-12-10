import { Question } from './model';

export const MAX_BANK_QUESTIONS = 200;

/** True when two questions have identical content, media and timer included. */
export function sameQuestion(a: Question, b: Question): boolean {
  return (
    a.text === b.text &&
    a.correctIndex === b.correctIndex &&
    a.seconds === b.seconds &&
    a.imageUrl === b.imageUrl &&
    a.videoUrl === b.videoUrl &&
    a.options.length === b.options.length &&
    a.options.every((option, i) => option === b.options[i])
  );
}

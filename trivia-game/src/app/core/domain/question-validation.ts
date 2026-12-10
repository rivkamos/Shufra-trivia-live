import { isStoredImageRef } from './question-image';
import { isStoredVideoRef } from './question-video';
import { Question, QuestionError, QuestionInput } from './model';

export const MIN_ANSWERS = 2;
export const MAX_ANSWERS = 4;
export const MIN_QUESTION_SECONDS = 5;
export const MAX_QUESTION_SECONDS = 120;
export const MAX_QUESTION_TEXT_LENGTH = 300;
export const MAX_QUESTIONS_PER_GAME = 100;

/** Pure rules for a question typed in the builder. Blank answers are ignored. */
export function buildQuestion(
  input: QuestionInput,
): { ok: true; question: Question } | { ok: false; error: QuestionError } {
  const text = input.text.trim();
  if (!text) return { ok: false, error: 'text-required' };
  if (text.length > MAX_QUESTION_TEXT_LENGTH) return { ok: false, error: 'text-too-long' };
  const answers = input.answers
    .map((a) => ({ text: a.text.trim(), correct: a.correct }))
    .filter((a) => a.text !== '');
  if (answers.length < MIN_ANSWERS) return { ok: false, error: 'too-few-answers' };
  if (answers.length > MAX_ANSWERS) return { ok: false, error: 'too-many-answers' };
  const correctCount = answers.filter((a) => a.correct).length;
  if (correctCount === 0) return { ok: false, error: 'no-correct-answer' };
  if (correctCount > 1) return { ok: false, error: 'multiple-correct-answers' };
  if (
    !Number.isInteger(input.seconds) ||
    input.seconds < MIN_QUESTION_SECONDS ||
    input.seconds > MAX_QUESTION_SECONDS
  ) {
    return { ok: false, error: 'invalid-timer' };
  }
  if (input.imageUrl !== undefined && !isStoredImageRef(input.imageUrl))
    return { ok: false, error: 'invalid-image' };
  if (input.videoUrl !== undefined && !isStoredVideoRef(input.videoUrl))
    return { ok: false, error: 'invalid-video' };
  return {
    ok: true,
    question: {
      text,
      options: answers.map((a) => a.text),
      correctIndex: answers.findIndex((a) => a.correct),
      seconds: input.seconds,
      ...(input.imageUrl !== undefined ? { imageUrl: input.imageUrl } : {}),
      ...(input.videoUrl !== undefined ? { videoUrl: input.videoUrl.trim() } : {}),
    },
  };
}

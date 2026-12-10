import type { NewGameInput, ParticipantInput, QuestionInput } from '../../../core/client-domain';

/*
 * Reads untrusted bodies into the client's input types. A field of the wrong type becomes a value
 * the domain rules refuse, so the answer names that field.
 */

type Fields = Record<string, unknown>;

const fields = (value: unknown): Fields =>
  typeof value === 'object' && value !== null ? (value as Fields) : {};

/** Without the characters Postgres cannot store: NUL and unpaired surrogates. */
const text = (value: unknown): string =>
  typeof value === 'string' ? value.replaceAll('\u0000', '').replace(/\p{Surrogate}/gu, '�') : '';

/** Present but not a string reads as '', which no media rule accepts. */
const optionalText = (value: unknown): string | undefined =>
  value === undefined ? undefined : text(value);

export function newGameInput(body: unknown): NewGameInput {
  const { title, gameNumber } = fields(body);
  return { title: text(title), gameNumber: text(gameNumber) };
}

export function questionInput(body: unknown): QuestionInput {
  const { text: asked, answers, seconds, imageUrl, videoUrl } = fields(body);
  return {
    text: text(asked),
    answers: (Array.isArray(answers) ? answers : []).map((answer) => ({
      text: text(fields(answer)['text']),
      correct: fields(answer)['correct'] === true,
    })),
    seconds: typeof seconds === 'number' ? seconds : NaN,
    imageUrl: optionalText(imageUrl),
    videoUrl: optionalText(videoUrl),
  };
}

export function participantInput(body: unknown): ParticipantInput {
  const { name, phone } = fields(body);
  return { name: text(name), phone: text(phone) };
}

/** A text field of the body; '' when it is missing or not text. */
export const textField = (body: unknown, name: string): string => text(fields(body)[name]);

export function direction(body: unknown): 'up' | 'down' | undefined {
  const value = fields(body)['direction'];
  return value === 'up' || value === 'down' ? value : undefined;
}

/** Undefined unless the body holds a list of ids. */
export function bankIds(body: unknown): string[] | undefined {
  const ids = fields(body)['bankIds'];
  return Array.isArray(ids) && ids.every((id) => typeof id === 'string') ? ids : undefined;
}

/** A question's position from the path; -1 (nothing there) when it is not a whole number. */
export const questionIndex = (param: string): number =>
  /^\d{1,6}$/.test(param) ? Number(param) : -1;

import {
  buildQuestion,
  sniffImageType,
  IMAGE_SIGNATURE_BYTES,
  type Question,
  type QuestionError,
  type QuestionInput,
} from '../../../core/client-domain';

/** True when the data URL's bytes are of the image type it declares. */
function isWhatItDeclares(dataUrl: string): boolean {
  const [header = '', data = ''] = dataUrl.split(',');
  // 4 base64 characters hold 3 bytes; take enough for every signature.
  const head = Buffer.from(data.slice(0, Math.ceil(IMAGE_SIGNATURE_BYTES / 3) * 4), 'base64');
  return header === `data:${sniffImageType(head)};base64`;
}

/** The client's question rules, plus what only the server checks: the image's real type. */
export function checkQuestion(
  input: QuestionInput,
): { ok: true; question: Question } | { ok: false; error: QuestionError } {
  const built = buildQuestion(input);
  if (!built.ok) return built;
  const { imageUrl } = built.question;
  if (imageUrl !== undefined && !isWhatItDeclares(imageUrl)) {
    return { ok: false, error: 'invalid-image' };
  }
  return built;
}

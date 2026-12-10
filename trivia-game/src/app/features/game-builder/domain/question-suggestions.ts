import { QuestionInput } from '../../../core/domain/model';
import { buildQuestion } from '../../../core/domain/question-validation';

export const MAX_TOPIC_LENGTH = 80;

/**
 * Proposes questions about a topic. Proposals are drafts: nothing is stored until the organizer
 * approves one. Phase B replaces the mock with a call to a server that talks to a language model.
 */
export abstract class QuestionGenerator {
  abstract generate(topic: string): Promise<QuestionInput[]>;
}

export type SuggestionError = 'topic-required' | 'topic-too-long' | 'generation-failed';

/** Asks the generator and keeps only proposals that manual entry would also accept. */
export async function suggestQuestions(
  generator: QuestionGenerator,
  topic: string,
): Promise<{ ok: true; suggestions: QuestionInput[] } | { ok: false; error: SuggestionError }> {
  const wanted = topic.trim();
  if (!wanted) return { ok: false, error: 'topic-required' };
  if (wanted.length > MAX_TOPIC_LENGTH) return { ok: false, error: 'topic-too-long' };
  let proposed: QuestionInput[];
  try {
    proposed = await generator.generate(wanted);
  } catch {
    return { ok: false, error: 'generation-failed' };
  }
  const suggestions = proposed.flatMap((p) => {
    const built = buildQuestion(p);
    if (!built.ok) return [];
    // The built form is trimmed and has no blank answers, so a draft never has too many slots.
    const { text, options, correctIndex, seconds } = built.question;
    const answers = options.map((option, i) => ({ text: option, correct: i === correctIndex }));
    return [{ text, answers, seconds: seconds ?? p.seconds }];
  });
  return suggestions.length ? { ok: true, suggestions } : { ok: false, error: 'generation-failed' };
}

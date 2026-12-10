import { ChangeDetectionStrategy, Component, inject, input, output, signal } from '@angular/core';
import { DataGateway } from '../../../core/data/data-gateway';
import {
  AnswerInput,
  OrganizerGame,
  QuestionError,
  QuestionInput,
} from '../../../core/domain/model';
import {
  MAX_ANSWERS,
  MAX_QUESTION_SECONDS,
  MIN_QUESTION_SECONDS,
} from '../../../core/domain/question-validation';
import {
  MAX_TOPIC_LENGTH,
  QuestionGenerator,
  SuggestionError,
  suggestQuestions,
} from '../domain/question-suggestions';

/** Hebrew text for each reason no suggestions could be shown. */
export const TOPIC_MESSAGES: Record<SuggestionError, string> = {
  'topic-required': 'יש לכתוב נושא.',
  'topic-too-long': `הנושא ארוך מדי. עד ${MAX_TOPIC_LENGTH} תווים.`,
  'generation-failed': 'לא התקבלו הצעות. נסו שוב.',
};

/** A proposal on screen: the organizer's editable draft, not yet part of the game. */
interface Draft extends QuestionInput {
  readonly id: number;
  readonly saving: boolean;
  readonly error: string;
}

/**
 * Asks for question suggestions by topic. Each one is edited, then approved (saved to the game)
 * or rejected. Its buttons never glow: the screen's primary button belongs to the host screen.
 */
@Component({
  selector: 'app-question-suggestions',
  templateUrl: './question-suggestions.component.html',
  styleUrls: ['./game-builder.component.css', './question-suggestions.component.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class QuestionSuggestions {
  private readonly gateway = inject(DataGateway);
  private readonly generator = inject(QuestionGenerator);
  private nextId = 0;

  readonly gameId = input.required<string>();
  /** Hebrew text for each reason the gateway can refuse a question. */
  readonly errorMessages = input.required<Record<QuestionError, string>>();
  /** Emits the updated game after an approved suggestion was stored. */
  readonly saved = output<OrganizerGame>();

  protected readonly topic = signal('');
  protected readonly drafts = signal<Draft[]>([]);
  protected readonly loading = signal(false);
  protected readonly topicError = signal('');
  protected readonly status = signal('');
  protected readonly maxTopic = MAX_TOPIC_LENGTH;
  protected readonly minSeconds = MIN_QUESTION_SECONDS;
  protected readonly maxSeconds = MAX_QUESTION_SECONDS;

  protected valueOf(event: Event): string {
    return (event.target as HTMLInputElement).value;
  }

  protected checkedOf(event: Event): boolean {
    return (event.target as HTMLInputElement).checked;
  }

  protected async ask(): Promise<void> {
    if (this.loading()) return;
    this.loading.set(true);
    this.topicError.set('');
    this.status.set('');
    const result = await suggestQuestions(this.generator, this.topic());
    this.loading.set(false);
    if (!result.ok) return this.topicError.set(TOPIC_MESSAGES[result.error]);
    const fresh = result.suggestions.map((s) => ({
      ...s,
      // Always offer every answer slot, as the manual form does.
      answers: Array.from(
        { length: MAX_ANSWERS },
        (_, i) => s.answers[i] ?? { text: '', correct: false },
      ),
      id: this.nextId++,
      saving: false,
      error: '',
    }));
    // New proposals replace the old ones, except those still being saved: their outcome must show.
    this.drafts.update((list) => [...list.filter((d) => d.saving), ...fresh]);
  }

  protected edit(id: number, patch: Partial<Draft>): void {
    this.drafts.update((list) => list.map((d) => (d.id === id ? { ...d, ...patch } : d)));
  }

  protected editAnswer(draft: Draft, index: number, patch: Partial<AnswerInput>): void {
    this.edit(draft.id, {
      answers: draft.answers.map((a, i) => (i === index ? { ...a, ...patch } : a)),
    });
  }

  protected reject(id: number): void {
    this.drafts.update((list) => list.filter((d) => d.id !== id));
  }

  /** The only path that stores a suggestion; the gateway validates it like a typed question. */
  protected async approve(id: number): Promise<void> {
    const draft = this.drafts().find((d) => d.id === id);
    if (!draft || draft.saving) return;
    this.edit(id, { saving: true, error: '' });
    this.status.set('');
    const result = await this.gateway.addQuestion(this.gameId(), {
      text: draft.text,
      answers: draft.answers,
      seconds: draft.seconds,
    });
    if (!result.ok) {
      return this.edit(id, { saving: false, error: this.errorMessages()[result.error] });
    }
    this.reject(id); // approved ones leave the pending list too
    this.status.set('השאלה נוספה למשחק.');
    this.saved.emit(result.game);
  }
}

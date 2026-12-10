import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { DataGateway } from '../../../core/data/data-gateway';
import { BankError, BankQuestion, OrganizerGame, Question } from '../../../core/domain/model';
import { MAX_BANK_QUESTIONS, sameQuestion } from '../../../core/domain/question-bank';
import { MAX_QUESTIONS_PER_GAME } from '../../../core/domain/question-validation';

/** Hebrew text for each reason the gateway can refuse a bank action. */
export const BANK_MESSAGES: Record<BankError, string> = {
  'not-signed-in': 'ההתחברות פגה. התחברו מחדש.',
  'not-found': 'השאלה או המשחק לא נמצאו.',
  'bank-full': `המאגר מלא. אפשר לשמור בו עד ${MAX_BANK_QUESTIONS} שאלות.`,
  'too-many-questions': `אפשר להוסיף עד ${MAX_QUESTIONS_PER_GAME} שאלות למשחק.`,
};

/** The organizer's question bank, shown inside a game's builder: pick questions and import copies. */
@Component({
  selector: 'app-question-bank',
  templateUrl: './question-bank.component.html',
  // The builder stylesheet carries the shared small-button look.
  styleUrls: ['./game-builder.component.css', './question-bank.component.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class QuestionBank {
  private readonly gateway = inject(DataGateway);

  readonly gameId = input.required<string>();
  /** The game after questions were imported into it. */
  readonly imported = output<OrganizerGame>();

  protected readonly bank = signal<BankQuestion[]>([]);
  private readonly picked = signal<ReadonlySet<string>>(new Set());
  protected readonly pickedCount = computed(() => this.picked().size);
  protected readonly busy = signal(false);
  protected readonly error = signal('');
  protected readonly status = signal('');

  constructor() {
    this.gateway.listBankQuestions().then((bank) => this.bank.set(bank));
  }

  /** True when this exact question is already in the bank. */
  contains(question: Question): boolean {
    return this.bank().some((entry) => sameQuestion(entry.question, question));
  }

  /** Saves the question at `index` of this game into the bank. */
  async save(index: number): Promise<void> {
    this.clearMessages();
    const result = await this.gateway.saveQuestionToBank(this.gameId(), index);
    if (!result.ok) return this.error.set(BANK_MESSAGES[result.error]);
    this.bank.set(result.bank);
    this.status.set('השאלה נשמרה במאגר.');
  }

  protected isPicked(id: string): boolean {
    return this.picked().has(id);
  }

  protected toggle(id: string): void {
    this.clearMessages();
    this.picked.update((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }

  protected async importPicked(): Promise<void> {
    // The button is disabled only on the next render, so a double click gets here twice.
    if (this.busy()) return;
    this.clearMessages();
    this.busy.set(true);
    const ids = [...this.picked()];
    const result = await this.gateway.importFromBank(this.gameId(), ids);
    this.busy.set(false);
    if (!result.ok) return this.error.set(BANK_MESSAGES[result.error]);
    // Only what was imported: boxes ticked while the request ran stay ticked.
    this.picked.update((current) => new Set([...current].filter((id) => !ids.includes(id))));
    this.status.set(
      ids.length === 1 ? 'יובאה שאלה אחת למשחק.' : `יובאו ${ids.length} שאלות למשחק.`,
    );
    this.imported.emit(result.game);
  }

  private clearMessages(): void {
    this.error.set('');
    this.status.set('');
  }
}

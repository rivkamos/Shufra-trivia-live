import { MAX_GAME_PARTICIPANTS } from '../../../core/domain/roster-rules';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { DataGateway } from '../../../core/data/data-gateway';
import {
  MAX_ANSWERS,
  MAX_QUESTIONS_PER_GAME,
  MAX_QUESTION_SECONDS,
  MAX_QUESTION_TEXT_LENGTH,
  MIN_QUESTION_SECONDS,
} from '../../../core/domain/question-validation';
import {
  IMAGE_SIGNATURE_BYTES,
  ImageFileError,
  MAX_IMAGE_BYTES,
  validateImageFile,
} from '../../../core/domain/question-image';
import { ImageDownscaler } from '../data/image-downscaler';
import { QuestionSuggestions } from './question-suggestions.component';
import {
  AnswerInput,
  GameRosterError,
  GameRosterResult,
  OrganizerGame,
  ParticipantList,
  QuestionError,
} from '../../../core/domain/model';
import { QuestionBank } from './question-bank.component';

/** Hebrew text for each reason the gateway can refuse a question. */
export const QUESTION_MESSAGES: Record<QuestionError, string> = {
  'not-signed-in': 'ההתחברות פגה. התחברו מחדש.',
  'not-found': 'המשחק לא נמצא.',
  'text-required': 'יש לכתוב את נוסח השאלה.',
  'text-too-long': `נוסח השאלה ארוך מדי. עד ${MAX_QUESTION_TEXT_LENGTH} תווים.`,
  'too-many-questions': `אפשר להוסיף עד ${MAX_QUESTIONS_PER_GAME} שאלות למשחק.`,
  'too-few-answers': 'יש להזין לפחות 2 תשובות.',
  'too-many-answers': `אפשר להזין עד ${MAX_ANSWERS} תשובות.`,
  'no-correct-answer': 'יש לסמן תשובה נכונה אחת.',
  'multiple-correct-answers': 'אפשר לסמן רק תשובה נכונה אחת.',
  'invalid-timer': `הטיימר חייב להיות בין ${MIN_QUESTION_SECONDS} ל-${MAX_QUESTION_SECONDS} שניות.`,
  'invalid-image': 'התמונה אינה תקינה. בחרו תמונה אחרת.',
  'invalid-video': 'קישור הסרטון אינו תקין. אפשר להדביק קישור YouTube או Vimeo בלבד.',
};

/** Hebrew text for each reason a picked image is refused before it is stored. */
export const IMAGE_MESSAGES: Record<ImageFileError | 'unreadable', string> = {
  'too-large': `הקובץ גדול מדי. הגודל המרבי הוא ${MAX_IMAGE_BYTES / (1024 * 1024)} מ״ב.`,
  'unsupported-type': 'סוג הקובץ אינו נתמך. אפשר להעלות PNG, JPEG, WebP או GIF בלבד.',
  unreadable: 'לא ניתן לקרוא את התמונה. בחרו קובץ אחר.',
};

/** Hebrew text for each reason the gateway can refuse a roster change. */
export const ROSTER_MESSAGES: Record<GameRosterError, string> = {
  'not-signed-in': 'ההתחברות פגה. התחברו מחדש.',
  'not-found': 'המשחק או הרשימה לא נמצאו.',
  'name-required': 'יש לכתוב שם.',
  'name-too-long': 'השם ארוך מדי (עד 100 תווים).',
  'invalid-phone': 'מספר הטלפון אינו תקין.',
  'duplicate-phone': 'המספר כבר קיים ברשימת המשחק.',
  'roster-full': `במשחק אפשר עד ${MAX_GAME_PARTICIPANTS} משתתפים. דבר לא נוסף.`,
};

const DEFAULT_SECONDS = 20;
const blankAnswers = (): AnswerInput[] =>
  Array.from({ length: MAX_ANSWERS }, () => ({ text: '', correct: false }));

/** Builder for one game: add questions with 2-4 answers, one correct, and a timer. */
@Component({
  selector: 'app-game-builder',
  imports: [RouterLink, QuestionBank, QuestionSuggestions],
  templateUrl: './game-builder.component.html',
  styleUrl: './game-builder.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GameBuilder {
  private readonly gateway = inject(DataGateway);
  private readonly downscaler = inject(ImageDownscaler);
  protected readonly gameId = inject(ActivatedRoute).snapshot.paramMap.get('id') ?? '';

  protected readonly game = signal<OrganizerGame | undefined>(undefined);
  protected readonly missing = signal(false);
  protected readonly text = signal('');
  protected readonly answers = signal<AnswerInput[]>(blankAnswers());
  protected readonly seconds = signal(DEFAULT_SECONDS);
  protected readonly error = signal('');
  /** Opaque reference of the image in the form (preview source), or undefined for none. */
  protected readonly imageUrl = signal<string | undefined>(undefined);
  /** The video link as typed in the form (empty for none). */
  protected readonly videoUrl = signal('');
  protected readonly busy = signal(false);
  /** Index of the question loaded in the form, or undefined when adding a new one. */
  protected readonly editingIndex = signal<number | undefined>(undefined);
  /** Index of the question awaiting delete confirmation. */
  protected readonly confirmingDelete = signal<number | undefined>(undefined);
  protected readonly questionMessages = QUESTION_MESSAGES;
  protected readonly maxImageMb = MAX_IMAGE_BYTES / (1024 * 1024);
  protected readonly minSeconds = MIN_QUESTION_SECONDS;
  protected readonly maxSeconds = MAX_QUESTION_SECONDS;
  protected readonly slots = Array.from({ length: MAX_ANSWERS }, (_, i) => i);

  /** The organizer's saved participant lists, offered for attaching to this game. */
  protected readonly lists = signal<ParticipantList[]>([]);
  protected readonly personName = signal('');
  protected readonly personPhone = signal('');
  protected readonly rosterError = signal('');

  constructor() {
    this.gateway.listGames().then((games) => {
      const game = games.find((g) => g.id === this.gameId);
      this.game.set(game);
      this.missing.set(!game);
    });
    this.gateway.listParticipantLists().then((lists) => this.lists.set(lists));
  }

  protected async attachList(listId: string): Promise<void> {
    this.applyRoster(await this.gateway.attachListToGame(this.gameId, listId));
  }

  protected async addPerson(): Promise<void> {
    const result = await this.gateway.addGameParticipant(this.gameId, {
      name: this.personName(),
      phone: this.personPhone(),
    });
    if (this.applyRoster(result)) {
      this.personName.set('');
      this.personPhone.set('');
    }
  }

  private applyRoster(result: GameRosterResult): boolean {
    if (result.ok) {
      this.game.set(result.game);
      this.rosterError.set('');
    } else {
      this.rosterError.set(ROSTER_MESSAGES[result.error]);
    }
    return result.ok;
  }

  protected valueOf(event: Event): string {
    return (event.target as HTMLInputElement).value;
  }

  protected checkedOf(event: Event): boolean {
    return (event.target as HTMLInputElement).checked;
  }

  /** Validates the picked file by type, size and real signature, then stores a downscaled reference. */
  protected async pickImage(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = ''; // picking the same file again must fire change again
    if (!file) return;
    this.error.set('');
    const head = new Uint8Array(await file.slice(0, IMAGE_SIGNATURE_BYTES).arrayBuffer());
    const checked = validateImageFile(file, head);
    if (!checked.ok) return this.error.set(IMAGE_MESSAGES[checked.error]);
    const ref = await this.downscaler.toImageRef(file);
    if (ref) this.imageUrl.set(ref);
    else this.error.set(IMAGE_MESSAGES.unreadable);
  }

  protected removeImage(): void {
    this.imageUrl.set(undefined);
  }

  protected setAnswer(index: number, patch: Partial<AnswerInput>): void {
    this.answers.update((list) => list.map((a, i) => (i === index ? { ...a, ...patch } : a)));
  }

  protected async submit(): Promise<void> {
    this.busy.set(true);
    this.error.set('');
    const input = {
      text: this.text(),
      answers: this.answers(),
      seconds: Number(this.seconds()),
      imageUrl: this.imageUrl(),
      videoUrl: this.videoUrl().trim() || undefined,
    };
    const editing = this.editingIndex();
    const result =
      editing === undefined
        ? await this.gateway.addQuestion(this.gameId, input)
        : await this.gateway.updateQuestion(this.gameId, editing, input);
    this.busy.set(false);
    if (result.ok) {
      this.game.set(result.game);
      this.resetForm();
    } else {
      this.error.set(QUESTION_MESSAGES[result.error]);
    }
  }

  /** Loads a question into the form; submitting then replaces it instead of adding. */
  protected startEdit(index: number): void {
    const question = this.game()?.questions[index];
    if (!question) return;
    this.editingIndex.set(index);
    this.confirmingDelete.set(undefined);
    this.error.set('');
    this.text.set(question.text);
    this.seconds.set(question.seconds ?? DEFAULT_SECONDS);
    this.imageUrl.set(question.imageUrl);
    this.videoUrl.set(question.videoUrl ?? '');
    this.answers.set(
      blankAnswers().map((blank, i) =>
        i < question.options.length
          ? { text: question.options[i], correct: i === question.correctIndex }
          : blank,
      ),
    );
  }

  protected cancelEdit(): void {
    this.error.set('');
    this.resetForm();
  }

  protected askDelete(index: number): void {
    this.confirmingDelete.set(index);
  }

  protected cancelDelete(): void {
    this.confirmingDelete.set(undefined);
  }

  protected async confirmDelete(): Promise<void> {
    const index = this.confirmingDelete();
    if (index === undefined) return;
    this.confirmingDelete.set(undefined);
    const result = await this.gateway.deleteQuestion(this.gameId, index);
    if (!result.ok) return this.error.set(QUESTION_MESSAGES[result.error]);
    this.game.set(result.game);
    // Keep an in-progress edit pointing at the same question after the list shifts.
    const editing = this.editingIndex();
    if (editing === index) this.resetForm();
    else if (editing !== undefined && editing > index) this.editingIndex.set(editing - 1);
  }

  protected async move(index: number, direction: 'up' | 'down'): Promise<void> {
    const result = await this.gateway.moveQuestion(this.gameId, index, direction);
    if (!result.ok) return this.error.set(QUESTION_MESSAGES[result.error]);
    this.game.set(result.game);
    this.confirmingDelete.set(undefined);
    this.resetForm(); // indexes changed, so drop any half-finished edit
  }

  private resetForm(): void {
    this.editingIndex.set(undefined);
    this.text.set('');
    this.seconds.set(DEFAULT_SECONDS);
    this.imageUrl.set(undefined);
    this.videoUrl.set('');
    this.answers.set(blankAnswers());
  }
}

import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { DataGateway } from '../../../core/data/data-gateway';
import { DEFAULT_QUESTION_SECONDS } from '../../../core/domain/game-core';
import { maskPhones } from '../../../core/domain/phone-mask';
import { normalizePhone, toDisplayPhone } from '../../../core/domain/phone-number';
import {
  MAX_ANSWERS,
  MAX_QUESTIONS_PER_GAME,
  MAX_QUESTION_SECONDS,
  MAX_QUESTION_TEXT_LENGTH,
  MIN_QUESTION_SECONDS,
} from '../../../core/domain/question-validation';
import {
  AddQuestionResult,
  AnswerInput,
  GameRosterError,
  OrganizerGame,
  Participant,
  PublicState,
  Question,
  QuestionError,
} from '../../../core/domain/model';

const QUESTION_ERRORS: Partial<Record<QuestionError, string>> = {
  'text-required': 'יש לכתוב את נוסח השאלה.',
  'text-too-long': `נוסח השאלה ארוך מדי. עד ${MAX_QUESTION_TEXT_LENGTH} תווים.`,
  'too-many-questions': `אפשר להוסיף עד ${MAX_QUESTIONS_PER_GAME} שאלות למשחק.`,
  'too-few-answers': 'יש להזין לפחות 2 תשובות.',
  'no-correct-answer': 'יש לסמן תשובה נכונה אחת.',
  'multiple-correct-answers': 'אפשר לסמן רק תשובה נכונה אחת.',
  'invalid-timer': `הטיימר חייב להיות בין ${MIN_QUESTION_SECONDS} ל-${MAX_QUESTION_SECONDS} שניות.`,
  'invalid-video': 'קישור הסרטון אינו תקין. אפשר להדביק קישור YouTube או Vimeo בלבד.',
};
const ROSTER_ERRORS: Record<GameRosterError, string> = {
  'not-signed-in': 'ההתחברות פגה. התחברו מחדש.',
  'not-found': 'המשתתף לא נמצא.',
  'name-required': 'יש לכתוב שם.',
  'name-too-long': 'השם ארוך מדי (עד 100 תווים).',
  'invalid-phone': 'מספר הטלפון אינו תקין.',
  'duplicate-phone': 'המספר כבר קיים ברשימת המשחק.',
};
const SHOWN_MESSAGE = 'השאלה כבר הוצגה, אי אפשר לשנות אותה.';
const FAILED_MESSAGE = 'השינוי לא נשמר. נסו שוב.';

const blankAnswers = (): AnswerInput[] =>
  Array.from({ length: MAX_ANSWERS }, () => ({ text: '', correct: false }));

/**
 * Side panel for changing the running game's questions and roster. It saves through the data
 * gateway and reports each saved change; the host applies it to the game core.
 */
@Component({
  selector: 'app-live-editor',
  templateUrl: './live-editor.component.html',
  styleUrl: './live-editor.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LiveEditor implements OnInit {
  private readonly gateway = inject(DataGateway);

  readonly gameId = input.required<string>();
  readonly state = input.required<PublicState>();
  /** Questions already put up: they are shown locked. */
  readonly shownIds = input.required<readonly string[]>();

  readonly questionsChanged = output<Question[]>();
  readonly participantAdded = output<Participant>();
  readonly participantUpdated = output<{ oldPhone: string; participant: Participant }>();
  readonly participantRemoved = output<string>();
  readonly closed = output<void>();

  protected readonly game = signal<OrganizerGame | undefined>(undefined);

  protected readonly formOpen = signal(false);
  /** Id of the question in the form, or undefined for a new one. */
  protected readonly editingId = signal<string | undefined>(undefined);
  protected readonly editingShown = computed(() => this.isShown(this.editingId()));
  protected readonly text = signal('');
  protected readonly answers = signal<AnswerInput[]>(blankAnswers());
  protected readonly seconds = signal(DEFAULT_QUESTION_SECONDS);
  protected readonly imageUrl = signal<string | undefined>(undefined);
  protected readonly videoUrl = signal('');
  protected readonly confirmingQuestion = signal<string | undefined>(undefined);
  protected readonly questionError = signal('');

  protected readonly name = signal('');
  protected readonly phone = signal('');
  /** Phone of the roster entry in the form, or undefined for a new one. */
  protected readonly editingPhone = signal<string | undefined>(undefined);
  protected readonly confirmingPhone = signal<string | undefined>(undefined);
  protected readonly rosterError = signal('');

  /** The list is on the projector, so it is masked the same way as on the game screen. */
  protected readonly mask = computed(() =>
    maskPhones([
      ...(this.game()?.participants.map((p) => p.phone) ?? []),
      ...this.state().unknownCallers,
    ]),
  );
  protected readonly minSeconds = MIN_QUESTION_SECONDS;
  protected readonly maxSeconds = MAX_QUESTION_SECONDS;

  async ngOnInit(): Promise<void> {
    const games = await this.gateway.listGames();
    this.game.set(games.find((g) => g.id === this.gameId()));
  }

  protected inputValue(event: Event): string {
    return (event.target as HTMLInputElement).value;
  }

  protected checkedOf(event: Event): boolean {
    return (event.target as HTMLInputElement).checked;
  }

  protected isShown(id: string | undefined): boolean {
    return id !== undefined && this.shownIds().includes(id);
  }

  protected scoreOf(phone: string): number {
    const id = this.state().roster.find((r) => normalizePhone(r.phone) === phone)?.playerId;
    return this.state().leaderboard.find((r) => r.id === id)?.score ?? 0;
  }

  protected newQuestion(): void {
    this.resetQuestionForm();
    this.formOpen.set(true);
  }

  protected editQuestion(question: Question): void {
    if (this.isShown(question.id)) return;
    this.resetQuestionForm();
    this.formOpen.set(true);
    this.editingId.set(question.id);
    this.text.set(question.text);
    this.seconds.set(question.seconds ?? DEFAULT_QUESTION_SECONDS);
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

  protected setAnswer(index: number, patch: Partial<AnswerInput>): void {
    this.answers.update((list) => list.map((a, i) => (i === index ? { ...a, ...patch } : a)));
  }

  protected async saveQuestion(): Promise<void> {
    const form = {
      text: this.text(),
      answers: this.answers(),
      seconds: Number(this.seconds()),
      imageUrl: this.imageUrl(),
      videoUrl: this.videoUrl().trim() || undefined,
    };
    const id = this.editingId();
    let result: AddQuestionResult;
    if (id === undefined) {
      result = await this.gateway.addQuestion(this.gameId(), form);
    } else {
      const index = this.changeableIndex(id);
      if (index === undefined) return;
      result = await this.gateway.updateQuestion(this.gameId(), index, form);
    }
    if (this.applyQuestions(result)) this.resetQuestionForm();
  }

  protected async deleteQuestion(id: string): Promise<void> {
    this.confirmingQuestion.set(undefined);
    const index = this.changeableIndex(id);
    if (index === undefined) return;
    const result = await this.gateway.deleteQuestion(this.gameId(), index);
    if (this.applyQuestions(result) && this.editingId() === id) this.resetQuestionForm();
  }

  protected async moveQuestion(id: string, direction: 'up' | 'down'): Promise<void> {
    const index = this.changeableIndex(id);
    if (index === undefined) return;
    this.applyQuestions(await this.gateway.moveQuestion(this.gameId(), index, direction));
  }

  protected resetQuestionForm(): void {
    this.formOpen.set(false);
    this.editingId.set(undefined);
    this.questionError.set('');
    this.text.set('');
    this.seconds.set(DEFAULT_QUESTION_SECONDS);
    this.imageUrl.set(undefined);
    this.videoUrl.set('');
    this.answers.set(blankAnswers());
  }

  protected editPerson(person: Participant): void {
    this.editingPhone.set(person.phone);
    this.confirmingPhone.set(undefined);
    this.rosterError.set('');
    this.name.set(person.name);
    this.phone.set(toDisplayPhone(person.phone));
  }

  protected resetPersonForm(): void {
    this.editingPhone.set(undefined);
    this.rosterError.set('');
    this.name.set('');
    this.phone.set('');
  }

  protected async savePerson(): Promise<void> {
    const form = { name: this.name(), phone: this.phone() };
    const oldPhone = this.editingPhone();
    const result =
      oldPhone === undefined
        ? await this.gateway.addGameParticipant(this.gameId(), form)
        : await this.gateway.updateGameParticipant(this.gameId(), oldPhone, form);
    if (!result.ok) return this.rosterError.set(ROSTER_ERRORS[result.error]);
    this.game.set(result.game);
    const phone = normalizePhone(form.phone);
    const participant = result.game.participants.find((p) => p.phone === phone)!;
    if (oldPhone === undefined) this.participantAdded.emit(participant);
    else this.participantUpdated.emit({ oldPhone, participant });
    this.resetPersonForm();
  }

  protected async removePerson(phone: string): Promise<void> {
    this.confirmingPhone.set(undefined);
    const result = await this.gateway.removeGameParticipant(this.gameId(), phone);
    if (!result.ok) return this.rosterError.set(ROSTER_ERRORS[result.error]);
    this.game.set(result.game);
    if (this.editingPhone() === phone) this.resetPersonForm();
    this.participantRemoved.emit(phone);
  }

  /** The stored position of an upcoming question; says why when it may no longer change. */
  private changeableIndex(id: string): number | undefined {
    if (this.isShown(id)) {
      this.questionError.set(SHOWN_MESSAGE);
      return undefined;
    }
    const index = this.game()?.questions.findIndex((q) => q.id === id) ?? -1;
    return index < 0 ? undefined : index;
  }

  private applyQuestions(result: AddQuestionResult): boolean {
    if (!result.ok) {
      this.questionError.set(QUESTION_ERRORS[result.error] ?? FAILED_MESSAGE);
      return false;
    }
    this.questionError.set('');
    this.game.set(result.game);
    this.questionsChanged.emit(result.game.questions);
    return true;
  }
}

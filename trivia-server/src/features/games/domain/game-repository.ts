import type {
  BankQuestion,
  NewGameInput,
  OrganizerGame,
  Question,
} from '../../../core/client-domain';

export interface NewStoredGame extends NewGameInput {
  readonly roomCode: string;
  readonly questions: readonly Question[];
}

/**
 * New questions for a game, made from its current ones. A question returned as the same object is
 * kept as it is; one without an id is added. Undefined changes nothing.
 */
export type QuestionsChange = (questions: readonly Question[]) => readonly Question[] | undefined;

/** Games and their questions. Every method sees only the owner's games. */
export interface GameRepository {
  /** Oldest first. */
  list(ownerId: string): Promise<OrganizerGame[]>;
  find(ownerId: string, gameId: string): Promise<OrganizerGame | undefined>;
  /** Undefined when another game holds the room code. */
  create(ownerId: string, game: NewStoredGame): Promise<OrganizerGame | undefined>;
  /**
   * Applies the change with the game locked, so concurrent changes do not lose each other.
   * The game after it, or undefined when the owner has no such game.
   */
  changeQuestions(
    ownerId: string,
    gameId: string,
    change: QuestionsChange,
  ): Promise<OrganizerGame | undefined>;
}

export interface QuestionBankRepository {
  /** Oldest first. */
  list(ownerId: string): Promise<BankQuestion[]>;
  /** Does nothing when identical content is already there. */
  add(ownerId: string, question: Question): Promise<void>;
}

export const GAMES = Symbol('GAMES');
export const QUESTION_BANK = Symbol('QUESTION_BANK');

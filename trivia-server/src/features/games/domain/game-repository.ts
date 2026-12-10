import type {
  BankQuestion,
  NewGameInput,
  OrganizerGame,
  Participant,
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

export type RosterEdit =
  | { readonly add: readonly Participant[] }
  /** `phone` names the participant; `to` replaces their name and phone. */
  | { readonly phone: string; readonly to: Participant }
  | { readonly remove: string };

export type CreateRefusal = 'too-many-games' | 'room-code-taken';

/** Games and their questions. Every method but takenRoomCodes sees only the owner's games. */
export interface GameRepository {
  /** Oldest first. */
  list(ownerId: string): Promise<OrganizerGame[]>;
  find(ownerId: string, gameId: string): Promise<OrganizerGame | undefined>;
  titles(ownerId: string): Promise<string[]>;
  /** The room codes of everyone's games. */
  takenRoomCodes(): Promise<string[]>;
  /** Refuses an owner who has `maxGames` already, even when asked several times at once. */
  create(
    ownerId: string,
    game: NewStoredGame,
    maxGames: number,
  ): Promise<OrganizerGame | CreateRefusal>;
  /**
   * Applies the change with the game locked, so concurrent changes do not lose each other.
   * The game after it, or undefined when the owner has no such game.
   */
  changeQuestions(
    ownerId: string,
    gameId: string,
    change: QuestionsChange,
  ): Promise<OrganizerGame | undefined>;
  /**
   * Like changeQuestions, for the roster. `edit` sees the roster with the game locked; phones in
   * the edit are normalized.
   */
  changeRoster(
    ownerId: string,
    gameId: string,
    edit: (roster: readonly Participant[]) => RosterEdit | undefined,
  ): Promise<OrganizerGame | undefined>;
  /** The people of the owner's participant list, in its order; undefined when there is none. */
  listParticipants(ownerId: string, listId: string): Promise<Participant[] | undefined>;
}

export interface QuestionBankRepository {
  /** Oldest first. */
  list(ownerId: string): Promise<BankQuestion[]>;
  /**
   * Does nothing when identical content is already there. False when it is not, and the bank holds
   * `maxQuestions` already, even when asked several times at once.
   */
  add(ownerId: string, question: Question, maxQuestions: number): Promise<boolean>;
}

export const GAMES = Symbol('GAMES');
export const QUESTION_BANK = Symbol('QUESTION_BANK');

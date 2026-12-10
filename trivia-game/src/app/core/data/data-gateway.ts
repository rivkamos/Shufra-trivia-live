import {
  AddQuestionResult,
  AuthResult,
  BankImportResult,
  BankQuestion,
  BankResult,
  CreateGameResult,
  QuestionInput,
  Game,
  GameRosterResult,
  NewGameInput,
  Organizer,
  OrganizerGame,
  ParticipantInput,
  ParticipantList,
  ImportParticipantsResult,
  ParticipantListResult,
} from '../domain/model';

/** Data gateway: where games and accounts come from. Phase B replaces the mock with a server. */
export abstract class DataGateway {
  /** False where loginWithGoogle cannot work, so the UI does not offer it. */
  readonly supportsGoogleLogin: boolean = true;
  abstract getGame(): Promise<Game>;
  /** Creates an organizer account and signs it in. */
  abstract signUp(email: string, password: string): Promise<AuthResult>;
  /** Signs an existing organizer in. */
  abstract login(email: string, password: string): Promise<AuthResult>;
  /**
   * Signs in with Google. One email is one organizer account, so this reaches an existing account
   * with that email, or creates one. The real implementation leaves the page for Google and so
   * never resolves; the signed-in organizer is then found by currentOrganizer().
   */
  abstract loginWithGoogle(): Promise<AuthResult>;
  abstract logout(): Promise<void>;
  /** The signed-in organizer, or undefined. A real server would resolve this from its session cookie. */
  abstract currentOrganizer(): Promise<Organizer | undefined>;
  /** Creates a game owned by the signed-in organizer. */
  abstract createGame(input: NewGameInput): Promise<CreateGameResult>;
  /** The signed-in organizer's games (empty when signed out). */
  abstract listGames(): Promise<OrganizerGame[]>;
  /**
   * Creates a new game from one of the organizer's games, to adapt to another audience: same
   * questions with their settings and same call-in number; new room code and an empty roster.
   * The two games share nothing afterwards.
   */
  abstract duplicateGame(gameId: string): Promise<CreateGameResult>;
  /** Validates and appends a question to one of the organizer's games. */
  abstract addQuestion(gameId: string, input: QuestionInput): Promise<AddQuestionResult>;
  /** Replaces the question at `index` after the same validation as addQuestion. */
  abstract updateQuestion(
    gameId: string,
    index: number,
    input: QuestionInput,
  ): Promise<AddQuestionResult>;
  /** Removes the question at `index`; later questions shift up. */
  abstract deleteQuestion(gameId: string, index: number): Promise<AddQuestionResult>;
  /** Swaps the question at `index` with its neighbour. The new order is what games run. */
  abstract moveQuestion(
    gameId: string,
    index: number,
    direction: 'up' | 'down',
  ): Promise<AddQuestionResult>;
  /**
   * The organizer's own game, ready to run with its configured questions and timers.
   * Undefined when it does not exist, is not theirs, or has no questions yet.
   */
  abstract getPlayableGame(gameId: string): Promise<Game | undefined>;
  /** Creates an empty participant list in the signed-in organizer's account. */
  abstract createParticipantList(name: string): Promise<ParticipantListResult>;
  /** The signed-in organizer's participant lists (empty when signed out). */
  abstract listParticipantLists(): Promise<ParticipantList[]>;
  /** Adds a participant. Phone is validated, normalized, and must be unique within the list. */
  abstract addListParticipant(
    listId: string,
    input: ParticipantInput,
  ): Promise<ParticipantListResult>;
  /** Replaces a participant after the same validation; its own phone is not a duplicate of itself. */
  abstract updateListParticipant(
    listId: string,
    participantId: string,
    input: ParticipantInput,
  ): Promise<ParticipantListResult>;
  abstract deleteListParticipant(
    listId: string,
    participantId: string,
  ): Promise<ParticipantListResult>;
  /**
   * Bulk add for imports, one call. Every entry gets the same checks as addListParticipant;
   * invalid entries and phones already in the list (or repeated in the batch) are skipped, not
   * fatal, so a real server can do it in a single transaction. Returns how many were stored.
   */
  abstract importListParticipants(
    listId: string,
    entries: ParticipantInput[],
  ): Promise<ImportParticipantsResult>;
  /**
   * Adds a saved list's participants to the game's roster (a copy taken now; later list edits
   * do not change the game). A phone already on the roster keeps its existing entry.
   * The same list can be attached to any number of games.
   */
  abstract attachListToGame(gameId: string, listId: string): Promise<GameRosterResult>;
  /** Adds one participant directly to the game's roster, with the same checks as a list entry. */
  abstract addGameParticipant(gameId: string, input: ParticipantInput): Promise<GameRosterResult>;
  /**
   * Copies the question at `index` into the organizer's personal bank.
   * A question already there with identical content is not stored again.
   */
  abstract saveQuestionToBank(gameId: string, index: number): Promise<BankResult>;
  /** The signed-in organizer's bank, oldest first (empty when signed out). */
  abstract listBankQuestions(): Promise<BankQuestion[]>;
  /**
   * Appends copies of the chosen bank questions to the game, in bank order.
   * All or nothing: an id that is not in the organizer's bank imports none.
   */
  abstract importFromBank(gameId: string, bankIds: string[]): Promise<BankImportResult>;
  /** Replaces the roster entry holding `phone`, with the same checks; its own phone is no duplicate. */
  abstract updateGameParticipant(
    gameId: string,
    phone: string,
    input: ParticipantInput,
  ): Promise<GameRosterResult>;
  /** Takes the entry holding `phone` off the game's roster. Saved lists are not touched. */
  abstract removeGameParticipant(gameId: string, phone: string): Promise<GameRosterResult>;
}

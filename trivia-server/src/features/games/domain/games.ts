import {
  MAX_BANK_QUESTIONS,
  MAX_GAMES_PER_ORGANIZER,
  MAX_QUESTIONS_PER_GAME,
  buildNewGame,
  checkRosterAddition,
  checkRosterUpdate,
  copyTitle,
  newRoomCode,
  newRosterEntries,
  normalizePhone,
  pickRoomCode,
  toPlayableGame,
  type BankError,
  type BankQuestion,
  type Game,
  type GameError,
  type GameRosterError,
  type NewGameInput,
  type OrganizerGame,
  type Participant,
  type ParticipantInput,
  type Question,
  type QuestionError,
  type QuestionInput,
} from '../../../core/client-domain';
import type {
  GameRepository,
  NewStoredGame,
  QuestionBankRepository,
  QuestionsChange,
  RosterEdit,
} from './game-repository';
import { checkQuestion } from './question-input';

export type GameOutcome<E> = { ok: true; game: OrganizerGame } | { ok: false; error: E };

/** Random draws before looking up which codes are free. */
const BLIND_ROOM_CODE_DRAWS = 3;
/** Each further miss means another game took the chosen free code just now. */
const ROOM_CODE_ATTEMPTS = 20;

const notFound = { ok: false, error: 'not-found' } as const;

const withoutId = (question: Question): Question => {
  const copy = { ...question };
  delete copy.id;
  return copy;
};

const hasIndex = (questions: readonly Question[], index: number): boolean =>
  Number.isInteger(index) && index >= 0 && index < questions.length;

/** The organizer's games, questions, rosters and question bank. Semantics match the client's mock. */
export class Games {
  constructor(
    private readonly games: GameRepository,
    private readonly bank: QuestionBankRepository,
  ) {}

  list(ownerId: string): Promise<OrganizerGame[]> {
    return this.games.list(ownerId);
  }

  async create(ownerId: string, input: NewGameInput): Promise<GameOutcome<GameError>> {
    const built = buildNewGame(input);
    if (!built.ok) return built;
    return this.store(ownerId, { ...built.value, questions: [] });
  }

  async duplicate(ownerId: string, gameId: string): Promise<GameOutcome<GameError>> {
    const source = await this.games.find(ownerId, gameId);
    if (!source) return notFound;
    return this.store(ownerId, {
      title: copyTitle(source.title, await this.games.titles(ownerId)),
      gameNumber: source.gameNumber,
      questions: source.questions.map(withoutId),
    });
  }

  async playable(ownerId: string, gameId: string): Promise<Game | undefined> {
    const game = await this.games.find(ownerId, gameId);
    return game && toPlayableGame(game);
  }

  addQuestion(ownerId: string, gameId: string, input: QuestionInput) {
    return this.change(ownerId, gameId, (questions) => {
      const built = checkQuestion(input);
      if (!built.ok) return built.error;
      if (questions.length >= MAX_QUESTIONS_PER_GAME) return 'too-many-questions';
      return [...questions, built.question];
    });
  }

  updateQuestion(ownerId: string, gameId: string, index: number, input: QuestionInput) {
    return this.change(ownerId, gameId, (questions) => {
      if (!hasIndex(questions, index)) return 'not-found';
      const built = checkQuestion(input);
      if (!built.ok) return built.error;
      const updated = { id: questions[index]!.id, ...built.question };
      return questions.map((question, i) => (i === index ? updated : question));
    });
  }

  deleteQuestion(ownerId: string, gameId: string, index: number) {
    return this.change(ownerId, gameId, (questions) =>
      hasIndex(questions, index) ? questions.filter((_, i) => i !== index) : 'not-found',
    );
  }

  /** Swaps with the neighbour. Moving past either end changes nothing. */
  moveQuestion(ownerId: string, gameId: string, index: number, direction: 'up' | 'down') {
    return this.change(ownerId, gameId, (questions) => {
      if (!hasIndex(questions, index)) return 'not-found';
      const target = direction === 'up' ? index - 1 : index + 1;
      if (!hasIndex(questions, target)) return questions;
      const moved = [...questions];
      [moved[index], moved[target]] = [moved[target]!, moved[index]!];
      return moved;
    });
  }

  async attachList(
    ownerId: string,
    gameId: string,
    listId: string,
  ): Promise<GameOutcome<GameRosterError>> {
    const list = await this.games.listParticipants(ownerId, listId);
    if (!list) return notFound;
    return this.changeRoster(ownerId, gameId, (roster) => {
      const entries = newRosterEntries(roster, list);
      return entries.ok ? { add: entries.added } : entries.error;
    });
  }

  addParticipant(ownerId: string, gameId: string, input: ParticipantInput) {
    return this.changeRoster(ownerId, gameId, (roster) => {
      const checked = checkRosterAddition(roster, input);
      return checked.ok ? { add: [checked.value] } : checked.error;
    });
  }

  updateParticipant(
    ownerId: string,
    gameId: string,
    currentPhone: string,
    input: ParticipantInput,
  ) {
    return this.changeRoster(ownerId, gameId, (roster) => {
      const checked = checkRosterUpdate(roster, currentPhone, input);
      return checked.ok ? { phone: checked.phone, to: checked.value } : checked.error;
    });
  }

  removeParticipant(ownerId: string, gameId: string, rawPhone: string) {
    return this.changeRoster(ownerId, gameId, (roster) => {
      const phone = normalizePhone(rawPhone);
      return phone && roster.some((p) => p.phone === phone) ? { remove: phone } : 'not-found';
    });
  }

  listBank(ownerId: string): Promise<BankQuestion[]> {
    return this.bank.list(ownerId);
  }

  async saveToBank(
    ownerId: string,
    gameId: string,
    index: number,
  ): Promise<{ ok: true; bank: BankQuestion[] } | { ok: false; error: BankError }> {
    const game = await this.games.find(ownerId, gameId);
    const question = game?.questions[index];
    if (!question) return notFound;
    const added = await this.bank.add(ownerId, withoutId(question), MAX_BANK_QUESTIONS);
    if (!added) return { ok: false, error: 'bank-full' };
    return { ok: true, bank: await this.bank.list(ownerId) };
  }

  /** All or nothing: an id that is not in the owner's bank imports none. */
  async importFromBank(ownerId: string, gameId: string, bankIds: readonly string[]) {
    const wanted = new Set(bankIds);
    const chosen = (await this.bank.list(ownerId)).filter((entry) => wanted.has(entry.id));
    return this.change(ownerId, gameId, (questions) => {
      if (chosen.length !== wanted.size) return 'not-found';
      if (questions.length + chosen.length > MAX_QUESTIONS_PER_GAME) return 'too-many-questions';
      return [...questions, ...chosen.map((entry) => entry.question)];
    });
  }

  /** `edit` answers with the new questions, or with why it refuses. */
  private async change<E extends QuestionError>(
    ownerId: string,
    gameId: string,
    edit: (questions: readonly Question[]) => readonly Question[] | E,
  ): Promise<GameOutcome<E | 'not-found'>> {
    let refusal: E | undefined;
    const change: QuestionsChange = (questions) => {
      const result = edit(questions);
      if (typeof result !== 'string') return result;
      refusal = result;
      return undefined;
    };
    const game = await this.games.changeQuestions(ownerId, gameId, change);
    if (!game) return notFound;
    return refusal ? { ok: false, error: refusal } : { ok: true, game };
  }

  /** `decide` answers with the edit to make, or with why it refuses. */
  private async changeRoster(
    ownerId: string,
    gameId: string,
    decide: (roster: readonly Participant[]) => RosterEdit | GameRosterError,
  ): Promise<GameOutcome<GameRosterError>> {
    let refusal: GameRosterError | undefined;
    const game = await this.games.changeRoster(ownerId, gameId, (roster) => {
      const result = decide(roster);
      if (typeof result !== 'string') return result;
      refusal = result;
      return undefined;
    });
    if (!game) return notFound;
    return refusal ? { ok: false, error: refusal } : { ok: true, game };
  }

  private async store(
    ownerId: string,
    game: Omit<NewStoredGame, 'roomCode'>,
  ): Promise<GameOutcome<GameError>> {
    for (let attempt = 0; attempt < ROOM_CODE_ATTEMPTS; attempt++) {
      const roomCode =
        attempt < BLIND_ROOM_CODE_DRAWS
          ? newRoomCode()
          : pickRoomCode(new Set(await this.games.takenRoomCodes()));
      if (!roomCode) return { ok: false, error: 'no-free-room-code' };
      const stored = await this.games.create(
        ownerId,
        { ...game, roomCode },
        MAX_GAMES_PER_ORGANIZER,
      );
      if (stored === 'too-many-games') return { ok: false, error: stored };
      if (stored !== 'room-code-taken') return { ok: true, game: stored };
    }
    throw new Error('room codes kept being taken');
  }
}

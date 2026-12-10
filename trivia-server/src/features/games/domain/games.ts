import {
  buildNewGame,
  copyTitle,
  newRoomCode,
  toPlayableGame,
  type BankQuestion,
  type Game,
  type GameError,
  type NewGameInput,
  type OrganizerGame,
  type Question,
  type QuestionError,
  type QuestionInput,
} from '../../../core/client-domain';
import type {
  GameRepository,
  NewStoredGame,
  QuestionBankRepository,
  QuestionsChange,
} from './game-repository';
import { checkQuestion } from './question-input';

export type GameOutcome<E> = { ok: true; game: OrganizerGame } | { ok: false; error: E };

const ROOM_CODE_ATTEMPTS = 100;

const notFound = { ok: false, error: 'not-found' } as const;

const withoutId = (question: Question): Question => {
  const copy = { ...question };
  delete copy.id;
  return copy;
};

const hasIndex = (questions: readonly Question[], index: number): boolean =>
  Number.isInteger(index) && index >= 0 && index < questions.length;

/** The organizer's games, questions and question bank. Semantics match the client's mock. */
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
    return { ok: true, game: await this.store(ownerId, { ...built.value, questions: [] }) };
  }

  async duplicate(ownerId: string, gameId: string): Promise<GameOutcome<GameError>> {
    const mine = await this.games.list(ownerId);
    const source = mine.find((game) => game.id === gameId);
    if (!source) return notFound;
    const copy = await this.store(ownerId, {
      title: copyTitle(
        source.title,
        mine.map((game) => game.title),
      ),
      gameNumber: source.gameNumber,
      questions: source.questions.map(withoutId),
    });
    return { ok: true, game: copy };
  }

  async playable(ownerId: string, gameId: string): Promise<Game | undefined> {
    const game = await this.games.find(ownerId, gameId);
    return game && toPlayableGame(game);
  }

  addQuestion(ownerId: string, gameId: string, input: QuestionInput) {
    return this.change(ownerId, gameId, (questions) => {
      const built = checkQuestion(input);
      return built.ok ? [...questions, built.question] : built.error;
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

  listBank(ownerId: string): Promise<BankQuestion[]> {
    return this.bank.list(ownerId);
  }

  async saveToBank(
    ownerId: string,
    gameId: string,
    index: number,
  ): Promise<{ ok: true; bank: BankQuestion[] } | typeof notFound> {
    const game = await this.games.find(ownerId, gameId);
    const question = game?.questions[index];
    if (!question) return notFound;
    await this.bank.add(ownerId, withoutId(question));
    return { ok: true, bank: await this.bank.list(ownerId) };
  }

  /** All or nothing: an id that is not in the owner's bank imports none. */
  async importFromBank(ownerId: string, gameId: string, bankIds: readonly string[]) {
    const wanted = new Set(bankIds);
    const chosen = (await this.bank.list(ownerId)).filter((entry) => wanted.has(entry.id));
    return this.change(ownerId, gameId, (questions) =>
      chosen.length === wanted.size
        ? [...questions, ...chosen.map((entry) => entry.question)]
        : 'not-found',
    );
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

  private async store(
    ownerId: string,
    game: Omit<NewStoredGame, 'roomCode'>,
  ): Promise<OrganizerGame> {
    for (let attempt = 0; attempt < ROOM_CODE_ATTEMPTS; attempt++) {
      const stored = await this.games.create(ownerId, { ...game, roomCode: newRoomCode() });
      if (stored) return stored;
    }
    throw new Error('no free room code');
  }
}

import { MAX_BANK_QUESTIONS, sameQuestion } from '../domain/question-bank';
import { MAX_QUESTIONS_PER_GAME, buildQuestion } from '../domain/question-validation';
import { normalizePhone } from '../domain/phone-number';
import { copyTitle } from '../domain/copy-title';
import { demoGame } from '../domain/demo-game';
import {
  MAX_GAMES_PER_ORGANIZER,
  buildNewGame,
  pickRoomCode,
  toPlayableGame,
} from '../domain/game-rules';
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
  Question,
} from '../domain/model';
import { isValidSignUp, normalizeEmail } from '../domain/auth-rules';
import { DataGateway } from './data-gateway';

/**
 * MOCK ONLY, NOT PRODUCTION AUTH. Accounts live in memory and vanish on reload.
 * Passwords are kept as a salted SHA-256 so no plaintext sits in memory, but a
 * single fast hash is not a real password scheme: the phase B server must use
 * bcrypt/argon2, TLS and a server-side session.
 */
export class MockDataGateway extends DataGateway {
  /** Keyed by normalized email. An account created through Google has no password. */
  private readonly accounts = new Map<string, { password?: { salt: string; hash: string } }>();
  private session?: Organizer;
  private readonly games: (OrganizerGame & { owner: string })[] = [];
  private readonly lists: (ParticipantList & { owner: string })[] = [];
  private readonly bank: (BankQuestion & { owner: string })[] = [];

  /** `googleEmail` is the identity the mocked Google sign-in always returns. */
  constructor(private readonly googleEmail = 'demo.organizer@gmail.com') {
    super();
  }

  async signUp(email: string, password: string): Promise<AuthResult> {
    const key = normalizeEmail(email);
    if (!isValidSignUp(key, password)) {
      return { ok: false, error: 'invalid-input' };
    }
    const salt = crypto.randomUUID();
    const hash = await digest(salt, password);
    // Checked after the await, so nothing can create the account between the check and the write.
    if (this.accounts.has(key)) return { ok: false, error: 'duplicate-email' };
    this.accounts.set(key, { password: { salt, hash } });
    return this.startSession(key);
  }

  async login(email: string, password: string): Promise<AuthResult> {
    const key = normalizeEmail(email);
    const stored = this.accounts.get(key)?.password;
    if (!stored || stored.hash !== (await digest(stored.salt, password))) {
      // Same error for unknown email and wrong password: don't reveal which emails exist.
      return { ok: false, error: 'invalid-credentials' };
    }
    return this.startSession(key);
  }

  /** MOCK ONLY: no OAuth, no consent screen, no token check. Phase B replaces it. */
  async loginWithGoogle(): Promise<AuthResult> {
    const key = normalizeEmail(this.googleEmail);
    if (!this.accounts.has(key)) this.accounts.set(key, {});
    return this.startSession(key);
  }

  private startSession(email: string): AuthResult {
    this.session = { email };
    return { ok: true, organizer: this.session };
  }

  async logout(): Promise<void> {
    this.session = undefined;
  }

  currentOrganizer(): Promise<Organizer | undefined> {
    return Promise.resolve(this.session);
  }

  async createGame(input: NewGameInput): Promise<CreateGameResult> {
    if (!this.session) return { ok: false, error: 'not-signed-in' };
    const built = buildNewGame(input);
    if (!built.ok) return built;
    const room = this.roomForGame(this.session.email);
    if (!room.ok) return room;
    const game = {
      id: crypto.randomUUID(),
      ...built.value,
      roomCode: room.roomCode,
      questions: [],
      participants: [],
      owner: this.session.email,
    };
    this.games.push(game);
    return { ok: true, game: toPublic(game) };
  }

  async listGames(): Promise<OrganizerGame[]> {
    return this.games.filter((g) => g.owner === this.session?.email).map(toPublic);
  }

  async duplicateGame(gameId: string): Promise<CreateGameResult> {
    if (!this.session) return { ok: false, error: 'not-signed-in' };
    const owner = this.session.email;
    const mine = this.games.filter((g) => g.owner === owner);
    const source = mine.find((g) => g.id === gameId);
    if (!source) return { ok: false, error: 'not-found' };
    const room = this.roomForGame(owner);
    if (!room.ok) return room;
    const copy = {
      id: crypto.randomUUID(),
      title: copyTitle(
        source.title,
        mine.map((g) => g.title),
      ),
      gameNumber: source.gameNumber,
      roomCode: room.roomCode,
      // Ids are dropped so the copy gets its own (see toPublic).
      questions: source.questions.map((q) => structuredClone(withoutId(q))),
      participants: [],
      owner,
    };
    this.games.push(copy);
    return { ok: true, game: toPublic(copy) };
  }

  /**
   * The code for one more game of `owner`, if they may have one. No other game holds it, so a phone
   * never lands in the wrong room.
   */
  private roomForGame(
    owner: string,
  ): { ok: true; roomCode: string } | { ok: false; error: 'too-many-games' | 'no-free-room-code' } {
    if (this.games.filter((g) => g.owner === owner).length >= MAX_GAMES_PER_ORGANIZER) {
      return { ok: false, error: 'too-many-games' };
    }
    const roomCode = pickRoomCode(new Set(this.games.map((g) => g.roomCode)));
    return roomCode ? { ok: true, roomCode } : { ok: false, error: 'no-free-room-code' };
  }

  async addQuestion(gameId: string, input: QuestionInput): Promise<AddQuestionResult> {
    if (!this.session) return { ok: false, error: 'not-signed-in' };
    const game = this.games.find((g) => g.id === gameId && g.owner === this.session?.email);
    if (!game) return { ok: false, error: 'not-found' };
    const built = buildQuestion(input);
    if (!built.ok) return built;
    if (game.questions.length >= MAX_QUESTIONS_PER_GAME) {
      return { ok: false, error: 'too-many-questions' };
    }
    game.questions.push({ id: crypto.randomUUID(), ...built.question });
    return { ok: true, game: toPublic(game) };
  }

  async updateQuestion(
    gameId: string,
    index: number,
    input: QuestionInput,
  ): Promise<AddQuestionResult> {
    const found = this.ownGame(gameId, index);
    if (!found.ok) return found;
    const built = buildQuestion(input);
    if (!built.ok) return built;
    found.game.questions[index] = { id: found.game.questions[index].id, ...built.question };
    return { ok: true, game: toPublic(found.game) };
  }

  async deleteQuestion(gameId: string, index: number): Promise<AddQuestionResult> {
    const found = this.ownGame(gameId, index);
    if (!found.ok) return found;
    found.game.questions.splice(index, 1);
    return { ok: true, game: toPublic(found.game) };
  }

  async moveQuestion(
    gameId: string,
    index: number,
    direction: 'up' | 'down',
  ): Promise<AddQuestionResult> {
    const found = this.ownGame(gameId, index);
    if (!found.ok) return found;
    const target = direction === 'up' ? index - 1 : index + 1;
    // Moving past either end is a no-op, not an error.
    if (target >= 0 && target < found.game.questions.length) {
      const list = found.game.questions;
      [list[index], list[target]] = [list[target], list[index]];
    }
    return { ok: true, game: toPublic(found.game) };
  }

  private ownGame(
    gameId: string,
    index: number,
  ):
    | { ok: true; game: OrganizerGame & { owner: string } }
    | { ok: false; error: 'not-signed-in' | 'not-found' } {
    if (!this.session) return { ok: false, error: 'not-signed-in' };
    const game = this.games.find((g) => g.id === gameId && g.owner === this.session?.email);
    if (!game || !Number.isInteger(index) || index < 0 || index >= game.questions.length) {
      return { ok: false, error: 'not-found' };
    }
    return { ok: true, game };
  }

  async getPlayableGame(gameId: string): Promise<Game | undefined> {
    const game = this.games.find((g) => g.id === gameId && g.owner === this.session?.email);
    if (!game) return undefined;
    return toPlayableGame(toPublic(game));
  }

  async createParticipantList(name: string): Promise<ParticipantListResult> {
    if (!this.session) return { ok: false, error: 'not-signed-in' };
    if (!name.trim()) return { ok: false, error: 'list-name-required' };
    const list = {
      id: crypto.randomUUID(),
      name: name.trim(),
      participants: [],
      owner: this.session.email,
    };
    this.lists.push(list);
    return { ok: true, list: toPublicList(list) };
  }

  async listParticipantLists(): Promise<ParticipantList[]> {
    return this.lists.filter((l) => l.owner === this.session?.email).map(toPublicList);
  }

  async addListParticipant(
    listId: string,
    input: ParticipantInput,
  ): Promise<ParticipantListResult> {
    const list = this.lists.find((l) => l.id === listId && l.owner === this.session?.email);
    if (!list) return { ok: false, error: 'not-found' };
    const checked = checkParticipant(input);
    if (!checked.ok) return checked;
    if (list.participants.some((p) => p.phone === checked.value.phone))
      return { ok: false, error: 'duplicate-phone' };
    list.participants.push({ id: crypto.randomUUID(), ...checked.value });
    return { ok: true, list: toPublicList(list) };
  }

  async updateListParticipant(
    listId: string,
    participantId: string,
    input: ParticipantInput,
  ): Promise<ParticipantListResult> {
    const list = this.lists.find((l) => l.id === listId && l.owner === this.session?.email);
    const person = list?.participants.find((p) => p.id === participantId);
    if (!list || !person) return { ok: false, error: 'not-found' };
    const checked = checkParticipant(input);
    if (!checked.ok) return checked;
    if (list.participants.some((p) => p.id !== participantId && p.phone === checked.value.phone)) {
      return { ok: false, error: 'duplicate-phone' };
    }
    person.name = checked.value.name;
    person.phone = checked.value.phone;
    return { ok: true, list: toPublicList(list) };
  }

  async deleteListParticipant(
    listId: string,
    participantId: string,
  ): Promise<ParticipantListResult> {
    const list = this.lists.find((l) => l.id === listId && l.owner === this.session?.email);
    const index = list?.participants.findIndex((p) => p.id === participantId) ?? -1;
    if (!list || index < 0) return { ok: false, error: 'not-found' };
    list.participants.splice(index, 1);
    return { ok: true, list: toPublicList(list) };
  }

  async importListParticipants(
    listId: string,
    entries: ParticipantInput[],
  ): Promise<ImportParticipantsResult> {
    const list = this.lists.find((l) => l.id === listId && l.owner === this.session?.email);
    if (!list) return { ok: false, error: 'not-found' };
    let added = 0;
    for (const entry of entries) {
      const checked = checkParticipant(entry);
      if (!checked.ok || list.participants.some((p) => p.phone === checked.value.phone)) continue;
      list.participants.push({ id: crypto.randomUUID(), ...checked.value });
      added++;
    }
    return { ok: true, list: toPublicList(list), added, skipped: entries.length - added };
  }

  async attachListToGame(gameId: string, listId: string): Promise<GameRosterResult> {
    if (!this.session) return { ok: false, error: 'not-signed-in' };
    const game = this.games.find((g) => g.id === gameId && g.owner === this.session?.email);
    const list = this.lists.find((l) => l.id === listId && l.owner === this.session?.email);
    if (!game || !list) return { ok: false, error: 'not-found' };
    for (const p of list.participants) {
      if (!game.participants.some((q) => q.phone === p.phone))
        game.participants.push({ name: p.name, phone: p.phone });
    }
    return { ok: true, game: toPublic(game) };
  }

  async addGameParticipant(gameId: string, input: ParticipantInput): Promise<GameRosterResult> {
    if (!this.session) return { ok: false, error: 'not-signed-in' };
    const game = this.games.find((g) => g.id === gameId && g.owner === this.session?.email);
    if (!game) return { ok: false, error: 'not-found' };
    const checked = checkParticipant(input);
    if (!checked.ok) return checked;
    if (game.participants.some((p) => p.phone === checked.value.phone))
      return { ok: false, error: 'duplicate-phone' };
    game.participants.push(checked.value);
    return { ok: true, game: toPublic(game) };
  }

  async saveQuestionToBank(gameId: string, index: number): Promise<BankResult> {
    const found = this.ownGame(gameId, index);
    if (!found.ok) return found;
    // The bank holds content only; an id belongs to one question in one game.
    const question = withoutId(found.game.questions[index]);
    const { owner } = found.game;
    const mine = this.bank.filter((b) => b.owner === owner);
    if (!mine.some((b) => sameQuestion(b.question, question))) {
      if (mine.length >= MAX_BANK_QUESTIONS) return { ok: false, error: 'bank-full' };
      this.bank.push({ id: crypto.randomUUID(), question: structuredClone(question), owner });
    }
    return { ok: true, bank: await this.listBankQuestions() };
  }

  async listBankQuestions(): Promise<BankQuestion[]> {
    return this.bank
      .filter((b) => b.owner === this.session?.email)
      .map(({ id, question }) => ({ id, question: structuredClone(question) }));
  }

  async importFromBank(gameId: string, bankIds: string[]): Promise<BankImportResult> {
    if (!this.session) return { ok: false, error: 'not-signed-in' };
    const game = this.games.find((g) => g.id === gameId && g.owner === this.session?.email);
    const wanted = new Set(bankIds);
    const chosen = (await this.listBankQuestions()).filter((b) => wanted.has(b.id));
    if (!game || chosen.length !== wanted.size) return { ok: false, error: 'not-found' };
    if (game.questions.length + chosen.length > MAX_QUESTIONS_PER_GAME) {
      return { ok: false, error: 'too-many-questions' };
    }
    game.questions.push(...chosen.map((b) => b.question));
    return { ok: true, game: toPublic(game) };
  }

  async updateGameParticipant(
    gameId: string,
    phone: string,
    input: ParticipantInput,
  ): Promise<GameRosterResult> {
    if (!this.session) return { ok: false, error: 'not-signed-in' };
    const game = this.games.find((g) => g.id === gameId && g.owner === this.session?.email);
    const person = game?.participants.find((p) => p.phone === normalizePhone(phone));
    if (!game || !person) return { ok: false, error: 'not-found' };
    const checked = checkParticipant(input);
    if (!checked.ok) return checked;
    if (game.participants.some((p) => p !== person && p.phone === checked.value.phone))
      return { ok: false, error: 'duplicate-phone' };
    Object.assign(person, checked.value);
    return { ok: true, game: toPublic(game) };
  }

  async removeGameParticipant(gameId: string, phone: string): Promise<GameRosterResult> {
    if (!this.session) return { ok: false, error: 'not-signed-in' };
    const game = this.games.find((g) => g.id === gameId && g.owner === this.session?.email);
    const index = game?.participants.findIndex((p) => p.phone === normalizePhone(phone)) ?? -1;
    if (!game || index < 0) return { ok: false, error: 'not-found' };
    game.participants.splice(index, 1);
    return { ok: true, game: toPublic(game) };
  }

  getGame(): Promise<Game> {
    return Promise.resolve(demoGame());
  }
}

/** A copy without the owner, so callers cannot mutate stored state. */
function toPublic(game: OrganizerGame & { owner: string }): OrganizerGame {
  ensureQuestionIds(game);
  const copy: OrganizerGame & { owner?: string } = structuredClone(game);
  delete copy.owner;
  return copy;
}

/** The question's content without its identity, for copying. */
function withoutId(question: Question): Question {
  const copy = { ...question };
  delete copy.id;
  return copy;
}

/** Gives every stored question a unique id, however it was put in the game. */
function ensureQuestionIds(game: OrganizerGame): void {
  const seen = new Set<string>();
  game.questions = game.questions.map((q) => {
    const unique = q.id && !seen.has(q.id) ? q : { ...q, id: crypto.randomUUID() };
    seen.add(unique.id!);
    return unique;
  });
}

/** Trims the name and normalizes the phone, or says why the input is not acceptable. */
function checkParticipant(
  input: ParticipantInput,
): { ok: true; value: ParticipantInput } | { ok: false; error: 'name-required' | 'invalid-phone' } {
  const name = input.name.trim();
  if (!name) return { ok: false, error: 'name-required' };
  const phone = normalizePhone(input.phone);
  if (!phone) return { ok: false, error: 'invalid-phone' };
  return { ok: true, value: { name, phone } };
}

function toPublicList(list: ParticipantList & { owner: string }): ParticipantList {
  const copy: ParticipantList & { owner?: string } = structuredClone(list);
  delete copy.owner;
  return copy;
}

async function digest(salt: string, password: string): Promise<string> {
  const bytes = new TextEncoder().encode(salt + password);
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, '0')).join('');
}

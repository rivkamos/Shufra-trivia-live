import { buildQuestion } from '../domain/question-validation';
import { normalizePhone } from '../domain/phone-number';
import {
  AddQuestionResult,
  AuthResult,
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
import { MIN_PASSWORD_LENGTH } from '../domain/auth-rules';
import { DataGateway } from './data-gateway';

/**
 * MOCK ONLY, NOT PRODUCTION AUTH. Accounts live in memory and vanish on reload.
 * Passwords are kept as a salted SHA-256 so no plaintext sits in memory, but a
 * single fast hash is not a real password scheme: the phase B server must use
 * bcrypt/argon2, TLS and a server-side session.
 */
export class MockDataGateway extends DataGateway {
  private readonly accounts = new Map<string, { salt: string; hash: string }>();
  private session?: Organizer;
  private readonly games: (OrganizerGame & { owner: string })[] = [];
  private readonly lists: (ParticipantList & { owner: string })[] = [];

  async signUp(email: string, password: string): Promise<AuthResult> {
    const key = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(key) || password.length < MIN_PASSWORD_LENGTH) {
      return { ok: false, error: 'invalid-input' };
    }
    if (this.accounts.has(key)) return { ok: false, error: 'duplicate-email' };
    const salt = crypto.randomUUID();
    this.accounts.set(key, { salt, hash: await digest(salt, password) });
    this.session = { email: key };
    return { ok: true, organizer: this.session };
  }

  async login(email: string, password: string): Promise<AuthResult> {
    const key = email.trim().toLowerCase();
    const account = this.accounts.get(key);
    if (!account || account.hash !== (await digest(account.salt, password))) {
      // Same error for unknown email and wrong password: don't reveal which emails exist.
      return { ok: false, error: 'invalid-credentials' };
    }
    this.session = { email: key };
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
    const title = input.title.trim();
    const gameNumber = input.gameNumber.trim();
    if (!title) return { ok: false, error: 'title-required' };
    if (!PHONE_PATTERN.test(gameNumber)) return { ok: false, error: 'invalid-phone' };
    const game = {
      id: crypto.randomUUID(),
      title,
      gameNumber,
      roomCode: String(Math.floor(1000 + Math.random() * 9000)),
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

  async addQuestion(gameId: string, input: QuestionInput): Promise<AddQuestionResult> {
    if (!this.session) return { ok: false, error: 'not-signed-in' };
    const game = this.games.find((g) => g.id === gameId && g.owner === this.session?.email);
    if (!game) return { ok: false, error: 'not-found' };
    const built = buildQuestion(input);
    if (!built.ok) return built;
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
    if (!game || game.questions.length === 0) return undefined;
    ensureQuestionIds(game);
    const [first, ...rest] = structuredClone(game.questions);
    return {
      id: game.id,
      title: game.title,
      gameNumber: game.gameNumber,
      roomCode: game.roomCode,
      participants: structuredClone(game.participants),
      question: first,
      followUpQuestions: rest,
    };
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
    return Promise.resolve({
      id: 'demo',
      title: 'טריוויה חיה',
      gameNumber: '03-555-0100',
      roomCode: '4821',
      participants: [
        { name: 'דנה כהן', phone: '050-111-2233' },
        { name: 'יוסי לוי', phone: '052-444-5566' },
        { name: 'נועה אברהם', phone: '054-777-8899' },
        { name: 'אורי שמש', phone: '053-222-3344' },
        { name: 'מיכל ברק', phone: '058-666-7788' },
      ],
      question: {
        text: 'מהי בירת אוסטרליה?',
        options: ['סידני', 'קנברה', 'מלבורן', "פרת'"],
        correctIndex: 1,
      },
      followUpQuestions: [
        {
          text: 'מהי בירת קנדה?',
          options: ['טורונטו', 'אוטווה', 'ונקובר', 'מונטריאול'],
          correctIndex: 1,
        },
      ],
    });
  }
}

/** Digits with optional leading +, spaces, dashes and parentheses; 7-15 digits. */
const PHONE_PATTERN = /^\+?(?=(?:\D*\d){7,15}\D*$)[\d\s\-()]+$/;

/** A copy without the owner, so callers cannot mutate stored state. */
function toPublic(game: OrganizerGame & { owner: string }): OrganizerGame {
  ensureQuestionIds(game);
  const copy: OrganizerGame & { owner?: string } = structuredClone(game);
  delete copy.owner;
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

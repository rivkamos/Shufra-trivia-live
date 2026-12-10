import { AnswerChannel, AnswerRejection, ChannelMessage } from './answer-channel';
import { normalizePhone } from './phone-number';
import { playerIdForName } from './player-identity';
import { isParticipantEvent } from './participant-event';
import { Game, LeaderboardRow, Participant, Question, Phase, PublicState } from './model';

/** Correct answer: base points plus up to MAX_SPEED_BONUS, scaled by the time left when answered. */
export const BASE_POINTS = 500;
export const MAX_SPEED_BONUS = 500;
export const DEFAULT_QUESTION_SECONDS = 20;

/** The one collator for the Hebrew name order that breaks ties on the board. */
const HEBREW_ORDER = new Intl.Collator('he');

/** Injectable time source so the timer can be driven without real waiting. */
export interface Clock {
  now(): number;
  /** Returns a cancel function. */
  setTimeout(fn: () => void, ms: number): () => void;
}

export const realClock: Clock = {
  now: () => Date.now(),
  setTimeout: (fn, ms) => {
    const id = setTimeout(fn, ms);
    return () => clearTimeout(id);
  },
};

export interface GameCoreOptions {
  clock?: Clock;
  questionSeconds?: number;
}

interface RosterEntry {
  name: string;
  phone: string;
  /** The player id this entry plays under; stays put when the phone or name is corrected. */
  id: string;
}

interface RemovedEntry {
  name: string;
  id: string;
  joined: boolean;
  /** Other numbers the host had assigned to this entry. */
  numbers: string[];
}

/**
 * Game core: all rules, no UI and no transport. Listens to an answer channel,
 * broadcasts a public snapshot after every change.
 */
export class GameCore {
  private phase: Phase = 'lobby';
  /**
   * Everyone on the line, in join order: player id -> display name. The id, never the name, is the
   * identity (two people may share a name): a normalized phone, or `name:<typed>` for a browser
   * join that no phone stands behind.
   */
  private readonly players = new Map<string, string>();
  /** Unknown callers waiting for the host (normalized phones, in call order). */
  private readonly unknownCallers: string[] = [];
  private readonly ignoredPhones = new Set<string>();
  /** Phones the host assigned to a name; they resolve like roster phones. */
  private readonly assignedPhones = new Map<string, string>();
  /** The roster as it stands now; the host may change it while the game runs. */
  private readonly roster: RosterEntry[] = [];
  /** Roster lookups, so that a join or keypress does not scan (and re-normalize) the whole roster. */
  private readonly rosterByPhone = new Map<string, RosterEntry>();
  private readonly rosterByName = new Map<string, RosterEntry[]>();
  /** Entries the host removed, so adding the same person back restores their id and score. */
  private readonly removed = new Map<string, RemovedEntry>();
  /** Typed browser name -> the player id it joined as, so a renamed participant keeps answering. */
  private readonly typedNames = new Map<string, string>();
  /** The questions in playing order; those not shown yet may change while the game runs. */
  private questions: Question[];
  private readonly answers = new Map<string, { index: number; at: number }>(); // player id -> zero-based option + answer time
  private readonly listeners = new Set<(s: PublicState) => void>();
  private readonly unsubscribe: () => void;
  private readonly clock: Clock;
  private readonly defaultSeconds: number;
  private endsAt?: number;
  private cancelTimer?: () => void;
  private questionIndex = 0;
  private settled = false;
  /** Cumulative score per player id, from questions already settled. */
  private readonly totals = new Map<string, number>();

  constructor(
    private readonly game: Game,
    private readonly channel: AnswerChannel,
    options: GameCoreOptions = {},
  ) {
    this.clock = options.clock ?? realClock;
    this.defaultSeconds = options.questionSeconds ?? DEFAULT_QUESTION_SECONDS;
    this.questions = [game.question, ...(game.followUpQuestions ?? [])];
    for (const p of game.participants) {
      const phone = normalizePhone(p.phone) ?? p.phone;
      this.roster.push({ name: p.name, phone: p.phone, id: phone });
    }
    this.indexRoster();
    this.unsubscribe = channel.subscribe((m) => this.handle(m));
  }

  private get current(): Question {
    return this.questions[this.questionIndex];
  }

  /** The current question's own timer, else the game default. */
  private get durationSeconds(): number {
    return this.current.seconds ?? this.defaultSeconds;
  }

  state(): PublicState {
    const { game } = this;
    // Nothing is timed before answering opens.
    const timed = this.phase !== 'lobby' && this.phase !== 'preview';
    const leaderboard = this.leaderboard();
    return {
      phase: this.phase,
      questionIndex: this.questionIndex,
      title: game.title,
      gameNumber: game.gameNumber,
      roomCode: game.roomCode,
      roster: this.roster.map((p) => ({
        name: p.name,
        phone: p.phone,
        joined: this.players.has(p.id),
        playerId: p.id,
      })),
      joined: [...this.players.values()],
      unknownCallers: [...this.unknownCallers],
      question:
        this.phase === 'lobby'
          ? undefined
          : {
              text: this.current.text,
              options: [...this.current.options],
              ...(this.current.imageUrl ? { imageUrl: this.current.imageUrl } : {}),
              ...(this.current.videoUrl ? { videoUrl: this.current.videoUrl } : {}),
            },
      correctIndex:
        this.phase === 'closed' || this.phase === 'board' ? this.current.correctIndex : undefined,
      durationSeconds: timed ? this.durationSeconds : undefined,
      endsAt: timed ? this.endsAt : undefined,
      // A removed participant's answer is kept (it comes back with them) but not counted.
      answeredCount: [...this.answers.keys()].filter((id) => this.players.has(id)).length,
      leaderboard,
      hasNext: this.hasNextQuestion(),
      winners:
        this.phase === 'finished' ? leaderboard.filter((r) => r.rank <= 3 && r.score > 0) : [],
    };
  }

  onChange(listener: (s: PublicState) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  start(): void {
    if (this.phase !== 'lobby') return;
    this.presentQuestion();
  }

  /** Host action: ends the video preview, opening answers and starting the timer. */
  openAnswers(): void {
    if (this.phase !== 'preview') return;
    this.acceptAnswers();
  }

  /** Ends answering and reveals the correct answer. Called by the timer or the host. */
  close(): void {
    if (this.phase !== 'question') return;
    this.cancelTimer?.();
    this.settle();
    this.phase = 'closed';
    this.publish();
  }

  showBoard(): void {
    if (this.phase !== 'question' && this.phase !== 'closed') return;
    this.cancelTimer?.();
    this.settle();
    this.phase = 'board';
    this.publish();
  }

  /** Moves from the board to the next question, keeping cumulative scores. */
  nextQuestion(): void {
    if (this.phase !== 'board') return;
    if (!this.hasNextQuestion()) return;
    this.questionIndex++;
    this.answers.clear();
    this.settled = false;
    this.presentQuestion();
  }

  /** Ends the game from the last question's board. Ignored while another question follows. */
  finish(): void {
    if (this.phase !== 'board' || this.hasNextQuestion()) return;
    this.phase = 'finished';
    this.publish();
  }

  hasNextQuestion(): boolean {
    return this.questionIndex < this.questions.length - 1;
  }

  /** How many questions were already put up (the open one included); those are frozen. */
  private get shownCount(): number {
    return this.phase === 'lobby' ? 0 : this.questionIndex + 1;
  }

  /** Ids of the questions already put up: editing, deleting or moving them has no effect. */
  shownQuestionIds(): string[] {
    return this.questions.slice(0, this.shownCount).flatMap((q) => (q.id ? [q.id] : []));
  }

  /**
   * Host action: the game's questions changed. Shown questions stay exactly as they were played;
   * the others are replaced by the rest of the new list, in its order. Without ids, position decides.
   */
  setQuestions(questions: readonly Question[]): void {
    if (this.phase === 'finished') return;
    const shown = this.questions.slice(0, this.shownCount);
    const ids = new Set(this.shownQuestionIds());
    const byId = [...shown, ...questions].every((q) => q.id !== undefined);
    const upcoming = byId
      ? questions.filter((q) => !ids.has(q.id!))
      : questions.slice(shown.length);
    if (shown.length + upcoming.length === 0) return;
    this.questions = [...shown, ...structuredClone(upcoming)];
    this.publish();
  }

  /** Host action: a new roster entry, recognised from this moment on. */
  addParticipant(participant: Participant): void {
    const phone = normalizePhone(participant.phone);
    if (!phone || this.entryByPhone(phone)) return;
    const { name } = participant;
    const before = this.removed.get(phone);
    const restored = before?.name === name ? before : undefined;
    // An id that never scored may have been handed to someone else since the removal.
    const oldId =
      restored && !this.players.has(restored.id) && !this.roster.some((e) => e.id === restored.id)
        ? restored.id
        : undefined;
    const entry: RosterEntry = {
      name,
      phone: participant.phone,
      id: oldId ?? this.existingPlayerFor(phone, name) ?? this.freeId(phone),
    };
    this.removed.delete(phone);
    this.roster.push(entry);
    this.indexRoster();
    if (restored?.joined) this.players.set(entry.id, name);
    this.recognise(entry, phone);
    for (const number of restored?.numbers ?? []) this.restoreNumber(entry, number);
    this.publish();
  }

  /** Host action: corrects the entry holding `oldPhone`. Its player, score and answer stay with it. */
  updateParticipant(oldPhone: string, participant: Participant): void {
    const from = normalizePhone(oldPhone);
    const to = normalizePhone(participant.phone);
    if (!from || !to) return;
    const entry = this.entryByPhone(from);
    if (!entry || (from !== to && this.entryByPhone(to))) return;
    if (from !== to && this.assignedPhones.get(from) === entry.id) this.assignedPhones.delete(from);
    entry.name = participant.name;
    entry.phone = participant.phone;
    if (!this.hasHistory(entry.id)) {
      entry.id = this.existingPlayerFor(to, entry.name) ?? entry.id;
    }
    this.indexRoster();
    if (this.players.has(entry.id)) this.players.set(entry.id, entry.name);
    this.recognise(entry, to);
    this.publish();
  }

  /** Host action: takes the entry off the roster and the board. Other players are untouched. */
  removeParticipant(rawPhone: string): void {
    const phone = normalizePhone(rawPhone);
    const entry = phone ? this.entryByPhone(phone) : undefined;
    if (!phone || !entry) return;
    this.roster.splice(this.roster.indexOf(entry), 1);
    this.indexRoster();
    const joined = this.players.delete(entry.id);
    const numbers = [...this.assignedPhones].filter(([, id]) => id === entry.id).map(([n]) => n);
    for (const number of numbers) this.assignedPhones.delete(number);
    this.removed.set(phone, { name: entry.name, id: entry.id, joined, numbers });
    this.publish();
  }

  dispose(): void {
    this.cancelTimer?.();
    this.unsubscribe();
    this.listeners.clear();
  }

  /** Puts the current question up: a video is shown first, otherwise answering opens at once. */
  private presentQuestion(): void {
    if (!this.current.videoUrl) return this.acceptAnswers();
    this.phase = 'preview';
    this.publish();
  }

  private acceptAnswers(): void {
    this.phase = 'question';
    this.endsAt = this.clock.now() + this.durationSeconds * 1000;
    this.cancelTimer = this.clock.setTimeout(() => this.close(), this.durationSeconds * 1000);
    this.publish();
  }

  private handle(message: ChannelMessage): void {
    // Anything on the channel may come from another window: act only on well-formed events.
    if (!isParticipantEvent(message)) return;
    if (message.type === 'sync') {
      if (message.roomCode.trim() === this.game.roomCode) this.publish();
    } else if (message.type === 'join') {
      if (message.roomCode.trim() !== this.game.roomCode) return;
      if (message.phone !== undefined) return this.joinByPhone(message.phone);
      const name = (message.name ?? '').trim();
      if (!name) return;
      const id = this.idForName(name);
      this.typedNames.set(name, id);
      // A roster id here can only come from an entry bearing this name, or from an earlier binding.
      const entry =
        this.rosterByName.get(name)?.find((e) => e.id === id) ??
        this.roster.find((e) => e.id === id);
      this.players.set(id, entry?.name ?? name);
      this.publish();
    } else if (message.type === 'answer') {
      if (message.phone !== undefined) return this.answerByPhone(message.phone, message.option, message.ref);
      this.recordAnswer(this.idForName(message.name), message.option);
    }
  }

  private entryByPhone(phone: string): RosterEntry | undefined {
    return this.rosterByPhone.get(phone);
  }

  /** Call after any change to the roster's entries, names or phones. The first entry wins a number. */
  private indexRoster(): void {
    this.rosterByPhone.clear();
    this.rosterByName.clear();
    for (const entry of this.roster) {
      const phone = normalizePhone(entry.phone);
      if (phone && !this.rosterByPhone.has(phone)) this.rosterByPhone.set(phone, entry);
      const namesakes = this.rosterByName.get(entry.name);
      if (namesakes) namesakes.push(entry);
      else this.rosterByName.set(entry.name, [entry]);
    }
  }

  private hasHistory(id: string): boolean {
    return this.players.has(id) || this.totals.has(id) || this.answers.has(id);
  }

  /** `base` itself, unless an entry or a player already goes by it (e.g. a corrected-away number). */
  private freeId(base: string): string {
    const taken = (id: string) => this.hasHistory(id) || this.roster.some((e) => e.id === id);
    let id = base;
    for (let n = 2; taken(id); n++) id = `${base}#${n}`;
    return id;
  }

  /**
   * A player already on the line who turns out to be this roster entry: the one the host assigned
   * to this number, or the only off-roster player under a name the roster holds once.
   */
  private existingPlayerFor(phone: string, name: string): string | undefined {
    const free = (id: string) => !this.roster.some((e) => e.id === id);
    const assigned = this.assignedPhones.get(phone);
    if (assigned !== undefined && free(assigned)) return assigned;
    if (this.roster.some((e) => e.name === name && normalizePhone(e.phone) !== phone))
      return undefined;
    return [...this.players].find(([id, joinedName]) => joinedName === name && free(id))?.[0];
  }

  /** The host put `phone` on the roster: a caller waiting (or ignored) on it gets in now. */
  private recognise(entry: RosterEntry, phone: string): void {
    this.assignedPhones.delete(phone);
    if (this.players.has(entry.id)) this.players.set(entry.id, entry.name);
    const pending = this.unknownCallers.indexOf(phone);
    const wasIgnored = this.ignoredPhones.delete(phone);
    if (pending < 0 && !wasIgnored) return;
    if (pending >= 0) this.unknownCallers.splice(pending, 1);
    this.players.set(entry.id, entry.name);
    this.sendJoined(phone, entry.name, entry.id);
  }

  /** Gives a re-added entry back a number assigned to it, unless the host has since reused it. */
  private restoreNumber(entry: RosterEntry, number: string): void {
    if (this.assignedPhones.has(number) || this.ignoredPhones.has(number)) return;
    if (this.entryByPhone(number)) return;
    this.assignedPhones.set(number, entry.id);
    const pending = this.unknownCallers.indexOf(number);
    if (pending < 0) return;
    this.unknownCallers.splice(pending, 1);
    this.players.set(entry.id, entry.name);
    this.sendJoined(number, entry.name, entry.id);
  }

  private sendJoined(phone: string, name: string, id: string): void {
    this.channel.send({ type: 'joined', phone, name, ...(id === phone ? {} : { playerId: id }) });
  }

  private idForName(name: string): string {
    const entryIds = (this.rosterByName.get(name) ?? []).map((p) => p.id);
    // The earlier binding holds while that player keeps the name, or no roster entry has taken it.
    const bound = this.typedNames.get(name);
    if (bound !== undefined && this.players.has(bound)) {
      if (this.players.get(bound) === name || entryIds.length === 0) return bound;
    }
    // The players are walked only for a name outside the roster, so don't copy them otherwise.
    const players =
      entryIds.length === 0
        ? [...this.players].map(([id, joinedName]) => ({ id, name: joinedName }))
        : [];
    return playerIdForName(name, entryIds, players);
  }

  /** Why the player may not answer now, or undefined when it may; one rule set for browser and phone answers. */
  private rejectionFor(id: string | undefined, option: number): AnswerRejection | undefined {
    if (id === undefined || !this.players.has(id)) return 'not-on-line';
    if (this.phase !== 'question') return 'not-open';
    if (this.answers.has(id)) return 'already-answered';
    const index = option - 1;
    if (!Number.isInteger(index) || index < 0 || index >= this.current.options.length)
      return 'invalid-option';
    return undefined;
  }

  private recordAnswer(id: string, option: number): void {
    if (this.rejectionFor(id, option)) return;
    this.answers.set(id, { index: option - 1, at: this.clock.now() });
    this.publish();
  }

  /** The player a phone stands for: the roster, or what the host assigned an unknown caller to. */
  private playerForPhone(phone: string | undefined): { id: string; name: string } | undefined {
    if (!phone) return undefined;
    const entry = this.entryByPhone(phone);
    if (entry) return { id: entry.id, name: entry.name };
    const id = this.assignedPhones.get(phone);
    if (id === undefined) return undefined;
    const name = this.roster.find((e) => e.id === id)?.name ?? this.players.get(id);
    return name === undefined ? undefined : { id, name };
  }

  /**
   * Host action: turns a pending unknown caller into a participant under `name`, which is either
   * a roster name not on the line yet or a new typed name. `rosterPhone` picks the entry when several
   * share the name (default: the first one not on the line). Answers count from now on; nothing
   * pressed before is applied. Returns false (and changes nothing) when the phone is not pending
   * or the name is empty or already taken.
   */
  assignUnknownCaller(rawPhone: string, rawName: string, rosterPhone?: string): boolean {
    const phone = normalizePhone(String(rawPhone));
    const name = rawName.trim();
    if (!phone || !name || !this.unknownCallers.includes(phone)) return false;
    const entries = this.roster.filter((p) => p.name === name);
    let id: string;
    if (entries.length > 0) {
      const wanted = rosterPhone === undefined ? undefined : normalizePhone(rosterPhone);
      const entry = entries.find(
        (p) =>
          (wanted === undefined || normalizePhone(p.phone) === wanted) && !this.players.has(p.id),
      );
      if (!entry) return false;
      if (entry.id !== phone) entry.id = this.freeId(phone);
      id = entry.id;
    } else if ([...this.players.values()].includes(name)) {
      return false;
    } else {
      id = this.freeId(phone);
    }
    this.unknownCallers.splice(this.unknownCallers.indexOf(phone), 1);
    this.assignedPhones.set(phone, id);
    this.players.set(id, name);
    this.publish();
    this.sendJoined(phone, name, id);
    return true;
  }

  /** Host action: removes a pending unknown caller; later calls and presses from that number are dropped. */
  ignoreUnknownCaller(rawPhone: string): void {
    const phone = normalizePhone(String(rawPhone));
    if (!phone) return;
    this.ignoredPhones.add(phone);
    const i = this.unknownCallers.indexOf(phone);
    if (i >= 0) {
      this.unknownCallers.splice(i, 1);
      this.publish();
    }
  }

  /** A keypress from a caller identified by phone: resolved to its player id, then handled like any answer. */
  private answerByPhone(raw: string, option: number, ref?: string): void {
    const phone = normalizePhone(String(raw));
    if (phone && this.ignoredPhones.has(phone)) return;
    const id = this.playerForPhone(phone)?.id;
    const reason = this.rejectionFor(id, option);
    if (!reason && id) {
      this.recordAnswer(id, option);
      return;
    }
    this.channel.send({
      type: 'answer-rejected',
      phone: phone ?? String(raw),
      reason: reason ?? 'not-on-line',
      ...(typeof ref === 'string' ? { ref } : {}),
    });
  }

  /** Identifies a caller against the roster by normalized phone; the roster's name is what is shown. */
  private joinByPhone(raw: string): void {
    const phone = normalizePhone(String(raw));
    if (!phone) {
      this.channel.send({ type: 'rejected', phone: String(raw), reason: 'invalid-phone' });
      return;
    }
    if (this.ignoredPhones.has(phone)) return;
    const player = this.playerForPhone(phone);
    if (!player) {
      // Unknown caller: stays pending for the host. The browser phone still gets the ticket 12 rejection
      // message; if the host assigns the number later, it receives `joined` and gets in.
      if (!this.unknownCallers.includes(phone)) {
        this.unknownCallers.push(phone);
        this.publish();
      }
      this.channel.send({ type: 'rejected', phone, reason: 'unknown-phone' });
      return;
    }
    const { id, name } = player;
    this.players.set(id, name);
    this.publish();
    this.sendJoined(phone, name, id);
  }

  private leaderboard(): LeaderboardRow[] {
    const scored = [...this.players].map(([id, name]) => ({
      id,
      name,
      score: this.totals.get(id) ?? 0,
    }));
    scored.sort((a, b) => b.score - a.score || HEBREW_ORDER.compare(a.name, b.name));
    // Ties share a rank (1, 1, 3, ...); within a tie the order is by name, so it is deterministic.
    let rank = 0;
    return scored.map((row, i) => {
      if (i === 0 || scored[i - 1].score !== row.score) rank = i + 1;
      return { rank, ...row };
    });
  }

  /** Adds this question's points to the totals, once, when answering ends. */
  private settle(): void {
    if (this.settled) return;
    this.settled = true;
    for (const id of this.answers.keys()) {
      this.totals.set(id, (this.totals.get(id) ?? 0) + this.pointsFor(id));
    }
  }

  private pointsFor(id: string): number {
    const a = this.answers.get(id);
    if (!a || a.index !== this.current.correctIndex || this.endsAt === undefined) return 0;
    const total = this.durationSeconds * 1000;
    const left = Math.min(total, Math.max(0, this.endsAt - a.at));
    return BASE_POINTS + Math.round((MAX_SPEED_BONUS * left) / total);
  }

  private publish(): void {
    const state = this.state();
    this.channel.send({ type: 'state', state });
    this.listeners.forEach((l) => l(state));
  }
}

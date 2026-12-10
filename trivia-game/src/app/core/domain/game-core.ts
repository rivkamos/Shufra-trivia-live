import { AnswerChannel, AnswerRejection, ChannelMessage } from './answer-channel';
import { normalizePhone } from './phone-number';
import { playerIdForName } from './player-identity';
import { Game, LeaderboardRow, Participant, Question, Phase, PublicState } from './model';

/** Correct answer: base points plus up to MAX_SPEED_BONUS, scaled by the time left when answered. */
export const BASE_POINTS = 500;
export const MAX_SPEED_BONUS = 500;
export const DEFAULT_QUESTION_SECONDS = 20;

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
  /** Roster phone -> player id, when the host gave that roster entry to a caller on another number. */
  private readonly rosterAliases = new Map<string, string>();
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
    this.unsubscribe = channel.subscribe((m) => this.handle(m));
  }

  private get current(): Question {
    return this.questionIndex === 0
      ? this.game.question
      : this.game.followUpQuestions![this.questionIndex - 1];
  }

  /** The current question's own timer, else the game default. */
  private get durationSeconds(): number {
    return this.current.seconds ?? this.defaultSeconds;
  }

  state(): PublicState {
    const { game } = this;
    // Nothing is timed before answering opens.
    const timed = this.phase !== 'lobby' && this.phase !== 'preview';
    return {
      phase: this.phase,
      questionIndex: this.questionIndex,
      title: game.title,
      gameNumber: game.gameNumber,
      roomCode: game.roomCode,
      roster: game.participants.map((p) => ({
        ...p,
        joined: this.players.has(this.rosterPlayerId(p)),
        playerId: this.rosterPlayerId(p),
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
      answeredCount: this.answers.size,
      leaderboard: this.leaderboard(),
      hasNext: this.hasNextQuestion(),
      winners:
        this.phase === 'finished'
          ? this.leaderboard().filter((r) => r.rank <= 3 && r.score > 0)
          : [],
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
    if (this.questionIndex >= (this.game.followUpQuestions?.length ?? 0)) return;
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
    return this.questionIndex < (this.game.followUpQuestions?.length ?? 0);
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
    if (message.type === 'sync') {
      if (message.roomCode.trim() === this.game.roomCode) this.publish();
    } else if (message.type === 'join') {
      if (message.roomCode.trim() !== this.game.roomCode) return;
      if (message.phone !== undefined) return this.joinByPhone(message.phone);
      const name = (message.name ?? '').trim();
      if (!name) return;
      this.players.set(this.idForName(name), name);
      this.publish();
    } else if (message.type === 'answer') {
      if (message.phone !== undefined) return this.answerByPhone(message.phone, message.option);
      this.recordAnswer(this.idForName(message.name), message.option);
    }
  }

  private rosterPlayerId(entry: Participant): string {
    const phone = normalizePhone(entry.phone) ?? entry.phone;
    return this.rosterAliases.get(phone) ?? phone;
  }

  private idForName(name: string): string {
    const entryIds = this.game.participants
      .filter((p) => p.name === name)
      .map((p) => this.rosterPlayerId(p));
    const players = [...this.players].map(([id, joinedName]) => ({ id, name: joinedName }));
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
    const entry = this.game.participants.find((p) => normalizePhone(p.phone) === phone);
    if (entry) return { id: this.rosterPlayerId(entry), name: entry.name };
    const name = this.assignedPhones.get(phone);
    return name === undefined ? undefined : { id: phone, name };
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
    const entries = this.game.participants.filter((p) => p.name === name);
    if (entries.length > 0) {
      const wanted = rosterPhone === undefined ? undefined : normalizePhone(rosterPhone);
      const entry = entries.find(
        (p) =>
          (wanted === undefined || normalizePhone(p.phone) === wanted) &&
          !this.players.has(this.rosterPlayerId(p)),
      );
      if (!entry) return false;
      this.rosterAliases.set(normalizePhone(entry.phone) ?? entry.phone, phone);
    } else if ([...this.players.values()].includes(name)) {
      return false;
    }
    this.unknownCallers.splice(this.unknownCallers.indexOf(phone), 1);
    this.assignedPhones.set(phone, name);
    this.players.set(phone, name);
    this.publish();
    this.channel.send({ type: 'joined', phone, name });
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
  private answerByPhone(raw: string, option: number): void {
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
    this.channel.send({ type: 'joined', phone, name, ...(id === phone ? {} : { playerId: id }) });
  }

  private leaderboard(): LeaderboardRow[] {
    const scored = [...this.players].map(([id, name]) => ({
      id,
      name,
      score: this.totals.get(id) ?? 0,
    }));
    scored.sort((a, b) => b.score - a.score || a.name.localeCompare(b.name, 'he'));
    // Ties share a rank (1, 1, 3, ...); within a tie the order is by name, so it is deterministic.
    return scored.map((row, i) => ({
      rank:
        i > 0 && scored[i - 1].score === row.score
          ? scored.findIndex((r) => r.score === row.score) + 1
          : i + 1,
      ...row,
    }));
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

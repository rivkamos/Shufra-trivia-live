import { AnswerChannel, AnswerRejection, ChannelMessage } from './answer-channel';
import { normalizePhone } from './phone-number';
import { Game, LeaderboardRow, Question, Phase, PublicState } from './model';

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
  private readonly joined: string[] = [];
  /** Unknown callers waiting for the host (normalized phones, in call order). */
  private readonly unknownCallers: string[] = [];
  private readonly ignoredPhones = new Set<string>();
  /** Phones the host assigned to a name; they resolve like roster phones. */
  private readonly assignedPhones = new Map<string, string>();
  private readonly answers = new Map<string, { index: number; at: number }>(); // name -> zero-based option + answer time
  private readonly listeners = new Set<(s: PublicState) => void>();
  private readonly unsubscribe: () => void;
  private readonly clock: Clock;
  private readonly defaultSeconds: number;
  private endsAt?: number;
  private cancelTimer?: () => void;
  private questionIndex = 0;
  private settled = false;
  /** Cumulative score per participant, from questions already settled. */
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
    return {
      phase: this.phase,
      title: game.title,
      gameNumber: game.gameNumber,
      roomCode: game.roomCode,
      roster: game.participants.map((p) => ({ ...p, joined: this.joined.includes(p.name) })),
      joined: [...this.joined],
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
      durationSeconds: this.phase === 'lobby' ? undefined : this.durationSeconds,
      endsAt: this.phase === 'lobby' ? undefined : this.endsAt,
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
    this.phase = 'question';
    this.endsAt = this.clock.now() + this.durationSeconds * 1000;
    this.cancelTimer = this.clock.setTimeout(() => this.close(), this.durationSeconds * 1000);
    this.publish();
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
    this.phase = 'question';
    this.endsAt = this.clock.now() + this.durationSeconds * 1000;
    this.cancelTimer = this.clock.setTimeout(() => this.close(), this.durationSeconds * 1000);
    this.publish();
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

  private handle(message: ChannelMessage): void {
    if (message.type === 'sync') {
      if (message.roomCode.trim() === this.game.roomCode) this.publish();
    } else if (message.type === 'join') {
      if (message.roomCode.trim() !== this.game.roomCode) return;
      if (message.phone !== undefined) return this.joinByPhone(message.phone);
      const name = (message.name ?? '').trim();
      if (!name) return;
      if (!this.joined.includes(name)) this.joined.push(name);
      this.publish();
    } else if (message.type === 'answer') {
      if (message.phone !== undefined) return this.answerByPhone(message.phone, message.option);
      this.recordAnswer(message.name, message.option);
    }
  }

  /** Why the name may not answer now, or undefined when it may; one rule set for browser and phone answers. */
  private rejectionFor(name: string | undefined, option: number): AnswerRejection | undefined {
    if (name === undefined || !this.joined.includes(name)) return 'not-on-line';
    if (this.phase !== 'question') return 'not-open';
    if (this.answers.has(name)) return 'already-answered';
    const index = option - 1;
    if (!Number.isInteger(index) || index < 0 || index >= this.current.options.length)
      return 'invalid-option';
    return undefined;
  }

  private recordAnswer(name: string, option: number): void {
    if (this.rejectionFor(name, option)) return;
    this.answers.set(name, { index: option - 1, at: this.clock.now() });
    this.publish();
  }

  /** The name a phone stands for: the roster, or what the host assigned an unknown caller to. */
  private nameForPhone(phone: string | undefined): string | undefined {
    if (!phone) return undefined;
    return (
      this.game.participants.find((p) => normalizePhone(p.phone) === phone)?.name ??
      this.assignedPhones.get(phone)
    );
  }

  /**
   * Host action: turns a pending unknown caller into a participant under `name`, which is either
   * a roster name not on the line yet or a new typed name. Answers count from now on; nothing
   * pressed before is applied. Returns false (and changes nothing) when the phone is not pending
   * or the name is empty or already taken.
   */
  assignUnknownCaller(rawPhone: string, rawName: string): boolean {
    const phone = normalizePhone(String(rawPhone));
    const name = rawName.trim();
    if (!phone || !name || !this.unknownCallers.includes(phone)) return false;
    if (this.joined.includes(name)) return false;
    this.unknownCallers.splice(this.unknownCallers.indexOf(phone), 1);
    this.assignedPhones.set(phone, name);
    this.joined.push(name);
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

  /** A keypress from a caller identified by phone: resolved to the roster name, then handled like any answer. */
  private answerByPhone(raw: string, option: number): void {
    const phone = normalizePhone(String(raw));
    if (phone && this.ignoredPhones.has(phone)) return;
    const name = this.nameForPhone(phone);
    const reason = this.rejectionFor(name, option);
    if (!reason && name) {
      this.recordAnswer(name, option);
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
    const name = this.nameForPhone(phone);
    if (!name) {
      // Unknown caller: stays pending for the host. The browser phone still gets the ticket 12 rejection
      // message; if the host assigns the number later, it receives `joined` and gets in.
      if (!this.unknownCallers.includes(phone)) {
        this.unknownCallers.push(phone);
        this.publish();
      }
      this.channel.send({ type: 'rejected', phone, reason: 'unknown-phone' });
      return;
    }
    if (!this.joined.includes(name)) this.joined.push(name);
    this.publish();
    this.channel.send({ type: 'joined', phone, name });
  }

  private leaderboard(): LeaderboardRow[] {
    const scored = this.joined.map((name) => ({
      name,
      score: this.totals.get(name) ?? 0,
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
    for (const name of this.answers.keys()) {
      this.totals.set(name, (this.totals.get(name) ?? 0) + this.pointsFor(name));
    }
  }

  private pointsFor(name: string): number {
    const a = this.answers.get(name);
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

import { AnswerChannel, AnswerRejection } from '../../../core/domain/answer-channel';
import { Clock, realClock } from '../../../core/domain/game-core';
import { PublicState } from '../../../core/domain/model';
import { PhoneIntake } from './phone-intake';
import { normalizePhone } from '../../../core/domain/phone-number';

export interface SimulationOptions {
  clock?: Clock;
  /** Returns a number in [0, 1), like Math.random. Injected so automatic control is deterministic. */
  random?: () => number;
}

export type CallerStatus = 'calling' | 'known' | 'unknown' | 'invalid';

export interface SimulatedCaller {
  /** Normalized when possible, otherwise as typed. */
  phone: string;
  status: CallerStatus;
  /** The roster (or host-assigned) name, once the host identified the caller. */
  name?: string;
  /** The last key this caller pressed, and why the host did not count it (if it did not). */
  pressed?: number;
  rejection?: AnswerRejection;
}

/**
 * The simulation console's engine. It plays phone callers through PhoneIntake only (call and press),
 * over an answer channel that reaches the running host. It never touches the game core.
 */
export class Simulation {
  private readonly intake: PhoneIntake;
  private readonly clock: Clock;
  private readonly random: () => number;
  /** Keyed by phone; keeps the order in which callers appeared. */
  private readonly list = new Map<string, SimulatedCaller>();
  private readonly listeners = new Set<() => void>();
  private readonly unsubscribe: () => void;
  private cancels: (() => void)[] = [];

  constructor(
    channel: AnswerChannel,
    private readonly roomCode: string,
    options: SimulationOptions = {},
  ) {
    this.clock = options.clock ?? realClock;
    this.random = options.random ?? Math.random;
    this.intake = new PhoneIntake(channel, roomCode);
    this.unsubscribe = channel.subscribe((m) => {
      if (m.type === 'joined') this.update(m.phone, { status: 'known', name: m.name });
      else if (m.type === 'rejected')
        this.update(m.phone, { status: m.reason === 'unknown-phone' ? 'unknown' : 'invalid' });
      else if (m.type === 'answer-rejected') this.update(m.phone, { rejection: m.reason });
      else if (m.type === 'state') this.notify();
    });
    // A console opened after the host has not seen a state yet: ask for one.
    channel.send({ type: 'sync', roomCode });
  }

  /** The host's latest public state (roster, phase, question), once it answered. */
  state(): PublicState | undefined {
    return this.intake.state();
  }

  callers(): readonly SimulatedCaller[] {
    return Array.from(this.list.values(), (c) => ({ ...c }));
  }

  onChange(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** A simulated phone number calls the game number. */
  addCaller(rawPhone: string): void {
    const phone = normalizePhone(rawPhone) ?? rawPhone.trim();
    if (!phone) return;
    if (!this.list.has(phone)) this.list.set(phone, { phone, status: 'calling' });
    this.intake.call(rawPhone);
    this.notify();
  }

  /** A simulated caller presses a key (1 to 4). Sent as-is: the host decides whether it counts. */
  press(rawPhone: string, digit: number): void {
    const phone = normalizePhone(rawPhone) ?? rawPhone.trim();
    if (!phone) return;
    let caller = this.list.get(phone);
    if (!caller) this.list.set(phone, (caller = { phone, status: 'calling' }));
    caller.pressed = digit;
    caller.rejection = undefined; // cleared before sending: the host's refusal arrives during the call
    this.intake.press(rawPhone, digit);
    this.notify();
  }

  /** Every caller answers at a random moment within `seconds`, with a random key valid for the open question. */
  answerRandomly(seconds: number): void {
    const keys = this.state()?.question?.options.length ?? 4;
    for (const caller of this.list.values()) {
      const delay = Math.round(this.random() * seconds * 1000);
      const digit = Math.floor(this.random() * keys) + 1;
      this.cancels.push(this.clock.setTimeout(() => this.press(caller.phone, digit), delay));
    }
  }

  /** Every roster caller calls in (if not yet on the line) and presses a random key right now. */
  pressRandomForKnown(): void {
    this.addKnownCallers();
    const keys = this.state()?.question?.options.length ?? 4;
    for (const caller of [...this.list.values()].filter((c) => c.status === 'known')) {
      this.press(caller.phone, Math.floor(this.random() * keys) + 1);
    }
  }

  /** Every person on the game's roster calls the game number. */
  addKnownCallers(): void {
    for (const row of this.state()?.roster ?? []) this.addCaller(row.phone);
  }

  dispose(): void {
    this.cancelAutomatic();
    this.unsubscribe();
    this.listeners.clear();
  }

  cancelAutomatic(): void {
    this.cancels.forEach((c) => c());
    this.cancels = [];
  }

  private update(phone: string, change: Partial<SimulatedCaller>): void {
    const caller = this.list.get(phone);
    if (caller) Object.assign(caller, change);
    this.notify();
  }

  private notify(): void {
    this.listeners.forEach((l) => l());
  }
}

import { ChangeDetectionStrategy, Component, OnDestroy, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { ANSWER_CHANNEL } from '../../../core/tokens';
import { SIMULATION_CLOCK, SIMULATION_RANDOM } from '../simulation.tokens';
import { AnswerRejection } from '../../../core/domain/answer-channel';
import { PublicState } from '../../../core/domain/model';
import { SimulatedCaller, Simulation } from '../domain/simulation';

/** Hebrew text for each reason the host did not count a keypress. */
const REJECTION_MESSAGES: Record<AnswerRejection, string> = {
  'not-on-line': 'לא על הקו',
  'not-open': 'השאלה לא פתוחה',
  'already-answered': 'כבר ענה',
  'invalid-option': 'מקש לא תקין',
};

/**
 * Simulation console: plays callers (known and unknown) and keypresses through the phone intake,
 * over the same answer channel the phone tab uses, so a host in another tab runs a real game.
 */
@Component({
  selector: 'app-simulation-console',
  imports: [RouterLink],
  templateUrl: './simulation-console.component.html',
  styleUrl: './simulation-console.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SimulationConsole implements OnDestroy {
  private readonly channel = inject(ANSWER_CHANNEL);
  private readonly clock = inject(SIMULATION_CLOCK);
  private readonly random = inject(SIMULATION_RANDOM);
  private sim?: Simulation;
  private stop?: () => void;

  protected readonly room = signal(inject(ActivatedRoute).snapshot.queryParamMap.get('room') ?? '');
  protected readonly phone = signal('');
  protected readonly seconds = signal(10);
  protected readonly connected = signal(false);
  protected readonly state = signal<PublicState | undefined>(undefined);
  protected readonly callers = signal<readonly SimulatedCaller[]>([]);

  constructor() {
    if (this.room().trim()) this.connect();
  }

  protected valueOf(event: Event): string {
    return (event.target as HTMLInputElement).value;
  }

  protected connect(): void {
    const room = this.room().trim();
    if (!room) return;
    this.disconnect();
    this.sim = new Simulation(this.channel, room, { clock: this.clock, random: this.random });
    this.stop = this.sim.onChange(() => this.refresh());
    this.connected.set(true);
    this.refresh();
  }

  protected disconnect(): void {
    this.stop?.();
    this.sim?.dispose();
    this.sim = undefined;
    this.connected.set(false);
    this.state.set(undefined);
    this.callers.set([]);
  }

  protected addCaller(): void {
    if (!this.phone().trim()) return;
    this.sim?.addCaller(this.phone());
    this.phone.set('');
  }

  protected addKnown(): void {
    this.sim?.addKnownCallers();
  }

  protected press(phone: string, digit: number): void {
    this.sim?.press(phone, digit);
  }

  protected randomWithin(): void {
    this.sim?.answerRandomly(Math.max(0, this.seconds()));
  }

  protected randomKnown(): void {
    this.sim?.pressRandomForKnown();
  }

  protected keys(s: PublicState | undefined): number[] {
    const n = s?.question?.options.length ?? 4;
    return Array.from({ length: n }, (_, i) => i + 1);
  }

  protected rejection(c: SimulatedCaller): string {
    return c.rejection ? REJECTION_MESSAGES[c.rejection] : '';
  }

  private refresh(): void {
    this.state.set(this.sim?.state());
    this.callers.set(this.sim?.callers() ?? []);
  }

  ngOnDestroy(): void {
    this.disconnect();
  }
}

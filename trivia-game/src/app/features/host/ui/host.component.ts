import {
  ChangeDetectionStrategy,
  Component,
  HostListener,
  OnDestroy,
  computed,
  inject,
  signal,
} from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { ANSWER_CHANNEL } from '../../../core/tokens';
import { DataGateway } from '../../../core/data/data-gateway';
import { GameCore } from '../../../core/domain/game-core';
import { maskPhones } from '../../../core/domain/phone-mask';
import { Participant, PublicState, Question, RosterRow } from '../../../core/domain/model';
import { Countdown } from '../../../shared/ui/countdown/countdown.component';
import { Leaderboard } from '../../../shared/ui/leaderboard/leaderboard.component';
import { QuestionVideoPlayer } from '../../../shared/ui/question-video-player/question-video-player.component';
import { LiveEditor } from './live-editor.component';

/** Rendering limits, so that a full 250-participant game keeps the screen usable. */
const BOARD_ROWS = 10;
const UNKNOWN_ROWS = 10;
const ASSIGN_BUTTONS = 12;
const LEAVE_MESSAGE = 'המשחק באמצע. אם תצאו מהמסך הוא יימחק ולא יהיה אפשר לחזור אליו. לצאת?';

@Component({
  selector: 'app-host',
  imports: [Leaderboard, Countdown, RouterLink, QuestionVideoPlayer, LiveEditor],
  templateUrl: './host.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Host implements OnDestroy {
  private core?: GameCore;
  protected readonly state = signal<PublicState | undefined>(undefined);
  /** True when the organizer's game has no questions (or is not theirs), so there is nothing to run. */
  protected readonly unavailable = signal(false);
  protected readonly phoneUrl = location.origin + '/phone';
  /** The organizer's own game, which can be edited live; the public demo has none. */
  protected readonly gameId = inject(ActivatedRoute).snapshot.paramMap.get('id');
  protected readonly editing = signal(false);
  protected readonly shownIds = computed(() => {
    this.state(); // recompute after every change of the game
    return this.core?.shownQuestionIds() ?? [];
  });

  protected readonly boardRows = BOARD_ROWS;
  protected readonly unknownRows = UNKNOWN_ROWS;
  protected readonly assignButtons = ASSIGN_BUTTONS;
  /** The host asked to see every waiting caller, not only the first few. */
  protected readonly allUnknown = signal(false);
  /** Every number on the projector goes through this: nobody in the hall should read them. */
  protected readonly mask = computed(() => {
    const s = this.state();
    return maskPhones([...(s?.roster.map((p) => p.phone) ?? []), ...(s?.unknownCallers ?? [])]);
  });
  /** Roster entries not on the line yet: the one-click assignment targets for an unknown caller. */
  private readonly unmatched = computed(() => this.state()?.roster.filter((p) => !p.joined) ?? []);
  /** Names held by several roster entries: the name alone does not say which one is meant. */
  protected readonly sharedNames = computed(() => {
    const seen = new Set<string>();
    const shared = new Set<string>();
    for (const { name } of this.state()?.roster ?? []) (seen.has(name) ? shared : seen).add(name);
    return shared;
  });
  /** What the host typed next to each unknown caller; it also narrows that caller's buttons. */
  private readonly typed = signal<Readonly<Record<string, string>>>({});

  constructor() {
    const channel = inject(ANSWER_CHANNEL);
    const gateway = inject(DataGateway);
    // With an id: the organizer's own game. Without: the public demo game.
    const gameId = this.gameId;
    (gameId ? gateway.getPlayableGame(gameId) : gateway.getGame()).then((game) => {
      if (!game) {
        this.unavailable.set(true);
        return;
      }
      this.core = new GameCore(game, channel);
      this.core.onChange((s) => this.state.set(s));
      this.state.set(this.core.state());
    });
  }

  protected filterBy(phone: string, text: string): void {
    this.typed.update((all) => ({ ...all, [phone]: text }));
  }

  protected typedFor(phone: string): string {
    return this.typed()[phone] ?? '';
  }

  /**
   * The roster entries offered to this caller, exact name matches first; the template renders
   * only the first few.
   */
  protected candidates(phone: string): RosterRow[] {
    const text = this.typedFor(phone).trim().toLowerCase();
    if (!text) return this.unmatched();
    const exact = (p: RosterRow): number => Number(p.name.toLowerCase() === text);
    return this.unmatched()
      .filter((p) => p.name.toLowerCase().includes(text))
      .sort((a, b) => exact(b) - exact(a));
  }

  protected assign(phone: string, name: string, rosterPhone?: string): void {
    this.core?.assignUnknownCaller(phone, name, rosterPhone);
  }

  protected ignore(phone: string): void {
    this.core?.ignoreUnknownCaller(phone);
  }

  protected questionsChanged(questions: Question[]): void {
    this.core?.setQuestions(questions);
  }

  protected participantAdded(participant: Participant): void {
    this.core?.addParticipant(participant);
  }

  protected participantUpdated(change: { oldPhone: string; participant: Participant }): void {
    this.core?.updateParticipant(change.oldPhone, change.participant);
  }

  protected participantRemoved(phone: string): void {
    this.core?.removeParticipant(phone);
  }

  protected start(): void {
    this.core?.start();
  }

  protected openAnswers(): void {
    this.core?.openAnswers();
  }

  protected close(): void {
    this.core?.close();
  }

  protected showBoard(): void {
    this.core?.showBoard();
  }

  protected finish(): void {
    this.core?.finish();
  }

  protected next(): void {
    this.core?.nextQuestion();
  }

  /** Asked by the route guard. The game lives only in this screen, so leaving discards it. */
  mayLeave(): boolean {
    return !this.gameAtRisk() || window.confirm(LEAVE_MESSAGE);
  }

  /** Closing or reloading the tab: the browser shows its own confirmation. */
  @HostListener('window:beforeunload', ['$event'])
  protected beforeUnload(event: Event): void {
    if (this.gameAtRisk()) event.preventDefault();
  }

  private gameAtRisk(): boolean {
    const s = this.state();
    if (!s || s.phase === 'finished') return false;
    return s.phase !== 'lobby' || s.joined.length > 0;
  }

  ngOnDestroy(): void {
    this.core?.dispose();
  }
}

import {
  ChangeDetectionStrategy,
  Component,
  OnDestroy,
  computed,
  inject,
  signal,
} from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { ANSWER_CHANNEL } from '../../../core/tokens';
import { DataGateway } from '../../../core/data/data-gateway';
import { GameCore } from '../../../core/domain/game-core';
import { Participant, PublicState, Question, RosterRow } from '../../../core/domain/model';
import { Countdown } from '../../../shared/ui/countdown/countdown.component';
import { Leaderboard } from '../../../shared/ui/leaderboard/leaderboard.component';
import { QuestionVideoPlayer } from '../../../shared/ui/question-video-player/question-video-player.component';
import { LiveEditor } from './live-editor.component';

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

  /** Roster entries not on the line yet: the one-click assignment targets for an unknown caller. */
  protected unmatched(s: PublicState): RosterRow[] {
    return s.roster.filter((p) => !p.joined);
  }

  /** True when the name alone does not say which roster entry is meant. */
  protected sharedName(s: PublicState, name: string): boolean {
    return s.roster.filter((p) => p.name === name).length > 1;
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

  ngOnDestroy(): void {
    this.core?.dispose();
  }
}

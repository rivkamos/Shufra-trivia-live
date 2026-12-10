import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { DataGateway } from '../../../core/data/data-gateway';
import { SERVER_UNREACHABLE } from '../../../core/data/server-status';
import { MAX_GAMES_PER_ORGANIZER, MAX_GAME_TITLE_LENGTH } from '../../../core/domain/game-rules';
import { GameError, OrganizerGame } from '../../../core/domain/model';

/** Hebrew text for each reason the gateway can refuse a new or duplicated game. */
export const GAME_MESSAGES: Record<GameError, string> = {
  'not-signed-in': 'ההתחברות פגה. התחברו מחדש.',
  'title-required': 'יש להזין שם למשחק.',
  'invalid-phone': 'יש להזין מספר טלפון תקין להתקשרות, לדוגמה 03-555-0199.',
  'not-found': 'המשחק לא נמצא.',
  'title-too-long': `שם המשחק ארוך מדי. עד ${MAX_GAME_TITLE_LENGTH} תווים.`,
  'too-many-games': `הגעתם למספר המשחקים המרבי (${MAX_GAMES_PER_ORGANIZER}).`,
  'no-free-room-code': 'אין כרגע קוד חדר פנוי. נסו שוב מאוחר יותר.',
};

/** Protected organizer area: the organizer's games and a form to create one. */
@Component({
  selector: 'app-organizer',
  imports: [RouterLink],
  templateUrl: './organizer.component.html',
  styleUrl: './organizer.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Organizer {
  private readonly gateway = inject(DataGateway);
  private readonly router = inject(Router);
  protected readonly email = signal('');
  protected readonly games = signal<OrganizerGame[]>([]);
  protected readonly title = signal('');
  protected readonly gameNumber = signal('');
  protected readonly error = signal('');
  protected readonly busy = signal(false);
  protected readonly duplicating = signal(false);
  protected readonly duplicateError = signal('');
  protected readonly serverError = signal('');

  constructor() {
    this.gateway.currentOrganizer().then(
      (o) => this.email.set(o?.email ?? ''),
      () => this.serverError.set(SERVER_UNREACHABLE),
    );
    this.gateway.listGames().then(
      (games) => this.games.set(games),
      () => this.serverError.set(SERVER_UNREACHABLE),
    );
  }

  protected valueOf(event: Event): string {
    return (event.target as HTMLInputElement).value;
  }

  protected async create(): Promise<void> {
    this.busy.set(true);
    this.error.set('');
    const result = await this.gateway.createGame({
      title: this.title(),
      gameNumber: this.gameNumber(),
    });
    this.busy.set(false);
    if (result.ok) {
      this.games.update((list) => [...list, result.game]);
      this.title.set('');
      this.gameNumber.set('');
    } else {
      this.error.set(GAME_MESSAGES[result.error]);
    }
  }

  /** Copies a game and opens the copy, ready to be adapted. */
  protected async duplicate(gameId: string): Promise<void> {
    this.duplicating.set(true);
    this.duplicateError.set('');
    const result = await this.gateway.duplicateGame(gameId);
    if (result.ok) {
      this.games.update((list) => [...list, result.game]);
      await this.router.navigate(['/organizer/games', result.game.id]);
    } else {
      this.duplicateError.set(GAME_MESSAGES[result.error]);
    }
    // Released only after navigating: while the builder loads, a second click would copy again.
    this.duplicating.set(false);
  }

  protected async logout(): Promise<void> {
    this.serverError.set('');
    try {
      await this.gateway.logout();
    } catch {
      // The session is still open on the server, so stay signed in here too.
      this.serverError.set(SERVER_UNREACHABLE);
      return;
    }
    await this.router.navigateByUrl('/');
  }
}

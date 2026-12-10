import { ChangeDetectionStrategy, Component, PendingTasks, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { DataGateway } from '../../../core/data/data-gateway';
import {
  GOOGLE_AUTH_ERRORS,
  GoogleAuthError,
  MIN_PASSWORD_LENGTH,
} from '../../../core/domain/auth-rules';
import { AuthError, AuthResult } from '../../../core/domain/model';

/** Hebrew text for each failure the gateway can report. */
export const AUTH_MESSAGES: Record<AuthError, string> = {
  'invalid-credentials': 'האימייל או הסיסמה שגויים. נסו שוב.',
  'duplicate-email': 'כבר קיים חשבון עם האימייל הזה. נסו להתחבר, גם עם Google.',
  'invalid-input': `יש להזין אימייל תקין וסיסמה של ${MIN_PASSWORD_LENGTH} תווים לפחות.`,
};

export const GOOGLE_MESSAGES: Record<GoogleAuthError, string> = {
  'google-cancelled': 'ההתחברות עם Google בוטלה.',
  'google-failed': 'ההתחברות עם Google נכשלה. נסו שוב.',
  'google-unavailable': 'התחברות עם Google אינה זמינה כרגע.',
  'google-email-taken': 'האימייל הזה כבר משויך לחשבון אחר, ולכן אי אפשר להתחבר איתו דרך Google.',
};

@Component({
  selector: 'app-home',
  imports: [FormsModule],
  templateUrl: './home.component.html',
  styleUrl: './home.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  // Coming "back" from Google restores this page as it was left, with the buttons disabled.
  host: { '(window:pageshow)': 'busy.set(false)' },
})
export class Home {
  private readonly gateway = inject(DataGateway);
  private readonly router = inject(Router);
  private readonly pendingTasks = inject(PendingTasks);

  protected readonly mode = signal<'login' | 'signup'>('login');
  protected readonly email = signal('');
  protected readonly password = signal('');
  protected readonly error = signal<string | undefined>(undefined);
  protected readonly busy = signal(false);
  protected readonly signedInAs = signal<string | undefined>(undefined);

  constructor() {
    this.gateway.currentOrganizer().then((o) => this.signedInAs.set(o?.email));
    const code = inject(ActivatedRoute).snapshot.queryParamMap.get('authError');
    const known = GOOGLE_AUTH_ERRORS.find((e) => e === code);
    if (known) this.error.set(GOOGLE_MESSAGES[known]);
  }

  protected switchMode(): void {
    this.mode.update((m) => (m === 'login' ? 'signup' : 'login'));
    this.error.set(undefined);
  }

  protected submit(): Promise<void> {
    const [email, password] = [this.email(), this.password()];
    const login = this.mode() === 'login';
    return this.authenticate(() =>
      login ? this.gateway.login(email, password) : this.gateway.signUp(email, password),
    );
  }

  protected google(): Promise<void> {
    return this.authenticate(() => this.gateway.loginWithGoogle());
  }

  private async authenticate(attempt: () => Promise<AuthResult>): Promise<void> {
    this.busy.set(true);
    this.error.set(undefined);
    // Zoneless Angular only knows about work it is told about. Without this task, whenStable()
    // (tests, SSR) resolves while the gateway call (async hashing) is still in flight.
    const done = this.pendingTasks.add();
    try {
      const result = await attempt();
      this.busy.set(false);
      if (result.ok) {
        this.password.set('');
        await this.router.navigateByUrl('/organizer');
      } else {
        this.error.set(AUTH_MESSAGES[result.error]);
      }
    } finally {
      done();
    }
  }

  protected enter(): void {
    this.router.navigateByUrl('/organizer');
  }
}

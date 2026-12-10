import { ChangeDetectionStrategy, Component, OnDestroy, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ANSWER_CHANNEL } from '../../../core/tokens';
import { AnswerRejection, JoinRejection } from '../../../core/domain/answer-channel';
import { PublicState } from '../../../core/domain/model';
import { normalizePhone } from '../../../core/domain/phone-number';
import { playerIdForName } from '../../../core/domain/player-identity';
import { Countdown } from '../../../shared/ui/countdown/countdown.component';

/** Hebrew text for each reason the host refuses a phone join. */
const REJECTION_MESSAGES: Record<JoinRejection, string> = {
  'unknown-phone': 'המספר לא נמצא ברשימת המשתתפים. בדקו את המספר או פנו למארגן.',
  'invalid-phone': 'מספר הטלפון אינו תקין. הזינו מספר כמו 050-1234567.',
};

/** Hebrew text for each reason the host does not count a tapped answer. */
const ANSWER_REJECTION_MESSAGES: Record<AnswerRejection, string> = {
  'already-answered': 'כבר נקלטה תשובה מהמספר שלך לשאלה הזו. רק התשובה הראשונה נספרת.',
  'not-open': 'התשובה לא נקלטה: השאלה כבר סגורה.',
  'not-on-line': 'התשובה לא נקלטה: המספר לא מחובר למשחק. פנו למארגן.',
  'invalid-option': 'התשובה לא נקלטה. פנו למארגן.',
};

@Component({
  selector: 'app-phone',
  imports: [FormsModule, Countdown],
  templateUrl: './phone.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Phone implements OnDestroy {
  private readonly channel = inject(ANSWER_CHANNEL);
  private readonly unsubscribe = this.channel.subscribe((m) => {
    if (m.type === 'state') {
      // A new question unlocks the answer buttons; so does a lobby (the host started over).
      if (m.state.phase === 'lobby' || m.state.questionIndex !== this.state()?.questionIndex) {
        this.chosen.set(undefined);
        this.answerError.set('');
        this.sentRef = undefined;
      }
      this.state.set(m.state);
      // Remember who we are: the host may rename us, and the typed name would then find nothing.
      this.browserId ??= this.caller() ? undefined : this.myRow(m.state)?.id;
    } else if (m.type === 'joined' && m.phone === this.typedPhoneKey()) {
      // The host identified us from its roster: the name shown is the roster's, not typed.
      this.pending.set(false);
      this.error.set(''); // an earlier unknown-phone message is stale once the host assigned this number
      this.caller.set({ phone: m.phone, playerId: m.playerId ?? m.phone });
      this.joinedAs.set(m.name);
    } else if (m.type === 'rejected' && m.phone === this.typedPhoneKey()) {
      this.pending.set(false);
      this.error.set(REJECTION_MESSAGES[m.reason]);
    } else if (m.type === 'answer-rejected' && this.sentRef && m.ref === this.sentRef) {
      // The tap did not count, so it must not stay marked as ours.
      this.chosen.set(undefined);
      this.answerError.set(ANSWER_REJECTION_MESSAGES[m.reason]);
    }
  });

  protected readonly state = signal<PublicState | undefined>(undefined);
  protected readonly roomCode = signal('');
  protected readonly name = signal('');
  protected readonly phone = signal('');
  /** 'phone' is the main way in (identified from the roster); 'name' is the secondary browser join. */
  protected readonly mode = signal<'phone' | 'name'>('phone');
  protected readonly pending = signal(false);
  protected readonly error = signal('');
  protected readonly joinedAs = signal<string | undefined>(undefined);
  protected readonly chosen = signal<number | undefined>(undefined);
  /** Why the host did not count our tap on this question; the options stay locked. */
  protected readonly answerError = signal('');
  /** Set when joined by phone: we are then identified by it, since names may repeat. */
  private readonly caller = signal<{ phone: string; playerId: string } | undefined>(undefined);

  /** Marks our latest tap, so a refusal of another device's press on our number is not taken as ours. */
  private sentRef?: string;

  /** Our player id when joined by typed name, once the host's board first showed it. */
  private browserId?: string;

  protected join(): void {
    if (!this.roomCode().trim()) return;
    this.error.set('');
    if (this.mode() === 'phone') {
      if (!this.phone().trim()) return;
      this.pending.set(true);
      this.channel.send({ type: 'join', roomCode: this.roomCode(), phone: this.phone() });
      return;
    }
    const name = this.name().trim();
    if (!name) return;
    this.caller.set(undefined);
    this.browserId = undefined;
    this.joinedAs.set(name);
    this.channel.send({ type: 'join', roomCode: this.roomCode(), name });
  }

  protected setMode(mode: 'phone' | 'name'): void {
    this.error.set('');
    this.mode.set(mode);
  }

  /** How the host will name our phone in replies: normalized, or as typed when it cannot be normalized. */
  private typedPhoneKey(): string {
    return normalizePhone(this.phone()) ?? this.phone();
  }

  protected answer(option: number): void {
    const typed = this.joinedAs();
    if (!typed || this.chosen() !== undefined || this.answerError()) return;
    this.chosen.set(option);
    const phone = this.caller()?.phone;
    this.sentRef = phone ? Math.random().toString(36).slice(2) : undefined;
    this.channel.send(
      phone
        ? { type: 'answer', phone, option, ref: this.sentRef }
        : { type: 'answer', name: this.answeringName(typed), option },
    );
  }

  /** After a rename the old name may belong to someone else, so answer under the current one. */
  private answeringName(typed: string): string {
    const s = this.state();
    const row = s && this.myRow(s);
    return row && this.playerIdFor(s, row.name) === row.id ? row.name : typed;
  }

  protected myRow(s: PublicState) {
    const id = this.caller()?.playerId ?? this.browserId ?? this.typedPlayerId(s);
    return s.leaderboard.find((r) => r.id === id);
  }

  private typedPlayerId(s: PublicState): string | undefined {
    const name = this.joinedAs();
    return name ? this.playerIdFor(s, name) : undefined;
  }

  private playerIdFor(s: PublicState, name: string): string {
    const entryIds = s.roster.filter((p) => p.name === name).map((p) => p.playerId);
    return playerIdForName(name, entryIds, s.leaderboard);
  }

  /** Joined means the host's list contains our name (host confirmed). */
  protected confirmed(s: PublicState | undefined): boolean {
    return !!s && !!this.joinedAs() && !!this.myRow(s);
  }

  ngOnDestroy(): void {
    this.unsubscribe();
  }
}

import { ChangeDetectionStrategy, Component, OnDestroy, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ANSWER_CHANNEL } from '../../../core/tokens';
import { JoinRejection } from '../../../core/domain/answer-channel';
import { PublicState } from '../../../core/domain/model';
import { normalizePhone } from '../../../core/domain/phone-number';
import { playerIdForName } from '../../../core/domain/player-identity';
import { Countdown } from '../../../shared/ui/countdown/countdown.component';

/** Hebrew text for each reason the host refuses a phone join. */
const REJECTION_MESSAGES: Record<JoinRejection, string> = {
  'unknown-phone': 'המספר לא נמצא ברשימת המשתתפים. בדקו את המספר או פנו למארגן.',
  'invalid-phone': 'מספר הטלפון אינו תקין. הזינו מספר כמו 050-1234567.',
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
      // A new question unlocks the answer buttons.
      if (m.state.questionIndex !== this.state()?.questionIndex) this.chosen.set(undefined);
      this.state.set(m.state);
    } else if (m.type === 'joined' && m.phone === this.typedPhoneKey()) {
      // The host identified us from its roster: the name shown is the roster's, not typed.
      this.pending.set(false);
      this.error.set(''); // an earlier unknown-phone message is stale once the host assigned this number
      this.caller.set({ phone: m.phone, playerId: m.playerId ?? m.phone });
      this.joinedAs.set(m.name);
    } else if (m.type === 'rejected' && m.phone === this.typedPhoneKey()) {
      this.pending.set(false);
      this.error.set(REJECTION_MESSAGES[m.reason]);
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
  /** Set when joined by phone: we are then identified by it, since names may repeat. */
  private readonly caller = signal<{ phone: string; playerId: string } | undefined>(undefined);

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
    this.channel.send({ type: 'join', roomCode: this.roomCode(), name });
    this.caller.set(undefined);
    this.joinedAs.set(name);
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
    const name = this.joinedAs();
    if (!name || this.chosen() !== undefined) return;
    this.chosen.set(option);
    const phone = this.caller()?.phone;
    this.channel.send(phone ? { type: 'answer', phone, option } : { type: 'answer', name, option });
  }

  protected myRow(s: PublicState) {
    const id = this.caller()?.playerId ?? this.typedPlayerId(s);
    return s.leaderboard.find((r) => r.id === id);
  }

  private typedPlayerId(s: PublicState): string | undefined {
    const name = this.joinedAs();
    if (!name) return undefined;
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

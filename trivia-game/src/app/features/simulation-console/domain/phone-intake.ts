import { AnswerChannel, ChannelMessage, HostMessage } from '../../../core/domain/answer-channel';
import { PublicState } from '../../../core/domain/model';

/**
 * Intake point of the simulated phone channel: an in-app interface, not HTTP.
 * It turns telephony-style events (a caller dials the game number, a caller presses a key)
 * into answer-channel messages. It holds no game rules: the core decides everything.
 * A real telephony backend (phase B) would call the same two methods.
 */
export class PhoneIntake {
  private lastState?: PublicState;
  private readonly replies = new Map<string, HostMessage>();

  constructor(
    private readonly channel: AnswerChannel,
    private readonly roomCode: string,
  ) {
    channel.subscribe((m) => this.receive(m));
  }

  /** A phone number calls the game number. */
  call(phone: string): void {
    this.channel.send({ type: 'join', roomCode: this.roomCode, phone });
  }

  /** A caller presses a key, 1 to 4. The caller is identified by phone, not by name. */
  press(phone: string, digit: number): void {
    this.channel.send({ type: 'answer', phone, option: digit });
  }

  /** The latest public snapshot the game core sent. */
  state(): PublicState | undefined {
    return this.lastState;
  }

  /** The last personal reply (joined / rejected / answer-rejected) sent for this phone, matched by normalized number. */
  replyFor(phone: string): HostMessage | undefined {
    return this.replies.get(key(phone));
  }

  private receive(m: ChannelMessage): void {
    if (m.type === 'state') this.lastState = m.state;
    else if (m.type === 'joined' || m.type === 'rejected' || m.type === 'answer-rejected')
      this.replies.set(key(m.phone), m);
  }
}

function key(phone: string): string {
  return phone.replace(/\D/g, '').replace(/^972/, '').replace(/^0/, '');
}
